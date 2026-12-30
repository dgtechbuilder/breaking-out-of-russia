// A little turntable that shows a 3D character in a menu (character creation, the path choice).
// Uses the same makeHumanoid model the game uses, so what you build is who you play.
// One shared renderer for every preview; mount() takes over a host element.
import * as THREE from 'three';
import { makeHumanoid, animateHumanoid, disposeHumanoid } from '../core/models.js';

let renderer = null, scene = null, camera = null, raf = 0, host = null;
let figures = [];
let dragging = false, lastX = 0, spin = 0, spinVel = 0;
const t0 = performance.now();

function ensure() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight(0xfff4ea, 0x5a4a5a, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(2, 4, -3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffb8d0, 1.4);
  rim.position.set(-3, 2, 3);
  scene.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.4, 40), new THREE.ShadowMaterial({ opacity: 0.28 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const el = renderer.domElement;
  el.style.touchAction = 'pan-y';
  el.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; el.setPointerCapture?.(e.pointerId); });
  el.addEventListener('pointermove', (e) => { if (!dragging) return; spinVel = (e.clientX - lastX) * 0.012; spin += spinVel; lastX = e.clientX; });
  const up = () => { dragging = false; };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

function clearFigures() {
  for (const f of figures) { scene.remove(f.model); disposeHumanoid(f.model); }
  figures = [];
}

/**
 * Show characters in `el`. looks: array of makeHumanoid options (1 to 4). opts.wave: the first
 * one waves hello. Call again with new looks to update; unmount() when the screen closes.
 */
export function mountPreview(el, looks, opts = {}) {
  ensure();
  if (host !== el) {
    host = el;
    el.appendChild(renderer.domElement);
  }
  setLooks(looks, opts);
  resize();
  if (!raf) raf = requestAnimationFrame(loop);
}

export function setLooks(looks, opts = {}) {
  if (!scene) return;
  clearFigures();
  const n = looks.length;
  looks.forEach((look, i) => {
    const model = makeHumanoid(look);
    model.position.x = (i - (n - 1) / 2) * 0.95;
    model.rotation.y = Math.PI + (n > 1 ? (i - (n - 1) / 2) * -0.25 : 0);
    scene.add(model);
    figures.push({ model, wave: opts.wave && i === 0, base: model.rotation.y, i });
  });
  // Frame the group: close on one character, wider for the squad line-up.
  camera.position.set(0, 1.2, n === 1 ? 4.4 : 2.2 + n * 0.92);
  camera.lookAt(0, n === 1 ? 1.0 : 0.95, 0);
}

function resize() {
  if (!host) return;
  const r = host.getBoundingClientRect();
  const w = Math.max(10, r.width), h = Math.max(10, r.height);
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', () => resize());

function loop() {
  raf = 0;
  if (!host || !host.isConnected || host.offsetParent === null) return; // hidden: stop until re-mounted
  const t = (performance.now() - t0) / 1000;
  if (!dragging) { spinVel *= 0.94; spin += spinVel; }
  for (const f of figures) {
    // Gentle sway when there's a crowd; a slow turn when it's just you.
    f.model.rotation.y = f.base + spin + (figures.length === 1 && !dragging && Math.abs(spinVel) < 0.002 ? Math.sin(t * 0.6) * 0.5 : Math.sin(t * 0.8 + f.i) * 0.1);
    animateHumanoid(f.model, { move: 0, t: t * 0.3, wave: f.wave && (t % 6) < 2.4 });
  }
  const r = host.getBoundingClientRect();
  if (Math.abs(r.width - renderer.domElement.width / renderer.getPixelRatio()) > 2) resize();
  renderer.render(scene, camera);
  raf = requestAnimationFrame(loop);
}

export function unmountPreview() {
  if (renderer?.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
  host = null;
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
}
