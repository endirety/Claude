// The world: sky, sun, desert, the ramp tower and the landing field.
import * as THREE from '../vendor/three.min.js';
import * as TX from './textures.js';
import { rampSpec } from './data.js';
import { rng, barMatrix, jitter, merge, tint } from './geo.js';
import { createStands, standsFree } from './stands.js';
import { buildCity } from './city.js';
import { buildDesertLife, LANES } from './desertlife.js';
import { buildCanyon, ARCH, DINER } from './canyon.js';
import { createChopper } from './chopper.js';
import { setSearchlight } from './searchlight.js';
import { createSkyShow } from './skyshow.js';
import { buildSnowLife, liftClear, lodgeClear } from './snowlife.js';
import { buildAirfield } from './airfield.js';

// collision groups (Rapier: upper 16 bits membership, lower 16 bits filter)
export const GR = { GROUND: 1, CAR: 2, PROP: 4, DEBRIS: 8, DUMMY: 16 };
export const groups = (member, filter) => (member << 16) | filter;

export const SUN_DIR = new THREE.Vector3(0.45, 0.58, -0.68).normalize();
export const DECK = 4;                            // half width of the ramp deck
export const PIT = new THREE.Vector3(30, 0, -24); // garage turntable, beside the runway (the ramp is in the background)
export const PIT_TOP = 0.3;                       // height of the turntable surface
const PHI = 34 * Math.PI / 180;                   // slope of the drop-in
const SLAB = 0.36;                                // deck thickness

// ---------- track profile: the side view of the ramp, lip at z = 0 ----------
export function makeProfile(level) {
  const { tower: T, kick: H, angle: th } = rampSpec(level);
  const pts = [];
  let z = 0, y = T, a = 0;
  const push = () => pts.push({ z, y, a });
  const line = len => {
    if (len <= 0.01) return;
    const n = Math.max(1, Math.ceil(len)), dz = Math.cos(a) * len / n, dy = Math.sin(a) * len / n;
    for (let i = 0; i < n; i++) { z += dz; y += dy; push(); }
  };
  const arc = (R, a1) => { // turn from the current angle to a1 on a circle of radius R
    const up = a1 > a, a0 = a;
    const cz = up ? z - R * Math.sin(a) : z + R * Math.sin(a), cy = up ? y + R * Math.cos(a) : y - R * Math.cos(a);
    const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) * R / 0.5));
    for (let i = 1; i <= n; i++) {
      const t = a0 + (a1 - a0) * i / n;
      if (up) { z = cz + R * Math.sin(t); y = cy - R * Math.cos(t); } else { z = cz - R * Math.sin(t); y = cy + R * Math.cos(t); }
      a = t; push();
    }
  };
  push();
  let dropZ = null;
  if (T > 0) {
    line(12);
    dropZ = z;
    let Rt = 22, Rb = 30 + T * 0.6;
    const d0 = (Rt + Rb) * (1 - Math.cos(PHI));
    if (T < d0 * 1.3) { const k = T / (d0 * 1.3); Rt *= k; Rb *= k; }
    arc(Rt, -PHI);
    line((T - (Rt + Rb) * (1 - Math.cos(PHI))) / Math.sin(PHI));
    arc(Rb, 0);
    y = 0; a = 0; pts[pts.length - 1].y = 0; pts[pts.length - 1].a = 0;
  }
  const runZ = z;
  line(T ? Math.max(14, 40 - T * 0.6) : 46);
  const kickZ = z;
  const Rk = H / (1 - Math.cos(th));
  arc(Rk, th);
  const lip = z;
  let s = 0;
  pts.forEach((p, i) => { p.z -= lip; p.y += 0.04; if (i) s += Math.hypot(p.z - pts[i - 1].z, p.y - pts[i - 1].y); p.s = s; });
  const len = s;

  const heightAt = (zz, x = 0) => {
    if (Math.abs(x) > DECK + 0.05 || zz < pts[0].z || zz > 0) return 0;
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].z > zz) hi = m; else lo = m; }
    const A = pts[lo], B = pts[hi], t = (zz - A.z) / Math.max(1e-6, B.z - A.z);
    return A.y + (B.y - A.y) * t;
  };
  // position along the deck by distance travelled: z, y, slope angle and curvature
  const at = ss => {
    ss = Math.max(0, Math.min(len, ss));
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].s > ss) hi = m; else lo = m; }
    const A = pts[lo], B = pts[hi], d = B.s - A.s || 1e-6, t = (ss - A.s) / d;
    return { z: A.z + (B.z - A.z) * t, y: A.y + (B.y - A.y) * t, a: A.a + (B.a - A.a) * t, k: (B.a - A.a) / d };
  };
  return {
    level, T, H, th, Rk, pts, len, heightAt, at,
    startZ: pts[0].z, dropZ: dropZ === null ? null : dropZ - lip, runZ: runZ - lip, kickZ: kickZ - lip,
    lipY: pts[pts.length - 1].y, carStartS: 4,
  };
}

// collects vertices and quads for hand-built meshes
class Builder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.i = []; }
  v(x, y, z, nx, ny, nz, u, w) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, w); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); } // counter-clockwise seen from the front
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.i);
    return g;
  }
}

// ---------- sky ----------
function skyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color('#2a62c6') }, uMid: { value: new THREE.Color('#7fb2e8') },
      uHor: { value: new THREE.Color('#f3d8b6') }, uGnd: { value: new THREE.Color('#d6ad7e') },
      uSun: { value: SUN_DIR }, uSunCol: { value: new THREE.Color('#fff0d2') }, uTime: { value: 0 },
      uStars: { value: 0 }, uHalo: { value: 1 }, uCloud: { value: new THREE.Color(0.97, 0.93, 0.9) },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTop, uMid, uHor, uGnd, uSun, uSunCol, uCloud; uniform float uTime, uStars, uHalo; varying vec3 vDir;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
      float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
      void main() {
        vec3 d = normalize(vDir); float h = d.y;
        vec3 col = h > 0.0 ? mix(mix(uHor, uMid, smoothstep(0.0, 0.22, h)), uTop, smoothstep(0.18, 0.85, h)) : mix(uHor, uGnd, smoothstep(0.0, -0.06, h));
        float s = max(dot(d, uSun), 0.0);
        if (h > 0.0) {
          vec2 uv = d.xz / (h + 0.12) * 1.3 + vec2(uTime * 0.004, 0.0);
          float c = smoothstep(0.5, 0.8, fbm(uv)) * smoothstep(0.0, 0.2, h);
          vec3 cc = mix(uCloud, uSunCol * 1.25, pow(s, 5.0));
          if (uStars > 0.0) { // stars, twinkling, fading out near the horizon and behind clouds
            vec3 sd = d * 360.0, cell = floor(sd);
            float r = hash(cell.xy + cell.z * 17.13);
            if (r > 0.9955) { vec3 f = fract(sd) - 0.5; col += vec3(smoothstep(0.34, 0.0, length(f)) * (0.55 + 0.45 * sin(uTime * 2.6 + r * 700.0))) * uStars * smoothstep(0.03, 0.3, h) * (1.0 - c) * 2.2; }
          }
          col = mix(col, cc, c * 0.85);
        }
        col += uSunCol * (smoothstep(0.99955, 0.9998, s) * 14.0 + (pow(s, 14.0) * 0.5 + pow(s, 3.0) * 0.12) * uHalo);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false,
  });
}

// text atlas: up to 32 labels of 256x128 on one texture, so all of them draw in one call
function atlas(labels, paint) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
  const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  labels.forEach((t, i) => { g.save(); g.translate((i % 4) * 256, Math.floor(i / 4) * 128); paint(g, t); g.restore(); });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}
const cellUV = i => { const u0 = (i % 4) / 4, r = Math.floor(i / 4); return [u0, u0 + 0.25, 1 - (r + 1) / 8, 1 - r / 8]; };
// a text quad whose reading direction faces a camera looking down +z
function labelQuad(b, cx, cy, cz, hw, hh, i, flat) {
  const [u0, u1, v0, v1] = cellUV(i);
  let TL, TR, BR, BL;
  if (flat) { // lying on the ground
    TL = b.v(cx + hw, cy, cz + hh, 0, 1, 0, u0, v1); TR = b.v(cx - hw, cy, cz + hh, 0, 1, 0, u1, v1);
    BR = b.v(cx - hw, cy, cz - hh, 0, 1, 0, u1, v0); BL = b.v(cx + hw, cy, cz - hh, 0, 1, 0, u0, v0);
  } else {    // standing, facing -z
    TL = b.v(cx + hw, cy + hh, cz, 0, 0, -1, u0, v1); TR = b.v(cx - hw, cy + hh, cz, 0, 0, -1, u1, v1);
    BR = b.v(cx - hw, cy - hh, cz, 0, 0, -1, u1, v0); BL = b.v(cx + hw, cy - hh, cz, 0, 0, -1, u0, v0);
  }
  b.i.push(TL, BL, BR, TL, BR, TR);
}

// times of day: sky, sun (or moon), fill light, fog, reflections, exposure, and how bright the floodlights burn
export const TIMES = ['day', 'dusk', 'night'];
const TIME = {
  day: { sun: [0.45, 0.58, -0.68], sunCol: '#fff0da', sunI: 2.9, top: '#2a62c6', mid: '#7fb2e8', hor: '#f3d8b6', gnd: '#d6ad7e', disk: '#fff0d2', halo: 1, cloud: [0.97, 0.93, 0.9], stars: 0,
    hemiSky: '#d2e3ff', hemiGnd: '#c99a66', hemiI: 0.95, fog: '#efd6b4', fogNear: 320, fogFar: 2600, env: 0.6, exp: 1.0, lamps: 0, boards: 0, dust: '#cfa77a', dustA: 0.7 },
  dusk: { sun: [0.5, 0.15, 0.85], sunCol: '#ffbb82', sunI: 3.3, top: '#27357f', mid: '#d9787a', hor: '#ffbf7a', gnd: '#c98a5e', disk: '#ffd49a', halo: 1.3, cloud: [0.95, 0.46, 0.36], stars: 0,
    hemiSky: '#f4b8a0', hemiGnd: '#6a4432', hemiI: 0.55, fog: '#e39d78', fogNear: 420, fogFar: 3300, env: 0.5, exp: 0.98, lamps: 0.45, boards: 0.25, dust: '#cf8660', dustA: 0.6 },
  night: { sun: [0.5, 0.62, -0.6], sunCol: '#c3d2ff', sunI: 1.7, top: '#02060f', mid: '#08152f', hor: '#1f2f5a', gnd: '#0d111c', disk: '#e4ecff', halo: 0.3, cloud: [0.02, 0.026, 0.05], stars: 1,
    hemiSky: '#5068a8', hemiGnd: '#2a2420', hemiI: 0.62, fog: '#0b1426', fogNear: 170, fogFar: 1800, env: 0.32, exp: 1.2, lamps: 1, boards: 0.9, dust: '#2a3550', dustA: 0.35 },
};

// the same three times of day up in the snow: crisp blue noon, pink alpenglow, a moonlit night; flake: falling snow colour and opacity
const TIME_SNOW = {
  day: { sun: [0.42, 0.55, -0.72], sunCol: '#fff6ea', sunI: 2.6, top: '#2c6bd6', mid: '#86bdf0', hor: '#e9f2fb', gnd: '#dfe8f2', disk: '#fff8ea', halo: 1, cloud: [0.98, 0.99, 1], stars: 0,
    hemiSky: '#dcebff', hemiGnd: '#b7c6d8', hemiI: 1.0, fog: '#e2ecf6', fogNear: 420, fogFar: 4300, env: 0.62, exp: 0.9, lamps: 0, boards: 0, flake: [1, 1, 1], flakeA: 0.85, smoke: '#e9eef4', smokeA: 0.5 },
  dusk: { sun: [0.5, 0.14, 0.85], sunCol: '#ffb28c', sunI: 3.0, top: '#2a2d76', mid: '#c76f9c', hor: '#ffbf9c', gnd: '#d9aab0', disk: '#ffd2a8', halo: 1.3, cloud: [0.96, 0.56, 0.62], stars: 0,
    hemiSky: '#f0b7cc', hemiGnd: '#6c5c7c', hemiI: 0.62, fog: '#d79aac', fogNear: 480, fogFar: 4400, env: 0.5, exp: 0.95, lamps: 0.45, boards: 0.25, flake: [1, 0.9, 0.9], flakeA: 0.8, smoke: '#efc9cf', smokeA: 0.45 },
  night: { sun: [0.5, 0.62, -0.6], sunCol: '#b8ccff', sunI: 1.7, top: '#020813', mid: '#0a1a3c', hor: '#284572', gnd: '#18243c', disk: '#e8f0ff', halo: 0.35, cloud: [0.03, 0.04, 0.07], stars: 1,
    hemiSky: '#5a7bc4', hemiGnd: '#33415c', hemiI: 0.72, fog: '#0e1b36', fogNear: 170, fogFar: 1800, env: 0.34, exp: 1.12, lamps: 1, boards: 0.9, flake: [0.7, 0.78, 0.95], flakeA: 0.85, smoke: '#7d88a8', smokeA: 0.35, aurora: 1 },
};
// the city: a smoggy blue noon, a pink sunset with the neon coming on, and a night of neon, lit windows and wet streets.
// win: lit windows; neon: sign brightness; lampGlow, pool: street lamps and the light on the ground; board: lit billboards;
// ring, ringLit: the city in the reflections, its outline colour and its lights
const TIME_CITY = {
  day: { sun: [0.4, 0.6, -0.7], sunCol: '#fff2e2', sunI: 2.7, top: '#2f66c2', mid: '#86b3e3', hor: '#d9e3ec', gnd: '#8f949c', disk: '#fff6e6', halo: 1, cloud: [0.96, 0.96, 0.97], stars: 0,
    hemiSky: '#d6e4ff', hemiGnd: '#8a8f98', hemiI: 0.95, fog: '#c9d4df', fogNear: 300, fogFar: 2600, env: 0.7, exp: 1.0, lamps: 0, boards: 0,
    win: 0, dark: 1, neon: 0.9, lampGlow: 0.35, pool: 0, board: 0.05, ring: '#9aa8b8', ringLit: 0, steam: '#f1f3f6', steamA: 0.55 },
  dusk: { sun: [0.5, 0.13, 0.86], sunCol: '#ffa878', sunI: 3.0, top: '#1d2266', mid: '#b4527e', hor: '#ff9a6a', gnd: '#5a4050', disk: '#ffcf9a', halo: 1.3, cloud: [0.92, 0.42, 0.44], stars: 0,
    hemiSky: '#e2a2b8', hemiGnd: '#4a3346', hemiI: 0.58, fog: '#a8637a', fogNear: 380, fogFar: 3000, env: 0.55, exp: 1.0, lamps: 0.55, boards: 0.4,
    win: 0.6, dark: 0.85, neon: 1.8, lampGlow: 2.2, pool: 0.25, board: 0.3, ring: '#3a2a3e', ringLit: 0.6, steam: '#ecc2b6', steamA: 0.5 },
  night: { sun: [0.5, 0.62, -0.6], sunCol: '#a9b8ff', sunI: 1.25, top: '#04050d', mid: '#120f2c', hor: '#45305e', gnd: '#15111e', disk: '#e6ecff', halo: 0.3, cloud: [0.11, 0.07, 0.14], stars: 0.35,
    hemiSky: '#3c4a8a', hemiGnd: '#3a2440', hemiI: 0.72, fog: '#1a1430', fogNear: 160, fogFar: 2000, env: 0.5, exp: 1.15, lamps: 1, boards: 0.9,
    win: 1.0, dark: 0.5, neon: 2.8, lampGlow: 4.0, pool: 0.45, board: 0.6, ring: '#0c0d16', ringLit: 1.0, steam: '#a497cf', steamA: 0.5 },
};

// the airfield: a clear blue day over green grass, a golden evening, and a night of runway lights under the stars
const TIME_AIR = {
  day: { sun: [0.42, 0.6, -0.68], sunCol: '#fff3e2', sunI: 2.8, top: '#2765cc', mid: '#84b9ee', hor: '#dde9f3', gnd: '#7d9a5c', disk: '#fff6e4', halo: 1, cloud: [0.98, 0.98, 0.99], stars: 0,
    hemiSky: '#d4e5ff', hemiGnd: '#86a067', hemiI: 0.95, fog: '#d3e1ee', fogNear: 480, fogFar: 4600, env: 0.62, exp: 1.0, lamps: 0, boards: 0 },
  dusk: { sun: [0.5, 0.14, 0.85], sunCol: '#ffb47c', sunI: 3.1, top: '#25306f', mid: '#cc7a72', hor: '#ffc287', gnd: '#6b6a48', disk: '#ffd69c', halo: 1.3, cloud: [0.95, 0.5, 0.42], stars: 0,
    hemiSky: '#f0baa4', hemiGnd: '#4f5236', hemiI: 0.58, fog: '#d79a80', fogNear: 520, fogFar: 4200, env: 0.5, exp: 0.98, lamps: 0.45, boards: 0.25 },
  night: { sun: [0.5, 0.62, -0.6], sunCol: '#c0d0ff', sunI: 1.6, top: '#02060f', mid: '#08152f', hor: '#1f3158', gnd: '#0b1116', disk: '#e4ecff', halo: 0.3, cloud: [0.02, 0.026, 0.05], stars: 1,
    hemiSky: '#4b64a4', hemiGnd: '#1d2a22', hemiI: 0.62, fog: '#0b1426', fogNear: 220, fogFar: 2600, env: 0.32, exp: 1.2, lamps: 1, boards: 0.9 },
};

const TIMESETS = { desert: TIME, snow: TIME_SNOW, city: TIME_CITY, air: TIME_AIR };

export function createWorld(renderer, opt = {}) {
  const mobile = !!opt.mobile;
  const scene = new THREE.Scene();
  const tex = { deck: TX.deck(), ply: TX.plywood(), hazard: TX.hazard() };
  const atex = {}, arenaTex = (k, make) => atex[k] || (atex[k] = make()); // ground textures, made on first use

  // sky dome, and an environment map made from it for reflections
  const skyMat = skyMaterial();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), skyMat));
  let envRT = null;
  const bakeEnv = () => {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const old = envRT; envRT = pmrem.fromScene(envScene, 0.01, 0.1, 200);
    scene.environment = envRT.texture; pmrem.dispose(); if (old) old.dispose();
  };
  scene.environmentIntensity = 0.6;
  scene.fog = new THREE.Fog(new THREE.Color('#efd6b4'), 320, 2600);

  // light
  const hemi = new THREE.HemisphereLight(0xd2e3ff, 0xc99a66, 0.95); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0da, 2.9);
  sun.castShadow = true;
  const sh = mobile ? 26 : 34;
  sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -sh, right: sh, top: sh, bottom: -sh, near: 1, far: 420 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; sun.shadow.radius = 3;
  scene.add(sun, sun.target);

  // ---------- landing field: the strip (dirt, or packed snow), distance lines, numbers and signs ----------
  let strip = null; const fieldMats = {};
  {
    const c = document.createElement('canvas'); c.width = 64; c.height = 4;
    const g = c.getContext('2d'), grd = g.createLinearGradient(0, 0, 64, 0);
    grd.addColorStop(0, '#000'); grd.addColorStop(0.16, '#fff'); grd.addColorStop(0.84, '#fff'); grd.addColorStop(1, '#000');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 4);
    const alpha = new THREE.CanvasTexture(c);
    const L = 1180, Wd = 26;
    const geo = new THREE.PlaneGeometry(Wd, L, 1, 60); geo.rotateX(-Math.PI / 2); geo.translate(0, 0.012, L / 2 - 14);
    const uv = geo.attributes.uv, p = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + Wd / 2) / Wd, p.getZ(i) / Wd);
    strip = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ alphaMap: alpha, transparent: true, depthWrite: false, roughness: 1, envMapIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    strip.receiveShadow = true; strip.renderOrder = -2; scene.add(strip);

    const lineGeo = new THREE.PlaneGeometry(17, 0.32); lineGeo.rotateX(-Math.PI / 2);
    const lines = new THREE.InstancedMesh(lineGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 46);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 46; i++) { m.makeTranslation(0, 0.02, 25 * (i + 1)); lines.setMatrixAt(i, m); }
    lines.receiveShadow = true; lines.renderOrder = -1; scene.add(lines); fieldMats.line = lines.material;

    const nums = []; for (let d = 50; d <= 1100; d += 50) nums.push(String(d));
    const numTex = atlas(nums, (g2, t) => { g2.font = '100px "Lilita One", Impact, sans-serif'; g2.fillStyle = 'rgba(255,255,255,.9)'; g2.fillText(t, 128, 70); });
    const nb = new Builder();
    nums.forEach((t, i) => { for (const sx of [-1, 1]) labelQuad(nb, sx * 8.2, 0.025, (i + 1) * 50 - 2.4, 2.4, 1.2, i, true); });
    const numMesh = new THREE.Mesh(nb.geo(), new THREE.MeshStandardMaterial({ map: numTex, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    numMesh.receiveShadow = true; numMesh.renderOrder = -1; scene.add(numMesh); fieldMats.num = numMesh.material;

    const signs = []; for (let d = 100; d <= 1100; d += 100) signs.push(`${d} m`);
    const signTex = atlas(signs, (g2, t) => {
      g2.fillStyle = '#fffdf6'; g2.fillRect(0, 0, 256, 128); g2.strokeStyle = '#e0412f'; g2.lineWidth = 12; g2.strokeRect(6, 6, 244, 116);
      g2.fillStyle = '#1c1a21'; g2.font = '66px "Lilita One", Impact, sans-serif'; g2.fillText(t, 128, 68);
    });
    const sb = new Builder(), frames = [];
    signs.forEach((t, i) => {
      for (const sx of [-1, 1]) {
        const x = sx * 15, z = (i + 1) * 100;
        labelQuad(sb, x, 3.1, z - 0.07, 1.6, 0.8, i, false);
        frames.push(tint(new THREE.BoxGeometry(3.4, 1.8, 0.1).translate(x, 3.1, z), 0x2b2d33));
        for (const px of [-1.1, 1.1]) frames.push(tint(new THREE.BoxGeometry(0.14, 2.6, 0.14).translate(x + px, 1.3, z + 0.08), 0x6b6f78));
      }
    });
    const signMesh = new THREE.Mesh(sb.geo(), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    const frameMesh = new THREE.Mesh(merge(frames), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4 }));
    frameMesh.castShadow = true; scene.add(signMesh, frameMesh);
  }

  // ---------- grandstands full of spectators along the landing strip ----------
  const stands = createStands(scene);
  // the TV helicopter that films every run
  const chopper = createChopper(scene, { soft: TX.soft(), heightAt: (z, x) => (W.track ? W.track.heightAt(z, x) : 0) });
  const skyshow = createSkyShow(scene); // the CRASH TV blimp, and searchlights sweeping the sky after dark

  // ---------- the arena: ground, scenery and the surface of the strip (all rebuilt when the arena changes) ----------
  const free = (x, z) => Math.abs(x) > 19 && !(Math.abs(x - PIT.x) < 14 && Math.abs(z - PIT.z) < 14) && standsFree(x, z);
  const placer = (grp, r, ground, avoid) => (mesh, n, sMin, sMax, spread, sink, colors, minX = 19) => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      let x, z;
      do { x = (r() - 0.5) * 2 * spread; z = -600 + r() * 2100; } while (!free(x, z) || Math.abs(x) < minX || (avoid && avoid(x, z)));
      const s = sMin + r() * (sMax - sMin);
      q.setFromEuler(e.set((r() - 0.5) * 0.3, r() * 6.3, (r() - 0.5) * 0.3));
      m.compose(new THREE.Vector3(x, (ground ? ground(x, z) : 0) - sink * s, z), q, new THREE.Vector3(s * (0.8 + r() * 0.4), s * (0.7 + r() * 0.5), s * (0.8 + r() * 0.4)));
      mesh.setMatrixAt(i, m);
      if (colors) mesh.setColorAt(i, c.set(colors[Math.floor(r() * colors.length)]));
    }
    mesh.receiveShadow = true; grp.add(mesh);
  };

  // the height of the ground mesh itself (a 160 x 160 grid of triangles over 7 km) from the formula at its corners,
  // so things stand on the surface that is drawn and not on the smooth curve it approximates
  const onGrid = fn => (x, z) => {
    const S = 7000 / 160, gx = (x + 3500) / S, gz = (z + 3000) / S, ix = Math.floor(gx), iz = Math.floor(gz), u = gx - ix, v = gz - iz;
    const x0 = -3500 + ix * S, z0 = -3000 + iz * S, ha = fn(x0, z0), hb = fn(x0, z0 + S), hd = fn(x0 + S, z0);
    if (u + v <= 1) return ha + u * (hd - ha) + v * (hb - ha);
    const hc = fn(x0 + S, z0 + S); return hc + (1 - u) * (hb - hc) + (1 - v) * (hd - hc);
  };
  // the desert floor's height: flat where we play, dunes further out
  const duneY = (x, z) => {
    const dx = Math.max(0, Math.abs(x) - 120), dz = Math.max(0, z - 1350, -480 - z);
    const f = Math.min(1, Math.hypot(dx, dz) / 600), f2 = f * f * (3 - 2 * f);
    return f2 * Math.max(0, 26 + 18 * Math.sin(x * 0.0052 + 1.7) * Math.cos(z * 0.0047) + 10 * Math.sin(x * 0.012 - z * 0.009) + 6 * Math.sin(z * 0.023 + x * 0.004));
  };
  function desert(grp) {
    { // the desert floor: flat where we play, dunes further out
      const geo = new THREE.PlaneGeometry(7000, 7000, 160, 160);
      geo.rotateX(-Math.PI / 2); geo.translate(0, 0, 500);
      const p = geo.attributes.position, uv = geo.attributes.uv, col = new Float32Array(p.count * 3), r = rng(5);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        const dx = Math.max(0, Math.abs(x) - 120), dz = Math.max(0, z - 1350, -480 - z);
        const f = Math.min(1, Math.hypot(dx, dz) / 600), f2 = f * f * (3 - 2 * f);
        const dune = 26 + 18 * Math.sin(x * 0.0052 + 1.7) * Math.cos(z * 0.0047) + 10 * Math.sin(x * 0.012 - z * 0.009) + 6 * Math.sin(z * 0.023 + x * 0.004);
        p.setY(i, f2 * Math.max(0, dune));
        const v = 0.93 + 0.08 * Math.sin(x * 0.019 + Math.sin(z * 0.011) * 2.3) * Math.cos(z * 0.016 + x * 0.004) + (r() - 0.5) * 0.05 + f2 * 0.04;
        col[i * 3] = v; col[i * 3 + 1] = v * 0.985; col[i * 3 + 2] = v * 0.955;
        uv.setXY(i, x / 9, z / 9);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: arenaTex('sand', TX.sand), vertexColors: true, roughness: 0.97, envMapIntensity: 0.5 }));
      ground.receiveShadow = true; grp.add(ground);
    }

    // mesas on the horizon, rocks, cacti and shrubs
    const r = rng(21), mesas = [], place = placer(grp, r, onGrid(duneY), (x, z) => Math.abs(x - DINER.x) < 30 && Math.abs(z - DINER.z) < 44);
    const strata = ['#b4532d', '#c96d3c', '#dc8d55', '#a5462a', '#e3a46c', '#bf6236'].map(h => new THREE.Color(h));
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + r() * 0.3, dist = 1000 + r() * 900;
      const x = Math.cos(ang) * dist, z = 450 + Math.sin(ang) * dist * 1.1;
      const rad = 60 + r() * 150, h = 45 + r() * 130;
      let g = new THREE.CylinderGeometry(rad * (0.68 + r() * 0.2), rad, h, 9 + (i % 5), 6);
      g = jitter(g, rad * 0.16, 100 + i);
      const p = g.attributes.position, col = new Float32Array(p.count * 3);
      for (let t = 0; t < p.count; t += 3) {
        const cy = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3 + h / 2;
        const c = strata[Math.max(0, Math.floor(cy / h * 6 + (r() < 0.2 ? 1 : 0))) % strata.length];
        for (let k = 0; k < 3; k++) { col[(t + k) * 3] = c.r; col[(t + k) * 3 + 1] = c.g; col[(t + k) * 3 + 2] = c.b; }
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.translate(x, h / 2 - 6, z);
      mesas.push(g);
    }
    grp.add(new THREE.Mesh(merge(mesas), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, envMapIntensity: 0.4 })));

    const rocks = new THREE.InstancedMesh(jitter(new THREE.IcosahedronGeometry(1, 1), 0.55, 3), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), 220);
    place(rocks, 220, 0.35, 3.2, 520, 0.35, ['#9c7656', '#8a6a50', '#b08560', '#7d6150']);
    rocks.castShadow = true;

    const cactus = [];
    // ribbed tubes with domed tops; the hidden end caps are left out to keep the triangle count down
    const ribs = g => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), k = 1 - 0.18 * (0.5 + 0.5 * Math.cos(6 * Math.atan2(z, x))); p.setX(i, x * k); p.setZ(i, z * k); } g.computeVertexNormals(); return g; };
    const cyl = (r0, r1, h, x, y, z) => cactus.push(ribs(new THREE.CylinderGeometry(r0, r1, h, 12, 1, true)).translate(x, y, z), ribs(new THREE.SphereGeometry(r0, 12, 3, 0, Math.PI * 2, 0, Math.PI / 2)).translate(x, y + h / 2, z));
    cyl(0.33, 0.4, 5, 0, 2.5, 0);
    cyl(0.22, 0.22, 1.9, 0.85, 3.35, 0); cactus.push(new THREE.CylinderGeometry(0.22, 0.22, 0.75, 8, 1, true).rotateZ(Math.PI / 2).translate(0.45, 2.4, 0));
    cyl(0.2, 0.2, 1.4, -0.75, 2.6, 0); cactus.push(new THREE.CylinderGeometry(0.2, 0.2, 0.6, 8, 1, true).rotateZ(Math.PI / 2).translate(-0.4, 1.9, 0));
    const cacti = new THREE.InstancedMesh(merge(cactus), new THREE.MeshStandardMaterial({ roughness: 0.75 }), 170);
    place(cacti, 170, 0.55, 1.35, 420, 0, ['#5b8f3d', '#4f8236', '#6a9a45']);
    cacti.castShadow = true;

    const shrubGeo = jitter(new THREE.IcosahedronGeometry(1, 0), 0.4, 9); shrubGeo.scale(1, 0.55, 1);
    const shrubs = new THREE.InstancedMesh(shrubGeo, new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), 280);
    place(shrubs, 280, 0.3, 0.95, 380, 0.15, ['#8d8a4c', '#7b7a44', '#a09a5a', '#6f7a3e']);
    // the canyon: sandstone walls, hoodoos and the arch, kept off the field, the stands, the dust devil's patch,
    // and the ground the tumbleweeds blow in from
    const keepOut = (x, z, m) => !free(x, z) || Math.abs(x) < 40 + m || (x > 100 - m && x < 200 + m && z > 350 - m && z < 590 + m) ||
      (x > -215 - m && x < -140 && LANES.some(([a, b]) => z > a - 10 - m && z < b + 10 + m)) || Math.hypot(x - ARCH.x, z - ARCH.z) < 60 + m;
    dressing = buildCanyon(grp, { ground: onGrid(duneY), keepOut });
    life = buildDesertLife(grp, { ground: duneY, onPunt: p => { if (W.onWeed) W.onWeed(p); } });
  }

  // a snowy pine: four tiers of branches, each with snow lying on top
  function pineGeo() {
    const parts = [tint(new THREE.CylinderGeometry(0.14, 0.22, 1.3, 6, 1, true).translate(0, 0.65, 0), 0x5b3e2c)];
    for (const [rad, hh, y] of [[1.5, 2, 0.9], [1.2, 1.8, 2.0], [0.9, 1.6, 3.05], [0.56, 1.35, 4.0]]) {
      parts.push(tint(new THREE.ConeGeometry(rad, hh, 9, 1, true).translate(0, y + hh / 2, 0), 0x2c5a3b));
      parts.push(tint(new THREE.ConeGeometry(rad * 0.84, hh * 0.56, 9, 1, true).translate(0, y + hh * 0.72, 0), 0xf3f7fb));
    }
    return merge(parts);
  }

  // a tall spruce for the forests: five tiers drooping under their snow, darker under each tier
  function spruceGeo() {
    const shade = (g, lo, hi, y0, h) => { const p = g.attributes.position, a = new Float32Array(p.count * 3), A = new THREE.Color(lo), B = new THREE.Color(hi), c = new THREE.Color();
      for (let i = 0; i < p.count; i++) { c.copy(A).lerp(B, Math.min(1, Math.max(0, (p.getY(i) - y0) / h))); a.set([c.r, c.g, c.b], i * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const parts = [tint(new THREE.CylinderGeometry(0.12, 0.2, 1.2, 6, 1, true).translate(0, 0.6, 0), 0x4e3526)];
    for (const [rad, hh, y] of [[1.4, 2.1, 0.8], [1.15, 1.95, 1.95], [0.9, 1.75, 3.0], [0.64, 1.5, 3.95], [0.38, 1.3, 4.8]]) {
      parts.push(shade(new THREE.ConeGeometry(rad, hh, 7, 1, true).toNonIndexed().translate(0, y + hh / 2, 0), 0x163524, 0x2f6544, y, hh));
      parts.push(shade(new THREE.ConeGeometry(rad * 0.82, hh * 0.5, 7, 1, true).toNonIndexed().translate(0, y + hh * 0.75, 0), 0xc9d6e6, 0xffffff, y + hh * 0.5, hh * 0.5));
    }
    return merge(parts);
  }
  // the snowfields' height: flat where we play, rolling hills further out that climb into the mountains
  const hillY = (x, z) => {
    const dx = Math.max(0, Math.abs(x) - 120), dz = Math.max(0, z - 1350, -480 - z);
    const f = Math.min(1, Math.hypot(dx, dz) / 650), f2 = f * f * (3 - 2 * f);
    const hill = 34 + 26 * Math.sin(x * 0.0041 + 0.6) * Math.cos(z * 0.0037 + 1.1) + 14 * Math.sin(x * 0.0105 + z * 0.0071) + 5 * Math.sin(z * 0.021 - x * 0.006);
    return f2 * Math.max(0, hill) * (1 + f2 * 0.6);
  };
  const snowY = onGrid(hillY);

  function snowy(grp) {
    const r = rng(31), place = placer(grp, r, snowY, (x, z) => !lodgeClear(x, z, 5) || !liftClear(x, z, 3));
    // snowfields: flat where we play, rolling hills further out that climb into the mountains
    {
      const geo = new THREE.PlaneGeometry(7000, 7000, 160, 160);
      geo.rotateX(-Math.PI / 2); geo.translate(0, 0, 500);
      const p = geo.attributes.position, uv = geo.attributes.uv, col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        const dx = Math.max(0, Math.abs(x) - 120), dz = Math.max(0, z - 1350, -480 - z);
        const f = Math.min(1, Math.hypot(dx, dz) / 650), f2 = f * f * (3 - 2 * f);
        p.setY(i, hillY(x, z));
        const v = 0.9 + 0.06 * Math.sin(x * 0.017 + Math.sin(z * 0.013) * 2.1) * Math.cos(z * 0.015 - x * 0.005) + (r() - 0.5) * 0.04 - f2 * 0.03;
        col[i * 3] = v * 0.955; col[i * 3 + 1] = v * 0.975; col[i * 3 + 2] = v;
        uv.setXY(i, x / 8, z / 8);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: arenaTex('snow', TX.snow), vertexColors: true, roughness: 0.78, envMapIntensity: 0.75 }));
      ground.receiveShadow = true; grp.add(ground);
    }
    // a ring of alpine massifs all round, each a big peak with a shoulder or two: ridges and gullies run down the
    // faces; snow lies on the gentle faces and up high, dark rock shows on the steep ones. A paler range stands behind
    {
      const peaks = [], C = h => new THREE.Color(h), TAU = Math.PI * 2;
      const snowA = C('#f6f9fd'), snowB = C('#dde7f3'), snowC = C('#c8d5e6'), rock = ['#4c5563', '#5b6676', '#414956', '#6a7484', '#535b68'].map(C);
      const massif = (x, z, rad, h, seed, R = 8, S = 20) => {
        const rr = rng(seed), ph = [rr() * TAU, rr() * TAU, rr() * TAU], k = 2 + Math.floor(rr() * 3), lean = (rr() - 0.5) * 0.5;
        const pts = [];
        for (let i = 0; i <= R; i++) {
          const u = i / R, row = [];
          for (let j = 0; j < (i ? S : 1); j++) {
            const a = j / S * TAU;
            const ridge = 1 - Math.abs(Math.sin(a * k * 0.5 + ph[0] + u * 0.9)); // a few main ridges, twisting a little on the way down
            const gully = Math.abs(Math.sin(a * (k + 4) * 0.5 + ph[1] - u * 1.6));
            const foot = rad * (0.82 + 0.3 * ridge + 0.08 * Math.sin(a * 5 + ph[2]));
            const y = h * Math.pow(1 - u, 1.3) * (1 - 0.18 * gully * Math.sin(u * Math.PI)) + (rr() - 0.5) * h * 0.035 * (i ? 1 : 0);
            const rr2 = foot * u * (1 + (rr() - 0.5) * 0.12 * (i ? 1 : 0));
            row.push(new THREE.Vector3(Math.cos(a) * rr2 + lean * h * u * 0.1, Math.max(-12, y), Math.sin(a) * rr2));
          }
          pts.push(row);
        }
        const pos = [], col = [], A = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3();
        const tri = (p0, p1, p2) => {
          A.subVectors(p1, p0); B.subVectors(p2, p0); N.crossVectors(A, B).normalize();
          if (N.y < 0) { N.negate(); [p1, p2] = [p2, p1]; }
          const hy = (p0.y + p1.y + p2.y) / 3 / h, ny = N.y, wob = 0.08 * Math.sin((p0.x + p0.z) * 0.02 + seed);
          let c;
          if (hy > 0.86 + wob || (ny > 0.66 && hy > 0.08) || (ny > 0.5 && hy > 0.5 + wob)) c = ny > 0.8 ? snowA : ny > 0.62 ? snowB : snowC;
          else c = rock[Math.floor(rr() * rock.length)];
          for (const q of [p0, p1, p2]) { pos.push(q.x + x, q.y, q.z + z); col.push(c.r, c.g, c.b); }
        };
        for (let j = 0; j < S; j++) tri(pts[0][0], pts[1][(j + 1) % S], pts[1][j]);
        for (let i = 1; i < R; i++) for (let j = 0; j < S; j++) {
          const a0 = pts[i][j], a1 = pts[i][(j + 1) % S], b0 = pts[i + 1][j], b1 = pts[i + 1][(j + 1) % S];
          tri(a0, a1, b1); tri(a0, b1, b0);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.computeVertexNormals();
        peaks.push(g);
      };
      for (let i = 0; i < 17; i++) {
        const ang = (i / 17) * Math.PI * 2 + r() * 0.3, dist = 1150 + r() * 850;
        const x = Math.cos(ang) * dist, z = 450 + Math.sin(ang) * dist * 1.1;
        const rad = 230 + r() * 230, h = 260 + r() * 380;
        massif(x, z, rad, h, 300 + i);
        // a shoulder or two beside the main peak, along the ring
        for (let s = 0; s < 1 + (i % 2); s++) {
          const da = (s ? -1 : 1) * (0.08 + r() * 0.06), d2 = dist + (r() - 0.3) * 260;
          massif(Math.cos(ang + da) * d2, 450 + Math.sin(ang + da) * d2 * 1.1, rad * (0.55 + r() * 0.25), h * (0.45 + r() * 0.25), 400 + i * 3 + s, 7, 16);
        }
      }
      for (let i = 0; i < 12; i++) { // the far range: bigger, simpler, lost in the haze
        const ang = (i / 12) * Math.PI * 2 + 0.2 + r() * 0.3, dist = 2700 + r() * 700;
        massif(Math.cos(ang) * dist, 450 + Math.sin(ang) * dist * 1.1, 500 + r() * 300, 560 + r() * 420, 600 + i, 6, 14);
      }
      grp.add(new THREE.Mesh(merge(peaks), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, envMapIntensity: 0.5 })));
    }
    // groves of pines, kept back from the strip so the cameras see past them
    {
      const N = 460, pines = new THREE.InstancedMesh(pineGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }), N);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), sc = new THREE.Vector3(), at = new THREE.Vector3();
      const groves = []; for (let i = 0; i < 46; i++) { const side = i % 2 ? 1 : -1; groves.push([side * (38 + r() * 520), -560 + r() * 2000, 10 + r() * 26]); }
      for (let i = 0; i < N; i++) {
        let x, z, tries = 0;
        do { const [gx, gz, gr] = groves[i % groves.length], a = r() * 6.28, d = Math.sqrt(r()) * gr; x = gx + Math.cos(a) * d; z = gz + Math.sin(a) * d; } while ((!free(x, z) || Math.abs(x) < 32 || !lodgeClear(x, z, 10) || !liftClear(x, z, 7)) && ++tries < 20);
        const s = 0.9 + r() * 1.3;
        m.compose(at.set(x, snowY(x, z) - 0.3, z), q.setFromEuler(e.set(0, r() * 6.3, 0)), sc.set(s, s * (0.9 + r() * 0.3), s));
        pines.setMatrixAt(i, m); pines.setColorAt(i, c.set(['#ffffff', '#eef4ee', '#dfe9df', '#f3f3ea'][Math.floor(r() * 4)]));
      }
      pines.receiveShadow = true; grp.add(pines);
    }
    // forest belts beyond the fences: tall spruces in patches with clearings between, a clearing round the lodge and a
    // cut up the hillside for the chairlift
    {
      const N = mobile ? 1100 : 1600, sp = new THREE.InstancedMesh(spruceGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }), N);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), sc = new THREE.Vector3(), at = new THREE.Vector3();
      const dens = (x, z) => 0.5 + 0.5 * Math.sin(x * 0.027 + Math.sin(z * 0.011) * 2.4) * Math.cos(z * 0.019 - x * 0.006) + 0.25 * Math.sin(z * 0.061 + x * 0.043);
      const step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
      const tints = ['#ffffff', '#e9f1ec', '#dde9e4', '#f3f1e4', '#d6e4e0'];
      let i = 0;
      for (let tries = 0; i < N && tries < N * 40; tries++) {
        const side = r() < 0.5 ? -1 : 1, ax = 46 + r() * 104, x = side * ax, z = -300 + r() * 1750;
        // thick in patches, thinning out towards the field so the edge of the wood is ragged
        if (r() > step(0.42, 0.62, dens(x, z)) * step(44, 66, ax) || !free(x, z) || !lodgeClear(x, z, 14) || !liftClear(x, z, 10)) continue;
        const s = 1.0 + r() * 1.25 + Math.min(0.6, (ax - 46) / 160);
        m.compose(at.set(x, snowY(x, z) - 0.3, z), q.setFromEuler(e.set((r() - 0.5) * 0.06, r() * 6.3, (r() - 0.5) * 0.06)), sc.set(s, s * (0.92 + r() * 0.3), s));
        sp.setMatrixAt(i, m); sp.setColorAt(i, c.set(tints[Math.floor(r() * tints.length)])); i++;
      }
      sp.count = i; sp.receiveShadow = true; grp.add(sp);
    }
    // orange snow fences along the field (and on the left between the stands)
    {
      const planes = [], posts = [];
      const run = (x, z0, z1) => {
        const L = z1 - z0, g = new THREE.PlaneGeometry(L, 1.1).rotateY(Math.PI / 2).translate(x, 0.62, (z0 + z1) / 2), uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * L / 2.2);
        planes.push(g); for (let z = z0; z <= z1 + 0.01; z += 3) posts.push([x, z]);
      };
      run(24, -12, 1000);
      for (const [z0, z1] of [[-12, 12], [82, 140], [203, 320], [375, 1000]]) run(-24, z0, z1);
      const fence = new THREE.Mesh(merge(planes), new THREE.MeshStandardMaterial({ map: arenaTex('fence', TX.snowFence), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.65 }));
      fence.receiveShadow = true; grp.add(fence);
      const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.06, 1.35, 6).translate(0, 0.67, 0), new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.8 }), posts.length), mm = new THREE.Matrix4();
      posts.forEach(([x, z], i) => pm.setMatrixAt(i, mm.makeTranslation(x, 0, z)));
      grp.add(pm);
    }
    // rocks with snow lying on top
    {
      const g = jitter(new THREE.IcosahedronGeometry(1, 1), 0.55, 3), nr = g.attributes.normal, col = new Float32Array(nr.count * 3);
      for (let t = 0; t < nr.count; t += 3) {
        const c = nr.getY(t) > 0.42 ? [0.95, 0.97, 1] : [0.42, 0.46, 0.52];
        for (let k = 0; k < 3; k++) col.set(c, (t + k) * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const rocks = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), 180);
      place(rocks, 180, 0.4, 3, 520, 0.35, ['#ffffff', '#e9edf2', '#d9dfe7']);
      rocks.castShadow = true;
    }
    // soft drifts of snow
    const driftGeo = jitter(new THREE.IcosahedronGeometry(1, 1), 0.3, 11); driftGeo.scale(1.6, 0.34, 1.2); driftGeo.computeVertexNormals();
    const drifts = new THREE.InstancedMesh(driftGeo, new THREE.MeshStandardMaterial({ color: 0xf1f5fa, roughness: 0.8, envMapIntensity: 0.7 }), 240);
    place(drifts, 240, 0.6, 2.4, 420, 0.12, ['#ffffff', '#eef3f9', '#e3eaf3']);
    life = buildSnowLife(grp, { ground: snowY, bulbMat });
  }

  let arenaGroup = null, city = null, life = null, dressing = null;
  function buildArena(id) {
    if (arenaGroup) {
      scene.remove(arenaGroup);
      arenaGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); for (const m of [].concat(o.material || [])) m.dispose(); if (o.isInstancedMesh) o.dispose(); });
    }
    if (city) { city.dispose(); city = null; }
    life = null; dressing = null;
    arenaGroup = new THREE.Group(); scene.add(arenaGroup);
    skyshow.setArena(id);
    if (id === 'snow') snowy(arenaGroup);
    else if (id === 'city') { city = buildCity(arenaGroup, { envScene, arenaTex, poles: POLES }); city.setHdr(W.hdr); }
    else if (id === 'air') life = buildAirfield(arenaGroup, { arenaTex });
    else desert(arenaGroup);
    const sm = strip.material, SURF = { snow: ['pack', TX.snowpack, 0.38, 1], city: ['road', TX.road, 0.45, 1.1] }[id] || ['dirt', TX.dirt, 1, 0.5];
    sm.map = arenaTex(SURF[0], SURF[1]); sm.roughness = SURF[2]; sm.envMapIntensity = SURF[3]; sm.needsUpdate = true;
    // white paint vanishes on snow: blue lines and red numbers there, like an ice rink
    // and on the runway the show's distance marks are yellow, apart from the runway's own white paint
    fieldMats.line.color.set({ snow: '#2a66d9', air: '#ffc21a' }[id] || '#ffffff'); fieldMats.line.opacity = { snow: 0.8, air: 0.85 }[id] || 0.72;
    fieldMats.num.color.set({ snow: '#d8283a', air: '#ffc21a' }[id] || '#ffffff');
    strip.visible = id !== 'air'; // the runway is its own landing strip
    snowfall.visible = id === 'snow';
  }

  // ---------- falling snow: a box of flakes that follows the camera and wraps round it (all in the shader) ----------
  const snowfall = (() => {
    const n = mobile ? 2300 : 3400, B = new THREE.Vector3(40, 24, 40), rr = rng(78);
    const pos = new Float32Array(n * 3), rnd = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = rr() * B.x; pos[i * 3 + 1] = rr() * B.y; pos[i * 3 + 2] = rr() * B.z; rnd[i] = rr(); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aR', new THREE.BufferAttribute(rnd, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: B }, uPx: { value: 900 }, uCol: { value: new THREE.Color(1, 1, 1) }, uOp: { value: 0.9 } },
      vertexShader: /* glsl */`
        attribute float aR; uniform float uTime, uPx; uniform vec3 uCam, uBox; varying float vA;
        void main() {
          vec3 p = position;
          p.y -= uTime * (1.15 + aR * 0.9);
          p.x += uTime * 0.8 + sin(uTime * (0.7 + aR) + aR * 40.0) * 0.55;
          p.z += cos(uTime * (0.5 + aR * 0.6) + aR * 23.0) * 0.45;
          vec3 o = uCam - uBox * 0.5;
          p = mod(p - o, uBox) + o;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = -mv.z;
          gl_PointSize = clamp(uPx * (0.045 + aR * 0.05) / max(d, 0.1), 1.5, 30.0);
          vA = smoothstep(0.4, 1.6, d) * (1.0 - smoothstep(uBox.x * 0.32, uBox.x * 0.5, length(p - uCam)));
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uCol; uniform float uOp; varying float vA;
        void main() {
          float a = smoothstep(0.5, 0.12, length(gl_PointCoord - 0.5)) * vA * uOp;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uCol, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 7; pts.visible = false;
    scene.add(pts);
    return pts;
  })();

  // ---------- pit area for the garage: concrete pad and a turntable ----------
  const pit = new THREE.Group(); pit.position.copy(PIT); scene.add(pit);
  {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(20, 0.12, 20), new THREE.MeshStandardMaterial({ color: 0xa39d93, roughness: 0.92 }));
    pad.position.y = 0.06; pad.receiveShadow = true; pit.add(pad);
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.9, 4.15, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffcc1f, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    ring.position.y = 0.121; pit.add(ring);
  }
  const turntable = new THREE.Group(); pit.add(turntable);
  {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.6, 0.18, 64), new THREE.MeshStandardMaterial({ color: 0x2a2c32, metalness: 0.7, roughness: 0.35 }));
    disc.position.y = 0.21; disc.receiveShadow = true; disc.castShadow = true; turntable.add(disc);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.06, 8, 64).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xff4a1c, emissive: 0xff4a1c, emissiveIntensity: 0.6, roughness: 0.5 }));
    lip.position.y = PIT_TOP; turntable.add(lip);
    const stripes = new THREE.Mesh(new THREE.RingGeometry(1.2, 3.3, 48, 1, 0, Math.PI * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x34363d, metalness: 0.6, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    stripes.position.y = PIT_TOP + 0.002; turntable.add(stripes);
  }
  // the showroom light after dark: a warm pool on the turntable, and the searchlight shader aimed at the car from above
  const showPool = new THREE.Mesh(new THREE.CircleGeometry(4.8, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: TX.soft(), color: 0xfff3e3, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  showPool.position.y = PIT_TOP + 0.012; showPool.renderOrder = 2; showPool.visible = false; pit.add(showPool);
  const SHOW_FROM = new THREE.Vector3(PIT.x + 4.4, PIT_TOP + 9.5, PIT.z + 5.6), SHOW_AT = new THREE.Vector3(PIT.x, PIT_TOP + 0.7, PIT.z);
  let showK = 0;

  // ---------- the ramp (rebuilt whenever the ramp is upgraded) ----------
  const mats = {
    deck: new THREE.MeshStandardMaterial({ map: tex.deck, roughness: 0.8, metalness: 0.05 }),
    ply: new THREE.MeshStandardMaterial({ map: tex.ply, roughness: 0.78 }),
    under: new THREE.MeshStandardMaterial({ map: tex.ply, color: 0x8a7a68, roughness: 0.9 }),
    rail: new THREE.MeshStandardMaterial({ map: tex.hazard, roughness: 0.6, side: THREE.DoubleSide }),
    lip: new THREE.MeshStandardMaterial({ map: tex.hazard, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xa8b0ba, metalness: 0.7, roughness: 0.4 }),
    post: new THREE.MeshStandardMaterial({ color: 0x2b2d33, metalness: 0.5, roughness: 0.5 }),
    banner: new THREE.MeshStandardMaterial({ map: TX.banner('RAMP WRECK'), roughness: 0.7 }),
    flag: new THREE.MeshStandardMaterial({ color: 0xff3b1f, roughness: 0.8, side: THREE.DoubleSide }),
  };
  let trackGroup = null;
  const BULBS = ['#ff3b30', '#ffd60a', '#30d158', '#ff9f0a', '#0a84ff', '#ff4fa3'];
  const bulbGeo = new THREE.IcosahedronGeometry(0.075, 0), bulbMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const starMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffb000, emissiveIntensity: 0.7, metalness: 0.5, roughness: 0.3 }); // the star on the garage tree

  function buildTrack(level) {
    const P = makeProfile(level);
    if (trackGroup) { scene.remove(trackGroup); trackGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    const grp = new THREE.Group(); trackGroup = grp; scene.add(grp);
    const pts = P.pts, n = pts.length;
    const yb = p => p.z >= P.kickZ - 0.01 ? 0 : Math.max(0, p.y - SLAB);

    const top = new Builder(), side = new Builder(), under = new Builder(), rail = new Builder(), wall = new Builder();
    for (const p of pts) {
      const ny = Math.cos(p.a), nz = -Math.sin(p.a);
      p.iL = top.v(-DECK, p.y, p.z, 0, ny, nz, 0, p.s / 16); p.iR = top.v(DECK, p.y, p.z, 0, ny, nz, 1, p.s / 16);
    }
    for (let i = 0; i < n - 1; i++) top.quad(pts[i].iL, pts[i + 1].iL, pts[i + 1].iR, pts[i].iR);
    for (const sx of [-1, 1]) {
      const ids = pts.map(p => { const b = yb(p), u = sx * p.z / 2.4; return [side.v(sx * DECK, p.y, p.z, sx, 0, 0, u, p.y / 2.4), side.v(sx * DECK, b, p.z, sx, 0, 0, u, b / 2.4)]; });
      for (let i = 0; i < n - 1; i++) { const [t0, b0] = ids[i], [t1, b1] = ids[i + 1]; if (sx > 0) side.quad(t0, t1, b1, b0); else side.quad(t0, b0, b1, t1); }
      const rs = pts.map(p => [rail.v(sx * (DECK + 0.07), p.y + 0.56, p.z, sx, 0, 0, p.s / 0.7, 0), rail.v(sx * (DECK + 0.07), p.y + 0.74, p.z, sx, 0, 0, p.s / 0.7, 1)]);
      for (let i = 0; i < n - 1; i++) rail.quad(rs[i][0], rs[i + 1][0], rs[i + 1][1], rs[i][1]);
      const ws = pts.map(p => [wall.v(sx * DECK, p.y, p.z, 0, 0, 0, 0, 0), wall.v(sx * DECK, p.y + 0.85, p.z, 0, 0, 0, 0, 0)]);
      for (let i = 0; i < n - 1; i++) wall.quad(ws[i][0], ws[i + 1][0], ws[i + 1][1], ws[i][1]);
    }
    { // vertical back of the kicker
      const Lp = pts[n - 1], y = Lp.y;
      side.quad(side.v(-DECK, 0, Lp.z, 0, 0, 1, -DECK / 2.4, 0), side.v(DECK, 0, Lp.z, 0, 0, 1, DECK / 2.4, 0), side.v(DECK, y, Lp.z, 0, 0, 1, DECK / 2.4, y / 2.4), side.v(-DECK, y, Lp.z, 0, 0, 1, -DECK / 2.4, y / 2.4));
      const F = pts[0], b0 = yb(F);
      if (F.y - b0 > 0.05) side.quad(side.v(DECK, b0, F.z, 0, 0, -1, 0, b0 / 2.4), side.v(-DECK, b0, F.z, 0, 0, -1, 8 / 2.4, b0 / 2.4), side.v(-DECK, F.y, F.z, 0, 0, -1, 8 / 2.4, F.y / 2.4), side.v(DECK, F.y, F.z, 0, 0, -1, 0, F.y / 2.4));
    }
    for (let i = 0; i < n - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      if (q.z > P.kickZ || (yb(p) <= 0 && yb(q) <= 0)) continue;
      under.quad(under.v(-DECK, yb(p), p.z, 0, -1, 0, 0, p.s / 2.4), under.v(DECK, yb(p), p.z, 0, -1, 0, 8 / 2.4, p.s / 2.4), under.v(DECK, yb(q), q.z, 0, -1, 0, 8 / 2.4, q.s / 2.4), under.v(-DECK, yb(q), q.z, 0, -1, 0, 0, q.s / 2.4));
    }
    const add = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; grp.add(m); return m; };
    add(top.geo(), mats.deck); add(side.geo(), mats.ply); if (under.i.length) add(under.geo(), mats.under); add(rail.geo(), mats.rail, false);

    { // hazard stripes on the lip
      const b = new Builder(), ids = [];
      for (let j = 0; j <= 4; j++) {
        const q = P.at(P.len - 0.9 + j * 0.225), ny = Math.cos(q.a), nz = -Math.sin(q.a);
        ids.push([b.v(-DECK, q.y + ny * 0.012, q.z + nz * 0.012, 0, ny, nz, 0, j / 4), b.v(DECK, q.y + ny * 0.012, q.z + nz * 0.012, 0, ny, nz, 8, j / 4)]);
      }
      for (let j = 0; j < 4; j++) b.quad(ids[j][0], ids[j + 1][0], ids[j + 1][1], ids[j][1]);
      add(b.geo(), mats.lip, false);
    }

    // steel scaffolding under the tower and the drop-in
    const bars = [], hb = zz => P.heightAt(zz) - SLAB - 0.02;
    const zs = []; for (let zz = P.startZ + 0.3; zz < P.kickZ - 1; zz += 2.5) zs.push(zz);
    zs.forEach((z1, k) => {
      const h1 = hb(z1); if (h1 < 0.6) return;
      for (const x of [-3.6, 3.6]) bars.push([x, 0, z1, x, h1, z1, 0.16]);
      bars.push([-3.6, h1, z1, 3.6, h1, z1, 0.13]);
      const z2 = zs[k + 1], h2 = z2 !== undefined ? hb(z2) : 0;
      for (let yy = 2.2; yy < h1 - 0.3; yy += 2.2) {
        bars.push([-3.6, yy, z1, 3.6, yy, z1, 0.08]);
        if (z2 !== undefined && h2 > yy + 0.2) for (const x of [-3.6, 3.6]) { bars.push([x, yy, z1, x, yy, z2, 0.08]); bars.push([x, yy - 2.2, z1, x, yy, z2, 0.06]); }
      }
    });
    if (bars.length) {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mats.steel, bars.length), m = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3();
      bars.forEach((B, i) => im.setMatrixAt(i, barMatrix(a.set(B[0], B[1], B[2]), b.set(B[3], B[4], B[5]), B[6], m)));
      im.castShadow = true; im.receiveShadow = true; grp.add(im);
    }
    { // rail posts
      const posts = []; for (let s = 1; s < P.len; s += 2.5) posts.push(P.at(s));
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.78, 0.09), mats.post, posts.length * 2), m = new THREE.Matrix4();
      posts.forEach((q, i) => { for (const sx of [0, 1]) { m.makeTranslation((sx ? 1 : -1) * (DECK + 0.08), q.y + 0.39, q.z); im.setMatrixAt(i * 2 + sx, m); } });
      im.castShadow = true; grp.add(im);
    }
    if (W.arena === 'snow') { // strings of coloured bulbs hanging along both rails
      const bulbs = []; for (let s = 1.2; s < P.len - 0.6; s += 0.62) bulbs.push([P.at(s), s]);
      const im = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbs.length * 2), m = new THREE.Matrix4(), c = new THREE.Color();
      bulbs.forEach(([q, s], i) => {
        const sag = 0.13 * Math.sin(Math.PI * (((s - 1) % 2.5) / 2.5)); // swags between the posts
        for (const sx of [0, 1]) { m.makeTranslation((sx ? 1 : -1) * (DECK + 0.075), q.y + 0.8 - sag, q.z); im.setMatrixAt(i * 2 + sx, m); im.setColorAt(i * 2 + sx, c.set(BULBS[(i + sx * 2) % BULBS.length])); }
      });
      grp.add(im);
    }
    { // start gate with the banner
      const q = P.at(P.carStartS + 2.6), y0 = q.y;
      for (const sx of [-1, 1]) { const post = add(new THREE.BoxGeometry(0.4, 6.9, 0.4), mats.post); post.position.set(sx * 4.8, y0 + 3.45, q.z); }
      const front = add(new THREE.PlaneGeometry(9.8, 1.55).rotateY(Math.PI), mats.banner, true); front.position.set(0, y0 + 6.0, q.z - 0.03);
      const back = add(new THREE.PlaneGeometry(9.8, 1.55), mats.banner, false); back.position.set(0, y0 + 6.0, q.z + 0.03);
    }
    { // flags on the lip
      const fy = P.lipY;
      for (const sx of [-1, 1]) {
        const pole = add(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 6), mats.post); pole.position.set(sx * 4.7, fy + 1.7, -0.3);
        const fg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.7, 0), new THREE.Vector3(0, -0.35, 1.1)]);
        fg.computeVertexNormals();
        const flag = add(fg, mats.flag, false); flag.position.set(sx * 4.7, fy + 3.35, -0.3);
      }
    }

    // collision shapes: the deck surface on its own (smooth edges), the sides and the guard walls
    const pack = list => {
      const v = [], ix = [];
      for (const b of list) { const o = v.length / 3; for (const x of b.p) v.push(x); for (const k of b.i) ix.push(k + o); }
      return [new Float32Array(v), new Uint32Array(ix)];
    };
    P.colDeck = pack([top]); P.colSides = pack([side, wall]);
    W.track = P;
    return P;
  }

  // ---------- floodlight towers along the strip: plain by day, blazing at night ----------
  const POLES = [[-20.5, 4], [-20.5, 112], [-20.5, 262], [-20.5, 420], [-20.5, 620], [20.5, 30], [20.5, 150], [20.5, 300], [20.5, 480], [20.5, 700]];
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d0, emissive: 0xfff2cc, emissiveIntensity: 0, roughness: 0.4 });
  const haloMat = new THREE.SpriteMaterial({ map: TX.soft(), color: 0xfff0d0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: true });
  {
    const steel = [], lamps = [], Hh = 17;
    for (const [x, z] of POLES) {
      const f = x < 0 ? 1 : -1; // faces the strip
      steel.push(tint(new THREE.CylinderGeometry(0.16, 0.26, Hh, 8).translate(x, Hh / 2, z), 0x5b5f68));
      steel.push(tint(new THREE.BoxGeometry(0.6, 0.14, 3.4).translate(x, Hh - 0.2, z), 0x4a4e57));
      steel.push(tint(new THREE.BoxGeometry(0.34, 1.55, 3.1).translate(x + f * 0.05, Hh + 0.75, z), 0x2f3239));
      for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
        lamps.push(new THREE.CircleGeometry(0.27, 14).rotateY(f * Math.PI / 2).translate(x + f * 0.23, Hh + 0.38 + r * 0.74, z + (c - 1.5) * 0.74));
      }
      const halo = new THREE.Sprite(haloMat); halo.position.set(x + f * 0.8, Hh + 0.75, z); halo.scale.set(6.5, 6.5, 1); scene.add(halo);
    }
    const st = new THREE.Mesh(merge(steel), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.5 }));
    st.castShadow = true; scene.add(st);
    scene.add(new THREE.Mesh(merge(lamps), lampMat));
  }

  // ---------- physics: ground and ramp colliders for a fresh Rapier world ----------
  function addStatic(rw, R) {
    const body = rw.createRigidBody(R.RigidBodyDesc.fixed());
    const all = groups(GR.GROUND, 0xffff);
    rw.createCollider(R.ColliderDesc.cuboid(3000, 2, 3000).setTranslation(0, -2, 500).setFriction(W.groundFriction).setRestitution(0.05).setCollisionGroups(all), body);
    const P = W.track;
    let deck = null;
    try { deck = R.ColliderDesc.trimesh(P.colDeck[0], P.colDeck[1], R.TriMeshFlags.FIX_INTERNAL_EDGES); } catch (e) { deck = null; }
    if (!deck) deck = R.ColliderDesc.trimesh(P.colDeck[0], P.colDeck[1]);
    rw.createCollider(deck.setFriction(0.7).setCollisionGroups(all), body);
    rw.createCollider(R.ColliderDesc.trimesh(P.colSides[0], P.colSides[1]).setFriction(0.5).setCollisionGroups(all), body);
  }

  const W = {
    scene, sun, hemi, sky, pit, turntable, track: null, mobile, stands, poles: POLES, snowfall, chopper, skyshow,
    buildTrack, addStatic, arena: 'desert', groundFriction: 0.85, xmas: { bulb: bulbMat, star: starMat },
    // move to another arena: its ground and scenery, the ramp's dressing, its sky for the time of day
    setArena(id, friction = 0.85) {
      W.arena = TIMESETS[id] ? id : 'desert'; W.groundFriction = friction;
      buildArena(W.arena);
      if (W.track) buildTrack(W.track.level);
      W.setTime(W.time || 'day');
    },
    // with the glow off, light is added on the screen after tone mapping: the city's lamp pools are redone for that
    hdr: true,
    get life() { return life; },
    setHdr(on) { W.hdr = on; if (city) { city.setHdr(on); city.setTime(W.timeT || TIMESETS.city.night); } },
    heightAt: (z, x) => (W.track ? W.track.heightAt(z, x) : 0),
    update(dt, focus, cam, mode) {
      stands.update(dt);
      chopper.update(dt, focus, mode, W.arena, cam);
      skyshow.update(dt);
      if ((mode === 'garage' || mode === 'boot') && showK > 0) setSearchlight(cam, SHOW_FROM, SHOW_AT, 3.9, 2.3 * showK, 0xfff0dc);
      sky.position.copy(cam.position);
      skyMat.uniforms.uTime.value += dt;
      if (city) city.update(dt);
      if (life) life.update(dt, focus, cam, renderer.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360)), mode);
      if (dressing) dressing.update(dt, focus);
      sun.position.copy(focus).addScaledVector(SUN_DIR, 180);
      sun.target.position.copy(focus); sun.target.updateMatrixWorld();
      if (snowfall.visible) {
        const u = snowfall.material.uniforms;
        u.uTime.value += dt; u.uCam.value.copy(cam.position);
        u.uPx.value = renderer.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360));
      }
    },
    time: null,
    setTime(name) {
      const set = TIMESETS[W.arena] || TIME, T = set[name] || set.day;
      SUN_DIR.set(T.sun[0], T.sun[1], T.sun[2]).normalize();
      sun.color.set(T.sunCol); sun.intensity = T.sunI;
      const u = skyMat.uniforms;
      u.uTop.value.set(T.top); u.uMid.value.set(T.mid); u.uHor.value.set(T.hor); u.uGnd.value.set(T.gnd);
      u.uSunCol.value.set(T.disk); u.uHalo.value = T.halo; u.uCloud.value.setRGB(T.cloud[0], T.cloud[1], T.cloud[2]); u.uStars.value = T.stars;
      hemi.color.set(T.hemiSky); hemi.groundColor.set(T.hemiGnd); hemi.intensity = T.hemiI;
      scene.fog.color.set(T.fog); scene.fog.near = T.fogNear; scene.fog.far = T.fogFar;
      scene.environmentIntensity = T.env;
      renderer.toneMappingExposure = T.exp;
      lampMat.emissiveIntensity = T.lamps * 7; lampMat.color.set(T.lamps > 0.5 ? 0xfffbe8 : 0xd8d8d0);
      haloMat.opacity = T.lamps * 0.42;
      stands.setBoards(T.boards);
      bulbMat.color.setScalar(T.lamps > 0.5 ? 2.4 : T.lamps > 0 ? 1.5 : 1); starMat.emissiveIntensity = T.lamps > 0.5 ? 3.2 : T.lamps > 0 ? 1.6 : 0.7;
      if (T.flake) { const u = snowfall.material.uniforms; u.uCol.value.setRGB(T.flake[0], T.flake[1], T.flake[2]); u.uOp.value = T.flakeA; }
      if (city) city.setTime(T);
      if (life) life.setTime(T);
      if (dressing) dressing.setTime(T);
      chopper.setTime(T); skyshow.setTime(T);
      showK = T.lamps > 0.5 ? 1 : T.lamps > 0 ? 0.4 : 0; showPool.visible = showK > 0; showPool.material.opacity = 0.42 * showK;
      bakeEnv();
      W.time = TIME[name] ? name : 'day'; W.timeT = T;
      if (W.onTime) W.onTime(T);
    },
  };
  W.arena = TIMESETS[opt.arena] ? opt.arena : 'desert'; W.groundFriction = opt.friction || 0.85;
  buildArena(W.arena);
  W.setTime('day');
  return W;
}
