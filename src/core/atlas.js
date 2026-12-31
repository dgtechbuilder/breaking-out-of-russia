// The phone version of the weathered look. Every surface in surface.js is painted once into one small
// layered texture, and every solid prop in the scene shares ONE cheap material that reads it. Paint
// colour, surface and outline travel with the vertices, so a whole level merges into a few draw calls.
import * as THREE from 'three';
import { SURFACES, surfaceLib, noiseTexture } from './surface.js';
import { wind } from './nature.js';

const SIZE = 256, KMAX = 1.6;
// Layer order, and how many metres one tile covers (whole bricks, boards, panels and ridges).
const TILE = {
  concrete: [4, 3.66], block: [3, 3], brick: [2.48, 2.3], siding: [2.7, 2.52], grain: [0.84, 3.4],
  metal: [3, 3], corrugated: [3.696, 4.4], asphalt: [6, 6], cloth: [2.9, 2.9],
};
const KINDS = Object.keys(TILE), PLAIN = KINDS.length, ASPHALT = KINDS.indexOf('asphalt');

// ------------------------------------------------------------------ painting the texture
const uSurf = { value: null };
function arrayTexture(data, size) {
  const t = new THREE.DataArrayTexture(data, size, size, KINDS.length + 1);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/**
 * Paint each surface once. The paint formulas are "colour x K + A": A (rust, mortar, bare stone) goes
 * in RGB as a square root, K in alpha. Read back to memory so any renderer can use it.
 */
let work = null;
function paintNext(renderer) {
  if (!work) { work = { i: 0, data: new Uint8Array(SIZE * SIZE * 4 * (PLAIN + 1)) }; noiseTexture(); return; }
  const { data } = work, i = work.i++, kind = KINDS[i], S = SURFACES[kind], [tx, ty] = TILE[kind];
  const rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false });
  const cam = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const prev = renderer.getRenderTarget(), shadows = renderer.shadowMap.enabled, clear = renderer.autoClear;
  renderer.shadowMap.enabled = false; renderer.autoClear = true;
  quad.material = new THREE.ShaderMaterial({
    uniforms: { uSn: { value: noiseTexture() } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vP; void main() { vP = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vP; ${surfaceLib(kind)}
vec4 paint(vec2 p) {
  float e = 0.012, h = sHeight(p);
  vec2 d = clamp(vec2(sHeight(p + vec2(e, 0.0)) - h, sHeight(p + vec2(0.0, e)) - h) / e * ${S.depth.toFixed(3)}, -1.4, 1.4);
  float relief = 1.0 - clamp(d.y * 0.5 - d.x * 0.25, -0.4, 0.5);
  vec3 a = sColor(vec3(0.0), p, h), k = sColor(vec3(1.0), p, h) - a;
  return vec4(a, dot(k, vec3(0.34))) * relief;
}
void main() { // fade into the opposite edge so the tile repeats without a seam
  vec2 T = vec2(${tx.toFixed(3)}, ${ty.toFixed(3)}), p = vP * T, w = smoothstep(0.86, 1.0, vP);
  vec4 c = mix(mix(paint(p), paint(p - vec2(T.x, 0.0)), w.x), mix(paint(p - vec2(0.0, T.y)), paint(p - T), w.x), w.y);
  gl_FragColor = vec4(sqrt(clamp(c.rgb, 0.0, 1.0)), clamp(c.a / ${KMAX.toFixed(1)}, 0.0, 1.0));
}`,
  });
  renderer.setRenderTarget(rt);
  renderer.render(quad, cam);
  renderer.readRenderTargetPixels(rt, 0, 0, SIZE, SIZE, data.subarray(i * SIZE * SIZE * 4, (i + 1) * SIZE * SIZE * 4));
  quad.material.dispose();
  renderer.setRenderTarget(prev); renderer.shadowMap.enabled = shadows; renderer.autoClear = clear;
  rt.dispose(); quad.geometry.dispose();
  if (work.i < PLAIN) return;
  for (let k = PLAIN * SIZE * SIZE * 4; k < data.length; k += 4) data[k + 3] = 255 / KMAX;
  noiseTexture().dispose();
  uSurf.value = arrayTexture(data, SIZE);
  work = null;
}
/** Finish the painting now, if it isn't done: a stage is about to start. */
export function paintSurfaces(renderer) { while (!uSurf.value) paintNext(renderer); }
/** Paint one surface at a time while the player is in the menus, so starting a stage never waits. */
export function warmSurfaces(renderer, then) {
  if (uSurf.value) { then?.(); return; }
  paintNext(renderer); setTimeout(warmSurfaces, 60, renderer, then);
}

// ------------------------------------------------------------------ the shared material
let shared = null;
export function atlasMaterial() {
  if (shared) return shared;
  const m = shared = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.userData.atlas = true;
  m.onBeforeCompile = (s) => {
    s.uniforms.uSurf = uSurf; s.uniforms.uScroll = wind.scroll;
    s.vertexShader = `attribute vec4 aPaint; attribute vec4 aEdge; uniform float uScroll;
varying vec3 vPaint; varying vec3 vSurf; varying vec3 vEdge; varying vec2 vMud;
` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  vPaint = aPaint.rgb * aPaint.rgb;
  vSurf = vec3(uv, floor(aPaint.a * 255.0 + 0.5));
  if (vSurf.z == ${ASPHALT}.0) vSurf.y -= mod(uScroll, ${TILE.asphalt[1].toFixed(1)}) / ${TILE.asphalt[1].toFixed(1)};
  vEdge = aEdge.xyz;
  vMud = vec2((modelMatrix * vec4(position, 1.0)).y, aEdge.w);`);
    s.fragmentShader = `uniform mediump sampler2DArray uSurf;
varying vec3 vPaint; varying vec3 vSurf; varying vec3 vEdge; varying vec2 vMud;
` + s.fragmentShader.replace('#include <color_fragment>', `
  vec4 sf = texture(uSurf, vSurf);
  diffuseColor.rgb *= vPaint * (sf.a * ${KMAX.toFixed(1)}) + sf.rgb * sf.rgb;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.062, 0.045), (1.0 - smoothstep(0.1, 0.5, vMud.x)) * 0.5 * vMud.y);
  {
    vec2 eD = min(vEdge.xy, 1.0 - vEdge.xy), ePx = eD / max(fwidth(vEdge.xy), vec2(1e-4));
    float eP = min(ePx.x, ePx.y), eU = min(eD.x, eD.y);
    float eLine = (1.0 - smoothstep(0.7, 1.9, eP)) * (1.0 - smoothstep(0.07, 0.14, eU));
    float eBev = (1.0 - smoothstep(1.9, 6.0, eP)) * (1.0 - eLine) * (1.0 - smoothstep(0.12, 0.25, eU));
    diffuseColor.rgb *= (1.0 - eLine * 0.84 * vEdge.z) * (1.0 + eBev * 0.3 * vEdge.z);
  }`);
  };
  m.customProgramCacheKey = () => 'atlas';
  return m;
}

/** Can this material be folded into the shared one? mat() leaves its recipe in userData.paint. */
export const foldable = (m) => !!(m.userData.atlas || m.userData.paint);

// ------------------------------------------------------------------ baking
const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Color(), _nm = new THREE.Matrix3();
const root8 = (v) => Math.round(Math.sqrt(Math.min(1, Math.max(0, v))) * 255);
/** Is this triangle lying face down on the ground, where nobody can see it? */
const buried = (y0, y1, y2, n0) => n0 < -0.9 && y0 < 0.03 && y1 < 0.03 && y2 < 0.03;

/** Merge [geometry, matrix, material] entries into one geometry for the shared material. */
export function bakeAtlas(list, ground = false) {
  let nv = 0, ni = 0;
  for (const [g] of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Float32Array(nv * 2), paint = new Uint8Array(nv * 4), edge = new Uint8Array(nv * 4);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const [g, m4, material] of list) {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, I = g.index, done = g.attributes.aPaint;
    _nm.getNormalMatrix(m4);
    const spec = material.userData.paint, kind = spec?.surf, layer = kind ? KINDS.indexOf(kind) : PLAIN, T = TILE[kind] || [1, 1];
    let long = 0, R = 0, H = 0, r = 0, gr = 0, b = 0;
    if (!done) {
      const k = 1 - 0.45 * spec.metal; // no shine on phones, so bare metal is simply darker
      _c.copy(material.color); r = root8(_c.r * k); gr = root8(_c.g * k); b = root8(_c.b * k);
      if (kind === 'grain') { // the grain runs along the longest side
        if (!g.boundingBox) g.computeBoundingBox();
        g.boundingBox.getSize(_p); long = _p.x > _p.y && _p.x > _p.z ? 0 : _p.y > _p.z ? 1 : 2;
      }
      if (g.type === 'CylinderGeometry' && kind !== 'grain') { R = Math.PI * 2 * Math.max(g.parameters.radiusTop, g.parameters.radiusBottom); H = g.parameters.height; }
      if (g.type === 'TorusGeometry') { R = Math.PI * 2 * g.parameters.radius; H = Math.PI * 2 * g.parameters.tube; }
    }
    for (let i = 0; i < P.count; i++) {
      const k = vo + i;
      _q.fromBufferAttribute(P, i); _p.copy(_q).applyMatrix4(m4);
      pos[k * 3] = _p.x; pos[k * 3 + 1] = _p.y; pos[k * 3 + 2] = _p.z;
      if (N) _n.fromBufferAttribute(N, i); else _n.set(0, 1, 0);
      const lx = Math.abs(_n.x), ly = Math.abs(_n.y), lz = Math.abs(_n.z);
      _n.applyMatrix3(_nm).normalize();
      nor[k * 4] = Math.round(_n.x * 127); nor[k * 4 + 1] = Math.round(_n.y * 127); nor[k * 4 + 2] = Math.round(_n.z * 127);
      if (done) {
        uv[k * 2] = U.getX(i); uv[k * 2 + 1] = U.getY(i);
        for (let j = 0; j < 4; j++) { paint[k * 4 + j] = done.array[i * 4 + j]; edge[k * 4 + j] = g.attributes.aEdge.array[i * 4 + j]; }
        continue;
      }
      const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z), flat = ay > Math.max(ax, az);
      let u, v;
      if (R && ly < 0.9) { u = U.getX(i) * R; v = U.getY(i) * H; }
      else if (kind === 'grain') {
        const c = [_q.x, _q.y, _q.z], n = [lx, ly, lz], face = n.indexOf(Math.max(lx, ly, lz)), side = [0, 1, 2].find((a) => a !== long && a !== face);
        v = face === long ? 0 : c[long] + m4.elements[12] * 0.7 + m4.elements[14] * 0.9; // every board starts somewhere else
        u = c[side] + m4.elements[13] * 0.6 + face * 0.3 + m4.elements[12] * 0.3;
      } else if (flat) { u = _p.x; v = _p.z; } else if (ax > az) { u = _p.z; v = _p.y; } else { u = _p.x; v = _p.y; }
      uv[k * 2] = u / T[0]; uv[k * 2 + 1] = v / T[1];
      paint[k * 4] = r; paint[k * 4 + 1] = gr; paint[k * 4 + 2] = b; paint[k * 4 + 3] = layer;
      if (U) { edge[k * 4] = U.getX(i) * 255; edge[k * 4 + 1] = U.getY(i) * 255; }
      edge[k * 4 + 2] = spec.edge * 255; edge[k * 4 + 3] = kind && kind !== 'asphalt' && !flat ? 255 : 0;
    }
    const n = I ? I.count : P.count;
    for (let i = 0; i < n; i += 3) {
      const a = (I ? I.getX(i) : i) + vo, c = (I ? I.getX(i + 1) : i + 1) + vo, d = (I ? I.getX(i + 2) : i + 2) + vo;
      if (ground && buried(pos[a * 3 + 1], pos[c * 3 + 1], pos[d * 3 + 1], nor[a * 4 + 1] / 127)) continue;
      idx[io++] = a; idx[io++] = c; idx[io++] = d;
    }
    vo += P.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aPaint', new THREE.BufferAttribute(paint, 4, true));
  geo.setAttribute('aEdge', new THREE.BufferAttribute(edge, 4, true));
  geo.setIndex(new THREE.BufferAttribute(io < ni ? idx.slice(0, io) : idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Fold every solid part of a model into one mesh, in place: the root object stays, so whatever holds a
 * reference to it (a destructible wall, a gun) still moves or removes the whole thing.
 */
export function compact(root) {
  const list = [], gone = [], inv = new THREE.Matrix4();
  root.updateMatrixWorld(true);
  inv.copy(root.matrixWorld).invert();
  (function walk(o) {
    if (!o.visible || o.userData.keep) return;
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && foldable(o.material)) { list.push([o.geometry, new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), o.material]); gone.push(o); }
    for (const c of o.children) walk(c);
  })(root);
  if (!list.length || (list.length === 1 && gone[0].material === shared)) return root;
  const geo = bakeAtlas(list);
  for (const o of gone) if (o !== root) {
    for (const c of [...o.children]) if (!gone.includes(c)) root.attach(c);
    o.removeFromParent();
  }
  if (gone[0] === root) { root.geometry = geo; root.material = atlasMaterial(); }
  else root.add(new THREE.Mesh(geo, atlasMaterial()));
  return root;
}
