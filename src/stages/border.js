// Stage 3 — The Border Dash: push down a cratered highway through waves, snipers and
// fortified roadblocks to reach the Ukrainian line and surrender.
import * as THREE from 'three';
import { M, windowOn, wall, crate, sandbags, barrel, tree, wreckCar, crater, tankTrap, concreteBlock, building, jersey, hesco, container, ruinHouse, busWreck, fireBarrel, powerLine, waveFlag, undergrowth, copse, forest, hang, free } from './common.js';
import { tallCover } from './barriers.js';
import { mat, box, hull, scorch, makeTruck, makeFlag, makeHumanoid, animateHumanoid } from '../core/models.js';
import { Weapon } from '../game/weapons.js';
import { audio } from '../core/audio.js';
import { settings } from '../core/input.js';
import { rand, pick, clamp } from '../core/util.js';

const V = (x, z, y = 0) => new THREE.Vector3(x, y, z);

export const border = {
  id: 'border',
  name: 'The Border Dash',
  subtitle: 'Highway to the contact line · Grey morning',
  intro: [
    'The Ural is dead in a ditch. Four kilometres of cratered highway separate you from the Ukrainian trenches.',
    'Between here and there: dug-in infantry, snipers in the ruins, drones overhead and two fortified roadblocks.',
    'Keep moving. Flank the guns. Smoke, flares or a ladder will deal with the snipers. Chain kills to call in the stolen mortar.',
    'When you reach the Ukrainian line, lower your weapon. You are not here to fight them. You are here to go home.',
  ],
  env: {
    sky: 0xaeb6bd, fog: 0xaeb6bd, fogNear: 40, fogFar: 260,
    skyLight: 0xe4ecf4, groundLight: 0x6a6e72, hemi: 1.15,
    sunColor: 0xfff2e0, sun: 1.25, sunDir: [0.5, 0.75, 0.35], ground: 0xc9cfd4, snow: true, earth: 0x5f5a42, earthAmount: 0.78,
    skyTop: 0x7a8898, clouds: 28, cloudColor: 0xdfe4e8, cloudOpacity: 0.9, cloudWind: [3.5, -1.5], flashBoost: 0.18,
  },
  mapColor: 'rgba(170,176,182,0.85)',
  grass: { area: [-42, -400, 42, 16], density: 2.6 },
  spawnYaw: 0,
  allyWeapon: (i) => (i === 2 ? 'rpk' : 'ak74'),
  lootBias: 1.6,
  ambushOk() { return this.phase < 2; }, // no jump scares on the final run to surrender
  snowWind: 1.2,

  droneRaids: { first: 12, every: () => [18, 28], size: () => [3, 5] },

  loadout(p) {
    p.weapons = [new Weapon('ak74', { reserve: 180, att: { optic: true } }), new Weapon('mp133'), new Weapon('rpg', { reserve: 2 })];
    p.cur = 0;
    p.molotovs = 2;
    p.flares = 2;
    p.smokes = 2;
  },

  label(g) {
    const front = this.front ?? 0;
    return `${Math.max(0, Math.round(-front))} / 415 M`;
  },

  build(g) {
    const w = g.world;
    const S = g.scene;
    this.front = 0;
    this.phase = 0;
    this.done = this.warned = false; // or a replay could never surrender
    this.waves = [];
    // Road
    w.addBox(0, -0.02, -210, 14, 0.04, 470, M.asphalt(), { collide: false });
    for (let z = 10; z > -420; z -= 12) w.addBox(0, 0.0, z, 0.18, 0.02, 3, mat(0xd8d8d0), { collide: false });
    g.mapFeatures.push({ x: 0, z: -210, w: 14, d: 470, color: 'rgba(60,62,66,0.95)' });
    // Bounds
    w.addCollider(-44, 0, -440, -42, 6, 20);
    w.addCollider(42, 0, -440, 44, 6, 20);
    w.addCollider(-44, 0, 18, 44, 6, 20);
    w.addCollider(-44, 0, -442, 44, 6, -440);
    // Tree lines
    for (let z = 15; z > -435; z -= rand(4, 8)) {
      tree(w, -rand(33, 41), z, rand(1.2, 2.0));
      tree(w, rand(33, 41), z, rand(1.2, 2.0));
    }
    // The crashed Ural at the start
    const ural = makeTruck(0x56603e, false);
    ural.position.set(5, 0, 12); ural.rotation.set(0, 0.6, 0.12);
    scorch(ural, 0.5);
    S.add(ural);
    w.addCollider(2.5, 0, 8, 7.5, 2.6, 16);
    this.smokeSrc = [V(5, 10, 2)];

    // ---------- Section A: cover field ----------
    const cover = [
      () => wreckCar(w, -4, -28, 0.3), () => crater(w, 6, -36, 3.5), () => concreteBlock(w, -10, -44, 3),
      () => crater(w, -6, -58, 4), () => wreckCar(w, 7, -66, -0.4, 0x3a3530), () => sandbags(w, -14, -72, 5),
      () => concreteBlock(w, 12, -82, 3), () => crater(w, 0, -90, 3), () => wreckCar(w, -9, -100, 1.6),
      () => tankTrap(w, 4, -108), () => tankTrap(w, -3, -112), () => sandbags(w, 15, -118, 4),
      () => crater(w, -16, -125, 3.5), () => concreteBlock(w, 6, -128, 2.5, false),
    ];
    cover.forEach((f) => f());
    for (let i = 0; i < 10; i++) { const x = rand(-28, 28), z = rand(-20, -135); if (Math.abs(x) > 8) crater(w, x, z, rand(2, 3.5)); }
    // Dug-in first line
    sandbags(w, -6, -84, 6); sandbags(w, 8, -88, 5); sandbags(w, -18, -92, 4);
    this.spawnGroup(g, [['rifleman', -6, -86], ['rifleman', -4, -86.5], ['gunner', 8, -90], ['rifleman', -18, -94], ['officer', 2, -98], ['rocketeer', 12, -100]], 'idle');
    g.spawnDrone(V(0, -60, 18));
    g.spawnPickup('ammo', V(-10, -45.5), null, { permanent: true });
    g.spawnPickup('flarekit', V(13, -84), null);

    // ---------- Fortified roadblock 1 (z = -150) ----------
    for (const [x0, x1] of [[-24, -9], [-7, -2.6], [2.6, 7], [9, 24]]) wall(w, x0, -150, x1, -150, 2.2, 0.8, M.concrete());
    this.buildBunker(g, 0, -150, 'bunker1');
    sandbags(w, -15, -156, 4); sandbags(w, 15, -156, 4);
    this.ruin(g, -29, -172, 'sniperA');
    this.spawnGroup(g, [['rifleman', -12, -153], ['rifleman', 12, -153], ['gunner', -16, -158], ['rifleman', 16, -158], ['officer', -4, -160], ['rocketeer', 6, -160]], 'idle');
    g.spawnPickup('fuel', V(-19, -148), null, { permanent: true });

    // ---------- Section B ----------
    const coverB = [
      () => wreckCar(w, 5, -182, 0.2), () => crater(w, -6, -190, 4), () => concreteBlock(w, 10, -198, 3),
      () => sandbags(w, -10, -206, 5), () => wreckCar(w, -3, -220, -1.4, 0x3a3530), () => crater(w, 8, -228, 3.5),
      () => tankTrap(w, -12, -236), () => concreteBlock(w, 2, -244, 3), () => crater(w, -8, -256, 3),
      () => wreckCar(w, 9, -262, 1.2), () => sandbags(w, -2, -272, 5), () => concreteBlock(w, -14, -280, 2.5, false),
      () => crater(w, 12, -286, 4), () => tankTrap(w, 3, -292),
    ];
    coverB.forEach((f) => f());
    for (let i = 0; i < 12; i++) { const x = rand(-28, 28), z = rand(-170, -300); if (Math.abs(x) > 8) crater(w, x, z, rand(2, 3.5)); }
    this.ruin(g, 29, -240, 'sniperB');
    this.ruin(g, -27, -292, 'sniperC');
    // Each ruin is a detour with a man waiting inside, and better gear than the road.
    for (const [x, z] of [[-29, -172], [29, -240], [-27, -292]]) {
      g.spawnPickup('part', V(x - 2, z - 2), 'drum', { permanent: true });
      g.spawnPickup('ammo', V(x + 2, z - 2.4), null, { permanent: true });
      g.spawnPickup('weapon', V(x, z - 1), new Weapon('rpg', { reserve: 1 }), { permanent: true });
      g.spawnEnemy('breacher', V(x + (x < 0 ? 1 : -1), z + 1), { yaw: x < 0 ? -Math.PI / 2 : Math.PI / 2 });
    }
    // Smoke, a little before each nest comes into play.
    for (const [x, z] of [[-10, -130], [12, -196], [-12, -252], [8, -298]]) g.spawnPickup('smoke', V(x, z), null, { permanent: true });
    // Supply cache before the final barricade
    w.addBox(6, 0, -301, 2.4, 0.9, 1.2, M.ammoCrate(), { material: 'wood' });
    g.addInteractable({
      pos: V(6, -300), radius: 2.4, key: 'rpgcache',
      text: (p) => ((p._cacheT || 0) > g.time ? `Cache restocking… ${Math.ceil(p._cacheT - g.time)}s` : '{key} Take RPG rockets + ammo from the cache'),
      action: (p) => {
        if ((p._cacheT || 0) > g.time) return;
        p._cacheT = g.time + 5;
        if (!p.weapons[2]) p.giveWeapon(new Weapon('rpg', { reserve: 2 }));
        else p.weapons[2].addAmmo(2);
        for (const wp of p.weapons) if (wp && !wp.def.melee && wp.def.slot !== 2) wp.addAmmo(Math.ceil(wp.def.reserveMax * 0.4));
        audio.play('pickup', null, 0.6);
        g.popup('+2 RPG rockets, ammo topped up', p, 'ammo');
      },
    });
    g.worldMarkers.push({ pos: V(6, -301), cls: 'bench', label: 'RPG CACHE', y: 2 });
    g.spawnPickup('flarekit', V(4, -298), null, { permanent: true });

    // ---------- Final barricade (z = -320) ----------
    wall(w, -42, -320, -8, -320, 2.8, 1.0, M.concrete(), { gaps: [{ at: -34, w: 2.4 }] });
    this.crackedWall(g, -34, -320);
    wall(w, 8, -320, 42, -320, 2.8, 1.0, M.concrete());
    const gateMeshes = [];
    for (let i = 0; i < 4; i++) {
      const x = -6 + i * 4;
      const c = w.addBox(x, 0, -320, 4, 2.8, 1.2, i % 2 ? M.concreteDark() : mat(0xa83a2a, { rough: 0.8, edge: 0.4, surf: 'block' }), { hp: 650, group: 'gate2', explosiveOnly: true, onDestroy: (game) => this.onBarricade(game) });
      gateMeshes.push(c.mesh);
      // Footing, cap and steel straps. Children of the block, so they go when it is blown.
      hull(4.0, 0.4, 1.7, { f: 0.22, b: 0.22 }, M.block(), 0, -1.2, 0, c.mesh);
      hull(3.9, 0.2, 1.3, { f: 0.3, b: 0.3, s: 0.12 }, M.block(), 0, 1.49, 0, c.mesh);
      for (const x2 of [-1.2, 1.2]) { box(0.14, 2.6, 1.28, M.rust(), x2, 0, 0, c.mesh); hull(0.1, 0.4, 0.1, { f: 0.04, b: 0.04, s: 0.04 }, M.rust(), x2, 1.75, 0, c.mesh); }
    }
    for (let x = -36; x <= 36; x += 6) if (Math.abs(x) > 9 && x !== -36) tankTrap(w, x, -314);
    sandbags(w, -12, -308, 6); sandbags(w, 12, -308, 6); sandbags(w, 0, -306, 4);
    this.watchPlatform(g, -24, -323); this.watchPlatform(g, 24, -323);
    this.finalDefenders = this.spawnGroup(g, [
      ['rifleman', -12, -310], ['rifleman', -10, -310], ['gunner', 12, -310], ['rifleman', 14, -310],
      ['rocketeer', 0, -308], ['officer', -4, -312],
    ], 'idle');
    this.finalDefenders.push(g.spawnEnemy('mg', V(-24, -323, 3.3), { yaw: Math.PI, static: true, sight: 110 }));
    this.finalDefenders.push(g.spawnEnemy('sniper', V(24, -323, 3.3), { yaw: Math.PI }));

    // ---------- No-man's land & the Ukrainian line ----------
    for (let i = 0; i < 14; i++) crater(w, rand(-30, 30), rand(-330, -395), rand(2, 4.5));
    tallCover(w, [['t', -8, -338], ['s', 7, -346], ['h', 0, -362], ['t', 9, -380], ['s', -14, -374], ['t', 0, -376]]);
    for (let i = 0; i < 6; i++) { const x = rand(-25, 25), z = rand(-340, -390); if (free(w, x - 1.5, z - 1.5, x + 1.5, z + 1.5)) tankTrap(w, x, z); }
    for (const [x0, x1] of [[-36, -3], [3, 36]]) sandbags(w, (x0 + x1) / 2, -415, x1 - x0, true, 1.3);
    wall(w, -36, -422, 36, -422, 1.4, 0.6, M.woodDark());
    const flagU = makeFlag([0x0057b7, 0xffd700]);
    flagU.position.set(-5, 0, -417); S.add(flagU);
    waveFlag(w, flagU);
    const flagW = makeFlag([0xffffff, 0xffffff]);
    flagW.position.set(5, 0, -417); S.add(flagW);
    waveFlag(w, flagW);
    this.friendlies = [];
    for (const x of [-10, -6, 7, 12]) {
      const m = makeHumanoid({ skin: pick([0xe0bfa3, 0xc9a184, 0xd9b49a]), top: 0x56613d, pants: 0x4a5236, hat: 'helmet', hatColor: 0x56613d, vest: 0x3f4a2e, face: 'smile', sleeves: 'long' });
      m.position.set(x, 0, -417.5);
      S.add(m);
      this.friendlies.push(m);
    }
    this.surrenderZ = -398;
    g.addInteractable({
      pos: V(0, -404), radius: 12, hold: 2.5, key: 'surrender',
      text: '{key} Hold — lower your weapon and surrender',
      enabled: () => this.phase >= 2,
      action: (p) => this.surrender(g, p),
    });

    // ---------- Extra cover & set dressing ----------
    const CC = container.colors;
    // Section A
    container(w, 18, -40, false, CC[0]);
    container(w, -20, -60, true, CC[1]);
    container(w, 22, -104, false, CC[2]); container(w, 22, -104, false, CC[3], 2.6);
    busWreck(w, 12, -30);
    ruinHouse(w, -22, -30, 7, 6); ruinHouse(w, 20, -70, 7, 6); ruinHouse(w, -24, -118, 8, 6);
    jersey(w, 5, -20, 3); jersey(w, -6, -52, 3); jersey(w, 10, -58, 3, false); jersey(w, -2, -76, 3);
    jersey(w, 16, -96, 3); jersey(w, -12, -132, 3); jersey(w, 2, -138, 3);
    hesco(w, -26, -80, 3, false); hesco(w, 26, -128, 3);
    // Section B
    container(w, -20, -185, false, CC[4]);
    container(w, 20, -215, true, CC[0]); container(w, 20, -215, true, CC[2], 2.6);
    container(w, -18, -262, true, CC[3]);
    ruinHouse(w, 18, -180, 7, 6); ruinHouse(w, -22, -225, 7, 7); ruinHouse(w, 16, -282, 8, 6);
    jersey(w, -4, -170, 3); jersey(w, 14, -232, 3, false); jersey(w, -8, -250, 3); jersey(w, 6, -212, 3); jersey(w, 12, -292, 3);
    hesco(w, -26, -200, 3, false); hesco(w, 24, -262, 3, false);
    busWreck(w, -16, -298, true);
    // No-man's land: scraps of cover for the final sprint
    hesco(w, -14, -360, 3); hesco(w, 14, -372, 3); jersey(w, 0, -350, 3); jersey(w, -6, -388, 3);
    container(w, -22, -385, true, CC[4]);
    // Tall enough to stand behind, all the way up. Kept off x = ±4, where the reinforcement trucks drive.
    tallCover(w, [
      ['t', 0, -24], ['s', -9, -37], ['h', 9.5, -48], ['s', 0, -64], ['t', -11, -78], ['h', 12.5, -76], ['t', 9.5, -106],
      ['h', -15, -109], ['t', 0, -121], ['s', -9, -122], ['t', 12, -138], ['s', -12, -142],
      ['t', 0, -166], ['h', 10, -170], ['t', -9, -178], ['s', 0, -193], ['t', -12, -198], ['h', 11, -222], ['t', 0, -233],
      ['s', -10, -228], ['t', 9, -249], ['h', -9, -266], ['t', 0, -284], ['s', 10, -276], ['t', -9, -289],
      ['t', 18, -302], ['s', -7.5, -302],
    ]);
    // Power lines along both verges
    powerLine(w, 9.5, 10, -300); powerLine(w, -9.5, 10, -300);
    // Scattered trees and scrub on the verges, deep forest beyond the edge of the map
    const verge2 = (a, b) => (Math.random() < 0.5 ? -1 : 1) * rand(a, b);
    copse(w, 34, () => [verge2(13, 31), rand(-300, 4)]);
    copse(w, 6, () => [verge2(14, 31), rand(-392, -332)], 0.7, 1.1);
    undergrowth(w, settings.lowQuality ? 70 : 170, () => [verge2(8.5, 40), rand(-398, 12)]);
    forest(w, settings.lowQuality ? 80 : 190, () => [verge2(44, 78), rand(-445, 26)], 1.3, 2.4);
    // Burning wrecks: flames + smoke columns
    for (const [x, z] of [[-6, -30], [14.2, -36], [19.2, -108], [2.8, -185.5], [-1, -222.5], [11.5, -264.5]]) fireBarrel(w, x, z);
    this.smokeSrc.push(V(-4, -28, 1.6), V(7, -66, 1.6), V(-9, -100, 1.6), V(12, -30, 2.6), V(5, -182, 1.6), V(-3, -220, 1.6), V(9, -262, 1.6), V(-16, -298, 2.6));

    // Spawns & nav
    g.spawnPoints = [V(-1.5, 2), V(1.5, 2), V(-3.5, 4), V(3.5, 4)];
    w.buildNav(-43, 43, -441, 19, 1);
    g.setObjective({ text: 'Push up the highway', sub: 'Break the dug-in line. Flank wide — you are outnumbered.', pos: V(0, -150), markerLabel: 'ROADBLOCK' });
    g.alarm = true;
    g.reinf.active = true;
    g.reinf.interval = 36;
    g.reinf.timer = 30;
    g.reinf.spawn = (game) => this.reinforce(game);
  },

  spawnGroup(g, list, state) {
    return list.map(([t, x, z]) => g.spawnEnemy(t, V(x, z), { state, yaw: Math.PI + rand(-0.5, 0.5), crouch: t === 'gunner' }));
  },

  buildBunker(g, x, z, gid) {
    const w = g.world;
    const m = M.concreteDark();
    const opts = { hp: 900, group: gid, explosiveOnly: true, onDestroy: (game) => { if (this.bunkerMG && !this.bunkerMG.dead) game.killEnemy(this.bunkerMG, null, { explosive: true }); } };
    w.addBox(x, 0, z + 1.6, 5.2, 1.15, 0.5, m, opts); // front low wall (slit above)
    w.addBox(x, 1.65, z, 5.6, 0.45, 3.8, m, opts); // roof
    w.addBox(x - 2.55, 0, z, 0.5, 1.65, 3.2, m, opts);
    w.addBox(x + 2.55, 0, z, 0.5, 1.65, 3.2, m, opts);
    w.addBox(x - 1.6, 0, z - 1.6, 2.0, 1.65, 0.5, m, opts);
    w.addBox(x + 1.6, 0, z - 1.6, 2.0, 1.65, 0.5, m, opts);
    // Sloped earth-banked roof, corner blocks and a step under the slit; they hang off the roof slab.
    const top = w.colliders.find((c) => c.group === gid && c.min.y > 1.6).mesh, dy = -1.875;
    hull(5.9, 0.42, 4.1, { f: 0.9, b: 0.9, s: 1.0 }, M.block(), 0, 2.31 + dy, 0, top);
    hull(5.2, 0.16, 0.5, { b: 0.3 }, M.block(), 0, 1.22 + dy, 1.7, top);
    for (const s of [-1, 1]) for (const q of [-1, 1]) hull(0.8, 1.7, 0.8, { f: 0.14, b: 0.14, s: 0.14 }, M.block(), s * 2.6, 0.85 + dy, q * 1.55, top);
    hull(5.4, 0.42, 0.9, { b: 0.34 }, M.block(), 0, 0.21 + dy, 1.75, top);
    for (const s of [-1, 1]) box(0.16, 0.5, 0.16, M.rust(), s * 1.5, 2.75 + dy, -0.6, top); // vents
    this.bunkerMG = g.spawnEnemy('mg', V(x, z + 0.6), { yaw: Math.PI, static: true, sight: 110 });
    g.worldMarkers.push({ pos: V(x, z), cls: 'warn', label: 'MG BUNKER', y: 3 });
  },

  ruin(g, x, z, id) {
    const w = g.world;
    const m = M.brick();
    // Two-storey shell with a sniper perch at y=3.3
    wall(w, x - 4, z - 4, x + 4, z - 4, 6, 0.4, m, { gaps: [{ at: x + 1, w: 1.6 }], lintel: 2.4 });
    wall(w, x - 4, z + 4, x + 4, z + 4, 3.3, 0.4, m, { gaps: [{ at: x - 1, w: 1.8 }], lintel: 2.4 });
    wall(w, x - 4, z - 4, x - 4, z + 4, 5, 0.4, m);
    wall(w, x + 4, z - 4, x + 4, z + 4, 4.2, 0.4, m, { gaps: [{ at: z, w: 1.8 }], lintel: 2.4 });
    w.addBox(x, 3.1, z, 8, 0.25, 8, M.concreteDark(), { blocksMove: true, nav: false });
    // parapet on the open side
    w.addBox(x, 3.35, z + 3.9, 8, 0.9, 0.3, m);
    windowOn(w, x - 4, 1.7, z - 0.4, false, 0.4, { style: 'boards' }); windowOn(w, x + 2.6, 1.7, z + 4, true, 0.4, { style: 'boards', w: 0.9 });
    const room = [x - 4, z - 4, x + 4, z + 4], o = { t: 0.4 }, flip = Math.abs(z) % 4 > 1;
    hang(w, room, 'n', flip ? 'dawn' : 'order', x - 1.8, 1.7, 1.4, o); hang(w, room, 'w', 'fist', z + 2, 1.7, 1.5, o);
    hang(w, room, 'e', flip ? 'armour' : 'sky', z - 2.4, 1.7, 1.5, o); hang(w, room, 's', 'motherland', x - 2.9, 1.6, 1.4, o);
    // Ladder by the east wall, up through a hatch behind the sniper.
    const lad = new THREE.Group(), lm = M.woodDark();
    for (const s of [-1, 1]) box(0.08, 4.3, 0.08, lm, 0, 2.15, s * 0.28, lad);
    for (let i = 0; i < 10; i++) box(0.06, 0.05, 0.56, lm, 0, 0.35 + i * 0.42, 0, lad);
    lad.position.set(x + 3.6, 0, z + 1.9); w.addStatic(lad);
    for (const y of [3.06, 3.37]) w.addBox(x + 3.2, y, z + 1.9, 1.1, 0.02, 1.1, mat(0x14130f, { rough: 1 }), { collide: false });
    g.snipers.ladder(V(x + 3.1, z + 1.9), V(x + 2.9, z + 0.7, 3.36));
    // Face back down the highway (+Z), angled toward the road.
    const e = g.spawnEnemy('sniper', V(x + rand(-2, 2), z + 2.8, 3.36), { yaw: Math.PI + (x < 0 ? 0.38 : -0.38), static: true });
    g.worldMarkers.push({ pos: V(x, z, 3.3), cls: 'warn', label: 'SNIPER NEST', y: 5, hideWhen: () => e.dead, enemy: e });
    return e;
  },

  watchPlatform(g, x, z) {
    const w = g.world;
    for (const [ox, oz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) w.addBox(x + ox, 0, z + oz, 0.25, 3.3, 0.25, M.woodDark(), { material: 'wood' });
    w.addBox(x, 3.1, z, 3.4, 0.2, 3.4, M.plank(), { material: 'wood', nav: false });
    w.addBox(x, 3.3, z + 1.6, 3.4, 0.9, 0.15, M.plank(), { material: 'wood', nav: false });
    const d = new THREE.Group(), m = M.woodDark();
    for (const s of [-1, 1]) for (const r of [-1, 1]) { box(3.7, 0.1, 0.07, m, 0, 1.6, s * 1.5, d).rotation.z = r * 0.72; box(0.07, 0.1, 3.7, m, s * 1.5, 1.6, 0, d).rotation.x = r * 0.72; }
    for (const s of [-1, 1]) { box(0.1, 1.0, 0.1, m, s * 1.62, 3.7, -1.6, d); box(0.08, 0.09, 3.3, m, s * 1.62, 4.15, 0, d); box(0.06, 3.5, 0.06, m, s * 0.24, 1.7, -1.78, d); }
    for (let i = 0; i < 8; i++) box(0.5, 0.05, 0.06, m, 0, 0.35 + i * 0.4, -1.78, d);
    d.position.set(x, 0, z);
    w.addStatic(d);
    g.snipers.ladder(V(x, z - 2.5), V(x, z - 1.2, 3.31));
  },

  reinforce(g) {
    if (this.phase >= 2) return;
    const front = this.front;
    const stopZ = clamp(front - rand(55, 70), -300, -60);
    const x = pick([-4, 4]);
    const troops = ['rifleman', 'rifleman', pick(['gunner', 'rocketeer']), pick(['rifleman', 'officer'])];
    if (g.time > 200) troops.push('rifleman');
    // Trucks never start beyond the barricade wall.
    const startZ = Math.max(-312, stopZ - 120);
    g.spawnTransport([V(x, startZ), V(x, stopZ)], troops);
    if (g.drones.filter((d) => !d.dead && !d.fpv).length < 2 && front < -150) g.spawnDrone(V(rand(-20, 20), front - 40, 18));
  },

  // ------------------------------------------------------------------ checkpoints and progress
  snapshot() { return { phase: this.phase, warned: this.warned }; },
  resume(g, s) {
    this.warned = s.warned;
    this.front = g.checkpoint.pos.z;
    if (g.broken.has('gate2')) this.onBarricade(g);
    else if (s.phase === 1) this.phase = 0; // update() starts the second half again
  },
  progress(g) {
    const front = Math.min(...g.players.map((p) => p.pos.z));
    return { value: -front / 398, label: `${Math.max(1, Math.ceil(front + 398))} m from the Ukrainian line` };
  },

  /** A cracked block at the far west end, right under the machine gun. Dig through, no explosives needed. */
  crackedWall(g, x, z) {
    const w = g.world;
    const c = w.addBox(x, 0, z, 2.4, 2.4, 0.8, mat(0x77736a, { rough: 1, edge: 0.4, surf: 'block' }), { hp: 400, group: 'crack', explosiveOnly: true });
    w.addBox(x, 2.4, z, 2.4, 0.4, 1.0, M.concrete());
    const dark = mat(0x24221f, { rough: 1 });
    for (const [ox, oy, l, r] of [[-0.5, 1.5, 1.1, 0.9], [0.1, 0.9, 1.0, -0.7], [0.55, 1.6, 0.8, 0.5], [-0.3, 0.4, 0.7, 0.3]]) box(l, 0.05, 0.03, dark, ox, oy - 1.2, 0.41, c.mesh).rotation.z = r;
    crate(w, x + 1.9, z + 1.1, 0.8);
    g.addInteractable({
      pos: V(x, z + 1.2), radius: 2, hold: 5, key: 'crack', text: '{key} Hold: dig through the cracked block',
      enabled: () => !c.dead,
      action: (p) => { g.destroyCollider(c, p); g.noise(p.pos, 40, p); g.popup('Through the wall! Stay low', null, 'good'); },
    });
  },

  onBarricade(g) {
    if (this.phase >= 2) return;
    this.phase = 2;
    g.reinf.active = false;
    if (!g.resuming) { g.momentum.add(20, g.players[0]); g.pacing.save(); }
    g.popup('BARRICADE DOWN — RUN FOR THE LINE!', null, 'good');
    g.setObjective({ text: 'Reach the Ukrainian line', sub: 'Lower your weapon at the trenches — surrender, do not fight', pos: V(0, -404), markerLabel: 'SURRENDER HERE' });
    // A last chase squad pours out from behind.
    for (let i = 0; i < 5; i++) {
      const e = g.spawnEnemy(i === 0 ? 'gunner' : 'rifleman', V(rand(-20, 20), -250 + rand(-10, 10)), { state: 'alert' });
      e.lastKnown = V(0, -320);
    }
  },

  surrender(g, p) {
    if (this.done) return;
    this.done = true;
    for (const s of g.squad) { s.surrendered = true; s.surrender = true; }
    for (const e of g.enemies) if (!e.dead) { e.state = 'alert'; e.target = null; e.lastKnown = null; e.blind = 99; }
    audio.play('rally', null, 0.7);
    g.popup('Weapons down. Hands up. "Don\'t shoot — we surrender!"', null, 'good');
    g.complete('The Ukrainian soldiers lower their rifles. Someone throws you a blanket. You are prisoners of war now — and for the first time in months, you are safe.');
  },

  update(g, dt) {
    const alive = g.players.filter((p) => !p.dead);
    this.front = Math.min(...alive.map((p) => p.pos.z), 0);
    const lead = g.players[0].pos;
    for (const src of this.smokeSrc) {
      if (Math.abs(src.z - lead.z) < 140 && Math.random() < dt * 2.4) g.fx.smoke(src, [0.15, 0.15, 0.15], 1.6);
    }
    for (const m of g.worldMarkers) if (m.hideWhen && m.hideWhen() && !m.gone) { m.gone = true; g.worldMarkers.splice(g.worldMarkers.indexOf(m), 1); }
    // Friendlies idle animation
    for (const m of this.friendlies) animateHumanoid(m, { move: 0, t: g.time, aiming: false });

    if (this.phase === 0 && this.front < -140) {
      this.phase = 1;
      if (!g.checkpoint || g.checkpoint.stage.phase < 1) g.pacing.save();
      g.setObjective({ text: 'Break through to the final barricade', sub: 'Against snipers: smoke, scope flash or ladder. Blow the barricade with an RPG (rockets at the cache) or Stolen Mortar.', pos: V(0, -318), markerLabel: 'BARRICADE' });
      // Second-line waves
      this.spawnGroup(g, [['rifleman', -8, -205], ['rifleman', 10, -200], ['gunner', -2, -274], ['rifleman', 8, -262], ['rocketeer', -12, -238], ['officer', 4, -246]], 'alert');
      g.spawnDrone(V(10, -200, 20));
    }
    if (this.phase === 1 && this.front < -260 && !this.warned) {
      this.warned = true;
      g.popup('The barricade will only fall to explosives — RPG or Stolen Mortar', null, 'info');
    }
    // Squad passing through the hole in the barricade without blowing it (should not happen) — safety.
    if (this.phase < 2 && this.front < -322) this.onBarricade(g);
    if (this.phase >= 2) {
      // Once at the line, the trench is safe-ish: enemies far behind lose interest.
      for (const e of g.enemies) if (!e.dead && e.pos.z < -330 && e.state === 'combat') e.blind = 1;
    }
  },
};
