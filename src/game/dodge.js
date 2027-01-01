// Drones notice when they are shot at. A round that would have hit may find the drone has just snapped
// aside, and one that whistles past makes it swerve. Each drone can only do this so often, and needs a
// moment between dodges, so steady fire always brings it down in the end.
import * as THREE from 'three';
import { chance, rand } from '../core/util.js';

const DODGE_CHANCE = 0.8, REST = 0.25, MAX_DODGES = 4, LOCKED_DODGES = 1; // a locked drone kills in 3 s, so it gets fewer
const NEAR_MISS = 2.6, STEP = [0.95, 1.4];
const _to = new THREE.Vector3(), _side = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

/** Call just before a player's bullet is traced from o along d. */
export function dodgeShot(g, o, d, range) {
  for (const dr of g.drones) {
    if (dr.dead || g.time < (dr.dodgeAt || 0)) continue;
    const t = _to.subVectors(dr.pos, o).dot(d);
    if (t < 4 || t > range) continue;
    _to.addScaledVector(d, -t); // from the bullet's path to the drone
    const miss = _to.length();
    if (miss > NEAR_MISS) continue;
    // Break across the line of fire, away from the bullet, and a little up or down.
    _side.crossVectors(d, _up).normalize().multiplyScalar(miss > 0.05 ? Math.sign(_to.dot(_side)) || 1 : chance(0.5) ? 1 : -1);
    _side.y = rand(-0.3, 0.55); _side.normalize();
    dr.dodgeAt = g.time + REST;
    if (miss > 0.75) { dr.vel.addScaledVector(_side, 8); continue; } // too close for comfort: swerve
    if ((dr.dodges || 0) >= (dr.lock ? LOCKED_DODGES : MAX_DODGES) || !chance(DODGE_CHANCE)) continue;
    const step = rand(...STEP);
    if (dr.pos.y + _side.y * step < 1.2) _side.y = Math.abs(_side.y);
    if (g.world.raycast(dr.pos, _side, step + 0.4)) continue; // hemmed in
    dr.dodges = (dr.dodges || 0) + 1;
    dr.pos.addScaledVector(_side, step);
    dr.vel.addScaledVector(_side, 5);
    (dr.slide ||= new THREE.Vector3()).addScaledVector(_side, -step);
  }
}

/** The model catches up with a dodge over a tenth of a second, so it reads as a dart and not a jump. */
export function settleDodge(dr, dt) {
  if (!dr.slide || dr.dead) return;
  dr.slide.multiplyScalar(Math.exp(-dt * 16));
  dr.model.position.add(dr.slide);
}
