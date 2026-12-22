// The two heroes. Each is ONE skinned mesh (all Kit geometry, merged, weighted to a real joint hierarchy) plus the
// torque wrench, so a full character is 2 draw calls and elbows, knees, cloth, tails, ears and faces can all bend.
// Model space = bind pose: feet on y=0, facing -Z, arms straight down. The character's right side is +X.
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE, Kit, PAL, toy, registerDecal, DISPLAY_FONT, ngon } from './art.js';

/* ---------- maths ---------- */
const { sin, cos, tan, PI, min, max, abs, exp, sqrt, acos, floor, ceil, atan2, sign, pow, hypot } = Math, TAU = PI * 2, D = PI / 180;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const near = (x, y, z, a, b, c, r) => exp(-((x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2) / (r * r));
const bell = (x, c, w) => exp(-(((x - c) / w) ** 2));
/** Periodic Catmull-Rom through evenly spaced keys, p in cycles. */
const cyc = (k, p) => {
  const n = k.length, f = (p - floor(p)) * n, i = floor(f), t = f - i, a = k[(i + n - 1) % n], b = k[i % n], c = k[(i + 1) % n], d = k[(i + 2) % n];
  return b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
};
/** Smooth curve through [x, y] keys, flat past the ends. */
const curve = (k) => {
  const n = k.length, m = k.map((_, i) => (k[min(n - 1, i + 1)][1] - k[max(0, i - 1)][1]) / (k[min(n - 1, i + 1)][0] - k[max(0, i - 1)][0]));
  return (x) => {
    if (x <= k[0][0]) return k[0][1]; if (x >= k[n - 1][0]) return k[n - 1][1];
    let i = 0; while (x > k[i + 1][0]) i++;
    const h = k[i + 1][0] - k[i][0], t = (x - k[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return k[i][1] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + k[i + 1][1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
  };
};
const V3 = (a) => new THREE.Vector3(...a);

/* ---------- sculpting helpers (everything still goes through Kit) ---------- */
/** Parametric surface fn(u, v, out). Outward normal is dP/du x dP/dv. */
function surf(fn, nu, nv, flip = false) {
  const pos = [], nor = [], uv = [], ix = [], p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), e = 2e-3;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, w = clamp(v, .012, .988); fn(u, v, p);
    fn(u + e, w, a); fn(u - e, w, b); fn(u, w + e, c); fn(u, w - e, d); a.sub(b).cross(c.sub(d)).normalize(); if (flip) a.negate();
    pos.push(p.x, p.y, p.z); nor.push(a.x, a.y, a.z); uv.push(u, v);
    if (i < nu && j < nv) { const q = j * (nu + 1) + i, r = q + nu + 1; flip ? ix.push(q, r, q + 1, q + 1, r, r + 1) : ix.push(q, q + 1, r, q + 1, r + 1, r); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g._uv = uv.slice(); return g;
}
/** Clay ball: an evenly tessellated sphere pushed around by fn(dir, out). */
function sculpt(n, fn) {
  let g = new THREE.BoxGeometry(2, 2, 2, n, n, n); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position, d = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { d.fromBufferAttribute(p, i); d.set(tan(d.x * PI / 4), tan(d.y * PI / 4), tan(d.z * PI / 4)).normalize(); fn(d, o); p.setXYZ(i, o.x, o.y, o.z); }
  g.computeVertexNormals(); return g;
}
/** Recolour a surf() part along its own u,v (call after k.geo). */
const shade = (g, col, f) => { const c = g.attributes.color, q = new THREE.Color(col), w = new THREE.Color(); for (let i = 0; i < c.count; i++) { w.fromBufferAttribute(c, i).lerp(q, clamp(f(g._uv[i * 2], g._uv[i * 2 + 1]))); c.setXYZ(i, w.r, w.g, w.b); } };
/** Fat rounded tuft of fur swept along a -> b -> c. n = which way is "off the head". */
function tuft(k, a, b, c, r, n, col, col2, { seg = 6, rings = 5, flat = .72, fat = .36, root = .6, end = .72, mat = [.42, 0, 0] } = {}) {
  const A = V3(a), B = V3(b), C = V3(c), T = new THREE.Vector3(), N = new THREE.Vector3(), X = new THREE.Vector3(), nn = V3(n);
  const g = surf((u, v, o) => {
    const w = 1 - v; T.set(0, 0, 0).addScaledVector(B, 2 * (w - v)).addScaledVector(A, -2 * w).addScaledVector(C, 2 * v).normalize();
    N.copy(nn).addScaledVector(T, -nn.dot(T)).normalize(); X.crossVectors(T, N);
    const R = r * (v < fat ? lerp(root, 1, sin(v / fat * PI / 2)) : pow(max(0, cos((v - fat) / (1 - fat) * PI / 2)), end));
    o.set(0, 0, 0).addScaledVector(A, w * w).addScaledVector(B, 2 * w * v).addScaledVector(C, v * v).addScaledVector(N, cos(u * TAU) * R * flat).addScaledVector(X, sin(u * TAU) * R);
  }, seg, rings);
  k.geo(g, col, { mat }); if (col2 !== undefined) shade(g, col2, (u, v) => ss(.25, 1, v) * (.55 + .45 * cos(u * TAU)));
}
/** Barrel body: superellipse rings with separate front and back depth. th = 0 is the back (+Z), PI the front. */
function barrel(rx, zf, zb, ex = 1) {
  const sp = (x) => sign(x) * pow(abs(x), ex);
  return (th, y, off, o) => { const s = sin(th), c = cos(th), X = rx(y), Z = (c > 0 ? zb : zf)(y); o.set(sp(s) * (X + off), y, sp(c) * (Z + off)); return o; };
}
/** A decal (or band) that hugs a barrel. */
const wrap = (B, th, y0, y1, half, off, nu = 10, nv = 4) => surf((u, v, o) => B(th + (u * 2 - 1) * half, lerp(y0, y1, v), off, o), nu, nv);
/** Flat strap swept along points P(u) with outward N(u): w = half width, t = half thickness. */
const strap = (P, N, w, t, nu, nv = 6) => {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), s = new THREE.Vector3(), e = 1e-3;
  return surf((u, v, o) => { P(u - e, a); P(u + e, b); b.sub(a).normalize(); N(u, n); n.addScaledVector(b, -n.dot(b)).normalize(); s.crossVectors(b, n); P(u, o); const q = v * TAU, c = cos(q), d = sin(q); o.addScaledVector(n, sign(c) * pow(abs(c), .5) * t).addScaledVector(s, sign(d) * pow(abs(d), .5) * w); }, nu, nv, true);
};

/* ---------- rig: bones declared at absolute bind positions, parts weighted to them ---------- */
class Rig {
  constructor() { this.defs = []; this.ix = {}; this.geos = []; }
  bone(name, parent, pos, o = {}) { this.ix[name] = this.defs.length; this.defs.push({ name, parent, pos, rot: o.rot || [0, 0, 0], scale: o.scale || [1, 1, 1] }); return this; }
  /** w: bone name, or (x,y,z) => [bone, weight, ...]. paint(x,y,z,color,nx,ny,nz) recolours vertices. */
  add(w, fn, paint) {
    const k = new Kit(); fn(k); const g = k.build(), p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), c = new THREE.Color(), ca = g.attributes.color, no = g.attributes.normal;
    for (let i = 0; i < n; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = typeof w === 'string' ? [w, 1] : top4(w(x, y, z)); let sum = 0;
      for (let j = 0; j < l.length; j += 2) sum += l[j + 1];
      for (let j = 0; j < l.length && j < 8; j += 2) { if (this.ix[l[j]] === undefined) throw new Error('no bone ' + l[j]); si[i * 4 + j / 2] = this.ix[l[j]]; sw[i * 4 + j / 2] = l[j + 1] / sum; }
      if (paint) { c.fromBufferAttribute(ca, i); paint(x, y, z, c, no.getX(i), no.getY(i), no.getZ(i)); ca.setXYZ(i, c.r, c.g, c.b); }
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); this.geos.push(g); (this.log ||= []).push([typeof w === 'string' ? w : 'mix', g.index.count / 3]); return this;
  }
  finish() { this.geo = mergeGeometries(this.geos, false); this.geo.userData.parts = this.log; this.geos.forEach(g => g.dispose()); this.geos = []; return this; }
  spawn() {
    const w = this.defs.map(d => new THREE.Matrix4().compose(V3(d.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...d.rot)), V3(d.scale)));
    const list = this.defs.map((d, i) => { const b = new THREE.Bone(), m = d.parent ? w[this.ix[d.parent]].clone().invert().multiply(w[i]) : w[i].clone(); b.name = d.name; m.decompose(b.position, b.quaternion, b.scale); b.rest = b.position.clone(); return b; });
    this.defs.forEach((d, i) => d.parent && list[this.ix[d.parent]].add(list[i])); list[0].updateMatrixWorld(true);
    const mesh = new THREE.SkinnedMesh(this.geo, toy); mesh.add(list[0]); mesh.bind(new THREE.Skeleton(list)); mesh.castShadow = mesh.receiveShadow = true;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.6); mesh.boundingBox = new THREE.Box3(new THREE.Vector3(-2, -1, -2), new THREE.Vector3(2, 3, 2));
    return { mesh, bones: Object.fromEntries(list.map(b => [b.name, b])) };
  }
}
const top4 = (l) => { if (l.length <= 8) return l; const p = []; for (let i = 0; i < l.length; i += 2) p.push([l[i], l[i + 1]]); return p.sort((a, b) => b[1] - a[1]).slice(0, 4).flat(); };
/** Weight ramp along a vertical limb: [[bone, yBottom], ..., [bone]] from the top down. */
const limb = (list, soft) => (x, y) => { const r = []; let left = 1; for (const [b, y0] of list) { const w = y0 === undefined ? 1 : ss(y0 - soft, y0 + soft, y); r.push(b, left * w); left *= 1 - w; if (left < 1e-4) break; } return r; };

/* ---------- decals ---------- */
const hexBolt = (c, x, y, r, ring, bolt, hole) => {
  c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(x + cos(i * PI / 3) * r, y + sin(i * PI / 3) * r); c.closePath(); c.fillStyle = ring; c.fill();
  c.beginPath(); c.arc(x, y, r * .68, 0, TAU); c.fillStyle = hole; c.fill();
  c.beginPath(); for (const [a, b] of [[.18, -.66], [-.40, .10], [-.06, .10], [-.20, .66], [.40, -.14], [.06, -.14]]) c.lineTo(x + a * r, y + b * r); c.closePath(); c.fillStyle = bolt; c.fill();
};
let inked = false;
function inkDecals() {
  if (inked) return; inked = true;
  const INK = '#3a1712', GUM = '#6b1a22', TNG = '#ff8a90', FANG = '#fffaf0';
  registerDecal('ch_back', 320, 206, (c, w, h) => {   // back of the Chief's coverall
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const word = (t, y, px, fit) => { c.save(); c.font = `${px}px ${DISPLAY_FONT}`; c.translate(w / 2, y); c.scale(min(1, fit / c.measureText(t).width), 1); c.strokeStyle = '#4a1d08'; c.lineWidth = 11; c.strokeText(t, 0, 0); c.fillStyle = '#fff3d6'; c.fillText(t, 0, 0); c.restore(); };
    word('CHIEF MO', 40, 66, 300); c.fillStyle = '#4a1d08'; for (const s of [-1, 1]) for (const i of [0, 1]) c.fillRect(w / 2 + s * 98 - 48, 96 + i * 19, 96, 9);
    hexBolt(c, w / 2, 108, 41, '#4a1d08', '#ffd21f', '#fff3d6'); word('SHOP BOSS', 178, 44, 262);
  });
  /* irises: honey for the ferret, dark walnut for the bear */
  const iris = (name, n, stops, pup, ring) => registerDecal(name, n, n, (c) => { const m = n / 2, g = c.createRadialGradient(m, m * 1.35, n * .04, m, m, m - 1); stops.forEach(([a, b]) => g.addColorStop(a, b)); c.fillStyle = g; c.beginPath(); c.arc(m, m, m - 1, 0, TAU); c.fill(); if (ring) { c.strokeStyle = ring; c.lineWidth = 2; for (let i = 0; i < 22; i++) { const a = i / 22 * TAU; c.beginPath(); c.moveTo(m + cos(a) * n * .30, m + sin(a) * n * .30); c.lineTo(m + cos(a) * n * .40, m + sin(a) * n * .40); c.stroke(); } } c.fillStyle = '#120a06'; c.beginPath(); c.arc(m, m * .96, n * pup, 0, TAU); c.fill(); });
  iris('ch_irisF', 128, [[0, '#ffd46a'], [.45, '#e8942a'], [.84, '#8a4312'], [1, '#2c1408']], .27, 'rgba(255,232,160,.45)'); iris('ch_irisM', 80, [[0, '#a8642c'], [.55, '#6b3617'], [1, '#22100a']], .25);
  /* ferret mouths: a little split lip under the nose, one fang either side */
  const M = 144, N = 104, line = (c, f, lw = 6) => { c.strokeStyle = INK; c.lineWidth = lw; c.lineCap = c.lineJoin = 'round'; c.beginPath(); f(); c.stroke(); };
  const fang = (c, x, y, w, l) => { c.fillStyle = FANG; c.beginPath(); c.moveTo(x - w, y); c.lineTo(x + w, y); c.quadraticCurveTo(x + w * .5, y + l * .7, x, y + l); c.quadraticCurveTo(x - w * .5, y + l * .7, x - w, y); c.fill(); };
  const lip = (c, w, h, x0, y0, d) => { c.moveTo(w * x0, h * y0); c.bezierCurveTo(w * (x0 + .10), h * (y0 + d), w * .43, h * (y0 + d), w * .5, h * (y0 - .02)); c.bezierCurveTo(w * .57, h * (y0 + d), w * (.90 - x0), h * (y0 + d), w * (1 - x0), h * y0); };
  const open = (c, w, h, x0, y0, d, bot) => { c.beginPath(); lip(c, w, h, x0, y0, d); c.bezierCurveTo(w * (.98 - x0), h * bot, w * (x0 + .02), h * bot, w * x0, h * y0); c.closePath(); };
  const stem = (c, w, h, y) => line(c, () => { c.moveTo(w / 2, 0); c.lineTo(w / 2, h * y); }, 5);
  registerDecal('ch_grin', M, N, (c, w, h) => { stem(c, w, h, .24); open(c, w, h, .10, .20, .20, 1.10); c.fillStyle = GUM; c.fill(); c.save(); c.clip(); c.fillStyle = TNG; c.beginPath(); c.ellipse(w / 2, h * .86, w * .20, h * .22, 0, 0, TAU); c.fill(); for (const s of [-1, 1]) fang(c, w / 2 + s * w * .235, h * .27, 10, 31); c.restore(); line(c, () => { lip(c, w, h, .10, .20, .20); c.bezierCurveTo(w * .88, h * 1.10, w * .12, h * 1.10, w * .10, h * .20); }); });
  registerDecal('ch_smile', M, N, (c, w, h) => { stem(c, w, h, .34); for (const s of [1]) fang(c, w / 2 + s * w * .20, h * .46, 9, 26); line(c, () => lip(c, w, h, .13, .28, .30), 7); });
  registerDecal('ch_oh', M, N, (c, w, h) => { stem(c, w, h, .16); const o = () => c.ellipse(w / 2, h * .55, w * .17, h * .38, 0, 0, TAU); c.beginPath(); o(); c.fillStyle = GUM; c.fill(); c.save(); c.clip(); c.fillStyle = TNG; c.beginPath(); c.ellipse(w / 2, h * .92, w * .15, h * .2, 0, 0, TAU); c.fill(); for (const s of [-1, 1]) fang(c, w / 2 + s * 12, h * .18, 7, 21); c.restore(); line(c, o); });
  registerDecal('ch_busted', M, N, (c, w, h) => { stem(c, w, h, .36); const o = () => { c.moveTo(w * .20, h * .66); c.bezierCurveTo(w * .28, h * .30, w * .42, h * .44, w * .5, h * .36); c.bezierCurveTo(w * .58, h * .44, w * .72, h * .30, w * .80, h * .66); c.bezierCurveTo(w * .70, h * .56, w * .60, h * .72, w * .5, h * .62); c.bezierCurveTo(w * .40, h * .72, w * .30, h * .56, w * .20, h * .66); c.closePath(); }; c.beginPath(); o(); c.fillStyle = GUM; c.fill(); c.save(); c.clip(); for (const s of [-1, 1]) fang(c, w / 2 + s * w * .16, h * .38, 9, 24); c.restore(); line(c, o); });
  /* bear mouths; the snaggle tooth is modelled, not drawn */
  const J = 132, K = 92;
  registerDecal('ch_bark', J, K, (c, w, h) => { stem(c, w, h, .20); const o = () => { c.moveTo(w * .12, h * .30); c.quadraticCurveTo(w * .5, h * .02, w * .88, h * .30); c.bezierCurveTo(w * .90, h * 1.12, w * .10, h * 1.12, w * .12, h * .30); c.closePath(); }; c.beginPath(); o(); c.fillStyle = '#54141a'; c.fill(); c.save(); c.clip(); c.fillStyle = '#f2707a'; c.beginPath(); c.ellipse(w / 2, h * .84, w * .24, h * .22, 0, 0, TAU); c.fill(); c.restore(); line(c, o); });
  registerDecal('ch_beam', J, K, (c, w, h) => { stem(c, w, h, .24); open(c, w, h, .08, .16, .18, 1.12); c.fillStyle = '#54141a'; c.fill(); c.save(); c.clip(); c.fillStyle = FANG; c.beginPath(); c.roundRect(w * .14, -4, w * .72, h * .52, 12); c.fill(); c.restore(); line(c, () => { lip(c, w, h, .08, .16, .18); c.bezierCurveTo(w * .90, h * 1.12, w * .10, h * 1.12, w * .08, h * .16); }); });
  registerDecal('ch_grump', J, K, (c, w, h) => { stem(c, w, h, .36); line(c, () => { c.moveTo(w * .16, h * .70); c.bezierCurveTo(w * .26, h * .34, w * .42, h * .36, w * .5, h * .38); c.bezierCurveTo(w * .58, h * .36, w * .74, h * .34, w * .84, h * .70); }, 8); });
  registerDecal('ch_mark', 104, 104, (c) => hexBolt(c, 52, 52, 50, '#ffffff', '#ffd21f', '#1d2126'));
  registerDecal('ch_dial', 104, 104, (c) => {
    c.fillStyle = '#fffdf6'; c.beginPath(); c.arc(52, 52, 52, 0, TAU); c.fill(); c.lineWidth = 9; c.strokeStyle = '#2fb457'; c.beginPath(); c.arc(52, 52, 36, PI * .75, PI * 1.5); c.stroke(); c.strokeStyle = '#ff6a00'; c.beginPath(); c.arc(52, 52, 36, PI * 1.5, PI * 2.25); c.stroke();
    c.strokeStyle = '#1d2126'; c.lineWidth = 4; for (let i = 0; i <= 8; i++) { const a = PI * .75 + i / 8 * PI * 1.5; c.beginPath(); c.moveTo(52 + cos(a) * 41, 52 + sin(a) * 41); c.lineTo(52 + cos(a) * 49, 52 + sin(a) * 49); c.stroke(); }
    c.strokeStyle = '#e8322b'; c.lineWidth = 7; c.lineCap = 'round'; c.beginPath(); c.moveTo(46, 62); c.lineTo(74, 26); c.stroke(); c.fillStyle = '#1d2126'; c.beginPath(); c.arc(52, 54, 9, 0, TAU); c.fill();
    c.font = `13px ${DISPLAY_FONT}`; c.textAlign = 'center'; c.fillText('N·m', 52, 86);
  });
  registerDecal('ch_watt', 200, 76, (c, w, h) => { c.transform(1, 0, -.14, 1, 6, 0); c.font = `66px ${DISPLAY_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; const m = min(1, 178 / c.measureText('WATT').width); c.translate(w / 2, h / 2 + 3); c.scale(m, 1); c.fillStyle = '#fffaf0'; c.fillText('WATT', 0, 0); });
}

/* ---------- the prize: one very big torque wrench. Along +Y, drive and dial face +Z, balance point at the origin ---------- */
let wrenchGeo;
function wrenchMesh() {
  if (!wrenchGeo) {
    inkDecals(); const k = new Kit(), S = 12, H = .40, fz = [PI / 2, 0, 0];
    k.lathe([[0, -.036], [.074, -.036], [.090, -.022], [.090, .022], [.074, .036], [.050, .036]], [0, H, 0], PAL.chrome, { mat: 'metal', seg: 20, rot: fz });
    k.cyl([.054, .054, .012], [0, H, .034], PAL.orangeHot, { mat: 'gloss', seg: 14, rot: fz }); k.cyl([.040, .044, .022], [0, H, .044], PAL.steelDark, { mat: 'metal', seg: 10, rot: fz });
    k.box([.048, .048, .062], [0, H, .078], PAL.chrome, { mat: 'metal', r: 0, rot: [0, 0, PI / 4] }); k.cyl([.012, .012, .004], [0, H, .111], PAL.steelDark, { mat: 'metal', seg: 8, rot: fz });
    k.lathe([[.032, -.14], [.032, .15], [.036, .20], [.054, .28], [.060, .35]], [0, 0, 0], PAL.chrome, { mat: 'metal', seg: S });
    k.box([.074, .12, .040], [0, .285, 0], PAL.steel, { mat: 'metal', r: .012, seg: 1 });
    k.lathe([[.060, -.036], [.080, -.022], [.080, .030], [.066, .034], [.066, .024], [0, .024]], [0, .115, .036], PAL.carbon, { mat: 'gloss', seg: 16, rot: fz });
    k.tor([.074, .010], [0, .115, .066], PAL.chrome, { mat: 'metal', seg: 16, tseg: 4 }); k.decal('ch_dial', [.134, .134], [0, .115, .0625], PAL.carbon, { mat: 'gloss' });
    k.lathe([[0, -.52], [.030, -.52], [.043, -.505], [.045, -.47], [.040, -.462]], [0, 0, 0], PAL.carbon, { mat: 'gloss', seg: S });
    const g = [[.038, -.464]]; for (let i = 0; i < 5; i++) { const y = -.450 + i * .055; g.push([.048, y + .018], [.041, y + .048]); } g.push([.048, -.170], [.050, -.150], [.032, -.138]);
    k.lathe(g, [0, 0, 0], PAL.orangeHot, { mat: 'plastic', seg: S }); k.lathe([[.034, -.14], [.043, -.132], [.043, -.105], [.034, -.098]], [0, 0, 0], PAL.gold, { mat: 'gold', seg: 12 });
    wrenchGeo = k.build();
  }
  const m = new THREE.Mesh(wrenchGeo, toy); m.castShadow = m.receiveShadow = true; return m;
}

/* ---------- shared anatomy ---------- */
/** Head surface tools: where does the skin sit in front of face coordinates (x, y)? */
function faceTools(head, C) {
  const d = new THREE.Vector3(), p = new THREE.Vector3();
  const at = (x, y, off = 0) => { d.set(x, y, -.22).normalize(); for (let i = 0; i < 9; i++) { head(d, p); d.x += (x - p.x) * 2.6; d.y += (y - p.y) * 2.6; if (d.z > -.05) d.z = -.05; d.normalize(); } return new THREE.Vector3(x, y, p.z - off); };
  const nrm = (x, y) => { const e = .006, a = at(x + e, y).sub(at(x - e, y)), b = at(x, y + e).sub(at(x, y - e)); return b.cross(a).normalize(); };
  const pt = (x, y, off = 0) => { const q = at(x, y); if (off) q.addScaledVector(nrm(x, y), off); return [q.x + C[0], q.y + C[1], q.z + C[2]]; };
  const patch = (k, name, x, y, w, h, skin, mat) => { const g = surf((u, v, o) => { const q = pt(x - (u - .5) * w, y + (v - .5) * h, .0035); o.set(q[0], q[1], q[2]); }, 6, 3); k.geo(g, skin, { decal: name, mat }); };
  return { pt, nrm, patch };
}
/** Real eyeball: gloss ball, gaze-able iris, fixed catchlights, upper and lower lids with a lash line. */
function eye(R, side, c, yaw, pitch, r, o) {
  const s = side === 'R' ? 1 : -1, at = { rot: [pitch, yaw * -s, 0], scale: r }, tf = { pos: c, ...at }, E = 'eye' + side;
  R.bone(E, 'head', c, at).bone('iris' + side, E, c, at).bone('glint' + side, E, c, at).bone('lidU' + side, E, c, at).bone('lidL' + side, E, c, at);
  const ball = (a, b, q, out) => { const l = min(1.55, sqrt(a * a + b * b)), m = l > 1e-5 ? sin(l) / l : 1; out.set(a * m * q, b * m * q, -cos(l) * q); };
  const wh = (x, y, z, col) => col.multiplyScalar(1 - .30 * ss(c[1] + r[1] * .1, c[1] + r[1] * .95, y));
  R.add(E, k => k.at(tf, () => k.sph(1, [0, 0, 0], 0xfffaf2, { mat: [.22, 0, 0], seg: 18, hseg: 4, cut: [0, PI * .46], rot: [-PI / 2, 0, 0] })), wh);
  R.add('iris' + side, k => k.at(tf, () => k.geo(surf((u, v, q) => ball(-(u * 2 - 1) * o.iris, (v * 2 - 1) * o.iris, 1.032, q), 7, 7), 0xfffaf2, { mat: [.42, 0, 0], decal: o.decal })), wh);
  R.add('glint' + side, k => k.at(tf, () => { for (const [a, b, q] of o.glint) k.geo(surf((u, v, p) => ball(a + cos(u * TAU) * v * q, b + sin(u * TAU) * v * q, 1.055, p), 9, 1), 0xffffff, { mat: 'glow' }); }));
  R.add('lidU' + side, k => k.at(tf, () => { k.sph(1.155, [0, 0, 0], o.skin, { mat: 'skin', seg: 14, hseg: 4, cut: [0, PI * .5] }); k.tor([1.135, o.lash], [0, 0, 0], o.lashCol, { seg: 10, tseg: 4, rot: [-PI / 2, 0, 0], arc: PI, mat: 'plastic' }); }), o.paint);
  R.add('lidL' + side, k => k.at(tf, () => { k.sph(1.085, [0, 0, 0], o.skin, { mat: 'skin', seg: 12, hseg: 4, cut: [PI * .5, PI * .5] }); }), o.paint);
}
/** Chunky paw hanging from the wrist, palm facing the body, thumb forward. w = palm width, f = [[offset, length], ...] fingers. */
function hand(R, side, [x, y, z], w, skin, paint, { f, e: ew, claw }) {
  const s = side === 'R' ? 1 : -1, H = 'hand' + side; R.bone(H, 'armL' + side, [x, y, z]).bone('f1' + side, H, [x - s * .06 * w, y - .84 * w, z]).bone('f2' + side, 'f1' + side, [x - s * .06 * w, y - 1.16 * w, z]);
  R.add(H, k => { k.box([.50 * w, .98 * w, 1.02 * w], [x, y - .44 * w, z], skin, { r: .24 * w, seg: 1, mat: 'skin' }); tuft(k, [x, y - .18 * w, z - .26 * w], [x - s * .06 * w, y - .42 * w, z - .78 * w], [x - s * .16 * w, y - 1.0 * w, z - .72 * w], .175 * w, [s, 0, 0], skin, undefined, { flat: 1, mat: 'skin', seg: 6, rings: 4, fat: .55, root: .9 }); }, paint);
  R.add((a, b) => limb([[H, y - .84 * w], ['f1' + side, y - 1.16 * w], ['f2' + side]], .09 * w)(a, b), k => f.forEach(([q, l]) => { const e = ew * w, t = y - .78 * w; if (claw !== undefined) k.lathe([[0, -(l + .15) * w], [.045 * w, -(l + .06) * w], [.080 * w, -(l - .05) * w]], [x - s * .03 * w, t, z + q * w], claw, { seg: 6, mat: 'gloss' }); k.lathe([[0, -l * w], [e * .80, -(l - .06) * w], [e, -(l - .18) * w], [e, -.12 * w], [e * .85, .08 * w]], [x - s * .03 * w, t, z + q * w], skin, { seg: 6, mat: 'skin' }); }), paint);
}

/* ================================ SHIM ================================ */
let rigF;
function buildShim() {
  if (rigF) return rigF; inkDecals();
  const R = rigF = new Rig(), C = [0, 1.0, 0], FUR = 0xd9a15c, BRN = 0x9a5f31, DARK = 0x4a2d1e, CREAM = 0xfff0d4, BIB = 0x12a89b, BIB2 = 0x0a7a78, CUFF = 0x6fdccb, PLUM = 0x55378f, PLUM2 = 0x3e2670, YEL = 0xffc928, tmp = new THREE.Color(), hd = new THREE.Vector3(), hp = new THREE.Vector3();
  R.bone('root', null, [0, .47, 0]).bone('hips', 'root', [0, .47, 0]).bone('spine', 'hips', [0, .53, 0]).bone('chest', 'spine', [0, .62, 0]).bone('head', 'chest', [0, .775, .005])
    .bone('crown', 'head', [0, 1.08, .02]).bone('tuft1', 'crown', [0, 1.215, .02]).bone('tuft2', 'tuft1', [.01, 1.285, .06])
    .bone('tail1', 'hips', [0, .475, .125]).bone('tail2', 'tail1', [0, .475, .345]).bone('tail3', 'tail2', [0, .475, .555])
    .bone('pack', 'chest', [0, .735, .13]).bone('wrench', 'pack', [.012, .725, .352], { rot: [0, 0, -.86] }).bone('charm', 'pack', [-.125, .615, .295]).bone('knot', 'chest', [-.120, .765, .045]);

  /* --- head: wide and flat on top, round cheeks, short blunt muzzle, all one skin --- */
  const head = (d, o) => {
    const { x, y, z } = d, ax = abs(x), r = 1 + .085 * near(ax, y, z, .66, -.40, -.60, .42) + .33 * near(x * .88, y, z, 0, -.44, -.90, .33) + .05 * near(x, y, z, 0, -.80, -.55, .34) - .05 * near(x, y, z, 0, .12, -.99, .26);
    return o.set(x * r * .272 * (1 - .10 * ss(-.35, -1, y)), y * r * (y > 0 ? .222 : .240), z * r * .245);
  };
  const F = faceTools(head, C);
  const fur = (x, y, z, c) => {   // cream muzzle and brows, dark smudge across the eyes, brown down the back of the head
    const X = abs(x), Y = y - C[1], Z = z - C[2], to = (col, m) => c.lerp(tmp.set(col), clamp(m));
    to(BRN, .90 * ss(-.10, .10, Z + .25 * max(0, .06 - Y)) * ss(-.20, -.05, Y)); to(0x6f3f1f, .70 * bell(X, 0, .075) * ss(-.06, .10, Z + Y * .6) * ss(-.12, .02, Y));
    to(CREAM, ss(-.03, -.12, Z) * (1.1 * bell(X, .105, .090) * bell(Y, .120, .046) + .6 * bell(Y, .110, .05) * ss(.18, .02, X)));
    to(CREAM, 1.35 * near(X * .84, Y, Z, 0, -.150, -.275, .108) + .9 * near(X, Y, Z, .13, -.165, -.13, .080) + .8 * ss(-.13, -.21, Y) * ss(.10, -.04, Z)); to(0xf2a98f, .26 * near(X, Y, Z, .165, -.110, -.17, .045));
    to(0x5a3826, 1.12 * ss(.04, -.08, Z) * ss(.108, .046, abs(Y - .010 + X * .17)) * (1 - .55 * bell(X, 0, .032)) * ss(-.04, .045, X - .8 * max(0, -.040 - Y)));
    if (y < .79 && abs(z) < .1) c.multiplyScalar(.82);
  };
  R.add('head', k => k.at({ pos: C }, () => k.geo(sculpt(12, head), FUR, { mat: 'skin' })), fur);
  R.add((x, y) => ['chest', 1 - ss(.73, .80, y), 'head', ss(.73, .80, y)], k => k.lathe([[.078, .69], [.070, .75], [.080, .81]], [0, 0, .008], FUR, { mat: 'skin', seg: 10 }));
  R.add('head', k => { k.sph([.037, .027, .026], F.pt(0, -.070, .008), 0xb9606a, { seg: 11, hseg: 8, mat: [.20, 0, 0] }); });
  for (const side of ['R', 'L']) {
    const s = side === 'R' ? 1 : -1;
    eye(R, side, F.pt(s * .103, .010, -.036), .32, .0, [.070, .080, .054], { iris: .98, decal: 'ch_irisF', skin: 0x67422c, paint: undefined, lash: .060, lashCol: 0x1a0f0a, glint: [[-.30, .40, .22], [.30, -.34, .11]] });
    R.bone('brow' + side, 'head', F.pt(s * .098, .112, .004));
    R.add('brow' + side, k => tuft(k, F.pt(s * .050, .104, .004), F.pt(s * .100, .140, .012), F.pt(s * .158, .108, .006), .021, [0, .3, -1], 0xffe9c6, 0xffffff, { flat: .7, root: .8, fat: .4 }));
    // small round ears, set low and wide
    const e = [s * .206, C[1] + .148, .012], E = 'ear' + side; R.bone(E, 'head', [s * .180, C[1] + .110, .012]);
    R.add(E, k => k.at({ pos: e, rot: [-.12, s * -.42, s * -.62] }, () => {
      k.geo(sculpt(4, (d, o) => o.set(d.x * .066, d.y * .068, d.z * (d.z > 0 ? .040 : .012))), DARK, { mat: 'skin' }); k.tor([.057, .016], [0, 0, -.007], CREAM, { seg: 16, tseg: 5, mat: 'skin' }); k.sph([.047, .049, .010], [0, -.003, -.015], 0xe99a8c, { seg: 10, hseg: 5, mat: 'skin' });
    }));
    // cheek ruff
    R.add('head', k => { for (const [x, y, z, a, b, r] of [[.232, -.030, -.020, .082, -.030, .042], [.226, -.090, -.030, .078, -.066, .044], [.188, -.150, -.030, .050, -.076, .038]]) tuft(k, [s * (x - .05), C[1] + y + .02, z], [s * (x + a * .55), C[1] + y + .012, z + .012], [s * (x + a), C[1] + y + b, z + .050], r, [s * .3, .7, .4], y < -.08 ? 0xf6dcb0 : 0xc98f4e, CREAM, { flat: .62, root: .8, mat: 'skin' }); });
  }
  R.bone('mouth', 'head', F.pt(0, -.146, 0)); for (const m of ['grin', 'smile', 'oh', 'busted']) { R.bone('m_' + m, 'mouth', F.pt(0, -.146, 0)); R.add('m_' + m, k => F.patch(k, 'ch_' + m, 0, -.143, .138, .100, FUR, 'skin'), fur); }

  /* --- crown: broad overlapping fluff down the back of the skull, and a springy tuft that will not lie down --- */
  /** az 0 = back of the head, growing toward his right; el = elevation. The lock lies along the skull and kicks out at the tip. */
  const lock = (k, az, el, l, r, c0, c1, { kick = .3, turn = 0 } = {}) => {
    const a = az * D, e = el * D; hd.set(sin(a) * cos(e), sin(e), cos(a) * cos(e)); head(hd, hp).add(V3(C));
    const g = new THREE.Vector3(sin(a) * sin(e), -cos(e), cos(a) * sin(e)).multiplyScalar(cos(turn)).add(new THREE.Vector3(cos(a), 0, -sin(a)).multiplyScalar(sin(turn))), P = (m, n) => hp.clone().addScaledVector(g, m).addScaledVector(hd, n).toArray();
    tuft(k, P(-l * .45, -.055), P(l * .15, r * .55), P(l * .60, r * kick), r, hd.toArray(), c0, c1, { seg: 7, flat: .42, root: .75, fat: .42, end: .95, mat: 'skin' });
  };
  R.add('head', k => { for (const [a, t] of [[-66, .25], [-33, .12], [0, 0], [33, -.12], [66, -.25]]) lock(k, a, -30, .15, .074, 0xc58a49, CREAM, { kick: .55, turn: t }); });
  R.add('crown', k => { for (const [a, e, l, r, t] of [[-52, 8, .19, .092, .2], [0, 4, .21, .100, 0], [52, 8, .19, .092, -.2], [-28, 40, .20, .100, .15], [28, 40, .20, .100, -.15], [0, 66, .19, .092, 0]]) lock(k, a, e, l, r, BRN, a ? 0xb87a3e : 0x8a5228, { turn: t }); });
  R.add((x, y) => { const a = ss(1.20, 1.25, y), b = ss(1.27, 1.31, y); return ['crown', 1 - a, 'tuft1', a * (1 - b), 'tuft2', a * b]; }, k => {
    tuft(k, [0, 1.185, -.045], [-.01, 1.350, -.045], [.055, 1.355, .085], .050, [0, .2, 1], BRN, FUR, { rings: 8, flat: .85, fat: .32, mat: 'skin' }); tuft(k, [-.045, 1.185, -.02], [-.080, 1.295, -.02], [-.095, 1.295, .075], .038, [0, .2, 1], BRN, FUR, { rings: 6, flat: .85, mat: 'skin' });
  });

  /* --- torso fur, then the bib overalls over it --- */
  const B = barrel(curve([[.385, .150], [.42, .176], [.46, .184], [.54, .172], [.64, .156], [.70, .138], [.735, .108], [.785, .072]]), curve([[.385, .130], [.42, .154], [.46, .160], [.54, .148], [.64, .134], [.70, .116], [.735, .090], [.785, .066]]), curve([[.385, .130], [.42, .150], [.46, .154], [.54, .142], [.64, .130], [.70, .114], [.735, .088], [.785, .064]]), .92);
  const bodyW = (x, y) => { const ch = ss(.55, .67, y), h = 1 - ss(.45, .56, y); return ['hips', h, 'spine', max(0, 1 - ch - h), 'chest', ch]; };
  const shadeB = (x, y, z, c) => c.multiplyScalar(1 - .20 * ss(.48, .39, y));
  R.add(bodyW, k => k.geo(surf((u, v, o) => B(u * TAU, lerp(.55, .785, v), 0, o), 20, 6), FUR, { mat: 'skin' }), (x, y, z, c) => c.lerp(tmp.set(CREAM), ss(-.02, -.09, z) * ss(.15, .05, abs(x))));
  R.add(bodyW, k => {
    const pleat = (th, y) => .005 * sin(th * 9) * ss(.50, .40, y);
    k.geo(surf((u, v, o) => B(u * TAU, lerp(.385, .595, v), .016 + pleat(u * TAU, lerp(.385, .595, v)), o), 24, 6), BIB, { mat: 'cloth' }); k.sph([.150, .050, .130], [0, .400, 0], BIB, { seg: 12, hseg: 6, mat: 'cloth' });
    k.geo(strap((u, o) => B(u * TAU, .592, .016, o), (u, o) => { B(u * TAU, .59, 0, o); o.y = 0; }, .013, .009, 24, 4), BIB2, { mat: 'cloth' });
    k.geo(wrap(B, PI, .585, .722, .66, .019, 10, 4), BIB, { mat: 'cloth' }); k.geo(strap((u, o) => B(PI + lerp(-.68, .68, u), .720, .020, o), (u, o) => { B(PI + lerp(-.68, .68, u), .71, 0, o); o.y = 0; }, .012, .009, 10, 4), BIB2, { mat: 'cloth' });
    k.geo(wrap(B, PI, .598, .690, .50, .027, 8, 2), BIB2, { mat: 'cloth', decal: 'ch_watt' });
    for (const s of [-1, 1]) { B(s * .72, .455, .026, hp); k.box([.082, .078, .014], hp.toArray(), BIB2, { r: 0, mat: 'cloth', rot: [.05, s * .72, 0] }); k.box([.086, .018, .018], [hp.x, hp.y + .036, hp.z], CUFF, { r: 0, mat: 'cloth', rot: [.05, s * .72, 0] }); }   // back pockets
  }, shadeB);
  R.add('chest', k => {
    for (const s of [-1, 1]) {   // bib braces with brass buckles, then the pack straps outside them
      k.geo(strap((u, o) => o.set(s * lerp(.066, .060, u), lerp(.712, .752, sin(u * PI * .5)), lerp(-.128, .02, u)), (u, o) => o.set(0, lerp(.4, 1, u), lerp(-1, 0, u)), .015, .007, 6, 4), BIB2, { mat: 'cloth' }); k.cyl([.017, .017, .010], [s * .068, .706, -.146], PAL.gold, { seg: 8, rot: [PI / 2, 0, 0], mat: 'gold' });
      k.geo(strap((u, o) => { u < .28 ? o.set(s * lerp(.100, .104, u / .28), .742 + .012 * sin(u / .28 * PI), lerp(.10, -.075, u / .28)) : B(PI - s * lerp(.76, 1.42, ss(.4, 1, u)), lerp(.722, .520, (u - .28) / .72), .026, o); }, (u, o) => { u < .28 ? o.set(0, 1, lerp(.6, -.7, u / .28)) : o.set(s * lerp(.4, 1, u), .25, -1); }, .021, .011, 13), PLUM2, { mat: 'plastic' });
    }
    // bandana: a rolled band and a point over the chest
    k.geo(strap((u, o) => o.set(sin(u * TAU) * .108, .772 - .022 * cos(u * TAU + PI) * -1, cos(u * TAU) * .102 + .002), (u, o) => o.set(sin(u * TAU), .2, cos(u * TAU)), .027, .019, 18, 6), YEL, { mat: 'cloth' });
    const g = surf((u, v, o) => { const w = 1 - v, x = (u * 2 - 1) * .098 * w; return o.set(x, .768 - v * .088, -.105 - .052 * sin(min(1, v * 1.3) * PI * .5) + abs(x) * .55 * w); }, 8, 4, true); k.geo(g, YEL, { mat: 'cloth' }); shade(g, 0xfff3cf, (u, v) => ss(.10, .04, abs(v - .62)) * .9);
  });
  R.add('knot', k => { k.sph([.030, .024, .024], [-.118, .772, .050], YEL, { seg: 8, hseg: 6, mat: 'cloth' }); for (const [a, b, c] of [[-.215, .735, .095], [-.190, .690, .115]]) tuft(k, [-.118, .772, .052], [(-.118 + a) / 2 - .02, .785, .075], [a, b, c], .026, [0, .5, 1], YEL, 0xffe79a, { flat: .35, root: .4, fat: .65, end: .5, mat: 'cloth' }); });

  /* --- the tail: long, springy, dark at the tip --- */
  const len = .755, tr = curve([[0, .034], [.12, .046], [.38, .064], [.62, .086], [.78, .090], [.90, .064], [.97, .030], [1, .006]]);
  R.add((x, y, z) => { const a = ss(.115, .165, z), b = ss(.285, .405, z), c = ss(.495, .615, z); return ['hips', 1 - a, 'tail1', a * (1 - b), 'tail2', a * b * (1 - c), 'tail3', a * b * c]; }, k => {
    const g = surf((u, v, o) => { const a = u * TAU, r = tr(v) * (1 + .05 * sin(v * 34) * ss(.25, .6, v)); return o.set(sin(a) * r, .475 + cos(a) * r, .115 + v * len); }, 11, 18, true); k.geo(g, BRN, { mat: 'skin' });
    shade(g, FUR, (u, v) => .75 * ss(.2, -.7, cos(u * TAU)) * ss(.75, .4, v)); shade(g, 0x35201a, (u, v) => ss(.60, .68, v + .035 * cos(u * TAU * 5.5)));
    for (const [a, z] of [[.5, .60], [2.6, .60], [4.7, .60], [1.55, .68], [3.65, .68], [5.75, .68]]) tuft(k, [sin(a) * .050, .475 + cos(a) * .050, z], [sin(a) * .094, .475 + cos(a) * .094, z + .070], [sin(a) * .062, .475 + cos(a) * .062, z + .185], .050, [sin(a), cos(a), 0], 0x35201a, 0x4a2c20, { seg: 6, rings: 5, flat: .42, root: .55, end: .9, mat: 'skin' });
  });

  /* --- backpack, plum canvas with a yellow pocket --- */
  R.add('pack', k => {
    const z = .213; k.box([.285, .270, .160], [0, .675, z], PLUM, { r: .045, seg: 1, mat: 'cloth', grad: 0x7450b8 });
    k.box([.300, .118, .176], [0, .772, z + .002], 0x6a45ad, { r: .042, seg: 1, mat: 'cloth' }); k.geo(strap((u, o) => o.set(lerp(-.142, .142, u), .717 - .012 * sin(u * PI), z + .086 - .02 * (u * 2 - 1) ** 4), (u, o) => o.set(0, 0, 1), .006, .006, 6), YEL, { mat: 'cloth' });
    k.box([.226, .128, .062], [.012, .606, z + .080], YEL, { r: .026, seg: 1, mat: 'cloth', grad: 0xffdc5e }); k.box([.236, .036, .070], [.012, .662, z + .081], 0xd99a10, { r: .015, seg: 1, mat: 'cloth' });
    k.decal('ch_mark', [.092, .092], [.052, .597, z + .1135], YEL, { mat: 'cloth' });
    for (const s of [-1, 1]) k.box([.034, .126, .100], [s * .150, .612, z], PLUM2, { r: 0, mat: 'cloth' });
    // side pocket of other people's shiny things
    k.at({ pos: [.158, .700, z - .020], rot: [.10, 0, -.16] }, () => { k.box([.012, .150, .024], [0, 0, 0], PAL.chrome, { r: 0, mat: 'metal' }); k.tor([.022, .009], [0, .088, 0], PAL.chrome, { seg: 9, tseg: 4, rot: [0, PI / 2, 0], mat: 'metal' }); }); k.at({ pos: [.160, .700, z + .026], rot: [-.12, 0, -.24] }, () => { k.cyl([.017, .014, .072], [0, .040, 0], PAL.red, { seg: 6, mat: 'gloss' }); k.cyl([.006, .006, .08], [0, -.03, 0], PAL.steel, { seg: 5, mat: 'metal' }); });
    k.tube([[-.05, .822, z - .035], [-.045, .866, z - .038], [.045, .866, z - .038], [.05, .822, z - .035]], .0135, YEL, { mat: 'cloth', seg: 9, rseg: 6 });       // grab handle
  });
  R.add('wrench', k => k.at({ pos: [.012, .725, .352], rot: [0, 0, -.86] }, () => { for (const y of [-.095, .218]) k.lathe([[.038, -.022], [.045, -.020], [.045, .020], [.038, .022]], [0, y, 0], YEL, { mat: 'cloth', seg: 12, scale: [1, 1, 1.15] }); }));   // wrench loops
  R.add('charm', k => { k.tube([[-.125, .62, .296], [-.127, .59, .302], [-.125, .562, .304]], .006, CUFF, { seg: 3, rseg: 5 }); k.lathe([[.018, -.013], [.037, -.013], [.037, .013], [.018, .013], [.018, -.013]], [-.125, .528, .306], PAL.gold, { mat: 'gold', seg: 6, rot: [PI / 2, 0, 0] }); });

  /* --- arms, legs, paws: dark socks on all four --- */
  for (const side of ['R', 'L']) {
    const s = side === 'R' ? 1 : -1, ax = s * .152, lx = s * .086, sock = (y0, y1) => (x, y, z, c) => c.lerp(tmp.set(DARK), ss(y0, y1, y + .010 * sin(atan2(z, x - ax) * 5)));
    R.bone('armU' + side, 'chest', [ax, .702, 0]).bone('armL' + side, 'armU' + side, [ax, .568, 0]);
    R.add((x, y) => limb([['armU' + side, .568], ['armL' + side]], .028)(x, y), k => k.lathe([[0, .768], [.036, .760], [.058, .736], [.063, .700], [.058, .63], [.053, .568], [.057, .52], [.054, .47], [.042, .425], [.034, .41]].reverse(), [ax, 0, 0], FUR, { seg: 12, mat: 'skin' }), sock(.62, .50));
    R.add('armL' + side, k => tuft(k, [ax, .585, .025], [ax, .572, .075], [ax, .535, .092], .026, [0, .3, 1], 0x6b4229, DARK, { flat: .7, mat: 'skin', seg: 5, rings: 4 }));
    hand(R, side, [ax, .432, 0], .090, DARK, undefined, { f: [[-.32, .58], [0, .68], [.32, .56]], e: .185 });
    R.bone('legU' + side, 'hips', [lx, .455, 0]).bone('legL' + side, 'legU' + side, [lx, .295, -.004]).bone('foot' + side, 'legL' + side, [lx, .140, .004]);
    const pant = (x, y) => { const h = ss(.41, .49, y), l = 1 - ss(.265, .325, y); return ['hips', h, 'legU' + side, (1 - h) * (1 - l), 'legL' + side, l]; };
    R.add(pant, k => {
      k.lathe([[.070, .245], [.088, .250], [.090, .29], [.093, .34], [.098, .40], [.094, .45], [.078, .50]], [lx, 0, 0], BIB, { seg: 14, mat: 'cloth' }); k.lathe([[.074, .222], [.094, .219], [.101, .232], [.101, .258], [.092, .270], [.080, .268]], [lx, 0, 0], CUFF, { seg: 14, mat: 'cloth' });
      if (s > 0) k.geo(surf((u, v, o) => { const a = PI + (u * 2 - 1) * .62; o.set(lx + sin(a) * .100, lerp(.292, .372, v), cos(a) * .100); }, 5, 2), YEL, { mat: 'cloth' });    // knee patch
    }, (x, y, z, c) => c.multiplyScalar(1 - .16 * ss(.30, .255, y) * (y > .272 ? 1 : 0) - .15 * ss(.05, 0, abs(x)) * ss(.30, .42, y)));
    R.add('legL' + side, k => k.lathe([[.044, .10], [.048, .15], [.055, .20], [.058, .24]], [lx, 0, 0], DARK, { seg: 10, mat: 'skin' }));
    R.add('foot' + side, k => k.at({ pos: [lx, 0, -.034] }, () => {
      k.geo(sculpt(5, (d, o) => { const f = d.z; o.set(d.x * (.062 + .016 * ss(.2, -.8, f)) + s * .005 * ss(0, -1, f), .046 + max(-.040, d.y * lerp(.052, .074, ss(-.6, .5, f))), f * .128); }), DARK, { mat: 'skin', grad: 0x5e3b29 });
      for (const [x, z, r] of [[-.050, -.112, .031], [0, -.128, .034], [.050, -.112, .031]]) k.sph([r, r * .92, r * 1.12], [x + s * .005, .034, z], 0x5e3b29, { seg: 9, hseg: 6, mat: 'skin' });
      k.sph([.040, .008, .040], [0, .010, -.030], 0xf09a94, { seg: 9, hseg: 4, mat: 'skin' }); for (const [x, z] of [[-.050, -.114], [0, -.130], [.050, -.114]]) k.sph([.017, .008, .019], [x + s * .005, .010, z + .004], 0xf09a94, { seg: 7, hseg: 4, mat: 'skin' });   // toe beans
    }));
  }
  return R.finish();
}

/* ================================ CHIEF MO ================================ */
let rigM;
function buildMo() {
  if (rigM) return rigM; inkDecals();
  const R = rigM = new Rig(), C = [0, 1.875, -.015], FUR = 0x6e4224, DEEP = 0x4e2c17, TAN = 0xd2a36c, SUIT = 0xe2640e, SUIT2 = 0xa94307, TAPE = 0xe9edc9, LEA = 0x5a3319, CLAW = 0xf0dfbd, YEL = 0xffc928, tmp = new THREE.Color(), hp = new THREE.Vector3();
  R.bone('root', null, [0, .90, 0]).bone('hips', 'root', [0, .90, 0]).bone('spine', 'hips', [0, 1.06, 0]).bone('chest', 'spine', [0, 1.32, 0]).bone('head', 'chest', [0, 1.69, .01])
    .bone('belly', 'spine', [0, 1.16, -.16]).bone('rag', 'hips', [-.300, .930, .235]).bone('ruff', 'chest', [0, 1.56, -.20]);

  /* --- head: a big round boulder with a blunt pale muzzle --- */
  const head = (d, o) => {
    const { x, y, z } = d, ax = abs(x), r = 1 + .075 * near(ax, y, z, .64, -.42, -.55, .42) + .36 * near(x * .82, y, z, 0, -.36, -.93, .36) + .055 * near(ax, y, z, .36, .34, -.87, .26) + .05 * near(x, y, z, 0, -.85, -.45, .36);
    return o.set(x * r * .218, y * r * (y > 0 ? .196 : .206), z * r * .196);
  };
  const F = faceTools(head, C), fur = (x, y, z, c) => {
    const X = abs(x), Y = y - C[1], Z = z - C[2], to = (col, m) => c.lerp(tmp.set(col), clamp(m));
    to(DEEP, .80 * ss(-.04, .14, Z) + .45 * bell(X, 0, .05) * ss(.06, .16, Y)); to(0xf0cb96, 1.5 * near(X * .84, Y, Z, 0, -.105, -.240, .112)); to(0xa0683a, .6 * near(X, Y, Z, .078, .092, -.17, .040) + .45 * near(X, Y, Z, .17, -.09, -.12, .07));
    if (Y < -.16) c.multiplyScalar(lerp(1, .82, ss(-.16, -.24, Y)));
  };
  R.add('head', k => k.at({ pos: C }, () => k.geo(sculpt(11, head), FUR, { mat: 'skin' })), fur);
  R.add((x, y) => { const w = ss(1.62, 1.74, y); return ['chest', 1 - w, 'head', w]; }, k => k.lathe([[.300, 1.56], [.245, 1.645], [.190, 1.70], [.170, 1.77]], [0, 0, .010], FUR, { seg: 16, mat: 'skin', scale: [1, 1, .88] }), (x, y, z, c) => c.lerp(tmp.set(DEEP), .7 * ss(-.05, .10, z)));
  R.add('head', k => { k.sph([.052, .037, .036], F.pt(0, -.040, .008), 0x2a1a17, { seg: 12, hseg: 8, mat: [.18, 0, 0] }); });
  for (const side of ['R', 'L']) {
    const s = side === 'R' ? 1 : -1;
    eye(R, side, F.pt(s * .080, .032, -.026), .24, 0, [.050, .056, .040], { iris: .88, decal: 'ch_irisM', skin: FUR, paint: fur, lash: .060, lashCol: 0x24130b, glint: [[-.28, .34, .22], [.26, -.30, .10]] });
    R.bone('brow' + side, 'head', F.pt(s * .080, .098, .010));   // brows do most of the acting
    R.add('brow' + side, k => tuft(k, F.pt(s * .026, .094, .008), F.pt(s * .086, .138, .026), F.pt(s * .152, .086, .012), .031, [0, .1, -1], 0x2e1a10, 0x4a2b1a, { seg: 8, rings: 8, root: .9, flat: .8, fat: .5, end: .55, mat: 'skin' }));
    const E = 'ear' + side; R.bone(E, 'head', [s * .150, C[1] + .125, .0]);
    R.add(E, k => k.at({ pos: [s * .168, C[1] + .160, .0], rot: [-.08, s * -.25, s * -.42] }, () => { k.geo(sculpt(4, (d, o) => o.set(d.x * .066, d.y * .068, d.z * (d.z > 0 ? .036 : .014))), DEEP, { mat: 'skin' }); k.tor([.054, .015], [0, 0, -.006], FUR, { seg: 13, tseg: 5, mat: 'skin' }); k.sph([.045, .047, .010], [0, -.004, -.012], 0xb07a4c, { seg: 10, hseg: 5, mat: 'skin' }); }));
    R.add('head', k => { for (const [x, y, z, a, b, r] of [[.198, -.085, .0, .050, -.055, .045], [.165, -.140, -.03, .040, -.065, .044], [.115, -.170, -.10, .020, -.065, .040]]) tuft(k, [s * (x - .05), C[1] + y + .03, z], [s * (x + a * .5), C[1] + y + .01, z + .01], [s * (x + a), C[1] + y + b, z + .03], r, [s, .2, -.2], FUR, 0x93602f, { flat: .62, root: .8, mat: 'skin' }); });
  }
  R.add('head', k => {
    const hd = new THREE.Vector3(), lock = (az, el, l, r, c1) => { const a = az * D, e = el * D; hd.set(sin(a) * cos(e), sin(e), cos(a) * cos(e)); head(hd, hp).add(V3(C)); const g = new THREE.Vector3(sin(a) * sin(e), -cos(e), cos(a) * sin(e)), P = (m, n) => hp.clone().addScaledVector(g, m).addScaledVector(hd, n).toArray(); tuft(k, P(-l * .45, -.045), P(l * .15, r * .5), P(l * .6, r * .45), r, hd.toArray(), DEEP, c1, { seg: 7, flat: .40, root: .75, fat: .42, end: .95, mat: 'skin' }); };
    for (const a of [-64, -32, 0, 32, 64]) lock(a, -22, .15, .066, 0x8a5830); for (const a of [-46, 0, 46]) lock(a, 14, .16, .078, FUR);
  });
  // the snaggle tooth travels with whichever mouth is showing
  R.bone('mouth', 'head', F.pt(0, -.135, 0)); for (const [m, x, y] of [['bark', -.030, -.140], ['beam', -.030, -.136], ['grump', -.030, -.119]]) { R.bone('m_' + m, 'mouth', F.pt(0, -.135, 0)); R.add('m_' + m, k => F.patch(k, 'ch_' + m, 0, -.128, .128, .089, FUR, 'skin'), fur); R.add('m_' + m, k => k.lathe([[.0105, -.010], [.0105, .004], [.0065, .015], [0, .021]], F.pt(x, y, .004), 0xfff6e0, { seg: 9, mat: 'gloss', rot: [-.10, 0, .16] })); }
  R.add('head', k => {   // crew radio: band over the top, cups on the cheeks, boom mic
    const hb = (u, o) => { const a = lerp(-1.68, 1.68, u), x = sin(a) * .238, y = cos(a) * .226; return o.set(x, C[1] - .005 + y, .052 + .012 * cos(a)); };
    k.geo(strap(hb, (u, o) => { hb(u, o); o.set(o.x, o.y - C[1], 0); }, .024, .011, 20, 6), PAL.carbon, { mat: 'plastic' }); k.geo(strap((u, o) => { hb(lerp(.36, .64, u), o); o.y += .010; return o; }, (u, o) => { hb(lerp(.36, .64, u), o); o.set(o.x, o.y - C[1], 0); }, .017, .008, 7, 5), YEL, { mat: 'cloth' });
    for (const s of [-1, 1]) { const rot = [0, 0, s * -PI / 2]; k.lathe([[.030, -.030], [.056, -.026], [.062, -.010], [.056, .002]], [s * .230, C[1] - .040, .050], PAL.carbon, { seg: 14, rot, mat: 'rubber' }); k.lathe([[.060, -.002], [.064, .010], [.058, .030], [.036, .040], [0, .041]], [s * .230, C[1] - .040, .050], YEL, { seg: 14, rot, mat: 'gloss' }); k.lathe([[.026, .040], [.024, .048], [0, .049]], [s * .230, C[1] - .040, .050], PAL.carbon, { seg: 6, rot, mat: 'gloss' }); }
    k.tube([[-.262, C[1] - .060, .020], [-.262, C[1] - .110, -.080], [-.205, C[1] - .150, -.200], [-.120, C[1] - .150, -.262]], .0075, PAL.carbon, { seg: 9, rseg: 5, mat: 'plastic' }); k.sph([.028, .022, .022], [-.108, C[1] - .150, -.268], PAL.carbon, { seg: 8, hseg: 6, mat: 'rubber' });
    k.cyl([.006, .008, .13], [.262, C[1] + .060, .074], PAL.carbon, { seg: 5, rot: [.12, 0, -.10], mat: 'plastic' }); k.sph(.014, [.268, C[1] + .128, .082], PAL.red, { seg: 7, hseg: 5, mat: 'gloss' });
  });

  /* --- pear body in a shop coverall, open at the collar --- */
  const rx = curve([[.86, .300], [.93, .385], [1.02, .435], [1.12, .450], [1.25, .435], [1.40, .396], [1.52, .348], [1.61, .275], [1.67, .200], [1.71, .150]]);
  const B = barrel(rx, curve([[.86, .250], [.93, .350], [1.02, .430], [1.12, .470], [1.25, .450], [1.40, .360], [1.52, .280], [1.61, .215], [1.67, .165], [1.71, .130]]), curve([[.86, .260], [.93, .315], [1.02, .345], [1.12, .352], [1.25, .346], [1.40, .345], [1.52, .318], [1.61, .250], [1.67, .185], [1.71, .140]]), .90);
  const bodyW = (x, y, z) => { const ch = ss(1.16, 1.40, y), h = 1 - ss(.94, 1.10, y), b = .85 * near(x * .9, y, z, 0, 1.12, -.42, .32); return ['hips', h * (1 - b), 'spine', max(0, 1 - ch - h) * (1 - b), 'chest', ch * (1 - b), 'belly', b]; };
  const occ = (x, y, z, c) => { c.multiplyScalar(1 - .20 * ss(1.10, .92, y) - .20 * bell(y, 1.42, .14) * ss(.31, .39, abs(x))); };
  const gap = curve([[1.26, 0], [1.30, .02], [1.40, .19], [1.52, .33], [1.62, .50], [1.70, .74]]), th = (u, y) => lerp(-(PI - gap(y)), PI - gap(y), u);
  R.add(bodyW, k => { const g = surf((u, v, o) => B(PI - .82 + u * 1.64, lerp(1.24, 1.70, v), .004, o), 12, 6); k.geo(g, FUR, { mat: 'skin' }); shade(g, TAN, (u, v) => ss(.42, .22, abs(u - .5) + .03 * sin(v * 26))); });
  R.add('ruff', k => { for (const [x, y, a, b, r] of [[-.050, 1.61, -.062, 1.47, .056], [.050, 1.61, .062, 1.47, .056], [0, 1.56, 0, 1.40, .058], [0, 1.47, 0, 1.33, .036]]) { const p = B(PI - x / .3, y, -.012, new THREE.Vector3()), q = B(PI - a / .33, b, .030, new THREE.Vector3()); tuft(k, p.toArray(), [(p.x + q.x) / 2, (p.y + q.y) / 2 + .01, min(p.z, q.z) - .006], q.toArray(), r, [0, .3, -1], TAN, 0xe9c491, { flat: .34, root: .9, end: 1.15, seg: 7, mat: 'skin' }); } });
  R.add(bodyW, k => {
    k.geo(surf((u, v, o) => { const y = lerp(.90, 1.70, v); return B(th(u, y), y, .024 + .006 * sin(u * 44) * ss(1.10, .96, y), o); }, 32, 13), SUIT, { mat: 'cloth' });
    for (const s of [0, 1]) k.geo(strap((u, o) => { const y = lerp(1.28, 1.70, u); return B(th(s, y), y, .030, o); }, (u, o) => { B(th(s, 1.5), 1.5, 0, o); o.y = .2; }, .030, .013, 9, 5), SUIT2, { mat: 'cloth' });   // turned-back collar edge
    k.geo(strap((u, o) => B(PI, lerp(.99, 1.29, u), .028, o), (u, o) => o.set(0, .1, -1), .013, .006, 8, 4), PAL.steel, { mat: 'metal' }); B(PI, 1.275, .048, hp); k.box([.022, .050, .012], hp.toArray(), PAL.gold, { r: 0, mat: 'gold', rot: [.1, 0, .12] });
    k.geo(wrap(B, 0, 1.125, 1.500, .80, .031, 13, 5), SUIT, { mat: 'cloth', decal: 'ch_back' });
    k.geo(wrap(B, PI + .74, 1.36, 1.445, .235, .034, 5, 2), SUIT2, { mat: 'cloth', decal: 'ch_watt' });
    k.geo(strap((u, o) => { const y = 1.66; return B(lerp(-2.45, 2.45, u), y, .030, o); }, (u, o) => { B(lerp(-2.45, 2.45, u), 1.6, 0, o); o.y = .06; }, .040, .017, 18, 5), SUIT2, { mat: 'cloth' });
  }, occ);

  /* --- tool belt --- */
  R.add('hips', k => {
    k.geo(strap((u, o) => B(u * TAU, .962, .042, o), (u, o) => { B(u * TAU, .95, 0, o); o.y = 0; }, .042, .016, 28, 5), LEA, { mat: [.42, 0, 0] });
    B(PI, .962, .062, hp); k.ext(ngon(6, .062), .026, hp.toArray(), PAL.brass, { mat: 'gold' }); k.ext(ngon(6, .034), .014, [hp.x, hp.y, hp.z - .018], LEA, { mat: 'gloss' });
    const at = (t, y, off, fn) => { B(t, y, off, hp); k.at({ pos: hp.toArray(), rot: [0, t, 0] }, fn); };
    at(.98, .905, .082, () => { k.box([.165, .165, .080], [0, 0, 0], 0x6e4020, { r: .022, seg: 1, mat: [.45, 0, 0] }); k.box([.172, .030, .090], [0, .070, 0], LEA, { r: 0, mat: [.45, 0, 0] }); for (const [x, c, r] of [[-.050, PAL.red, .10], [0, YEL, -.04], [.050, PAL.teal, -.14]]) { k.cyl([.018, .015, .085], [x, .128, .004], c, { seg: 6, rot: [0, 0, r], mat: 'gloss' }); } k.decal('ch_mark', [.076, .076], [0, -.012, .0412], 0x6e4020, { mat: [.45, 0, 0] }); });
    at(-1.32, .925, .078, () => { k.box([.110, .120, .060], [0, 0, 0], 0x6e4020, { r: .018, seg: 1, mat: [.45, 0, 0] }); k.box([.020, .200, .012], [-.022, .070, .010], PAL.chrome, { r: 0, mat: 'metal', rot: [0, 0, .08] }); k.tor([.024, .010], [-.030, .180, .010], PAL.chrome, { seg: 10, tseg: 4, mat: 'metal' }); k.box([.016, .150, .010], [.026, .062, .010], PAL.steel, { r: 0, mat: 'metal', rot: [0, 0, -.10] }); });
    at(PI - 1.0, .925, .070, () => { k.box([.120, .110, .052], [0, 0, 0], 0x6e4020, { r: .018, seg: 1, mat: [.45, 0, 0] }); k.box([.126, .040, .060], [0, .042, 0], LEA, { r: 0, mat: [.45, 0, 0] }); });
    k.geo(sculpt(4, (d, o) => o.set(d.x * .062, d.y * .058, d.z * .062)), DEEP, { pos: [0, .850, .318], mat: 'skin' });     // a very small tail he does not discuss
  });
  R.add('rag', k => { const g = surf((u, v, o) => { const w = lerp(.030, .068, ss(0, .8, v)), a = (u * 2 - 1); return o.set(-.300 - .10 * .7 - a * w * .55 + .012 * sin(v * 5), .945 - v * .230 - .022 * abs(a) * v, .268 + a * w * -.80 + .014 * sin(a * 5 + v * 3)); }, 6, 5); k.geo(g, PAL.teal, { mat: 'cloth' }); const q = surf((u, v, o) => { const w = lerp(.030, .068, ss(0, .8, v)), a = (u * 2 - 1); return o.set(-.300 - .10 * .7 - a * w * .55 + .012 * sin(v * 5) + .004, .945 - v * .230 - .022 * abs(a) * v, .268 + a * w * -.80 + .014 * sin(a * 5 + v * 3) - .004); }, 6, 5, true); k.geo(q, PAL.tealDeep, { mat: 'cloth' }); });
  R.add('hips', k => { k.geo(surf((u, v, o) => B(u * TAU, lerp(.83, .945, v), lerp(-.150, .014, v), o), 20, 3), SUIT, { mat: 'cloth' }); k.sph([.170, .110, .175], [0, .850, .005], SUIT, { seg: 12, hseg: 6, mat: 'cloth' }); }, (x, y, z, c) => c.multiplyScalar(1 - .20 * ss(.76, .90, y)));

  /* --- arms, legs, paws --- */
  for (const side of ['R', 'L']) {
    const s = side === 'R' ? 1 : -1, ax = s * .432, lx = s * .180, low = (x, y, z, c) => c.lerp(tmp.set(DEEP), .75 * ss(1.06, .84, y));
    R.bone('armU' + side, 'chest', [ax, 1.490, .010]).bone('armL' + side, 'armU' + side, [ax, 1.185, .010]);
    R.add('armU' + side, k => { k.lathe([[0, 1.645], [.080, 1.630], [.134, 1.585], [.156, 1.510], [.160, 1.42], [.163, 1.345], [.152, 1.330], [.090, 1.350]].reverse(), [ax, 0, .010], SUIT, { seg: 16, mat: 'cloth' }); k.lathe([[.150, 1.322], [.171, 1.326], [.171, 1.358], [.150, 1.362]], [ax, 0, .010], SUIT2, { seg: 16, mat: 'cloth' }); k.lathe([[.155, 1.392], [.1655, 1.394], [.1650, 1.432], [.155, 1.434]], [ax, 0, .010], TAPE, { seg: 16, mat: 'soft' }); }, (x, y, z, c) => c.multiplyScalar(1 - .18 * ss(.02, -.12, (x - ax) * s)));
    R.add((x, y) => limb([['armU' + side, 1.185], ['armL' + side]], .06)(x, y), k => k.lathe([[.118, 1.38], [.114, 1.185], [.130, 1.09], [.130, 1.02], [.112, .94], [.094, .880], [.086, .84]].reverse(), [ax, 0, .010], FUR, { seg: 14, mat: 'skin' }), low);
    R.add('armL' + side, k => { for (const [y, z, l] of [[1.17, .09, .085], [1.09, .105, .080]]) tuft(k, [ax, y + .03, z - .02], [ax + s * .008, y + .01, z + .050], [ax + s * .012, y - l, z + .062], .046, [0, .3, 1], FUR, 0x8a5830, { flat: .6, mat: 'skin', seg: 5, rings: 4 }); }, low);
    hand(R, side, [ax, .868, .010], .168, DEEP, undefined, { f: [[-.375, .56], [-.125, .66], [.125, .64], [.375, .52]], e: .152, claw: CLAW });
    if (s < 0) R.add('armL' + side, k => { k.tor([.098, .018], [ax, .915, .010], PAL.carbon, { rot: [PI / 2, 0, 0], seg: 14, tseg: 5, mat: 'rubber' }); k.at({ pos: [ax - .112, .915, .010], rot: [0, -PI / 2, 0] }, () => { k.box([.098, .078, .036], [0, 0, 0], YEL, { r: .012, seg: 1, mat: 'gloss' }); k.box([.068, .046, .006], [0, .003, .018], 0x9fe8c0, { r: 0, mat: 'soft' }); for (const x of [-.026, 0, .018]) k.box([.012, .028, .002], [x, .003, .022], PAL.ink, { r: 0 }); }); });   // pit timer
    R.bone('legU' + side, 'hips', [lx, .835, 0]).bone('legL' + side, 'legU' + side, [lx, .490, -.006]).bone('foot' + side, 'legL' + side, [lx, .180, .012]);
    const leg = (x, y) => { const h = ss(.74, .88, y), l = 1 - ss(.44, .54, y); return ['hips', h, 'legU' + side, (1 - h) * (1 - l), 'legL' + side, l]; };
    R.add(leg, k => { k.lathe([[.120, .200], [.160, .205], [.168, .25], [.160, .32], [.162, .43], [.166, .52], [.178, .61], [.194, .72], [.200, .81], [.186, .89], [.12, .95]], [lx, 0, 0], SUIT, { seg: 16, mat: 'cloth' }); k.lathe([[.150, .190], [.176, .194], [.178, .232], [.160, .238]], [lx, 0, 0], SUIT2, { seg: 16, mat: 'cloth' }); k.lathe([[.158, .300], [.1690, .302], [.1690, .346], [.158, .348]], [lx, 0, 0], TAPE, { seg: 16, mat: 'soft' }); }, (x, y, z, c) => c.multiplyScalar(1 - .18 * bell(y, .485, .03) - .20 * ss(.76, .90, y)));
    R.add('legL' + side, k => k.lathe([[.110, .10], [.118, .16], [.128, .215]], [lx, 0, 0], DEEP, { seg: 12, mat: 'skin' }));
    R.add('foot' + side, k => k.at({ pos: [lx + s * .006, 0, -.058] }, () => {
      k.geo(sculpt(5, (d, o) => { const f = d.z; o.set(d.x * (.112 + .022 * ss(.2, -.8, f)), .076 + max(-.070, d.y * lerp(.090, .135, ss(-.6, .5, f))), f * .200 + .010); }), DEEP, { mat: 'skin', grad: FUR });
      for (const [x, z, r] of [[-.096, -.142, .040], [-.034, -.172, .044], [.034, -.172, .044], [.096, -.142, .040]]) { k.sph([r, r * .95, r * 1.10], [x, .046, z], FUR, { seg: 8, hseg: 6, mat: 'skin' }); k.cyl([.004, .014, .034], [x, .040, z - r * 1.10 - .006], CLAW, { seg: 6, rot: [-PI / 2 - .35, 0, 0], mat: 'gloss' }); }
      k.sph([.076, .012, .060], [0, .008, -.055], 0xa9775a, { seg: 9, hseg: 4, mat: 'skin' }); k.sph([.054, .012, .044], [0, .008, .105], 0xa9775a, { seg: 8, hseg: 4, mat: 'skin' });
    }));
  }
  return R.finish();
}

/* ================================ ANIMATOR ================================
   Every frame: pose function writes joint targets -> cross-fade from a snapshot of the last pose -> lane lean -> arm IK ->
   plant the lowest foot on the floor -> springs (tail, ears, pack, belly...) -> face. Rotation cheatsheet (facing -Z):
   +rx swings a limb forward / tips head up / toes up; +ry turns left; +rz tilts left. Knees flex with -rx. */
const JOINTS = ['hips', 'spine', 'chest', 'head', 'armUR', 'armUL', 'armLR', 'armLL', 'handR', 'handL', 'legUR', 'legUL', 'legLR', 'legLL', 'footR', 'footL'], JI = Object.fromEntries(JOINTS.map((n, i) => [n, i]));
const REST = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, spin: 0, piv: 0, sq: 1, ground: 1, hop: 0, hz: 0, tuck: 0, curlR: .55, curlL: .55, ikR: 0, ikL: 0, stR: 1, stL: 1, wrenchY: 0, txR: 0, tyR: 0, tzR: 0, pxR: 1, pyR: -1, pzR: 1, txL: 0, tyL: 0, tzL: 0, pxL: -1, pyL: -1, pzL: 1, wrenchZ: 0, tp: .15, ty: 0, tc: 0, tv: 0, tw: .2, tf: 6, puff: 0, ear: 0 }, SK = Object.keys(REST);
const FACE = { up: 0, lo: 0, browY: 0, browT: 0, browA: 0, lx: 0, ly: 0 }, FK = Object.keys(FACE);
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();

class Actor {
  constructor(rig, cfg) {
    const { mesh, bones } = rig.spawn(); this.cfg = cfg; this.b = bones; this.mesh = mesh; this.group = new THREE.Group(); this.group.add(mesh);
    const n = JOINTS.length * 4; this.T = { q: new Float32Array(n), s: { ...REST } }; this.F = { q: new Float32Array(n), s: { ...REST } }; this.O = { q: new Float32Array(n), s: { ...REST } };
    this.j = JOINTS.map(k => bones[k]); this.s = this.T.s; this.face = { ...FACE }; this.fo = { ...FACE }; this.mouth = cfg.mouths[0]; this.mw = Object.fromEntries(cfg.mouths.map((m, i) => [m, i ? 0 : 1]));
    this.anim = null; this.fade = 1; this.ph = 0; this.time = 0; this.blink = 2.3; this.lean = 0; this.leanV = 0; this.vy = 0; this.sp = {}; this.py = null; this.bv = 0;
    this.last = new Float32Array(n); this.fresh = false; this.chestM = new THREE.Matrix4(); this.chestI = new THREE.Matrix4(); this.hipY = bones.hips.rest.y + bones.root.rest.y;
    for (const s of ['R', 'L']) { const u = bones['armL' + s].rest, l = bones['hand' + s].rest; this['len' + s] = [u.length(), l.length()]; }
  }
  /* pose-writing vocabulary */
  r(name, x = 0, y = 0, z = 0) { _q.setFromEuler(_e.set(x, y, z, 'XYZ')).toArray(this.T.q, JI[name] * 4); return this; }
  arm(side, swing, out, elbow, twist = 0) { const s = side === 'R' ? 1 : -1; this.r('armU' + side, swing, s * twist, s * out); return this.r('armL' + side, elbow); }
  leg(side, thigh, knee, foot = 0, out = 0) { const s = side === 'R' ? 1 : -1; this.r('legU' + side, thigh, 0, s * out); this.r('legL' + side, -knee); return this.r('foot' + side, foot); }
  /** Put a wrist at (x,y,z): in chest-bone space, or in group space (feet = 0) when world is true. p = elbow direction. */
  reach(side, x, y, z, p, world = false, w = 1) { _a.set(x, y, z); if (world) _a.applyMatrix4(this.chestI); const s = this.s; s['ik' + side] = w; s['tx' + side] = _a.x; s['ty' + side] = _a.y; s['tz' + side] = _a.z; s['px' + side] = p[0]; s['py' + side] = p[1]; s['pz' + side] = p[2]; return this; }
  look(mouth, f) { this.mouth = mouth; Object.assign(this.face, FACE, f); return this; }
  /** Damped spring; target usually is -velocity * something, which reads as weight and follow-through. */
  spring(n, target, k, c, dt) { const s = this.sp[n] || (this.sp[n] = { x: 0, v: 0 }), m = max(1, ceil(dt * 120)), h = dt / m; for (let i = 0; i < m; i++) { s.v += ((target - s.x) * k - s.v * c) * h; s.x += s.v * h; } return s.x; }

  update(dt, p = {}) {
    dt = min(dt, .1); const { T, F, O, b, cfg } = this, anim = cfg.anims[p.anim] ? p.anim : 'idle', speed = p.speed ?? 1, vy = p.vy ?? 0, t = p.t ?? 0; this.time += dt;
    if (anim !== this.anim) {   // snapshot what is on screen and fade away from it
      const cut = this.anim === null; F.q.set(O.q); Object.assign(F.s, O.s); F.s.spin = Math.atan2(sin(F.s.spin), cos(F.s.spin)); if (this.anim === 'roll' && F.s.spin > .4) F.s.spin -= TAU;
      this.fade = cut ? 1 : 0; this.fadeT = (cfg.fade[anim] ?? .16); this.prev = this.anim; this.anim = anim; this.fresh = !cut; if (anim === 'run' && this.prev === 'jump') this.ph = .06;
    }
    this.ph += dt * cfg.cadence * (anim === 'run' || cfg.runs?.includes(anim) ? max(.35, speed) : 1); this.t = t; this.speed = speed; this.vyIn = vy;
    Object.assign(T.s, REST); for (let i = 0; i < T.q.length; i += 4) { T.q[i] = T.q[i + 1] = T.q[i + 2] = 0; T.q[i + 3] = 1; }
    this.leanV += (((p.lean ?? 0) - this.lean) * 190 - this.leanV * 21) * dt; this.lean += this.leanV * dt;
    cfg.anims[anim](this, t, speed, vy);
    for (const q of ['R', 'L']) if (T.s['ik' + q] > .001) this.solve(q);
    this.fade = min(1, this.fade + dt / this.fadeT); const f = this.fade * this.fade * (3 - 2 * this.fade), g = 1 - f, a = T.q, o = O.q, h = this.fresh ? F.q : this.last;
    for (const k of SK) O.s[k] = lerp(F.s[k], T.s[k], f);
    for (let i = 0; i < a.length; i += 4) {
      if (a[i] * h[i] + a[i + 1] * h[i + 1] + a[i + 2] * h[i + 2] + a[i + 3] * h[i + 3] < 0) for (let j = i; j < i + 4; j++) a[j] = -a[j];
      _q.set(F.q[i] * g + a[i] * f, F.q[i + 1] * g + a[i + 1] * f, F.q[i + 2] * g + a[i + 2] * f, F.q[i + 3] * g + a[i + 3] * f).normalize().toArray(o, i); this.j[i / 4].quaternion.copy(_q);
    }
    this.last.set(a); this.fresh = false;
    const s = O.s, L = this.lean * cfg.leanAmt, root = b.root, hips = b.hips;
    root.position.set(s.x, s.piv, s.z); root.quaternion.setFromEuler(_e.set(s.pitch + s.spin, s.yaw - L * .42, s.roll - L * .30, 'YZX')); hips.position.set(0, this.hipY - s.piv + s.y, s.hz);
    const xz = 1 / sqrt(s.sq); hips.scale.set(xz, s.sq, xz); const hk = cfg.headK ?? 1; b.head.scale.set(hk / xz, hk / s.sq, hk / xz); b.head.position.copy(b.head.rest); b.head.position.y -= s.tuck * .21; b.head.position.z -= s.tuck * .10;
    b.chest.quaternion.multiply(_q.setFromEuler(_e.set(0, L * .16, -L * .10, 'XYZ'))); b.head.quaternion.premultiply(_q.setFromEuler(_e.set(0, L * .10, L * .26, 'XYZ')));
    for (const q of ['R', 'L']) { b['armU' + q].scale.y = s['st' + q]; b['hand' + q].scale.y = 1 / s['st' + q]; b['f1' + q].rotation.z = -(q === 'R' ? 1 : -1) * s['curl' + q]; b['f2' + q].rotation.z = -(q === 'R' ? 1 : -1) * s['curl' + q] * 1.15; }
    // feet: lift or drop the whole body so the lowest sole point just touches the floor
    root.updateMatrix(); hips.updateMatrix(); _m.multiplyMatrices(root.matrix, hips.matrix); let low = 9;
    if (s.ground > .001) for (const q of ['R', 'L']) { _m2.copy(_m); for (const n of ['legU', 'legL', 'foot']) { const o = b[n + q]; o.updateMatrix(); _m2.multiply(o.matrix); } const fy = cfg.sole; for (const [y, z] of fy) { _a.set(0, y, z).applyMatrix4(_m2); if (_a.y < low) low = _a.y; } }
    root.position.y += (s.ground > .001 ? -low * s.ground : 0) + s.hop; root.updateMatrix();
    this.chestM.multiplyMatrices(root.matrix, hips.matrix); for (const n of ['spine', 'chest']) { b[n].updateMatrix(); this.chestM.multiply(b[n].matrix); } this.chestI.copy(this.chestM).invert();
    // secondary motion rides on how the chest is moving
    _a.setFromMatrixPosition(this.chestM); const y = _a.y; if (this.py === null) this.py = y; const v = dt > 0 ? clamp((y - this.py) / dt, -5, 5) : 0; this.py = y; this.bv += (v + clamp(vy, -12, 12) * .22 - this.bv) * min(1, dt * 30);
    cfg.secondary(this, dt, this.bv, this.leanV * .06, s); this.doFace(dt);
  }
  /** Two-bone arm IK in chest space with a little cartoon stretch. */
  solve(side) {
    const s = this.T.s, Q = this.T.q, iu = JI['armU' + side] * 4, il = JI['armL' + side] * 4, U = this.b['armU' + side], [l1, l2] = this['len' + side], w = s['ik' + side];
    _a.set(s['tx' + side], s['ty' + side], s['tz' + side]).sub(U.rest); let d = _a.length(); const k = clamp(d / ((l1 + l2) * .985), 1, 1.75); d = clamp(d / k, abs(l1 - l2) + .01, (l1 + l2) * .995); _a.normalize();
    _b.set(s['px' + side], s['py' + side], s['pz' + side]); _b.addScaledVector(_a, -_b.dot(_a)).normalize();
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = sqrt(max(0, l1 * l1 - a * a)); _y.copy(_a).multiplyScalar(-a).addScaledVector(_b, -h).normalize(); _z.copy(_b).addScaledVector(_y, -_b.dot(_y)).normalize(); _x.crossVectors(_y, _z);
    _q2.fromArray(Q, iu).slerp(_q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)), w).toArray(Q, iu); _q2.fromArray(Q, il).slerp(_q.setFromEuler(_e.set(PI - acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1)), 0, 0, 'XYZ')), w).toArray(Q, il); s['st' + side] = lerp(1, k, w);
  }
  doFace(dt) {
    const f = this.face, o = this.fo, b = this.b, c = this.cfg, k = 1 - exp(-dt * 16); for (const n of FK) o[n] += (f[n] - o[n]) * k;
    this.blink -= dt; if (this.blink < -.16) this.blink = 1.6 + 2.6 * abs(sin(this.time * 12.9898)); const bl = this.blink < 0 ? sin(-this.blink / .16 * PI) : 0;
    const up = lerp(o.up, 1, bl), lo = max(o.lo, bl * .55), sx = c.saccade ? .05 * sign(sin(this.time * 1.7) + .3) : 0;
    for (const q of ['R', 'L']) {
      const s = q === 'R' ? 1 : -1; b['lidU' + q].rotation.x = lerp(c.lidOpen, -.72, up); b['lidL' + q].rotation.x = lerp(-1.15, .62, lo); b['lidL' + q].scale.setScalar(lerp(.86, 1, ss(.03, .14, lo))); b['iris' + q].rotation.set(o.ly * .42, -(o.lx + sx) * .46, 0); const sh = 1 - .12 * ss(.35, .8, up + lo * .6); b['iris' + q].scale.setScalar(sh); b['glint' + q].scale.setScalar(sh);
      const br = b['brow' + q]; br.position.copy(br.rest); br.position.y += o.browY * c.browAmt + (s > 0 ? 1 : -1) * o.browA * c.browAmt * .6; br.rotation.z = s * o.browT;
    }
    for (const m of c.mouths) { this.mw[m] += ((m === this.mouth ? 1 : 0) - this.mw[m]) * (1 - exp(-dt * 24)); const w = this.mw[m] < .06 ? 1e-4 : this.mw[m]; b['m_' + m].scale.set(w, w * (1 + (c.talk?.(this) ?? 0) * (m === this.mouth ? 1 : 0)), w); }
  }
}
/** Two-legged run from keys: contact, down, passing, toe-off, flight, swing, knee drive, reach. */
function stride(A, K, amp, swayX, hipY, hipR) {
  const ph = A.ph, c = cos(ph * TAU), st = cos((ph - .2) * TAU);
  for (const [side, o] of [['R', 0], ['L', .5]]) A.leg(side, cyc(K.thigh, ph + o) * D * amp, cyc(K.knee, ph + o) * D * lerp(.75, 1, amp), cyc(K.foot, ph + o) * D, K.out);
  A.s.x += st * swayX; A.r('hips', 0, c * hipY, st * hipR); const q = (ph * 2) % 1; A.s.hop = (q > .68 ? sin((q - .68) / .32 * PI) : 0) * K.hop * amp; return { c, st, q, b: cos((q - .22) * TAU) };
}

/* ---------- Shim's moves ---------- */
const KF = { thigh: [48, 28, -4, -36, -42, 4, 64, 70], knee: [22, 44, 30, 20, 74, 122, 104, 52], foot: [16, 4, 2, -32, -46, -28, 6, 18], hop: .055, out: .05 };
const BALL = { r: .395, y: -.122, z: .132 };   // measured with the preview page's ?ball
const seat = (A) => { A.s.ground = 0; };
const animsF = {
  idle(A, t) {   // rubbing his paws together over the haul, bouncing on his toes, forever checking who is behind him
    const T = A.time, w = sin(T * 2.1), br = sin(T * 3.8), gl = ss(.35, .75, sin(T * .9)) - ss(.35, .75, sin(T * .9 + 2.6)), pop = max(0, sin(T * 4.2)), rub = sin(T * 9.5) * (1 - .8 * abs(gl));
    A.s.x = w * .016; A.s.roll = -w * .03; A.s.hop = pop * .012; A.s.sq = 1 + .020 * br; A.r('hips', 0, w * .10, w * .05).r('spine', -.03, -w * .05, -w * .05).r('chest', -.05 + br * .02, -w * .06 + gl * .12, -w * .04).r('head', .12 + .03 * br, gl * .70, w * .10 - gl * .10);
    for (const s of ['R', 'L']) { const q = s === 'R' ? 1 : -1; A.reach(s, q * .058, .000 + q * rub * .012, -.232 + q * rub * .020, [q * 1.7, -.75, .25]); A.r('hand' + s, 1.05, q * .75, q * .25); A.s['curl' + s] = .75 + .15 * q * rub; A.leg(s, .08 + max(0, -q * w) * .10, .14 + max(0, -q * w) * .22, -.02 - max(0, -q * w) * .24, .08); }
    Object.assign(A.s, { ty: .95 + .12 * w, tp: .22, tc: -.62, tv: .10, tw: .17, tf: 2.6, ear: .15 * abs(gl) });
    A.look('smile', { lo: .06, browY: .30 + .35 * abs(gl), browA: gl * .5, browT: -.05, lx: -gl * .9, up: .02 });
  },
  run(A, t, sp) {
    Object.assign(A.s, { tp: .30, tc: -.13, ty: .42, tv: .10, tw: .40, tf: 0, ear: .45 });
    const amp = clamp(.62 + sp * .38, .6, 1.12), { c, st, q, b } = stride(A, KF, amp, .016, .26, .10), T = A.time % 8.5, g = ss(7.2, 7.5, T) * (1 - ss(8.05, 8.4, T));
    A.s.pitch = -.16 - .05 * sp; A.s.sq = 1 - .055 * b; A.r('spine', -.03 + .04 * b, -c * .20, -st * .06).r('chest', .02 + .03 * b, -c * .30 + g * .55, -st * .05).r('head', .24 - .05 * b, c * .20 + g * 1.05, -st * .03 + c * .05);
    for (const [s, o] of [['R', c], ['L', -c]]) A.arm(s, -.06 - o * .98 * amp, .34 + .08 * abs(o), 1.42 - o * .30, .25).r('hand' + s, -.1 - o * .3, 0, 0);
    A.s.curlR = A.s.curlL = 1.15; A.look('grin', { browY: .55 + .12 * b, browT: -.06, lo: 0, lx: g * .8, up: 0 });
  },
  jump(A, t, sp, vy) {   // vy drives it: leap (up) -> floaty tuck (apex) -> legs reach for the floor (down)
    const u = clamp(vy / 8, -1, 1), up = ss(.05, .85, u), dn = ss(-.05, -.85, u), ap = 1 - up - dn, M = (a, b, c) => up * a + ap * b + dn * c; seat(A); Object.assign(A.s, { tp: M(.75, .10, -.55), tc: M(.16, -.16, -.30), tw: .22, tf: 8, ear: M(.7, .2, -.35) });
    A.s.pitch = M(-.20, -.06, .10); A.s.sq = M(1.09, .98, 1.05); A.s.y = M(.05, .06, .01); A.r('hips', M(.05, .0, -.08), M(.18, .08, 0)).r('spine', M(.12, -.20, -.10), M(-.1, 0, 0)).r('chest', M(.12, -.10, -.08), M(-.16, -.08, 0)).r('head', M(.34, .16, -.30));
    A.leg('R', M(1.45, 1.55, .72), M(1.75, 1.95, .42), M(-.2, -.1, .30), .10); A.leg('L', M(-.75, 1.05, .30), M(.95, 1.75, .30), M(-.7, -.35, .22), .16);
    const fl = sin(A.time * 21) * .16 * dn; A.arm('R', M(-.6, .35, .25), M(.75, 1.62, 2.05) + fl, M(1.1, .45, .35)); A.arm('L', M(2.35, .35, .25), M(.45, 1.62, 2.05) - fl, M(.55, .45, .35)); A.s.curlR = A.s.curlL = M(1.2, .15, .1);
    A.look(dn > .5 ? 'oh' : 'grin', { browY: .9, browT: -.10, ly: -.5 * dn, up: 0 });
  },
  roll(A, t) {   // cannonball: chin in, knees up, wrench turned sideways like an axle, tail wrapped round his hip
    seat(A); Object.assign(A.s, { tp: 0, ty: 1.90, tv: .72, tc: 0, tw: 0, ear: 1 }); const k = ss(0, .10, t); A.s.piv = BALL.r; A.s.y = BALL.y; A.s.hz = BALL.z; A.s.spin = -t * 13.2 - .2; A.s.tuck = 1; A.s.wrenchZ = -.71 * k;
    A.r('hips', -.10).r('spine', -.60).r('chest', -.62).r('head', -.55); for (const s of ['R', 'L']) { const q = s === 'R' ? 1 : -1; A.leg(s, 2.25, 2.50, -.30, .12); A.reach(s, q * .190, -.170, -.170, [q * 1.6, -.4, .3]); A.s['curl' + s] = 1.2; }
    A.look('grin', { up: .96, lo: .5, browY: .2 });
  },
  stumble(A, t) {   // trip, windmill, just about save it
    Object.assign(A.s, { tp: -.35, tc: -.12, tw: .55, tf: 17, puff: .55 * exp(-t * 1.6), ear: -.4 });
    const k = exp(-t * 2.4), w = t * 21, fr = ss(0, .10, t); A.ph += .004; const amp = .9; stride(A, KF, amp, .03, .2, .16);
    A.s.pitch = -.18 - .62 * k * fr; A.s.roll = sin(t * 10) * .20 * k; A.s.yaw = sin(t * 7) * .22 * k; A.s.hop += abs(sin(t * 12)) * .05 * k; A.r('spine', .18 * k, 0, sin(w * .5) * .14 * k).r('chest', .25 * k, sin(w * .5) * .30 * k).r('head', .50 * k + .15, sin(t * 9) * .2 * k, -sin(t * 10) * .22 * k);
    for (const [s, o] of [['R', 0], ['L', PI]]) A.arm(s, 1.1 + sin(w * .8 + o) * 1.5, 1.05 + cos(w * .8 + o) * .55, .30 + .3 * sin(w + o)); A.s.curlR = A.s.curlL = .05;
    A.look('oh', { browY: 1.25, browT: -.30, up: 0, ly: -.3 });
  },
  fly(A, t) {   // hang-glider: prone under the wing, fists on its grips (x = +-.24, y = 1.75, z = 0), tail for a rudder
    const T = A.time, w = sin(T * 3.1), v = sin(T * 5.3); seat(A); Object.assign(A.s, { tp: .98, tc: -.05, tw: .30, tf: 7, ear: .9 }); A.s.piv = .47; A.s.pitch = -1.02 + .05 * w; A.s.hop = .60 + .018 * v; A.s.z = .10; A.s.roll = .06 * w; A.s.wrenchZ = -.42; A.s.wrenchY = -.105;
    A.r('hips', .10).r('spine', .16, 0, w * .05).r('chest', .16, 0, w * .04).r('head', .52 + .04 * v, w * .10); A.leg('R', -.06 + .20 * v, .42 + .22 * w, -.75, .10); A.leg('L', -.06 - .20 * v, .42 - .22 * w, -.75, .10);
    for (const s of ['R', 'L']) { const q = s === 'R' ? 1 : -1; A.reach(s, q * .245, 1.685, .015, [q * 1.8, -.4, .2], true); A.r('hand' + s, 0, q * -1.4, 0); A.s['curl' + s] = 1.35; }
    A.look('grin', { browY: 1, browT: -.05 });
  },
  drive(A, t) {   // seated, wheel centre (0, .62, -.36) radius .12, steered by lean
    const T = A.time, v = sin(T * 31) * .004, st = A.lean * .9; seat(A); Object.assign(A.s, { tp: 0, ty: 1.95, tv: .62, tc: 0, tw: .03, tf: 5, ear: .6 }); A.s.y = .35 - A.hipY; A.s.hop = v; A.s.pitch = .16; A.r('hips', 0).r('spine', -.06, 0, -A.lean * .05).r('chest', -.10, -A.lean * .10, -A.lean * .08).r('head', -.02 + v * 3, -A.lean * .28, -A.lean * .06);
    for (const s of ['R', 'L']) { const q = s === 'R' ? 1 : -1, a = (q > 0 ? 0 : PI) - st + q * .25; A.leg(s, 1.28 + .03 * sin(T * 9 + q), .52 - .06 * sin(T * 9 + q), .15, .10); A.reach(s, cos(a) * .125, .62 + sin(a) * .115, -.335, [q * 1.4, -1, .2], true); A.r('hand' + s, .55, q * .5, q * .2); A.s['curl' + s] = 1.3; }
    A.look('grin', { browY: .15, browT: .22, lo: .20, lx: A.lean * .7 });
  },
  caught(A, t) {   // dangling by the pack loop (parts.loop): swing, kick, sheepish look up, tail at half mast
    const T = A.time, k = lerp(1, .5, ss(1.2, 3, t)), w = T * 10.5; seat(A); Object.assign(A.s, { tp: 1.42, tc: .05, tw: .16, tf: 3.3, puff: .35 * exp(-t * 1.2), ear: 1 }); A.s.piv = .84; A.s.hop = .80; A.s.pitch = -.30 + .07 * sin(T * 2.6); A.s.roll = .13 * sin(T * 3.3) * k; A.s.yaw = .22 * sin(T * 1.7); A.s.sq = 1.045;
    A.r('hips', .20, sin(w) * .10 * k).r('spine', .06).r('chest', -.08, 0, 0).r('head', .10, .34 * sin(T * 1.25), .14 * sin(T * 1.25 + .6)); for (const [s, o] of [['R', 0], ['L', PI]]) { A.leg(s, .42 + sin(w + o) * .78 * k, .80 + cos(w + o) * .62 * k, -.30, .10); A.arm(s, .35 + sin(w * .5 + o) * .20 * k, .92 + .12 * sin(w * .5 + o), .55 + .2 * sin(w * .7 + o)); }
    A.s.curlR = A.s.curlL = .25; A.look('busted', { browY: .75, browT: -.55, lx: .7 * sin(T * 1.25 + PI), ly: .45, up: .10 });
  },
  cheer(A, t) {   // two-footed hops, fists up
    const c = (A.time * 1.9) % 1, air = c > .32 ? sin((c - .32) / .68 * PI) : 0, sq = c < .32 ? sin(c / .32 * PI) : 0, w = sin(A.time * 1.9 * TAU); seat(A); A.s.ground = 1; A.s.hop = air * .20; A.s.sq = 1 - .13 * sq + .06 * air; A.s.yaw = .16 * sin(A.time * 2.4); Object.assign(A.s, { tp: .05, tc: -.45, tw: .55, tf: 11, ear: -.2 });
    A.r('spine', .06 - .2 * sq).r('chest', .10 - .1 * sq, 0, w * .05).r('head', .16 + .10 * air, 0, sin(A.time * 5.97) * .12); for (const s of ['R', 'L']) { const q = s === 'R' ? 1 : -1; A.leg(s, .10 + .62 * sq + .30 * air, .16 + 1.15 * sq + .95 * air, -.05 - .55 * sq - .4 * air + .55 * sq, .12 + .12 * air); A.reach(s, q * (.315 + .03 * w), .26 + .13 * air - .10 * sq, -.02, [q * 1.5, -.6, .2]); A.s['curl' + s] = 1.35; }
    A.look('grin', { up: .82, lo: .86, browY: .9 });
  },
};
const cfgF = {
  anims: animsF, cadence: 2.45, leanAmt: 1, lidOpen: 1.0, browAmt: .017, headK: 1, saccade: true, mouths: ['smile', 'grin', 'oh', 'busted'], runs: ['stumble'], fade: { run: .15, jump: .10, roll: .09, stumble: .08, fly: .24, drive: .22, caught: .14, cheer: .18, idle: .28 },
  sole: [[-.14, .075], [-.14, -.12], [-.128, -.182]],
  secondary(A, dt, v, lv, s) {
    const b = A.b, T = A.time, S = (n, t, k, c) => A.spring(n, t, k, c, dt), hv = S('crown', clamp(-v * .10, -.35, .35), 240, 13), hx = S('crownx', clamp(-lv, -.4, .4), 200, 13);
    b.crown.position.copy(b.crown.rest); b.crown.position.y += hv * .035; b.crown.rotation.set(hv * .08, 0, hx * .14); b.crown.scale.set(1 - hv * .05, 1 + hv * .12, 1 - hv * .05);
    const cw = S('tuft', clamp(-v * .34, -1.0, 1.0), 150, 7.5), cx = S('tuftx', clamp(-lv * 1.6, -1, 1), 140, 7); b.tuft1.rotation.set(-cw * .50, 0, cx * .5 + .05 * sin(T * 7)); b.tuft2.rotation.set(-cw * .85, 0, cx * .8); b.tuft1.scale.setScalar(1 - .75 * s.tuck);
    // ears: laid back at speed, flopping on every footfall, with a nervous flick now and then
    const ev = S('ear', clamp(-v * .22, -.6, .6), 210, 9), fk = ss(.93, .99, sin(T * 1.7)) * sin(T * 38) * .35; for (const q of ['R', 'L']) { const g = q === 'R' ? 1 : -1; b['ear' + q].rotation.set(s.ear * .50 + ev * .25, g * -s.ear * .25, g * -(s.ear * .55 - ev * .55 + (q === 'R' ? fk : 0))); b['ear' + q].scale.setScalar(1 - .35 * s.tuck); }
    // tail: pose + a wave running down it + whip from lane changes + lag from vertical motion
    const lag = S('tl', clamp(v * .24, -.8, .8), 95, 7), lg2 = S('tl2', clamp(v * .30, -.9, .9), 60, 5), wx = S('tx', clamp(-lv * 2.0, -1.0, 1.0), 85, 6), wx2 = S('tx2', clamp(-lv * 2.6, -1.3, 1.3), 48, 4.4), free = 1 - s.tuck, ph = s.tf < .5 ? A.ph * TAU : (tailPhase(A, s.tf, dt)), W = (i) => sin(ph - i * 1.15) * s.tw * (.55 + .32 * i);
    b.tail1.rotation.set(s.tp + lag * .55 * free, s.ty + (W(0) + wx * .55) * free, 0, 'YXZ'); b.tail2.rotation.set(s.tc + lag * .55 * free, s.tv + (W(1) + wx2 * .55) * free, 0, 'YXZ'); b.tail3.rotation.set(s.tc * 1.25 + lg2 * .70 * free, s.tv + (W(2) + wx2 * .75) * free, 0, 'YXZ');
    const pf = 1 + s.puff * .55 - s.tuck * .22; b.tail1.scale.set(pf, pf, 1 - s.tuck * .12);
    const pk = S('pack', clamp(-v * .085, -.28, .28), 170, 13), px = S('packx', clamp(-lv * .8, -.4, .4), 150, 12); b.pack.position.copy(b.pack.rest); b.pack.position.y += pk * .10; b.pack.position.z -= s.tuck * .06; b.wrench.position.copy(b.wrench.rest); b.wrench.position.z -= s.tuck * .055; b.wrench.position.y += s.wrenchY; b.pack.rotation.set(max(-.05, -pk * .55), px * .1, px * .22);
    const wr = S('wr', clamp(-v * .10, -.35, .35), 120, 9); b.wrench.rotation.set(wr * .16, 0, -.86 + wr * .24 + px * .18 + s.wrenchZ); b.charm.rotation.set(S('chx', clamp(v * .4, -1.1, .25), 110, 6), 0, S('chz', clamp(-lv * 2 + .2 * sin(T * 6), -1, 1), 90, 5));
    b.knot.rotation.set(-.35 * s.ear * free + cw * .25, .12 * sin(T * 13) * s.ear, cx * .3);   // bandana ends flap
  },
};
/** Tail wave phase, integrated so a change of tempo never makes the tail jump. */
const tailPhase = (A, f, dt) => A.tph = (A.tph || 0) + f * dt;
/** Shim, young ferret, unofficial shop helper, currently in possession of the good torque wrench. */
export function createRunner() {
  const A = new Actor(buildShim(), cfgF), w = wrenchMesh(), loop = new THREE.Object3D(); A.b.wrench.add(w); loop.position.set(0, .132, .045); A.b.pack.add(loop);
  return { group: A.group, update: (dt, p) => A.update(dt, p), parts: { wrench: w, loop, head: A.b.head, pack: A.b.pack, handR: A.b.handR, handL: A.b.handL, chest: A.b.chest, body: A.mesh } };
}

/* ---------- Chief Mo's moves ---------- */
const KM = { thigh: [36, 22, -4, -27, -30, 4, 50, 52], knee: [16, 36, 24, 16, 52, 92, 78, 36], foot: [16, 3, 2, -26, -38, -18, 6, 16], hop: .050, out: .07 };
/** Legs keep running under throw / stumble while he is moving; otherwise a planted stance. */
const legsM = (A, sp, fwd = .25) => { if (sp > .1) return stride(A, KM, clamp(.62 + sp * .38, .6, 1.1), .03, .16, .09); A.leg('L', fwd, .22, 0, .12); A.leg('R', -fwd * .8, .18, -.02, .14); return { c: 0, st: 0, q: 0, b: 0 }; };
const animsM = {
  idle(A, t) {   // fists on hips, boot tapping, and every few seconds a very pointed look at his pit timer
    const T = A.time, br = sin(T * 2.1), c = T % 9, W = ss(4.6, 5.1, c) * (1 - ss(7.0, 7.5, c)), tp = max(0, sin(T * 7.4)) * (.35 + .65 * W), hd = (ss(.3, .7, sin(T * .62)) - ss(.3, .7, sin(T * .62 + 2.8))) * (1 - W);
    A.s.x = -.030; A.s.sq = 1 + .010 * br; A.r('hips', 0, .06, .035).r('spine', .02 + .015 * br, -.03, -.02).r('chest', .03 + .02 * br, -.04 + .06 * W, -.02).r('head', -.05 - .03 * br - .22 * W, hd * .34 + .16 * W, .05 + hd * .05);
    A.leg('L', .04, .06, -.02, .12); A.leg('R', .16, .13, tp * .42 - .02, .15);
    A.reach('R', .430, -.275, -.050, [1.6, -.1, .9]); A.r('handR', .2, .9, -.75); A.s.curlR = 1.35;
    A.reach('L', lerp(-.430, -.235, W), lerp(-.275, .030, W), lerp(-.050, -.560, W), [-1.6, lerp(-.1, -1.2, W), lerp(.9, .1, W)]); A.r('handL', .2 * (1 - W), lerp(-.9, -.5, W), lerp(.75, 0, W)); A.s.curlL = 1.35;
    A.look('grump', { browY: -.10 + .60 * W, browT: lerp(.10, 0, W), browA: -.30 * hd - .5 * W, up: .12 + .1 * W, lo: .10, lx: -hd * .8 + .25 * W, ly: -.75 * W });
  },
  run(A, t, sp) {   // a freight elevator with opinions: big footfalls, belly a beat behind, fist in the air
    const amp = clamp(.62 + sp * .38, .6, 1.1), { c, st, q, b } = stride(A, KM, amp, .042, .20, .10), sh = sin(A.time * 17), T = A.time;
    A.s.pitch = -.13 - .04 * sp; A.s.roll = -st * .035; A.s.sq = 1 - .032 * b; A.r('spine', -.02 + .03 * b, -c * .14, -st * .08).r('chest', .03 + .04 * b, -c * .22 - .06, -st * .06).r('head', .12 - .07 * b, c * .16 + .05, st * .05 + .04 * sin(T * 8.5));
    A.arm('L', .15 + c * .95 * amp, .30, 1.45 + c * .35, .2).r('handL', c * .2); A.arm('R', 2.15 + sh * .20 - .10 * b, .52, 1.12 + sh * .34, -.35).r('handR', sh * .22); A.s.curlR = 1.42; A.s.curlL = 1.25;
    A.look('bark', { browY: -.30 + .18 * b, browT: .24, lo: .10, up: .04, ly: -.15 });
  },
  throw(A, t, sp) {   // wind up 0 to .30, whip .30 to .42 (release about .38), follow through to .70
    const g = legsM(A, sp, .42), W = curve([[0, 0], [.24, 1], [.31, 1], [.46, 0]])(t), H = curve([[.30, 0], [.41, 1], [.55, .92], [.72, .25], [.9, .1]])(t), wh = curve([[0, 0], [.27, -1], [.32, -1], [.40, .75], [.50, 1], [.75, .25]])(t);
    A.s.pitch = -.10 - .16 * H + .12 * W; A.s.sq = 1 + .02 * W - .03 * H; A.r('spine', .14 * W - .20 * H, wh * .30, -.10 * wh).r('chest', .16 * W - .22 * H, wh * .52, .12 * wh).r('head', .06, -wh * .62, 0);
    const P = (kx) => curve(kx)(t); A.reach('R', P([[0, .50], [.24, .66], [.31, .64], [.38, .46], [.48, .02], [.62, .0], [.80, .30]]), P([[0, -.05], [.24, .50], [.31, .52], [.38, .60], [.47, .02], [.60, -.12], [.80, -.10]]), P([[0, -.20], [.24, .30], [.31, .34], [.38, -.34], [.47, -.66], [.62, -.56], [.80, -.36]]), [1.4, lerp(.35, -.5, H), .5]);
    A.r('handR', curve([[.28, -.7], [.38, .5], [.5, .7], [.8, 0]])(t)); A.arm('L', .3 + 1.10 * W - .9 * H, .45 + .15 * W, lerp(.7, .18, W) + .9 * H, .2); A.s.curlR = t < .36 ? 1.1 : .15; A.s.curlL = .4;
    if (sp <= .1) { A.leg('L', .10 + .85 * W + .35 * H, .20 + 1.0 * W, .1 * W, .12); A.leg('R', -.15 - .45 * H, .20 + .25 * H, -.02 - .4 * H, .14); }
    A.look('bark', { browY: -.6 * W + .1 * H, browT: .28, lo: .24, up: .05 });
  },
  grab(A, t) {   // lunge, clamp on to the pack loop, hoist it out to his right and admire the catch; parts.fist is the anchor
    const r = ss(.08, .30, t), h = ss(.34, .60, t), T = A.time, b = sin(T * 2.2) * h, lun = r * (1 - h);
    A.s.pitch = -.12 * r - .22 * lun + .12 * h; A.s.z = -.10 * lun; A.s.x = -.05 * h; A.s.roll = .05 * h; A.s.sq = 1 - .03 * lun; A.r('hips', 0, 0, .03 * h).r('spine', -.06 * lun, .16 * lun, (.05 + .015 * b) * h).r('chest', -.10 * lun + .05 * h, .26 * lun - .10 * h, .03 * h).r('head', .02 - .04 * h, -.26 * lun - .52 * h, -.05 * h + .02 * b);
    A.leg('L', .30 * (1 - h) + .45 * lun + .06, .30 * (1 - h) + .38 * lun + .10, 0, .15); A.leg('R', -.24 * (1 - h) - .22 * lun + .04, .14 + .1 * lun, -.12 * (1 - h) - .3 * lun, .17);
    A.reach('R', lerp(lerp(.52, .12, r), .93, h), lerp(lerp(1.0, 1.22, r), 1.66, h) + .014 * b, lerp(lerp(-.2, -.84, r), -.24, h), [lerp(1.2, .5, h), -1, .35], true); A.r('handR', lerp(-.25, 0, h), lerp(-.4, -1.2, h), 0); A.s.curlR = lerp(.05, 1.45, ss(.26, .38, t));
    A.arm('L', .6 * r, .8, .5); A.reach('L', -.430, -.275, -.050, [-1.6, -.1, .9], false, h); A.r('handL', .2, -.9 * h, .75 * h); A.s.curlL = lerp(.1, 1.35, h);
    A.look(h > .5 ? 'beam' : 'bark', { browY: lerp(-.4, .35, h), browA: .55 * h, browT: lerp(.45, .05, h), lo: lerp(.1, .42, h), up: .10 * h, lx: .55 * h, ly: -.10 * h });
  },
  stumble(A, t, sp) {   // boot catches, arms windmill, dignity briefly misplaced
    const k = exp(-t * 2.0), w = t * 15, g = legsM(A, max(.8, sp)); A.s.pitch = -.15 - .42 * k * ss(0, .12, t); A.s.roll = sin(t * 8) * .15 * k; A.s.hop += abs(sin(t * 9)) * .04 * k; A.r('spine', .12 * k, sin(w * .5) * .12 * k).r('chest', .16 * k, sin(w * .5) * .26 * k).r('head', .34 * k + .05, 0, -sin(t * 8) * .18 * k);
    for (const [s, o] of [['R', 0], ['L', PI]]) A.arm(s, .9 + sin(w * .8 + o) * 1.35, .95 + cos(w * .8 + o) * .45, .35 + .3 * sin(w + o)); A.s.curlR = A.s.curlL = .08; A.look('bark', { browY: 1.1, browT: -.18, up: 0, ly: -.3 });
  },
  cheer(A, t) {   // got it back: wrench to the sky, free fist pumping
    const T = A.time, c = (T * 1.35) % 1, up = sin(c * TAU), w = sin(T * 1.35 * PI), sq = .5 + .5 * up; A.s.sq = 1 + .025 * up; A.s.yaw = .10 * w; A.r('hips', 0, .05 * w, .04 * w).r('spine', .06, 0, -.04 * w).r('chest', .12 + .03 * up, -.10, -.03 * w).r('head', .20 + .05 * up, .16 * w, .06 * w);
    A.leg('L', .16 + .10 * (1 - sq), .20 + .24 * (1 - sq), 0, .20); A.leg('R', .06 + .12 * (1 - sq), .18 + .24 * (1 - sq), 0, .20); A.arm('R', 2.62 + .10 * up, .50, .26 - .14 * up, 0).r('handR', -1.12 + .08 * up, 0, .10 * w); A.arm('L', .85 + .45 * up, .52, 1.75 + .25 * up, .3); A.s.curlR = 1.35; A.s.curlL = 1.4;
    A.look('beam', { browY: .9, lo: .62, up: .46, browT: -.08 });
  },
};
const cfgM = {
  anims: animsM, cadence: 1.95, leanAmt: .8, lidOpen: .66, browAmt: .017, saccade: false, mouths: ['grump', 'bark', 'beam'], headK: 1.13, runs: ['throw', 'stumble'], fade: { run: .18, throw: .09, grab: .26, stumble: .09, cheer: .22, idle: .30 },
  sole: [[-.18, .14], [-.18, -.18], [-.165, -.285]], talk: (A) => A.mouth === 'bark' ? .16 * sin(A.time * 19) + .10 * sin(A.time * 31) : 0,
  secondary(A, dt, v, lv) {
    const b = A.b, S = (n, t, k, c) => A.spring(n, t, k, c, dt), T = A.time, by = S('bel', clamp(-v * .11, -.32, .32), 130, 8.5), bx = S('belx', clamp(-lv * .8 - A.j[2].quaternion.y * .25, -.35, .35), 110, 8);
    b.belly.position.copy(b.belly.rest); b.belly.position.y += by * .20; b.belly.position.x += bx * .12; b.belly.rotation.set(by * .24, -bx * .3, 0); b.belly.scale.set(1 - by * .10, 1 + by * .22, 1 - by * .14);
    b.ruff.rotation.set(clamp(by * .5, -.12, .12), 0, bx * .25); b.rag.rotation.set(S('rag', clamp(v * .30, -.9, .5) + .06, 80, 5), 0, S('ragx', clamp(-lv * 1.6 - A.j[0].quaternion.y * .9, -.8, .8), 60, 4));
    const ev = S('ear', clamp(-v * .20, -.5, .5), 190, 9), back = A.anim === 'run' || A.anim === 'throw' ? .35 : A.anim === 'stumble' ? -.3 : 0, eb = S('eb', back, 90, 14), fk = ss(.95, .99, sin(T * 1.3)) * sin(T * 34) * .30; for (const q of ['R', 'L']) { const g = q === 'R' ? 1 : -1; b['ear' + q].rotation.set(eb * .5 + ev * .2, 0, g * -(eb * .45 - ev * .45 + (q === 'L' ? fk : 0))); }
  },
};
/** Chief Mo, grizzly, shop boss, owner of a very particular torque wrench. */
export function createChaser() {
  const A = new Actor(buildMo(), cfgM), w = wrenchMesh(); w.position.set(-.030, -.105, -.02); w.rotation.set(-PI / 2, 0, 0); w.translateY(.30); w.visible = false; A.b.handR.add(w); const fist = new THREE.Object3D(); fist.position.set(-.035, -.115, 0); A.b.handR.add(fist);
  return { group: A.group, update: (dt, p) => A.update(dt, p), parts: { wrench: w, fist, head: A.b.head, handR: A.b.handR, handL: A.b.handL, chest: A.b.chest, body: A.mesh } };
}
