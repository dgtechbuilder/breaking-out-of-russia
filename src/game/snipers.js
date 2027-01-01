// Ways to beat a sniper besides out-shooting him at long range:
//  - smoke: a cloud nobody can see through, for about twelve seconds
//  - the glint: his scope flashes while he lines up a shot, and one hit then drops him
//  - pinning: a few rounds close to his head make him duck and start over
//  - ladders: climb to his nest, take him from behind and keep his rifle
import * as THREE from 'three';
import { makeGun } from '../core/models.js';
import { settings } from '../core/input.js';
import { audio } from '../core/audio.js';
import { rand, clamp } from '../core/util.js';

const SMOKE = { life: 12, r: 4.6, bloom: 0.7, near: 4 }; // near: metres at which you still make a man out
const GLINT_AT = 0.7;                                  // seconds into lining up the shot
const PIN = { miss: 1.8, rounds: 4, window: 1.5, duck: 2.6 };
const CLIMB = 0.75;                                    // seconds up or down a ladder
const UNNOTICED = 1.4;
export const SMOKE_MAX = 4;

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const ease = (k) => k * k * (3 - 2 * k);

export class Snipers {
  constructor(game) {
    this.game = game;
    this.clouds = [];
    this.tipped = false;
    this.pinTold = -99;
  }

  // ------------------------------------------------------------------ smoke
  throwSmoke(p) {
    const g = this.game;
    const v = p.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(16);
    v.y += 3.5;
    g.projectiles.push(new SmokeCan(g, p.eye(new THREE.Vector3()), v));
    audio.play('throw', null, 0.5);
  }

  addCloud(pos) {
    this.clouds.push({ pos: new THREE.Vector3(pos.x, pos.y + 1.5, pos.z), life: SMOKE.life, age: 0, puff: 0 });
    audio.play('smoke', pos, 0.9);
  }

  /** Is the line from a to b lost in smoke? Blinds both sides alike. */
  smoked(a, b) {
    if (!this.clouds.length) return false;
    _a.subVectors(b, a);
    const len2 = _a.lengthSq();
    if (len2 < SMOKE.near * SMOKE.near) return false;
    for (const c of this.clouds) {
      if (c.life < 1) continue; // thinning out
      const r = SMOKE.r * Math.min(1, c.age / SMOKE.bloom);
      const t = clamp(_b.subVectors(c.pos, a).dot(_a) / len2, 0, 1);
      if (_b.copy(a).addScaledVector(_a, t).distanceToSquared(c.pos) < r * r) return true;
    }
    return false;
  }

  updateSmoke(dt) {
    const fx = this.game.fx, low = settings.lowQuality;
    const tone = this.game.stage.env.stars ? 0.42 : 0.82; // particles are unlit, so dim them at night
    for (const c of this.clouds) {
      c.life -= dt; c.age += dt; c.puff -= dt;
      if (c.life < 1.2) continue; // let the last puffs fade
      while (c.puff <= 0) {
        c.puff += (c.age < SMOKE.bloom ? 0.05 : 0.11) * (low ? 1.5 : 1);
        const a = rand(0, Math.PI * 2), d = Math.sqrt(Math.random()) * SMOKE.r * 0.72 * Math.min(1, 0.3 + c.age), t = tone + rand(-0.06, 0.06);
        fx.norm.emit(c.pos.x + Math.cos(a) * d, c.pos.y + rand(-1.2, 1.3), c.pos.z + Math.sin(a) * d, rand(-0.3, 0.3), rand(0, 0.35), rand(-0.3, 0.3), rand(2, 3), 2.2, 5.4, t, t, t * 1.02, 0.72, 0, 0.3);
      }
    }
    if (this.clouds.some((c) => c.life <= 0)) this.clouds = this.clouds.filter((c) => c.life > 0);
  }

  // ------------------------------------------------------------------ glint
  glinting(e) {
    return e.type === 'sniper' && !e.dead && e.state === 'combat' && e.canSeeTarget && !(e.blind > 0) && !(e.duckT > 0) && e.laserT > GLINT_AT;
  }

  /** Damage for a player's bullet that hit e. While his scope flashes, any hit is enough. */
  counter(e, dmg, p) {
    if (!this.glinting(e)) return dmg;
    this.game.popup('COUNTER-SHOT', p, 'chain');
    return Math.max(dmg, e.hp + 1);
  }

  // ------------------------------------------------------------------ pinning
  /** A player's round went from o along d and stopped after len metres. */
  nearMiss(o, d, len, w, p) {
    const g = this.game;
    for (const e of g.enemies) {
      if (e.type !== 'sniper' || e.dead) continue;
      e.eye(_a).sub(o);
      const t = _a.dot(d);
      if (t < 6 || t > len + 2.5 || _a.addScaledVector(d, -t).length() > PIN.miss) continue;
      if (g.time - (e.pinAt ?? -9) > PIN.window) e.pinned = 0;
      e.pinAt = g.time;
      e.pinned += w.dmg >= 100 ? PIN.rounds : 1; // one from a big rifle is plenty
      if (e.pinned < PIN.rounds) continue;
      e.pinned = 0;
      e.duckT = PIN.duck;
      e.laserT = Math.min(e.laserT, 0);
      if (g.time - this.pinTold > 8) { this.pinTold = g.time; g.popup('Sniper pinned down! Move', p, 'good'); }
    }
  }

  // ------------------------------------------------------------------ ladders
  /** A ladder between two standing spots. Hold the use button at either end. */
  ladder(bottom, top) {
    const g = this.game;
    const end = (from, to, text) => g.addInteractable({
      pos: from, radius: 1.9, hold: 0.5, key: `climb${from.x.toFixed(1)}|${from.y}|${from.z.toFixed(1)}`, text,
      enabled: (p) => !p.climb,
      action: (p) => { p.climb = { from: p.pos.clone(), to, t: 0 }; audio.play('reload', p.pos, 0.35); },
    });
    end(bottom, top, '{key} Hold: climb up');
    end(top, bottom, '{key} Hold: climb down');
    g.worldMarkers.push({ pos: bottom, cls: 'bench', label: 'LADDER', y: 2 });
  }

  /** Moves a climbing player. False when he is not on a ladder. */
  climbing(p, dt) {
    const c = p.climb;
    if (!c) return false;
    if (p.downed || p.dead) { p.climb = null; return false; }
    c.t += dt / CLIMB;
    const k = Math.min(1, c.t), up = c.to.y > c.from.y;
    // Up: rise first, then step onto the floor. Down: the other way round.
    const ky = ease(clamp(up ? k / 0.75 : (k - 0.25) / 0.75, 0, 1)), kx = ease(clamp(up ? (k - 0.6) / 0.4 : k / 0.4, 0, 1));
    p.pos.set(c.from.x + (c.to.x - c.from.x) * kx, c.from.y + (c.to.y - c.from.y) * ky, c.from.z + (c.to.z - c.from.z) * kx);
    p.vel.set(0, 0, 0);
    p.onGround = true;
    if (k >= 1) {
      p.climb = null;
      // Busy at his scope, he takes a moment to notice who just came up behind him.
      if (up) for (const e of this.game.enemies) if (e.type === 'sniper' && e.pos.distanceTo(p.pos) < 6) { e.percT = UNNOTICED; if (e.target === p) e.canSeeTarget = false; }
    }
    return true;
  }

  // ------------------------------------------------------------------
  update(dt) {
    const g = this.game;
    this.updateSmoke(dt);
    for (const e of g.enemies) {
      if (e.type !== 'sniper' || e.dead) continue;
      if (e.duckT > 0) { e.duckT -= dt; e.crouch = e.duckT > 0; }
      if (!this.tipped && e.laserT > 0.3 && e.target?.isHuman && e.canSeeTarget) {
        this.tipped = true;
        g.popup('SNIPER! Shoot when his scope flashes, or throw smoke', null, 'warn');
      }
      if (!this.glinting(e)) continue;
      // About the same size on screen at any range, so it can be seen on a phone.
      const s = Math.sin(e.yaw), c = Math.cos(e.yaw);
      e.eye(_a); _a.x -= s * 0.45; _a.z -= c * 0.45;
      const d = Math.min(...g.players.map((p) => p.pos.distanceTo(_a) * Math.tan(p.camera.fov * 0.00873)));
      const pulse = 0.75 + 0.25 * Math.sin(g.time * 26);
      g.fx.glow(_a, [0.75, 0.9, 1], clamp(d * 0.15, 0.6, 14) * pulse, 0.04);
      g.fx.glow(_a, [1, 1, 1], clamp(d * 0.055, 0.25, 5) * pulse, 0.04);
    }
  }

  shift(dz) { for (const c of this.clouds) c.pos.z += dz; }
}

/** Thrown smoke grenade: goes off where it lands. */
class SmokeCan {
  constructor(game, pos, vel) {
    this.game = game;
    this.kind = 'smoke';
    this.pos = pos; this.vel = vel; this.t = 0;
    this.mesh = makeGun('smoke');
    this.mesh.position.copy(pos);
    game.scene.add(this.mesh);
  }

  update(dt) {
    const g = this.game;
    this.t += dt;
    this.vel.y -= 16 * dt;
    const sp = this.vel.length();
    const hit = g.world.raycast(this.pos, _a.copy(this.vel).multiplyScalar(1 / (sp || 1)), sp * dt + 0.08);
    if (hit || this.t > 5) {
      if (hit) this.pos.copy(hit.point).addScaledVector(hit.normal, 0.15);
      // Against a wall it drops to the floor below.
      const floor = g.world.raycast(this.pos, _b.set(0, -1, 0), 30);
      if (floor) this.pos.y = floor.point.y;
      g.snipers.addCloud(this.pos);
      g.scene.remove(this.mesh);
      this.dead = true;
      return;
    }
    this.pos.addScaledVector(this.vel, dt);
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.x += dt * 9;
  }
}
