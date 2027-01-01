// Procedural people. Each character is one smooth skinned mesh (a single draw call): lofted,
// tapered limbs that bend at the elbows and knees, a sculpted head with its own face shape, and
// clothing, hair and headgear layered on top. Faces -Z, feet at y = 0, about 1.8 m tall.
import * as THREE from 'three';
import { settings } from './input.js';

export const PALETTE = {
  skinDark: [0x5f3d29, 0x7b5036, 0x4d3223, 0x8d5f41],
  skinLight: [0xac8469, 0x9c745a, 0xb38c74, 0x8f6a53],
};

// Skeleton measurements (metres).
export const HIP = 0.93;
const THIGH = 0.42, SHIN = 0.42;
const HEAD_Y = 0.6; // head pivot above the hips
const SHOULDER = [0.185, 0.5]; // x, y above the hips
const UPPER = 0.28, FORE = 0.31; // shoulder to elbow, elbow to palm

let simple = false; // while building the distant version of a character
const lo = () => settings.lowQuality || simple;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

// Surface kinds, read by the character shader.
const SKIN = 0, CLOTH = 1, CAMO = 2, HARD = 3, HAIR = 4;
const BONES = ['body', 'hips', 'torso', 'headG', 'eyes', 'armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR'];
const B = Object.fromEntries(BONES.map((n, i) => [n, i]));

// ------------------------------------------------------------------ geometry
/**
 * Smooth tube through elliptical rings stacked along +Y. ring: [y, rx, rz, cx, cz, power, tint].
 * power 2 is an ellipse, higher is squarer. Rings are spline-interpolated `sub` times.
 */
function loft(rings, seg = 12, sub = 2) {
  if (lo()) { seg = Math.max(5, Math.round(seg * (simple ? 0.42 : 0.6))); sub = 1; }
  const full = rings.map((r) => [r[0], r[1], r[2], r[3] || 0, r[4] || 0, r[5] || 2, r[6] ?? 1]);
  const out = [];
  for (let i = 0; i < full.length - 1; i++) {
    const p0 = full[Math.max(0, i - 1)], p1 = full[i], p2 = full[i + 1], p3 = full[Math.min(full.length - 1, i + 2)];
    for (let s = 0; s < sub; s++) {
      const t = s / sub, t2 = t * t, t3 = t2 * t;
      out.push(p1.map((v, k) => {
        const q = 0.5 * (2 * v + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * v + 4 * p2[k] - p3[k]) * t2 + (3 * v - p0[k] - 3 * p2[k] + p3[k]) * t3);
        return k === 0 ? lerp(v, p2[k], t) : k <= 2 ? Math.max(0.0005, q) : q;
      }));
    }
  }
  out.push(full[full.length - 1]);
  const pos = [], tint = [], idx = [];
  for (const [y, rx, rz, cx, cz, pw, ti] of out) {
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 2 / pw;
      pos.push(cx + Math.sign(s) * Math.abs(s) ** e * rx, y, cz + Math.sign(c) * Math.abs(c) ** e * rz);
      tint.push(ti);
    }
  }
  const n = out.length;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + ((j + 1) % seg), c = a + seg, d = b + seg;
    idx.push(a, b, d, a, d, c);
  }
  const cap = (r, base, flip) => {
    const k = pos.length / 3;
    pos.push(r[3], r[0], r[4]); tint.push(r[6]);
    for (let j = 0; j < seg; j++) { const a = base + j, b = base + ((j + 1) % seg); if (flip) idx.push(k, b, a); else idx.push(k, a, b); }
  };
  cap(out[0], 0, true); cap(out[n - 1], (n - 1) * seg, false);
  return finish(pos, idx, tint);
}

function finish(pos, idx, tint) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (tint) g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const prim = new Map();
const ballGeo = (hi) => { const q = simple ? 0 : lo() ? 1 : 2, k = `b${q}${hi}`; if (!prim.has(k)) prim.set(k, new THREE.SphereGeometry(1, [5, hi ? 10 : 6, hi ? 14 : 8][q], [3, hi ? 7 : 4, hi ? 10 : 6][q])); return prim.get(k); };
const torGeo = (r, t, arc = Math.PI * 2) => { const k = `t${lo()}${simple}|${r}|${t}|${arc}`; if (!prim.has(k)) prim.set(k, new THREE.TorusGeometry(r, t, simple ? 3 : lo() ? 4 : 6, simple ? 9 : lo() ? 10 : 20, arc)); return prim.get(k); };

/** Collects coloured, bone-weighted parts and merges them into one skinned geometry. */
class Builder {
  constructor() { this.parts = []; this.origin = [0, 0, 0]; this.scale = 1; }
  /** weights: bone index, or (x, y, z) => [boneA, boneB, amountOfB] in model space. */
  add(geo, color, kind, weights, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    m.premultiply(new THREE.Matrix4().makeScale(this.scale, this.scale, this.scale).setPosition(...this.origin));
    this.parts.push({ geo, color: new THREE.Color(color), kind, weights, m });
  }
  ball(color, kind, w, x, y, z, rx, ry = rx, rz = rx, hi = false, a = 0, b = 0, c = 0) { this.add(ballGeo(hi), color, kind, w, x, y, z, rx, ry, rz, a, b, c); }
  /** least: leave out parts with a smaller radius (metres), for characters far away. */
  build(least = 0) {
    if (least) this.parts = this.parts.filter((p) => { p.geo.boundingSphere || p.geo.computeBoundingSphere(); return p.geo.boundingSphere.radius * p.m.getMaxScaleOnAxis() > least; });
    let nv = 0, ni = 0;
    for (const p of this.parts) { nv += p.geo.attributes.position.count; ni += p.geo.index.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), kind = new Float32Array(nv);
    const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), idx = new Uint16Array(ni);
    const v = new THREE.Vector3(), nm = new THREE.Matrix3();
    let vo = 0, io = 0;
    for (const p of this.parts) {
      const P = p.geo.attributes.position, N = p.geo.attributes.normal, T = p.geo.attributes.tint, I = p.geo.index;
      nm.getNormalMatrix(p.m);
      for (let i = 0; i < P.count; i++) {
        const k = vo + i;
        v.fromBufferAttribute(P, i).applyMatrix4(p.m); v.toArray(pos, k * 3);
        const w = typeof p.weights === 'number' ? null : p.weights(v.x, v.y, v.z);
        si[k * 4] = w ? w[0] : p.weights; sw[k * 4] = w ? 1 - w[2] : 1;
        if (w) { si[k * 4 + 1] = w[1]; sw[k * 4 + 1] = w[2]; }
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, k * 3);
        const t = T ? T.getX(i) : 1;
        col[k * 3] = p.color.r * t; col[k * 3 + 1] = p.color.g * t; col[k * 3 + 2] = p.color.b * t;
        kind[k] = p.kind;
      }
      const flip = p.m.determinant() < 0; // mirrored parts need their winding reversed
      for (let i = 0; i < I.count; i += 3) {
        idx[io + i] = I.getX(i) + vo;
        idx[io + i + 1] = I.getX(i + (flip ? 2 : 1)) + vo;
        idx[io + i + 2] = I.getX(i + (flip ? 1 : 2)) + vo;
      }
      vo += P.count; io += I.count;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.parameters = { shared: true }; // keep Game.dispose() from freeing a shared geometry
    return g;
  }
}

// ------------------------------------------------------------------ material
// One material for everyone. Fabric gets a weave and soft creases, camouflage its blotches,
// skin a gentle sheen, and gear a harder shine.
const mats = {};
function characterMaterial() {
  const low = settings.lowQuality, key = low ? 'low' : 'high';
  if (mats[key]) return mats[key];
  const m = mats[key] = new (low ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial)({ vertexColors: true, ...(low ? {} : { roughness: 0.8, metalness: 0 }) });
  if (low) m.defines = { ...m.defines, CHAR_LOW: 1 };
  m.customProgramCacheKey = () => 'human-' + key;
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'attribute float aKind;\nvarying float vKind;\nvarying vec3 vBind;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vKind = aKind; vBind = position;');
    s.fragmentShader = `varying float vKind;
varying vec3 vBind;
float hN(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vN(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hN(i), hN(i + vec3(1,0,0)), f.x), mix(hN(i + vec3(0,1,0)), hN(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hN(i + vec3(0,0,1)), hN(i + vec3(1,0,1)), f.x), mix(hN(i + vec3(0,1,1)), hN(i + vec3(1,1,1)), f.x), f.y), f.z);
}
` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
  int kd = int(vKind + 0.5);
  if (kd == 0) diffuseColor.rgb = diffuseColor.rgb * 1.5 + vec3(0.012, 0.008, 0.006); // keep skin readable in low light
  if (kd == 2) {
    float c1 = vN(vBind * vec3(15.0, 11.0, 15.0) + 40.0);
    diffuseColor.rgb *= c1 > 0.6 ? vec3(0.5, 0.5, 0.46) : c1 < 0.36 ? vec3(1.45, 1.36, 1.15) : vec3(1.0);
  }
#ifndef CHAR_LOW
  if (kd == 1 || kd == 2) diffuseColor.rgb *= 0.84 + 0.32 * vN(vBind * vec3(26.0, 9.0, 26.0));
  if (kd == 4) diffuseColor.rgb *= 0.6 + 0.9 * vN(vBind * 190.0);
#endif`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = kd == 0 ? 0.56 : kd == 3 ? 0.42 : 0.92;')
      .replace('#include <opaque_fragment>', `{
    float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
    outgoingLight += diffuseColor.rgb * rim * 0.45;
  }
  #include <opaque_fragment>`);
  };
  return m;
}

const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

// ------------------------------------------------------------------ faces
// Everyone gets their own bone structure. Values are multipliers around an average face, except
// `eye` (eye opening), `tilt` (outer corner of the eye, up is positive) and `lines` (age lines).
const FACE = { width: 1, jaw: 1, chin: 1, long: 1, cheek: 1, brow: 1, noseW: 1, noseL: 1, noseP: 1, lips: 1, mouthW: 1, eye: 1, eyeGap: 1, tilt: 0, browT: 1, ears: 1, lines: 0 };
export const FACES = {
  // The squad
  slim: { width: 0.95, jaw: 0.9, chin: 0.94, long: 1.04, cheek: 1.05, noseW: 0.94, noseL: 1.08, lips: 0.95, tilt: 0.1, browT: 0.9 },
  round: { width: 1.07, jaw: 1.12, chin: 1.0, long: 0.95, cheek: 1.15, noseW: 1.08, noseL: 0.92, noseP: 0.95, lips: 1.0, mouthW: 1.06, eye: 1.08, tilt: 0, browT: 0.85, ears: 1.05 },
  angular: { width: 1.0, jaw: 1.08, chin: 1.12, long: 1.02, cheek: 1.12, brow: 1.2, noseW: 0.9, noseL: 1.12, noseP: 1.15, lips: 0.8, mouthW: 1.0, eye: 0.88, tilt: 0.08, browT: 1.25 },
  long: { width: 0.93, jaw: 0.96, chin: 1.05, long: 1.09, cheek: 0.95, brow: 1.1, noseW: 1.0, noseL: 1.15, noseP: 1.08, lips: 0.88, mouthW: 0.96, eye: 0.92, eyeGap: 1.05, tilt: -0.08, browT: 1.1, lines: 0.7 },
  square: { width: 1.05, jaw: 1.2, chin: 1.1, long: 0.98, cheek: 1.0, brow: 1.12, noseW: 1.05, noseL: 1.0, lips: 0.9, mouthW: 1.08, eye: 0.95, tilt: -0.04, browT: 1.2, lines: 0.4 },
  soft: { width: 1.0, jaw: 0.98, chin: 0.92, long: 1.0, cheek: 1.02, noseW: 0.98, noseL: 0.96, lips: 1.08, mouthW: 0.95, eye: 1.05, eyeGap: 0.97, tilt: 0.06 },
  // Guards and soldiers
  gaunt: { width: 0.95, jaw: 0.92, chin: 1.05, long: 1.06, cheek: 1.18, brow: 1.2, noseW: 0.8, noseL: 1.15, noseP: 1.15, lips: 0.6, eye: 0.9, browT: 1.0, lines: 0.8 },
  heavy: { width: 1.1, jaw: 1.24, chin: 1.0, long: 0.97, cheek: 1.05, brow: 1.1, noseW: 1.02, noseL: 0.95, noseP: 1.1, lips: 0.66, eye: 0.85, browT: 1.2, lines: 0.5 },
  young: { width: 0.99, jaw: 0.95, chin: 0.92, long: 0.97, cheek: 1.0, noseW: 0.84, noseL: 0.92, lips: 0.78, eye: 1.05, browT: 0.8, ears: 1.12 },
};
const SOLDIER_FACES = ['gaunt', 'heavy', 'young', 'square'];

// Head profile rows: height, half-width, front depth, back depth (measured from the head pivot).
const HEAD = [
  [0.004, 0.020, 0.058, -0.012], [0.012, 0.036, 0.083, 0.006], [0.032, 0.054, 0.094, 0.040], [0.062, 0.067, 0.095, 0.072],
  [0.092, 0.075, 0.094, 0.090], [0.122, 0.079, 0.092, 0.101], [0.150, 0.080, 0.097, 0.107], [0.182, 0.080, 0.096, 0.108],
  [0.215, 0.073, 0.084, 0.099], [0.243, 0.054, 0.060, 0.074], [0.260, 0.030, 0.033, 0.042], [0.266, 0.008, 0.009, 0.012],
];
const EYE_Y = 0.128;
function headRow(y, f) {
  let i = 0;
  while (i < HEAD.length - 2 && HEAD[i + 1][0] < y) i++;
  const a = HEAD[i], b = HEAD[i + 1], t = smooth(0, 1, (y - a[0]) / (b[0] - a[0])) * 0.4 + ((y - a[0]) / (b[0] - a[0])) * 0.6;
  let w = lerp(a[1], b[1], t), fr = lerp(a[2], b[2], t), bk = lerp(a[3], b[3], t);
  w *= f.width * (1 + (f.jaw - 1) * bump(y, 0.045, 0.035) + (f.cheek - 1) * 0.55 * bump(y, 0.105, 0.022));
  w *= 1 + (f.chin - 1) * bump(y, 0.01, 0.02);
  fr += (f.chin - 1) * 0.05 * bump(y, 0.02, 0.02) + (f.brow - 1) * 0.022 * bump(y, 0.15, 0.014);
  return [w, fr, bk];
}
/** Point on the head at height y and angle a (0 = straight ahead), pushed out by `off`. */
function headPoint(y, a, f, off = 0) {
  const [w, fr, bk] = headRow(y, f);
  const s = Math.sin(a), c = Math.cos(a), mid = (bk - fr) / 2, half = (fr + bk) / 2;
  const e = 0.9; // slightly squarer than an ellipse, so the face has a front plane
  let x = Math.sign(s) * Math.abs(s) ** e * (w + off), z = mid - Math.sign(c) * Math.abs(c) ** e * (half + off);
  if (c > 0) {
    const ex = Math.abs(x) - 0.033 * f.eyeGap;
    z += 0.0085 * bump(ex, 0, 0.017) * bump(y, EYE_Y, 0.012); // eye sockets
    z += 0.004 * bump(Math.abs(x), 0.052, 0.014) * bump(y, 0.068, 0.018) * (f.cheek > 1.1 ? 1.3 : 0.7); // hollow under the cheekbone
  }
  return [x, y, z];
}
/** Head surface, or a shell over it. off(y, a) returns thickness; below -0.002 is dropped. */
function headShell(f, off = () => 0, seg = 28, rows = 24) {
  if (lo()) { seg = simple ? 12 : 16; rows = simple ? 9 : 13; }
  const pos = [], keep = [], idx = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j < seg; j++) {
    const y = lerp(HEAD[0][0], HEAD[HEAD.length - 1][0], i / rows), a = (j / seg) * Math.PI * 2 - Math.PI;
    const o = off(y, a);
    const p = headPoint(y, a, f, Math.max(-0.004, o));
    p[1] += Math.max(0, o) * smooth(0.19, 0.27, y); // hair and hats also add height
    pos.push(...p); keep.push(o > -0.002);
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + ((j + 1) % seg), c = a + seg, d = b + seg;
    if (!(keep[a] || keep[b] || keep[c] || keep[d])) continue;
    idx.push(a, d, b, a, c, d);
  }
  const top = pos.length / 3, r = rows * seg;
  pos.push(0, pos[r * 3 + 1] + 0.0008, 0.002);
  for (let j = 0; j < seg; j++) idx.push(top, r + ((j + 1) % seg), r + j);
  const low = top + 1;
  pos.push(0, HEAD[0][0], -0.03);
  if (keep[0]) for (let j = 0; j < seg; j++) idx.push(low, j, (j + 1) % seg);
  return finish(pos, idx);
}
/** Hairline height at angle a: high over the forehead, dropping behind the ears to the nape. */
const hairline = (a) => { const k = Math.abs(a) / Math.PI; return lerp(0.196, 0.045, smooth(0.3, 0.72, k)) - 0.03 * bump(k, 0.44, 0.05); };

function buildFace(b, o, f) {
  const H = B.headG, skin = o.skin;
  const lip = mix(skin, 0x9a4a42, 0.3), dark = shade(skin, 0.62), brow = o.hairColor ?? 0x17110d;
  b.add(headShell(f), skin, SKIN, H);
  // Nose: narrow bridge widening to a rounded tip, with nostril wings.
  const nl = 0.043 * f.noseL, ny = EYE_Y + 0.004, np = 0.017 * f.noseP, nw = 0.0135 * f.noseW;
  b.add(loft([[0, nw * 0.35, 0.004, 0, 0.004], [0.004, nw * 0.8, 0.0105, 0, 0], [0.012, nw * 0.72, 0.012, 0, 0.001], [nl * 0.55, nw * 0.46, 0.010, 0, 0.007 * f.noseP], [nl, nw * 0.4, 0.007, 0, 0.012 * f.noseP]], 10), skin, SKIN, H, 0, ny - nl, -0.093 - np * 0.42);
  for (const s of [-1, 1]) b.ball(shade(skin, 0.94), SKIN, H, s * nw * 0.78, ny - nl + 0.006, -0.0955, 0.0052 * f.noseW, 0.0058, 0.0085);
  // Mouth: two tapered lips on a curve; a smile lifts the corners slightly.
  const mw = 0.0235 * f.mouthW, my = 0.053, mz = -0.0945, up = o.face === 'smile' ? 0.0035 : o.face === 'stern' || o.face == null ? -0.0018 : 0;
  const lips = (th, dy, col) => {
    const R = []; for (let i = 0; i <= 6; i++) { const t = i / 6 * 2 - 1; R.push([t * mw, Math.max(0.0006, th * (1 - t * t * 0.92)), 0.0055 * (1 - t * t * 0.7), -(dy * (1 - t * t) + up * t * t), 0.011 * t * t]); }
    b.add(loft(R, 7, 1), col, SKIN, H, 0, my, mz, 1, 1, 1, 0, 0, -Math.PI / 2);
  };
  lips(0.0036 * f.lips, 0.0032, shade(lip, 0.9)); lips(0.0044 * f.lips, -0.0040, lip);
  b.add(loft([[-mw * 0.94, 0.0004, 0.004, -up, 0.0105], [0, 0.0009, 0.005, 0, 0], [mw * 0.94, 0.0004, 0.004, -up, 0.0105]], 6), shade(lip, 0.4), SKIN, H, 0, my - 0.0004, mz - 0.0012, 1, 1, 1, 0, 0, -Math.PI / 2);
  for (const s of [-1, 1]) {
    const ex = s * 0.033 * f.eyeGap;
    // Ear: outer rim and a darker inner bowl.
    b.ball(skin, SKIN, H, s * 0.081 * f.width, 0.118, 0.012, 0.009, 0.029 * f.ears, 0.017 * f.ears, true, 0.15, s * 0.35, s * -0.12);
    b.ball(dark, SKIN, H, s * 0.0865 * f.width, 0.121, 0.008, 0.0055, 0.017 * f.ears, 0.009, false, 0.15, s * 0.35, 0);
    // Eyelids frame a small, natural eye.
    b.ball(shade(skin, 0.86), SKIN, H, ex, EYE_Y + 0.0062 * f.eye, -0.0815, 0.0165, 0.0058, 0.0115, false, 0, 0, s * f.tilt);
    b.ball(shade(skin, 0.9), SKIN, H, ex, EYE_Y - 0.0074 * f.eye, -0.081, 0.0145, 0.0045, 0.0105, false, 0, 0, s * f.tilt);
    // Brow: tapered toward the temple.
    const by = EYE_Y + 0.0205, bt = 0.0031 * f.browT, ang = o.face === 'smile' ? 0.03 : -0.13;
    if (o.hat !== 'balaclava') b.add(loft([[-0.015, bt * 0.9, 0.003, 0, 0], [-0.004, bt, 0.0035, -0.001, -0.0015], [0.009, bt * 0.75, 0.003, -0.0008, 0.002], [0.0185, bt * 0.25, 0.002, 0.003, 0.0085]], 6, 1), brow, HAIR, H, ex, by, -0.0955, s, 1, 1, 0, 0, -s * (Math.PI / 2) + s * -ang);
    if (f.lines > 0.3 && !lo()) b.ball(shade(skin, 0.74), SKIN, H, s * 0.031, 0.068, -0.0855, 0.0016, 0.013 * f.lines + 0.004, 0.003, false, 0, 0, s * 0.42);
  }
  // Eyeballs ride on their own bone so they can blink.
  if (o.glasses !== 'shades') for (const s of [-1, 1]) {
    const ex = s * 0.033 * f.eyeGap;
    b.ball(0xe4ded4, HARD, B.eyes, ex, EYE_Y - 0.0006, -0.0815, 0.0132, 0.0074 * f.eye, 0.0095, true, 0, 0, s * f.tilt);
    b.ball(o.eyeColor ?? 0x3a2214, HARD, B.eyes, ex, EYE_Y - 0.0002, -0.0888, 0.0056, 0.0062 * f.eye, 0.0032);
    b.ball(0x080605, HARD, B.eyes, ex, EYE_Y - 0.0002, -0.0911, 0.0027, 0.003, 0.0014);
  }
}

// ------------------------------------------------------------------ hair, beards, hats
function buildHead(b, o, f) {
  const H = B.headG;
  const hair = o.hairColor ?? 0x17110d;
  buildFace(b, o, f);
  const cut = (th, line = hairline, soft = 0.014) => (y, a) => { const d = y - line(a); return d < -0.004 ? -0.004 : lerp(-0.003, th(y, a), smooth(-0.004, soft, d)); };
  const covered = ['beanie', 'cap', 'capBack', 'helmet', 'ushanka', 'peaked'].includes(o.hat);
  // A hat still shows close-cropped hair around the back and sides.
  if (covered && !o.shaved) b.add(headShell(f, cut((y) => (y > 0.17 ? -0.003 : 0.0025))), hair, HAIR, H);
  const beard = (th, top, color = hair) => b.add(headShell(f, (y, a) => {
    // Runs under the lower lip, up along the jaw and into the sideburns.
    const side = Math.abs(a), lim = lerp(lerp(0.036, top, smooth(0.3, 0.62, side)), 0.125, smooth(1.0, 1.35, side));
    const d = Math.min(lim - y, (1.66 - side) * 0.05);
    return d < -0.012 ? -0.004 : lerp(-0.0025, th, smooth(-0.006, 0.01, d));
  }), color, HAIR, H);
  const tache = () => { for (const s of [-1, 1]) b.add(loft([[0, 0.0036, 0.004], [0.012, 0.0034, 0.004, 0.001, 0.003], [0.026, 0.001, 0.002, 0.005, 0.011]], 6, 1), hair, HAIR, H, 0, 0.0665, -0.0965, s, 1, 1, 0, 0, -s * (Math.PI / 2)); };
  if (o.beard === 'beard') { beard(0.009, 0.062); tache(); }
  if (o.beard === 'stubble') beard(0.0014, 0.066, mix(o.skin, hair, 0.45));
  if (o.beard === 'mustache') tache();
  if (o.beard === 'goatee') { tache(); b.ball(hair, HAIR, H, 0, 0.022, -0.09, 0.017, 0.017, 0.011, true); }

  const hc = (d) => o.hatColor ?? d;
  switch (o.hat) {
    case 'short': b.add(headShell(f, cut((y) => 0.007 + 0.006 * smooth(0.15, 0.24, y))), hair, HAIR, H); break;
    case 'fade': b.add(headShell(f, cut((y) => 0.0015 + 0.022 * smooth(0.165, 0.215, y))), hair, HAIR, H); break;
    case 'afro': b.add(headShell(f, cut((y, a) => 0.02 + 0.034 * smooth(0.08, 0.2, y) + 0.004 * Math.sin(a * 9) * Math.sin(y * 190), hairline, 0.05)), hair, HAIR, H); break;
    case 'braids':
      b.add(headShell(f, cut((y, a) => 0.005 + 0.004 * Math.abs(Math.sin(a * 7)))), hair, HAIR, H);
      for (let i = 0; i < 7; i++) b.add(loft([[-0.13, 0.004, 0.004], [-0.06, 0.009, 0.009], [0, 0.009, 0.009], [0.03, 0.006, 0.006]], 6), hair, HAIR, H, -0.054 + i * 0.018, 0.09, 0.098 - Math.abs(i - 3) * 0.006);
      break;
    case 'locs':
      b.add(headShell(f, cut((y) => 0.012 + 0.006 * smooth(0.18, 0.25, y))), hair, HAIR, H);
      for (let i = 0; i < 15; i++) {
        const a = 1.25 + (i / 14) * (Math.PI * 2 - 2.5), p = headPoint(0.15, a, f, 0.012), L = 0.12 + 0.02 * Math.sin(i * 2.3);
        b.add(loft([[-L, 0.005, 0.005, p[0] * 0.12, 0.004], [-L * 0.5, 0.0098, 0.0098, p[0] * 0.1, 0.004], [0, 0.0105, 0.0105], [0.04, 0.007, 0.007, -p[0] * 0.18, -p[2] * 0.12]], 6), hair, HAIR, H, p[0], p[1], p[2]);
      }
      break;
    case 'mohawk':
      b.add(headShell(f, cut(() => 0.002)), hair, HAIR, H);
      b.add(headShell(f, (y, a) => { const x = headPoint(y, a, f)[0]; return Math.abs(x) < 0.03 && y > 0.17 ? 0.045 * (1 - Math.abs(x) / 0.03) : -0.004; }), hc(hair), HAIR, H);
      break;
    case 'beanie': {
      const c = hc(0x222222);
      const line = (a) => 0.158 - 0.028 * smooth(0.25, 0.7, Math.abs(a) / Math.PI);
      b.add(headShell(f, (y, a) => (y < line(a) ? -0.004 : 0.012 + 0.012 * smooth(0.2, 0.26, y) + 0.0012 * Math.sin(a * 24))), c, CLOTH, H);
      b.add(headShell(f, (y, a) => { const d = y - line(a); return d < 0 || d > 0.042 ? -0.004 : 0.018 + 0.0014 * Math.sin(a * 24); }), shade(c, 0.78), CLOTH, H);
      if (o.pom) b.ball(o.pom, HAIR, H, 0, 0.302, 0.005, 0.022, 0.02, 0.022, true);
      break;
    }
    case 'cap': case 'capBack': {
      const c = hc(0x333333), back = o.hat === 'capBack', d = back ? 1 : -1;
      const line = (a) => { const k = Math.abs(a) / Math.PI; return lerp(0.172, 0.142, back ? 1 - k : k); };
      b.add(headShell(f, (y, a) => (y < line(a) ? -0.004 : 0.012 + 0.006 * smooth(0.2, 0.25, y))), c, CLOTH, H);
      b.add(loft([[0, 0.07, 0.005, 0, 0], [0.03, 0.076, 0.0045, 0, 0.004], [0.06, 0.06, 0.004, 0, 0.001], [0.076, 0.03, 0.003, 0, -0.003]], 12), shade(c, 0.85), CLOTH, H, 0, back ? 0.158 : 0.176, d * 0.082, 1, 1, 1, d * (Math.PI / 2) + (back ? 0.2 : -0.18));
      b.ball(shade(c, 0.7), CLOTH, H, 0, 0.286, 0.002, 0.006, 0.004, 0.006);
      break;
    }
    case 'peaked': {
      const c = hc(0x3b4a3a);
      b.add(loft([[0.158, 0.093, 0.114, 0, 0.006], [0.196, 0.097, 0.117, 0, 0.004]], 18, 1), 0x8c2226, CLOTH, H);
      b.add(loft([[0.194, 0.099, 0.119, 0, 0.004], [0.226, 0.128, 0.142, 0, -0.002], [0.246, 0.13, 0.146, 0, -0.008], [0.257, 0.1, 0.112, 0, -0.006], [0.26, 0.03, 0.03, 0, -0.004]], 20), c, CLOTH, H, 0, 0, 0, 1, 1, 1, 0.05);
      b.add(loft([[0, 0.074, 0.004], [0.03, 0.07, 0.004, 0, -0.004], [0.052, 0.04, 0.003, 0, -0.01]], 12), 0x14120f, HARD, H, 0, 0.162, -0.092, 1, 1, 1, -Math.PI / 2 - 0.35);
      b.ball(0xc9a03a, HARD, H, 0, 0.208, -0.132, 0.011, 0.014, 0.005);
      break;
    }
    case 'helmet': {
      const c = hc(0x4b5340);
      b.add(loft([[0.128, 0.104, 0.126, 0, 0.012, 2.2], [0.134, 0.109, 0.131, 0, 0.011, 2.2], [0.17, 0.107, 0.128, 0, 0.008, 2.2], [0.21, 0.102, 0.12, 0, 0.005], [0.25, 0.083, 0.098, 0, 0.004], [0.278, 0.05, 0.06, 0, 0.004], [0.289, 0.012, 0.015, 0, 0.004]], 20), c, CAMO, H, 0, 0.006, 0, 1, 1, 1, 0.09);
      b.add(torGeo(0.108, 0.0035), shade(c, 0.6), HARD, H, 0, 0.14, 0.011, 1, 1.2, 1, Math.PI / 2 + 0.09);
      for (const s of [-1, 1]) b.add(loft([[0, 0.004, 0.009, -s * 0.03, 0.028], [0.06, 0.0025, 0.007, -s * 0.004, 0.012], [0.12, 0.0025, 0.007, 0, 0]], 6), 0x26251e, CLOTH, H, s * 0.083, 0.012, -0.03);
      b.add(loft([[-0.036, 0.007, 0.004, 0, 0.004], [0, 0.008, 0.005], [0.036, 0.007, 0.004, 0, 0.004]], 6), 0x26251e, CLOTH, H, 0, 0.001, -0.066, 1, 1, 1, 0, 0, Math.PI / 2);
      if (o.goggles !== false) {
        b.add(torGeo(0.1075, 0.006), 0x1a1a18, CLOTH, H, 0, 0.196, 0.008, 1, 1.18, 1.2, Math.PI / 2 + 0.14);
        b.add(loft([[-0.06, 0.012, 0.008, 0, 0.022], [-0.03, 0.021, 0.013, 0, 0.004, 3], [0, 0.017, 0.013, 0, 0, 3], [0.03, 0.021, 0.013, 0, 0.004, 3], [0.06, 0.012, 0.008, 0, 0.022]], 10), 0x1c1d1c, HARD, H, 0, 0.21, -0.121, 1, 1, 1, 0, 0, Math.PI / 2);
        for (const s of [-1, 1]) b.ball(0x57707c, HARD, H, s * 0.028, 0.211, -0.129, 0.022, 0.014, 0.008, true, 0, s * 0.25);
      }
      break;
    }
    case 'ushanka': {
      const c = hc(0x5a5040), fur = shade(c, 1.3);
      b.add(loft([[0.165, 0.096, 0.118, 0, 0.006], [0.215, 0.1, 0.12, 0, 0.004], [0.262, 0.088, 0.106, 0, 0.004], [0.284, 0.05, 0.06, 0, 0.004], [0.288, 0.01, 0.012, 0, 0.004]], 18), c, CLOTH, H);
      b.add(loft([[0.155, 0.099, 0.12, 0, 0.007], [0.168, 0.112, 0.132, 0, 0.006], [0.205, 0.114, 0.134, 0, 0.004], [0.222, 0.1, 0.12, 0, 0.004]], 18), fur, HAIR, H);
      for (const s of [-1, 1]) b.add(loft([[0, 0.008, 0.02, -s * 0.008, -0.008], [0.03, 0.013, 0.032, 0, 0], [0.09, 0.016, 0.042], [0.125, 0.01, 0.04]], 10), fur, HAIR, H, s * 0.092, 0.05, 0.016);
      b.ball(0xb23a2e, HARD, H, 0, 0.196, -0.133, 0.011, 0.013, 0.005);
      break;
    }
    case 'ghillie': {
      const c = hc(0xd5d9d6);
      b.add(headShell(f, (y, a) => (Math.abs(a) < 0.95 && y < 0.166 && y > 0.03 ? -0.004 : 0.022 + 0.006 * Math.sin(a * 6) * Math.sin(y * 90))), c, CLOTH, H);
      for (let i = 0; i < (lo() ? 8 : 18); i++) { const a = 0.8 + i * 0.27, y = 0.1 + ((i * 7) % 11) * 0.013, p = headPoint(y, a, f, 0.024); b.add(loft([[-0.05, 0.002, 0.002, 0, 0.004], [0, 0.007, 0.004], [0.014, 0.003, 0.002]], 5, 1), i % 2 ? shade(c, 0.86) : c, CLOTH, H, p[0], p[1], p[2], 1, 1, 1, p[2] * -1.5, 0, p[0] * 1.5); }
      break;
    }
    case 'balaclava':
      b.add(headShell(f, (y, a) => (Math.abs(a) < 1.0 && y > 0.106 && y < 0.156 ? -0.004 : 0.0075)), hc(0x23262a), CLOTH, H);
      b.ball(hc(0x23262a), CLOTH, H, 0, 0.09, -0.098, 0.019, 0.022, 0.017, true); // cloth over the nose
      break;
    default: break;
  }
  if (o.glasses === 'round') {
    for (const s of [-1, 1]) {
      b.add(torGeo(0.0195, 0.0016), 0x1b1b1b, HARD, H, s * 0.033 * f.eyeGap, EYE_Y - 0.001, -0.107);
      b.add(loft([[0, 0.0014, 0.0014], [0.1, 0.0014, 0.0014]], 5, 1), 0x1b1b1b, HARD, H, s * 0.052 * f.eyeGap, EYE_Y + 0.004, -0.106, 1, 1, 1, Math.PI / 2, 0, s * -0.3);
    }
    b.add(loft([[-0.0135, 0.0014, 0.0014], [0.0135, 0.0014, 0.0014]], 5, 1), 0x1b1b1b, HARD, H, 0, EYE_Y + 0.003, -0.1085, 1, 1, 1, 0, 0, Math.PI / 2);
  }
  if (o.glasses === 'shades') for (const s of [-1, 1]) {
    b.ball(0x0c0e10, HARD, H, s * 0.031, EYE_Y - 0.002, -0.0985, 0.024, 0.0155, 0.007, true, 0, s * -0.22);
    b.add(loft([[0, 0.0016, 0.0022], [0.095, 0.0016, 0.0022]], 5, 1), 0x0c0e10, HARD, H, s * 0.053, EYE_Y + 0.004, -0.094, 1, 1, 1, Math.PI / 2, 0, s * -0.32);
  }
  if (o.earring) b.ball(0xd9ab35, HARD, H, -0.0855 * f.width, 0.092, 0.004, 0.0042);
}

// ------------------------------------------------------------------ body and clothes
function buildBody(b, o) {
  const T = B.torso, uniform = !!o.uniform, cloth = uniform ? CAMO : CLOTH;
  const top = o.top, pants = o.pants, boots = o.shoes ?? 0x24201c;
  const smile = o.sleeves === 'short';
  const hipBlend = (x, y) => [B.hips, T, smooth(HIP - 0.04, HIP + 0.1, y)];

  // Trousers: seat, then a leg that tapers and bunches over the boot. Weights bend the knee.
  b.add(loft([[HIP - 0.13, 0.06, 0.07], [HIP - 0.09, 0.135, 0.104, 0, 0.006, 2.3], [HIP, 0.158, 0.112, 0, 0.004, 2.3], [HIP + 0.09, 0.148, 0.103, 0, 0, 2.3]], 18), pants, cloth, hipBlend);
  for (const s of [-1, 1]) {
    const leg = s < 0 ? B.legL : B.legR, shin = s < 0 ? B.shinL : B.shinR, knee = HIP - THIGH, x = s * 0.092;
    const w = (px, y) => (y > knee + 0.1 ? [leg, B.hips, smooth(HIP - 0.1, HIP + 0.02, y) * 0.75] : [leg, shin, smooth(knee + 0.055, knee - 0.055, y)]);
    b.add(loft([
      [0.205, 0.052, 0.058, 0, 0.004, 2, 0.75], [0.225, 0.066, 0.073, 0, 0.006], [0.27, 0.061, 0.071, 0, 0.012], [0.38, 0.063, 0.075, 0, 0.014, 2, 1.04],
      [knee - 0.04, 0.056, 0.064, 0, 0.002, 2, 0.9], [knee, 0.06, 0.068, 0, -0.006], [knee + 0.05, 0.06, 0.067, 0, -0.002, 2, 0.93], [0.66, 0.07, 0.079, 0, -0.003],
      [0.78, 0.079, 0.09, s * 0.002], [0.88, 0.082, 0.098, s * -0.002], [HIP + 0.02, 0.06, 0.08, s * -0.012],
    ], 14), pants, cloth, w, x);
    if (uniform) { // knee pads and cargo pockets
      b.add(loft([[knee - 0.055, 0.03, 0.012], [knee - 0.02, 0.045, 0.02, 0, 0, 3], [knee + 0.03, 0.044, 0.02, 0, 0, 3], [knee + 0.06, 0.028, 0.011]], 10), 0x2a2b25, HARD, (px, y) => [leg, shin, smooth(knee + 0.055, knee - 0.055, y)], x, 0, -0.062);
      b.add(loft([[0.62, 0.012, 0.05, 0, 0, 5], [0.63, 0.018, 0.056, 0, 0, 5], [0.72, 0.017, 0.055, 0, 0, 5], [0.735, 0.01, 0.05, 0, 0, 5]], 10, 1), shade(pants, 0.88), cloth, leg, x + s * 0.073);
    }
    // Boot: shaft, foot, sole and toe cap.
    b.add(loft([[0.05, 0.044, 0.058, 0, 0.008], [0.1, 0.043, 0.052, 0, 0.008], [0.16, 0.05, 0.057, 0, 0.01], [0.232, 0.056, 0.062, 0, 0.01, 2, 0.85]], 12), boots, HARD, shin, x);
    b.add(loft([[-0.075, 0.026, 0.024, 0, 0.004], [-0.055, 0.04, 0.043, 0, 0.012], [0, 0.043, 0.05, 0, 0.02], [0.07, 0.043, 0.037, s * 0.003, 0.004], [0.13, 0.049, 0.03, s * 0.005, -0.003], [0.175, 0.042, 0.026, s * 0.003, -0.007], [0.2, 0.018, 0.013, 0, -0.014]], 12), boots, HARD, shin, x, 0.05, 0, 1, 1, 1, -Math.PI / 2);
    b.add(loft([[-0.082, 0.03, 0.012, 0, 0, 3], [-0.04, 0.043, 0.0125, 0, 0, 3], [0.03, 0.041, 0.0125, s * 0.003, 0, 3], [0.13, 0.054, 0.0125, s * 0.005, 0, 3], [0.19, 0.038, 0.012, s * 0.002, 0.002, 3], [0.208, 0.014, 0.008, 0, 0.004, 3]], 12), o.shoes ? shade(o.shoes, 0.55) : 0x12100e, HARD, shin, x, 0.0125, 0, 1, 1, 1, -Math.PI / 2);
  }

  // Jacket: tapers from the shoulders to the waist, flares at the hem.
  const y = (v) => HIP + v;
  b.add(loft([
    [y(-0.075), 0.15, 0.108, 0, 0.004, 2.3, 0.7], [y(-0.07), 0.169, 0.123, 0, 0.004, 2.4, 0.9], [y(0.02), 0.164, 0.12, 0, 0.002, 2.4], [y(0.1), 0.152, 0.11, 0, 0, 2.3, 0.93],
    [y(0.2), 0.163, 0.118, 0, -0.002, 2.4], [y(0.32), 0.18, 0.131, 0, -0.004, 2.5], [y(0.42), 0.19, 0.127, 0, 0.002, 2.4], [y(0.485), 0.187, 0.105, 0, 0.01, 2.2],
    [y(0.52), 0.152, 0.088, 0, 0.014], [y(0.548), 0.1, 0.076, 0, 0.014], [y(0.57), 0.068, 0.064, 0, 0.01],
  ], 22), top, cloth, hipBlend);
  // Neck, collar, zip and chest pockets.
  const neckW = (px, py) => [T, B.headG, smooth(y(0.55), y(0.66), py)];
  b.add(loft([[y(0.5), 0.062, 0.062, 0, 0.014], [y(0.57), 0.053, 0.055, 0, 0.012], [y(0.68), 0.052, 0.056, 0, 0.012]], 12), shade(o.skin, 0.88), SKIN, neckW);
  b.add(loft([[y(0.515), 0.092, 0.088, 0, 0.006], [y(0.545), 0.08, 0.079, 0, 0.004], [y(0.58), 0.07, 0.072, 0, 0.008], [y(0.592), 0.066, 0.067, 0, 0.01, 2, 0.7]], 14), shade(top, 0.82), cloth, T);
  b.add(loft([[y(-0.06), 0.005, 0.004, 0, -0.119], [y(0.1), 0.005, 0.004, 0, -0.11], [y(0.32), 0.005, 0.004, 0, -0.135], [y(0.42), 0.005, 0.004, 0, -0.126], [y(0.5), 0.004, 0.004, 0, -0.092]], 6), shade(top, 0.5), CLOTH, hipBlend);
  if (!o.vest) for (const s of [-1, 1]) b.add(loft([[-0.036, 0.03, 0.006, 0, 0, 5], [-0.03, 0.034, 0.009, 0, 0, 5], [0.026, 0.034, 0.009, 0, 0, 5], [0.034, 0.031, 0.006, 0, 0, 5]], 10, 1), shade(top, 0.86), cloth, T, s * 0.085, y(0.335), -0.121, 1, 1, 1, 0, s * -0.28);
  // Belt
  b.add(loft([[y(-0.005), 0.168, 0.124, 0, 0.002, 2.4], [y(0.002), 0.171, 0.127, 0, 0.002, 2.4], [y(0.034), 0.168, 0.124, 0, 0.002, 2.4], [y(0.04), 0.16, 0.117, 0, 0.002, 2.4]], 20, 1), 0x231d18, HARD, hipBlend);
  b.add(loft([[-0.018, 0.022, 0.004, 0, 0, 5], [0.018, 0.022, 0.004, 0, 0, 5]], 8, 1), 0x8d8258, HARD, hipBlend, 0, y(0.018), -0.127);

  if (o.vest) { // plate carrier with magazine pouches and shoulder straps
    const v = o.vest, S = (pts) => loft(pts, 20);
    b.add(S([[y(0.12), 0.152, 0.118, 0, -0.002, 2.8, 0.8], [y(0.135), 0.172, 0.142, 0, -0.004, 2.9], [y(0.3), 0.194, 0.158, 0, -0.006, 2.9], [y(0.4), 0.184, 0.153, 0, 0, 2.9], [y(0.455), 0.142, 0.133, 0, 0.004, 2.8], [y(0.465), 0.11, 0.1, 0, 0.004, 2.6, 0.8]]), v, CLOTH, T);
    for (const s of [-1, 1]) b.add(loft([[-0.09, 0.024, 0.008, 0, 0, 4], [-0.03, 0.025, 0.009, 0, 0, 4], [0.04, 0.025, 0.009, 0, 0, 4], [0.1, 0.022, 0.008, 0, 0, 4]], 8, 1), shade(v, 0.85), CLOTH, T, s * 0.092, y(0.497), 0.004, 1, 1, 1, Math.PI / 2, s * 0.32);
    for (const x of [-0.092, -0.031, 0.031, 0.092]) {
      const z = -0.153 + Math.abs(x) * 0.17;
      b.add(loft([[0, 0.022, 0.013, 0, 0, 5], [0.008, 0.027, 0.019, 0, 0, 5], [0.085, 0.026, 0.018, 0, 0, 5], [0.098, 0.022, 0.013, 0, 0, 5]], 10, 1), shade(v, 0.8), CLOTH, T, x, y(0.15), z, 1, 1, 1, 0, -x * 2.4);
      b.add(loft([[0.068, 0.028, 0.021, 0, 0, 5], [0.104, 0.027, 0.02, 0, 0, 5]], 10, 1), shade(v, 1.25), CLOTH, T, x, y(0.15), z, 1, 1, 1, 0, -x * 2.4);
    }
    b.add(loft([[0, 0.022, 0.014, 0, 0, 4], [0.1, 0.022, 0.014, 0, 0, 4]], 8, 1), 0x1b1d1a, HARD, T, -0.105, y(0.33), -0.142, 1, 1, 1, 0, 0.3);
    b.add(loft([[0, 0.004, 0.004], [0.13, 0.0025, 0.0025]], 5, 1), 0x111211, HARD, T, -0.118, y(0.42), -0.138);
  }
  if (o.backpack) {
    const c = o.backpack;
    b.add(loft([[0, 0.1, 0.05, 0, 0, 3.5, 0.85], [0.02, 0.13, 0.072, 0, 0, 3.2], [0.18, 0.135, 0.078, 0, 0.004, 3.2], [0.31, 0.12, 0.066, 0, 0, 3], [0.36, 0.075, 0.035, 0, -0.01]], 16), c, CLOTH, T, 0, y(0.12), 0.188);
    b.add(loft([[0, 0.075, 0.018, 0, 0, 4], [0.015, 0.088, 0.027, 0, 0, 4], [0.11, 0.086, 0.026, 0, 0, 4], [0.13, 0.07, 0.016, 0, 0, 4]], 12, 1), shade(c, 0.8), CLOTH, T, 0, y(0.15), 0.262);
    for (const s of [-1, 1]) b.add(loft([[-0.03, 0.016, 0.006, s * 0.062, 0.02, 4], [0.05, 0.016, 0.006, s * 0.052, -0.07, 4], [0.14, 0.016, 0.006, s * 0.012, -0.12, 4], [0.24, 0.016, 0.006, 0, -0.133, 4], [0.34, 0.016, 0.006, 0, -0.112, 4], [0.395, 0.016, 0.008, 0, -0.05, 4], [0.4, 0.016, 0.008, 0, 0.06, 4]], 8), shade(c, 0.65), CLOTH, T, s * 0.1, y(0.13), 0);
  }
  if (o.band) { // scarf: wrapped twice, one end loose
    b.add(torGeo(0.076, 0.024), o.band, CLOTH, T, 0, y(0.565), 0.006, 1.05, 1.1, 1.15, Math.PI / 2 + 0.16);
    b.add(torGeo(0.07, 0.021), shade(o.band, 0.85), CLOTH, T, 0, y(0.592), 0.008, 1.05, 1.1, 1, Math.PI / 2 - 0.1);
    b.add(loft([[0, 0.026, 0.006, 0.008, 0, 3], [0.09, 0.027, 0.009, 0.002, -0.005, 3], [0.17, 0.021, 0.013, 0, 0.02, 2.5]], 8), o.band, CLOTH, T, 0.05, y(0.385), -0.14, 1, 1, 1, 0, 0, 0.1);
  }
  if (o.chain && !o.band) b.add(torGeo(0.083, 0.0034), 0xd9ab35, HARD, T, 0, y(0.48), -0.06, 1, 1.25, 1, Math.PI / 2 - 0.62);
  if (o.hood) b.add(torGeo(0.085, 0.032), shade(top, 0.9), cloth, T, 0, y(0.54), 0.05, 1.1, 0.9, 1, Math.PI / 2 + 0.3);

  // Arms: one continuous sleeve from shoulder to wrist, blended at the shoulder and elbow.
  for (const s of [-1, 1]) {
    const arm = s < 0 ? B.armL : B.armR, fore = s < 0 ? B.foreL : B.foreR;
    const sx = s * SHOULDER[0], sy = HIP + SHOULDER[1], el = sy - UPPER;
    const w = (px, py) => (py > el + 0.1 ? [arm, T, smooth(sy - 0.03, sy + 0.06, py) * 0.8] : [arm, fore, smooth(el + 0.045, el - 0.045, py)]);
    const sleeve = [[sy + 0.034, 0.012, 0.02, -s * 0.045], [sy + 0.028, 0.03, 0.04, -s * 0.03], [sy + 0.012, 0.047, 0.055, -s * 0.014], [sy - 0.014, 0.057, 0.063, -s * 0.004], [sy - 0.05, 0.0605, 0.066], [sy - 0.12, 0.054, 0.06, 0, 0, 2, 1.04]];
    if (smile) {
      b.add(loft([...sleeve, [sy - 0.17, 0.056, 0.061], [sy - 0.175, 0.045, 0.05, 0, 0, 2, 0.6]].reverse(), 12), top, cloth, w, sx);
      b.add(loft([[el - 0.225, 0.023, 0.028], [el - 0.09, 0.037, 0.04], [el, 0.038, 0.042], [el + 0.1, 0.044, 0.047], [el + 0.16, 0.04, 0.043]], 10), o.skin, SKIN, w, sx);
    } else {
      b.add(loft([...sleeve, [el + 0.03, 0.048, 0.054, 0, 0, 2, 0.92], [el, 0.05, 0.054, 0, 0.003], [el - 0.07, 0.047, 0.051, 0, 0, 2, 1.03], [el - 0.18, 0.038, 0.042], [el - 0.215, 0.04, 0.044, 0, 0, 2, 0.8], [el - 0.222, 0.03, 0.034, 0, 0, 2, 0.6]].reverse(), 12), top, cloth, w, sx);
    }
    // Hand: tapered palm, four gently curled fingers and a thumb.
    const g = o.gloves ?? o.skin, k = o.gloves ? CLOTH : SKIN, gs = o.gloves ? 1.1 : 1;
    b.add(loft([[-0.345, 0.012 * gs, 0.034 * gs, 0, -0.002, 2.6], [-0.325, 0.0155 * gs, 0.04 * gs, 0, -0.002, 2.6], [-0.27, 0.0175 * gs, 0.037 * gs, 0, 0, 2.4], [-0.235, 0.021 * gs, 0.026 * gs], [-0.205, 0.023 * gs, 0.027 * gs]], 10), g, k, fore, sx, el);
    if (lo()) b.add(loft([[-0.41, 0.008, 0.02, -s * 0.03, -0.002], [-0.38, 0.013, 0.033, -s * 0.014], [-0.335, 0.014, 0.036]], 7), g, k, fore, sx, el);
    else for (let i = 0; i < 4; i++) {
      const L = [0.062, 0.071, 0.066, 0.052][i], z = -0.029 + i * 0.0185;
      b.add(loft([[-L, 0.005 * gs, 0.005 * gs, -s * 0.03], [-L * 0.75, 0.0078 * gs, 0.0076 * gs, -s * 0.021], [-L * 0.4, 0.0088 * gs, 0.0086 * gs, -s * 0.007], [0.012, 0.0095 * gs, 0.009 * gs]], 6, 1), g, k, fore, sx, el - 0.337, z);
    }
    b.add(loft([[-0.062, 0.005 * gs, 0.006 * gs, -s * 0.012, -0.012], [-0.04, 0.0092 * gs, 0.0095 * gs, -s * 0.008, -0.008], [0, 0.012 * gs, 0.0125 * gs], [0.022, 0.009 * gs, 0.011 * gs, 0, 0.01]], 7), g, k, fore, sx - s * 0.006, el - 0.282, -0.036);
  }
  if (o.band2) b.add(loft([[-0.024, 0.056, 0.061], [-0.018, 0.0605, 0.0655], [0.018, 0.0615, 0.0665], [0.024, 0.057, 0.063]], 12, 1), o.band2, CLOTH, B.armL, -SHOULDER[0], HIP + SHOULDER[1] - 0.11);
}

// ------------------------------------------------------------------ assembly
const geoCache = new Map();
let faceN = 0;

/**
 * Build a character. opts: {skin, top, pants, hat, hatColor, hairColor, eyeColor, band, band2,
 * vest, hood, uniform (camouflage + knee pads), face:'smile'|'calm'|'stern' (expression),
 * faceShape (a FACES key or a partial face object), sleeves:'short'|'long', glasses:'round'|'shades',
 * beard:'beard'|'goatee'|'mustache'|'stubble', chain, earring, backpack, shoes, pom, height}
 */
export function makeHumanoid(opts) {
  const o = { ...opts };
  if (!o.faceShape) o.faceShape = o.uniform ? SOLDIER_FACES[faceN++ % SOLDIER_FACES.length] : 'soft';
  const root = new THREE.Group();
  const node = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const body = node(root, 0, 0, 0); // tilts when downed, bobs when walking
  const hips = node(body, 0, HIP, 0);
  const torso = node(body, 0, HIP, 0);
  const headG = node(torso, 0, HEAD_Y, 0);
  const eyes = node(headG, 0, EYE_Y * HEAD_SCALE, 0);
  const armL = node(torso, -SHOULDER[0], SHOULDER[1], 0), armR = node(torso, SHOULDER[0], SHOULDER[1], 0);
  const foreL = node(armL, 0, -UPPER, 0), foreR = node(armR, 0, -UPPER, 0);
  const legL = node(hips, -0.092, 0, 0), legR = node(hips, 0.092, 0, 0);
  const shinL = node(legL, 0, -THIGH, 0), shinR = node(legR, 0, -THIGH, 0);
  const gunPivot = node(torso, 0.11, 0.5, -0.33);
  const parts = { root, body, hips, torso, headG, eyes, armL, armR, foreL, foreR, legL, legR, shinL, shinR, gunPivot };

  const { height, ...look } = o;
  const key = JSON.stringify(look);
  parts.look = look; parts.key = key; parts.far = 0;
  const geo = bodyGeometry(look, key, 0);
  if (height) root.scale.setScalar(height);
  const mesh = new THREE.SkinnedMesh(geo, characterMaterial());
  root.add(mesh);
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const bones = BONES.map((n) => parts[n]);
  mesh.bind(new THREE.Skeleton(bones, bones.map((q) => new THREE.Matrix4().multiplyMatrices(inv, q.matrixWorld).invert())), new THREE.Matrix4());
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.1); // covers every pose
  mesh.castShadow = true; mesh.receiveShadow = false;
  parts.mesh = mesh;
  parts.seed = Math.random() * 100;
  root.userData.parts = parts;
  return root;
}
const HEAD_SCALE = 1.08;

/** Mesh for a look (far: 0 full, 1 simplified, 2 distant), built once and shared by everyone who wears it. */
function bodyGeometry(o, key, far) {
  simple = far > 0;
  const k = (settings.lowQuality ? 'L' : 'H') + 'NFD'[far] + key;
  let geo = geoCache.get(k);
  if (!geo) {
    const b = new Builder();
    buildBody(b, o);
    b.origin = [0, HIP + HEAD_Y, 0]; b.scale = HEAD_SCALE;
    const f = { ...FACE, ...(typeof o.faceShape === 'string' ? FACES[o.faceShape] : o.faceShape) };
    const n0 = b.parts.length;
    buildHead(b, o, f);
    // Face length stretches the whole head, hats included, so nothing comes loose.
    const st = new THREE.Matrix4().makeTranslation(0, b.origin[1], 0).multiply(new THREE.Matrix4().makeScale(1, f.long, 1)).multiply(new THREE.Matrix4().makeTranslation(0, -b.origin[1], 0));
    for (let i = n0; i < b.parts.length; i++) b.parts[i].m.premultiply(st);
    geoCache.set(k, geo = b.build(settings.lowQuality ? [0, 0.03, 0.07][far] : 0));
  }
  simple = false;
  return geo;
}

/** Swap to the lighter mesh when nobody is close enough to tell. dist: metres to the nearest camera. */
export function humanoidDetail(model, dist) {
  const p = model.userData.parts, [a, b] = settings.lowQuality ? [6, 14] : [15, Infinity];
  const far = dist > b - (p.far > 1 ? 2 : 0) ? 2 : dist > a - (p.far ? 2 : 0) ? 1 : 0;
  if (far === p.far) return;
  p.far = far;
  p.mesh.geometry = bodyGeometry(p.look, p.key, far);
}

/** Free a character's per-instance GPU data (its bone texture). */
export function disposeHumanoid(model) { model.userData.parts?.mesh.skeleton.dispose(); }

// ------------------------------------------------------------------ posing
// Where the hands go on each gun, relative to the gun's origin: [right], [left].
const GRIPS = {
  ak74: [[0, -0.08, 0.14], [0, -0.03, -0.24]], rpk: [[0, -0.08, 0.14], [0, -0.03, -0.24]], pkm: [[0, -0.08, 0.16], [0, -0.05, -0.2]],
  svd: [[0, -0.07, 0.16], [0, -0.04, -0.22]], makarov: [[0, -0.06, 0.05], [-0.03, -0.075, 0.04]], rpg: [[0, -0.08, 0.02], [0, -0.09, -0.13]],
  shovel: [[0, 0, 0.12], [0, 0, -0.16]], mp133: [[0, -0.045, 0.12], [0, -0.035, -0.31]],
};
const PIVOTS = { makarov: [0.03, 0.53, -0.47], rpg: [0.16, 0.6, -0.12] };
const STANCE = 0.5; // how far the chest turns side-on behind a rifle

const _t = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3(), _x = new THREE.Vector3(), _pole = new THREE.Vector3();
const _m = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0);
/** Two-bone reach: point an arm so its palm lands on `target` (torso space), elbow toward pole. */
function reach(arm, fore, target, px, py, pz) {
  _d.subVectors(target, arm.position);
  const D = Math.min(UPPER + FORE - 0.004, Math.max(0.12, _d.length()));
  _d.normalize();
  _pole.set(px, py, pz).addScaledVector(_d, -(_d.x * px + _d.y * py + _d.z * pz)).normalize();
  const ca = (UPPER * UPPER + D * D - FORE * FORE) / (2 * UPPER * D);
  _u.copy(_d).multiplyScalar(ca).addScaledVector(_pole, Math.sqrt(Math.max(0, 1 - ca * ca)));
  _n.copy(_d).addScaledVector(_u, -_d.dot(_u)).normalize(); // the way the forearm folds
  if (_n.lengthSq() < 0.5) _n.copy(_pole).negate();
  _u.negate(); _n.negate();
  _x.crossVectors(_u, _n);
  arm.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _u, _n));
  const ce = (UPPER * UPPER + FORE * FORE - D * D) / (2 * UPPER * FORE);
  fore.rotation.set(Math.PI - Math.acos(Math.min(1, Math.max(-1, ce))), 0, 0);
}

export function setHeldGunMesh(model, type, gun) {
  const p = model.userData.parts;
  if (p.gun) { p.gunPivot.remove(p.gun); p.gun = null; }
  p.gunType = type;
  if (!gun) return;
  gun.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  p.gunPivot.add(gun);
  p.gun = gun;
}

/** Pose a humanoid. state: {move (0..1), t, aiming, aimPitch, crouch, downed, dead, deadT, reviving, surrender, roll, wave} */
export function animateHumanoid(model, s) {
  const p = model.userData.parts;
  const now = performance.now() / 1000 + p.seed;
  const ph = s.t * 9, S = Math.sin(ph), C = Math.cos(ph), mv = s.move, idle = 1 - mv;
  const flat = s.downed || s.dead;
  const armed = p.gun && p.gunPivot.visible && !s.surrender && !s.reviving && !flat && !s.roll;

  // Legs: thighs swing, the knee folds as each foot comes through.
  const stand = 0.05 * idle;
  p.legL.rotation.set(S * 0.72 * mv + 0.12 * mv + stand, 0, -0.05 * idle);
  p.legR.rotation.set(-S * 0.72 * mv + 0.12 * mv - stand, 0, 0.05 * idle);
  p.shinL.rotation.set(-(0.16 + Math.max(0, C) * 1.05) * mv - stand, 0, 0);
  p.shinR.rotation.set(-(0.16 + Math.max(0, -C) * 1.05) * mv - stand * 0.2, 0, 0);
  let lean = -0.14 * mv;
  if (s.crouch) {
    p.legL.rotation.x = 1.6 + S * 0.35 * mv; p.shinL.rotation.x = -1.62 + S * 0.2 * mv;
    p.legR.rotation.x = 0.5 - S * 0.35 * mv; p.shinR.rotation.x = -2.05;
    lean = -0.24;
  }
  if (s.reviving) {
    p.legL.rotation.x = 1.7; p.shinL.rotation.x = -1.7; p.legR.rotation.x = 0.45; p.shinR.rotation.x = -2.0;
    lean = -0.55;
  }
  // Drop the hips so the lower foot (or knee) stays planted on the ground.
  const drop = (l, k) => Math.max(THIGH * Math.cos(l) - 0.02, THIGH * Math.cos(l) + SHIN * Math.cos(l + k));
  const hipY = Math.max(drop(p.legL.rotation.x, p.shinL.rotation.x), drop(p.legR.rotation.x, p.shinR.rotation.x)) + (HIP - THIGH - SHIN) + Math.abs(C) * 0.02 * mv;
  p.hips.position.y = p.torso.position.y = hipY;
  p.body.position.set(0, 0, 0); p.body.rotation.set(0, 0, 0);
  p.hips.rotation.set(0, S * 0.12 * mv, C * 0.03 * mv);

  // Chest: breathing, counter-twist against the hips, side-on behind a rifle.
  const breathe = Math.sin(now * 1.9) * (0.3 + 0.7 * idle) * 0.012;
  p.torso.scale.set(1 + breathe * 0.4, 1 + breathe * 0.3, 1 + breathe);
  const side = armed && p.gunType !== 'makarov' ? -STANCE : 0;
  p.torso.rotation.set(lean, side - S * (armed ? 0.05 : 0.18) * mv, C * -0.025 * mv + Math.sin(now * 0.6) * 0.012 * idle, 'YXZ');

  // Head: stays level, glances around when idle, tucks toward the sights when aiming.
  const look = armed ? 0 : Math.sin(now * 0.43) * Math.sin(now * 0.19) * 0.4 * idle;
  p.headG.rotation.set(-lean * 0.8 + (armed ? -0.1 + (s.aimPitch || 0) * 0.5 : Math.sin(now * 0.7) * 0.03 * idle), -p.torso.rotation.y + look, armed ? -0.08 : 0, 'YXZ');
  p.eyes.scale.set(1, (now % (3.1 + (p.seed % 1.7))) < 0.12 || s.dead ? 0.1 : 1, 1);

  if (armed) {
    const pitch = s.aimPitch || 0, ty = p.torso.rotation.y, piv = PIVOTS[p.gunType];
    p.gunPivot.rotation.set(pitch - lean, -ty, 0, 'YXZ');
    if (piv) p.gunPivot.position.set(...piv); else p.gunPivot.position.set(0.1, 0.515, -0.33);
    p.gunPivot.position.y += Math.sin(now * 1.9) * 0.004 + Math.abs(S) * 0.012 * mv;
    p.gunPivot.position.applyAxisAngle(_up, -ty);
    const g = GRIPS[p.gunType] || GRIPS.ak74;
    reach(p.armR, p.foreR, _t.set(...g[0]).applyEuler(p.gunPivot.rotation).add(p.gunPivot.position), 0.75, -1, 0.2);
    reach(p.armL, p.foreL, _t.set(...g[1]).applyEuler(p.gunPivot.rotation).add(p.gunPivot.position), -0.5, -1, 0);
  } else {
    p.armL.rotation.set(-S * 0.75 * mv + 0.05, 0, -0.1 - breathe); p.armR.rotation.set(S * 0.75 * mv + 0.05, 0, 0.1 + breathe);
    p.foreL.rotation.set(0.2 + mv * 0.95, 0, 0); p.foreR.rotation.set(0.2 + mv * 0.95, 0, 0);
  }
  if (s.wave) { p.armR.rotation.set(0.2, 0, 2.3); p.foreR.rotation.set(0, 0, 0.45 + Math.sin(now * 8) * 0.35); }
  if (s.surrender) {
    p.armL.rotation.set(0.25, 0, -2.2); p.armR.rotation.set(0.25, 0, 2.2);
    p.foreL.rotation.set(0, 0, -0.75); p.foreR.rotation.set(0, 0, 0.75);
  }
  if (s.reviving) {
    const k = Math.sin(now * 7) * 0.12;
    p.armL.rotation.set(1.1 + k, 0, 0.1); p.armR.rotation.set(1.1 + k, 0, -0.1);
    p.foreL.rotation.set(0.35, 0, 0); p.foreR.rotation.set(0.35, 0, 0);
  }
  if (p.gun) p.gun.visible = !s.surrender && !s.reviving && !flat;
  if (s.roll) { // tuck and tumble forward about the hips
    p.hips.position.y = p.torso.position.y = 0;
    p.body.position.y = 0.42;
    p.body.rotation.x = -s.roll * Math.PI * 2;
    p.legL.rotation.x = 2.1; p.legR.rotation.x = 1.9; p.shinL.rotation.x = -2.2; p.shinR.rotation.x = -2.1;
    p.torso.rotation.set(-0.7, 0, 0); p.headG.rotation.set(-0.5, 0, 0);
    p.armL.rotation.set(1.3, 0, 0.2); p.armR.rotation.set(1.3, 0, -0.2);
    p.foreL.rotation.set(1.2, 0, 0); p.foreR.rotation.set(1.2, 0, 0);
  }
  if (flat) {
    const k = s.dead ? Math.min(1, (s.deadT || 0) * 3) : 1, side2 = p.seed % 2 > 1 ? 1 : -1;
    p.hips.position.y = p.torso.position.y = HIP;
    p.body.rotation.x = (s.dead ? -1 : 1) * (Math.PI / 2) * k * 0.98;
    p.body.position.set(0, 0.13 * k, (s.dead ? 0.9 : -0.9) * k);
    p.legL.rotation.set(0.05, 0, -0.18 * k); p.legR.rotation.set(s.downed ? 0.9 : 0.05, 0, 0.14 * k);
    p.shinL.rotation.set(-0.1, 0, 0); p.shinR.rotation.set(s.downed ? -1.3 : -0.35 * k, 0, 0);
    p.torso.rotation.set(0, 0, 0.08 * side2 * k); p.headG.rotation.set(0, 0.5 * side2 * k, 0);
    p.armL.rotation.set(s.downed ? 0.5 + Math.sin(s.t * 3) * 0.15 : 0, 0, s.downed ? 0.4 : -2.2 * k);
    p.armR.rotation.set(0, 0, 0.7 * k);
    p.foreL.rotation.set(s.downed ? 1.2 : 0.4, 0, 0); p.foreR.rotation.set(0.5, 0, 0);
  }
}
