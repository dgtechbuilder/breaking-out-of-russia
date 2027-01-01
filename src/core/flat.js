// Phones: flat pictures instead of models for whatever is far away. Each kind of tree and each enemy is
// photographed once from its real model (people from eight sides, in five poses), then every distant one
// is a two-triangle card that turns to the camera. All cards of a sort are a single draw call.
import * as THREE from 'three';
import { makePlant, plantParts } from './nature.js';
import { makeHumanoid, animateHumanoid, disposeHumanoid, setHeldGun } from './models.js';

const W = 1024, H = 1024;
// People: 64 x 96 pixel cells covering 1.8 x 2.1 m, 8 sides x 2 looks per row, one row per pose.
const CW = 64, CH = 96, PW = 1.8, PH = 2.1, SIDES = 8;
const POSES = [
  { move: 0, aiming: false }, { move: 1, aiming: true, t: 0.13 }, { move: 1, aiming: true, t: 0.63 },
  { move: 0, aiming: true }, { move: 0, aiming: true, crouch: true },
];
// Plants: [x, y, pixels wide, pixels high, metres wide, metres high]
const PLANT = { fir: [0, 512, 160, 256, 3.7, 5.8], pine: [160, 512, 128, 256, 3.4, 7.2], birch: [288, 512, 128, 256, 3.2, 7], bush: [416, 512, 128, 96, 1.7, 1.25] };
export const FLORA = Object.keys(PLANT);

const uFlat = { value: null };

/** Photograph everything once. looks: the two enemy looks, each { look, gun }. */
export function paintFlat(renderer, looks) {
  if (uFlat.value) return;
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 }), scene = new THREE.Scene(), data = new Uint8Array(W * H * 4);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9a9a, Math.PI * 1.05));
  const cam = new THREE.OrthographicCamera(), prev = renderer.getRenderTarget(), auto = renderer.autoClear, shadows = renderer.shadowMap.enabled;
  const color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  renderer.shadowMap.enabled = false; renderer.autoClear = false;
  rt.scissorTest = true;
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0);
  const shoot = (model, x, y, w, h, mw, mh, angle) => {
    cam.left = -mw / 2; cam.right = mw / 2; cam.top = mh; cam.bottom = 0; cam.near = 0.1; cam.far = 30; cam.updateProjectionMatrix();
    cam.position.set(Math.sin(angle) * 12, 0, Math.cos(angle) * 12); cam.lookAt(0, 0, 0);
    rt.viewport.set(x, y, w, h); rt.scissor.set(x, y, w, h);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
  };
  looks.forEach(({ look, gun }, l) => {
    const m = makeHumanoid(look);
    setHeldGun(m, gun, {});
    scene.add(m);
    POSES.forEach((pose, r) => {
      animateHumanoid(m, { t: 0, ...pose });
      for (let i = 0; i < SIDES; i++) shoot(m, (l * SIDES + i) * CW, r * CH, CW, CH, PW, PH, (i / SIDES) * Math.PI * 2);
    });
    scene.remove(m); disposeHumanoid(m);
  });
  for (const kind of FLORA) {
    const m = makePlant(kind, 1, true), [x, y, w, h, mw, mh] = PLANT[kind];
    scene.add(m); shoot(m, x, y, w, h, mw, mh, 0); scene.remove(m);
  }
  renderer.readRenderTargetPixels(rt, 0, 0, W, H, data);
  renderer.setRenderTarget(prev); renderer.setClearColor(color, alpha); renderer.autoClear = auto; renderer.shadowMap.enabled = shadows;
  rt.dispose();
  uFlat.value = finish(data);
}

/** To sRGB bytes, with the colours grown a few pixels outwards so cut-out edges have no dark fringe. */
function finish(d) {
  const lut = Uint8Array.from({ length: 256 }, (_, i) => { const v = i / 255; return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); });
  const edge = [];
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (!a) continue;
    for (let k = 0; k < 3; k++) d[i + k] = lut[Math.min(255, d[i + k] * 255 / a)];
    if (a > 0) edge.push(i);
  }
  let ring = edge;
  const known = new Uint8Array(W * H); for (const i of edge) known[i >> 2] = 1;
  for (let pass = 0; pass < 4; pass++) {
    const next = [];
    for (const i of ring) for (const s of [-4, 4, -W * 4, W * 4]) {
      const j = i + s;
      if (j < 0 || j >= d.length || known[j >> 2]) continue;
      known[j >> 2] = 1; d[j] = d[i]; d[j + 1] = d[i + 1]; d[j + 2] = d[i + 2]; next.push(j);
    }
    ring = next;
  }
  const t = new THREE.DataTexture(d, W, H);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

let cardMat = null;
function cardMaterial() {
  if (cardMat) return cardMat;
  const m = cardMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: 0.42 });
  m.customProgramCacheKey = () => 'flat';
  m.onBeforeCompile = (s) => {
    s.uniforms.uFlat = uFlat;
    s.vertexShader = `attribute vec4 aAt; attribute vec4 aRect; attribute vec3 aSize; varying vec2 vCard;
` + s.vertexShader.replace('#include <beginnormal_vertex>', `
  vec2 toCam = cameraPosition.xz - aAt.xz;
  float az = atan(toCam.x, toCam.y);
  vec3 objectNormal = normalize(vec3(sin(az), 0.9, cos(az)));`)
      .replace('#include <begin_vertex>', `
  vec3 transformed = aAt.xyz + vec3(cos(az) * position.x * aSize.x, position.y * aSize.y, -sin(az) * position.x * aSize.x);
  float side = aSize.z > 1.0 ? mod(floor((az - aAt.w) / 6.2831853 * aSize.z + 0.5), aSize.z) : 0.0;
  vCard = aRect.xy + vec2(side + position.x + 0.5, position.y) * aRect.zw;`);
    s.fragmentShader = 'uniform sampler2D uFlat; varying vec2 vCard;\n' + s.fragmentShader
      .replace('#include <map_fragment>', 'diffuseColor *= texture2D(uFlat, vCard);')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  return m;
}

/** A pile of cards drawn in one go. begin(), add(...) as many as needed, end(). */
class Cards {
  constructor(scene, max) {
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.rect = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.size = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    for (const a of [this.at, this.rect, this.size]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aAt', this.at); g.setAttribute('aRect', this.rect); g.setAttribute('aSize', this.size);
    this.max = max; this.n = 0; g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, cardMaterial());
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(x, y, z, yaw, px, py, pw, ph, w, h, sides) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.at.setXYZW(i, x, y, z, yaw);
    this.rect.setXYZW(i, px / W, py / H, pw / W, ph / H);
    this.size.setXYZ(i, w, h, sides);
  }
  end() {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) for (const a of [this.at, this.rect, this.size]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
  }
}

/** Distant enemies. */
export class FlatCrowd {
  constructor(scene) { this.cards = new Cards(scene, 80); }
  begin() { this.cards.begin(); }
  add(e, look) {
    const moving = Math.min(1, e.speed2D() / 4) > 0.12;
    const pose = moving ? 1 + (Math.floor(e.animT * 3.2) & 1) : e.crouch ? 4 : e.state === 'idle' ? 0 : 3;
    this.cards.add(e.pos.x, e.pos.y, e.pos.z, e.yaw, look * SIDES * CW, pose * CH, CW, CH, PW, PH, SIDES);
  }
  end() { this.cards.end(); }
}

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
/** All trees and bushes of a stage. Near ones are real (one shared model per kind), the rest are cards. */
export class Flora {
  /** items: [kind, x, z, scale, turn, y] */
  constructor(scene, items) {
    this.items = items; this.t = 0;
    this.cards = new Cards(scene, items.length || 1);
    this.near = {};
    for (const kind of FLORA) {
      const n = items.filter((i) => i[0] === kind).length;
      if (!n) continue;
      const { geometry, material } = plantParts(kind), m = new THREE.InstancedMesh(geometry, material, Math.min(n, 24));
      m.count = 0; m.visible = false; m.frustumCulled = false;
      scene.add(m); this.near[kind] = m;
    }
  }
  update(views, dt, zoom = 1) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.2;
    for (const k in this.near) this.near[k].count = 0;
    this.cards.begin();
    for (const [kind, x, z, s, turn, y = 0] of this.items) {
      let d = Infinity;
      for (const v of views) d = Math.min(d, Math.hypot(v.x - x, v.z - z));
      const m = this.near[kind];
      if (d * zoom < (kind === 'bush' ? 7 : 16) && m.count < m.instanceMatrix.count) {
        m.setMatrixAt(m.count++, _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(_up, turn), _s.setScalar(s)));
      } else if (kind !== 'bush' || d * zoom < 45) {
        const [px, py, pw, ph, w, h] = PLANT[kind];
        this.cards.add(x, y, z, 0, px, py, pw, ph, w * s, h * s, 1);
      }
    }
    for (const k in this.near) { const m = this.near[k]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
    this.cards.end();
  }
}
