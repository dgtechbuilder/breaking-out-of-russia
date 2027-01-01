// Full-body barriers: tall enough to hide someone standing up (1.82 m), and like every barrier in
// the game they stop bullets from both sides. Cheap on phones: a few sloped shapes each, all batched.
import * as THREE from 'three';
import { M, free } from './common.js';
import { mat, box, hull } from '../core/models.js';
import { settings } from '../core/input.js';

// Repeatable wobble per spot, so a barrier looks the same on every retry.
const spotRand = (x, z) => { let s = (Math.abs(Math.round(x * 131 + z * 977)) % 2147483645) + 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };

function place(world, what, g, x, z, len, t, h, alongX, material) {
  const hx = (alongX ? len : t) / 2, hz = (alongX ? t : len) / 2;
  if (!free(world, x - hx, z - hz, x + hx, z + hz)) { console.debug(`[layout] skipped ${what} at ${x},${z}`); return null; }
  g.position.set(x, 0, z);
  if (!alongX) g.rotation.y = Math.PI / 2;
  world.addStatic(g);
  const c = world.addCollider(x - hx, 0, z - hz, x + hx, h, z + hz, { material });
  c.tall = true;
  return c;
}

/** One concrete T-wall slab, w wide, standing at x in parent. */
export function tWallSlab(parent, x, w, h = 2.4, r = Math.random) {
  const m = M.block(), dh = (r() - 0.5) * 0.1;
  hull(w - 0.03, 0.34, 0.84, { f: 0.22, b: 0.22, s: 0.01 }, m, x, 0.17, 0, parent);
  hull(w - 0.05, h - 0.3 + dh, 0.44, { f: 0.09, b: 0.09, s: 0.02 }, m, x, 0.3 + (h - 0.3 + dh) / 2, 0, parent);
  const chip = r() < 0.5 ? 1 : -1; // a corner knocked about on top
  hull(w * 0.55, 0.14, 0.25, { f: 0.05, b: 0.05, l: chip > 0 ? 0.03 : 0.3, r: chip > 0 ? 0.3 : 0.03 }, m, x - chip * w * 0.18, h + dh + 0.05, 0, parent);
  for (const s of [-1, 1]) box(w * 0.5, 0.2, 0.03, mat(0xb08a2a, { surf: 'metal' }), x + chip * 0.1, 1.62, s * 0.165, parent).rotation.x = -s * 0.045; // worn paint
  if (!settings.lowQuality) box(0.2, 0.05, 0.05, M.rust(), x + chip * w * 0.28, h + dh + 0.05, 0, parent);
}

/** Row of concrete T-walls, 2.4 m tall. */
export function tWall(world, x, z, len = 3, alongX = true, h = 2.4) {
  const g = new THREE.Group(), n = Math.max(1, Math.round(len / 1.5)), w = len / n, r = spotRand(x, z);
  for (let i = 0; i < n; i++) tWallSlab(g, -len / 2 + (i + 0.5) * w, w, h, r);
  return place(world, 'tWall', g, x, z, len, 0.5, h, alongX, 'concrete');
}

/** One upright steel plate with a welded frame. */
export function steelPlate(parent, x, y, z, w, h, turn = 0, color = 0x59615c) {
  const p = new THREE.Group(), m = mat(color, { rough: 0.65, metal: 0.4, edge: 0.55, surf: 'metal' });
  hull(w, h, 0.09, { s: 0.05 }, m, 0, h / 2, 0, p);
  for (const s of [-1, 1]) for (const v of [0.22, 0.78]) box(w * 0.92, 0.09, 0.05, M.rust(), 0, h * v, s * 0.06, p);
  p.position.set(x, y, z); p.rotation.y = turn;
  parent.add(p);
  return p;
}

/** Scrap steel shield, about 2.2 m tall: plates of different heights on props, weighed down at the foot. */
export function steelShield(world, x, z, len = 2.4, alongX = true) {
  const g = new THREE.Group(), n = Math.max(2, Math.round(len / 1.1)), w = len / n, r = spotRand(x, z);
  for (let i = 0; i < n; i++) {
    const o = -len / 2 + (i + 0.5) * w;
    steelPlate(g, o, 0, (i % 2 ? 1 : -1) * 0.05, w + 0.06, 2.18 + r() * 0.24, 0, [0x59615c, 0x6a5340, 0x4f5a46][Math.floor(r() * 3)]);
  }
  for (const a of [-1, 1]) {
    for (const s of [-1, 1]) box(0.09, 1.5, 0.09, M.metal(), a * len * 0.36, 0.68, s * 0.4, g).rotation.x = -s * 0.42;
    hull(len * 0.4, 0.26, 0.34, { f: 0.08, b: 0.08, s: 0.08 }, M.sandbag(), a * len * 0.2, 0.13, a * 0.3, g);
  }
  return place(world, 'steelShield', g, x, z, len, 0.4, 2.18, alongX, 'metal');
}

/** Sand baskets stacked two high, 2.5 m. n baskets in a row. */
export function tallHesco(world, x, z, n = 2, alongX = true) {
  const g = new THREE.Group(), len = n * 1.1, r = spotRand(x, z);
  const cage = mat(0xa09276, { rough: 1, surf: 'cloth' }), wire = mat(0x5c5e5c, { metal: 0.5, rough: 0.5 }), sand = mat(0x8a7a58, { rough: 1, surf: 'block' });
  for (let i = 0; i < n; i++) {
    const o = -len / 2 + (i + 0.5) * 1.1;
    for (const y of [0, 1.24]) {
      const q = (r() - 0.5) * 0.06;
      hull(1.02, 0.6, 1.0, { f: -0.04, b: -0.04, s: -0.03 }, cage, o, y + 0.3, q, g); // the cloth bulges in the middle
      hull(1.08, 0.64, 1.08, { f: 0.06, b: 0.06, s: 0.05 }, cage, o, y + 0.92, q, g);
    }
    hull(0.9, 0.16, 0.9, { f: r() * 0.35, b: r() * 0.35, l: r() * 0.35, r: r() * 0.35 }, sand, o, 2.53, 0, g);
    for (const s of [-1, 1]) {
      for (const a of [-0.5, 0, 0.5]) box(0.025, 2.44, 0.025, wire, o + a, 1.22, s * 0.56, g);
      for (const y of [0.08, 0.62, 1.22, 1.84, 2.42]) box(1.09, 0.025, 0.025, wire, o, y, s * 0.56, g);
    }
  }
  return place(world, 'tallHesco', g, x, z, len, 1.1, 2.48, alongX, 'sand');
}

const KINDS = { t: tWall, s: steelShield, h: tallHesco };
/** Place a list of [kind, x, z, alongX]: 't' concrete, 's' steel, 'h' sand baskets. */
export function tallCover(world, list) {
  for (const [kind, x, z, alongX = true] of list) KINDS[kind](world, x, z, undefined, alongX);
}
