// Pacing: a quiet spell after each big fight, and a checkpoint so a retry starts from the last one.
//
// A big fight is six kills or more. It ends once nobody nearby is shooting. For the next 24 seconds
// (12 on the road) no wave, truck, raid or ambush starts. Walking into the next group ends it early.
import * as THREE from 'three';
import { audio } from '../core/audio.js';
import { dist2D } from '../core/util.js';
import { Weapon } from './weapons.js';

const BIG_FIGHT = 6, REST = 24, NEAR = 60, CALM = 2.5;

export class Pacing {
  constructor(game) {
    this.game = game;
    this.quiet = 0;    // seconds of quiet left
    this.kills = 0;    // since the last quiet spell
    this.calm = 0;     // seconds since anyone was fighting
    this.settle = 0;   // just back from a checkpoint: guards have not noticed you yet
    this.best = 0;     // furthest point reached in the stage, 0 to 1
  }

  /** Someone close by is in the fight right now, or the stage says so. */
  hot() {
    const g = this.game;
    if (g.stage.hot?.(g)) return true;
    const up = g.players.filter((p) => !p.dead);
    return g.enemies.some((e) => !e.dead && e.state === 'combat' && e.lostT < 3 && up.some((p) => dist2D(p.pos, e.pos) < NEAR))
      || g.strikes.length > 0 || g.drones.some((d) => d.fpv && !d.dead);
  }

  update(dt) {
    const g = this.game;
    this.settle = Math.max(0, this.settle - dt);
    const at = g.stage.progress?.(g);
    if (at) this.best = Math.max(this.best, Math.min(1, at.value));
    if (g.truce) return;
    const hot = this.hot();
    this.calm = hot ? 0 : this.calm + dt;
    if (this.quiet > 0) {
      this.quiet -= dt;
      if (hot && this.settle <= 0) this.quiet = 0;
      if (this.quiet <= 0) { this.quiet = 0; this.kills = 0; }
      return;
    }
    if (this.kills < BIG_FIGHT || this.calm < CALM || g.players.some((p) => p.dead || p.downed)) return;
    this.kills = 0;
    this.quiet = g.stage.rest ?? REST;
    g.popup('Quiet, for now. Reload and catch your breath', null, 'good');
    if (g.stage.canSave?.(g) !== false) this.save();
  }

  // ------------------------------------------------------------------ checkpoints
  /** Remember where the squad stands, what it carries and what is already done. */
  save() {
    const g = this.game;
    const lead = g.players.find((p) => !p.dead && !p.downed && !p.driving) || g.players.find((p) => !p.dead);
    if (!lead) return;
    g.checkpoint = {
      stageId: g.stage.id,
      pos: { x: lead.pos.x, y: lead.pos.y, z: lead.pos.z }, yaw: lead.driving ? 0 : lead.yaw,
      alarm: g.alarm, momentum: g.momentum.value, best: this.best,
      stash: { ...g.stash }, stats: { ...g.stats },
      killed: [...g.killed], taken: [...g.taken], broken: [...g.broken],
      players: g.players.map((p) => ({ weapons: p.weapons.map((w) => w && w.snapshot()), cur: p.cur, molotovs: p.molotovs, flares: p.flares, smokes: p.smokes, stats: { ...p.stats } })),
      allies: g.allies.map((a) => a.weaponType),
      stage: g.stage.snapshot?.(g) || {},
    };
    for (const p of g.players) p.hud.feed('Checkpoint saved', '#9fd8a8');
    audio.play('click', null, 0.3);
  }

  /** Put a freshly built stage back to a checkpoint. `time` is the clock when the last try ended, so best times stay honest. */
  load(cp, time) {
    const g = this.game;
    g.resuming = true;
    g.checkpoint = cp;
    g.time = time;
    g.truce = false;
    g.alarm = cp.alarm;
    g.momentum.value = cp.momentum;
    Object.assign(g.stash, cp.stash);
    Object.assign(g.stats, cp.stats);
    this.best = cp.best;
    for (const id of cp.killed) g.killed.add(id);
    for (const id of cp.taken) g.taken.add(id);
    for (const e of g.enemies.filter((q) => g.killed.has(q.spawnId))) {
      e.dead = true;
      if (e.laser) g.scene.remove(e.laser);
      e.removeModel();
      g.enemies.splice(g.enemies.indexOf(e), 1);
    }
    for (const k of g.pickups.filter((q) => g.taken.has(q.spawnId))) g.removePickup(k);
    g.pickups = g.pickups.filter((k) => !k.dead);
    for (const id of cp.broken) {
      g.broken.add(id);
      for (const c of g.world.colliders.filter((o) => o.group === id)) g.world.removeCollider(c);
    }
    g.players.forEach((p, i) => {
      const s = cp.players[i] || cp.players[0];
      p.weapons = s.weapons.map((w) => w && new Weapon(w.type, w));
      p.cur = s.cur;
      p.molotovs = s.molotovs; p.flares = s.flares; p.smokes = s.smokes || 0;
      if (cp.players[i]) Object.assign(p.stats, s.stats);
      p.rebuildViewmodel();
    });
    g.allies.forEach((a, i) => { a.holdPos = false; if (cp.allies[i]) a.setWeapon(cp.allies[i]); });
    g.stage.resume?.(g, cp.stage);
    if (g.world.nav) g.world.rebuildNav();
    if (!g.stage.scrolling) {
      g.squad.forEach((s, i) => {
        const at = this.spot(cp.pos, i);
        s.pos.set(at.x, cp.pos.y, at.z);
        s.yaw = cp.yaw;
      });
    }
    g.resuming = false;
    this.quiet = 8;
    this.settle = 3;
    g.popup('Back from the last quiet moment', null, 'info');
  }

  /** The leader stands on the exact spot; the others find room beside him. */
  spot(p, i) {
    if (i === 0) return p;
    for (let k = 0; k < 16; k++) {
      const a = (k * 2.4) + i * 1.6, r = 1.2 + k * 0.12;
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      if (this.game.world.walkable(x, z) && this.game.world.clear(new THREE.Vector3(p.x, p.y + 1, p.z), new THREE.Vector3(x, p.y + 1, z))) return { x, z };
    }
    return p;
  }
}
