// Drones, vehicles and projectiles.
import * as THREE from 'three';
import { makeDrone, makeTruck, makeTechnical, makeGun, scorch, TECH_WHEELS, mat, box } from '../core/models.js';
import { rand, raySphere, dist2D, chance, clamp, damp } from '../core/util.js';
import { audio } from '../core/audio.js';
import { Enemy } from './enemy.js';

const _v = new THREE.Vector3(), _d = new THREE.Vector3();

// --------------------------------------------------------------------------
export class Drone {
  constructor(game, pos) {
    this.game = game;
    this.pos = pos.clone();
    this.vel = new THREE.Vector3();
    this.hp = 35;
    this.dead = false;
    this.model = makeDrone();
    this.model.position.copy(pos);
    game.scene.add(this.model);
    this.ang = rand(0, Math.PI * 2);
    this.radius = rand(14, 22);
    this.height = rand(15, 20);
    this.spot = null; this.spotT = 0; this.callT = rand(5, 8);
    this.fallV = 0;
    this.team = 'enemy';
  }

  hitTest(o, d, maxT) { return this.dead ? Infinity : raySphere(o, d, this.pos, 0.55, maxT); }

  damage(n, src) {
    if (this.dead) return;
    this.hp -= n;
    if (this.hp <= 0) this.destroy(src);
  }

  destroy(src) {
    if (this.dead) return;
    this.dead = true;
    this.game.fx.electric(this.pos, 1);
    this.game.fx.explosion(this.pos, 0.35);
    audio.play('explosion', this.pos, 0.35);
    if (src && src.isHuman) { this.game.momentum.add(6, src); this.game.popup('Drone down', src, 'kill'); this.game.fightBack(src); }
  }

  update(dt) {
    const g = this.game;
    if (this.dead) {
      this.fallV += 15 * dt;
      this.pos.y -= this.fallV * dt;
      this.model.position.copy(this.pos);
      this.model.rotation.x += dt * 4;
      if (this.pos.y < 0.2) { g.scene.remove(this.model); this.removed = true; }
      return;
    }
    const c = g.squadCentroid();
    this.ang += dt * 0.25;
    const tx = c.x + Math.cos(this.ang) * this.radius, tz = c.z + Math.sin(this.ang) * this.radius;
    this.vel.set((tx - this.pos.x) * 0.8, (this.height - this.pos.y) * 0.8, (tz - this.pos.z) * 0.8);
    this.pos.addScaledVector(this.vel, dt);
    this.model.position.copy(this.pos);
    this.model.rotation.y = this.ang;
    for (const r of this.model.userData.rotors) r.rotation.y += dt * 40;
    this.model.userData.eye.visible = Math.sin(performance.now() / 120) > 0;

    // Spotting
    this.spot = null;
    for (const s of g.squad) {
      if (s.dead || s.hidden || s.downed) continue;
      if (dist2D(s.pos, this.pos) < 50 && g.world.clear(this.pos, s.chest(_v))) { this.spot = s; break; }
    }
    if (this.spot) {
      this.callT -= dt;
      if (this.callT <= 0) {
        this.callT = rand(9, 14) / g.diff.enemyAcc;
        const p = this.spot.pos.clone();
        p.x += rand(-3, 3); p.z += rand(-3, 3) - (g.droneLead || 0);
        g.enemyMortar(p);
      }
    }
  }
}

// --------------------------------------------------------------------------
// FPV attack drone: flies in from the enemy side carrying a charge, then dives on a
// squad member and detonates. Lives in game.drones, so rifles, explosions and the
// Jammer Pulse all bring it down like a scout drone.
export class AttackDrone {
  constructor(game, pos, opts = {}) {
    this.game = game;
    this.pos = pos.clone();
    this.vel = new THREE.Vector3();
    this.hp = 20;
    this.dead = false;
    this.model = makeDrone();
    box(0.12, 0.12, 0.5, mat(0x4a4f38, { rough: 0.8 }), 0, -0.14, -0.05, this.model); // strapped charge
    this.model.scale.setScalar(1.15);
    this.model.position.copy(pos);
    game.scene.add(this.model);
    this.speed = opts.speed ?? rand(9, 12);
    this.diveAt = opts.diveAt ?? 30; // horizontal distance at which it commits to a dive
    this.cruise = opts.cruise ?? rand(9, 14);
    this.aim = opts.aim || null; // ground point it heads for before picking a victim
    this.target = null;
    this.wob = rand(0, 6);
    this.jink = opts.jink ?? 0; // m/s of sudden sideways and up-down swerving
    this.jinkT = 0; this.jx = 0; this.jy = 0;
    this.spot = null;
    this.team = 'enemy';
    this.onEnd = opts.onEnd || null; // (drone, shotDown) => void
  }

  hitTest(o, d, maxT) { return this.dead ? Infinity : raySphere(o, d, this.pos, 0.6, maxT); }

  damage(n, src) {
    if (this.dead) return;
    this.hp -= n;
    if (this.hp <= 0) this.destroy(src);
  }

  destroy(src, detonated = false) {
    if (this.dead) return;
    this.dead = true;
    this.fallV = 0;
    if (!detonated) {
      this.game.fx.electric(this.pos, 1);
      this.game.fx.explosion(this.pos, 0.45);
      audio.play('explosion', this.pos, 0.4);
      if (src && src.isHuman) { this.game.momentum.add(5, src); this.game.popup('FPV drone down', src, 'kill'); this.game.fightBack(src); }
    }
    this.onEnd?.(this, !detonated, src);
  }

  pickTarget() {
    const g = this.game;
    let best = null, bd = Infinity;
    for (const s of g.squad) {
      if (s.dead || s.downed || s.hidden || g.world.sheltered(s.pos)) continue;
      const d = dist2D(s.pos, this.pos) + rand(0, 8);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  update(dt) {
    const g = this.game;
    if (this.dead) {
      this.fallV += 15 * dt;
      this.pos.y -= this.fallV * dt;
      this.model.position.copy(this.pos);
      this.model.rotation.x += dt * 5;
      if (this.pos.y < 0.2 || this.fallV > 60) { g.scene.remove(this.model); this.removed = true; }
      return;
    }
    this.wob += dt;
    for (const r of this.model.userData.rotors) r.rotation.y += dt * 55;
    this.model.userData.eye.visible = Math.sin(performance.now() / 70) > 0;
    if (!this.target || this.target.dead || this.target.downed || g.world.sheltered(this.target.pos)) {
      this.target = null;
      const h = this.aim ? dist2D(this.aim, this.pos) : Infinity;
      if (!this.aim || h < this.diveAt) this.target = this.pickTarget();
      if (this.aim && !this.target && h < this.diveAt) this.waitT = (this.waitT || 0) + dt; // everyone is indoors or down
    }
    let tx, ty, tz, sp = this.speed;
    if (this.target) {
      const c = this.target.chest(_v);
      tx = c.x; ty = c.y; tz = c.z;
      sp = this.speed * 1.45; // committed: full throttle
    } else if (this.aim) {
      tx = this.aim.x + Math.sin(this.wob * 1.3) * 3; ty = this.cruise; tz = this.aim.z;
      if (this.waitT > 6) { tx = this.aim.x; ty = -2; } // tired of waiting: blows itself up on the trench
    } else { this.destroy(null, true); this.removed = true; g.scene.remove(this.model); return; }
    _d.set(tx - this.pos.x, ty - this.pos.y, tz - this.pos.z);
    const L = _d.length();
    if (this.target && L < 1.3) { this.detonate(); return; }
    _d.multiplyScalar(1 / Math.max(L, 1e-3));
    _d.multiplyScalar(sp);
    if (this.jink) {
      this.jinkT -= dt;
      if (this.jinkT <= 0) {
        this.jinkT = rand(0.35, 0.95);
        this.jx = (this.jx > 0 ? -1 : 1) * (chance(0.75) ? 1 : -0.6) * rand(0.5, 1) * this.jink; // mostly side to side, now and then a double
        this.jy = rand(-0.45, 0.45) * this.jink;
      }
      // It flies straight for the last few metres, so there is always a moment to hit it.
      const k = this.waitT > 6 ? 0 : this.target ? Math.min(1, Math.max(0, (L - 6) / 10)) : 1, h = Math.hypot(_d.x, _d.z) || 1, sx = -_d.z / h, sz = _d.x / h;
      _d.x += sx * this.jx * k; _d.z += sz * this.jx * k;
      _d.y += this.jy * k * (this.jy < 0 && this.pos.y < 6 ? 0 : 1);
    }
    this.vel.lerp(_d, Math.min(1, dt * (this.jink ? 5 : 3)));
    this.pos.addScaledVector(this.vel, dt);
    this.pos.x += Math.sin(this.wob * 7) * dt * 0.6; // twitchy, harder to track
    if (this.pos.y < 0.4 || g.world.raycast(this.pos, _v.set(0, -1, 0), 0.3)) { this.detonate(); return; }
    this.model.position.copy(this.pos);
    this.model.rotation.y = Math.atan2(-this.vel.x, -this.vel.z);
    this.model.rotation.x = -0.35;
    if (this.jink) this.model.rotation.z += (-this.jx / this.jink * 0.7 - this.model.rotation.z) * Math.min(1, dt * 8); // banks into each swerve
  }

  detonate() {
    if (this.dead) return;
    const g = this.game;
    const at = this.pos.clone();
    this.destroy(null, true);
    this.removed = true;
    g.scene.remove(this.model);
    g.explode(at, { radius: 4.5, dmg: 140, owner: null, fx: 0.8, drone: true });
  }
}

// --------------------------------------------------------------------------
// Reinforcement truck: drives in along waypoints and unloads troops.
export class TransportTruck {
  constructor(game, route, troops, opts = {}) {
    this.game = game;
    this.route = route.map((p) => new THREE.Vector3(p.x, 0, p.z));
    this.pos = this.route[0].clone();
    this.vel = new THREE.Vector3();
    this.i = 1;
    this.troops = troops;
    this.state = 'drive';
    this.hp = 500;
    this.dead = false;
    this.model = makeTruck(0x55604a, true);
    game.scene.add(this.model);
    this.unloadT = 0;
    this.speed = opts.speed || 13;
    this.yaw = 0;
    this.collider = game.world.addCollider(0, 0, 0, 0, 0, 0, { nav: false, blocksMove: true });
    this.collider.vehicle = this;
    this.syncCollider();
    this.onUnload = opts.onUnload;
  }

  syncCollider() {
    const c = this.collider;
    const along = Math.abs(Math.sin(this.yaw)) > 0.7; // driving along x
    const hx = along ? 3.7 : 1.3, hz = along ? 1.3 : 3.7;
    c.min.x = this.pos.x - hx; c.max.x = this.pos.x + hx;
    c.min.z = this.pos.z - hz; c.max.z = this.pos.z + hz;
    c.min.y = 0.3; c.max.y = 3.2;
  }

  damage(n, src, explosive) {
    if (this.dead) return;
    this.hp -= explosive ? n : n * 0.1;
    if (this.hp <= 0) {
      this.dead = true;
      this.game.explode(this.pos.clone().setY(1.2), { radius: 7, dmg: 120, owner: src, fx: 1.6 });
      scorch(this.model, 0.25);
      // Remaining troops die inside.
      this.troops = [];
      if (src && src.isHuman) this.game.momentum.add(12, src);
    }
  }

  update(dt) {
    if (this.dead) { if (chance(dt * 6)) this.game.fx.smoke(this.pos.clone().setY(2), [0.12, 0.12, 0.12], 1.5); return; }
    if (this.state === 'drive') {
      const t = this.route[this.i];
      _d.subVectors(t, this.pos); _d.y = 0;
      const L = _d.length();
      if (L < 0.5) {
        this.i++;
        if (this.i >= this.route.length) { this.state = 'unload'; this.unloadT = 0.6; this.vel.set(0, 0, 0); }
      } else {
        const sp = Math.min(this.speed, L * 1.5 + 2);
        _d.normalize();
        this.vel.copy(_d).multiplyScalar(sp);
        this.pos.addScaledVector(this.vel, Math.min(dt, L / sp));
        this.yaw = Math.atan2(-_d.x, -_d.z);
      }
    } else if (this.state === 'unload') {
      this.unloadT -= dt;
      if (this.unloadT <= 0 && this.troops.length) {
        this.unloadT = 0.45;
        const type = this.troops.shift();
        const back = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        const side = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        const p = this.pos.clone().addScaledVector(back, 4.6).addScaledVector(side, rand(-1, 1));
        const e = this.game.spawnEnemy(type, p, { state: 'alert', yaw: this.yaw + Math.PI });
        e.lastKnown = this.game.squadCentroid().clone();
        e.thinkT = 0;
        if (!this.troops.length) { this.state = 'parked'; this.onUnload?.(); }
      }
    }
    this.model.position.copy(this.pos);
    this.model.rotation.y = this.yaw;
    for (const w of this.model.userData.wheels) w.rotation.x -= this.vel.length() * dt * 1.8;
    this.syncCollider();
  }
}

// --------------------------------------------------------------------------
// Convoy pursuit vehicle (lives in truck frame; stage handles scrolling). It tailgates the Ural and
// rams it. Killing the driver only buys a few seconds while someone else grabs the wheel; to stop it
// for good, destroy the engine, blow two tires or take out the whole crew, and it crashes.
const DRIVER_SEAT = new THREE.Vector3(-0.42, 0.74, -0.25);
const ROAD_X = 9.4; // furthest a vehicle's centre can go before leaving the asphalt
const REAR_CONTACT = 7.15, SIDE_CONTACT = 2.55; // centre distances at which bodywork touches

export class Technical {
  constructor(game, x, z, opts = {}) {
    this.game = game;
    this.pos = new THREE.Vector3(x, 0, z);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    const k = game.diff.enemyHp || 1;
    this.hp = 320 * k;
    this.dead = false; this.wreck = false; this.crash = null;
    this.model = makeTechnical(opts.color || 0x6b6650);
    game.scene.add(this.model);
    this.home = { x: opts.homeX ?? (x < 0 ? -4.4 : 4.4), z: opts.homeZ ?? rand(11, 18) };
    this.phase = rand(0, 6);
    this.mode = 'chase'; this.ramT = rand(0.3, 1.5); this.ram = null; this.hitCd = 0;
    this.flats = 0; this.swerveT = 0; this.tilt = 0;

    // Hit zones: each collider knows its box relative to the vehicle, and the part it belongs to.
    this.colliders = [];
    const zone = (x0, y0, z0, x1, y1, z1, part = null) => {
      const c = game.world.addCollider(0, y0, 0, 0, y1, 0, { nav: false, blocksMove: false, material: 'metal' });
      c.vehicle = this; c.part = part; c.box = [x0, z0, x1, z1];
      this.colliders.push(c);
      if (part) part.collider = c;
      return c;
    };
    this.collider = zone(-1, 0.42, -2.42, 1, 1.3, 2.42);
    zone(-1, 1.3, 0.47, 1, 1.6, 2.42); // cab back + bed sides
    zone(-0.95, 2.12, -1.1, 0.95, 2.22, 0.5); // roof
    this.engine = { kind: 'engine', hp: 270 * k, maxHp: 270 * k, dead: false };
    zone(-0.68, 0.7, -2.6, 0.68, 1.62, -1.2, this.engine);
    this.tires = TECH_WHEELS.map(([wx, wz], i) => {
      const t = { kind: 'tire', i, hp: 75 * k, dead: false };
      zone(wx - 0.22, 0, wz - 0.54, wx + 0.22, 1.02, wz + 0.54, t);
      return t;
    });
    this.parts = [this.engine, ...this.tires];

    const crew = (type, offset, o = {}) => game.spawnEnemy(type, this.pos, { mount: this, mountOffset: offset.clone(), state: 'combat', yaw: 0, noDrop: true, ...o });
    this.driver = crew('driver', DRIVER_SEAT, { crouch: true });
    this.gunner = crew('mg', new THREE.Vector3(0, 1.15, 1.85));
    this.riders = [this.driver, this.gunner];
    if (opts.rocket) this.riders.push(crew('rocketeer', new THREE.Vector3(0.55, 1.15, 0.9)));
    for (const r of this.riders) { r.target = game.players[0]; r.lastKnown = r.target.pos.clone(); }
    this.syncCollider();
  }

  cleanup() {
    this.game.scene.remove(this.model);
    for (const r of this.riders) if (r.mount === this) { r.dead = true; r.removeModel(); }
    this.removeColliders();
  }

  removeColliders() {
    for (const c of this.colliders) if (!c.dead) this.game.world.removeCollider(c);
  }

  syncCollider() {
    for (const c of this.colliders) {
      const b = c.box;
      c.min.x = this.pos.x + b[0]; c.max.x = this.pos.x + b[2];
      c.min.z = this.pos.z + b[1]; c.max.z = this.pos.z + b[3];
    }
  }

  damage(n, src, explosive, collider = null) {
    if (this.dead) return;
    if (!explosive && src && src.team === 'enemy') return; // stray rounds from their own side
    const part = collider && collider.part;
    if (!explosive && part && !part.dead) {
      part.hp -= n;
      if (part.hp <= 0) {
        part.dead = true;
        if (part.kind === 'engine') this.startCrash(src, 'Engine destroyed');
        else this.blowTire(part, src);
      }
      return;
    }
    this.hp -= explosive ? n * 1.3 : n * 0.15; // bodywork soaks up bullets
    if (this.hp <= 0) this.destroy(src);
  }

  blowTire(t, src) {
    const g = this.game;
    this.flats++;
    this.model.userData.wheels[t.i].scale.set(0.62, 1, 0.62);
    this.model.userData.wheels[t.i].position.y = 0.31;
    this.tilt += TECH_WHEELS[t.i][0] < 0 ? 0.05 : -0.05;
    const p = new THREE.Vector3(this.pos.x + TECH_WHEELS[t.i][0], 0.4, this.pos.z + TECH_WHEELS[t.i][1]);
    g.fx.dust(p, null, [0.2, 0.2, 0.2]);
    g.fx.sparks(p, null);
    audio.play('tirePop', p, 1);
    this.vel.x += Math.sign(TECH_WHEELS[t.i][0]) * 5; // it lurches toward the blown side
    if (this.flats >= 2) { this.startCrash(src, 'Tires shot out'); return; }
    if (this.mode === 'ram') this.endRam();
    if (src && src.isHuman) g.popup('Tire blown! One more and it crashes', src, 'good');
  }

  /** Lose control: swerve, skid and roll, then blow up. */
  startCrash(src, why) {
    if (this.dead) return;
    this.dead = true;
    const g = this.game;
    const away = Math.sign(this.pos.x - g.truck.pos.x) || (chance(0.5) ? 1 : -1);
    const dir = this.pos.z < 9 ? away : (Math.sign(this.vel.x) || away); // never roll through the Ural
    this.crash = { t: 0, len: rand(1.1, 1.7), dir, spin: -dir * rand(1.2, 2.4), roll: 0, src };
    this.removeColliders();
    audio.play('skid', this.pos, 1);
    if (src && src.isHuman) { g.momentum.add(14, src); g.popup(`${why}: technical out of control!`, src, 'kill'); }
    else g.popup(`${why}: technical out of control!`, null, 'good');
  }

  updateCrash(dt) {
    const g = this.game, c = this.crash;
    c.t += dt;
    this.vel.z = damp(this.vel.z, g.truck.speed + 3, 2.2, dt); // drops back as it stops
    this.vel.x = damp(this.vel.x, c.dir * 7, 4, dt);
    this.pos.addScaledVector(this.vel, dt);
    this.yaw += c.spin * dt;
    if (c.t > 0.4) {
      c.roll -= c.dir * 4.6 * dt;
      if (!c.thrown) { // the crew is flung out as it goes over
        c.thrown = true;
        for (const r of this.riders) {
          if (!r.dead) g.killEnemy(r, c.src, { explosive: true });
          if (r.mount !== this) continue;
          if (r === this.driver) r.model.visible = false;
          else { r.mount = null; (this.fallen ||= []).push(r); }
        }
      }
    }
    this.pos.y = Math.abs(Math.sin(c.roll)) * 1.05 + Math.abs(Math.sin(c.roll / 2)) * 0.9;
    this.model.position.copy(this.pos);
    this.model.rotation.set(0, this.yaw, c.roll);
    g.fx.sparks(new THREE.Vector3(this.pos.x + rand(-1, 1), 0.2, this.pos.z + rand(-2, 2)), null);
    if (chance(dt * 30)) g.fx.smoke(this.pos.clone().setY(1), [0.25, 0.25, 0.25], 1.2);
    let done = c.t > c.len || Math.abs(this.pos.x) > 12.5;
    // It takes anything it hits with it.
    for (const v of g.vehicles) {
      if (v === this || !v.parts || v.dead) continue;
      if (Math.abs(v.pos.x - this.pos.x) < 2.4 && Math.abs(v.pos.z - this.pos.z) < 4.8) { v.startCrash(c.src, 'Pile-up'); done = true; }
    }
    if (!done && this.hazardHit()) done = true;
    if (done) this.destroy(c.src);
  }

  destroy(src) {
    if (this.wreck) return;
    const g = this.game;
    const scored = this.dead;
    this.dead = true; this.wreck = true;
    for (const r of this.riders) {
      if (!r.dead) g.killEnemy(r, src, { explosive: true });
      if (r.mount === this) r.model.visible = false;
    }
    g.explode(this.pos.clone().setY(1), { radius: 5, dmg: 80, owner: src || g.players[0], fx: 1.4 });
    scorch(this.model, 0.22, false);
    if (!this.crash) this.model.rotation.z = rand(-0.4, 0.4);
    if (!scored && src && src.isHuman) { g.momentum.add(14, src); g.popup('Technical destroyed', src, 'kill'); }
    this.removeColliders();
  }

  // ------------------------------------------------------------ hazards on the road
  hazardHit() {
    for (const h of this.game.stage.hazards?.() || []) {
      if (h.self === this) continue;
      if (Math.abs(this.pos.x - h.x) < h.hw + 0.95 && Math.abs(this.pos.z - h.z) < h.hd + 2.3) return h;
    }
    return null;
  }

  /** Steer around barriers and wrecks. Returns the x to aim for, or null if the way is clear. */
  avoid() {
    const list = this.game.stage.hazards?.() || [];
    let near = null, nd = Infinity;
    for (const h of list) {
      const d = this.pos.z - h.z;
      if (h.self === this || d < -h.hd - 1 || d > (h.gapX != null ? 80 : 30) || d > nd) continue;
      if (Math.abs(this.pos.x - h.x) < h.hw + 1.7) { near = h; nd = d; }
    }
    if (!near) return null;
    if (near.gapX != null) return near.gapX;
    let best = null, bd = Infinity;
    for (const h of list) {
      if (Math.abs(h.z - near.z) > 8) continue;
      for (const s of [-1, 1]) {
        const x = h.x + s * (h.hw + 2);
        if (Math.abs(x) > ROAD_X || list.some((o) => Math.abs(o.z - near.z) <= 8 && Math.abs(o.x - x) < o.hw + 1.4)) continue;
        const d = Math.abs(x - this.pos.x);
        if (d < bd) { bd = d; best = x; }
      }
    }
    return best;
  }

  // ------------------------------------------------------------ driving
  startRam() {
    const truck = this.game.truck;
    const side = Math.sign(this.pos.x - truck.pos.x) || 1;
    const room = Math.abs(truck.pos.x + side * 4.4) < ROAD_X;
    this.mode = 'ram';
    this.ram = { kind: room && chance(0.45) ? 'side' : 'rear', side, t: 0, slam: false };
    audio.play('rev', this.pos, 1);
  }

  endRam() { this.mode = 'chase'; this.ram = null; this.ramT = rand(2.2, 4.5) + this.flats; }

  updateCrew(dt) {
    const g = this.game;
    for (const r of this.riders) {
      if (!r.dead || r.mount !== this) continue;
      if (r.mountOffset.z < 0.3) r.model.visible = false; // slumped below the dashboard
      else { r.mount = null; (this.fallen ||= []).push(r); } // tumbles off onto the road
    }
    if (this.riders.every((r) => r.dead)) { this.startCrash(this.riders.find((r) => r.killedBy?.isHuman)?.killedBy || null, 'Crew wiped out'); return; }
    if (this.driver.dead && this.swerveT <= 0) {
      if (!this.swerving) {
        this.swerving = true;
        this.swerveT = 2.2;
        this.swerveX = (Math.sign(this.pos.x) || 1) * ROAD_X * (chance(0.5) ? 1 : -1);
        if (this.mode === 'ram') this.endRam();
        audio.play('skid', this.pos, 0.7);
        g.popup('Driver hit! Someone else is grabbing the wheel', null, 'good');
      } else {
        // The next crew member slides into the seat, so a gun goes quiet but the car keeps coming.
        const r = this.riders.find((x) => !x.dead);
        this.swerving = false;
        r.type = 'driver'; r.crouch = true;
        r.setWeapon(null);
        r.mountOffset.copy(DRIVER_SEAT);
        this.driver = r;
        this.ramT = rand(1.5, 3);
      }
    }
    if (this.swerveT > 0) this.swerveT -= dt;
  }

  /** Bodywork contact with the Ural. */
  contact() {
    const g = this.game, truck = g.truck;
    const dx = this.pos.x - truck.pos.x;
    const penX = SIDE_CONTACT - Math.abs(dx), penZ = REAR_CONTACT - this.pos.z;
    if (penX <= 0 || penZ <= 0 || this.pos.z < -6) return;
    const rear = penZ < penX * 1.6;
    const side = Math.sign(dx) || 1;
    const swipe = Math.max(0, (truck.vx || 0) * side); // the Ural steering into it
    const closing = rear ? Math.max(0, -this.vel.z) : Math.max(0, -this.vel.x * side + (truck.vx || 0) * side);
    if (rear) { this.pos.z = REAR_CONTACT; this.vel.z = 7; }
    else { this.pos.x = truck.pos.x + side * SIDE_CONTACT; this.vel.x = side * (4 + swipe); }
    if (this.hitCd > 0) return;
    this.hitCd = 1.2;
    g.stage.onRam?.(g, this, { rear, side, closing, swipe });
    if (this.mode === 'ram') this.endRam();
    if (!rear && swipe > 3) this.damage(40 + swipe * 14, g.players.find((p) => p.driving) || null, true);
  }

  update(dt) {
    const g = this.game;
    if (this.fallen) for (const r of this.fallen) if (r.pos.y > 0.02) r.pos.y = Math.max(0, r.pos.y - 5 * dt);
    if (this.wreck) {
      if (chance(dt * 8)) g.fx.smoke(this.pos.clone().setY(1.5), [0.1, 0.1, 0.1], 1.4);
      if (this.crash) this.pos.y = Math.max(Math.abs(Math.sin(this.crash.roll)) * 1.05 + Math.abs(Math.sin(this.crash.roll / 2)) * 0.9, 0);
      this.model.position.copy(this.pos);
      if (this.pos.z > 160) this.removed = true;
      return;
    }
    if (this.crash) { this.updateCrash(dt); return; }
    this.updateCrew(dt);
    if (this.dead) return;

    this.phase += dt;
    this.hitCd = Math.max(0, this.hitCd - dt);
    const truck = g.truck;
    const dx = this.pos.x - truck.pos.x;
    let tx, tz, lat = 6 - this.flats * 1.5, close = 19 - this.flats * 4;
    if (this.swerveT > 0) { tx = this.swerveX; tz = 24; lat = 4.5; }
    else if (this.mode === 'ram') {
      const r = this.ram;
      r.t += dt;
      if (r.kind === 'rear') {
        tx = truck.pos.x; tz = Math.abs(dx) < 1.6 ? 4 : 10;
      } else if (!r.slam) {
        tx = truck.pos.x + r.side * 4.4;
        tz = Math.abs(dx) > 3 ? 1.5 : 9.5;
        if (Math.abs(dx) > 3.4 && this.pos.z < 3.5) r.slam = true;
      } else { tx = truck.pos.x; tz = 1.5; lat = 9; }
      if (r.t > 7) this.endRam();
    } else {
      // Sit right on the tailgate between hits.
      tx = truck.pos.x + this.home.x * 0.7 + Math.sin(this.phase * 0.7) * 1.4;
      tz = this.home.z + Math.sin(this.phase * 0.43) * 3;
      if (this.pos.z < 24) this.ramT -= dt;
      const ramming = g.vehicles.reduce((n, v) => n + (v.mode === 'ram' && !v.dead ? 1 : 0), 0);
      if (this.ramT <= 0 && ramming < 2 && this.pos.z < 24) this.startRam();
    }
    if (this.flats) tx += Math.sin(this.phase * 5) * 1.6; // fishtailing on the rim
    if (this.swerveT <= 0) { const a = this.avoid(); if (a != null) { tx = a; lat = Math.max(lat, 7); } }
    tx = clamp(tx, -ROAD_X, ROAD_X);
    // Keep pursuers from driving through each other.
    for (const v of g.vehicles) {
      if (v === this || !v.parts || v.dead) continue;
      const ox = this.pos.x - v.pos.x, oz = this.pos.z - v.pos.z;
      if (Math.abs(ox) < 2.7 && Math.abs(oz) < 5.4) {
        this.pos.x += (Math.sign(ox) || 1) * 2.5 * dt;
        if (oz > 0) tz = Math.max(tz, v.pos.z + 5.8);
      }
    }
    this.vel.x = damp(this.vel.x, clamp((tx - this.pos.x) * 2.4, -lat, lat), 5, dt);
    this.vel.z = damp(this.vel.z, clamp((tz - this.pos.z) * 1.3, -close, 12), 4, dt);
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.contact();
    if (this.dead) return;
    if (this.hazardHit()) { this.startCrash(null, 'Hit a barrier'); return; }

    this.yaw = -this.vel.x * 0.045;
    this.model.position.set(this.pos.x, Math.sin(this.phase * 9) * 0.03, this.pos.z);
    this.model.rotation.set(0, this.yaw, damp(this.model.rotation.z, this.tilt + this.vel.x * 0.012, 6, dt));
    for (const w of this.model.userData.wheels) w.rotation.x -= (truck.speed - this.vel.z) * dt * 1.8;
    const mg = this.model.userData.mg;
    const manned = !this.gunner.dead && this.gunner !== this.driver;
    if (manned) {
      this.gunner.model.userData.parts.gunPivot.visible = false;
      mg.rotation.y = this.gunner.yaw - this.yaw;
      mg.rotation.x = this.gunner.aimPitch;
    } else mg.rotation.x = -0.4;
    // Damage you can read at a glance: a hurt engine smokes, a flat tire throws sparks.
    const hurt = 1 - this.engine.hp / this.engine.maxHp;
    if (hurt > 0.35 && chance(dt * 22 * hurt)) g.fx.smoke(_v.set(this.pos.x, 1.6, this.pos.z - 1.7), hurt > 0.7 ? [0.1, 0.1, 0.1] : [0.6, 0.6, 0.6], 0.8);
    for (const t of this.tires) if (t.dead && chance(dt * 25)) g.fx.sparks(_v.set(this.pos.x + TECH_WHEELS[t.i][0], 0.08, this.pos.z + TECH_WHEELS[t.i][1]), null);
    this.syncCollider();
  }
}

// --------------------------------------------------------------------------
// Projectiles
export class Rocket {
  constructor(game, pos, dir, owner, speed = 55) {
    this.game = game;
    this.pos = pos.clone();
    this.vel = dir.clone().multiplyScalar(speed);
    this.owner = owner;
    this.life = 4;
    const m = new THREE.Group();
    const mt = new THREE.MeshStandardMaterial({ color: 0x4b5233, roughness: 0.7 });
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 10), mt);
    head.rotation.x = Math.PI / 2; head.position.z = 0.25;
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 8), mt);
    tail.rotation.x = Math.PI / 2; tail.position.z = -0.1;
    m.add(head, tail);
    this.mesh = m;
    game.scene.add(m);
    this.inherit = !!owner?.mount || (owner?.isHuman && game.stage?.scrolling);
    audio.play('rocket', pos, 0.9);
  }

  update(dt) {
    const g = this.game;
    this.life -= dt;
    const step = this.vel.length() * dt;
    _d.copy(this.vel).normalize();
    const hit = g.sweep(this.pos, _d, step, this.owner);
    if (hit || this.life <= 0) {
      const p = hit ? this.pos.clone().addScaledVector(_d, Math.max(0, hit.t - 0.1)) : this.pos;
      g.explode(p, { radius: 6.5, dmg: 240, owner: this.owner, fort: 400, fx: 1.2 });
      if (hit && hit.vehicle) hit.vehicle.damage(240, this.owner, true);
      this.dead = true;
      g.scene.remove(this.mesh);
      return;
    }
    this.vel.y -= 1.5 * dt;
    this.pos.addScaledVector(this.vel, dt);
    this.mesh.position.copy(this.pos);
    this.mesh.lookAt(_v.copy(this.pos).add(this.vel));
    g.fx.trail(this.pos);
  }
}

export class Thrown {
  constructor(game, kind, pos, vel, owner) {
    this.game = game;
    this.kind = kind; // 'molotov' | 'flare'
    this.pos = pos.clone();
    this.vel = vel.clone();
    this.owner = owner;
    this.t = 0;
    this.mesh = makeGun(kind === 'molotov' ? 'molotov' : 'flaregun');
    if (kind === 'flare') {
      this.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4040 }));
    }
    game.scene.add(this.mesh);
  }

  update(dt) {
    const g = this.game;
    this.t += dt;
    this.vel.y -= (this.kind === 'flare' ? 4 : 16) * dt;
    const sp = this.vel.length();
    _d.copy(this.vel).normalize();
    const hit = g.sweep(this.pos, _d, sp * dt, this.owner, true);
    if (this.kind === 'flare') g.fx.glow(this.pos, [1, 0.3, 0.25], 0.6, 0.1);
    if (hit || (this.kind === 'flare' && this.t > 0.9) || this.t > 6) {
      const p = hit ? this.pos.clone().addScaledVector(_d, Math.max(0, hit.t - 0.15)) : this.pos.clone();
      if (this.kind === 'molotov') g.spawnFire(p, this.owner);
      else g.spawnFlare(p, this.owner);
      this.dead = true;
      g.scene.remove(this.mesh);
      return;
    }
    this.pos.addScaledVector(this.vel, dt);
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.x += dt * 10;
  }
}
