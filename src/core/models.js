// Procedural low-poly models built from primitives.
import * as THREE from 'three';
import { boxGeo, bakeGeometry } from './world.js';
import { settings } from './input.js';

const matCache = new Map();
/**
 * Cached MeshStandardMaterial. opts.edge (0..1) adds crisp, screen-space block outlines plus a
 * soft bevel highlight to box faces in the fragment shader — no extra geometry or draw calls.
 */
export function mat(color, opts = {}) {
  const key = `${color}|${opts.emissive || ''}|${opts.ei || ''}|${opts.rough || ''}|${opts.metal || ''}|${opts.transparent || ''}|${opts.edge || ''}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color, roughness: opts.rough ?? 0.85, metalness: opts.metal ?? 0.05,
      emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 1,
      transparent: !!opts.transparent, opacity: opts.opacity ?? 1,
    });
    if (opts.edge) addEdges(m, opts.edge);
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
export function mergeGroup(src, { castShadow = true, receiveShadow = true } = {}) {
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  const byMat = new Map();
  src.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    const m4 = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    (byMat.get(o.material) || byMat.set(o.material, []).get(o.material)).push([o.geometry, m4]);
  });
  const out = new THREE.Group();
  out.position.copy(src.position); out.rotation.copy(src.rotation); out.scale.copy(src.scale);
  for (const [material, list] of byMat) {
    const mesh = new THREE.Mesh(bakeGeometry(list), material);
    mesh.castShadow = castShadow; mesh.receiveShadow = receiveShadow;
    out.add(mesh);
  }
  return out;
}

export function box(w, h, d, material, x = 0, y = 0, z = 0, parent = null) {
  const m = new THREE.Mesh(boxGeo(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

const cylCache = new Map();
export function cyl(rt, rb, h, material, seg = 10, x = 0, y = 0, z = 0, parent = null) {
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
  glass: () => mat(0x88aacc, { rough: 0.1, metal: 0.3, emissive: 0x223344 }),
  red: () => mat(0xff2a2a, { emissive: 0xff0000, ei: 2 }),
};

/** Gun model pointing down -Z. Returns group with .muzzle (Object3D) and .length. */
export function makeGun(type, att = {}) {
  const g = new THREE.Group();
  const muzzle = new THREE.Object3D();
  let len = 0.7;
  if (type === 'ak74' || type === 'rpk') {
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
    if (att.optic) addOptic(g, 0.04, -0.03, 0.6);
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
  } else if (type === 'svd') {
    box(0.055, 0.08, 0.45, C.metal(), 0, 0, 0, g);
    const b = cyl(0.012, 0.012, 0.6, C.metal(), 8, 0, 0.01, -0.5, g); b.rotation.x = Math.PI / 2;
    box(0.05, 0.12, 0.3, C.wood(), 0, -0.03, 0.33, g);
    addOptic(g, 0.09, 0.0, 1.2);
    len = 0.8;
  }
  muzzle.position.set(0, type === 'rpg' ? 0 : 0.012, -len);
  g.add(muzzle);
  g.muzzle = muzzle;
  g.length = len;
  return g;
}

function addOptic(g, y, z, s = 1, r = 0.021) {
  const o = new THREE.Group();
  box(0.03, 0.03, 0.06, C.metal(), 0, -0.02, 0, o); // mount
  const tube = cyl(r, r, 0.11 * s, C.metal(), 12, 0, 0.015, 0, o); tube.rotation.x = Math.PI / 2;
  const lens = cyl(r * 0.85, r * 0.85, 0.005, C.glass(), 12, 0, 0.015, -0.056 * s, o); lens.rotation.x = Math.PI / 2;
  const dot = box(0.006, 0.006, 0.002, C.red(), 0, 0.015, 0.03 * s, o);
  dot.castShadow = false;
  o.position.set(0, y, z);
  g.add(o);
  g.optic = o;
}

// ---------------- Humanoid ----------------
export const PALETTE = {
  skinDark: [0x3b2417, 0x4a2c1a, 0x2e1c12, 0x5a3620],
  skinLight: [0xd9b49a, 0xc9a184, 0xe0bfa3, 0xb88e70],
};

// Hip height of the character (legs below, torso above).
export const HIP = 0.74;

// ---- Shared, cached geometry for the rounded "toy figure" characters.
const geoCache = new Map();
// Lighter meshes in low-quality (mobile) mode: about half the triangles per character.
const lo = () => settings.lowQuality;
const cachedGeo = (key, make) => { const k = (lo() ? 'L' : 'H') + key; return geoCache.get(k) || geoCache.set(k, make()).get(k); };
const SPH = () => cachedGeo('sph', () => (lo() ? new THREE.SphereGeometry(1, 10, 7) : new THREE.SphereGeometry(1, 14, 10)));
const SPH_LO = () => cachedGeo('sphlo', () => new THREE.SphereGeometry(1, lo() ? 6 : 8, lo() ? 4 : 6));
/** Top cap of a unit sphere, from the pole down to `theta` radians (hair, hats, helmets). */
const CAP = (theta) => cachedGeo('cap' + theta, () => new THREE.SphereGeometry(1, lo() ? 10 : 16, lo() ? 5 : 8, 0, Math.PI * 2, 0, theta));
const CAPS = (r, len, seg = 10) => cachedGeo(`capsule${r}|${len}|${seg}`, () => new THREE.CapsuleGeometry(r, len, lo() ? 2 : 4, lo() ? Math.max(5, seg - 3) : seg));
const CYL = (rt, rb, h, seg = 14, open = false, a0 = 0, al = Math.PI * 2) => cachedGeo(`cyl${rt}|${rb}|${h}|${seg}|${open}|${a0}|${al}`, () => new THREE.CylinderGeometry(rt, rb, h, lo() ? Math.max(5, seg >> 1) : seg, 1, open, a0, al));
const TOR = (r, t, arc = Math.PI * 2, seg = 16) => cachedGeo(`tor${r}|${t}|${arc}|${seg}`, () => new THREE.TorusGeometry(r, t, lo() ? 4 : 6, lo() ? Math.max(6, seg >> 1) : seg, arc));

/** Add a mesh of `geo` to `parent`, positioned/scaled/rotated. Returns the mesh. */
function part(parent, geo, material, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}
const ball = (parent, material, x, y, z, rx, ry = rx, rz = rx, lo = false) => part(parent, lo ? SPH_LO() : SPH(), material, x, y, z, rx, ry, rz);

// One vertex-coloured material for every character, with a soft rim light so the rounded
// figures pop against the snow, mud and night skies.
let charMat = null;
function characterMaterial() {
  if (charMat) return charMat;
  charMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.02 });
  charMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      {
        float rimF = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        rimF = pow(rimF, 2.6);
        outgoingLight += diffuseColor.rgb * rimF * 0.6 + vec3(rimF * 0.06);
      }
      #include <opaque_fragment>`);
  };
  return charMat;
}

const _bc = new THREE.Color();
const partCache = new Map();
/** Collapse a limb's meshes into one vertex-coloured mesh (one draw call per limb). */
function bakePart(group, key) {
  const meshes = group.children.filter((o) => o.isMesh);
  if (meshes.length === 0) return null;
  for (const m of meshes) group.remove(m);
  let geo = partCache.get(key);
  if (!geo) {
    const list = meshes.map((m) => {
      m.updateMatrix();
      const c = _bc.copy(m.material.color);
      if (m.material.emissiveIntensity && m.material.emissive.getHex()) c.multiplyScalar(1.35);
      return [m.geometry, m.matrix.clone(), c.clone()];
    });
    geo = bakeGeometry(list);
    geo.parameters = { shared: true }; // keep Game.dispose() from freeing a shared geometry
    partCache.set(key, geo);
  }
  const mesh = new THREE.Mesh(geo, characterMaterial());
  group.add(mesh);
  return mesh;
}

// Plain colour holders for baking (only .color is read).
const colCache = new Map();
const C3 = (hex) => colCache.get(hex) || colCache.set(hex, new THREE.MeshBasicMaterial({ color: hex })).get(hex);
const shade = (hex, k) => { const c = new THREE.Color(hex); c.multiplyScalar(k); return c.getHex(); };

/** Hair / hat / headgear, built around the head centre (0, 0.2, 0). */
function buildHeadgear(head, o, skinHex) {
  const hair = C3(o.hairColor ?? 0x17110d);
  const hc = (d) => C3(o.hatColor ?? d);
  const HY = 0.2;
  switch (o.hat) {
    case 'fade': case 'short': case 'braids': {
      part(head, CAP(o.hat === 'fade' ? 1.0 : 1.15), hair, 0, HY + 0.005, 0.005, 0.256, 0.252, 0.248, 0.3);
      if (o.hat === 'braids') for (let i = 0; i < 6; i++) part(head, CAPS(0.026, 0.2, 6), hair, -0.16 + i * 0.064, HY - 0.02, 0.2 + Math.sin(i * 1.3) * 0.01, 1, 1, 1, 0.35, 0, 0);
      if (o.hat === 'fade') part(head, CYL(0.19, 0.22, 0.09, 14), hair, 0, HY + 0.24, 0.02, 1, 1, 0.95); // little flat-top
      break;
    }
    case 'locs': {
      part(head, CAP(1.2), hair, 0, HY + 0.01, 0.01, 0.262, 0.258, 0.255, 0.3);
      for (let i = 0; i < 9; i++) {
        const a = -2.0 + i * 0.5; // around the back and sides
        part(head, CAPS(0.032, 0.22, 6), hair, Math.sin(a) * 0.235, HY - 0.08, Math.cos(a) * 0.22, 1, 1, 1, Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25);
      }
      break;
    }
    case 'afro': {
      part(head, CAP(1.62), hair, 0, HY + 0.07, 0.035, 0.34, 0.33, 0.33, 0.5);
      break;
    }
    case 'mohawk': {
      part(head, CAP(1.0), C3(shade(o.hairColor ?? 0x17110d, 1.5)), 0, HY, 0.005, 0.25, 0.245, 0.243, 0.3);
      for (let i = 0; i < 5; i++) part(head, CYL(0.0, 0.05, 0.16, 6), hc(0xff3a6a), 0, HY + 0.29 - Math.abs(i - 2) * 0.02, -0.14 + i * 0.07, 1, 1, 0.5, -0.4 + i * 0.2);
      break;
    }
    case 'bald': {
      ball(head, C3(shade(skinHex, 1.25)), -0.07, HY + 0.17, -0.1, 0.05, 0.03, 0.04, true); // shine
      break;
    }
    case 'beanie': {
      const c = hc(0x222222);
      part(head, CAP(1.3), c, 0, HY + 0.01, 0.005, 0.27, 0.29, 0.262, 0.15);
      part(head, TOR(0.25, 0.04, Math.PI * 2, 20), C3(shade(o.hatColor ?? 0x222222, 0.8)), 0, HY + 0.1, 0.01, 1.04, 1.0, 1.0, Math.PI / 2 + 0.15);
      ball(head, C3(o.pom ?? 0xf2efe6), 0, HY + 0.31, 0.03, 0.07, 0.07, 0.07, true); // pom-pom
      break;
    }
    case 'cap': case 'capBack': {
      const c = hc(0x333333);
      part(head, CAP(1.05), c, 0, HY + 0.01, 0, 0.262, 0.262, 0.255, 0.1);
      const back = o.hat === 'capBack';
      part(head, CYL(0.19, 0.19, 0.022, 14, false, 0, Math.PI), c, 0, HY + 0.1, back ? 0.18 : -0.18, 1, 1, 1.1, back ? -0.12 : 0.12, back ? 0 : Math.PI, 0);
      ball(head, C3(shade(o.hatColor ?? 0x333333, 0.7)), 0, HY + 0.262, 0, 0.03, 0.02, 0.03, true);
      break;
    }
    case 'peaked': { // officer's peaked cap
      const c = hc(0x3b4a3a);
      part(head, CYL(0.3, 0.24, 0.1, 18), c, 0, HY + 0.24, 0.01, 1, 1, 0.95, -0.08);
      part(head, CYL(0.25, 0.25, 0.08, 18), C3(0xb0242a), 0, HY + 0.17, 0.01, 1, 1, 0.95);
      part(head, CYL(0.17, 0.17, 0.02, 14, false, 0, Math.PI), C3(0x15140f), 0, HY + 0.13, -0.2, 1, 1, 0.9, 0.25, Math.PI, 0);
      ball(head, C3(0xe0b43a), 0, HY + 0.21, -0.245, 0.03, 0.03, 0.015, true); // badge
      break;
    }
    case 'helmet': {
      const c = hc(0x4b5340);
      part(head, CAP(1.5), c, 0, HY + 0.02, 0.01, 0.3, 0.29, 0.3, 0.05);
      part(head, TOR(0.3, 0.025, Math.PI * 2, 22), C3(shade(o.hatColor ?? 0x4b5340, 0.75)), 0, HY + 0.04, 0.01, 1, 1, 1, Math.PI / 2 + 0.05);
      if (o.goggles !== false) {
        part(head, TOR(0.27, 0.018, Math.PI * 2, 20), C3(0x1c1c1c), 0, HY + 0.17, 0.0, 1, 1, 1.02, Math.PI / 2 - 0.25);
        for (const x of [-0.08, 0.08]) part(head, CYL(0.06, 0.06, 0.04, 12), C3(0x9ad8ff), x, HY + 0.205, -0.25, 1, 1, 1, Math.PI / 2 - 0.5);
      }
      break;
    }
    case 'ushanka': {
      const c = hc(0x5a5040), fur = C3(shade(o.hatColor ?? 0x5a5040, 1.35));
      part(head, CAP(1.25), c, 0, HY + 0.03, 0.01, 0.29, 0.3, 0.28, 0.1);
      part(head, TOR(0.27, 0.06, Math.PI * 2, 18), fur, 0, HY + 0.12, 0.01, 1, 1, 0.98, Math.PI / 2 + 0.1);
      for (const x of [-1, 1]) ball(head, fur, x * 0.25, HY - 0.06, 0.03, 0.06, 0.14, 0.12, true); // ear flaps
      ball(head, C3(0xc9a43a), 0, HY + 0.15, -0.3, 0.03, 0.035, 0.015, true); // star badge
      break;
    }
    case 'ghillie': {
      const a = C3(0xdfe3e0), b = C3(0xc5ccc6);
      part(head, CAP(1.4), a, 0, HY + 0.04, 0.02, 0.32, 0.3, 0.31, 0.2);
      for (let i = 0; i < 9; i++) {
        const t = i * 0.7;
        ball(head, i % 2 ? a : b, Math.sin(t) * 0.24, HY + 0.15 + Math.cos(t * 1.7) * 0.06, Math.cos(t) * 0.22 + 0.04, 0.09, 0.07, 0.09, true);
      }
      break;
    }
    case 'balaclava': {
      // Knit mask over the whole head, cut out around the eyes.
      part(head, SPH(), hc(0x23262a), 0, HY + 0.005, 0.004, 0.252, 0.248, 0.242);
      part(head, SPH_LO(), C3(skinHex), 0, HY + 0.02, -0.2, 0.17, 0.065, 0.06);
      break;
    }
    default: break;
  }
}

/**
 * Build a rounded, cartoony 3D character: big head with 3D eyes that blink, pill-shaped torso,
 * capsule limbs, mitten hands and chunky boots, plus a hairstyle or hat and accessories that make
 * each one recognisable. Faces -Z, feet at y=0. Parts exposed for animation.
 * opts: {skin, top, pants, hat, hatColor, hairColor, band, band2, vest, hood, face:'smile'|'stern',
 *        sleeves:'short'|'long', glasses:'round'|'shades', beard:'beard'|'goatee'|'mustache',
 *        chain, earring, backpack, shoes, pom}
 */
export function makeHumanoid(opts) {
  const o = { sleeves: opts.face === 'smile' ? 'short' : 'long', ...opts };
  const root = new THREE.Group();
  const body = new THREE.Group(); // tilts when downed, bobs when walking
  root.add(body);
  const skin = C3(o.skin), top = C3(o.top), pants = C3(o.pants);
  const skinDk = C3(shade(o.skin, 0.82));
  const boots = C3(o.shoes ?? 0x1d1b19);

  // ---- legs
  const hips = new THREE.Group(); hips.position.y = HIP; body.add(hips);
  const legL = new THREE.Group(); legL.position.set(-0.13, 0, 0); hips.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.13, 0, 0); hips.add(legR);
  for (const leg of [legL, legR]) {
    part(leg, CAPS(0.115, 0.4), pants, 0, -0.31, 0);
    ball(leg, boots, 0, -0.67, -0.045, 0.135, 0.085, 0.2);
    part(leg, CYL(0.125, 0.13, 0.05, 12), C3(shade(o.shoes ?? 0x1d1b19, 2.2)), 0, -0.6, -0.01); // boot cuff
  }

  // ---- torso
  const torso = new THREE.Group(); torso.position.y = HIP; body.add(torso);
  ball(torso, pants, 0, 0.04, 0, 0.23, 0.14, 0.16);
  part(torso, CAPS(0.25, 0.26, 14), top, 0, 0.37, 0, 1.12, 1, 0.68);
  part(torso, CYL(0.272, 0.272, 0.06, 18), C3(0x2a221c), 0, 0.1, 0, 1.03, 1, 0.7); // belt
  ball(torso, C3(0xc9b25a), 0, 0.1, -0.19, 0.035, 0.03, 0.02, true); // buckle
  if (o.vest) {
    const v = C3(o.vest);
    part(torso, CAPS(0.26, 0.14, 14), v, 0, 0.42, 0, 1.12, 1, 0.74);
    for (const x of [-0.12, 0, 0.12]) part(torso, SPH_LO(), C3(shade(o.vest, 0.85)), x, 0.32, -0.19, 0.06, 0.07, 0.04); // mag pouches
  }
  if (o.hood) part(torso, TOR(0.17, 0.06, Math.PI * 2, 14), top, 0, 0.7, 0.06, 1.1, 1, 0.9, Math.PI / 2);
  if (o.backpack) {
    const bp = C3(o.backpack);
    part(torso, CAPS(0.16, 0.18, 10), bp, 0, 0.38, 0.22, 1.2, 1, 0.7);
    for (const x of [-0.14, 0.14]) part(torso, CAPS(0.025, 0.4, 5), C3(shade(o.backpack, 0.7)), x, 0.42, -0.02, 1, 1, 1, 0, 0, 0);
  }
  if (o.band) {
    // Scarf: a chunky knitted ring with a loose tail.
    const b = C3(o.band);
    part(torso, TOR(0.17, 0.065, Math.PI * 2, 16), b, 0, 0.68, -0.01, 1.1, 1, 1, Math.PI / 2 + 0.2);
    part(torso, CAPS(0.05, 0.16, 6), b, 0.1, 0.55, -0.17, 1.2, 1, 0.5, 0.15, 0, 0.2);
  }
  if (o.chain) part(torso, TOR(0.15, 0.014, Math.PI * 2, 18), C3(0xf0c23a), 0, 0.62, -0.06, 1, 1.5, 1, Math.PI / 2 + 0.6);

  // ---- head
  const headG = new THREE.Group(); headG.position.y = 0.72; torso.add(headG);
  part(headG, CYL(0.075, 0.085, 0.12, 10), skinDk, 0, 0.02, 0);
  ball(headG, skin, 0, 0.2, 0, 0.245, 0.238, 0.232);
  for (const x of [-1, 1]) ball(headG, skin, x * 0.24, 0.19, 0.01, 0.045, 0.06, 0.035, true); // ears
  ball(headG, skinDk, 0, 0.15, -0.232, 0.04, 0.034, 0.032, true); // nose
  const stern = o.face !== 'smile';
  if (stern) {
    part(headG, TOR(0.05, 0.013, Math.PI, 10), C3(0x2a120c), 0, 0.075, -0.222, 1, 0.7, 1, 0, 0, 0); // frown
    for (const x of [-1, 1]) part(headG, CAPS(0.016, 0.07, 5), C3(o.hairColor ?? 0x17110d), x * 0.085, 0.31, -0.215, 1, 1, 1, 0.2, 0, x * 1.25); // angry brows
  } else {
    part(headG, TOR(0.06, 0.016, Math.PI, 12), C3(0x2a120c), 0, 0.105, -0.222, 1, 1, 1, Math.PI, 0, 0); // grin
    ball(headG, C3(0xf4f1ea), 0, 0.085, -0.222, 0.045, 0.018, 0.012, true); // teeth
    for (const x of [-1, 1]) ball(headG, C3(0xd8665a), x * 0.135, 0.13, -0.19, 0.035, 0.022, 0.015, true); // cheeks
    for (const x of [-1, 1]) part(headG, CAPS(0.014, 0.06, 5), C3(o.hairColor ?? 0x17110d), x * 0.085, 0.32, -0.215, 1, 1, 1, 0.2, 0, Math.PI / 2 - x * 0.15);
  }
  if (o.beard === 'beard') part(headG, CAP(1.1), C3(o.hairColor ?? 0x17110d), 0, 0.17, 0.0, 0.25, 0.2, 0.245, Math.PI - 0.35);
  if (o.beard === 'goatee') ball(headG, C3(o.hairColor ?? 0x17110d), 0, 0.04, -0.2, 0.05, 0.045, 0.03, true);
  if (o.beard === 'mustache' || o.beard === 'beard') for (const x of [-1, 1]) part(headG, CAPS(0.022, 0.07, 6), C3(o.hairColor ?? 0x2a1d14), x * 0.045, 0.125, -0.232, 1, 1, 1, 0, 0, x * 1.2);
  if (o.earring) ball(headG, C3(0xf0c23a), -0.255, 0.13, 0.0, 0.016, 0.016, 0.016, true);
  buildHeadgear(headG, o, o.skin);
  if (o.glasses === 'round') {
    for (const x of [-1, 1]) part(headG, TOR(0.052, 0.009, Math.PI * 2, 14), C3(0x1b1b1b), x * 0.085, 0.215, -0.245);
    part(headG, CYL(0.007, 0.007, 0.065, 5), C3(0x1b1b1b), 0, 0.225, -0.25, 1, 1, 1, 0, 0, Math.PI / 2);
  }

  // Eyes in their own small mesh so they can blink.
  const eyes = new THREE.Group(); eyes.position.set(0, 0.215, -0.2); headG.add(eyes);
  if (o.glasses === 'shades') {
    for (const x of [-1, 1]) ball(eyes, C3(0x111418), x * 0.085, 0, -0.03, 0.075, 0.05, 0.03);
    part(eyes, CYL(0.008, 0.008, 0.1, 5), C3(0x111418), 0, 0.01, -0.045, 1, 1, 1, 0, 0, Math.PI / 2);
  } else {
    for (const x of [-1, 1]) {
      ball(eyes, C3(0xf6f3ec), x * 0.085, 0, -0.008, 0.06, stern ? 0.06 : 0.075, 0.035);
      ball(eyes, C3(0x15110f), x * 0.085 + x * -0.006, -0.005, -0.036, 0.032, 0.042, 0.016);
      ball(eyes, C3(0xffffff), x * 0.085 + 0.012, 0.016, -0.05, 0.011, 0.011, 0.006, true); // sparkle
    }
  }

  // ---- arms (shoulder ball, upper arm, forearm, mitten hand)
  const armL = new THREE.Group(); armL.position.set(-0.36, 0.62, 0); torso.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.36, 0.62, 0); torso.add(armR);
  const foreL = new THREE.Group(); foreL.position.y = -0.3; armL.add(foreL);
  const foreR = new THREE.Group(); foreR.position.y = -0.3; armR.add(foreR);
  const sleeve = o.sleeves === 'short' ? skin : top;
  for (const [arm, fore] of [[armL, foreL], [armR, foreR]]) {
    ball(arm, top, 0, -0.02, 0, 0.12, 0.12, 0.12);
    part(arm, CAPS(0.088, 0.17), o.sleeves === 'short' ? top : top, 0, -0.15, 0);
    if (o.sleeves === 'short') part(arm, CAPS(0.075, 0.1), skin, 0, -0.24, 0);
    part(fore, CAPS(0.078, 0.14), sleeve, 0, -0.1, 0);
    ball(fore, o.gloves ? C3(o.gloves) : skin, 0, -0.245, -0.01, 0.08, 0.085, 0.075);
  }
  if (o.band2) part(armL, CYL(0.1, 0.1, 0.06, 12), C3(o.band2), 0, -0.13, 0);

  // Gun pivot at chest, held forward.
  const gunPivot = new THREE.Group(); gunPivot.position.set(0.1, 0.48, -0.3); torso.add(gunPivot);

  // Bake each limb into one vertex-coloured mesh: ~10 draw calls per character.
  const lookKey = (lo() ? 'L' : 'H') + JSON.stringify(o);
  const named = { legL, legR, torso, headG, eyes, armL, armR, foreL, foreR };
  for (const [n, g] of Object.entries(named)) bakePart(g, lookKey + n);

  const parts = { root, body, hips, legL, legR, torso, headG, eyes, armL, armR, foreL, foreR, gunPivot };
  parts.seed = Math.random() * 100;
  root.userData.parts = parts;
  root.traverse((m) => { if (m.isMesh) { m.castShadow = m.parent !== eyes; m.receiveShadow = false; } });
  return root;
}

export function setHeldGun(model, type, att) {
  const p = model.userData.parts;
  if (p.gun) { p.gunPivot.remove(p.gun); p.gun = null; }
  if (!type) return;
  const g = makeGun(type, att || {});
  g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  p.gunPivot.add(g);
  p.gun = g;
}

/** Pose a humanoid. state: {move (0..1), t, aiming, aimPitch, crouch, downed, dead, deadT, reviving, surrender, roll, wave} */
export function animateHumanoid(model, s) {
  const p = model.userData.parts;
  const now = performance.now() / 1000 + p.seed;
  const ph = s.t * 9;
  const sw = Math.sin(ph) * 0.75 * s.move;
  const bob = Math.abs(Math.sin(ph)) * 0.055 * s.move;
  p.legL.rotation.set(sw, 0, 0); p.legR.rotation.set(-sw, 0, 0);
  p.body.rotation.set(0, 0, 0);
  p.body.position.set(0, bob, 0);
  const crouch = s.crouch ? 1 : 0;
  p.hips.position.y = HIP - crouch * 0.28;
  p.torso.position.y = HIP - crouch * 0.28;
  // Breathing, a little swagger from side to side, and a lean into the run.
  const breathe = Math.sin(now * 2.2) * (1 - s.move) * 0.018;
  p.torso.scale.set(1 - breathe * 0.4, 1 + breathe, 1 - breathe * 0.4);
  p.torso.rotation.set(-0.1 * s.move, sw * (s.aiming ? 0.06 : 0.16), Math.sin(ph) * 0.03 * s.move);
  p.headG.rotation.set(Math.abs(Math.sin(ph)) * 0.06 * s.move + Math.sin(now * 0.7) * 0.03 * (1 - s.move), -p.torso.rotation.y * 0.8 + Math.sin(now * 0.43) * 0.18 * (1 - s.move), 0);
  if (crouch) { p.legL.rotation.x = -1.1 + sw * 0.3; p.legR.rotation.x = 0.2 - sw * 0.3; p.torso.rotation.x = -0.18; }
  // Blink every few seconds.
  const blink = (now % (3.1 + (p.seed % 1.7))) < 0.12;
  p.eyes.scale.set(1, blink ? 0.12 : 1, 1);
  if (p.gun || s.aiming) {
    // Two-hand rifle hold.
    p.armR.rotation.set(-1.25 + (s.aimPitch || 0) * 0.8, 0, 0.1);
    p.foreR.rotation.set(-0.35, 0, 0);
    p.armL.rotation.set(-1.4 + (s.aimPitch || 0) * 0.8, 0, -0.55);
    p.foreL.rotation.set(-0.2, 0, 0);
    p.gunPivot.rotation.x = s.aimPitch || 0;
  } else {
    p.armL.rotation.set(-sw * 0.9, 0, -0.12 - Math.sin(now * 2.2) * 0.03); p.armR.rotation.set(sw * 0.9, 0, 0.12 + Math.sin(now * 2.2) * 0.03);
    p.foreL.rotation.set(-0.35 - s.move * 0.5, 0, 0); p.foreR.rotation.set(-0.35 - s.move * 0.5, 0, 0);
  }
  if (s.wave) {
    p.armR.rotation.set(-2.6, 0, 0.35 + Math.sin(now * 9) * 0.35);
    p.foreR.rotation.set(-0.3, 0, 0);
  }
  if (s.surrender) {
    p.armL.rotation.set(-2.9, 0, -0.25); p.armR.rotation.set(-2.9, 0, 0.25);
    p.foreL.rotation.set(-0.2, 0, 0); p.foreR.rotation.set(-0.2, 0, 0);
  }
  if (s.reviving) {
    p.hips.position.y = 0.4; p.torso.position.y = 0.4; p.torso.rotation.x = -0.6;
    p.legL.rotation.x = -1.6; p.legR.rotation.x = -0.4;
  }
  if (s.roll) {
    // Tuck and tumble forward.
    p.body.position.y = 0.5;
    p.body.rotation.x = -s.roll * Math.PI * 2;
    p.legL.rotation.x = -1.6; p.legR.rotation.x = -1.4;
    p.armL.rotation.set(-1.2, 0, -0.3); p.armR.rotation.set(-1.2, 0, 0.3);
  }
  if (s.downed || s.dead) {
    const k = s.dead ? Math.min(1, (s.deadT || 0) * 3) : 1;
    p.body.rotation.x = (s.dead ? -1 : 1) * Math.PI / 2 * k * 0.97;
    p.body.position.y = 0.2 * k;
    p.body.position.z = (s.dead ? 0.1 : -0.1) * k;
    p.legL.rotation.x = 0.1; p.legR.rotation.x = -0.15;
    p.torso.rotation.set(0, 0, 0);
    if (s.dead) p.eyes.scale.set(1, 0.12, 1);
    if (s.downed) {
      p.armL.rotation.set(-0.4 + Math.sin(s.t * 3) * 0.3, 0, -0.4);
      p.armR.rotation.set(-1.0, 0, 0.3);
    }
  }
}

// ---------------- Vehicles ----------------
export function makeTruck(color = 0x4e5a3a, canvas = false) {
  const g = new THREE.Group();
  const body = mat(color, { rough: 0.7 });
  const dark = mat(0x1c1c1c);
  // Cab (front at -Z)
  box(2.4, 1.1, 2.0, body, 0, 1.15, -2.3, g); // hood/engine
  box(2.5, 1.5, 1.7, body, 0, 1.95, -1.0, g); // cab
  box(2.3, 0.6, 0.05, mat(0x8fb3c9, { rough: 0.1, metal: 0.4, emissive: 0x1a2a33 }), 0, 2.25, -1.86, g); // windshield
  box(2.6, 0.25, 0.3, dark, 0, 0.75, -3.35, g); // bumper
  const lightM = mat(0xfff3c0, { emissive: 0xfff0b0, ei: 1.5 });
  box(0.3, 0.2, 0.06, lightM, -0.9, 1.35, -3.32, g);
  box(0.3, 0.2, 0.06, lightM, 0.9, 1.35, -3.32, g);
  // Chassis + bed
  box(2.2, 0.35, 7.6, dark, 0, 0.75, 0.3, g);
  box(2.6, 0.15, 4.4, mat(0x5b4a35), 0, 1.15, 2.4, g); // bed floor top at ~1.22
  box(0.08, 0.6, 4.4, body, -1.28, 1.52, 2.4, g);
  box(0.08, 0.6, 4.4, body, 1.28, 1.52, 2.4, g);
  box(2.6, 0.6, 0.08, body, 0, 1.52, 4.58, g);
  box(2.6, 0.9, 0.08, body, 0, 1.67, 0.22, g);
  if (canvas) {
    box(2.7, 1.6, 4.4, mat(0x4a5236, { rough: 0.95 }), 0, 2.6, 2.4, g);
  }
  // Wheels
  const wheels = [];
  const wm = mat(0x151515, { rough: 0.9 });
  for (const [x, z] of [[-1.2, -2.4], [1.2, -2.4], [-1.2, 1.4], [1.2, 1.4], [-1.2, 3.1], [1.2, 3.1]]) {
    const w = cyl(0.55, 0.55, 0.4, wm, 14, x, 0.55, z, g);
    w.rotation.z = Math.PI / 2;
    wheels.push(w);
  }
  g.userData.wheels = wheels;
  return g;
}

export function makeTechnical(color = 0x6b6650) {
  const g = new THREE.Group();
  const body = mat(color, { rough: 0.6, metal: 0.2 });
  const dark = mat(0x1a1a1a);
  box(2.0, 0.7, 4.8, body, 0, 0.85, 0, g);
  box(1.9, 0.75, 1.6, body, 0, 1.55, -0.3, g);
  box(1.8, 0.5, 0.05, mat(0x8fb3c9, { rough: 0.1, emissive: 0x1a2a33 }), 0, 1.6, -1.12, g);
  box(0.06, 0.4, 2.0, body, -0.97, 1.4, 1.4, g);
  box(0.06, 0.4, 2.0, body, 0.97, 1.4, 1.4, g);
  box(2.0, 0.4, 0.06, body, 0, 1.4, 2.4, g);
  // MG mount
  cyl(0.05, 0.05, 0.9, dark, 8, 0, 1.6, 1.2, g);
  const lightM = mat(0xfff3c0, { emissive: 0xfff0b0, ei: 1.5 });
  box(0.3, 0.15, 0.05, lightM, -0.7, 1.0, -2.42, g);
  box(0.3, 0.15, 0.05, lightM, 0.7, 1.0, -2.42, g);
  const wm = mat(0x151515, { rough: 0.9 });
  for (const [x, z] of [[-0.95, -1.5], [0.95, -1.5], [-0.95, 1.5], [0.95, 1.5]]) {
    const w = cyl(0.42, 0.42, 0.3, wm, 12, x, 0.42, z, g); w.rotation.z = Math.PI / 2;
  }
  const mg = makeGun('pkm');
  mg.position.set(0, 2.1, 1.2);
  g.add(mg);
  g.userData.mg = mg;
  return g;
}

export function makeDrone() {
  const g = new THREE.Group();
  const dark = mat(0x2a2c2e, { metal: 0.4, rough: 0.5 });
  box(0.35, 0.12, 0.35, dark, 0, 0, 0, g);
  const rotors = [];
  for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) {
    const arm = box(0.32, 0.03, 0.04, dark, x / 2, 0, z / 2, g);
    arm.rotation.y = Math.atan2(z, x);
    const r = box(0.34, 0.01, 0.04, mat(0x777777), x, 0.06, z, g);
    rotors.push(r);
  }
  const eye = box(0.08, 0.08, 0.08, mat(0xff3030, { emissive: 0xff2020, ei: 3 }), 0, -0.08, -0.15, g);
  eye.castShadow = false;
  g.userData.rotors = rotors;
  g.userData.eye = eye;
  return g;
}

// ---------------- Props ----------------
const treeCache = {};
/** Low-poly fir. Geometry is merged once per variant and shared; scale is applied on the group. */
export function makeTree(scale = 1, snowy = true) {
  const k = snowy ? 'snow' : 'green';
  if (!treeCache[k]) {
    const src = new THREE.Group();
    cyl(0.15, 0.22, 2, mat(0x3d2b1f), 6, 0, 1, 0, src);
    const leaf = mat(snowy ? 0x2f4a38 : 0x2f5a2c, { rough: 0.95 });
    const snow = mat(0xe8eef2, { rough: 0.9 });
    for (let i = 0; i < 3; i++) {
      const h = 2.2 - i * 0.4, r = 1.6 - i * 0.4;
      const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), leaf);
      c.position.y = 1.8 + i * 1.1; src.add(c);
      if (snowy) {
        const s = new THREE.Mesh(new THREE.ConeGeometry(r * 0.6, h * 0.35, 7), snow);
        s.position.y = 1.8 + i * 1.1 + h * 0.33; src.add(s);
      }
    }
    treeCache[k] = mergeGroup(src).children.map((m) => [m.geometry, m.material]);
  }
  const g = new THREE.Group();
  for (const [geo, m] of treeCache[k]) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = m.color.getHex() !== 0xe8eef2; mesh.receiveShadow = false;
    g.add(mesh);
  }
  g.scale.setScalar(scale);
  return g;
}

export function makeFlag(colors) {
  const g = new THREE.Group();
  cyl(0.04, 0.04, 6, mat(0x777777, { metal: 0.6 }), 6, 0, 3, 0, g);
  const h = 0.7 / colors.length;
  const cloth = new THREE.Group();
  g.add(cloth);
  colors.forEach((c, i) => box(1.4, h, 0.02, mat(c, { emissive: c, ei: 0.15 }), 0.72, 5.6 - i * h, 0, cloth));
  g.userData.cloth = cloth;
  return g;
}

export function makeLamp(height = 5) {
  const g = new THREE.Group();
  cyl(0.06, 0.08, height, mat(0x333333, { metal: 0.5 }), 6, 0, height / 2, 0, g);
  box(0.7, 0.06, 0.06, mat(0x333333), 0.3, height, 0, g);
  const bulb = box(0.3, 0.12, 0.25, mat(0xfff0c0, { emissive: 0xffe0a0, ei: 2.5 }), 0.6, height - 0.08, 0, g);
  bulb.castShadow = false;
  return g;
}
