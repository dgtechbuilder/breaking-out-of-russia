// Playable flashbacks. Each one is a small walkable level built on the normal Game engine
// (solo, unarmed). You walk up to people and things to make the choices from flashbacks.js;
// some choices are a place you walk to, others are lines you pick in a conversation.
import * as THREE from 'three';
import { M, wall, building, crate, barrel, bunk, pointLight, tree, container, lamp, hang } from '../stages/common.js';
import { mat, box, cyl, makeHumanoid, animateHumanoid, makeTruck, setHeldGun } from '../core/models.js';
import { yawTo, dist2D, damp } from '../core/util.js';
import { audio } from '../core/audio.js';
import { FLASHBACKS, PROMISED, loadFlags, saveFlags, val, money } from './flashbacks.js';
import { StoryCard } from './ui.js';

const V = (x, z, y = 0) => new THREE.Vector3(x, y, z);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ------------------------------------------------------------------ props
function signTex(lines, { bg = '#1d3b6e', fg = '#fff', w = 512, h = 160, font = 'Barlow Condensed, Arial Narrow, sans-serif', border = null } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, w, h);
  if (border) { x.strokeStyle = border; x.lineWidth = 8; x.strokeRect(4, 4, w - 8, h - 8); }
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  const n = lines.length;
  lines.forEach((l, i) => {
    const big = i === 0;
    x.font = `${big ? 800 : 700} ${Math.round((big ? 0.42 : 0.24) * h / Math.max(1, n * 0.62))}px ${font}`;
    x.fillText(l, w / 2, h * ((i + 0.5) / n), w - 24);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A flat sign. rotY turns it; it faces +Z at rotY 0. */
function sign(g, lines, x, y, z, w, h, rotY = 0, opts = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: signTex(lines, opts), roughness: 0.7, emissive: 0xffffff, emissiveIntensity: opts.glow ?? 0.15, emissiveMap: null }));
  m.material.emissiveMap = m.material.map;
  m.position.set(x, y, z);
  m.rotation.y = rotY;
  g.scene.add(m);
  return m;
}

const LOOKS = {
  tunde: { skin: 0x4a2c1a, top: 0xe8e2d0, pants: 0x2a2a30, hat: null, band: 0xd6a21e, face: 'smile' },
  chidi: { skin: 0x3b2417, top: 0x2f6b4a, pants: 0x3a3226, hat: 'cap', hatColor: 0x2f6b4a, face: 'smile' },
  mama: { skin: 0x3b2417, top: 0xc04a7a, pants: 0xc04a7a, hat: 'beanie', hatColor: 0xd9a83a, face: 'smile' },
  ada: { skin: 0x4a2c1a, top: 0xf0c040, pants: 0x2a4a8a, hat: 'braids', face: 'smile' },
  lender: { skin: 0x2e1c12, top: 0x7a1f1f, pants: 0x222222, hat: 'cap', hatColor: 0x111111 },
  buyer: { skin: 0x5a3620, top: 0x3a6ea8, pants: 0x3a3a3c, hat: null, face: 'smile' },
  local: [
    { skin: 0x3b2417, top: 0xd0782a, pants: 0x30302c, hat: null, face: 'smile' },
    { skin: 0x4a2c1a, top: 0x2a8c7a, pants: 0x4a4030, hat: 'cap', hatColor: 0xc4231a, face: 'smile' },
    { skin: 0x2e1c12, top: 0x8c2a6e, pants: 0x2f3d33, hat: null, face: 'smile' },
  ],
  driver: { skin: 0xd9b49a, top: 0x1c1c20, pants: 0x1c1c20, hat: 'ushanka', hatColor: 0x2a2a2a },
  fleece: { skin: 0xc9a184, top: 0x4a4f58, pants: 0x1c1c20, hat: null },
  official: { skin: 0xe0bfa3, top: 0x2a3550, pants: 0x2a3550, hat: null },
  recruits: [
    { skin: 0xb88e70, top: 0x6b6f3a, pants: 0x4b5340, hat: 'helmet' }, // Nepal
    { skin: 0x8a6448, top: 0x6b6f3a, pants: 0x4b5340, hat: 'helmet' }, // India
    { skin: 0x3b2417, top: 0x6b6f3a, pants: 0x4b5340, hat: 'helmet' }, // Kenya
    { skin: 0x9a7050, top: 0x6b6f3a, pants: 0x4b5340, hat: 'helmet' }, // Sri Lanka
    { skin: 0x2e1c12, top: 0x6b6f3a, pants: 0x4b5340, hat: 'helmet' }, // Cameroon
  ],
  dorm: [
    { skin: 0xb88e70, top: 0x8a3a2a, pants: 0x3a3a3c, hat: 'beanie', hatColor: 0x333355, face: 'smile' },
    { skin: 0x8a6448, top: 0x3a5a8a, pants: 0x30302c, hat: null, face: 'smile' },
    { skin: 0x3b2417, top: 0x5a7a3a, pants: 0x3a3226, hat: 'cap', hatColor: 0x8a1f1f, face: 'smile' },
    { skin: 0x9a7050, top: 0x7a6a8a, pants: 0x2f3d33, hat: null, face: 'smile' },
    { skin: 0x2e1c12, top: 0xa87a3a, pants: 0x30302c, hat: 'beanie', hatColor: 0x1e5aa8, face: 'smile' },
  ],
  instructor: { skin: 0xd9b49a, top: 0x4b5340, pants: 0x4b5340, hat: 'ushanka', hatColor: 0x5a5040, vest: 0x3a4030 },
  sergeant: { skin: 0xc9a184, top: 0x4b5340, pants: 0x4b5340, hat: 'helmet', vest: 0x3a4030 },
  kofi: { skin: 0x3b2417, top: 0x5b2d8c, pants: 0x2f3d33, hat: 'beanie', hatColor: 0x1e5aa8, face: 'smile' },
  tendai: { skin: 0x5a3620, top: 0x2a6e8c, pants: 0x4a4030, hat: 'cap', hatColor: 0xd6a21e, face: 'smile' },
  moussa: { skin: 0x2e1c12, top: 0x6b6f3a, pants: 0x30302c, hat: null, face: 'smile' },
};

/** A standing person who turns to face you when you come close. */
function npc(g, x, z, look, yaw = 0, opts = {}) {
  const m = makeHumanoid({ ...look, face: look.face || 'stern' });
  m.position.set(x, 0, z);
  m.rotation.y = yaw;
  const s = { t: Math.random() * 5, move: 0, crouch: !!opts.sit };
  if (opts.gun) setHeldGun(m, opts.gun, {});
  animateHumanoid(m, s);
  g.scene.add(m);
  if (!opts.sit) g.world.addBox(x, 0, z, 0.7, 1.8, 0.7, null, { nav: true });
  const n = { model: m, pos: V(x, z), yaw0: yaw, yaw, s, look: opts.look ?? true, walk: null, speed: 1.6 };
  (g.storyNpcs || (g.storyNpcs = [])).push(n);
  return n;
}

function updateNpcs(g, dt) {
  const p = g.players[0];
  for (const n of g.storyNpcs || []) {
    n.s.t += dt;
    if (n.walk) {
      const dx = n.walk.x - n.pos.x, dz = n.walk.z - n.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.2) { n.walk = null; n.s.move = 0; if (n.gone) n.model.visible = false; }
      else {
        const k = Math.min(1, (n.speed * dt) / d);
        n.pos.x += dx * k; n.pos.z += dz * k;
        n.yaw = yawTo(n.pos, n.walk);
        n.s.move = 1;
      }
    } else if (n.look && p && dist2D(n.pos, p.pos) < 7) {
      n.yaw = damp(n.yaw, n.yaw + ((((yawTo(n.pos, p.pos) - n.yaw) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI), 6, dt);
    }
    n.model.position.set(n.pos.x, 0, n.pos.z);
    n.model.rotation.y = n.yaw;
    if (n.s.move || n.walk) animateHumanoid(n.model, n.s);
  }
}

function table(w, x, z, sx = 1.6, sz = 0.9, color = 0x6b4f35) {
  const t = mat(color, { rough: 0.9, edge: 0.55 });
  w.addBox(x, 0.72, z, sx, 0.06, sz, t, { collide: false });
  for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) w.addBox(x + ox * (sx / 2 - 0.06), 0, z + oz * (sz / 2 - 0.06), 0.06, 0.72, 0.06, t, { collide: false });
  w.addCollider(x - sx / 2, 0, z - sz / 2, x + sx / 2, 0.78, z + sz / 2, { material: 'wood' });
}

function okada(g, x, z, rotY = 0) {
  const gr = new THREE.Group();
  const red = mat(0xc4231a, { metal: 0.3, edge: 0.8 }), blk = mat(0x1a1a1a, { edge: 0.8 }), chrome = mat(0xb0b4b8, { metal: 0.8, rough: 0.3 });
  for (const oz of [-0.62, 0.62]) { const wh = cyl(0.32, 0.32, 0.1, blk, 14, 0, 0.32, oz, gr); wh.rotation.z = Math.PI / 2; }
  box(0.22, 0.28, 0.9, red, 0, 0.62, 0, gr);
  box(0.3, 0.12, 0.7, blk, 0, 0.84, 0.2, gr); // seat
  box(0.06, 0.6, 0.06, chrome, 0, 0.8, -0.6, gr);
  box(0.7, 0.05, 0.05, chrome, 0, 1.1, -0.58, gr); // handlebar
  box(0.16, 0.12, 0.1, mat(0xfff2c0, { emissive: 0xffe080, ei: 0.6 }), 0, 0.95, -0.68, gr);
  gr.position.set(x, 0, z);
  gr.rotation.y = rotY;
  g.scene.add(gr);
  g.world.addCollider(x - 0.45, 0, z - 0.8, x + 0.45, 1.0, z + 0.8, { material: 'metal' });
  return gr;
}

function car(g, x, z, color, rotY = 0) {
  const gr = new THREE.Group();
  const body = mat(color, { metal: 0.3, rough: 0.5, edge: 0.8 }), glass = mat(0x22303a, { metal: 0.5, rough: 0.2 }), blk = mat(0x161616);
  box(1.8, 0.7, 4.2, body, 0, 0.65, 0, gr);
  box(1.6, 0.55, 2.2, body, 0, 1.27, 0.2, gr);
  box(1.62, 0.42, 2.0, glass, 0, 1.3, 0.2, gr);
  for (const [ox, oz] of [[-0.85, -1.3], [0.85, -1.3], [-0.85, 1.3], [0.85, 1.3]]) { const wh = cyl(0.36, 0.36, 0.25, blk, 12, ox, 0.36, oz, gr); wh.rotation.z = Math.PI / 2; }
  gr.position.set(x, 0, z);
  gr.rotation.y = rotY;
  g.scene.add(gr);
  const hx = Math.abs(Math.sin(rotY)) > 0.5 ? 2.1 : 0.9, hz = Math.abs(Math.sin(rotY)) > 0.5 ? 0.9 : 2.1;
  g.world.addCollider(x - hx, 0, z - hz, x + hx, 1.6, z + hz, { material: 'metal' });
  return gr;
}

function phoneProp(g, x, y, z) {
  const m = box(0.09, 0.015, 0.17, mat(0x111111, { emissive: 0x4aa0ff, ei: 0.5 }), x, y + 0.01, z);
  g.scene.add(m);
  return m;
}

function frames(g, x0, x1, y, z, rotY, n = 6) {
  // Photos of "happy clients" at airports.
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
    const pic = sign(g, ['✈', 'SUCCESS'], x, y + (i % 2) * 0.5, z, 0.5, 0.4, rotY, { bg: ['#5a8ac8', '#c87a5a', '#6ab07a'][i % 3], fg: '#fff', w: 128, h: 100, border: '#e8d8b0' });
    pic.position.x = x;
  }
}

// ------------------------------------------------------------------ scene runner
/**
 * place: { env, spawn, spawnYaw, nav:[x0,x1,z0,z1], build(g), beats:[{ at, who, verb, goal, via, teleport, spots }],
 *          exit:{pos, label, goal}, onChoice(g, beat, choice, story) }
 */
function makeStage(storyId, place) {
  const fb = FLASHBACKS[storyId];
  return {
    id: 'fb-' + storyId,
    storyId,
    name: fb.title,
    subtitle: `${fb.chapter} · ${fb.place}`,
    intro: [],
    env: place.env,
    solo: true,
    unarmed: true,
    spawnYaw: place.spawnYaw ?? 0,
    snowWind: place.snowWind ?? 0.2,
    mapColor: place.mapColor || 'rgba(60,66,74,0.88)',
    label: () => 'FLASHBACK',
    loadout(p) { p.molotovs = 0; p.flares = 0; },
    build(g) {
      g.storyNpcs = [];
      place.build(g, this);
      g.spawnPoints = [place.spawn];
      g.world.buildNav(...place.nav, 1);
      this.story = new StoryRun(g, fb, place, storyId);
    },
    afterSpawn() { this.story.start(); },
    update(g, dt) {
      updateNpcs(g, dt);
      place.update?.(g, dt);
      this.story.update(dt);
    },
  };
}

class StoryRun {
  constructor(g, fb, place, storyId) {
    this.g = g; this.fb = fb; this.place = place; this.storyId = storyId;
    const f = loadFlags();
    // The first flashback starts a fresh story; later ones carry earlier choices forward.
    if (storyId === 'camp') { for (const k of Object.keys(f)) delete f[k]; }
    f.debt = f.debt || 0;
    this.f = f;
    this.beat = -1;
    this.live = []; // interactables and markers of the current beat
    this.fade = null;
  }

  get p() { return this.g.players[0]; }

  start() {
    const h = this.p.hud.el;
    const el = document.createElement('div');
    el.className = 'story-hud';
    el.innerHTML = `<div class="st-ledger"></div><div class="st-narr"></div><div class="st-title"><small></small><b></b></div><div class="st-fade"></div>`;
    h.appendChild(el);
    this.el = el;
    this.q = { ledger: el.querySelector('.st-ledger'), narr: el.querySelector('.st-narr'), title: el.querySelector('.st-title'), fade: el.querySelector('.st-fade') };
    this.q.title.querySelector('small').textContent = `${this.fb.chapter} · ${this.fb.place}`;
    this.q.title.querySelector('b').textContent = this.fb.title;
    setTimeout(() => this.q.title.classList.add('out'), 3800);
    this.ledger();
    this.startBeat(0);
  }

  ledgerHtml() {
    return `<span>Promised <b>${money(PROMISED)}</b>/month</span><span>Sent home <b class="zero">$0</b></span><span>Owed <b class="${this.f.debt ? 'owed' : ''}">${money(this.f.debt)}</b></span>`;
  }
  ledger() { this.q.ledger.innerHTML = this.ledgerHtml(); }

  narrate(lines) {
    this.q.narr.innerHTML = lines && lines.length ? lines.map((l) => `<p>${esc(l)}</p>`).join('') : '';
    this.q.narr.classList.toggle('show', !!(lines && lines.length));
  }

  clearLive() {
    for (const o of this.live) o.dead = true;
    const g = this.g;
    g.worldMarkers = g.worldMarkers.filter((m) => !this.live.includes(m));
    this.live = [];
  }

  addSpot(pos, text, action, label) {
    const g = this.g;
    const o = g.addInteractable({ pos, radius: 2.4, text, action: (p) => { if (!this.fade) action(p); } });
    this.live.push(o);
    if (label) {
      const m = { pos, cls: 'obj', label, y: 2.4 };
      g.worldMarkers.push(m);
      this.live.push(m);
    }
    return o;
  }

  startBeat(i) {
    this.beat = i;
    this.clearLive();
    const pl = this.place.beats[i];
    if (pl.via) {
      this.narrate(null);
      this.g.setObjective({ text: pl.via.goal, sub: pl.via.sub || '', pos: pl.via.pos, markerLabel: pl.via.label });
      this.addSpot(pl.via.pos, `{key} ${pl.via.goal}`, () => this.travel(pl.teleport, () => this.arrive(i)));
    } else this.arrive(i);
  }

  arrive(i) {
    this.clearLive();
    const g = this.g, f = this.f;
    const sc = this.fb.scenes[i], pl = this.place.beats[i];
    if (pl.spots) {
      this.narrate(val(sc.text, f));
      g.setObjective({ text: sc.prompt, sub: 'Walk up to what you choose', pos: null });
      sc.choices.forEach((c, ci) => {
        const s = pl.spots[ci];
        this.addSpot(s.pos, `{key} ${esc(val(c.label, f))}`, () => this.choose(ci), s.label);
      });
    } else {
      this.narrate(pl.lead ? [pl.lead] : null);
      g.setObjective({ text: pl.goal, sub: pl.sub || '', pos: pl.at, markerLabel: pl.who.toUpperCase() });
      this.addSpot(pl.at, `{key} ${pl.verb || 'Talk to'} <b>${esc(pl.who)}</b>`, (p) => {
        p.ui = new StoryCard(g, p, {
          kicker: `${this.fb.title} · ${i + 1} / ${this.fb.scenes.length}`,
          title: pl.who,
          lines: val(sc.text, f),
          prompt: sc.prompt,
          choices: sc.choices.map((c) => val(c.label, f)),
          ledger: this.ledgerHtml(),
          onPick: (ci) => this.choose(ci),
        });
      });
    }
  }

  choose(ci) {
    const g = this.g, f = this.f, i = this.beat;
    const c = this.fb.scenes[i].choices[ci];
    this.clearLive();
    this.narrate(null);
    if (c.set) Object.assign(f, c.set);
    if (c.debt) { f.debt += c.debt; g.popup(`Owed +${money(c.debt)}`, null, 'warn'); }
    saveFlags(f);
    this.ledger();
    this.place.onChoice?.(g, i, ci, this);
    audio.play('objective', null, 0.35);
    const p = this.p;
    if (p.ui) p.ui.close();
    p.ui = new StoryCard(g, p, {
      kicker: 'You chose',
      picked: val(c.label, f),
      lines: c.result,
      ledger: this.ledgerHtml(),
      cont: 'Continue',
      onPick: () => this.next(),
    });
  }

  next() {
    if (this.beat + 1 < this.fb.scenes.length) { this.startBeat(this.beat + 1); return; }
    const ex = this.place.exit;
    if (ex) {
      this.clearLive();
      this.g.setObjective({ text: ex.goal, sub: ex.sub || '', pos: ex.pos, markerLabel: ex.label });
      this.addSpot(ex.pos, `{key} ${ex.goal}`, () => this.finale());
    } else this.finale();
  }

  finale() {
    const g = this.g, f = this.f, fb = this.fb;
    this.clearLive();
    this.place.onExit?.(g, this);
    const last = this.storyId === 'border';
    const p = this.p;
    if (p.ui) p.ui.close();
    p.ui = new StoryCard(g, p, {
      kicker: `${fb.chapter} · End`,
      title: fb.title,
      lines: val(fb.close, f),
      trap: fb.trap,
      note: fb.note,
      ledger: this.ledgerHtml(),
      cont: last ? 'Finish' : 'Back to the present',
      onPick: () => {
        delete f._last;
        saveFlags(f);
        this.q.fade.classList.add('on');
        g.complete(fb.trap || 'You came back to the present.');
      },
    });
  }

  /** Fade to black, move the player, fade back in. */
  travel(to, then) {
    if (!to) { then(); return; }
    this.clearLive();
    this.fade = { t: 0, to, then, moved: false };
    this.q.fade.classList.add('on');
    audio.play('click', null, 0.3);
  }

  update(dt) {
    const fd = this.fade;
    if (!fd) return;
    fd.t += dt;
    if (!fd.moved && fd.t > 0.6) {
      fd.moved = true;
      const p = this.p;
      p.pos.set(fd.to.pos.x, 0, fd.to.pos.z);
      p.vel?.set(0, 0, 0);
      p.yaw = fd.to.yaw ?? 0;
      p.pitch = 0;
      this.g.guideT = 0;
      if (fd.to.say) this.g.popup(fd.to.say, null, 'info');
    }
    if (fd.moved && fd.t > 0.9) {
      this.q.fade.classList.remove('on');
      this.fade = null;
      fd.then();
    }
  }
}

// ------------------------------------------------------------------ 1 · Lagos: The Offer
const lagos = {
  env: {
    sky: 0xf0d2a2, fog: 0xf0d2a2, fogNear: 30, fogFar: 150,
    skyLight: 0xfff0d6, groundLight: 0x6a5a44, hemi: 1.15,
    sunColor: 0xffdcaa, sun: 1.9, sunDir: [0.45, 0.8, 0.35], ground: 0xa8835a, snow: false,
    skyTop: 0x7fb0d8, clouds: 8, cloudColor: 0xfff4e4, cloudOpacity: 0.7, cloudWind: [1, 0.4], flashBoost: 0,
  },
  mapColor: 'rgba(120,90,60,0.85)',
  spawn: V(-8, 2.6),
  spawnYaw: -Math.PI / 2,
  nav: [-22, 22, -50, 12],
  build(g) {
    const w = g.world, S = g.scene;
    // Street
    w.addBox(0, 0, -19, 7, 0.02, 62, M.asphalt(), { collide: false });
    g.mapFeatures.push({ x: 0, z: -19, w: 7, d: 62, color: 'rgba(50,50,52,0.9)' });
    // Emeka's room (west side, door to the street)
    const plaster = mat(0xd8c8a8, { rough: 0.95, edge: 0.55 }), blue = mat(0x5a8ac0, { rough: 0.9, edge: 0.55 });
    building(w, -11, -2, -4, 5, 3, plaster, M.roof(), [{ side: 'e', at: 1.5, w: 1.6 }], { floor: M.plank() });
    w.addBox(-10, 0, 3.5, 1.6, 0.5, 2.6, M.mattress(), { material: 'wood' }); // bed on the floor
    table(w, -9.6, -0.8, 1.2, 0.7);
    phoneProp(g, -9.6, 0.78, -0.8);
    w.addBox(-6, 0, -1.4, 0.9, 1.6, 0.5, blue, { material: 'wood' }); // cupboard
    sign(g, ['MAMA', '+ ADA'], -10.84, 1.8, 1.8, 0.7, 0.5, Math.PI / 2, { bg: '#f4ead6', fg: '#3a2a1a', w: 160, h: 120, border: '#8a6a3a' });
    pointLight(S, -7.5, 2.7, 1.5, 0xffe0a8, 4, 10);
    okada(g, -2.6, 3.4, 0);
    // Uncle Chidi's kiosk (east side)
    building(w, 5, -6, 10, 0, 2.8, mat(0x3a8a5a, { rough: 0.9, edge: 0.55 }), M.roof(), [{ side: 'w', at: -3, w: 3.4 }]);
    table(w, 5.9, -3, 0.6, 3, 0x7a5c3e);
    for (let i = 0; i < 4; i++) w.addBox(9.2, 0.4 + i * 0.5, -3, 0.6, 0.06, 4.6, M.plank(), { collide: false });
    sign(g, ['CHIDI PROVISIONS', 'RECHARGE CARD · MINERALS · BREAD'], 4.8, 3.2, -3, 4.8, 0.9, -Math.PI / 2, { bg: '#f0c040', fg: '#1a1a1a' });
    // Quick-loan kiosk (west side, further down)
    building(w, -11, -17, -7, -12, 2.8, mat(0x8a3a3a, { rough: 0.9, edge: 0.55 }), M.roof(), [{ side: 'e', at: -14.5, w: 2.6 }]);
    table(w, -7.9, -14.5, 0.6, 2.2);
    sign(g, ['QUICK CASH LOANS', 'NO COLLATERAL WAHALA'], -6.8, 3.1, -14.5, 4, 0.8, Math.PI / 2, { bg: '#c4231a', fg: '#fff' });
    // Tunde's office (east side)
    const cream = mat(0xe8dcc0, { rough: 0.95, edge: 0.55 });
    building(w, 5, -27, 13, -18, 3.2, cream, M.roof(), [{ side: 'w', at: -22.5, w: 1.8 }], { floor: mat(0x8a7a6a, { rough: 1 }) });
    table(w, 9, -22.5, 1.0, 2.2, 0x4a3523);
    w.addBox(8.9, 0.78, -22.1, 0.35, 0.02, 0.45, mat(0xf4f4f0), { collide: false }); // the laminated card
    w.addBox(10.6, 0, -22.5, 0.5, 0.9, 0.5, M.woodDark(), { collide: false }); // chair
    frames(g, 6, 12, 1.7, -26.8, 0);
    sign(g, ['TUNDE TRAVELS & JOBS', 'WORK ABROAD · VISA FREE · FLIGHT FREE'], 4.8, 3.6, -22.5, 6, 1.1, -Math.PI / 2, { bg: '#1d3b6e', fg: '#ffd23a' });
    sign(g, ['DUBAI · POLAND · KAZAKHSTAN', 'SERIOUS PEOPLE ONLY'], 12.84, 1.9, -22.5, 3.2, 0.8, -Math.PI / 2, { bg: '#f4f4f0', fg: '#1d3b6e' });
    pointLight(S, 9, 2.9, -22.5, 0xfff0d0, 5, 12);
    // Background buildings and street life
    const cols = [0xd8b080, 0xc8d0b8, 0xb8c8d8, 0xe0c0a0, 0xc0a8c8];
    [[-16, -6, 4, 6], [-16, -24, 5, 8], [-16, -38, 5, 8], [17, -8, 4, 6], [18, -36, 4, 8], [-16, 8, 4, 2], [16, 6, 5, 6]].forEach(([x, z, hw, hd], k) => {
      w.addBox(x, 0, z, hw * 2, 4 + (k % 3), hd * 2, mat(cols[k % cols.length], { rough: 0.95, edge: 0.55 }), { material: 'concrete' });
    });
    w.addBox(-8, 0, -26, 1.6, 1, 4, M.crate(), { material: 'wood' }); // market stall
    w.addBox(-8, 2.2, -26, 2.2, 0.08, 4.6, mat(0x2a6e8c), { collide: false });
    for (let i = 0; i < 3; i++) barrel(w, 5.6 + i * 0.8, -9.5, i === 1);
    car(g, 3.0, -30, 0xf0c020, Math.PI); // danfo-yellow car
    // Walls so you stay in the street
    wall(w, -21, 10, 21, 10, 3, 0.4, M.concreteDark());
    wall(w, -21, -48, 21, -48, 3, 0.4, M.concreteDark());
    wall(w, -21, -48, -21, 10, 3, 0.4, M.concreteDark());
    wall(w, 21, -48, 21, 10, 3, 0.4, M.concreteDark());
    // People
    this.chidi = npc(g, 4.2, -3, LOOKS.chidi, Math.PI / 2);
    this.tunde = npc(g, 10.6, -22.5, LOOKS.tunde, Math.PI / 2);
    this.lender = npc(g, -8.6, -14.5, LOOKS.lender, -Math.PI / 2);
    this.buyer = npc(g, -0.6, 6.2, LOOKS.buyer, Math.PI);
    this.buyer.model.visible = false;
    npc(g, -5.8, -24, LOOKS.local[0], -Math.PI / 2);
    npc(g, 2.6, -12, LOOKS.local[1], Math.PI / 2, { look: true });
    npc(g, -3, -34, LOOKS.local[2], 0);
    this.mama = npc(g, -1.6, -39, LOOKS.mama, Math.PI);
    this.ada = npc(g, 0.2, -39.6, LOOKS.ada, Math.PI);
    this.taxi = car(g, 2.2, -42, 0xf0c020, 0);
    sign(g, ['TAXI'], 2.2, 1.75, -43.3, 0.6, 0.25, Math.PI, { bg: '#111', fg: '#ffd23a', w: 128, h: 48 });
  },
  beats: [
    { spots: [
      { pos: V(-2.6, 3.4), label: 'OKADA' },
      { pos: V(4.2, -3), label: 'UNCLE CHIDI' },
      { pos: V(-9.6, -0.8), label: 'PHONE' },
    ] },
    { at: V(8.4, -22.5), who: 'Mr. Tunde', goal: 'Go to the agent\'s office', sub: 'Tunde Travels & Jobs, down the street' },
    { spots: [
      { pos: V(-1.6, 5.2), label: 'SELL THE OKADA' },
      { pos: V(-7.4, -14.5), label: 'QUICK CASH LOANS' },
      { pos: V(8.4, -22.5), label: 'MR. TUNDE' },
    ] },
    { at: V(8.4, -22.5), who: 'Mr. Tunde', goal: 'Collect your papers', sub: 'Two weeks later. Mr. Tunde has your envelope', lead: 'Two weeks later.' },
  ],
  exit: { pos: V(2.2, -40), label: 'TAXI', goal: 'Say goodbye and take the taxi to the airport' },
  onChoice(g, beat, ci) {
    if (beat === 1 && ci >= 0) this.buyer.model.visible = true; // a neighbour has been eyeing the okada
    if (beat === 2 && ci === 0) { this.buyer.walk = V(-0.6, 9); this.buyer.gone = true; g.popup('The okada is gone', null, 'warn'); }
  },
};

// ------------------------------------------------------------------ 2 · Moscow: The Arrival
const moscow = {
  env: {
    sky: 0x1a2236, fog: 0x1a2236, fogNear: 20, fogFar: 120,
    skyLight: 0x8a9ac0, groundLight: 0x2a2a30, hemi: 0.9,
    sunColor: 0xb8c8ff, sun: 0.7, sunDir: [-0.3, 1, 0.4], ground: 0xd6dde4, snow: true,
    skyTop: 0x060a16, stars: true, clouds: 14, cloudColor: 0x3a4460, cloudOpacity: 0.8, cloudWind: [2, -1], flashBoost: 0,
  },
  snowWind: 0.6,
  spawn: V(0, -3),
  spawnYaw: 0,
  nav: [-22, 100, -42, 8],
  build(g) {
    const w = g.world, S = g.scene;
    const tile = mat(0xc8ccd0, { rough: 0.6 }), panel = mat(0x9aa4ae, { rough: 0.7, edge: 0.55 });
    // Arrivals hall
    building(w, -14, -26, 14, 0, 6, panel, M.roof(), [{ side: 'n', at: 0, w: 4 }], { floor: tile, lintel: 3 });
    for (let x = -10; x <= 10; x += 5) pointLight(S, x, 5.4, -13, 0xe8f0ff, 4, 16);
    w.addBox(-8, 0, -10, 3, 0.7, 8, M.metal(), { material: 'metal' }); // baggage belt
    for (const x of [6, 9]) for (const z of [-6, -12]) w.addBox(x, 0, z, 2.4, 0.45, 0.6, mat(0x2a3550), { material: 'metal' });
    const hall = [-14, -26, 14, 0];
    hang(w, hall, 'w', 'contract', -13, 2.6, 2.8, { tilt: 0 }); hang(w, hall, 'e', 'motherland', -10, 2.6, 2.8, { tilt: 0 }); hang(w, hall, 'e', 'armour', -16, 2.6, 2.8, { tilt: 0 });
    sign(g, ['ARRIVALS · ПРИЛЁТ'], 0, 4.4, -25.8, 6, 1, 0, { bg: '#0d3a7a', fg: '#fff' });
    sign(g, ['МОСКВА · SHEREMETYEVO'], 0, 4.4, -0.2, 6, 0.8, Math.PI, { bg: '#0d3a7a', fg: '#fff' });
    sign(g, ['EXIT · ВЫХОД', '→'], 4, 3.4, -25.8, 2, 0.7, 0, { bg: '#1a8a3a', fg: '#fff', w: 256, h: 96 });
    // Outside: snowy kerb and the van
    w.addBox(0, 0, -34, 30, 0.02, 12, M.asphalt(), { collide: false });
    this.van = makeTruck(0x4a4f58, true);
    this.van.position.set(3, 0, -34);
    this.van.rotation.y = Math.PI / 2;
    this.van.scale.setScalar(0.8);
    S.add(this.van);
    w.addCollider(-0.5, 0, -35.3, 6.5, 2.4, -32.7, { material: 'metal' });
    lamp(w, -6, -30); lamp(w, 10, -30);
    wall(w, -16, -41, 16, -41, 3, 0.4, M.concreteDark());
    wall(w, -16, -41, -16, 1, 3, 0.4, M.concreteDark());
    wall(w, 16, -41, 16, 1, 3, 0.4, M.concreteDark());
    wall(w, -16, 1, 16, 1, 3, 0.4, M.concreteDark());
    // The man with the card
    this.man = npc(g, 0, -18, LOOKS.driver, Math.PI);
    this.card = sign(g, ['EMIKA'], 0, 1.35, -18.45, 0.6, 0.3, Math.PI, { bg: '#fff', fg: '#111', w: 160, h: 80 });
    this.card.rotation.y = 0;
    this.card.position.z = -17.58;
    for (const [x, z, k] of [[-5, -4, 0], [7, -18, 1], [-9, -20, 2]]) npc(g, x, z, LOOKS.local[k], Math.PI * (k - 1) / 2, { look: false });

    // The dormitory (far away; you are driven there)
    building(w, 38, -12, 54, 0, 2.8, mat(0x8a8a80, { rough: 0.95, edge: 0.55 }), M.roof(), [{ side: 's', at: 46.5, w: 1.6 }], { floor: mat(0x5a5048, { rough: 1 }) });
    for (let i = 0; i < 6; i++) w.addBox(39.6 + (i % 3) * 2.2, 0, -10.6 + Math.floor(i / 3) * 0, 1.2, 0.25, 2, M.mattress(), { collide: false });
    for (let i = 0; i < 6; i++) w.addBox(39.6 + i * 2.4, 0, -3.2, 1.2, 0.25, 2, M.mattress(), { collide: false });
    pointLight(S, 46, 2.5, -6, 0xffe0a0, 3.5, 12);
    const dorm = [38, -12, 54, 0];
    hang(w, dorm, 'n', 'contract', 47.2, 1.6, 1.5); hang(w, dorm, 'n', 'you', 49, 1.55, 1.5); hang(w, dorm, 'w', 'dawn', -6, 1.7, 1.4); hang(w, dorm, 'e', 'factory', -7, 1.6, 1.5); hang(w, dorm, 's', 'hush', 51, 1.6, 1.4);
    LOOKS.dorm.forEach((l, i) => npc(g, 40 + i * 2.6, i % 2 ? -10.4 : -3.4, l, i % 2 ? 0 : Math.PI, { sit: true }));
    this.fleece = npc(g, 50, -7, LOOKS.fleece, Math.PI / 2);
    // The government office
    building(w, 78, -12, 92, 0, 3.2, mat(0xd8d0b8, { rough: 0.95, edge: 0.55 }), M.roof(), [{ side: 's', at: 85.5, w: 1.6 }], { floor: mat(0x6a4a3a, { rough: 0.8 }) });
    table(w, 85, -6, 2.4, 1.1, 0x4a3523);
    for (let i = 0; i < 6; i++) w.addBox(85 + (i % 3) * 0.05, 0.78 + i * 0.03, -6, 0.3, 0.025, 0.42, mat(0xf4f4f0), { collide: false });
    sign(g, ['КОНТРАКТ', 'Министерство обороны'], 85, 0.82, -5.6, 0.6, 0.3, 0, { bg: '#f4f4f0', fg: '#222', w: 256, h: 128 }).rotation.x = -Math.PI / 2;
    sign(g, ['★'], 85, 2.2, -11.8, 1.1, 1.4, 0, { bg: '#6a4a2a', fg: '#e8c860', w: 128, h: 160, border: '#c8a040' });
    sign(g, ['ПУНКТ ОТБОРА', 'НА КОНТРАКТ'], 88.6, 2.2, -11.8, 2.2, 0.7, 0, { bg: '#1d3b6e', fg: '#fff' });
    const office = [78, -12, 92, 0];
    hang(w, office, 'n', 'motherland', 81.6, 1.8, 1.7, { tilt: 0 }); hang(w, office, 'w', 'order', -6, 1.9, 1.5, { tilt: 0 }); hang(w, office, 'e', 'dawn', -6, 1.9, 1.5, { tilt: 0 }); hang(w, office, 's', 'contract', 82, 1.7, 1.5, { tilt: 0 });
    pointLight(S, 85, 2.9, -6, 0xfff0d0, 4.5, 12);
    this.official = npc(g, 85, -7.4, LOOKS.official, Math.PI);
    npc(g, 80, -2, LOOKS.instructor, -Math.PI / 2);
  },
  beats: [
    { at: V(0, -16.8), who: 'The man with your name', goal: 'Find your driver', sub: 'Someone is meant to meet you in arrivals' },
    {
      via: { pos: V(1.5, -31.6), label: 'VAN', goal: 'Get in the van', sub: 'He is waiting outside. It is minus nine.' },
      teleport: { pos: V(46.5, -1.2), yaw: 0, say: 'A building at the edge of the city. Three days later.' },
      at: V(48.8, -7), who: 'The man in the fleece', goal: 'Find out about the job', sub: 'The man in the fleece runs this place',
    },
    {
      via: { pos: V(46.5, -0.6), label: 'DOOR', goal: 'Go with them to the office', sub: 'They are taking everyone to "sign the papers"' },
      teleport: { pos: V(85.5, -1.2), yaw: 0, say: 'A government office. A portrait on the wall.' },
      at: V(85, -5), who: 'The contract', verb: 'Look at', goal: 'Sign the papers', sub: 'Forty pages, all in Russian',
    },
  ],
  onChoice(g, beat) {
    if (beat === 0) { this.man.walk = V(0, -27); this.card.visible = false; g.popup('Your passport is gone', null, 'warn'); }
  },
};

// ------------------------------------------------------------------ 3 · The Front
const front = {
  env: {
    sky: 0xaeb6bd, fog: 0xaeb6bd, fogNear: 30, fogFar: 170,
    skyLight: 0xe4ecf4, groundLight: 0x6a6e72, hemi: 1.1,
    sunColor: 0xfff2e0, sun: 1.1, sunDir: [0.5, 0.75, 0.35], ground: 0xc9cfd4, snow: true,
    clouds: 20, cloudColor: 0x9aa2aa, cloudOpacity: 0.9, cloudWind: [2.5, 0.5], flashes: true, flashBoost: 0.2,
  },
  snowWind: 0.5,
  spawn: V(0, 2),
  spawnYaw: 0,
  nav: [-24, 84, -40, 12],
  build(g) {
    const w = g.world, S = g.scene;
    // Training ground: a firing line, targets and a line of recruits.
    for (let x = -12; x <= 12; x += 4) {
      w.addBox(x, 0, -30, 0.1, 1.6, 0.1, M.woodDark(), { collide: false });
      w.addBox(x, 1.1, -30, 0.8, 0.9, 0.05, mat(0xe8e0c8, { edge: 0.55 }), { collide: false });
      w.addBox(x, 1.4, -29.97, 0.3, 0.3, 0.03, mat(0x1a1a1a), { collide: false });
    }
    w.addBox(0, 0, -14, 28, 0.35, 0.8, M.sandbag(), { material: 'sand' });
    LOOKS.recruits.forEach((l, i) => npc(g, -10 + i * 4.6, -12.6, l, 0, { gun: 'ak74', look: false }));
    this.instructor = npc(g, 0, -9, LOOKS.instructor, Math.PI);
    sign(g, ['ПОЛИГОН'], -14, 2.6, -8, 2.4, 0.7, Math.PI / 4, { bg: '#4b5340', fg: '#fff' });
    w.addBox(-14, 0, -8, 0.12, 2.3, 0.12, M.woodDark(), { collide: false });
    // Sergeant's tent with the phone
    const canvas = mat(0x5a6448, { rough: 1, edge: 0.55 });
    building(w, 10, -6, 17, 1, 2.6, canvas, canvas, [{ side: 'w', at: -2.5, w: 2 }]);
    crate(w, 15.4, -2.5, 0.9);
    const tent = [10, -6, 17, 1];
    hang(w, tent, 'e', 'dawn', -2.5, 1.65, 1.2); hang(w, tent, 'n', 'fist', 12.6, 1.5, 1.3); hang(w, tent, 's', 'sky', 13.4, 1.5, 1.3);
    phoneProp(g, 15.4, 0.9, -2.5);
    this.sergeant = npc(g, 15.6, -4.6, LOOKS.sergeant, Math.PI / 2);
    pointLight(S, 13.5, 2.3, -2.5, 0xffd890, 3, 9);
    // Trucks to the staging camp
    const tr = makeTruck(0x4e5a3a, true);
    tr.position.set(-14, 0, -2); tr.rotation.y = 0;
    S.add(tr);
    w.addCollider(-15.3, 0, -6, -12.7, 2.8, 2, { material: 'metal' });
    for (const [x, z] of [[-20, 6], [20, 8], [-22, -20], [22, -22], [-18, -34], [18, -36]]) tree(w, x, z, 1.2);
    wall(w, -24, 10, 24, 10, 2.5, 0.3, M.woodDark());
    wall(w, -24, -38, 24, -38, 2.5, 0.3, M.woodDark());
    wall(w, -24, -38, -24, 10, 2.5, 0.3, M.woodDark());
    wall(w, 24, -38, 24, 10, 2.5, 0.3, M.woodDark());

    // Staging camp "Rassvet": containers in the snow, the wire, and three brothers.
    const C = container.colors;
    container(w, 56, -4, true, C[0]);
    container(w, 64, -4, true, C[1]);
    container(w, 56, -12, true, C[2] || C[0]);
    container(w, 72, -12, true, C[1]);
    bunk(w, 52, -8, true);
    const wire = mat(0x555a5e, { metal: 0.6 });
    for (let x = 46; x <= 82; x += 3) w.addBox(x, 0, -24, 0.1, 2.6, 0.1, M.woodDark(), { collide: false });
    w.addBox(64, 1.2, -24, 36, 0.04, 0.04, wire, { collide: false });
    w.addBox(64, 2.2, -24, 36, 0.04, 0.04, wire, { collide: false });
    w.addCollider(46, 0, -24.2, 82, 2.8, -23.8, { material: 'metal' });
    sign(g, ['РАССВЕТ'], 64, 3.2, -23.8, 2.6, 0.7, 0, { bg: '#4b5340', fg: '#fff' });
    wall(w, 46, 6, 82, 6, 2.5, 0.3, M.concreteDark());
    wall(w, 46, -24, 46, 6, 2.5, 0.3, M.concreteDark());
    wall(w, 82, -24, 82, 6, 2.5, 0.3, M.concreteDark());
    for (const x of [50, 78]) pointLight(S, x, 3, -16, 0xffd890, 3, 14);
    this.kofi = npc(g, 68.4, -7.6, LOOKS.kofi, Math.PI);
    this.tendai = npc(g, 70, -7, LOOKS.tendai, Math.PI * 0.8);
    this.moussa = npc(g, 69, -9, LOOKS.moussa, Math.PI * 1.1);
  },
  beats: [
    { at: V(0, -7.6), who: 'The instructor', goal: 'Report to the instructor', sub: 'Day one of fourteen', lead: 'Training ground, somewhere in Russia. Fourteen days to learn a war.' },
    { at: V(14, -2.5), who: 'The phone', verb: 'Pick up', goal: 'Call home', sub: 'The sergeant\'s tent. Three minutes, on speaker.' },
    {
      via: { pos: V(-11.8, -2), label: 'TRUCK', goal: 'Get on the truck', sub: 'Training is over. You are going west.' },
      teleport: { pos: V(62, 2), yaw: 0, say: 'Staging camp "Rassvet", occupied Ukraine. You ship out at dawn.' },
      spots: [
        { pos: V(52, -8), label: 'YOUR BUNK' },
        { pos: V(64, -22.6), label: 'THE WIRE' },
        { pos: V(68.8, -6.6), label: 'KOFI, TENDAI, MOUSSA' },
      ],
    },
  ],
  onChoice(g, beat, ci) {
    if (beat === 2) {
      // Whatever you chose, the brothers come together.
      if (ci !== 2) { this.kofi.walk = V(62, -1); this.kofi.speed = 2.4; }
    }
  },
};

export const FLASHBACK_STAGES = {
  camp: makeStage('camp', lagos),
  convoy: makeStage('convoy', moscow),
  border: makeStage('border', front),
};
