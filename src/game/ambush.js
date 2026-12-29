// Ambushes: soldiers who hide around random corners on the squad's route, then jump out.
// Hiding places are worked out from the level's own colliders, so any stage with a nav grid gets
// them for free. A stage can opt out with `ambush: false`, or for a while with `ambushOk(game)`.
import * as THREE from 'three';
import { audio } from '../core/audio.js';
import { rand, pick, chance, dist2D, yawTo } from '../core/util.js';

const MAX_WAITING = 2;       // hidden at once
const FIRST = [8, 14];       // seconds of open fighting before the first one hides
const GAP = [10, 20];        // seconds between placements
const NEAR = 9, FAR = 32;    // how far along the route they hide
const SPRING_DIST = 7;       // how close you get before they jump
const BODY = 0.36, HIDE_H = 1.25;

const _eye = new THREE.Vector3(), _pt = new THREE.Vector3();
const len2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Ambushes {
  constructor(game) {
    this.game = game;
    this.t = rand(...FIRST);
    this.sprung = 0;
  }

  get waiting() { return this.game.enemies.filter((e) => !e.dead && e.state === 'lurk'); }

  update(dt) {
    const g = this.game, st = g.stage;
    if (st.ambush === false || st.scrolling || !g.world.nav) return;
    const waiting = this.waiting;
    const ok = g.alarm && (!st.ambushOk || st.ambushOk(g)); // never spoil a stealth approach
    for (const e of waiting) if (!ok || this.stale(e)) this.dismiss(e);
    if (!ok) return;
    this.t -= dt;
    if (this.t > 0) return;
    if (waiting.length >= MAX_WAITING || !this.place()) this.t = 1.5; // look again shortly
    else this.t = rand(...GAP);
  }

  humans() { return this.game.players.filter((p) => !p.dead && !p.hidden); }

  /** Left behind, or waited too long: quietly remove him, but never while someone could see it. */
  stale(e) {
    const hs = this.humans();
    const d = Math.min(...hs.map((p) => dist2D(p.pos, e.pos)));
    if (d < 14 || (d < 45 && e.lurkT < 50)) return false;
    return !hs.some((p) => this.sees(p, e.pos));
  }

  dismiss(e) {
    const g = this.game;
    e.removeModel();
    g.enemies.splice(g.enemies.indexOf(e), 1);
  }

  sees(p, at) {
    p.eye(_eye);
    const w = this.game.world;
    return w.clear(_eye, _pt.set(at.x, (at.y || 0) + 0.8, at.z)) || w.clear(_eye, _pt.set(at.x, (at.y || 0) + HIDE_H - 0.1, at.z));
  }

  /** Where the player is likely to walk next: the objective route, or straight ahead. */
  route(p) {
    const g = this.game, w = g.world;
    const obj = g.objective;
    let pts = null;
    if (obj && obj.pos && dist2D(p.pos, obj.pos) > NEAR && chance(0.75)) pts = w.findPath(p.pos, obj.pos, 6000);
    if (!pts) {
      const yaw = p.yaw + rand(-0.7, 0.7);
      for (const d of [26, 20, 14]) {
        const x = p.pos.x - Math.sin(yaw) * d, z = p.pos.z - Math.cos(yaw) * d;
        if (w.walkable(x, z) && (pts = w.findPath(p.pos, { x, z }))) break;
      }
    }
    if (!pts) return null;
    // Resample every metre, tagged with the distance walked.
    const out = [];
    let a = { x: p.pos.x, z: p.pos.z }, s = 0;
    for (const b of pts) {
      const L = len2(a, b), n = Math.max(1, Math.round(L));
      for (let i = 1; i <= n; i++) out.push({ x: a.x + (b.x - a.x) * i / n, z: a.z + (b.z - a.z) * i / n, s: s + L * i / n });
      s += L; a = b;
      if (s > FAR + 6) break;
    }
    return out;
  }

  /** Corners beside the route: `hide` is tucked behind one, `out` is the step into the open. */
  corners(route) {
    const w = this.game.world, found = [];
    const free = (x, z) => !w.overlapsBox(x - BODY, 0.1, z - BODY, x + BODY, 1.8, z + BODY);
    for (const c of w.colliders) {
      if (!c.blocksShot || !c.blocksMove || c.min.y > 0.3 || c.max.y < 1.15 || c.vehicle) continue;
      const mx = (c.min.x + c.max.x) / 2, mz = (c.min.z + c.max.z) / 2;
      const reach = Math.max(c.max.x - c.min.x, c.max.z - c.min.z) / 2 + 9;
      if (!route.some((r) => Math.hypot(r.x - mx, r.z - mz) < reach)) continue;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const cx = sx < 0 ? c.min.x : c.max.x, cz = sz < 0 ? c.min.z : c.max.z;
        // Flat against either face that meets at this corner, if the face is wide enough.
        const opts = [];
        if (c.max.z - c.min.z > 1.4) opts.push([cx + sx * 0.55, cz - sz * 0.75, cx + sx * 0.7, cz + sz * 1.2]);
        if (c.max.x - c.min.x > 1.4) opts.push([cx - sx * 0.75, cz + sz * 0.55, cx + sx * 1.2, cz + sz * 0.7]);
        for (const [hx, hz, ox, oz] of opts) {
          if (free(hx, hz) && free(ox, oz) && free((hx + ox) / 2, (hz + oz) / 2) && w.walkable(ox, oz)) found.push({ hide: { x: hx, z: hz }, out: { x: ox, z: oz } });
        }
      }
    }
    return found;
  }

  /** Hide a soldier at a random good corner. Returns him, or null when nothing fits right now. */
  place() {
    const g = this.game, w = g.world;
    const hs = this.humans().filter((p) => !p.downed);
    if (!hs.length) return null;
    const p = pick(hs);
    const route = this.route(p);
    if (!route || !route.length) return null;
    const list = this.corners(route).sort(() => Math.random() - 0.5);
    for (const { hide, out } of list) {
      if (hs.some((h) => dist2D(h.pos, hide) < NEAR || this.sees(h, hide))) continue;
      if (g.enemies.some((e) => !e.dead && dist2D(e.pos, hide) < 3)) continue;
      // The route has to pass close to the step-out point, with a clear view of it...
      const by = route.find((r) => r.s > NEAR && r.s < FAR && len2(r, out) < SPRING_DIST - 0.5 && this.clearFrom(r, out));
      if (!by) continue;
      // ...without giving him away on the approach.
      if (route.some((r) => r.s < by.s && len2(r, hide) > 4 && (this.clearFrom(r, hide, 0.8) || this.clearFrom(r, hide, HIDE_H - 0.1)))) continue;
      const back = w.findPath(out, p.pos, 3000); // must not be walled off
      if (!back) continue;
      const e = g.spawnEnemy(pick(['rifleman', 'rifleman', 'officer', 'gunner']), hide, { state: 'lurk', yaw: yawTo(hide, out), crouch: true });
      e.lurkT = 0; e.out = out;
      return e;
    }
    return null;
  }

  clearFrom(r, to, y = 1.2) {
    return this.game.world.clear(_eye.set(r.x, 1.62, r.z), _pt.set(to.x, y, to.z));
  }

  /** Per-frame logic for a hidden soldier. Returns the player to jump at, or null. */
  watch(e, dt) {
    const w = this.game.world;
    e.lurkT += dt;
    let seen = false;
    for (const p of this.humans()) {
      if (p.downed) continue;
      const d = dist2D(p.pos, e.pos);
      if (d > 16 || Math.abs(p.pos.y - e.pos.y) > 2) continue;
      if (d < 2.2 || (d < SPRING_DIST && w.clear(p.eye(_eye), _pt.set(e.out.x, 1.2, e.out.z)))) return p;
      if (this.sees(p, e.pos)) { // spotted from another angle: no point in hiding any longer
        seen = true;
        if ((e.seenT = (e.seenT || 0) + dt) > 0.45) return p;
      }
    }
    if (!seen) e.seenT = 0;
    return null;
  }

  /** The jump scare itself: a shout from the soldier plus a jolt for everyone who can see him. */
  scare(e, target) {
    const g = this.game;
    this.sprung++;
    audio.play('ambushShout', e.pos, 1);
    let heard = false;
    for (const p of this.humans()) {
      if (p !== target && (dist2D(p.pos, e.pos) > 14 || !g.world.clear(p.eye(_eye), _pt.set(e.out.x, 1.2, e.out.z)))) continue;
      heard = true;
      p.shake = Math.max(p.shake, 0.75);
      p.rumble?.(1, 0.8, 260);
      p.hud.scare();
      g.popup('AMBUSH!', p, 'warn');
    }
    if (heard) audio.play('ambush', null, 0.9);
  }
}
