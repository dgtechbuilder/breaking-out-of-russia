// People you can walk up to and talk to. Works with every input device because it uses the normal
// interact prompt: press once per line, walk away to leave.
import * as THREE from 'three';
import { makeHumanoid, animateHumanoid, humanoidDetail } from '../core/models.js';
import { angleDiff, dist2D, yawTo, rand, clamp } from '../core/util.js';
import { audio } from '../core/audio.js';

const LEAVE = 4.2;

export class Talk {
  constructor(game) {
    this.game = game;
    this.people = [];
    this.open = new Map(); // player -> {who, i}
    this.active = () => true;
  }

  /**
   * o: {id, name, x, z, y, yaw, pose: 'stand'|'sit'|'lie'|null, look, lines, again, verb, onHeard}
   * lines are strings, or [speaker, text] when somebody else talks. No `look` means an object.
   */
  add(o) {
    const g = this.game;
    const n = { pose: 'stand', y: 0, yaw: 0, verb: `Talk to ${o.name}`, heard: false, t: rand(0, 9), ...o, pos: new THREE.Vector3(o.x, 0, o.z) };
    n.faceYaw = n.yaw;
    if (o.look) {
      n.model = makeHumanoid(o.look);
      n.model.position.set(o.x, n.y, o.z);
      n.model.rotation.y = n.yaw;
      g.scene.add(n.model);
      if (n.pose !== 'lie') g.world.addCollider(o.x - 0.24, 0, o.z - 0.24, o.x + 0.24, 1.2, o.z + 0.24, { blocksShot: false });
    }
    n.marker = { pos: n.pos, cls: 'talk', label: n.name, y: n.pose === 'stand' ? 2.35 : 1.7 };
    g.worldMarkers.push(n.marker);
    g.addInteractable({
      pos: n.pos, radius: o.radius || 2.4, key: 'talk' + n.id,
      enabled: () => this.active(),
      text: (p) => {
        const c = this.open.get(p);
        if (!c || c.who !== n) return `{key} ${n.verb}`;
        return c.i < c.lines.length - 1 ? '{key} Go on' : '{key} Leave';
      },
      action: (p) => this.press(p, n),
    });
    this.people.push(n);
    return n;
  }

  get(id) { return this.people.find((n) => n.id === id); }

  press(p, n) {
    let c = this.open.get(p);
    if (!c || c.who !== n) {
      c = { who: n, i: 0, lines: n.heard && n.again ? [n.again] : n.lines };
      this.open.set(p, c);
    } else c.i++;
    audio.play('click', null, 0.35);
    if (c.i >= c.lines.length) { this.close(p); return; }
    this.show(p, c);
    if (c.i === c.lines.length - 1 && !n.heard) {
      n.heard = true;
      const m = this.game.worldMarkers.indexOf(n.marker);
      if (m >= 0) this.game.worldMarkers.splice(m, 1);
      n.onHeard?.(p);
    }
  }

  show(p, c) {
    if (!p.talkEl) {
      p.talkEl = document.createElement('div');
      p.talkEl.className = 'talk';
      p.talkEl.innerHTML = '<b></b><p></p><small></small>';
      p.hud.el.appendChild(p.talkEl);
    }
    const line = c.lines[c.i];
    const [name, text] = Array.isArray(line) ? line : [c.who.name, line];
    const [b, t, s] = p.talkEl.children;
    b.textContent = name; t.textContent = text; s.textContent = `${c.i + 1} / ${c.lines.length}`;
    p.talkEl.classList.add('show');
  }

  close(p) {
    this.open.delete(p);
    p.talkEl?.classList.remove('show');
  }

  update(dt) {
    const g = this.game;
    for (const [p, c] of [...this.open]) {
      if (!this.active() || p.dead || p.downed || dist2D(p.pos, c.who.pos) > LEAVE) this.close(p);
    }
    const near = g.players.filter((p) => !p.dead);
    for (const n of this.people) {
      if (!n.model) continue;
      n.t += dt;
      humanoidDetail(n.model, Math.min(99, ...near.map((q) => dist2D(q.pos, n.pos))));
      const talking = [...this.open.values()].some((c) => c.who === n);
      const cower = !this.active() && g.alarm && n.pose === 'stand';
      const p = near.find((q) => dist2D(q.pos, n.pos) < 4.5);
      if (n.pose === 'stand') {
        const d = angleDiff(n.faceYaw, p && !cower ? yawTo(n.pos, p.pos) : n.yaw);
        n.faceYaw += clamp(d, -4 * dt, 4 * dt);
        n.model.rotation.y = n.faceYaw;
      }
      animateHumanoid(n.model, { move: 0, t: n.t, crouch: cower, downed: n.pose === 'lie' });
      const k = n.model.userData.parts;
      if (n.pose === 'sit') {
        k.hips.position.y = k.torso.position.y = 0.6;
        k.legL.rotation.x = 1.45; k.legR.rotation.x = 1.35; k.shinL.rotation.x = -1.4; k.shinR.rotation.x = -1.25;
        k.torso.rotation.x = -0.18;
        k.armL.rotation.x = k.armR.rotation.x = 0.7; k.foreL.rotation.x = k.foreR.rotation.x = 0.5;
      }
      if (cower) { k.armL.rotation.set(2.3, 0, 0.2); k.armR.rotation.set(2.3, 0, -0.2); k.foreL.rotation.x = k.foreR.rotation.x = 1.5; }
      else if (n.pose !== 'lie') {
        k.torso.rotation.y = Math.sin(n.t * 0.9) * 0.05;
        if (talking) { k.armR.rotation.x = 0.45 + Math.sin(n.t * 4.2) * 0.2; k.foreR.rotation.x = 1.2; k.headG.rotation.x = Math.sin(n.t * 3.1) * 0.05; }
      }
    }
  }
}
