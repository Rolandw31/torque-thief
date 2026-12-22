// Particles, wind streaks, landing reticle, energy shield glow. Everything is instanced and preallocated.
import { THREE, Kit, PAL, toy, bendMaterial, ngon } from './art.js';
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
export function createFx(scene) {
  const N = 260, bits = [], k = new Kit();
  k.geo(new THREE.IcosahedronGeometry(.5, 1), 0xffffff, { mat: [.6, 0, .55] });
  const mesh = new THREE.InstancedMesh(k.build(), toy, N); mesh.frustumCulled = false; mesh.castShadow = false;
  for (let i = 0; i < N; i++) { bits.push({ life: 0 }); mesh.setMatrixAt(i, ZERO); mesh.setColorAt(i, C.set(0xffffff)); }
  scene.add(mesh); let head = 0;
  const h = new Kit(); h.ext(ngon(6, .5), .3, [0, 0, 0], 0xffffff, { holes: [ngon(10, .24)], mat: [.3, .4, .5] });
  const nuts = new THREE.InstancedMesh(h.build(), toy, 60); nuts.frustumCulled = false; nuts.castShadow = false; const nb = []; for (let i = 0; i < 60; i++) { nb.push({ life: 0 }); nuts.setMatrixAt(i, ZERO); nuts.setColorAt(i, C.set(PAL.gold)); } scene.add(nuts); let nh = 0;
  const spawn = (list, mesh, i, o) => { Object.assign(list[i], { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 14, size: .15, life: .5, max: .5, grow: 0, spin: 6, scroll: 1 }, o); list[i].max = list[i].life; mesh.setColorAt(i, C.set(o.color ?? 0xffffff)); mesh.instanceColor.needsUpdate = true; };
  const bit = (o) => { spawn(bits, mesh, head, o); head = (head + 1) % N; }, hex = (o) => { spawn(nb, nuts, nh, o); nh = (nh + 1) % 60; };
  const R = (a) => (Math.random() * 2 - 1) * a;

  // wind streaks
  const SN = 46, sg = new THREE.BoxGeometry(.035, .035, 3.4), streak = new THREE.InstancedMesh(sg, bendMaterial(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .5, depthWrite: false })), SN);
  streak.frustumCulled = false; const sp = Array.from({ length: SN }, () => ({ a: Math.random() * 6.28, r: 3.6 + Math.random() * 4, z: -Math.random() * 70 })); scene.add(streak); let wind = 0;
  // landing reticle for the Chief's throws
  const ret = new THREE.Mesh(new THREE.RingGeometry(.62, .92, 6), bendMaterial(new THREE.MeshBasicMaterial({ color: 0xff2a1f, transparent: true, opacity: .9, depthWrite: false }))); ret.rotation.x = -Math.PI / 2; ret.visible = false; ret.renderOrder = 2;
  const dot = new THREE.Mesh(new THREE.CircleGeometry(.3, 6), ret.material); ret.add(dot); scene.add(ret);
  // blob shadow (always on: grounds jumps, and stands in for shadow maps on low quality)
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c2 = cv.getContext('2d'), gr = c2.createRadialGradient(32, 32, 4, 32, 32, 31); gr.addColorStop(0, 'rgba(10,14,30,.62)'); gr.addColorStop(1, 'rgba(10,14,30,0)'); c2.fillStyle = gr; c2.fillRect(0, 0, 64, 64);
  const blobMat = bendMaterial(new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false })), blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const blob = () => { const m = new THREE.Mesh(blobGeo, blobMat); m.renderOrder = 1; scene.add(m); return m; };

  return {
    ret, blob,
    nutPop(x, y, z) { for (let i = 0; i < 4; i++) bit({ x, y, z, vx: R(2.6), vy: 1 + Math.random() * 3, vz: -4 + R(2), size: .1, life: .32, color: i % 2 ? PAL.gold : 0xffffff, g: 6, scroll: 0 }); },
    dust(x, y, z, n = 6, color = 0xe9dcc8, pow = 1) { for (let i = 0; i < n; i++) bit({ x: x + R(.3), y: y + .08, z: z + R(.2), vx: R(1.7) * pow, vy: .5 + Math.random() * 1.2 * pow, vz: R(.8), size: .16 + Math.random() * .16, grow: .5, life: .42, g: 1, color }); },
    spark(x, y, z, n = 8, color = PAL.orangeHot, pow = 1) { for (let i = 0; i < n; i++) bit({ x, y, z, vx: R(4) * pow, vy: 1 + Math.random() * 5 * pow, vz: R(4) * pow - 2, size: .07 + Math.random() * .08, life: .3 + Math.random() * .3, g: 16, color, scroll: .4 }); },
    burst(x, y, z, color, n = 18) { for (let i = 0; i < n; i++) { const a = i / n * 6.283; bit({ x, y, z, vx: Math.cos(a) * 5, vy: Math.sin(a) * 5 + 1, vz: R(1), size: .16, life: .5, g: 5, color: i % 3 ? color : 0xffffff, scroll: 0 }); } },
    spill(x, y, z, n = 14) { for (let i = 0; i < n; i++) hex({ x, y, z, vx: R(4), vy: 4 + Math.random() * 5, vz: R(4), size: .34, life: 1.1, g: 18, color: i % 3 ? PAL.gold : PAL.chrome, spin: 12 }); },
    confetti(x, y, z) { const c = [PAL.orangeHot, PAL.teal, PAL.yellow, 0xffffff, PAL.sky]; for (let i = 0; i < 40; i++) bit({ x: x + R(.5), y, z, vx: R(5), vy: 5 + Math.random() * 6, vz: R(4), size: .14, life: 1.2, g: 11, color: c[i % 5], scroll: 0 }); },
    setWind(v) { wind = v; },
    update(dt, move) {
      const step = (list, mesh, n) => { let any = false; for (let i = 0; i < n; i++) { const b = list[i]; if (b.life <= 0) continue; any = true; b.life -= dt; if (b.life <= 0) { mesh.setMatrixAt(i, ZERO); continue; }
        b.vy -= b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt + move * b.scroll; if (b.y < .05 && b.vy < 0) { b.vy *= -.45; b.y = .05; }
        const u = b.life / b.max, s = b.size * (b.grow ? (1 + (1 - u) * b.grow * 4) * Math.min(1, u * 2.2) : Math.min(1, u * 2.5)); const r = (b.max - b.life) * b.spin + i;
        mesh.setMatrixAt(i, M.compose(P.set(b.x, b.y, b.z), Q.setFromEuler(E.set(r, r * .7, r * .3)), S.set(s, s, s))); } if (any) mesh.instanceMatrix.needsUpdate = true; };
      step(bits, mesh, N); step(nb, nuts, 60);
      streak.visible = wind > .02; if (streak.visible) { streak.material.opacity = wind * .55; for (let i = 0; i < SN; i++) { const s = sp[i]; s.z += move * 1.6 + dt * 14; if (s.z > 8) { s.z = -60 - Math.random() * 20; s.a = Math.random() * 6.28; } P.set(Math.cos(s.a) * s.r, Math.max(.4, 2.6 + Math.sin(s.a) * s.r * .8), s.z); streak.setMatrixAt(i, M.compose(P, Q.identity(), S.set(1, 1, 1))); } streak.instanceMatrix.needsUpdate = true; }
    },
  };
}
