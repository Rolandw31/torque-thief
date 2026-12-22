// Shared art toolkit: palette, one "vinyl toy" material for the whole game, and a mesh kit that merges
// primitives into a single vertex-coloured geometry (so one prop = one draw call).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export { THREE };

export const PAL = {
  orange: 0xd2600f, orangeHot: 0xff7a1a, orangeDeep: 0x9c4308,   // team burnt orange
  hv: 0xff6a00,                                                   // high-voltage cable orange
  carbon: 0x1d2126, ink: 0x14171c, steel: 0xb9c4cf, steelDark: 0x68737f, chrome: 0xe6edf3,
  white: 0xfaf6ee, cream: 0xffe9c4, gold: 0xffc22e, brass: 0xe0a12b,
  teal: 0x12b5a6, tealDeep: 0x0b6f75, sky: 0x39b8ff, blue: 0x2468e8, violet: 0x7a4be0,
  red: 0xe8322b, pink: 0xff5d8f, lime: 0x8fdc2c, green: 0x2fb457, yellow: 0xffd21f,
  concrete: 0xb8b2a8, asphalt: 0x4a4f5a, asphaltDark: 0x373b45, rubber: 0x23262c,
  wood: 0xc98a4b, olive: 0x6b7740, oliveDark: 0x47522b, khaki: 0xc2ad78,
  skinA: 0xa9683c, skinJ: 0xf2b795, hairA: 0x1c1413, hairJ: 0xe9e6e0,
};

// roughness, metalness, emissive strength
export const MATS = {
  paint: [.34, 0, 0], gloss: [.14, 0, 0], plastic: [.5, 0, 0], rubber: [.86, 0, 0], cloth: [.92, 0, 0], skin: [.55, 0, 0],
  matte: [1, 0, 0], metal: [.26, 1, 0], brushed: [.45, .9, 0], gold: [.28, .72, .22], carbon: [.28, .35, 0], eye: [.05, 0, 0],
  glow: [.5, 0, 1.5], soft: [.6, 0, .45],
};

/* ---------- decal atlas: one canvas shared by every mesh ---------- */
const AS = 2048;
const atlasCanvas = document.createElement('canvas'); atlasCanvas.width = atlasCanvas.height = AS;
const actx = atlasCanvas.getContext('2d');
export const atlasTexture = new THREE.CanvasTexture(atlasCanvas);
atlasTexture.colorSpace = THREE.SRGBColorSpace; atlasTexture.premultiplyAlpha = true; atlasTexture.anisotropy = 8;
const decals = new Map(); let shelfX = 24, shelfY = 0, shelfH = 24;
const BLANK_UV = [6 / AS, 1 - 6 / AS];
/** Register a decal once. draw(ctx,w,h) paints in a w*h pixel box; transparent pixels show the mesh colour behind. */
export function registerDecal(name, w, h, draw) {
  if (decals.has(name)) return name;
  const p = 6;
  if (shelfX + w + p > AS) { shelfX = 0; shelfY += shelfH; shelfH = 0; }
  if (shelfY + h + p > AS) { console.error('decal atlas full: ' + name); return name; }
  actx.save(); actx.translate(shelfX + p / 2, shelfY + p / 2); actx.beginPath(); actx.rect(0, 0, w, h); actx.clip(); draw(actx, w, h); actx.restore();
  decals.set(name, { u0: (shelfX + p / 2) / AS, u1: (shelfX + p / 2 + w) / AS, v1: 1 - (shelfY + p / 2) / AS, v0: 1 - (shelfY + p / 2 + h) / AS, aspect: w / h });
  shelfX += w + p; shelfH = Math.max(shelfH, h + p); atlasTexture.needsUpdate = true; return name;
}
export const DISPLAY_FONT = '"Bowlby One", "Arial Black", Impact, sans-serif';
/** Convenience: a one-line text decal. */
export function textDecal(name, text, { size = 64, color = '#fff', bg = null, font = DISPLAY_FONT, pad = 14, stroke = null, skew = 0 } = {}) {
  if (decals.has(name)) return name;
  actx.font = `${size}px ${font}`; const w = Math.ceil(actx.measureText(text).width + pad * 2), h = Math.ceil(size * 1.15 + pad);
  return registerDecal(name, w, h, (c) => {
    if (bg) { c.fillStyle = bg; c.fillRect(0, 0, w, h); }
    c.transform(1, 0, skew, 1, 0, 0); c.font = `${size}px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = size * .16; c.lineJoin = 'round'; c.strokeText(text, w / 2, h / 2 + size * .04); }
    c.fillStyle = color; c.fillText(text, w / 2, h / 2 + size * .04);
  });
}
export const decalAspect = (n) => decals.get(n)?.aspect ?? 1;

/* ---------- the material ---------- */
export const bend = { value: new THREE.Vector2(0, -0.0011) };   // world curvature, x = sideways, y = down
export const rim = { value: new THREE.Color(0xfff1d8).multiplyScalar(.38) };
function patch(shader) {
  shader.uniforms.uBend = bend; shader.uniforms.uRim = rim; shader.uniforms.uAtlas = { value: atlasTexture };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 aMat; varying vec3 vMat; varying vec2 vAtlas; uniform vec2 uBend;')
    .replace('#include <project_vertex>', BEND_VERTEX + '\nvMat = aMat; vAtlas = uv;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vMat; varying vec2 vAtlas; uniform sampler2D uAtlas; uniform vec3 uRim;')
    .replace('#include <color_fragment>', '#include <color_fragment>\nvec4 dcl = texture2D(uAtlas, vAtlas); diffuseColor.rgb = diffuseColor.rgb * (1. - dcl.a) + dcl.rgb;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.x;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.y;')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vMat.z;')
    .replace('#include <opaque_fragment>', `float fr = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.);
      outgoingLight += uRim * fr * (.25 + diffuseColor.rgb) * (1. - vMat.y * .7);\n#include <opaque_fragment>`);
}
const BEND_VERTEX = `vec4 mvPosition = vec4(transformed, 1.);
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
vec4 bwp = modelMatrix * mvPosition; float bdz = min(0., bwp.z - cameraPosition.z + 6.); bwp.xy += uBend * bdz * bdz;
mvPosition = viewMatrix * bwp; gl_Position = projectionMatrix * mvPosition;`;
export const toy = new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: .9 });
toy.onBeforeCompile = patch; toy.customProgramCacheKey = () => 'toy1';
/** Give any other built-in material (basic, sprite-free) the same world curve. */
export function bendMaterial(m) {
  m.onBeforeCompile = (s) => { s.uniforms.uBend = bend; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uBend;').replace('#include <project_vertex>', BEND_VERTEX); };
  m.customProgramCacheKey = () => 'bend1'; return m;
}

/* ---------- mesh kit ---------- */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color();
const V = (a) => new THREE.Vector3(...a);
export class Kit {
  constructor() { this.parts = []; this.stack = [new THREE.Matrix4()]; }
  /** Any BufferGeometry. o: {pos, rot:[x,y,z] radians, scale:n|[x,y,z], mat:'paint'|[r,m,e], grad:topColour} */
  geo(g, color, o = {}) {
    if (!g.index) { const n = g.attributes.position.count, ix = new (n > 65535 ? Uint32Array : Uint16Array)(n); for (let i = 0; i < n; i++) ix[i] = i; g.setIndex(new THREE.BufferAttribute(ix, 1)); }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.morphAttributes = {}; g.clearGroups();
    const n = g.attributes.position.count, col = new Float32Array(n * 3), mt = new Float32Array(n * 3);
    const m = Array.isArray(o.mat) ? o.mat : MATS[o.mat || 'paint']; if (!m) throw new Error('unknown mat ' + o.mat);
    const c0 = new THREE.Color(color), c1 = o.grad !== undefined ? new THREE.Color(o.grad) : null;
    let y0 = 0, y1 = 1; if (c1) { g.computeBoundingBox(); y0 = g.boundingBox.min.y; y1 = g.boundingBox.max.y; }
    for (let i = 0; i < n; i++) { _c.copy(c0); if (c1) _c.lerp(c1, (g.attributes.position.getY(i) - y0) / (y1 - y0 || 1)); col.set([_c.r, _c.g, _c.b], i * 3); mt.set(m, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(mt, 3));
    const uv = new Float32Array(n * 2), d = o.decal && decals.get(o.decal);
    if (o.decal && !d) console.error('unknown decal ' + o.decal);
    for (let i = 0; i < n; i++) { if (d) { uv[i * 2] = d.u0 + (d.u1 - d.u0) * g.attributes.uv.getX(i); uv[i * 2 + 1] = d.v0 + (d.v1 - d.v0) * g.attributes.uv.getY(i); } else uv.set(BLANK_UV, i * 2); }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const s = o.scale ?? 1; _m.compose(V(o.pos || [0, 0, 0]), _q.setFromEuler(_e.set(...(o.rot || [0, 0, 0]))), Array.isArray(s) ? V(s) : new THREE.Vector3(s, s, s));
    g.applyMatrix4(_m.premultiply(this.stack[this.stack.length - 1])); this.parts.push(g); return this;
  }
  /** Rounded box by default; r:0 gives hard edges (cheapest). */
  box([w, h, d], pos, color, o = {}) { const r = Math.min(o.r ?? Math.min(w, h, d) * .18, Math.min(w, h, d) / 2 - 1e-4); return this.geo(r > 0 ? new RoundedBoxGeometry(w, h, d, o.seg ?? 2, r) : new THREE.BoxGeometry(w, h, d), color, { ...o, pos }); }
  /** Cylinder / cone / frustum. seg:6 makes a hex. Axis is Y; rot:[Math.PI/2,0,0] points it down the track. */
  cyl([rTop, rBot, h], pos, color, o = {}) { return this.geo(new THREE.CylinderGeometry(rTop, rBot, h, o.seg ?? 18, 1, o.open ?? false), color, { ...o, pos }); }
  /** Sphere or ellipsoid: r number or [rx,ry,rz]. o.cut = [thetaStart, thetaLength] for domes. */
  sph(r, pos, color, o = {}) { const a = Array.isArray(r) ? r : [r, r, r]; return this.geo(new THREE.SphereGeometry(1, o.seg ?? 20, o.hseg ?? Math.ceil((o.seg ?? 20) * .7), 0, Math.PI * 2, ...(o.cut || [0, Math.PI])), color, { ...o, pos, scale: a }); }
  cap([r, len], pos, color, o = {}) { return this.geo(new THREE.CapsuleGeometry(r, len, o.cseg ?? 6, o.seg ?? 14), color, { ...o, pos }); }
  tor([R, r], pos, color, o = {}) { return this.geo(new THREE.TorusGeometry(R, r, o.tseg ?? 10, o.seg ?? 24, o.arc ?? Math.PI * 2), color, { ...o, pos }); }
  /** Lathe around Y from [[radius,y],...]. */
  lathe(pts, pos, color, o = {}) { return this.geo(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), o.seg ?? 24), color, { ...o, pos }); }
  /** Extrude a 2D outline [[x,y],...] or THREE.Shape along +Z, centred in depth. o.bevel = bevel size, o.holes = [outline,...] */
  ext(shape, depth, pos, color, o = {}) {
    const sh = Array.isArray(shape) ? new THREE.Shape(shape.map(p => new THREE.Vector2(...p))) : shape;
    for (const h of o.holes || []) sh.holes.push(Array.isArray(h) ? new THREE.Path(h.map(p => new THREE.Vector2(...p))) : h);
    const b = o.bevel ?? 0, g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(1e-3, depth - b * 2), bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: o.curve ?? 10 });
    g.translate(0, 0, -(depth - b * 2) / 2); return this.geo(g, color, { ...o, pos });
  }
  /** Smooth tube through points (cables, moustaches, hoops). */
  tube(pts, r, color, o = {}) { return this.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V), o.closed ?? false), o.seg ?? pts.length * 6, r, o.rseg ?? 8, o.closed ?? false), color, o); }
  /** Flat quad facing +Z with an atlas decal; `color` is what shows behind transparent pixels. h defaults from aspect. */
  decal(name, [w, h], pos, color = 0xffffff, o = {}) { return this.geo(new THREE.PlaneGeometry(w, h ?? w / decalAspect(name)), color, { mat: 'paint', ...o, pos, decal: name }); }
  /** Nested transform: k.at({pos,rot,scale}, k => {...}) */
  at(o, fn) { const s = o.scale ?? 1; const m = new THREE.Matrix4().compose(V(o.pos || [0, 0, 0]), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot || [0, 0, 0]))), Array.isArray(s) ? V(s) : new THREE.Vector3(s, s, s)); this.stack.push(m.premultiply(this.stack[this.stack.length - 1])); fn(this); this.stack.pop(); return this; }
  /** Merge. ao darkens toward the floor: {ao:.35, aoH:1.2} */
  build({ ao = 0, aoH = 1 } = {}) {
    const g = mergeGeometries(this.parts, false); this.parts.forEach(p => p.dispose()); this.parts = [];
    if (ao) { const p = g.attributes.position, c = g.attributes.color; for (let i = 0; i < p.count; i++) { const f = 1 - ao * (1 - Math.min(1, Math.max(0, p.getY(i) / aoH))); c.setXYZ(i, c.getX(i) * f, c.getY(i) * f, c.getZ(i) * f); } }
    g.computeBoundingSphere(); return g;
  }
  mesh(o = {}) { const m = new THREE.Mesh(this.build(o), toy); m.castShadow = o.cast ?? true; m.receiveShadow = o.receive ?? true; return m; }
}
/** Open-ended wrench outline etc. Regular polygon helper. */
export const ngon = (n, r, a0 = 0) => Array.from({ length: n }, (_, i) => [Math.cos(a0 + i / n * Math.PI * 2) * r, Math.sin(a0 + i / n * Math.PI * 2) * r]);
export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- renderer, lights, reflections ---------- */
export function createStage(canvas, { quality = 'high' } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = quality !== 'low'; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x8fdcff); scene.fog = new THREE.Fog(0x8fdcff, 60, 150);
  const camera = new THREE.PerspectiveCamera(62, 1, .1, 400);
  const hemi = new THREE.HemisphereLight(0xcfeaff, 0xffb27a, 1.15); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.6); sun.position.set(-7, 15, 7); sun.target.position.set(0, 0, -9); scene.add(sun, sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(quality === 'high' ? 2048 : 1024, quality === 'high' ? 2048 : 1024);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 24, bottom: -16, near: 1, far: 60 }); sun.shadow.bias = -.0003; sun.shadow.normalBias = .018;
  // little softbox studio, baked into the reflections every glossy surface uses
  const room = new THREE.Scene(), put = (w, h, p, c, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); room.add(m); };
  room.background = new THREE.Color(0x7d93a8); put(9, 5, [-5, 8, 3], 0xfff4e0, 7); put(3, 9, [9, 3, 2], 0xbfe4ff, 4); put(3, 9, [-9, 2, -4], 0xffc48a, 3); put(30, 30, [0, -7, 0], 0x6a5a50, .7); put(8, 2, [0, 5, -9], 0xffffff, 5);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(room, .03).texture; pm.dispose(); scene.environmentIntensity = .75;
  const stage = { renderer, scene, camera, hemi, sun, resize() { const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, quality === 'high' ? 2 : quality === 'mid' ? 1.5 : 1)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }, render() { renderer.render(scene, camera); } };
  stage.resize(); return stage;
}
