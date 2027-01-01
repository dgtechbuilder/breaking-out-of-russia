// Aim lock: the view locks onto one enemy and stays on him until he is dead, out of sight or
// the player flicks away. LOCK (touch) or T (keyboard) keeps it on from one enemy to the next;
// on touch and controller, aiming locks too. It only ever follows what the player can see:
// anything that stops a bullet also stops the lock.
import * as THREE from 'three';
import { settings } from '../core/input.js';
import { inputKind } from '../core/glyphs.js';
import { audio } from '../core/audio.js';
import { angleDiff, clamp, damp } from '../core/util.js';
import { steerToward } from './aimassist.js';

const RANGE = 95, SCOPE_RANGE = 200;
const CONE = { touch: 0.42, pad: 0.36, kbm: 0.24 }; // how far off the crosshair a new enemy may be, radians
const SWITCH_CONE = 1.0;  // a flick reaches further than that
const LOST = 0.5;         // seconds behind cover before the lock lets go
const FLICK = 0.2;        // radians of quick turning that leave the current enemy
const SETTLE = 0.35;      // after a switch the rest of the same swipe is ignored
const NEXT = 0.2;         // pause before moving on to the next one
const PULL = 15;          // how hard the view follows

const _o = new THREE.Vector3(), _f = new THREE.Vector3(), _d = new THREE.Vector3(), _pt = new THREE.Vector3();

const gone = (c) => c.t.dead || c.t.hidden || c.t.surrender || (c.v && c.v.dead);

/** Chest, or head when only that shows. False when neither can be hit from `o`. */
function visiblePoint(g, o, c, out) {
  if (c.v) {
    const b = c.t.collider;
    out.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
    _d.subVectors(out, o);
    const len = _d.length();
    return g.world.raycast(o, _d.multiplyScalar(1 / len), len)?.collider === b;
  }
  if (c.drone) return g.world.clear(o, out.copy(c.t.pos));
  if (g.world.clear(o, c.t.chest(out))) return true;
  if (c.t.downed) return false;
  out.y = c.t.pos.y + c.t.standH - 0.15;
  return g.world.clear(o, out);
}

export class AimLock {
  constructor(p) {
    this.p = p;
    this.on = false;       // the LOCK button / T
    this.cur = null;       // { t: enemy, drone or vehicle part, v: its vehicle, drone }
    this.point = new THREE.Vector3();
    this.zoom = 1;
    this.visible = false;
    this.aimBroke = false; // flicked away: aiming has to be pressed again to lock
    this.lostT = 0; this.wait = 0; this.flickX = 0; this.flickY = 0; this.settle = 0;
    this.level = false;    // bring the view back down after a drone
  }

  /** Lets go of everything, the button included. */
  clear() { this.on = false; this.drop(); }
  drop() { this.cur = null; this.visible = false; this.flickX = this.flickY = 0; }

  /** Runs after the player's own look input. Turns the view; returns true while it holds someone. */
  update(dt, it) {
    const p = this.p, g = p.game;
    if (!settings.aimLock || g.stage.unarmed || p.slung || p.surrendered) { this.clear(); return false; }
    if (g.truce) { this.drop(); return false; }
    if (it.lock) {
      this.on = !this.on;
      this.wait = 0;
      audio.play('click', null, 0.4);
      if (!this.on) { this.drop(); this.aimBroke = true; }
    }
    if (it.adsPressed || !it.ads) this.aimBroke = false;
    const aiming = it.ads && !this.aimBroke && !p.weapon.def.melee && inputKind(p) !== 'kbm';
    if (!this.on && !aiming) { this.drop(); return false; }

    // Behind a scope only what the scope shows counts, but much further out. Set from the moment aiming
    // starts, or the lock would grab someone beside the scope while it is still coming up.
    this.zoom = it.ads && p.weapon.def.scope ? p.weapon.def.adsZoom : 1;
    _o.copy(p.camera.position);
    if (this.cur && gone(this.cur)) { this.level = !!this.cur.drone; this.drop(); this.wait = NEXT; }
    if (this.cur) {
      this.visible = visiblePoint(g, _o, this.cur, this.point);
      this.lostT = this.visible ? 0 : this.lostT + dt;
      if (this.lostT > LOST) { this.level = !!this.cur.drone; this.drop(); this.wait = 0; }
    }
    if (this.cur) {
      // A quick flick moves to the next enemy that way, or lets go if there is none.
      this.flickX = damp(this.flickX, 0, 5, dt) + it.lookX;
      this.flickY = damp(this.flickY, 0, 5, dt) + it.lookY;
      // One long swipe is one switch: it has to end before the next counts.
      this.settle -= dt;
      if (this.settle > 0) this.flickX = this.flickY = 0;
      if (Math.hypot(this.flickX, this.flickY) > FLICK) {
        const next = this.find(SWITCH_CONE / this.zoom, false, this.flickX, this.flickY);
        if (next) { this.take(next); this.settle = SETTLE; }
        else { this.clear(); this.aimBroke = true; return false; }
      }
    } else {
      // The next enemy is rarely up where the drone was: look level again unless the player is turning.
      if (Math.abs(p.pitch) < 0.05 || Math.hypot(it.lookX, it.lookY) > 0.002) this.level = false;
      if (this.level) p.pitch = damp(p.pitch, 0, 6, dt);
      this.wait -= dt;
      if (this.wait <= 0 || it.adsPressed) {
        // Pressing the button may pick a guard who hasn't noticed you; after that only fighters count.
        const c = this.find((CONE[inputKind(p)] ?? CONE.pad) / this.zoom, !it.lock && !it.adsPressed);
        if (c) this.take(c); else this.wait = 0.1;
      }
    }
    if (!this.cur) return false;
    if (this.visible) steerToward(p, this.point, 1 - Math.exp(-PULL * dt));
    p.pitch = clamp(p.pitch, -1.45, 1.45);
    return true;
  }

  take(c) {
    this.cur = c; this.level = false;
    this.visible = visiblePoint(this.p.game, this.p.camera.position, c, this.point);
    this.lostT = this.flickX = this.flickY = 0;
    this.p.rumble(0.1, 0.3, 50);
  }

  /** The visible enemy nearest the crosshair. With a flick (dx, dy), the nearest one in that direction. */
  find(cone, fightersOnly, dx = 0, dy = 0) {
    const p = this.p, g = p.game;
    const fl = Math.hypot(dx, dy);
    let best = null, bestScore = Infinity;
    _o.copy(p.camera.position);
    p.camera.getWorldDirection(_f);
    const consider = (c, pos, y) => {
      if (this.cur && c.t === this.cur.t) return;
      _pt.set(pos.x, y, pos.z).sub(_o);
      const dist = _pt.length();
      if (dist < 0.5 || dist > (this.zoom > 1 ? SCOPE_RANGE : RANGE)) return;
      const ang = Math.acos(clamp(_pt.dot(_f) / dist, -1, 1));
      if (ang > cone) return;
      if (fl) {
        const right = angleDiff(Math.atan2(-_pt.x, -_pt.z), p.yaw);
        const down = p.pitch - Math.asin(clamp(_pt.y / dist, -1, 1));
        if ((right * dx + down * dy) / (fl * (Math.hypot(right, down) || 1)) < 0.5) return;
      }
      const score = ang + dist / 300;
      if (score >= bestScore || !visiblePoint(g, _o, c, _pt)) return;
      best = c; bestScore = score;
    };
    for (const e of g.enemies) {
      if (e.dead || e.hidden || e.surrender || e.state === 'lurk') continue; // never give an ambush away
      if (fightersOnly && e.state !== 'combat') continue;
      consider({ t: e }, e.pos, e.pos.y + e.standH * 0.68);
    }
    for (const d of g.drones) if (!d.dead) consider({ t: d, drone: true }, d.pos, d.pos.y);
    for (const v of g.vehicles) {
      if (v.dead || !v.parts) continue;
      for (const t of v.parts) if (!t.dead) { const b = t.collider; consider({ t, v }, { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }, (b.min.y + b.max.y) / 2); }
    }
    return best;
  }

  /** The same shape as findAssistTarget, so auto-fire, bullet bend and the crosshair use the locked enemy. */
  target() {
    if (!this.cur || !this.visible || gone(this.cur)) return null;
    const cam = this.p.camera, c = this.cur;
    cam.getWorldDirection(_f);
    _d.subVectors(this.point, cam.position);
    const dist = _d.length();
    const half = c.drone ? 0.5 : c.v ? (c.t.kind === 'engine' ? 0.4 : 0.3) : 0.35;
    return { target: c.t, point: this.point.clone(), angle: Math.acos(clamp(_d.dot(_f) / dist, -1, 1)), radius: Math.atan(half / dist), dist, isDrone: !!c.drone };
  }
}
