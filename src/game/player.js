// Human-controlled squad member (keyboard/mouse or gamepad).
import * as THREE from 'three';
import { Actor, moveActor } from './actors.js';
import { Weapon, WEAPONS } from './weapons.js';
import { makeViewmodel, sightHeight } from './viewmodel.js';
import { makeHumanoid, setHeldGun, animateHumanoid } from '../core/models.js';
import { blankIntent, settings } from '../core/input.js';
import { clamp, damp, lerp, dirFromYawPitch, rand, setLayer, dist2D } from '../core/util.js';
import { audio } from '../core/audio.js';
import { assistStrength, autoFireOn, findAssistTarget, steerToward } from './aimassist.js';
import { AimLock } from './aimlock.js';
import { inputKind, glyph } from '../core/glyphs.js';
import { heroLook } from '../story/profile.js';

const { Feel } = window;

// The squad. Slot 0 is the player's own character, built from the profile they made in the
// opening (name, skin, hair, shirt); the other three each have their own look and style.
export const PLAYER_LOOKS = [
  { name: 'Emeka', from: 'Nigeria', skin: 0x7a4e35, top: 0xa8382e, pants: 0x3b3f48, hat: 'fade', band: 0xff5a36, shoes: 0xd9d6cc, face: 'calm', faceShape: 'slim', beard: 'stubble' },
  { name: 'Kofi', from: 'Ghana', skin: 0x5c3b28, top: 0x5a4286, pants: 0x46544a, hat: 'beanie', hatColor: 0x2c5f9e, glasses: 'round', backpack: 0x85603a, band: 0x35d07f, face: 'smile', faceShape: 'round', height: 0.97 },
  { name: 'Tendai', from: 'Zimbabwe', skin: 0x94643f, top: 0x2f6f8a, pants: 0x5c5140, hat: 'capBack', hatColor: 0xb98d2a, beard: 'goatee', chain: true, band: 0xffd23a, shoes: 0x9a3a30, face: 'calm', faceShape: 'angular', eyeColor: 0x5a3a1e },
  { name: 'Moussa', from: 'Senegal', skin: 0x4a3024, top: 0x6f7446, pants: 0x4b463c, hat: 'short', hairColor: 0x2a2624, beard: 'beard', earring: true, band: 0x3ac8ff, shoes: 0x3d5f8c, face: 'calm', faceShape: 'long', height: 1.03 },
];
/** The four squad looks, with slot 0 replaced by the player's own character. */
export function squadLooks() {
  return [{ ...PLAYER_LOOKS[0], ...heroLook() }, ...PLAYER_LOOKS.slice(1)];
}
/** makeHumanoid options for a squad look (drops the name/home labels). */
export function squadBody(look) {
  const { name, from, ...rest } = look;
  return { ...rest, band2: look.band };
}

const _v = new THREE.Vector3(), _d = new THREE.Vector3();
export const ROLL_TIME = 0.55;
const LIMP = [1, 0.82, 0.7, 0.62];
const SWITCH_TIME = 0.13, AIM_SPEED = 38; // seconds the new gun takes to swing up (looks only: it can fire at once); how fast the sights come up (about 0.08 s)
const RUN = 5.6, SPRINT = 8.3, SPRINT_FIRING = 11; // m/s

export class Player extends Actor {
  constructor(game, index, input, look) {
    super(game, 'squad');
    this.isHuman = true;
    this.index = index;
    this.input = input;
    this.intent = blankIntent();
    this.look = look;
    this.name = look.name;
    this.color = look.band;
    this.hp = this.maxHp = 100;

    this.camera = new THREE.PerspectiveCamera(settings.fov, 16 / 9, 0.05, 900);
    this.camera.rotation.order = 'YXZ';
    this.camera.layers.enable(0);
    for (let i = 0; i < 4; i++) if (i !== index) this.camera.layers.enable(10 + i);
    this.camera.layers.disable(10 + index);

    this.vmScene = new THREE.Scene();
    this.vmCam = new THREE.PerspectiveCamera(58, 16 / 9, 0.01, 10);
    this.vmAmb = new THREE.HemisphereLight(0xdde6ff, 0x3a3020, 1.4);
    this.vmSun = new THREE.DirectionalLight(0xfff0d8, 1.6);
    this.vmSun.position.set(0.5, 1, 0.3);
    this.vmScene.add(this.vmAmb, this.vmSun);
    this.vmHolder = new THREE.Group();
    this.vmCache = new Map();
    this.vmScene.add(this.vmHolder);
    this.vm = null;

    this.body = makeHumanoid(squadBody(look));
    setLayer(this.body, 10 + index);
    game.scene.add(this.body);

    this.weapons = [new Weapon('shovel'), null, null];
    this.cur = 0;
    this.molotovs = 1;
    this.flares = 0;
    this.smokes = 0;
    this.climb = null; // on a ladder (see snipers.js)

    this.ads = 0; this.recoilP = 0; this.recoilY = 0; this.bloom = 0;
    this.kick = 0; this.swayX = 0; this.swayY = 0; this.bobT = 0; this.sprintAmt = 0;
    this.switchT = 0; this.reloadT = 0; this.reloadTotal = 1; this.meleeT = 0; this.flashT = 0;
    this.gadget = null;
    this.slideDir = new THREE.Vector3(); this.slideSpeed = 0;
    this.rollT = 0; this.rollCd = 0; this.rollDir = new THREE.Vector3(); this.rollSide = 0;
    this.assist = null; this.autoFireT = 0; this.lock = new AimLock(this);
    this.camY = 1.62; this.shake = 0;
    this.sprinting = false; this.noSprintT = 0;
    this.hold = { key: null, t: 0 };
    this.prompt = null;
    this.ui = null; // workbench menu
    this.respawnT = 0;
    this.regenT = 0;
    this.hitmarker = 0; this.hitKill = false;
    this.dmgDirs = [];
    this.stats = { kills: 0, headshots: 0, revives: 0, downs: 0, shots: 0, hits: 0, bestChain: 0 };
    this.viewport = { x: 0, y: 0, w: 1, h: 1 };
    this.driving = false;
    this.surrendered = false;
    this.legWounds = 0; // lasting leg injuries (frontline duty): slower, then no sprint or roll
    this.rebuildViewmodel();
  }

  /** Movement multiplier from leg wounds. They never heal within a stage. */
  /** Top speed without sprinting, m/s: what a column has to match. */
  get runSpeed() { return RUN * (this.weapon?.def.moveMult || 1) * this.limp; }
  get limp() { return LIMP[Math.min(this.legWounds, LIMP.length - 1)]; }

  get weapon() { return this.weapons[this.cur]; }
  /** Through a scope, aim assist works on what is near the crosshair on screen, not on a man well outside it. */
  get assistScale() { return this.scoped ? 1 / this.weapon.def.adsZoom : 1; }
  /** Eye to a telescopic sight: the HUD draws the scope and the gun is out of view. */
  get scoped() { return !!this.weapon.def.scope && this.ads > 0.7 && !this.gadget && !this.dead; }

  rebuildViewmodel() {
    if (this.vm) this.vmHolder.remove(this.vm);
    const w = this.gadget ? { type: this.gadget.type, att: {} } : this.weapon;
    // Built once per gun and kept, so switching back and forth never stalls a frame.
    const key = `${w.type}|${Object.keys(w.att).filter((k) => w.att[k]).sort()}|${this.look.top}|${this.look.skin}|${settings.lowQuality}`;
    this.vm = this.vmCache.get(key);
    if (!this.vm) {
      this.vm = makeViewmodel(w.type, w.att, this.look.top, this.look.skin);
      this.vm.scale.setScalar(0.9);
      this.vmCache.set(key, this.vm);
    }
    this.vm.userData.flash.visible = false;
    this.vmHolder.add(this.vm);
    this.vmType = w.type;
    const tw = this.weapon;
    setHeldGun(this.body, tw.type === 'shovel' ? null : tw.type, tw.att);
    setLayer(this.body, 10 + this.index);
  }

  giveWeapon(w) {
    const slot = w.def.slot;
    const old = this.weapons[slot];
    this.weapons[slot] = w;
    this.switchTo(slot, true);
    if (old && old.type === 'shovel') return null;
    return old;
  }

  switchTo(slot, force = false) {
    if (!this.weapons[slot] || (slot === this.cur && !force)) return;
    this.cur = slot;
    this.switchT = SWITCH_TIME;
    this.reloadT = 0;
    this.gadget = null; // already thrown, so don't wait for the empty hand
    this.freshGun = true;
    this.rebuildViewmodel();
    audio.play('draw', null, 0.9);
  }

  cycle(dir) {
    for (let i = 1; i <= 3; i++) {
      const s = (this.cur + dir * i + 6) % 3;
      if (this.weapons[s]) { this.switchTo(s); return; }
    }
  }

  setDowned(v) {
    if (v) {
      // Fight on with the pistol, or the rifle if there is none. Always with something to shoot.
      const g = this.game, ok = (w) => w && !w.def.melee && !w.def.projectile;
      this.canFight = !g.truce && !g.stage.unarmed && !g.stage.weaponsDown?.(g, this);
      if (this.canFight) {
        if (!ok(this.weapons[1]) && !(ok(this.weapons[0]) && this.weapons[0].mag + this.weapons[0].reserve > 0)) this.weapons[1] = new Weapon('makarov');
        const side = this.weapons[1];
        if (ok(side)) side.reserve = Math.max(side.reserve, side.magSize * 3);
      }
      // A shotgun in the pistol's place is no help at 20 metres: use the rifle while it has rounds.
      const rifle = this.weapons[0], far = this.weapons[1]?.def.pellets && ok(rifle) && rifle.mag + rifle.reserve > 0;
      const slot = far ? 0 : this.weapons[1] ? 1 : ok(this.weapons[0]) ? 0 : this.cur;
      if (this.cur !== slot) this.switchTo(slot);
      this.ads = 0;
      this.sliding = 0;
      this.reloadT = 0;
      this.ui = null;
    }
  }

  update(dt) {
    const g = this.game;
    const it = this.intent;
    if (this.input) this.input.poll(it, dt);
    this.hitmarker = Math.max(0, this.hitmarker - dt);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    if (this.hurtT > 0) this.hurtT -= dt;
    if (this.blind > 0) this.blind -= dt;

    if (this.dead) { this.lock.clear(); this.updateDead(dt); return; }

    if (this.ui) {
      this.ui.handle(it);
      it.moveX = it.moveZ = 0; it.fire = it.firePressed = it.ads = it.lock = false; it.jump = false;
      it.lookX = it.lookY = 0; it.interactPressed = false; it.interact = false;
      it.reload = false; it.molotov = it.flare = it.smoke = it.melee = false; it.callin = -1; it.slot = -1; it.cycle = 0; it.roll = false; it.crouchPressed = false;
    }

    if (g.stage.unarmed) {
      // Flashbacks: no weapons, just walking and talking.
      it.fire = it.firePressed = it.ads = it.adsPressed = false;
      it.reload = it.molotov = it.flare = it.smoke = it.melee = it.roll = false;
      it.callin = -1; it.slot = -1; it.cycle = 0;
    }
    this.slung = !!g.stage.weaponsDown?.(g, this);
    if (this.slung) {
      // Weapons slung (e.g. marching under guard): walk, look and interact only.
      it.fire = it.firePressed = it.ads = it.adsPressed = false;
      it.reload = it.molotov = it.flare = it.smoke = it.melee = false;
      it.callin = -1;
    }
    if (this.legWounds >= 2) it.roll = false;

    if (this.driving) { this.lock.drop(); this.updateDriving(dt); return; }

    // ---------------- Look ----------------
    // The camera is always yours: looking works while running, sliding, rolling, shooting,
    // reloading, throwing, reviving, downed, with every weapon. Aim assist steps aside the
    // moment you deliberately turn.
    let w = this.weapon;
    const zoom = Math.pow(lerp(1, w.adsZoom || 1, this.ads), 0.6); // gentler slow-down when aiming/scoped
    const S = this.downed ? assistStrength(this) * 0.5 : assistStrength(this);
    const a = this.assist;
    const onTarget = a && a.angle < a.radius + (0.06 + 0.04 * this.ads) * this.assistScale;
    const lookRate = Math.hypot(it.lookX, it.lookY) / Math.max(dt, 1e-3); // rad/s the player is asking for
    if (lookRate > 1.0) this.assistHold = 0.4; // turning on purpose: pause tracking briefly
    else this.assistHold = Math.max(0, (this.assistHold || 0) - dt);
    // Friction: small corrections slow down over an enemy; fast turns pass straight through.
    const intentK = clamp(1 - lookRate / 2.5, 0, 1);
    const friction = S > 0 && onTarget && !this.lock.cur ? 1 - 0.45 * S * intentK * (1 - Math.min(1, a.angle / (a.radius + 0.1))) : 1;
    this.yaw -= (it.lookX / zoom) * friction;
    this.pitch = clamp(this.pitch - (it.lookY / zoom) * friction, -1.45, 1.45);
    const locked = this.lock.update(dt, it);
    if (!locked && S > 0 && a && !w.def.melee && this.assistHold <= 0) {
      const engaged = it.fire || it.ads || this.ads > 0.3 || this.autoFireT > 0;
      const moving = Math.hypot(this.vel.x, this.vel.z) > 1.5;
      // Tracking: follow the target while you strafe and shoot so it stays under the crosshair.
      if (onTarget && (engaged || S >= 1)) {
        const rate = S * (moving ? 7 : 3.5) * (engaged ? 1 : 0.5);
        steerToward(this, a.point, Math.min(1, rate * dt));
      }
      // Aim snap when you start aiming down sights (controller and touch).
      if (it.adsPressed && inputKind(this) !== 'kbm' && a.angle < 0.22 + a.radius) steerToward(this, a.point, 0.65 * S);
    }

    // ---------------- Health ----------------
    if (!this.downed) {
      this.regenT -= dt;
      if (this.regenT <= 0 && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + 22 * dt);
    }
    if (this.armorT > 0) { this.armorT -= dt; if (this.armorT <= 0) this.armor = 0; }

    // ---------------- Movement ----------------
    const fwdX = -Math.sin(this.yaw), fwdZ = -Math.cos(this.yaw);
    const rX = Math.cos(this.yaw), rZ = -Math.sin(this.yaw);
    let mx = it.moveX, mz = it.moveZ;
    const ml = Math.hypot(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; }
    const wishX = fwdX * mz + rX * mx, wishZ = fwdZ * mz + rZ * mx;

    // Roll: a quick dodge with a moment of invulnerability to gunfire.
    this.rollCd = Math.max(0, this.rollCd - dt);
    if (it.roll && this.rollT <= 0 && this.rollCd <= 0 && this.onGround && !this.downed && !this.driving) {
      const wl = Math.hypot(wishX, wishZ);
      if (wl > 0.2) this.rollDir.set(wishX / wl, 0, wishZ / wl);
      else this.rollDir.set(-fwdX, 0, -fwdZ); // no input: roll backwards
      this.rollSide = Math.sign(mx) || (mz < -0.2 ? 0 : 1);
      this.rollT = ROLL_TIME; this.rollCd = 0.9;
      this.sliding = 0; this.crouch = false; this.ads = 0;
      audio.play('melee', this.pos, 0.45);
      this.rumble(0.25, 0.4, 120);
    }
    this.noSprintT = Math.max(0, this.noSprintT - dt);
    // Run and gun: shooting while you sprint makes you faster, also sideways and while aiming.
    // Aiming without shooting still slows you down. The window spans single taps on a pistol.
    this.shotAgo = (this.shotAgo ?? 9) + dt;
    const firing = this.shotAgo < 0.45;
    const canSprintThisWay = firing ? ml > 0.3 && mz > -0.3 : mz > 0.3 && !it.ads;
    this.sprinting = it.sprint && canSprintThisWay && !this.downed && !this.crouch && this.legWounds < 2; // two leg wounds: no sprint
    let speed = this.sprinting ? (firing ? SPRINT_FIRING : SPRINT) : RUN;
    if (this.crouch) speed = 2.9;
    speed *= lerp(1, 0.85, this.ads) * (w.def.moveMult || 1);
    speed *= this.limp;
    if (this.downed) speed = 0.9;

    if (this.rollT > 0) {
      this.rollT -= dt;
      const k = Math.max(0, this.rollT / ROLL_TIME);
      const sp = 11 * (0.35 + 0.65 * k);
      this.vel.x = this.rollDir.x * sp;
      this.vel.z = this.rollDir.z * sp;
    } else
    // Slide
    if (it.crouchPressed && this.sprinting && this.onGround && this.sliding <= 0) {
      this.sliding = 0.8;
      const hv = Math.hypot(this.vel.x, this.vel.z) || 1;
      this.slideDir.set(this.vel.x / hv, 0, this.vel.z / hv);
      this.slideSpeed = 11.5;
      audio.play('melee', this.pos, 0.35);
    }
    if (this.rollT > 0) { /* handled above */ } else if (this.sliding > 0) {
      this.sliding -= dt;
      this.slideSpeed = Math.max(4, this.slideSpeed - 9 * dt);
      this.vel.x = this.slideDir.x * this.slideSpeed;
      this.vel.z = this.slideDir.z * this.slideSpeed;
      if (it.jump && this.onGround) { this.sliding = 0; this.vel.y = 5.8; }
      if (this.sliding <= 0) this.crouch = it.crouch;
    } else {
      if (!it.crouchPressed || !this.sprinting) this.crouch = !this.downed && it.crouch;
      const accel = this.onGround ? 14 : 3;
      this.vel.x = damp(this.vel.x, wishX * speed, accel, dt);
      this.vel.z = damp(this.vel.z, wishZ * speed, accel, dt);
      if (it.jump && this.onGround && !this.downed) { this.vel.y = 5.8; this.crouch = false; }
    }
    if (this.mountedBounds) {
      const b = this.mountedBounds;
      this.pos.x = clamp(this.pos.x, b.x0, b.x1); this.pos.z = clamp(this.pos.z, b.z0, b.z1);
    }
    if (!g.snipers.climbing(this, dt)) moveActor(g.world, this, dt);
    if (this.onGround && Math.hypot(this.vel.x, this.vel.z) > 1) this.bobT += dt * Math.hypot(this.vel.x, this.vel.z) * 1.15;

    // ---------------- Interact ----------------
    this.prompt = g.findInteractable(this);
    const pr = this.prompt;
    if (pr) {
      if (pr.hold) {
        if (it.interact) {
          if (this.hold.key !== pr.key) { this.hold.key = pr.key; this.hold.t = 0; }
          this.hold.t += dt;
          if (pr.onHold) pr.onHold(this, dt);
          if (this.hold.t >= pr.hold) { this.hold.t = 0; this.hold.key = null; pr.action(this); }
        } else { this.hold.t = 0; this.hold.key = null; }
      } else if (it.interactPressed) {
        pr.action(this);
      }
    } else { this.hold.t = 0; this.hold.key = null; }
    const padReloadBlocked = inputKind(this) === 'pad' && pr;

    // ---------------- Weapons ----------------
    if (it.slot >= 0 && !this.downed) this.switchTo(it.slot);
    if (it.cycle && !this.downed) this.cycle(it.cycle > 0 ? 1 : -1);
    w = this.weapon; // the one just drawn, from this very frame
    this.switchT = Math.max(0, this.switchT - dt);
    this.meleeT = Math.max(0, this.meleeT - dt);
    for (const q of this.weapons) if (q) q.cool = Math.max(0, q.cool - dt); // holstered guns get ready too
    if (this.gadget) { this.gadget.t -= dt; if (this.gadget.t <= 0) { this.gadget = null; this.rebuildViewmodel(); } }

    const canUse = !this.downed || !w.def.projectile;
    const wantAds = it.ads && canUse && !w.def.melee && !this.gadget && this.rollT <= 0;
    this.ads = damp(this.ads, wantAds ? 1 : 0, AIM_SPEED, dt);

    // Reload
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        const need = w.magSize - w.mag;
        const take = Math.min(w.def.shells ? 1 : need, w.reserve);
        w.mag += take; w.reserve -= take;
        if (w.def.shells && take < need && w.reserve > 0) this.startReload(); // one shell at a time
      }
    } else if (!w.def.melee && it.reload && !padReloadBlocked && w.mag < w.magSize && w.reserve > 0 && canUse) {
      this.startReload();
    }

    if (w.def.shells && w.mag <= 0 && w.reserve > 0 && this.reloadT <= 0 && canUse && !this.gadget) this.startReload(); // empty: feed it straight away

    // Auto-fire (easy mode): shoot when the crosshair rests on an enemy.
    this.autoFireT = Math.max(0, this.autoFireT - dt);
    if (autoFireOn(this) && a && !a.isDrone && a.angle < a.radius + 0.02 * this.assistScale && !w.def.melee && !w.def.projectile && w.mag > 0 && (!w.def.pellets || a.dist < w.def.range)) this.autoFireT = 0.15;
    const autoTrig = this.autoFireT > 0 && w.cool <= 0;
    // Fire
    if (w.def.shells && this.reloadT > 0 && w.mag > 0 && (it.firePressed || autoTrig)) this.reloadT = 0; // stop loading and shoot
    if (canUse && !w.def.melee && this.reloadT <= 0 && !this.gadget && !this.ui && this.rollT <= 0.08) {
      // A trigger already held when the gun comes up counts, except for rockets: those need a fresh press.
      const trig = (w.def.auto || (this.freshGun && !w.def.projectile) ? it.fire : it.firePressed) || autoTrig;
      if (!it.fire) this.freshGun = false;
      if (trig && w.cool <= 0) {
        if (w.mag <= 0) {
          if (w.reserve > 0) this.startReload();
          else if (it.firePressed) audio.play('empty', null, 0.6);
        } else {
          w.mag--;
          w.cool = 60 / w.def.rpm;
          this.freshGun = false;
          this.switchT = 0;
          this.fire(w);
        }
      }
    } else if (canUse && w.def.melee && (it.firePressed) && this.meleeT <= 0 && !this.ui) {
      this.doMelee();
    }
    if (it.melee && this.meleeT <= 0 && !this.downed && !this.ui) this.doMelee();
    this.bloom = Math.max(0, this.bloom - dt * 0.12);
    this.recoilP = damp(this.recoilP, 0, 7, dt);
    this.recoilY = damp(this.recoilY, 0, 9, dt);
    this.kick = damp(this.kick, 0, 18, dt);

    // Equipment
    if (it.molotov && this.molotovs > 0 && !this.downed && !this.gadget) {
      this.molotovs--;
      this.gadget = { type: 'molotov', t: 0.45 };
      this.rebuildViewmodel();
      g.throwMolotov(this);
    }
    if (it.flare && this.flares > 0 && !this.downed && !this.gadget) {
      this.flares--;
      this.gadget = { type: 'flaregun', t: 0.55 };
      this.rebuildViewmodel();
      g.fireFlare(this);
    }
    if (it.smoke && this.smokes > 0 && !this.downed && !this.gadget) {
      this.smokes--;
      this.gadget = { type: 'smoke', t: 0.45 };
      this.rebuildViewmodel();
      g.snipers.throwSmoke(this);
    }
    if (this.queuedCallin != null) { if (it.callin < 0) it.callin = this.queuedCallin; this.queuedCallin = null; }
    if (it.callin >= 0 && !this.downed) g.momentum.activate(it.callin, this);
    if (it.pause) g.requestPause();

    this.updateCamera(dt);
    this.updateBody(dt);
    // Find the assist target for the next frame (uses the updated camera).
    const S2 = assistStrength(this);
    this.assist = this.lock.target() || ((S2 > 0 || autoFireOn(this)) ? findAssistTarget(g, this, (0.05 + 0.07 * S2) * this.assistScale) : null);
  }

  rumble(s, w, ms) { this.input?.rumble?.(s, w, ms); }

  startReload() {
    const w = this.weapon;
    this.reloadTotal = w.reloadTime;
    this.reloadT = this.reloadTotal;
    audio.play(w.def.shells ? 'shell' : 'reload', null, 0.6);
  }

  fire(w) {
    const g = this.game;
    this.stats.shots++;
    const moving = Math.hypot(this.vel.x, this.vel.z) > 1 ? 0.006 : 0;
    let spread = lerp(w.spreadHip * 0.85 + moving + this.bloom, w.spreadAds + this.bloom * 0.3, this.ads);
    if (!this.onGround) spread += 0.03;
    if (this.sliding > 0) spread += 0.01;
    if (this.sprinting) spread += 0.012 * (1 - this.ads);
    if (this.downed) spread += 0.008;
    const origin = this.camera.getWorldPosition(new THREE.Vector3());
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    // Bullet magnetism: shots that would just miss bend onto the target.
    const S = assistStrength(this);
    const a = this.assist;
    if (S > 0 && a && !a.target.dead && a.angle < a.radius + (0.02 + 0.035 * S) * this.assistScale) {
      const to = a.point.clone().sub(origin).normalize();
      dir.lerp(to, 0.6 + 0.35 * S).normalize();
      spread *= 1 - 0.55 * S;
    }
    g.playerFire(this, w, origin, dir, spread);
    const heavy = w.def.projectile || w.def.pellets;
    this.rumble(heavy ? 0.8 : 0.15, heavy ? 0.6 : 0.3, w.def.projectile ? 220 : heavy ? 120 : 60);
    const rk = w.def.recoil * (this.ads > 0.5 ? 0.65 : 1) * (this.crouch ? 0.8 : 1);
    this.recoilP += rk;
    this.recoilY += rand(-rk, rk) * 0.6;
    this.bloom = Math.min(0.045, this.bloom + (w.def.auto ? 0.004 : 0.01));
    this.kick = 1;
    this.flashT = w.suppressed ? 0 : 0.045;
    this.shotAgo = 0;
    if (heavy) this.shake = Math.max(this.shake, w.def.projectile ? 0.35 : 0.22);
  }

  doMelee() {
    this.meleeT = 0.55;
    this.game.playerMelee(this);
  }

  updateDead(dt) {
    this.respawnT -= dt;
    const it = this.intent;
    // Spectate a living squadmate; look input orbits the camera around them.
    const s = this.game.squad.find((m) => !m.dead && !m.downed && m !== this) || this.game.squad.find((m) => !m.dead && m !== this);
    this.specYaw = (this.specYaw ?? this.yaw) - it.lookX;
    this.specPitch = clamp((this.specPitch ?? -0.35) - it.lookY, -1.2, 0.4);
    if (s) {
      const back = dirFromYawPitch(this.specYaw, this.specPitch, _d);
      this.camera.position.set(s.pos.x - back.x * 3.6, s.pos.y + 1.4 - back.y * 3.6, s.pos.z - back.z * 3.6);
      this.camera.lookAt(s.pos.x, s.pos.y + 1.2, s.pos.z);
    }
    this.body.visible = true;
    if (this.respawnT <= 0 && s && !s.downed) this.game.respawnPlayer(this, s);
  }

  updateDriving(dt) {
    const it = this.intent;
    // Free look from the cab (over the shoulder to the sides and back through the window).
    this.yaw -= it.lookX; this.pitch = clamp(this.pitch - it.lookY, -0.9, 0.8);
    this.yaw = clamp(this.yaw, -2.7, 2.7);
    if (it.interactPressed) this.game.stage.toggleDrive?.(this);
    if (it.callin >= 0) this.game.momentum.activate(it.callin, this);
    if (it.pause) this.game.requestPause();
    const t = this.game.truck;
    if (t) {
      // Seated in the open cab, looking over the hood. The camera rides the truck's bumps.
      const sh = Feel.shake(this.shake * this.shake) * 0.06;
      this.camera.position.set(t.pos.x - 0.6, 2.72 + Feel.shake(t.bounce || 0), -0.75);
      this.camera.rotation.set(this.pitch + (Math.random() - 0.5) * sh, this.yaw + (Math.random() - 0.5) * sh, Feel.shake(t.roll || 0) * 0.6);
    }
    this.camera.fov = settings.fov;
    this.camera.updateProjectionMatrix();
    const k = inputKind(this);
    this.driveT = (this.driveT || 0) + dt;
    this.prompt = this.driveT > 8 && k !== 'touch' ? null : { text: k === 'pad' ? 'Driving — left stick: steer &amp; speed · <kbd>' + glyph(this, 'interact') + '</kbd> back to the truck bed'
      : k === 'touch' ? 'Driving — joystick: steer &amp; speed · <kbd>USE</kbd> back to the truck bed'
      : 'Driving — <kbd>W</kbd>/<kbd>S</kbd> speed · <kbd>A</kbd>/<kbd>D</kbd> steer · <kbd>E</kbd> back to the truck bed' };
    this.vmHolder.visible = false;
    this.body.visible = false;
  }

  updateCamera(dt) {
    const w = this.weapon;
    this.camY = damp(this.camY, this.eyeH, 14, dt);
    const bobA = this.onGround ? Math.min(1, Math.hypot(this.vel.x, this.vel.z) / 6) * (1 - this.ads * 0.85) : 0;
    let by = Math.sin(this.bobT * 2) * 0.035 * bobA;
    // Limp: the view dips on every step onto the wounded leg.
    if (this.legWounds) by -= Math.max(0, Math.sin(this.bobT)) * 0.03 * Math.min(this.legWounds, 3) * bobA;
    const bx = Math.cos(this.bobT) * 0.025 * bobA;
    const c = this.camera;
    c.position.set(this.pos.x + Math.cos(this.yaw) * bx, this.pos.y + this.camY + by, this.pos.z - Math.sin(this.yaw) * bx);
    const sh = Feel.shake(this.shake * this.shake);
    const rk = this.rollT > 0 ? Math.sin((1 - this.rollT / ROLL_TIME) * Math.PI) : 0;
    c.rotation.set(
      this.pitch + this.recoilP + (Math.random() - 0.5) * sh * 0.08 - rk * 0.35,
      this.yaw + this.recoilY + (Math.random() - 0.5) * sh * 0.08,
      this.sliding > 0 ? 0.06 : (this.downed ? 0.25 : rk * 0.4 * (this.rollSide || 1) * -1),
    );
    const fov = settings.fov / lerp(1, w.adsZoom || 1, this.ads);
    if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
    this.vmCam.fov = lerp(58, 46, this.ads);
    this.vmCam.updateProjectionMatrix();

    // Viewmodel pose
    const vm = this.vm;
    if (!vm) return;
    this.vmHolder.visible = !this.scoped;
    const it = this.intent;
    this.swayX = damp(this.swayX, clamp(-it.lookX * 1.5, -0.06, 0.06), 10, dt);
    this.swayY = damp(this.swayY, clamp(it.lookY * 1.5, -0.06, 0.06), 10, dt);
    this.sprintAmt = damp(this.sprintAmt, this.sprinting && this.reloadT <= 0 && this.shotAgo > 0.4 && !this.intent.fire ? 1 : 0, 14, dt);
    const type = this.vmType;
    // Sights must line up exactly with the view centre, so account for the viewmodel's scale.
    const sh2 = sightHeight(type, (this.gadget ? {} : w.att)) * vm.scale.y;
    const ads = this.gadget ? 0 : this.ads;
    const hip = type === 'makarov' || type === 'flaregun' ? [0.17, -0.17, -0.38] : type === 'rpg' ? [0.2, -0.13, -0.3] : type === 'shovel' ? [0.25, -0.25, -0.35] : type === 'molotov' || type === 'smoke' ? [0.2, -0.2, -0.35] : [0.2, -0.215, -0.42];
    const adsP = [0, -sh2, type === 'makarov' ? -0.32 : type === 'rpg' ? -0.2 : type === 'mp133' ? -0.36 : -0.24];
    let x = lerp(hip[0], adsP[0], ads), y = lerp(hip[1], adsP[1], ads), z = lerp(hip[2], adsP[2], ads);
    let rx = 0, ry = 0, rz = 0;
    // bob + sway
    x += Math.cos(this.bobT) * 0.012 * bobA + this.swayX * (1 - ads * 0.7);
    y += Math.abs(Math.sin(this.bobT)) * 0.012 * bobA + this.swayY * (1 - ads * 0.7);
    // sprint
    rx += -0.25 * this.sprintAmt; ry += 0.7 * this.sprintAmt; x -= 0.04 * this.sprintAmt; y -= 0.05 * this.sprintAmt;
    // Slung: muzzle down, held low across the body.
    this.slungAmt = damp(this.slungAmt || 0, this.slung ? 1 : 0, 8, dt);
    rx += -0.9 * this.slungAmt; ry += 0.35 * this.slungAmt; y -= 0.12 * this.slungAmt; x -= 0.03 * this.slungAmt;
    // recoil
    const buck = !this.gadget && w.def.pellets;
    z += this.kick * (type === 'rpg' ? 0.12 : buck ? 0.1 : 0.045); rx += this.kick * (type === 'makarov' ? 0.18 : buck ? 0.13 : 0.05);
    // pump-action: rack the fore-end between shots
    if (vm.userData.slide && !this.gadget) {
      const k = clamp((1 - w.cool / (60 / w.def.rpm) - 0.35) / 0.5, 0, 1), rack = Math.sin(k * Math.PI);
      vm.userData.slide.position.z = 0.085 * rack; rz += 0.06 * rack; rx += 0.03 * rack;
    }
    // reload dip
    const feeding = this.reloadT > 0 && w.def.shells; // held tipped over while the shells go in
    this.feedAmt = damp(this.feedAmt || 0, feeding ? 1 : 0, 16, dt);
    if (this.feedAmt > 0.01) {
      const push = feeding ? Math.sin((1 - this.reloadT / this.reloadTotal) * Math.PI) : 0;
      rz += 0.5 * this.feedAmt; rx += (0.12 + 0.05 * push) * this.feedAmt; y += (0.015 * push - 0.04) * this.feedAmt;
    }
    if (this.reloadT > 0 && !feeding) {
      const k = 1 - this.reloadT / this.reloadTotal;
      const dip = Math.sin(Math.min(1, k * 1.1) * Math.PI);
      rx -= 0.5 * dip; rz += 0.45 * dip; y -= 0.13 * dip;
    }
    if (this.switchT > 0) y -= (this.switchT / SWITCH_TIME) * 0.3;
    if (this.meleeT > 0) {
      const k = this.meleeT / 0.55;
      const s = Math.sin(k * Math.PI);
      z -= 0.22 * s; rx -= 0.4 * s; ry += 0.6 * s; x -= 0.1 * s;
    }
    if (this.gadget) {
      const k = this.gadget.t;
      if (this.gadget.type === 'molotov' || this.gadget.type === 'smoke') { z -= Math.max(0, 0.45 - k) * 0.9; y += Math.max(0, 0.45 - k) * 0.5; rx -= 0.6; }
      else { x = 0.12; y = -0.12; z = -0.34; rx += Math.max(0, 0.55 - k) * 1.2; }
    }
    if (this.downed) { y -= 0.06; rz += 0.3; }
    if (this.rollT > 0) { const k = Math.sin((1 - this.rollT / ROLL_TIME) * Math.PI); y -= 0.3 * k; rx -= 0.6 * k; }
    vm.position.set(x, y, z);
    vm.rotation.set(rx, ry, rz);
    vm.userData.flash.visible = this.flashT > 0;
    if (this.flashT > 0) { this.flashT -= dt; vm.userData.flash.rotation.z = Math.random() * Math.PI; vm.userData.flash.scale.setScalar(rand(0.8, 1.3)); }
    this.vmCam.position.set(0, 0, 0);
  }

  updateBody(dt) {
    const b = this.body;
    b.visible = !this.hidden;
    b.position.copy(this.pos);
    b.rotation.y = this.yaw;
    this._animT = (this._animT || 0) + dt * Math.min(1.6, Math.hypot(this.vel.x, this.vel.z) / 4 + 0.3);
    animateHumanoid(b, {
      move: this.downed ? 0 : Math.min(1, Math.hypot(this.vel.x, this.vel.z) / 4),
      t: this._animT, aiming: this.weapon.type !== 'shovel', aimPitch: this.pitch * 0.6,
      crouch: this.crouch || this.sliding > 0 || this.rollT > 0, downed: this.downed,
      roll: this.rollT > 0 ? 1 - this.rollT / ROLL_TIME : 0, dead: this.dead, deadT: 1,
      reviving: this.hold.key && this.hold.key.startsWith('revive') && this.intent.interact,
      surrender: this.surrendered,
    });
  }

  // Where tracers start (approximate gun muzzle in world space).
  muzzleWorld(out = new THREE.Vector3()) {
    const c = this.camera;
    const f = c.getWorldDirection(_v);
    const right = _d.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const k = 1 - this.ads;
    return out.copy(c.position).addScaledVector(f, 0.7).addScaledVector(right, 0.16 * k).add(new THREE.Vector3(0, -0.14 * k - 0.04, 0));
  }

  respawnAt(pos) {
    this.specYaw = this.specPitch = undefined;
    this.dead = false; this.downed = false;
    this.hp = this.maxHp; this.bleed = 0;
    this.pos.copy(pos); this.vel.set(0, 0, 0);
    this.body.visible = true;
    this.reviveProgress = 0;
  }

  distTo(o) { return dist2D(this.pos, o); }
}
