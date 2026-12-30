// Procedural low-poly models built from primitives.
import * as THREE from 'three';
import { boxGeo, bakeGeometry } from './world.js';
import { setHeldGunMesh } from './humanoid.js';
import { makePlant } from './nature.js';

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
};

/** Gun model pointing down -Z. Returns group with .muzzle (Object3D) and .length. */
export function makeGun(type, att = {}) {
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
export function makeTruck(color = 0x4e5a3a, canvas = false, openCab = false) {
  const g = new THREE.Group();
  const body = mat(color, { rough: 0.7 });
  const dark = mat(0x1c1c1c);
  // Cab (front at -Z)
  box(2.4, 1.1, 2.0, body, 0, 1.15, -2.3, g); // hood/engine
  if (openCab) {
    // Roof and windshield cut away: the driver sits in the open with a clear view of the road.
    box(2.5, 0.5, 1.7, body, 0, 1.4, -1.0, g); // cab floor and sills
    box(0.1, 0.35, 1.5, body, -1.2, 1.8, -0.95, g); // doors
    box(0.1, 0.35, 1.5, body, 1.2, 1.8, -0.95, g);
    box(2.3, 0.22, 0.3, dark, 0, 1.76, -1.68, g); // dashboard
    for (const sx of [-0.6, 0.6]) {
      box(0.75, 0.16, 0.6, mat(0x3a2f26), sx, 1.72, -0.65, g); // seats
      box(0.75, 0.5, 0.14, mat(0x3a2f26), sx, 1.95, -0.28, g);
    }
    const wheel = new THREE.Group();
    wheel.position.set(-0.6, 1.98, -1.42);
    wheel.rotation.x = -1.0;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.025, 8, 24), dark);
    wheel.add(ring);
    box(0.4, 0.035, 0.02, dark, 0, 0, 0, wheel);
    box(0.035, 0.2, 0.02, dark, 0, -0.1, 0, wheel);
    g.add(wheel);
    g.userData.steering = wheel;
  } else {
    box(2.5, 1.5, 1.7, body, 0, 1.95, -1.0, g); // cab
    box(2.3, 0.6, 0.05, mat(0x8fb3c9, { rough: 0.1, metal: 0.4, emissive: 0x1a2a33 }), 0, 2.25, -1.86, g); // windshield
  }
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

/** Pursuit pickup: open windows show the driver; engine, tires and crew can all be shot. */
export function makeTechnical(color = 0x6b6650) {
  const g = new THREE.Group();
  const body = mat(color, { rough: 0.6, metal: 0.2 });
  const dark = mat(0x1a1a1a);
  const steel = mat(0x8d9399, { rough: 0.4, metal: 0.6, edge: 0.6 });
  box(2.0, 0.7, 4.8, body, 0, 0.85, 0, g);
  // Open cab: cowl, pillars and roof
  box(1.9, 0.16, 1.6, body, 0, 1.24, -0.3, g);
  for (const [x, z] of [[-0.9, -1.05], [0.9, -1.05], [-0.9, 0.46], [0.9, 0.46]]) box(0.09, 0.9, 0.09, body, x, 1.7, z, g);
  box(1.9, 0.08, 1.65, body, 0, 2.18, -0.3, g);
  box(1.9, 0.5, 0.06, body, 0, 1.5, 0.5, g);
  // Exposed engine block with a red rocker cover, plus grille
  box(1.1, 0.26, 1.0, steel, 0, 1.31, -1.75, g);
  box(0.7, 0.12, 0.8, mat(0xc23a22, { rough: 0.5, edge: 0.6 }), 0, 1.49, -1.75, g);
  box(1.2, 0.36, 0.06, dark, 0, 0.92, -2.43, g);
  // Ram bar
  box(2.2, 0.22, 0.2, steel, 0, 0.62, -2.52, g);
  box(0.06, 0.4, 2.0, body, -0.97, 1.4, 1.4, g);
  box(0.06, 0.4, 2.0, body, 0.97, 1.4, 1.4, g);
  box(2.0, 0.4, 0.06, body, 0, 1.4, 2.4, g);
  // MG mount
  cyl(0.05, 0.05, 1.15, dark, 8, 0, 1.75, 1.2, g);
  const lightM = mat(0xfff3c0, { emissive: 0xfff0b0, ei: 1.5 });
  box(0.3, 0.15, 0.05, lightM, -0.8, 1.0, -2.42, g);
  box(0.3, 0.15, 0.05, lightM, 0.8, 1.0, -2.42, g);
  // Tires stick out past the body so they can be shot from the front
  const wm = mat(0x151515, { rough: 0.9 });
  const wheels = [];
  for (const [x, z] of TECH_WHEELS) {
    const w = cyl(0.5, 0.5, 0.36, wm, 12, x, 0.5, z, g); w.rotation.z = Math.PI / 2;
    const hub = cyl(0.22, 0.22, 0.38, steel, 8, 0, 0, 0, w);
    hub.castShadow = false;
    wheels.push(w);
  }
  g.userData.wheels = wheels;
  const mg = makeGun('pkm');
  mg.position.set(0, 2.36, 1.2);
  g.add(mg);
  g.userData.mg = mg;
  return g;
}
export const TECH_WHEELS = [[-1.16, -1.5], [1.16, -1.5], [-1.16, 1.5], [1.16, 1.5]];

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
/** A conifer, or now and then a bare birch. Geometry is shared between copies. */
export function makeTree(scale = 1, snowy = true) {
  const k = Math.random();
  return makePlant(k < 0.62 ? 'fir' : k < 0.84 ? 'pine' : 'birch', scale, snowy);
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
