// Waves that come at the squad as it pushes along a route. A wave starts when a player crosses its
// line, arrives from the best spot nobody is looking at, and leaves an ammo crate when beaten.
import * as THREE from 'three';
import { audio } from '../core/audio.js';
import { rand, dist2D } from '../core/util.js';

const MIN_DIST = 13, MAX_ALIVE = 28;
const _a = new THREE.Vector3(), _b = new THREE.Vector3();

export class Waves {
  /**
   * opts.size(): most soldiers in a wave right now. opts.room(): how many more may join the fight.
   * A wave that finds no room waits for some.
   * defs: [{z, text, troops: [types], from: [{x, z}]}], in the order they are met going north.
   */
  constructor(game, defs, total = defs.length, opts = {}) {
    this.opts = opts;
    this.game = game;
    this.defs = defs;
    this.total = total;
    this.next = 0;
    this.groups = new Map(); // wave number -> soldiers left
  }

  get remaining() { let n = 0; for (const v of this.groups.values()) n += v; return n; }

  update() {
    const g = this.game, d = this.defs[this.next];
    if (!d || g.pacing.quiet > 0) return;
    if (!g.players.some((p) => !p.dead && p.pos.z < d.z)) return;
    const n = this.troops(d).length;
    if (g.enemies.filter((e) => !e.dead).length + n > MAX_ALIVE || n > (this.opts.room?.() ?? n)) return;
    this.next++;
    this.launch(this.next, d);
  }

  troops(d) {
    const n = this.opts.size?.() ?? d.troops.length;
    return Array.from({ length: n }, (_, i) => d.troops[i] || 'rifleman');
  }

  launch(n, d) {
    const g = this.game;
    const hs = g.players.filter((p) => !p.dead);
    const lead = hs[0] || g.players[0];
    const near = (s) => Math.min(...hs.map((p) => dist2D(p.pos, s)));
    const seen = (s) => hs.some((p) => g.world.clear(p.eye(_a), _b.set(s.x, 1.4, s.z)));
    const rank = (s) => (near(s) < MIN_DIST ? 1000 : 0) + (seen(s) ? 100 : 0) + near(s);
    const spots = [...d.from].sort((a, b) => rank(a) - rank(b)).slice(0, 2); // two directions at once
    const troops = this.troops(d);
    troops.forEach((type, i) => {
      const s = spots[i % spots.length];
      let x = s.x, z = s.z;
      for (let k = 0; k < 10; k++) {
        const tx = s.x + rand(-1.8, 1.8), tz = s.z + rand(-1.8, 1.8);
        if (g.world.walkable(tx, tz)) { x = tx; z = tz; break; }
      }
      const e = g.spawnEnemy(type, { x, z }, { state: 'alert' });
      // With the alarm up they come straight for you. Before that they are only sweeping the area.
      const r = g.alarm ? 2 : 9;
      e.lastKnown = new THREE.Vector3(lead.pos.x + rand(-r, r), 0, lead.pos.z + rand(-r, r));
      e.wave = n;
    });
    this.groups.set(n, troops.length);
    audio.play('objective', null, 0.4);
    g.popup(`WAVE ${n} OF ${this.total}: ${d.text}`, null, 'warn');
  }

  onKill(e) {
    if (!e.wave) return;
    const left = this.groups.get(e.wave) - 1;
    this.groups.set(e.wave, left);
    if (left > 0) return;
    this.groups.delete(e.wave);
    this.game.spawnPickup('ammo', e.pos.clone());
    this.game.popup(`Wave ${e.wave} beaten. They dropped an ammo crate`, null, 'good');
  }
}
