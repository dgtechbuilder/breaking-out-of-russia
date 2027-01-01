// Shared level-building helpers.
import * as THREE from 'three';
import { mat, box, cyl, hull, ring, mergeGroup, makeTree, makeLamp } from '../core/models.js';
import { makePlant } from '../core/nature.js';
import { FLORA } from '../core/flat.js';
import { rand } from '../core/util.js';
import { settings } from '../core/input.js';
import { artMesh, artWidth, POSTERS } from '../core/propaganda.js';

export const M = {
  concrete: () => mat(0x8f8f88, { rough: 0.95, edge: 0.4, surf: 'concrete' }),
  concreteDark: () => mat(0x74746d, { rough: 0.95, edge: 0.4, surf: 'concrete' }),
  block: () => mat(0x8f8f88, { rough: 0.95, edge: 0.4, surf: 'block' }), // cast in one piece, no panel seams
  wood: () => mat(0x7d6248, { rough: 0.9, edge: 0.4, surf: 'siding' }),
  woodDark: () => mat(0x5a4330, { rough: 0.9, edge: 0.55, surf: 'grain' }),
  plank: () => mat(0x86684a, { rough: 0.9, edge: 0.4, surf: 'siding' }),
  timber: () => mat(0x86684a, { rough: 0.9, edge: 0.5, surf: 'grain' }),
  metal: () => mat(0x5a6165, { rough: 0.5, metal: 0.5, edge: 0.55, surf: 'metal' }),
  rust: () => mat(0x6e4a32, { rough: 0.8, metal: 0.3, edge: 0.55, surf: 'metal' }),
  roof: () => mat(0x4c5255, { rough: 0.7, metal: 0.3, edge: 0.55, surf: 'corrugated' }),
  sandbag: () => mat(0xa39369, { rough: 1, surf: 'cloth' }),
  olive: () => mat(0x4e5a3a, { rough: 0.8, edge: 0.55, surf: 'metal' }),
  crate: () => mat(0x85734a, { rough: 0.9, edge: 0.5, surf: 'grain' }),
  ammoCrate: () => mat(0x53633c, { rough: 0.8, edge: 0.5, surf: 'grain' }),
  barrel: () => mat(0x3d5a3a, { rough: 0.6, metal: 0.3, surf: 'metal' }),
  redBarrel: () => mat(0xc4281c, { rough: 0.55, metal: 0.2, surf: 'metal' }),
  asphalt: () => mat(0x44474a, { rough: 1, edge: 0.55, surf: 'asphalt' }),
  snow: () => mat(0xdfe5ea, { rough: 1, edge: 0.55 }),
  bed: () => mat(0x5b6a5a, { rough: 1, edge: 0.55, surf: 'cloth' }),
  mattress: () => mat(0x8a8470, { rough: 1, edge: 0.55, surf: 'cloth' }),
  burnt: () => mat(0x2a2624, { rough: 0.9, edge: 0.55, surf: 'metal' }),
  brick: () => mat(0x9a6550, { rough: 0.95, edge: 0.3, surf: 'brick' }),
};

/** Axis-aligned wall from (x0,z0) to (x1,z1) with optional door gaps [{at, w}] measured along the wall. */
export function wall(world, x0, z0, x1, z1, h, t, material, opts = {}) {
  const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
  const a0 = alongX ? Math.min(x0, x1) : Math.min(z0, z1);
  const a1 = alongX ? Math.max(x0, x1) : Math.max(z0, z1);
  const gaps = (opts.gaps || []).map((g) => [g.at - g.w / 2, g.at + g.w / 2]).sort((a, b) => a[0] - b[0]);
  const segs = [];
  let s = a0;
  for (const [g0, g1] of gaps) { if (g0 > s) segs.push([s, g0]); s = g1; }
  if (s < a1) segs.push([s, a1]);
  const out = [];
  for (const [p0, p1] of segs) {
    const len = p1 - p0, mid = (p0 + p1) / 2;
    if (len < 0.05) continue;
    const c = alongX
      ? world.addBox(mid, opts.y || 0, z0, len, h, t, material, opts)
      : world.addBox(x0, opts.y || 0, mid, t, h, len, material, opts);
    out.push(c);
    if (opts.trim !== false) trimWall(world, p0, p1, alongX, alongX ? z0 : x0, opts.y || 0, h, t, material, opts);
  }
  // Lintels above gaps
  if (opts.lintel) {
    for (const [g0, g1] of gaps) {
      const len = g1 - g0, mid = (g0 + g1) / 2, y = opts.lintel;
      if (alongX) world.addBox(mid, y, z0, len, h - y, t, material);
      else world.addBox(x0, y, mid, t, h - y, len, material);
      if (opts.trim !== false) doorFrame(world, mid, alongX ? z0 : x0, len, y, t, alongX);
    }
  }
  return out;
}

// Repeatable per-spot random, so a wall crumbles the same way on every retry.
function wobble(...k) { let h = 17; for (const v of k) h = (Math.imul(h, 31) + Math.round(v * 100)) | 0; let s = (Math.abs(h) % 2147483645) + 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

/**
 * Relief for one straight stretch of wall. Visual only: it stands a few centimetres proud of the
 * collider, and nothing tall is added to walls low enough to shoot over.
 *   concrete: footing, buttressed posts and a coping with pieces knocked off
 *   brick:    footing, corner piers and a ragged, broken top course
 *   timber:   sill, posts, a top rail and the odd diagonal brace
 */
function trimWall(world, p0, p1, alongX, line, y, h, t, material, { roofed = false }) {
  const len = p1 - p0, kind = material.userData.surf, r = wobble(p0, p1, line, h);
  if (len < 0.5 || h < 1 || !kind) return;
  const g = new THREE.Group();
  // a: along the wall, u: up, all relative to the wall's own line
  const put = (m, a, u) => { m.position.set(alongX ? a : line, y + u, alongX ? line : a); if (!alongX) m.rotation.y = Math.PI / 2; return m; };
  const bar = (a, u, l, hh, tt, m) => put(box(l, hh, tt, m, 0, 0, 0, g), a, u);
  const cap = (a, u, l, hh, tt, k, m) => put(hull(l, hh, tt, { f: k, b: k, s: k }, m, 0, 0, 0, g), a, u);
  const mid = (p0 + p1) / 2, tall = h >= 2;
  if (kind === 'concrete' || kind === 'block') {
    const m = M.block();
    cap(mid, 0.13, len + 0.02, 0.26, t + 0.2, 0.07, m);
    if (tall) {
      const n = Math.max(1, Math.round(len / 4.2)), pw = Math.min(0.42, len * 0.4);
      for (let i = 0; i <= n; i++) {
        const a = p0 + pw / 2 + (i / n) * (len - pw);
        bar(a, h / 2, pw, h + (roofed ? -0.02 : 0.1), t + 0.16, m);
        cap(a, 0.4, pw + 0.12, 0.8, t + 0.42, 0.12, m); // buttress foot
        if (!roofed) cap(a, h + 0.12, pw + 0.12, 0.16, t + 0.28, 0.1, m);
      }
      if (!roofed) for (let a = p0; a < p1 - 0.2;) {
        const l = Math.min(p1 - a, 0.7 + r() * 1.5);
        if (r() > 0.16) { const c = cap(a + l / 2, h + 0.04 + r() * 0.02, l - 0.03, 0.12, t + 0.13, 0.04, m); c.rotation.z = (r() - 0.5) * 0.03; }
        a += l;
      }
    }
  } else if (kind === 'brick') {
    cap(mid, 0.1, len + 0.02, 0.2, t + 0.14, 0.05, M.block());
    if (tall) for (const a of len > 1.6 ? [p0 + 0.2, p1 - 0.2] : [mid]) bar(a, h / 2, 0.42, h - 0.01, t + 0.1, material);
    if (!roofed) {
      let k = r() * 3;
      for (let a = p0 + 0.01; a < p1 - 0.1;) {
        const l = Math.min(p1 - a, 0.31 * (1 + Math.floor(r() * 2)));
        k = Math.max(0, Math.min(tall ? 5 : 1, k + Math.round((r() - 0.5) * 4)));
        if (k >= 1) bar(a + l / 2, h + Math.floor(k) * 0.0575 - 0.02, l - 0.01, Math.floor(k) * 0.115 + 0.04, t - (r() < 0.3 ? t * 0.4 : 0.03), material);
        a += l;
      }
    }
  } else if (kind === 'siding' || kind === 'grain') {
    const m = M.woodDark();
    bar(mid, 0.12, len, 0.2, t + 0.12, m);
    if (h < 1.6) { bar(mid, h, len + 0.08, 0.07, t + 0.14, m); }
    const n = Math.max(1, Math.round(len / 2.4));
    for (let i = 0; i <= n; i++) {
      const a = p0 + 0.08 + (i / n) * (len - 0.16);
      bar(a, h / 2, 0.16, h - 0.02, t + 0.1, m);
      if (tall && i < n && len / n > 1.3 && r() < 0.4) {
        const w = len / n - 0.16, hh = h - 0.5, b = bar(a + 0.08 + w / 2, h / 2 + 0.05, Math.hypot(w, hh), 0.12, t + 0.05, m);
        b.rotation.order = 'YXZ'; b.rotation.z = (r() < 0.5 ? 1 : -1) * Math.atan2(hh, w);
      }
    }
    if (tall) bar(mid, h - 0.14, len, 0.18, t + 0.12, m);
  }
  world.addStatic(g);
}

/** Jambs, head beam and threshold around a doorway. Sits on the wall ends, so the gap stays as wide. */
function doorFrame(world, at, line, w, top, t, alongX) {
  const g = new THREE.Group(), m = M.timber();
  for (const s of [-1, 1]) box(0.14, top, t + 0.16, m, s * (w / 2 + 0.06), top / 2, 0, g);
  box(w + 0.46, 0.18, t + 0.2, m, 0, top + 0.06, 0, g);
  hull(w + 0.6, 0.08, t + 0.42, { f: 0.12, b: 0.12, s: 0.06 }, M.roof(), 0, top + 0.19, 0, g);
  g.position.set(alongX ? at : line, 0, alongX ? line : at);
  if (!alongX) g.rotation.y = Math.PI / 2;
  world.addStatic(g);
}

/** Framed window let into both faces of a wall. style: 'glass' | 'bars' | 'boards'. */
export function windowOn(world, x, y, z, alongX, t, { w = 1.1, h = 0.85, style = 'glass', lit = false } = {}) {
  const g = new THREE.Group(), m = M.timber();
  box(w, h, t + 0.03, lit ? mat(0xffc870, { emissive: 0xffa040, ei: 0.7 }) : mat(0x141b22, { rough: 0.15, metal: 0.5 }), 0, 0, 0, g);
  for (const s of [-1, 1]) { box(0.1, h + 0.2, t + 0.14, m, s * (w / 2 + 0.04), 0, 0, g); box(w + 0.2, 0.1, t + 0.14, m, 0, s * (h / 2 + 0.04), 0, g); }
  hull(w + 0.36, 0.08, t + 0.3, { f: 0.05, b: 0.05 }, m, 0, -h / 2 - 0.1, 0, g); // sill
  if (style === 'bars') for (let i = 1; i < 6; i++) cyl(0.018, 0.018, h, M.metal(), 6, -w / 2 + (i * w) / 6, 0, t / 2 + 0.05, g);
  else { box(0.05, h, t + 0.06, m, 0, 0, 0, g); box(w, 0.05, t + 0.06, m, 0, h * 0.1, 0, g); }
  if (style === 'boards') for (const s of [-1, 1]) { box(w + 0.3, 0.17, 0.04, M.timber(), 0, 0.14, s * (t / 2 + 0.1), g).rotation.z = 0.16; box(w + 0.24, 0.15, 0.04, M.timber(), 0, -0.16, s * (t / 2 + 0.12), g).rotation.z = -0.1; }
  g.position.set(x, y, z);
  if (!alongX) g.rotation.y = Math.PI / 2;
  g.traverse((o) => { o.castShadow = false; });
  world.addStatic(g);
}

/** Low pitched roof with a ridge cap, barge boards and a stovepipe, resting on a flat slab. */
export function pitchedRoof(parent, cx, y, cz, w, d, { rise = 0.7, pipe = true, material = M.roof() } = {}) {
  const alongX = w >= d, m = material, edge = M.woodDark();
  hull(w, rise, d, alongX ? { f: d / 2 - 0.12, b: d / 2 - 0.12, s: 0.05 } : { s: w / 2 - 0.12, f: 0.05, b: 0.05 }, m, cx, y + rise / 2, cz, parent);
  box(alongX ? w + 0.1 : 0.36, 0.08, alongX ? 0.36 : d + 0.1, M.metal(), cx, y + rise + 0.02, cz, parent);
  for (const s of [-1, 1]) { // fascia boards along the eaves, rafter ends below
    if (alongX) box(w + 0.06, 0.2, 0.08, edge, cx, y - 0.1, cz + s * (d / 2 + 0.02), parent); else box(0.08, 0.2, d + 0.06, edge, cx + s * (w / 2 + 0.02), y - 0.1, cz, parent);
    if (alongX) box(0.08, 0.2, d + 0.06, edge, cx + s * (w / 2 + 0.02), y - 0.1, cz, parent); else box(w + 0.06, 0.2, 0.08, edge, cx, y - 0.1, cz + s * (d / 2 + 0.02), parent);
  }
  if (!pipe) return;
  const px = cx + (alongX ? w * 0.28 : w * 0.2), pz = cz + (alongX ? d * 0.2 : d * 0.28);
  cyl(0.11, 0.11, 1.0, M.metal(), 8, px, y + 0.75, pz, parent);
  cyl(0.03, 0.24, 0.16, M.metal(), 8, px, y + 1.36, pz, parent);
}

/** Rectangular building shell with doors. doors: {side:'n'|'s'|'e'|'w', at, w} */
export function building(world, x0, z0, x1, z1, h, material, roofMat, doors = [], opts = {}) {
  const t = 0.3;
  const d = (side) => doors.filter((g) => g.side === side).map((g) => ({ at: g.at, w: g.w || 2 }));
  const wo = { gaps: [], lintel: opts.lintel ?? 2.4, roofed: !!roofMat, ...opts };
  wall(world, x0, z0, x1, z0, h, t, material, { ...wo, gaps: d('n') });
  wall(world, x0, z1, x1, z1, h, t, material, { ...wo, gaps: d('s') });
  wall(world, x0, z0, x0, z1, h, t, material, { ...wo, gaps: d('w') });
  wall(world, x1, z0, x1, z1, h, t, material, { ...wo, gaps: d('e') });
  if (roofMat) {
    world.addBox((x0 + x1) / 2, h, (z0 + z1) / 2, x1 - x0 + 0.6, 0.25, z1 - z0 + 0.6, roofMat, { blocksMove: true, nav: false });
    const roof = new THREE.Group();
    pitchedRoof(roof, (x0 + x1) / 2, h + 0.25, (z0 + z1) / 2, x1 - x0 + 0.6, z1 - z0 + 0.6, { rise: Math.min(1.1, 0.2 + Math.min(x1 - x0, z1 - z0) * 0.1), material: roofMat });
    // Beams under the ceiling, across the short side
    const long = x1 - x0 >= z1 - z0, L = long ? x1 - x0 : z1 - z0, n = Math.max(2, Math.round(L / 2.4));
    for (let i = 1; i < n; i++) box(long ? 0.14 : x1 - x0 - 0.2, 0.18, long ? z1 - z0 - 0.2 : 0.14, M.woodDark(), long ? x0 + (i * L) / n : (x0 + x1) / 2, h - 0.09, long ? (z0 + z1) / 2 : z0 + (i * L) / n, roof);
    world.addStatic(roof);
    (world.indoor || (world.indoor = [])).push([x0 - 0.3, z0 - 0.3, x1 + 0.3, z1 + 0.3, h + 0.3]);
  }
  // Floor
  world.addBox((x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, 0.02, z1 - z0, opts.floor || mat(0x5a5048, { rough: 1, surf: 'block' }), { collide: false });
}

/**
 * Propaganda on the inside of a wall. room: [x0, z0, x1, z1] as given to building(); at: where along
 * the wall; y: middle of the picture; h: how tall. board nails it to a plywood sheet, which timber
 * walls need because their posts stand proud. Visual only: no collider, bullets hit the wall behind.
 */
export function hang(world, [x0, z0, x1, z1], side, kind, at, y, h, { board = false, t = 0.3, tilt = null } = {}) {
  const g = new THREE.Group(), r = wobble(x0, z0, at, y), w = artWidth(kind, h), off = board ? 0.1 : 0.012;
  if (board) box(w + 0.1, h + 0.1, 0.08, M.plank(), 0, 0, 0.045, g).castShadow = false;
  const m = artMesh(kind, h);
  m.position.z = off; m.rotation.z = tilt ?? (r() - 0.5) * (w > h ? 0.015 : 0.05);
  g.add(m);
  const alongX = side === 'n' || side === 's', k = t / 2;
  g.position.set(alongX ? at : side === 'w' ? x0 + k : x1 - k, y, alongX ? (side === 'n' ? z0 + k : z1 - k) : at);
  g.rotation.y = { n: 0, s: Math.PI, w: Math.PI / 2, e: -Math.PI / 2 }[side];
  world.addStatic(g);
}

/** Slatted crate: planked panels inside a frame, with a diagonal brace on each side. */
export function crate(world, x, z, s = 1.2, y = 0, material = M.crate()) {
  const g = new THREE.Group(), t = s * 0.11, e = s / 2 - t / 2;
  box(s * 0.93, s * 0.93, s * 0.93, material, 0, 0, 0, g);
  const slat = s * 0.25;
  if (!settings.lowQuality) for (let i = 0; i < 3; i++) for (const q of [-1, 1]) {
    const u = (i - 1) * (slat + 0.015 * s);
    box(s * 0.78, slat, 0.03, material, 0, u, q * s * 0.468, g); box(0.03, slat, s * 0.78, material, q * s * 0.468, u, 0, g);
    box(slat, 0.03, s * 0.78, material, u, q * s * 0.468, 0, g);
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    box(t, s, t, material, a * e, 0, b * e, g);
    box(s, t, t, material, 0, a * e, b * e, g);
    box(t, t, s, material, b * e, a * e, 0, g);
  }
  for (const q of [-1, 1]) {
    box(s * 1.05, t * 0.9, t * 0.5, material, 0, 0, q * s * 0.482, g).rotation.z = 0.785 * q;
    const b = box(t * 0.5, t * 0.9, s * 1.05, material, q * s * 0.482, 0, 0, g); b.rotation.x = 0.785 * q;
  }
  g.position.set(x, y + s / 2, z);
  world.addStatic(g);
  return world.addBox(x, y, z, s, s, s, null, { material: 'wood' });
}

export function crateStack(world, x, z) {
  crate(world, x, z, 1.2);
  crate(world, x + 1.25, z, 1.2);
  crate(world, x + 0.6, z, 1.1, 1.2);
}

const bagGs = {};
/** A plump, slightly slumped sandbag instead of a brick. */
function bagGeo() {
  const low = settings.lowQuality;
  if (bagGs[low]) return bagGs[low];
  if (low) { // phones: a box with every corner rounded off by smooth shading
    const g = bagGs[low] = new THREE.BoxGeometry(0.62, 0.225, 0.4), P = g.attributes.position, N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); if (y > 0) P.setXYZ(i, x * 0.86, y, z * 0.7); N.setXYZ(i, N.getX(i) + x, N.getY(i) + y * 4, N.getZ(i) + z * 1.5); }
    N.needsUpdate = true; g.normalizeNormals(); g.parameters.shared = true;
    return g;
  }
  const bagG = bagGs[low] = new THREE.SphereGeometry(1, 10, 6);
  bagG.parameters.shared = true;
  const P = bagG.attributes.position, sq = (v, e) => Math.sign(v) * Math.abs(v) ** e;
  for (let i = 0; i < P.count; i++) P.setXYZ(i, sq(P.getX(i), 0.6) * 0.33, sq(P.getY(i), 0.7) * 0.122, sq(P.getZ(i), 0.65) * 0.225);
  bagG.computeVertexNormals();
  return bagG;
}

export function sandbags(world, x, z, len, alongX = true, h = 1.1) {
  const g = new THREE.Group();
  const n = Math.max(1, Math.round(len / 0.6));
  const rows = Math.round(h / 0.22);
  const m = M.sandbag();
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < n; i++) {
      const o = -len / 2 + (i + 0.5 + (r % 2 ? 0.25 : 0)) * (len / n);
      if (o > len / 2) continue;
      const b = new THREE.Mesh(bagGeo(), m);
      b.position.set(alongX ? o : 0, r * 0.22 + 0.11, alongX ? 0 : o);
      b.castShadow = b.receiveShadow = true;
      b.rotation.y = (alongX ? 0 : Math.PI / 2) + rand(-0.09, 0.09);
      g.add(b);
    }
  }
  g.position.set(x, 0, z);
  world.addStatic(g);
  world.addBox(x, 0, z, alongX ? len : 0.5, h, alongX ? 0.5 : len, null, { material: 'sand' });
  return g;
}

/** Rolled rims, a sunken lid and a filler cap. */
function drumEnds(m, paint) {
  for (const s of [-1, 1]) ring(0.315, 0.022, paint, 0, s * 0.472, 0, m, 12);
  cyl(0.05, 0.055, 0.04, M.metal(), 8, 0.18, 0.49, 0.05, m);
  cyl(0.025, 0.025, 0.03, M.metal(), 6, -0.2, 0.485, -0.08, m);
}

export function barrel(world, x, z, red = false) {
  if (red) return redBarrel(world, x, z);
  const m = cyl(0.32, 0.32, 0.95, M.barrel(), 12, x, 0.475, z);
  cyl(0.335, 0.335, 0.06, M.metal(), 12, 0, 0.2, 0, m);
  cyl(0.335, 0.335, 0.06, M.metal(), 12, 0, -0.2, 0, m);
  drumEnds(m, M.barrel());
  m.rotation.set(rand(-0.03, 0.03), rand(0, 6), rand(-0.03, 0.03));
  world.addStatic(m);
  world.addCollider(x - 0.3, 0, z - 0.3, x + 0.3, 0.95, z + 0.3, { material: 'metal' });
  return m;
}

/** Fuel drum: one bullet sets it off, and it sets off any other red drum in reach. */
const drumProto = {};
export function redBarrel(world, x, z) {
  const low = settings.lowQuality;
  if (!drumProto[low]) {
    const m = cyl(0.32, 0.32, 0.95, M.redBarrel(), 12, 0, 0, 0);
    for (const y of [-0.2, 0.2]) cyl(0.335, 0.335, 0.06, M.metal(), 12, 0, y, 0, m);
    cyl(0.328, 0.328, 0.16, mat(0xf2c230, { rough: 0.6 }), 12, 0, 0, 0, m); // hazard band
    drumEnds(m, M.redBarrel());
    for (const sx of [-1, 1]) { const d = box(0.17, 0.17, 0.02, mat(0x1a1a1a), 0, 0, sx * 0.325, m); d.rotation.z = 0.785; } // warning diamonds
    drumProto[low] = mergeGroup(new THREE.Group().add(m));
    for (const o of drumProto[low].children) o.geometry.parameters = { shared: true };
  }
  const m = drumProto[low].clone();
  m.position.set(x, 0.475, z); m.rotation.y = rand(0, 6);
  world.scene.add(m); // kept out of the static batch so it can disappear
  const c = world.addCollider(x - 0.32, 0, z - 0.32, x + 0.32, 0.95, z + 0.32, {
    material: 'metal', hp: 15, explosiveOnly: false,
    // A short fuse, so a row of drums goes up one after the other.
    onDestroy: (g, src) => g.strikes.push({
      pos: new THREE.Vector3(x, 0.6, z), t: rand(0.03, 0.2), ground: true,
      opts: { radius: 6, dmg: 240, owner: src || null, fx: 1.3, quiet: g.truce },
    }),
  });
  c.mesh = m;
  return m;
}

export function bunk(world, x, z, rot = false) {
  const w = rot ? 2.0 : 0.95, d = rot ? 0.95 : 2.0;
  const g = new THREE.Group();
  const frame = M.metal(), W = 0.95, D = 2.0;
  for (const ox of [-1, 1]) for (const oz of [-1, 1]) {
    box(0.06, 1.95, 0.06, frame, ox * (W / 2 - 0.03), 0.975, oz * (D / 2 - 0.03), g);
    cyl(0.045, 0.045, 0.05, frame, 6, ox * (W / 2 - 0.03), 1.97, oz * (D / 2 - 0.03), g);
  }
  for (const [y, wool] of [[0.45, 0x5b6a5a], [1.35, 0x6a5648]]) {
    for (const ox of [-1, 1]) box(0.05, 0.09, D, frame, ox * (W / 2 - 0.03), y - 0.09, 0, g);
    for (const oz of [-1, 1]) { box(W, 0.06, 0.05, frame, 0, y - 0.09, oz * (D / 2 - 0.03), g); box(W, 0.05, 0.05, frame, 0, y + 0.36, oz * (D / 2 - 0.03), g); }
    hull(W - 0.08, 0.16, D - 0.1, { f: 0.03, b: 0.03, s: 0.03 }, M.mattress(), 0, y, 0, g);
    hull(W * 0.62, 0.12, 0.36, { f: 0.07, b: 0.07, s: 0.08 }, mat(0xb8b0a0, { surf: 'cloth' }), rand(-0.05, 0.05), y + 0.12, -D * 0.38, g).rotation.y = rand(-0.2, 0.2);
    // A blanket thrown back, never twice the same
    const len = rand(0.75, 1.25);
    hull(W + 0.02, 0.2, len, { f: 0.1, b: 0.05, s: 0.05 }, mat(wool, { rough: 1, surf: 'cloth' }), 0, y + 0.03, D / 2 - len / 2 - 0.06, g).rotation.y = rand(-0.04, 0.04);
  }
  for (let i = 0; i < 4; i++) box(0.04, 0.04, 0.42, frame, W / 2 + 0.02, 0.5 + i * 0.26, D * 0.28, g); // ladder rungs
  for (const oz of [-0.21, 0.21]) box(0.04, 1.2, 0.04, frame, W / 2 + 0.02, 0.8, D * 0.28 + oz, g);
  if (Math.random() < 0.6) box(0.5, 0.26, 0.36, mat(0x4b4438, { edge: 0.5, surf: 'cloth' }), rand(-0.1, 0.1), 0.13, rand(-0.5, 0.5), g).rotation.y = rand(-0.4, 0.4); // kit bag
  g.position.set(x, 0, z);
  if (rot) g.rotation.y = Math.PI / 2;
  world.addStatic(g);
  world.addCollider(x - w / 2, 0, z - d / 2, x + w / 2, 1.5, z + d / 2, { material: 'metal' });
}

/** Row of steel lockers: doors, vents, handles, one hanging open. Width along X. */
export function lockers(world, x, z, w = 2.6, h = 2.0, d = 0.6) {
  const g = new THREE.Group(), m = M.metal(), dark = mat(0x15181a), n = Math.round(w / 0.52), cw = w / n;
  box(w, h - 0.1, d - 0.04, m, 0, h / 2 + 0.05, 0, g);
  hull(w + 0.04, 0.07, d + 0.04, { f: 0.05, b: 0.05, s: 0.03 }, m, 0, h + 0.02, 0, g);
  const ajar = Math.floor(n / 2);
  for (let i = 0; i < n; i++) {
    const cx = -w / 2 + (i + 0.5) * cw;
    for (const s of [-1, 1]) {
      const open = s > 0 && i === ajar;
      if (open) { box(cw - 0.06, h - 0.3, 0.02, dark, cx, h / 2 + 0.05, d / 2, g); const o = box(cw - 0.04, h - 0.26, 0.03, m, cx - cw / 2 + 0.14, h / 2 + 0.05, d / 2 + 0.2, g); o.rotation.y = -1.05; continue; }
      box(cw - 0.04, h - 0.26, 0.03, m, cx, h / 2 + 0.05, s * (d / 2 - 0.01), g);
      for (let k = 0; k < 4; k++) box(cw * 0.5, 0.02, 0.02, dark, cx, h - 0.35 - k * 0.06, s * (d / 2 + 0.01), g);
      box(0.03, 0.14, 0.04, dark, cx + cw * 0.32, h * 0.52, s * (d / 2 + 0.02), g);
    }
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) box(0.07, 0.12, 0.07, dark, a * (w / 2 - 0.06), 0.05, b * (d / 2 - 0.06), g);
  g.position.set(x, 0, z);
  world.addStatic(g);
  return world.addCollider(x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2, { material: 'metal' });
}

/** Plank table on trestles, long side along Z, with the evening's leftovers on it. */
export function messTable(world, x, z, w = 1.6, h = 0.8, d = 3.0) {
  const g = new THREE.Group(), m = M.timber(), tin = M.metal();
  for (let i = 0; i < 5; i++) box(w / 5 - 0.015, 0.07, d + rand(-0.06, 0.06), m, -w / 2 + ((i + 0.5) * w) / 5, h - 0.035 + rand(-0.008, 0.008), 0, g);
  for (const s of [-1, 1]) {
    for (const q of [-1, 1]) box(0.11, h * 1.08, 0.11, m, q * w * 0.27, h / 2 - 0.04, s * d * 0.36, g).rotation.z = q * 0.32;
    box(w * 0.86, 0.1, 0.09, m, 0, h - 0.12, s * d * 0.36, g);
    box(w * 0.6, 0.08, 0.07, m, 0, 0.3, s * d * 0.36, g);
  }
  box(0.09, 0.09, d * 0.74, m, 0, 0.32, 0, g);
  for (let i = 0; i < 5; i++) { const a = rand(-0.6, 0.6), b = rand(-1.3, 1.3); if (i % 2) { cyl(0.13, 0.09, 0.05, tin, 10, a, h + 0.025, b, g); } else cyl(0.045, 0.04, 0.1, tin, 8, a, h + 0.05, b, g); }
  for (const b of [-0.5, 0.35]) { const q = rand(-0.4, 0.4); cyl(0.04, 0.04, 0.2, mat(0x2f5a3a, { rough: 0.2 }), 8, q, h + 0.1, b, g); cyl(0.015, 0.03, 0.1, mat(0x2f5a3a, { rough: 0.2 }), 8, q, h + 0.25, b, g); }
  g.position.set(x, 0, z);
  world.addStatic(g);
  return world.addCollider(x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2, { material: 'wood' });
}

export function workbench(game, x, z, rotY = 0) {
  const world = game.world;
  const g = new THREE.Group();
  box(2.2, 0.1, 0.9, M.plank(), 0, 0.95, 0, g);
  for (const [ox, oz] of [[-1, -0.38], [1, -0.38], [-1, 0.38], [1, 0.38]]) box(0.08, 0.95, 0.08, M.woodDark(), ox, 0.47, oz, g);
  box(0.25, 0.2, 0.18, M.metal(), -0.7, 1.1, 0, g); // vise
  box(0.6, 0.06, 0.3, mat(0x2b2d30, { metal: 0.6 }), 0.3, 1.03, 0.1, g); // parts
  box(1.8, 1.1, 0.06, M.woodDark(), 0, 1.5, 0.45, g); // pegboard
  for (let i = 0; i < 5; i++) box(0.05, 0.3, 0.05, M.metal(), -0.7 + i * 0.35, 1.6, 0.4, g);
  const lamp = box(0.2, 0.1, 0.2, mat(0xfff0c0, { emissive: 0xffd080, ei: 2 }), 0.8, 2.1, 0.2, g);
  lamp.castShadow = false;
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  world.addStatic(g);
  const hw = Math.abs(Math.cos(rotY)) > 0.5 ? 1.15 : 0.5, hd = Math.abs(Math.cos(rotY)) > 0.5 ? 0.5 : 1.15;
  world.addCollider(x - hw, 0, z - hd, x + hw, 1.0, z + hd, { material: 'wood' });
  game.addInteractable({ pos: new THREE.Vector3(x, 0, z), radius: 2.4, key: `wb${x}${z}`, text: '{key} Use field workbench', action: (p) => game.openWorkbench(p) });
  game.worldMarkers.push({ pos: new THREE.Vector3(x, 0, z), cls: 'bench', label: 'Workbench', y: 2.4 });
  game.mapFeatures.push({ x, z, w: 2.4, d: 2.4, color: '#3ac8ff' });
}

export function lamp(world, x, z, h = 5, rotY = 0) {
  const l = makeLamp(h);
  l.position.set(x, 0, z);
  l.rotation.y = rotY;
  world.addStatic(l);
  world.addCollider(x - 0.1, 0, z - 0.1, x + 0.1, h, z + 0.1, { material: 'metal', nav: true });
  return l;
}

export function pointLight(scene, x, y, z, color = 0xffd8a0, intensity = 8, dist = 18) {
  const l = new THREE.PointLight(color, intensity * 7, dist, 1.6);
  l.position.set(x, y, z);
  scene.add(l);
  return l;
}

/** Put a plant in the ground. Phones hand it to Flora, which draws distant ones as flat cards. */
function plant(world, p, x, z, snowy = true, y = 0) {
  const turn = rand(0, 6), { kind } = p.userData;
  if (settings.lowQuality && snowy && FLORA.includes(kind)) { world.flora.push([kind, x, z, p.scale.x, turn, y]); return; }
  p.position.set(x, y, z); p.rotation.y = turn;
  world.addStatic(p);
}

export function tree(world, x, z, s = 1, snowy = true) {
  plant(world, makeTree(s, snowy), x, z, snowy);
  world.addCollider(x - 0.2 * s, 0, z - 0.2 * s, x + 0.2 * s, 3 * s, z + 0.2 * s, { material: 'wood' });
}

/** Scatter bushes, rocks and stumps. No colliders: they are too low to be cover. spot() => [x, z]. */
export function undergrowth(world, n, spot, snowy = true) {
  for (let i = 0; i < n; i++) {
    const [x, z] = spot(), k = Math.random();
    if (!free(world, x - 0.6, z - 0.6, x + 0.6, z + 0.6, 0.05, 1)) continue;
    if ((world.indoor || []).some((r) => x > r[0] - 0.5 && x < r[2] + 0.5 && z > r[1] - 0.5 && z < r[3] + 0.5)) continue;
    const p = makePlant(k < 0.6 ? 'bush' : k < 0.88 ? 'rock' : 'stump', k < 0.6 ? rand(0.6, 1.1) : rand(0.35, 0.8), snowy);
    plant(world, p, x, z, snowy);
  }
}

/** Trees with colliders at random spots, skipping anywhere occupied. */
export function copse(world, n, spot, s0 = 0.9, s1 = 1.5) {
  for (let i = 0; i < n; i++) {
    const [x, z] = spot();
    if (free(world, x - 1, z - 1, x + 1, z + 1)) tree(world, x, z, rand(s0, s1));
  }
}

/** Background forest: visual only, for ground nobody can reach. spot() => [x, z] or [x, z, y]. */
export function forest(world, n, spot, s0 = 1.1, s1 = 2.2) {
  for (let i = 0; i < n; i++) {
    const [x, z, y] = spot();
    plant(world, makeTree(rand(s0, s1)), x, z, true, y);
  }
}

export function parkedTruck(world, model, x, z, rotY = 0) {
  model.position.set(x, 0, z);
  model.rotation.y = rotY;
  world.addStatic(model); // never moves, so it can join the batch
  const along = Math.abs(Math.sin(rotY)) > 0.7;
  const hx = along ? 3.6 : 1.3, hz = along ? 1.3 : 3.6;
  world.addCollider(x - hx, 0, z - hz, x + hx, 2.8, z + hz, { material: 'metal' });
  return model;
}

/** Burnt saloon: sloping screens, gaping windows, sprung bonnet, flat tyres. */
export function carShell(g, color, seed = Math.random()) {
  const m = mat(color, { rough: 0.9, edge: 0.6, surf: 'metal' }), dark = mat(0x121110), trim = mat(0x1c1a18, { edge: 0.6, surf: 'metal' });
  box(1.84, 0.5, 4.1, m, 0, 0.58, 0, g);
  hull(1.88, 0.22, 4.2, { f: 0.1, b: 0.06, s: 0.08 }, m, 0, 0.93, 0, g);
  hull(1.62, 0.5, 2.3, { f: 0.62, b: 0.4, s: 0.16 }, dark, 0, 1.28, 0.3, g); // empty glasshouse
  hull(1.36, 0.07, 1.34, { f: 0.05, b: 0.05, s: 0.05 }, m, 0, 1.55, 0.4, g); // roof
  for (const s of [-1, 1]) {
    const a = box(0.07, 0.8, 0.08, m, s * 0.74, 1.28, -0.52, g); a.rotation.set(0.9, 0, s * 0.28);
    const c = box(0.07, 0.62, 0.1, m, s * 0.74, 1.28, 1.24, g); c.rotation.set(-0.67, 0, s * 0.28);
    box(0.07, 0.54, 0.09, m, s * 0.75, 1.28, 0.42, g).rotation.z = s * 0.3;
    for (const z of [-1.3, 1.3]) { hull(0.16, 0.16, 1.05, { f: 0.2, b: 0.2, l: s < 0 ? 0.06 : 0, r: s > 0 ? 0.06 : 0 }, m, s * 0.96, 0.78, z, g); box(0.1, 0.36, 0.84, dark, s * 0.9, 0.5, z, g); }
    box(0.02, 0.46, 0.03, trim, s * 0.93, 0.66, -0.62, g); box(0.02, 0.46, 0.03, trim, s * 0.93, 0.66, 0.42, g);
    cyl(0.12, 0.12, 0.05, dark, 10, s * 0.66, 0.78, -2.08, g).rotation.x = Math.PI / 2; // empty headlamps
  }
  const door = box(0.06, 0.5, 0.98, m, 1.25, 0.72, -0.42, g); door.rotation.y = 0.75 + seed * 0.3; // hangs open
  hull(1.94, 0.2, 0.26, { f: 0.08, s: 0.05 }, trim, 0, 0.42, -2.12, g).rotation.z = 0.05;
  hull(1.94, 0.2, 0.26, { b: 0.08, s: 0.05 }, trim, 0, 0.45, 2.12, g);
  for (let i = 0; i < 6; i++) box(0.12, 0.14, 0.04, dark, -0.4 + i * 0.16, 0.76, -2.09, g); // grille
  const bon = hull(1.5, 0.06, 1.15, { f: 0.08, s: 0.06 }, m, -0.05, 1.26, -1.3, g); bon.rotation.set(-0.42, 0, 0.1); // sprung bonnet
  for (const x of [-0.9, 0.9]) for (const z of [-1.3, 1.3]) {
    const w = cyl(0.33, 0.33, 0.24, mat(0x111111), 12, x, 0.3, z, g); w.rotation.z = Math.PI / 2;
    const r = cyl(0.19, 0.19, 0.27, M.rust(), 10, x, 0.3, z, g); r.rotation.z = Math.PI / 2;
  }
}

export function wreckCar(world, x, z, rotY = 0, color = 0x3a332e) {
  const g = new THREE.Group();
  carShell(g, color);
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  g.rotation.z = rand(-0.06, 0.06);
  world.addStatic(g);
  const along = Math.abs(Math.sin(rotY)) > 0.7;
  const hx = along ? 2.1 : 0.95, hz = along ? 0.95 : 2.1;
  world.addCollider(x - hx, 0, z - hz, x + hx, 1.55, z + hz, { material: 'metal' });
  return g;
}

let circleGeo = null;
export function crater(world, x, z, r = 3) {
  circleGeo ||= new THREE.CircleGeometry(1, 18);
  (world.bare || (world.bare = [])).push([x, z, r]);
  const m = new THREE.Mesh(circleGeo, mat(0x3b3631, { rough: 1, surf: 'asphalt' }));
  m.rotation.x = -Math.PI / 2;
  m.scale.set(r, r, 1);
  m.position.set(x, 0.02, z);
  m.receiveShadow = true;
  world.addStatic(m);
  // Rubble lip pieces
  const n = settings.lowQuality ? 7 : 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.2, 0.2), R = r * rand(0.88, 1.08), w = rand(0.4, 1.1), d = rand(0.4, 0.9);
    const b = hull(w, rand(0.2, 0.46), d, { f: d * rand(0.1, 0.4), b: d * rand(0.1, 0.4), l: w * rand(0.1, 0.4), r: w * rand(0.1, 0.4) }, mat(0x5e574d, { edge: 0.4, surf: 'block' }), x + Math.cos(a) * R, 0.12, z + Math.sin(a) * R);
    b.rotation.set(rand(-0.15, 0.15), rand(0, 3), rand(-0.15, 0.15));
    world.addStatic(b);
  }
}

export function tankTrap(world, x, z) {
  const g = new THREE.Group();
  const m = M.rust();
  // Three lengths of I-beam welded round a pair of gusset plates
  const beam = () => { const b = new THREE.Group(); box(0.05, 0.16, 1.9, m, 0, 0, 0, b); for (const s of [-1, 1]) box(0.2, 0.035, 1.9, m, 0, s * 0.09, 0, b); b.position.y = 0.6; g.add(b); return b; };
  beam().rotation.set(0.6, 0, 0); beam().rotation.set(-0.6, 0, 0);
  const c = beam(); c.rotation.order = 'ZYX'; c.rotation.set(0, Math.PI / 2, 0.6);
  for (const s of [-1, 1]) box(0.05, 0.42, 0.42, M.metal(), s * 0.13, 0.6, 0, g).rotation.x = 0.785;
  g.position.set(x, 0, z);
  g.rotation.y = rand(0, 1);
  world.addStatic(g);
  world.addCollider(x - 0.7, 0, z - 0.7, x + 0.7, 1.2, z + 0.7, { material: 'metal' });
}

export function concreteBlock(world, x, z, len = 2.5, alongX = true, h = 1.1) {
  const g = new THREE.Group(), m = M.block();
  hull(len, h * 0.45, 0.8, { f: 0.04, b: 0.04, s: 0.02 }, m, 0, h * 0.225, 0, g);
  hull(len - 0.04, h * 0.55, 0.72, { f: 0.12, b: 0.12, s: 0.1 }, m, 0, h * 0.725, 0, g);
  for (const s of [-1, 1]) { // lifting loops and worn hazard stripes
    box(0.03, 0.12, 0.03, M.rust(), s * len * 0.3 - 0.08, h + 0.05, 0, g); box(0.03, 0.12, 0.03, M.rust(), s * len * 0.3 + 0.08, h + 0.05, 0, g); box(0.19, 0.03, 0.03, M.rust(), s * len * 0.3, h + 0.11, 0, g);
    for (let i = 0; i < Math.round(len / 0.5); i++) if (i % 2) box(0.22, 0.42, 0.02, mat(0xb08a2a, { surf: 'metal' }), -len / 2 + 0.25 + i * 0.5, h * 0.24, s * 0.4, g).rotation.z = 0.5;
  }
  g.position.set(x, 0, z);
  if (!alongX) g.rotation.y = Math.PI / 2;
  world.addStatic(g);
  return world.addCollider(x - (alongX ? len / 2 : 0.4), 0, z - (alongX ? 0.4 : len / 2), x + (alongX ? len / 2 : 0.4), h, z + (alongX ? 0.4 : len / 2), { material: 'concrete' });
}

// ---------------------------------------------------------------------------------------------
// Extra cover & set dressing. Every prop is static and batched, so a busier level costs almost
// nothing at draw time. Placement helpers skip (with a console warning) if a spot is occupied.

/** True when the footprint [x0..x1]×[z0..z1] is free of move-blocking colliders. */
export function free(world, x0, z0, x1, z1, y0 = 0.05, y1 = 2) {
  return !world.overlapsBox(Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1));
}
function claim(world, what, x, z, hx, hz, y = 0) {
  if (y > 0 || free(world, x - hx, z - hz, x + hx, z + hz)) return true;
  console.debug(`[layout] skipped ${what} at ${x.toFixed(1)},${z.toFixed(1)}`);
  return false;
}

let jerseyShape = null;
/** One barrier length with the real sloped profile: wide foot, tapering to a narrow top. */
export function jerseySegment(len, material, x, parent) {
  jerseyShape ||= new THREE.Shape([[-0.39, 0], [0.39, 0], [0.39, 0.12], [0.2, 0.42], [0.12, 1.15], [0.08, 1.2], [-0.08, 1.2], [-0.12, 1.15], [-0.2, 0.42], [-0.39, 0.12]].map((p) => new THREE.Vector2(...p)));
  const geo = new THREE.ExtrudeGeometry(jerseyShape, { depth: len, bevelEnabled: false });
  geo.translate(0, 0, -len / 2); geo.rotateY(Math.PI / 2);
  const m = new THREE.Mesh(geo, mat(material.color.getHex(), { rough: 0.95, surf: 'block' }));
  m.position.x = x; m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Concrete jersey barrier — 1.2 m tall: crouch fully behind it, stand to shoot over. */
export function jersey(world, x, z, len = 3, alongX = true) {
  if (!claim(world, 'jersey', x, z, alongX ? len / 2 : 0.4, alongX ? 0.4 : len / 2)) return null;
  const g = new THREE.Group();
  const m = M.concrete();
  const n = Math.max(1, Math.round(len / 1.5)), seg = len / n;
  for (let i = 0; i < n; i++) {
    const o = -len / 2 + (i + 0.5) * seg;
    jerseySegment(seg - 0.04, m, o, g);
    box(seg - 0.04, 0.06, 0.31, mat(i % 2 ? 0xd8d4c8 : 0xb03a2a, { edge: 0.55, surf: 'metal' }), o, 0.95, 0, g); // painted band
    for (const sx of [-1, 1]) box(0.3, 0.12, 0.8, mat(0x1c1d1c), o + sx * seg * 0.24, 0.05, 0, g); // forklift slots
    if (i) box(0.05, 0.9, 0.07, M.rust(), o - seg / 2, 0.62, 0, g); // locking pin
  }
  g.position.set(x, 0, z);
  if (!alongX) g.rotation.y = Math.PI / 2;
  world.addStatic(g);
  return world.addCollider(x - (alongX ? len / 2 : 0.4), 0, z - (alongX ? 0.4 : len / 2), x + (alongX ? len / 2 : 0.4), 1.2, z + (alongX ? 0.4 : len / 2), { material: 'concrete' });
}

/** Wire-mesh sand baskets (HESCO style), 1.35 m tall. n baskets in a row. */
export function hesco(world, x, z, n = 3, alongX = true) {
  const len = n * 1.1;
  if (!claim(world, 'hesco', x, z, alongX ? len / 2 : 0.55, alongX ? 0.55 : len / 2)) return null;
  const g = new THREE.Group();
  const cage = mat(0xa09276, { rough: 1, surf: 'cloth' }), wire = mat(0x5c5e5c, { metal: 0.5, rough: 0.5 });
  const sand = mat(0x8a7a58, { rough: 1, surf: 'block' });
  for (let i = 0; i < n; i++) {
    const o = -len / 2 + (i + 0.5) * 1.1;
    // Sacking bulges between the wires, and the fill heaps up unevenly.
    hull(1.0, 0.66, 1.0, { f: -0.04, b: -0.04, s: -0.03 }, cage, o, 0.33, 0, g);
    hull(1.08, 0.64, 1.08, { f: 0.06, b: 0.06, s: 0.05 }, cage, o, 0.98, 0, g);
    hull(0.92, 0.14, 0.92, { f: rand(0.15, 0.4), b: rand(0.15, 0.4), l: rand(0.15, 0.4), r: rand(0.15, 0.4) }, sand, o, 1.35, 0, g);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 5; k++) { box(0.018, 1.32, 0.018, wire, o - 0.5 + k * 0.25, 0.66, s * 0.55, g); box(1.09, 0.018, 0.018, wire, o, 0.1 + k * 0.3, s * 0.55, g); }
      if ((s < 0 && i === 0) || (s > 0 && i === n - 1)) for (let k = 0; k < 5; k++) { box(0.018, 1.32, 0.018, wire, o + s * 0.55, 0.66, -0.5 + k * 0.25, g); box(0.018, 0.018, 1.09, wire, o + s * 0.55, 0.1 + k * 0.3, 0, g); }
    }
  }
  g.position.set(x, 0, z);
  if (!alongX) g.rotation.y = Math.PI / 2;
  world.addStatic(g);
  return world.addCollider(x - (alongX ? len / 2 : 0.55), 0, z - (alongX ? 0.55 : len / 2), x + (alongX ? len / 2 : 0.55), 1.35, z + (alongX ? 0.55 : len / 2), { material: 'sand' });
}

const CONTAINER_COLORS = [0x8a3a2a, 0x2f5a8a, 0x3f6b45, 0xb5642a, 0x6a6e72];
/** Corrugated shipping container (6.1 × 2.6 × 2.44). y lets you stack one on another. */
export function container(world, x, z, alongX = true, color = CONTAINER_COLORS[0], y = 0) {
  const L = 6.1, H = 2.6, W = 2.44;
  const hx = alongX ? L / 2 : W / 2, hz = alongX ? W / 2 : L / 2;
  if (!claim(world, 'container', x, z, hx, hz, y)) return null;
  const g = new THREE.Group();
  const m = mat(color, { rough: 0.75, metal: 0.25, edge: 0.6, surf: 'metal' });
  const dark = mat(new THREE.Color(color).multiplyScalar(0.55).getHex(), { rough: 0.7, metal: 0.3, edge: 0.6, surf: 'metal' });
  box(L, H - 0.1, W, m, 0, H / 2, 0, g);
  for (let i = 0; i < 17; i++) for (const s of [-1, 1]) hull(0.2, 0.06, H - 0.36, { s: 0.05 }, m, -L / 2 + 0.42 + i * 0.33, H / 2, s * (W / 2 + 0.02), g).rotation.x = (s * Math.PI) / 2; // pressed ribs
  for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(0.18, H, 0.18, dark, ox * (L / 2 - 0.07), H / 2, oz * (W / 2 - 0.07), g);
  box(L, 0.12, W + 0.04, dark, 0, H - 0.06, 0, g);
  box(L, 0.14, W + 0.04, dark, 0, 0.07, 0, g);
  for (const oz of [-0.6, -0.2, 0.2, 0.6]) box(0.06, H - 0.4, 0.05, dark, L / 2 + 0.02, H / 2, oz, g); // door bars
  for (const oz of [-0.6, -0.2, 0.2, 0.6]) { box(0.06, 0.05, 0.26, M.metal(), L / 2 + 0.05, 1.1, oz + 0.08, g); for (const y of [0.35, H - 0.35]) box(0.08, 0.1, 0.12, M.metal(), L / 2 + 0.03, y, oz, g); }
  box(0.03, H - 0.3, 0.03, mat(0x111111), L / 2 + 0.01, H / 2, 0, g); // gap between the doors
  for (const s of [-1, 1]) for (const e of [-1, 1]) for (const yy of [0.09, H - 0.09]) box(0.24, 0.2, 0.24, dark, e * (L / 2 - 0.1), yy, s * (W / 2 - 0.1), g); // corner castings
  for (const s of [-1, 1]) { box(1.25, 0.5, 0.02, mat(0xd8d4c8, { surf: 'metal' }), -1.3, 1.95, s * (W / 2 + 0.055), g); for (let i = 0; i < 5; i++) box(0.12, 0.22 + (i % 2) * 0.08, 0.02, dark, -1.75 + i * 0.22, 1.95, s * (W / 2 + 0.065), g); } // painted plate
  g.position.set(x, y, z);
  if (!alongX) g.rotation.y = Math.PI / 2;
  world.addStatic(g);
  return world.addCollider(x - hx, y, z - hz, x + hx, y + H, z + hz, { material: 'metal' });
}
container.colors = CONTAINER_COLORS;

/** Small hut with a door you can duck into. side: 'n'|'s'|'e'|'w'. */
export function shed(world, x0, z0, x1, z1, side = 'e', material = M.wood(), h = 2.8) {
  if (!claim(world, 'shed', (x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2 + 0.3, (z1 - z0) / 2 + 0.3)) return;
  // Door centred on a 1 m nav cell so the AI can path through it too.
  const at = Math.floor(side === 'n' || side === 's' ? (x0 + x1) / 2 : (z0 + z1) / 2) + 0.5;
  building(world, x0, z0, x1, z1, h, material, M.roof(), [{ side, at, w: 2.1 }], { lintel: 2.1, floor: M.plank() });
  // Two posters, one on each side wall. Which two depends on where the hut stands.
  const pickArt = Math.floor(wobble(x0, z0, x1)() * POSTERS.length), plankWall = ['siding', 'grain'].includes(material.userData.surf), sides = side === 'n' || side === 's' ? ['w', 'e'] : ['n', 's'];
  sides.forEach((q, i) => hang(world, [x0, z0, x1, z1], q, POSTERS[(pickArt + i * 3) % POSTERS.length], side === 'n' || side === 's' ? (z0 + z1) / 2 : (x0 + x1) / 2, Math.min(1.6, h - 0.95), Math.min(1.35, h - 1.1), { board: plankWall }));
  // Window slit opposite the door for a peek-shot.
  const sx = side === 'e' ? x0 : side === 'w' ? x1 : (x0 + x1) / 2, sz = side === 'n' ? z1 : side === 's' ? z0 : (z0 + z1) / 2;
  world.addBox(sx, 1.5, sz, side === 'e' || side === 'w' ? 0.34 : 1.2, 0.32, side === 'e' || side === 'w' ? 1.2 : 0.34, mat(0x1a1c1e), { collide: false });
}

/** Roofless ruined house: broken walls of mixed height, doorways and rubble. */
export function ruinHouse(world, x, z, w = 7, d = 6, material = M.brick()) {
  if (!claim(world, 'ruin', x, z, w / 2 + 0.3, d / 2 + 0.3)) return;
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  wall(world, x0, z0, x1, z0, 2.9, 0.35, material, { gaps: [{ at: x - w * 0.18, w: 1.8 }, { at: x + w * 0.3, w: 1.0 }] });
  wall(world, x0, z1, x0 + w * 0.55, z1, 1.3, 0.35, material);
  wall(world, x0 + w * 0.55 + 1.6, z1, x1, z1, 2.2, 0.35, material);
  wall(world, x0, z0, x0, z1, 2.4, 0.35, material, { gaps: [{ at: z + d * 0.15, w: 1.1 }] });
  wall(world, x1, z0, x1, z1, 1.25, 0.35, material);
  world.addBox(x, 0, z, w, 0.03, d, mat(0x4a4038, { rough: 1, surf: 'block' }), { collide: false });
  // A broken gable and rubble heaps
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) box(0.34 * (6 - i), 0.23, 0.35, material, -w / 2 + 0.17 * (6 - i) + (i % 2) * 0.1, 3.0 + i * 0.23, -d / 2, g);
  const rub = mat(0x6a5c50, { edge: 0.4, surf: 'block' });
  for (let i = 0; i < (settings.lowQuality ? 8 : 18); i++) {
    const k = i < 7 ? 1 : 0.45, bw = rand(0.4, 0.9) * k, bd = rand(0.4, 0.8) * k;
    const b = hull(bw, rand(0.2, 0.45) * k, bd, { f: bd * rand(0, 0.35), b: bd * rand(0, 0.35), l: bw * rand(0, 0.35), r: bw * rand(0, 0.35) }, i % 2 ? rub : material, rand(-w / 2 + 0.8, w / 2 - 0.8), 0.15 * k, rand(-d / 2 + 0.8, d / 2 - 0.8), g);
    b.rotation.set(rand(-0.3, 0.3), rand(0, 3), rand(-0.3, 0.3));
  }
  // Charred roof timbers fallen across the walls
  for (const [bx, bz, l, ry, rz] of [[-w * 0.15, -d * 0.1, d * 0.95, 1.2, 0.42], [w * 0.18, d * 0.05, d * 0.8, 1.75, 0.5], [w * 0.05, -d * 0.2, w * 0.6, 0.3, 0.12]]) {
    const b = box(l, 0.15, 0.17, M.burnt(), bx, 0.35 + Math.sin(rz) * l * 0.5, bz, g); b.rotation.order = 'YXZ'; b.rotation.set(0, ry, rz);
  }
  g.position.set(x, 0, z);
  world.addStatic(g);
  // The soldiers who held the place pasted one up on the tallest wall.
  hang(world, [x0, z0, x1, z1], 'n', POSTERS[Math.floor(wobble(x, z, w)() * POSTERS.length)], x + w * 0.085, 1.55, 1.3, { t: 0.35 });
}

/** Low wall / garden fence. */
export function lowWall(world, x, z, len = 3, alongX = true, h = 1.2, material = M.brick()) {
  if (!claim(world, 'lowWall', x, z, alongX ? len / 2 : 0.2, alongX ? 0.2 : len / 2)) return null;
  const c = world.addBox(x, 0, z, alongX ? len : 0.4, h, alongX ? 0.4 : len, material, { material: 'concrete' });
  const a = alongX ? x : z;
  trimWall(world, a - len / 2, a + len / 2, alongX, alongX ? z : x, 0, h, 0.4, material, {});
  return c;
}

/** Oil drum with a flickering fire in it (no light source — emissive only, so it is free). */
const flameMats = [];
export function fireBarrel(world, x, z) {
  if (!claim(world, 'fireBarrel', x, z, 0.35, 0.35)) return;
  barrel(world, x, z);
  if (!flameMats.length) {
    flameMats.push(new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    flameMats.push(new THREE.MeshBasicMaterial({ color: 0xff5a1a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  }
  const f = new THREE.Group();
  const a = box(0.34, 0.5, 0.34, flameMats[0], 0, 0.25, 0, f);
  const b = box(0.24, 0.7, 0.24, flameMats[1], 0, 0.35, 0, f);
  a.castShadow = b.castShadow = false;
  f.position.set(x, 0.95, z);
  world.scene.add(f);
  const ph = rand(0, 10);
  world.anims.push((dt, t) => {
    const k = Math.sin(t * 17 + ph) * 0.5 + Math.sin(t * 29 + ph * 2) * 0.5;
    a.scale.set(1 + k * 0.12, 1 + k * 0.3, 1 - k * 0.1);
    b.scale.set(1 - k * 0.1, 1 - k * 0.25 + Math.sin(t * 7 + ph) * 0.15, 1 + k * 0.1);
    b.rotation.y = t * 3 + ph; a.rotation.y = -t * 2;
  });
  return f;
}

/** Waving flag cloth. */
export function waveFlag(world, flag) {
  const cloth = flag.userData.cloth;
  if (!cloth) return;
  const ph = rand(0, 6);
  world.anims.push((dt, t) => {
    cloth.rotation.y = Math.sin(t * 1.7 + ph) * 0.28 + Math.sin(t * 4.3 + ph) * 0.07;
    cloth.children.forEach((c, i) => { c.rotation.y = Math.sin(t * 5 + i * 0.8 + ph) * 0.12; });
  });
}

/** Power line along Z at x: poles every `step` metres with sagging wires (visual + thin pole colliders). */
export function powerLine(world, x, z0, z1, step = 34) {
  const g = new THREE.Group();
  const wood = M.woodDark();
  const wire = mat(0x1a1a1a);
  const zs = [];
  for (let z = z0; z > z1; z -= step) if (free(world, x - 0.4, z - 0.4, x + 0.4, z + 0.4)) zs.push(z);
  zs.forEach((z, i) => {
    cyl(0.12, 0.15, 7.5, wood, 6, x, 3.75, z, g);
    box(1.8, 0.12, 0.12, wood, x, 7.1, z, g);
    for (const s of [-1, 1]) { box(0.95, 0.06, 0.06, wood, x + s * 0.38, 6.8, z + 0.08, g).rotation.z = s * 0.62; cyl(0.05, 0.07, 0.16, mat(0x7a8a84, { rough: 0.3 }), 7, x + s * 0.75, 7.22, z, g); }
    world.addCollider(x - 0.14, 0, z - 0.14, x + 0.14, 7.5, z + 0.14, { material: 'wood' });
    if (i === 0) return;
    const zp = zs[i - 1];
    for (const ox of [-0.75, 0.75]) {
      // Three segments approximate the sag.
      const pts = [0, 0.33, 0.66, 1].map((t) => [zp + (z - zp) * t, 7.15 - Math.sin(t * Math.PI) * 0.9]);
      for (let k = 0; k < 3; k++) {
        const [za, ya] = pts[k], [zb, yb] = pts[k + 1];
        const len = Math.hypot(zb - za, yb - ya);
        const w = box(0.03, 0.03, len, wire, x + ox, (ya + yb) / 2, (za + zb) / 2, g);
        w.rotation.x = Math.atan2(-(yb - ya), zb - za);
        w.castShadow = false;
      }
    }
  });
  world.addStatic(g);
}

/** Burnt-out bus — big, long hard cover. */
export function busWreck(world, x, z, alongX = false) {
  const L = 9, W = 2.5, H = 2.7;
  const hx = alongX ? L / 2 : W / 2, hz = alongX ? W / 2 : L / 2;
  if (!claim(world, 'bus', x, z, hx, hz)) return;
  const g = new THREE.Group();
  const body = mat(0x6b5440, { rough: 0.95, edge: 0.6, surf: 'metal' });
  const soot = mat(0x241f1c, { rough: 1, edge: 0.6 });
  box(W, 1.2, L, body, 0, 0.95, 0, g);
  box(W - 0.1, 0.9, L - 0.16, soot, 0, 2.0, 0, g); // window band, burnt out
  for (let i = 0; i < 7; i++) box(W + 0.04, 0.9, 0.14, body, 0, 2.0, -L / 2 + 0.6 + i * 1.3, g); // pillars
  hull(W, 0.26, L, { s: 0.3, f: 0.2, b: 0.2 }, body, 0, 2.58, 0, g);
  for (const s of [-1, 1]) {
    box(0.05, 0.08, L, soot, s * (W / 2 + 0.01), 1.5, 0, g); box(0.05, 0.14, L - 0.1, soot, s * (W / 2 + 0.01), 0.42, 0, g); // trim strips
    for (const oz of [-L / 2 + 1.4, L / 2 - 1.6]) hull(0.12, 0.2, 1.5, { f: 0.3, b: 0.3 }, body, s * (W / 2 + 0.03), 0.98, oz, g); // arches
    for (const e of [-1, 1]) cyl(0.13, 0.13, 0.05, soot, 10, s * 0.85, 0.85, e * (L / 2 + 0.01), g).rotation.x = Math.PI / 2;
  }
  for (const e of [-1, 1]) { hull(W + 0.08, 0.24, 0.24, e < 0 ? { f: 0.08 } : { b: 0.08 }, soot, 0, 0.5, e * (L / 2 + 0.06), g); box(0.12, 0.92, 0.1, body, 0, 2.0, e * (L / 2 - 0.05), g); }
  box(0.9, 1.7, 0.05, soot, W / 2 - 0.02, 1.35, -L / 2 + 2.6, g).rotation.y = Math.PI / 2; // doorway
  for (const oz of [-1.5, 1.8]) hull(0.9, 0.16, 0.9, { f: 0.12, b: 0.12, s: 0.12 }, body, 0, 2.76, oz, g); // roof hatches
  for (const oz of [-L / 2 + 1.4, L / 2 - 1.6]) for (const ox of [-1, 1]) { const wh = cyl(0.5, 0.5, 0.3, mat(0x111111), 8, ox * (W / 2 - 0.1), 0.35, oz, g); wh.rotation.z = Math.PI / 2; }
  g.position.set(x, 0, z);
  if (alongX) g.rotation.y = Math.PI / 2;
  g.rotation.z = rand(-0.04, 0.04);
  world.addStatic(g);
  world.addCollider(x - hx, 0, z - hz, x + hx, H, z + hz, { material: 'metal' });
}

// ------------------------------------------------------------------ improvised barricades
/** Rough timber barricade: crossed legs, mismatched planks, wire along the top. 1.2 m, crouch to hide. */
export function timberBarricade(world, x, z, len = 3, alongX = true) {
  if (!claim(world, 'barricade', x, z, alongX ? len / 2 : 0.4, alongX ? 0.4 : len / 2)) return null;
  const g = new THREE.Group(), m = M.timber(), dark = M.woodDark(), r = wobble(x, z, len), n = Math.max(2, Math.round(len / 1.4));
  for (let i = 0; i < n; i++) {
    const a = -len / 2 + 0.25 + (i / (n - 1)) * (len - 0.5);
    for (const s of [-1, 1]) box(0.13, 1.42, 0.13, dark, a + s * 0.03, 0.62, 0, g).rotation.x = s * 0.5;
  }
  for (const [k, y] of [0.2, 0.47, 0.75, 1.02].entries()) for (const s of k === 0 || k === 2 ? [-1, 1] : [-1]) {
    const b = box(len * (0.9 + r() * 0.16), 0.2 + r() * 0.07, 0.055, r() < 0.3 ? dark : m, (r() - 0.5) * 0.2, y, s * (0.1 + Math.abs(y - 0.6) * 0.55), g);
    b.rotation.set(s * (y > 0.6 ? -0.4 : 0.4) * 0.6, 0, (r() - 0.5) * 0.09);
  }
  const patch = box(0.75, 0.62, 0.03, M.roof(), len * (r() - 0.5) * 0.5, 0.62, -0.24, g); patch.rotation.z = 0.12; // tin sheet nailed on
  if (!settings.lowQuality) wireCoil(g, len, 1.2, 0.13);
  for (const a of [-0.3, 0.32]) { const b = new THREE.Mesh(bagGeo(), M.sandbag()); b.position.set(a * len, 0.11, 0.42); b.rotation.y = r() * 0.5; b.castShadow = b.receiveShadow = true; g.add(b); }
  g.position.set(x, 0, z);
  if (!alongX) g.rotation.y = Math.PI / 2;
  world.addStatic(g);
  return world.addCollider(x - (alongX ? len / 2 : 0.35), 0, z - (alongX ? 0.35 : len / 2), x + (alongX ? len / 2 : 0.35), 1.2, z + (alongX ? 0.35 : len / 2), { material: 'wood' });
}

/** Coil of barbed wire along X, centred at height y. */
export function wireCoil(g, len, y, r = 0.3, step = 0.2) {
  const m = mat(0x74797c, { metal: 0.6, rough: 0.45 }), n = Math.round(len / step);
  for (let i = 0; i < n; i++) {
    const c = ring(r, 0.009, m, -len / 2 + (i + 0.5) * step, y, 0, g, 10); c.rotation.set(0.35 * (i % 2 ? 1 : -1), 0, Math.PI / 2 + 0.3);
    c.castShadow = false;
  }
}

/** Knife rest: crossed stakes on a pole, wrapped in wire, with steel plates hung on it to stop bullets. */
export function wireRest(world, x, z, len = 3.4, alongX = true) {
  if (!claim(world, 'wire', x, z, alongX ? len / 2 : 0.45, alongX ? 0.45 : len / 2)) return null;
  const g = new THREE.Group(), m = M.woodDark();
  box(len, 0.1, 0.1, m, 0, 0.62, 0, g);
  for (const a of [-len / 2 + 0.2, 0, len / 2 - 0.2]) for (const s of [-1, 1]) box(0.09, 1.5, 0.09, m, a + s * 0.05, 0.6, 0, g).rotation.x = s * 0.65;
  const plates = Math.max(2, Math.round(len / 1.1)), pw = len / plates;
  for (let i = 0; i < plates; i++) hull(pw - 0.02, 1.02, 0.07, { s: 0.04 }, i % 2 ? M.rust() : M.metal(), -len / 2 + (i + 0.5) * pw, 0.55, (i % 2 ? 1 : -1) * 0.06, g).rotation.z = (i % 2 ? 1 : -1) * 0.03;
  wireCoil(g, len, 0.78, 0.36, settings.lowQuality ? 0.36 : 0.17);
  wireCoil(g, len, 0.3, 0.26, settings.lowQuality ? 0.4 : 0.22);
  g.position.set(x, 0, z);
  if (!alongX) g.rotation.y = Math.PI / 2;
  world.addStatic(g);
  return world.addCollider(x - (alongX ? len / 2 : 0.4), 0, z - (alongX ? 0.4 : len / 2), x + (alongX ? len / 2 : 0.4), 1.1, z + (alongX ? 0.4 : len / 2), { material: 'metal' });
}

/** Wall of old truck tyres, n stacks wide, 1.2 m tall. */
export function tyreWall(world, x, z, n = 3, alongX = true) {
  const len = n * 0.95;
  if (!claim(world, 'tyres', x, z, alongX ? len / 2 : 0.47, alongX ? 0.47 : len / 2)) return null;
  const g = new THREE.Group(), m = mat(0x222324, { rough: 0.95, surf: 'cloth' });
  for (let i = 0; i < n; i++) for (let k = 0; k < 5; k++) {
    const t = ring(0.33, 0.125, m, -len / 2 + (i + 0.5) * 0.95 + rand(-0.05, 0.05), 0.12 + k * 0.235, rand(-0.05, 0.05), g, 14);
    t.rotation.set(rand(-0.05, 0.05), rand(0, 3), rand(-0.05, 0.05));
  }
  box(0.09, 1.5, 0.09, M.rust(), 0, 0.75, 0, g).rotation.z = 0.06;
  g.position.set(x, 0, z);
  if (!alongX) g.rotation.y = Math.PI / 2;
  world.addStatic(g);
  return world.addCollider(x - (alongX ? len / 2 : 0.45), 0, z - (alongX ? 0.45 : len / 2), x + (alongX ? len / 2 : 0.45), 1.2, z + (alongX ? 0.45 : len / 2), { material: 'sand' });
}

/** Table kicked over for cover. */
export function tippedTable(world, x, z, len = 2, alongX = true) {
  if (!claim(world, 'table', x, z, alongX ? len / 2 : 0.35, alongX ? 0.35 : len / 2)) return null;
  const g = new THREE.Group(), m = M.timber();
  for (let i = 0; i < 4; i++) box(len + rand(-0.05, 0.05), 0.26, 0.07, m, 0, 0.15 + i * 0.275, 0, g);
  for (const a of [-1, 1]) { box(0.1, 1.05, 0.05, m, a * len * 0.38, 0.56, 0.06, g); for (const y of [0.14, 0.95]) box(0.09, 0.09, 0.62, m, a * len * 0.4, y, 0.34, g); }
  g.position.set(x, 0, z);
  if (!alongX) g.rotation.y = Math.PI / 2;
  world.addStatic(g);
  return world.addCollider(x - (alongX ? len / 2 : 0.2), 0, z - (alongX ? 0.2 : len / 2), x + (alongX ? len / 2 : 0.2), 1.1, z + (alongX ? 0.2 : len / 2), { material: 'wood' });
}
