// The edge of a level: a wire fence you can see but not cross, and beyond it the ground falls away
// into snowy valleys with wooded ridges on the far side.
import * as THREE from 'three';
import { M, forest } from './common.js';
import { box, hull } from '../core/models.js';
import { bakeGeometry } from '../core/world.js';
import { settings } from '../core/input.js';
import { rand, chance } from '../core/util.js';

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ fence
const TILE_W = 1.5, MESH_H = 2.25, TOP_H = 0.75; // metres: one texture repeat along the fence, the chain link, and the coil above it
let wire = null;
/** One see-through texture for the whole height: chain link below, a coil and strands of barbed wire above. */
function wireMat() {
  if (wire) return wire;
  const W = 256, H = 512, k = W / TILE_W, top = H * TOP_H / (MESH_H + TOP_H), c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d'), line = (x0, y0, x1, y1) => { x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); };
  x.strokeStyle = '#8b9397'; x.lineWidth = 2.6;
  x.save(); x.beginPath(); x.rect(0, top + 2, W, H); x.clip();
  for (let i = -H; i <= W + H; i += W / 10) { line(i, top, i + H, top + H); line(i, top, i - H, top + H); }
  x.restore();
  line(0, top + 3, W, top + 3);
  const r = 0.22 * k, mid = top * 0.5, ry = mid - 8;
  for (let i = -1; i <= 5; i++) {
    const cx = (i + 0.5) * W / 4;
    x.beginPath(); x.ellipse(cx, mid, r, ry, 0.12, 0, Math.PI * 2); x.stroke();
    for (let a = 0; a < 6; a++) { const px = cx + Math.cos(a) * r, py = mid + Math.sin(a) * ry; line(px - 6, py - 4, px + 6, py + 4); }
  }
  for (const y of [mid * 0.7, mid * 1.4]) line(0, y, W, y);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (wire = new THREE.MeshLambertMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
}

/** The wire of one whole fence, len metres along X: two long strips, the upper one leaning in. */
function wireSheet(len) {
  const v = MESH_H / (MESH_H + TOP_H), u = len / TILE_W, h = len / 2, g = new THREE.BufferGeometry();
  const row = (y, z, tv) => [[-h, y, z, 0, tv], [h, y, z, u, tv]];
  const p = [...row(0.03, 0, 0), ...row(MESH_H, 0, v), ...row(MESH_H + 0.68, 0.32, 1)];
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap((q) => q.slice(0, 3)), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(p.flatMap(() => [0, 0.5, 0.87]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(p.flatMap((q) => q.slice(3)), 2));
  g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5]);
  return new THREE.Mesh(g, wireMat());
}

let signMat = null;
function signMaterial() {
  if (!signMat) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 96;
    const k = c.getContext('2d');
    k.fillStyle = '#b3261c'; k.fillRect(0, 0, 128, 96); k.strokeStyle = '#e8e2d4'; k.lineWidth = 5; k.strokeRect(6, 6, 116, 84);
    k.fillStyle = '#e8e2d4'; k.font = '700 31px "Barlow Condensed", Arial, sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText('МИНЫ', 64, 50);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    signMat = new THREE.MeshLambertMaterial({ map: t });
  }
  return signMat;
}

/**
 * Wire fence from (x0,z0) to (x1,z1), along one axis. Stops everyone, whatever they jump off;
 * bullets and grenades pass. side = which way is "in" across the fence (+1 / -1), where the signs face.
 */
export function wireFence(g, x0, z0, x1, z1, side = 1) {
  const w = g.world, alongX = z0 === z1, len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, n = Math.max(1, Math.round(len / 4)), step = len / n;
  const post = M.concrete(), snow = M.snow(), turn = alongX ? (side > 0 ? 0 : Math.PI) : side * Math.PI / 2, signs = [];
  for (let i = 0; i <= n; i++) {
    const b = new THREE.Group(), off = -len / 2 + i * step;
    b.position.set(alongX ? cx + off : cx, 0, alongX ? cz : cz + off);
    b.rotation.y = turn;
    hull(0.2, 2.5, 0.2, { f: 0.04, b: 0.04, s: 0.04 }, post, 0, 1.25, 0, b).rotation.z = rand(-0.035, 0.035);
    box(0.09, 0.55, 0.09, post, 0, 2.66, 0.16, b).rotation.x = 0.65; // arm leaning in, over your head
    if (chance(0.6)) hull(0.6, 0.22, 0.6, { f: 0.22, b: 0.22, s: 0.22 }, snow, rand(-0.1, 0.1), 0.1, 0, b);
    if (i < n && i % 7 === 3) {
      const tilt = rand(-0.06, 0.06);
      box(0.84, 0.64, 0.03, M.metal(), step / 2, 1.45, 0.05, b).rotation.z = tilt;
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.6), signMaterial());
      s.position.set(step / 2, 1.45, 0.075); s.rotation.z = tilt;
      b.add(s); b.updateMatrixWorld(true);
      signs.push([s.geometry, s.matrixWorld.clone()]);
      b.remove(s);
    }
    w.addStatic(b);
  }
  // Wire and signs are one mesh each for the whole fence, so a long one still costs two draw calls.
  const net = wireSheet(len);
  net.position.set(cx, 0, cz); net.rotation.y = turn;
  g.scene.add(net);
  if (signs.length) g.scene.add(new THREE.Mesh(bakeGeometry(signs), signMaterial()));
  const t = 0.3;
  w.addCollider(Math.min(x0, x1) - (alongX ? 0 : t), 0, Math.min(z0, z1) - (alongX ? t : 0), Math.max(x0, x1) + (alongX ? 0 : t), 12, Math.max(z0, z1) + (alongX ? t : 0), { material: 'metal', blocksShot: false });
  g.mapFeatures.push({ x: cx, z: cz, w: alongX ? len : 0.9, d: alongX ? 0.9 : len, color: 'rgba(60,64,68,0.95)' });
}

// ------------------------------------------------------------------ valleys
/** Height of the land outside box: a lip, a drop into the valley, then a ridge on the far side. */
export function valleyHeight(b, x, z) {
  const d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
  if (d <= 0) return 0;
  const roll = Math.sin(x * 0.043 + z * 0.031) + 0.6 * Math.sin(z * 0.087 - x * 0.021 + 1.7);
  const depth = 12 + roll * 1.8;
  return -depth * smooth(0, 17, d) + (depth + 13 + roll * 4.5) * smooth(27, 88, d) + smooth(6, 24, d) * Math.sin(x * 0.21 + z * 0.17) * 0.7;
}

/** Replace the flat ground with one that is flat inside box and falls into valleys all round it. */
export function valleys(g, b, trees = 90) {
  const low = settings.lowQuality;
  const out = low ? [5, 11, 17, 27, 42, 62, 88, 160, 400, 1200] : [2.5, 5, 8, 11, 14, 17, 22, 27, 34, 42, 52, 62, 74, 88, 115, 160, 400, 1200];
  const axis = (a, c, step) => {
    const n = Math.max(1, Math.round((c - a) / step)), mid = Array.from({ length: n + 1 }, (_, i) => a + (c - a) * i / n);
    return [...[...out].reverse().map((o) => a - o), ...mid, ...out.map((o) => c + o)];
  };
  const xs = axis(b.x0, b.x1, 26), zs = axis(b.z0, b.z1, low ? 16 : 9), pos = [], idx = [], W = xs.length;
  for (const z of zs) for (const x of xs) pos.push(x, valleyHeight(b, x, z), z);
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < W - 1; i++) { const k = j * W + i; idx.push(k, k + W, k + 1, k + 1, k + W, k + W + 1); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  g.groundMesh.geometry.dispose();
  g.groundMesh.geometry = geo;
  g.groundMesh.rotation.set(0, 0, 0);
  g.world.flat = b; // shots that leave the flat ground fly on over the valley
  // Woods down the slopes and up the far ridges, thickest along the long sides.
  forest(g.world, low ? Math.round(trees * 0.7) : trees, () => {
    const d = chance(0.25) ? rand(7, 26) : rand(30, 84), end = chance(0.14), s = chance(0.5) ? 1 : -1;
    const x = end ? rand(b.x0, b.x1) : s > 0 ? b.x1 + d : b.x0 - d;
    const z = end ? (s > 0 ? b.z1 + d : b.z0 - d) : rand(b.z0 - 30, b.z1 + 30);
    return [x, z, valleyHeight(b, x, z) - 0.15];
  }, 1.1, 2);
}
