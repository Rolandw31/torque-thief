// Props, vehicles and pickups for the chase game. Every builder paints into a Kit (one merged geometry = one draw call),
// geometry is built once and cached, so makeProp() only allocates a Mesh. Obstacles span z = 0 (near face) to -len.
import { THREE, Kit, PAL, toy, registerDecal, DISPLAY_FONT, ngon, rng } from './art.js';
import { PLATFORM_H } from './config.js';

const PI = Math.PI, H = PI / 2, D = PI / 180;
const AX = [0, 0, H], AZ = [H, 0, 0], UP = [-H, 0, 0], RIGHT = [0, H, 0], LEFT = [0, -H, 0], BACK = [0, PI, 0];   // cylinder axes, decal facings
const GUN = 0x3a424c, ALU = 0xcfd8df, COPPER = 0xe08a4a, DARK = 0x0d1014, WARM = 0xffb340;

/* ================= decals (drawn on first use, so a page may load its display font before calling us) ================= */
const LETTERS = {   // our own chunky block lettering, 100 units tall
  W: [122, [[0, 0], [29, 0], [37, 58], [48, 14], [74, 14], [85, 58], [93, 0], [122, 0], [104, 100], [74, 100], [61, 54], [48, 100], [18, 100]]],
  A: [98, [[32, 0], [66, 0], [98, 100], [67, 100], [62, 82], [36, 82], [31, 100], [0, 100]], [[49, 32], [42, 60], [56, 60]]],
  T: [86, [[0, 0], [86, 0], [86, 28], [58, 28], [58, 100], [28, 100], [28, 28], [0, 28]]],
};
const BOLT2D = [[.12, 1], [-.52, -.12], [-.08, -.12], [-.2, -1], [.52, .2], [.08, .2], [.3, 1]];
const poly = (c, pts) => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); };
function teamWord(c, x, y, h, fill) {
  c.save(); c.translate(x + h * .18, y); c.scale(h / 100, h / 100); c.transform(1, 0, -.18, 1, 0, 0); c.fillStyle = fill;
  for (const ch of 'WATT') { const [w, ...loops] = LETTERS[ch]; c.beginPath(); for (const l of loops) { l.forEach(([a, b], i) => i ? c.lineTo(a, b) : c.moveTo(a, b)); c.closePath(); } c.fill('evenodd'); c.translate(w + 12, 0); }
  c.restore();
}
function mark(c, x, y, r, nut, bolt) {   // lightning bolt in a hex nut
  poly(c, ngon(6, r, H).map(([a, b]) => [x + a, y + b])); c.lineJoin = 'round'; c.lineWidth = r * .26; c.strokeStyle = nut; c.stroke();
  poly(c, BOLT2D.map(([a, b]) => [x + a * r * .62, y - b * r * .62])); c.fillStyle = bolt; c.fill();
}
function words(c, w, h, text, size, color, x = w / 2, y = h / 2) { c.font = `${size}px ${DISPLAY_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = color; c.fillText(text, x, y + size * .04, w * .96); }
const RIVALS = [
  { main: PAL.teal, hot: 0x3fe0cf, dark: 0x10343a, trim: PAL.yellow, num: '07' }, { main: PAL.red, hot: 0xff6a4d, dark: 0x2a1418, trim: PAL.white, num: '88' },
  { main: PAL.violet, hot: 0xa27bff, dark: 0x1f1838, trim: PAL.lime, num: '42' }, { main: PAL.blue, hot: 0x4fa3ff, dark: 0x101f3c, trim: PAL.orangeHot, num: '13' },
];
let inked = false;
function ink() {
  if (inked) return; inked = true;
  registerDecal('p_team', 560, 150, (c, w, h) => teamWord(c, 8, 16, 118, '#fffaf0'));
  registerDecal('p_mark', 150, 150, (c) => mark(c, 75, 75, 58, '#fffaf0', '#ffc22e'));
  registerDecal('p_car', 150, 150, (c) => { c.fillStyle = '#fffaf0'; c.beginPath(); c.arc(75, 75, 74, 0, 7); c.fill(); words(c, 150, 150, '10', 88, '#14171c'); });
  registerDecal('p_hv', 150, 134, (c) => { poly(c, [[75, 10], [142, 126], [8, 126]]); c.lineJoin = 'round'; c.lineWidth = 16; c.strokeStyle = '#14171c'; c.stroke(); c.fillStyle = '#ffd21f'; c.fill(); poly(c, BOLT2D.map(([a, b]) => [75 + a * 34, 82 - b * 38])); c.fillStyle = '#14171c'; c.fill(); });
  registerDecal('p_tech', 540, 104, (c, w, h) => words(c, w, h, 'TECH INSPECTION', 62, '#fffaf0'));
  registerDecal('p_scrut', 440, 90, (c, w, h) => words(c, w, h, 'SCRUTINEERING', 54, '#fffaf0'));
  registerDecal('p_hvtext', 230, 50, (c, w, h) => words(c, w, h, 'HIGH VOLTAGE', 34, '#14171c'));
  registerDecal('p_caution', 280, 44, (c, w, h) => { c.fillStyle = '#14171c'; for (let i = 0; i < 4; i++) { poly(c, [[i * 13, 44], [i * 13 + 20, 0], [i * 13 + 26, 0], [i * 13 + 6, 44]]); c.fill(); poly(c, [[w - 60 + i * 13, 44], [w - 40 + i * 13, 0], [w - 34 + i * 13, 0], [w - 54 + i * 13, 44]]); c.fill(); } words(c, 150, h, 'CAUTION', 32, '#14171c', w / 2); });
  registerDecal('p_screen', 190, 140, (c, w, h) => { c.fillStyle = '#062a30'; c.fillRect(0, 0, w, h); c.fillStyle = '#0f6f73'; c.fillRect(0, 0, w, 24); words(c, w, 24, 'PACK A  398 V', 14, '#d8fff8', w / 2, 12); words(c, w, h, '87%', 50, '#5dffe0', 64, 62); for (let i = 0; i < 8; i++) { c.fillStyle = i < 7 ? '#8fdc2c' : '#1c4a40'; c.fillRect(14 + i * 21, 98, 16, 28); } c.strokeStyle = '#ffc22e'; c.lineWidth = 4; c.beginPath(); [[122, 82], [134, 60], [146, 70], [158, 44], [174, 36]].forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); });
  registerDecal('p_cnc', 120, 130, (c, w, h) => { c.fillStyle = '#0b2238'; c.fillRect(6, 6, 108, 60); c.fillStyle = '#39b8ff'; ['X  10.000', 'Y  -4.250', 'Z   0.100'].forEach((t, i) => { c.font = '700 15px ui-monospace, Menlo, monospace'; c.fillText(t, 14, 24 + i * 17); }); for (let i = 0; i < 15; i++) { c.fillStyle = ['#e6edf3', '#ffc22e', '#2fb457', '#e8322b'][[0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 0, 0, 1, 0, 3][i]]; c.fillRect(8 + (i % 5) * 21, 74 + (i / 5 | 0) * 18, 16, 13); } });
  registerDecal('p_stop', 150, 48, (c, w, h) => words(c, w, h, 'E-STOP', 36, '#14171c'));
  registerDecal('p_10mm', 200, 76, (c, w, h) => words(c, w, h, '10mm', 60, '#9c4308'));
  registerDecal('p_2x', 140, 100, (c, w, h) => words(c, w, h, '2X', 84, '#fffaf0'));
  registerDecal('p_lost', 190, 56, (c, w, h) => { c.fillStyle = '#fffaf0'; c.fillRect(0, 0, w, h); words(c, w, h, '10mm', 30, '#14171c', 52); words(c, 90, h, 'GONE', 26, '#e8322b', 142); c.strokeStyle = '#e8322b'; c.lineWidth = 5; c.beginPath(); c.moveTo(8, 34); c.lineTo(96, 22); c.stroke(); });
  registerDecal('p_inside', 250, 110, (c, w, h) => { words(c, w, h, 'RACE CAR', 40, '#fffaf0', w / 2, 32); words(c, w, h, 'DO NOT DROP', 28, '#fffaf0', w / 2, 80); });
  registerDecal('p_boss', 120, 84, (c, w, h) => { words(c, w, h, 'SHOP', 36, '#d2600f', 60, 24); words(c, w, h, 'BOSS', 36, '#14171c', 60, 60); });
  RIVALS.forEach((r) => registerDecal('p_n' + r.num, 96, 96, (c, w, h) => { c.fillStyle = '#fffaf0'; c.beginPath(); c.arc(48, 48, 47, 0, 7); c.fill(); words(c, w, h, r.num, 52, '#14171c'); }));
}

/* ================= modelling helpers ================= */
const GLOW = [.45, 0, .5], LAMP = [.35, 0, .55], HOT = 0xf01206, GO = 0x08b83c;        // emissives kept low enough to stay saturated after tone mapping
/** 44-triangle bevelled box: flat faces keep their face normal, so the bevels shade like a rounded edge. */
function bevelBox(w, h, d, r) {
  const pos = [], nor = [], idx = [], id = (sx, sy, sz, ax) => ((sx > 0) * 4 + (sy > 0) * 2 + (sz > 0)) * 3 + ax, S = [-1, 1];
  for (const x of S) for (const y of S) for (const z of S) for (let a = 0; a < 3; a++) { pos.push(x * (w / 2 - (a === 0 ? 0 : r)), y * (h / 2 - (a === 1 ? 0 : r)), z * (d / 2 - (a === 2 ? 0 : r))); nor.push(a === 0 ? x : 0, a === 1 ? y : 0, a === 2 ? z : 0); }
  const P = (i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), tri = (a, b, c) => { const A = P(a), n = P(b).sub(A).cross(P(c).sub(A)); n.dot(A.add(P(b)).add(P(c))) >= 0 ? idx.push(a, b, c) : idx.push(a, c, b); }, quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  const at = (ax, s, u, v) => { const q = [0, 0, 0]; q[ax] = s; q[(ax + 1) % 3] = u; q[(ax + 2) % 3] = v; return q; };
  for (let ax = 0; ax < 3; ax++) for (const s of S) quad(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => id(...at(ax, s, u, v), ax)));
  for (let ax = 0; ax < 3; ax++) for (const u of S) for (const v of S) { const a = (ax + 1) % 3, b = (ax + 2) % 3, p = at(ax, -1, u, v), q = at(ax, 1, u, v); quad(id(...p, a), id(...q, a), id(...q, b), id(...p, b)); }
  for (const x of S) for (const y of S) for (const z of S) tri(id(x, y, z, 0), id(x, y, z, 1), id(x, y, z, 2));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
const bx = (k, s, p, c, o = {}) => o.seg ? k.box(s, p, c, o) : k.geo(bevelBox(...s, Math.min(o.r ?? Math.min(...s) * .18, Math.min(...s) / 2 - 1e-3)), c, { ...o, pos: p });
/** Long bevelled bar running from z = pos[2] toward -Z, ringed every 1.75 m so it follows the per-vertex world curve. */
function beam(k, [w, h, L], [x, y, z0], c, { r = .03, ...o } = {}) {
  const a = w / 2, b = h / 2, R = [[a, r - b, 1, 0], [a, b - r, 1, 0], [a - r, b, 0, 1], [r - a, b, 0, 1], [-a, b - r, -1, 0], [-a, r - b, -1, 0], [r - a, -b, 0, -1], [a - r, -b, 0, -1]], n = Math.max(1, Math.ceil(L / 1.75)), pos = [], nor = [], idx = [];
  for (let i = 0; i <= n; i++) for (const [px, py, nx, ny] of R) { pos.push(px, py, -i / n * L); nor.push(nx, ny, 0); }
  for (let i = 0; i < n; i++) for (let j = 0; j < 8; j++) { const p = i * 8 + j, q = i * 8 + (j + 1) % 8; idx.push(p, p + 8, q, q, p + 8, q + 8); }
  for (const [z, s] of [[0, 1], [-L, -1]]) { const b0 = pos.length / 3; for (const [px, py] of R) { pos.push(px, py, z); nor.push(0, 0, s); } for (let j = 1; j < 7; j++) s > 0 ? idx.push(b0, b0 + j, b0 + j + 1) : idx.push(b0, b0 + j + 1, b0 + j); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return k.geo(g, c, { ...o, pos: [x, y, z0] });
}
/** Extruded plate with a single-step chamfer (cheaper than Kit.ext). */
function plate(k, pts, d, pos, c, { bevel = 0, holes = [], ...o } = {}) {
  const V2 = (p) => p.map(q => new THREE.Vector2(...q)), sh = new THREE.Shape(V2(pts)); for (const h of holes) sh.holes.push(new THREE.Path(V2(h)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: d - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 1 }); g.translate(0, 0, bevel - d / 2); return k.geo(g, c, { ...o, pos });
}
const slab = (k, s, p, c, o) => k.box(s, p, c, { r: 0, ...o });                       // 12-triangle hard box
const _y = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3(), _qq = new THREE.Quaternion(), _ee = new THREE.Euler();
/** Straight rod from a to b. */
function rod(k, a, b, r, c, o = {}) {
  _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = _v.length(); _ee.setFromQuaternion(_qq.setFromUnitVectors(_y, _v.divideScalar(L)));
  return k.cyl([r, o.r0 ?? r, L], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], c, { seg: 8, open: true, mat: 'metal', ...o, rot: [_ee.x, _ee.y, _ee.z] });
}
const hex = (k, p, r, c = PAL.steel, rot = AZ, h = r * .7) => k.cyl([r * .86, r, h], p, c, { seg: 6, mat: 'metal', rot });
/** Flat single-sided graphic from an outline (faces +Z before rot). */
const flat = (k, pts, pos, c, o = {}) => k.geo(new THREE.ShapeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), 6), c, { ...o, pos });
const clip = (P, ax, v, s) => P.flatMap((p, i) => { const q = P[(i + 1) % P.length], a = s * (p[ax] - v), b = s * (q[ax] - v), t = a / (a - b), m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; return a >= 0 ? (b >= 0 ? [p] : a > 0 ? [p, m] : [p]) : b > 0 ? [m] : []; });
/** Cut a long flat graphic into 1.75 m strips along axis ax, again so it hugs the curved world. */
const strips = (P, ax) => { const v = P.map(p => p[ax]), lo = Math.min(...v), hi = Math.max(...v), n = Math.max(1, Math.ceil((hi - lo) / 1.75)), w = (hi - lo) / n; return n === 1 ? [P] : Array.from({ length: n }, (_, i) => clip(clip(P, ax, lo + i * w, 1), ax, lo + (i + 1) * w, -1)); };
const slant = (x, y, w, h, s = h * .45) => [[x, y], [x + w, y], [x + w + s, y + h], [x + s, y + h]];
/** Hanging cable: parabola whose lowest point is `low`. */
function sag(k, a, b, low, r, c, o = {}) {
  const s = (a[1] + b[1]) / 2 - low, pts = Array.from({ length: 7 }, (_, i) => { const t = i / 6; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - s * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; });
  return k.tube(pts, r, c, { seg: 12, rseg: 6, mat: 'plastic', ...o });
}
const skin = (pos, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; };

/* Bodywork: a stack of superellipse rings [z, width, height, yCentre, squareness, cut]; cut = half angle in degrees left open at the top (cockpit). */
function ringPoint([z, w, h, y, p = 2.6, cut = 0], t, grow = 0) {
  const a = H + cut * D + t * (2 * PI - 2 * cut * D), c = Math.cos(a), s = Math.sin(a), e = 2 / p;
  return [Math.sign(c) * Math.abs(c) ** e * (w / 2 + grow), y + Math.sign(s) * Math.abs(s) ** e * (h / 2 + grow), z];
}
function smoothSecs(S, sub) {   // Catmull-Rom between rings, linear on the cut
  const out = [];
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < sub; j++) {
    const t = j / sub, g = (q) => S[Math.max(0, Math.min(S.length - 1, i + q))];
    out.push([0, 1, 2, 3, 4, 5].map((n) => { const f = (q) => g(q)[n] ?? (n === 4 ? 2.6 : 0), a = f(-1), b = f(0), c = f(1), d = f(2); return n === 5 || n === 0 ? b + (c - b) * t : .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); }));
  }
  out.push(S[S.length - 1]); return out;
}
/** o: n points per ring, t0/t1 = partial strip (for stripes), grow = offset, flip = inside faces, capA/capB = close the ends */
function loft(S, { n = 24, t0 = 0, t1 = 1, grow = 0, flip = false, capA = false, capB = false } = {}) {
  const pos = [], idx = [], full = t0 === 0 && t1 === 1, tri = (a, b, c) => flip ? idx.push(a, c, b) : idx.push(a, b, c);
  for (const s of S) for (let j = 0; j <= n; j++) pos.push(...ringPoint(s, t0 + (t1 - t0) * j / n, grow));
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, c = a + n + 1; tri(a, a + 1, c); tri(a + 1, c + 1, c); }
  for (const [on, i, rev] of [[capA, 0, true], [capB, S.length - 1, false]]) if (on) {
    const b = pos.length / 3; pos.push(0, S[i][3], S[i][0]); for (let j = 0; j <= n; j++) pos.push(...ringPoint(S[i], j / n, grow));
    for (let j = 1; j <= n; j++) rev !== flip ? idx.push(b, b + j + 1, b + j) : idx.push(b, b + j, b + j + 1);
  }
  const g = skin(pos, idx);
  if (full) { const N = g.attributes.normal; S.forEach((s, i) => { if (s[5]) return; const a = i * (n + 1), b = a + n; _v.set(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, _v.x, _v.y, _v.z); N.setXYZ(b, _v.x, _v.y, _v.z); }); }
  return g;
}
/* Race wing skin. secs: [x, chord, yLE, zLE, pitchDeg (tail up), thickness, camber (belly down)], leading edge toward -Z. */
function foil(secs, n = 5) {
  const M = n * 2, pos = [], idx = [], prof = [];
  for (let j = 0; j <= M; j++) { const x = 1 - Math.cos((j <= n ? 1 - j / n : (j - n) / n) * H); prof.push([x, 5 * (.2969 * Math.sqrt(x) - .126 * x - .3516 * x * x + .2843 * x ** 3 - .1036 * x ** 4) + .13 * x, j <= n ? 1 : -1]); }
  for (const [X, c, y, z, a, t = .16, m = .07] of secs) for (const [u, v, s] of prof) { const cx = u * c, cy = (s * v * t - m * 4 * u * (1 - u)) * c, ca = Math.cos(a * D), sa = Math.sin(a * D); pos.push(X, y + cy * ca + cx * sa, z + cx * ca - cy * sa); }
  const R = M + 1; for (let i = 0; i < secs.length - 1; i++) for (let j = 0; j < R; j++) { const a = i * R + j, b = i * R + (j + 1) % R; idx.push(a, a + R, b, b, a + R, b + R); }
  for (const [i, rev] of [[0, false], [secs.length - 1, true]]) { const b = pos.length / 3; for (let j = 0; j < R; j++) pos.push(...pos.slice((i * R + j) * 3, (i * R + j) * 3 + 3)); for (let j = 1; j < R - 1; j++) rev ? idx.push(b, b + j + 1, b + j) : idx.push(b, b + j, b + j + 1); }
  return skin(pos, idx);
}
const wingEl = (k, x0, x1, c, y, z, a, color, o = {}) => k.geo(foil([[x0, c, y, z, a, o.t, o.m], [x1, c, y, z, a, o.t, o.m]], o.n), color, { mat: 'carbon', ...o });
/** Decal on the back (underside) of a wing element, readable from behind. */
const wingText = (k, name, w, c, y, z, a, color, o = {}) => { const s = Math.sin(a * D), q = Math.cos(a * D), d = c * ((o.t ?? .16) * .56 + (o.m ?? .07)) + .012; return k.decal(name, [w, o.h], [o.x ?? 0, y + c * .5 * s - d * q, z + c * .5 * q + d * s], color, { mat: 'carbon', ...o, rot: [H - a * D, 0, 0] }); };

/** Slick tyre, axis along local Y. o: r, w, bore, band colour, rim colour (omit for a bare tyre), seg */
function tyre(k, at, { r = .33, w = .28, bore = .19, band, rim, seg = 20, spokes = 5, lip = PAL.orange, both = true, lo = true, line } = {}) {
  k.at(at, () => {
    const h = w / 2; if (lo) k.lathe([[bore, -h], [r - .075, -h], [r - .006, -h * .72], [r - .006, h * .72], [r - .075, h], [bore, h], ...(rim === undefined ? [[bore, -h]] : [])], [0, 0, 0], PAL.rubber, { seg, mat: 'rubber' });
    else k.lathe([[bore, -h * .84], [bore + .03, -h], [r - .075, -h], [r - .02, -h * .84], [r, -h * .5], [r, h * .5], [r - .02, h * .84], [r - .075, h], [bore + .03, h], [bore, h * .84], ...(rim === undefined ? [[bore, -h * .84]] : [])], [0, 0, 0], PAL.rubber, { seg, mat: 'rubber' });
    if (band !== undefined) for (const s of both ? [1, -1] : [1]) for (const a of [.35, .35 + PI]) k.geo(new THREE.RingGeometry(bore + (lo ? .022 : .035), r - .08, lo ? 6 : 10, 1, a, 2.2), band, { pos: [0, s * (h + .004), 0], rot: [-s * H, 0, 0], mat: 'soft' });
    if (line) k.cyl([r - .002, r - .002, w * .16], [0, 0, 0], band, { seg, open: true, mat: 'soft' });
    if (rim === undefined) return;
    k.lathe([[bore + .012, h * .8], [bore + .006, h * .98], [bore - .022, h * .98], [bore - .034, h * .3], [.03, h * .3]], [0, 0, 0], GUN, { seg, mat: 'brushed' });
    lo ? k.geo(new THREE.RingGeometry(bore - .022, bore + .016, seg, 1), lip, { pos: [0, h + .003, 0], rot: UP, mat: 'gloss' }) : k.geo(new THREE.TorusGeometry(bore - .004, .015, 5, seg), lip, { pos: [0, h * .96, 0], rot: [H, 0, 0], mat: 'gloss' });
    for (let i = 0; i < spokes; i++) k.at({ rot: [0, i / spokes * 2 * PI, 0] }, () => slab(k, [bore * .32, h * .34, bore - .02], [0, h * .6, bore * .5], rim, { mat: 'brushed' }));
    k.cyl([bore * .3, bore * .42, h * .5], [0, h * .72, 0], rim, { seg: lo ? 6 : 10, mat: 'brushed' }); k.cyl([bore * .17, bore * .22, .05], [0, h * 1.02, 0], PAL.gold, { seg: 6, mat: 'gold' });
  });
}
/** Combination wrench lying in XY along X, centred. */
function wrench(k, at, L = .8, color = PAL.chrome, mat = 'metal', lite = true) {
  k.at(at, () => {
    if (lite) { const R = L * .155, d = L * .11, arc = Array.from({ length: 7 }, (_, i) => { const a = .62 + i / 6 * (2 * PI - 1.24); return [Math.cos(a) * R, Math.sin(a) * R]; }); slab(k, [L * .62, L * .09, d * .7], [0, 0, 0], color, { mat }); plate(k, [...arc, [-R * .22, -R * .44], [-R * .22, R * .44]], d, [L * .4, 0, 0], color, { mat, rot: [0, 0, .26] }); plate(k, ngon(8, R), d, [-L * .38, 0, 0], color, { mat, holes: [ngon(6, R * .56)] }); return; }
    const R = L * .155, d = L * .1, arc = Array.from({ length: 13 }, (_, i) => { const a = .62 + i / 12 * (2 * PI - 1.24); return [Math.cos(a) * R, Math.sin(a) * R]; });
    k.ext([[-L * .3, -L * .05], [L * .3, -L * .04], [L * .3, L * .04], [-L * .3, L * .05]], d * .72, [0, 0, 0], color, { mat, bevel: d * .16 });
    k.ext([[-L * .24, -L * .02], [L * .22, -L * .016], [L * .22, L * .016], [-L * .24, L * .02]], d * .8, [0, 0, 0], PAL.orange, { mat: 'paint' });
    k.ext([...arc, [-R * .22, -R * .44], [-R * .22, R * .44]], d, [L * .4, 0, 0], color, { mat, bevel: d * .16, rot: [0, 0, .26] });
    k.ext(ngon(14, R), d, [-L * .38, 0, 0], color, { mat, bevel: d * .16, holes: [ngon(6, R * .56)] });
  });
}
/** Rubber-footed post for gantries, x = +-1.05. */
function post(k, x, h, color, z = -.4) {
  bx(k, [.3, .1, .7], [x, .05, z], PAL.carbon, { mat: 'rubber' }); bx(k, [.13, h - .06, .13], [x, h / 2 + .03, z], color, { mat: 'gloss', r: .03 });
  for (const y of [.32, .52, .72]) bx(k, [.145, .1, .145], [x, y, z], y === .52 ? PAL.carbon : PAL.yellow, { r: .02 });
  for (const s of [-1, 1]) rod(k, [x, .5, z], [x, .1, z + s * .28], .028, PAL.steelDark);
}
function boltShape(k, s, d, pos, color, o = {}) { k.ext(BOLT2D.map(([a, b]) => [a * s, b * s]), d, pos, color, { mat: GLOW, bevel: d * .25, ...o }); }
/** Yellow hazard sign with the HV triangle. */
function hvSign(k, w, pos, o = {}) { k.at({ pos, rot: o.rot }, () => { bx(k, [w, w * .96, .05], [0, 0, 0], PAL.white, { r: .025 }); k.decal('p_hv', [w * .86], [0, .005, .031], PAL.white); if (o.back) k.decal('p_hv', [w * .86], [0, .005, -.031], PAL.white, { rot: BACK }); }); }
/** Chunky HV connector, plug face along +Z. */
function hvPlug(k, pos, rot, s = 1) { k.at({ pos, rot, scale: s }, () => { bx(k, [.16, .13, .16], [0, 0, 0], PAL.hv, { mat: 'plastic', r: .025 }); bx(k, [.19, .16, .05], [0, 0, .06], 0xff8a30, { mat: 'plastic', r: .02 }); slab(k, [.07, .035, .1], [0, .082, -.01], PAL.carbon); }); }

/* ================= the cars ================= */
const TUB = [[-1.53, .12, .08, .24, 2.2], [-1.49, .26, .17, .245, 2.3], [-1.34, .37, .25, .265, 2.5], [-1, .48, .36, .315, 2.7], [-.7, .6, .45, .36, 2.9], [-.47, .7, .52, .4, 3], [-.38, .73, .54, .405, 3.2, 40], [0, .8, .56, .41, 3.4, 50], [.33, .78, .58, .42, 3.4, 46], [.45, .74, .64, .45, 3.2], [.76, .57, .54, .43, 3], [1, .36, .34, .4, 2.8], [1.08, .24, .22, .39, 2.4]];
const POD = [[-.3, .2, .27, .3, 4], [-.27, .27, .33, .3, 4], [-.1, .33, .37, .31, 4.2], [.25, .34, .38, .315, 4.2], [.5, .28, .33, .3, 3.6], [.78, .13, .2, .25, 3]];
function wishbones(k, z, y, xo, inner, c, low) {   // both sides: upper + lower arms and a pushrod
  for (const s of [-1, 1]) {
    for (const [yy, dy, xi] of [[y - .09, 0, inner], [y + .12, .02, inner + .02]]) for (const dz of [-.19, .2]) rod(k, [s * xi, yy + dy, z + dz], [s * xo, yy, z], .021, GUN, { seg: 6 });
    rod(k, [s * xo * .96, y - .07, z + .01], [s * (inner - .02), y + .27, z + .06], .026, c, { mat: 'gloss', seg: 7 });
    if (low) { slab(k, [.07, .3, .15], [s * (xo + .01), y, z], PAL.steel, { mat: 'brushed' }); continue; }
    bx(k, [.07, .32, .16], [s * (xo + .01), y, z], PAL.steel, { mat: 'brushed', r: .025 }); k.cyl([.16, .16, .025], [s * (xo + .05), y, z], PAL.steelDark, { rot: AX, mat: 'metal', seg: 12 });
    bx(k, [.075, .13, .08], [s * (xo + .05), y + .07, z + .13], PAL.gold, { mat: 'gloss', r: .02 });
  }
}
function coilover(k, a, b, c = PAL.yellow, n = 10) {
  rod(k, a, b, .02, PAL.chrome, { seg: 6 }); const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), P = Array.from({ length: n }, (_, i) => [i % 2 ? .056 : .034, (i / (n - 1) - .5) * L * .68]);
  _ee.setFromQuaternion(_qq.setFromUnitVectors(_y, _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize())); k.lathe(P, a.map((v, i) => (v + b[i]) / 2), c, { seg: n > 6 ? 9 : 6, rot: [_ee.x, _ee.y, _ee.z], mat: 'gloss' });
}
function frontWing(k, L, span = .97, bevel = .008) {
  wingEl(k, -span, span, .3, .13, -1.66, 3, L.dark, { t: .16 });
  for (const s of [-1, 1]) {
    const x0 = Math.min(s * .24, s * span), x1 = Math.max(s * .24, s * span);
    wingEl(k, x0, x1, .19, .175, -1.42, 24, L.main, { mat: 'gloss', n: 4 }); wingEl(k, x0, x1, .15, .265, -1.29, 46, L.trim, { mat: 'gloss', n: 4 });
    plate(k, [[0, -.02], [.42, -.02], [.5, .16], [.47, .3], [.2, .27], [0, .13]], .035, [s * span, .08, -1.68], L.dark, { rot: LEFT, mat: 'carbon', bevel });
    plate(k, [[.02, 0], [.41, 0], [.46, .12]], .042, [s * span, .08, -1.68], L.main, { rot: LEFT, mat: 'gloss' });
    plate(k, [[0, 0], [.2, 0], [.16, .14], [.03, .12]], .03, [s * .1, .13, -1.62], L.dark, { rot: LEFT, mat: 'carbon' });
  }
}
function rearWing(k, L, y = .88, sc = 1, num = 'p_car') {
  k.at({ pos: [0, y, 1.1], scale: [1, sc, 1] }, () => {
    wingEl(k, -.84, .84, .36, .02, 0, 9, L.dark, { t: .15 }); wingEl(k, -.84, .84, .2, .1, .31, 34, L.main, { mat: 'gloss' }); wingEl(k, -.84, .84, .33, .2, .41, 60, L.main, { mat: 'gloss', t: .1, m: .04 });
    wingText(k, sc < 1 ? num : 'p_team', sc < 1 ? .24 : 1.08, .33, .2, .41, 60, L.main, { mat: 'gloss', t: .1, m: .04 });
    for (const s of [-1, 1]) {
      plate(k, [[-.03, -.1], [.36, -.16], [.56, -.02], [.61, .28], [.59, .51], [.32, .48], [.1, .22], [-.03, .14]], .045, [s * .86, 0, 0], L.dark, { rot: LEFT, mat: 'carbon', bevel: sc < 1 ? 0 : .01 });
      plate(k, [[.32, .46], [.58, .49], [.6, .29], [.44, .25], [.24, .36]], .055, [s * .86, 0, 0], L.trim, { rot: LEFT, mat: 'gloss' });
      k.decal(num, [.2], [s * .886, .06, .28], L.dark, { rot: s > 0 ? RIGHT : LEFT, mat: 'carbon' });
      plate(k, [[-.3, -.34], [-.2, -.34], [.04, -.04], [.26, .02], [.24, .09], [.02, .06], [-.1, -.04]], .035, [s * .2, 0, 0], L.dark, { rot: LEFT, mat: 'carbon', bevel: sc < 1 ? 0 : .006 });
    }
  });
}
/** Shared open-wheeler, nose toward -Z. low = squat rival version with a driver in it. */
function carBody(k, L, { low = false, sub = 2, n = 28 } = {}) {   // low also drops tessellation
  const S = smoothSecs(TUB, sub), closedS = S.filter(s => s[0] <= -.46), tail = S.filter(s => s[0] >= .44), glossy = { mat: 'gloss' };
  k.geo(loft(S, { n, capA: true, capB: true }), L.main, { ...glossy, grad: L.hot });
  k.geo(loft(S, { n: low ? 6 : 8, t0: .3, t1: .7, grow: .006 }), L.dark, { mat: 'carbon' });                    // carbon belly
  for (const [a, b] of [[.268, .302], [.698, .732]]) k.geo(loft(S, { n: 2, t0: a, t1: b, grow: .008 }), L.trim, glossy);   // pinstripes
  for (const Q of [closedS, tail]) k.geo(loft(Q, { n: 6, t0: -.075, t1: .075, grow: .007 }), L.trim, glossy);     // centre stripe
  k.geo(loft(S.filter(s => s[0] >= -.48 && s[0] <= .46), { n: low ? 8 : 14, grow: -.03, flip: true, capA: true, capB: true }), DARK, { mat: 'matte' });
  const open = S.filter(s => s[5] > 0), edge = [...open.map(s => ringPoint(s, 0, .004)), ...open.slice().reverse().map(s => ringPoint(s, 1, .004))];
  k.tube(edge, .03, PAL.ink, { closed: true, seg: low ? 22 : 32, rseg: low ? 4 : 6, mat: 'rubber' });
  // floor, bargeboards, diffuser
  plate(k, [[-.34, -.62], [.34, -.62], [.4, -.46], [.72, -.36], [.74, .5], [.46, .74], [.4, 1.12], [-.4, 1.12], [-.46, .74], [-.74, .5], [-.72, -.36], [-.4, -.46]], .045, [0, .075, 0], L.dark, { rot: [H, 0, 0], mat: 'carbon', bevel: low ? 0 : .01 });
  slab(k, [1.02, .035, .44], [0, .15, 1.2], L.dark, { rot: [-.3, 0, 0], mat: 'carbon' });
  for (const x of [-.5, .5]) plate(k, [[0, 0], [.4, .03], [.46, .2], [.3, .2], [0, .06]], .045, [x, .06, 1], L.main, { rot: LEFT, mat: 'gloss', bevel: .008 });
  for (const x of [-.17, .17]) plate(k, [[0, 0], [.3, .05], [.32, .1], [0, .02]], .03, [x, .07, 1.02], GUN, { rot: LEFT, mat: 'gloss' });
  for (const s of [-1, 1]) {
    // sidepods with radiator mouths and a flank badge
    k.at({ pos: [s * .56, 0, 0] }, () => {
      const P = smoothSecs(POD, low ? 1 : 2); k.geo(loft(P, { n: low ? 10 : 20, capB: true }), L.main, { ...glossy, grad: L.hot }); k.geo(loft(P, { n: low ? 4 : 8, t0: .34, t1: .66, grow: .006 }), L.dark, { mat: 'carbon' });
      slab(k, [.19, .25, .02], [0, .3, -.27], DARK, { mat: 'matte' }); for (let i = 0; i < (low ? 2 : 4); i++) slab(k, [.18, .018, .03], [0, .21 + i * .06, -.285], PAL.steelDark, { mat: 'metal' });
      for (let i = 0; i < 4; i++) slab(k, [.17, .02, .045], [0, .505 - i * .004, .05 + i * .1], L.dark, { rot: [.5, 0, 0], mat: 'carbon' });       // louvres
    });
    if (!low) { bx(k, [.03, .2, .72], [s * .725, .33, .13], L.dark, { mat: 'carbon', r: .014 }); k.decal('p_team', [.64], [s * .743, .33, .13], L.dark, { rot: s > 0 ? RIGHT : LEFT, mat: 'carbon' }); }
    else { bx(k, [.03, .24, .3], [s * .725, .33, .13], L.dark, { mat: 'carbon', r: .014 }); k.decal('p_n' + L.num, [.22], [s * .743, .33, .13], L.dark, { rot: s > 0 ? RIGHT : LEFT, mat: 'carbon' }); }
    plate(k, [[0, 0], [.34, 0], [.36, .2], [.2, .24]], .035, [s * .5, .08, -.66], L.dark, { rot: [0, -H + s * .16, 0], mat: 'carbon', bevel: .008 }); if (!low) plate(k, [[.2, .2], [.355, .165], [.36, .2], [.2, .24]], .042, [s * .5, .085, -.66], L.main, { rot: [0, -H + s * .16, 0], mat: 'gloss' });
    // HV cable from accumulator to inverter, plus motor can
    k.tube([[s * .2, .66, .56], [s * .3, .69, .7], [s * .34, .56, .88], [s * .3, .4, 1]], .032, PAL.hv, { seg: low ? 6 : 12, rseg: low ? 5 : 7, mat: 'plastic' }); if (!low) hvPlug(k, [s * .2, .67, .54], [-.3, s * .5, 0], .7);
    rod(k, [s * .2, .3, .87], [s * .8, .3, .85], .035, PAL.steel, { seg: 8 });
  }
  if (low) k.cyl([.14, .14, .46], [0, .3, 1.02], PAL.steelDark, { rot: AX, mat: 'brushed', seg: 10 }); else k.lathe([[0, -.24], [.13, -.24], [.13, -.17], [.155, -.16], [.13, -.13], [.155, -.09], [.13, -.06], [.155, -.02], [.13, .02], [.155, .06], [.13, .09], [.155, .13], [.13, .16], [.13, .24], [0, .24]], [0, .3, 1.02], PAL.steel, { rot: AX, mat: 'brushed', seg: 14 });
  wishbones(k, -.95, .3, .72, .22, L.trim, low); wishbones(k, .85, .3, .72, .27, L.trim, low);
  for (const s of [-1, 1]) coilover(k, [s * .05, .53, -.87], [s * .24, .56, -.88], L.trim === PAL.yellow ? PAL.red : PAL.yellow, low ? 6 : 10);
  frontWing(k, L, .97, low ? 0 : .008);
  // nose number plate
  k.at({ pos: [0, .5, -1.04], rot: [.27, 0, 0] }, () => { k.cyl([.135, .145, .03], [0, 0, 0], L.dark, { seg: 20, mat: 'gloss' }); k.decal(low ? 'p_n' + L.num : 'p_car', [.23], [0, .018, 0], L.dark, { rot: low ? UP : [-H, 0, PI], mat: 'gloss' }); });
  bx(k, [.18, .08, .05], [0, .46, 1.12], HOT, { mat: LAMP, r: .02 });
  // seat, dash, steering wheel
  bx(k, [.5, .5, .1], [0, .5, .34], L.dark, { rot: [.22, 0, 0], mat: 'carbon', r: .04 }); if (!low) for (const x of [-.11, .11]) bx(k, [.17, .4, .06], [x, .52, .28], L.main, { rot: [.22, 0, 0], mat: 'cloth' });
}
const HERO = { main: PAL.orange, hot: PAL.orangeHot, dark: PAL.carbon, trim: PAL.white };
function heroBody(k, shell) {
  carBody(k, HERO, { sub: 2, n: 30 }); if (shell) rearWing(k, HERO);
  // roll hoop with braces and headrest
  k.tube([[-.37, .34, .46], [-.37, .8, .46], [-.33, 1.16, .47], [-.2, 1.38, .47], [0, 1.44, .47], [.2, 1.38, .47], [.33, 1.16, .47], [.37, .8, .46], [.37, .34, .46]], .038, GUN, { seg: 26, rseg: 8, mat: 'gloss' });
  for (const s of [-1, 1]) { rod(k, [s * .28, 1.27, .48], [s * .22, .62, .92], .028, GUN, { mat: 'gloss' }); rod(k, [s * .35, .98, .47], [s * .1, .98, .44], .024, GUN, { mat: 'gloss' }); k.sph(.045, [s * .28, 1.27, .48], PAL.orange, { seg: 8, mat: 'gloss' }); }
  bx(k, [.34, .24, .1], [0, 1, .4], PAL.carbon, { mat: 'rubber', r: .045 }); bx(k, [.28, .19, .06], [0, 1, .355], PAL.orange, { mat: 'cloth', r: .028 }); k.decal('p_mark', [.19], [0, 1, .453], PAL.carbon, { mat: 'rubber' });
  k.cyl([.05, .05, .05], [0, 1.395, .47], PAL.ink, { seg: 12 });
  // front hoop, screen, wheel
  k.tube([[-.29, .56, -.42], [-.24, .74, -.42], [0, .8, -.42], [.24, .74, -.42], [.29, .56, -.42]], .026, GUN, { seg: 14, rseg: 7, mat: 'gloss' });
  k.at({ pos: [0, .66, -.3], rot: [-.35, 0, 0] }, () => { bx(k, [.27, .15, .045], [0, 0, 0], PAL.carbon, { mat: 'carbon' }); for (const s of [-1, 1]) k.cap([.028, .1], [s * .145, 0, .005], PAL.orange, { seg: 8, cseg: 3, mat: 'rubber' }); slab(k, [.12, .06, .01], [0, .02, .026], PAL.teal, { mat: GLOW }); for (const s of [-1, 1]) k.cyl([.014, .014, .02], [s * .05, -.045, .026], s > 0 ? PAL.red : PAL.lime, { rot: AZ, seg: 8, mat: GLOW }); });
  rod(k, [0, .66, -.32], [0, .56, -.5], .025, PAL.steelDark);
}

/* ================= obstacles ================= */
function cone(k, at) {
  k.at(at, () => {
    const r = (y) => .205 - (y - .125) * .245; bx(k, [.58, .075, .58], [0, .038, 0], PAL.ink, { mat: 'rubber', r: .03 }); bx(k, [.46, .05, .46], [0, .085, 0], PAL.orange, { r: .022 });
    k.lathe([[.24, .1], [.205, .125], [r(.7), .7], [.05, .765], [.03, .785], [0, .79]], [0, 0, 0], PAL.orange, { seg: 18, grad: PAL.orangeHot, mat: 'gloss' });
    for (const [a, b] of [[.24, .4], [.53, .64]]) k.lathe([[r(a) - .004, a - .008], [r(a) + .012, a], [r(b) + .012, b], [r(b) - .004, b + .008]], [0, 0, 0], PAL.white, { seg: 18, mat: 'soft' });
  });
}
const B = {};   // name -> builder(k)
B.cones = (k) => { cone(k, { pos: [-.67, 0, -.86], rot: [0, .2, 0], scale: 1.16 }); cone(k, { pos: [.67, 0, -.8], rot: [0, -.35, 0], scale: 1.16 }); cone(k, { pos: [-.36, .285, -.36], rot: [0, -.18, -1.92], scale: 1.02 }); hex(k, [.55, .04, -.2], .07, PAL.gold, [0, 0, 0]); };
B.tires = (k) => {
  [[-.67, 3, PAL.orangeHot], [.67, 3, PAL.sky], [0, 2, PAL.yellow]].forEach(([x, n, c], j) => { for (let i = 0; i < n; i++) tyre(k, { pos: [x + (i % 2) * .025 - .0125, .15 + i * .292, -.55 - (j === 2 ? .14 : 0)], rot: [0, i * 1.3 + j, 0] }, { w: .285, bore: .17, band: c, seg: 18, both: false, line: true }); });
  tyre(k, { pos: [0, .335, -.2], rot: [H - .16, 0, 0] }, { w: .25, band: PAL.yellow, rim: PAL.steel, seg: 22, both: false });
};
B.toolbox = (k) => {
  bx(k, [1.72, .1, .72], [0, .07, -.45], PAL.ink, { mat: 'rubber' }); bx(k, [1.76, .4, .74], [0, .3, -.45], PAL.orange, { mat: 'gloss', r: .06, seg: 2 }); bx(k, [1.8, .07, .78], [0, .49, -.45], PAL.orangeDeep, { mat: 'gloss', r: .03 });
  slab(k, [1.56, .02, .58], [0, .53, -.45], DARK, { mat: 'matte' });
  k.at({ pos: [0, .5, -.79], rot: [-.22, 0, 0], scale: [1, .98, 1] }, () => { bx(k, [1.76, .42, .1], [0, .21, 0], PAL.orange, { mat: 'gloss', r: .04 }); slab(k, [1.56, .28, .02], [0, .2, .05], PAL.ink); [.28, .24, .2, .17, .14].forEach((l, i) => wrench(k, { pos: [-.6 + i * .2, .2, .075], rot: [0, 0, H] }, l * 1.15)); k.cyl([.09, .09, .05], [.52, .2, .08], PAL.yellow, { rot: AZ, seg: 16 }); k.cyl([.05, .05, .06], [.52, .2, .085], PAL.ink, { rot: AZ, seg: 12 }); });
  bx(k, [1.6, .11, .3], [0, .56, -.24], PAL.carbon, { r: .02 }); for (let i = 0; i < 7; i++) { const r = .036 + i * .008; k.cyl([r, r, .12], [-.66 + i * .15, .63, -.24], PAL.chrome, { mat: 'metal', seg: 10 }); k.cyl([r * .6, r * .6, .01], [-.66 + i * .15, .692, -.24], DARK, { seg: 6, mat: 'matte' }); }
  for (const [x, z, c, a] of [[.42, -.46, PAL.red, -.3], [.6, -.42, PAL.yellow, .28]]) { k.cap([.05, .16], [x, .72, z], c, { rot: [0, 0, a], seg: 10, cseg: 3, mat: 'gloss' }); k.cyl([.022, .022, .2], [x + Math.sin(a) * .16, .58, z], PAL.chrome, { rot: [0, 0, a], seg: 6, mat: 'metal' }); }
  k.at({ pos: [.05, .66, -.5], rot: [0, 0, .16] }, () => { for (const s of [-1, 1]) k.tube([[s * .02, -.06, 0], [s * .1, .06, 0], [s * .07, .22, 0]], .034, PAL.teal, { seg: 8, rseg: 7, mat: 'gloss' }); });
  wrench(k, { pos: [-.38, .7, -.5], rot: [.2, .1, 1.05] }, .46); wrench(k, { pos: [-.62, .69, -.46], rot: [.1, -.1, 1.9] }, .42);
  for (const x of [-.6, .6]) { bx(k, [.17, .17, .05], [x, .45, -.07], PAL.steel, { mat: 'metal', r: .015 }); bx(k, [.09, .07, .05], [x, .41, -.045], PAL.gold, { mat: 'gloss', r: .015 }); }
  bx(k, [.62, .2, .03], [0, .29, -.078], PAL.carbon, { r: .012 }); k.decal('p_team', [.56], [0, .29, -.06], PAL.carbon); for (const s of [-1, 1]) k.tube([[s * .88, .3, -.6], [s * .97, .33, -.56], [s * .97, .33, -.34], [s * .88, .3, -.3]], .028, PAL.ink, { seg: 8, rseg: 6 });
};
B.pack = (k) => {
  for (const x of [-.78, .78]) for (const z of [-.22, -1.08]) { k.cyl([.1, .1, .08], [x, .1, z], PAL.rubber, { rot: AX, seg: 14, mat: 'rubber' }); k.cyl([.05, .05, .09], [x, .1, z], PAL.orange, { rot: AX, seg: 8 }); slab(k, [.12, .06, .12], [x, .2, z], PAL.steelDark, { mat: 'metal' }); }
  bx(k, [1.92, .1, 1.26], [0, .26, -.65], PAL.steelDark, { mat: 'brushed', r: .03 }); bx(k, [1.94, .05, .06], [0, .3, -.03], PAL.yellow, { r: .02 });
  for (let i = 0; i < 4; i++) {
    const x = -.69 + i * .46; bx(k, [.42, .4, 1.06], [x, .51, -.65], i % 2 ? 0x2f3843 : PAL.carbon, { r: .03, mat: 'gloss' }); slab(k, [.36, .03, .98], [x, .715, -.65], PAL.white, { mat: 'plastic' });
    for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) k.cyl([.068, .075, .05], [x - .09 + a * .18, .74, -.3 - b * .32], a % 2 ? PAL.teal : PAL.sky, { seg: 8, mat: 'gloss' });
    for (let b = 0; b < 2; b++) bx(k, [.3, .03, .1], [x, .775, -.46 - b * .32], COPPER, { mat: 'metal', r: .012 });
    hvPlug(k, [x, .56, -.09], [0, 0, 0], 1.05);
  }
  for (const x of [-.46, 0, .46]) k.tube([[x - .23, .6, -.05], [x - .16, .73, -.03], [x + .16, .73, -.03], [x + .23, .6, -.05]], .034, PAL.hv, { seg: 10, rseg: 7, mat: 'plastic' });
  for (const s of [-1, 1]) k.tube([[s * .93, .3, -1.2], [s * .93, .82, -1.24], [s * .85, .88, -1.24], [0, .88, -1.24]], .035, PAL.orange, { seg: 9, rseg: 6, mat: 'gloss' });
  hvSign(k, .36, [0, .42, .0 - .035], {}); for (const x of [-.6, .6]) slab(k, [.3, .06, .02], [x, .38, -.115], PAL.lime, { mat: GLOW });
};
B.jacks = (k) => {
  k.at({ pos: [0, .17, -1.66], rot: BACK }, () => {
    const S = smoothSecs(TUB.slice(0, 6), 2); k.geo(loft(S, { n: 24, capA: true, capB: true }), PAL.orange, { mat: 'gloss', grad: PAL.orangeHot }); k.geo(loft(S, { n: 10, t0: .3, t1: .7, grow: .006 }), PAL.carbon, { mat: 'carbon' }); k.geo(loft(S, { n: 6, t0: -.075, t1: .075, grow: .007 }), PAL.white, { mat: 'gloss' });
    frontWing(k, HERO, .97); k.at({ pos: [0, .5, -1.04], rot: [.27, 0, 0] }, () => { k.cyl([.135, .145, .03], [0, 0, 0], PAL.carbon, { seg: 18, mat: 'gloss' }); k.decal('p_car', [.23], [0, .018, 0], PAL.carbon, { rot: [-H, 0, PI], mat: 'gloss' }); });
    slab(k, [.56, .4, .03], [0, .4, -.45], PAL.steelDark, { mat: 'brushed' }); wishbones(k, -.86, .32, .74, .2, PAL.white); for (const s of [-1, 1]) coilover(k, [s * .05, .53, -.82], [s * .24, .56, -.82]);
  });
  for (const x of [-.5, .5]) { bx(k, [.36, .06, .5], [x, .03, -.98], PAL.ink, { mat: 'rubber' }); for (const s of [-1, 1]) rod(k, [x + s * .13, .05, -.98], [x, .3, -.98], .032, PAL.yellow, { mat: 'gloss' }); }
  bx(k, [1.2, .07, .12], [0, .31, -.98], PAL.yellow, { r: .025, mat: 'gloss' }); for (const x of [-.24, .24]) bx(k, [.12, .06, .2], [x, .36, -.98], PAL.ink, { mat: 'rubber' });
};

B.harness = (k) => {
  const z = -.4; for (const s of [-1, 1]) post(k, s * 1.05, 2.5, PAL.steelDark, z); bx(k, [2.36, .16, .24], [0, 2.52, z], PAL.orange, { mat: 'gloss', r: .04 }); for (let i = 0; i < 6; i++) hex(k, [-.9 + i * .36, 2.52, z + .125], .035);
  sag(k, [-.98, 2.3, z], [.98, 2.36, z], 1.86, .062, PAL.hv); sag(k, [-.98, 2.1, z + .1], [.98, 2.2, z + .1], 1.56, .068, PAL.hv); sag(k, [-.98, 2.22, z - .1], [.98, 1.92, z - .1], 1.33, .062, 0xff8a30); sag(k, [-.98, 1.86, z + .04], [.98, 1.98, z + .06], 1.1, .07, PAL.hv);
  sag(k, [-.98, 2.4, z + .16], [.98, 2.1, z + .14], 1.72, .05, PAL.ink); sag(k, [-.98, 1.98, z + .16], [.98, 2.28, z + .16], 1.42, .055, PAL.ink); [PAL.teal, PAL.yellow, PAL.red, PAL.sky].forEach((c, i) => sag(k, [-.98, 1.72 + i * .05, z + .13 + (i % 2) * .05], [.98, 1.66 + i * .06, z + .13 + (i % 2) * .05], 1.2 + i * .045, .026, c, { rseg: 5 }));
  for (const s of [-1, 1]) for (const y of [1.76, 2.02, 2.26]) bx(k, [.15, .15, .4], [s * .98, y, z + .03], PAL.carbon, { r: .03 });
  for (const [x, y, r] of [[-.42, 1.36, .3], [.46, 1.4, -.32], [-.1, 1.56, .05]]) bx(k, [.05, .24, .3], [x, y, z + .08], PAL.white, { rot: [0, 0, r], r: .015, mat: 'plastic' });
  hvPlug(k, [-.62, 1.18, z + .2], [.2, .2, .5], 1.25); hvPlug(k, [.6, 1.2, z + .2], [.2, -.2, -.4], 1.25); hvSign(k, .56, [0, 2.12, z + .3], { rot: [-.06, 0, 0], back: true }); for (const s of [-1, 1]) rod(k, [s * .2, 2.38, z + .3], [s * .2, 2.52, z + .1], .022, PAL.steel);
};
B.rearwing = (k) => {
  const z = -1.12; for (const s of [-1, 1]) { post(k, s * 1.05, 1.3, PAL.steelDark, -.55); bx(k, [.16, .12, .5], [s * 1.02, 1.3, -.55], PAL.orange, { mat: 'gloss' }); }
  wingEl(k, -.98, .98, .66, 1.17, z, 8, PAL.carbon, { t: .15, n: 6 }); wingEl(k, -.98, .98, .4, 1.36, z + .56, 38, PAL.carbon, { t: .15 }); wingEl(k, -.98, .98, .36, 1.62, z + .78, 58, PAL.white, { mat: 'gloss', t: .13 }); wingEl(k, -.98, .98, .62, 1.93, z + .9, 72, PAL.orange, { mat: 'gloss', t: .1, m: .04, n: 6 });
  wingText(k, 'p_team', 1.72, .62, 1.95, z + .9, 72, PAL.orange, { mat: 'gloss', t: .1 }); bx(k, [1.96, .06, .07], [0, 2.53, z + 1.09], PAL.yellow, { r: .02 });
  for (const s of [-1, 1]) {
    plate(k, [[0, -.08], [.62, -.1], [.98, .1], [1.06, .5], [1.1, 1.24], [.96, 1.46], [.62, 1.46], [.3, .84], [0, .46]], .08, [s * 1.0, 1.12, z], PAL.carbon, { rot: LEFT, mat: 'carbon', bevel: .02 });
    plate(k, [[.62, 1.42], [.95, 1.42], [1.07, 1.22], [1.04, .72], [.78, .72], [.42, .98]], .095, [s * 1.0, 1.12, z], PAL.orange, { rot: LEFT, mat: 'gloss', bevel: .01 });
    k.decal('p_car', [.36], [s * 1.045, 1.4, z + .5], PAL.carbon, { rot: s > 0 ? RIGHT : LEFT, mat: 'carbon' }); for (const [a, b] of [[.12, .06], [.12, .3], [.8, .12]]) hex(k, [s * 1.05, 1.12 + b, z + a], .035, PAL.gold, AX);
    plate(k, [[0, 0], [.12, 0], [.4, .52], [.3, .56]], .05, [s * .42, 1.22, z + .4], PAL.carbon, { rot: LEFT, mat: 'carbon', bevel: .01 });
  }
};
B.gate = (k) => {
  const z = -.42; for (const s of [-1, 1]) { post(k, s * 1.05, 2.34, PAL.teal, z); bx(k, [.2, .22, .3], [s * 1.05, 2.3, z], PAL.tealDeep, { mat: 'gloss' }); }
  bx(k, [2.3, .6, .22], [0, 2.0, z], PAL.tealDeep, { mat: 'gloss', r: .06, seg: 2 }); bx(k, [2.16, .46, .24], [0, 2.0, z], PAL.carbon, { r: .04 }); k.decal('p_tech', [2.0], [0, 2.03, z + .126], PAL.carbon); k.decal('p_tech', [2.0], [0, 2.03, z - .126], PAL.carbon, { rot: BACK });
  for (let i = 0; i < 9; i++) slab(k, [.12, .035, .02], [-.88 + i * .22, 1.82, z + .122], [PAL.teal, PAL.yellow, PAL.orangeHot][i % 3], { mat: GLOW });
  for (let i = 0; i < 8; i++) bx(k, [.215, .56, .05], [-.79 + i * .2257, 1.41, z + (i % 2) * .035], i % 2 ? PAL.white : PAL.orange, { mat: 'plastic', r: .02 });   // strip curtain
  bx(k, [1.92, .1, .12], [0, 1.09, z + .02], PAL.yellow, { r: .035 }); for (let i = 0; i < 7; i++) flat(k, slant(-.9 + i * .26, -.045, .1, .09), [0, 1.09, z + .084], PAL.ink);
  bx(k, [.86, .1, .3], [0, 2.34, z], PAL.ink, { r: .03 }); for (const s of [-1, 1]) { k.cyl([.13, .13, .03], [s * .24, 2.4, z], PAL.steel, { mat: 'metal', seg: 14 }); }
};
const tsalDome = (k, x, z, c) => { k.at({ pos: [x, 2.41, z] }, () => k.lathe([[.115, 0], [.115, .08], [.09, .14], [.045, .175], [0, .18]], [0, 0, 0], c, { seg: 14, mat: LAMP })); };

B.barrier = (k) => {
  const z = -.3; for (const x of [-.82, .82]) { bx(k, [.34, .12, .6], [x, .06, z], PAL.ink, { mat: 'rubber', r: .05 }); bx(k, [.16, .5, .2], [x, .33, z], PAL.steelDark, { mat: 'brushed', r: .04 }); }
  for (let i = 0; i < 4; i++) { const x = -.756 + i * .504, c = i % 2 ? PAL.white : PAL.orange; bx(k, [.49, .66, .36], [x, .9, z], c, { mat: 'gloss', r: .09, seg: 2 }); bx(k, [.34, .13, .4], [x, 1.03, z], i % 2 ? 0xe9e2d4 : PAL.orangeHot, { r: .05, mat: 'gloss' }); bx(k, [.34, .13, .4], [x, .77, z], i % 2 ? 0xe9e2d4 : PAL.orangeHot, { r: .05, mat: 'gloss' }); k.cyl([.07, .08, .05], [x, 1.235, z], PAL.ink, { seg: 10 }); }
  for (const x of [-.504, 0, .504]) { k.cyl([.045, .045, .56], [x, .9, z + .15], PAL.steel, { seg: 8, mat: 'metal' }); }
  for (const x of [-.504, .504]) k.cyl([.075, .075, .03], [x, .9, z + .2], WARM, { rot: AZ, seg: 14, mat: GLOW });
};
B.pushbar = (k) => {
  const z = -.35; for (const s of [-1, 1]) {
    const x = s * .92; for (const q of [-1, 1]) { rod(k, [x, .95, z], [x, .04, z + q * .3], .036, PAL.yellow, { mat: 'gloss' }); bx(k, [.13, .07, .13], [x, .035, z + q * .3], PAL.ink, { mat: 'rubber', r: .02 }); } rod(k, [x, .4, z - .18], [x, .4, z + .18], .026, PAL.yellow, { mat: 'gloss' });
    bx(k, [.15, .17, .2], [x, 1.02, z], PAL.carbon, { r: .04 }); hex(k, [x, 1.02, z + .11], .05, PAL.gold); k.cyl([.075, .075, .3], [s * .5, 1.09, z], PAL.ink, { rot: AX, seg: 12, mat: 'rubber' });
  }
  k.cyl([.055, .055, 2.1], [0, 1.09, z], PAL.orange, { rot: AX, seg: 14, mat: 'gloss' }); for (const s of [-1, 1]) k.sph(.085, [s * 1.0, 1.09, z], PAL.gold, { seg: 10, mat: 'gloss' });
  bx(k, [.5, .24, .07], [0, 1.09, z + .03], PAL.carbon, { r: .03 }); k.decal('p_team', [.44], [0, 1.09, z + .068], PAL.carbon);
  for (const [y, tilt] of [[.9, -.03], [.68, .035]]) k.at({ pos: [0, y, z + .05], rot: [0, 0, tilt] }, () => { for (let i = 0; i < 2; i++) { slab(k, [.92, .145, .015], [-.46 + i * .92, 0, 0], PAL.yellow, { mat: 'soft' }); k.decal('p_caution', [.9], [-.46 + i * .92, 0, .013], PAL.yellow, { mat: 'soft' }); } });
};

B.chest = (k) => {
  const fz = -.34, box = (y, h, w, c) => bx(k, [w, h, .72], [0, y, fz - .37], c, { mat: 'gloss', r: .05 });
  for (const x of [-.8, .8]) for (const z of [-.46, -.96]) { k.cyl([.1, .1, .1], [x, .1, z], PAL.rubber, { rot: AX, seg: 12, mat: 'rubber' }); slab(k, [.14, .05, .14], [x, .2, z], PAL.steel, { mat: 'metal' }); }
  bx(k, [2.02, .12, .78], [0, .24, fz - .37], PAL.ink, { r: .03 }); box(.78, 1.06, 1.98, PAL.red); bx(k, [2.06, .08, .82], [0, 1.34, fz - .36], PAL.ink, { mat: 'rubber', r: .03 }); box(1.77, .8, 1.86, PAL.red); bx(k, [1.92, .07, .76], [0, 2.19, fz - .37], 0xb51f1c, { mat: 'gloss', r: .03 });
  const drawer = (x, y, w, h, out = 0) => { bx(k, [w - .04, h - .035, .05 + out], [x, y, fz + .02 + out / 2], out ? 0xff4a3d : 0xf23c32, { mat: 'gloss', r: .018 }); k.box([w * .72, .035, .04], [x, y + h * .22, fz + .06 + out], PAL.chrome, { r: 0, mat: 'metal' }); if (out) slab(k, [w - .12, .012, out - .06], [x, y + h / 2 - .012, fz + .02 + out / 2], DARK, { mat: 'matte' }); };
  drawer(-.49, 1.17, .94, .24); drawer(-.49, .93, .94, .24, .26); drawer(-.49, .68, .94, .27); drawer(-.49, .4, .94, .29); drawer(.49, 1.13, .94, .32); drawer(.49, .8, .94, .33); drawer(.49, .43, .94, .38, .16);
  for (let i = 0; i < 3; i++) { const x = (i - 1) * .6; drawer(x, 2.05, .6, .2); drawer(x, 1.83, .6, .22, i === 1 ? .28 : 0); drawer(x, 1.56, .6, .3); }
  for (let i = 0; i < 6; i++) k.cyl([.045, .045, .1], [-.84 + i * .14, 1.05, fz + .14], PAL.chrome, { seg: 6, mat: 'metal' }); wrench(k, { pos: [.05, 1.98, fz + .16], rot: [-1.2, 0, .3] }, .46); k.cap([.045, .16], [-.14, 1.96, fz + .18], PAL.yellow, { rot: [0, 0, 1.1], seg: 8, cseg: 3 });
  for (const s of [-1, 1]) k.tube([[s * .99, .62, fz - .1], [s * 1.06, .66, fz - .1], [s * 1.06, 1.14, fz - .1], [s * .99, 1.18, fz - .1]], .03, PAL.chrome, { seg: 10, rseg: 6, mat: 'metal' });
  k.decal('p_lost', [.52], [-.6, 1.52, fz + .052], PAL.white); bx(k, [.6, .2, .02], [.49, .78, fz + .05], PAL.ink, { r: .008 }); k.decal('p_team', [.52], [.49, .78, fz + .064], PAL.ink);
  // clutter on top: radio, mug, stacked nuts
  bx(k, [.56, .26, .22], [-.5, 2.36, fz - .32], PAL.yellow, { mat: 'gloss', r: .05 }); for (const s of [-1, 1]) k.cyl([.08, .08, .03], [-.5 + s * .16, 2.36, fz - .2], PAL.ink, { rot: AZ, seg: 14 }); rod(k, [-.28, 2.48, fz - .34], [-.12, 2.76, fz - .34], .02, PAL.chrome, { seg: 5 });
  k.cyl([.09, .085, .2], [.2, 2.32, fz - .2], PAL.white, { seg: 14, mat: 'gloss' }); k.cyl([.075, .075, .01], [.2, 2.42, fz - .2], 0x4a2a17, { seg: 12 }); k.geo(new THREE.TorusGeometry(.055, .018, 5, 9), PAL.white, { pos: [.3, 2.32, fz - .2], mat: 'gloss' });
  k.at({ pos: [.62, 2.22, fz - .36] }, () => { for (let i = 0; i < 3; i++) plate(k, ngon(6, .16 - i * .022), .09, [0, .05 + i * .092, 0], PAL.gold, { rot: [H, 0, i * .3], mat: 'gold', bevel: .014, holes: [ngon(6, .07)] }); });
};
B.tirewall = (k) => {
  const z = -.42; for (const s of [-1, 1]) { for (const q of [-.3, .3]) bx(k, [.1, 2.62, .1], [s * 1.0, 1.31, z + q], PAL.orange, { mat: 'gloss', r: .025 }); bx(k, [.16, .07, .84], [s * 1.0, .035, z], PAL.ink, { mat: 'rubber' }); for (const y of [.5, 1.35, 2.2]) rod(k, [s * 1.01, y - .3, z - .28], [s * 1.01, y + .3, z + .28], .026, PAL.orangeDeep, { mat: 'gloss', seg: 5 }); }
  const cols = [PAL.orangeHot, PAL.yellow, PAL.sky, PAL.white, PAL.red]; for (let r = 0; r < 3; r++) { const y = .1 + r * .83; for (const q of [-.2, .22]) k.cyl([.032, .032, 2.02], [0, y, z + q], PAL.steel, { rot: AX, seg: 5, mat: 'metal', open: true }); for (let i = 0; i < 3; i++) tyre(k, { pos: [(i - 1) * .645, y + .35, z + .02 + ((i + r) % 2) * .05], rot: [H, (i * 2.1 + r), 0] }, { r: .325, w: .42, bore: .18, band: cols[(i + r * 2) % 5], seg: 13, both: false, line: true, ...((i + r) % 3 === 1 ? { rim: ALU, spokes: 5 } : {}) }); }
  bx(k, [2.1, .1, .74], [0, 2.63, z], PAL.orange, { mat: 'gloss', r: .03 }); bx(k, [1.1, .26, .06], [0, 2.6, z + .39], PAL.carbon, { r: .025 }); k.decal('p_team', [.84], [0, 2.6, z + .424], PAL.carbon);
};
B.charger = (k) => {
  const f = -.3, z = f - .34; bx(k, [2.0, .14, .76], [0, .07, z], PAL.ink, { mat: 'rubber', r: .04 }); bx(k, [2.0, 2.2, .7], [0, 1.22, z], PAL.white, { mat: 'gloss', r: .08, seg: 2 }); bx(k, [2.04, .12, .74], [0, 2.32, z], PAL.teal, { mat: 'gloss', r: .04 });
  bx(k, [.86, 1.94, .05], [-.52, 1.2, f + .015], PAL.carbon, { mat: 'gloss', r: .024 }); for (let i = 0; i < 6; i++) bx(k, [.62, .04, .04], [-.52, .42 + i * .075, f + .045], PAL.steelDark, { r: .015, mat: 'metal' }); hvSign(k, .56, [-.52, 1.62, f + .055]); bx(k, [.68, .16, .03], [-.52, 1.2, f + .045], PAL.yellow, { r: .012 }); k.decal('p_hvtext', [.62], [-.52, 1.2, f + .064], PAL.yellow); bx(k, [.05, .34, .07], [-.14, 1.0, f + .06], PAL.chrome, { mat: 'metal' });
  bx(k, [.82, .66, .08], [.48, 1.82, f + .02], PAL.carbon, { r: .035 }); k.decal('p_screen', [.72, .54], [.48, 1.82, f + .064], 0x062a30, { mat: 'soft' });
  bx(k, [.46, .54, .06], [.3, 1.2, f + .02], PAL.yellow, { r: .028, mat: 'gloss' }); k.cyl([.09, .1, .1], [.3, 1.27, f + .1], PAL.ink, { rot: AZ, seg: 14 }); k.at({ pos: [.3, 1.27, f + .13], rot: AZ }, () => k.lathe([[.11, 0], [.165, .02], [.175, .05], [.15, .09], [.08, .115], [0, .12]], [0, 0, 0], PAL.red, { seg: 20, mat: 'gloss' })); k.decal('p_stop', [.36], [.3, 1.01, f + .053], PAL.yellow, { mat: 'gloss' });
  for (const [x, y, c] of [[.68, 1.34, PAL.lime], [.82, 1.34, PAL.orangeHot]]) k.cyl([.045, .045, .05], [x, y, f + .03], c, { rot: AZ, seg: 10, mat: GLOW }); k.cyl([.09, .09, .05], [.75, 1.14, f + .02], PAL.steelDark, { rot: AZ, seg: 12, mat: 'metal' }); slab(k, [.035, .14, .05], [.75, 1.14, f + .055], PAL.white);
  for (const [i, x] of [.2, .48, .76].entries()) { bx(k, [.22, .24, .05], [x, .68, f + .02], PAL.steelDark, { r: .02 }); if (i < 2) { hvPlug(k, [x, .68, f + .1], [0, 0, 0], 1.05); k.tube([[x, .66, f + .16], [x + .02, .52, f + .24], [x - .1 + i * .1, .1, f + .22], [x + .24, .06, f + .2], [.98, .14, f + .1]], .045, PAL.hv, { seg: 16, rseg: 7, mat: 'plastic' }); } }
  k.tube([[.5, 2.36, z], [.5, 2.56, z], [.2, 2.62, z], [-.3, 2.6, z], [-.5, 2.5, z], [-.5, 2.34, z]], .06, PAL.hv, { seg: 16, rseg: 7, mat: 'plastic' }); for (const x of [-.5, .5]) k.cyl([.1, .11, .08], [x, 2.4, z], PAL.ink, { seg: 12 });
};
B.cnc = (k) => {
  const f = -.12, z = f - .56; bx(k, [2.04, .2, 1.16], [0, .1, z], PAL.ink, { r: .05 }); bx(k, [2.08, .62, 1.12], [0, .48, z], PAL.orange, { mat: 'gloss', r: .07, seg: 2 }); bx(k, [2.06, 1.52, 1.1], [0, 1.52, z], PAL.white, { mat: 'gloss', r: .09, seg: 2 }); bx(k, [1.96, .1, .98], [0, 2.3, z], PAL.steelDark, { r: .03, mat: 'brushed' });
  bx(k, [1.3, 1.14, .05], [-.3, 1.55, f + .0], PAL.carbon, { r: .024 }); slab(k, [1.12, .94, .03], [-.3, 1.55, f + .022], 0x1f6a86, { mat: 'gloss', grad: 0x8fe6ff });
  // spindle + billet seen through the window
  k.cyl([.13, .13, .26], [-.36, 1.86, f + .05], PAL.steel, { seg: 14, mat: 'metal' }); k.cyl([.09, .05, .1], [-.36, 1.69, f + .05], PAL.steelDark, { seg: 12, mat: 'metal' }); k.cyl([.028, .028, .16], [-.36, 1.58, f + .05], PAL.gold, { seg: 8, mat: 'gold' }); bx(k, [.62, .12, .08], [-.36, 1.18, f + .05], PAL.steelDark, { mat: 'metal' }); bx(k, [.4, .22, .1], [-.36, 1.34, f + .05], ALU, { mat: 'metal', r: .03 }); k.cyl([.055, .055, .02], [-.36, 1.36, f + .105], DARK, { rot: AZ, seg: 12 });
  for (let i = 0; i < 5; i++) slab(k, [.05, .025, .03], [-.36 + Math.cos(i * 1.3) * .2, 1.5 + Math.sin(i * 1.3) * .07, f + .07], PAL.gold, { mat: GLOW, rot: [0, 0, i] });
  bx(k, [.06, .7, .08], [.27, 1.55, f + .05], PAL.chrome, { mat: 'metal', r: .025 }); for (let i = 0; i < 3; i++) flat(k, slant(-.66 + i * .2, 0, .08, .9), [-.12, 1.1, f + .0395], 0xc6f4ff, { mat: 'soft' });
  bx(k, [.54, .86, .14], [.72, 1.56, f + .03], PAL.steelDark, { r: .05, mat: 'gloss' }); k.decal('p_cnc', [.46], [.72, 1.64, f + .102], PAL.carbon, { mat: 'soft' }); k.cyl([.075, .08, .06], [.6, 1.24, f + .12], PAL.red, { rot: AZ, seg: 14, mat: 'gloss' }); k.cyl([.07, .07, .05], [.84, 1.24, f + .11], PAL.ink, { rot: AZ, seg: 12 });
  bx(k, [.9, .28, .04], [-.42, .5, f + .015], PAL.carbon, { r: .015 }); k.decal('p_team', [.78], [-.42, .5, f + .038], PAL.carbon); for (let i = 0; i < 4; i++) slab(k, [.36, .035, .02], [.62, .4 + i * .07, f + .012], PAL.orangeDeep);
  k.cyl([.03, .03, .1], [.78, 2.38, z + .3], PAL.steel, { seg: 8, mat: 'metal' }); [PAL.red, WARM].forEach((c, i) => k.cyl([.075, .075, .09], [.78, 2.67 - i * .1, z + .3], c, { seg: 12, mat: 'plastic' })); k.cyl([.08, .06, .04], [.78, 2.735, z + .3], PAL.ink, { seg: 12 });
  k.tube([[-.7, 2.32, z - .2], [-.7, 2.56, z - .2], [-.3, 2.6, z - .2], [-.1, 2.34, z - .2]], .07, PAL.steelDark, { seg: 12, rseg: 7 });
};

/* ---- long rooftops you can run on (flat at PLATFORM_H) ---- */
const side = (k, s, pts, c, o = {}) => strips(pts, 0).forEach(P => flat(k, s > 0 ? P : P.map(([a, b]) => [-a, b]), [s * (o.x ?? 1.106), 0, 0], c, { ...o, rot: s > 0 ? RIGHT : LEFT }));   // outline in (distance along, height)
const roof = (k, pts, z, c, o = {}) => strips(pts, 1).forEach(P => flat(k, P, [0, PLATFORM_H + .006, z], c, { ...o, rot: UP }));
const chevron = (w, h, t) => [[-w / 2, 0], [0, h], [w / 2, 0], [w / 2, t], [0, h + t], [-w / 2, t]];
B.hauler = (k) => {
  const L = 14; beam(k, [2.2, 2.1, L - .06], [0, 1.55, -.03], PAL.white, { r: .06, mat: 'gloss' }); beam(k, [2.06, .34, L - .4], [0, .42, -.2], PAL.carbon); beam(k, [2.24, .1, L - .04], [0, .56, -.02], PAL.orange, { mat: 'gloss' });
  // roof: seams, stripe, lettering, edge rails
  for (const s of [-1, 1]) { beam(k, [.12, .1, L - .1], [s * 1.045, 2.555, -.05], PAL.orange, { mat: 'gloss', r: .02 }); roof(k, [[s * .82 - .05, .3], [s * .82 + .05, .3], [s * .82 + .05, L - .3], [s * .82 - .05, L - .3]], 0, PAL.orangeHot); }
  for (let i = 1; i < 7; i++) roof(k, [[-.98, 0], [.98, 0], [.98, .035], [-.98, .035]], -i * 2, 0xcfc8ba); for (const z of [-1, -7, -11.6]) roof(k, chevron(1.1, .36, .26), z, PAL.orange);
  for (const z of [-3.1, -9.2]) { roof(k, [[-.72, 0], [.72, 0], [.72, .62], [-.72, .62]], z + .31, PAL.carbon); k.decal('p_team', [1.3], [0, PLATFORM_H + .012, z], PAL.carbon, { rot: UP }); }
  roof(k, [[-.4, 0], [.4, 0], [.4, .8], [-.4, .8]], -4.8, PAL.steelDark); for (let i = 0; i < 4; i++) roof(k, [[-.33, 0], [.33, 0], [.33, .08], [-.33, .08]], -4.93 - i * .17, DARK);
  for (const s of [-1, 1]) {
    side(k, s, [[0, .62], [4.6, .62], [7.4, 2.52], [5.2, 2.52], [2.9, 1.25], [0, 1.05]], PAL.orange, { mat: 'gloss' }); side(k, s, [[4.8, .62], [5.3, .62], [8.1, 2.52], [7.6, 2.52]], PAL.carbon, { mat: 'gloss' }); side(k, s, [[5.5, .62], [L - .06, .62], [L - .06, 1.0], [6.06, 1.0]], PAL.orange, { mat: 'gloss' });
    side(k, s, slant(8.75, 1.24, 3.5, .96, .24), PAL.carbon, { mat: 'gloss', x: 1.109 }); k.decal('p_team', [3.0, .8], [s * 1.114, 1.72, -10.62], PAL.carbon, { rot: s > 0 ? RIGHT : LEFT, mat: 'gloss' });
    k.decal('p_mark', [.62], [s * 1.11, .84, -2.0], PAL.orange, { rot: s > 0 ? RIGHT : LEFT, mat: 'gloss' }); bx(k, [.05, 1.62, .84], [s * 1.1, 1.5, -1.25], PAL.white, { r: .02, mat: 'gloss' }); bx(k, [.06, .4, .5], [s * 1.105, 1.96, -1.25], 0x18384a, { mat: 'gloss', r: .025 }); bx(k, [.08, .06, .16], [s * 1.12, 1.4, -.98], PAL.chrome, { mat: 'metal' });
    k.cyl([.09, .09, 3.6], [s * 1.04, 2.42, -4.1], PAL.teal, { rot: AZ, seg: 10 }); for (let i = 0; i < 6; i++) slab(k, [.05, .06, .13], [s * 1.1, 2.44, -.5 - i * 2.6], WARM, { mat: GLOW });
    slab(k, [.12, .5, 2.4], [s * 1.05, .53, -6.6], PAL.ink); for (const z of [-6.05, -7.1]) tyre(k, { pos: [s * .98, .43, z], rot: [0, 0, -s * H] }, { r: .43, w: .3, bore: .24, rim: ALU, seg: 18, band: undefined }); bx(k, [.16, .09, 2.5], [s * 1.06, .92, -6.58], PAL.carbon, { r: .03 });
    for (const z of [-3.6, -9.4]) { bx(k, [.05, .24, 1.1], [s * 1.06, .4, z], PAL.steel, { mat: 'brushed', r: .02 }); }
  }
  // rear: ramp door with lock bars, graphics, lights, bumper
  bx(k, [2.02, 1.86, .06], [0, 1.54, -.02], PAL.carbon, { r: .03 }); bx(k, [1.86, 1.74, .07], [0, 1.54, -.012], PAL.white, { r: .03, mat: 'gloss' });
  flat(k, [[-.9, .72], [.9, .72], [.9, 1.36], [-.9, 1.04]], [0, 0, .028], PAL.orange, { mat: 'gloss' }); flat(k, [[-.9, 1.1], [.9, 1.42], [.9, 1.54], [-.9, 1.22]], [0, 0, .028], PAL.orangeHot, { mat: 'gloss' });
  bx(k, [1.6, .5, .03], [0, 1.96, .025], PAL.carbon, { r: .014 }); k.decal('p_team', [1.5], [0, 1.96, .045], PAL.carbon); k.decal('p_mark', [.34], [0, .97, .034], PAL.orange, { mat: 'gloss' });
  for (const s of [-1, 1]) { k.cyl([.03, .03, 1.76], [s * .8, 1.5, .05], PAL.chrome, { seg: 8, mat: 'metal' }); for (const y of [.74, 1.4, 2.26]) bx(k, [.14, .08, .08], [s * .8, y, .04], PAL.steelDark, { mat: 'metal' }); bx(k, [.05, .3, .06], [s * .7, 1.24, .07], PAL.red, { r: .02, mat: 'gloss' }); for (const [y, c] of [[.58, HOT], [.4, WARM]]) k.cyl([.1, .1, .06], [s * .86, y - (y < .5 ? .02 : -.02), .03], c, { rot: AZ, seg: 14, mat: GLOW }); bx(k, [.36, .34, .03], [s * .84, .17, -.1], PAL.ink, { mat: 'rubber', r: .012 }); }
  for (let i = 0; i < 5; i++) bx(k, [.14, .05, .04], [-.6 + i * .3, 2.51, .01], i % 4 ? WARM : HOT, { mat: GLOW }); bx(k, [1.3, .16, .1], [0, .48, .01], PAL.yellow, { r: .03 }); for (let i = 0; i < 6; i++) flat(k, slant(-.6 + i * .2, -.07, .08, .14), [0, .48, .064], PAL.ink);
};
B.crate = (k) => {
  const L = 8, w = [], n = 16, a = .06; for (let i = 0; i < n; i++) { const p = L * .94 / n, z = -L * .47 + i * p; w.push([1.0, z], [1.0, z + p * .3], [1.0 + a, z + p * .5], [1.0 + a, z + p * .8]); }
  k.ext([...w, [1.0, L * .47], ...w.slice().reverse().map(([x, z]) => [-x, -z]).reverse().map(([x, z]) => [x, z]), [-1.0, -L * .47]], 2.3, [0, 1.32, -L / 2], PAL.teal, { rot: [H, 0, 0], mat: 'paint' });
  for (const s of [-1, 1]) { for (const y of [.1, 2.51]) beam(k, [.16, .18, L], [s * 1.02, y, 0], PAL.tealDeep, { mat: 'gloss' }); for (const z of [-.08, -L + .08]) { bx(k, [.18, 2.5, .16], [s * 1.01, 1.3, z], PAL.tealDeep, { r: .03, mat: 'gloss' }); for (const y of [.1, 2.5]) bx(k, [.2, .2, .2], [s * 1.0, y, z + (z > -1 ? -.02 : .02)], PAL.gold, { r: .03, mat: 'gloss' }); } }
  for (const z of [-.08, -L + .08]) for (const y of [.1, 2.51]) bx(k, [2.0, .18, .16], [0, y, z], PAL.tealDeep, { r: .03, mat: 'gloss' });
  // roof deck
  beam(k, [2.0, .06, L - .1], [0, 2.57, -.05], 0x17a698, { r: .005 }); for (let i = 1; i < 8; i++) roof(k, [[-.98, 0], [.98, 0], [.98, .16], [-.98, .16]], -i, 0x0f8f86); for (const z of [-1.3, -5.3]) roof(k, chevron(1.2, .4, .3), z, PAL.white); roof(k, [[-.8, 0], [.8, 0], [.8, .7], [-.8, .7]], -3.05, PAL.orange); k.decal('p_team', [1.4], [0, PLATFORM_H + .012, -3.4], PAL.orange, { rot: UP });
  // doors
  for (const s of [-1, 1]) { bx(k, [.92, 2.2, .08], [s * .47, 1.3, -.06], PAL.teal, { r: .03, mat: 'gloss' }); for (const y of [.62, 1.98]) bx(k, [.74, .5, .05], [s * .47, y, -.02], 0x10a89a, { r: .024 }); for (const q of [.18, .72]) { k.cyl([.03, .03, 2.2], [s * q, 1.3, .02], PAL.steel, { seg: 7, mat: 'metal' }); for (const y of [.34, 2.26]) bx(k, [.11, .1, .08], [s * q, y, .01], PAL.steelDark, { mat: 'metal' }); } bx(k, [.3, .06, .05], [s * .3, 1.02, .05], PAL.orange, { mat: 'gloss', r: .02 }); for (const y of [.4, 1.3, 2.2]) bx(k, [.08, .16, .08], [s * .95, y, -.01], PAL.gold, { mat: 'gloss' }); }
  bx(k, [1.18, .5, .04], [0, 1.38, .045], PAL.orange, { r: .018 }); k.decal('p_inside', [1.06], [0, 1.38, .068], PAL.orange); hvSign(k, .34, [.47, 1.98, .02], {}); bx(k, [.34, .34, .03], [-.47, 1.98, .02], PAL.carbon, { r: .014 }); k.decal('p_mark', [.3], [-.47, 1.98, .038], PAL.carbon);
  for (const s of [-1, 1]) { bx(k, [.03, 1.0, 2.7], [s * 1.07, 1.42, -4], PAL.orange, { r: .012 }); k.decal('p_team', [2.4], [s * 1.088, 1.42, -4], PAL.orange, { rot: s > 0 ? RIGHT : LEFT }); for (const z of [-1.4, -6.6]) k.at({ pos: [s * 1.07, 1.3, z], rot: s > 0 ? RIGHT : LEFT }, () => hvSign(k, .6, [0, 0, 0])); }
};
B.scrutiny = (k) => {
  const L = 10, n = 4, bay = L / n; beam(k, [2.2, .07, L], [0, 2.565, 0], PAL.white, { r: .01 });
  for (let i = 0; i < 10; i++) if (i % 2 === 0) roof(k, [[-1.1, 0], [1.1, 0], [1.1, 1], [-1.1, 1]], -i, PAL.teal); for (const z of [-1.2, -6.2]) roof(k, [[-.62, 0], [.62, 0], [.62, .56], [-.62, .56]], z, PAL.orange), k.decal('p_team', [1.12], [0, PLATFORM_H + .012, z - .28], PAL.orange, { rot: UP });
  for (const s of [-1, 1]) {   // scalloped valance, posts
    for (let i = 0; i < 20; i++) flat(k, [[-.25, .14], [-.25, -.06], [-.12, -.14], [.12, -.14], [.25, -.06], [.25, .14]], [s * 1.1, 2.4, -.25 - i * .5], i % 2 ? PAL.white : PAL.teal, { rot: s > 0 ? RIGHT : LEFT });
    for (let i = 0; i <= n; i++) { bx(k, [.09, 2.5, .09], [s * 1.0, 1.28, -.08 - i * (bay - .042)], ALU, { mat: 'metal', r: .02 }); slab(k, [.18, .06, .18], [s * 1.0, .03, -.09 - i * (bay - .042)], PAL.ink); }
    beam(k, [.06, .5, L - .2], [s * 1.0, .42, -.1], PAL.white, { r: .01 }); beam(k, [.07, .1, L - .2], [s * 1.0, .72, -.1], PAL.orange, { r: .01 }); beam(k, [.36, .07, L - .1], [s * .86, .92, -.05], PAL.wood, { r: .02 });
  }
  beam(k, [1.3, 1.6, L - .6], [0, 1.72, -.5], PAL.tealDeep, { r: .02 }); for (let i = 0; i < n; i++) for (const s of [-1, 1]) { slab(k, [.02, .74, 1.7], [s * .66, 1.72, -1.5 - i * bay * .98], i % 2 ? PAL.carbon : PAL.orange); k.decal(i % 2 ? 'p_mark' : 'p_team', [i % 2 ? .62 : 1.5], [s * .675, 1.72, -1.5 - i * bay * .98], i % 2 ? PAL.carbon : PAL.orange, { rot: s > 0 ? RIGHT : LEFT }); }
  // gear along the bench: helmets, scale pads, gauges, extinguishers
  const cols = [PAL.red, PAL.yellow, PAL.sky, PAL.white, PAL.violet]; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const z = -1.3 - i * 3, c = cols[(i + (s > 0 ? 2 : 0)) % 5]; helmet(k, { pos: [s * .87, 1.09, z], rot: [0, s * H, 0], scale: .84 }, c); bx(k, [.26, .16, .34], [s * .87, 1.03, z - .62], PAL.carbon, { r: .03 }); slab(k, [.02, .1, .2], [s * 1.005, 1.04, z - .62], PAL.lime, { mat: GLOW }); k.cyl([.075, .08, .34], [s * .87, 1.12, z - 1.12], PAL.red, { seg: 10, mat: 'gloss' }); k.cyl([.03, .05, .1], [s * .87, 1.33, z - 1.12], PAL.ink, { seg: 8 }); }
  // near end: skirted desk, banner wall, big tick
  bx(k, [1.96, .92, .5], [0, .46, -.3], PAL.orange, { r: .05, mat: 'cloth' }); bx(k, [2.08, .08, .6], [0, .95, -.31], PAL.wood, { r: .03 }); k.decal('p_mark', [.5], [0, .5, -.044], PAL.orange, { mat: 'cloth' }); for (const x of [-.72, .72]) for (let i = 0; i < 3; i++) slab(k, [.05, .7, .02], [x + (i - 1) * .13, .46, -.046], PAL.orangeDeep);
  bx(k, [1.92, 1.3, .1], [0, 1.72, -.52], PAL.carbon, { r: .04 }); bx(k, [2.1, .42, .1], [0, 2.32, -.05], PAL.tealDeep, { r: .04, mat: 'gloss' }); k.decal('p_scrut', [1.8], [0, 2.32, .003], PAL.tealDeep, { mat: 'gloss' });
  k.tube([[.18, 1.74, -.44], [.4, 1.52, -.44], [.8, 2.02, -.44]], .06, PAL.lime, { seg: 8, rseg: 5, mat: GLOW }); for (let i = 0; i < 4; i++) { slab(k, [.12, .12, .02], [-.78, 1.98 - i * .2, -.462], PAL.white); slab(k, [.56 - (i % 2) * .14, .05, .02], [-.38 - (i % 2) * .07, 1.98 - i * .2, -.462], PAL.steel); if (i < 3) slab(k, [.07, .07, .03], [-.78, 1.98 - i * .2, -.458], PAL.lime, { mat: GLOW }); }
  helmet(k, { pos: [-.62, 1.16, -.28], rot: [0, PI, 0] }, PAL.sky); bx(k, [.44, .03, .3], [.1, 1.0, -.26], PAL.steel, { mat: 'metal', r: .01 }); bx(k, [.44, .28, .03], [.1, 1.14, -.4], PAL.ink, { rot: [-.2, 0, 0], r: .01 }); slab(k, [.38, .22, .01], [.1, 1.145, -.38], PAL.sky, { rot: [-.2, 0, 0], mat: GLOW }); k.cyl([.08, .09, .36], [.68, 1.17, -.28], PAL.red, { seg: 12, mat: 'gloss' }); k.cyl([.035, .05, .1], [.68, 1.4, -.28], PAL.ink, { seg: 8 });
};
function helmet(k, at, c) { k.at(at, () => { k.sph([.19, .185, .215], [0, 0, 0], c, { seg: 12, hseg: 7, mat: 'gloss' }); k.sph([.165, .075, .1], [0, .015, -.135], PAL.ink, { seg: 8, hseg: 5, mat: 'gloss' }); bx(k, [.26, .11, .2], [0, -.12, -.08], c, { mat: 'gloss', r: .05 }); slab(k, [.06, .02, .36], [0, .182, .02], PAL.white); }); }
B.ramp = (k) => {
  const L = 4, a = Math.atan2(PLATFORM_H, L), S = Math.hypot(L, PLATFORM_H); k.ext([[0, 0], [L, PLATFORM_H], [L, PLATFORM_H - .16], [.26, 0]], 2.12, [0, 0, 0], ALU, { rot: RIGHT, mat: 'brushed' });
  k.at({ rot: [a, 0, 0] }, () => {
    for (let i = 0; i < 15; i++) slab(k, [1.86, .022, .05], [0, .004, -.25 - i * .305], PAL.steel, { mat: 'metal' });
    for (let i = 0; i < 5; i++) { flat(k, chevron(1.5, .42, .34), [0, .018, -.3 - i * .88], i % 2 ? PAL.white : PAL.orangeHot, { rot: UP, mat: 'soft' }); }
    for (const s of [-1, 1]) { bx(k, [.09, .15, S - .42], [s * 1.055, -.005, -S / 2 + .02], PAL.orange, { r: .03, mat: 'gloss' }); for (let i = 0; i < 4; i++) hex(k, [s * 1.055, .078, -.6 - i * 1.15], .035, PAL.steel, [0, 0, 0], .02); }
  });
  for (const s of [-1, 1]) { const x = s * 1.0; for (const z of [-1.5, -2.7, -3.9]) { const h = -z * PLATFORM_H / L - .1; bx(k, [.1, h, .1], [x, h / 2, z], PAL.steelDark, { mat: 'brushed', r: .02 }); bx(k, [.18, .05, .2], [x, .025, z], PAL.ink, { mat: 'rubber', r: .02 }); } rod(k, [x, .08, -1.5], [x, 1.62, -2.7], .034, PAL.steel); rod(k, [x, .08, -2.7], [x, 2.38, -3.9], .034, PAL.steel); rod(k, [x, .1, -1.5], [x, .1, -3.9], .034, PAL.steel); }
  for (const z of [-2.7, -3.9]) rod(k, [-1, .5, z], [1, .5, z], .034, PAL.steel);
};

/* ---- things that drive at you (nose toward +Z) ---- */
function rivalBody(k, L) {
  k.at({ pos: [0, 0, -1.5], rot: BACK, scale: [.96, 1, .9] }, () => {
    carBody(k, L, { low: true, sub: 1, n: 16 }); rearWing(k, L, .545, .74, 'p_n' + L.num);
    for (const [z, w, r] of [[-.95, .26, .3], [.85, .3, .31]]) for (const s of [-1, 1]) tyre(k, { pos: [s * .89, r, z], rot: [0, 0, -s * H] }, { r, w, bore: .17, rim: ALU, lip: L.hot, band: L.trim, seg: 12, both: false, spokes: 4 });
    helmet(k, { pos: [0, .735, .06], scale: .98 }, L.hot); bx(k, [.5, .22, .26], [0, .52, .12], L.dark, { mat: 'cloth', r: .09 });
    k.tube([[-.3, .5, .42], [-.27, .82, .42], [0, .9, .42], [.27, .82, .42], [.3, .5, .42]], .032, GUN, { seg: 12, rseg: 5, mat: 'gloss' });
    k.at({ pos: [0, .64, -.27], rot: [-.35, 0, 0] }, () => bx(k, [.3, .14, .04], [0, 0, 0], PAL.ink));
  });
}
B.cart = (k) => {
  const seat = 0x2a3038; bx(k, [1.7, .2, 2.4], [0, .36, -1.32], PAL.carbon, { r: .06 }); for (const [x, z] of [[-.84, -.5], [.84, -.5], [-.84, -2.1], [.84, -2.1]]) tyre(k, { pos: [x, .27, z], rot: [0, 0, x > 0 ? -H : H] }, { r: .27, w: .26, bore: .15, rim: PAL.white, seg: 14, both: false, spokes: 4 });
  // cab nose
  bx(k, [1.5, .5, .62], [0, .66, -.38], PAL.orange, { mat: 'gloss', r: .14, seg: 2 }); bx(k, [1.76, .16, .16], [0, .36, -.08], PAL.ink, { mat: 'rubber', r: .06 }); for (const s of [-1, 1]) { k.cyl([.115, .13, .08], [s * .5, .72, -.07], PAL.ink, { rot: AZ, seg: 14 }); k.cyl([.095, .095, .03], [s * .5, .72, -.02], 0xfff3c4, { rot: AZ, seg: 14, mat: GLOW }); bx(k, [.36, .2, .6], [s * .82, .58, -.5], PAL.orangeDeep, { r: .08, mat: 'gloss' }); } bx(k, [.52, .18, .04], [0, .7, -.066], PAL.carbon, { r: .015 }); k.decal('p_team', [.46], [0, .7, -.043], PAL.carbon);
  rod(k, [0, .9, -.6], [0, 1.12, -.72], .03, PAL.steel); k.at({ pos: [0, 1.14, -.74], rot: [1.0, 0, 0] }, () => k.geo(new THREE.TorusGeometry(.18, .032, 6, 16), PAL.ink, { mat: 'rubber', rot: [H, 0, 0] })); bx(k, [.8, .16, .4], [0, .72, -1.02], seat, { mat: 'cloth' }); bx(k, [.8, .5, .14], [0, 1.0, -1.24], seat, { mat: 'cloth', r: .05 });
  for (const s of [-1, 1]) for (const z of [-.62, -1.34]) rod(k, [s * .74, .85, z], [s * .74, 1.72, z - .04], .032, PAL.steel); bx(k, [1.66, .09, .98], [0, 1.76, -1.0], PAL.white, { r: .04, mat: 'gloss' }); bx(k, [1.4, .02, .7], [0, 1.81, -1.0], PAL.orange, { r: .008 });
  // the wobbling load
  bx(k, [1.76, .1, 1.24], [0, .52, -1.96], PAL.steel, { mat: 'brushed', r: .03 }); [[-.42, 3, PAL.sky], [.42, 4, PAL.orangeHot]].forEach(([x, n, c]) => { for (let i = 0; i < n; i++) tyre(k, { pos: [x + Math.sin(i * 2) * .035, .72 + i * .3, -2.0], rot: [0, i, 0] }, { r: .37, w: .29, band: c, seg: 13, both: false, line: true }); });
  bx(k, [.72, .44, .6], [-.4, 1.72, -2.0], PAL.wood, { r: .03, rot: [0, .18, .03] }); for (const y of [1.6, 1.84]) bx(k, [.75, .07, .63], [-.4, y, -2.0], 0xa9713a, { r: .02, rot: [0, .18, .03] }); hvSign(k, .3, [-.335, 1.72, -1.675], { rot: [0, .18, .03] }); wrench(k, { pos: [-.3, 2.06, -1.95], rot: [-.9, .3, .4] }, .7);
  k.at({ pos: [.06, 2.1, -1.94], rot: [0, .12, -.07] }, () => { k.at({ pos: [0, 0, -.3] }, () => { wingEl(k, -.92, .92, .42, 0, 0, 6, PAL.carbon); wingEl(k, -.92, .92, .26, .1, .36, 40, PAL.orange, { mat: 'gloss' }); for (const s of [-1, 1]) plate(k, [[0, -.08], [.6, -.08], [.64, .36], [.36, .34], [0, .12]], .04, [s * .92, 0, 0], PAL.white, { rot: LEFT, mat: 'gloss', bevel: .01 }); }); });
  k.cyl([.07, .08, .06], [0, 1.85, -.7], PAL.ink, { seg: 12 });
};

/* ================= registry ================= */
const cache = new Map();
function geo(key, fn, o) { let g = cache.get(key); if (!g) { ink(); const k = new Kit(); fn(k); g = k.build(o); cache.set(key, g); } return g; }
const solid = (g, cast = true) => { const m = new THREE.Mesh(g, toy); m.castShadow = cast; m.receiveShadow = true; return m; };
const AO = { ao: .42, aoH: .7 }, TALL = { ao: .38, aoH: 1.1 };
/** Wraps a static mesh plus lamps; lamps = [geometry key, builder, on(t)], only lit ones are drawn. */
function lit(base, lamps, wobble) {
  const g = new THREE.Group(), m = lamps.map(([key, fn, on]) => { const l = solid(geo(key, fn), false); l.receiveShadow = false; g.add(l); return [l, on]; }); g.add(base);
  g.userData.tick = (t) => { for (const [l, on] of m) l.visible = on(t); if (wobble) wobble(base, t); }; g.userData.tick(0); return g;
}
const blink = (hz, phase = 0) => (t) => ((t * hz + phase) % 1 + 1) % 1 < .5;
const def = (kind, len, name, o = AO, extra = {}) => ({ kind, len, make: () => solid(geo(name, B[name], o)), ...extra });
export const PROPS = {
  cones: def('low', 1.2, 'cones'), tires: def('low', 1.2, 'tires'), toolbox: def('low', .9, 'toolbox'), pack: def('low', 1.3, 'pack'), jacks: def('low', 1.3, 'jacks'),
  harness: def('high', .8, 'harness', TALL), rearwing: def('high', 1.2, 'rearwing', TALL),
  gate: { kind: 'high', len: .85, make: () => lit(solid(geo('gate', B.gate, TALL)), [['gateR', (k) => tsalDome(k, .24, -.42, HOT), blink(2.4)], ['gateG', (k) => tsalDome(k, -.24, -.42, GO), blink(2.4, .5)]]) },
  barrier: def('mid', .6, 'barrier'), pushbar: def('mid', .7, 'pushbar'),
  chest: def('full', 1.1, 'chest', TALL), tirewall: def('full', .85, 'tirewall', TALL),
  charger: { kind: 'full', len: 1, make: () => lit(solid(geo('charger', B.charger, TALL)), [['chLamp', (k) => { for (let i = 0; i < 3; i++) slab(k, [.14, .05, .02], [.2 + i * .28, .855, -.26], PAL.lime, { mat: GLOW }); k.cyl([.09, .1, .14], [.86, 2.45, -.4], PAL.orangeHot, { seg: 12, mat: LAMP }); }, blink(1.6)]]) },
  cnc: { kind: 'full', len: 1.3, make: () => lit(solid(geo('cnc', B.cnc, TALL)), [['cncLamp', (k) => k.cyl([.078, .078, .09], [.78, 2.47, -.38], PAL.lime, { seg: 12, mat: LAMP }), blink(1.2)]]) },
  hauler: def('block', 14, 'hauler', TALL), crate: def('block', 8, 'crate', TALL), scrutiny: def('block', 10, 'scrutiny', TALL),
  ramp: def('ramp', 4, 'ramp', AO),
  rival: { kind: 'low', len: 3, moving: true, make: (v = 0) => { v = ((v | 0) % 4 + 4) % 4; const g = new THREE.Group(), m = solid(geo('rival' + v, (k) => rivalBody(k, RIVALS[v]), AO)); g.add(m); g.userData.tick = (t) => { m.position.y = Math.abs(Math.sin(t * 23 + v)) * .012; }; return g; } },
  cart: { kind: 'full', len: 2.6, moving: true, make: () => lit(solid(geo('cart', B.cart, TALL)), [['cartLamp', (k) => k.lathe([[.07, 0], [.07, .09], [.04, .14], [0, .15]], [0, 1.88, -.7], PAL.orangeHot, { seg: 12, mat: LAMP }), blink(3)]], (m, t) => { m.rotation.z = Math.sin(t * 13) * .008; m.position.y = Math.abs(Math.sin(t * 17)) * .015; }) },
};
/** Cheap to call repeatedly: geometry is cached, only a Mesh/Group is allocated. variant = rival livery 0..3 */
export function makeProp(name, variant) { const p = PROPS[name]; if (!p) throw new Error('unknown prop ' + name); const o = p.make(variant); o.name = name; return o; }

/** Wattage Racing single-seater facing -Z, driver's hips at (0, .35, 0). userData: wheels[FL, FR, RL, RR] (rotation.x = spin, rotation.y = steer), tsal, seat, tick(t). */
export function makeCar({ shell = true } = {}) {
  const car = new THREE.Group(); car.name = 'car'; car.add(solid(geo('car' + shell, (k) => heroBody(k, shell), { ao: .3, aoH: .4 })));
  const wheel = (rear) => geo(rear ? 'wheelR' : 'wheelF', (k) => tyre(k, { rot: [0, 0, -H] }, { r: rear ? .31 : .3, w: rear ? .33 : .28, bore: .185, rim: ALU, lip: PAL.orangeHot, band: PAL.orangeHot, seg: 24, lo: false }));
  car.userData.wheels = [[-1, 0], [1, 0], [-1, 1], [1, 1]].map(([s, rear]) => { const g = new THREE.Group(), m = solid(wheel(rear)); if (s < 0) m.rotation.y = PI; g.rotation.order = 'YXZ'; g.position.set(s * (rear ? .885 : .9), rear ? .31 : .3, rear ? .85 : -.95); g.add(m); car.add(g); return g; });
  const tsal = new THREE.Group(), lamp = (key, c) => { const m = solid(geo(key, (k) => k.lathe([[0, -.075], [.05, -.07], [.066, -.04], [.066, .02], [0, .02]], [0, 0, 0], c, { seg: 14, mat: LAMP })), false); m.receiveShadow = false; tsal.add(m); return m; };
  const red = lamp('tsalR', HOT), green = lamp('tsalG', GO); tsal.position.set(0, 1.36, .47); car.add(tsal);
  Object.assign(car.userData, { tsal, seat: new THREE.Vector3(0, .35, 0), tick(t) { red.visible = blink(3)(t); green.visible = !red.visible; } }); car.userData.tick(0); return car;
}

/* ================= collectables ================= */
/** Hex nut facing +Z, .62 m across the corners, 396 triangles: chamfered faces, flat sides, ridged thread. */
export const NUT_GEO = (() => {
  const k = new Kit(), n = 18, R = .31, h = .105, hole = .148, C = .262, ch = .034, at = (i) => i / n * 2 * PI, hexR = (a) => R * Math.cos(PI / 6) / Math.cos(((a % (PI / 3)) + PI / 3) % (PI / 3) - PI / 6);
  const strip = (f, g, smooth, flip) => { const pos = [], idx = []; for (let i = 0; i < n; i++) { const a = f(at(i)), b = f(at(i + 1)), c = g(at(i)), d = g(at(i + 1)), o = pos.length / 3; pos.push(...a, ...b, ...c, ...d); flip ? idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3) : idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } const s = skin(pos, idx); if (smooth) { const N = s.attributes.normal; for (let i = 0; i < n; i++) for (const [p, q] of [[1, 0], [3, 2]]) { const u = i * 4 + p, v = ((i + 1) % n) * 4 + q; _v.set(N.getX(u) + N.getX(v), N.getY(u) + N.getY(v), N.getZ(u) + N.getZ(v)).normalize(); N.setXYZ(u, _v.x, _v.y, _v.z); N.setXYZ(v, _v.x, _v.y, _v.z); } } return s; };
  const ring = (r, z) => (a) => [Math.cos(a) * (typeof r === 'function' ? r(a) : r), Math.sin(a) * (typeof r === 'function' ? r(a) : r), z];
  k.geo(strip(ring(hexR, h - ch), ring(hexR, -h + ch), false, true), 0xffb514, { mat: 'gold' });
  for (const s of [1, -1]) { k.geo(strip(ring(hole + .016, s * h), ring(C, s * h), true, s > 0), 0xffcf3a, { mat: 'gold' }); k.geo(strip(ring(C, s * h), ring(hexR, s * (h - ch)), true, s > 0), 0xffe88a, { mat: 'gold' }); }
  const T = [[hole + .016, h], [hole - .012, h * .62], [hole + .012, h * .32], [hole - .012, 0], [hole + .012, -h * .32], [hole - .012, -h * .62], [hole + .016, -h]];
  for (let i = 0; i < 6; i++) k.geo(strip(ring(...T[i]), ring(...T[i + 1]), true, false), i % 2 ? 0xc26a08 : 0xf09a12, { mat: 'gold' });
  return k.build();
})();

const star = (r, q = .22) => Array.from({ length: 8 }, (_, i) => { const a = i * PI / 4, l = i % 2 ? r * q : r; return [Math.cos(a) * l, Math.sin(a) * l]; });
const both = (k, name, w, z, color, o = {}) => { k.decal(name, [w], [o.x ?? 0, o.y ?? 0, z], color, o); k.decal(name, [w], [o.x ?? 0, o.y ?? 0, -z], color, { ...o, rot: BACK }); };
const arc = (R, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [Math.cos(a) * R, Math.sin(a) * R]; });
const PICK = {
  magnet(k) {   // surface-magnet motor rotor
    k.lathe([[.385, -.09], [.4, -.11], [.45, -.11], [.475, -.085], [.475, .085], [.45, .11], [.4, .11], [.385, .09], [.385, -.09]], [0, 0, 0], PAL.chrome, { rot: AZ, seg: 36, mat: [.2, .8, .08] });
    for (let i = 0; i < 10; i++) { const a0 = i / 10 * 2 * PI + .04, a1 = (i + 1) / 10 * 2 * PI - .04; plate(k, [...arc(.395, a0, a1, 4), ...arc(.245, a1, a0, 3)], .28, [0, 0, 0], i % 2 ? PAL.sky : PAL.red, { mat: [.25, 0, .3], bevel: .02 }); }
    plate(k, ngon(18, .15), .24, [0, 0, 0], PAL.gold, { mat: 'gold', bevel: .025, holes: [ngon(6, .07)] }); for (let i = 0; i < 5; i++) slab(k, [.16, .07, .12], [Math.cos(i * 1.2566) * .2, Math.sin(i * 1.2566) * .2, 0], PAL.gold, { mat: 'gold', rot: [0, 0, i * 1.2566] });
  },
  wing(k) {
    k.at({ pos: [0, -.16, -.26], rot: [.3, 0, 0], scale: 1.12 }, () => { wingEl(k, -.4, .4, .34, 0, 0, 8, PAL.carbon); wingEl(k, -.4, .4, .23, .1, .29, 42, PAL.orangeHot, { mat: 'gloss' }); for (const s of [-1, 1]) { plate(k, [[-.03, -.1], [.45, -.1], [.52, .32], [.27, .32], [-.03, .12]], .07, [s * .42, 0, 0], PAL.orange, { rot: LEFT, mat: 'gloss', bevel: .018 }); k.decal('p_mark', [.2], [s * .458, .06, .3], PAL.orange, { rot: s > 0 ? RIGHT : LEFT, mat: 'gloss' }); } });
    const A = (g) => [[-.08 - g, -.26 - g], [.08 + g, -.26 - g], [.08 + g, .02 - g], [.22 + g * 1.9, .02 - g], [0, .3 + g * 1.5], [-.22 - g * 1.9, .02 - g], [-.08 - g, .02 - g]];
    plate(k, A(0), .16, [0, .13, .06], 0x17a9ff, { mat: [.3, 0, .35], bevel: .02 }); plate(k, A(.035), .1, [0, .13, .06], PAL.white, { mat: 'soft', bevel: .015 });
  },
  impact(k) {
    k.at({ pos: [.06, .1, 0], rot: [0, 0, .1], scale: 1.12 }, () => {
      k.lathe([[0, -.27], [.13, -.26], [.175, -.2], [.18, .06], [.14, .13], [.1, .16], [.1, .2], [.07, .21], [.07, .3], [0, .3]], [0, .16, 0], PAL.orange, { rot: [0, 0, H], seg: 18, mat: 'gloss' }); k.cyl([.105, .105, .15], [-.33, .16, 0], PAL.chrome, { rot: AX, seg: 6, mat: 'metal' }); k.cyl([.186, .186, .05], [-.02, .16, 0], PAL.ink, { rot: AX, seg: 18, mat: 'rubber' }); k.cyl([.16, .17, .06], [.26, .16, 0], PAL.ink, { rot: AX, seg: 16, mat: 'rubber' });
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) slab(k, [.1, .022, .02], [.13, .12 + i * .045, s * .168], PAL.ink, { rot: [0, 0, .3] });
      bx(k, [.16, .4, .15], [.14, -.1, 0], PAL.carbon, { rot: [0, 0, -.16], r: .05, mat: 'rubber', seg: 2 }); bx(k, [.06, .12, .08], [.035, 0, 0], PAL.red, { r: .025, mat: 'gloss' }); bx(k, [.42, .17, .26], [.1, -.33, 0], PAL.yellow, { r: .05, mat: 'gloss' }); bx(k, [.44, .05, .28], [.1, -.25, 0], PAL.ink, { r: .02 });
    });
    k.cyl([.215, .215, .14], [-.25, -.24, 0], PAL.teal, { rot: AZ, seg: 22, mat: 'gloss' }); for (const s of [-1, 1]) k.geo(new THREE.TorusGeometry(.205, .022, 6, 22), PAL.white, { pos: [-.25, -.24, s * .07], mat: 'gloss' }); both(k, 'p_2x', .32, .073, PAL.teal, { x: -.25, y: -.24, mat: 'gloss' });
  },
  bolt(k) {
    k.cyl([.24, .24, .62], [0, -.03, 0], 0x0fae9f, { seg: 20, mat: [.2, 0, .55], grad: 0x7ffcea }); for (const y of [-.36, .3]) k.cyl([.265, .265, .1], [0, y, 0], PAL.carbon, { seg: 20, mat: 'gloss' }); for (const y of [-.3, .24]) k.cyl([.272, .272, .03], [0, y, 0], PAL.orangeHot, { seg: 20, mat: 'gloss' }); k.cyl([.1, .12, .1], [0, .39, 0], PAL.gold, { seg: 14, mat: 'gold' }); k.cyl([.24, .2, .04], [0, -.42, 0], PAL.steel, { seg: 20, mat: 'metal' });
    boltShape(k, .4, .62, [0, -.02, 0], 0xffd21f, { mat: [.3, 0, .35], bevel: .03 });
  },
  socket(k) {
    k.at({ rot: [.35, 0, 0] }, () => {
      k.lathe([[.17, -.3], [.2, -.33], [.27, -.33], [.3, -.3], [.3, -.02], [.27, .04], [.235, .08], [.235, .12], [.255, .14], [.255, .3], [.235, .33], [.12, .33]], [0, 0, 0], 0xffffff, { seg: 28, mat: [.09, .8, .14] }); k.ext(new THREE.Shape().absarc(0, 0, .285, 0, 2 * PI), .3, [0, .19, 0], 0xffffff, { rot: AZ, mat: [.09, .8, .14], bevel: .02, curve: 10, holes: [ngon(6, .19)] }); k.cyl([.2, .2, .02], [0, .1, 0], PAL.ink, { seg: 12 });
      k.cyl([.308, .308, .2], [0, -.17, 0], PAL.gold, { seg: 28, mat: 'gold', open: true }); for (const y of [-.07, -.27]) k.geo(new THREE.TorusGeometry(.305, .014, 5, 28), PAL.orangeHot, { pos: [0, y, 0], rot: AZ, mat: 'gloss' });
      for (const s of [1, -1]) k.at({ rot: [0, s > 0 ? 0 : PI, 0] }, () => { const g = new THREE.CylinderGeometry(.313, .313, .17, 12, 1, true, -.75, 1.5); k.geo(g, 0xffd84d, { pos: [0, -.17, 0], decal: 'p_10mm', mat: 'gold' }); });
    });
  },
};
/** Pickups float centred on the origin, about .9 m. socket and bolt twinkle through userData.tick. */
export function makePickup(kind) {
  if (!PICK[kind]) throw new Error('unknown pickup ' + kind); const m = solid(geo('pick_' + kind, PICK[kind])); if (kind !== 'socket') { m.name = kind; return m; }
  const g = lit(m, [['glitA', (k) => { for (const [x, y, r] of [[.36, .3, .15], [-.38, -.12, .1], [.12, .47, .07]]) k.ext(star(r), .03, [x, y, .2], 0xffffff, { mat: GLOW }); }, blink(1.7)], ['glitB', (k) => { for (const [x, y, r] of [[-.33, .32, .13], [.4, -.22, .12], [-.05, -.42, .07]]) k.ext(star(r), .03, [x, y, .2], 0xfff2b0, { mat: GLOW }); }, blink(1.7, .5)]]); g.name = kind; return g;
}
/** Big swept race wing for the flying power-up: 3.4 m span, grab bar at y = -.35, leading edge toward -Z. */
export function makeWing() {
  const m = solid(geo('bigwing', (k) => {
    const sec = (x, c, dz = 0, a = 5) => { const q = Math.abs(x) / 1.62; return [x, c * (1 - q * .34), .02 + q * q * .16, -.5 + q * .34 + dz, a, .15, -.05]; }, span = (x0, x1, c, color, o = {}) => k.geo(foil(Array.from({ length: 4 }, (_, i) => { const x = x0 + (x1 - x0) * i / 3; return sec(x, c, o.dz, o.a); }), 6), color, { mat: 'gloss', ...o });
    span(-.52, .52, .86, PAL.carbon, { mat: 'carbon' }); for (const s of [-1, 1]) { const f = (a, b, col, o) => span(Math.min(s * a, s * b), Math.max(s * a, s * b), .86, col, o); f(.52, .62, PAL.white); f(.62, 1.2, PAL.orange, { grad: PAL.orangeHot }); f(1.2, 1.3, PAL.white); f(1.3, 1.62, PAL.carbon, { mat: 'carbon' }); }
    const fl = (x0, x1, col) => k.geo(foil(Array.from({ length: 4 }, (_, i) => { const x = x0 + (x1 - x0) * i / 3, q = Math.abs(x) / 1.62; return [x, .3 * (1 - q * .3), .1 + q * q * .16, .37 + q * .05, 24, .15, -.04]; }), 5), col, { mat: 'gloss' }); fl(-1.62, -.52, PAL.orangeHot); fl(.52, 1.62, PAL.orangeHot); fl(-.52, .52, PAL.white);
    for (const s of [-1, 1]) { k.ext([[-.18, -.14], [.62, -.1], [.76, .3], [.5, .36], [.1, .1], [-.16, .04]], .06, [s * 1.67, .16, -.14], PAL.orange, { rot: LEFT, mat: 'gloss', bevel: .015 }); k.decal('p_mark', [.24], [s * 1.703, .2, .2], PAL.orange, { rot: s > 0 ? RIGHT : LEFT, mat: 'gloss' }); }
    k.decal('p_team', [.96], [0, .186, -.09], PAL.carbon, { rot: [-H - 4 * D, 0, 0], mat: 'carbon' });
    for (const s of [-1, 1]) { rod(k, [s * .5, .02, -.2], [s * .42, -.35, 0], .026, PAL.steelDark); rod(k, [s * .5, .04, .22], [s * .42, -.35, 0], .026, PAL.steelDark); k.cyl([.045, .045, .2], [s * .24, -.35, 0], PAL.ink, { rot: AX, seg: 10, mat: 'rubber' }); k.sph(.045, [s * .42, -.35, 0], PAL.gold, { seg: 8, mat: 'gloss' }); } k.cyl([.028, .028, .84], [0, -.35, 0], PAL.orange, { rot: AX, seg: 10, mat: 'gloss' });
  })); m.name = 'glider'; return m;
}
const THROW = {
  wrench: (k) => wrench(k, {}, .82, PAL.chrome, 'metal', false),
  mug(k) { k.lathe([[0, -.2], [.16, -.2], [.18, -.17], [.185, .2], [.165, .21], [.155, .18], [.15, .1]], [0, 0, 0], PAL.white, { seg: 20, mat: 'gloss' }); k.cyl([.155, .155, .02], [0, .13, 0], 0x4a2a17, { seg: 16, mat: 'gloss' }); k.geo(new THREE.TorusGeometry(.11, .034, 8, 14), PAL.orange, { pos: [.22, 0, 0], mat: 'gloss' }); k.cyl([.19, .19, .05], [0, -.15, 0], PAL.orange, { seg: 20, mat: 'gloss' }); for (const s of [0, PI]) k.geo(new THREE.CylinderGeometry(.187, .187, .22, 8, 1, true, -.62, 1.24), PAL.white, { decal: 'p_boss', rot: [0, s, 0], mat: 'gloss' }); for (const [x, y, z, r] of [[.05, .3, .02, .05], [-.09, .27, .05, .035], [.01, .22, -.04, .07]]) k.sph(r, [x, y, z], 0x5a3218, { seg: 8, mat: 'gloss' }); },
  tire: (k) => tyre(k, {}, { r: .36, w: .28, bore: .2, band: PAL.orangeHot, rim: ALU, seg: 22, lo: false }),
};
/** Things the Chief lobs, centred on the origin for free spinning. */
export function makeThrown(kind) { if (!THROW[kind]) throw new Error('unknown thrown ' + kind); const m = solid(geo('thrown_' + kind, THROW[kind])); m.name = kind; return m; }
/** Optional: build every geometry up front (loading screen) so nothing hitches mid-run. */
export function warmProps() { for (const n in PROPS) makeProp(n); for (let v = 1; v < 4; v++) makeProp('rival', v); makeCar(); Object.keys(PICK).forEach(makePickup); makeWing(); Object.keys(THROW).forEach(makeThrown); }
