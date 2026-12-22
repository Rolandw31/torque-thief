import { THREE, PAL, createStage, bend, rim, rng, toy, Kit, DISPLAY_FONT } from './art.js';
import { LANE_W, PLATFORM_H, ZONES, ZONE_LEN } from './config.js';
import { BARKS, QUIPS } from './lines.js';
import { createUI } from './ui.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createFx } from './fx.js';
import { createSave } from './save.js';
import { createScores } from './scores.js';

const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname), q = new URLSearchParams(LOCAL ? location.search : ''), DEV = q.has('dev') || q.has('bot');
const laneX = (l) => (l - 1) * LANE_W, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), pick = (a) => a[Math.floor(Math.random() * a.length)];
const G = 40.6, JUMP = 12.6, ROLL_T = .62, BOOST_T = 7, FLY_T = 6.5, FLY_Y = 2.95, NUTS_PER_CHARGE = 48;
const canvas = document.getElementById('game'), save = createSave(), audio = createAudio(), D = save.data;
const touch = matchMedia('(pointer: coarse)').matches;

const ui = createUI({
  onPlay: play, onPause: pause, onResume: resume, onRestart: play, onHome: home, onBoost: () => act('boost'),
  onMute: (m) => { D.muted = m; audio.setMuted(m); save.write(); }, onQuality: (l) => { D.quality = l; save.write(); applyQuality(); },
});
ui.show('loading'); ui.setLoading(.05); ui.setMuted(D.muted); ui.setQuality?.(D.quality); audio.setMuted(D.muted);

// the decal atlas is painted when the art modules load, so the display font has to be there first
await Promise.race([Promise.all([document.fonts?.load(`64px ${DISPLAY_FONT}`), document.fonts?.load('700 32px Rubik')]), new Promise(r => setTimeout(r, 2500))]).catch(() => {});
ui.setLoading(.2);
const [{ createRunner, createChaser }, { PROPS, makeProp, makeCar, NUT_GEO, makePickup, makeWing, makeThrown }, { createWorld }, { createCourse, speedAt }] =
  await Promise.all([import('./characters.js'), import('./props.js'), import('./world.js'), import('./course.js')]);
ui.setLoading(.45);

const qual = () => q.get('q') || (D.quality === 'auto' ? (touch ? 'mid' : 'high') : D.quality);
const stage = createStage(canvas, { quality: qual() }), { scene, camera, renderer, sun, hemi } = stage, world = createWorld(scene), fx = createFx(scene);
const kid = createRunner(), chief = createChaser(), car = makeCar({ shell: true }), wing = makeWing(); scene.add(kid.group, chief.group, car, wing); car.visible = wing.visible = false;
const kidBlob = fx.blob(), chiefBlob = fx.blob();
const bubble = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 2), new THREE.MeshBasicMaterial({ color: PAL.sky, transparent: true, opacity: .16, depthWrite: false, blending: THREE.AdditiveBlending })); bubble.visible = false; scene.add(bubble);

/* ---------- quality ---------- */
let scale = 1, slow = 0, fast = 0;
function resize() { stage.resize(); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, { high: 2, mid: 1.6, low: 1 }[qual()] ?? 1.6) * scale); renderer.setSize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight, false); }
function applyQuality() { scale = 1; const s = qual() !== 'low'; sun.castShadow = s; renderer.shadowMap.enabled = s; toy.needsUpdate = true; resize(); }
addEventListener('resize', resize); applyQuality();
function watchFps(dt) { // drop resolution a notch when a device cannot keep up
  if (D.quality !== 'auto' || document.hidden) return; if (dt > 1 / 47) slow += dt; else slow = Math.max(0, slow - dt * .5); if (slow > 1.6 && scale > .55) { scale *= .84; slow = 0; resize(); if (scale < .62) { sun.castShadow = false; } }
}

/* ---------- pooled track objects ---------- */
const pools = {}, obs = [], nuts = [], picks = [], debris = [];
const NMAX = 320, nutMesh = new THREE.InstancedMesh(NUT_GEO, toy, NMAX); nutMesh.frustumCulled = false; nutMesh.castShadow = false; scene.add(nutMesh);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
let seedN = 0;
function take(key, make) { const a = pools[key] ||= []; const m = a.pop() || make(); m.visible = true; m.rotation.set(0, 0, 0); m.scale.setScalar(1); m.userData.key = key; scene.add(m); return m; }
const give = (m) => { m.visible = false; scene.remove(m); pools[m.userData.key].push(m); };
function obstacle(name, lane, s, v = 0) { const d = PROPS[name], key = name === 'rival' ? 'rival' + (seedN++ % 4) : name; const mesh = take(key, () => name === 'rival' ? makeProp(name, +key.slice(5)) : makeProp(name)); mesh.position.set(laneX(lane), 0, -999); obs.push({ name, kind: d.kind, lane, s, len: d.len, v, mesh, beside: false, hit: false, done: false }); }
const nut = (lane, s, y) => { if (nuts.length < NMAX) nuts.push({ x: laneX(lane), y, s, att: false }); };
const pickup = (kind, lane, s, y = 1) => { const mesh = take('pk_' + kind, () => makePickup(kind)); picks.push({ kind, x: laneX(lane), y, s, mesh }); };
let course = createCourse({ rnd: Math.random, obstacle, nut, pickup });
function clearTrack() { for (const o of obs) give(o.mesh); for (const p of picks) give(p.mesh); for (const d of debris) give(d.mesh); if (g.shot) give(g.shot.mesh); obs.length = nuts.length = picks.length = debris.length = 0; g.shot = null; }

/* ---------- state ---------- */
const g = { state: 'loading', t: 0, shot: null }; let timeScale = 1, shake = 0;
const trail = []; // where the kid was, so the Chief runs the same line
function resetRun() {
  clearTrack();
  Object.assign(g, { s: +(q.get('s') || 0), x: 0, y: 0, vy: 0, lane: 1, from: 1, ground: true, roll: 0, wantRoll: false, jumpBuf: 0, stum: 0, heat: 0, safe: 0, speed: 0, run: 0, lean: 0, score: 0, nuts: 0, sockets: 0, charge: 0, boost: 0, boostIn: 0, fly: 0, magnet: 0, impact: 0, streak: 0, streakT: 0, near: 0, laneT: 9, nextThrow: 420, bark: 6, jz: 3.4, jx: 0, animT: 0, anim: 'run', landT: 9, floor: 0, zone: -1, cause: 'chief', roofAcc: 0, bestSaid: false, skyAt: 0 });
  trail.length = 0; course.reset(); if (g.s) { course.skipTo(g.s + 40); } save.startRun();
}
function home() { scores.clear(); audio.music('menu'); resetRun(); g.s = 0; g.state = 'menu'; g.t = 0; menuCam = 1; car.visible = wing.visible = bubble.visible = false; fx.setWind(0); fx.ret.visible = false; kid.group.scale.setScalar(1); timeScale = 1; course.fill(-1); refreshMenu(); ui.show('menu'); }
const refreshMenu = () => ui.menu({ best: D.best, nuts: D.nuts, sockets: D.sockets, missions: save.list() });
let menuCam = 1;
function play() {
  audio.unlock(); audio.sfx('ui'); const again = g.state === 'over' || g.state === 'paused'; resetRun(); D.runs++; g.state = 'run'; g.t = 0; timeScale = 1; menuCam = again ? 0 : 1; wing.visible = bubble.visible = car.visible = false;
  ui.show('hud'); audio.music('run'); audio.setIntensity(.25); audio.sfx('giggle'); setTimeout(() => bark('start'), 350);
  if (D.runs <= 2) { g.tut = 0; } else g.tut = -1;
}
function pause() { if (g.state !== 'run') return; g.state = 'paused'; audio.music('off'); audio.setMotor(0); ui.show('paused'); }
async function resume() { if (g.state !== 'paused') return; g.state = 'resuming'; ui.show('hud'); audio.unlock(); const ok = await ui.countdown((n) => audio.sfx('countdown', { go: n === 0 })); if (ok === false || g.state !== 'resuming') return; g.state = 'run'; audio.music(g.boost > 0 ? 'boost' : g.fly > 0 ? 'fly' : 'run'); }
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

const buzz = (p) => { if (DEV) return; try { navigator.vibrate?.(p); } catch { /* not allowed here */ } };
function bark(kind) { ui.bark(pick(BARKS[kind])); audio.sfx('bark'); g.bark = 7 + Math.random() * 7; }
function mission(k, n) { const m = save.count(k, n); if (m) { ui.toast('Signed off: ' + m, 'mission'); audio.sfx('best'); fx.confetti(g.x, g.y + 1.4, -1); save.write(); } }
const mult = () => save.mult * (g.impact > 0 ? 2 : 1);
const bonus = (n) => { g.score += n * mult(); };

/* ---------- controls ---------- */
const scores = createScores({ sfx: (n) => audio.sfx(n) });
const input = createInput(canvas, (k) => {
  if (scores.open) { if (k === 'pause') scores.close(); return; }
  if (k === 'mute') { D.muted = !D.muted; audio.setMuted(D.muted); ui.setMuted(D.muted); save.write(); return; }
  if (k === 'pause') return g.state === 'run' ? pause() : resume();
  if (k === 'enter' || (k === 'boost' && !touch)) { if (g.state === 'menu' || (g.state === 'over' && g.t > .9)) return play(); if (g.state === 'paused') return resume(); }
  act(k);
});
function act(k) {
  if (g.state !== 'run') return;
  if (k === 'left' || k === 'right') { const n = g.lane + (k === 'left' ? -1 : 1); tut('left-right'); if (n < 0 || n > 2) { audio.sfx('lane'); g.lean = k === 'left' ? -.6 : .6; return; } g.from = g.lane; g.lane = n; g.laneT = 0; audio.sfx('lane'); if (g.ground && !g.boost) fx.dust(g.x, g.y, .1, 3); }
  else if (k === 'up') { tut('jump'); g.jumpBuf = .16; }
  else if (k === 'down') { tut('roll'); if (g.fly > 0 || g.boost > 0) return; if (g.ground) startRoll(); else { g.vy = Math.min(g.vy, -25); g.wantRoll = true; } }
  else if (k === 'boost') { if (g.charge >= 1 && g.boost <= 0 && g.fly <= 0) startBoost(); }
}
function tut(done) { const order = ['left-right', 'jump', 'roll']; if (g.tut >= 0 && order[g.tut] === done) { g.tut++; if (g.tut > 2) { g.tut = -1; ui.tutorial(null); } else ui.tutorial(order[g.tut]); } }
function startRoll() { g.roll = ROLL_T; g.wantRoll = false; audio.sfx('roll'); fx.dust(g.x, g.y, .1, 5); }
const endTut = () => { if (g.tut >= 0) { g.tut = -1; ui.tutorial(null); } };
function startBoost() { endTut(); g.boost = BOOST_T; g.boostIn = 0; g.charge = 0; g.roll = 0; car.visible = true; car.userData.leave = 0; audio.sfx('boost'); audio.music('boost'); ui.flash('boost'); ui.toast('Full send!', 'boost'); shake = .5; buzz(40); bark('boost'); mission('boost'); if (g.tutB) { g.tutB = 0; ui.tutorial(null); } }
function endBoost() { g.boost = 0; g.safe = 1.3; car.userData.leave = .001; audio.setMotor(0); audio.music('run'); fx.dust(g.x, g.y, 0, 12); }
function startFly() { endTut(); if (g.boost > 0) endBoost(); g.fly = FLY_T; g.roll = 0; g.ground = false; wing.visible = true; audio.sfx('wing'); audio.music('fly'); bark('fly'); mission('fly');
  const v = speedAt(g.s) * 1.12; let l = g.lane, s = g.s + v * 1.1; const end = g.s + v * (FLY_T - .5); while (s < end) { const n = clamp(l + pick([-1, 1]), 0, 2); for (let i = 0; i < 5; i++) { nut(l, s, FLY_Y + .7); s += 2; } for (let i = 1; i < 4; i++) { nut(l + (n - l) * i / 4, s, FLY_Y + .7); s += 2; } l = n; } }

/* ---------- getting hit ---------- */
function stumble(cause) {
  if (g.safe > 0 || g.stum > .35) return; if (g.heat > 0) return caught(cause || 'chief');
  g.stum = .75; g.heat = 6.5; g.safe = .45; shake = .55; audio.sfx('stumble'); ui.flash('hit'); buzz(60); bark('stumble'); fx.dust(g.x, g.y, -.4, 9); fx.spill(g.x, g.y + 1, -.3, 4); g.streak = 0;
}
function crash(o) { if (g.safe > 0) return smash(o); g.cause = o.name; g.causeKind = o.kind; shake = 1.1; fx.spark(g.x, g.y + .8, -.5, 16, 0xffffff, 1.2); caught(); }
function caught(c) {
  if (c) g.causeKind = c; g.state = 'caught'; g.t = 0; g.cx = g.x; g.cy = g.y; timeScale = .3; audio.sfx('crash'); audio.music('off'); audio.setMotor(0); audio.setIntensity(0); ui.flash('hit'); buzz([80, 60, 140]); fx.spill(g.x, g.y + 1.1, -.4, 18); fx.ret.visible = false; ui.tutorial(null); wing.visible = false;
}
function finish() {
  g.state = 'over'; g.t = 0; const best = Math.floor(g.score) > D.best; D.best = Math.max(D.best, Math.floor(g.score)); D.nuts += g.nuts; D.sockets += g.sockets; save.write(); if (best) audio.sfx('best'); audio.music('menu');
  const quip = QUIPS.names[g.cause] || pick(QUIPS[g.causeKind] || QUIPS.chief), zi = Math.floor(g.s / ZONE_LEN) % ZONES.length;
  ui.over({ score: Math.floor(g.score), best: D.best, isBest: best, nuts: g.nuts, dist: Math.floor(g.s), sockets: g.sockets, zone: ZONES[zi].name, quip, missions: save.list() }); ui.show('over'); scores.offer({ score: Math.floor(g.score), dist: Math.floor(g.s), mult: Math.min(300, save.mult) });
}
function smash(o) {
  if (o.hit) return; o.hit = true; o.done = true; const i = obs.indexOf(o); if (i >= 0) obs.splice(i, 1);
  debris.push({ mesh: o.mesh, z: -(o.s - g.s), vx: (Math.random() - .5) * 9 + (laneX(o.lane) - g.x) * 3, vy: 9 + Math.random() * 6, vz: -g.speed * 1.35, r: [Math.random() * 8 - 4, Math.random() * 8 - 4, Math.random() * 6 - 3], life: 1.3 });
  audio.sfx('smash'); fx.spark(g.x, g.y + .7, -1.6, 16); shake = Math.max(shake, .45); buzz(25); bonus(75); ui.toast(pick(['Smash +75', 'Send it +75', 'DNF +75']), 'smash'); mission('smash');
}

/* ---------- simulation ---------- */
const HW = { block: 1.1, ramp: 1.1, full: 1.05, low: 1, mid: 1.05, high: 1.05 };
function step(dt) {
  g.run += dt; const ramp = Math.min(1, .55 + g.run * .5), push = g.boost > 0 ? 1.4 : g.fly > 0 ? 1.12 : 1; g.speed = damp(g.speed, speedAt(g.s) * ramp * push * (g.stum > 0 ? .78 : 1), 5, dt);
  const ds = g.speed * dt; g.s += ds; g.score += ds * mult(); for (const k of ['stum', 'heat', 'safe', 'magnet', 'impact', 'jumpBuf', 'near']) g[k] = Math.max(0, g[k] - dt); g.laneT += dt; g.landT += dt; g.streakT -= dt; if (g.streakT < 0) g.streak = 0;
  const px = g.x; g.x = damp(g.x, laneX(g.lane), 15.5, dt); g.lean = damp(g.lean, clamp((g.x - px) / dt / 13, -1, 1), 18, dt);

  // collisions and floor
  let floor = 0; const armoured = g.boost > 0 || g.safe > 0, flying = g.fly > 0;
  for (let i = obs.length - 1; i >= 0; i--) {
    const o = obs[i]; if (o.v && o.s - g.s < 72) o.s -= o.v * dt; const ox = laneX(o.lane), dx = Math.abs(g.x - ox), zIn = o.s - .4 < g.s && g.s < o.s + o.len + .25, reach = HW[o.kind] + .27;
    if (!zIn) { if (!o.done && g.s > o.s + o.len + .25) { o.done = true; if (!o.hit) passed(o, dx); } continue; }
    if (dx >= reach) { o.beside = true; if (dx < reach + 1.35 && g.laneT < .3 && g.from === o.lane && !o.nm && g.s - o.s < 1.5) o.nm = true; continue; }
    if (flying && g.y > 2.2) continue; if (o.hit) continue;
    if (o.kind === 'block' || o.kind === 'ramp') {
      const h = o.kind === 'block' ? PLATFORM_H : PLATFORM_H * clamp((g.s + .2 - o.s) / o.len, 0, 1);
      if (g.y >= h - .62 || g.boost > 0 || (g.safe > 0 && g.safe < 1.31 && !o.beside && g.heat <= 0)) { if (dx < reach - .1) floor = Math.max(floor, h); }
      else if (o.beside) bounce(); else { crash(o); return; }
      continue;
    }
    const rolling = g.roll > 0, y = g.y; let hit = false;
    if (o.kind === 'low') hit = y < .74; else if (o.kind === 'mid') hit = y < 1.02 && !rolling; else if (o.kind === 'high') hit = !rolling && y < 2.3; else hit = y < 2.3;
    if (!hit) { if (!o.jumped && (o.kind === 'low' || o.kind === 'mid') && y > .7) { o.jumped = true; mission('jump'); } if (!o.rolled && rolling && (o.kind === 'high' || o.kind === 'mid')) { o.rolled = true; mission('roll'); } continue; }
    if (armoured) { if (g.boost > 0 || g.heat <= 0) smash(o); continue; }
    if (o.beside) { bounce(); continue; }
    if (o.kind === 'low' || o.kind === 'mid') { o.hit = true; g.cause = o.name; stumble(o.kind); if (g.state !== 'run') return; const j = obs.indexOf(o); if (j >= 0) obs.splice(j, 1); debris.push({ mesh: o.mesh, z: -(o.s - g.s), vx: (Math.random() - .5) * 7, vy: 6, vz: -g.speed * .9, r: [3, 2, 4], life: .9 }); continue; }
    crash(o); return;
  }
  g.floor = floor;

  // vertical
  if (flying) { g.fly -= dt; g.y = damp(g.y, FLY_Y, 5, dt); g.vy = 0; g.ground = false; if (g.fly <= 0) { g.fly = 0; g.safe = 1.7; wing.visible = false; audio.music('run'); fx.burst(g.x, g.y + 2, 0, PAL.sky); } }
  else if (g.boost > 0) { g.boost -= dt; g.boostIn += dt; if (floor > g.y) { g.y = damp(g.y, floor, 20, dt); g.vy = 0; g.ground = true; } else if (g.y > floor) { g.vy -= G * dt; g.y = Math.max(floor, g.y + g.vy * dt); if (g.y === floor) { if (!g.ground) { fx.dust(g.x, g.y, 0, 8); audio.sfx('land'); } g.vy = 0; g.ground = true; } else g.ground = false; } if (g.jumpBuf > 0 && g.ground) { g.vy = JUMP * .85; g.y += .02; g.ground = false; g.jumpBuf = 0; audio.sfx('jump'); } if (g.boost <= 0) endBoost(); }
  else if (g.ground) {
    if (floor >= g.y - .12) { g.y = floor; } else { g.ground = false; g.vy = 0; }
    if (g.jumpBuf > 0) { g.jumpBuf = 0; g.roll = 0; g.vy = JUMP; g.ground = false; audio.sfx('jump'); fx.dust(g.x, g.y, .1, 4); }
  }
  if (!g.ground && !flying && g.boost <= 0) {
    g.vy -= G * dt; g.y += g.vy * dt;
    if (g.y <= floor && g.vy <= 0) { g.y = floor; g.vy = 0; g.ground = true; g.landT = 0; audio.sfx('land'); fx.dust(g.x, g.y, 0, 5); if (g.wantRoll) startRoll(); }
  }
  if (g.roll > 0) g.roll -= dt;
  if (g.ground && floor > 2) { g.roofAcc += ds; if (g.roofAcc > 5) { mission('roof', g.roofAcc); g.roofAcc = 0; } }

  // nuts and power-ups
  for (let i = nuts.length - 1; i >= 0; i--) {
    const n = nuts[i], d = n.s - g.s; if (d < -4) { nuts[i] = nuts[nuts.length - 1]; nuts.pop(); continue; }
    if ((g.magnet > 0 || g.boost > 0) && d < 11 && d > -2 && !n.att) n.att = true;
    if (n.att) { const k = 1 - Math.exp(-13 * dt); n.x += (g.x - n.x) * k; n.y += (g.y + .7 - n.y) * k; n.s += (g.s + .2 - n.s) * k; }
    if (Math.abs(n.s - g.s) < .75 && Math.abs(n.x - g.x) < .95 && Math.abs(n.y - g.y - .65) < 1.15) {
      nuts[i] = nuts[nuts.length - 1]; nuts.pop(); g.nuts++; g.streak++; g.streakT = 1.1; if (g.boost <= 0) { const was = g.charge; g.charge = Math.min(1, g.charge + 1 / NUTS_PER_CHARGE); if (was < 1 && g.charge >= 1) charged(); } bonus(5); audio.sfx('nut', { step: g.streak }); fx.nutPop(n.x, n.y, -(n.s - g.s) - .2); mission('nuts');
    }
  }
  for (let i = picks.length - 1; i >= 0; i--) { const p = picks[i], d = p.s - g.s; if (d < -5) { give(p.mesh); picks.splice(i, 1); continue; } if (Math.abs(d) < 1 && Math.abs(p.x - g.x) < 1.2 && Math.abs(p.y - g.y - .6) < 1.5) { give(p.mesh); picks.splice(i, 1); power(p.kind, p); } }

  mission('dist', ds);
  chiefStep(dt); course.fill(g.s + 175);
  trail.push({ s: g.s, x: g.x, y: g.y }); while (trail.length > 2 && trail[1].s < g.s - 14) trail.shift();
  if (g.score > D.best && D.best > 500 && !g.bestSaid) { g.bestSaid = true; ui.toast('New best!', 'best'); audio.sfx('best'); fx.confetti(g.x, g.y + 1.5, -1); }
}
function charged() { audio.sfx('bolt'); ui.toast('Pack charged!', 'boost'); if (D.runs <= 3) { g.tutB = 1; ui.tutorial('boost'); setTimeout(() => { if (g.tutB) { g.tutB = 0; ui.tutorial(null); } }, 4000); } }
function passed(o, dx) { if (o.kind === 'thrown') return; if (o.thrown) mission('dodge'); if (o.nm && g.near <= 0 && g.boost <= 0 && g.fly <= 0) { g.near = .4; bonus(50); ui.toast('Near miss +50', 'near'); audio.sfx('nearmiss'); mission('near'); } }
function bounce() { if (g.boost > 0 || g.safe > 0) return; const l = g.lane; g.lane = g.from; g.from = l; g.lean = 0; stumble('chief'); }
function power(kind, p) {
  const z = -(p.s - g.s); fx.burst(p.x, p.y + .2, z, { magnet: PAL.red, wing: PAL.sky, impact: PAL.yellow, bolt: PAL.hv, socket: 0xffffff }[kind]); ui.flash('pickup'); buzz(20); bonus(100);
  if (kind === 'socket') { g.sockets++; bonus(900); audio.sfx('socket'); ui.toast('10mm socket! +1000', 'socket'); bark('socket'); mission('socket'); fx.confetti(g.x, g.y + 1.5, -1); return; }
  mission('power'); audio.sfx(kind === 'bolt' ? 'bolt' : kind);
  if (kind === 'magnet') { g.magnet = 9; ui.toast('Rotor magnet', 'power'); } else if (kind === 'impact') { g.impact = 12; ui.toast('Impact gun: 2X score', 'power'); } else if (kind === 'wing') { ui.toast('Rear wing: lift off!', 'power'); startFly(); } else { const was = g.charge; g.charge = Math.min(1, g.charge + .4); ui.toast('Fast charge +40%', 'power'); if (was < 1 && g.charge >= 1) charged(); }
}

/* ---------- the Chief ---------- */
function chiefStep(dt) {
  const throwing = g.throwT > 0, near = g.run < 2.6 || g.heat > 0 || throwing; const tz = near ? (g.heat > 0 ? 3.45 : 3.65) : 9.5; g.jz = damp(g.jz, tz, near ? 4 : 1.1, dt);
  if (g.boost > 0) g.jz = damp(g.jz, 12, 3, dt);
  g.bark -= dt; if (g.bark < 0) { bark('chase'); }
  // every so often he lobs something: a red hex marks where it lands
  if (!g.shot && !throwing && g.s > g.nextThrow && g.boost <= 0 && g.fly <= 0 && g.heat <= 0 && g.run > 8) {
    const v = g.speed, land = g.s + v * 1.95; if (!obs.some(o => o.s - v * .62 < land && o.s + o.len + v * .62 > land)) { g.throwT = 1; g.throwAt = land; g.throwLane = g.lane; g.nextThrow = g.s + 260 + Math.random() * 260; ui.bark(pick(BARKS.throw)); audio.sfx('bark'); audio.sfx('warn'); g.bark = 8; } else g.nextThrow = g.s + 12;
  }
  if (g.throwT > 0) { const was = g.throwT; g.throwT -= dt; if (was > .55 && g.throwT <= .55) { const kind = pick(['wrench', 'mug', 'tire']); const mesh = take('th_' + kind, () => makeThrown(kind)); g.shot = { mesh, t: 0, T: .85, x0: g.jx + .6, z0: g.jz, lane: g.throwLane, s: g.throwAt }; audio.sfx('throw'); } }
  const sh = g.shot; if (sh) {
    sh.t += dt; const u = Math.min(1, sh.t / sh.T), z1 = -(sh.s - g.s); sh.mesh.position.set(sh.x0 + (laneX(sh.lane) - sh.x0) * u, 2 + (.35 - 2) * u + 4.2 * u * (1 - u) * 1.6, sh.z0 + (z1 - sh.z0) * u); sh.mesh.rotation.set(sh.t * 9, sh.t * 4, 0);
    fx.ret.visible = true; fx.ret.position.set(laneX(sh.lane), .06, z1); fx.ret.scale.setScalar(1.7 - u * .6 + Math.sin(sh.t * 22) * .08); fx.ret.rotation.z = sh.t * 3;
    if (u >= 1) { fx.ret.visible = false; fx.dust(laneX(sh.lane), 0, z1, 8); fx.spark(laneX(sh.lane), .3, z1, 6); audio.sfx('land'); sh.mesh.rotation.set(0, .6, 0); sh.mesh.position.y = .35; obs.push({ name: 'thrown', kind: 'low', lane: sh.lane, s: sh.s - .4, len: .8, v: 0, mesh: sh.mesh, thrown: true, beside: false, hit: false, done: false, py: .35 }); g.shot = null; }
  }
}

/* ---------- autopilot, used to test that courses are always beatable ---------- */
const bot = { on: q.has('bot') };
function botStep() {
  const v = g.speed, hs = course.hints; if (g.fly > 0) return; if (g.charge >= 1 && !q.has('noboost')) act('boost');
  let i = hs.findIndex(h => h.s > g.s - (h.act ? .4 : .5)); if (i < 0) return; const h = hs[i]; const prev = hs[i - 1];
  if (h.lane !== g.lane && g.laneT > .12 && (!prev || g.s > prev.s + 2.4)) act(h.lane < g.lane ? 'left' : 'right');
  const th = obs.find(o => o.thrown && !o.hit && o.lane === g.lane && o.s > g.s && o.s - g.s < v * .3); if (th && g.ground) act('up');
  if (!h.act || h.used || g.boost > 0) return;
  if (h.act === 'jump' && g.s > h.c - v * .31 && g.ground) { act('up'); h.used = true; } if (h.act === 'roll' && g.s > h.s - v * .16 - .4) { act('down'); h.used = true; }
}

/* ---------- presentation ---------- */
const cam = { p: new THREE.Vector3(0, 1.6, 5.4), l: new THREE.Vector3(0, 1, 0), fov: 50 }, tp = new THREE.Vector3(), tl = new THREE.Vector3();
function look() { // the world cross-fades its own mood; copy it into the lights
  const l = world.look; scene.fog.color.copy(l.fog); scene.fog.near = l.fogNear; scene.fog.far = l.fogFar; scene.background = scene.fog.color; hemi.color.copy(l.hemiSky); hemi.groundColor.copy(l.hemiGround); hemi.intensity = l.hemi; sun.color.copy(l.sunColor); sun.intensity = l.sun; renderer.toneMappingExposure = l.exposure; rim.value.copy(l.rim).multiplyScalar(.38);
}
const kp = { anim: 'idle', speed: 1, lean: 0, t: 0, vy: 0 }, jp = { anim: 'idle', speed: 1, lean: 0, t: 0, vy: 0 };
const setAnim = (p, a, dt) => { if (p.anim !== a) { p.anim = a; p.t = 0; } else p.t += dt; };
let clock = 0, fpsN = 0;
function present(dt, rdt) {
  clock += dt; const st = g.state, running = st === 'run' || st === 'paused' || st === 'resuming', portrait = camera.aspect < .8, wide = clamp((1 - camera.aspect) / .55, 0, 1);
  // characters
  if (st === 'menu') {
    const m = clock % 9; setAnim(kp, m > 6.2 && m < 8 ? 'cheer' : 'idle', dt); setAnim(jp, m > 7 && m < 7.7 ? 'stumble' : 'idle', dt); kid.group.position.set(portrait ? -.55 : -.7, 0, .9); kid.group.rotation.y = Math.PI + .24; chief.group.position.set(portrait ? .62 : .8, 0, -.75); chief.group.rotation.y = Math.PI - .2; car.visible = wing.visible = false;
  } else if (running) {
    const a = g.fly > 0 ? 'fly' : g.boost > 0 ? 'drive' : g.stum > 0 ? 'stumble' : g.roll > 0 ? 'roll' : !g.ground ? 'jump' : 'run'; setAnim(kp, a, dt); kp.speed = clamp(g.speed / 19, .7, 1.6); kp.lean = g.lean; kp.vy = g.vy;
    const turn = clamp(1 - g.run * 3.2, 0, 1); kid.group.position.set(g.x, g.y, 0); kid.group.rotation.y = Math.PI * turn - g.lean * .5; kid.group.visible = !(g.safe > 0 && g.heat > 0 && Math.floor(clock * 16) % 2);
    const at = trail.find(p => p.s > g.s - g.jz) || trail[0] || g; g.jx = damp(g.jx, at.x * .9 + (g.x > .5 ? -.75 : .75), 14, dt); chief.group.position.set(g.jx, g.jz > 7 ? 0 : damp(chief.group.position.y, at.y ?? 0, 16, dt), g.jz); chief.group.rotation.y = 0; chief.group.visible = g.jz < 8;
    setAnim(jp, g.throwT > 0 && g.throwT < .95 ? 'throw' : 'run', dt); jp.speed = kp.speed;
  } else if (st === 'caught' || st === 'over') {
    const t = st === 'over' ? 9 : g.t, k = clamp((t - .35) / .35, 0, 1), e = k * k * (3 - 2 * k), x = g.cx * (1 - e * .5), fy = g.cy > 2 ? PLATFORM_H : 0; car.visible = false; chief.group.visible = kid.group.visible = true;
    setAnim(jp, t < .3 ? 'run' : 'grab', dt); setAnim(kp, t < .4 ? 'stumble' : 'caught', dt); const face = Math.PI * e; chief.group.position.set(x + .35 * e + g.jx * 0, fy, damp(chief.group.position.z, .1, 9, dt)); chief.group.rotation.y = face - .15 * e;
    HOLD.copy(HOLD_OFF).applyAxisAngle(UP, chief.group.rotation.y).add(chief.group.position); kid.group.position.set(g.cx + (HOLD.x - g.cx) * e, g.cy * (1 - e) + (HOLD.y) * e, HOLD.z * e); kid.group.rotation.y = face + .2 * e;
  }
  kid.update(dt, kp); chief.update(dt, jp);
  if ((st === 'caught' || st === 'over') && chief.parts.fist && kid.parts.loop) { // hang the backpack loop on his fist
    const t = st === 'over' ? 9 : g.t, k = clamp((t - .4) / .4, 0, 1), e = k * k * (3 - 2 * k); chief.group.updateMatrixWorld(true); kid.group.updateMatrixWorld(true);
    kid.group.position.addScaledVector(chief.parts.fist.getWorldPosition(HOLD).sub(kid.parts.loop.getWorldPosition(_p)), e);
  }
  // race car and wing
  if (g.boost > 0 && running) { const e = clamp(g.boostIn / .28, 0, 1); car.visible = true; car.position.set(g.x, g.y + Math.abs(Math.sin(clock * 34)) * .012, (1 - e) * 5); car.rotation.set(g.ground ? 0 : clamp(g.vy * .02, -.2, .2), -g.lean * .38, g.lean * .1); if (Math.random() < .5) fx.spark(g.x + (Math.random() - .5) * 1.4, g.y + .15, 1.4, 1, Math.random() < .5 ? PAL.sky : PAL.hv, .5); }
  else if (car.userData.leave) { car.userData.leave += dt; car.position.z -= 26 * dt * (1 + car.userData.leave * 2); car.position.y = Math.max(g.floor, car.position.y - 9 * dt); if (car.userData.leave > 1.3) { car.userData.leave = 0; car.visible = false; } }
  if (car.visible) { car.userData.wheels?.forEach((w, i) => { w.rotation.order = 'YXZ'; w.rotation.x -= g.speed * 1.4 * dt * 3; if (i < 2) w.rotation.y = -g.lean * .5; }); car.userData.tick?.(clock); }
  if (wing.visible) { wing.position.set(g.x, g.y + 2.1, 0); wing.rotation.set(.08 + Math.sin(clock * 3) * .03, 0, -g.lean * .35 + Math.sin(clock * 2.1) * .03); }
  bubble.visible = running && g.safe > 0 && g.heat <= 0; if (bubble.visible) { bubble.position.set(g.x, g.y + .75, 0); bubble.scale.setScalar(1 + Math.sin(clock * 14) * .04); }
  const kf = running ? g.floor : g.cy > 2 && st !== 'menu' ? PLATFORM_H : 0, kpz = kid.group.position; kidBlob.position.set(kpz.x, kf + .035, kpz.z); kidBlob.scale.setScalar(g.boost > 0 && running ? 3 : clamp(1.35 - (kpz.y - kf) * .18, .5, 1.35)); chiefBlob.visible = chief.group.visible; chiefBlob.position.set(chief.group.position.x, chief.group.position.y + .03, chief.group.position.z); chiefBlob.scale.setScalar(2.1);
  // track objects
  for (let i = obs.length - 1; i >= 0; i--) { const o = obs[i], z = -(o.s - g.s); if (z > 9 + o.len) { give(o.mesh); obs.splice(i, 1); continue; } o.mesh.position.z = z; o.mesh.position.x = laneX(o.lane); const gone = z - o.len; if (!o.thrown) o.mesh.position.y = gone > .7 && o.kind !== 'low' ? -(gone - .7) * (o.kind === 'block' ? .9 : 1.7) : 0; o.mesh.userData.tick?.(clock); }
  for (let i = debris.length - 1; i >= 0; i--) { const d = debris[i]; d.life -= dt; if (d.life <= 0) { give(d.mesh); debris.splice(i, 1); continue; } d.vy -= 26 * dt; d.z += (d.vz + g.speed) * dt; const m = d.mesh; m.position.x += d.vx * dt; m.position.y = Math.max(0, m.position.y + d.vy * dt); m.position.z = d.z; m.rotation.x += d.r[0] * dt; m.rotation.y += d.r[1] * dt; m.rotation.z += d.r[2] * dt; m.scale.setScalar(clamp(d.life * 3, 0, 1)); }
  for (const p of picks) { p.mesh.position.set(p.x, p.y + .35 + Math.sin(clock * 4 + p.s) * .12, -(p.s - g.s)); p.mesh.rotation.y = Math.sin(clock * 2.2 + p.s) * .7; p.mesh.scale.setScalar(1.25); p.mesh.userData.tick?.(clock); }
  let n = 0; for (const c of nuts) { const z = -(c.s - g.s); if (z < -150) continue; _q.setFromEuler(_e.set(0, clock * 3.6 - c.s * .22, 0)); nutMesh.setMatrixAt(n++, _m.compose(_p.set(c.x, c.y + .1, z), _q, _s.setScalar(c.att ? .85 : 1.05))); if (n >= NMAX) break; } nutMesh.count = n; nutMesh.instanceMatrix.needsUpdate = true;
  // camera
  if (st === 'menu') { menuCam = 1; tp.set(Math.sin(clock * .35) * .35, 1.7, portrait ? 8.4 : 7.6 + clamp((camera.aspect - 1.35) * 2, 0, .9)); tl.set(0, portrait ? .72 : (camera.aspect < 1.6 ? 1.8 + clamp((camera.aspect - 1.35) * .9, 0, .23) : clamp(2.03 - (camera.aspect - 1.6) * 1.1, 1.66, 2.03)), 0); }
  else if (st === 'caught' || st === 'over') { const yy = g.cy > 2 ? PLATFORM_H : 0; const side = st === 'over' && !portrait ? (camera.aspect > 1.9 ? .5 : .3) : .1; tp.set(g.cx * .5 + side + Math.sin(clock * .4) * .3, yy + 2, 5.3 + wide * 2.2); tl.set(g.cx * .5 + side, yy + (portrait ? 1.12 : 1.25), 0); }
  else { const fly = g.fly > 0 ? 1 : 0, up = g.y; tp.set(g.x * (portrait ? .8 : .62), fly ? 4.95 + wide * .15 : 4.35 + up * .62 + wide * .75 + (g.boost > 0 ? -.25 : 0), 6.5 + wide * 1.3 + (g.boost > 0 ? .5 : 0)); tl.set(g.x * (portrait ? .72 : .5), fly ? 3.5 : 1.35 + up * .72, -8); }
  const k = st === 'menu' ? 3 : st === 'caught' || st === 'over' ? 4.5 : g.run < 1.1 ? 5.5 : 13; cam.p.x = damp(cam.p.x, tp.x, k, rdt); cam.p.y = damp(cam.p.y, tp.y, k * .75, rdt); cam.p.z = damp(cam.p.z, tp.z, k * .8, rdt); cam.l.x = damp(cam.l.x, tl.x, k, rdt); cam.l.y = damp(cam.l.y, tl.y, k * .8, rdt); cam.l.z = damp(cam.l.z, tl.z, k * .8, rdt);
  shake = Math.max(0, shake - rdt * 2.2); const sh = shake * shake * .35; camera.position.copy(cam.p).add(_p.set((Math.random() - .5) * sh, (Math.random() - .5) * sh, 0)); camera.lookAt(cam.l);
  const f = st === 'menu' || st === 'caught' || st === 'over' ? 44 + wide * 6 : 60 + wide * 12 + clamp((g.speed - 14) * .5, 0, 9) + (g.boost > 0 ? 9 : 0); cam.fov = damp(cam.fov, f, 4, rdt); if (Math.abs(camera.fov - cam.fov) > .01) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
  if (running) camera.rotation.z += -g.lean * .018;
  // world curve drifts so the road keeps turning
  bend.value.x = Math.sin(g.s * .0045) * .00075 * clamp(g.s / 200, 0, 1); bend.value.y = -.00095 - Math.sin(g.s * .0031) * .00028;
  const move = st === 'run' ? g.speed * dt : 0; world.update(g.s, dt); look(); fx.setWind(st === 'run' ? (g.boost > 0 ? 1 : g.fly > 0 ? .7 : clamp((g.speed - 20) / 14, 0, .5)) : 0); fx.update(dt, move);
  // hud
  if (st === 'run') {
    const zi = Math.floor(g.s / ZONE_LEN); if (zi !== g.zone) { g.zone = zi; const z = ZONES[zi % 5]; ui.zone(z); if (zi) audio.sfx('zone'); }
    if (g.tut === 0 && !g.tutShown && g.run > .8) { g.tutShown = true; ui.tutorial('left-right'); } if (g.tut < 0) g.tutShown = false;
    HUD.score = Math.floor(g.score); HUD.nuts = g.nuts; HUD.mult = mult(); HUD.dist = Math.floor(g.s); HUD.charge = g.charge; HUD.boosting = Math.max(0, g.boost / BOOST_T); HUD.danger = clamp(g.heat / 6.5, 0, 1); HUD.powers.length = 0; if (g.magnet > 0) HUD.powers.push({ id: 'magnet', left: g.magnet / 9 }); if (g.impact > 0) HUD.powers.push({ id: 'impact', left: g.impact / 12 }); if (g.fly > 0) HUD.powers.push({ id: 'wing', left: g.fly / FLY_T }); ui.hud(HUD);
    audio.setIntensity(clamp(.3 + g.s / 2600 + (g.heat > 0 ? .25 : 0), 0, 1)); audio.setMotor(g.boost > 0 ? .55 + .45 * clamp(g.boostIn, 0, 1) : 0);
  }
}
const HUD = { powers: [] }, UP = new THREE.Vector3(0, 1, 0), HOLD = new THREE.Vector3(), HOLD_OFF = new THREE.Vector3(.55, .72, -1.02);

let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame); const rdt = Math.min(.05, (now - last) / 1000); last = now; if (rdt <= 0) return; tickAll(rdt); stage.render(); watchFps(rdt);
}
function tickAll(rdt) {
  input.poll(); const dt = rdt * timeScale;
  if (g.state === 'run') { acc += dt; let n = 0; while (acc > 1 / 120 && g.state === 'run' && n++ < 8) { if (bot.on) botStep(); step(1 / 120); acc -= 1 / 120; } if (acc > .05) acc = 0; }
  else if (g.state === 'caught') { g.t += rdt; timeScale = g.t > .28 ? 1 : .3; if (g.t > 1.9) finish(); } else g.t += rdt;
  present(g.state === 'paused' || g.state === 'resuming' ? 0 : dt, rdt);
}

/* ---------- boot ---------- */
resetRun(); ui.setLoading(.6); await new Promise(r => setTimeout(r, 0)); world.prewarm?.(); ui.setLoading(.8); await new Promise(r => setTimeout(r, 0));
for (const n in PROPS) { const m = take(n === 'rival' ? 'rival0' : n, () => makeProp(n, 0)); give(m); } for (const n of ['magnet', 'wing', 'impact', 'bolt', 'socket']) give(take('pk_' + n, () => makePickup(n))); for (const n of ['wrench', 'mug', 'tire']) give(take('th_' + n, () => makeThrown(n)));
world.update(0, .016); look(); renderer.compile(scene, camera); ui.setLoading(1); home(); if (q.has('play') || q.has('bot')) play();
if (DEV) window.__tt = { g, obs, nuts, picks, course, act, bot, play, step, botStep, tickAll, stage, save, caught, startFly, startBoost, power, renderer, speedAt };
if (DEV && q.has('t')) { // jump to a moment, optionally run ?do=code at ?dt=seconds, then hold that frame for a screenshot
  const T = window.__tt; let t = 0, done = false; while (t < +q.get('t')) { tickAll(1 / 60); t += 1 / 60; if (q.has('god')) g.heat = 0; if (q.has('do') && !done && t > +(q.get('dt') || 1)) { done = true; new Function('T', 'g', q.get('do'))(T, g); } }
  const hold = () => { stage.render(); requestAnimationFrame(hold); }; hold(); console.log('STATE', g.state, 's', Math.round(g.s), 'calls', renderer.info.render.calls, 'tris', renderer.info.render.triangles);
} else requestAnimationFrame((t) => { last = t; frame(t + 1); });
