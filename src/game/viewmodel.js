// First-person weapon + arms.
import * as THREE from 'three';
import { makeGun, mat } from '../core/models.js';

const Z = new THREE.Vector3(0, 0, 1);

/** Tapered, rounded limb segment. w0/w1: thickness at each end; flat squashes it side to side. */
function limb(parent, from, to, w0, w1, material, flat = 1) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(w1 / 2, w0 / 2, len, 14, 1);
  geo.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(geo, material);
  m.scale.x = flat;
  m.position.copy(from).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(Z, dir.normalize());
  parent.add(m);
  return m;
}
function blob(parent, p, rx, ry, rz, material) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), material);
  m.position.copy(p); m.scale.set(rx, ry, rz);
  parent.add(m);
  return m;
}

const HANDS = {
  ak74: { r: [0, -0.1, 0.13], l: [0, -0.035, -0.31] },
  rpk: { r: [0, -0.1, 0.13], l: [0, -0.035, -0.31] },
  mp133: { r: [0, -0.055, 0.12], l: [0, -0.04, -0.31] },
  saiga: { r: [0, -0.1, 0.13], l: [0, -0.035, -0.31] },
  makarov: { r: [0, -0.075, 0.05], l: [-0.02, -0.085, 0.07] },
  rpg: { r: [0, -0.1, 0.02], l: [0, -0.1, -0.13] },
  shovel: { r: [0, -0.01, 0.12], l: [0, -0.01, -0.12] },
  flaregun: { r: [0, -0.075, 0.05], l: null },
  molotov: { r: [0, -0.03, 0.02], l: null },
  smoke: { r: [0, -0.02, 0.03], l: null },
};

// Sight height above the bore for ADS alignment.
export function sightHeight(type, att) {
  if (type === 'ak74' || type === 'rpk' || type === 'saiga') return att.optic ? 0.115 : 0.083;
  if (type === 'makarov') return att.optic ? 0.055 : 0.037;
  if (type === 'mp133') return att.optic ? 0.085 : 0.054;
  if (type === 'svd') return 0.105;
  if (type === 'rpg') return att.optic ? 0.085 : 0.07;
  return 0.05;
}

export function makeViewmodel(type, att, sleeve, skin) {
  const root = new THREE.Group();
  const pumps = type === 'mp133';
  const gun = makeGun(type, { ...att, bare: pumps });
  root.add(gun);
  const slide = new THREE.Group(); // pump-action: the fore-end and the hand on it move together
  root.add(slide);
  if (pumps) slide.add(makeGun('mp133fore'));
  const hands = HANDS[type] || HANDS.ak74;
  const sleeveM = mat(sleeve, { rough: 0.9 });
  const skinM = mat(skin, { rough: 0.7 });
  const cuffM = mat(0x222222);
  const mk = (h, elbowOff, shoulderOff, root) => {
    const hand = new THREE.Vector3(...h);
    const wrist = hand.clone().add(new THREE.Vector3(elbowOff[0] * 0.25, elbowOff[1] * 0.25, elbowOff[2] * 0.25));
    const elbow = hand.clone().add(new THREE.Vector3(...elbowOff));
    const shoulder = elbow.clone().add(new THREE.Vector3(...shoulderOff));
    // A closed fist: rounded palm, four fingers wrapped around the grip, thumb on the near side.
    const inX = elbowOff[0] > 0 ? 1 : -1;
    blob(root, hand.clone().add(new THREE.Vector3(inX * 0.012, -0.004, 0.012)), 0.034, 0.043, 0.047, skinM);
    for (let i = 0; i < 4; i++) {
      const y = hand.y + 0.03 - i * 0.0185, r = i === 3 ? 0.0175 : 0.02;
      const knuckle = new THREE.Vector3(hand.x + inX * 0.031, y, hand.z - 0.016), tip = new THREE.Vector3(hand.x - inX * 0.02, y - 0.003, hand.z - 0.041);
      limb(root, knuckle, tip, r * 1.08, r * 0.9, skinM);
      blob(root, knuckle, r * 0.56, r * 0.56, r * 0.56, skinM); blob(root, tip, r * 0.46, r * 0.46, r * 0.46, skinM);
    }
    const th0 = hand.clone().add(new THREE.Vector3(inX * 0.012, 0.03, 0.03)), th1 = hand.clone().add(new THREE.Vector3(-inX * 0.022, 0.036, -0.012));
    limb(root, th0, th1, 0.027, 0.02, skinM); blob(root, th1, 0.0105, 0.0105, 0.0105, skinM);
    limb(root, hand, wrist, 0.062, 0.056, skinM);
    limb(root, wrist, elbow, 0.082, 0.112, sleeveM);
    limb(root, wrist.clone().lerp(elbow, -0.02), wrist.clone().lerp(elbow, 0.1), 0.09, 0.092, cuffM);
    blob(root, elbow, 0.057, 0.057, 0.057, sleeveM);
    limb(root, elbow, shoulder, 0.112, 0.14, sleeveM);
  };
  mk(hands.r, [0.06, -0.22, 0.17], [0.08, -0.22, 0.18], root);
  if (hands.l) mk(hands.l, [-0.12, -0.22, 0.22], [-0.04, -0.22, 0.22], slide);
  root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  // Muzzle flash
  const fm = new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const flash = new THREE.Group();
  const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), fm);
  const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.3), fm); p2.rotation.y = Math.PI / 2; p2.position.z = -0.1;
  const p3 = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.07), fm); p3.rotation.x = Math.PI / 2; p3.position.z = -0.1;
  flash.add(p1, p2, p3);
  flash.position.copy(gun.muzzle.position);
  flash.visible = false;
  root.add(flash);
  root.userData = { gun, flash, type, slide: pumps ? slide : null };
  return root;
}
