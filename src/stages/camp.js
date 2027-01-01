// Stage 1 — Camp Lockdown: close-quarters breakout through barracks, armory and gate.
import * as THREE from 'three';
import { M, wall, building, crate, crateStack, sandbags, barrel, bunk, workbench, pointLight, parkedTruck, jersey, hesco, container, shed, lowWall, fireBarrel, waveFlag, redBarrel, free, undergrowth, copse, forest, lockers, messTable, windowOn, timberBarricade, wireRest, wireCoil, tyreWall, tippedTable, tankTrap, concreteBlock, hang } from './common.js';
import { mat, box, hull, mergeGroup, makeTruck, makeFlag } from '../core/models.js';
import { Weapon } from '../game/weapons.js';
import { audio } from '../core/audio.js';
import { settings } from '../core/input.js';
import { rand, dist2D } from '../core/util.js';
import { Waves } from '../game/waves.js';
import { tallCover } from './barriers.js';
import { TASKS, populate } from './campLife.js';

// Met one after the other on the way north. The last wave comes in through the gate (openGate).
const WAVES = [
  { z: -13, text: 'guards from the sheds', troops: ['rifleman', 'rifleman', 'officer'], from: [{ x: -28, z: -13 }, { x: 29, z: -7 }, { x: 28.5, z: -14 }] },
  { z: -27, text: 'a patrol cuts across the yard', troops: ['rifleman', 'gunner', 'rifleman', 'officer'], from: [{ x: 29.5, z: -31 }, { x: -29, z: -27 }, { x: -29, z: -15 }, { x: 28.5, z: -14 }] },
  { z: -41, text: 'more men from the motor pool road', troops: ['rifleman', 'rifleman', 'gunner', 'rifleman', 'officer'], from: [{ x: 42, z: -47 }, { x: -29, z: -49 }, { x: 29.5, z: -33 }] },
  { z: -53, text: 'they are holding the gate', troops: ['rifleman', 'gunner', 'rifleman', 'rocketeer'], from: [{ x: 28, z: -62 }, { x: -24, z: -62.3 }, { x: 40, z: -47 }] },
];

// Five soldiers slip into the camp to catch you off guard, then five more every 20 seconds. They wait
// for the alarm, for someone to have a gun, or for SQUAD_LATEST seconds, whichever is first.
const SQUAD_EVERY = 20, SQUAD_LATEST = 40;
const SQUADS = [
  ['rifleman', 'rifleman', 'rifleman', 'rifleman', 'rifleman'],
  ['rifleman', 'gunner', 'rifleman', 'officer', 'rifleman'],
  ['rifleman', 'rifleman', 'gunner', 'rifleman', 'breacher'],
];
const WAYS_IN = [[-28, -13], [29, -7], [28.5, -14], [29.5, -31], [-29, -27], [-29, -15], [-29, -49], [29.5, -33], [28, -62], [-24, -62.3], [40, -47], [-28, 6], [28, 6], [-14, 11.5], [14, 11.5], [0, -30], [-12, -28], [14, -26], [0, -50]].map(([x, z]) => ({ x, z }));

// The camp wakes up slowly. t: seconds since the breakout began. wave: most soldiers in a wave.
// fight: most soldiers hunting you before others have to wait. reach: how far off (metres) a guard
// still comes running when he hears a fight.
const RAMP = [
  { t: 0, wave: 1, fight: 10, reach: 22 },
  { t: 60, wave: 2, fight: 10, reach: 30 },
  { t: 120, wave: 3, fight: 15, reach: 45 },
  { t: 240, wave: 5, fight: 20, reach: Infinity },
];
const FIRST_AMBUSH = 120;

// Guards who take up a post later, one at a time from LATE_FROM seconds on, never in view.
const LATE_FROM = 75, LATE_EVERY = 14;
const LATE = [
  ['rifleman', 4, -50.8, { yaw: Math.PI }],
  ['rifleman', 10, -28.2, { yaw: Math.PI }],
  ['officer', -12, -24],
  ['rifleman', -14, -58, { patrol: [[-14, -58], [-24, -50], [-14, -50]] }],
  ['sniper', 24, -26, { yaw: Math.PI * 0.8 }, 5.2],
  ['gunner', 21, -36, { yaw: 0.5 }],
  ['rifleman', 10, -50],
  ['gunner', -2, -25.2, { yaw: Math.PI, crouch: true }],
  ['rifleman', -19, -37, { yaw: -Math.PI / 2 }],
];
const BUNK = { x: 0, z: 7.3 };

const V = (x, z, y = 0) => new THREE.Vector3(x, y, z);

export const camp = {
  id: 'camp',
  name: 'Camp Lockdown',
  subtitle: 'Staging Camp "Rassvet" · Occupied Ukraine · 02:40',
  intro: [
    {
      factory: 'They promised a factory job in Kazakhstan. Good wages, a dormitory, papers in two weeks.',
      dating: 'She promised flowers at arrivals and a wedding in the spring. The men who met you promised a job and papers in two weeks.',
    },
    'Instead the bus kept driving west. Your passport went into an officer\'s drawer. You were handed a uniform, trained for two weeks and marched to the trenches. At 05:00 they send you out with the assault group.',
    'Tonight the guards are drunk and the armory door is open. {hero}, Kofi, Tendai, Moussa — four strangers who have become brothers.',
    'Take the guards quietly if you can. Arm up. Open the main gate. Do not leave anyone behind.',
  ],
  env: {
    sky: 0x0d1424, fog: 0x0d1424, fogNear: 18, fogFar: 140,
    skyLight: 0x6c80b0, groundLight: 0x262628, hemi: 0.75,
    sunColor: 0xa8bcff, sun: 0.75, sunDir: [0.35, 1, 0.45], ground: 0x7d838a, snow: true, earth: 0x4d4a38, earthAmount: 0.75,
    skyTop: 0x03060f, stars: true, moon: [-0.45, 0.5, -0.75],
    clouds: 18, cloudColor: 0x343e58, cloudOpacity: 0.8, cloudWind: [2.2, -0.8], flashBoost: 0.4,
  },
  mapColor: 'rgba(60,66,74,0.88)',
  grass: { area: [-31, -80, 31, 13], density: 3.2, tone: 0.85 },
  spawnYaw: 0,
  snowWind: 0.4,

  // FPV drones hunt the whole camp, guards included. Between the breakout and the first gun they
  // hold off: a locked-on drone can only be stopped by shooting it, and guards are fighting you too.
  droneRaids: {
    when: (g) => g.truce || g.players.some((p) => p.weapons.some((w) => w && !w.def.melee)),
    first: 18,
    // g.truce: the walk-around before the breakout. Lone drones only, but the camp is never safe.
    every: (g) => (g.alarm ? [18, 28] : g.truce ? [30, 45] : [22, 32]),
    size: (g) => (g.alarm ? [3, 5] : g.truce ? [1, 1] : [2, 3]),
  },

  loadout(p) {
    // Nothing but camp gear.
    p.molotovs = 0;
    p.flares = 0;
  },

  afterSpawn(g) {
    // Brothers stay low in their bunks until you make a move.
    for (const a of g.allies) a.holdPos = true;
  },

  label(g) {
    if (g.truce) return 'LOOK AROUND THE CAMP';
    if (g.alarm) return 'ALARM — MOVE!';
    return g.lightLevel(g.players[0]) < 0.5 ? 'HIDDEN IN THE DARK' : 'STAY QUIET';
  },

  build(g) {
    const w = g.world;
    const S = g.scene;
    // ---------- Perimeter ----------
    const fenceM = M.concreteDark();
    wall(w, -32, 14, 32, 14, 3.6, 0.5, fenceM);
    wall(w, -32, -64, -32, 14, 3.6, 0.5, fenceM);
    wall(w, 32, -64, 32, 14, 3.6, 0.5, fenceM, { gaps: [{ at: -47, w: 7 }] });
    wall(w, -32, -64, 32, -64, 3.6, 0.5, fenceM, { gaps: [{ at: 0, w: 8 }] });
    // Road beyond the gate, channelled by walls
    wall(w, -9, -80, -9, -64, 3, 0.5, fenceM);
    wall(w, 9, -80, 9, -64, 3, 0.5, fenceM);
    w.addCollider(-9, 0, -82, 9, 4, -81);
    // Outside motor-pool entrance lane
    wall(w, 32, -51, 64, -51, 3, 0.5, fenceM);
    wall(w, 32, -43, 64, -43, 3, 0.5, fenceM);
    w.addCollider(64, 0, -51, 65, 4, -43);
    // Barbed wire tops (visual)
    const wireM = mat(0x555a5e, { metal: 0.6 });
    for (const [x0, z0, x1, z1] of [[-32, 14, 32, 14], [-32, -64, -32, 14], [32, -64, 32, 14], [-32, -64, 32, -64]]) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const m = box(x1 === x0 ? 0.06 : len, 0.06, x1 === x0 ? len : 0.06, wireM, (x0 + x1) / 2, 3.9, (z0 + z1) / 2);
      S.add(m);
      // Razor wire on leaning brackets
      const run = new THREE.Group();
      if (!settings.lowQuality) wireCoil(run, len, 4.02, 0.24, 0.5);
      for (let a = -len / 2 + 0.3; a < len / 2; a += 4.2) box(0.05, 0.62, 0.05, wireM, a, 3.92, 0, run).rotation.x = 0.35;
      run.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
      if (x1 === x0) run.rotation.y = Math.PI / 2;
      w.addStatic(run);
    }
    g.mapFeatures.push({ x: 0, z: -72, w: 18, d: 18, color: 'rgba(40,42,45,0.9)' });
    g.mapFeatures.push({ x: 48, z: -47, w: 32, d: 8, color: 'rgba(40,42,45,0.9)' });

    // ---------- Barracks (start) ----------
    building(w, -9, -5, 9, 9, 3.2, M.wood(), M.roof(), [{ side: 'n', at: 0, w: 2.8 }, { side: 'w', at: 0, w: 2.8 }], { floor: M.plank() });
    for (const z of [7.2, 4.4, 1.6, -1.2]) { bunk(w, -7.8, z); bunk(w, 7.8, z); }
    messTable(w, 0, 3);
    lockers(w, -3.2, -4.4); lockers(w, 3.2, -4.4);
    tippedTable(w, -4.4, 3.2); tippedTable(w, 4.4, 3.2); // something to duck behind before you reach the door
    for (const z of [5.8, 3, -2.9]) windowOn(w, 9, 1.75, z, false, 0.3, { lit: z === 3, style: z > 5 ? 'boards' : 'glass' });
    for (const z of [5.8, 3]) windowOn(w, -9, 1.75, z, false, 0.3, { style: z > 5 ? 'glass' : 'boards' });
    for (const x of [-6, 0, 6]) windowOn(w, x, 1.75, 9, true, 0.3);
    for (const x of [-6.6, 6.6]) windowOn(w, x, 1.75, -5, true, 0.3, { lit: true });
    ceilingLight(g, 0, 3.15, 2, pointLight(S, 0, 2.8, 2, 0xffcf8a, 6, 16));
    // Propaganda in every gap between the windows and bunks
    const bar = [-9, -5, 9, 9], nailed = { board: true };
    hang(w, bar, 's', 'dawn', -3, 1.72, 1.95, nailed); hang(w, bar, 's', 'order', 3, 1.72, 1.95, nailed);
    hang(w, bar, 'n', 'hush', -5.2, 1.75, 1.25, nailed); hang(w, bar, 'n', 'contract', 5.2, 1.75, 1.25, nailed);
    hang(w, bar, 'n', 'motherland', -8.1, 1.75, 1.35, nailed); hang(w, bar, 'n', 'armour', 8.1, 1.75, 1.35, nailed);
    hang(w, bar, 'w', 'you', -3.1, 1.75, 1.7, nailed); hang(w, bar, 'w', 'factory', 4.4, 2.2, 1.2, nailed);
    hang(w, bar, 'e', 'fist', 0.2, 2.05, 1.5, nailed); hang(w, bar, 'e', 'sky', 4.4, 2.2, 1.2, nailed);
    // A Makarov hidden in a locker gap
    g.spawnPickup('weapon', V(-5.6, -3.6), new Weapon('makarov', { mag: 8, reserve: 16 }), { permanent: true });

    // ---------- Yard ----------
    crateStack(w, -6, -12); crateStack(w, 5, -16);
    crate(w, -14, -20); crate(w, -14, -21.3); crate(w, 14, -10, 1.4);
    sandbags(w, -2, -24, 5); sandbags(w, 10, -27, 4); sandbags(w, -16, -28, 4, false);
    barrel(w, 12, -12); barrel(w, 12.7, -12.6); barrel(w, -20, -14);
    parkedTruck(w, makeTruck(0x4e5a3a, true), 20, -12, Math.PI / 2);
    const yardLight = [pointLight(S, 0, 6, -18, 0xffd8a0, 7, 26)];
    g.lights.post(-10, -10, 5, 1, yardLight); g.lights.post(10, -22, 5, -1, yardLight); g.lights.post(-6, -30, 5, 1, yardLight);
    const towerSpot = makeTower(g, 24, -26);
    g.snipers.ladder(V(24, -23), V(25.2, -24.8, 5.21));
    g.spawnPickup('smoke', V(17, -28.5), null, { permanent: true });
    const flag = makeFlag([0xffffff, 0x1c3faa, 0xd52b1e]);
    flag.position.set(-1, 0, -30); S.add(flag);
    waveFlag(w, flag);
    w.addCollider(-1.1, 0, -30.1, -0.9, 6, -29.9);

    // Barricades between the barracks door and the yard: a broken line, so there is always a next
    // piece of cover, and always a gap. The guards' patrol lines (z -18 and z -26) stay open.
    timberBarricade(w, -4.4, -9.4, 3); timberBarricade(w, 4.6, -10.2, 3);
    tankTrap(w, 0.8, -11.2); tankTrap(w, 8.4, -13.4); tankTrap(w, -11.6, -11.8);
    tyreWall(w, 5, -13, 2); tyreWall(w, -8.9, -13.4, 3); tyreWall(w, 10.2, -16.2, 3, false);
    timberBarricade(w, -14.4, -9.2, 3, false); timberBarricade(w, -7.6, -22.6, 3); timberBarricade(w, 16.6, -22.4, 3);
    concreteBlock(w, -11.4, -20.4, 2.5); concreteBlock(w, 8.6, -21.8, 2.5); concreteBlock(w, -2.6, -20.8, 2.2);
    wireRest(w, -18.4, -17.6, 3.4, false); wireRest(w, 13.6, -14.4, 3.4); wireRest(w, -16.6, -13.4, 2.8);
    hesco(w, -20.5, -20.8, 2); jersey(w, 14.4, -18.4, 3, false);

    // ---------- Armory ----------
    windowOn(w, -13, 1.9, -34.4, false, 0.3, { style: 'bars' }); windowOn(w, -13, 1.9, -42.6, false, 0.3, { style: 'bars' });
    windowOn(w, -23.5, 1.9, -45, true, 0.3, { style: 'bars' }); windowOn(w, -16.5, 1.9, -45, true, 0.3, { style: 'bars' }); windowOn(w, -16.5, 1.9, -32, true, 0.3, { style: 'bars' });
    building(w, -27, -45, -13, -32, 3.4, M.concrete(), M.roof(), [{ side: 'e', at: -38, w: 2.8 }, { side: 's', at: -24, w: 1.8 }], { floor: mat(0x68645c, { surf: 'concrete' }) });
    this.looseBoards(g, -24, -32);
    ceilingLight(g, -20, 3.35, -38.5, pointLight(S, -20, 3, -38.5, 0xffe0b0, 6, 16));
    const arm = [-27, -45, -13, -32]; // art hangs clear of the concrete posts
    hang(w, arm, 'w', 'order', -42.7, 2.62, 1.25); hang(w, arm, 'w', 'dawn', -38.6, 2.62, 1.35); hang(w, arm, 'w', 'hush', -34.4, 2.62, 1.3);
    hang(w, arm, 'n', 'armour', -21.2, 1.9, 1.6); hang(w, arm, 'n', 'motherland', -19.8, 1.95, 1.6); hang(w, arm, 'n', 'sky', -18.4, 1.85, 1.6);
    hang(w, arm, 's', 'fist', -19.1, 1.9, 1.5); hang(w, arm, 's', 'you', -14.6, 2.1, 1.4);
    hang(w, arm, 'e', 'contract', -40.6, 1.8, 1.4);
    // Weapon racks along the west wall
    w.addBox(-26.3, 0, -38.5, 0.6, 1.9, 8, M.woodDark(), { material: 'wood' });
    const rack = [['ak74', -41.8], ['ak74', -40.6], ['ak74', -39.4], ['rpk', -38.2], ['ak74', -37], ['makarov', -35.8], ['mp133', -34.6]];
    for (const [t, z] of rack) g.spawnPickup('weapon', V(-25.2, z), new Weapon(t), { permanent: true });
    g.spawnPickup('weapon', V(-17, -44), new Weapon('rpg', { reserve: 2 }), { permanent: true });
    g.spawnPickup('ammo', V(-15, -44), null, { permanent: true });
    g.spawnPickup('smoke', V(-22.4, -44), null, { permanent: true });
    g.spawnPickup('part', V(-21, -44), 'optic', { permanent: true });
    g.spawnPickup('part', V(-19.6, -44), 'suppressor', { permanent: true });
    crate(w, -14.5, -33.2, 1.1, 0, M.ammoCrate()); crate(w, -16, -33.2, 1.1, 0, M.ammoCrate());
    workbench(g, -21, -33.4, 0);

    // The long way round, along the west fence. The tool shed has a silencer; the far one a better gun, and two men on it.
    g.spawnPickup('part', V(-28.4, -21.6), 'suppressor', { permanent: true });
    g.spawnPickup('flarekit', V(-29.4, -23), null, { permanent: true });
    g.spawnPickup('weapon', V(-28.8, -58.6), new Weapon('rpk', { mag: 75, reserve: 180, att: { optic: true, drum: true } }), { permanent: true });
    g.spawnPickup('fuel', V(-29.6, -57.4), null, { permanent: true });

    // ---------- Motor pool ----------
    parkedTruck(w, makeTruck(0x4e5a3a, false), 12, -40, 0);
    parkedTruck(w, makeTruck(0x56603e, true), 18, -40, 0);
    parkedTruck(w, makeTruck(0x4e5a3a, false), 24, -55, Math.PI / 2);
    for (const [x, z] of [[27, -38], [27.7, -38.6], [27, -39.4], [9, -54], [9.7, -54.5]]) barrel(w, x, z, true);
    g.spawnPickup('fuel', V(26, -42), null, { permanent: true });
    g.spawnPickup('fuel', V(25, -42.8), null, { permanent: true });
    g.spawnPickup('fuel', V(9, -52.5), null, { permanent: true });
    g.spawnPickup('flarekit', V(14.5, -47), null, { permanent: true });
    g.spawnPickup('part', V(22, -47), 'drum', { permanent: true });
    workbench(g, 28.6, -46, Math.PI / 2);
    const poolLight = [pointLight(S, 18, 6, -47, 0xffd8a0, 6, 24)];
    g.lights.post(16, -50, 5, 1, poolLight); g.lights.post(28, -60, 5, 1, poolLight);
    g.mapFeatures.push({ x: 18, z: -47, w: 22, d: 18, color: 'rgba(55,58,60,0.9)' });

    // ---------- Gate area ----------
    sandbags(w, -6, -56, 4); sandbags(w, -9.5, -57.5, 3, false);
    sandbags(w, 4, -52, 4);
    crateStack(w, -16, -54); crate(w, 14, -56, 1.3);
    building(w, 6, -63.5, 11, -58, 3, M.concrete(), M.roof(), [{ side: 'w', at: -60.5, w: 1.6 }], { lintel: 2.2 });
    const hut = [6, -63.5, 11, -58];
    hang(w, hut, 'e', 'order', -60.75, 1.8, 1.4); hang(w, hut, 'n', 'hush', 8, 1.7, 1.4); hang(w, hut, 'n', 'you', 9.4, 1.7, 1.4); hang(w, hut, 's', 'contract', 8.5, 1.7, 1.4);
    const gateLight = [pointLight(S, 0, 6, -58, 0xffd8a0, 6, 22)];
    g.lights.post(-4.6, -62.9, 5, 1, gateLight); g.lights.post(4.6, -62.9, 5, -1, gateLight);
    // The gate itself — sliding steel. Destructible by explosives.
    const gateMesh = new THREE.Group();
    const gm = mat(0x4a5157, { metal: 0.5, rough: 0.55, edge: 0.4, surf: 'metal' }), frame = mat(0x32383c, { metal: 0.6, edge: 0.5, surf: 'metal' });
    box(8, 3.0, 0.16, gm, 0, 1.6, 0, gateMesh);
    for (const s of [-1, 1]) for (const cx of [-2, 2]) { // two framed leaves, each braced corner to corner
      for (const y of [0.16, 1.55, 3.1]) box(3.96, 0.2, 0.12, frame, cx, y, s * 0.13, gateMesh);
      for (const x of [-1.9, 1.9]) box(0.18, 3.1, 0.12, frame, cx + x, 1.6, s * 0.13, gateMesh);
      box(3.95, 0.14, 0.08, frame, cx, 0.86, s * 0.12, gateMesh).rotation.z = Math.sign(cx) * 0.31;
      box(3.95, 0.14, 0.08, frame, cx, 2.32, s * 0.12, gateMesh).rotation.z = -Math.sign(cx) * 0.32;
    }
    for (let i = 0; i < 17; i++) hull(0.09, 0.32, 0.09, { f: 0.04, b: 0.04, s: 0.04 }, frame, -3.84 + i * 0.48, 3.34, 0, gateMesh); // spikes
    for (const x of [-3.2, -1, 1, 3.2]) { const r = box(0.2, 0.2, 0.2, frame, x, 0.08, 0, gateMesh); r.rotation.z = 0.785; } // rollers
    for (const s of [-1, 1]) { const star = box(0.9, 0.9, 0.05, mat(0xb02020, { emissive: 0x500000 }), 0, 2.1, s * 0.22, gateMesh); star.rotation.z = Math.PI / 4; const c = box(0.5, 0.5, 0.06, mat(0xd8c24a), 0, 2.1, s * 0.225, gateMesh); c.rotation.z = Math.PI / 4; }
    const gateBody = mergeGroup(gateMesh);
    gateBody.position.set(0, 0, -64);
    S.add(gateBody);
    this.gateMesh = gateBody;
    this.gate = w.addCollider(-4, 0, -64.3, 4, 3.2, -63.7, { hp: 350, explosiveOnly: true, material: 'metal', onDestroy: (game) => this.openGate(game, true) });
    this.gateOpen = false;
    this.gateSlide = 0;
    g.addInteractable({
      pos: V(8.5, -60.6), radius: 2.2, hold: 2.6, key: 'gatectl',
      text: '{key} Hold — open the main gate',
      enabled: () => !this.gateOpen && !g.truce,
      action: (p) => this.openGate(g, false, p),
    });

    // ---------- Extra cover: containers, barriers, sheds ----------
    const CC = container.colors;
    container(w, -25.5, -3, false, CC[0]);
    container(w, -25.5, -3, false, CC[1], 2.6);
    container(w, -25.5, 4, false, CC[2]);
    container(w, 25.5, 3, false, CC[3]);
    container(w, 27, -19, false, CC[4]);
    container(w, 4, -44, false, CC[1]);
    jersey(w, 0, -14, 3); jersey(w, -12, -15, 3, false);
    jersey(w, 6, -34, 3); jersey(w, -6, -40, 3);
    jersey(w, 16, -58, 3); jersey(w, -20, -47.6, 3); jersey(w, -21, -60.5, 3);
    hesco(w, -22, -26, 3, false); hesco(w, -4, -48, 2);
    lowWall(w, -3.5, -33, 2.5); lowWall(w, 4, -20, 2.5);
    shed(w, -30.6, -24, -26.6, -19.5, 'e', M.wood());
    shed(w, 13, -4, 17, 0, 'w', M.brick());
    shed(w, -30.6, -61, -26.6, -56.5, 'e', M.concrete());
    crate(w, 11, -6); crate(w, 11, -7.3); crate(w, 11, -6.6, 1.1, 1.2);
    crateStack(w, -29, -30);
    fireBarrel(w, -11, -27); fireBarrel(w, 19, -30); fireBarrel(w, 2, -57.5); fireBarrel(w, -27, -8.5);
    // Tall enough to stand behind. The lane from the barracks door (x -4 to -2) and the patrol lines stay open.
    tallCover(w, [
      ['s', -6.6, -7.3], ['t', -19, -10], ['h', -25.5, -16], ['t', -9.8, -15.9], ['t', 19.5, -17], ['s', 1.6, -22],
      ['t', -8.5, -29], ['h', 9.5, -31.5], ['t', 22, -33], ['t', -9.5, -35.8, false], ['s', 0, -38],
      ['s', 9, -48.5], ['h', -12.5, -50], ['t', 0.5, -54.6], ['t', -17.5, -57], ['t', 22, -59.5],
      ['t', -4, -69.5], ['t', 4, -73.5],
    ]);
    // Sweeping searchlights (visual cones)
    searchlight(g, 24, 7.3, -26, -Math.PI / 2, 1.0, [towerSpot]);
    searchlight(g, 8.5, 3.6, -60.8, -0.3, 0.7);

    // Fuel drums along the way out. Shoot one when guards bunch up beside it.
    for (const [x, z] of [[-3.6, -21.6], [12.6, -29], [13.3, -28.6], [-11.6, -32.5], [-9.6, -44.5], [-9, -45.1], [1.2, -49.6], [-8, -54.2], [6.8, -53.2], [14.5, -61], [-7.8, -69], [7.8, -71]]) {
      if (free(w, x - 0.35, z - 0.35, x + 0.35, z + 0.35)) redBarrel(w, x, z);
    }

    // ---------- The people held here ----------
    this.talk = populate(g);
    this.talk.active = () => g.truce;

    // A forest beyond the walls, a few trees and scrub along the inside of the fence.
    forest(w, settings.lowQuality ? 45 : 90, () => (Math.random() < 0.75 ? [(Math.random() < 0.5 ? -1 : 1) * rand(36, 70), rand(-100, 24)] : [rand(-60, 60), rand(18, 34)]).map((v, i, p) => (i === 0 && v > 32 && p[1] > -56 && p[1] < -38 ? -v : v)), 1.2, 2.3);
    for (const [x, z] of [[-29.6, 10.5], [29.5, 11], [-29.4, -13.5], [29.6, -9.5], [29.4, -33], [-29.8, -49.5], [22.5, 10.5], [-19, 11]]) copse(w, 1, () => [x, z], 0.95, 1.35);
    undergrowth(w, 60, () => (Math.random() < 0.6 ? [(Math.random() < 0.5 ? -1 : 1) * rand(26, 31), rand(-62, 12)] : [rand(-30, 30), rand(-62, 12)]));

    // ---------- Enemies ----------
    // A thin night watch. Everyone else turns up over time (RAMP and LATE).
    g.spawnEnemy('rifleman', V(-3, 0.5), { patrol: [V(-3, 0.5), V(-3, -2.5), V(3, -2.5), V(3, 0.5)], yaw: 0 });
    g.spawnEnemy('rifleman', V(1.8, -8), { yaw: 0.4 });
    g.spawnEnemy('rifleman', V(-8, -18), { patrol: [V(-8, -18), V(8, -18), V(8, -26), V(-8, -26)] });
    g.spawnEnemy('rifleman', V(-16, -42), { yaw: -Math.PI / 2 });
    g.spawnEnemy('rifleman', V(15, -45), { patrol: [V(15, -45), V(24, -50), V(15, -55)] });
    g.spawnEnemy('mg', V(-6, -55.2), { yaw: Math.PI, crouch: false });
    g.spawnEnemy('officer', V(8.5, -61.5), { yaw: Math.PI / 2 });
    g.spawnEnemy('gunner', V(-25.4, -57.6), { yaw: 0 });
    g.spawnEnemy('breacher', V(-28.6, -59.6), { yaw: -Math.PI / 2 });
    this.fightT = 0; this.posted = 0; this.postT = 0;

    // ---------- Spawns, nav, objectives ----------
    g.spawnPoints = [V(-1.4, 7.6), V(1.4, 7.6), V(-4.4, 6), V(4.4, 6)];
    w.buildNav(-34, 66, -84, 16, 1);
    this.waves = new Waves(g, WAVES, WAVES.length + 1, { size: () => this.ramp().wave, room: () => this.room(g) });
    this.trespassT = 0; this.barkT = 0;
    // Walk the camp first. Guards leave you alone until you start something.
    this.phase = -1;
    this.task = null;
    g.truce = true;
    g.addInteractable({
      pos: V(BUNK.x, BUNK.z), radius: 2.6, hold: 1.4, key: 'breakout',
      text: () => (this.tasksDone(g) ? '{key} Hold: wake your brothers and break out' : '{key} Hold: break out now, skip the walk'),
      enabled: () => g.truce,
      action: () => this.endTruce(g),
    });
    this.nextTask(g);
    this.squadT = 0; this.squadN = 0; this.squads = [];
  },

  ramp() { return RAMP.findLast((r) => this.fightT >= r.t); },

  /** How many more soldiers may join the ones already after you. */
  room(g) {
    return this.ramp().fight - g.enemies.filter((e) => !e.dead && !e.static && e.state !== 'idle' && e.state !== 'lurk').length;
  },

  /** Out of sight, close enough to matter, and behind you if there is a choice. */
  squadSpots(g) {
    const hs = g.players.filter((p) => !p.dead), a = new THREE.Vector3(), b = new THREE.Vector3();
    const rank = (s) => {
      let r = 0;
      for (const p of hs) {
        const d = dist2D(p.pos, s), ahead = -Math.sin(p.yaw) * (s.x - p.pos.x) - Math.cos(p.yaw) * (s.z - p.pos.z);
        r += (d < 14 ? 1000 : 0) + (g.world.clear(p.eye(a), b.set(s.x, 1.4, s.z)) ? 300 : 0) + d + (ahead / Math.max(d, 1)) * 14;
      }
      return r;
    };
    return WAYS_IN.filter((s) => g.world.walkable(s.x, s.z)).map((s) => ({ ...s, r: rank(s) + rand(0, 14) })).sort((p, q) => p.r - q.r).slice(0, 2);
  },

  updateSquads(g, dt) {
    const hs = g.players.filter((p) => !p.dead);
    if (!hs.length) return;
    if (!this.squadN && !g.alarm && this.fightT < SQUAD_LATEST && !hs.some((p) => p.weapons.some((w) => w && !w.def.melee))) return;
    if (!(g.jammed > 0)) this.squadT -= dt; // jammed radios hold them up
    if (this.squadT <= 0 && this.room(g) >= 5) {
      this.squadT = SQUAD_EVERY;
      const types = SQUADS[Math.min(this.squadN, 1) + (this.squadN > 1 ? this.squadN % 2 : 0)];
      const spots = this.squadSpots(g), men = types.map((type, i) => {
        const s = spots[i % 5 < 3 ? 0 : spots.length - 1]; // three from one side, two from the other
        let x = s.x, z = s.z;
        for (let k = 0; k < 12; k++) { const tx = s.x + rand(-2, 2), tz = s.z + rand(-2, 2); if (g.world.walkable(tx, tz)) { x = tx; z = tz; break; } }
        return g.spawnEnemy(type, { x, z }, { state: 'alert' });
      });
      this.squads.push({ men, t: 0, sprung: false });
      this.squadN++;
    }
    // They creep towards you without a word. The first one to open up gives the rest away.
    for (const q of this.squads) {
      q.men = q.men.filter((e) => !e.dead);
      if (q.sprung) continue;
      const seer = q.men.find((e) => e.state === 'combat' && e.target?.isHuman);
      if (seer) { q.sprung = true; if (dist2D(seer.pos, seer.target.pos) < 18) g.ambushes.scare(seer, seer.target); continue; }
      q.t -= dt;
      if (q.t > 0) continue;
      q.t = 1;
      for (const e of q.men) if (e.state === 'alert') {
        const p = hs.reduce((m, h) => (dist2D(h.pos, e.pos) < dist2D(m.pos, e.pos) ? h : m));
        e.lastKnown = p.pos.clone();
      }
    }
    this.squads = this.squads.filter((q) => q.men.length);
  },

  /** A guard who hears the fight but stays at his post, so the whole camp does not come at once. */
  staysPut(g, e) {
    const near = Math.min(...g.players.filter((p) => !p.dead).map((p) => dist2D(p.pos, e.pos)));
    return near > this.ramp().reach || (near > 12 && this.room(g) <= 0);
  },

  // Nobody jumps out at you in the first two minutes either.
  rest: 12, // seconds of quiet after a big fight: the next squad is never far off
  ambushOk() { return this.fightT >= FIRST_AMBUSH; },

  post(g, i) {
    const [type, x, z, o = {}, y = 0] = LATE[i];
    const e = g.spawnEnemy(type, V(x, z, y), { ...o, patrol: o.patrol?.map(([px, pz]) => V(px, pz)) });
    e.spawnId = 'late' + i; // so a checkpoint remembers him
  },

  /** Fill the empty posts one by one. A post somebody is looking at, or standing near, is skipped. */
  updatePosts(g, dt) {
    this.fightT += dt;
    if (this.posted >= LATE.length || this.fightT < LATE_FROM || g.pacing.quiet > 0) return;
    this.postT -= dt;
    if (this.postT > 0) return;
    const [, x, z, , y = 0] = LATE[this.posted];
    const at = V(x, z, y + 1.4);
    if (g.players.some((p) => !p.dead && (dist2D(p.pos, at) < 18 || g.world.clear(p.eye(new THREE.Vector3()), at)))) {
      this.postT = 1;
      if ((this.postWait = (this.postWait || 0) + 1) < 20) return; // give up on this one after 20 s
    } else {
      this.post(g, this.posted);
      this.postT = LATE_EVERY;
    }
    this.postWait = 0;
    this.posted++;
  },

  taskDone(t) { return t.who.every((id) => this.talk.get(id).heard); },
  // Once you have walked the camp, a retry lets you go straight to the breakout.
  tasksDone() { return this.walked || TASKS.every((t) => this.taskDone(t)); },

  nextTask(g) {
    if (!this.walked && TASKS.every((t) => this.taskDone(t))) this.walked = true;
    if (this.tasksDone(g)) {
      this.task = null;
      g.setObjective({ text: 'Go back and wake your brothers', sub: 'Hold the button by the bunks to start the breakout', pos: V(BUNK.x, BUNK.z), markerLabel: 'BUNKS' });
      return;
    }
    const i = TASKS.findIndex((t) => !this.taskDone(t));
    const t = this.task = TASKS[i];
    const who = this.talk.get(t.who.find((id) => !this.talk.get(id).heard));
    const done = TASKS.filter((x) => this.taskDone(x)).length;
    g.setObjective({ text: t.title, sub: `Walk around the camp and listen · ${done} of ${TASKS.length} done`, pos: who.pos, markerLabel: who.name.toUpperCase() });
  },

  /** The calm is over: the bunk prompt, a dead guard, a shot, or staying where you should not be. */
  endTruce(g, why) {
    if (!g.truce) return;
    g.truce = false;
    this.phase = 0;
    this.task = null;
    g.worldMarkers = g.worldMarkers.filter((m) => m.cls !== 'talk');
    if (why) g.popup(why, null, 'warn');
    g.setObjective({ text: 'Break out of the barracks', sub: 'Sneak up behind the guards and hit them with the shovel for a silent takedown', pos: V(0, -5.5), markerLabel: 'EXIT' });
  },

  updateTruce(g, dt) {
    if (this.task && (this.heardN !== (this.heardN = this.talk.people.filter((n) => n.heard).length))) this.nextTask(g);
    if (g.alarm || g.enemies.some((e) => !e.dead && e.state === 'combat')) { this.endTruce(g, 'They know. Fight your way out!'); return; }
    const shooter = g.players.find((p) => p.shotAgo < 0.1 && p.weapon && !p.weapon.def.melee);
    if (shooter) { this.endTruce(g, 'The guards heard that!'); return; }
    // The armory and the gate hut are off limits.
    const out = g.players.find((p) => !p.dead && ((p.pos.x < -13.3 && p.pos.x > -27 && p.pos.z < -32 && p.pos.z > -45) || (p.pos.x > 6.3 && p.pos.x < 11 && p.pos.z < -58 && p.pos.z > -63.5)));
    if (out) {
      if (this.trespassT === 0) g.popup('Guard: "Out! You are not allowed in here!"', null, 'warn');
      this.trespassT += dt;
      if (this.trespassT > 3) {
        this.endTruce(g, 'You stayed too long!');
        for (const e of g.enemies) if (!e.dead && dist2D(e.pos, out.pos) < 16) e.enterCombat(out);
      }
      return;
    }
    this.trespassT = 0;
    this.barkT -= dt;
    if (this.barkT <= 0 && g.time > 4) {
      const p = g.players.find((q) => !q.dead && g.enemies.some((e) => !e.dead && dist2D(e.pos, q.pos) < 2.6));
      if (p) { this.barkT = 14; g.popup(BARKS[Math.floor(rand(0, BARKS.length))], p, 'info'); }
    }
  },

  /** Planks nailed over the armory's back door. Pull them off, or shoot them, and skip the yard. */
  looseBoards(g, x, z) {
    const planks = new THREE.Group();
    for (let i = 0; i < 6; i++) box(2.1, 0.3, 0.07, i % 2 ? M.plank() : M.wood(), rand(-0.05, 0.05), 0.24 + i * 0.4, 0, planks).rotation.z = rand(-0.07, 0.07);
    planks.position.set(x, 0, z + 0.19);
    g.scene.add(planks);
    const glow = box(1.6, 2.2, 0.03, new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), x, 1.2, z + 0.1); // light through the gaps
    g.scene.add(glow);
    const c = g.world.addCollider(x - 0.9, 0, z - 0.15, x + 0.9, 2.4, z + 0.15, { hp: 90, group: 'boards', material: 'wood' });
    c.groupMeshes = [planks, glow];
    this.boards = c;
    g.addInteractable({
      pos: V(x, z + 0.8), radius: 1.9, hold: 1.8, key: 'boards', text: '{key} Hold: pull the loose boards off',
      enabled: () => !c.dead && !g.truce,
      action: (p) => { g.destroyCollider(c, p); audio.play('melee', p.pos, 0.6); g.noise(p.pos, 10, p); g.momentum.add(5, p); },
    });
  },

  // ------------------------------------------------------------------ checkpoints and progress
  /** Not between opening the gate and beating the men outside: that wave comes with the gate. */
  canSave(g) { return this.phase >= 1 && !(this.gateOpen && this.waves.remaining > 0); },
  snapshot() { return { phase: this.phase, gateOpen: this.gateOpen, wave: this.waves.next, fightT: this.fightT, posted: this.posted, squadN: this.squadN }; },
  resume(g, s) {
    this.walked = true;
    this.task = null;
    g.worldMarkers = g.worldMarkers.filter((m) => m.cls !== 'talk');
    this.waves.next = s.wave;
    this.fightT = s.fightT;
    this.squadN = s.squadN || 0; this.squadT = SQUAD_EVERY;
    this.posted = s.posted;
    for (let i = 0; i < s.posted; i++) if (!g.killed.has('late' + i) && dist2D(g.checkpoint.pos, { x: LATE[i][1], z: LATE[i][2] }) > 12) this.post(g, i);
    if (g.broken.has('boards')) for (const m of this.boards.groupMeshes) m.removeFromParent();
    if (s.gateOpen) {
      this.gateOpen = true;
      this.gateMesh.visible = false;
      g.world.removeCollider(this.gate);
    }
    // One step back, so update() sets the objective again.
    this.phase = Math.max(0, Math.min(s.phase, 3) - 1);
  },
  progress(g) {
    const front = Math.min(...g.players.map((p) => p.pos.z));
    return { value: (7 - front) / 79, label: `${Math.max(1, Math.ceil(front + 72))} m from the way out` };
  },

  onKill(g, e, src) {
    this.waves.onKill(e);
    if (g.truce && src && src.team === 'squad') this.endTruce(g, 'No going back now');
  },

  openGate(g, blown, by) {
    if (this.gateOpen) return;
    this.gateOpen = true;
    if (!blown && this.gate && !this.gate.dead) g.world.removeCollider(this.gate);
    if (blown) { this.gateMesh.visible = false; g.fx.explosion(V(0, -64, 1), 1.5); }
    g.world.rebuildNav();
    audio.play('alarm', null, 0.5);
    g.popup(blown ? 'Gate blown open!' : 'Gate opening — GO!', null, 'good');
    if (!g.alarm) g.alarm = true;
    if (by && by.isHuman) g.momentum.add(15, by);
    // Gate defenders rush in from outside.
    this.waves.launch(WAVES.length + 1, { text: 'the last of them, on the road outside', troops: ['rifleman', 'gunner', 'rifleman', 'officer', 'rifleman'], from: [{ x: -4, z: -78 }, { x: 4, z: -78 }] });
  },

  update(g, dt) {
    this.talk.update(dt);
    if (g.truce) { this.updateTruce(g, dt); return; }
    this.updatePosts(g, dt);
    this.updateSquads(g, dt);
    this.waves.update();
    if ((g.alarm || this.phase >= 1) && g.allies.some((a) => a.holdPos)) {
      for (const a of g.allies) a.holdPos = false;
      g.popup('Your brothers are moving with you', null, 'info');
    }
    const front = Math.min(...g.players.filter((p) => !p.dead).map((p) => p.pos.z), 99);
    if (this.gateOpen && this.gateMesh.visible) {
      this.gateSlide = Math.min(8.2, this.gateSlide + dt * 3);
      this.gateMesh.position.x = this.gateSlide;
    }
    if (this.phase === 0 && front < -5.3) {
      this.phase = 1;
      g.setObjective({ text: 'Raid the armory', sub: 'West building — your brothers will grab weapons from the racks', pos: V(-12.5, -38), markerLabel: 'ARMORY' });
    }
    const inArmory = g.players.some((p) => p.pos.x < -13 && p.pos.x > -27 && p.pos.z < -32 && p.pos.z > -45);
    if (this.phase === 1 && (inArmory || g.checkpoint?.stage.phase >= 2)) {
      this.phase = 2;
      g.setObjective({ text: 'Open the main gate', sub: 'Gate control is in the guard hut (north). Optional: fuel & parts in the motor pool (east)', pos: V(8.5, -60.6), markerLabel: 'GATE CONTROL' });
      if (!g.checkpoint || g.checkpoint.stage.phase < 2) { g.momentum.add(10, g.players[0]); g.pacing.save(); }
    }
    if (this.phase === 1 && this.gateOpen) this.phase = 2;
    if (this.phase === 2 && this.gateOpen) {
      this.phase = 3;
      g.setObjective({ text: 'Escape the camp', sub: 'Get through the gate — more soldiers are coming', pos: V(0, -74), markerLabel: 'ESCAPE' });
    }
    if (this.phase === 3 && g.players.some((p) => !p.dead && p.pos.z < -72)) {
      this.phase = 4;
      g.complete('The camp alarms fade behind you. Ahead: a convoy route to the front.');
    }
  },
};

const BARKS = ['Guard: "Keep walking."', 'Guard: "Five o\'clock. Sleep while you can."', 'Guard: "What are you looking at?"', 'Guard: "Back to your bunk."'];

/** Bare bulb on a ceiling. Shoot it out to darken the room. */
function ceilingLight(g, x, y, z, point) {
  const bulb = box(0.5, 0.08, 0.5, mat(0xffe6b0, { emissive: 0xffd080, ei: 2 }), x, y, z);
  g.scene.add(bulb);
  g.lights.add({ x, y: y - 0.1, z, r: 8, bulb, point: [point], indoor: true });
}

const beamTex = (() => {
  const c = document.createElement('canvas'); c.width = 4; c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 4, 64);
  return new THREE.CanvasTexture(c);
})();

/** A soft additive light cone that slowly sweeps the yard. Shoot the lamp to kill the beam. */
function searchlight(g, x, y, z, yaw0, speed, point = []) {
  const len = 34;
  const geo = new THREE.ConeGeometry(4.2, len, 16, 1, true);
  geo.translate(0, -len / 2, 0);
  geo.rotateX(-Math.PI / 2 + 0.32); // point along +Z, tilted down
  const m = new THREE.MeshBasicMaterial({ color: 0xfff2cc, map: beamTex, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(geo, m);
  beam.position.set(x, y, z);
  g.scene.add(beam);
  const head = box(0.5, 0.4, 0.6, mat(0xfff6d0, { emissive: 0xfff0c0, ei: 3 }), x, y, z);
  g.scene.add(head);
  g.lights.add({ x, y, z, r: 12, size: 0.9, bulb: head, hide: [beam], point });
  g.world.anims.push((dt, t) => {
    const yaw = yaw0 + Math.sin(t * 0.32 * speed) * 0.9;
    beam.rotation.y = yaw; head.rotation.y = yaw;
    m.opacity = g.alarm ? 0.22 : 0.15;
  });
}

function makeTower(g, x, z) {
  const w = g.world;
  const legM = M.woodDark();
  for (const [ox, oz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) w.addBox(x + ox, 0, z + oz, 0.25, 5, 0.25, legM, { material: 'wood' });
  w.addBox(x, 4.9, z, 4, 0.3, 4, M.plank(), { material: 'wood' });
  // parapet
  w.addBox(x, 5.2, z - 1.9, 4, 1.0, 0.15, M.plank(), { material: 'wood' });
  w.addBox(x, 5.2, z + 1.9, 4, 1.0, 0.15, M.plank(), { material: 'wood' });
  w.addBox(x - 1.9, 5.2, z, 0.15, 1.0, 4, M.plank(), { material: 'wood' });
  w.addBox(x + 1.9, 5.2, z, 0.15, 1.0, 4, M.plank(), { material: 'wood' });
  w.addBox(x, 7.6, z, 4.4, 0.2, 4.4, M.roof(), { collide: false });
  const d = new THREE.Group(); // cross-braces, ladder, roof and sandbagged rail
  hull(4.5, 0.9, 4.5, { f: 1.9, b: 1.9, s: 1.9 }, M.roof(), 0, 8.25, 0, d);
  for (const s of [-1, 1]) for (const r of [-1, 1]) {
    box(3.9, 0.12, 0.08, legM, 0, 1.4, s * 1.72, d).rotation.z = r * 0.62; box(0.08, 0.12, 3.9, legM, s * 1.72, 1.4, 0, d).rotation.x = r * 0.62;
    box(3.7, 0.12, 0.08, legM, 0, 3.75, s * 1.72, d).rotation.z = r * 0.5; box(0.08, 0.12, 3.7, legM, s * 1.72, 3.75, 0, d).rotation.x = r * 0.5;
    box(0.07, 5.6, 0.07, legM, r * 0.26, 2.7, 2.2 + s * 0.001, d);
  }
  for (const s of [-1, 1]) { box(3.4, 0.14, 0.14, legM, 0, 2.6, s * 1.6, d); box(0.14, 0.14, 3.4, legM, s * 1.6, 2.6, 0, d); box(4.2, 0.09, 0.26, legM, 0, 6.24, s * 1.92, d); box(0.26, 0.09, 4.2, legM, s * 1.92, 6.24, 0, d); }
  for (let i = 0; i < 13; i++) box(0.52, 0.05, 0.06, legM, 0, 0.35 + i * 0.4, 2.22, d);
  d.position.set(x, 0, z);
  w.addStatic(d);
  for (const [ox, oz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) w.addBox(x + ox, 6.2, z + oz, 0.12, 1.4, 0.12, legM, { collide: false });
  const spot = pointLight(g.scene, x - 2, 6.5, z, 0xfff2cc, 5, 20);
  return spot;
}
