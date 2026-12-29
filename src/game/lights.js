// Shootable lights. Every light that gets shot out makes the camp darker, on screen and for the
// guards: in the dark they have to be much closer to spot you, and they shoot worse.
import * as THREE from 'three';
import { mat, box, cyl } from '../core/models.js';
import { audio } from '../core/audio.js';
import { clamp, dist2D } from '../core/util.js';

const DARK = 0.35; // light level where a lamp used to be
const lerp = (a, b, k) => a + (b - a) * k;
const deadBulb = () => mat(0x23211c, { rough: 0.6 });

let poolTex = null;
function poolTexture() {
  if (poolTex) return poolTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  poolTex = new THREE.CanvasTexture(c);
  return poolTex;
}

export class Lights {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.k = 0; // displayed darkness, 0 = all lit
    this.base = null;
  }

  /**
   * Register a light. o: {x, y, z, r: lit radius, size: hit box, bulb: mesh, hide: [objects],
   * point: [THREE.PointLight], indoor}. A PointLight shared by several lamps dims in steps.
   */
  add(o) {
    const L = { r: 13, size: 0.7, hide: [], point: [], indoor: false, on: true, ...o, pos: new THREE.Vector3(o.x, o.y, o.z) };
    for (const p of L.point) { p.userData.full ??= p.intensity; p.userData.lamps = (p.userData.lamps || 0) + 1; p.userData.lit = p.userData.lamps; }
    const h = L.size / 2;
    this.game.world.addCollider(L.x - h, L.y - h, L.z - h, L.x + h, L.y + h, L.z + h, {
      hp: 1, explosiveOnly: false, blocksMove: false, nav: false, material: 'metal', onDestroy: (g, src) => this.shatter(L, src),
    });
    this.list.push(L);
    return L;
  }

  /** Lamp post with its own bulb and a pool of light on the ground. */
  post(x, z, h = 5, side = 1, point = []) {
    const g = this.game, w = g.world;
    const post = new THREE.Group();
    cyl(0.06, 0.08, h, mat(0x333333, { metal: 0.5 }), 6, x, h / 2, z, post);
    box(0.7, 0.06, 0.06, mat(0x333333), x + 0.3 * side, h, z, post);
    w.addStatic(post);
    w.addCollider(x - 0.1, 0, z - 0.1, x + 0.1, h, z + 0.1, { material: 'metal' });
    const bx = x + 0.6 * side;
    const bulb = box(0.4, 0.16, 0.32, mat(0xfff0c0, { emissive: 0xffe0a0, ei: 2.5 }), bx, h - 0.1, z);
    bulb.castShadow = false;
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(11, 11), new THREE.MeshBasicMaterial({ color: 0xffc878, map: poolTexture(), transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(bx, 0.035, z);
    g.scene.add(bulb, pool);
    return this.add({ x: bx, y: h - 0.1, z, bulb, hide: [pool], point });
  }

  get total() { return this.list.length; }
  get out() { return this.list.filter((l) => !l.on).length; }

  shatter(L, src) {
    if (!L.on) return;
    const g = this.game;
    L.on = false;
    if (L.bulb) L.bulb.material = deadBulb();
    for (const o of L.hide) o.visible = false;
    for (const p of L.point) { p.userData.lit--; p.intensity = p.userData.full * p.userData.lit / p.userData.lamps; }
    g.fx.electric(L.pos, 0.5);
    audio.play('glass', L.pos, 0.8);
    if (src && src.team === 'squad') g.popup(`Light out (${this.out}/${this.total}): harder to see you here`, null, 'good');
  }

  /** How well lit an actor is: 1 in the light, lower once the lamps around him are out. */
  level(a) {
    if (!this.list.length) return 1;
    let best = null, bd = Infinity;
    for (const l of this.list) {
      const d = dist2D(l.pos, a.pos);
      if (d > l.r) continue;
      if (l.on) return 1;
      if (d < bd) { bd = d; best = l; }
    }
    let v = best ? DARK : 1 - (1 - DARK) * (this.out / this.total);
    if (a.shotAgo < 0.6) v = Math.max(v, 0.75); // muzzle flash gives you away
    return v;
  }

  update(dt) {
    const g = this.game;
    if (!this.list.length) return;
    this.base ||= { hemi: g.hemiBase, sun: g.sun.intensity, near: g.scene.fog.near, far: g.scene.fog.far };
    const outdoor = this.list.filter((l) => !l.indoor);
    const want = outdoor.filter((l) => !l.on).length / Math.max(1, outdoor.length);
    this.k += clamp(want - this.k, -dt * 0.6, dt * 0.6);
    const b = this.base, k = this.k;
    g.hemiBase = lerp(b.hemi, b.hemi * 0.32, k);
    g.sun.intensity = lerp(b.sun, b.sun * 0.25, k);
    g.scene.fog.near = lerp(b.near, 5, k);
    g.scene.fog.far = lerp(b.far, 48, k);
  }
}
