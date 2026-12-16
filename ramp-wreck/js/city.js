// Neon City, the third arena: a boulevard closed off for the show, in a grid of towers. The windows are drawn by
// the shader (so no two buildings look alike and nothing needs a texture), and there are neon signs, street
// lamps, crash barriers, puddles, rooftop clutter, billboards, and a ring of city lights in the sky for the cars
// and the wet streets to reflect.
import * as THREE from '../vendor/three.min.js';
import * as TX from './textures.js';
import { rng, merge, tint } from './geo.js';

export const XIN = 46;        // the inner faces of the first row of buildings, either side of the boulevard
const Z0 = -560, Z1 = 1250;   // the boulevard's blocks run from behind the ramp to past the end of the strip
// facade styles: window cell size in metres (the shader has the same numbers) and wall colours
const STYLES = [
  { cw: 3.3, ch: 3.7, cols: ['#8d8f94', '#a39e94', '#6f747c', '#b5ada0', '#5d6168', '#9a8f80'] }, // offices
  { cw: 1.6, ch: 3.6, cols: ['#3c5a78', '#2e4a5e', '#4d6f8c', '#3a4f63', '#55708a', '#2f5560'] }, // glass towers
  { cw: 2.7, ch: 3.1, cols: ['#8a4a36', '#7a3f30', '#9b5a40', '#6e3a2c', '#a0664c', '#7d5a48'] }, // brick flats
  { cw: 2.1, ch: 3.6, cols: ['#c9c2b4', '#d6cfc0', '#9aa3ad', '#7d8a96', '#b8a890'] },             // art deco
];
const ROOF = '#55575c';

// ---------- the building shader: window grids, lit windows at night, shop fronts on the ground floor ----------
// aFac: (along the wall, height, top of this tier, last window edge); aBld: (seed, style, share of lit windows, base
// of this tier, or -1 for surfaces with no windows)
const BLD_PARS = /* glsl */`
uniform float uWin, uDark;
varying vec4 vFac, vBld;
// an integer hash: the same answer for every pixel of a window (a float hash smeared by interpolation would sparkle)
float bHash(vec2 p) { uvec2 q = uvec2(ivec2(floor(p)) + 32768); uint h = (q.x * 1597334677u) ^ (q.y * 3812015801u); h ^= h >> 15; h *= 2246822519u; h ^= h >> 13; return float(h) * (1.0 / 4294967296.0); }
// how much of [a, b] a pixel covers, blurred by its footprint w; far away it settles at the average
float bCov(float f, float a, float b, float w) {
  float m = clamp((f - a) / w + 0.5, 0.0, 1.0) * clamp((b - f) / w + 0.5, 0.0, 1.0);
  return mix(m, b - a, smoothstep(0.3, 0.8, w));
}
`;
const BLD_MAIN = /* glsl */`
vec3 bGlow = vec3(0.0);
if (vBld.w > -0.5) {
  float st = vBld.y;
  bool glassy = st > 0.5 && st < 1.5;
  vec2 cell = st < 0.5 ? vec2(3.3, 3.7) : st < 1.5 ? vec2(1.6, 3.6) : st < 2.5 ? vec2(2.7, 3.1) : vec2(2.1, 3.6);
  vec4 wr = st < 0.5 ? vec4(0.1, 0.9, 0.3, 0.9) : st < 1.5 ? vec4(0.05, 0.95, 0.12, 0.95) : st < 2.5 ? vec4(0.27, 0.73, 0.3, 0.84) : vec4(0.24, 0.76, 0.0, 0.88);
  vec2 g = vFac.xy / cell, id = floor(g), f = fract(g), w = max(fwidth(g), vec2(1e-4));
  float row = id.y;
  bool shop = row < 0.5 && !glassy;
  if (shop) wr = vec4(0.05, 0.95, 0.06, 0.8);
  float rMin = vBld.w > 0.5 ? floor(vBld.w / cell.y) + 1.0 : 0.0, rMax = floor((vFac.z - 1.2) / cell.y + 0.01) - 1.0;
  float inside = step(0.0, vFac.x) * step(vFac.x, vFac.w) * step(rMin, row) * step(row, rMax);
  float win = bCov(f.x, wr.x, wr.y, w.x) * bCov(f.y, wr.z, wr.w, w.y) * inside;
  float far = smoothstep(0.3, 0.8, max(w.x, w.y));
  float s = floor(vBld.x * 97.0 + 0.5); // the building's seed, rounded so every pixel agrees on it
  float h1 = bHash(id + vec2(s * 13.0, s * 7.0)), h2 = bHash(id.yx + vec2(s * 5.0 + 101.0, s * 3.0 + 57.0)), h3 = bHash(id + vec2(s * 11.0 + 211.0, 37.0));
  float flr = bHash(vec2(row, s + 503.0)); // now and then a whole floor is lit, or dark
  float litF = clamp(shop ? 0.85 : vBld.z * (flr < 0.15 ? 0.2 : flr > 0.88 ? 2.2 : 1.0), 0.0, 0.95);
  float lit = mix(step(1.0 - litF, h1), litF, far);
  vec3 wc = h2 < 0.55 ? vec3(1.0, 0.6, 0.26) : h2 < 0.84 ? vec3(1.0, 0.8, 0.5) : h2 < 0.96 ? vec3(0.55, 0.74, 1.0) : vec3(0.8, 0.4, 1.0);
  if (shop) wc = h2 < 0.5 ? vec3(1.0, 0.72, 0.4) : vec3(0.9, 0.92, 1.0);
  wc = mix(wc, vec3(1.0, 0.72, 0.42), far) * mix(0.3 + 0.6 * h3, 0.55, far) * (shop ? 1.7 : 1.0);
  bGlow = wc * lit * win;
  vec3 glass = glassy ? diffuseColor.rgb * 0.9 : vec3(0.04, 0.05, 0.068) * mix(0.7 + 0.6 * h3, 1.0, far);
  vec3 wall = (glassy ? diffuseColor.rgb * 0.45 : diffuseColor.rgb) * uDark; // walls go dark at night, so the windows stand out
  diffuseColor.rgb = mix(wall, glass, win);
  roughnessFactor = mix(roughnessFactor, glassy ? 0.2 : 0.32, win);
  metalnessFactor = mix(metalnessFactor, glassy ? 0.85 : 0.45, win);
}
`;
function buildingMaterial(uWin, uDark) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.04, envMapIntensity: 1 });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uWin = uWin; sh.uniforms.uDark = uDark;
    sh.vertexShader = 'attribute vec4 aFac, aBld;\nvarying vec4 vFac, vBld;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFac = aFac; vBld = aBld;');
    sh.fragmentShader = BLD_PARS + sh.fragmentShader
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + BLD_MAIN)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += bGlow * uWin;');
  };
  mat.customProgramCacheKey = () => 'city-bld';
  return mat;
}
// glowing things blend by adding light, so in fog they should fade to black, not to the fog colour
function addFog(mat) {
  mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', 'gl_FragColor.rgb *= 1.0 - fogFactor;')); };
  mat.customProgramCacheKey = () => 'add-fog';
  return mat;
}

// collects the walls and roofs of all the buildings into one mesh
class Blocks {
  constructor() { this.P = []; this.N = []; this.C = []; this.F = []; this.B = []; this.col = new THREE.Color(); }
  quad(a, b, c, d, n, fa, fb, fc, fd, bld) {
    for (const [v, f] of [[a, fa], [b, fb], [c, fc], [a, fa], [c, fc], [d, fd]]) {
      this.P.push(v[0], v[1], v[2]); this.N.push(n[0], n[1], n[2]); this.C.push(this.col.r, this.col.g, this.col.b);
      this.F.push(f[0], f[1], f[2], f[3]); this.B.push(bld[0], bld[1], bld[2], bld[3]);
    }
  }
  // a box: four walls (windows unless base < 0) and a roof; cw is the window column width
  box(x0, x1, y0, y1, z0, z1, wall, roof, seed, st, lit, base, cw = 3) {
    const sides = [
      [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], z1 - z0],
      [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], z1 - z0],
      [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], x1 - x0],
      [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], x1 - x0],
    ];
    const bld = [seed, st, lit, base];
    this.col.set(wall);
    for (const [a, b, c, d, n, len] of sides) { // windows centred on each wall, with a margin at the corners
      const k = Math.max(1, Math.floor((len - 1) / cw)), m = (len - k * cw) / 2, um = k * cw;
      this.quad(a, b, c, d, n, [-m, y0, y1, um], [len - m, y0, y1, um], [len - m, y1, y1, um], [-m, y1, y1, um], bld);
    }
    this.col.set(roof);
    const z = [0, 0, 0, 0];
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], z, z, z, z, [seed, st, lit, -1]);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('aFac', new THREE.Float32BufferAttribute(this.F, 4));
    g.setAttribute('aBld', new THREE.Float32BufferAttribute(this.B, 4));
    return g;
  }
}

// quads that face a viewer: centre, right and up (unit vectors), half sizes, and a pixel rect in a 1024-wide atlas
class Quads {
  constructor(aw = 1024, ah = 1024) { this.P = []; this.U = []; this.C = []; this.aw = aw; this.ah = ah; }
  add(c, rt, up, hw, hh, rect, col = null) {
    const [x, y, w, h] = rect, u0 = x / this.aw, u1 = (x + w) / this.aw, v1 = 1 - y / this.ah, v0 = 1 - (y + h) / this.ah;
    const pt = (sr, su) => [c.x + rt.x * hw * sr + up.x * hh * su, c.y + rt.y * hw * sr + up.y * hh * su, c.z + rt.z * hw * sr + up.z * hh * su];
    const BL = pt(-1, -1), BR = pt(1, -1), TR = pt(1, 1), TL = pt(-1, 1);
    for (const [p, u, v] of [[BL, u0, v0], [BR, u1, v0], [TR, u1, v1], [BL, u0, v0], [TR, u1, v1], [TL, u0, v1]]) {
      this.P.push(...p); this.U.push(u, v); if (col) this.C.push(col.r, col.g, col.b);
    }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    if (this.C.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.computeVertexNormals();
    return g;
  }
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// steam out of the manholes: each puff is a soft card that turns to face the camera, rises, swells and fades, all on the GPU
const STEAM_VS = /* glsl */`
  attribute vec3 aVent; attribute float aPh, aSeed;
  uniform float uTime; varying vec2 vUv; varying float vAge;
  #include <fog_pars_vertex>
  void main() {
    float age = fract(uTime * 0.16 + aPh); vAge = age;
    vec3 c = aVent + vec3(sin(aSeed * 17.0) * 0.7 * age + age * age * 2.2, age * 9.0, cos(aSeed * 23.0) * 0.7 * age);
    float sz = mix(1.0, 4.6, sqrt(age)), a = aSeed * 6.28 + age * 1.2;
    vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * sz;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec4 mvPosition = viewMatrix * vec4(c + right * q.x + up * q.y, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    vUv = position.xy + 0.5;
    #include <fog_vertex>
  }`;
const STEAM_FS = /* glsl */`
  uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv; varying float vAge;
  #include <fog_pars_fragment>
  void main() {
    vec2 d = vUv - 0.5; float r = length(d) * 2.0;
    float lump = 0.82 + 0.18 * sin(atan(d.y, d.x) * 5.0 + vAge * 9.0) * r;
    float a = smoothstep(1.0, 0.15, r / lump) * smoothstep(0.0, 0.12, vAge) * pow(1.0 - vAge, 1.6) * uAlpha;
    gl_FragColor = vec4(uColor, a);
    #include <fog_fragment>
  }`;
function steamVents(grp, vents) {
  const PUFFS = 10, n = vents.length * PUFFS;
  const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
  const V = new Float32Array(n * 3), P = new Float32Array(n), S = new Float32Array(n);
  vents.forEach((v, i) => { for (let k = 0; k < PUFFS; k++) { const j = i * PUFFS + k; V.set([v.x, 0.1, v.z], j * 3); P[j] = k / PUFFS + i * 0.37; S[j] = (i * 7 + k * 3) % 11 / 11; } });
  geo.setAttribute('aVent', new THREE.InstancedBufferAttribute(V, 3));
  geo.setAttribute('aPh', new THREE.InstancedBufferAttribute(P, 1));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(S, 1));
  geo.instanceCount = n;
  const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uColor: { value: new THREE.Color('#e9edf2') }, uAlpha: { value: 0.3 } }]);
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: STEAM_VS, fragmentShader: STEAM_FS, transparent: true, depthWrite: false, fog: true }));
  m.frustumCulled = false; m.renderOrder = 4; grp.add(m);
  // the iron covers they come out of
  const covers = vents.map(v => new THREE.CircleGeometry(0.5, 16).rotateX(-Math.PI / 2).translate(v.x, 0.028, v.z));
  const cm = new THREE.Mesh(merge(covers), new THREE.MeshStandardMaterial({ map: TX.manhole(), color: 0x8a8d94, metalness: 0.7, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  cm.receiveShadow = true; grp.add(cm);
  return u;
}

export function buildCity(grp, { envScene, arenaTex, poles = [] }) {
  const r = rng(91);
  const pick = a => a[Math.floor(r() * a.length)];
  const snap = (h, ch) => Math.max(2, Math.floor((h - 1.2) / ch)) * ch + 1.2; // whole floors and a parapet
  const blocks = new Blocks(), detail = [], lines = [], reds = [];
  const neon = new Quads(), pools = new Quads(64, 64), boards = new Quads(1024, 512), glow = [];
  const NC = k => new THREE.Color(TX.NEON_COLS[k]);
  const POOL = [0, 0, 64, 64];
  const pool = (x, z, rad, col) => pools.add(V(x, 0.035, z), V(1, 0, 0), V(0, 0, -1), rad, rad, POOL, col);

  // ---------- the ground: worn asphalt everywhere ----------
  {
    const geo = new THREE.PlaneGeometry(7000, 7000, 70, 70); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, 500);
    const p = geo.attributes.position, uv = geo.attributes.uv, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), v = 0.9 + 0.07 * Math.sin(x * 0.013 + Math.sin(z * 0.009) * 2) * Math.cos(z * 0.011 - x * 0.004) + (r() - 0.5) * 0.04;
      col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v * 1.02;
      uv.setXY(i, x / 9, z / 9);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: arenaTex('asphalt', TX.asphalt), vertexColors: true, roughness: 0.62, envMapIntensity: 1 }));
    ground.receiveShadow = true; grp.add(ground);
  }

  // ---------- where the buildings stand ----------
  const list = [];
  const STYLE_ODDS = [[0.3, 0.1, 0.4, 0.2], [0.35, 0.25, 0.25, 0.15], [0.35, 0.45, 0.05, 0.15], [0.3, 0.55, 0, 0.15]];
  const style = row => { const o = STYLE_ODDS[Math.min(row, 3)]; let t = r(); for (let i = 0; i < 4; i++) { t -= o[i]; if (t < 0) return i; } return 0; };
  const zs = [];
  for (let z = Z0; z < Z1 - 30;) { const L = 62 + r() * 48; zs.push([z, Math.min(Z1, z + L)]); z += L + 16 + r() * 6; }
  const ROWS = [[22, 32, 14, 58, 0.12], [28, 40, 26, 100, 0.25], [32, 44, 36, 140, 0.3], [36, 50, 50, 190, 0.35]];
  for (const side of [-1, 1]) {
    let xa = XIN;
    ROWS.forEach(([d0, d1, h0, h1, tall], row) => {
      const depth = d0 + r() * (d1 - d0);
      for (const [za, zb] of zs) {
        const n = r() < 0.35 ? 1 : r() < 0.6 ? 2 : 3, seg = (zb - za) / n;
        let z = za;
        for (let i = 0; i < n; i++) {
          const L = i === n - 1 ? zb - z : seg * (0.8 + r() * 0.4), gap = i === n - 1 || r() < 0.5 ? 0 : 1 + r() * 3;
          let h = h0 + r() * (h1 - h0); if (r() < tall) h *= 1.5 + r() * 0.7;
          const d = depth * (0.8 + r() * 0.2);
          list.push({ x0: side > 0 ? xa : -(xa + d), x1: side > 0 ? xa + d : -xa, z0: z, z1: z + L - gap, h, st: style(row), row, side });
          z += L;
        }
      }
      xa += depth + 15 + r() * 5;
    });
  }
  // behind the ramp, and a wall of buildings closing the far end of the boulevard
  for (const [z0, z1, hA, hB] of [[-345, -262, 22, 64], [-450, -362, 40, 120]]) {
    for (const [x0, x1] of [[-44, -14], [-12, 14], [16, 44]]) list.push({ x0, x1, z0, z1, h: hA + r() * (hB - hA), st: style(1), row: 1, side: 0 });
  }
  const ends = [];
  for (const [x0, x1, h] of [[-44, -16, 48], [-14, 14, 64], [16, 44, 42]]) { const b = { x0, x1, z0: 1290, z1: 1328, h, st: x0 === -14 ? 3 : style(0), row: 0, side: 0, end: true }; list.push(b); ends.push(b); }
  // the skyline further out
  for (let i = 0; i < 80; i++) {
    const a = r() * Math.PI * 2, d = 700 + r() * 1300, x = Math.cos(a) * d, z = 400 + Math.sin(a) * d * 1.1;
    if (Math.abs(x) < 360 && z > Z0 - 120 && z < Z1 + 280) continue;
    const w = 28 + r() * 34, dd = 28 + r() * 34, st = r() < 0.5 ? 1 : r() < 0.7 ? 0 : 3;
    list.push({ x0: x - w / 2, x1: x + w / 2, z0: z - dd / 2, z1: z + dd / 2, h: 90 + r() ** 1.5 * 240, st, row: 4, side: 0 });
  }

  // ---------- the buildings themselves, with setbacks, cornices and things on the roofs ----------
  const C = h => new THREE.Color(h);
  for (const b of list) {
    const S = STYLES[b.st], seed = r(), lit = b.st === 2 ? 0.3 + r() * 0.16 : 0.16 + r() * 0.24;
    const wall = C(pick(S.cols)).offsetHSL(0, 0, (r() - 0.5) * 0.06).getHex();
    const top = snap(b.h, S.ch);
    // tall buildings step back once or twice on the way up
    const tiers = [[b.x0, b.x1, b.z0, b.z1, top]];
    if (top > 60 && r() < 0.6) {
      const hb = snap(top * (0.45 + r() * 0.25), S.ch), k = S.cw * (1 + Math.floor(r() * 2));
      const w = b.x1 - b.x0 - 2 * k, d = b.z1 - b.z0 - 2 * k;
      if (w > 10 && d > 10 && top - hb > S.ch * 3) {
        tiers[0][4] = hb; tiers.push([b.x0 + k, b.x1 - k, b.z0 + k, b.z1 - k, top]);
        if (top > 150 && r() < 0.5 && w > 18 && d > 18) {
          const hm = snap(hb + (top - hb) * (0.5 + r() * 0.2), S.ch);
          if (top - hm > S.ch * 3) { tiers[1][4] = hm; tiers.push([b.x0 + 2 * k, b.x1 - 2 * k, b.z0 + 2 * k, b.z1 - 2 * k, top]); }
        }
      }
    }
    let base = 0;
    for (const [x0, x1, z0, z1, y1] of tiers) {
      blocks.box(x0, x1, base ? base - 0.01 : 0, y1, z0, z1, wall, ROOF, seed, b.st, lit, base, S.cw);
      if (b.st !== 1) { // a cornice round the top
        const cc = C(wall).multiplyScalar(0.8).getHex();
        blocks.box(x0 - 0.25, x1 + 0.25, y1 - 0.45, y1 + 0.1, z0 - 0.25, z1 + 0.25, cc, cc, seed, b.st, 0, -1);
      } else blocks.box(x0 - 0.06, x1 + 0.06, y1 - 0.3, y1 + 0.25, z0 - 0.06, z1 + 0.06, '#8c96a3', '#6d7480', seed, 1, 0, -1);
      base = y1;
    }
    b.top = base; const [tx0, tx1, tz0, tz1] = tiers[tiers.length - 1];
    b.roof = [tx0, tx1, tz0, tz1];
    // rooftop clutter
    const rw = tx1 - tx0, rd = tz1 - tz0, at = (u, v) => [tx0 + rw * u, tz0 + rd * v];
    if (b.row < 4 || r() < 0.4) {
      if (r() < 0.55) { const [x, z] = at(0.2 + r() * 0.6, 0.2 + r() * 0.6); detail.push(tint(new THREE.BoxGeometry(3.4, 2.6, 3.4).translate(x, base + 1.3, z), 0x6a6d72)); }
      for (let i = 0, n = Math.floor(r() * 4); i < n; i++) { const [x, z] = at(0.12 + r() * 0.76, 0.12 + r() * 0.76); detail.push(tint(new THREE.BoxGeometry(1.7, 1.1, 1.4).translate(x, base + 0.55, z), 0x8d9096)); }
      if (rw > 9 && rd > 9 && r() < (b.st === 2 ? 0.55 : 0.18)) { // an old wooden water tower on legs
        const [x, z] = at(0.3 + r() * 0.4, 0.3 + r() * 0.4), tr = 1.6 + r() * 0.6;
        detail.push(tint(new THREE.CylinderGeometry(tr, tr, 3.2, 12).translate(x, base + 4.1, z), 0x7a5638));
        detail.push(tint(new THREE.ConeGeometry(tr * 1.08, 1.3, 12).translate(x, base + 6.35, z), 0x45464b));
        for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) detail.push(tint(new THREE.BoxGeometry(0.14, 2.6, 0.14).translate(x + sx * tr * 0.7, base + 1.3, z + sz * tr * 0.7), 0x3b3d42));
      }
    }
    if (base > 90 && r() < 0.7) { // a mast with a red light on top
      const [x, z] = at(0.5, 0.5), mh = 8 + r() * 20;
      detail.push(tint(new THREE.CylinderGeometry(0.12, 0.22, mh, 6).translate(x, base + mh / 2, z), 0x9aa0a8));
      reds.push([x, base + mh + 0.3, z]);
    } else if (base > 60) for (const [u, v] of [[0.04, 0.04], [0.96, 0.96]]) { const [x, z] = at(u, v); reds.push([x, base + 0.6, z]); }
  }

  // ---------- the landmark at the end of the boulevard: a glass spire with neon crowns ----------
  {
    const zc = 1450, tiers = [[30, 180.4], [23, 262.0], [16, 334.0]];
    let base = 0;
    for (const [hw, y1] of tiers) {
      blocks.box(-hw, hw, base ? base - 0.01 : 0, y1, zc - hw, zc + hw, '#4a6a8c', ROOF, 0.77, 1, 0.45, base, 1.6);
      blocks.box(-hw - 0.08, hw + 0.08, y1 - 0.3, y1 + 0.3, zc - hw - 0.08, zc + hw + 0.08, '#8c96a3', '#6d7480', 0.77, 1, 0, -1);
      const col = base ? '#ff3d8b' : '#29e6ff', e = hw + 0.25; // a ring of neon round the top of each tier
      for (const [x0, x1, z0, z1] of [[-e, e, -e, -e], [-e, e, e, e], [-e, -e, -e, e], [e, e, -e, e]]) lines.push(tint(new THREE.BoxGeometry(Math.max(0.35, x1 - x0), 0.35, Math.max(0.35, z1 - z0)).translate((x0 + x1) / 2, y1 - 1.2, zc + (z0 + z1) / 2), col));
      base = y1;
    }
    detail.push(tint(new THREE.CylinderGeometry(0.25, 1.6, 70, 8).translate(0, base + 35, zc), 0xb8c0ca));
    reds.push([0, base + 70.5, zc]);
  }

  // ---------- neon: signs on the walls facing the boulevard, blade signs sticking out, outlines on the roofs ----------
  const WALL = ['diner', 'pizza', 'arcade', 'karaoke', 'noodles', 'motel', 'open', 'crashco'], ICON = ['heart', 'cocktail', 'star', 'bolt'], BLADE = ['hotel', 'club', 'bar'];
  const NL = ['#ff3d8b', '#29e6ff', '#b45cff', '#ffe23a', '#3dff7a'];
  for (const b of list) {
    if (b.row !== 0 || !b.side) continue;
    const s = b.side, xf = s > 0 ? b.x0 : b.x1, n = -s; // the wall faces the boulevard: its normal points to x = 0
    const rt = V(0, 0, s > 0 ? 1 : -1); // right, for someone on the boulevard looking at this wall
    const len = b.z1 - b.z0, zc = (b.z0 + b.z1) / 2;
    if (b.top > 14 && r() < 0.75) {
      const k = pick(WALL), [, , pw, ph] = TX.NEON[k], hh = 2 + r() * 1.6, hw = Math.min(hh * pw / ph, len / 2 - 2);
      const y = 7 + r() * Math.max(0, Math.min(b.top - 10, 24) - 7), z = zc + (r() - 0.5) * Math.max(0, len - 2 * hw - 4);
      neon.add(V(xf + n * 0.16, y, z), rt, UP, hw, hw * ph / pw, TX.NEON[k]); // in front of its dark board
      detail.push(tint(new THREE.BoxGeometry(0.16, hw * ph / pw * 2 + 0.6, hw * 2 + 0.6).translate(xf + n * 0.02, y, z), 0x15161b));
      pool(xf + n * 5, z, 7, NC(k).multiplyScalar(0.8));
    }
    if (r() < 0.4) { // a little sign over the shop window
      const k = pick(ICON), z = b.z0 + 3 + r() * Math.max(0, len - 6);
      neon.add(V(xf + n * 0.12, 5.9, z), rt, UP, 1.4, 1.4, TX.NEON[k]); pool(xf + n * 3.5, z, 4.5, NC(k).multiplyScalar(0.7));
    }
    if (b.top > 20 && r() < 0.55) { // a blade sign: tall, sticking out over the pavement, lit on both faces
      const k = pick(BLADE), [, , pw, ph] = TX.NEON[k], hh = 4.5 + r() * 3, hw = hh * pw / ph;
      const y = 5.5 + hh + r() * Math.max(0, Math.min(b.top - 2 * hh - 8, 10)), z = b.z0 + 2 + r() * (len - 4), xm = xf + n * (0.7 + hw);
      neon.add(V(xm, y, z - 0.26), V(-1, 0, 0), UP, hw, hh, TX.NEON[k]);
      neon.add(V(xm, y, z + 0.26), V(1, 0, 0), UP, hw, hh, TX.NEON[k]);
      detail.push(tint(new THREE.BoxGeometry(hw * 2 + 0.3, hh * 2 + 0.3, 0.4).translate(xm, y, z), 0x15161b));
      for (const dy of [-hh * 0.7, hh * 0.7]) detail.push(tint(new THREE.BoxGeometry(0.75, 0.1, 0.1).translate(xf + n * 0.37, y + dy, z), 0x3b3d42));
      pool(xm, z, 6, NC(k));
    } else if (b.top > 14 && r() < 0.35) { // or a wide one: a word that hangs out over the street
      const k = pick(WALL), [, , pw, ph] = TX.NEON[k], hh = 1.4 + r() * 0.6, hw = hh * pw / ph;
      const y = 7 + r() * 5, z = b.z0 + 2 + r() * (len - 4), xm = xf + n * (0.6 + hw);
      neon.add(V(xm, y, z - 0.26), V(-1, 0, 0), UP, hw, hh, TX.NEON[k]);
      neon.add(V(xm, y, z + 0.26), V(1, 0, 0), UP, hw, hh, TX.NEON[k]);
      detail.push(tint(new THREE.BoxGeometry(hw * 2 + 0.3, hh * 2 + 0.3, 0.4).translate(xm, y, z), 0x15161b));
      pool(xm, z, 6, NC(k));
    }
    if (r() < 0.32) { // neon tubes along the roofline, and sometimes down the corners
      const col = pick(NL), x = xf + n * 0.18, y = b.top - 0.75;
      lines.push(tint(new THREE.BoxGeometry(0.2, 0.2, len).translate(x, y, zc), col));
      if (r() < 0.5) for (const z of [b.z0 + 0.25, b.z1 - 0.25]) lines.push(tint(new THREE.BoxGeometry(0.2, y - 4.5, 0.2).translate(x, (y + 4.5) / 2, z), col));
    }
    // the pavement in front, with a kerb
    blocks.box(s > 0 ? xf - 4.5 : xf, s > 0 ? xf : xf + 4.5, 0, 0.16, b.z0 - 8, b.z1 + 8, '#77787b', '#8a8a86', 0, 0, 0, -1);
  }
  // the buildings closing the boulevard: the game's sign, big, and a few more
  {
    const [mid] = ends.filter(b => b.x0 === -14), [, , pw, ph] = TX.NEON.wreck, hw = 13.5;
    neon.add(V(0, mid.top - 14, 1288.6), V(-1, 0, 0), UP, hw, hw * ph / pw, TX.NEON.wreck);
    detail.push(tint(new THREE.BoxGeometry(hw * 2 + 1.2, hw * ph / pw * 2 + 1.2, 0.5).translate(0, mid.top - 14, 1289.2), 0x15161b));
    lines.push(tint(new THREE.BoxGeometry(28.5, 0.3, 0.3).translate(0, mid.top - 0.8, 1289.8), '#ff3d8b'));
    for (const b of ends) if (b !== mid) {
      const k = pick(['diner', 'open', 'arcade', 'karaoke']), [, , w2, h2] = TX.NEON[k], hw2 = 7;
      neon.add(V((b.x0 + b.x1) / 2, Math.min(b.top - 6, 18), 1289.2), V(-1, 0, 0), UP, hw2, hw2 * h2 / w2, TX.NEON[k]);
    }
  }
  // billboards on a few roofs near the boulevard, turned towards the ramp
  {
    let nb = 0;
    for (const b of list) {
      if (b.row !== 0 || !b.side || b.z0 < 40 || b.z0 > 900 || b.top > 60 || nb >= 10 || r() > 0.3) continue;
      const [x0, x1, z0, z1] = b.roof; if (x1 - x0 < 13 || z1 - z0 < 13) continue;
      const d = V(-b.side * 0.55, 0, -0.83).normalize(), rt = new THREE.Vector3().crossVectors(UP, d).normalize(); // d: the way it faces
      const c = V((x0 + x1) / 2, b.top + 5.8, (z0 + z1) / 2), i = nb++ % 4;
      boards.add(c.clone().addScaledVector(d, 0.2), rt, UP, 6, 3, [(i % 2) * 512, Math.floor(i / 2) * 256, 512, 256]);
      const m = new THREE.Matrix4().makeBasis(rt, UP, d).setPosition(c);
      detail.push(tint(new THREE.BoxGeometry(12.5, 6.5, 0.3).applyMatrix4(m), 0x2b2d33));
      for (const u of [-4, 0, 4]) detail.push(tint(new THREE.BoxGeometry(0.25, 3.2, 0.25).translate(u, -4.6, -0.3).applyMatrix4(m), 0x4a4e57));
      detail.push(tint(new THREE.BoxGeometry(12.6, 0.12, 1).translate(0, -3.35, 0.35).applyMatrix4(m), 0x4a4e57)); // catwalk
      glow.push(new THREE.BoxGeometry(11.6, 0.12, 0.2).translate(0, -3.2, 0.7).applyMatrix4(m)); // lights shining up at the board
    }
  }

  // ---------- street lamps along the boulevard, pools of light under them ----------
  const WARM = new THREE.Color('#ffb46a');
  for (const side of [-1, 1]) for (let z = 18; z < 1000; z += 36) {
    if (poles.some(([px, pz]) => Math.sign(px) === side && Math.abs(pz - z) < 7) || Math.abs(z - Math.round(z / 100) * 100) < 5) continue;
    const x = side * 17.6, hx = x - side * 2.25;
    detail.push(tint(new THREE.CylinderGeometry(0.1, 0.14, 8.2, 8).translate(x, 4.1, z), 0x2f3238));
    detail.push(tint(new THREE.CylinderGeometry(0.24, 0.3, 0.6, 8).translate(x, 0.3, z), 0x2f3238));
    detail.push(tint(new THREE.BoxGeometry(2.3, 0.09, 0.09).translate(x - side * 1.1, 8.05, z), 0x2f3238));
    detail.push(tint(new THREE.BoxGeometry(1.0, 0.16, 0.42).translate(hx, 7.98, z), 0x3a3d44));
    glow.push(new THREE.BoxGeometry(0.86, 0.06, 0.32).translate(hx, 7.88, z));
    pool(hx, z, 5.5, WARM);
  }

  // ---------- crash barriers along the field: concrete, painted in red and white blocks ----------
  {
    const P = [], N = [], U = [];
    const prof = [[0.31, 0], [0.31, 0.075], [0.18, 0.33], [0.075, 0.81], [-0.075, 0.81], [-0.18, 0.33], [-0.31, 0.075], [-0.31, 0]];
    const tri = (a, b, c, n, ua, ub, uc) => { P.push(...a, ...b, ...c); N.push(...n, ...n, ...n); U.push(...ua, ...ub, ...uc); };
    const run = (xc, z0, z1) => {
      for (let k = 0; k < prof.length - 1; k++) {
        const [px, py] = prof[k], [qx, qy] = prof[k + 1], dx = qx - px, dy = qy - py, l = Math.hypot(dx, dy), n = [dy / l, -dx / l, 0];
        const A = [xc + px, py, z1], B = [xc + px, py, z0], Cc = [xc + qx, qy, z0], D = [xc + qx, qy, z1];
        const ua = [z1 / 8, py / 0.81], ub = [z0 / 8, py / 0.81], uc = [z0 / 8, qy / 0.81], ud = [z1 / 8, qy / 0.81];
        tri(A, B, Cc, n, ua, ub, uc); tri(A, Cc, D, n, ua, uc, ud);
      }
      for (const [z, sgn] of [[z1, 1], [z0, -1]]) for (let k = 1; k < prof.length - 1; k++) {
        const a = [xc + prof[0][0], prof[0][1], z], b = [xc + prof[k][0], prof[k][1], z], c = [xc + prof[k + 1][0], prof[k + 1][1], z], uv = [0, 0.95];
        if (sgn > 0) tri(a, b, c, [0, 0, 1], uv, uv, uv); else tri(a, c, b, [0, 0, -1], uv, uv, uv);
      }
    };
    run(24, -12, 1000);
    for (const [z0, z1] of [[-12, 12], [82, 140], [203, 320], [375, 1000]]) run(-24, z0, z1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: arenaTex('barrier', TX.barrier), roughness: 0.7 }));
    m.castShadow = true; m.receiveShadow = true; grp.add(m);
  }

  // ---------- puddles: dark mirrors for the city lights ----------
  {
    const ps = [];
    for (let i = 0; i < 40; i++) {
      const side = r() < 0.5 ? -1 : 1, x = side * (14 + r() * 9), z = -10 + r() * 920;
      if (side < 0 && [[22, 52], [150, 48], [330, 40]].some(([a, l]) => z > a - 3 && z < a + l + 3) && Math.abs(x) > 19.5) continue;
      const g = new THREE.CircleGeometry(1, 18), p = g.attributes.position, ph = r() * 6;
      for (let k = 1; k < p.count; k++) { const a = Math.atan2(p.getY(k), p.getX(k)), f = 0.78 + 0.16 * Math.sin(a * 3 + ph) + 0.08 * Math.sin(a * 5 + ph * 2); p.setXY(k, p.getX(k) * f, p.getY(k) * f); }
      g.rotateX(-Math.PI / 2); g.rotateY(r() * 3); g.scale(1.2 + r() * 2.2, 1, 1.4 + r() * 3); g.translate(x, 0.022, z);
      ps.push(g);
    }
    const m = new THREE.Mesh(merge(ps), new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.03, metalness: 0.9, envMapIntensity: 2.8, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.renderOrder = -1; m.receiveShadow = true; grp.add(m);
  }

  // ---------- steam from the manholes on the boulevard ----------
  const vents = [];
  for (let z = 70 + r() * 30; z < 1000; z += 80 + r() * 70) vents.push({ x: (r() < 0.5 ? -1 : 1) * (3 + r() * 6.5), z });
  const steamU = steamVents(grp, vents);

  // ---------- put it all together ----------
  const uWin = { value: 0 }, uDark = { value: 1 };
  const bm = new THREE.Mesh(blocks.geo(), buildingMaterial(uWin, uDark)); bm.frustumCulled = false; grp.add(bm);
  const dm = new THREE.Mesh(merge(detail), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.25 })); dm.frustumCulled = false; grp.add(dm);
  const neonMat = addFog(new THREE.MeshBasicMaterial({ map: TX.neonSigns(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
  const nm = new THREE.Mesh(neon.geo(), neonMat); nm.frustumCulled = false; nm.renderOrder = 3; grp.add(nm);
  const lineMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const lm = new THREE.Mesh(merge(lines), lineMat); lm.frustumCulled = false; grp.add(lm);
  const glowMat = new THREE.MeshBasicMaterial({ color: WARM, toneMapped: false });
  const gm = new THREE.Mesh(merge(glow), glowMat); grp.add(gm);
  const poolMat = addFog(new THREE.MeshBasicMaterial({ map: arenaTex('soft', TX.soft), vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
  const pm = new THREE.Mesh(pools.geo(), poolMat); pm.renderOrder = 2; pm.frustumCulled = false; grp.add(pm);
  const boardTex = arenaTex('boards', TX.billboards);
  const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, emissiveMap: boardTex, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.55 });
  const bbm = new THREE.Mesh(boards.geo(), boardMat); grp.add(bbm);
  const redMat = new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false });
  const rm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.75, 1), redMat, reds.length), mm = new THREE.Matrix4();
  reds.forEach(([x, y, z], i) => rm.setMatrixAt(i, mm.makeTranslation(x, y, z))); rm.frustumCulled = false; grp.add(rm);

  // the city in the sky of the reflections: building outlines and their lights, in a ring round the env map
  const ringTex = arenaTex('ring', TX.cityRing);
  const ringGeo = new THREE.CylinderGeometry(44, 44, 18, 64, 1, true).translate(0, 6, 0);
  const ringShapes = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: ringTex.shapes, transparent: true, side: THREE.BackSide, depthWrite: false, fog: false }));
  const ringLights = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: ringTex.lights, transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false, fog: false }));
  ringLights.renderOrder = 1; envScene.add(ringShapes, ringLights);

  let t = 0, hdr = true;
  return {
    // the time of day: how many windows burn, how bright the neon is, the lamps, the billboards and the reflections
    setTime(T) {
      uWin.value = T.win; uDark.value = T.dark; neonMat.color.setScalar(T.neon); lineMat.color.setScalar(T.neon * 0.9);
      glowMat.color.copy(WARM).multiplyScalar(T.lampGlow); boardMat.emissiveIntensity = T.board;
      // without the glow the pools are added after tone mapping, which greys them: a deeper orange, a bit stronger
      poolMat.opacity = Math.min(1, T.pool * (hdr ? 1 : 2.1));
      ringShapes.material.color.set(T.ring); ringLights.material.color.setScalar(T.ringLit);
      steamU.uColor.value.set(T.steam || '#e9edf2'); steamU.uAlpha.value = T.steamA ?? 0.3;
    },
    setHdr(on) {
      hdr = on; poolMat.toneMapped = on; poolMat.needsUpdate = true;
      if (on) poolMat.color.setRGB(1, 1, 1); else poolMat.color.setRGB(0.95, 0.78, 0.5);
    },
    update(dt) { // the masts blink together, like they do
      t += dt; const k = (t % 1.6) < 0.32 ? 1 : 0.06;
      steamU.uTime.value = t;
      redMat.color.setRGB(2.6 * k, 0.12 * k, 0.08 * k);
    },
    dispose() {
      envScene.remove(ringShapes, ringLights); ringGeo.dispose(); ringShapes.material.dispose(); ringLights.material.dispose();
    },
  };
}
