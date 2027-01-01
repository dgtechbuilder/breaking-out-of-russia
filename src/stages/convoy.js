// Stage 2 — Convoy Hijack: hold the stolen Ural while technicals chase you down the highway.
// The world scrolls past the truck (the truck stays near the origin), which keeps physics simple.
import * as THREE from 'three';
import { M, sandbags, jerseySegment, carShell, pitchedRoof } from './common.js';
import { steelPlate, tWallSlab } from './barriers.js';
import { makePlant, grassPatch, wind } from '../core/nature.js';
import { mat, box, cyl, hull, makeTruck, makeTree, mergeGroup, mergeInPlace } from '../core/models.js';
import { Weapon } from '../game/weapons.js';
import { Technical } from '../game/entities.js';
import { audio } from '../core/audio.js';
import { settings } from '../core/input.js';
import { rand, pick, clamp, damp, chance } from '../core/util.js';

const V = (x, z, y = 0) => new THREE.Vector3(x, y, z);
const _cs = new THREE.Vector3();
const BED_Y = 1.22;
const GOAL = 3300;
// Four lanes: the asphalt runs to ±ROAD, the Ural's centre stays within ±DRIVE.
const ROAD = 10.5, DRIVE = 8.9;
const LANE = ROAD / 2;
const LANES = [-1.5 * LANE, -0.5 * LANE, 0.5 * LANE, 1.5 * LANE];
const EDGE = 3.5; // how far the roadside moved out compared with the old two-lane road
const RESTOCK = 5; // seconds between ammo crate resupplies
const SLOTS = [[-0.7, 3.6], [0.7, 3.6], [-0.3, 1.5], [0.3, 1.5]]; // the back pair look out between the steel plates

export const convoy = {
  id: 'convoy',
  name: 'Convoy Hijack',
  subtitle: 'Highway M-03 · 40 km behind the line · Dusk',
  intro: [
    'You made it out of the camp in a stolen Ural. Every checkpoint between here and the front has your description.',
    'One of you drives. Everyone else hangs out of the back and keeps the pursuit off the truck.',
    'Technicals will ride your bumper and ram you. Killing the driver only buys time: shoot the engine or two tires and they crash.',
    'The road is cratered and littered with barriers. Whoever drives has to dodge them. If the Ural dies, so do you.',
    'Press [E] at the front of the bed to take the wheel. Press [E] again to climb back out.',
  ],
  env: {
    sky: 0x9a8a88, fog: 0x9a8a88, fogNear: 50, fogFar: 300,
    skyLight: 0xffd2b0, groundLight: 0x4a4a55, hemi: 1.0,
    sunColor: 0xffb070, sun: 1.7, sunDir: [-0.45, 0.32, -0.85], ground: 0xd7dbe0, snow: true, earth: 0x5f5c48, earthAmount: 0.6,
    skyTop: 0x4d5c84, sunGlow: 0xffa868, clouds: 24, cloudColor: 0xf2c4ac, cloudOpacity: 0.85, cloudWind: [0.6, 2], flashBoost: 0.15,
  },
  mapColor: 'rgba(200,205,210,0.6)',
  scrolling: true,
  rest: 12, // the road never stops for long
  spawnYaw: Math.PI,
  allyWeapon: (i) => (i === 3 ? 'rpk' : 'ak74'),
  snowDrift: 0,

  loadout(p) {
    p.weapons = [new Weapon('ak74', { reserve: 210 }), new Weapon('makarov'), new Weapon('rpg', { reserve: 3 })];
    p.cur = 0;
    p.molotovs = 2;
    p.flares = 1;
  },

  droneRaids: { first: 14, every: () => [16, 26], size: () => [2, 3] },

  label(g) { return `${(this.dist / 1000).toFixed(2)} / ${(GOAL / 1000).toFixed(1)} KM`; },

  build(g) {
    const w = g.world;
    const S = g.scene;
    this._scene = S;
    this.game = g;
    this.lampMat = this.barrierProto = this.holeProto = this.aiDriver = this.warnedTech = null;
    this.ramMsgT = 0; this.lastX = undefined;
    this.dist = 0;
    this.scenery = [];
    this.blocks = [];
    this.obstacles = [];
    this.potholes = [];
    this.supplies = []; this.nextSupply = 380; this.eventHold = 0;
    this.nextRow = 110; this.nextHole = 30; this.wander = 0; this.shove = 0;
    this.events = [
      { d: 80, fn: () => this.spawnTech(g, -1, false) },
      { d: 260, fn: () => this.spawnTech(g, 1, true) },
      { d: 480, fn: () => { g.spawnDrone(V(0, 30, 18)); this.spawnBlock(g, 'partial'); } },
      { d: 880, fn: () => { this.spawnTech(g, -1, false); this.spawnTech(g, 1, false); } },
      { d: 1150, fn: () => { this.spawnWreck(g, -2, -300); this.spawnWreck(g, 2.5, -360); } },
      { d: 1300, fn: () => { this.spawnBlock(g, 'full'); g.spawnDrone(V(-10, 20, 20)); } },
      { d: 1900, fn: () => { this.spawnTech(g, 1, true); this.spawnTech(g, -1, false); } },
      { d: 2200, fn: () => { this.spawnBlock(g, 'partial'); this.spawnTech(g, -1, true); } },
      { d: 2550, fn: () => { this.spawnTech(g, 1, false); this.spawnTech(g, -1, true); this.spawnTech(g, 1, false); g.spawnDrone(V(10, 20, 10)); } },
      { d: 2900, fn: () => { this.spawnWreck(g, 1.5, -320); this.spawnBlock(g, 'partial'); } },
    ];

    // Drop the snow plane well below the asphalt: nearly level, the two flickered and the road vanished.
    g.groundMesh.position.y = -0.05;
    // Road (static — it is uniform along Z)
    w.addBox(0, -0.02, -600, ROAD * 2, 0.04, 2000, M.asphalt(), { collide: false });
    const lineM = mat(0xe8e8e0, { rough: 0.8 });
    w.addBox(-ROAD + 0.4, 0.01, -600, 0.15, 0.02, 2000, lineM, { collide: false });
    w.addBox(ROAD - 0.4, 0.01, -600, 0.15, 0.02, 2000, lineM, { collide: false });
    for (const x of [-0.16, 0.16]) w.addBox(x, 0.01, -600, 0.12, 0.02, 2000, lineM, { collide: false }); // double centre line
    w.addBox(-8.5 - EDGE, 0, -600, 2.5, 0.5, 2000, M.snow(), { collide: false });
    w.addBox(8.5 + EDGE, 0, -600, 2.5, 0.5, 2000, M.snow(), { collide: false });
    g.mapFeatures.push({ x: 0, z: -600, w: ROAD * 2, d: 2000, color: 'rgba(50,52,56,0.95)' });
    // Scrolling dashes, poles, trees and roadside clutter. Repeating pieces are merged into
    // long strips so the whole roadside costs a few dozen draw calls.
    for (let k = 0; k < 5; k++) {
      const strip = new THREE.Group();
      for (let i = 0; i < 10; i++) for (const x of [-LANE, LANE]) box(0.18, 0.02, 3, lineM, x, 0.015, -i * 12, strip);
      this.addScenery(mergeGroup(strip), 0, -k * 120 + 60, 600, false, 70 + 108);
    }
    for (let i = 0; i < 16; i++) {
      const pole = new THREE.Group();
      cyl(0.1, 0.12, 7, M.woodDark(), 6, 0, 3.5, 0, pole);
      box(1.6, 0.1, 0.1, M.woodDark(), 0, 6.6, 0, pole);
      for (const s of [-1, 1]) { box(0.8, 0.06, 0.06, M.woodDark(), s * 0.33, 6.33, 0.07, pole).rotation.z = s * 0.62; cyl(0.05, 0.07, 0.16, mat(0x7a8a84, { rough: 0.3 }), 7, s * 0.68, 6.72, 0, pole); }
      this.addScenery(mergeGroup(pole), (i % 2 ? 1 : -1) * (9.6 + EDGE), -i * 40 + 60, 640);
    }
    for (let k = 0; k < 6; k++) {
      const strip = new THREE.Group();
      for (let i = 0; i < 34; i++) {
        const side = i % 2 ? 1 : -1;
        const t = makeTree(rand(1.1, 2.2), true);
        t.rotation.y = rand(0, 6);
        t.position.set(side * rand((i < 10 ? 12 : 20) + EDGE, 75 + EDGE), 0, -i * 3.08);
        strip.add(t);
      }
      for (let i = 0; i < 16; i++) {
        const p = makePlant(pick(['bush', 'bush', 'rock', 'stump']), rand(0.5, 1.1), true);
        p.position.set((i % 2 ? 1 : -1) * (EDGE + rand(10.5, 24)), 0, -rand(0, 105)); p.rotation.y = rand(0, 6);
        strip.add(p);
      }
      // Roadside grass travels with its strip.
      const tufts = Array.from({ length: settings.lowQuality ? 350 : 1300 }, (_, i) => [(i % 2 ? 1 : -1) * (EDGE + 10 + rand(0, 1) ** 1.7 * 20), -rand(0, 105), rand(0.8, 1.5)]);
      this.addScenery(grassPatch(tufts), 0, -k * 105 + 60, 630, false, 70 + 105);
      this.addScenery(mergeGroup(strip), 0, -k * 105 + 60, 630, true, 70 + 105);
    }
    this.chimneys = [];
    for (let i = 0; i < 6; i++) {
      const hut = new THREE.Group();
      const brick = i % 2, trim = M.timber(), post = M.woodDark(), lit = mat(0xffc870, { emissive: 0xffb050, ei: 1.2 });
      box(6, 3, 5, brick ? M.brick() : M.wood(), 0, 1.5, 0, hut);
      hull(6.3, 0.4, 5.3, { f: 0.1, b: 0.1, s: 0.1 }, M.block(), 0, 0.2, 0, hut); // footing
      for (const x of [-3, 3]) for (const z of [-2.5, 2.5]) box(0.26, 3, 0.26, brick ? M.brick() : post, x, 1.5, z, hut);
      box(6.7, 0.12, 5.7, post, 0, 3.02, 0, hut);
      pitchedRoof(hut, 0, 3.08, 0, 6.9, 5.9, { rise: 1.7, pipe: false });
      box(0.62, 2.2, 0.62, M.brick(), 1.6, 4.3, 1, hut); // chimney
      hull(0.8, 0.16, 0.8, { f: 0.1, b: 0.1, s: 0.1 }, M.block(), 1.6, 5.45, 1, hut);
      for (const [x, z, side] of [[-1.4, -2.52, 0], [-3.02, 0.4, 1], [3.02, 0.4, 1]]) { // lit windows with frames and shutters
        const v = new THREE.Group();
        box(1.1, 1.1, 0.06, lit, 0, 0, 0, v);
        for (const s of [-1, 1]) { box(0.1, 1.3, 0.14, trim, s * 0.58, 0, 0, v); box(1.3, 0.1, 0.14, trim, 0, s * 0.58, 0, v); box(0.5, 1.2, 0.06, post, s * 0.92, 0, 0, v).rotation.y = s * 0.2; }
        box(0.06, 1.1, 0.1, trim, 0, 0, 0, v); box(1.1, 0.06, 0.1, trim, 0, 0.12, 0, v);
        v.position.set(x, 1.7, z); if (side) v.rotation.y = Math.PI / 2;
        hut.add(v);
      }
      box(1.0, 2.0, 0.06, post, 1.6, 1.25, -2.54, hut); // door, porch and steps
      for (const s of [-1, 1]) { box(0.12, 2.2, 0.12, trim, 1.6 + s * 0.56, 1.3, -2.56, hut); box(0.12, 2.3, 0.12, trim, 1.6 + s * 0.85, 1.35, -3.5, hut); }
      box(1.24, 0.14, 0.14, trim, 1.6, 2.34, -2.56, hut);
      hull(2.2, 0.35, 1.3, { f: 0.9, s: 0.1 }, M.roof(), 1.6, 2.68, -3.05, hut);
      box(1.9, 0.24, 1.2, trim, 1.6, 0.16, -3.1, hut); box(1.2, 0.12, 0.4, trim, 1.6, 0.06, -3.85, hut);
      const m = mergeGroup(hut);
      this.addScenery(m, (i % 2 ? 1 : -1) * rand(22, 40), -i * 105 + 20, 630, true);
      this.chimneys.push(m);
    }
    // Wrecks, barriers, billboards and a knocked-out tank on the verges.
    const verge = (i) => (i % 2 ? 1 : -1);
    for (let i = 0; i < 6; i++) {
      const w2 = new THREE.Group();
      carShell(w2, pick([0x3a332e, 0x4a4038, 0x5a4636]));
      w2.rotation.set(0, rand(-0.3, 0.3), verge(i) * rand(0.05, 0.25));
      this.addSolid(g, mergeGroup(w2), verge(i) * (EDGE + rand(10.5, 15)), -i * 100 - 30, 600, [1.0, -2.1, 2.1, 1.5]);
    }
    for (let i = 0; i < 10; i++) {
      const j = new THREE.Group();
      if (i % 2) { // every other one is tall enough to hide a man standing up
        for (let k = 0; k < 3; k++) tWallSlab(j, k * 1.5, 1.5);
      } else for (let k = 0; k < 3; k++) {
        jerseySegment(1.46, M.concrete(), k * 1.5, j);
        box(1.46, 0.06, 0.31, mat(k % 2 ? 0xd8d4c8 : 0xb03a2a, { edge: 0.55, surf: 'metal' }), k * 1.5, 0.95, 0, j);
      }
      j.rotation.y = Math.PI / 2 + rand(-0.08, 0.08);
      // Long side along the road, running from its origin towards -z.
      this.addSolid(g, mergeGroup(j), verge(i + 1) * (EDGE + rand(9.2, 10.5)), -i * 61 - 10, 610, [0.35, -3.75, 0.75, i % 2 ? 2.4 : 1.2]);
    }
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Group();
      box(0.25, 5, 0.25, M.woodDark(), -2.2, 2.5, 0, b);
      box(0.25, 5, 0.25, M.woodDark(), 2.2, 2.5, 0, b);
      box(5.6, 2.6, 0.15, mat(pick([0x2f5a8a, 0xb5642a, 0x8a3a2a, 0x3f6b45]), { edge: 0.8, surf: 'metal' }), 0, 4.6, 0, b);
      for (const s of [-1, 1]) { box(5.8, 0.12, 0.22, M.woodDark(), 0, 4.6 + s * 1.33, 0, b); box(0.12, 2.78, 0.22, M.woodDark(), s * 2.86, 4.6, 0, b); box(0.14, 4.6, 0.14, M.woodDark(), s * 2.2, 2.1, 0.95, b).rotation.x = -0.42; }
      box(4.4, 0.12, 0.12, M.woodDark(), 0, 1.6, 0.05, b);
      box(4.6, 0.5, 0.17, mat(0xe8e2d0, { edge: 0.6 }), 0, 4.9, 0, b);
      box(3.0, 0.3, 0.17, mat(0xe8e2d0, { edge: 0.6 }), -0.6, 4.1, 0, b);
      b.rotation.y = verge(i) * 0.35;
      this.addScenery(mergeGroup(b), verge(i) * (EDGE + rand(14, 18)), -i * 150 - 80, 600, true);
    }
    for (let i = 0; i < 2; i++) {
      const tk = new THREE.Group();
      const tm = mat(0x4a5238, { rough: 0.8, edge: 0.6, surf: 'metal' }), soot = mat(0x24211e, { edge: 0.5, surf: 'metal' });
      hull(2.3, 0.75, 6.6, { f: 0.5, b: 0.3 }, tm, 0, 0.75, 0, tk);
      hull(3.5, 0.42, 6.5, { f: 1.5, b: 0.35, s: 0.3 }, tm, 0, 1.33, 0.05, tk); // sloped glacis
      for (const s of [-1, 1]) {
        hull(0.62, 0.38, 6.3, { f: -0.25, b: -0.25 }, soot, s * 1.45, 0.26, 0, tk); hull(0.62, 0.5, 6.8, { f: 0.35, b: 0.35 }, soot, s * 1.45, 0.7, 0, tk); // tracks
        for (let k = 0; k < 6; k++) { const w = cyl(0.36, 0.36, 0.12, M.rust(), 12, s * 1.78, 0.42, -2.35 + k * 0.94, tk); w.rotation.z = Math.PI / 2; }
        box(0.7, 0.06, 6.3, tm, s * 1.5, 1.1, 0.1, tk);
        for (let k = 0; k < 3; k++) box(0.5, 0.26, 1.2, tm, s * 1.5, 1.28, -0.6 + k * 1.35, tk); // stowage
      }
      const tur = new THREE.Group(); tur.position.set(0, 1.72, 0.4); tur.rotation.set(0.1, rand(-1, 1), 0.15); tk.add(tur);
      hull(2.7, 0.62, 2.8, { f: 0.8, b: 0.5, s: 0.55 }, tm, 0, 0.1, 0, tur);
      box(0.7, 0.42, 0.5, tm, 0, 0.05, -1.35, tur);
      cyl(0.34, 0.38, 0.2, tm, 10, 0.4, 0.5, 0.3, tur); cyl(0.3, 0.3, 0.06, soot, 10, -0.4, 0.45, 0.35, tur).rotation.x = 0.9; // hatches, one blown open
      for (let k = 0; k < 4; k++) for (const s of [-1, 1]) box(0.34, 0.24, 0.3, tm, s * (0.65 + k * 0.17), 0.12, -1.05 + k * 0.3, tur).rotation.y = s * 0.5; // armour bricks
      const gun = cyl(0.085, 0.11, 4.2, soot, 10, 0, 0.02, -3.2, tur); gun.rotation.x = Math.PI / 2 - 0.12;
      const ev = cyl(0.15, 0.15, 0.6, soot, 10, 0, -0.06, -3.6, tur); ev.rotation.x = Math.PI / 2 - 0.12;
      tk.rotation.set(0, rand(-0.25, 0.25), verge(i) * 0.08);
      this.addSolid(g, mergeGroup(tk), verge(i) * (EDGE + rand(16, 24)), -i * 300 - 180, 600, [1.9, -3.4, 3.4, 1.9]);
    }
    for (let i = 0; i < 12; i++) {
      const post = new THREE.Group();
      box(0.14, 1.1, 0.14, mat(0xe8e8e0, { edge: 0.6 }), 0, 0.55, 0, post);
      box(0.15, 0.2, 0.15, mat(0xb03a2a, { edge: 0.6 }), 0, 0.95, 0, post);
      this.addScenery(mergeGroup(post), verge(i) * (EDGE + 8.2), -i * 50 - 5, 600);
    }

    // ---------- Our truck ----------
    const model = makeTruck(0x56603e, false, true);
    S.add(model);
    const truck = {
      pos: V(LANES[2], 0), vel: V(0, 0), vx: 0, bounce: 0, bounceV: 0, roll: 0, rollV: 0, speed: 0, hp: 1000, maxHp: 1000, friendly: true, model, team: 'squad',
      damage: (n, src, explosive) => {
        if (truck.dead) return;
        const k = explosive ? 0.2 : src ? 0.15 : 1;
        truck.hp -= n * k;
        truck.hitT = 0.2;
        if (truck.hp <= 0 && !g.over && !truck.dead) {
          truck.hp = 0;
          truck.dead = true;
          g.explode(V(truck.pos.x, 0, -1, 1.5), { radius: 4, dmg: 50, owner: null, fx: 2.5 });
          g.fail('The Ural was destroyed.');
        }
      },
    };
    g.truck = truck;
    this.truck = truck;
    // Colliders relative to truck X (bx = offset)
    this.tc = [];
    const tcol = (x0, y0, z0, x1, y1, z1, opts) => {
      const c = w.addCollider(x0 + truck.pos.x, y0, z0, x1 + truck.pos.x, y1, z1, { nav: false, ...opts });
      c.bx0 = x0; c.bx1 = x1;
      if (opts && opts.vehicle !== false) c.vehicle = truck;
      this.tc.push(c);
      return c;
    };
    tcol(-1.3, 0.3, 0.2, 1.3, BED_Y, 4.6, { material: 'metal' }); // bed floor
    tcol(-1.25, 0.3, -3.45, 1.25, 1.75, -0.35, { material: 'metal' }); // hood + open cab
    tcol(-1.25, 0.3, -0.35, 1.25, 2.15, 0.2, { material: 'metal' }); // seat backs + bed wall
    tcol(-1.34, BED_Y, 0.2, -1.22, 1.82, 4.6, { material: 'metal' });
    tcol(1.22, BED_Y, 0.2, 1.34, 1.82, 4.6, { material: 'metal' });
    tcol(-1.34, BED_Y, 4.52, 1.34, 1.82, 4.64, { material: 'metal' });
    tcol(-1.5, 1.82, 0.0, -1.34, 4.5, 4.8, { blocksShot: false, vehicle: false });
    tcol(1.34, 1.82, 0.0, 1.5, 4.5, 4.8, { blocksShot: false, vehicle: false });
    tcol(-1.5, 1.82, 4.64, 1.5, 4.5, 4.8, { blocksShot: false, vehicle: false });
    tcol(-1.5, 2.15, -0.1, 1.5, 4.5, 0.2, { blocksShot: false, vehicle: false });

    // Sandbag cover on the tailgate and rear sides: crouch to hide, stand to shoot over.
    {
      const bags = new THREE.Group();
      const sm = M.sandbag();
      for (let r = 0; r < 3; r++) {
        for (let i = 0; i < 5; i++) box(0.5, 0.2, 0.32, sm, -1.05 + i * 0.52 + (r % 2 ? 0.1 : 0), 1.92 + r * 0.2, 4.47, bags).rotation.y = rand(-0.08, 0.08);
        for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) box(0.26, 0.2, 0.52, sm, sx * 1.2, 1.92 + r * 0.2, 2.85 + i * 0.52 + (r % 2 ? 0.1 : 0), bags).rotation.y = rand(-0.08, 0.08);
      }
      model.add(mergeGroup(bags));
      tcol(-1.3, 1.82, 4.31, 1.3, 2.4, 4.64, { material: 'sand', vehicle: false });
      tcol(-1.34, 1.82, 2.6, -1.06, 2.4, 4.31, { material: 'sand', vehicle: false });
      tcol(1.06, 1.82, 2.6, 1.34, 2.4, 4.31, { material: 'sand', vehicle: false });
    }

    // Two steel corners halfway down the bed: step in behind one to be hidden from head to foot.
    {
      const steel = new THREE.Group();
      for (const s of [-1, 1]) {
        steelPlate(steel, s * 0.94, BED_Y, 2.44, 0.68, 2.05, 0, s < 0 ? 0x59615c : 0x6a5340);
        steelPlate(steel, s * 1.28, BED_Y, 1.96, 0.94, 2.05, Math.PI / 2, 0x4f5a46);
        tcol(s > 0 ? 0.6 : -1.28, BED_Y, 2.37, s > 0 ? 1.28 : -0.6, BED_Y + 2.05, 2.51, { material: 'metal', vehicle: false });
        tcol(s > 0 ? 1.22 : -1.34, 1.82, 1.5, s > 0 ? 1.34 : -1.22, BED_Y + 2.05, 2.43, { material: 'metal', vehicle: false });
      }
      model.add(mergeGroup(steel));
    }

    // Interactables in the bed
    this.driveI = g.addInteractable({
      pos: V(0, 0.6, BED_Y), radius: 1.6, key: 'drive', text: '{key} Take the wheel',
      enabled: () => !g.players.some((p) => p.driving),
      action: (p) => this.toggleDrive(p),
    });
    this.ammoI = g.addInteractable({
      pos: V(0, 4.1, BED_Y), radius: 1.5, key: 'resupply',
      text: (p) => ((p._resupT || 0) > g.time ? `Ammo crate restocking… ${Math.ceil(p._resupT - g.time)}s` : '{key} Resupply from the ammo crate'),
      action: (p) => {
        if ((p._resupT || 0) > g.time) return;
        p._resupT = g.time + RESTOCK;
        for (const wpn of p.weapons) if (wpn && !wpn.def.melee) wpn.addAmmo(wpn.def.slot === 2 ? 1 : Math.ceil(wpn.def.reserveMax * 0.5));
        audio.play('pickup', null, 0.6);
        g.popup('Resupplied', p, 'ammo');
      },
    });
    const crateMesh = box(1.1, 0.5, 0.6, M.ammoCrate(), 0, 0, 0);
    S.add(crateMesh);
    this.crateMesh = crateMesh;

    g.spawnPoints = SLOTS.map(([x, z]) => V(truck.pos.x + x, z, BED_Y + 0.05));
    g.alarm = true;
    g.droneLead = 0;
    g.setObjective({ text: 'Get the Ural to the border highway', sub: () => `${Math.max(0, (GOAL - this.dist) / 1000).toFixed(2)} km to go · shoot engines and tires to stop the technicals`, marker: false });
    audio.startEngine();
  },

  afterSpawn(g) {
    const n = g.players.length;
    g.allies.forEach((a, i) => {
      if (i === 0 && n < 4) {
        a.driving = true; a.hidden = true;
        a.setWeapon(null);
        a.crouch = true; a.yaw = 0; // seated at the wheel, in plain view now the cab is open
        this.aiDriver = a;
      } else {
        const s = SLOTS[n + i - (n < 4 ? 1 : 0)] || SLOTS[3];
        a.station = { x: this.truck.pos.x + s[0], z: s[1] };
        a.pos.set(a.station.x, BED_Y + 0.05, a.station.z);
        a.yaw = Math.PI;
      }
    });
  },

  // ------------------------------------------------------------------ checkpoints and progress
  hot(g) {
    return g.vehicles.some((v) => !v.friendly && !v.dead && !v.wreck) || this.blocks.some((b) => b.z > -200 && b.z < 0 && b.defenders.some((e) => !e.dead));
  },
  snapshot() { return { dist: this.dist, hp: this.truck.hp }; },
  resume(g, s) {
    this.dist = s.dist;
    this.truck.hp = Math.max(s.hp, this.truck.maxHp * 0.5); // patched up, or a wreck would stay a wreck
    this.truck.speed = 14;
    this.warnedTech = true;
    this.events = this.events.filter((e) => e.d > s.dist);
    this.nextRow = s.dist + 60; this.nextHole = s.dist + 20; this.nextSupply = s.dist + 200;
  },
  progress() { return { value: this.dist / GOAL, label: `${Math.max(1, Math.ceil(GOAL - this.dist))} m from the end of the road` }; },

  respawnPos(g, p) {
    const s = SLOTS[p.index] || SLOTS[0];
    return V(this.truck.pos.x + s[0], s[1], BED_Y + 0.1);
  },

  toggleDrive(p) {
    const t = this.truck;
    if (p.driving) {
      p.driving = false; p.hidden = false;
      p.pos.set(t.pos.x, BED_Y + 0.05, 1.0);
      p.yaw = Math.PI; p.pitch = 0;
      if (this.aiDriver) this.aiDriver.driving = true;
      return;
    }
    p.driving = true; p.hidden = true; p.driveT = 0;
    p.yaw = 0; p.pitch = -0.1;
    this.game.popup('Dodge the barriers and potholes. Swerve into technicals to shake them off', p, 'info');
    p.ads = 0;
    audio.play('click', null, 0.5);
  },

  addScenery(obj, x, z, span, castShadow = false, wrapAt = 70) {
    obj.position.set(x, obj.position.y, z);
    obj.traverse((o) => { if (o.isMesh) { o.castShadow = castShadow; o.receiveShadow = true; } });
    this.truckScene().add(obj);
    const s = { obj, span, wrapAt };
    this.scenery.push(s);
    return s;
  },

  /** Roadside scenery that stops bullets. box: [half width, z from, z to, height]. Nobody can drive or walk into it. */
  addSolid(g, obj, x, z, span, [hw, z0, z1, h]) {
    const s = this.addScenery(obj, x, z, span, true);
    s.c = g.world.addCollider(x - hw, 0, z + z0, x + hw, h, z + z1, { blocksMove: false, nav: false });
    s.z0 = z0; s.z1 = z1;
  },

  truckScene() { return this._scene; },

  spawnTech(g, side, rocket) {
    const t = new Technical(g, side * rand(3, 7), rand(75, 100), { homeX: side * rand(2.5, 4.8), homeZ: rand(10.5, 16), rocket, color: pick([0x6b6650, 0x5a5f62, 0x7a6a50, 0x3f4a3a]) });
    g.vehicles.push(t);
    g.popup(this.warnedTech ? 'Technical closing in from behind!' : 'Technical trying to ram you! Shoot the engine and tires', null, 'warn');
    this.warnedTech = true;
  },

  spawnBlock(g, kind, z0 = -380) {
    const w = g.world;
    const group = new THREE.Group();
    g.scene.add(group);
    const gid = 'block' + Math.random();
    const b = { kind, z: z0, group, colliders: [], defenders: [], gid, gapSide: kind === 'partial' ? (chance(0.5) ? 1 : -1) : 0 };
    const segs = kind === 'full' ? [[-ROAD, ROAD]] : b.gapSide > 0 ? [[-ROAD, 3.6]] : [[-3.6, ROAD]];
    const barrierMeshes = [], woodMeshes = [];
    for (const [x0, x1] of segs) {
      const n = Math.round((x1 - x0) / 1.8);
      for (let i = 0; i < n; i++) {
        const cx = x0 + (i + 0.5) * ((x1 - x0) / n);
        const bw = (x1 - x0) / n - 0.1;
        // The guards' own way through: three wooden sections by the left verge, not concrete.
        const wood = kind === 'full' && i < 3;
        let m;
        if (wood) m = box(bw, 1.15, 0.14, M.plank(), cx, 0.65, 0, group);
        else {
          const bm = i % 2 ? M.block() : mat(0xb53a2a, { rough: 0.8, edge: 0.4, surf: 'block' });
          m = hull(bw, 0.5, 1.1, { f: 0.12, b: 0.12, s: 0.02 }, bm, cx, 0.25, 0, group);
          hull(bw - 0.04, 0.8, 0.86, { f: 0.14, b: 0.14, s: 0.06 }, bm, 0, 0.65, 0, m);
          for (const s of [-1, 1]) box(0.05, 0.12, 0.2, M.rust(), s * bw * 0.25, 1.08, 0, m); // lifting loops
        }
        m.castShadow = true;
        (wood ? woodMeshes : barrierMeshes).push(m);
        if (wood) woodMeshes.push(box(1.7, 0.12, 0.1, M.woodDark(), cx, 0.65, 0.12, group));
        const c = w.addCollider(cx - (x1 - x0) / n / 2, 0, z0 - 0.5, cx + (x1 - x0) / n / 2, 1.3, z0 + 0.5, { hp: wood ? 60 : 380, group: wood ? gid + 'w' : gid, explosiveOnly: true, nav: false, material: wood ? 'wood' : 'concrete' });
        c.blockRef = b;
        c.wood = wood;
        c.groupMeshes = wood ? woodMeshes : barrierMeshes;
        b.colliders.push(c);
      }
      // stripes
      for (let x = x0 + (kind === 'full' ? 5.6 : 0.5); x < x1; x += 1.4) barrierMeshes.push(box(0.5, 0.08, 0.76, mat(0xf2f2f2, { surf: 'metal' }), x, 1.0, 0, group));
    }
    // Clear the verge here, or a barrier could end up on top of a nest.
    for (const s of this.scenery) if (s.c && Math.abs(s.obj.position.z - z0) < 10) s.c.blocksShot = s.obj.visible = false;
    // Shoulder nests
    const NEST = 10 + EDGE + 1.2;
    for (const side of [-1, 1]) {
      const nest = new THREE.Group();
      const bags = M.sandbag();
      for (let i = 0; i < 6; i++) box(0.62, 0.22, 0.42, bags, -1.6 + i * 0.62, 0.11, 0, nest);
      for (let i = 0; i < 6; i++) box(0.62, 0.22, 0.42, bags, -1.3 + i * 0.62 - 0.3, 0.33, 0, nest);
      for (let i = 0; i < 5; i++) box(0.62, 0.22, 0.42, bags, -1.3 + i * 0.62, 0.55, 0, nest);
      nest.position.set(side * NEST, 0, 2);
      group.add(nest);
      const tall = new THREE.Group(); // full-height slab on the road side of the nest
      tWallSlab(tall, 0, 1.5);
      tall.position.set(side * 11.8, 0, 2);
      group.add(tall);
      b.colliders.push(w.addCollider(side * 11.8 - 0.75, 0, z0 + 1.75, side * 11.8 + 0.75, 2.4, z0 + 2.25, { nav: false }));
      const c = w.addCollider(side * NEST - 1.9, 0, z0 + 1.75, side * NEST + 1.9, 0.75, z0 + 2.25, { nav: false, material: 'sand' });
      b.colliders.push(c);
      for (let k = 0; k < 2; k++) {
        const type = k === 0 && chance(0.5) ? 'gunner' : pick(['rifleman', 'rifleman', 'rocketeer']);
        const e = g.spawnEnemy(type, V(side * NEST + (k ? 0.9 : -0.9), z0 + 1.0), { state: 'alert', yaw: Math.PI, static: true, crouch: true, sight: 110 });
        b.defenders.push(e);
      }
    }
    if (kind === 'full') {
      const e = g.spawnEnemy('mg', V(-3, z0 - 1.5), { state: 'alert', yaw: Math.PI, static: true, sight: 120 });
      b.defenders.push(e);
      // A guard post behind the barrier
      const post = new THREE.Group();
      box(2.5, 2.4, 2.5, M.block(), 0, 1.2, 0, post);
      hull(2.8, 0.3, 2.8, { f: 0.1, b: 0.1, s: 0.1 }, M.block(), 0, 0.15, 0, post);
      for (const x of [-1.2, 1.2]) for (const z of [-1.2, 1.2]) box(0.28, 2.4, 0.28, M.block(), x, 1.2, z, post);
      box(2.8, 0.12, 2.8, M.woodDark(), 0, 2.46, 0, post);
      pitchedRoof(post, 0, 2.5, 0, 3.1, 3.1, { rise: 0.6 });
      for (const s of [-1, 1]) { box(1.5, 0.6, 0.05, mat(0x141b22, { rough: 0.15, metal: 0.5 }), 0, 1.65, s * 1.26, post); box(1.7, 0.1, 0.16, M.timber(), 0, 1.3, s * 1.28, post); box(1.7, 0.1, 0.16, M.timber(), 0, 2.0, s * 1.28, post); }
      post.position.set(5, 0, -4);
      group.add(post);
      b.colliders.push(w.addCollider(3.75, 0, z0 - 5.25, 6.25, 2.6, z0 - 2.75, { nav: false }));
      const e2 = g.spawnEnemy('rifleman', V(5, z0 - 1.8), { state: 'alert', yaw: Math.PI, static: true, sight: 110 });
      b.defenders.push(e2);
      g.popup('Full roadblock ahead — clear the defenders or blast the barrier!', null, 'warn');
    } else {
      g.popup('Checkpoint ahead!', null, 'warn');
    }
    // One mesh for the barrier, one for its wooden gate, one for everything that stays.
    for (const list of [barrierMeshes, woodMeshes]) if (list.length) {
      const part = new THREE.Group();
      part.add(...list); group.add(mergeInPlace(part));
      list.splice(0, list.length, part);
      part.userData.keep = true;
    }
    mergeInPlace(group);
    group.position.z = z0;
    this.blocks.push(b);
    g.worldMarkers.push(b.marker = { pos: V(0, z0), cls: 'obj', label: kind === 'full' ? 'ROADBLOCK' : 'CHECKPOINT', y: 3 });
    return b;
  },

  spawnWreck(g, x, z0) {
    const group = new THREE.Group();
    const shell = new THREE.Group();
    carShell(shell, 0x3a332e);
    group.add(mergeGroup(shell));
    group.position.set(x, 0, z0);
    group.rotation.y = rand(-0.3, 0.3);
    g.scene.add(group);
    const c = g.world.addCollider(x - 1.1, 0, z0 - 2.2, x + 1.1, 1.6, z0 + 2.2, { nav: false, material: 'metal' });
    this.obstacles.push({ x, z: z0, hw: 1.1, hd: 2.2, dmg: 70, slow: 0.5, name: 'Smashed a wreck!', group, c, hit: false });
  },

  // ------------------------------------------------------------ barriers and potholes
  /** One lane's worth of red-and-white concrete barrier with warning lamps. */
  spawnBarrier(g, lane, z0) {
    if (!this.lampMat) this.lampMat = new THREE.MeshBasicMaterial({ color: 0xffb020 });
    if (!this.barrierProto) {
      const j = new THREE.Group();
      for (let k = -1; k <= 1; k++) {
        hull(1.44, 0.42, 0.86, { f: 0.2, b: 0.2 }, M.block(), k * 1.46, 0.21, 0, j);
        hull(1.44, 0.7, 0.46, { f: 0.06, b: 0.06, s: 0.03 }, M.block(), k * 1.46, 0.75, 0, j);
        for (let s = 0; s < 3; s++) box(0.46, 0.42, 0.48, mat(s % 2 ? 0xf2f2ea : 0xc8321f, { edge: 0.4, surf: 'metal' }), k * 1.46 + (s - 1) * 0.47, 0.82, 0, j);
      }
      for (const x of [-1.9, 1.9]) { cyl(0.03, 0.03, 0.3, M.woodDark(), 6, x, 1.22, 0, j); box(0.26, 0.26, 0.14, this.lampMat, x, 1.46, 0, j); }
      this.barrierProto = mergeGroup(j);
    }
    const group = this.barrierProto.clone();
    const x = LANES[lane];
    group.position.set(x, 0, z0);
    g.scene.add(group);
    const c = g.world.addCollider(x - 2.2, 0, z0 - 0.4, x + 2.2, 1.1, z0 + 0.4, { nav: false });
    this.obstacles.push({ x, z: z0, hw: 2.2, hd: 0.4, dmg: 45, slow: 0.6, name: 'Hit a barrier!', breaks: true, group, c, hit: false });
  },

  /** A row across the road that always leaves at least one lane open. */
  spawnRow(g, z0) {
    const k = this.dist / GOAL;
    const n = chance(0.15 + k * 0.4) ? 3 : chance(0.65) ? 2 : 1;
    const lanes = [0, 1, 2, 3];
    for (let i = 0; i < n; i++) this.spawnBarrier(g, lanes.splice(Math.floor(rand(0, lanes.length)), 1)[0], z0);
  },

  spawnPothole(g, x, z0) {
    if (!this.holeProto) {
      const h = new THREE.Group();
      cyl(0.95, 0.95, 0.012, mat(0x6b665e, { rough: 1 }), 9, 0, 0.03, 0, h);
      cyl(0.72, 0.72, 0.012, mat(0x17150f, { rough: 1 }), 8, 0.05, 0.04, 0, h);
      for (let i = 0; i < 5; i++) box(0.16, 0.08, 0.14, mat(0x4a4742), Math.cos(i * 1.3) * 1.05, 0.05, Math.sin(i * 1.3) * 1.05, h);
      this.holeProto = mergeGroup(h, { castShadow: false });
    }
    const group = this.holeProto.clone();
    const s = rand(0.8, 1.35);
    group.scale.set(s, 1, s * rand(0.9, 1.4));
    group.rotation.y = rand(0, 6);
    group.position.set(x, 0, z0);
    g.scene.add(group);
    this.potholes.push({ x, z: z0, r: s * 0.8, group });
  },

  /** Ammunition boxes off a lost truck, on the outside edge next to a barrier row. Drive over them. */
  spawnSupply(g, z0) {
    const side = chance(0.5) ? 1 : -1, group = new THREE.Group();
    box(1.1, 0.6, 0.8, M.ammoCrate(), 0, 0.3, 0, group);
    box(0.8, 0.5, 0.7, M.ammoCrate(), 0.2, 0.85, 0.05, group);
    box(1.12, 0.14, 0.82, mat(0xf2c230, { emissive: 0x6a4a00, ei: 0.6 }), 0, 0.34, 0, group);
    group.position.set(side * 8.4, 0, z0);
    g.scene.add(group);
    const s = { x: side * 8.4, z: z0, group, marker: { pos: V(side * 8.4, z0), cls: 'bench', label: 'SUPPLIES', y: 2 } };
    this.supplies.push(s);
    g.worldMarkers.push(s.marker);
  },

  updateSupplies(g, dz) {
    const t = this.truck;
    this.supplies = this.supplies.filter((s) => {
      s.z += dz; s.group.position.z = s.z; s.marker.pos.z = s.z;
      const got = s.z > -3.6 && s.z < 4 && Math.abs(s.x - t.pos.x) < 2;
      if (got) {
        t.hp = Math.min(t.maxHp, t.hp + 90);
        for (const p of g.players) for (const w of p.weapons) if (w && !w.def.melee) w.addAmmo(w.def.slot === 2 ? 1 : Math.ceil(w.def.reserveMax * 0.4));
        audio.play('pickup', null, 0.6);
        g.popup('Supplies: ammo for everyone, parts for the Ural', null, 'ammo');
      }
      if (!got && s.z < 40) return true;
      g.scene.remove(s.group);
      const i = g.worldMarkers.indexOf(s.marker);
      if (i >= 0) g.worldMarkers.splice(i, 1);
      return false;
    });
  },

  streamRoad(g) {
    const z0 = -330;
    if (this.dist >= this.nextSupply && this.dist < GOAL - 400 && !this.blocks.some((b) => Math.abs(b.z - z0) < 60)) {
      this.nextSupply = this.dist + rand(430, 560);
      this.spawnSupply(g, z0);
    }
    if (g.pacing.quiet > 0) { this.nextRow = Math.max(this.nextRow, this.dist + 40); } // an open stretch
    else if (this.dist >= this.nextRow) {
      const clear = !this.blocks.some((b) => Math.abs(b.z - z0) < 60) && !this.obstacles.some((o) => Math.abs(o.z - z0) < 45);
      if (clear) { this.spawnRow(g, z0); this.nextRow = this.dist + rand(70, 105) - 20 * (this.dist / GOAL); }
      else this.nextRow = this.dist + 15;
    }
    if (this.dist >= this.nextHole) {
      this.spawnPothole(g, rand(-ROAD + 1, ROAD - 1), z0 + rand(-8, 8));
      this.nextHole = this.dist + rand(9, 22);
    }
    if (this.lampMat) this.lampMat.color.setHex(g.time % 0.8 < 0.45 ? 0xffc030 : 0x4a2a08);
  },

  /** Things on the road that pursuers steer around, or crash into. */
  hazards() {
    if (this._hzT === this.dist && this._hz) return this._hz;
    const out = this.obstacles.filter((o) => !o.c.dead).map((o) => ({ x: o.x, z: o.z, hw: o.hw, hd: o.hd }));
    for (const b of this.blocks) {
      if (!this.barrierIntact(b)) continue;
      if (b.kind === 'full') out.push({ x: 0, z: b.z, hw: ROAD, hd: 0.5, gapX: 0 });
      else out.push({ x: -b.gapSide * (ROAD - 3.6) / 2, z: b.z, hw: (ROAD + 3.6) / 2, hd: 0.5, gapX: b.gapSide * 7 });
    }
    for (const v of this.game.vehicles) if (v.wreck) out.push({ x: v.pos.x, z: v.pos.z, hw: 1.2, hd: 2.2, self: v });
    this._hzT = this.dist;
    return (this._hz = out);
  },

  onKill(g, e, src) { e.killedBy = src; },

  /** A technical just hit the Ural. */
  onRam(g, tech, { rear, side, closing, swipe }) {
    const t = this.truck;
    const won = !rear && swipe > 3; // we steered into them: they come off worse
    t.damage((won ? 6 : 20 + Math.min(14, closing) * 1.3) * g.diff.playerDmg);
    this.shove += rear ? rand(-2.5, 2.5) : -side * (won ? 1 : 5);
    t.bounceV += 1.2; t.rollV += rear ? rand(-0.5, 0.5) : -side * 0.9;
    if (rear) t.speed = Math.min(28, t.speed + 1.5);
    audio.play('truckHit', null, 1);
    for (const p of g.players) { p.shake = Math.max(p.shake, 0.75); p.rumble?.(0.9, 0.6, 250); }
    for (let i = 0; i < 4; i++) g.fx.sparks(_cs.set(rear ? tech.pos.x + rand(-0.9, 0.9) : t.pos.x + side * 1.3, 0.9, rear ? 4.7 : clamp(tech.pos.z, -3, 4) + rand(-1, 1)), null);
    if (won) g.popup('Sideswiped them!', null, 'good');
    else if (!(this.ramMsgT > g.time)) { this.ramMsgT = g.time + 7; g.popup('RAMMED! Take out its engine or tires', null, 'warn'); }
  },

  barrierIntact(b) { return b.colliders.some((c) => !c.dead && c.hp != null && !c.wood); },

  /** Lane for the AI driver: the open one that needs the least steering, looking a row ahead. */
  pickLane(blockAhead) {
    const t = this.truck;
    const ahead = this.obstacles.filter((o) => !o.c.dead && o.z < -0.5 && o.z > -130);
    if (!ahead.length) return null;
    const nearZ = Math.max(...ahead.map((o) => o.z));
    if (blockAhead && blockAhead.z > nearZ) return null; // deal with the roadblock first
    let best = null, bs = Infinity;
    for (const x of LANES) {
      let s = Math.abs(x - t.pos.x) * 0.5 + Math.abs(x) * 0.1;
      for (const o of ahead) if (Math.abs(o.x - x) < o.hw + 1.5) s += o.z > nearZ - 12 ? 100 : 6;
      if (s < bs) { bs = s; best = x; }
    }
    return best;
  },

  update(g, dt) {
    if (!this._scene) this._scene = g.scene;
    const t = this.truck;
    const human = g.players.find((p) => p.driving);

    // ------------ Speed & steering ------------
    let targetSpeed = 22, targetX = LANES[2], accel = 4.5, wantVx;
    let blockAhead = null;
    for (const b of this.blocks) {
      if (!this.barrierIntact(b)) continue;
      if (b.z < -3.4 && b.z > -140) { if (!blockAhead || b.z > blockAhead.z) blockAhead = b; }
    }
    if (human) {
      const it = human.intent;
      targetSpeed = it.moveZ > 0.1 ? 28 : it.moveZ < -0.1 ? 0 : t.speed;
      accel = it.moveZ < -0.1 ? 14 : 6;
      wantVx = it.moveX * 9 * Math.min(1, t.speed / 8 + 0.15);
    } else {
      if (blockAhead) {
        const gap = -3.4 - (blockAhead.z + 0.5);
        if (blockAhead.kind === 'partial') { targetX = blockAhead.gapSide * 7; targetSpeed = 14; }
        else {
          if (t.speed < 1) blockAhead.waitT = (blockAhead.waitT || 0) + dt;
          const cleared = blockAhead.defenders.every((e) => e.dead);
          if (blockAhead.waitT > 30 && !blockAhead.ramWarned) { blockAhead.ramWarned = true; g.popup(`${this.aiDriver ? this.aiDriver.name : 'Driver'}: "Hold on — I'm going through!"`, null, 'warn'); }
          if (cleared || blockAhead.waitT > 32) { targetSpeed = 9; targetX = 0; blockAhead.ram = cleared; }
          else { targetSpeed = clamp((gap - 20) * 0.7, 0, 22); accel = 9; }
        }
      }
      const lane = this.pickLane(blockAhead);
      if (lane != null) targetX = lane;
      wantVx = clamp((clamp(targetX, -DRIVE, DRIVE) - t.pos.x) * 1.6, -5, 5) * Math.min(1, t.speed / 8);
    }
    // The Ural is heavy and the surface is broken: steering lags, wanders and gets knocked about.
    const v01 = t.speed / 28;
    this.wander = (Math.sin(this.dist * 0.045) + Math.sin(this.dist * 0.113 + 1.7) * 0.7) * 0.75 * v01;
    this.shove = damp(this.shove, 0, 2.2, dt);
    t.vx = damp(t.vx, wantVx, human ? 4.5 : 3.5, dt);
    const nx = clamp(t.pos.x + (t.vx + this.wander + this.shove) * dt, -DRIVE, DRIVE);
    if (Math.abs(nx) >= DRIVE) { t.vx *= 0.8; if (t.speed > 5) t.bounceV += rand(-6, 9) * dt; } // rumbling along the snowbank
    t.pos.x = nx;
    const dv = targetSpeed - t.speed;
    t.speed = clamp(t.speed + clamp(dv, -accel * 2 * dt, accel * dt), 0, 28);
    audio.setEngine(t.speed / 28);
    g.droneLead = t.speed * 2.5;

    // ------------ Move truck colliders & riders laterally ------------
    const dx = t.pos.x - (this.lastX ?? t.pos.x);
    this.lastX = t.pos.x;
    for (const c of this.tc) { c.min.x = c.bx0 + t.pos.x; c.max.x = c.bx1 + t.pos.x; }
    if (dx !== 0) {
      for (const p of g.players) if (!p.driving && p.pos.y > 1) p.pos.x += dx;
      for (const a of g.allies) { if (a.station) a.station.x += dx; if (a.pos.y > 1) a.pos.x += dx; }
    }
    // Suspension: a sprung bounce and body roll, kicked by potholes and rams.
    const sdt = Math.min(dt, 0.033);
    t.bounceV += (-90 * t.bounce - 7 * t.bounceV) * sdt + rand(-1, 1) * 2.2 * v01 * sdt * 10;
    t.bounce = clamp(t.bounce + t.bounceV * sdt, -0.1, 0.16);
    t.rollV += (-60 * (t.roll - t.vx * 0.006) - 6 * t.rollV) * sdt;
    t.roll = clamp(t.roll + t.rollV * sdt, -0.12, 0.12);
    t.model.position.set(t.pos.x, t.bounce, 0);
    t.model.rotation.z = t.roll;
    if (t.model.userData.steering) t.model.userData.steering.rotation.z = -(wantVx || 0) * 0.16;
    t.model.rotation.y = -(t.vx + this.wander) * 0.012;
    for (const wh of t.model.userData.wheels) wh.rotation.x -= t.speed * dt * 1.8;
    this.driveI.pos.set(t.pos.x, BED_Y, 0.7);
    this.ammoI.pos.set(t.pos.x + 0.6, BED_Y, 4.0);
    this.crateMesh.position.set(t.pos.x + 0.6, BED_Y + 0.25 + t.bounce, 4.05);
    // The AI driver sits at the wheel, or slides over when a human takes it.
    if (this.aiDriver) this.aiDriver.pos.set(t.pos.x + (human ? 0.6 : -0.6), 1.32 + t.bounce, -0.62);

    // ------------ Scroll the world ------------
    const dz = t.speed * dt;
    this.dist += dz;
    wind.scroll.value = this.dist % 56000; // the ground texture slides past with the scenery
    for (const s of this.scenery) {
      s.obj.position.z += dz;
      if (s.obj.position.z > s.wrapAt) {
        s.obj.position.z -= s.span;
        if (s.c) s.c.blocksShot = s.obj.visible = true;
      }
      if (s.c) { s.c.min.z = s.obj.position.z + s.z0; s.c.max.z = s.obj.position.z + s.z1; }
    }
    g.shiftWorld(dz);
    g.sky.wind.y = 2 + t.speed * 0.85;
    for (const c of this.chimneys) {
      const p = c.position;
      if (p.z < 40 && p.z > -260 && Math.random() < dt * 4) g.fx.smoke(_cs.set(p.x + 1.6, 4.8, p.z + 1), [0.35, 0.33, 0.32], 1.4);
    }
    for (const b of this.blocks) {
      b.z += dz;
      b.group.position.z = b.z;
      b.marker.pos.z = b.z;
      for (const c of b.colliders) { c.min.z += dz; c.max.z += dz; }
      // Collision with the barrier
      if (this.barrierIntact(b)) {
        for (const c of b.colliders) {
          if (c.dead || c.hp == null) continue;
          if (c.max.z > -3.5 && c.min.z < 0 && c.max.x > t.pos.x - 1.3 && c.min.x < t.pos.x + 1.3) {
            if (c.wood) { // straight through the service gate
              t.damage(15);
              g.destroyCollider(c, null);
              t.speed *= 0.92; t.bounceV += 1;
              audio.play('truckHit', null, 0.6);
              for (const p of g.players) { p.shake = Math.max(p.shake, 0.5); p.rumble?.(0.6, 0.4, 160); }
              if (!b.shortcut) { b.shortcut = true; g.momentum.add(15, g.players[0]); g.popup('Through the service gate!', null, 'good'); }
              break;
            }
            const rammed = b.ram || t.speed < 10;
            t.damage(rammed ? 40 : 160);
            g.destroyCollider(c, null);
            t.speed *= rammed ? 0.8 : 0.35;
            audio.play('truckHit', null, 1);
            for (const p of g.players) p.shake = 1;
            g.popup(rammed ? 'Rammed through!' : 'CRASH! The Ural is taking damage', null, rammed ? 'good' : 'warn');
            break;
          }
        }
      }
    }
    for (const o of this.obstacles) {
      o.z += dz; o.group.position.z = o.z;
      o.c.min.z += dz; o.c.max.z += dz;
      if (!o.hit && o.c.max.z > -3.5 && o.c.min.z < 0 && o.c.max.x > t.pos.x - 1.3 && o.c.min.x < t.pos.x + 1.3) {
        o.hit = true;
        t.damage(o.dmg); t.speed *= o.slow;
        t.bounceV += 1.6; t.rollV += rand(-0.8, 0.8);
        audio.play('truckHit', null, 1);
        for (const p of g.players) { p.shake = 0.8; p.rumble?.(1, 0.7, 300); }
        g.popup(o.name, null, 'warn');
        g.world.removeCollider(o.c);
        if (o.breaks) {
          for (let i = 0; i < 5; i++) { _cs.set(o.x + rand(-2, 2), 0.7, o.z); g.fx.dust(_cs, null, [0.7, 0.68, 0.64]); g.fx.smoke(_cs, [0.6, 0.58, 0.55], 1.2); }
          o.group.visible = false;
        }
      }
    }
    for (const h of this.potholes) {
      h.z += dz; h.group.position.z = h.z;
      if (h.hit || h.z < -2.4 || t.speed < 4) continue;
      const off = h.x - t.pos.x;
      h.hit = true;
      if (Math.abs(Math.abs(off) - 1.2) > h.r + 0.25) continue; // passed between or beside the wheels
      const k = Math.min(1, t.speed / 20);
      t.damage(3 * k);
      t.bounceV += 1.5 * k; t.rollV += Math.sign(off) * 0.8 * k;
      this.shove += Math.sign(off) * 2.6 * k; // the wheel drops in and drags the truck that way
      audio.play('truckHit', null, 0.35);
      for (const p of g.players) { p.shake = Math.max(p.shake, 0.4 * k); p.rumble?.(0.4, 0.3, 120); }
    }
    this.potholes = this.potholes.filter((h) => { if (h.z < 60) return true; g.scene.remove(h.group); return false; });
    this.updateSupplies(g, dz);
    this.streamRoad(g);
    // Clean up blocks and wrecks that are far behind.
    this.blocks = this.blocks.filter((b) => {
      if (b.z < 60) return true;
      g.scene.remove(b.group);
      for (const c of b.colliders) if (!c.dead) g.world.removeCollider(c);
      for (const e of b.defenders) { e.dead = true; e.removeModel(); if (e.laser) g.scene.remove(e.laser); }
      g.enemies = g.enemies.filter((e) => !b.defenders.includes(e));
      g.worldMarkers.splice(g.worldMarkers.indexOf(b.marker), 1);
      return false;
    });
    this.obstacles = this.obstacles.filter((o) => {
      if (o.z < 60) return true;
      g.scene.remove(o.group);
      if (!o.c.dead) g.world.removeCollider(o.c);
      return false;
    });
    // Riders of technicals that retreated or were left behind
    g.enemies = g.enemies.filter((e) => !(e.mount && e.mount.removed));
    // Dead ground troops that have scrolled far behind
    for (const e of g.enemies) if (!e.mount && e.pos.z > 80) { e.dead = true; e.removeModel(); e.gone = true; }
    g.enemies = g.enemies.filter((e) => !e.gone);

    // ------------ Events ------------
    // Held back while the road is quiet, then no closer together than four seconds.
    this.eventHold = Math.max(0, this.eventHold - dt);
    if (this.events.length && this.dist >= this.events[0].d && !(g.pacing.quiet > 0) && !this.eventHold) { this.events.shift().fn(); this.eventHold = 4; }

    // HUD info
    const pct = Math.max(0, Math.round((t.hp / t.maxHp) * 100));
    g.truckHpText = `URAL ${pct}% · ${Math.round(t.speed * 3.6)} KM/H`;
    if (blockAhead && blockAhead.kind === 'full' && !blockAhead.defenders.every((e) => e.dead) && t.speed < 2) {
      g.truckHpText = `BLOCKED — clear the defenders or blast the barrier · URAL ${pct}%`;
    }

    if (this.dist >= GOAL) g.complete('The Ural coughs to a halt where the highway meets the front. From here, you go on foot.');
  },
};
