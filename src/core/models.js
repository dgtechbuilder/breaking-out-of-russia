// Procedural low-poly models built from primitives.
import * as THREE from 'three';
import { boxGeo, bakeGeometry } from './world.js';
import { setHeldGunMesh } from './humanoid.js';
import { makePlant } from './nature.js';
import { addSurface } from './surface.js';
import { settings } from './input.js';
import { atlasMaterial, bakeAtlas, compact, foldable } from './atlas.js';

const matCache = new Map();
/**
 * Cached MeshStandardMaterial. opts.edge (0..1) adds crisp, screen-space block outlines plus a
 * soft bevel highlight to box faces in the fragment shader — no extra geometry or draw calls.
 * opts.surf names a weathered surface from surface.js: concrete, block, brick, siding, grain, metal…
 */
export function mat(color, opts = {}) {
  const key = `${color}|${opts.emissive || ''}|${opts.ei || ''}|${opts.rough || ''}|${opts.metal || ''}|${opts.transparent || ''}|${opts.edge || ''}|${opts.surf || ''}|${settings.lowQuality}`;
  let m = matCache.get(key);
  if (!m) {
    const low = settings.lowQuality;
    m = new (low ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial)({
      color, ...(low ? {} : { roughness: opts.rough ?? 0.85, metalness: opts.metal ?? 0.05 }),
      emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 1,
      transparent: !!opts.transparent, opacity: opts.opacity ?? 1,
    });
    if (opts.edge) addEdges(m, opts.edge);
    if (opts.surf) m.userData.surf = opts.surf;
    // Phones fold every solid colour into one shared material when parts are merged (atlas.js).
    if (low) { if (!opts.emissive && !opts.transparent) m.userData.paint = { surf: opts.surf, edge: opts.edge || 0, metal: opts.metal || 0 }; }
    else if (opts.surf) addSurface(m, opts.surf);
    matCache.set(key, m);
  }
  return m;
}

function edgeShader(shader) {
  shader.uniforms.uEdge = this.userData.edgeU;
  shader.vertexShader = 'varying vec2 vEdgeUv;\n' + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vEdgeUv = uv;');
  shader.fragmentShader = 'varying vec2 vEdgeUv;\nuniform float uEdge;\n' + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec2 eD = min(vEdgeUv, 1.0 - vEdgeUv);
    vec2 ePx = eD / max(fwidth(vEdgeUv), vec2(1e-4));
    float eP = min(ePx.x, ePx.y), eU = min(eD.x, eD.y);
    float eLine = (1.0 - smoothstep(0.7, 1.9, eP)) * (1.0 - smoothstep(0.07, 0.14, eU));
    float eBev = (1.0 - smoothstep(1.9, 6.0, eP)) * (1.0 - eLine) * (1.0 - smoothstep(0.12, 0.25, eU));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.16, eLine * uEdge);
    diffuseColor.rgb *= 1.0 + eBev * 0.3 * uEdge;
  }`);
}
export function addEdges(m, strength = 1) {
  m.userData.edgeU = { value: strength };
  m.onBeforeCompile = edgeShader;
  return m;
}

/**
 * Bake a group of static meshes into one mesh per material (a big draw-call saver for props
 * built from many boxes). Returns a new Group positioned like the source.
 */
export function mergeGroup(src, { castShadow = true, receiveShadow = true, least = 0 } = {}) {
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  const byMat = new Map(), solid = [];
  src.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    const m4 = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    if (settings.lowQuality && foldable(o.material)) {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      if (o.geometry.boundingSphere.radius * m4.getMaxScaleOnAxis() < least) return;
      solid.push([o.geometry, m4, o.material]); return; }
    (byMat.get(o.material) || byMat.set(o.material, []).get(o.material)).push([o.geometry, m4]);
  });
  const out = new THREE.Group();
  out.position.copy(src.position); out.rotation.copy(src.rotation); out.scale.copy(src.scale);
  if (solid.length) byMat.set(atlasMaterial(), solid);
  for (const [material, list] of byMat) {
    const mesh = new THREE.Mesh(list === solid ? bakeAtlas(list) : bakeGeometry(list), material);
    mesh.castShadow = castShadow; mesh.receiveShadow = receiveShadow;
    out.add(mesh);
  }
  return out;
}

/** Phones only: fold the solid parts of a model that is built during play into one mesh. */
export const mergeInPlace = (o) => (settings.lowQuality ? compact(o) : o);

export function box(w, h, d, material, x = 0, y = 0, z = 0, parent = null) {
  const m = new THREE.Mesh(boxGeo(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

const hullCache = new Map();
/**
 * Box whose top is pulled in on each side: f front (-Z), b back (+Z), s both sides (or l and r).
 * Gives bonnets, roofs, cabs and rubble real slopes. Insets are in metres.
 */
export function hull(w, h, d, { f = 0, b = 0, s = 0, l = s, r = s }, material, x = 0, y = 0, z = 0, parent = null) {
  const k = [w, h, d, f, b, l, r].map((v) => v.toFixed(3)).join('|');
  let g = hullCache.get(k);
  if (!g) {
    const X = w / 2, Y = h / 2, Z = d / 2;
    const B = [[-X, -Y, -Z], [X, -Y, -Z], [X, -Y, Z], [-X, -Y, Z]], T = [[-X + l, Y, -Z + f], [X - r, Y, -Z + f], [X - r, Y, Z - b], [-X + l, Y, Z - b]];
    const pos = [], nor = [], uv = [], idx = [];
    for (const q of [[B[1], B[0], T[0], T[1]], [B[3], B[2], T[2], T[3]], [B[0], B[3], T[3], T[0]], [B[2], B[1], T[1], T[2]], [T[3], T[2], T[1], T[0]], [B[0], B[1], B[2], B[3]]]) {
      const [o, p, t, u] = q.map((v) => new THREE.Vector3(...v)), i = pos.length / 3;
      const n = t.clone().sub(o).cross(u.clone().sub(p)).normalize();
      for (const v of [o, p, t, u]) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); }
      uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.parameters = { shared: true };
    hullCache.set(k, g);
  }
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

const ringCache = new Map();
/** Torus lying flat (tyres, wire coils, rims). */
export function ring(r, t, material, x = 0, y = 0, z = 0, parent = null, seg = 14) {
  if (settings.lowQuality) seg = Math.min(seg, 8);
  const k = `${r}|${t}|${seg}`;
  let g = ringCache.get(k);
  if (!g) { g = new THREE.TorusGeometry(r, t, seg > 10 ? 7 : 3, seg); g.rotateX(Math.PI / 2); ringCache.set(k, g); }
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

/** Burn or dim one model without touching the shared materials, keeping its weathering. */
export function scorch(model, k, glow = true) {
  model.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material, c = o.material = m.clone();
    c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey;
    c.color.multiplyScalar(k);
    if (!glow) c.emissive?.setHex(0);
  });
}

// Vehicle bodies are many small parts: build each kind once, merge it by material, then share it.
const protos = new Map();
function proto(key, build) {
  const k = `${key}|${settings.lowQuality}`;
  let p = protos.get(k);
  if (!p) {
    const g = new THREE.Group();
    build(g);
    p = mergeGroup(g, { least: 0.1 }); // phones leave out wheel nuts and the like
    p.traverse((o) => { if (o.isMesh) o.geometry.parameters = { shared: true }; });
    protos.set(k, p);
  }
  return p.clone();
}

const cylCache = new Map();
export function cyl(rt, rb, h, material, seg = 10, x = 0, y = 0, z = 0, parent = null) {
  if (settings.lowQuality) seg = Math.min(seg, Math.max(rt, rb) < 0.06 ? 5 : 8);
  const k = `${rt}|${rb}|${h}|${seg}`;
  let g = cylCache.get(k);
  if (!g) { g = new THREE.CylinderGeometry(rt, rb, h, seg); cylCache.set(k, g); }
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

// ---------------- Guns ----------------
const C = {
  metal: () => mat(0x2b2d30, { rough: 0.45, metal: 0.6 }),
  metalLight: () => mat(0x4a4d52, { rough: 0.4, metal: 0.6 }),
  wood: () => mat(0x8a4a22, { rough: 0.6 }),
  woodDark: () => mat(0x5e3216, { rough: 0.65 }),
  olive: () => mat(0x4b5233, { rough: 0.8 }),
};

// Each gun is built once per set of attachments, then every soldier and pickup shares it.
const gunProtos = new Map();
/** Gun model pointing down -Z. Returns group with .muzzle (Object3D) and .length. */
export function makeGun(type, att = {}) {
  const k = `${type}|${Object.keys(att).filter((a) => att[a]).sort()}|${settings.lowQuality}`;
  let p = gunProtos.get(k);
  if (!p) {
    const src = buildGun(type, att);
    p = { length: src.length, muzzle: src.muzzle.position.clone(), model: mergeGroup(src) };
    for (const o of p.model.children) o.geometry.parameters = { shared: true };
    gunProtos.set(k, p);
  }
  const g = p.model.clone(), muzzle = new THREE.Object3D();
  muzzle.position.copy(p.muzzle); g.add(muzzle);
  g.muzzle = muzzle; g.length = p.length;
  return g;
}
function buildGun(type, att) {
  const g = new THREE.Group();
  const muzzle = new THREE.Object3D();
  let len = 0.7;
  if (type === 'ak74' || type === 'ak74gl' || type === 'rpk') {
    const rpk = type === 'rpk';
    const bl = rpk ? 0.62 : 0.42;
    box(0.06, 0.085, 0.42, C.metal(), 0, 0, -0.02, g); // receiver
    box(0.064, 0.03, 0.4, C.metalLight(), 0, 0.055, -0.02, g); // dust cover
    box(0.075, 0.075, 0.2, C.wood(), 0, -0.005, -0.32, g); // handguard
    box(0.05, 0.03, 0.18, C.wood(), 0, 0.05, -0.31, g); // upper handguard
    const barrel = cyl(0.013, 0.013, bl, C.metal(), 8, 0, 0.012, -0.22 - bl / 2, g);
    barrel.rotation.x = Math.PI / 2;
    cyl(0.02, 0.02, 0.06, C.metal(), 8, 0, 0.012, -0.22 - bl + 0.03, g).rotation.x = Math.PI / 2; // muzzle brake
    box(0.012, 0.045, 0.012, C.metal(), 0, 0.055, -0.2 - bl + 0.06, g); // front sight
    box(0.02, 0.025, 0.04, C.metal(), 0, 0.075, 0.08, g); // rear sight
    // stock
    const stock = box(0.05, 0.09, 0.26, rpk ? C.woodDark() : C.wood(), 0, -0.035, 0.31, g);
    stock.rotation.x = 0.12;
    // grip
    const grip = box(0.045, 0.11, 0.05, C.woodDark(), 0, -0.09, 0.13, g); grip.rotation.x = -0.35;
    // magazine / drum
    if (att.drum) {
      const d = cyl(0.085, 0.085, 0.07, C.metal(), 16, 0, -0.14, -0.06, g); d.rotation.z = Math.PI / 2;
      box(0.04, 0.08, 0.05, C.metal(), 0, -0.07, -0.08, g);
    } else {
      const m1 = box(0.045, 0.12, 0.07, mat(0xa0522d, { rough: 0.6 }), 0, -0.1, -0.08, g); m1.rotation.x = 0.25;
      const m2 = box(0.045, rpk ? 0.14 : 0.1, 0.07, mat(0xa0522d, { rough: 0.6 }), 0, rpk ? -0.2 : -0.18, -0.05, g); m2.rotation.x = 0.55;
    }
    if (type === 'ak74gl') { // under-barrel launcher
      const t = cyl(0.036, 0.036, 0.2, C.metalLight(), 10, 0, -0.075, -0.4, g); t.rotation.x = Math.PI / 2;
      box(0.03, 0.06, 0.05, C.metal(), 0, -0.1, -0.29, g);
    }
    if (rpk) {
      // bipod folded
      box(0.012, 0.012, 0.3, C.metal(), 0.025, -0.02, -0.55, g);
      box(0.012, 0.012, 0.3, C.metal(), -0.025, -0.02, -0.55, g);
    }
    if (att.suppressor) {
      const s = cyl(0.026, 0.026, 0.22, C.metal(), 10, 0, 0.012, -0.22 - bl - 0.1, g); s.rotation.x = Math.PI / 2;
      len = 0.22 + bl + 0.21;
    } else len = 0.22 + bl;
    if (att.optic) addOptic(g, 0.1, -0.02);
  } else if (type === 'makarov') {
    box(0.035, 0.05, 0.17, C.metal(), 0, 0, -0.02, g);
    box(0.033, 0.11, 0.05, mat(0x3a2a20, { rough: 0.7 }), 0, -0.07, 0.04, g).rotation.x = -0.25;
    box(0.01, 0.015, 0.01, C.metal(), 0, 0.03, -0.09, g);
    len = 0.11;
    if (att.suppressor) { const s = cyl(0.02, 0.02, 0.16, C.metal(), 10, 0, 0.005, -0.18, g); s.rotation.x = Math.PI / 2; len = 0.27; }
    if (att.optic) addOptic(g, 0.04, -0.03, 0.6, 0.026);
  } else if (type === 'rpg') {
    const t = cyl(0.04, 0.04, 0.95, C.olive(), 12, 0, 0, 0.05, g); t.rotation.x = Math.PI / 2;
    const wh = cyl(0.0, 0.07, 0.22, C.olive(), 12, 0, 0, -0.52, g); wh.rotation.x = -Math.PI / 2;
    const wb = cyl(0.07, 0.03, 0.12, mat(0x3d4428), 12, 0, 0, -0.36, g); wb.rotation.x = -Math.PI / 2;
    box(0.06, 0.07, 0.24, C.wood(), 0, -0.01, -0.05, g);
    box(0.035, 0.1, 0.04, C.metal(), 0, -0.08, 0.02, g).rotation.x = -0.3;
    box(0.035, 0.1, 0.04, C.metal(), 0, -0.08, -0.12, g).rotation.x = -0.3;
    const bell = cyl(0.07, 0.045, 0.12, C.metal(), 12, 0, 0, 0.55, g); bell.rotation.x = Math.PI / 2;
    len = 0.6;
    if (att.optic) addOptic(g, 0.07, -0.05, 1, 0.045);
  } else if (type === 'shovel') {
    const h = cyl(0.016, 0.016, 0.55, mat(0x6b4426), 8, 0, 0, -0.1, g); h.rotation.x = Math.PI / 2;
    box(0.15, 0.012, 0.18, mat(0x3f4532, { metal: 0.5, rough: 0.5 }), 0, 0, -0.45, g);
    len = 0.5;
  } else if (type === 'flaregun') {
    box(0.05, 0.06, 0.12, mat(0xd8641c, { rough: 0.5 }), 0, 0, 0, g);
    const b = cyl(0.03, 0.03, 0.16, mat(0xd8641c, { rough: 0.5 }), 10, 0, 0.01, -0.12, g); b.rotation.x = Math.PI / 2;
    box(0.04, 0.1, 0.045, mat(0xb05010), 0, -0.07, 0.04, g).rotation.x = -0.3;
    len = 0.2;
  } else if (type === 'molotov') {
    cyl(0.04, 0.045, 0.16, mat(0x6b8f4a, { rough: 0.15, metal: 0.2, transparent: true, opacity: 0.85 }), 10, 0, 0, 0, g);
    cyl(0.015, 0.02, 0.07, mat(0x6b8f4a, { rough: 0.15 }), 8, 0, 0.11, 0, g);
    box(0.03, 0.08, 0.02, mat(0xe8dcc0), 0, 0.17, 0, g);
    len = 0;
  } else if (type === 'pkm') {
    box(0.07, 0.1, 0.5, C.metal(), 0, 0, 0, g);
    const b = cyl(0.016, 0.016, 0.6, C.metal(), 8, 0, 0.01, -0.55, g); b.rotation.x = Math.PI / 2;
    box(0.05, 0.08, 0.25, C.woodDark(), 0, -0.02, 0.35, g);
    box(0.09, 0.1, 0.1, mat(0x4b5233), 0.06, -0.06, -0.05, g);
    len = 0.85;
  } else if (type === 'saiga') {
    box(0.07, 0.1, 0.4, C.metal(), 0, 0, 0, g);
    const b = cyl(0.024, 0.024, 0.42, C.metal(), 10, 0, 0.012, -0.4, g); b.rotation.x = Math.PI / 2;
    box(0.08, 0.075, 0.2, C.metalLight(), 0, -0.005, -0.3, g);
    box(0.05, 0.2, 0.1, C.metalLight(), 0, -0.14, -0.07, g).rotation.x = 0.2;
    box(0.05, 0.09, 0.26, C.metal(), 0, -0.035, 0.31, g);
    len = 0.62;
  } else if (type === 'svd') {
    box(0.055, 0.08, 0.45, C.metal(), 0, 0, 0, g);
    const b = cyl(0.012, 0.012, 0.6, C.metal(), 8, 0, 0.01, -0.5, g); b.rotation.x = Math.PI / 2;
    box(0.05, 0.12, 0.3, C.wood(), 0, -0.03, 0.33, g);
    addOptic(g, 0.09, 0.0, 1.2, 0.021);
    len = 0.8;
  }
  muzzle.position.set(0, type === 'rpg' ? 0 : 0.012, -len);
  g.add(muzzle);
  g.muzzle = muzzle;
  g.length = len;
  return g;
}

// Scope materials: a hollow tube you can look down and a faintly tinted, see-through lens.
const tubeMat = new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide });
const lensMat = new THREE.MeshBasicMaterial({ color: 0xff8a7a, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });

// The red aiming dot itself is drawn by the HUD (.reticle), so it always marks the true point of aim.
function addOptic(g, y, z, s = 1, r = 0.034) {
  const o = new THREE.Group();
  box(0.03, 0.03, 0.06, C.metal(), 0, -r, 0, o); // mount, ends at the bottom of the tube
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.11 * s, 24, 1, true), tubeMat);
  tube.rotation.x = Math.PI / 2; tube.position.y = 0.015; tube.castShadow = true;
  const lens = new THREE.Mesh(new THREE.CircleGeometry(r, 24), lensMat);
  lens.position.set(0, 0.015, -0.05 * s);
  o.add(tube, lens);
  o.position.set(0, y, z);
  g.add(o);
  g.optic = o;
}

// ---------------- Humanoid ----------------
export { makeHumanoid, animateHumanoid, disposeHumanoid, humanoidDetail, PALETTE, HIP } from './humanoid.js';

export function setHeldGun(model, type, att) {
  setHeldGunMesh(model, type, type ? makeGun(type, att || {}) : null);
}

// ---------------- Vehicles ----------------
const V = {
  dark: () => mat(0x1c1d1e, { rough: 0.85, surf: 'metal' }),
  glass: () => mat(0x8fb3c9, { rough: 0.1, metal: 0.4, emissive: 0x1a2a33 }),
  lamp: () => mat(0xfff3c0, { emissive: 0xfff0b0, ei: 1.5 }),
  tail: () => mat(0xa02018, { emissive: 0x500000 }),
  tyre: () => mat(0x1b1b1b, { rough: 0.95 }),
  seat: () => mat(0x3a2f26, { surf: 'cloth' }),
};
/** Wheel with a chunky tread, rim and hub nuts. Spins about its own Y axis, like a cylinder. */
function wheel(r, w, seg, rim) {
  const p = proto(`wheel${r}${w}${rim}`, (g) => {
    const t = V.tyre(), steel = mat(rim, { rough: 0.6, metal: 0.3, surf: 'metal' });
    cyl(r * 0.94, r * 0.94, w, t, seg, 0, 0, 0, g);
    if (!settings.lowQuality) for (let i = 0; i < seg; i++) for (const s of [-1, 1]) {
      const a = ((i + (s > 0 ? 0.5 : 0)) / seg) * Math.PI * 2, b = box(r * 0.16, w * 0.5, r * 0.24, t, Math.cos(a) * r * 0.94, s * w * 0.26, Math.sin(a) * r * 0.94, g);
      b.rotation.y = -a;
    }
    for (const s of [-1, 1]) {
      cyl(r * 0.56, r * 0.56, 0.03, steel, 12, 0, s * w * 0.5, 0, g);
      cyl(r * 0.2, r * 0.26, 0.08, steel, 8, 0, s * w * 0.54, 0, g);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; box(0.05, 0.05, 0.05, V.dark(), Math.cos(a) * r * 0.4, s * (w * 0.5 + 0.02), Math.sin(a) * r * 0.4, g); }
    }
  });
  p.rotation.z = Math.PI / 2;
  return p;
}

export function makeTruck(color = 0x4e5a3a, canvas = false, openCab = false) {
  const g = new THREE.Group();
  g.add(proto(`truck${color}${canvas}${openCab}`, (t) => truckBody(t, color, canvas, openCab)));
  const dark = V.dark();
  if (openCab) {
    const sw = new THREE.Group();
    sw.position.set(-0.6, 1.98, -1.42);
    sw.rotation.x = -1.0;
    sw.add(new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.025, 8, 24), dark));
    box(0.4, 0.035, 0.02, dark, 0, 0, 0, sw);
    box(0.035, 0.2, 0.02, dark, 0, -0.1, 0, sw);
    g.add(sw);
    g.userData.steering = sw;
  }
  const wheels = [];
  for (const [x, z] of [[-1.2, -2.4], [1.2, -2.4], [-1.2, 1.4], [1.2, 1.4], [-1.2, 3.1], [1.2, 3.1]]) {
    const w = wheel(0.55, 0.4, 14, 0x4b5238);
    w.position.set(x, 0.55, z);
    g.add(w);
    wheels.push(w);
  }
  g.userData.wheels = wheels;
  return g;
}

function truckBody(g, color, canvas, openCab) {
  const body = mat(color, { rough: 0.7, edge: 0.4, surf: 'metal' }), dark = V.dark(), wood = mat(0x6b573f, { rough: 0.9, edge: 0.4, surf: 'grain' });
  // Nose: a sloping bonnet over a slatted grille, with flared arches (front at -Z)
  box(1.7, 0.75, 1.62, body, 0, 1.0, -2.5, g);
  hull(1.7, 0.42, 1.62, { f: 0.3, s: 0.2 }, body, 0, 1.58, -2.5, g);
  box(0.05, 0.05, 1.2, dark, 0, 1.81, -2.35, g); // bonnet hinge
  for (let i = 0; i < 7; i++) box(0.09, 0.62, 0.06, dark, -0.6 + i * 0.2, 1.08, -3.32, g);
  for (const sx of [-1, 1]) {
    hull(0.6, 0.2, 1.75, { f: 0.5, b: 0.35, l: sx < 0 ? 0.12 : 0, r: sx > 0 ? 0.12 : 0 }, body, sx * 1.05, 1.28, -2.42, g);
    box(0.52, 0.32, 0.12, body, sx * 1.0, 1.12, -3.24, g); // headlamp panel
    cyl(0.15, 0.17, 0.12, dark, 10, sx * 0.98, 1.16, -3.33, g).rotation.x = Math.PI / 2;
    cyl(0.12, 0.12, 0.04, V.lamp(), 10, sx * 0.98, 1.16, -3.4, g).rotation.x = Math.PI / 2;
    box(0.02, 0.42, 0.03, dark, sx * 0.98, 1.16, -3.44, g); // lamp guard
    box(0.34, 0.06, 0.02, dark, sx * 0.98, 1.16, -3.44, g);
    for (let i = 0; i < 4; i++) box(0.04, 0.05, 0.7, dark, sx * 0.87, 0.95 + i * 0.12, -2.6, g); // side louvres
    box(0.14, 0.14, 0.2, dark, sx * 0.75, 0.75, -3.58, g); // tow hooks
    box(0.5, 0.06, 0.3, dark, sx * 1.12, 0.72, -0.95, g); // step
    // Mirrors on long arms
    box(0.34, 0.03, 0.03, dark, sx * 1.36, openCab ? 1.9 : 2.3, -1.72, g);
    box(0.05, 0.34, 0.2, dark, sx * 1.5, openCab ? 1.95 : 2.35, -1.72, g);
  }
  hull(2.6, 0.25, 0.3, { f: 0.08 }, dark, 0, 0.75, -3.35, g); // bumper
  if (openCab) {
    // Roof and windshield cut away: the driver sits in the open with a clear view of the road.
    box(2.5, 0.5, 1.7, body, 0, 1.4, -1.0, g); // cab floor and sills
    for (const sx of [-1, 1]) {
      hull(0.1, 0.35, 1.5, { f: 0.25 }, body, sx * 1.2, 1.8, -0.95, g); // doors
      box(0.03, 0.05, 0.2, dark, sx * 1.27, 1.78, -0.5, g); // handles
      hull(0.12, 0.28, 0.14, { f: 0.05, s: 0.02 }, dark, sx * 1.18, 1.76, -1.78, g); // stumps of the cut pillars
    }
    hull(2.3, 0.22, 0.3, { b: 0.1 }, dark, 0, 1.76, -1.68, g); // dashboard
    for (const sx of [-0.6, 0.6]) {
      box(0.75, 0.16, 0.6, V.seat(), sx, 1.72, -0.65, g);
      hull(0.75, 0.5, 0.16, { s: 0.08, f: 0.04 }, V.seat(), sx, 1.95, -0.28, g);
    }
  } else {
    box(2.5, 0.85, 1.7, body, 0, 1.62, -1.0, g);
    hull(2.5, 0.72, 1.7, { f: 0.28, s: 0.13, b: 0.04 }, body, 0, 2.4, -1.0, g);
    hull(2.36, 0.1, 1.5, { f: 0.12, b: 0.1, s: 0.12 }, body, 0, 2.81, -0.88, g); // roof pressing
    for (const sx of [-0.55, 0.55]) { const p = box(0.92, 0.5, 0.04, V.glass(), sx, 2.39, -1.73, g); p.rotation.x = 0.37; }
    for (const sx of [-1, 1]) {
      const p = box(0.04, 0.46, 0.85, V.glass(), sx * 1.2, 2.38, -0.95, g); p.rotation.z = sx * 0.18;
      box(0.03, 0.72, 0.04, dark, sx * 1.26, 1.62, -0.36, g); box(0.03, 0.72, 0.04, dark, sx * 1.26, 1.62, -1.5, g); // door seams
      box(0.05, 0.05, 0.22, dark, sx * 1.27, 1.82, -0.55, g);
    }
  }
  // Exhaust stack and air cleaner behind the cab
  cyl(0.07, 0.07, openCab ? 0.5 : 1.5, dark, 8, 1.12, openCab ? 1.95 : 2.4, 0.06, g);
  // Chassis, tank, spare parts box
  box(1.0, 0.3, 7.6, dark, 0, 0.75, 0.3, g);
  for (const z of [-2.4, 1.4, 3.1]) box(2.1, 0.16, 0.16, dark, 0, 0.55, z, g); // axles
  cyl(0.3, 0.3, 0.9, body, 12, -1.02, 0.78, 0.35, g).rotation.x = Math.PI / 2;
  for (const z of [0.1, 0.6]) box(0.64, 0.64, 0.04, dark, -1.02, 0.78, z, g);
  box(0.5, 0.45, 0.7, body, 1.02, 0.8, 0.4, g);
  // Bed: planked floor and ribbed drop sides
  box(2.6, 0.15, 4.4, wood, 0, 1.15, 2.4, g); // floor top at ~1.22
  for (const sx of [-1, 1]) {
    for (let r = 0; r < 3; r++) box(0.07, 0.185, 4.4, wood, sx * 1.27, 1.32 + r * 0.2, 2.4, g);
    for (let i = 0; i < 6; i++) box(0.07, 0.66, 0.1, body, sx * 1.325, 1.5, 0.35 + i * 0.82, g);
    box(0.05, 0.05, 4.4, body, sx * 1.31, 1.83, 2.4, g);
    hull(0.34, 0.1, 2.9, { f: 0.3, b: 0.3 }, dark, sx * 1.2, 1.12, 2.25, g); // rear mudguards
    box(0.4, 0.42, 0.03, V.tyre(), sx * 1.15, 0.72, 3.85, g); // mud flaps
    box(0.2, 0.12, 0.05, V.tail(), sx * 1.05, 0.98, 4.64, g);
  }
  for (let r = 0; r < 3; r++) box(2.6, 0.185, 0.07, wood, 0, 1.32 + r * 0.2, 4.58, g);
  for (const x of [-0.9, 0, 0.9]) box(0.12, 0.66, 0.06, body, x, 1.5, 4.63, g);
  box(2.6, 0.9, 0.08, body, 0, 1.67, 0.22, g);
  for (let i = 0; i < 5; i++) box(0.07, 0.86, 0.05, body, -1.1 + i * 0.55, 1.67, 0.165, g);
  if (canvas) {
    // Tarpaulin stretched over five hoops, with an open, shadowed back
    const tarp = mat(0x4f573b, { rough: 0.95, surf: 'cloth' });
    box(2.62, 0.95, 4.4, tarp, 0, 2.3, 2.4, g);
    hull(2.62, 0.42, 4.4, { s: 0.42 }, tarp, 0, 2.985, 2.4, g);
    for (let i = 0; i < 5; i++) {
      const z = 0.3 + i * 1.05;
      for (const sx of [-1, 1]) {
        box(0.05, 0.98, 0.09, tarp, sx * 1.33, 2.3, z, g);
        box(0.05, 0.62, 0.09, tarp, sx * 1.13, 3.0, z, g).rotation.z = sx * 0.785;
        if (i < 4) box(0.03, 0.16, 0.03, wood, sx * 1.33, 1.8, z + 0.5, g); // lashings
      }
      box(1.8, 0.05, 0.09, tarp, 0, 3.21, z, g);
    }
    box(2.1, 1.05, 0.03, mat(0x0d0f0b), 0, 2.36, 4.61, g);
  }
}

/** Pursuit pickup: open windows show the driver; engine, tires and crew can all be shot. */
export function makeTechnical(color = 0x6b6650) {
  const g = new THREE.Group();
  g.add(proto(`tech${color}`, (t) => technicalBody(t, color)));
  // Tires stick out past the body so they can be shot from the front
  const wheels = [];
  for (const [x, z] of TECH_WHEELS) {
    const w = wheel(0.5, 0.36, 12, 0x8d9399);
    w.position.set(x, 0.5, z);
    g.add(w);
    wheels.push(w);
  }
  g.userData.wheels = wheels;
  const mg = makeGun('pkm');
  mg.position.set(0, 2.36, 1.2);
  g.add(mg);
  g.userData.mg = mg;
  return g;
}
function technicalBody(g, color) {
  const body = mat(color, { rough: 0.6, metal: 0.2, edge: 0.4, surf: 'metal' });
  const dark = V.dark();
  const steel = mat(0x8d9399, { rough: 0.4, metal: 0.6, edge: 0.6, surf: 'metal' });
  box(1.9, 0.6, 4.7, body, 0, 0.8, 0, g);
  hull(1.98, 0.14, 4.8, { s: 0.06, f: 0.06, b: 0.03 }, body, 0, 1.14, 0, g); // shoulder line
  for (const [x, z] of TECH_WHEELS) { // boxed arches
    const sx = Math.sign(x);
    hull(0.3, 0.16, 1.34, { f: 0.28, b: 0.28, l: sx < 0 ? 0.1 : 0, r: sx > 0 ? 0.1 : 0 }, body, sx * 1.07, 1.08, z, g);
  }
  // Open cab: cowl, raked pillars and roof
  hull(1.9, 0.16, 1.6, { f: 0.1 }, body, 0, 1.24, -0.3, g);
  for (const sx of [-1, 1]) {
    const a = box(0.09, 0.94, 0.09, body, sx * 0.88, 1.7, -0.98, g); a.rotation.x = 0.16;
    box(0.09, 0.9, 0.09, body, sx * 0.9, 1.7, 0.46, g);
    box(0.03, 0.05, 0.2, dark, sx * 0.99, 1.05, 0.1, g); // handles
    box(0.02, 0.62, 0.03, dark, sx * 0.965, 0.85, -0.78, g); box(0.02, 0.62, 0.03, dark, sx * 0.965, 0.85, 0.4, g);
    box(0.2, 0.18, 0.05, dark, sx * 1.1, 1.42, -0.98, g); // mirrors
    box(0.14, 0.09, 2.0, dark, sx * 1.02, 0.52, 0, g); // running boards
    // Bed sides with welded armour plates, no two alike
    box(0.06, 0.4, 2.0, body, sx * 0.97, 1.4, 1.4, g);
    hull(0.05, 0.42, 0.85, { f: 0.12, b: sx > 0 ? 0.25 : 0.04 }, steel, sx * 1.02, 1.42, sx > 0 ? 1.0 : 1.75, g);
    box(0.22, 0.12, 0.05, V.tail(), sx * 0.8, 0.95, 2.4, g);
  }
  hull(1.9, 0.08, 1.65, { f: 0.08, b: 0.05, s: 0.06 }, body, 0, 2.18, -0.3, g);
  for (const x of [-0.6, -0.2, 0.2, 0.6]) { box(0.18, 0.13, 0.12, dark, x, 2.29, -0.95, g); box(0.13, 0.09, 0.02, V.lamp(), x, 2.29, -1.02, g); } // roof lights
  box(1.9, 0.5, 0.06, body, 0, 1.5, 0.5, g);
  // Exposed engine block with a red rocker cover, plus grille
  box(1.1, 0.26, 1.0, steel, 0, 1.31, -1.75, g);
  hull(0.7, 0.12, 0.8, { s: 0.08, f: 0.05, b: 0.05 }, mat(0xc23a22, { rough: 0.5, edge: 0.6, surf: 'metal' }), 0, 1.49, -1.75, g);
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) box(0.16, 0.07, 0.1, dark, sx * 0.6, 1.4, -2.08 + i * 0.22, g); // exhaust ports
  cyl(0.13, 0.13, 0.12, dark, 10, 0, 1.58, -1.55, g); // air filter
  box(1.2, 0.36, 0.06, dark, 0, 0.92, -2.4, g);
  for (let i = 0; i < 6; i++) box(0.05, 0.36, 0.04, steel, -0.5 + i * 0.2, 0.92, -2.44, g);
  // Ram: a bar with uprights and a steel wedge
  hull(2.2, 0.26, 0.22, { f: 0.1 }, steel, 0, 0.62, -2.52, g);
  for (const x of [-0.75, -0.25, 0.25, 0.75]) box(0.07, 0.5, 0.07, steel, x, 0.98, -2.52, g);
  box(1.62, 0.07, 0.07, steel, 0, 1.24, -2.52, g);
  box(2.0, 0.4, 0.06, body, 0, 1.4, 2.4, g);
  box(1.8, 0.05, 1.8, dark, 0, 1.22, 1.4, g);
  hull(0.34, 0.36, 0.24, { s: 0.04 }, mat(0x55603c, { surf: 'metal' }), -0.72, 1.4, 2.15, g); // jerrycan
  box(0.42, 0.24, 0.28, mat(0x53633c, { surf: 'grain', edge: 0.5 }), 0.66, 1.34, 0.75, g);
  // MG mount
  cyl(0.05, 0.05, 1.15, dark, 8, 0, 1.75, 1.2, g);
  for (let i = 0; i < 3; i++) { const a = i * 2.094, b = box(0.05, 0.62, 0.05, dark, Math.cos(a) * 0.2, 1.46, 1.2 + Math.sin(a) * 0.2, g); b.rotation.set(-Math.sin(a) * 0.6, 0, Math.cos(a) * 0.6); }
  for (const sx of [-1, 1]) { box(0.36, 0.22, 0.05, dark, sx * 0.8, 1.0, -2.4, g); box(0.3, 0.15, 0.05, V.lamp(), sx * 0.8, 1.0, -2.43, g); }
}
export const TECH_WHEELS = [[-1.16, -1.5], [1.16, -1.5], [-1.16, 1.5], [1.16, 1.5]];

export function makeDrone() {
  const g = new THREE.Group();
  const spots = [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]];
  g.add(proto('drone', (t) => {
    const dark = mat(0x2a2c2e, { metal: 0.4, rough: 0.5 }), grey = mat(0x55595d, { metal: 0.4, rough: 0.5 });
    box(0.24, 0.05, 0.4, dark, 0, 0, 0, t); // frame plates
    hull(0.2, 0.09, 0.32, { f: 0.08, b: 0.04, s: 0.04 }, grey, 0, 0.07, 0, t);
    box(0.13, 0.08, 0.24, mat(0xb8a23a), 0, 0.14, 0.02, t); // battery, strapped on top
    box(0.14, 0.09, 0.04, dark, 0, 0.14, 0.02, t);
    for (const [x, z] of spots) {
      const arm = box(0.34, 0.03, 0.05, dark, x / 2, 0, z / 2, t);
      arm.rotation.y = -Math.atan2(z, x);
      cyl(0.045, 0.05, 0.08, grey, 8, x, 0.03, z, t);
      hull(0.04, 0.14, 0.04, { s: 0.01 }, dark, x * 0.95, -0.08, z * 0.95, t); // feet
    }
    const tube = cyl(0.045, 0.045, 0.3, mat(0x59643c), 8, 0, -0.08, 0.04, t); tube.rotation.x = Math.PI / 2; // warhead
    const tip = cyl(0.045, 0.008, 0.14, mat(0x7a5a2a), 8, 0, -0.08, -0.18, t); tip.rotation.x = Math.PI / 2;
    for (const x of [-0.07, 0.07]) { const a = cyl(0.006, 0.006, 0.2, dark, 5, x, 0.14, 0.24, t); a.rotation.x = 0.6; }
  }));
  const rotors = spots.map(([x, z]) => box(0.34, 0.01, 0.04, mat(0x777777), x, 0.08, z, g));
  const eye = box(0.08, 0.08, 0.08, mat(0xff3030, { emissive: 0xff2020, ei: 3 }), 0, 0.0, -0.22, g);
  eye.castShadow = false;
  g.userData.rotors = rotors;
  g.userData.eye = eye;
  return g;
}

// ---------------- Props ----------------
/** A conifer, or now and then a bare birch. Geometry is shared between copies. */
export function makeTree(scale = 1, snowy = true) {
  const k = Math.random();
  return makePlant(k < 0.62 ? 'fir' : k < 0.84 ? 'pine' : 'birch', scale, snowy);
}

export function makeFlag(colors) {
  const g = new THREE.Group();
  cyl(0.035, 0.05, 6, mat(0x777777, { metal: 0.6, surf: 'metal' }), 8, 0, 3, 0, g);
  hull(0.7, 0.28, 0.7, { f: 0.14, b: 0.14, s: 0.14 }, mat(0x8f8f88, { surf: 'block' }), 0, 0.14, 0, g);
  cyl(0.02, 0.07, 0.14, mat(0xc9a445, { metal: 0.6, rough: 0.4 }), 8, 0, 6.05, 0, g);
  const h = 0.7 / colors.length;
  const cloth = new THREE.Group();
  g.add(cloth);
  colors.forEach((c, i) => box(1.4, h, 0.02, mat(c, { emissive: c, ei: 0.15 }), 0.72, 5.6 - i * h, 0, cloth));
  g.userData.cloth = cloth;
  return g;
}

export function makeLamp(height = 5) {
  const g = new THREE.Group();
  lampPost(g, 0, 0, height, 1);
  const bulb = box(0.3, 0.12, 0.25, mat(0xfff0c0, { emissive: 0xffe0a0, ei: 2.5 }), 0.6, height - 0.08, 0, g);
  bulb.castShadow = false;
  return g;
}
/** Post with a bolted foot, a braced arm and a tin shade. The bulb hangs at 0.6 m on `side`. */
export function lampPost(g, x, z, h, side) {
  const m = mat(0x3d4143, { metal: 0.5, surf: 'metal' });
  hull(0.4, 0.22, 0.4, { f: 0.1, b: 0.1, s: 0.1 }, mat(0x8f8f88, { surf: 'block' }), x, 0.11, z, g);
  cyl(0.055, 0.085, h, m, 8, x, h / 2, z, g);
  box(0.8, 0.06, 0.06, m, x + 0.34 * side, h, z, g);
  const b = box(0.62, 0.04, 0.04, m, x + 0.22 * side, h - 0.22, z, g); b.rotation.z = side * 0.79;
  box(0.2, 0.34, 0.12, m, x, 1.35, z + 0.1, g); // junction box
  hull(0.56, 0.14, 0.48, { f: 0.13, b: 0.13, s: 0.15 }, m, x + 0.6 * side, h + 0.06, z, g);
}
