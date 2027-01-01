// The player's shotguns: one shot, a fan of pellets, a lot of damage close up and little far away.
import * as THREE from 'three';
import { settings } from '../core/input.js';
import { clamp, spreadDir } from '../core/util.js';
import { audio } from '../core/audio.js';

/** Share of a pellet's damage left after t metres: all of it up to a third of the range, a quarter far out. */
export const buckshotFalloff = (t, range) => clamp(1.23 - 0.65 * (t / range), 0.25, 1);

/** Trace every pellet, then hit each target once with the total, so a shot reads as one blow. */
export function fireBuckshot(g, p, w, origin, dir, spread, muzzle) {
  const def = w.def, max = def.range * 2.5, hits = new Map();
  const aim = spreadDir(dir, spread, new THREE.Vector3()), d = new THREE.Vector3();
  let marks = settings.lowQuality ? 3 : 6;
  for (let i = 0; i < def.pellets; i++) {
    spreadDir(aim, def.pattern, d);
    const h = g.hitscan(origin, d, max, p);
    const v = h.collider?.vehicle;
    const key = h.actor || h.drone || (h.collider && ((v && !v.friendly) || h.collider.hp != null) ? h.collider : null);
    if (key) {
      const e = hits.get(key) || { h, dmg: 0, n: 0, heads: 0 };
      e.dmg += w.dmg * buckshotFalloff(h.t, def.range) * (h.head ? def.headMult : 1);
      e.n++; if (h.head) e.heads++;
      hits.set(key, e);
    }
    if (h.world && marks-- > 0) g.impactFX(h.point, h.normal, h.collider);
    if (i % 2 === 0) g.fx.tracer(muzzle, h.point, 0xffd27a);
  }
  for (const { h, dmg, n, heads } of hits.values()) {
    const c = h.collider, v = c?.vehicle;
    if (h.actor) g.damageActor(h.actor, dmg, p, { head: heads * 2 > n, dir: aim.clone(), weapon: w.type });
    else if (h.drone) { h.drone.damage(dmg, p); p.hitmarker = 0.15; p.hitKill = h.drone.dead; audio.play('hit', null, 0.4); }
    else if (v && !v.friendly) { v.damage(dmg, p, false, c); p.hitmarker = 0.1; p.hitKill = false; audio.play('hit', null, 0.3); }
    else if (!v && !c.explosiveOnly) g.damageCollider(c, dmg, p);
  }
  if ([...hits.values()].some((e) => e.h.actor)) p.stats.hits++;
}
