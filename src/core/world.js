// Static/dynamic box colliders, ray casting and a grid navigator for AI.
import * as THREE from 'three';
import { rayAABB, rayHit } from './util.js';
import { settings } from './input.js';
import { atlasMaterial, bakeAtlas, compact, foldable } from './atlas.js';

const boxGeoCache = new Map();
/** Shared box. Chunky ones get tapered (chamfered) edges so props catch the light; thin ones stay plain. */
export function boxGeo(w, h, d) {
  const k = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${settings.lowQuality}`;
  let g = boxGeoCache.get(k);
  if (!g) {
    const min = Math.min(w, h, d);
    g = min >= 0.2 && !settings.lowQuality ? chamferBox(w, h, d, Math.min(0.07, min * 0.12)) : new THREE.BoxGeometry(w, h, d);
    boxGeoCache.set(k, g);
  }
  return g;
}

/** Box with bevelled edges and corners. Faces keep 0..1 UVs, so the edge-line shader still works. */
export function chamferBox(w, h, d, c) {
  const H = [w / 2, h / 2, d / 2], pos = [], nor = [], uv = [], idx = [];
  const face = (pts, n, uvs) => {
    const b = pos.length / 3, k = 1 / Math.hypot(...n);
    for (const p of pts) { pos.push(...p); nor.push(n[0] * k, n[1] * k, n[2] * k); }
    uv.push(...(uvs || pts.flatMap(() => [0.5, 0.5])));
    // Wind each polygon to face its normal.
    const [p, q, r] = pts, u = q.map((v, i) => v - p[i]), v = r.map((t, i) => t - p[i]);
    const out = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2] > 0;
    for (let i = 1; i < pts.length - 1; i++) idx.push(b, b + (out ? i : i + 1), b + (out ? i + 1 : i));
  };
  const pt = (ax, vals) => { const p = [0, 0, 0]; ax.forEach((a, i) => { p[a] = vals[i]; }); return p; };
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3, e = (a + 2) % 3, B = H[b] - c, E = H[e] - c;
    for (const s of [-1, 1]) {
      face([[-B, -E], [B, -E], [B, E], [-B, E]].map(([p, q]) => pt([a, b, e], [s * H[a], p, q])), pt([a, b, e], [s, 0, 0]), [0, 0, 1, 0, 1, 1, 0, 1]);
      for (const t of [-1, 1]) face([[s * H[a], t * B, -E], [s * H[a], t * B, E], [s * (H[a] - c), t * H[b], E], [s * (H[a] - c), t * H[b], -E]].map((v) => pt([a, b, e], v)), pt([a, b, e], [s, t, 0]));
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) face([[x * H[0], y * (H[1] - c), z * (H[2] - c)], [x * (H[0] - c), y * H[1], z * (H[2] - c)], [x * (H[0] - c), y * (H[1] - c), z * H[2]]], [x, y, z]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.parameters = { shared: true };
  return g;
}

/**
 * Merge [geometry, matrix] pairs into one indexed BufferGeometry (position/normal/uv).
 * Used to batch static props so a whole level costs a handful of draw calls.
 */
const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
export function bakeGeometry(list) {
  let nv = 0, ni = 0;
  for (const [g] of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const col = list.some((e) => e[2] || e[0].attributes.color) ? new Float32Array(nv * 3) : null;
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const [g, m4, color] of list) {
    _nm.getNormalMatrix(m4);
    if (col && color) for (let i = 0; i < g.attributes.position.count; i++) { const k = (vo + i) * 3; col[k] = color.r; col[k + 1] = color.g; col[k + 2] = color.b; }
    if (g.attributes.color && !color) col.set(g.attributes.color.array, vo * 3);
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, I = g.index;
    for (let i = 0; i < P.count; i++) {
      _p.fromBufferAttribute(P, i).applyMatrix4(m4);
      const k = (vo + i) * 3;
      pos[k] = _p.x; pos[k + 1] = _p.y; pos[k + 2] = _p.z;
      if (N) { _n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize(); nor[k] = _n.x; nor[k + 1] = _n.y; nor[k + 2] = _n.z; } else nor[k + 1] = 1;
      if (U) { uv[(vo + i) * 2] = U.getX(i); uv[(vo + i) * 2 + 1] = U.getY(i); }
    }
    if (I) for (let i = 0; i < I.count; i++) idx[io + i] = I.getX(i) + vo;
    else for (let i = 0; i < P.count; i++) idx[io + i] = i + vo;
    vo += P.count; io += I ? I.count : P.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.anims = []; // per-frame callbacks (dt, time) for cheap ambient motion
    this.flora = []; // trees and bushes, on phones (see flat.js)
    this.fine = []; // merged small parts, on phones, hidden when far
    this.batch = null; // while building, static meshes collect here and get merged by flushBatch()
    this.colliders = [];
    this.groundY = 0;
    this.flat = null; // {x0,z0,x1,z1}: outside it the land falls away, so shots don't land at groundY
    this.nav = null;
    this.navDirty = false;
    this.shadows = true;
  }

  /** Box with its bottom at y. Returns the collider (or mesh when collide:false). */
  addBox(x, y, z, w, h, d, mat, opts = {}) {
    let mesh = null;
    if (mat) {
      mesh = new THREE.Mesh(boxGeo(w, h, d), mat);
      mesh.position.set(x, y + h / 2, z);
      if (opts.rotY) mesh.rotation.y = opts.rotY;
      if (this.shadows) { mesh.castShadow = opts.castShadow ?? (h > 0.3); mesh.receiveShadow = true; }
      if (opts.parent) opts.parent.add(mesh);
      else if (opts.hp == null && !opts.group && opts.batch !== false) this.addStatic(mesh);
      else this.scene.add(mesh);
    }
    if (opts.collide === false) return mesh;
    const c = this.addCollider(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, opts);
    c.mesh = mesh;
    return c;
  }

  /** Add a purely static visual (mesh or group). It is merged with others of the same material. */
  addStatic(obj) {
    (this.batch || this.scene).add(obj);
    return obj;
  }

  beginBatch() { this.batch = new THREE.Group(); }

  /** Merge everything added via addStatic into one mesh per material per 64 m cell. */
  flushBatch() {
    const src = this.batch;
    this.batch = null;
    if (!src) return;
    src.updateMatrixWorld(true);
    const buckets = new Map(), low = settings.lowQuality;
    const c = new THREE.Vector3();
    src.traverse((o) => {
      if (!o.isMesh || !o.visible || Array.isArray(o.material) || o.isInstancedMesh) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      c.copy(o.geometry.boundingSphere.center).applyMatrix4(o.matrixWorld);
      const solid = low && foldable(o.material);
      if (solid && o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() < 0.12) return; // bolts, hinges and nails: too small to see on a phone
      const cell = solid ? 40 : 64;
      const fine = (low && o.material.userData.near) || solid && o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() < 0.45;
      const key = `${!solid ? o.material.uuid : fine ? 'fine' : 'solid'}|${o.castShadow && !low ? 1 : 0}|${Math.floor(c.x / cell)}|${Math.floor(c.z / cell)}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, b = { fine, solid, material: solid ? atlasMaterial() : o.material, cast: o.castShadow, list: [] });
      b.list.push([o.geometry, o.matrixWorld.clone(), solid ? o.material : undefined]);
    });
    for (const b of buckets.values()) {
      const mesh = new THREE.Mesh(b.solid ? bakeAtlas(b.list, true) : bakeGeometry(b.list), b.material);
      mesh.castShadow = b.cast && this.shadows; mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
      if (b.fine) this.fine.push(mesh);
    }
    // Things that can be destroyed or moved stay separate, but each becomes a single mesh.
    if (low) {
      for (const k of this.colliders) if (k.mesh) compact(k.mesh);
      this.scene.traverse((o) => { if (o.isMesh && o.parent === this.scene) compact(o); });
    }
  }

  /** Hide merged small parts nobody could make out from here. */
  cullFine(views, zoom = 1) {
    for (const m of this.fine) { const s = m.geometry.boundingSphere; m.visible = views.some((v) => (Math.hypot(v.x - s.center.x, v.z - s.center.z) - s.radius) * zoom < 26); }
  }

  addCollider(x0, y0, z0, x1, y1, z1, opts = {}) {
    const c = {
      min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 },
      blocksMove: opts.blocksMove ?? true, blocksShot: opts.blocksShot ?? true,
      hp: opts.hp ?? null, explosiveOnly: opts.explosiveOnly ?? true,
      group: opts.group ?? null, tag: opts.tag ?? null, onDestroy: opts.onDestroy ?? null,
      material: opts.material ?? 'concrete', mesh: null, dead: false, nav: opts.nav ?? true,
    };
    this.colliders.push(c);
    if (c.blocksMove && c.nav) this.navDirty = true;
    return c;
  }

  removeCollider(c) {
    const i = this.colliders.indexOf(c);
    if (i >= 0) this.colliders.splice(i, 1);
    c.dead = true;
    if (c.mesh && c.mesh.parent) c.mesh.parent.remove(c.mesh);
    if (c.blocksMove && c.nav) this.navDirty = true;
  }

  /** Raycast against colliders and the ground. Returns {t, collider, normal, point} or null. */
  raycast(o, d, maxT = 300, ignoreGround = false, forMove = false) {
    let best = maxT, hit = null, axis = -1, sign = 0;
    const cs = this.colliders;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      if (forMove ? !c.blocksMove : !c.blocksShot) continue;
      const t = rayAABB(o, d, c.min, c.max, best);
      if (t < best) { best = t; hit = c; axis = rayHit.axis; sign = rayHit.sign; }
    }
    if (!ignoreGround && d.y < -1e-6) {
      const t = (this.groundY - o.y) / d.y;
      const f = this.flat, x = o.x + d.x * t, z = o.z + d.z * t;
      if (t >= 0 && t < best && !(f && (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1))) { best = t; hit = 'ground'; axis = 1; sign = 1; }
    }
    if (!hit) return null;
    const normal = new THREE.Vector3();
    if (axis === 0) normal.x = sign; else if (axis === 1) normal.y = sign; else if (axis === 2) normal.z = sign; else normal.set(-d.x, -d.y, -d.z);
    const point = new THREE.Vector3().copy(o).addScaledVector(d, best);
    return { t: best, collider: hit === 'ground' ? null : hit, normal, point };
  }

  /** Line-of-sight test between two points. */
  clear(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-4) return true;
    _d.set(dx / len, dy / len, dz / len);
    const cs = this.colliders;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      if (!c.blocksShot) continue;
      if (rayAABB(a, _d, c.min, c.max, len - 0.05) < len - 0.05) return false;
    }
    return true;
  }

  /** Inside a building with a roof on it? Drones can't touch anyone who is. */
  sheltered(p) {
    // Each entry is the roof's outline, 0.3 m wider than the walls, plus its height.
    return !!this.indoor && this.indoor.some((r) => p.x > r[0] + 0.3 && p.x < r[2] - 0.3 && p.z > r[1] + 0.3 && p.z < r[3] - 0.3 && p.y < r[4] - 1);
  }

  overlapsBox(x0, y0, z0, x1, y1, z1) {
    for (const c of this.colliders) {
      if (!c.blocksMove) continue;
      if (x1 > c.min.x && x0 < c.max.x && y1 > c.min.y && y0 < c.max.y && z1 > c.min.z && z0 < c.max.z) return c;
    }
    return null;
  }

  // ---------- Navigation grid ----------
  buildNav(minX, maxX, minZ, maxZ, cell = 1) {
    const w = Math.ceil((maxX - minX) / cell), h = Math.ceil((maxZ - minZ) / cell);
    this.nav = { minX, minZ, cell, w, h, blocked: new Uint8Array(w * h) };
    this.rebuildNav();
  }

  rebuildNav() {
    const n = this.nav;
    if (!n) return;
    n.blocked.fill(0);
    const pad = 0.35;
    for (const c of this.colliders) {
      if (!c.blocksMove || !c.nav) continue;
      if (c.max.y < 0.45 || c.min.y > 1.7) continue;
      const x0 = Math.max(0, Math.floor((c.min.x - pad - n.minX) / n.cell));
      const x1 = Math.min(n.w - 1, Math.floor((c.max.x + pad - n.minX) / n.cell));
      const z0 = Math.max(0, Math.floor((c.min.z - pad - n.minZ) / n.cell));
      const z1 = Math.min(n.h - 1, Math.floor((c.max.z + pad - n.minZ) / n.cell));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        // Only block when the collider covers a meaningful part of the cell centre.
        const cx = n.minX + (x + 0.5) * n.cell, cz = n.minZ + (z + 0.5) * n.cell;
        if (cx > c.min.x - pad - n.cell * 0.3 && cx < c.max.x + pad + n.cell * 0.3 && cz > c.min.z - pad - n.cell * 0.3 && cz < c.max.z + pad + n.cell * 0.3) {
          n.blocked[z * n.w + x] = 1;
        }
      }
    }
    this.navDirty = false;
  }

  cellOf(x, z) {
    const n = this.nav;
    return [Math.floor((x - n.minX) / n.cell), Math.floor((z - n.minZ) / n.cell)];
  }

  walkable(x, z) {
    const n = this.nav;
    if (!n) return true;
    const [cx, cz] = this.cellOf(x, z);
    if (cx < 0 || cz < 0 || cx >= n.w || cz >= n.h) return false;
    return !n.blocked[cz * n.w + cx];
  }

  nearestWalkable(cx, cz) {
    const n = this.nav;
    for (let r = 0; r < 6; r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x = cx + dx, z = cz + dz;
        if (x >= 0 && z >= 0 && x < n.w && z < n.h && !n.blocked[z * n.w + x]) return [x, z];
      }
    }
    return null;
  }

  /** A* over the nav grid. Returns array of {x,z} waypoints (world), or null. */
  findPath(from, to, maxIter = 4000) {
    const n = this.nav;
    if (!n) return [{ x: to.x, z: to.z }];
    if (this.navDirty) this.rebuildNav();
    let s = this.cellOf(from.x, from.z), g = this.cellOf(to.x, to.z);
    const clampC = (c) => [Math.max(0, Math.min(n.w - 1, c[0])), Math.max(0, Math.min(n.h - 1, c[1]))];
    s = clampC(s); g = clampC(g);
    if (n.blocked[s[1] * n.w + s[0]]) s = this.nearestWalkable(s[0], s[1]) || s;
    if (n.blocked[g[1] * n.w + g[0]]) { g = this.nearestWalkable(g[0], g[1]); if (!g) return null; }
    const W = n.w, start = s[1] * W + s[0], goal = g[1] * W + g[0];
    if (start === goal) return [{ x: to.x, z: to.z }];
    // Flat arrays kept between searches; a cell only counts once stamped with this search's number.
    const size = W * n.h;
    if (!n.cost || n.cost.length !== size) { n.cost = new Float64Array(size); n.came = new Int32Array(size); n.seen = new Uint32Array(size); n.shut = new Uint32Array(size); n.run = 0; }
    const { cost, came, seen, shut, blocked } = n, run = ++n.run;
    const open = new Heap();
    const hfn = (x, z) => { const dx = Math.abs(x - g[0]), dz = Math.abs(z - g[1]); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    cost[start] = 0; seen[start] = run;
    open.push(start, hfn(s[0], s[1]));
    let iter = 0, found = false;
    while (open.size && iter++ < maxIter) {
      const cur = open.pop();
      if (cur === goal) { found = true; break; }
      if (shut[cur] === run) continue;
      shut[cur] = run;
      const cx = cur % W, cz = (cur / W) | 0, cg = cost[cur];
      for (let k = 0; k < 8; k++) {
        const dx = DX[k], dz = DZ[k];
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= W || nz >= n.h) continue;
        const ni = nz * W + nx;
        if (blocked[ni] || shut[ni] === run) continue;
        if (dx && dz && (blocked[cz * W + nx] || blocked[nz * W + cx])) continue;
        const ng = cg + (dx && dz ? 1.414 : 1);
        if (seen[ni] !== run || ng < cost[ni]) { cost[ni] = ng; seen[ni] = run; came[ni] = cur; open.push(ni, ng + hfn(nx, nz)); }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let c = goal; c !== start; c = came[c]) cells.push(c);
    cells.reverse();
    // Simplify: drop cells while straight-line walkable.
    const pts = cells.map((c) => ({ x: n.minX + ((c % W) + 0.5) * n.cell, z: n.minZ + (((c / W) | 0) + 0.5) * n.cell }));
    pts[pts.length - 1] = { x: to.x, z: to.z };
    const out = [];
    let anchor = { x: from.x, z: from.z };
    let i = 0;
    while (i < pts.length) {
      let j = Math.min(pts.length - 1, i + 6);
      while (j > i && !this.straightWalkable(anchor, pts[j])) j--;
      out.push(pts[j]);
      anchor = pts[j];
      i = j + 1;
    }
    return out;
  }

  straightWalkable(a, b) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.sqrt(dx * dx + dz * dz);
    const steps = Math.ceil(len / (this.nav.cell * 0.5));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (!this.walkable(a.x + dx * t, a.z + dz * t)) return false;
    }
    return true;
  }
}

const _d = new THREE.Vector3();
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DZ = [0, 0, 1, -1, 1, -1, 1, -1];

class Heap {
  constructor() { this.k = []; this.p = []; }
  get size() { return this.k.length; }
  push(key, pri) {
    const k = this.k, p = this.p;
    k.push(key); p.push(pri);
    let i = k.length - 1;
    while (i > 0) {
      const par = (i - 1) >> 1;
      if (p[par] <= p[i]) break;
      k[i] = k[par]; p[i] = p[par]; k[par] = key; p[par] = pri;
      i = par;
    }
  }
  pop() {
    const k = this.k, p = this.p;
    const top = k[0];
    const lk = k.pop(), lp = p.pop();
    if (k.length) {
      k[0] = lk; p[0] = lp;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < k.length && p[l] < p[m]) m = l;
        if (r < k.length && p[r] < p[m]) m = r;
        if (m === i) break;
        k[i] = k[m]; p[i] = p[m]; k[m] = lk; p[m] = lp;
        i = m;
      }
    }
    return top;
  }
}
