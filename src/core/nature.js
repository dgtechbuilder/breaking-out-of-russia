// Trees, bushes, grass, rocks and the textured ground. Everything here is visual: foliage sways
// in the wind on the GPU, grass is instanced in tiles that switch off with distance, and the same
// noise map that paints bare earth on the ground decides where the grass grows.
import * as THREE from 'three';
import { settings } from './input.js';

/** Shared wind clock; Game advances it every frame. */
export const wind = { time: { value: 0 }, scroll: { value: 0 } };
const lo = () => settings.lowQuality;

// Small repeatable random, so a tree variant looks the same every time it is built.
function rng(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

// ------------------------------------------------------------------ patch noise (CPU + GPU)
const N = 128, TILE = 56; // texels, metres per repeat
let patchData = null, patchTex = null;
function patches() {
  if (patchData) return patchData;
  const r = rng(4711), out = new Float32Array(N * N);
  for (const [cells, amp] of [[4, 0.5], [9, 0.28], [22, 0.14], [50, 0.08]]) {
    const g = Array.from({ length: cells * cells }, r);
    const at = (x, y) => g[(y % cells) * cells + (x % cells)];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i / N) * cells, y = (j / N) * cells, x0 = Math.floor(x), y0 = Math.floor(y);
      let u = x - x0, v = y - y0; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      out[j * N + i] += amp * ((at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v);
    }
  }
  return (patchData = out);
}
function patchTexture() {
  if (patchTex) return patchTex;
  const d = patches(), px = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = d[i] * 255; px[i * 4 + 3] = 255; }
  patchTex = new THREE.DataTexture(px, N, N);
  patchTex.wrapS = patchTex.wrapT = THREE.RepeatWrapping;
  patchTex.magFilter = THREE.LinearFilter; patchTex.minFilter = THREE.LinearMipmapLinearFilter;
  patchTex.generateMipmaps = true; patchTex.needsUpdate = true;
  return patchTex;
}
/** 0..1 at a world position: how much bare, grassy earth shows through the snow. */
function earthAt(x, z) {
  const d = patches(), i = (((Math.floor((x / TILE) * N)) % N) + N) % N, j = (((Math.floor((z / TILE) * N)) % N) + N) % N;
  const t = Math.min(1, Math.max(0, (d[j * N + i] - 0.5) / 0.12));
  return t * t * (3 - 2 * t);
}

/** Ground with drifts, bare earth and fine grain instead of one flat colour. */
export function groundMaterial(env) {
  const m = new (lo() ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial)({ color: env.ground, ...(lo() ? {} : { roughness: 1, metalness: 0 }),
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 32 }); // keeps roads from flickering into the ground
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uPatch: { value: patchTexture() }, uEarth: { value: new THREE.Color(env.earth ?? 0x5b5540) }, uAmt: { value: env.earthAmount ?? 0.8 }, uScroll: wind.scroll });
    s.vertexShader = 'varying vec2 vGw;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGw = (modelMatrix * vec4(position, 1.0)).xz;');
    s.fragmentShader = 'varying vec2 vGw;\nuniform sampler2D uPatch; uniform vec3 uEarth; uniform float uAmt; uniform float uScroll;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec2 gp = vec2(vGw.x, vGw.y - uScroll);
    float big = texture2D(uPatch, gp / ${TILE.toFixed(1)}).r;
    float mid = texture2D(uPatch, gp / 9.7 + 0.37).r;
    ${lo() ? 'float fine = mid;' : 'float fine = texture2D(uPatch, gp / 1.9 + 0.71).r;'}
    float earth = smoothstep(0.5, 0.62, big + (mid - 0.5) * 0.12 + (fine - 0.5) * 0.1);
    vec3 dirt = uEarth * (0.66 + 0.7 * fine);
    diffuseColor.rgb *= 0.86 + 0.2 * mid + 0.1 * fine;
    diffuseColor.rgb = mix(diffuseColor.rgb, dirt, earth * uAmt);
  }`);
  };
  return m;
}

// ------------------------------------------------------------------ grass
let grassMat = null;
function grassMaterial() {
  if (grassMat) return grassMat;
  grassMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  grassMat.onBeforeCompile = (s) => {
    s.uniforms.uTime = wind.time;
    s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    vec3 gw = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float far = 1.0 - smoothstep(22.0, 36.0, length(gw.xz - cameraPosition.xz));
    float bend = position.y * position.y;
    float gust = sin(uTime * 1.7 + gw.x * 0.35 + gw.z * 0.22) + 0.45 * sin(uTime * 4.1 + gw.x * 1.3);
    transformed.x += gust * bend * 0.5;
    transformed.z += gust * bend * 0.22;
    transformed.y *= far;
  }`)
      // Light blades like the ground they grow from, so tufts don't flicker dark when edge-on.
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  return grassMat;
}
const tufts = {};
function tuftGeo() {
  const k = lo() ? 'L' : 'H';
  if (tufts[k]) return tufts[k];
  const r = rng(99), pos = [], col = [], idx = [], n = lo() ? 6 : 11;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + r(), d = Math.sqrt(r()) * 0.2, h = 0.13 + r() * 0.2, w = (lo() ? 0.009 : 0.0055) + r() * 0.003, out = 0.03 + r() * 0.13;
    const cx = Math.cos(a), cz = Math.sin(a), b = pos.length / 3;
    const at = (t, s) => [cx * (d + out * t * t) - cz * w * s, h * t, cz * (d + out * t * t) + cx * w * s];
    pos.push(...at(0, -1), ...at(0, 1), ...at(0.55, -0.75), ...at(0.55, 0.75), ...at(1, 0));
    const v = 0.85 + r() * 0.3;
    for (const t of [0.5, 0.5, 0.85, 0.85, 1.15]) col.push(t * v, t * v, t * v);
    idx.push(b, b + 1, b + 3, b, b + 3, b + 2, b + 2, b + 3, b + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.parameters = { shared: true };
  return (tufts[k] = g);
}
const GRASS = [0x8f8650, 0x7d7f45, 0xa39355, 0x69753d, 0xb0a068].map((c) => new THREE.Color(c));
const _dm = new THREE.Object3D(), _gc = new THREE.Color();

/** One InstancedMesh of tufts at [x, z, scale] spots. */
export function grassPatch(spots, tone = 1) {
  const m = new THREE.InstancedMesh(tuftGeo(), grassMaterial(), spots.length);
  spots.forEach(([x, z, s], i) => {
    _dm.position.set(x, 0, z); _dm.rotation.set(0, Math.random() * 6.3, 0); _dm.scale.set(s, s * (0.8 + Math.random() * 0.5), s); _dm.updateMatrix();
    m.setMatrixAt(i, _dm.matrix);
    m.setColorAt(i, _gc.copy(GRASS[Math.floor(Math.random() * GRASS.length)]).multiplyScalar(tone));
  });
  m.computeBoundingSphere();
  m.castShadow = false; m.receiveShadow = true;
  return m;
}

/**
 * Grow grass over [x0, z0, x1, z1] wherever earth shows through, skipping anything solid, indoor
 * floors and the `avoid` rectangles (roads). Tiles beyond view distance are switched off.
 */
export function growGrass(world, [x0, z0, x1, z1], { avoid = [], density = 3, tone = 1 } = {}) {
  const T = 16, tiles = [];
  const indoor = world.indoor || [];
  const den = density * (lo() ? 0.24 : 1);
  for (let tx = x0; tx < x1; tx += T) for (let tz = z0; tz < z1; tz += T) {
    const near = world.colliders.filter((c) => c.min.y < 0.4 && c.max.x > tx && c.min.x < tx + T && c.max.z > tz && c.min.z < tz + T);
    const spots = [];
    for (let i = 0; i < T * T * den; i++) {
      const x = tx + Math.random() * T, z = tz + Math.random() * T;
      if (x > x1 || z > z1) continue;
      const e = earthAt(x, z);
      if (Math.random() > e * 0.95 + 0.04) continue;
      if (indoor.some((r) => x > r[0] && x < r[2] && z > r[1] && z < r[3])) continue;
      if (avoid.some((r) => x > r[0] && x < r[2] && z > r[1] && z < r[3])) continue;
      if (world.bare?.some((c) => (x - c[0]) ** 2 + (z - c[1]) ** 2 < c[2] * c[2])) continue;
      if (near.some((c) => x > c.min.x - 0.1 && x < c.max.x + 0.1 && z > c.min.z - 0.1 && z < c.max.z + 0.1)) continue;
      spots.push([x, z, 0.7 + Math.random() * 0.6 + e * 0.3]);
    }
    if (!spots.length) continue;
    const m = grassPatch(spots, tone);
    world.scene.add(m);
    tiles.push([m, tx + T / 2, tz + T / 2]);
  }
  return (cams, range = 46) => { for (const [m, x, z] of tiles) m.visible = cams.some((p) => Math.hypot(p.x - x, p.z - z) < range); };
}

// ------------------------------------------------------------------ foliage geometry
const leafMats = new Map();
/** Vertex-coloured material that sways more the higher up it is. Works on batched world geometry. */
function plantMaterial(sway) {
  const key = sway + (lo() ? 'L' : 'H');
  if (leafMats.has(key)) return leafMats.get(key);
  const m = new (lo() ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial)({ vertexColors: true, ...(lo() ? {} : { roughness: 0.95, metalness: 0 }), side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'plant' + key;
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = wind.time;
    s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    float k = max(0.0, position.y - 0.4) * ${sway.toFixed(4)};
    float ph = uTime * 1.3 + position.x * 0.21 + position.z * 0.17;
    transformed.x += (sin(ph) + 0.35 * sin(uTime * 3.1 + position.y * 1.7 + position.z)) * k;
    transformed.z += cos(ph * 0.83) * k * 0.6;
  }`);
  };
  leafMats.set(key, m);
  return m;
}

/** Merge [geometry, colour(y, i) | colour] entries into one vertex-coloured geometry. */
function weld(list) {
  const pos = [], nor = [], col = [], uv = [], idx = [], c = new THREE.Color();
  for (const [g, color] of list) {
    const base = pos.length / 3, P = g.attributes.position, M = g.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(M.getX(i), M.getY(i), M.getZ(i)); uv.push(0, 0);
      c.set(typeof color === 'function' ? color(P.getX(i), P.getY(i), P.getZ(i), M.getY(i), i) : color); col.push(c.r, c.g, c.b);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
    else for (let i = 0; i < P.count; i++) idx.push(i + base);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.parameters = { shared: true };
  return g;
}
/** Tapered, slightly crooked branch between two points. */
function limb(a, b, ra, rb, seg = 5) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const g = new THREE.CylinderGeometry(rb, ra, L, seg, 1, true);
  g.translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const tint = (hex, k) => new THREE.Color(hex).multiplyScalar(k);

/** Ragged, drooping skirt of branches: the building block of a fir. */
function skirt(y, r, h, seg, rand) {
  const pos = [0, y + h, 0], idx = [], n = seg * 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand() * 0.18, tip = i % 2 === 0, k = tip ? 0.88 + rand() * 0.26 : 0.6 + rand() * 0.12;
    pos.push(Math.cos(a) * r * 0.5 * (tip ? 1 : 0.86), y + h * 0.42, Math.sin(a) * r * 0.5 * (tip ? 1 : 0.86));
    pos.push(Math.cos(a) * r * k, y - (tip ? r * 0.14 : -h * 0.06), Math.sin(a) * r * k);
  }
  for (let i = 0; i < n; i++) {
    const m = 1 + i * 2, o = m + 1, m2 = 1 + ((i + 1) % n) * 2, o2 = m2 + 1;
    idx.push(0, m2, m, m, m2, o2, m, o2, o);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const BUILD = {
  fir(r, snowy) {
    const out = [[limb(V(0, 0, 0), V(0.04, 4.6, 0), 0.2, 0.03, 6), 0x4a382a]];
    const n = lo() ? 5 : 7, leaf = [0x2c4a35, 0x34523a, 0x274230][Math.floor(r() * 3)];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), y = 0.75 + t * 3.55, R = (1.55 - t * 1.22) * (0.92 + r() * 0.16);
      out.push([skirt(y, R, 1.15 - t * 0.3, lo() ? 5 : 8, r), (x, yy, z, ny, k) => {
        if (k === 0) return snowy ? 0xdde5ea : tint(leaf, 1.2);
        const tip = Math.hypot(x, z) / R;
        // Snow settles in the middle of each bough; the needles show dark at the tips.
        return snowy && k % 2 === 1 && r() > 0.3 ? new THREE.Color(leaf).lerp(new THREE.Color(0xe6edf1), 0.35 + r() * 0.5) : tint(leaf, 0.62 + tip * 0.6);
      }]);
    }
    return out;
  },
  pine(r, snowy) { // tall bare trunk, canopy in clumps
    const bend = (r() - 0.5) * 0.5, top = V(bend, 5.6, bend * 0.6);
    const out = [[limb(V(0, 0, 0), V(bend * 0.4, 2.8, 0), 0.19, 0.13, 7), (x, y) => (y > 1.5 ? 0x7c5236 : 0x54402f)], [limb(V(bend * 0.4, 2.8, 0), top, 0.13, 0.05, 6), 0x8a5a38]];
    const n = lo() ? 6 : 10;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), a = i * 2.4 + r() * 0.8, y = 2.75 + t * 3.1, d = (1 - t) * 0.72 + 0.06, c = V(Math.cos(a) * d + bend * 0.7, y, Math.sin(a) * d);
      if (t < 0.8) out.push([limb(V(bend * 0.6, y - 0.5, 0), c, 0.05, 0.02, 4), 0x6b4a33]);
      const g = new THREE.IcosahedronGeometry(1, lo() ? 0 : 1), P = g.attributes.position, s = (0.84 - t * 0.34) * (0.9 + r() * 0.25);
      const jit = new Map();
      for (let k = 0; k < P.count; k++) { const key = `${P.getX(k).toFixed(2)}${P.getY(k).toFixed(2)}${P.getZ(k).toFixed(2)}`; if (!jit.has(key)) jit.set(key, 0.74 + r() * 0.5); const j = jit.get(key); P.setXYZ(k, c.x + P.getX(k) * s * j, c.y + P.getY(k) * s * 0.74 * j, c.z + P.getZ(k) * s * j); }
      g.computeVertexNormals();
      out.push([g, (x, yy, z, ny, k) => (snowy && ny > 0.6 ? tint(0xdbe3e8, 0.9 + ((k / 3) | 0) % 3 * 0.05) : tint(0x3f5a40, 0.75 + (yy - c.y + 0.5) * 0.5 + ((k / 3) | 0) % 4 * 0.07))]);
    }
    return out;
  },
  birch(r) { // white, dark-flecked trunk and bare winter twigs
    const bark = (x, y) => (Math.sin(y * 23 + x * 40) > 0.72 || y < 0.25 ? 0x3a3632 : 0xd6d2c8);
    const out = []; let p = V(0, 0, 0), rad = 0.11;
    const knots = [p];
    for (let i = 1; i <= 7; i++) { const q = V(p.x + (r() - 0.5) * 0.22, i * 0.82, p.z + (r() - 0.5) * 0.22); out.push([limb(p, q, rad, rad * 0.84, 6), i % 2 ? bark : (x, y) => (Math.sin(y * 31 + x * 30) > 0.6 ? 0x4a4540 : 0xcfcabf)]); p = q; rad *= 0.84; knots.push(p); }
    const n = lo() ? 9 : 17;
    for (let i = 0; i < n; i++) {
      const k = 2 + Math.floor((i / n) * 5.4), a = i * 2.4 + r(), L = (1.5 - k * 0.12) * (0.7 + r() * 0.5), s = knots[Math.min(k, 7)];
      const e = V(s.x + Math.cos(a) * L * 0.62, s.y + L * 0.8, s.z + Math.sin(a) * L * 0.62);
      out.push([limb(s, e, 0.032, 0.013, 4), 0x6a5a50]);
      if (!lo()) for (const t of [-1, 1]) out.push([limb(s.clone().lerp(e, 0.6), V(e.x + Math.cos(a + t * 0.9) * 0.45, e.y + 0.05 - r() * 0.3, e.z + Math.sin(a + t * 0.9) * 0.45), 0.014, 0.005, 3), 0x54443c]);
    }
    return out;
  },
  bush(r, snowy) { // leafless winter scrub with a few russet leaves
    const out = [], n = lo() ? 9 : 16;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + r(), h = 0.5 + r() * 0.6, d = 0.25 + r() * 0.45, e = V(Math.cos(a) * d, h, Math.sin(a) * d), m = V(e.x * 0.35, h * 0.55, e.z * 0.35);
      out.push([limb(V(0, 0, 0), m, 0.017, 0.012, 3), 0x5a4636], [limb(m, e, 0.012, 0.004, 3), 0x6b5341]);
      const leaf = new THREE.TetrahedronGeometry(0.07 + r() * 0.05); leaf.scale(1, 0.5, 1); leaf.rotateY(r() * 6); leaf.translate(e.x * 0.8, h * (0.6 + r() * 0.35), e.z * 0.8);
      out.push([leaf, snowy && r() > 0.6 ? 0xdfe6ea : [0x7d5a34, 0x8f6f3e, 0x66592f][Math.floor(r() * 3)]]);
    }
    return out;
  },
  rock(r, snowy) {
    const g = new THREE.IcosahedronGeometry(0.5, lo() ? 0 : 1), P = g.attributes.position, jit = new Map();
    for (let k = 0; k < P.count; k++) { const key = `${P.getX(k).toFixed(2)}${P.getY(k).toFixed(2)}${P.getZ(k).toFixed(2)}`; if (!jit.has(key)) jit.set(key, 0.8 + r() * 0.4); const j = jit.get(key); P.setXYZ(k, P.getX(k) * j * 1.2, Math.max(-0.1, P.getY(k) * j * 0.75 + 0.14), P.getZ(k) * j); }
    g.computeVertexNormals();
    return [[g, (x, y, z, ny, i) => (snowy && ny > 0.7 ? 0xe2e8ec : tint(0x74716a, 0.8 + ((i / 3) | 0) % 5 * 0.07))]];
  },
  stump(r, snowy) {
    const g = new THREE.CylinderGeometry(0.2, 0.3, 0.42, 9, 1); g.translate(0, 0.2, 0);
    const out = [[g, (x, y, z, ny) => (ny > 0.9 ? (snowy ? 0xd9dfe2 : 0xb08d62) : 0x4d3a2b)]];
    for (let i = 0; i < 4; i++) { const a = i * 1.6 + r(); out.push([limb(V(Math.cos(a) * 0.2, 0.12, Math.sin(a) * 0.2), V(Math.cos(a) * 0.52, -0.03, Math.sin(a) * 0.52), 0.07, 0.03, 4), 0x463426]); }
    return out;
  },
};
const SWAY = { fir: 0.01, pine: 0.012, birch: 0.018, bush: 0.03, rock: 0, stump: 0 };
const plantCache = new Map();
/** The shared mesh parts of a snowy plant, for instancing. */
export const plantParts = (kind) => makePlant(kind).children[0];
/** A plant as a Group with one shared mesh. kind: fir | pine | birch | bush | rock | stump. */
export function makePlant(kind, scale = 1, snowy = true) {
  const v = lo() ? 0 : Math.floor(Math.random() * 3), key = // phones share one model of each kind
    `${lo()}|${kind}|${snowy}|${v}`;
  if (!plantCache.has(key)) { const r = rng(101 + v * 977 + kind.length * 31); for (let i = 0; i < 5; i++) r(); plantCache.set(key, weld(BUILD[kind](r, snowy))); }
  const g = new THREE.Group(), m = new THREE.Mesh(plantCache.get(key), plantMaterial(SWAY[kind]));
  m.castShadow = kind !== 'bush'; m.receiveShadow = kind === 'rock' || kind === 'stump';
  g.add(m);
  g.scale.setScalar(scale);
  g.userData.kind = kind;
  return g;
}
