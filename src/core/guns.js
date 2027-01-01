// Firearms and hand tools, drawn from side profiles of the real things: stamped receivers, ribbed dust
// covers, curved magazines, slotted brakes and working iron sights. Everything points down -Z with the
// bore 12 mm above the origin. Two levels of detail: 'near' for the gun in your own hands and ones on
// the ground, 'far' for soldiers, who carry the same outline without the small parts.
import * as THREE from 'three';
import { mat, box } from './models.js';
import { noiseTexture } from './surface.js';
import { settings } from './input.js';

let near = true; // level of detail of the gun being built
const seg = (n) => (near ? (settings.lowQuality ? Math.max(6, Math.round(n * 0.6)) : n) : Math.max(5, Math.round(n * 0.4)));

// ------------------------------------------------------------------ finishes
// Blued steel, oiled wood and bakelite, worked out from the gun's own coordinates so nothing swims as it
// moves. The brightness follows the reflected sky, which is what makes steel read as steel.
const LOOK = {
  steel: `float g = texture2D(uGn, gq / 0.05).g, s = texture2D(uGn, vec2(gq.x / 0.5, gq.y / 0.022)).g, w = texture2D(uGn, gq / 0.31 + 0.3).r;
    c *= 0.86 + 0.22 * g;
    c = mix(c, c * 1.9 + 0.02, smoothstep(0.9, 0.99, s) * 0.55); // handling scratches
    c = mix(c, c * vec3(1.18, 1.0, 0.86), smoothstep(0.6, 0.95, w) * 0.5);
    c *= 0.62 + 1.5 * sky * sky;`,
  wood: `float f = texture2D(uGn, vec2(gq.x / 0.9, gq.y / 0.05)).g, b = texture2D(uGn, vec2(gq.x / 0.55 + 0.2, gq.y / 0.11)).b, n = texture2D(uGn, gq / 0.24).r;
    c *= 0.62 + 0.5 * f + 0.34 * b;
    c = mix(c, c * vec3(0.42, 0.34, 0.3), smoothstep(0.82, 0.97, n) * 0.6); // dents full of dirt
    c *= 0.85 + 0.55 * sky * sky;`,
  poly: `float g = texture2D(uGn, gq / 0.035).g, n = texture2D(uGn, gq / 0.2).b;
    c *= 0.84 + 0.2 * g + 0.14 * n;
    c *= 0.8 + 0.7 * sky * sky;`,
};
const made = new Map();
function finish(color, kind, rough, metal) {
  if (settings.lowQuality) return mat(color, { rough, metal: metal * 0.5 }); // phones share one painted material
  const key = `${color}|${kind}`;
  let m = made.get(key);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  m.onBeforeCompile = (s) => {
    s.uniforms.uGn = { value: noiseTexture() };
    s.vertexShader = 'varying vec3 vGp; varying vec3 vGn;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGp = position; vGn = normal;');
    s.fragmentShader = 'varying vec3 vGp; varying vec3 vGn; uniform sampler2D uGn;\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec3 a = abs(vGn);
    vec2 gq = a.z > max(a.x, a.y) ? vGp.xy : a.y > a.x ? vGp.zx : vGp.zy;
    vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, c = diffuseColor.rgb;
    float sky = smoothstep(-0.55, 0.95, dot(reflect(-normalize(vViewPosition), normal), up));
    ${LOOK[kind]}
    diffuseColor.rgb = c;
  }`);
  };
  m.customProgramCacheKey = () => `gun|${kind}`;
  made.set(key, m);
  return m;
}
const F = {
  steel: () => finish(0x666b72, 'steel', 0.4, 0.3),
  dark: () => finish(0x474b51, 'steel', 0.45, 0.28),
  bright: () => finish(0xa4a8ac, 'steel', 0.3, 0.45),
  wood: () => finish(0x83512f, 'wood', 0.5, 0),
  woodDark: () => finish(0x5f3a22, 'wood', 0.55, 0),
  bake: () => finish(0x84452a, 'poly', 0.38, 0),
  grip: () => finish(0x55331f, 'poly', 0.5, 0),
  poly: () => finish(0x36393c, 'poly', 0.6, 0),
  olive: () => finish(0x566038, 'poly', 0.65, 0),
  oliveDark: () => finish(0x3f4728, 'poly', 0.65, 0),
  hole: () => finish(0x0b0b0c, 'poly', 0.9, 0),
};

// ------------------------------------------------------------------ shapes
const add = (g, geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
function extrude(pts, depth, bevel) {
  const s = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
  const b = near ? bevel : 0;
  const geo = new THREE.ExtrudeGeometry(s, { depth: depth - b * 2, steps: 1, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: b > 0.006 && !settings.lowQuality ? 2 : 1 });
  geo.translate(0, 0, b - depth / 2);
  return geo;
}
/** Side profile: points are [z, y], w is the width across the gun. */
const side = (g, pts, w, m, bevel = 0.003, x = 0) => add(g, extrude(pts, w, bevel).rotateY(-Math.PI / 2).translate(x, 0, 0), m);
/** Cross-section: points are [x, y], running from z0 to z1. */
const run = (g, pts, z0, z1, m, bevel = 0.002) => add(g, extrude(pts, Math.abs(z1 - z0), bevel).translate(0, 0, (z0 + z1) / 2), m);
/** Tube along the bore from z0 to z1, radius r0 to r1. */
function tube(g, r0, r1, z0, z1, y, m, n = 14, x = 0) {
  const geo = new THREE.CylinderGeometry(r1, r0, Math.abs(z1 - z0), seg(n), 1);
  geo.rotateX(-Math.PI / 2); // top of the cylinder now faces -Z
  return add(g, geo.translate(x, y, (z0 + z1) / 2), m);
}
/** Pin across the gun. */
const pin = (g, r, x0, x1, y, z, m, n = 8) => add(g, new THREE.CylinderGeometry(r, r, Math.abs(x1 - x0), seg(n), 1).rotateZ(Math.PI / 2).translate((x0 + x1) / 2, y, z), m);
/** Solid of revolution along the bore: [[radius, z], …]. */
const lathe = (g, pts, y, m, n = 16) => add(g, new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, -z)), seg(n)).rotateX(-Math.PI / 2).translate(0, y, 0), m);
/** Arch: flat bottom at y0, rounded top at y1, w wide. */
const arch = (w, y0, y1, n = 7) => [[w / 2, y0], ...Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI; return [Math.cos(a) * w / 2, y1 - (w / 2) * 0.62 + Math.sin(a) * (w / 2) * 0.62]; }), [-w / 2, y0]];

/** An arch run along the gun, shaded smooth over the top. */
function cover(g, w, y0, y1, z0, z1, m, bevel) {
  const o = run(g, arch(w, y0, y1, near && !settings.lowQuality ? 14 : 6), z0, z1, m, bevel);
  const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, cy = y1 - w * 0.31, v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    if (P.getY(i) < cy + 0.0005 || Math.abs(N.getZ(i)) > 0.4 || N.getY(i) < -0.5) continue;
    v.set(P.getX(i) * 0.38, P.getY(i) - cy, 0).normalize(); N.setXYZ(i, v.x, v.y, v.z);
  }
  return o;
}

/** Curved box magazine. Top centre at (z, y); depth fore and aft, len down the curve, bend in radians. */
function magazine(g, z, y, depth, len, bend, w, m, tilt = 0.08) {
  const n = near ? 8 : 4, front = [], back = [], mid = [];
  let cz = z, cy = y;
  for (let i = 0; i <= n; i++) {
    const a = tilt + bend * (i / n), dz = -Math.sin(a), dy = -Math.cos(a); // down and forward
    front.push([cz + dy * depth / 2, cy - dz * depth / 2]); back.push([cz - dy * depth / 2, cy + dz * depth / 2]); mid.push([cz, cy, a]);
    cz += dz * len / n; cy += dy * len / n;
  }
  side(g, [...front, ...back.reverse()], w, m, 0.004);
  if (near) { // stiffening ribs down each flank, and a floor plate
    for (const o of [-0.2, 0.12]) {
      const strip = (k) => mid.slice(1).map(([a, b, t]) => [a + Math.cos(t) * depth * (o + k), b - Math.sin(t) * depth * (o + k)]);
      side(g, [...strip(-0.045), ...strip(0.045).reverse()], w + 0.005, m, 0.0015);
    }
    const [ez, ey, ea] = mid[n];
    const p = box(w + 0.004, 0.008, depth + 0.006, F.dark(), 0, ey, ez, g); p.rotation.x = ea;
  }
}

function triggerGroup(g, z, y, m = F.steel()) {
  // Guard as a bent strap, then the trigger itself.
  side(g, [[z - 0.045, y], [z - 0.041, y], [z - 0.037, y - 0.036], [z + 0.03, y - 0.04], [z + 0.042, y - 0.03], [z + 0.045, y - 0.033], [z + 0.032, y - 0.044], [z - 0.04, y - 0.04]], 0.014, m, 0);
  if (near) side(g, [[z - 0.004, y], [z + 0.006, y], [z + 0.003, y - 0.014], [z - 0.006, y - 0.029], [z - 0.01, y - 0.028], [z - 0.004, y - 0.014]], 0.007, F.bright(), 0.001);
}
function pistolGrip(g, z, y, m, h = 0.11, w = 0.034) {
  side(g, [[z - 0.02, y], [z + 0.03, y], [z + 0.034, y - 0.02], [z + 0.068, y - h], [z + 0.03, y - h - 0.012], [z + 0.004, y - h * 0.45], [z - 0.008, y - 0.03]], w, m, 0.008);
  if (near && !settings.lowQuality) for (let i = 0; i < 6; i++) { const k = 0.3 + i * 0.1; for (const s of [-1, 1]) box(0.002, 0.003, 0.026, F.hole(), s * w / 2, y - h * k, z + 0.012 + k * 0.034, g).rotation.x = 0.35; } // grip lines
}
/** Post between two protective ears, tip at y = top. */
function frontSight(g, z, top, base = 0.012) {
  const m = F.dark();
  side(g, [[z - 0.018, base - 0.014], [z + 0.018, base - 0.014], [z + 0.016, base + 0.018], [z + 0.007, top - 0.028], [z - 0.009, top - 0.028], [z - 0.016, base + 0.018]], 0.02, m, 0.002);
  if (!near) { box(0.008, 0.034, 0.012, m, 0, top - 0.014, z, g); return; }
  for (const s of [-1, 1]) side(g, [[z - 0.009, top - 0.032], [z + 0.007, top - 0.032], [z + 0.006, top - 0.004], [z + 0.002, top + 0.006], [z - 0.005, top + 0.006], [z - 0.009, top - 0.004]], 0.0035, m, 0.0008, s * 0.0135);
  add(g, new THREE.CylinderGeometry(0.0017, 0.0024, 0.034, 6).translate(0, top - 0.017, z), m);
}
/** Tangent leaf with a square notch; the sight line is y = top. */
function rearSight(g, z0, z1, y, top) {
  const m = F.dark();
  side(g, [[z0, y], [z1, y], [z1, y + 0.014], [z0 + 0.02, y + 0.01], [z0, y + 0.004]], 0.036, m, 0.002);
  if (!near) { box(0.02, 0.012, 0.012, m, 0, top - 0.005, z1 - 0.004, g); return; }
  side(g, [[z0 + 0.012, y + 0.01], [z1 - 0.002, top - 0.009], [z1, top - 0.004], [z0 + 0.012, y + 0.014]], 0.018, m, 0.001);
  for (const s of [-1, 1]) box(0.0085, 0.009, 0.005, m, s * 0.0068, top - 0.002, z1 - 0.003, g);
  box(0.024, 0.006, 0.005, m, 0, top - 0.0085, z1 - 0.003, g);
  pin(g, 0.004, -0.016, 0.016, y + 0.012, z0 + 0.045, m);
}
function suppressor(g, z, r = 0.022, len = 0.2, y = 0.012) {
  tube(g, r * 0.7, r, z + 0.012, z, y, F.dark(), 18); tube(g, r, r, z, z - len, y, F.dark(), 20); tube(g, r, r * 0.8, z - len, z - len - 0.006, y, F.steel(), 20);
  tube(g, r * 0.35, r * 0.35, z - len - 0.005, z - len - 0.008, y, F.hole(), 10);
  if (near) for (const k of [0.12, 0.16, 0.2, 0.86]) tube(g, r * 1.05, r * 1.05, z - len * k, z - len * k - 0.004, y, F.steel(), 20);
}

// Red dot sight: a hollow tube you can look down and a faintly tinted, see-through lens.
const tubeMat = new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide });
const lensMat = new THREE.MeshBasicMaterial({ color: 0xff8a7a, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
// The red aiming dot itself is drawn by the HUD (.reticle), so it always marks the true point of aim.
function addOptic(g, y, z, s = 1, r = 0.034) {
  const o = new THREE.Group();
  box(0.03, 0.03, 0.06, F.dark(), 0, -r, 0, o); // mount, ends at the bottom of the tube
  const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.11 * s, 24, 1, true), tubeMat);
  t.rotation.x = Math.PI / 2; t.position.y = 0.015; t.castShadow = true;
  const lens = new THREE.Mesh(new THREE.CircleGeometry(r, 24), lensMat);
  lens.position.set(0, 0.015, -0.05 * s);
  o.add(t, lens);
  if (near) {
    for (const e of [-1, 1]) { const b = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0028, 6, 24), F.dark()); b.position.set(0, 0.015, e * 0.054 * s); o.add(b); }
    pin(o, 0.009, r * 0.9, r + 0.014, 0.015, 0.005, F.steel(), 10); // brightness knob
    add(o, new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10).translate(0, 0.015 + r + 0.004, 0.005), F.steel());
  }
  o.position.set(0, y, z);
  g.add(o);
  g.optic = o;
}

// ------------------------------------------------------------------ Kalashnikov family
/** Receiver, cover, controls and trigger: shared by the AK-74, RPK and Saiga. */
function akReceiver(g, gripM) {
  const st = F.steel(), dk = F.dark();
  side(g, [[-0.2, -0.042], [-0.2, 0.03], [0.176, 0.03], [0.192, 0.018], [0.192, -0.036], [0.176, -0.042]], 0.05, st, 0.0025);
  cover(g, 0.05, 0.026, 0.064, -0.115, 0.17, dk, 0.002);
  cover(g, 0.044, 0.026, 0.058, 0.168, 0.184, st, 0.003);
  if (near) {
    for (const z of [-0.06, -0.035, 0.075, 0.1, 0.125]) cover(g, 0.053, 0.03, 0.0665, z, z + 0.008, dk, 0.0015); // pressed ribs
    side(g, [[-0.085, 0.024], [0.05, 0.024], [0.05, 0.043], [-0.085, 0.043]], 0.003, F.hole(), 0, 0.0258); // ejection port
    side(g, [[-0.08, 0.026], [0.02, 0.026], [0.02, 0.039], [-0.08, 0.039]], 0.004, F.bright(), 0.001, 0.0265); // bolt carrier
    pin(g, 0.0055, 0.026, 0.056, 0.034, -0.055, F.bright(), 10); // charging handle
    side(g, [[0.12, 0.01], [0.128, -0.004], [0.115, -0.016], [0.02, 0.0], [-0.03, 0.012], [-0.03, 0.02], [0.02, 0.014]], 0.003, dk, 0.0008, 0.0275); // selector
    side(g, [[-0.135, -0.03], [-0.07, -0.03], [-0.07, -0.014], [-0.135, -0.014]], 0.053, dk, 0.0015); // magazine-well dimple
    for (const [z, y] of [[-0.185, -0.025], [-0.185, 0.012], [-0.15, 0.018], [0.02, -0.022], [0.075, -0.012], [0.16, -0.02], [0.16, 0.01]]) pin(g, 0.004, -0.0268, 0.0268, y, z, st, 8);
  } else box(0.012, 0.012, 0.012, F.bright(), 0.034, 0.034, -0.055, g);
  side(g, [[-0.022, -0.04], [-0.012, -0.04], [-0.016, -0.075], [-0.026, -0.072]], 0.02, dk, 0.001); // magazine catch
  triggerGroup(g, 0.045, -0.04);
  pistolGrip(g, 0.1, -0.04, gripM);
}
const HANDGUARD = [[0.02, 0.012], [0.028, 0.002], [0.029, -0.02], [0.02, -0.038], [-0.02, -0.038], [-0.029, -0.02], [-0.028, 0.002], [-0.02, 0.012]];

function kalashnikov(g, type, att) {
  const rpk = type === 'rpk', bl = rpk ? 0.62 : 0.42, end = -0.22 - bl, st = F.steel(), dk = F.dark(), wood = F.wood();
  akReceiver(g, rpk ? F.woodDark() : F.bake());
  // Barrel, gas system, handguards
  tube(g, rpk ? 0.013 : 0.0115, rpk ? 0.012 : 0.0105, -0.19, end + 0.05, 0.012, st, 14);
  rearSight(g, -0.215, -0.105, 0.05, 0.083);
  side(g, [[-0.225, -0.01], [-0.11, -0.01], [-0.11, 0.052], [-0.225, 0.052]], 0.04, st, 0.003);
  run(g, HANDGUARD, -0.222, -0.405, wood, 0.005);
  run(g, HANDGUARD.map(([x, y]) => [x * 0.98, y * 0.98]), -0.405, -0.42, dk, 0.002);
  tube(g, 0.0205, 0.0195, -0.225, -0.395, 0.047, wood, 16);
  tube(g, 0.013, 0.013, -0.39, -0.47, 0.045, st, 12);
  if (near) {
    for (const s of [-1, 1]) for (const y of [-0.026, -0.014]) box(0.0025, 0.0035, 0.13, F.hole(), s * 0.0288, y, -0.31, g); // finger grooves
    for (const z of [-0.25, -0.29, -0.33, -0.37]) pin(g, 0.0035, -0.0208, 0.0208, 0.05, z, F.hole(), 8); // vents
  }
  side(g, [[-0.462, 0.0], [-0.462, 0.058], [-0.485, 0.06], [-0.512, 0.022], [-0.512, 0.0]], 0.026, dk, 0.003); // gas block
  frontSight(g, end + 0.07, 0.083);
  tube(g, 0.003, 0.003, -0.42, end + 0.035, -0.008, F.bright(), 6); // cleaning rod
  if (att.suppressor) suppressor(g, end + 0.02);
  else if (rpk) { tube(g, 0.014, 0.014, end + 0.05, end + 0.012, 0.012, dk, 12); tube(g, 0.014, 0.016, end + 0.012, end, 0.012, dk, 12); } else {
    // Two-chamber brake: solid collars with dark gaps between them
    tube(g, 0.0095, 0.0095, end + 0.05, end + 0.001, 0.012, F.hole(), 10);
    for (const [a, b, r] of [[0.052, 0.034, 0.0155], [0.026, 0.021, 0.0155], [0.011, 0, 0.0155]]) tube(g, r, r, end + a, end + b, 0.012, dk, 14);
    for (const s of [-1, 1]) box(0.022, 0.005, 0.04, dk, 0, 0.012 + s * 0.0125, end + 0.02, g);
  }
  // Stock: the RPK's is deeper, with a club foot
  if (rpk) side(g, [[0.19, 0.02], [0.19, -0.03], [0.235, -0.038], [0.27, -0.05], [0.31, -0.105], [0.35, -0.128], [0.445, -0.135], [0.445, 0.006]], 0.038, F.woodDark(), 0.009);
  else side(g, [[0.19, 0.02], [0.19, -0.03], [0.24, -0.042], [0.445, -0.118], [0.445, 0.0]], 0.038, wood, 0.009);
  side(g, rpk ? [[0.443, 0.008], [0.452, 0.006], [0.452, -0.136], [0.443, -0.137]] : [[0.443, 0.002], [0.452, 0], [0.452, -0.119], [0.443, -0.12]], 0.037, dk, 0.002);
  if (near) { side(g, [[0.36, -0.092], [0.385, -0.1], [0.385, -0.106], [0.36, -0.1]], 0.024, st, 0.001); side(g, [[0.29, -0.028], [0.39, -0.046], [0.39, -0.058], [0.29, -0.04]], 0.0395, F.hole(), 0.001); } // sling loop, lightening groove
  // Magazine or drum
  if (att.drum) {
    side(g, [[-0.115, -0.04], [-0.045, -0.04], [-0.045, -0.09], [-0.115, -0.09]], 0.034, dk, 0.002);
    tube(g, 0.078, 0.078, -0.035, -0.115, -0.145, dk, 26); tube(g, 0.07, 0.05, -0.115, -0.123, -0.145, st, 26); tube(g, 0.05, 0.07, -0.027, -0.035, -0.145, st, 26);
    if (near) for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; box(0.006, 0.026, 0.004, dk, Math.cos(a) * 0.052, -0.145 + Math.sin(a) * 0.052, -0.121, g).rotation.z = a + Math.PI / 2; }
  } else magazine(g, -0.08, -0.03, 0.066, rpk ? 0.26 : 0.205, rpk ? 0.62 : 0.5, 0.031, F.bake());
  if (type === 'ak74gl') { // GP-25 under the barrel
    tube(g, 0.027, 0.027, -0.3, -0.49, -0.072, dk, 16); tube(g, 0.03, 0.03, -0.46, -0.49, -0.072, st, 16); tube(g, 0.021, 0.021, -0.489, -0.492, -0.072, F.hole(), 14);
    side(g, [[-0.33, -0.05], [-0.25, -0.05], [-0.24, -0.07], [-0.27, -0.1], [-0.33, -0.095]], 0.036, st, 0.004); pistolGrip(g, -0.285, -0.09, F.poly(), 0.055, 0.026);
  }
  if (rpk) for (const s of [-1, 1]) { tube(g, 0.0055, 0.0045, end + 0.13, end + 0.42, -0.018, st, 7, s * 0.013); box(0.012, 0.012, 0.03, dk, s * 0.014, -0.018, end + 0.42, g); } // folded bipod
  if (att.optic) { side(g, [[-0.05, -0.02], [0.05, -0.02], [0.04, 0.06], [-0.04, 0.06]], 0.005, dk, 0.001, -0.029); addOptic(g, 0.1, -0.02); } // side rail and sight
  return att.suppressor ? 0.22 + bl + 0.19 : 0.22 + bl;
}

// ------------------------------------------------------------------ everything else
const BUILD = {
  ak74: kalashnikov.bind(null), rpk: null, ak74gl: null,

  makarov(g, type, att) {
    const st = F.steel(), dk = F.dark();
    side(g, [[-0.108, 0.0], [-0.108, 0.018], [-0.1, 0.027], [0.056, 0.027], [0.064, 0.02], [0.066, 0.0], [0.03, -0.004], [-0.1, -0.004]], 0.027, st, 0.0035); // slide
    side(g, [[-0.088, -0.003], [0.062, -0.003], [0.072, 0.006], [0.07, -0.014], [-0.03, -0.018], [-0.082, -0.014]], 0.023, dk, 0.002); // frame
    side(g, [[0.0, -0.012], [0.058, -0.008], [0.082, -0.108], [0.03, -0.114], [0.016, -0.06]], 0.024, dk, 0.003); // grip frame
    side(g, [[0.004, -0.022], [0.06, -0.022], [0.081, -0.102], [0.034, -0.108], [0.02, -0.06]], 0.034, F.grip(), 0.006); // brown wraparound panels
    side(g, [[0.026, -0.108], [0.084, -0.102], [0.085, -0.108], [0.024, -0.116]], 0.027, dk, 0.001); // magazine floor plate
    tube(g, 0.0085, 0.0085, -0.1, -0.112, 0.012, F.bright(), 14); tube(g, 0.0046, 0.0046, -0.1115, -0.1128, 0.012, F.hole(), 10);
    side(g, [[-0.05, -0.014], [-0.045, -0.014], [-0.042, -0.042], [-0.032, -0.05], [0.004, -0.05], [0.012, -0.042], [0.015, -0.045], [0.006, -0.055], [-0.034, -0.055], [-0.047, -0.044]], 0.01, st, 0.0006); // trigger guard
    if (near) {
      side(g, [[-0.018, -0.014], [-0.008, -0.014], [-0.009, -0.028], [-0.016, -0.042], [-0.02, -0.04], [-0.015, -0.028]], 0.006, F.bright(), 0.001);
      for (let i = 0; i < 8; i++) for (const s of [-1, 1]) box(0.0012, 0.017, 0.0022, F.hole(), s * 0.0136, 0.011, 0.028 + i * 0.0042, g); // slide serrations
      side(g, [[-0.04, 0.008], [0.0, 0.008], [0.0, 0.024], [-0.04, 0.024]], 0.002, F.hole(), 0, 0.0132); side(g, [[-0.036, 0.01], [-0.004, 0.01], [-0.004, 0.021], [-0.036, 0.021]], 0.0028, F.bright(), 0.0006, 0.0132); // ejection port
      side(g, [[0.03, 0.012], [0.056, 0.014], [0.058, 0.02], [0.044, 0.02]], 0.004, dk, 0.001, -0.0145); // safety
      side(g, [[0.062, 0.006], [0.07, 0.008], [0.08, 0.024], [0.074, 0.027], [0.064, 0.016]], 0.008, dk, 0.001); // hammer
      box(0.003, 0.009, 0.01, dk, 0, 0.0325, -0.092, g); // front blade, then the rear notch
      for (const s of [-1, 1]) box(0.0062, 0.0085, 0.008, dk, s * 0.0062, 0.0315, 0.048, g);
      box(0.018, 0.004, 0.008, dk, 0, 0.029, 0.048, g);
      pin(g, 0.004, -0.0175, 0.0175, -0.066, 0.044, F.bright(), 10);
    } else box(0.006, 0.008, 0.16, dk, 0, 0.03, -0.02, g);
    if (att.suppressor) suppressor(g, -0.115, 0.0165, 0.15);
    if (att.optic) addOptic(g, 0.04, -0.03, 0.6, 0.026);
    return att.suppressor ? 0.27 : 0.112;
  },

  rpg(g, type, att) {
    const st = F.steel(), dk = F.dark();
    tube(g, 0.029, 0.029, 0.42, -0.4, 0, F.olive(), 20); tube(g, 0.032, 0.032, -0.385, -0.405, 0, dk, 20); // tube and muzzle ring
    lathe(g, [[0.029, 0.42], [0.034, 0.45], [0.058, 0.56], [0.06, 0.565], [0.052, 0.565], [0.02, 0.45]], 0, dk, 20); // blast cone
    tube(g, 0.038, 0.041, 0.22, 0.02, 0, F.wood(), 20); tube(g, 0.041, 0.038, 0.02, -0.1, 0, F.wood(), 20); // heat shield
    for (const z of [0.225, 0.06, -0.105]) tube(g, 0.0425, 0.0425, z, z - 0.01, 0, st, 20);
    side(g, [[-0.17, -0.022], [0.06, -0.022], [0.05, -0.05], [0.0, -0.056], [-0.02, -0.045], [-0.16, -0.045]], 0.022, st, 0.002);
    pistolGrip(g, 0.0, -0.045, F.woodDark(), 0.09, 0.03); pistolGrip(g, -0.155, -0.04, F.woodDark(), 0.085, 0.03); triggerGroup(g, -0.035, -0.045);
    // PG-7 round: slim booster, bulging warhead, fuse
    tube(g, 0.02, 0.02, -0.4, -0.45, 0, F.oliveDark(), 14);
    lathe(g, [[0.0, -0.725], [0.006, -0.72], [0.008, -0.69], [0.012, -0.685], [0.016, -0.665], [0.03, -0.62], [0.043, -0.572], [0.045, -0.552], [0.04, -0.53], [0.025, -0.46], [0.02, -0.445]].reverse(), 0, F.olive(), 22);
    tube(g, 0.0455, 0.0455, -0.548, -0.556, 0, F.oliveDark(), 22);
    if (near) { tube(g, 0.0085, 0.006, -0.695, -0.727, 0, F.bright(), 10); for (const [z, h] of [[-0.3, 0.07], [0.1, 0.07]]) { box(0.004, h - 0.026, 0.012, dk, 0, (h + 0.026) / 2, z, g); } box(0.02, 0.005, 0.008, dk, 0, 0.058, 0.1, g); side(g, [[-0.02, 0.03], [0.04, 0.03], [0.03, 0.05], [-0.01, 0.05]], 0.008, dk, 0.001, -0.036); }
    if (att.optic) addOptic(g, 0.07, -0.05, 1, 0.045);
    return 0.6;
  },

  pkm(g) {
    const st = F.steel(), dk = F.dark();
    side(g, [[-0.25, -0.045], [-0.25, 0.03], [-0.2, 0.05], [0.08, 0.052], [0.14, 0.035], [0.25, 0.028], [0.25, -0.03], [0.14, -0.045]], 0.056, st, 0.004);
    side(g, [[-0.19, 0.045], [0.08, 0.05], [0.07, 0.066], [-0.18, 0.064]], 0.05, dk, 0.004); // feed cover
    tube(g, 0.016, 0.014, -0.25, -0.8, 0.012, st, 14); tube(g, 0.014, 0.019, -0.79, -0.85, 0.012, dk, 12);
    tube(g, 0.011, 0.011, -0.25, -0.6, -0.022, dk, 10); side(g, [[-0.58, -0.034], [-0.62, -0.034], [-0.62, 0.02], [-0.58, 0.02]], 0.026, dk, 0.002);
    frontSight(g, -0.76, 0.085);
    for (const s of [-1, 1]) { const leg = tube(g, 0.006, 0.005, 0, 0.3, 0, st, 7); leg.position.set(s * 0.02, -0.04, -0.6); leg.rotation.y = s * 0.05; } // bipod, folded back
    side(g, [[0.25, 0.026], [0.25, -0.028], [0.31, -0.05], [0.33, -0.09], [0.49, -0.11], [0.49, 0.012]], 0.036, F.woodDark(), 0.008);
    if (near) side(g, [[0.33, -0.012], [0.44, -0.022], [0.44, -0.075], [0.355, -0.068]], 0.038, F.hole(), 0.001); // skeleton cut-out
    side(g, [[0.488, 0.014], [0.496, 0.012], [0.496, -0.112], [0.488, -0.112]], 0.036, dk, 0.001);
    pistolGrip(g, 0.13, -0.04, F.grip()); triggerGroup(g, 0.085, -0.04);
    side(g, [[-0.14, -0.05], [0.04, -0.05], [0.04, -0.17], [-0.14, -0.17]], 0.085, F.olive(), 0.006, 0.02); // belt box
    if (near) { for (let i = 0; i < 7; i++) tube(g, 0.006, 0.0035, 0.0, -0.062, 0.03 - i * 0.012, F.bake(), 7, 0.036 + i * 0.003); side(g, [[-0.32, 0.03], [-0.3, 0.03], [-0.27, 0.085], [-0.29, 0.085]], 0.01, dk, 0.001); tube(g, 0.012, 0.012, -0.23, -0.33, 0.092, F.grip(), 10); box(0.03, 0.02, 0.008, dk, 0, 0.076, -0.05, g); } // belt, carrying handle
    return 0.85;
  },

  // MP-133 pump-action: smooth receiver, long barrel over a tube magazine, walnut furniture.
  // att.bare leaves off the sliding fore-end, which your own hands move as a separate piece.
  mp133(g, type, att) {
    const st = F.steel(), dk = F.dark(), end = -0.68;
    side(g, [[-0.17, -0.036], [-0.17, 0.03], [0.07, 0.033], [0.12, 0.022], [0.15, -0.004], [0.13, -0.036]], 0.042, st, 0.006);
    tube(g, 0.0155, 0.013, -0.165, end, 0.012, st, 16); tube(g, 0.0095, 0.0095, end + 0.002, end - 0.001, 0.012, F.hole(), 12);
    tube(g, 0.0135, 0.0135, -0.165, -0.57, -0.02, dk, 14); tube(g, 0.0155, 0.0145, -0.55, -0.585, -0.02, st, 14); // tube magazine and cap
    side(g, [[-0.545, -0.02], [-0.565, -0.02], [-0.565, 0.014], [-0.545, 0.014]], 0.02, dk, 0.002); // barrel clamp
    side(g, [[0.125, 0.018], [0.145, -0.03], [0.19, -0.052], [0.235, -0.052], [0.45, -0.118], [0.45, 0.0], [0.24, -0.008], [0.18, 0.004]], 0.036, F.wood(), 0.009);
    side(g, [[0.448, 0.003], [0.465, 0.0], [0.465, -0.12], [0.448, -0.121]], 0.036, F.hole(), 0.003);
    triggerGroup(g, 0.06, -0.034);
    box(0.007, 0.005, 0.47, dk, 0, 0.0295, -0.44, g); // rib along the barrel, then the bead
    box(0.006, 0.022, 0.006, F.bright(), 0, 0.043, end + 0.02, g);
    if (near) {
      side(g, [[-0.1, 0.004], [0.0, 0.004], [0.0, 0.026], [-0.1, 0.026]], 0.003, F.hole(), 0, 0.0205); // ejection port and bolt
      side(g, [[-0.095, 0.007], [-0.01, 0.007], [-0.01, 0.023], [-0.095, 0.023]], 0.004, F.bright(), 0.001, 0.0208);
      side(g, [[-0.12, -0.037], [-0.01, -0.037], [-0.01, -0.03], [-0.12, -0.03]], 0.022, F.hole(), 0); // loading gate
      for (const s of [-1, 1]) box(0.004, 0.012, 0.006, dk, s * 0.0075, 0.0395, -0.14, g); // rear notch
      for (const z of [0.02, 0.1]) pin(g, 0.004, -0.0222, 0.0222, -0.022, z, dk, 8);
    }
    if (!att.bare) BUILD.mp133fore(g);
    if (att.optic) addOptic(g, 0.07, -0.02, 0.8, 0.03);
    return 0.68;
  },
  mp133fore(g) {
    run(g, [[0.02, 0.0], [0.027, -0.012], [0.026, -0.034], [0.016, -0.046], [-0.016, -0.046], [-0.026, -0.034], [-0.027, -0.012], [-0.02, 0.0]], -0.24, -0.42, F.wood(), 0.005);
    if (near) for (let i = 0; i < 8; i++) for (const s of [-1, 1]) box(0.003, 0.024, 0.005, F.hole(), s * 0.0262, -0.023, -0.268 - i * 0.018, g); // grooves
    for (const s of [-1, 1]) box(0.004, 0.008, 0.11, F.dark(), s * 0.0165, -0.014, -0.19, g); // action bars
    return 0.42;
  },

  saiga(g, type, att) {
    const st = F.steel(), dk = F.dark(), end = -0.62;
    akReceiver(g, F.poly());
    tube(g, 0.0175, 0.0165, -0.19, end, 0.012, st, 16); tube(g, 0.012, 0.012, end + 0.002, end - 0.001, 0.012, F.hole(), 14); tube(g, 0.0195, 0.0195, end + 0.035, end, 0.012, dk, 16);
    side(g, [[-0.225, -0.01], [-0.11, -0.01], [-0.11, 0.06], [-0.225, 0.054]], 0.042, st, 0.003);
    run(g, HANDGUARD.map(([x, y]) => [x * 1.12, y * 1.1]), -0.222, -0.42, F.poly(), 0.005); cover(g, 0.042, 0.02, 0.07, -0.225, -0.4, F.poly(), 0.004);
    side(g, [[-0.42, 0.0], [-0.42, 0.055], [-0.45, 0.055], [-0.475, 0.02], [-0.475, 0.0]], 0.03, dk, 0.003);
    if (near) for (let i = 0; i < 5; i++) for (const s of [-1, 1]) box(0.003, 0.028, 0.006, F.hole(), s * 0.0322, -0.014, -0.26 - i * 0.032, g);
    rearSight(g, -0.215, -0.105, 0.052, 0.083); frontSight(g, end + 0.06, 0.083);
    if (att.drum) { side(g, [[-0.12, -0.04], [-0.04, -0.04], [-0.04, -0.09], [-0.12, -0.09]], 0.04, dk, 0.002); tube(g, 0.09, 0.09, -0.03, -0.13, -0.16, F.poly(), 24); tube(g, 0.075, 0.055, -0.13, -0.138, -0.16, dk, 24); } else magazine(g, -0.08, -0.03, 0.078, 0.17, 0.16, 0.036, F.poly());
    if (att.optic) { side(g, [[-0.05, -0.02], [0.05, -0.02], [0.04, 0.06], [-0.04, 0.06]], 0.005, dk, 0.001, -0.029); addOptic(g, 0.1, -0.02); }
    side(g, [[0.19, 0.02], [0.19, -0.03], [0.24, -0.042], [0.445, -0.118], [0.445, 0.0]], 0.038, F.poly(), 0.009); side(g, [[0.443, 0.003], [0.46, 0.0], [0.46, -0.12], [0.443, -0.121]], 0.038, F.hole(), 0.003);
    return 0.62;
  },

  svd(g) {
    const st = F.steel(), dk = F.dark(), wood = F.wood(), end = -0.8;
    side(g, [[-0.2, -0.036], [-0.2, 0.03], [0.19, 0.03], [0.21, 0.01], [0.21, -0.034]], 0.044, st, 0.003); cover(g, 0.044, 0.026, 0.058, -0.1, 0.18, dk, 0.002);
    tube(g, 0.0115, 0.0095, -0.19, end + 0.07, 0.012, st, 14); tube(g, 0.0095, 0.0125, end + 0.07, end, 0.012, dk, 12);
    if (near) for (let i = 0; i < 3; i++) box(0.026, 0.004, 0.012, F.hole(), 0, 0.012, end + 0.02 + i * 0.016, g); // flash hider slots
    run(g, HANDGUARD.map(([x, y]) => [x * 0.92, y]), -0.205, -0.46, wood, 0.005); cover(g, 0.044, 0.014, 0.052, -0.205, -0.455, wood, 0.004); run(g, HANDGUARD.map(([x, y]) => [x * 0.95, y]), -0.46, -0.475, dk, 0.002);
    if (near) for (let i = 0; i < 6; i++) for (const s of [-1, 1]) box(0.003, 0.007, 0.022, F.hole(), s * 0.0258, 0.022, -0.235 - i * 0.037, g); // cooling slots
    side(g, [[-0.5, 0.0], [-0.5, 0.045], [-0.53, 0.045], [-0.55, 0.0]], 0.024, dk, 0.002); tube(g, 0.008, 0.008, -0.47, -0.51, 0.036, st, 8); frontSight(g, -0.67, 0.078);
    // Thumbhole stock: a frame of wood round an open middle
    side(g, [[0.2, 0.02], [0.2, -0.01], [0.5, -0.012], [0.5, 0.012]], 0.036, wood, 0.007); side(g, [[0.12, -0.034], [0.18, -0.034], [0.23, -0.135], [0.17, -0.15]], 0.034, wood, 0.008);
    side(g, [[0.19, -0.125], [0.215, -0.15], [0.5, -0.132], [0.5, -0.105]], 0.034, wood, 0.007); side(g, [[0.45, -0.0], [0.5, -0.0], [0.5, -0.125], [0.42, -0.115]], 0.035, wood, 0.007);
    side(g, [[0.498, 0.013], [0.51, 0.011], [0.51, -0.133], [0.498, -0.134]], 0.035, F.hole(), 0.003); side(g, [[0.25, 0.018], [0.38, 0.016], [0.38, 0.034], [0.26, 0.036]], 0.034, F.grip(), 0.006); // cheek pad
    triggerGroup(g, 0.07, -0.034); magazine(g, -0.05, -0.03, 0.075, 0.1, 0.12, 0.028, dk);
    if (near) { side(g, [[-0.08, 0.024], [0.04, 0.024], [0.04, 0.04], [-0.08, 0.04]], 0.003, F.bright(), 0.0006, 0.0225); pin(g, 0.005, 0.022, 0.048, 0.033, -0.05, F.bright(), 9); }
    // PSO-1 scope on its side bracket
    side(g, [[-0.04, -0.01], [0.07, -0.01], [0.06, 0.08], [-0.03, 0.08]], 0.007, dk, 0.001, -0.026); box(0.03, 0.016, 0.09, dk, -0.012, 0.08, 0.015, g);
    tube(g, 0.0145, 0.0145, 0.12, -0.1, 0.105, dk, 16); tube(g, 0.0145, 0.022, -0.06, -0.11, 0.105, dk, 18); tube(g, 0.022, 0.022, -0.11, -0.17, 0.105, dk, 18); tube(g, 0.019, 0.0145, 0.16, 0.1, 0.105, dk, 16); tube(g, 0.021, 0.019, 0.2, 0.16, 0.105, F.hole(), 16);
    tube(g, 0.0195, 0.0195, -0.169, -0.1715, 0.105, finish(0x35506a, 'steel', 0.1, 0.2), 16);
    if (near) { add(g, new THREE.CylinderGeometry(0.011, 0.012, 0.024, 12).translate(0, 0.127, 0.01), st); pin(g, 0.011, 0.012, 0.032, 0.105, 0.01, st, 12); }
    return 0.8;
  },

  shovel(g) {
    lathe(g, [[0.0, 0.19], [0.014, 0.188], [0.019, 0.175], [0.016, 0.15], [0.0145, -0.05], [0.0165, -0.3], [0.013, -0.36]].reverse(), 0, F.wood(), 12);
    tube(g, 0.018, 0.016, -0.24, -0.38, 0, F.oliveDark(), 12);
    // Blade seen from above: squared shoulders, pointed tip, one side sharpened
    const b = extrude([[-0.074, 0.35], [-0.078, 0.37], [-0.076, 0.49], [-0.05, 0.535], [0, 0.56], [0.05, 0.535], [0.076, 0.49], [0.078, 0.37], [0.074, 0.35]], 0.005, 0.0015); b.rotateX(-Math.PI / 2);
    add(g, b, F.steel());
    side(g, [[-0.36, -0.004], [-0.36, 0.012], [-0.4, 0.009], [-0.52, 0.003], [-0.52, -0.004]], 0.016, F.oliveDark(), 0.002); // pressed spine
    for (const s of [-1, 1]) box(0.05, 0.007, 0.007, F.steel(), s * 0.05, 0.003, -0.353, g); // rolled footrest
    if (near) { for (const z of [-0.27, -0.33]) add(g, new THREE.CylinderGeometry(0.004, 0.004, 0.036, 8).translate(0, 0, z), F.bright()); box(0.003, 0.0055, 0.11, F.bright(), 0.0765, 0, -0.43, g); }
    return 0.5;
  },

  flaregun(g) {
    const o = finish(0xd8641c, 'poly', 0.45, 0), d = finish(0x9c460f, 'poly', 0.5, 0);
    tube(g, 0.024, 0.024, 0.02, -0.19, 0.012, o, 18); tube(g, 0.027, 0.027, -0.17, -0.2, 0.012, d, 18); tube(g, 0.0175, 0.0175, -0.199, -0.2015, 0.012, F.hole(), 16);
    side(g, [[-0.05, -0.02], [-0.05, 0.02], [0.05, 0.032], [0.062, 0.016], [0.06, -0.02]], 0.036, o, 0.005); pistolGrip(g, 0.022, -0.012, d, 0.1, 0.034); triggerGroup(g, -0.008, -0.018, d);
    if (near) side(g, [[0.05, 0.02], [0.06, 0.022], [0.074, 0.042], [0.066, 0.044]], 0.01, F.dark(), 0.001);
    return 0.2;
  },

  smoke(g) {
    tube(g, 0.031, 0.031, 0.065, -0.065, 0, F.olive(), 16);
    for (const z of [0.068, -0.062]) tube(g, 0.0335, 0.0335, z, z - 0.008, 0, F.steel(), 16);
    tube(g, 0.0318, 0.0318, 0.02, -0.005, 0, finish(0xd8d4c8, 'poly', 0.8, 0), 16); // white band
    tube(g, 0.012, 0.012, -0.068, -0.09, 0, F.steel(), 10);
    side(g, [[-0.094, 0.0], [-0.08, 0.014], [0.03, 0.04], [0.03, 0.036], [-0.074, 0.008]], 0.012, F.bright(), 0.001); // lever
    return 0.1;
  },

  molotov(g) {
    const glass = mat(0x6b8f4a, { rough: 0.15, metal: 0.2, transparent: true, opacity: 0.8 });
    const b = add(g, new THREE.LatheGeometry([[0, -0.08], [0.036, -0.08], [0.04, -0.074], [0.04, 0.035], [0.034, 0.06], [0.016, 0.085], [0.0145, 0.13], [0.018, 0.133], [0.018, 0.143], [0.0145, 0.145]].map((q) => new THREE.Vector2(...q)), seg(18)), glass);
    b.renderOrder = 1;
    add(g, new THREE.CylinderGeometry(0.036, 0.036, 0.09, seg(16)).translate(0, -0.032, 0), finish(0xa8762a, 'poly', 0.3, 0)); // petrol
    if (near) add(g, new THREE.CylinderGeometry(0.0408, 0.0408, 0.05, 18, 1, true).translate(0, -0.02, 0), finish(0xcfc6a8, 'poly', 0.9, 0)); // label
    const rag = finish(0xe0d4b8, 'poly', 0.95, 0);
    box(0.024, 0.05, 0.016, rag, 0.002, 0.162, 0, g).rotation.z = 0.12; box(0.018, 0.045, 0.012, rag, 0.014, 0.2, 0.003, g).rotation.z = -0.5; box(0.03, 0.014, 0.03, rag, 0, 0.138, 0, g);
    return 0;
  },
};
BUILD.rpk = BUILD.ak74gl = BUILD.ak74;

/** Build one gun as a loose group of parts, with .muzzle and .length. */
export function buildGun(type, att, detail) {
  near = detail !== 'far';
  const g = new THREE.Group(), muzzle = new THREE.Object3D();
  const len = BUILD[type] ? BUILD[type](g, type, att) : 0.7;
  muzzle.position.set(0, type === 'rpg' ? 0 : 0.012, -len);
  g.add(muzzle);
  g.muzzle = muzzle; g.length = len;
  return g;
}
