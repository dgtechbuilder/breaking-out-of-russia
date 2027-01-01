// Drone raids: explosive FPV drones that dive on everyone in the open — guards, brothers and
// players alike — plus the lock-on rule that applies to every drone in the game.
//
// A stage opts in with a `droneRaids` object:
//   droneRaids: {
//     first: 20,                 // seconds before the first raid
//     every: (g) => [20, 30],    // seconds between raids
//     size: (g) => [2, 3],       // drones per raid
//     when: (g) => true,         // optional: hold raids back (e.g. during a scripted scene)
//   }
import * as THREE from 'three';
import { makeDrone, mat, box } from '../core/models.js';
import { rand, randInt, chance, raySphere, dist2D } from '../core/util.js';
import { audio } from '../core/audio.js';

/** Half of the drones you lay eyes on lock on to you, and a locked drone kills you 3 s later. */
export const LOCK_CHANCE = 0.5;
export const LOCK_TIME = 3;
const START_GRACE = 8; // seconds to get your bearings before any drone can lock on
const BLAST_R = 4.5;
const WARN_TIME = 3; // the red circle shows up this many seconds before impact
const SIGHT = 75; // how far away a drone still counts as seen
const MAX_FPV = 8;

const BLAST = { team: 'drone', name: 'Drone', isHuman: false }; // takes no side
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _eye = new THREE.Vector3();

export class FpvDrone {
  constructor(game, pos) {
    this.game = game;
    this.fpv = true;
    this.pos = pos.clone();
    this.vel = new THREE.Vector3();
    this.hp = 20;
    this.dead = false;
    this.spot = null;
    this.team = 'drone';
    this.model = makeDrone();
    box(0.12, 0.12, 0.5, mat(0x4a4f38, { rough: 0.8 }), 0, -0.14, -0.05, this.model); // strapped charge
    this.model.scale.setScalar(1.5);
    this.model.position.copy(pos);
    game.scene.add(this.model);
    this.speed = rand(12, 15);
    this.cruise = rand(10, 15);
    this.wob = rand(0, 6);
    this.life = 0;
    this.target = null;
    this.diving = false;
    this.aim = null; // fixed impact point for the last few metres, so you can still dive clear
  }

  hitTest(o, d, maxT) { return this.dead ? Infinity : raySphere(o, d, this.pos, 0.7, maxT); }

  damage(n, src) {
    if (this.dead) return;
    this.hp -= n;
    if (this.hp <= 0) this.destroy(src);
  }

  /** Shot down (or jammed): falls out of the sky without its charge going off. */
  destroy(src) {
    if (this.dead) return;
    this.dead = true;
    this.fallV = 0;
    this.game.fx.electric(this.pos, 1);
    this.game.fx.explosion(this.pos, 0.45);
    audio.play('explosion', this.pos, 0.4);
    if (src && src.isHuman) { this.game.momentum.add(5, src); this.game.popup('Drone down', src, 'kill'); this.game.fightBack(src); }
  }

  detonate() {
    if (this.dead) return;
    this.dead = this.removed = true;
    this.game.scene.remove(this.model);
    blast(this.game, this.pos);
  }

  /** Anyone it can see from above: squad and guards get an even chance. */
  pickTarget() {
    const g = this.game;
    const near = (a) => !a.dead && !a.downed && !a.hidden && !a.surrendered && !g.world.sheltered(a.pos) && dist2D(a.pos, this.pos) < 70 && g.world.clear(this.pos, a.chest(_v));
    const squad = g.squad.filter(near), guards = g.enemies.filter(near);
    const list = squad.length && (!guards.length || chance(0.5)) ? squad : guards;
    // Spread out: skip anyone another drone is already diving on, if there is a choice.
    const taken = new Set(g.drones.map((d) => (d !== this && !d.dead ? d.target : null)));
    const free = list.filter((a) => !taken.has(a));
    const from = free.length ? free : list;
    return from.length ? from[randInt(0, from.length - 1)] : null;
  }

  update(dt) {
    const g = this.game;
    if (this.dead) {
      this.fallV += 15 * dt;
      this.pos.y -= this.fallV * dt;
      this.model.position.copy(this.pos);
      this.model.rotation.x += dt * 5;
      if (this.pos.y < 0.2) { g.scene.remove(this.model); this.removed = true; }
      return;
    }
    this.life += dt;
    this.wob += dt;
    const t = this.target;
    if (t && (t.dead || t.downed || t.hidden || g.world.sheltered(t.pos)) && !this.aim) { this.target = null; this.diving = false; }
    if (!this.target && !this.aim) {
      this.pickT = (this.pickT ?? 0) - dt;
      if (this.pickT <= 0) { this.pickT = 0.5; this.target = this.pickTarget(); }
    }
    let sp = this.speed;
    if (this.target || this.aim) {
      const c = this.aim || this.target.chest(_v);
      const h = dist2D(c, this.pos);
      if (!this.diving && h < 24 && g.world.clear(this.pos, c)) {
        this.diving = true;
        audio.play('droneDive', this.pos, 0.9);
      }
      if (this.diving) { _d.copy(c); sp *= 1.5; if (!this.aim && this.pos.distanceTo(c) < 6) this.aim = c.clone(); }
      else _d.set(c.x, this.cruise, c.z);
    } else {
      // Nobody in the open: circle, waiting for someone to step outside.
      const c = g.squadCentroid();
      const a = this.wob * 0.5;
      _d.set(c.x + Math.cos(a) * 16, this.cruise, c.z + Math.sin(a) * 16);
    }
    _d.sub(this.pos);
    const L = _d.length();
    if (this.diving && L < 1.2) { this.detonate(); return; }
    this.vel.lerp(_d.multiplyScalar(sp / Math.max(L, 1e-3)), Math.min(1, dt * 3.5));
    const step = this.vel.length() * dt;
    if (this.diving && g.world.raycast(this.pos, _d.copy(this.vel).normalize(), step + 0.3)) { this.detonate(); return; }
    this.pos.addScaledVector(this.vel, dt);
    if (this.life > 28) { this.destroy(null); return; } // battery flat
    pose(this, dt);
  }
}

function pose(d, dt) {
  d.model.position.copy(d.pos);
  d.model.rotation.set(-0.35, Math.atan2(-d.vel.x, -d.vel.z), 0);
  for (const r of d.model.userData.rotors) r.rotation.y += dt * 55;
  const on = Math.sin(performance.now() / 70) > 0;
  d.model.userData.eye.visible = on;
  if (on) d.game.fx.glow(d.pos, [1, 0.15, 0.1], 0.7);
}

function blast(g, pos) {
  // fort: 1 keeps gates and barricades standing. Until the alarm is up, guards take it for the
  // war outside and do not come looking for you.
  g.explode(pos.clone(), { radius: BLAST_R, dmg: 140, owner: BLAST, fort: 1, fx: 0.8, quiet: !g.alarm, drone: true });
}

/** Red circle the size of the blast, with an inner ring that closes as the drone comes down. */
function makeWarning() {
  const w = new THREE.Group();
  const part = (geo, opacity) => {
    // Normal blending: additive red washes out to white on snow.
    const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff1408, transparent: true, opacity, depthWrite: false, fog: false, toneMapped: false }));
    m.renderOrder = 4;
    w.add(m);
    return m;
  };
  w.userData.fill = part(new THREE.CircleGeometry(BLAST_R, 40), 0.2);
  part(new THREE.RingGeometry(BLAST_R - 0.3, BLAST_R, 48), 0.95);
  w.userData.closing = part(new THREE.RingGeometry(BLAST_R - 0.35, BLAST_R, 48), 0.9);
  return w;
}

export class DroneRaids {
  constructor(game) {
    this.game = game;
    this.cfg = game.stage.droneRaids || null;
    this.t = this.cfg ? this.cfg.first : Infinity;
    this.queue = 0; this.queueT = 0;
    this.seeT = 0;
    this.count = 0;
  }

  update(dt) {
    this.updateRaids(dt);
    this.updateSightings(dt);
    this.updateLocks(dt);
    this.updateWarnings();
    this.updateFlak(dt);
  }

  // ------------------------------------------------------------------ raids
  updateRaids(dt) {
    const g = this.game, cfg = this.cfg;
    if (!cfg || g.over || g.jammed > 0 || g.pacing.quiet > 0 || (cfg.when && !cfg.when(g))) return;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = rand(...cfg.every(g));
      this.start(randInt(...cfg.size(g)));
    }
    if (this.queue > 0) {
      this.queueT -= dt;
      if (this.queueT <= 0) { this.queueT = rand(0.5, 1.4); this.queue--; this.spawn(); }
    }
  }

  start(n) {
    const g = this.game;
    const live = g.drones.filter((d) => d.fpv && !d.dead).length;
    this.queue = Math.min(n, MAX_FPV - live);
    if (this.queue <= 0) return;
    this.queueT = 0;
    this.heading = rand(0, Math.PI * 2);
    this.count++;
    g.popup(this.count === 1 ? 'DRONES — they hit everyone. Get under a roof or shoot them down' : 'DRONES INCOMING', null, 'warn');
  }

  spawn() {
    const g = this.game, c = g.squadCentroid();
    const a = this.heading + rand(-0.5, 0.5);
    const d = new FpvDrone(g, _v.set(c.x + Math.cos(a) * 62, rand(16, 24), c.z + Math.sin(a) * 62));
    g.drones.push(d);
    g.worldMarkers.push({ pos: d.pos, cls: 'warn', label: 'DRONE', y: 0.8, drone: d });
    return d;
  }

  // ------------------------------------------------------------------ see it, and it may kill you
  updateSightings(dt) {
    const g = this.game;
    g.worldMarkers = g.worldMarkers.filter((m) => !m.drone || !m.drone.dead);
    for (const p of g.players) p._sightGrace = p.dead || p.downed ? 3 : Math.max(0, (p._sightGrace ?? START_GRACE) - dt);
    this.seeT -= dt;
    if (this.seeT > 0) return;
    this.seeT = 0.12;
    for (const p of g.players) {
      if (p._sightGrace > 0 || p.surrendered || p.ui || g.world.sheltered(p.pos)) continue;
      for (const d of g.drones) {
        if (d.dead || d.lock || d.seenBy?.has(p) || !this.sees(p, d)) continue;
        (d.seenBy ||= new Set()).add(p); // one roll per drone per player
        if (chance(LOCK_CHANCE)) this.lock(d, p);
      }
    }
  }

  sees(p, d) {
    const cam = p.camera;
    cam.getWorldPosition(_eye);
    if (_eye.distanceTo(d.pos) > SIGHT) return false;
    _v.copy(d.pos).project(cam);
    if (_v.z > 1 || Math.abs(_v.x) > 0.95 || Math.abs(_v.y) > 0.95) return false;
    return p.driving || this.game.world.clear(_eye, d.pos); // the cab itself would block the driver's view
  }

  lock(d, p) {
    d.lock = { p, t: LOCK_TIME };
    d.target = p;
    audio.play('droneDive', d.pos, 1);
  }

  updateLocks(dt) {
    const g = this.game;
    const soonest = new Map();
    for (const d of g.drones) {
      if (!d.lock || d.dead) continue;
      const { p } = d.lock;
      if (p.dead || p.downed || p.surrendered || g.world.sheltered(p.pos)) { d.lock = null; d.target = null; continue; } // someone else got them first, or they made it indoors
      d.lock.t -= dt;
      const c = p.driving ? p.camera.getWorldPosition(_v) : p.chest(_v);
      if (d.lock.t <= 0) { this.kill(d, p); continue; }
      // Close in so that it arrives exactly when the clock runs out.
      _d.subVectors(c, d.pos);
      d.vel.copy(_d).multiplyScalar(1 / Math.max(d.lock.t, dt));
      d.pos.addScaledVector(d.vel, dt);
      pose(d, dt);
      if (!(soonest.get(p) <= d.lock.t)) soonest.set(p, d.lock.t);
    }
    for (const p of g.players) this.showLock(p, soonest.get(p));
  }

  kill(d, p) {
    const g = this.game;
    d.dead = d.removed = true;
    d.lock = null;
    g.scene.remove(d.model);
    d.onEnd?.(d, false);
    if (p.driving) g.stage.toggleDrive?.(p); // blown out of the cab
    blast(g, d.pos);
    // The blast alone can be soaked up by armor, a roll or a wall. A lock cannot.
    if (!g.over && !p.downed && !p.dead) { p.armor = 0; g.downActor(p); }
  }

  showLock(p, t) {
    if (!p.hud) return;
    let el = p.hud.lockEl;
    if (!el) {
      el = p.hud.lockEl = document.createElement('div');
      el.className = 'drone-lock';
      p.hud.el.appendChild(el);
    }
    const n = t == null ? 0 : Math.ceil(t);
    if (el._n === n) return;
    if (n) { el.innerHTML = `<b>${n}</b>DRONE LOCKED ON${p.weapons.some((w) => w && !w.def.melee) ? ' — SHOOT IT DOWN' : ''}${p.game.world.indoor?.length ? (p.weapons.some((w) => w && !w.def.melee) ? ' OR GET INSIDE' : ' — GET INSIDE') : ''}`; audio.play('click', null, 0.8); }
    el._n = n;
    el.style.display = n ? 'block' : 'none';
  }

  // ------------------------------------------------------------------ red circle underfoot
  /** Seconds until this drone hits p, or Infinity if it is not coming down on them. */
  impactIn(d, p) {
    if (d.dead) return Infinity;
    if (d.lock) return d.lock.p === p ? d.lock.t : Infinity;
    if (!d.fpv || d.target !== p) return Infinity;
    const c = d.aim || p.chest(_v);
    const t = d.pos.distanceTo(c) / (d.speed * 1.5);
    return t < WARN_TIME && (d.diving || this.game.world.clear(d.pos, c)) ? t : Infinity;
  }

  updateWarnings() {
    const g = this.game;
    for (const p of g.players) {
      let t = Infinity, from = null;
      if (!p.dead && !p.downed && !p.surrendered && !g.over) {
        for (const d of g.drones) { const k = this.impactIn(d, p); if (k < t) { t = k; from = d; } }
      }
      let w = p._droneWarn;
      if (!from) { if (w) w.visible = false; continue; }
      if (!w) { w = p._droneWarn = makeWarning(); g.scene.add(w); }
      // It follows you until the drone commits, then stays on the spot it will hit.
      const at = !from.lock && from.aim ? from.aim : p.driving ? p.camera.getWorldPosition(_v) : p.pos;
      if (p.driving) w.position.y = g.world.groundY + 0.08;
      else if (p.onGround || !w.visible) w.position.y = p.pos.y + 0.08;
      w.position.x = at.x; w.position.z = at.z;
      const { fill, closing } = w.userData;
      fill.material.opacity = 0.2 + 0.14 * Math.sin(g.time * 16);
      closing.scale.setScalar(Math.max(0.08, Math.min(1, t / WARN_TIME))); // shuts on you as it lands
      w.visible = true;
    }
  }

  // ------------------------------------------------------------------ everyone shoots back
  updateFlak(dt) {
    const g = this.game;
    const live = g.drones.filter((d) => d.fpv && !d.dead);
    if (!live.length) return;
    for (const a of [...g.enemies, ...g.allies]) {
      if (a.dead || a.downed || a.hidden || !a.weaponType || a.blind > 0) continue;
      if (a.weaponType === 'rpg' || (a.target && a.canSeeTarget)) continue; // busy with a ground fight
      a._flakT = (a._flakT ?? rand(0.3, 1.5)) - dt;
      if (a._flakT > 0) continue;
      a._flakT = rand(1.2, 2.6);
      let best = null, bd = 38;
      for (const d of live) { const k = a.pos.distanceTo(d.pos); if (!d.dead && k < bd) { bd = k; best = d; } }
      const from = a.eye(new THREE.Vector3());
      if (!best || !g.world.clear(from, best.pos)) continue;
      const hit = chance(a.team === 'squad' ? 0.1 : 0.04);
      const to = best.pos.clone();
      if (!hit) to.add(_v.set(rand(-2, 2), rand(-1.5, 1.5), rand(-2, 2)));
      g.fx.tracer(from, to, a.team === 'enemy' ? 0xff9a5a : 0xffe08a);
      audio.play('ak', a.pos, 0.35);
      if (hit) best.damage(25, a);
    }
  }
}
