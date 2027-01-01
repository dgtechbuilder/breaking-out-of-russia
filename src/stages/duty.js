// Stage 1 — Frontline Duty: the days before the breakout. Every four in-game hours the
// handlers march the foreign conscripts up the road to the trenches to shoot down
// Ukrainian FPV drones. Fall behind the column and the guards at the back shoot you in
// the leg: a lasting limp (slower, then no sprint or roll), never an execution. Survive
// three shifts and that night you run (Stage 2, Camp Lockdown).
import * as THREE from 'three';
import { M, wall, sandbags, barrel, tree, wreckCar, crater, tankTrap, jersey, hesco, container, shed, fireBarrel, waveFlag, lamp } from './common.js';
import { tallCover } from './barriers.js';
import { wireFence, valleys } from './edges.js';
import { mat, makeFlag, makeHumanoid, animateHumanoid, setHeldGun, PALETTE } from '../core/models.js';
import { Weapon } from '../game/weapons.js';
import { AttackDrone } from '../game/entities.js';
import { audio } from '../core/audio.js';
import { rand, pick, chance, dist2D, clamp, fmtTime } from '../core/util.js';

const V = (x, z, y = 0) => new THREE.Vector3(x, y, z);

// Road from the camp gate (z = GATE_Z) north to the trench (z = TRENCH_Z).
const GATE_Z = 3;
const TRENCH_Z = -146; // where the sergeant halts, just behind the firing line
// The column moves at the players' own running speed (see columnPace), a touch under so a straggler can close up.
const MATCH = 0.95, MATCH_LAME = 0.87; // two leg wounds: no sprint to catch up with, so leave more room
const START_PACE = 3, RAMP_T = 4; // it steps off at a walk and is up to speed after this many seconds
const SLOT0 = 2.6, SLOT_GAP = 2.0; // conscripts' places behind the sergeant
const KEEP_UP = 16; // metres behind the sergeant before the guards start shouting
const SHOOT_LAG = 23; // metres behind: they shoot almost at once
const WARN_TIME = 3; // seconds of dawdling tolerated in the shouting zone
const FLEE_AHEAD = 8, FLEE_SIDE = 12; // march back: metres past the sergeant, or off the middle of the road, that count as running away
const FLEE_TIME = 1.4; // seconds between "Stoi!" and the first shot; halved once you are well clear
const MAX_WOUNDS = 3; // the next shot after this drops you (revivable), it does not kill
const TRENCH_BOX = { x0: -24, x1: 24, z0: -158, z1: -136 };
// Everything inside is flat ground; past the fence that runs round it, the valleys start.
const EDGE = 38, NORTH = -333, FLAT = { x0: -39.5, x1: 39.5, z0: -334.5, z1: 42 };
const CAMP_BOX = { x0: -26, x1: 26, z0: -5, z1: 40 };

// One shift every four hours. Each one sends more drones.
const SHIFTS = [
  { hour: 6, fpv: 5, recon: 0, gap: 6.0, mortars: 0 },
  { hour: 10, fpv: 7, recon: 1, gap: 4.6, mortars: 2 },
  { hour: 14, fpv: 9, recon: 1, gap: 3.6, mortars: 3 },
];

const SHOUTS_SLOW = ['"Bystreye! Faster!"', '"Davai, davai — move!"', '"Keep up, foreigner!"', '"Walk, or we make you crawl!"'];
const SHOUTS_FLEE = ['"Stoi! Stoi, or we shoot!"', '"Deserter! Stop!"', '"Back in line, or you die here!"'];
const SHOUTS_POST = ['"Back to your post!"', '"Where do you think you are going?"', '"Stay inside the wire!"'];
const TRENCH_SLOTS = [-6, -2, 2, 6];

export const duty = {
  id: 'duty',
  name: 'Frontline Duty',
  subtitle: 'Staging Camp "Rassvet" · Occupied Ukraine · 05:50',
  intro: [
    'Two weeks of "training" and a uniform that does not fit. The handlers call you volunteers. Nobody here volunteered.',
    'Every four hours a whistle blows and the foreigners are marched up the road to the trenches to shoot down drones, so the Russian units behind them do not have to.',
    'Walk with the column. Fall behind and the guards at the back shoot you in the leg. A limping man can still hold a rifle, they say.',
    'Survive three shifts. Learn the road. Tonight, when the guards are drunk, you run.',
  ],
  env: {
    sky: 0x9aa3ab, fog: 0x9aa3ab, fogNear: 35, fogFar: 240,
    skyLight: 0xd8e0e8, groundLight: 0x5e6266, hemi: 1.05,
    sunColor: 0xffecd6, sun: 1.1, sunDir: [-0.4, 0.7, 0.45], ground: 0xc4cad0, snow: true,
    skyTop: 0x6c7886, clouds: 30, cloudColor: 0xd2d8de, cloudOpacity: 0.92, cloudWind: [2.5, -1.2], flashBoost: 0.22,
  },
  mapColor: 'rgba(160,166,172,0.85)',
  spawnYaw: 0,
  allyWeapon: 'ak74',
  snowWind: 0.8,

  loadout(p) {
    p.weapons = [new Weapon('ak74', { reserve: 120 }), null, null];
    p.cur = 0;
    p.molotovs = 0;
    p.flares = 0;
  },

  /** Rifles stay slung under guard: on the march and in camp. */
  weaponsDown(g) { return this.phase !== 'trench'; },
  // No checkpoints here yet: the shift clock, the column and leg wounds aren't saved, so a retry restarts the day.
  canSave() { return false; },

  label() {
    const m = Math.floor(this.clock) % 1440;
    const hh = String(Math.floor(m / 60)).padStart(2, '0'), mm = String(m % 60).padStart(2, '0');
    return `${hh}:${mm} · SHIFT ${Math.min(this.shift + 1, SHIFTS.length)}/${SHIFTS.length}`;
  },

  build(g) {
    const w = g.world;
    const S = g.scene;
    this.phase = 'formation';
    this.shift = 0;
    this.clock = 5 * 60 + 50;
    this.handlers = [];
    this.marks = new Map(); // per-player pace state
    this.downedTotal = 0;
    this.woundsGiven = 0;
    this.pace = 5.3;

    // ---------- Ground, road, bounds ----------
    w.addBox(0, -0.02, -80, 9, 0.04, 175, mat(0x6e6658, { rough: 1 }), { collide: false }); // frozen mud track
    for (let z = -2; z > -150; z -= 7) w.addBox(rand(-1.5, 1.5), 0, z, 0.5, 0.02, 2.4, mat(0x4e463c, { rough: 1 }), { collide: false }); // ruts
    g.mapFeatures.push({ x: 0, z: -80, w: 9, d: 175, color: 'rgba(80,74,64,0.95)' });
    w.addCollider(-42, 0, -335, -40, 6, 45);
    w.addCollider(40, 0, -335, 42, 6, 45);
    w.addCollider(-42, 0, 43, 42, 6, 45);
    w.addCollider(-42, 0, -337, 42, 6, -335);
    // What you actually meet: a wire fence past the trees, tied into the camp walls, with valleys behind it.
    wireFence(g, -EDGE, 2, -EDGE, NORTH, 1);
    wireFence(g, EDGE, 2, EDGE, NORTH, -1);
    wireFence(g, -EDGE, NORTH, EDGE, NORTH, 1);
    wireFence(g, -EDGE, 2, -26, 2, -1);
    wireFence(g, 26, 2, EDGE, 2, -1);
    valleys(g, FLAT);

    // ---------- Camp yard (south) ----------
    const fenceM = M.concreteDark();
    wall(w, -26, 40, 26, 40, 2.8, 0.4, fenceM);
    wall(w, -26, 0, -26, 40, 2.8, 0.4, fenceM);
    wall(w, 26, 0, 26, 40, 2.8, 0.4, fenceM);
    wall(w, -26, 0, 26, 0, 2.8, 0.4, fenceM, { gaps: [{ at: 0, w: 8 }] });
    g.mapFeatures.push({ x: 0, z: 20, w: 52, d: 40, color: 'rgba(110,110,104,0.6)' });
    const CC = container.colors;
    // Container barracks
    container(w, -18, 34, true, CC[0]); container(w, -18, 30, true, CC[1]); container(w, -18, 26, true, CC[4]);
    container(w, 18, 34, true, CC[3]); container(w, 18, 30, true, CC[2]);
    shed(w, 12, 12, 20, 20, 'w');
    for (const [x, z] of [[-6, 36], [6, 36], [-22, 14], [22, 8]]) barrel(w, x, z);
    fireBarrel(w, -8, 18);
    lamp(w, -4, 3, 5); lamp(w, 4, 3, 5);
    const flagR = makeFlag([0xffffff, 0x0039a6, 0xd52b1e]);
    flagR.position.set(10, 0, 4); S.add(flagR);
    waveFlag(w, flagR);
    this.bunkPos = V(-13.5, 30);
    g.addInteractable({
      pos: this.bunkPos, radius: 3.5, hold: 1.4, key: 'sleep',
      text: () => (this.shift >= SHIFTS.length ? '{key} Hold — lie down and wait for night' : '{key} Hold — sleep until the next shift'),
      enabled: () => this.phase === 'rest',
      action: () => this.endRest(g),
    });

    // ---------- Fields either side of the road ----------
    for (let z = 0; z > -140; z -= rand(5, 9)) {
      tree(w, -rand(20, 36), z, rand(1.1, 1.8));
      tree(w, rand(20, 36), z, rand(1.1, 1.8));
    }
    for (let i = 0; i < 12; i++) { const x = pick([-1, 1]) * rand(9, 30), z = rand(-10, -135); crater(w, x, z, rand(1.8, 3.2)); }
    wreckCar(w, -10, -40, 0.4); wreckCar(w, 11, -92, -1.2, 0x3a3530);
    jersey(w, -7.5, -60, 3, false); jersey(w, 7.5, -110, 3, false);
    hesco(w, 14, -30, 3); hesco(w, -15, -120, 3);
    // Tall enough to stand behind: in the yard, along both verges (the column needs the middle), behind the firing line.
    tallCover(w, [
      ['t', -9, 10], ['s', -12, 22], ['h', 9.5, 26],
      ['t', -7.5, -14, false], ['s', 7, -22], ['h', -7.5, -30], ['t', 7.5, -44, false], ['s', -7, -52], ['t', 7.5, -66, false], ['h', -8, -74],
      ['s', 7, -82], ['t', -7.5, -90, false], ['h', 7.5, -100], ['s', -7, -106], ['t', 7.5, -122, false], ['t', -7.5, -128, false],
      ['s', -4, -150], ['s', 4, -150], ['t', -10, -150], ['t', 10, -150.5], ['h', -18, -151], ['h', 18, -151],
    ]);
    this.smokeSrc = [V(-10, -40, 1.6), V(11, -92, 1.6)];

    // ---------- The trench line ----------
    sandbags(w, 0, -156, 46, true, 1.3);
    sandbags(w, -23.5, -148, 16, false, 1.3);
    sandbags(w, 23.5, -148, 16, false, 1.3);
    shed(w, -20, -146, -14, -140, 'e', M.woodDark(), 2.3); // dugout
    w.addBox(10, 0, -145, 2.2, 0.85, 1.1, M.ammoCrate(), { material: 'wood' });
    g.addInteractable({
      pos: V(10, -146.2), radius: 2.4, key: 'ammo',
      text: (p) => ((p._ammoT || 0) > g.time ? `Crate empty… ${Math.ceil(p._ammoT - g.time)}s` : '{key} Take ammunition'),
      action: (p) => {
        if ((p._ammoT || 0) > g.time) return;
        p._ammoT = g.time + 20;
        p.weapons[0]?.addAmmo(90);
        if (p.weapons[1]?.def.pellets) p.weapons[1].addAmmo(16);
        audio.play('pickup', null, 0.6);
        g.popup('Ammunition topped up', p, 'ammo');
      },
    });
    g.spawnPickup('weapon', V(13.2, -146.4), new Weapon('mp133'), { permanent: true }); // good against drones that get close
    g.worldMarkers.push({ pos: V(10, -145), cls: 'bench', label: 'AMMO', y: 1.8, hideWhen: () => this.phase !== 'trench' });
    g.mapFeatures.push({ x: 0, z: -156, w: 46, d: 1.4, color: 'rgba(154,138,98,0.95)' });

    // ---------- No-man's land ----------
    for (let i = 0; i < 22; i++) crater(w, rand(-34, 34), rand(-165, -320), rand(2, 4.5));
    for (let i = 0; i < 10; i++) tankTrap(w, rand(-30, 30), rand(-170, -300));
    for (let i = 0; i < 8; i++) tree(w, rand(-36, 36), rand(-200, -330), rand(0.9, 1.4), false);
    this.smokeSrc.push(V(-12, -230, 0.5), V(18, -270, 0.5), V(-25, -300, 0.5));

    // ---------- Handlers (scripted; they are not targets) ----------
    const look = (hat, top = 0x55604a, extra = {}) => ({ skin: pick(PALETTE.skinLight), top, pants: 0x3c4236, hat, vest: 0x2f3529, ...extra });
    this.sergeant = this.addHandler(g, look('cap', 0x4f5b45, { hatColor: 0x3b4a3a, vest: undefined }), 'makarov');
    this.guards = [this.addHandler(g, look('helmet'), 'ak74'), this.addHandler(g, look('ushanka', 0x4d5544, { hatColor: 0x5a4a35 }), 'ak74')];

    // ---------- Spawns & nav ----------
    g.spawnPoints = [V(-1.5, 26), V(1.5, 26), V(-3.5, 28), V(3.5, 28)];
    w.buildNav(-41, 41, -336, 44, 1);
    this.startFormation(g, 32);
  },

  addHandler(g, lk, gun) {
    const m = makeHumanoid({ ...lk, face: 'stern' });
    setHeldGun(m, gun);
    g.scene.add(m);
    const h = { model: m, pos: new THREE.Vector3(0, 0, GATE_Z), yaw: 0, move: 0, t: rand(0, 5), aim: 0, gun };
    this.handlers.push(h);
    return h;
  },

  afterSpawn(g) {
    for (const p of g.players) p.yaw = 0;
    for (const a of g.allies) a.column = (ally) => this.allySlot(g, ally);
  },

  // ------------------------------------------------------------------ phases
  startFormation(g, wait) {
    this.phase = 'formation';
    this.formT = wait;
    this.leaderS = 0;
    this.dir = -1;
    this.from = GATE_Z;
    this.to = TRENCH_Z;
    this.placeColumn(0);
    const sh = SHIFTS[this.shift];
    g.setObjective({ text: 'Fall in at the gate', sub: () => `Shift ${this.shift + 1} of ${SHIFTS.length} · the column leaves at ${String(sh.hour).padStart(2, '0')}:00`, pos: V(0, GATE_Z + 7), markerLabel: 'FALL IN' });
  },

  startMarch(g, out) {
    this.phase = out ? 'marchOut' : 'marchBack';
    this.dir = out ? -1 : 1;
    this.from = out ? GATE_Z : TRENCH_Z;
    this.to = out ? TRENCH_Z : GATE_Z;
    this.leaderS = 0;
    this.marchT = 0;
    this.halted = false;
    this.marks.clear();
    this.fleeing = new Map();
    for (const p of g.players) this.grace(g, p, out ? 2.5 : 4);
    audio.play('whistle', null, 0.6);
    g.popup(out ? '"Column — march!"' : '"Shift over. Back to camp — march!"', null, 'warn');
    g.setObjective({
      text: out ? 'March to the trenches' : 'March back to camp',
      sub: (game, p) => this.paceText(game, p),
      pos: V(0, this.to), markerLabel: out ? 'TRENCH' : 'CAMP',
    });
    // Later shifts: shelling near the road. Step aside — but keep the pace.
    const sh = SHIFTS[this.shift];
    this.mortarQueue = [];
    for (let i = 0; i < sh.mortars; i++) this.mortarQueue.push(rand(8, 36));
    this.mortarQueue.sort((a, b) => a - b);
  },

  startTrench(g) {
    this.phase = 'trench';
    const sh = SHIFTS[this.shift];
    this.wave = { left: sh.fpv, recon: sh.recon, spawnT: 5, live: 0, down: 0, hits: 0 };
    audio.play('whistle', null, 0.5);
    g.popup('Weapons free — drones inbound from every side', null, 'warn');
    g.setObjective({
      text: 'Shoot down the drones',
      sub: () => `Downed ${this.wave.down} · still coming ${this.wave.left + this.wave.recon + this.wave.live} · stay at your post`,
      pos: null,
    });
    for (const p of g.players) this.grace(g, p, 4);
    this.marks.clear();
  },

  endShift(g) {
    const wv = this.wave;
    this.phase = 'shiftEnd';
    this.endT = 5;
    g.truckHpText = '';
    g.popup(`Shift ${this.shift + 1} over · ${wv.down} drone${wv.down === 1 ? '' : 's'} downed${wv.hits ? ` · ${wv.hits} got through` : ''}`, null, 'good');
    g.setObjective({ text: 'Hold the line', sub: 'The relief column is coming up the road', pos: null });
  },

  startRest(g) {
    this.phase = 'rest';
    this.shift++;
    this.restT = 45;
    this.marks.clear();
    const last = this.shift >= SHIFTS.length;
    g.setObjective({
      text: last ? 'Survive until night' : 'Rest in the barracks',
      sub: last ? 'Lie down in the barracks. Tonight, while the guards drink, you run.' : 'Sleep in the barracks until the next shift — or wait for the whistle',
      pos: this.bunkPos, markerLabel: 'BARRACKS',
    });
    if (last) g.popup('Three shifts. Every one of you still breathing.', null, 'good');
  },

  endRest(g) {
    if (this.phase !== 'rest') return;
    if (this.shift >= SHIFTS.length) {
      this.phase = 'done';
      const hurt = g.players.filter((p) => p.legWounds > 0);
      const tail = hurt.length
        ? ` ${hurt.map((p) => p.name).join(' and ')} will run on ${hurt.length > 1 ? 'bad legs' : 'a bad leg'}.`
        : ' Nobody limps. That will matter tonight.';
      g.complete(`Night comes down over Rassvet. The guards open a second bottle. Through the container wall you hear the armory door bang open and nobody close it.${tail}`);
      return;
    }
    const sh = SHIFTS[this.shift];
    this.clock = sh.hour * 60 - 8;
    g.popup('Four hours later…', null, 'objective');
    for (const p of g.players) if (p.legWounds) g.popup('Your leg has stiffened. It has not healed.', p, 'warn');
    this.startFormation(g, 22);
  },

  // ------------------------------------------------------------------ column
  /** Sergeant position along the road after s metres. */
  roadZ(s) { return this.from + this.dir * s; },

  placeColumn(s) {
    const z = this.roadZ(s);
    const back = -this.dir; // +z when marching north
    const n = 4;
    const tailZ = z + back * (SLOT0 + (n - 1) * SLOT_GAP + 2.2);
    this.sergeant.target = V(0, z);
    this.guards[0].target = V(-1.5, tailZ);
    this.guards[1].target = V(1.5, tailZ + back * 0.8);
  },

  allySlot(g, a) {
    const i = g.squad.indexOf(a);
    if (this.phase === 'rest') return null; // free time: follow the players
    if (this.phase === 'trench' || this.phase === 'shiftEnd') {
      const slot = { x: TRENCH_SLOTS[i % 4], z: -153.5, yaw: 0, pitch: 0.25 };
      if (a._droneAim) { slot.yaw = a._droneAim.yaw; slot.pitch = a._droneAim.pitch; }
      return slot;
    }
    const z = this.roadZ(this.leaderS) - this.dir * (SLOT0 + i * SLOT_GAP);
    return { x: i % 2 ? 0.9 : -0.9, z, yaw: this.dir < 0 ? 0 : Math.PI, pace: this.phase === 'formation' ? 0 : this.pace };
  },

  /** As fast as the slowest player on their feet can run. */
  columnPace(alive) {
    let v = Infinity;
    for (const p of alive) v = Math.min(v, p.runSpeed * (p.legWounds >= 2 ? MATCH_LAME : MATCH));
    return v < Infinity ? v : this.pace;
  },

  /** Metres the player is behind the sergeant along the road (negative = ahead). */
  lag(p) { return this.leaderS - (p.pos.z - this.from) * this.dir; },

  paceText(g, p) {
    if (p.dead || p.downed) return 'Your brothers are getting you up';
    if (this.halted) return '"Stoi!" The column has stopped for a wounded man';
    const lag = this.lag(p);
    if (lag > KEEP_UP) return `TOO SLOW — ${Math.round(lag)} m behind the sergeant. Close up!`;
    if (this.phase === 'marchBack' && (this.fleeing?.get(p)?.last || 0) > 0) return 'GET BACK IN LINE — they will shoot you';
    if (lag < -4) return 'Ahead of the sergeant — get back in line';
    return `Keep pace with the column · ${Math.max(0, Math.round(lag))} m behind the sergeant`;
  },

  grace(g, p, t) { p._dutyGrace = g.time + t; },

  // ------------------------------------------------------------------ punishment
  nearestGuard(p) {
    let best = this.guards[0], bd = Infinity;
    for (const h of [...this.guards, this.sergeant]) {
      const d = dist2D(h.pos, p.pos);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  },

  /**
   * Running for it on the way back: past the sergeant or off across the field. They shout once, then every
   * officer fires: the first hit is your leg, the next puts you down. Turning back stops the shooting.
   * Returns true while the player is out of bounds.
   */
  runaway(g, p, dt) {
    const m = this.fleeing.get(p) || { t: 0, cool: 0, hits: 0, last: 0, shouted: false };
    this.fleeing.set(p, m);
    m.cool -= dt;
    const nearCamp = this.leaderS > Math.abs(this.to - this.from) - 12;
    const over = nearCamp ? 0 : Math.max(-this.lag(p) - FLEE_AHEAD, Math.abs(p.pos.x) - FLEE_SIDE);
    const back = m.last - over > dt; // closing on the column by more than 1 m/s
    m.last = over;
    if (over <= 0 || (p._dutyGrace || 0) > g.time) { m.t = Math.max(0, m.t - dt); if (m.t === 0) m.shouted = false; return over > 0; }
    if (!m.shouted) {
      m.shouted = true;
      g.popup(pick(SHOUTS_FLEE), p, 'warn');
      audio.play('whistle', null, 0.4);
    }
    if (back) return true;
    m.t += dt * (over > 10 ? 2 : 1);
    if (m.t < FLEE_TIME || m.cool > 0) return true;
    m.cool = 1.3;
    m.hits++;
    for (const h of this.handlers) {
      h.aim = 1.4;
      h.yaw = Math.atan2(-(p.pos.x - h.pos.x), -(p.pos.z - h.pos.z));
      const from = h.pos.clone(); from.y += 1.35;
      const to = p.pos.clone().add(V(rand(-1.2, 1.2), rand(-1.2, 1.2), rand(0.1, 1.5)));
      const way = to.clone().sub(from), wall = g.world.raycast(from, way.clone().normalize(), way.length(), true);
      if (wall) to.copy(wall.point);
      g.fx.tracer(from, to, 0xffd27a);
      g.fx.flash(from, 0xffb060, 2.5, 8, 0.05);
      audio.play(h.gun === 'makarov' ? 'makarov' : 'ak', h.pos, 0.8);
    }
    if (!this.shootLeg(g, p, 'You ran from the column', m.hits > 1)) m.hits--;
    return true;
  },

  /** True when nothing solid stands between this guard and the player's leg. */
  hasShot(g, h, p) { return g.world.clear(V(h.pos.x, h.pos.z, 1.35), V(p.pos.x, p.pos.z, p.pos.y + 0.45)); },

  /** A barrier saves your leg, but the nearest guard then walks round it until he has a clear shot. */
  hunt(g, p) {
    const h = this.nearestGuard(p), from = V(h.pos.x, h.pos.z, 1.35), dir = V(p.pos.x, p.pos.z, p.pos.y + 0.45).sub(from), len = dir.length();
    const hit = g.world.raycast(from, dir.normalize(), len);
    if (hit) { g.fx.tracer(from, hit.point, 0xffd27a); g.impactFX(hit.point, hit.normal, hit.collider); }
    audio.play(h.gun === 'makarov' ? 'makarov' : 'ak', h.pos, 0.9);
    h.aim = 1.2;
    h.yaw = Math.atan2(-dir.x, -dir.z);
    h.hunt = { p, t: 12 };
    g.popup('The barrier stopped it. A guard is coming round', p, 'warn');
  },

  shootLeg(g, p, why, drop = false) {
    let h = this.nearestGuard(p);
    if (!this.hasShot(g, h, p)) h = this.handlers.find((o) => this.hasShot(g, o, p));
    if (!h) { this.hunt(g, p); return false; }
    this.handlers.forEach((o) => { if (o.hunt?.p === p) o.hunt = null; });
    const from = h.pos.clone(); from.y += 1.35;
    const leg = p.pos.clone(); leg.y += 0.45;
    const dir = leg.clone().sub(from).normalize();
    h.yaw = Math.atan2(-(p.pos.x - h.pos.x), -(p.pos.z - h.pos.z));
    h.aim = 1.2;
    g.fx.tracer(from.clone().addScaledVector(dir, 0.8), leg, 0xffd27a);
    g.fx.flash(from, 0xffb060, 2.5, 8, 0.05);
    g.fx.blood(leg, dir);
    audio.play(h.gun === 'makarov' ? 'makarov' : 'ak', h.pos, 0.9);
    this.woundsGiven++;
    if (drop || p.legWounds >= MAX_WOUNDS) {
      // One more is too many to stand on. You go down; you do not die here.
      g.feed(`Guard ✕ ${p.name}${drop ? '' : ' (leg)'}`, '#ff5a3a');
      g.damageActor(p, 999, null, { dir, explosive: true });
      g.popup(drop ? `${p.name} was shot running away` : `${p.name} can't stand — "Pick him up and keep walking!"`, null, 'warn');
      return true;
    }
    p.legWounds++;
    p.hp = Math.max(10, p.hp - 18 * g.diff.playerDmg);
    p.regenT = 4.5; p.hurtT = 0.4;
    p.shake = Math.max(p.shake, 0.6);
    p.rumble?.(1, 0.8, 400);
    p.hud.damageFrom(dir);
    audio.play('hurt', null, 0.7);
    g.feed(`Guard ✕ ${p.name} (leg)`, '#ff5a3a');
    const msg = p.legWounds === 1 ? 'SHOT IN THE LEG — you\'re limping'
      : p.legWounds === 2 ? 'SHOT AGAIN — you can\'t sprint or roll now'
        : 'THIRD WOUND — one more and you go down';
    g.popup(msg, p, 'warn');
    g.popup(why, p, 'info');
    return true;
  },

  /** Shared pace / post discipline. bad = how bad things are (0 fine, 1 shouting, 2 shoot now). */
  discipline(g, p, dt, bad, shouts) {
    const m = this.marks.get(p) || { warn: 0, cool: 0, shoutT: 0 };
    this.marks.set(p, m);
    m.cool -= dt; m.shoutT -= dt;
    if (bad === 0 || (p._dutyGrace || 0) > g.time) { m.warn = Math.max(0, m.warn - dt * 2); return; }
    m.warn += dt * (bad === 2 ? 2.5 : 1);
    if (m.shoutT <= 0) {
      m.shoutT = 2.2;
      g.popup(pick(shouts), p, 'warn');
      audio.play('whistle', null, 0.25);
    }
    if (m.warn >= WARN_TIME && m.cool <= 0) {
      m.warn = 0; m.cool = 5;
      this.shootLeg(g, p, shouts === SHOUTS_SLOW ? 'You fell behind the column' : 'You left your post');
      this.grace(g, p, 3);
    }
  },

  // ------------------------------------------------------------------ drones
  /** A spot r metres out from the trench. Works through all four sides in random order, so none is ever safe. */
  dronePos(r, y) {
    if (!this.sides?.length) this.sides = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
    const a = this.sides.pop() * Math.PI / 2 + rand(-0.7, 0.7);
    return V(Math.sin(a) * r, -150 - Math.cos(a) * r, y);
  },

  spawnFPV(g) {
    const pos = this.dronePos(rand(150, 180), rand(24, 32));
    const aim = V(rand(-12, 12), -152);
    const d = new AttackDrone(g, pos, {
      aim, diveAt: rand(22, 32), speed: rand(11.5, 14) + this.shift, jink: 5 + this.shift,
      onEnd: (dr, shot, src) => this.onDroneEnd(g, dr, shot, src),
    });
    g.drones.push(d);
    this.markDrone(g, d, 'FPV');
    this.wave.live++;
  },

  /** Drones are specks against the cloud: tag them once they are within ~90 m. */
  markDrone(g, d, label) {
    g.worldMarkers.push({ pos: d.pos, cls: 'warn', label, y: 0.7, drone: d });
  },

  spawnRecon(g) {
    const d = g.spawnDrone(this.dronePos(85, 22));
    d.duty = true;
    this.markDrone(g, d, 'SCOUT');
    this.wave.live++;
    g.popup('Scout drone overhead — it will call in mortars', null, 'warn');
  },

  onDroneEnd(g, d, shot, src) {
    if (!this.wave) return;
    if (shot) {
      this.wave.down++;
      if (src && src.isHuman) {
        g.stats.kills++; src.stats.kills++;
        g.feed(`${src.name} ✕ FPV drone`, '#' + src.color.toString(16).padStart(6, '0'));
      } else if (src) g.feed(`${src.name} ✕ FPV drone`);
    } else this.wave.hits++;
  },

  updateWave(g, dt) {
    const wv = this.wave;
    // Recon drones are ordinary Drones: watch them for death.
    for (const d of g.drones) if (d.duty && d.dead && !d.counted) {
      d.counted = true;
      wv.down++;
    }
    wv.live = g.drones.filter((d) => !d.dead).length; // counted afresh: a drone that lands on its mark is gone at once
    wv.spawnT -= dt;
    g.truckHpText = !wv.started ? `DRONES INBOUND ${Math.ceil(Math.max(0, wv.spawnT))}` : '';
    if (wv.spawnT <= 0 && wv.left + wv.recon > 0) {
      wv.started = true;
      const sh = SHIFTS[this.shift];
      wv.spawnT = sh.gap * rand(0.7, 1.2);
      if (wv.recon > 0 && wv.left <= Math.ceil(sh.fpv / 2)) { wv.recon--; this.spawnRecon(g); }
      else { wv.left--; this.spawnFPV(g); if (this.shift > 0 && wv.left > 0 && chance(0.35)) { wv.left--; this.spawnFPV(g); } }
    }
    if (wv.left + wv.recon <= 0 && wv.live <= 0 && !g.drones.some((d) => !d.dead)) this.endShift(g);

    // AI brothers fire at drones too, with rifles that are not made for it.
    for (const a of g.allies) {
      if (a.dead || a.downed) continue;
      a._shotT = (a._shotT ?? rand(1, 2)) - dt;
      let best = null, bd = 42;
      for (const d of g.drones) {
        if (d.dead) continue;
        const dd = a.pos.distanceTo(d.pos);
        if (dd < bd) { bd = dd; best = d; }
      }
      if (!best) { a._droneAim = null; continue; }
      const dx = best.pos.x - a.pos.x, dz = best.pos.z - a.pos.z;
      a._droneAim = { yaw: Math.atan2(-dx, -dz), pitch: clamp(Math.atan2(best.pos.y - 1.4, Math.hypot(dx, dz)), -0.4, 0.8) };
      if (a._shotT > 0) continue;
      a._shotT = rand(2.2, 3.6);
      const from = a.eye(new THREE.Vector3());
      const miss = chance(0.86);
      const to = best.pos.clone();
      if (miss) to.add(V(rand(-2, 2), rand(-1.5, 1.5), rand(1, 2.5)));
      g.fx.tracer(from, to, 0xffd27a);
      audio.play('ak', a.pos, 0.5);
      if (!miss) best.damage(25, a);
    }
  },

  // ------------------------------------------------------------------ update
  update(g, dt) {
    this.clock += dt; // one in-game minute per second on duty
    const lead = g.players[0].pos;
    for (const src of this.smokeSrc) if (Math.abs(src.z - lead.z) < 160 && Math.random() < dt * 1.6) g.fx.smoke(src, [0.2, 0.2, 0.2], 1.4);
    for (const m of g.worldMarkers) if (m.hideWhen) m.hidden = m.hideWhen();
    g.worldMarkers = g.worldMarkers.filter((m) => !m.drone || !m.drone.dead);
    const alive = g.players.filter((p) => !p.dead && !p.downed);
    const anyDown = g.squad.some((s) => s.downed && !s.dead);
    // After a revive or a respawn, a moment to get back on your feet.
    for (const p of g.players) {
      const ok = !p.dead && !p.downed;
      if (ok && p._dutyWasDown) this.grace(g, p, 6);
      p._dutyWasDown = !ok;
    }

    if (this.phase === 'formation') {
      this.formT -= dt;
      g.truckHpText = `COLUMN LEAVES IN ${fmtTime(Math.max(0, this.formT))}`;
      const ready = alive.length && alive.every((p) => dist2D(p.pos, V(0, GATE_Z + 7)) < 8);
      if (ready && this.formT > 2) this.formT = 2;
      if (this.formT <= 0) { g.truckHpText = ''; this.startMarch(g, true); }
      else if (this.formT < 8 && !this._fallInWarned) { this._fallInWarned = true; audio.play('whistle', null, 0.45); g.popup('"Fall in! Two lines!"', null, 'warn'); }
      if (this.formT > 8) this._fallInWarned = false;
      this.campDiscipline(g, dt, alive);
    } else if (this.phase === 'marchOut' || this.phase === 'marchBack') {
      this.halted = anyDown;
      this.pace = this.columnPace(alive);
      if (!this.halted) {
        this.marchT += dt;
        this.leaderS += Math.min(this.pace, START_PACE + (this.marchT / RAMP_T) * 3) * dt;
      }
      const L = Math.abs(this.to - this.from);
      this.leaderS = Math.min(this.leaderS, L);
      this.placeColumn(this.leaderS);
      for (const p of alive) {
        if (this.phase === 'marchBack' && !this.halted && this.runaway(g, p, dt)) continue;
        const lag = this.lag(p);
        const bad = this.halted ? 0 : lag > SHOOT_LAG ? 2 : lag > KEEP_UP ? 1 : 0;
        this.discipline(g, p, dt, bad, SHOUTS_SLOW);
      }
      // Shelling near the road (shifts 2 and 3).
      if (this.mortarQueue.length && this.leaderS > this.mortarQueue[0]) {
        this.mortarQueue.shift();
        const z = this.roadZ(this.leaderS) + this.dir * rand(10, 20);
        g.enemyMortar(V(pick([-1, 1]) * rand(5, 9), z));
      }
      if (this.leaderS >= L) {
        const arrived = alive.every((p) => this.lag(p) < KEEP_UP);
        if (arrived || (this.arriveT = (this.arriveT || 0) + dt) > 6) {
          this.arriveT = 0;
          if (this.phase === 'marchOut') this.startTrench(g);
          else this.startRest(g);
        }
      }
    } else if (this.phase === 'trench') {
      this.placeColumn(0);
      this.sergeant.target = V(0, -142); this.guards[0].target = V(-12, -141); this.guards[1].target = V(12, -141);
      this.updateWave(g, dt);
      for (const p of alive) {
        const b = TRENCH_BOX, out = p.pos.x < b.x0 || p.pos.x > b.x1 || p.pos.z < b.z0 || p.pos.z > b.z1;
        this.discipline(g, p, dt, out ? 1 : 0, SHOUTS_POST);
      }
    } else if (this.phase === 'shiftEnd') {
      this.endT -= dt;
      if (this.endT <= 0 && !anyDown) { this.from = TRENCH_Z; this.startMarch(g, false); }
    } else if (this.phase === 'rest') {
      this.restT -= dt;
      this.sergeant.target = V(2, 4); this.guards[0].target = V(-3, 2); this.guards[1].target = V(6, 22);
      if (this.shift < SHIFTS.length) {
        g.truckHpText = `WHISTLE IN ${fmtTime(Math.max(0, this.restT))}`;
        if (this.restT <= 0) { g.truckHpText = ''; this.endRest(g); }
      } else g.truckHpText = '';
      this.campDiscipline(g, dt, alive);
    }
    this.updateHandlers(g, dt);
  },

  campDiscipline(g, dt, alive) {
    for (const p of alive) {
      const b = CAMP_BOX, out = p.pos.x < b.x0 || p.pos.x > b.x1 || p.pos.z < b.z0 || p.pos.z > b.z1;
      this.discipline(g, p, dt, out ? 1 : 0, SHOUTS_POST);
    }
  },

  updateHandlers(g, dt) {
    for (const h of this.handlers) {
      let tgt = h.target || h.pos;
      if (h.hunt) {
        const { p } = h.hunt;
        h.hunt.t -= dt;
        if (h.hunt.t <= 0 || p.dead || p.downed) h.hunt = null;
        else if (this.hasShot(g, h, p) && dist2D(h.pos, p.pos) < 9) tgt = h.pos;
        else { // the nearest spot near the player with a clear view of him
          let bd = Infinity;
          for (let i = 0; i < 8; i++) {
            const at = { pos: V(p.pos.x + Math.sin(i * Math.PI / 4) * 3.5, p.pos.z + Math.cos(i * Math.PI / 4) * 3.5) }, d = dist2D(at.pos, h.pos);
            if (d < bd && this.hasShot(g, at, p)) { bd = d; tgt = at.pos; }
          }
        }
      }
      const dx = tgt.x - h.pos.x, dz = tgt.z - h.pos.z, d = Math.hypot(dx, dz);
      const sp = Math.min(d * 5, this.pace * 1.6);
      if (d > 0.05) { h.pos.x += (dx / d) * sp * dt; h.pos.z += (dz / d) * sp * dt; }
      h.move = clamp(sp / 4, 0, 1);
      h.t += dt * (0.4 + h.move);
      h.aim = Math.max(0, h.aim - dt);
      if (h.aim <= 0) {
        if (d > 0.3) h.yaw = Math.atan2(-dx, -dz);
        else if (this.phase === 'marchOut' || this.phase === 'marchBack') h.yaw = this.dir < 0 ? 0 : Math.PI;
        else if (this.phase === 'trench' || this.phase === 'shiftEnd') {
          // Watch the conscripts, not the sky.
          const c = g.squadCentroid();
          h.yaw = Math.atan2(-(c.x - h.pos.x), -(c.z - h.pos.z));
        }
      }
      h.model.position.copy(h.pos);
      h.model.rotation.y = h.yaw;
      animateHumanoid(h.model, { move: h.move, t: h.t, aiming: true, aimPitch: h.aim > 0 ? -0.35 : -0.6 });
    }
  },
};
