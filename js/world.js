// Scenery: five zones of recycled 40 m chunks, zone portals, and the sky (dome, clouds, horizon silhouettes).
// Every chunk variant is ONE merged mesh. Flags, crowds, rain and LED chases animate in the vertex shader through a code
// hidden in aMat.y (negative = animation id + phase), so motion costs no extra draw calls.
import { THREE, Kit, PAL as P, MATS, ngon, rng, toy, registerDecal, textDecal, decalAspect, DISPLAY_FONT } from './art.js';
import { CHUNK_LEN as L, ZONES, ZONE_LEN } from './config.js';

const PI = Math.PI, Q = PI / 2, AHEAD = 4, BEHIND = 1, SLOTS = AHEAD + BEHIND + 1;

/* ================= look ================= */
export const ZONE_LOOK = {
  shop: { sky: [0x2aa3b0, 0xffc77c, 0xffdca8], fog: 0xffdca8, fogNear: 46, fogFar: 152, hemiSky: 0xfff1da, hemiGround: 0xe0935a, hemi: 1.15, sunColor: 0xffdca6, sun: 2.3, exposure: .98, rim: 0xffd9a0 },
  tech: { sky: [0x1583ee, 0x55bdff, 0xb4e8ff], fog: 0xb4e8ff, fogNear: 60, fogFar: 154, hemiSky: 0xdff4ff, hemiGround: 0xb9dc90, hemi: 1.0, sunColor: 0xfff8e0, sun: 2.4, exposure: .96, rim: 0xe2f8ff },
  paddock: { sky: [0x1468de, 0x3fb0ff, 0xb9ebff], fog: 0xb9ebff, fogNear: 60, fogFar: 154, hemiSky: 0xcbe9ff, hemiGround: 0xa9c45a, hemi: 1.0, sunColor: 0xfff0c8, sun: 2.8, exposure: .98, rim: 0xfff2d0 },
  autocross: { sky: [0x5a7fd6, 0xffa95e, 0xffdc94], fog: 0xffdc94, fogNear: 56, fogFar: 154, hemiSky: 0xe8d2ff, hemiGround: 0xe0904c, hemi: 1.05, sunColor: 0xffc678, sun: 2.9, exposure: .98, rim: 0xffcf80 },
  endurance: { sky: [0x1d1560, 0x9a2f9c, 0xff7f66], fog: 0xff7f66, fogNear: 40, fogFar: 156, hemiSky: 0xb7a4ff, hemiGround: 0xff8a5c, hemi: 1.35, sunColor: 0xffd2b8, sun: 1.7, exposure: 1.0, rim: 0xff8fd0 },
};
// sky extras the main loop does not need: sun [azimuth, elevation, size] in degrees, cloud light/shade, star strength
const SKY = {
  shop: { sun: [10, 9, 3], sunC: 0xfff3cf, cloud: [0xfffaf0, 0xffd7a4], stars: 0 },
  tech: { sun: [-20, 15, 2.6], sunC: 0xffffff, cloud: [0xffffff, 0xbfe6ff], stars: 0 },
  paddock: { sun: [22, 17, 2.6], sunC: 0xfffbe0, cloud: [0xffffff, 0x9fd6ff], stars: 0 },
  autocross: { sun: [9, 4, 4.2], sunC: 0xfff0b8, cloud: [0xfff0c4, 0xf08f6a], stars: 0 },
  endurance: { sun: [-12, -2, 5], sunC: 0xffd08a, cloud: [0xff8fb0, 0x5a2a8c], stars: 1 },
};

/* ================= material: toy + vertex animation ================= */
const uTime = { value: 0 };
const mat = new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: .8 });
mat.onBeforeCompile = (s) => {
  toy.onBeforeCompile(s); s.uniforms.uTime = uTime;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying vec3 vFl;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      float an = max(0., -aMat.y), kd = floor(an + .0005), ph = an - kd, gl = 1.; vFl = vec3(position.xz, kd < 1.5 && ph > .2 ? ph : 0.);
      if (kd > 1.5) {
        if (kd < 3.5) { float wv = sin(uTime * 5. - ph * 8. + position.z * .7 + position.x); transformed += normal * (kd < 2.5 ? 1. : -1.) * wv * ph * .32; vColor.rgb *= 1. + wv * ph * .22; }
        else if (kd < 4.5) transformed.y += abs(sin(uTime * 5.5 + ph * 40.)) * .2;
        else if (kd < 5.5) transformed.y += mod(ph * 3.8 - uTime * 7., 3.8) - ph * 3.8;
        else if (kd < 6.5) gl = .25 + .9 * step(.5, fract(uTime * .9 + ph));
        else if (kd < 7.5) gl = .5 + 1.1 * pow(.5 + .5 * sin(uTime * 7. + (position.z + abs(position.x)) * .55), 3.);
        else { float a = uTime * 1.6, c = cos(a), n = sin(a); vec2 q = transformed.xz - vec2(0., -20.); transformed.xz = vec2(c * q.x - n * q.y, n * q.x + c * q.y) + vec2(0., -20.); }
      }`)
    .replace('vMat = aMat;', 'vMat = vec3(aMat.x, max(aMat.y, 0.), aMat.z * gl);');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFl;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      if (vFl.z > .2) { float ax = abs(vFl.x), lane = ax > 3.8 ? 3. + floor(ax / 2.6) : step(-1.2, vFl.x) + step(1.2, vFl.x), ck = mod(lane + floor(-vFl.y * .25), 2.); diffuseColor.rgb *= .95 + .12 * ck + .05 * step(.5, lane) * step(lane, 1.5);
        if (vFl.z > .6) { vec2 g = floor(vFl.xy * 26.); diffuseColor.rgb *= 1. + (fract(sin(dot(g, vec2(12.98, 78.23))) * 43758.5) - .5) * .075 * smoothstep(20., 5., vViewPosition.z); } }`);
};
mat.shadowSide = THREE.DoubleSide;   // back faces are culled away, so front faces must cast
mat.customProgramCacheKey = () => 'toyWorld1';
const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });   // animated / flagged parts cast no shadow
depthMat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aMat;').replace('#include <project_vertex>', '#include <project_vertex>\nif (aMat.y < -.5) gl_Position = vec4(2., 2., 2., 1.);'); };
depthMat.customProgramCacheKey = () => 'worldDepth1';
const NOCAST = 1, TILE = 1.5, GRIT = 1.8, BOB = 4, FALL = 5, BLINK = 6, CHASE = 7, SPIN = 8;

/* ================= kit extensions ================= */
// Chamfered box: 24 verts / 44 tris, face normals bleed across the chamfer so it shades like a round bevel.
const CB = (() => {
  const S = Array.from({ length: 8 }, (_, i) => [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]), id = (s) => (s[0] > 0) + (s[1] > 0) * 2 + (s[2] > 0) * 4, ix = [];
  const pos = (v) => S[v / 3 | 0].map((s, a) => s * (a === v % 3 ? 1 : .7));
  const tri = (a, b, c) => { const [A, B, D] = [a, b, c].map(v => new THREE.Vector3(...pos(v))), n = B.clone().sub(A).cross(D.clone().sub(A)); n.dot(A.clone().add(B).add(D)) > 0 ? ix.push(a, b, c) : ix.push(a, c, b); };
  const co = (o) => { const s = [0, 0, 0]; for (const k in o) s[k] = o[k]; return id(s) * 3; };
  for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3;
    for (const s of [-1, 1]) { const v = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => co({ [a]: s, [b]: p, [c]: q }) + a); tri(v[0], v[1], v[2]); tri(v[0], v[2], v[3]); }
    for (const p of [-1, 1]) for (const q of [-1, 1]) { const m = co({ [a]: -1, [b]: p, [c]: q }), n = co({ [a]: 1, [b]: p, [c]: q }); tri(m + b, n + b, n + c); tri(m + b, n + c, m + c); } }
  for (let i = 0; i < 8; i++) tri(i * 3, i * 3 + 1, i * 3 + 2);
  return { S, ix };
})();
function cbox(w, h, d, c, tp) {
  const p = [], n = [], u = [], D = [w / 2, h / 2, d / 2];
  for (let i = 0; i < 8; i++) for (let a = 0; a < 3; a++) {
    const s = CB.S[i], v = s.map((q, j) => q * (D[j] - (j === a ? 0 : c))); if (tp) { const t = v[1] / h + .5; v[0] *= 1 + (tp[0] - 1) * t; v[2] *= 1 + (tp[1] - 1) * t; }
    p.push(...v); n.push(...[0, 1, 2].map(j => j === a ? s[j] : 0)); u.push(v[0] / w + .5, v[1] / h + .5);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(CB.ix); return g;
}
const facet = (g) => { g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals(); return g; };
class W extends Kit {
  constructor(ao = .42) { super(); this.an = 0; this.ao = ao; this.lod = .62; }   // boxes smaller than lod skip their bevel
  geo(g, c, o = {}) {
    let m = Array.isArray(o.mat) ? o.mat : MATS[o.mat || 'paint']; const a = o.an ?? this.an; if (a) m = [m[0], -a, m[2]];
    super.geo(g, c, { ...o, mat: m });
    if (this.ao && !o.flat && m[2] < .3) { const q = this.parts[this.parts.length - 1], y = q.attributes.position, k = q.attributes.color; for (let i = 0; i < y.count; i++) { const f = 1 - this.ao * (1 - Math.min(1, Math.max(0, y.getY(i) / 1.3))); k.setXYZ(i, k.getX(i) * f, k.getY(i) * f, k.getZ(i) * f); } }
    return this;
  }
  anim(code, fn) { const o = this.an; this.an = code; fn(this); this.an = o; return this; }
  b([w, h, d], pos, c, o = {}) { if (!o.tp && (!o.c || this.lod > 1) && Math.max(w, h, d) < this.lod) return this.h([w, h, d], pos, c, o); return this.geo(cbox(w, h, d, o.c ?? Math.min(.09, Math.min(w, h, d) * .22), o.tp), c, { ...o, pos }); }
  h(s, pos, c, o = {}) { return this.box(s, pos, c, { ...o, r: 0 }); }
  y(r, h, pos, c, o = {}) { const [a, b] = Array.isArray(r) ? r : [r, r]; return this.cyl([a, b, h], pos, c, { seg: 8, ...o }); }
  ball(r, pos, c, o = {}) { const q = this.lod > 1; return this.sph(r, pos, c, { seg: q ? 6 : 7, hseg: q ? 4 : 5, ...o }); }
  bulb(r, pos, c, o = {}) { return this.geo(new THREE.OctahedronGeometry(r, 0), c, { mat: 'glow', ...o, pos }); }
  /** Beam between two points. */
  bar(a, b, r, c, o = {}) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.BoxGeometry(r, d.length(), r); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return this.geo(g, c, { ...o, pos: A.add(B).multiplyScalar(.5).toArray() }); }
  rope(a, b, r, c) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), 3, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return this.geo(g, c, { pos: A.add(B).multiplyScalar(.5).toArray() }); }
  /** Floor strip, split every 4 m so it follows the world curve. */
  fl(x0, x1, z0, z1, c, y = 0, o = {}) { const w = Math.abs(x1 - x0), d = Math.abs(z1 - z0); return this.geo(new THREE.PlaneGeometry(w, d, 1, Math.max(1, Math.ceil(d / 4))), c, { mat: 'matte', flat: 1, an: NOCAST, ...o, pos: [(x0 + x1) / 2, y, (z0 + z1) / 2], rot: [-Q, 0, 0] }); }
  /** Decal painted on the floor (top points down the track). */
  fd(name, w, h, x, z, c, y = .016, o = {}) { return this.geo(new THREE.PlaneGeometry(w, h ?? w / decalAspect(name)), c, { mat: 'matte', flat: 1, an: NOCAST, ...o, decal: name, pos: [x, y, z], rot: [-Q, 0, o.rz || 0] }); }
  shape(pts, x, z, c, y = .016, o = {}) { return this.geo(new THREE.ShapeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p)))), c, { mat: 'matte', flat: 1, an: NOCAST, ...o, pos: [x, y, z], rot: [-Q, 0, o.rz || 0] }); }
  arrow(x, z, c, s = 1, o = {}) { return this.shape([[-.22, -1], [.22, -1], [.22, .1], [.6, .1], [0, 1], [-.6, .1], [-.22, .1]].map(p => [p[0] * s, p[1] * s]), x, z, c, .016, o); }
  chev(x, z, c, s = 1, o = {}) { return this.shape([[-.9, -.5], [0, .25], [.9, -.5], [.9, -.05], [0, .7], [-.9, -.05]].map(p => [p[0] * s, p[1] * s]), x, z, c, .016, o); }
  /** Double-sided waving cloth, attached along its x = 0 edge. */
  cloth(w, h, pos, rot, c, o = {}) {
    for (const back of [0, 1]) {
      const g = new THREE.PlaneGeometry(w, h, o.nx ?? 5, 1); g.translate(w / 2, 0, 0); const am = [], p = g.attributes.position; for (let i = 0; i < p.count; i++) am.push((o.hang ? (.5 - p.getY(i) / h) : p.getX(i) / w) * .9 * (o.amp ?? 1));
      if (back) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; const n = g.attributes.normal.array; for (let i = 0; i < n.length; i++) n[i] *= -1; }
      this.geo(g, c, { mat: 'cloth', ...o, pos, rot }); const a = this.parts[this.parts.length - 1].attributes.aMat; am.forEach((v, i) => a.setY(i, -(2 + back + Math.min(.95, v))));
    } return this;
  }
  /** Bunting or bulbs strung between two points. */
  string(a, b, n, cols, { sag = .8, bulbs = false, s = .42 } = {}) {
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * PI) * sag, a[2] + (b[2] - a[2]) * t], ax = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
    this.anim(NOCAST, () => { for (let i = 0; i < 6; i++) this.rope(at(i / 6), at((i + 1) / 6), .022, bulbs ? 0x5a4a3a : P.white); });
    for (let i = 0; i < n; i++) { const p = at((i + .5) / n), c = cols[i % cols.length];
      if (bulbs) this.geo(new THREE.IcosahedronGeometry(.15, 0), c, { pos: [p[0], p[1] - .15, p[2]], an: BLINK + .999 * ((i * .37) % 1), mat: [.5, 0, .9] });
      else this.at({ pos: p, rot: [0, ax, 0] }, () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-s * .5, 0, 0, 0, -s * 1.25, 0, s * .5, 0, 0, s * .5, 0, 0, 0, -s * 1.25, 0, -s * .5, 0, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, .3, 1, 0, .3, 1, 0, .3, 1, 0, .3, -1, 0, .3, -1, 0, .3, -1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(12, 2)); this.geo(g, c, { mat: 'cloth', an: NOCAST }); }); }
    return this;
  }
  /** Side placement: local +Z faces the track, local X runs along it. */
  side(s, x, z, fn, yaw = 0) { return this.at({ pos: [s * x, 0, z], rot: [0, -s * Q + yaw, 0] }, fn); }
  /** Merge, then drop triangles no camera above the track can ever see (undersides, faces turned away from the track). */
  build() {
    const g = super.build(), p = g.attributes.position.array, ix = g.index.array, out = [];
    for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz); if (l < 1e-9) continue;
      if (Math.abs(nz) < l * .02 && Math.max(nx * (4.6 - p[a]), nx * (-4.6 - p[a])) + Math.max(ny * (8 - p[a + 1]), ny * (.8 - p[a + 1])) < 0) continue;
      out.push(ix[i], ix[i + 1], ix[i + 2]); }
    g.setIndex(new THREE.BufferAttribute(p.length / 3 > 65535 ? new Uint32Array(out) : new Uint16Array(out), 1)); return g;
  }
}

/* ================= decals (about 2048 x 650 px) ================= */
let decalsReady = false;
const TXT = { torque: 'TORQUE SPEC', watt: 'WATT NOW?', tacos: 'FREE TACOS', grip: 'MORE GRIP', send: 'SEND IT', laps: 'HOT LAPS', pit: 'PIT LANE', chg: 'CHARGING', drv: 'DRIVER CHANGE', fin: 'START / FINISH', rain: 'RAIN TEST', tilt: 'TILT TABLE', soc: 'STATE OF CHARGE', pct: '64%', t07: 'TEAM 07', t42: 'TEAM 42', t19: 'TEAM 19', ohm: 'OHM RACING', zip: 'ZIP TIES', bay: 'BAY 3' };
function nutMark(c, x, y, r, col, bolt) {
  c.save(); c.translate(x, y); c.beginPath(); ngon(6, r).forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); c.fillStyle = col; c.fill();
  c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(0, 0, r * .66, 0, 7); c.fill(); c.globalCompositeOperation = 'source-over';
  c.fillStyle = bolt; c.beginPath(); [[.12, -.6], [-.38, .1], [-.05, .1], [-.14, .6], [.38, -.12], [.05, -.12]].forEach((p, i) => i ? c.lineTo(p[0] * r, p[1] * r) : c.moveTo(p[0] * r, p[1] * r)); c.closePath(); c.fill(); c.restore();
}
function makeDecals() {
  if (decalsReady) return; decalsReady = true; const D = registerDecal, hand = '"Marker Felt","Comic Sans MS","Chalkboard SE",cursive';
  D('w_team', 470, 168, (c, w, h) => { nutMark(c, 78, h / 2, 74, '#fff', '#ff7a1a'); c.font = `112px ${DISPLAY_FONT}`; c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('WATT', 312, h / 2 + 6, 300); });
  D('w_mark', 168, 168, (c, w, h) => nutMark(c, w / 2, h / 2, 80, '#fff', '#ff7a1a'));
  D('w_peg', 300, 168, (c, w, h) => {
    c.fillStyle = 'rgba(0,0,0,.28)'; for (let x = 8; x < w; x += 14) for (let y = 8; y < h; y += 14) { c.beginPath(); c.arc(x, y, 2, 0, 7); c.fill(); }
    const cols = ['#ff7a1a', '#e8322b', '#ffd21f', '#fff', '#12b5a6'];
    for (let i = 0; i < 7; i++) { c.save(); c.translate(24 + i * 23, 44); const s = 1.1 - i * .09; c.scale(s, s); c.fillStyle = '#e6edf3'; c.fillRect(-4, -18, 8, 52); c.beginPath(); c.arc(0, -22, 11, 0, 7); c.arc(0, 38, 10, 0, 7); c.fill(); c.globalCompositeOperation = 'destination-out'; c.fillRect(-4, -36, 8, 14); c.beginPath(); c.arc(0, 38, 5, 0, 7); c.fill(); c.restore(); }
    for (let i = 0; i < 6; i++) { const x = 200 + i * 17; c.fillStyle = cols[i % 5]; c.fillRect(x - 5, 20, 10, 26); c.fillStyle = '#b9c4cf'; c.fillRect(x - 2, 46, 4, 30); }
    for (let i = 0; i < 3; i++) { const x = 30 + i * 48; c.fillStyle = '#8b5a2b'; c.fillRect(x - 4, 112, 8, 48); c.fillStyle = '#68737f'; c.fillRect(x - 17, 102, 34, 15); }
    c.lineWidth = 9; for (let i = 0; i < 3; i++) { c.strokeStyle = cols[i]; c.beginPath(); c.arc(190 + i * 40, 128, 14, 0, 7); c.stroke(); }
  });
  D('w_board', 268, 168, (c, w, h) => {
    c.fillStyle = '#fbfdff'; c.fillRect(0, 0, w, h); c.font = `24px ${hand}`; c.fillStyle = '#2468e8'; c.fillText('TO DO', 12, 30); c.font = `17px ${hand}`; c.fillStyle = '#23262c'; ['bleed brakes', 'crimp HV lugs', 'find wrench!!', 'sleep (?)'].forEach((t, i) => { c.fillText('- ' + t, 12, 56 + i * 24); });
    c.strokeStyle = '#e8322b'; c.lineWidth = 3; c.strokeRect(10, 92, 118, 24); c.strokeStyle = '#23262c'; c.beginPath(); c.moveTo(152, 24); c.lineTo(152, 104); c.lineTo(254, 104); c.stroke(); c.strokeStyle = '#ff7a1a'; c.lineWidth = 5; c.beginPath(); c.moveTo(154, 40); c.lineTo(196, 42); c.quadraticCurveTo(220, 50, 250, 92); c.stroke(); c.strokeStyle = '#12b5a6'; c.beginPath(); c.moveTo(154, 102); c.quadraticCurveTo(206, 30, 250, 60); c.stroke(); c.fillStyle = '#2fb457'; c.font = `20px ${hand}`; c.fillText('230 Nm!', 172, 138);
  });
  D('w_score', 300, 168, (c, w, h) => { c.fillStyle = '#14171c'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff7a1a'; c.fillRect(0, 0, w, 34); c.font = `22px ${DISPLAY_FONT}`; c.fillStyle = '#fff'; c.fillText('LAP TIMES', 12, 26); [['1', 'WATTAGE', '46.21'], ['2', 'TEAM 07', '47.03'], ['3', 'TEAM 42', '47.88'], ['4', 'TEAM 19', '49.10']].forEach((r, i) => { const y = 62 + i * 31; c.fillStyle = i ? '#fff' : '#ffd21f'; c.textAlign = 'left'; c.fillText(r[0], 12, y); c.fillText(r[1], 44, y, 130); c.textAlign = 'right'; c.fillText(r[2], 288, y); c.textAlign = 'left'; }); });
  D('w_check', 128, 168, (c, w, h) => { c.fillStyle = '#fffdf6'; c.fillRect(0, 0, w, h); c.fillStyle = '#2468e8'; c.fillRect(0, 0, w, 32); c.fillStyle = '#fff'; c.font = `20px ${DISPLAY_FONT}`; c.fillText('TECH', 28, 24); ['TSAL', 'BSPD', 'AIRS', 'RAIN', 'TILT'].forEach((t, i) => { const y = 56 + i * 25; c.fillStyle = '#23262c'; c.font = `17px ${DISPLAY_FONT}`; c.fillText(t, 42, y); c.lineWidth = 3; c.strokeStyle = '#23262c'; c.strokeRect(14, y - 14, 16, 16); if (i < 4) { c.strokeStyle = '#2fb457'; c.lineWidth = 6; c.beginPath(); c.moveTo(14, y - 8); c.lineTo(21, y); c.lineTo(34, y - 18); c.stroke(); } }); });
  D('w_hv', 150, 134, (c, w, h) => { c.lineJoin = 'round'; c.lineWidth = 12; c.beginPath(); c.moveTo(w / 2, 10); c.lineTo(w - 10, h - 10); c.lineTo(10, h - 10); c.closePath(); c.strokeStyle = '#14171c'; c.stroke(); c.fillStyle = '#ffd21f'; c.fill(); c.translate(w / 2, h * .62); c.scale(44, 44); c.fillStyle = '#14171c'; c.beginPath(); [[.12, -.8], [-.4, .15], [-.05, .15], [-.16, .75], [.42, -.12], [.06, -.12]].forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.fill(); });
  for (const [n, t, a, b] of [['tilt', 'TILT', '#ffd21f', '#14171c'], ['rain', 'RAIN', '#2468e8', '#fff'], ['brake', 'BRAKE', '#e8322b', '#fff'], ['accu', 'ACCU', '#ff7a1a', '#fff'], ['mech', 'MECH', '#58b61a', '#fff']]) D('w_s_' + n, 126, 126, (c, w) => { const r = w / 2; c.fillStyle = '#fff'; c.beginPath(); c.arc(r, r, r - 1, 0, 7); c.fill(); c.fillStyle = a; c.beginPath(); c.arc(r, r, r - 9, 0, 7); c.fill(); c.fillStyle = b; c.font = `27px ${DISPLAY_FONT}`; c.textAlign = 'center'; c.fillText(t, r, 58, 92); c.strokeStyle = b; c.lineWidth = 11; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(r - 20, 82); c.lineTo(r - 5, 97); c.lineTo(r + 22, 72); c.stroke(); });
  const soft = (n, w, h, rgb, a, e = 1) => D(n, w, h, (c) => { const im = c.createRadialGradient(0, 0, 0, 0, 0, 1); for (let i = 0; i <= 8; i++) im.addColorStop(i / 8, `rgba(${rgb},${a * Math.pow(Math.max(0, 1 - i / 7.6), e)})`); c.translate(w / 2, h / 2); c.scale(w / 2, h / 2); c.fillStyle = im; c.fillRect(-1, -1, 2, 2); });
  soft('w_sun', 120, 120, '255,232,170', .75, 1.2); soft('w_shade', 120, 120, '20,16,40', .62, .8); soft('w_teal', 120, 120, '80,255,235', .7, 1.3); soft('w_hot', 120, 120, '255,150,60', .75, 1.3);
  D('w_oil', 126, 120, (c, w, h) => { const r = rng(5); c.fillStyle = 'rgba(16,14,30,.34)'; for (let i = 0; i < 12; i++) { c.beginPath(); c.ellipse(w * (.3 + r() * .4), h * (.3 + r() * .4), 10 + r() * 22, 8 + r() * 16, r() * 3, 0, 7); c.fill(); } });
  D('w_skid', 120, 120, (c, w, h) => { const r = rng(9); for (const x of [18, 78]) for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(14,12,26,${.1 + r() * .22})`; c.fillRect(x + r() * 20, r() * 14, 3 + r() * 5, h - r() * 26); } });
  D('w_screen', 126, 80, (c, w, h) => { c.fillStyle = '#0d2b3a'; c.fillRect(0, 0, w, h); c.fillStyle = '#12b5a6'; c.fillRect(6, 6, 50, 10); [18, 34, 26, 44, 30].forEach((v, i) => { c.fillStyle = i % 2 ? '#ff7a1a' : '#ffd21f'; c.fillRect(8 + i * 11, 74 - v, 8, v); }); c.strokeStyle = '#8fdc2c'; c.lineWidth = 3; c.beginPath(); c.moveTo(68, 60); c.lineTo(80, 30); c.lineTo(94, 48); c.lineTo(120, 14); c.stroke(); });
  for (const z of ZONES) textDecal('w_z_' + z.id, z.name.toUpperCase(), { size: 74 });
  D('w_chk', 160, 60, (c) => { for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) { c.fillStyle = (i + j) % 2 ? '#14171c' : '#faf6ee'; c.fillRect(i * 20, j * 20, 20, 20); } });
  for (const k in TXT) textDecal('w_t_' + k, TXT[k], { size: 42, pad: 10 });
}

/* ================= props: local +Z faces the track, base at y 0. A[name] = [width along track, depth, build(k, r)] ================= */
const TEAM = [P.orange, P.teal, P.sky, P.red, P.yellow, P.violet, P.lime, P.pink, P.blue, P.white];
const pick = (r, a) => a[Math.floor(r() * a.length)];
const SKIN = [0xf2b795, 0xa9683c, 0x6e4226, 0xd99a6c], HAIR = [0x1c1413, 0x5a3318, 0xc98a3a, 0x2b2b33];
function tyre(k, pos, r = .34, w = .28, rot = [0, 0, 0], rim = P.steel, seg = 9) { if (k.lod > 1) seg = 7;
  k.at({ pos, rot }, () => { k.lathe([[r * .5, -w * .46], [r * .97, -w * .42], [r, w * .42], [r * .5, w * .46]], [0, 0, 0], P.rubber, { mat: 'rubber', seg }); if (rim) for (const q of [-1, 1]) k.geo(new THREE.CircleGeometry(r * .58, 7), rim, { pos: [0, q * w * .47, 0], rot: [-q * Q, 0, 0] }); });
}
const stack = (k, x, z, n, band, r = .42) => { for (let i = 0; i < n; i++) k.at({ pos: [x + (i % 2) * .04, .16 + i * .3, z] }, () => k.lathe([[r * .88, -.14], [r, 0], [r * .9, .13], [r * .5, .15]], [0, 0, 0], band && i % 2 ? band : P.rubber, { mat: 'rubber', seg: 8 })); k.geo(new THREE.CircleGeometry(r * .54, 6), P.ink, { mat: 'matte', pos: [x, .16 + (n - 1) * .3, z], rot: [-Q, 0, 0] }); };
const cone = (k, x, z, s = 1, y = 0) => k.at({ pos: [x, y, z], scale: s }, () => { k.h([.46, .06, .46], [0, .03, 0], P.orangeHot); k.y([.115, .17], .2, [0, .16, 0], P.orangeHot, { seg: 6, open: true }); k.y([.08, .125], .17, [0, .345, 0], P.white, { seg: 6, open: true }); k.y([.03, .08], .2, [0, .53, 0], P.orangeHot, { seg: 6 }); });
function person(k, x, z, r, { shirt, vest, pose = 'idle', yaw = 0, y = 0, cap } = {}) {
  const sk = pick(r, SKIN); shirt ??= pick(r, TEAM);
  k.at({ pos: [x, y, z], rot: [0, yaw, 0], scale: 1.06 }, () => {
    if (pose === 'sit') { k.b([.42, .18, .5], [0, .52, .2], 0x2f4468); k.h([.36, .5, .16], [0, .27, .42], 0x2f4468); } else { k.h([.17, .72, .2], [-.12, .4, 0], 0x2f4468); k.h([.17, .72, .2], [.12, .4, 0], 0x2f4468); k.h([.2, .1, .32], [-.12, .05, .05], P.white); k.h([.2, .1, .32], [.12, .05, .05], P.white); }
    k.lod > 1 ? k.h([.52, .62, .32], [0, 1.05, 0], shirt) : k.b([.5, .62, .32], [0, 1.05, 0], shirt, { c: .1, tp: [1.1, 1] }); if (vest) { k.b([.56, .5, .38], [0, 1.1, 0], vest, { c: .1 }); k.h([.58, .07, .4], [0, 1.0, 0], P.white, { mat: 'soft' }); }
    k.ball(.25, [0, 1.62, 0], sk, { mat: 'skin' }); cap ? (k.geo(new THREE.PlaneGeometry(.22, .07), P.ink, { pos: [0, 1.6, .252] }), k.sph([.27, .24, .27], [0, 1.66, 0], cap, { seg: 7, hseg: 3, cut: [0, Q] }), k.h([.3, .04, .22], [0, 1.68, .27], cap)) : k.sph([.285, .27, .285], [0, 1.65, -.04], pick(r, HAIR), { seg: 7, hseg: 3, cut: [0, Q * 1.12], rot: [-.42, 0, 0], mat: 'cloth' }); for (const q of [-.09, .09]) k.geo(new THREE.PlaneGeometry(.055, .09), P.ink, { pos: [q, 1.63, .252] });
    for (const s of [-1, 1]) { const up = pose === 'wave' && s > 0 || pose === 'cheer', w = pose === 'work'; k.at({ pos: [s * .3, 1.3, 0], rot: [w ? -1.15 : up ? -.2 : 0, 0, s * (up ? 2.7 : .18)] }, () => { k.h([.14, .5, .15], [0, -.24, 0], shirt); k.bulb(.13, [0, -.54, 0], sk, { mat: 'skin' }); }); }
  });
}
/** Formula SAE single seater, nose toward local -Z, about 3.2 m long. */
function car(k, c = P.orange, c2 = P.white, { driver = true, wheels = true } = {}) {
  k.y([.13, .3], 1.25, [0, .36, -1.12], c, { rot: [-Q, 0, 0], seg: 8 }); k.b([.7, .5, 1.5], [0, .46, .2], c, { c: .14 }); k.b([.44, .06, .74], [0, .72, 0], P.ink); k.ball([.13, .11, .16], [0, .36, -1.76], c2);
  for (const s of [-1, 1]) { k.b([.42, .34, 1.0], [s * .56, .36, .42], c2, { c: .1 }); k.h([.3, .2, .04], [s * .56, .38, -.1], P.ink); k.h([.05, .5, .52], [s * .76, 1.08, 1.5], c); k.h([.05, .24, .5], [s * .78, .2, -1.6], c);
    if (wheels) for (const z of [-1.02, 1.12]) { tyre(k, [s * .8, .33, z], .33, .3, [0, 0, Q], P.gold); k.bar([s * .28, .4, z + .1], [s * .7, .34, z], .06, P.ink); } }
  k.h([1.5, .06, .3], [0, 1.12, 1.42], P.ink); k.h([1.5, .06, .2], [0, 1.28, 1.62], c2); k.h([1.5, .05, .42], [0, .13, -1.62], c2); k.h([.08, .6, .1], [0, .85, 1.3], P.ink);
  k.tor([.26, .045], [0, .74, .48], P.steel, { tseg: 4, seg: 6, arc: PI, scale: [1, 1.5, 1] }); k.b([.4, .4, .5], [0, .72, .78], c, { tp: [.6, .5] }); if (driver) { k.ball(.19, [0, .92, .18], P.white, { mat: 'gloss' }); k.h([.28, .1, .1], [0, .92, .02], P.ink); }
}
function tree(k, x, z, s, c = 0x3fae4b, c2 = 0x8fe05a) { k.at({ pos: [x, 0, z], scale: s }, () => { k.y([.14, .22], 1.7, [0, .85, 0], 0x8a5a34, { seg: 6 }); for (const [a, b, d, e] of [[0, 2.8, 0, 1.2], [.72, 2.2, .3, .85], [-.7, 2.3, .1, .9]]) k.ball(e, [a, b, d], c, { grad: c2, mat: 'cloth' }); }); }
const bush = (k, x, z, s, c = 0x3fae4b, c2 = 0x9be45e) => k.at({ pos: [x, 0, z], scale: s }, () => { k.ball([.7, .6, .6], [0, .35, 0], c, { grad: c2, mat: 'cloth' }); k.ball([.5, .45, .5], [.6, .25, .1], c, { grad: c2, mat: 'cloth' }); });
/** Feather banner that faces the camera wherever it stands. */
function feather(k, c, h = 4.2, text = 'w_mark', c2 = P.white) { k.y(.28, .14, [0, .07, 0], P.ink); k.y(.045, h + .3, [0, h / 2 + .1, 0], P.steel, { seg: 5 }); k.cloth(.95, h - .9, [.03, h / 2 + .65, 0], [0, 0, 0], c, { amp: .5, nx: 3 }); k.cloth(.95, .35, [.03, h * .5 + .2 - (h - .9) / 2 + .28, .012], [0, 0, 0], c2, { amp: .5, nx: 3 }); k.decal(text, [.72], [.5, h - .55, .06], c, { an: 2.3 }); }
/** Vertical cloth banner on a bracket, faces the camera. */
function hang(k, x, y, z, w, h, c, dec, c2 = P.white) { k.anim(NOCAST, () => { k.y(.05, w + .3, [x, y, z], P.steel, { rot: [0, 0, Q], seg: 5 }); k.h([w, h, .05], [x, y - h / 2 - .05, z], c, { mat: 'cloth' }); k.h([w, .12, .07], [x, y - h + .15, z], c2, { mat: 'cloth' }); k.h([w, .12, .07], [x, y - .25, z], c2, { mat: 'cloth' }); if (dec) k.decal(dec, [w * .86], [x, y - h * .48, z + .04], c); }); }
const pyramid = (k, w, d, h, y, c, o = {}) => k.geo(facet(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(PI / 4)), c, { ...o, pos: [0, y + h / 2, 0], scale: [w, h, d] });
/** Tensile pagoda roof: concave four sided sweep. */
const pagodaRoof = (k, w, y, h, c, o = {}) => { const pts = [[.02, 1], [.05, .86], [.13, .56], [.3, .26], [.5, .06], [.72, 0]].map(p => new THREE.Vector2(p[0] * .985, p[1])); k.geo(facet(new THREE.LatheGeometry(pts.reverse(), 4, PI / 4)), c, { mat: 'cloth', ...o, pos: [0, y, 0], scale: [w, h, w] }); };
function valance(k, w, d, y, a, b, n = 8) { for (let i = 0; i < n; i++) { const x = -w / 2 + (i + .5) * w / n; k.h([w / n, .34, .05], [x, y, d / 2], i % 2 ? a : b, { mat: 'cloth' }); } for (const s of [-1, 1]) for (let i = 0; i < n; i++) k.h([.05, .34, d / n], [s * w / 2, y, -d / 2 + (i + .5) * d / n], i % 2 ? a : b, { mat: 'cloth' }); }
function popup(k, w, d, c, c2 = P.white, h = 2.7, flag) { for (const x of [-1, 1]) for (const z of [-1, 1]) k.h([.1, h, .1], [x * (w / 2 - .08), h / 2, z * (d / 2 - .08)], P.white); pyramid(k, w + .1, d + .1, 1.05, h, c, { mat: 'cloth' }); valance(k, w + .1, d + .1, h - .1, c, c2, 6); if (flag) { k.h([.05, .9, .05], [0, h + 1.3, 0], P.steel); k.cloth(.8, .42, [0, h + 1.5, 0], [0, 0, 0], flag, { amp: .7, nx: 3 }); } }
const crate = (k, x, y, z, s, c) => { k.b([s, s * .7, s], [x, y + s * .35, z], c); k.h([s * .7, s * .12, .03], [x, y + s * .42, z + s / 2 + .005], P.white); };
function crowd(k, n, w, y, z, r, dens = .7) { for (let i = 0; i < n; i++) { if (r() > dens) continue; const x = -w / 2 + (i + .5) * w / n + (r() - .5) * .1, c = pick(r, TEAM), sk = pick(r, SKIN); k.anim(BOB + r() * .98, () => { k.h([.48, .56, .32], [x, y + .3, z], c); k.h([.32, .3, .3], [x, y + .76, z], sk); if (r() < .6) k.h([.35, .12, .33], [x, y + .95, z - .02], pick(r, r() < .5 ? TEAM : HAIR)); if (r() < .3) { k.h([.1, .5, .1], [x - .25, y + .8, z], sk, { rot: [0, 0, .35] }); k.h([.1, .5, .1], [x + .25, y + .8, z], sk, { rot: [0, 0, -.35] }); } else if (r() < .2) k.h([.5, .34, .04], [x, y + 1.15, z + .1], pick(r, [P.orange, P.white, P.yellow])); }); } }
function stand(k, w, rows, c, c2, r, roof = true) {
  for (let i = 0; i < rows; i++) { const h = .9 + i * .55, z = -i * .8; k.h([w, h, .8], [0, h / 2, z], i % 2 ? c : c2); k.h([w - .2, .08, .4], [0, h + .06, z - .1], P.white); crowd(k, Math.floor(w / .7), w - .4, h, z - .1, r); }
  const H = 1 + rows * .55; k.h([w + .2, .9, .12], [0, .45, .46], c); k.h([w + .2, .12, .16], [0, .95, .46], P.white);
  if (roof) { const z = -rows * .8, t = H + 2.4; for (const x of [-w / 2 + .3, 0, w / 2 - .3]) { k.h([.18, t, .18], [x, t / 2, z], P.white); k.bar([x, t - 1.4, z], [x, t + .25, z + rows * .55], .1, P.white); } k.b([w + .6, .16, rows * .95], [0, t + .1, -rows * .4], c, { rot: [-.12, 0, 0] }); k.h([w + .6, .3, .1], [0, t + .28, rows * .06 + .1], c2); }
}
const lamp = (k, h, cols, n = 3) => { k.y([.12, .2], h, [0, h / 2, 0], P.steelDark, { seg: 6 }); k.at({ pos: [0, h, 0], rot: [.35, 0, 0] }, () => { k.b([n * .62 + .1, 1.2, .2], [0, 0, 0], P.carbon); for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) k.h([.46, .42, .06], [(i - (n - 1) / 2) * .6, j * .52 - .26, .12], cols, { mat: [.5, 0, 1.1] }); }); };

const A = {
  bench: [3, 1.1, (k, r) => { const c = pick(r, [P.orange, P.teal, P.carbon]); k.b([3, .14, 1.05], [0, .98, 0], P.wood); for (const x of [-1.35, 1.35]) k.h([.12, .92, .9], [x, .46, 0], c); k.h([2.7, .08, .8], [0, .3, 0], P.steelDark); k.b([.9, .6, .8], [-.75, .62, .04], c); for (let i = 0; i < 3; i++) k.h([.6, .05, .04], [-.75, .46 + i * .17, .46], P.chrome); crate(k, .4, .34, 0, .5, P.yellow); crate(k, 1.0, .34, 0, .42, P.red);
    k.b([.5, .04, .36], [.1, 1.07, .1], P.steelDark); k.decal('w_screen', [.5, .34], [.1, 1.27, -.06], P.ink, { mat: 'soft', rot: [-.2, 0, 0] }); k.b([.3, .26, .3], [-1.1, 1.18, .1], P.sky); k.y([.1, .1], .3, [.75, 1.2, -.1], P.hv); k.b([.34, .2, .24], [1.15, 1.15, .15], P.red); k.y(.05, .5, [.62, 1.08, .25], P.chrome, { rot: [0, 0, Q], seg: 6 }); }],
  bench2: [3.4, 1.2, (k, r) => { k.b([3.4, .14, 1.1], [0, .96, 0], P.white); for (const x of [-1.5, 0, 1.5]) k.h([.12, .9, .9], [x, .45, 0], P.teal); k.at({ pos: [-.5, 1.03, 0] }, () => { k.b([1.5, .34, .72], [0, .17, 0], P.carbon); for (let i = 0; i < 6; i++) k.b([.18, .12, .6], [-.6 + i * .24, .38, 0], i % 2 ? P.hv : 0xff9a3a); k.h([1.3, .05, .06], [0, .47, .1], P.brass, { mat: 'gold' }); k.decal('w_hv', [.3], [.45, .18, .37], P.carbon); }); k.b([.44, .4, .34], [.85, 1.22, -.1], P.yellow); k.h([.3, .18, .02], [.85, 1.28, .08], 0x9be8c0, { mat: 'soft' }); k.tube([[.7, 1.1, .1], [.5, 1.05, .3], [.2, 1.1, .2]], .025, P.red, { rseg: 4, seg: 6 }); k.y(.07, .14, [1.4, 1.1, .2], P.white); }],
  chest: [1.5, .8, (k, r) => { const c = pick(r, [P.red, P.orange, P.teal, P.blue]); k.b([1.4, .95, .7], [0, .68, 0], c); for (let i = 0; i < 4; i++) { k.h([1.24, .18, .03], [0, .34 + i * .215, .355], c, { grad: 0xffffff }); k.h([.8, .035, .06], [0, .39 + i * .215, .38], P.chrome, { mat: 'metal' }); } k.b([1.3, .42, .62], [0, 1.4, 0], c); k.h([1.15, .1, .03], [0, 1.44, .32], P.chrome); k.h([.7, .06, .1], [0, 1.66, 0], P.ink); k.b([.5, .1, .3], [.3, 1.66, .1], P.yellow); for (const x of [-.55, .55]) k.y(.1, .12, [x, .1, .25], P.ink, { rot: [0, 0, Q] }); }],
  shelf: [3.4, 1, (k, r) => { const f = pick(r, [P.blue, P.orange, P.teal]); for (const x of [-1.66, 1.66]) for (const z of [-.42, .42]) k.h([.1, 4, .1], [x, 2, z], f); for (let j = 0; j < 4; j++) { const y = .3 + j * 1.05; k.h([3.4, .08, .95], [0, y, 0], P.steelDark); let x = -1.5; while (x < 1.3) { const w = .4 + r() * .4, h = .35 + r() * .5; if (r() < .2) { tyre(k, [x + .32, y + .35, .05], .31, .5, [Q, 0, 0], null); x += .7; continue; } k.b([w, h, .72], [x + w / 2, y + .04 + h / 2, .05], pick(r, [P.orange, P.teal, P.yellow, P.red, P.sky, P.wood, P.white, P.khaki])); k.h([w * .55, .12, .02], [x + w / 2, y + .1 + h * .3, .42], P.white); x += w + .06; } } }],
  tyrerack: [3, 1, (k) => { for (const x of [-1.45, 1.45]) { k.h([.1, 2.9, .1], [x, 1.45, .35], P.orange); k.h([.1, 2.9, .1], [x, 1.45, -.35], P.orange); } for (let j = 0; j < 3; j++) { k.h([3, .08, .1], [0, .18 + j * .92, .3], P.orange); k.h([3, .08, .1], [0, .18 + j * .92, -.3], P.orange); for (let i = 0; i < 4; i++) tyre(k, [-1.05 + i * .7, .56 + j * .92, 0], .36, .32, [Q, 0, 0], i % 2 ? P.gold : P.steel, 8); } }],
  printers: [2.6, 1, (k, r) => { k.b([2.6, .9, .9], [0, .45, 0], P.carbon); k.h([2.3, .06, .04], [0, .75, .46], P.orange); for (let i = 0; i < 6; i++) { const x = -.84 + i % 3 * .84, y = .92 + (i / 3 | 0) * .95; k.b([.78, .88, .8], [x, y + .44, 0], i % 2 ? P.white : P.carbon); k.h([.6, .56, .02], [x, y + .5, .4], 0x14343e); k.h([.56, .06, .04], [x, y + .74, .41], 0xaef6ff, { mat: 'glow' }); k.y([.1 + r() * .1, .2], .26 + r() * .14, [x, y + .4, .44], pick(r, [P.hv, P.lime, P.pink, P.yellow]), { seg: 6, scale: [1, 1, .3] }); k.y(.16, .1, [x + .2, y + .95, -.1], pick(r, TEAM), { rot: [Q, 0, 0] }); } }],
  layup: [3.8, 1.5, (k) => { k.b([3.8, .12, 1.4], [0, .86, 0], P.white); for (const x of [-1.7, 1.7]) for (const z of [-.55, .55]) k.h([.12, .82, .12], [x, .41, z], P.teal); k.b([3, .1, 1.1], [0, .97, 0], 0x9fe0ee); k.cap([.36, 1.3], [-.1, 1.12, 0], P.carbon, { mat: 'carbon', rot: [0, 0, Q], cseg: 3, seg: 10 }); k.b([.5, .12, .5], [-.1, 1.42, 0], P.ink); k.tube([[1.2, 1.05, .2], [1.6, 1.3, .3], [1.75, .7, .6], [1.9, .15, .5]], .045, P.red, { rseg: 5, seg: 8 }); k.y(.24, 1.5, [-1.6, 1.25, -.3], P.carbon, { mat: 'carbon', rot: [0, 0, Q], seg: 10 }); k.b([.5, .5, .5], [1.6, .3, .45], P.red); k.y(.1, .26, [1.3, 1.05, -.4], P.yellow); k.y(.1, .26, [1.05, 1.05, -.45], P.orange); }],
  cnc: [3.2, 2, (k) => { k.b([3.2, 2.5, 1.9], [0, 1.3, 0], P.white, { c: .14 }); k.b([3.22, .5, 1.92], [0, .36, 0], P.teal, { c: .1 }); k.h([1.7, 1.2, .05], [-.45, 1.6, .95], 0x123c47); k.h([1.5, 1, .02], [-.45, 1.6, .985], 0x7fe8ff, { mat: [.2, 0, .5], grad: 0x1c6a80 }); k.y([.05, .12], .5, [-.45, 1.75, 1.0], P.steel); k.b([.9, .24, .1], [-.45, 1.2, 1], P.steelDark); k.b([.62, .85, .2], [1.15, 1.6, 1.0], P.carbon); k.decal('w_screen', [.5, .34], [1.15, 1.78, 1.11], P.ink, { mat: 'soft' }); for (let i = 0; i < 3; i++) { k.y(.05, .03, [1 + i * .15, 1.42, 1.11], [P.red, P.lime, P.yellow][i], { rot: [Q, 0, 0], mat: 'soft' }); k.y(.09, .16, [1.3, 2.64 + i * .16, 0], [P.lime, P.yellow, P.red][i], { mat: i ? 'paint' : 'glow' }); } k.decal('w_mark', [.5], [-1.2, 2.3, .96], P.white); k.h([3, .08, .03], [0, .62, .97], P.orange); }],
  lift: [5.2, 2.6, (k, r) => { for (const x of [-2.2, 2.2]) { k.b([.5, 3.7, .5], [x, 1.85, -.4], P.blue); k.h([.24, 3.2, .06], [x, 1.8, -.12], P.yellow); k.b([1, .1, 1], [x, .05, -.4], P.steelDark); k.b([1.5, .14, .2], [x * .62, 1.55, .2], P.yellow, { rot: [0, x > 0 ? .5 : -.5, 0] }); } k.b([4.6, .3, .4], [0, 3.75, -.4], P.blue); k.decal('w_team', [.85], [0, 3.76, -.19], P.blue); k.at({ pos: [0, 1.6, -.1], rot: [0, r() < .5 ? Q : -Q, 0], scale: 1.12 }, () => car(k, P.orange, P.white, { driver: false })); person(k, .9, .7, r, { shirt: P.carbon, pose: 'cheer', yaw: PI }); k.b([1, .16, .5], [-1, .16, .7], P.red); }],
  whiteboard: [2.8, .8, (k) => { for (const x of [-1.2, 1.2]) { k.h([.09, 2.4, .09], [x, 1.2, 0], P.steel); k.h([.09, .09, .8], [x, .08, 0], P.steel); } k.b([2.8, 1.75, .1], [0, 1.6, 0], P.orange); k.decal('w_board', [2.6, 1.6], [0, 1.6, .06], P.white); k.h([1.6, .06, .16], [0, .72, .1], P.steel); }],
  lockers: [2.4, .7, (k) => { for (let i = 0; i < 4; i++) { const c = [P.orange, P.teal, P.white, P.teal][i]; k.b([.58, 2.1, .6], [-.9 + i * .6, 1.05, 0], c); for (let j = 0; j < 3; j++) k.h([.34, .04, .02], [-.9 + i * .6, 1.75 + j * .09, .305], P.ink); k.h([.05, .2, .05], [-.7 + i * .6, 1.05, .32], P.chrome); } crate(k, -.6, 2.1, 0, .5, P.wood); k.b([.8, .3, .4], [.5, 2.25, 0], P.khaki); k.ball(.2, [.95, 2.28, .1], P.white, { mat: 'gloss' }); }],
  gas: [1.2, .7, (k) => { [P.lime, P.sky, P.red].forEach((c, i) => { k.y(.17, 1.35, [-.38 + i * .38, .72, 0], c, { seg: 9 }); k.ball(.17, [-.38 + i * .38, 1.4, 0], P.white); k.y(.05, .16, [-.38 + i * .38, 1.6, 0], P.brass); }); k.h([1.2, .08, .06], [0, 1, .19], P.steelDark); k.h([1.2, .1, .7], [0, .05, 0], P.steelDark); }],
  sofa: [2.6, 1.2, (k, r) => { k.b([2.5, .5, 1], [0, .3, 0], P.tealDeep, { c: .14 }); k.b([2.5, .8, .32], [0, .75, -.42], P.tealDeep, { c: .12 }); for (const x of [-1.2, 1.2]) k.b([.3, .75, 1.05], [x, .45, 0], P.teal, { c: .12 }); k.b([1.5, .26, .66], [.2, .66, .08], P.orange, { c: .12 }); k.ball(.24, [-.75, .8, .05], SKIN[1], { mat: 'skin' }); k.ball([.27, .22, .27], [-.84, .85, 0], HAIR[0]); k.b([.5, .16, .5], [-.8, .6, .05], P.white); k.b([.5, .06, .5], [.7, .03, .8], P.wood); for (let i = 0; i < 3; i++) k.b([.48, .07, .48], [.7 + i * .02, .1 + i * .08, .8], i % 2 ? P.red : P.white); }],
  reel: [1, .8, (k) => { for (const z of [-.26, .26]) k.y(.48, .08, [0, .5, z], P.orangeHot, { rot: [Q, 0, 0], seg: 12 }); k.y(.34, .46, [0, .5, 0], P.ink, { rot: [Q, 0, 0], seg: 12 }); k.tube([[.2, .2, .1], [.5, .05, .5], [.2, .05, .8], [-.4, .05, .6]], .045, P.hv, { rseg: 5, seg: 9 }); }],
  exting: [.7, .5, (k) => { k.h([.6, 1.5, .08], [0, .75, -.16], P.white); k.y(.15, .62, [0, .42, 0], P.red, { seg: 10 }); k.ball(.15, [0, .73, 0], P.red); k.b([.16, .1, .12], [0, .92, 0], P.ink); k.b([.5, .3, .04], [0, 1.3, -.1], P.red); k.h([.3, .1, .02], [0, 1.3, -.07], P.white); }],
  tyres: [1.9, 1, (k, r) => { stack(k, -.45, 0, 4 + (r() * 2 | 0), null); stack(k, .48, .06, 3, pick(r, [P.orange, P.white])); tyre(k, [.1, .36, .52], .36, .28, [Q - .25, 0, .2], P.gold); }],
  drum: [1.5, .8, (k) => { [[-.38, P.teal], [.38, P.orange]].forEach(([x, c]) => { k.y(.34, .98, [x, .5, 0], c, { seg: 10 }); k.y(.36, .06, [x, .34, 0], c, { seg: 10 }); k.y(.36, .06, [x, .7, 0], c, { seg: 10 }); k.y(.28, .04, [x, 1, 0], P.steelDark); }); k.b([.5, .3, .4], [0, 1.16, 0], P.red); }],
  worker: [1.1, .9, (k, r) => person(k, 0, 0, r, { shirt: pick(r, [P.orange, P.orange, P.carbon]), pose: pick(r, ['work', 'wave', 'idle']), yaw: r() - .5, cap: r() < .5 ? P.orange : 0 })],
  accu: [1.8, 1, (k) => { k.b([1.7, .12, .95], [0, .28, 0], P.steelDark); for (const x of [-.7, .7]) k.y(.13, .1, [x, .13, .36], P.ink, { rot: [Q, 0, 0] }); k.b([1.5, .62, .75], [0, .66, 0], P.hv); for (let i = 0; i < 5; i++) k.h([.06, .56, .78], [-.6 + i * .3, .66, 0], P.orangeDeep); k.b([1.52, .1, .78], [0, 1, 0], P.carbon); k.decal('w_hv', [.5], [0, .66, .395], P.hv); k.bar([-.85, .3, 0], [-1.1, 1.1, 0], .06, P.chrome); k.y(.08, .16, [.5, 1.13, 0], P.lime, { mat: 'glow', an: BLINK + .2 }); }],
  pallet: [1.6, 1.2, (k, r) => { k.h([1.5, .14, 1.1], [0, .08, 0], P.wood); let y = .15; for (let j = 0; j < 3; j++) { const h = .34 + r() * .16, w = j === 2 ? .7 : 1.36; k.b([w, h, 1], [j === 2 ? (r() - .5) * .5 : 0, y + h / 2, 0], [0xd9a765, 0xe0b577, 0xcf9853][j]); k.h([.16, h + .01, 1.02], [j === 2 ? 0 : .1, y + h / 2, 0], P.orange); y += h; } }],
  crates: [1.7, 1, (k, r) => { const a = pick(r, TEAM), b = pick(r, TEAM); k.b([.78, .56, .7], [-.42, .28, 0], a); k.b([.78, .56, .7], [.42, .28, .04], b); k.b([.74, .5, .66], [-.1, .82, 0], P.carbon); k.h([.5, .14, .02], [-.1, .84, .34], P.white); for (const [x, c] of [[-.42, b], [.42, a]]) k.h([.5, .1, .03], [x, .36, .37], c); }],
  bin: [1.2, .8, (k, r) => { k.y([.36, .28], .85, [-.2, .43, 0], P.steelDark, { seg: 9 }); k.y(.38, .08, [-.2, .86, 0], P.teal, { seg: 9 }); k.y([.2, .16], .4, [.4, .2, .1], P.orange, { seg: 7 }); k.bar([.36, .3, .1], [.6, 1.35, -.2], .05, P.wood); }],
  planter: [1.6, .8, (k, r) => { k.b([1.4, .5, .66], [0, .25, 0], P.white); k.h([1.42, .12, .68], [0, .42, 0], P.lime); for (const [x, y, q] of [[-.42, .72, .34], [0, .84, .42], [.42, .7, .34]]) k.ball(q, [x, y, 0], 0x2fae54, { grad: 0x9be45e, mat: 'cloth' }); for (let i = 0; i < 4; i++) k.bulb(.09, [-.5 + i * .33, .98 + (i % 2) * .16, .2], i % 2 ? P.pink : P.yellow, { mat: 'paint' }); }],
  /* ---- tech ---- */
  tilt: [5.6, 4.6, (k, r) => { pag(k, 5.4, 3.3, 0xffd21f, P.lime, P.sky); k.at({ pos: [0, .5, -.2], rot: [.62, 0, 0] }, () => { k.b([4.2, .16, 2.6], [0, .5, 0], P.yellow); k.h([4, .02, 2.4], [0, .59, 0], P.steelDark); k.at({ pos: [0, .6, 0], rot: [0, Q, 0], scale: 1.05 }, () => car(k, P.red, P.white)); }); k.b([4, .4, 1.6], [0, .2, -.5], P.carbon); for (const x of [-1.6, 1.6]) k.bar([x, .3, -1.2], [x, 1.7, -1], .16, P.chrome); person(k, 2.1, 1.9, r, { shirt: P.lime, pose: 'work', yaw: -2 }); }],
  scales: [5.6, 4.6, (k, r) => { const q = r(); pag(k, 5.4, 3.3, q < .4 ? P.white : q < .7 ? 0x8fdc2c : 0x2f9df0, q < .4 ? P.sky : P.lime, P.yellow); k.b([4, .2, 2.4], [0, .1, 0], P.sky); k.at({ pos: [0, .2, 0], rot: [0, r() < .5 ? Q : -Q, 0], scale: 1.12 }, () => car(k, pick(r, [P.violet, P.teal, P.blue, P.pink]), P.white)); person(k, -2, 1.6, r, { vest: P.lime, shirt: P.white, pose: 'work', yaw: 2.4 }); k.b([.7, 1, .5], [2.2, .5, 1.7], P.carbon); k.decal('w_screen', [.6, .4], [2.2, 1.2, 1.78], P.ink, { mat: 'soft', rot: [-.3, 0, 0] }); }],
  rain: [6, 4.4, (k, r) => {
    const B = 0x1583e0; k.b([5.6, .24, 4], [0, .12, 0], 0x7fd0f2); k.h([5.2, .03, 3.6], [0, .25, 0], 0x3fb2ea, { mat: 'gloss' }); for (const x of [-2.7, 2.7]) for (const z of [-1.8, 1.8]) k.b([.3, 4.1, .3], [x, 2.05, z], B); for (const z of [-1.8, 1.8]) k.b([5.7, .34, .34], [0, 4.1, z], B); for (const x of [-1.8, -.6, .6, 1.8]) { k.b([.22, .2, 3.6], [x, 4.06, 0], P.white); }
    k.b([4.4, .8, .12], [0, 4.75, 1.9], B); k.decal('w_t_rain', [3.6], [0, 4.75, 1.97], B); k.at({ pos: [0, .26, 0], rot: [0, -Q, 0], scale: 1.12 }, () => car(k, P.orange, P.white));
    for (let i = 0; i < 64; i++) { const y = r() * .98; k.bulb(.06, [(r() - .5) * 4.8, y * 3.8 + .1, (r() - .5) * 3.4], 0xe4fbff, { an: FALL + y, mat: [.2, 0, .8], scale: [1, 4.5, 1] }); }
    for (let i = 0; i < 5; i++) k.tor([.2 + r() * .16, .025], [(r() - .5) * 4.4, .29, (r() - .5) * 3.2], P.white, { rot: [Q, 0, 0], tseg: 3, seg: 7 }); }],
  cage: [4.2, 2.6, (k, r) => { k.b([4, .14, 2.4], [0, .07, 0], P.yellow); for (let i = 0; i < 9; i++) { const x = -1.95 + i * .4875; k.h([.07, 2.3, .07], [x, 1.25, 1.15], P.yellow); k.h([.07, 2.3, .07], [x, 1.25, -1.15], P.yellow); } for (const y of [.5, 1.3, 2.36]) { for (const z of [-1.15, 1.15]) k.h([4, .09, .09], [0, y, z], P.yellow); for (const x of [-1.95, 1.95]) k.h([.09, .09, 2.3], [x, y, 0], P.yellow); } for (let i = 0; i < 3; i++) { k.b([1, .7, 1.2], [-1.2 + i * 1.2, .55, 0], P.hv); k.b([1.02, .1, 1.22], [-1.2 + i * 1.2, .94, 0], P.carbon); k.y(.08, .16, [-1.2 + i * 1.2, 1.06, 0], P.lime, { mat: 'glow', an: BLINK + i * .3 }); } k.b([1.5, 1.35, .08], [0, 1.6, 1.24], P.white); k.decal('w_hv', [1.3], [0, 1.6, 1.29], P.white); }],
  easel: [1.5, .9, (k, r) => { k.bar([-.6, 0, .25], [-.15, 2.3, 0], .08, P.wood); k.bar([.6, 0, .25], [.15, 2.3, 0], .08, P.wood); k.bar([0, 0, -.45], [0, 2.2, 0], .08, P.wood); k.b([1.24, 1.6, .08], [0, 1.35, .15], pick(r, [P.sky, P.lime, P.yellow]), { rot: [-.12, 0, 0] }); k.decal('w_check', [1.1, 1.44], [0, 1.35, .2], P.white, { rot: [-.12, 0, 0] }); }],
  sticker: [2.2, .7, (k, r) => { const n = 'w_s_' + pick(r, ['tilt', 'rain', 'brake', 'accu', 'mech']); k.y([.36, .5], .22, [0, .11, 0], P.white, { seg: 12 }); k.y(.09, 1.4, [0, .8, 0], P.steel); k.at({ pos: [0, 2.35, 0], rot: [0, 0, .08] }, () => { k.y(1.06, .16, [0, 0, 0], P.white, { rot: [Q, 0, 0], seg: 20 }); k.geo(new THREE.CircleGeometry(1.0, 22), P.white, { decal: n, pos: [0, 0, .087] }); }); }],
  fence: [3.6, .4, (k, r) => { const c = pick(r, [P.lime, P.sky, P.yellow]); for (const x of [-1.7, 0, 1.7]) { k.h([.1, 1.1, .1], [x, .55, 0], P.white); k.h([.3, .06, .4], [x, .03, 0], P.white); } k.b([3.4, .62, .07], [0, .68, 0], c); k.decal('w_t_' + pick(r, ['watt', 'torque', 'send', 'zip']), [2.4], [0, .68, .045], c); }],
  booth: [3, 1.6, (k, r) => { const c = pick(r, [P.lime, P.sky]); k.b([2.8, 1.05, .9], [0, .52, .2], P.white); k.h([2.8, .18, .02], [0, .7, .66], c); k.b([3, .1, 1.1], [0, 1.1, .2], c); k.decal('w_team', [1.1], [0, .42, .665], 0x58b0dd); person(k, -.6, -.5, r, { vest: P.lime, shirt: P.white }); person(k, .7, -.5, r, { shirt: P.sky, pose: 'wave' }); k.b([.5, .3, .35], [.2, 1.3, .3], P.yellow); k.b([.3, .4, .3], [-1.1, 1.35, .3], P.red); }],
  vest: [1.1, .9, (k, r) => person(k, 0, 0, r, { shirt: P.white, vest: r() < .7 ? P.lime : P.yellow, pose: pick(r, ['work', 'wave', 'idle']), yaw: r() - .5, cap: r() < .4 ? P.sky : 0 })],
  /* ---- paddock ---- */
  trailer: [10.5, 3, (k, r) => {
    const i = k.tn = (k.tn ?? (r() * 5 | 0)) + 1, [c, c2, t] = [[P.orange, P.white, 'w_team'], [P.blue, P.yellow, 'w_t_t42'], [P.red, P.white, 'w_t_t07'], [P.violet, P.pink, 'w_t_ohm'], [P.teal, P.white, 'w_t_t19'], [P.yellow, P.ink, 'w_t_laps']][i % 6];
    k.b([9.6, 2.9, 2.5], [0, 2.3, 0], c, { c: .16 }); k.b([9.64, .55, 2.54], [0, 1.15, 0], c2, { c: .06 }); k.b([9.64, .2, 2.54], [0, 3.35, 0], c2, { c: .05 }); k.b([9.3, .14, 2.2], [0, 3.8, 0], P.white);
    const own = t === 'w_team'; k.decal(t, [own ? 3 : 4.2], [-1.2, 2.4, 1.26], c); k.b([1.1, 2, .06], [3.3, 2, 1.27], P.white); k.h([.7, .6, .02], [3.3, 2.5, 1.31], 0x8fe0ff, { mat: 'gloss' }); for (let j = 0; j < 3; j++) k.h([1, .1, .3], [3.3, .25 + j * .3, 1.7 - j * .18], P.steel);
    for (const x of [-3.2, -2.4, 2]) tyre(k, [x, .42, 1.05], .42, .34, [Q, 0, 0], P.chrome); k.h([9, .3, 2], [0, .75, 0], P.carbon); for (const x of [-2.6, 1.2]) k.b([1, .4, .8], [x, 4.02, 0], P.white);
    k.b([5, .1, 1.7], [-1.6, 3.35, 1.9], c2, { rot: [.16, 0, 0], mat: 'cloth' }); for (const x of [-3.9, .7]) k.h([.08, 3.1, .08], [x, 1.6, 2.65], P.white); }],
  tentA: [4.4, 3.6, (k, r) => { const c = k.tc = ((k.tc ?? (r() * 9 | 0)) + 1) % 9, col = TEAM[c]; popup(k, 4, 3.2, col, P.white, 2.7, TEAM[(c + 3) % 9]); k.at({ pos: [.1, 0, -.2], rot: [0, r() < .5 ? Q : -Q, 0], scale: 1.05 }, () => car(k, col, P.white, { driver: false })); person(k, 1.5, 1.1, r, { shirt: col, pose: 'work', yaw: -2.4 }); crate(k, -1.6, 0, 1.1, .5, P.red); }],
  tentB: [4.2, 3.4, (k, r) => { const c = k.tc = ((k.tc ?? (r() * 9 | 0)) + 1) % 9, col = TEAM[c]; popup(k, 3.8, 3, col, P.white, 2.6, TEAM[(c + 4) % 9]); k.b([3, .1, .9], [0, .85, .6], P.white); for (const x of [-1.3, 1.3]) k.h([.1, .8, .7], [x, .4, .6], P.steelDark); crate(k, -.9, .9, .6, .45, P.sky); k.b([.5, .4, .4], [.2, 1.1, .6], P.orange); k.y(.13, .4, [.9, 1.1, .6], P.red); person(k, -.4, -.4, r, { shirt: col, pose: 'wave' }); person(k, .9, -.4, r, { shirt: col }); k.h([3.6, 1.5, .06], [0, 1.6, -1.4], col, { mat: 'cloth' }); k.decal('w_mark', [1.1], [0, 1.65, -1.36], col); }],
  cooler: [1.7, .8, (k, r) => { const c = pick(r, [P.red, P.blue, P.teal]); k.b([.95, .5, .55], [-.3, .3, 0], c); k.b([1, .14, .6], [-.3, .62, 0], P.white); k.y(.18, .5, [.55, .25, .05], P.orangeHot, { seg: 10 }); k.y(.19, .1, [.55, .54, .05], P.white, { seg: 10 }); }],
  chairs: [2.4, 1, (k, r) => { [-.65, .6].forEach((x, i) => k.at({ pos: [x, 0, 0], rot: [0, (r() - .5) * .8, 0] }, () => { const c = pick(r, TEAM); k.b([.7, .08, .6], [0, .48, 0], c); k.b([.7, .7, .08], [0, .85, -.3], c, { rot: [-.2, 0, 0] }); for (const s of [-1, 1]) { k.bar([s * .34, 0, .3], [s * .34, .7, -.28], .05, P.steel); k.bar([s * .34, 0, -.3], [s * .34, .72, .28], .05, P.steel); } if (i) person(k, 0, -.12, r, { pose: 'sit', y: -.02 }); })); }],
  gen: [1.7, 1, (k) => { k.b([1.6, .8, .85], [0, .62, 0], P.yellow); k.h([1, .4, .02], [-.15, .65, .43], P.ink); for (let i = 0; i < 4; i++) k.h([.9, .04, .04], [-.15, .52 + i * .09, .44], P.yellow); k.b([1.7, .1, .95], [0, .16, 0], P.carbon); k.y(.07, .5, [.6, 1.2, -.2], P.steelDark); for (const x of [-.5, .5]) k.y(.17, .12, [x, .17, .45], P.ink, { rot: [Q, 0, 0] }); k.tube([[-.8, .4, .2], [-1, .1, .5], [-.4, .05, .8]], .04, P.hv, { rseg: 5, seg: 7 }); }],
  umbrella: [2.6, 2, (k, r) => { const c = pick(r, TEAM); k.y(.06, 2.6, [0, 1.3, 0], P.white, { seg: 6 }); k.geo(facet(new THREE.ConeGeometry(1.35, .6, 8)), c, { mat: 'cloth', pos: [0, 2.7, 0] }); k.y(.7, .08, [0, .8, 0], P.white, { seg: 12 }); k.y(.13, .3, [.3, .98, .1], P.red); k.b([.3, .14, .3], [-.25, .9, .2], P.wood); person(k, .85, -.2, r, { pose: 'wave' }); }],
  taco: [4.6, 2.6, (k, r) => { k.b([4.4, 2.3, 2.2], [0, 1.6, 0], P.pink, { c: .2 }); k.b([4.44, .5, 2.24], [0, .8, 0], P.white, { c: .08 }); k.h([2.4, 1, .05], [-.5, 2, 1.1], P.ink); k.b([2.6, .1, .8], [-.5, 2.75, 1.4], P.yellow, { rot: [.35, 0, 0] }); k.b([2.6, .08, .45], [-.5, 1.45, 1.3], P.steel); person(k, -.8, .6, r, { shirt: P.white, cap: P.white, y: .55 }); k.b([3, .75, .14], [0, 3.15, .8], P.yellow); k.decal('w_t_tacos', [2.7], [0, 3.15, .88], P.yellow, {}); for (const x of [-1.4, 1.4]) tyre(k, [x, .4, 1], .4, .3, [Q, 0, 0], P.chrome); k.b([.3, .5, .06], [1.7, 1.7, 1.12], P.yellow); person(k, 1.4, 1.5, r, { yaw: PI }); }],
  cart: [2.8, 1.5, (k, r) => { k.b([2.4, .4, 1.2], [0, .5, 0], P.lime); k.b([.8, .5, 1.1], [.2, .85, 0], P.white); k.b([.1, .7, 1.1], [-.25, 1.15, 0], P.white); k.b([.9, .4, 1.15], [-.8, .85, 0], P.lime); for (const x of [-.8, .9]) for (const z of [-.5, .5]) { tyre(k, [x, .28, z], .28, .22, [Q, 0, 0], P.white); } for (const x of [-.6, .9]) for (const z of [-.5, .5]) k.h([.06, 1.3, .06], [x, 1.4, z], P.ink); k.b([2, .1, 1.35], [.1, 2.1, 0], P.white); person(k, .2, .1, r, { pose: 'sit', y: .42, yaw: Q }); }],
  /* ---- autocross ---- */
  conerow: [3, .8, (k) => { for (let i = 0; i < 4; i++) cone(k, -1.1 + i * .74, 0, 1.15); cone(k, -.7, -.7, 1.15); cone(k, .4, -.7, 1.15); }],
  coneheap: [1.6, 1.3, (k) => { for (const [x, y, z] of [[-.4, 0, .2], [.4, 0, .2], [0, 0, -.4]]) for (let i = 0; i < 4; i++) k.at({ pos: [x, y + i * .16, z] }, () => { k.h([.5, .05, .5], [0, .03, 0], P.orangeHot); k.y([.1, .18], .14, [0, .12, 0], i % 2 ? P.white : P.orangeHot, { seg: 6, open: true }); }); for (const [x, z] of [[-.4, .2], [.4, .2], [0, -.4]]) cone(k, x, z, 1.05, .64); }],
  tyrewall: [5.4, .9, (k, r) => { for (let i = 0; i < 6; i++) { k.at({ pos: [-2.25 + i * .9, 0, 0] }, () => k.lathe([[.38, 0], [.45, .16], [.38, .32], [.45, .48], [.38, .64], [.45, .8], [.36, .95]], [0, 0, 0], [P.red, P.white][i % 2], { mat: 'rubber', seg: 8 })); } k.b([5.4, .16, .7], [0, 1.03, 0], P.white); }],
  hay: [3.4, 1.2, (k, r) => { const c = 0xf0be4a; for (const [x, y] of [[-1.1, 0], [0, 0], [1.1, 0], [-.55, .56], [.55, .56], [0, 1.12]]) { k.b([1.05, .55, .75], [x, y + .28, 0], c, { rot: [0, (r() - .5) * .16, 0], mat: 'cloth' }); for (const s of [-.25, .25]) k.h([.05, .57, .77], [x + s, y + .28, 0], P.orangeDeep); } }],
  timing: [1.4, 1, (k) => { k.b([1, .16, .8], [0, .08, 0], P.ink); k.b([.24, 3.2, .24], [0, 1.6, 0], P.carbon); k.b([.9, 1.9, .3], [0, 2.4, .1], P.carbon); [[P.red, 0], [P.yellow, .33], [P.lime, .66]].forEach(([c, p], i) => { for (const x of [-.2, .2]) k.y(.17, .1, [x, 3 - i * .56, .28], c, { rot: [Q, 0, 0], seg: 10, mat: 'glow', an: BLINK + p }); }); }],
  grand: [9, 4.4, (k, r) => k.at({ pos: [0, 0, 1.6] }, () => stand(k, 8.6, 4, pick(r, [P.orange, P.red, P.teal]), P.white, r))],
  grandL: [9, 2.8, (k, r) => k.at({ pos: [0, 0, .8] }, () => stand(k, 8.6, 3, pick(r, [P.blue, P.violet, P.orange]), P.white, r, false))],
  score: [6, 1.4, (k) => { for (const x of [-2.3, 2.3]) k.b([.34, 4.6, .34], [x, 2.3, -.2], P.steelDark); k.b([6, 3.5, .4], [0, 4.4, 0], P.carbon); k.decal('w_score', [5.6, 3.14], [0, 4.4, .22], P.ink, { mat: [.5, 0, .9] }); k.b([6.2, .3, .6], [0, 6.25, 0], P.orange); for (let i = 0; i < 7; i++) k.bulb(.14, [-2.7 + i * .9, 6.5, .1], P.yellow, { an: BLINK + i * .14 }); }],
  marshal: [1.8, 1, (k, r) => { person(k, 0, 0, r, { shirt: P.white, vest: P.orangeHot, pose: 'cheer', cap: P.white, yaw: .4 }); const g = pick(r, [P.lime, P.yellow, 0]); k.h([.05, 1.4, .05], [.52, 2.2, 0], P.wood); g ? k.cloth(1, .7, [.54, 2.55, 0], [0, .5, 0], g, { nx: 4 }) : k.cloth(1, .7, [.54, 2.55, 0], [0, .5, 0], P.white, { nx: 4, decal: 'w_chk' }); }],
  board: [4.6, .5, (k, r) => { const c = pick(r, [P.orange, P.teal, P.red, P.blue]); k.b([4.5, 1.05, .16], [0, .62, 0], c); k.h([4.5, .1, .2], [0, 1.16, 0], P.white); k.decal('w_t_' + pick(r, ['grip', 'send', 'laps', 'zip', 'watt', 'torque']), [3.2], [0, .62, .09], c); for (const x of [-1.9, 1.9]) k.h([.14, 1.1, .5], [x, .55, -.2], P.steelDark); }],
  flagpole: [1, 1, (k, r) => { const c = pick(r, TEAM); k.y([.05, .09], 7.4, [0, 3.7, 0], P.white, { seg: 6 }); k.ball(.13, [0, 7.45, 0], P.gold); k.cloth(2.2, 1.3, [.05, 6.6, 0], [0, 0, 0], c, { nx: 6 }); }],
  /* ---- endurance ---- */
  pitwall: [6.4, 1.5, (k, r) => { k.b([6.3, 1.1, .3], [0, .55, .3], 0x2a2f55); k.h([6.2, .12, .06], [0, .95, .47], P.teal, { mat: [.5, 0, .8], an: CHASE }); k.h([6.2, .1, .06], [0, .25, .47], ORG, { mat: [.5, 0, .8] }); k.b([5.4, .12, 1.1], [0, 2.7, -.1], P.orange); for (const x of [-2.5, 2.5]) k.h([.12, 2.7, .12], [x, 1.35, -.4], P.white); k.b([4.6, .1, .5], [0, 1.2, -.1], P.carbon); for (let i = 0; i < 4; i++) k.decal('w_screen', [.86, .55], [-1.6 + i * 1.06, 1.75, -.3], P.ink, { mat: [.5, 0, 1.1] }); k.b([4.6, .75, .08], [0, 1.75, -.36], P.carbon); person(k, -1, -.7, r, { shirt: P.orange, cap: P.ink }); person(k, 1.2, -.7, r, { shirt: P.orange, pose: 'wave' }); }],
  charger: [3.6, 1.4, (k, r) => { [-1, 1].forEach((s, i) => { k.b([1, 2.5, .8], [s * .95, 1.25, -.1], P.white, { c: .14 }); k.b([.8, 1, .05], [s * .95, 1.75, .31], P.ink); for (let j = 0; j < 4; j++) k.h([.56, .14, .02], [s * .95, 1.42 + j * .21, .345], j < 3 - i ? P.lime : 0x2b4a3a, { mat: j < 3 - i ? [.5, 0, 2] : 'paint', an: j === 2 - i ? BLINK + i * .4 : 0 }); k.h([1.02, .1, .82], [s * .95, 2.3, -.1], P.teal, { mat: [.5, 0, 1.1] }); k.decal('w_mark', [.5], [s * .95, .75, .31], P.orange, {}); k.tube([[s * .95 + .4, 1.2, .3], [s * .95 + .7, .5, .5], [s * .95 + .3, .12, .6]], .06, P.hv, { rseg: 5, seg: 8 }); }); k.b([3.6, .12, 1.4], [0, .04, 0], 0x3a3f70); }],
  garage: [6.4, 4.4, (k, r) => { const c = k.gc = ((k.gc ?? (r() * 3 | 0)) + 1) % 4, col = [P.orange, P.teal, P.violet, P.pink][c]; k.h([6.3, 4.6, .2], [0, 2.3, -2.1], 0x6a5cc0, { mat: 'soft' }); for (const x of [-3.1, 3.1]) { k.b([.3, 4.6, 4.3], [x, 2.3, 0], 0x5a52b8); const f = Math.sign(x); k.h([.04, .9, 4.1], [x + f * .16, .5, 0], 0x35306a); k.h([.05, .1, 4.1], [x + f * .16, 1, 0], col, { mat: [.5, 0, .9] }); k.decal('w_mark', [1.7], [x + f * .17, 2.6, .2], 0x5a52b8, { rot: [0, f * Q, 0], mat: 'soft' }); } k.b([6.4, .9, 4.5], [0, 4.5, 0], 0x453f96); k.h([5.9, .14, .08], [0, 4.05, 2.27], col, { mat: [.5, 0, 1.1] }); for (const x of [-2.92, 2.92]) k.h([.1, 3.9, .08], [x, 2, 2.2], col, { mat: [.5, 0, 1.1] }); k.decal(['w_team', 'w_t_t19', 'w_t_ohm', 'w_t_t42'][c], [c ? 3.2 : 1.9], [0, 4.55, 2.27], 0x453f96, { mat: [.5, 0, .9] }); k.h([5.8, .05, 4], [0, .04, 0], 0xb4aef0, { mat: 'soft' }); k.h([4, .1, .3], [0, 3.95, 0], P.cream, { mat: [.5, 0, 1.1] }); k.at({ pos: [-.4, .06, .1], rot: [0, r() < .5 ? .9 : -.9, 0], scale: 1.12 }, () => car(k, c ? col : P.orange, P.white)); k.b([1.2, 1, .6], [2.2, .5, -1.6], P.red); k.b([1, 1.8, .5], [-2.3, .9, -1.7], P.white); person(k, 1.9, .8, r, { shirt: col, pose: 'work', yaw: -1.4 }); }],
  flood: [2.4, 1.2, (k) => { k.b([1.2, .4, 1.2], [0, .2, 0], 0x2a2f55); lamp(k, 9.4, 0xfff3d6, 4); }],
  soc: [6.6, 1.6, (k) => { k.b([.5, 3, .5], [-1.8, 1.5, -.2], 0x2a2f55); k.b([.5, 3, .5], [1.8, 1.5, -.2], 0x2a2f55); k.b([6, 2.6, .7], [0, 4.3, 0], P.carbon, { c: .2 }); k.b([.35, 1.2, .5], [3.15, 4.3, 0], P.steel); k.h([5.6, 2.2, .04], [0, 4.3, .34], 0x1b2440); for (let i = 0; i < 6; i++) k.b([.78, 1.9, .1], [-2.3 + i * .92, 4.3, .4], i < 4 ? [P.hv, P.gold, P.lime, P.lime][i] : 0x33406a, { mat: i < 4 ? [.4, 0, 1.7] : 'paint', an: i === 3 ? BLINK : 0 }); k.b([5, .9, .16], [0, 6.2, 0], P.carbon); k.decal('w_t_soc', [4.6], [0, 6.2, .1], P.carbon, { mat: [.5, 0, 1.2] }); k.decal('w_t_pct', [1.5], [1.85, 4.3, .47], 0x33406a, { mat: [.5, 0, 1.4] }); }],
  swap: [5, 2.6, (k, r) => { k.b([4.9, .08, 2.5], [0, .04, 0], P.tealDeep); k.h([4.7, .02, .12], [0, .09, 1.15], P.teal, { mat: [.5, 0, 2] }); k.at({ pos: [-.2, .06, -.1], rot: [0, Q, 0], scale: 1.12 }, () => car(k, P.orange, P.white, { driver: false })); person(k, 1.9, .7, r, { shirt: P.red, pose: 'cheer' }); person(k, -.2, -1.1, r, { shirt: P.white, pose: 'work' }); person(k, -2, .8, r, { shirt: P.orange, pose: 'wave' }); k.b([3.4, .62, .12], [0, 3.1, -1], P.tealDeep); k.decal('w_t_drv', [3.2], [0, 3.1, -.93], P.tealDeep, { mat: [.5, 0, 1.2] }); for (const x of [-1.6, 1.6]) k.h([.1, 3, .1], [x, 1.5, -1.05], P.white); }],
  ledpost: [1, .6, (k, r) => { const c = r() < .5 ? P.hv : P.teal; k.b([.5, .2, .5], [0, .1, 0], 0x2a2f55); k.b([.26, 3, .26], [0, 1.6, 0], 0x2a2f55); k.h([.12, 2.6, .05], [0, 1.65, .14], c, { mat: [.5, 0, .8] }); k.h([.05, 2.6, .12], [.14, 1.65, 0], c, { mat: [.5, 0, .8] }); k.h([.05, 2.6, .12], [-.14, 1.65, 0], c, { mat: [.5, 0, .8] }); }],
};
/** Pagoda tent body used by the tech bays. */
function pag(k, w, h, c, v1, v2) { for (const x of [-1, 1]) for (const z of [-1, 1]) k.h([.14, h, .14], [x * (w / 2 - .4), h / 2, z * (w / 2 - .9)], P.white); k.at({ scale: [1, 1, .8] }, () => { pagodaRoof(k, w, h, 2.5, c); valance(k, w, w, h - .12, v1, P.white, 9); }); k.h([.05, .7, .05], [0, h + 2.7, 0], P.steel); k.cloth(.9, .45, [0, h + 2.8, 0], [0, 0, 0], v2, { amp: .7, nx: 3 }); }

/** Pack named props along one side: front faces at distance x, spread evenly over the 40 m chunk. */
function row(k, s, x, names, r, { z0 = 2, z1 = L - .2, shade } = {}) {
  const list = names.split(' ').filter(Boolean), tot = list.reduce((a, n) => a + (A[n] ? A[n][0] : +n), 0), gap = (z1 - z0 - tot) / Math.max(1, list.length); if (gap < -.05) console.warn('row too long', names, gap.toFixed(2));
  let z = z0 + gap / 2;
  for (const n of list) { const a = A[n]; if (!a) { z += +n + gap; continue; } const [w, d, f] = a; if (shade !== undefined) k.fd('w_shade', d + 1.6, w + 1.2, s * (x + d / 2), -(z + w / 2), shade, .012, k.gk); k.lod = x > 7 || d > 3 ? 1.9 : .62; k.side(s, x + d / 2, -(z + w / 2), () => f(k, r)); k.lod = .62; z += w + gap; }
}
/** Three lane track (checker tint and asphalt grit come from the shader) plus lane lines. */
function track(k, c, line, edge, { m = 'plastic', wide = .16, an = TILE } = {}) {
  k.fl(-3.8, 3.8, 0, -L, c, 0, { mat: m, an }); k.tk = { mat: m, an }; k.tc0 = c;
  for (let z = 1; z < L; z += 4) for (const x of [-1.2, 1.2]) k.fl(x - .07, x + .07, -z, -z - 2, line, .014, { mat: 'paint' });
  for (const s of [-1, 1]) k.fl(s * 3.6 - wide / 2, s * 3.6 + wide / 2, 0, -L, edge, .014, { mat: 'paint' });
}
/** Decal painted on the track, matching its tint. */
const paint = (k, name, w, h, x, z) => k.fd(name, w, h, x, z, k.tc0, .011, k.tk);
const ground = (k, c, x0 = 3.8, x1 = 26, m = 'matte', an = TILE) => { k.gk = { mat: m, an }; for (const s of [-1, 1]) k.fl(s * x0, s * x1, 0, -L, c, -.004, k.gk); };

/* ================= zones ================= */
const SHOP_SIDE = 0xd8c8ae;
function shopShell(k, r, doors) {
  track(k, 0x3f9496, P.cream, P.orange, { m: 'gloss', wide: .22 }); ground(k, SHOP_SIDE, 3.8, 13.4, 'gloss');
  for (const s of [-1, 1]) { k.fl(s * 3.95, s * 4.15, 0, -L, P.yellow, .01, { mat: 'paint' });
    for (const [z0, c] of [[-6, P.orange], [-19, P.teal], [-31, P.orange]]) { for (const z of [z0, z0 - 5]) k.fl(s * 6.4, s * 12.6, z, z - .16, c, .009, { mat: 'paint' }); for (const x of [6.4, 12.6]) k.fl(s * x, s * (x - .16), z0, z0 - 5.16, c, .009, { mat: 'paint' }); for (let i = 0; i < 6; i++) k.shape([[-.5, 0], [-.2, 0], [.1, .5], [-.2, .5]], s * 6.1, z0 - 1 - i * .6, P.ink, .01); }
    for (const z of [-9, -23, -35]) { k.fl(s * 5.6, s * 7.6, z, z - 2.8, P.carbon, .014, { mat: 'rubber' }); k.fl(s * 5.7, s * 7.5, z - .1, z - 2.7, 0x3a4048, .02, { mat: 'rubber' }); }
    for (let i = 0; i < 5; i++) k.side(s, 13.5, -i * 8 - 4, () => {
      const bay = doors.includes(s * (i + 1));
      if (bay) {   // open roller door with sunshine outside
        for (const x of [-3.6, 3.6]) k.h([.8, 8.4, .3], [x, 4.2, 0], P.teal); k.h([6.4, 3.2, .3], [0, 6.8, 0], 0xf3dcb4); k.b([6.6, .8, .8], [0, 5.2, .2], P.orange); for (let j = 0; j < 5; j++) for (const x of [-3.1, 3.1]) k.h([.2, .5, .34], [x, .5 + j, .04], j % 2 ? P.ink : P.yellow);
        k.decal('w_t_bay', [1.7], [0, 6.4, .17], 0xf3dcb4, {}); k.anim(NOCAST, () => { k.h([18, 11, .1], [0, 3.5, -9], 0xffd27a, { mat: [.9, 0, .8], grad: 0xfff6dc }); k.h([18, .06, 9], [0, -.02, -4.6], 0xffcf86, { mat: 'soft' }); k.b([4.6, 2.4, 2], [2, 1.6, -7], P.orange); tree(k, -2.6, -6.5, 1.3, 0x74b23e, 0xd9ea62); });
        k.at({ pos: [0, .013, 3.6] }, () => k.geo(new THREE.PlaneGeometry(6.8, 7), SHOP_SIDE, { decal: 'w_sun', flat: 1, an: TILE, mat: [.5, 0, .28], rot: [-Q, 0, 0] }));
      } else {
        k.h([8, 2.3, .2], [0, 1.15, 0], P.tealDeep); k.h([8, .22, .26], [0, 2.4, 0], P.orange); k.h([8, 6, .2], [0, 5.4, 0], 0xf3dcb4, { grad: 0xffe9c4 }); k.h([.3, 8.4, .4], [-4, 4.2, .05], P.teal);
        if ((i + (s > 0)) % 2) { for (let q = 0; q < 2; q++) for (let w = 0; w < 3; w++) k.h([1.9, 1.15, .06], [-2.2 + w * 2.2, 5 + q * 1.35, .1], 0xfff0c0, { mat: [.3, 0, .75] }); } else { k.b([5.6, 2.7, .12], [0, 4.6, .12], P.orange); k.decal('w_peg', [5.2, 2.5], [0, 4.6, .2], 0xe2b98a); }
      }
    }); }
  // roof: sloped panels with skylights, trusses, ducts, strip lights (no shadows, so the floor stays sunny)
  k.anim(NOCAST, () => {
    for (let i = 0; i < 5; i++) { const z = -i * 8 - 4; for (const s of [-1, 1]) { const m = Math.atan2(2.2, 13.5), len = Math.hypot(13.5, 2.2); k.at({ pos: [s * 6.75, 9.3, z], rot: [0, 0, -s * m] }, () => { k.h([len, .12, 5.2], [0, 0, 1.4], 0x2f8a8e); k.h([len, .12, 2.8], [0, 0, -2.6], 0xfff2c8, { mat: [.5, 0, .85] }); }); k.bar([0, 10.2, z + 2], [s * 13.4, 8, z + 2], .26, P.orange); if (i < 4) for (let q = 0; q < 3; q++) { const x = s * (1.6 + q * 3.2); k.bar([x - s * 1.6, 6.7, z + 2], [x, 9.95 - Math.abs(x) * .163, z + 2], .14, P.orangeHot); k.bar([x, 9.95 - Math.abs(x) * .163, z + 2], [x + s * 1.6, 6.7, z + 2], .14, P.orangeHot); } for (const x of i < 4 ? [2.9, 8.6] : [8.6]) { k.h([.36, .16, 3.4], [s * x, 6.2, z], P.white); k.h([.28, .06, 3.2], [s * x, 6.1, z], 0xfff6df, { mat: [.5, 0, .8] }); for (const q of [-1.3, 1.3]) k.h([.03, 1, .03], [s * x, 6.75, z + q], P.ink); } k.y(.42, 7.8, [s * 11.6, 7.3, z], P.steel, { rot: [Q, 0, 0], seg: 10 }); k.y(.5, .22, [s * 11.6, 7.3, z + 3.6], P.orange, { rot: [Q, 0, 0], seg: 10 }); } if (i < 4) { k.b([27, .28, .28], [0, 6.62, z + 2], P.orange); for (const s of [-1, 1]) { k.b([.9, .8, .5], [s * 13, 6.4, z + 2], P.orange); if (!doors.includes(s * (i + 1))) k.b([.4, 6.2, .5], [s * 13.2, 3.1, z + 2], P.teal); } } }
    k.anim(SPIN, () => { for (let i = 0; i < 5; i++) k.at({ pos: [0, 6.3, -20], rot: [0, i * PI * .4, 0] }, () => k.b([2.9, .07, .42], [1.6, 0, 0], P.white)); k.y(.4, .3, [0, 6.35, -20], P.orange, { seg: 10 }); }); k.y(.08, 1.6, [0, 7.3, -20], P.steelDark);
  });
  for (const [x, z] of [[-9, -9], [8, -26], [-7, -31]]) k.fd('w_oil', 2.2, 2, x, z, SHOP_SIDE, .009, k.gk);
}
const shop = [
  (k, r) => { shopShell(k, r, [-3, 2]); paint(k, 'w_team', 5.4, null, 0, -12); k.arrow(-2.4, -28, P.cream); k.arrow(2.4, -28, P.cream); paint(k, 'w_skid', 1.6, 5, 0, -33);
    row(k, -1, 4.6, 'chest bench worker tyres crates bench2 gas whiteboard pallet chest accu bin', r, { shade: SHOP_SIDE }); row(k, -1, 8.2, 'shelf lift 7 printers shelf tyrerack', r, { shade: SHOP_SIDE });
    row(k, 1, 4.6, 'bench exting chest pallet layup worker drum crates bench2 bin reel tyres', r, { shade: SHOP_SIDE }); row(k, 1, 8.4, 'tyrerack 8 cnc shelf lockers cnc', r, { shade: SHOP_SIDE });
    for (const z of [-10, -26]) { hang(k, -5.6, 6.3, z, 1.7, 2.6, P.orange, 'w_mark'); hang(k, 5.6, 6.3, z - 6, 1.7, 2.6, P.teal, 'w_mark'); } hang(k, 0, 7.2, -30, 5.4, 1.7, P.carbon, 'w_team', P.orange); },
  (k, r) => { shopShell(k, r, [-2, 4]); paint(k, 'w_skid', 1.6, 6, 2.4, -14); k.chev(0, -20, P.orange, 1.1); k.chev(0, -22, P.orange, 1.1); k.chev(0, -24, P.orange, 1.1);
    row(k, -1, 4.6, 'lockers drum pallet crates sofa exting bench worker bin chest tyres pallet reel', r, { shade: SHOP_SIDE }); row(k, -1, 8.4, 'cnc 8 tyrerack shelf printers shelf', r, { shade: SHOP_SIDE });
    row(k, 1, 4.6, 'chest accu bench2 worker tyres crates whiteboard bench pallet bin gas exting', r, { shade: SHOP_SIDE }); row(k, 1, 8.2, 'shelf printers lift tyrerack 7 shelf', r, { shade: SHOP_SIDE });
    k.anim(NOCAST, () => { k.b([13, .5, .5], [0, 7.05, -14], P.yellow); k.b([1.2, .5, .9], [-1.4, 6.7, -14], P.carbon); k.bar([-1.4, 6.6, -14], [-1.4, 6.0, -14], .05, P.ink); for (let i = 0; i < 6; i++) k.h([.5, .52, .52], [-5 + i * 2, 7.05, -14], P.ink); });
    for (const z of [-8, -20, -32]) hang(k, z === -20 ? 5.7 : -5.7, 6.3, z, 1.7, 2.7, z === -20 ? P.orange : P.teal, 'w_mark'); },
  (k, r) => { shopShell(k, r, [-4, 3]); paint(k, 'w_team', 5.4, null, 0, -26); k.arrow(0, -8, P.cream); paint(k, 'w_skid', 1.6, 6, -2.4, -16);
    row(k, -1, 4.6, 'layup worker reel bench crates tyres chest pallet bin bench2 worker whiteboard', r, { shade: SHOP_SIDE }); row(k, -1, 8.4, 'printers tyrerack cnc shelf 7.5 shelf', r, { shade: SHOP_SIDE });
    row(k, 1, 4.6, 'whiteboard drum chest accu pallet bin crates sofa worker bench exting tyres', r, { shade: SHOP_SIDE }); row(k, 1, 8.2, 'lift shelf 7.5 tyrerack printers cnc', r, { shade: SHOP_SIDE });
    k.string([-9, 7.2, -10], [9, 7.2, -10], 18, [P.orange, P.white, P.teal], { sag: 1, s: .6 }); k.string([-9, 7.2, -22], [9, 7.2, -22], 18, [P.teal, P.white, P.orange], { sag: 1, s: .6 });
    for (const z of [-6, -22]) { hang(k, 5.7, 6.3, z, 1.7, 2.7, P.orange, 'w_mark'); hang(k, -5.7, 6.3, z - 8, 1.7, 2.7, P.carbon, 'w_mark', P.orange); } },
];

const TECH_SIDE = 0xb9dce0;
function hall(k, w, h, c, glass) { // barrel vault event hall
  k.b([w, h, 6], [0, h / 2, -3], P.white, { c: .2 }); const arc = (q, f) => Array.from({ length: 11 }, (_, i) => [Math.cos(i / 10 * PI) * w * q, Math.sin(i / 10 * PI) * w * q * f]);
  k.ext(arc(.52, .5), 6.4, [0, h - .1, -2.9], c); k.ext(arc(.46, .48), .1, [0, h - .1, .36], glass, { grad: 0xe6faff, mat: 'gloss' }); for (const a of [.25, .5, .75]) k.bar([0, h - .1, .45], [Math.cos(a * PI) * w * .46, h - .1 + Math.sin(a * PI) * w * .22, .45], .16, P.white);
  k.h([w + .5, .45, .5], [0, h - .15, .2], P.white); const n = Math.floor(w / 2); for (let i = 0; i < n; i++) k.h([1.5, h * .52, .06], [-w / 2 + (i + .5) * w / n, h * .44, .03], glass, { mat: 'gloss', grad: 0xd9f6ff }); k.h([w, .5, .08], [0, .5, .03], c);
}
function techShell(k, r, v) {
  track(k, 0x359ce6, P.white, P.lime, { m: 'plastic', wide: .3 }); ground(k, TECH_SIDE, 3.8, 26);
  for (const s of [-1, 1]) { for (let z = 2; z < L; z += 4) k.fl(s * 3.95, s * 4.35, -z, -z - 2, P.yellow, .01, { mat: 'paint' }); k.fl(s * 11.7, s * 12, 0, -L, P.sky, .01);
    for (let i = 0; i < 4; i++) k.fl(s * 4.4, s * 11.6, -i * 10 - 2.9, -i * 10 - 3.1, P.lime, .01);
    for (let i = 0; i < 2; i++) k.side(s, 17, -10 - i * 20, () => hall(k, 13 + (i + v) % 2 * 3, 5.6 + ((i + v + (s > 0)) % 2) * 2.6, [P.sky, P.lime, P.yellow, P.teal][(i * 2 + v + (s > 0)) % 4], 0x5fc6f4));
    for (let i = 0; i < 4; i++) { const z = -5 - i * 10; k.y(.09, 6.9, [s * 4.4, 3.45, z], P.white, { seg: 6 }); k.y(.15, .7, [s * 4.4, .35, z], P.lime, { seg: 6 }); k.ball(.18, [s * 4.4, 6.95, z], P.yellow); } }
  const rb = [P.sky, P.white, P.lime, P.yellow, P.white, P.orangeHot]; for (let i = 0; i < 3; i++) { const z = -5 - i * 10; k.string([-4.4, 6.8, z], [4.4, 6.8, z], 14, rb, { sag: .7, s: .55 }); if (i < 2) k.string([-4.4, 6.8, z - i * 10], [4.4, 6.8, z - 10 + i * 10], 14, rb, { sag: .7, s: .55 }); for (const s of [-1, 1]) k.string([s * 4.4, 6.8, z], [s * 13, 7.6, z - 3], 8, rb, { sag: 1, s: .5 }); }
}
const tech = [
  (k, r) => { techShell(k, r, 0); paint(k, 'w_team', 5.2, null, 0, -16); k.arrow(-2.4, -30, P.white); k.arrow(2.4, -30, P.white);
    row(k, -1, 5.9, '1 tilt scales rain tilt scales', r, { shade: TECH_SIDE }); row(k, 1, 5.9, '1 rain cage scales tilt cage tilt', r, { shade: TECH_SIDE });
    row(k, -1, 4.55, 'sticker planter vest easel 2 crates fence planter vest cooler 1 easel planter sticker', r, { shade: TECH_SIDE }); row(k, 1, 4.55, 'planter easel cooler vest sticker 1 crates planter fence vest 1 planter exting vest', r, { shade: TECH_SIDE }); },
  (k, r) => { techShell(k, r, 1); k.chev(0, -9, P.lime, 1.2); k.chev(0, -11.2, P.lime, 1.2); k.chev(0, -13.4, P.lime, 1.2);
    row(k, -1, 5.9, '1 cage rain scales tilt cage scales', r, { shade: TECH_SIDE }); row(k, 1, 5.9, '1 scales tilt tilt rain scales', r, { shade: TECH_SIDE });
    row(k, -1, 4.55, 'fence vest planter crates exting sticker 1 planter cooler easel vest planter fence', r, { shade: TECH_SIDE }); row(k, 1, 4.55, 'sticker planter vest fence crates 1 planter easel exting cooler planter sticker vest', r, { shade: TECH_SIDE }); },
];

const GRASS = 0x79c33f, PAD = 0xd8cfbd;
function paddockShell(k, r) {
  track(k, 0x7b8393, P.white, P.yellow, { m: 'matte', wide: .2, an: GRIT });
  for (const s of [-1, 1]) { k.gk = { mat: 'matte', an: TILE }; k.fl(s * 3.8, s * 6.8, 0, -L, GRASS, -.004, k.gk); k.fl(s * 6.8, s * 14, 0, -L, PAD, -.004, k.gk); k.fl(s * 14, s * 26, 0, -L, GRASS, -.004, k.gk); for (let i = 0; i < 10; i++) k.h([.22, .16, 4], [s * 3.9, .06, -i * 4 - 2], i % 2 ? 0xf2ecdf : 0xe2dac8);
    for (let i = 0; i < 18; i++) { const x = s * (i % 2 ? 4.2 + r() * 2.4 : 14.2 + r() * 4), z = -r() * 39; k.bulb(.1, [x, .16, z], pick(r, [P.white, P.yellow, P.pink, P.orangeHot]), { mat: 'paint', an: NOCAST }); if (i % 2) k.y([0, .16], .3, [x + .2, .14, z - .1], 0x4fae35, { seg: 4, an: NOCAST }); }
    for (let i = 0; i < 4; i++) bush(k, s * (14.6 + r()), -4 - i * 10, 1 + r() * .5);
    for (const z of [-10, -30]) { k.y(.1, 6.6, [s * 4.45, 3.3, z], 0x2468e8, { seg: 6 }); k.y([.16, .2], .5, [s * 4.45, .25, z], P.orange, { seg: 8 }); k.ball(.15, [s * 4.45, 6.65, z], P.gold); } }
  const lc = [0xfff0b0, P.orangeHot, 0xfff0b0, P.sky, 0xfff0b0, P.pink]; for (const z of [-10, -30]) { k.string([-4.45, 6.5, z], [4.45, 6.5, z], 10, lc, { bulbs: true, sag: .7 }); if (z === -10) for (const q of [-1, 1]) k.string([q * 4.45, 6.5, z], [-q * 4.45, 6.5, z - 20], 16, lc, { bulbs: true, sag: .8 }); }
}
const paddock = [
  (k, r) => { paddockShell(k, r); paint(k, 'w_oil', 2, 2.4, 2.4, -9); k.arrow(0, -22, P.white, 1.2);
    row(k, -1, 7.8, 'trailer 1 trailer trailer', r, { shade: PAD }); row(k, 1, 7.6, '1 tentA tentB trailer tentA taco tentB', r, { shade: PAD });
    row(k, -1, 4.7, 'tyres cooler chairs planter gen umbrella crates tyres cart pallet chairs cooler', r, { shade: GRASS }); row(k, 1, 4.7, 'chairs tyres pallet cooler gen planter umbrella crates bin chairs tyres', r, { shade: GRASS });
    for (const [s, x, z, c] of [[-1, 15.5, -5, 1.7], [-1, 20, -14, 2.2], [-1, 15.6, -27, 1.8], [-1, 21, -36, 2.3], [1, 16, -9, 2], [1, 21, -20, 2.4], [1, 15.4, -30, 1.7], [1, 22, -38, 2.2]]) tree(k, s * x, z, c, r() < .5 ? 0x3fae4b : 0x2f9e5a, r() < .5 ? 0x9be45e : 0x7fe07a); for (const z of [-13, -27]) k.at({ pos: [-14.6, 0, z] }, () => A.flagpole[2](k, r)); },
  (k, r) => { paddockShell(k, r); paint(k, 'w_skid', 1.7, 6, -2.4, -12); paint(k, 'w_team', 4.6, null, 0, -30);
    row(k, -1, 7.6, '1 tentB tentA taco tentB trailer tentA', r, { shade: PAD }); row(k, 1, 7.8, 'trailer 1 trailer trailer', r, { shade: PAD });
    row(k, -1, 4.7, 'umbrella tyres planter cooler chairs gen crates tyres cart cooler pallet', r, { shade: GRASS }); row(k, 1, 4.7, 'cooler cart tyres planter umbrella chairs gen crates cooler tyres chairs', r, { shade: GRASS });
    for (const [s, x, z, c] of [[1, 15.5, -4, 1.8], [1, 21, -13, 2.3], [1, 15.6, -26, 1.8], [1, 20, -34, 2.2], [-1, 16, -8, 2.1], [-1, 21, -18, 2.4], [-1, 15.6, -29, 1.8], [-1, 21, -37, 2.2]]) tree(k, s * x, z, c, r() < .5 ? 0x3fae4b : 0x2f9e5a, r() < .5 ? 0x9be45e : 0x7fe07a); for (const z of [-12, -28]) k.at({ pos: [14.4, 0, z] }, () => A.flagpole[2](k, r)); },
  (k, r) => { paddockShell(k, r); k.chev(-2.4, -18, P.yellow); k.chev(2.4, -18, P.yellow); paint(k, 'w_oil', 2, 2, -2.4, -32);
    row(k, -1, 7.6, 'tentA trailer tentB tentA trailer', r, { shade: PAD }); row(k, 1, 7.6, 'trailer tentA tentB trailer tentA', r, { shade: PAD });
    row(k, -1, 4.7, 'gen chairs tyres umbrella planter pallet cooler tyres chairs cart crates', r, { shade: GRASS }); row(k, 1, 4.7, 'tyres umbrella cooler crates planter chairs tyres gen pallet chairs', r, { shade: GRASS });
    for (const s of [-1, 1]) for (const [x, z, c] of [[15.6, -6, 1.8], [21, -15, 2.4], [15.8, -23, 2], [21, -32, 2.3]]) tree(k, s * x, z, c, r() < .5 ? 0x3fae4b : 0x2f9e5a, r() < .5 ? 0x9be45e : 0x7fe07a); },
];

const LOT = 0x6f6572, HAY = 0xc9c24e;
function autoShell(k, r) {
  track(k, 0x675f86, P.white, P.white, { m: 'matte', wide: .14, an: GRIT }); for (const s of [-1, 1]) {
    k.fl(s * 3.8, s * 13, 0, -L, LOT, -.004, k.gk = { mat: 'matte', an: GRIT }); k.fl(s * 13, s * 26, 0, -L, HAY, -.004, { an: TILE }); for (let i = 0; i < 20; i++) k.h([.74, .1, 2], [s * 4.16, .03, -i * 2 - 1], i % 2 ? P.white : 0xd8241e);
    for (let i = 0; i < 9; i++) k.fl(s * 9.6, s * 12.8, -i * 4.4 - 2, -i * 4.4 - 2.16, P.yellow, .008, { mat: 'paint' }); k.fl(s * 9.5, s * 9.66, 0, -L, P.yellow, .008, { mat: 'paint' });
    for (let i = 0; i < 13; i++) cone(k, s * 4.86, -1.6 - i * 3.06, 1.12); for (let i = 0; i < 3; i++) k.fd('w_skid', 2, 6, s * (6.6 + i), -6 - i * 12, LOT, .009, { ...k.gk, rz: s * (.3 - i * .3) });
    for (const [x, z, a, b, c] of [[23, -8, 8, 4.6, 9], [22, -28, 7, 3.6, 10]]) k.sph([a, b, c], [s * x, -.6, z], 0xa9b23e, { grad: 0xe8d25a, seg: 12, hseg: 7, mat: 'cloth' });
    for (const [x, z, c] of [[19.4, -4, 1.4], [23, -16, 1.8], [18.6, -20, 1.3], [22.6, -34, 1.7]]) { k.lod = 1.3; tree(k, s * x, z, c, 0x8d8f2e, 0xffc64a); k.lod = .42; } }
}
const auto = [
  (k, r) => { autoShell(k, r); paint(k, 'w_skid', 1.8, 8, 0, -14); k.arrow(-2.4, -30, P.white); k.arrow(2.4, -30, P.white);
    row(k, -1, 8.6, 'grand score grand 3 grandL', r, { shade: LOT }); row(k, 1, 8.6, '3 grandL grand score grand', r, { shade: LOT });
    row(k, -1, 5.6, 'tyrewall marshal conerow hay timing board coneheap conerow tyres', r, { shade: LOT }); row(k, 1, 5.6, 'board coneheap hay marshal conerow tyrewall timing hay conerow', r, { shade: LOT });
    for (const s of [-1, 1]) for (const z of [-11, -31]) k.at({ pos: [s * 7.7, 0, z - (s > 0) * 5] }, () => feather(k, s > 0 ? P.orange : P.teal, 4.6)); },
  (k, r) => { autoShell(k, r); paint(k, 'w_skid', 1.8, 8, -2.4, -26); paint(k, 'w_team', 5, null, 0, -10);
    // timing gantry over the course
    for (const s of [-1, 1]) { k.b([.7, 6, .7], [s * 5.1, 3, -20], P.white); for (let i = 0; i < 3; i++) k.h([.74, .7, .74], [s * 5.1, 1 + i * 1.7, -20], P.orange); } k.b([11.2, 1.7, .7], [0, 6.6, -20], P.orange, { c: .16 }); k.decal('w_t_fin', [6], [0, 6.72, -19.63], P.orange); for (const s of [-1, 1]) k.decal('w_chk', [1.8, 1.2], [s * 4.3, 6.6, -19.63], P.white); for (const y of [5.66, 7.5]) for (let i = 0; i < 8; i++) k.h([1.4, .2, .74], [-4.9 + i * 1.4, y, -20], i % 2 ? P.ink : P.white); for (let i = 0; i < 9; i++) k.bulb(.16, [-4.8 + i * 1.2, 7.8, -19.8], P.gold, { an: BLINK + i * .11 });
    row(k, -1, 8.6, 'score grandL grand grand 3', r, { shade: LOT }); row(k, 1, 8.6, 'grand 3 grandL score grand', r, { shade: LOT });
    row(k, -1, 5.6, 'hay conerow marshal board 3 tyrewall coneheap timing hay', r, { shade: LOT }); row(k, 1, 5.6, 'conerow tyrewall timing 3 hay marshal board coneheap conerow', r, { shade: LOT });
    for (const s of [-1, 1]) for (const z of [-6, -34]) k.at({ pos: [s * 7.7, 0, z] }, () => feather(k, s > 0 ? P.red : P.yellow, 4.6)); },
];

const NIGHT = 0x4d4796, ORG = 0xc8500a;
function tower(k, w, h, d, c, r, lit) { k.b([w, h, d], [0, h / 2, 0], c, { c: .12 }); k.h([w + .3, .4, d + .3], [0, h, 0], lit, { mat: [.5, 0, 1.6] }); const nx = Math.floor(w / 1.25), ny = Math.floor((h - 1.4) / 1.3); k.anim(NOCAST, () => { for (const [f, ry, W0, D0] of [[0, 0, w, d], [1, Q, d, w], [2, -Q, d, w]]) k.at({ rot: [0, ry, 0] }, () => { const n = Math.floor(W0 / 1.25); for (let i = 0; i < n; i++) for (let j = 0; j < ny; j++) if (r() < .62) k.geo(new THREE.PlaneGeometry(.72, .8), r() < .75 ? 0xffd890 : r() < .5 ? 0x8ff5ea : 0xffa0d0, { pos: [-W0 / 2 + (i + .5) * W0 / n, 1.6 + j * 1.3, D0 / 2 + .03], mat: [.4, 0, .7 + r()] }); }); }); }
function enduShell(k, r) {
  track(k, 0x5c62a2, P.white, P.white, { m: 'plastic', wide: .12, an: GRIT }); ground(k, NIGHT, 3.8, 26, 'plastic', GRIT);
  for (const s of [-1, 1]) { const c = s < 0 ? P.teal : ORG; for (let i = 0; i < 10; i++) { k.b([.5, .36, 3.96], [s * 4.12, .16, -i * 4 - 2], 0x2a2f55); k.h([.08, .14, 3.7], [s * 3.86, .2, -i * 4 - 2], c, { mat: [.5, 0, .8], an: CHASE }); k.h([.3, .05, 3.7], [s * 4.12, .36, -i * 4 - 2], c, { mat: [.5, 0, .8], an: CHASE }); }
    for (let i = 0; i < 4; i++) k.fd(s < 0 ? 'w_teal' : 'w_hot', 7, 9, s * 7, -5 - i * 10, NIGHT, .008, { mat: [.5, 0, .4], an: GRIT }); }
  for (const z of [-10, -30]) { const c = z === -10 ? ORG : P.teal, d = z === -10 ? P.teal : ORG; for (const s of [-1, 1]) { k.b([.5, 6, .6], [s * 4.75, 3, z], 0x2a2f55); k.h([.16, 5.4, .06], [s * 4.75, 3, z + .33], c, { mat: [.5, 0, .8] }); k.h([.06, 5.4, .16], [s * 4.47, 3, z], c, { mat: [.5, 0, .8] }); k.at({ pos: [s * 2.42, 6.55, z], rot: [0, 0, -s * .2] }, () => { k.b([5.2, .6, .6], [0, 0, 0], 0x2a2f55); k.h([4.8, .16, .06], [0, 0, .33], c, { mat: [.5, 0, .8] }); k.h([4.8, .06, .2], [0, -.32, 0], d, { mat: [.5, 0, 2] }); }); } k.y(.75, .7, [0, 7.05, z], P.gold, { seg: 6, rot: [Q, 0, 0], mat: 'gold' }); k.y(.4, .74, [0, 7.05, z], d, { seg: 10, rot: [Q, 0, 0], mat: [.5, 0, 1.1] }); }
}
const endurance = [
  (k, r) => { enduShell(k, r); k.arrow(0, -20, P.white, 1.2); paint(k, 'w_team', 5, null, 0, -33);
    row(k, -1, 7.6, 'garage garage garage garage garage', r, { shade: NIGHT }); row(k, 1, 7.4, 'swap grandL 3 soc 2 grandL', r, { shade: NIGHT }); row(k, 1, 5, 'charger 2 charger 12 pitwall 4', r, { shade: NIGHT }); row(k, -1, 5, 'pitwall 7 pitwall 7 pitwall', r, { shade: NIGHT });
    for (const [x, z, w, h, c] of [[-20, -6, 8, 11, 0x4b3f94], [-19, -18, 6, 14, 0x3b4aa0], [-21, -30, 9, 10, 0x5a3f94], [20, -4, 7, 10, 0x3b4aa0], [21, -17, 8, 15, 0x5a3f94], [19.5, -31, 6, 12, 0x4b3f94]]) k.at({ pos: [x, 0, z] }, () => tower(k, w, h, 7, c, r, r() < .5 ? P.hv : P.teal)); for (const [s, z] of [[-1, -20.4], [1, -20]]) k.side(s, 6.4, z, () => A.flood[2](k, r)); },
  (k, r) => { enduShell(k, r); paint(k, 'w_skid', 1.8, 7, 2.4, -12); k.chev(0, -18, ORG, 1.2); k.chev(0, -20.4, ORG, 1.2); k.chev(0, -22.8, ORG, 1.2);
    row(k, -1, 7.4, 'grandL 2 swap soc 3 grandL', r, { shade: NIGHT }); row(k, 1, 7.6, 'garage garage garage garage garage', r, { shade: NIGHT }); row(k, -1, 5, '3 pitwall charger 8 charger 4 pitwall', r, { shade: NIGHT }); row(k, 1, 5, 'pitwall 6 charger 3 pitwall 6 charger', r, { shade: NIGHT });
    for (const [x, z, w, h, c] of [[20, -6, 8, 12, 0x4b3f94], [19, -18, 6, 10, 0x3b4aa0], [21, -30, 9, 15, 0x5a3f94], [-20, -5, 7, 14, 0x3b4aa0], [-21, -18, 8, 10, 0x5a3f94], [-19.5, -31, 6, 13, 0x4b3f94]]) k.at({ pos: [x, 0, z] }, () => tower(k, w, h, 7, c, r, r() < .5 ? P.hv : P.teal)); for (const s of [-1, 1]) k.side(s, 6.4, -20.4, () => A.flood[2](k, r)); },
];
const BUILD = { shop, tech, paddock, autocross: auto, endurance };

/* ================= portals ================= */
function portal(k, id) {
  const [c, c2, c3] = { shop: [P.orange, P.teal, P.cream], tech: [0x1583e0, P.lime, P.yellow], paddock: [P.red, P.yellow, P.white], autocross: [P.orangeHot, P.white, P.ink], endurance: [0x35306a, ORG, P.teal] }[id], glow = id === 'endurance', n = 'w_z_' + id;
  if (id === 'autocross') { // inflatable arch
    const pts = [[-5.4, .1], [-5.4, 2.4], [-5.4, 5], [-4.7, 7.2], [-2.6, 8.4], [0, 8.7], [2.6, 8.4], [4.7, 7.2], [5.4, 5], [5.4, 2.4], [5.4, .1]], cv = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], -.8)));
    for (let i = 0; i < 18; i++) { const seg = new THREE.CatmullRomCurve3([0, .5, 1].map(t => cv.getPointAt((i + t) / 18))); k.geo(new THREE.TubeGeometry(seg, 2, .74, 10), i % 2 ? c2 : c, { mat: 'gloss' }); } for (const s of [-1, 1]) k.b([2, .4, 2], [s * 5.4, .2, -.8], P.ink);
  } else for (const s of [-1, 1]) { k.b([1.5, .5, 1.5], [s * 5.15, .25, 0], P.ink); for (const x of [-.4, .4]) for (const z of [-.4, .4]) k.b([.2, 8, .2], [s * 5.15 + x, 4.2, z], c3); for (let i = 0; i < 6; i++) k.bar([s * 5.15 - .4, .7 + i * 1.2, .42], [s * 5.15 + .4, 1.9 + i * 1.2, .42], .12, c2); k.b([.66, 4, .5], [s * 5.15, 3.1, 0], c); k.decal('w_mark', [.6], [s * 5.15, 4.5, .26], c, glow ? { mat: 'glow' } : {}); k.y(.8, .5, [s * 5.15, 8.5, 0], P.gold, { seg: 6, rot: [Q, 0, 0], mat: 'gold' }); k.y(.38, .54, [s * 5.15, 8.5, 0], P.ink, { seg: 12, rot: [Q, 0, 0] }); }
  k.b([11.6, 2.1, .6], [0, 6.85, .12], c2, { c: .2 }); k.b([11.2, 1.7, .66], [0, 6.85, .14], c, { c: .16, mat: glow ? [.4, 0, .7] : 'paint' }); const h = Math.min(1.28, 9.6 / decalAspect(n)); k.decal(n, [h * decalAspect(n), h], [0, 6.85, .49], c, { mat: glow ? [.4, 0, .7] : 'paint' });
  for (let i = 0; i < 12; i++) for (const y of [5.9, 7.8]) k.bulb(.13, [-5.2 + i * .945, y, .5], glow ? (i % 2 ? P.hv : P.teal) : 0xfff0b0, { an: BLINK + (i % 2) * .5, mat: [.5, 0, 2] });
  if (id === 'shop') for (const s of [-1, 1]) { k.b([20, 9, .8], [s * 16.2, 4.5, -.5], 0xc46a36, { c: .1 }); for (let j = 0; j < 9; j++) k.h([20, .07, .84], [s * 16.2, .9 + j, -.48], 0x9c4f26); k.b([20.4, .8, 1.2], [s * 16.2, 9.2, -.5], P.tealDeep); for (let i = 0; i < 4; i++) { k.b([3, 3, .2], [s * (8.4 + i * 4.6), 4.6, 0], P.cream); k.h([2.6, 2.6, .1], [s * (8.4 + i * 4.6), 4.6, .1], 0xffd98a, { mat: [.4, 0, 1.2] }); k.h([.12, 2.6, .14], [s * (8.4 + i * 4.6), 4.6, .1], P.cream); } }
  if (id === 'tech') { for (const s of [-1, 1]) { k.b([8.2, 9.6, .5], [s * 9.9, 4.8, -.5], 0xf3dcb4, { c: .08 }); k.h([8.2, 2.3, .54], [s * 9.9, 1.15, -.5], P.tealDeep); k.h([8.2, .25, .6], [s * 9.9, 2.4, -.5], P.orange); k.geo(new THREE.CircleGeometry(1.35, 24), 0xf3dcb4, { decal: s < 0 ? 'w_s_mech' : 'w_s_accu', pos: [s * 8, 4.6, -.23] }); k.decal(s < 0 ? 'w_board' : 'w_check', [s < 0 ? 3 : 1.6], [s * 11.4, 4.4, -.23], P.white); for (const y of [.7, 1.7]) k.h([5, .12, .06], [s * 9.9, y, -.2], P.teal); } k.b([28, 1.6, .5], [0, 8.9, -.5], 0xf3dcb4); }
  if (id === 'paddock' || id === 'tech') for (let i = 0; i < 6; i++) { const x = -4.4 + i * 1.76; k.h([.07, 1.9, .07], [x, 8.7, 0], P.white); k.cloth(1.3, .8, [x, 9.2, 0], [0, 0, 0], TEAM[(i * 3 + 1) % 9], { nx: 4 }); }
  if (id === 'endurance') for (const s of [-1, 1]) { k.h([.12, 7.4, .1], [s * 4.68, 4, .5], ORG, { mat: [.5, 0, .8] }); k.h([.12, 7.4, .1], [s * 5.62, 4, .5], P.teal, { mat: [.5, 0, .8] }); }
}
/** The workshop's back wall, only at the very start of a run (for menu cameras that look back). */
function backWall(k) { k.at({ rot: [0, PI, 0] }, () => { k.h([27, 2.3, .3], [0, 1.15, 0], P.tealDeep); k.h([27, .24, .36], [0, 2.4, 0], P.orange); k.h([27, 8, .3], [0, 6.4, 0], 0xf3dcb4, { grad: 0xffe9c4 }); k.b([9.4, 3.7, .2], [0, 5, .16], P.orange, { c: .12 }); k.decal('w_team', [8.4], [0, 5, .28], P.orange); const r = rng(77); for (const [n, x] of [['shelf', -8.6], ['tyrerack', -5], ['lockers', 5], ['shelf', 8.8], ['chest', -2.4], ['bench', .6], ['gas', 3.2]]) k.at({ pos: [x, 0, .9] }, () => A[n][2](k, r)); }); }

/* ================= sky ================= */
const D2R = PI / 180, dir = (az, el, R = 1, o = new THREE.Vector3()) => o.set(Math.sin(az * D2R) * Math.cos(el * D2R), Math.sin(el * D2R), -Math.cos(az * D2R) * Math.cos(el * D2R)).multiplyScalar(R);
const skyU = { uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 0, -1) }, uSize: { value: 3 }, uStars: { value: 0 }, uCl: { value: new THREE.Color() }, uCs: { value: new THREE.Color() }, uTime };
const FOLLOW = 'vec4 wp = modelMatrix * vec4(position, 1.); gl_Position = projectionMatrix * viewMatrix * vec4(wp.xyz + cameraPosition, 1.);', HASH = 'float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }';
const skyMat = (vs, fs, o) => new THREE.ShaderMaterial({ uniforms: skyU, vertexShader: vs, fragmentShader: fs, fog: false, ...o });
function makeSky(group) {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(370, 32, 16), skyMat(`varying vec3 vD; void main() { vD = position; ${FOLLOW} }`, `varying vec3 vD; uniform vec3 uTop, uMid, uHor, uSunC, uSun; uniform float uSize, uStars, uTime; ${HASH}
    void main() { vec3 d = normalize(vD); float e = degrees(asin(clamp(d.y, -1., 1.)));
      vec3 c = mix(uHor, uMid, smoothstep(-3.5, 10., e)); c = mix(c, uTop, smoothstep(6., 30., e));
      if (uStars > .01 && e > 0.) { vec2 g = vec2(degrees(atan(d.x, -d.z)) * cos(d.y), e) * .9; vec2 id = floor(g); float h = hash(id); vec2 q = fract(g) - vec2(.3 + .4 * hash(id + 7.), .3 + .4 * hash(id + 3.)); c += uStars * step(.72, h) * smoothstep(.13 * h, 0., length(q)) * smoothstep(3., 14., e) * (.6 + .4 * sin(uTime * 2. + h * 90.)); }
      float a = degrees(acos(clamp(dot(d, uSun), -1., 1.))); vec2 w = vec2(dot(d, normalize(cross(uSun, vec3(0., 1., 0.)))), d.y - uSun.y); float ray = .5 + .5 * sin(atan(w.y, w.x) * 14. + uTime * .12);
      float gl = smoothstep(uSize + .35, uSize, a) + .62 * exp(-max(0., a - uSize) / 5.) + .1 * ray * exp(-a / 16.);
      c = mix(c, uSunC, clamp(gl, 0., 1.) * smoothstep(-6.5, -1., e)); gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
    }`, { side: THREE.BackSide, depthWrite: false }));
  dome.renderOrder = 10; dome.frustumCulled = false; group.add(dome);
  // clouds: clumps of puffs with flattened bases
  const pos = [], nor = [], idx = [], r = rng(31), ball = new THREE.SphereGeometry(1, 11, 8), bp = ball.attributes.position, v = new THREE.Vector3(), c0 = new THREE.Vector3();
  for (let i = 0; i < 15; i++) { const az = i * 24 + r() * 14 - 8, el = 5 + (i * 7 % 13) + r() * 2, S = 7 + r() * 8; dir(az, el, 262, c0); const rx = Math.cos(az * D2R), rz = Math.sin(az * D2R), n = 5 + (r() * 3 | 0);
    for (let j = 0; j < n; j++) { const t = j / (n - 1) * 2 - 1, R = S * (1.05 - .62 * t * t) * (.85 + r() * .3), ox = t * S * 2, oy = r() * S * .2, b0 = pos.length / 3; for (let q = 0; q < bp.count; q++) { v.fromBufferAttribute(bp, q); nor.push(v.x, v.y, v.z); const y = Math.max(v.y * R * .82 + oy, -S * .22); pos.push(c0.x + rx * ox + v.x * R, c0.y + y, c0.z + rz * ox + v.z * R); } for (const q of ball.index.array) idx.push(b0 + q); } }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); cg.setIndex(idx);
  const clouds = new THREE.Mesh(cg, skyMat(`varying vec3 vN; varying float vE; void main() { vN = mat3(modelMatrix) * normal; vE = position.y; ${FOLLOW} }`, `varying vec3 vN; varying float vE; uniform vec3 uCl, uCs, uHor, uMid, uSun;
    void main() { vec3 n = normalize(vN); float l = n.y * .62 + dot(n, uSun) * .3 + .34; vec3 c = mix(uCs, uCl, smoothstep(.05, .75, l)); c = mix(c, uMid, .12); c = mix(uHor, c, smoothstep(-6., 26., vE) * .9 + .1); gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
    }`)); clouds.renderOrder = 8; clouds.frustumCulled = false; group.add(clouds);
  const bmat = skyMat(`attribute vec3 color; attribute vec4 aFx; varying vec3 vC; varying vec4 vF; varying vec2 vU; varying vec3 vN; void main() { vC = color; vF = aFx; vU = uv; vN = normal; ${FOLLOW} }`, `varying vec3 vC; varying vec4 vF; varying vec2 vU; varying vec3 vN; uniform vec3 uHor, uSun; ${HASH}
    void main() { vec3 c = vC; if (vF.z > .5) c *= .72 + .42 * smoothstep(-.6, .9, dot(normalize(vN), normalize(vec3(uSun.x, .5, .45))));
      if (vF.y > .5) { vec2 id = floor(vU), g = fract(vU); float on = step(.42, hash(id + vF.w)); c = mix(c, hash(id * 1.7 + vF.w) > .22 ? vec3(1., .72, .3) : vec3(.35, 1., .9), on * step(.2, g.x) * step(g.x, .82) * step(.24, g.y) * step(g.y, .8)); if (vF.y > 1.5) { id = floor(vU * vec2(2.2, 1.9)); c = mix(vC, .5 + .5 * cos(6.28 * (hash(id + 3.) + vec3(0., .33, .67))), step(.3, hash(id)) * .85 * step(.25, fract(vU.y * 1.9))); } }
      gl_FragColor = vec4(mix(c, uHor, vF.x), 1.);
      #include <colorspace_fragment>
    }`, { side: THREE.DoubleSide });
  const back = ZONES.map(z => { const m = new THREE.Mesh(backdrop(z.id), bmat); m.renderOrder = 9; m.frustumCulled = false; m.visible = false; group.add(m); return m; });
  return { dome, clouds, back };
}
/** Horizon silhouettes in angular coordinates (degrees), painted far to near. */
function backdrop(id) {
  const p = [], n = [], u = [], col = [], fx = [], C = new THREE.Color(), v = new THREE.Vector3(), r = rng(id.length * 97 + 11);
  const vert = (az, el, R, c, haze, win = 0, uu = 0, vv = 0, seed = 0) => { dir(az, 0, R, v); p.push(v.x, Math.tan(el * D2R) * R, v.z); n.push(0, 0, 1); u.push(uu, vv); C.set(c); col.push(C.r, C.g, C.b); fx.push(haze, win, 0, seed); };
  const quad = (a0, a1, e0, e1, R, c, h0, h1, win = 0, e1b = e1) => { const s = r() * 50, U = (a1 - a0) / .62, V1 = (e1 - e0) / .8, V2 = (e1b - e0) / .8, a = [a0, e0, R, c, h0, win, 0, 0, s], b = [a1, e0, R, c, h0, win, U, 0, s], d = [a1, e1b, R, c, h1, win, U, V2, s], e = [a0, e1, R, c, h1, win, 0, V1, s]; for (const q of [a, b, d, a, d, e]) vert(...q); };
  const ridge = (R, c, base, amp, f, seed, haze, bump = 0) => { const h = (a) => base + amp * (.6 * Math.sin(a * f * D2R + seed) + .4 * Math.sin(a * f * 2.7 * D2R + seed * 2.3)) + bump * Math.abs(Math.sin(a * 41 * D2R + seed)) + bump * .6 * Math.abs(Math.sin(a * 97 * D2R)); const st = bump ? 1.5 : 3; for (let a = -180; a < 180; a += st) quad(a, a + st, -14, h(a), R, c, Math.min(1, haze + .45), haze, 0, h(a + st)); };
  if (id === 'shop') { ridge(330, 0xf0b070, 1, 2, 5, 1, .55); ridge(315, 0x9db55a, -1.5, 1, 7, 2, .45, 1.6); }
  if (id === 'tech') { ridge(335, 0x8cc7f0, 1.5, 2, 5, 1, .5); for (let i = 0; i < 34; i++) { const a = -180 + i * 10.6 + r() * 3, w = 2.6 + r() * 2, h = 1 + r() * 2.4, c = [0xffe06a, 0xffffff, 0xa6e84a, 0x5cb8ff][i % 4]; quad(a - w, a, -12, h - 1.4, 322, c, .7, .15, 0, h + .5); quad(a, a + w, -12, h + .5, 322, c, .8, .34, 0, h - 1.4); quad(a - w, a + w, h - 1.9, h - 1.4, 321, 0xffffff, .3, .15); quad(a - .08, a + .08, h, h + 1.5, 323, 0xffffff, .2, .2); } ridge(312, 0x7fcf62, -2.6, .5, 9, 3, .35, 1.5); }
  if (id === 'paddock') { ridge(340, 0x78b8ec, 2.5, 2.2, 4, 1, .42); ridge(330, 0x5fb87a, 0, 1.4, 6, 4, .4, .6); for (const a of [-66, -17, 46, 118, 190]) { quad(a - 9, a + 9, -12, 5, 325, 0x4a7ab4, .4, .3); quad(a - 8.6, a + 8.6, -8, 3, 324, 0xdfe9f4, .3, .22, 2); quad(a - 10, a + 10, 4.2, 5.4, 323, 0xe8322b, .2, .15, 0, 6.6); for (const x of [-9, -3, 3, 9]) quad(a + x - .15, a + x + .15, -4, 4.8, 322, 0xffffff, .25, .2); } for (const a of [16, -34, 82]) { quad(a - .25, a + .25, -8, 6, 326, 0xffffff, .3, .2); quad(a - 1.9, a + 1.9, 6, 8.6, 325, 0xffffff, .16, .1); quad(a - 1.9, a + 1.9, 6.7, 7.4, 324, P.orange, .1, .1); quad(a - 1.9, a, 8.6, 8.6, 325, P.orange, .1, .1, 0, 9.6); quad(a, a + 1.9, 8.6, 9.6, 325, P.orange, .1, .1, 0, 8.6); } ridge(312, 0x4fb84a, -3, .7, 9, 3, .28, 1.9); }
  if (id === 'autocross') { ridge(345, 0xb98ac0, 3.4, 2, 4, 1.4, .5); ridge(335, 0xd98a6a, 1.4, 1.8, 5, 3, .42); ridge(325, 0xc9a040, -1, 1.4, 7, .4, .34); ridge(312, 0x9a9a34, -3.4, .8, 9, 2, .28, 1.7); }
  if (id === 'endurance') {
    for (const [R, c, h, H, w, hz, wn] of [[345, 0x6a3a9a, 4, 5, 3.4, .34, 0], [330, 0x43308a, 3, 7, 3, .16, 1], [316, 0x2b2468, .5, 5.5, 2.6, .05, 1]]) for (let a = -180; a < 180;) { const W = w * (.7 + r() * .9), t = h + r() * H * (r() < .3 ? 1.5 : .8), k = r(); quad(a, a + W, -12, t, R, c, .55, hz, wn, k > .75 ? t + 1.6 : t); if (k < .22) { quad(a + W * .2, a + W * .8, t, t + 1.5, R, c, hz, hz, wn); quad(a + W * .47, a + W * .53, t + 1.5, t + 4, R, 0xff8a5a, 0, 0); } else if (k < .36) { quad(a, a + W / 2, t, t, R, c, hz, hz, 0, t + 1.8); quad(a + W / 2, a + W, t, t + 1.8, R, c, hz, hz, 0, t); } else if (k < .5) quad(a, a + W, t, t + .3, R, k < .43 ? 0x12e0cc : 0xff7a1a, 0, 0); a += W + (r() < .3 ? r() * 1.6 : .12); }
  }
  let g = new THREE.BufferGeometry(); const F = THREE.Float32BufferAttribute;
  if (id === 'autocross') { // hot-air balloons
    const add = (geo, c, haze) => { geo = geo.toNonIndexed(); const a = geo.attributes; for (let i = 0; i < a.position.count; i++) { p.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i)); n.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i)); u.push(0, 0); C.set(Array.isArray(c) ? c[(i / 6 | 0) % c.length] : c); col.push(C.r, C.g, C.b); fx.push(haze, 0, 1, 0); } };
    [[-15, 9, 7.5, [P.orange, P.white]], [17, 13, 6, [P.teal, P.yellow]], [-31, 14, 5, [P.red, P.gold, P.white]], [5, 14.5, 3.6, [P.violet, P.pink]], [33, 9, 7, [P.blue, P.white, P.sky]], [-6, 5.4, 3, [P.lime, P.teal]], [50, 13, 5.5, [P.orange, P.yellow]], [-52, 8, 6.5, [P.pink, P.white]], [120, 10, 7, [P.teal, P.white]], [180, 11, 8, [P.orange, P.white]], [-120, 12, 6, [P.red, P.white]]].forEach(([az, el, S, cs]) => { const c = dir(az, el, 300), prof = [[.02, 1], [.5, .9], [.86, .56], [1, .1], [.9, -.35], [.6, -.8], [.28, -1.12]].reverse().map(q => new THREE.Vector2(q[0], q[1]));
      const seg = 12, lg = new THREE.LatheGeometry(prof, seg); add(lg.scale(S, S, S).translate(c.x, c.y, c.z), cs.flatMap(q => Array(prof.length - 1).fill(q)), .1); add(new THREE.BoxGeometry(S * .34, S * .3, S * .34).translate(c.x, c.y - S * 1.62, c.z), P.wood, .12); for (const s of [-1, 1]) add(new THREE.BoxGeometry(S * .03, S * .5, S * .03).translate(c.x + s * S * .15, c.y - S * 1.3, c.z), P.ink, .2); });
  }
  g.setAttribute('position', new F(p, 3)); g.setAttribute('normal', new F(n, 3)); g.setAttribute('uv', new F(u, 2)); g.setAttribute('color', new F(col, 3)); g.setAttribute('aFx', new F(fx, 4)); return g;
}

/* ================= world ================= */
const mod = (a, n) => ((a % n) + n) % n, NZ = ZONES.length, PER = Math.round(ZONE_LEN / L);
const zoneIndex = (s) => s < 0 ? 0 : mod(Math.floor(s / ZONE_LEN), NZ);
/** The ZONES entry at track position s (before the start counts as the first zone). */
export const zoneAt = (s) => ZONES[zoneIndex(s)];
const COLS = ['fog', 'hemiSky', 'hemiGround', 'sunColor', 'rim'], NUMS = ['fogNear', 'fogFar', 'hemi', 'sun', 'exposure'];
const mkLook = (l) => ({ sky: l.sky.map(c => new THREE.Color(c)), ...Object.fromEntries(COLS.map(k => [k, new THREE.Color(l[k])])), ...Object.fromEntries(NUMS.map(k => [k, l[k]])) });
const LOOKS = ZONES.map(z => mkLook(ZONE_LOOK[z.id])), SKYS = ZONES.map(z => { const s = SKY[z.id]; return { dir: dir(s.sun[0], s.sun[1]), size: s.sun[2], sunC: new THREE.Color(s.sunC), cl: new THREE.Color(s.cloud[0]), cs: new THREE.Color(s.cloud[1]), stars: s.stars }; });

export function createWorld(scene) {
  makeDecals();
  const group = new THREE.Group(); group.name = 'world'; scene.add(group);
  const cache = new Map(), bake = (key, fn) => { let g = cache.get(key); if (!g) { const k = new W(); fn(k); g = k.build(); cache.set(key, g); } return g; };
  const bakeChunk = (zi, vi) => bake(zi + ':' + vi, (k) => BUILD[ZONES[zi].id][vi](k, rng(zi * 131 + vi * 17 + 5))), bakePortal = (zi) => bake('p' + zi, (k) => portal(k, ZONES[zi].id));
  const todo = []; ZONES.forEach((z, zi) => { BUILD[z.id].forEach((_, vi) => todo.push([zi, vi])); todo.push([zi, -1]); });
  const mesh = (geo) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = depthMat; m.visible = false; group.add(m); return m; };
  const dummy = new THREE.BufferGeometry(), slots = Array.from({ length: SLOTS }, () => ({ i: NaN, mesh: mesh(dummy) })), gate = mesh(dummy), wall = mesh(bake('wall', backWall)); let gateZone = -1;
  const sky = makeSky(group), look = mkLook(ZONE_LOOK[ZONES[0].id]); let idle = 0, drift = 0;
  const variant = (i, zi) => mod(mod(i, PER), BUILD[ZONES[zi].id].length);

  function applyLook(s) {
    const zi = zoneIndex(s), into = mod(s, ZONE_LEN); let a = zi, b = zi, t = 0;   // cross-fade from 35 m before to 15 m after a portal
    if (into > ZONE_LEN - 35 && s > 0) { b = mod(zi + 1, NZ); t = (into - ZONE_LEN + 35) / 50; } else if (into < 15 && s >= ZONE_LEN) { a = mod(zi - 1, NZ); t = (into + 35) / 50; } t = t * t * (3 - 2 * t);
    const A0 = LOOKS[a], B0 = LOOKS[b], P0 = SKYS[a], P1 = SKYS[b];
    for (let i = 0; i < 3; i++) look.sky[i].copy(A0.sky[i]).lerp(B0.sky[i], t); for (const k of COLS) look[k].copy(A0[k]).lerp(B0[k], t); for (const k of NUMS) look[k] = A0[k] + (B0[k] - A0[k]) * t;
    skyU.uTop.value.copy(look.sky[0]); skyU.uMid.value.copy(look.sky[1]); skyU.uHor.value.copy(look.fog); skyU.uSunC.value.copy(P0.sunC).lerp(P1.sunC, t); skyU.uSun.value.copy(P0.dir).lerp(P1.dir, t).normalize(); skyU.uSize.value = P0.size + (P1.size - P0.size) * t; skyU.uStars.value = P0.stars + (P1.stars - P0.stars) * t; skyU.uCl.value.copy(P0.cl).lerp(P1.cl, t); skyU.uCs.value.copy(P0.cs).lerp(P1.cs, t);
    for (let i = 0; i < NZ; i++) { const w = i === a ? 1 - t : i === b ? t : 0, m = sky.back[i]; m.visible = (a === b ? i === a : w > .02); m.position.y = a === b ? 0 : (w - 1) * 75; }
  }
  function update(playerS, dt = 0) {
    uTime.value = (uTime.value + dt) % 3600; drift += dt * .006; sky.clouds.rotation.y = drift;
    const base = Math.floor(playerS / L); let missing = 0, built = 0;
    for (let i = base - BEHIND; i <= base + AHEAD; i++) if (slots[mod(i, SLOTS)].i !== i) missing++;
    const budget = missing > 2 ? SLOTS : 1;   // first frame or a teleport: fill everything at once
    for (let i = base - BEHIND; i <= base + AHEAD; i++) {
      const sl = slots[mod(i, SLOTS)];
      if (sl.i !== i) { const zi = zoneIndex(i * L + 1), vi = variant(i, zi), have = cache.has(zi + ':' + vi); if (!have && built >= budget) { sl.mesh.visible = false; continue; } if (!have) built++; sl.mesh.geometry = bakeChunk(zi, vi); sl.i = i; sl.mesh.visible = true; }
      sl.mesh.position.z = playerS - i * L;
    }
    const gi = Math.ceil((playerS - 14) / ZONE_LEN), gs = gi * ZONE_LEN; gate.visible = gi > 0 && gs - playerS < 175; if (gate.visible) { const zi = mod(gi, NZ); if (gateZone !== zi) { gate.geometry = bakePortal(zi); gateZone = zi; } gate.position.z = playerS - gs - .9; }
    wall.visible = playerS < 45; wall.position.z = playerS + 15;
    if (!built && todo.length && ++idle > 12) { idle = 0; while (todo.length) { const [zi, vi] = todo.shift(); if (cache.has(vi < 0 ? 'p' + zi : zi + ':' + vi)) continue; vi < 0 ? bakePortal(zi) : bakeChunk(zi, vi); break; } }
    applyLook(playerS);
  }
  const reset = () => { for (const s of slots) { s.i = NaN; s.mesh.visible = false; } update(0, 0); };
  /** Build every chunk now (call behind a loading screen). */
  const prewarm = () => { while (todo.length) { const [zi, vi] = todo.shift(); vi < 0 ? bakePortal(zi) : bakeChunk(zi, vi); } return cache.size; };
  const stats = () => Object.fromEntries([...cache].map(([k, g]) => [k, g.index.count / 3]));
  update(0, 0);
  return { group, update, reset, zoneAt, prewarm, look, stats };
}
