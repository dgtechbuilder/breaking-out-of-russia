// Enemy ordnance: hand grenades, firebombs and under-barrel grenade launchers.
// Everything is handed out centrally (rearm + issueKit), so stages keep spawning plain
// riflemen and still get the full mix. A stage can opt out with `ordnance: false`.
import * as THREE from 'three';
import { mat } from '../core/models.js';
import { audio } from '../core/audio.js';
import { rand, chance, dist2D } from '../core/util.js';
import { Thrown } from './entities.js';

const G = 16;            // gravity on thrown and launched rounds
const WINDUP = 0.55;     // arm back + shout before the throw: your cue to move
const FUSE = [2.5, 3.1]; // seconds, counted from the throw
const FRAG = { radius: 6.5, dmg: 270, fort: 60, fx: 0.9 };
const SHELL = { radius: 4.6, dmg: 190, fort: 60, fx: 0.7 };
const MAX_LIVE = 3;      // grenades in play at once

const _d = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();

/** Swap some plain riflemen for grenadiers and shotgunners. */
export function rearm(game, type, opts) {
  const st = game.stage;
  if (type !== 'rifleman' || opts.static || opts.mount || st.scrolling || st.ordnance === false) return type;
  // The camp's sleeping guards stay lightly armed: you start that stage with a shovel.
  if (st.id === 'camp' && !game.alarm) return type;
  const r = Math.random();
  return r < 0.2 ? 'grenadier' : r < 0.36 ? 'breacher' : type;
}

/** What a soldier carries besides his gun. */
export function issueKit(type) {
  const kit = { frags: 0, molotovs: 0, shells: 0, t: rand(1, 4), windup: 0, throwing: null };
  if (type === 'grenadier') kit.shells = 5;
  else if (type === 'officer') kit.frags = 2;
  else if (type === 'rifleman' || type === 'gunner' || type === 'breacher') {
    if (chance(0.3)) kit.molotovs = 1; else kit.frags = chance(0.4) ? 2 : 1;
  }
  return kit;
}

export class Ordnance {
  constructor(game) {
    this.game = game;
    this.nextThrow = null; // shared, so a whole squad never throws at the same moment
  }

  get live() { return this.game.projectiles.filter((p) => p.ordnance && !p.dead); }

  /** Combat hook. Returns true while the soldier is busy throwing and should not shoot. */
  update(e, dt) {
    const g = this.game, k = e.kit, t = e.target;
    if (k.windup > 0) {
      k.windup -= dt;
      if (e.blind > 0) { k.windup = 0; return false; }
      if (k.windup <= 0) this.release(e);
      return true;
    }
    if (!k.frags && !k.molotovs && !k.shells) return false;
    if (e.mount || e.static || e.blind > 0 || g.stage.scrolling || g.stage.ordnance === false) return false;
    if (!t || t.dead || t.downed || t.surrendered || t.hidden) return false;
    if (this.nextThrow === null) this.nextThrow = g.time + 6; // a moment to find cover when a fight starts
    k.t -= dt;
    if (k.t > 0 || g.time < this.nextThrow) return false;
    k.t = rand(0.6, 1.2); // look again shortly if this chance is no good
    if (this.live.length >= MAX_LIVE) return false;
    // Target in cover: throw at the last place he was seen, to flush him out.
    const at = e.canSeeTarget ? t.pos : e.lastKnown;
    if (!at) return false;
    const d = dist2D(e.pos, at);
    const kind = k.shells ? 'shell' : k.molotovs ? 'molotov' : 'frag';
    if (kind === 'shell' ? d < 11 || d > 50 : d < 8 || d > 33) return false;
    if (g.enemies.some((o) => !o.dead && o.state !== 'lurk' && dist2D(o.pos, at) < 5)) return false;
    const plan = this.plan(e, at, kind, e.canSeeTarget ? t.vel : null);
    if (!plan) return false;
    k.throwing = { kind, ...plan };
    k.windup = kind === 'shell' ? 0.35 : WINDUP;
    // The camp is packed and you start it with a shovel, so throws come slower there.
    this.nextThrow = g.time + rand(...g.diff.throwGap) * (g.stage.id === 'camp' ? 1.8 : 1);
    if (kind !== 'shell') audio.play('grenadeShout', e.pos, 0.9);
    return true;
  }

  origin(e, out) {
    if (e.kit.shells) return e.muzzlePos(out);
    return out.set(e.pos.x, e.pos.y + 1.75, e.pos.z);
  }

  /** Find an arc that clears walls and roofs. Returns the launch velocity, or null. */
  plan(e, at, kind, vel) {
    const w = this.game.world;
    const o = this.origin(e, new THREE.Vector3());
    const d = dist2D(o, at);
    const err = kind === 'shell' ? 1.7 : 1.3;
    const flat = d / (kind === 'shell' ? 27 : 15);
    const goal = new THREE.Vector3(at.x + rand(-err, err), (at.y || 0) + 0.15, at.z + rand(-err, err));
    if (vel) goal.set(goal.x + vel.x * flat * 0.6, goal.y, goal.z + vel.z * flat * 0.6);
    for (const T of [Math.max(0.6, flat), Math.max(0.6, flat) * 1.5, Math.max(0.6, flat) * 2.1]) {
      const v = new THREE.Vector3((goal.x - o.x) / T, (goal.y - o.y + 0.5 * G * T * T) / T, (goal.z - o.z) / T);
      let ok = true;
      _a.copy(o);
      for (let i = 1; i <= 8 && ok; i++) {
        const s = (T * i) / 8 * 0.97;
        _b.set(o.x + v.x * s, o.y + v.y * s - 0.5 * G * s * s, o.z + v.z * s);
        ok = w.clear(_a, _b);
        _a.copy(_b);
      }
      if (ok) return { v };
    }
    return null;
  }

  release(e) {
    const g = this.game, k = e.kit, p = k.throwing;
    k.throwing = null;
    if (!p) return;
    const o = this.origin(e, new THREE.Vector3());
    if (p.kind === 'shell') {
      k.shells--; k.t = rand(5, 8);
      g.projectiles.push(new Grenade(g, 'shell', o, p.v, e));
      g.fx.smoke(o, [0.7, 0.7, 0.7], 0.6);
      audio.play('launcher', o, 1);
    } else {
      k.t = rand(6, 10);
      audio.play('throw', o, 1);
      if (p.kind === 'molotov') {
        k.molotovs--;
        const m = new Thrown(g, 'molotov', o, p.v, e);
        m.ordnance = true;
        g.projectiles.push(m);
      } else {
        k.frags--;
        g.projectiles.push(new Grenade(g, 'frag', o, p.v, e));
      }
    }
  }

  /** The nearest live grenade that `a` should run from, or null. */
  threat(a) {
    let best = null, bd = FRAG.radius + 0.5;
    for (const p of this.game.projectiles) {
      if (p.dead || p.kind !== 'frag') continue;
      const d = p.pos.distanceTo(a.pos);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  /** A spot to run to, away from grenade `p`. */
  away(a, p) {
    const w = this.game.world;
    const base = Math.atan2(a.pos.z - p.pos.z, a.pos.x - p.pos.x);
    for (const off of [0, 0.6, -0.6, 1.2, -1.2]) {
      const x = a.pos.x + Math.cos(base + off) * 6, z = a.pos.z + Math.sin(base + off) * 6;
      if (w.walkable(x, z)) return { x, z };
    }
    return null;
  }
}

/** Frag grenade (bounces, then goes off on its fuse) or launched 40 mm round (bursts on impact). */
export class Grenade {
  constructor(game, kind, pos, vel, owner) {
    this.game = game;
    this.kind = kind;
    this.ordnance = true;
    this.pos = pos.clone();
    this.vel = vel.clone();
    this.owner = owner;
    this.t = 0;
    this.fuse = kind === 'frag' ? rand(...FUSE) : 5;
    this.rest = false;
    const m = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(kind === 'frag' ? 0.1 : 0.07, 10, 8), mat(0x3f4a2c, { rough: 0.6 }));
    body.scale.y = 1.25;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.09, 8), mat(0xa8a8a0, { metal: 0.6 }));
    cap.position.y = 0.14;
    m.add(body, cap);
    if (kind === 'frag') {
      // Blinking fuse light: quickens as it runs out.
      this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3020 }));
      this.lamp.position.y = 0.2;
      m.add(this.lamp);
      this.marker = { pos: this.pos, cls: 'nade', label: 'GRENADE', y: 0.5 };
      game.worldMarkers.push(this.marker);
    }
    this.mesh = m;
    m.position.copy(pos);
    game.scene.add(m);
  }

  update(dt) {
    const g = this.game;
    this.t += dt;
    if (this.t >= this.fuse) { this.burst(this.pos); return; }
    if (!this.rest) this.fly(dt);
    if (this.dead) return;
    this.mesh.position.copy(this.pos);
    if (this.lamp) {
      const left = this.fuse - this.t;
      this.lamp.visible = Math.sin(this.t * (left < 1 ? 42 : 18)) > 0;
    } else g.fx.trail(this.pos);
  }

  fly(dt) {
    const g = this.game;
    this.vel.y -= G * dt;
    const sp = this.vel.length();
    _d.copy(this.vel).multiplyScalar(1 / (sp || 1));
    // A launched round also bursts on a body; a hand grenade only bounces off the world.
    if (this.kind === 'shell') {
      const hit = g.sweep(this.pos, _d, sp * dt, this.owner);
      if (hit) { this.burst(this.pos.clone().addScaledVector(_d, Math.max(0, hit.t - 0.1))); return; }
      this.pos.addScaledVector(this.vel, dt);
      return;
    }
    const hit = g.world.raycast(this.pos, _d, sp * dt + 0.08);
    if (!hit) {
      this.pos.addScaledVector(this.vel, dt);
      this.mesh.rotation.x += dt * 9;
      return;
    }
    this.pos.copy(hit.point).addScaledVector(hit.normal, 0.1);
    const into = this.vel.dot(hit.normal);
    this.vel.addScaledVector(hit.normal, -1.4 * into).multiplyScalar(0.5);
    if (into < -1.5) audio.play('grenadeBounce', this.pos, 0.8);
    if (hit.normal.y > 0.5 && this.vel.length() < 1.2) this.rest = true;
  }

  burst(at) {
    const g = this.game;
    this.dead = true;
    g.scene.remove(this.mesh);
    const i = g.worldMarkers.indexOf(this.marker);
    if (i >= 0) g.worldMarkers.splice(i, 1);
    g.explode(at.clone(), { ...(this.kind === 'frag' ? FRAG : SHELL), owner: this.owner });
  }
}
