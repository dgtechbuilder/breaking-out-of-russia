// Weathered surfaces: cracked concrete, brick under flaking plaster, planks, rusting metal, canvas.
// All of it is worked out in the fragment shader from the object's own position, so big merged walls
// need no textures or UVs, never repeat visibly, and cost no extra draw calls. Phones get the same
// surfaces painted once into a small texture instead: see atlas.js.
import * as THREE from 'three';
import { wind } from './nature.js';

// ------------------------------------------------------------------ noise
// One tiling texture with four channels. RGB are evened out so "> 0.9" means one tenth of the area.
//   R broad patches   G fine grain   B broad patches, different seed   A distance to the nearest crack
const N = 256;
let noise = null;
export function noiseTexture() {
  if (noise) return noise;
  let s = 90210;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const layer = (octaves) => {
    const out = new Float32Array(N * N);
    for (const [cells, amp] of octaves) {
      const g = Float32Array.from({ length: cells * cells }, r), k = cells / N;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = i * k, y = j * k, x0 = x | 0, y0 = y | 0, x1 = (x0 + 1) % cells, y1 = ((y0 + 1) % cells) * cells;
        let u = x - x0, v = y - y0; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        const a = g[y0 * cells + x0], b = g[y0 * cells + x1], c = g[y1 + x0], d = g[y1 + x1];
        out[j * N + i] += amp * ((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v);
      }
    }
    const order = Uint32Array.from(out.keys()).sort((p, q) => out[p] - out[q]);
    order.forEach((p, i) => { out[p] = i / (N * N - 1); });
    return out;
  };
  const R = layer([[5, 0.5], [11, 0.3], [27, 0.18], [64, 0.1]]);
  const G = layer([[40, 0.4], [85, 0.35], [128, 0.25]]);
  const B = layer([[4, 0.5], [9, 0.3], [21, 0.2], [50, 0.1]]);
  // Cracks run along the borders between scattered cells, bent by the broad noise.
  const C = 5, pts = Array.from({ length: C * C }, () => [r(), r()]);
  const px = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = (i / N) * C + (R[k] - 0.5) * 0.35, y = (j / N) * C + (B[k] - 0.5) * 0.35, cx = Math.floor(x), cy = Math.floor(y);
    let d1 = 9, d2 = 9;
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
      const p = pts[((cy + v + C) % C) * C + ((cx + u + C) % C)], d = Math.hypot(cx + u + p[0] - x, cy + v + p[1] - y);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    px[k * 4] = R[k] * 255; px[k * 4 + 1] = G[k] * 255; px[k * 4 + 2] = B[k] * 255; px[k * 4 + 3] = Math.min(1, (d2 - d1) * 4) * 255;
  }
  noise = new THREE.DataTexture(px, N, N);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.generateMipmaps = true; noise.anisotropy = 4; noise.needsUpdate = true;
  return noise;
}

// ------------------------------------------------------------------ surfaces
// height(p): relief, 0 deep .. 1 flush. color(c, p, h): the paint. p is metres across the face,
// sLod fades detail that would shimmer in the distance, sUp is metres above the ground.
const CONCRETE = (panels) => ({
  depth: 0.03,
  glsl: `
float sHeight(vec2 p) {
  vec4 a = sN(p / 3.9), b = sN(p / 0.83 + 0.31);
  float seam = 0.0, near = 0.0;
  ${panels ? `vec2 f = fract(p / vec2(2.0, 1.22)); vec2 e = min(f, 1.0 - f) * vec2(2.0, 1.22);
  float d = min(e.x, e.y); seam = 1.0 - smoothstep(0.012, 0.026, d + (b.g - 0.5) * 0.012); near = 1.0 - smoothstep(0.0, 0.16, d);
  float tie = 1.0 - smoothstep(0.022, 0.03, length(e - vec2(0.3, 0.26)));
  seam = max(seam, tie * 0.8);` : ''}
  float chip = smoothstep(0.87, 0.91, a.r + near * 0.09 + (b.r - 0.5) * 0.1);
  float crack = (1.0 - smoothstep(0.03, 0.1, a.a)) * smoothstep(0.52, 0.62, a.b);
  return 1.0 - seam * 0.6 - chip * (0.75 - b.g * 0.55) - crack * 0.6 * sLod - (1.0 - smoothstep(0.05, 0.12, b.g)) * 0.3 * sLod - b.r * 0.12;
}
vec3 sColor(vec3 c, vec2 p, float h) {
  vec4 a = sN(p / 3.9), b = sN(p / 0.83 + 0.31);
  float near = 0.0;
  ${panels ? `vec2 q = p / vec2(2.0, 1.22), f = fract(q); vec2 e = min(f, 1.0 - f) * vec2(2.0, 1.22);
  near = 1.0 - smoothstep(0.0, 0.16, min(e.x, e.y));
  c *= 0.86 + 0.26 * sHash(floor(q));` : ''}
  c *= 0.8 + 0.22 * a.b + 0.16 * mix(0.5, b.g, sLod);
  float deep = a.r + near * 0.09 + (b.r - 0.5) * 0.1, chip = smoothstep(0.87, 0.91, deep);
  vec3 stone = vec3(0.3, 0.27, 0.235) * (0.55 + 0.9 * b.g);
  ${panels ? `float bar = 1.0 - smoothstep(0.012, 0.02, abs(fract(p.y / 0.24) - 0.5) * 0.24);
  stone = mix(stone, vec3(0.2, 0.075, 0.03) * (0.6 + b.g), bar * smoothstep(0.93, 0.96, deep));` : ''}
  c = mix(c, stone, chip * 0.85);
  c *= 1.0 - 0.6 * (1.0 - smoothstep(0.03, 0.1, a.a)) * smoothstep(0.52, 0.62, a.b);
  float run = sN(vec2(p.x / 1.9, p.y / 17.0)).b;
  c *= 1.0 - 0.22 * smoothstep(0.6, 0.98, run) * sWall;
  return c;
}` });

export const SURFACES = {
  concrete: CONCRETE(true),
  block: CONCRETE(false),
  brick: {
    depth: 0.028,
    glsl: `
const vec2 BR = vec2(0.31, 0.115);
vec3 sBrick(vec2 p, float g) { // xy = brick id, z = inside the brick (0 = mortar)
  vec2 b = p / BR; b.x += 0.5 * mod(floor(b.y), 2.0);
  vec2 f = fract(b), e = min(f, 1.0 - f) * BR;
  return vec3(floor(b), smoothstep(0.004, 0.014, min(e.x, e.y) + (g - 0.5) * 0.009));
}
float sPlaster(vec2 p, vec4 b) { return smoothstep(0.7, 0.725, sN(p / 4.7).r + (b.r - 0.5) * 0.09); }
float sHeight(vec2 p) {
  vec4 b = sN(p / 0.9 + 0.17);
  vec3 k = sBrick(p, b.g);
  float id = sHash(k.xy), body = k.z * (0.62 + 0.3 * id) * step(id, 0.95);
  body = mix(0.65, body, sLod) - b.g * 0.14 * sLod;
  return mix(body, 1.25 - b.r * 0.12, sPlaster(p, b));
}
vec3 sColor(vec3 c, vec2 p, float h) {
  vec4 a = sN(p / 4.7), b = sN(p / 0.9 + 0.17);
  vec3 k = sBrick(p, b.g);
  float id = sHash(k.xy + 7.0);
  vec3 one = mix(c * vec3(0.92, 1.0, 1.08), c * vec3(1.05, 1.2, 1.25), id) * (0.62 + 0.62 * sHash(k.yx + 3.0));
  if (sHash(k.xy) > 0.95) one *= 0.3;
  vec3 brick = mix(vec3(0.2, 0.185, 0.165) * (0.7 + 0.5 * b.g), one * (0.78 + 0.4 * b.g), k.z);
  brick = mix(mix(c, vec3(0.2), 0.2), brick, 0.35 + 0.65 * sLod);
  vec3 pl = vec3(0.36, 0.325, 0.26) * (0.72 + 0.3 * a.b + 0.16 * b.g);
  pl *= 1.0 - 0.5 * (1.0 - smoothstep(0.04, 0.12, a.a)) * sLod;
  c = mix(brick, pl, sPlaster(p, b));
  float run = sN(vec2(p.x / 2.3, p.y / 15.0)).b;
  return c * (1.0 - 0.35 * smoothstep(0.7, 0.96, run) * sWall);
}` },
  siding: {
    depth: 0.022,
    glsl: `
const float BH = 0.21;
vec4 sBoard(vec2 p) { // x = row, y = board id, z = metres to the row edge, w = metres to the board end
  float row = floor(p.y / BH), o = p.x / 2.7 + sHash(vec2(row, 4.0)) * 5.0, f = fract(p.y / BH), g = fract(o);
  return vec4(row, floor(o), min(f, 1.0 - f) * BH, min(g, 1.0 - g) * 2.7);
}
vec4 sGrain(vec2 p, vec4 b) { return sN(vec2(p.x / 2.9 + b.y * 0.37, p.y / 0.42 + b.x * 0.31)); }
float sHeight(vec2 p) {
  vec4 b = sBoard(p), g = sGrain(p, b);
  float gap = smoothstep(0.002, 0.016, min(b.z, b.w) + (g.g - 0.5) * 0.006);
  float split = 1.0 - smoothstep(0.03, 0.11, g.a);
  return mix(0.7, gap * (0.7 + 0.3 * sHash(b.xy)), max(sLod, 0.4)) - (g.g * 0.2 + split * 0.4) * sLod;
}
vec3 sColor(vec3 c, vec2 p, float h) {
  vec4 b = sBoard(p), g = sGrain(p, b), a = sN(p / 5.1);
  float id = sHash(b.xy + 1.0);
  c *= 0.62 + 0.66 * id;
  c = mix(c, vec3(dot(c, vec3(0.4))) * vec3(1.12, 1.06, 0.98), 0.25 + 0.5 * a.b); // sun-bleached grey
  c *= 0.68 + 0.5 * mix(0.5, g.g, sLod) + 0.16 * g.r;
  c *= 1.0 - 0.45 * (1.0 - smoothstep(0.03, 0.11, g.a)) * sLod;
  float nail = (1.0 - smoothstep(0.007, 0.012, length(vec2(b.w - 0.06, b.z - 0.05)))) * sLod;
  c = mix(c, vec3(0.03, 0.02, 0.015), nail);
  return c * mix(0.2, 1.0, mix(0.85, smoothstep(0.002, 0.014, min(b.z, b.w)), max(sLod, 0.4)));
}` },
  grain: { // one piece of timber: the grain follows whichever way the piece is longer
    depth: 0.007,
    long: true,
    glsl: `
vec4 sG(vec2 p) { if (sLong > 0.5) p = p.yx; return sN(vec2(p.x / 0.42, p.y / 3.4)); }
float sHeight(vec2 p) { vec4 g = sG(p); return 1.0 - g.g * 0.45 * sLod - (1.0 - smoothstep(0.03, 0.12, g.a)) * 0.5 * smoothstep(0.5, 0.6, g.b); }
vec3 sColor(vec3 c, vec2 p, float h) {
  vec4 g = sG(p), a = sN(p / 2.3);
  return c * (0.62 + 0.45 * mix(0.5, g.g, sLod) + 0.35 * a.b) * (1.0 - 0.5 * (1.0 - smoothstep(0.03, 0.12, g.a)) * smoothstep(0.5, 0.6, g.b));
}` },
  metal: {
    depth: 0.008,
    glsl: `
float sRust(vec2 p) { return smoothstep(0.86, 0.93, sN(p / 2.7).r + (sN(p / 0.5).g - 0.5) * 0.12); }
float sHeight(vec2 p) { return 1.0 - sRust(p) * (0.3 + 0.6 * sN(p / 0.5).g) - sN(p / 1.3).b * 0.15; }
vec3 sColor(vec3 c, vec2 p, float h) {
  vec4 a = sN(p / 2.7), b = sN(p / 0.5), s = sN(vec2(p.x / 1.7, p.y / 0.16));
  c *= 0.78 + 0.3 * a.b + 0.1 * b.g;
  c = mix(c, c * 1.5 + 0.05, smoothstep(0.93, 0.99, s.g) * 0.5 * sLod); // scratches
  c = mix(c, vec3(0.17, 0.062, 0.022) * (0.6 + 0.9 * b.g), sRust(p) * 0.85);
  float run = sN(vec2(p.x / 1.1, p.y / 9.0)).r;
  return mix(c, c * vec3(0.72, 0.6, 0.5), smoothstep(0.72, 0.97, run) * sWall * 0.8);
}` },
  corrugated: {
    depth: 0.045,
    glsl: `
float sHeight(vec2 p) { return 0.5 + 0.5 * sin(p.x * 34.0) * sLod - sN(p / 0.9).g * 0.1; }
vec3 sColor(vec3 c, vec2 p, float h) {
  vec4 a = sN(p / 3.1), b = sN(p / 0.7);
  float sheet = floor(p.x / 0.924), lap = fract(p.y / 2.2) * 2.2;
  c *= (0.76 + 0.3 * sHash(vec2(sheet, floor(p.y / 2.2)))) * (0.8 + 0.3 * a.b) * (0.8 + 0.2 * sin(p.x * 34.0) * sLod);
  c *= 0.55 + 0.45 * smoothstep(0.0, 0.03, lap);
  return mix(c, vec3(0.15, 0.06, 0.028) * (0.6 + 0.8 * b.g), smoothstep(0.74, 0.9, a.r + (b.g - 0.5) * 0.16) * 0.8);
}` },
  asphalt: {
    depth: 0.012,
    scroll: true,
    glsl: `
float sHeight(vec2 p) { vec4 a = sN(p / 6.1), b = sN(p / 0.7); return 1.0 - b.g * 0.5 * sLod - (1.0 - smoothstep(0.02, 0.07, a.a)) * smoothstep(0.4, 0.55, a.b); }
vec3 sColor(vec3 c, vec2 p, float h) {
  vec4 a = sN(p / 6.1), b = sN(p / 0.7);
  c *= 0.78 + 0.3 * a.r + 0.36 * mix(0.5, b.g, sLod);
  c *= 1.0 - 0.55 * (1.0 - smoothstep(0.02, 0.08, a.a)) * smoothstep(0.4, 0.55, a.b);
  return mix(c, c * 0.62, smoothstep(0.885, 0.895, sN(p / 11.0 + 0.4).b)); // tar patches
}` },
  cloth: {
    depth: 0.03,
    glsl: `
float sHeight(vec2 p) { vec4 a = sN(vec2(p.x / 1.7, p.y / 4.5)); return a.b * 0.9 + 0.1 * sin(p.x * 420.0) * sin(p.y * 420.0) * sLod * sLod; }
vec3 sColor(vec3 c, vec2 p, float h) {
  vec4 a = sN(p / 2.9), b = sN(p / 0.45);
  c *= 0.74 + 0.3 * a.b + 0.2 * mix(0.5, b.g, sLod);
  return mix(c, c * vec3(0.55, 0.5, 0.42), smoothstep(0.72, 0.95, a.r) * 0.7); // damp and dirt
}` },
};

/** Shared GLSL for one surface: noise lookup, hash, sHeight and sColor. */
export const surfaceLib = (kind) => `uniform sampler2D uSn;
float sLod = 1.0, sWall = 1.0, sLong = 0.0;
vec4 sN(vec2 p) { return texture2D(uSn, p); }
float sHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137) + 0.13); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
${SURFACES[kind].glsl}
`;

function surfaceShader(s, kind) {
  const S = SURFACES[kind];
  s.uniforms.uSn = { value: noiseTexture() };
  s.uniforms.uSs = wind.scroll;
  s.vertexShader = 'varying vec3 vSp; varying vec3 vSn; varying float vSy; varying vec2 vSu;\n' + s.vertexShader
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSp = position; vSn = normal; vSu = uv; vSy = (modelMatrix * vec4(position, 1.0)).y;');
  s.fragmentShader = `varying vec3 vSp; varying vec3 vSn; varying float vSy; varying vec2 vSu;
uniform float uSs; vec2 sP, sD;
${surfaceLib(kind)}
` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 n = abs(vSn);
    if (n.y > max(n.x, n.z)) { sP = vSp.xz; sWall = 0.0; }
    else sP = n.x > n.z ? vSp.zy : vSp.xy;
    ${S.long ? `vec2 gp = vec2(dFdx(sP.x), dFdy(sP.x)), gq = vec2(dFdx(sP.y), dFdy(sP.y)), du = vec2(dFdx(vSu.x), dFdy(vSu.x)), dv = vec2(dFdx(vSu.y), dFdy(vSu.y));
    vec2 gu = vec2(du.x * gq.y - du.y * gq.x, du.y * gp.x - du.x * gp.y), gv = vec2(dv.x * gq.y - dv.y * gq.x, dv.y * gp.x - dv.x * gp.y);
    vec2 along = dot(gu, gu) < dot(gv, gv) ? gu : gv; // UVs span 0..1, so the smaller gradient is the longer side
    sLong = step(abs(along.y), abs(along.x));` : ''}
    ${S.scroll ? 'if (sWall < 0.5) sP.y -= uSs;' : ''}
    vec2 fw = fwidth(${S.scroll ? 'vSp.xz' : 'vSp.xy'}) + fwidth(vSp.zy);
    float px = max(fw.x, fw.y);
    sLod = 1.0 - smoothstep(0.012, 0.05, px);
    float e = clamp(px * 0.7, 0.006, 0.05), h = sHeight(sP);
    sD = vec2(sHeight(sP + vec2(e, 0.0)) - h, sHeight(sP + vec2(0.0, e)) - h) / e;
    sD = clamp(sD * ${S.depth.toFixed(3)}, -1.4, 1.4);
    diffuseColor.rgb = sColor(diffuseColor.rgb, sP, h);
    diffuseColor.rgb *= 1.0 - clamp(sD.y * 0.4 - sD.x * 0.15, -0.35, 0.45); // relief still reads in flat light
    ${S.scroll ? '' : `// Mud and damp climb the bottom of everything that stands on the ground.
    float mud = sN(sP / 1.7).b * 0.45;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.062, 0.045), (1.0 - smoothstep(0.02 + mud, 0.3 + mud, vSy)) * 0.55 * sWall);`}
  }`);
  s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec3 q = -vViewPosition, sx = dFdx(q), sy = dFdy(q);
    vec2 dh = vec2(dot(sD, dFdx(sP)), dot(sD, dFdy(sP)));
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1) * faceDirection;
    normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
  }`);
}

/** Give a material a weathered surface. Keeps whatever shader patch it already has (the edge lines). */
export function addSurface(m, kind) {
  const before = m.onBeforeCompile, edged = !!m.userData.edgeU;
  m.onBeforeCompile = function (s, r) { before.call(this, s, r); surfaceShader(s, kind); };
  m.customProgramCacheKey = () => `surface|${kind}|${edged}`;
  return m;
}
