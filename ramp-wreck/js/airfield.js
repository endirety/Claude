// Jet Field, the fourth arena: an airfield, the show held on its main runway. Around it: mown grass, a parallel
// taxiway, the terminal with airliners at the gates, a row of hangars (the big one open with a jet inside, lit up
// after dark), the control tower and its beacon, a fire station, a radar, windsocks, tree belts and hills with wind
// turbines turning; runway, taxiway and approach lights at night, the approach strobes running towards the runway.
import * as THREE from '../vendor/three.min.js';
import * as TX from './textures.js';
import { rng, merge, tint } from './geo.js';
import { standsFree } from './stands.js';
import { box, cyl, dbox, lerp, place, airliner, lightPlane } from './aircraft.js';
import { Lights, L } from './glow.js';
import { createTraffic, RWY2, TWB, EXIT_Z } from './airtraffic.js';

export const RWY = { half: 20, z0: -440, z1: 1560 }; // the main runway: half width and its two ends
const SHO = 27;                                     // the paved shoulders reach out to here
const TWY = 92, TW = 11;                             // taxiway A, parallel on the +x side: centreline, half width
const LINKS = [-300, 180, 700, 1180, 1440];          // taxiway links to the runway (centres along z)
const GA = { x0: -130, x1: -62, z0: -232, z1: 150 }; // the light-aircraft apron in front of the hangars
const APRON = { x0: TWY + TW, x1: 252, z0: 120, z1: 760 };
const TOWER = { x: -112, z: 560 };
const FIRE = { x: -48, z: 722 };                     // the fire station's doors face the runway from here
const GATES = [190, 310, 430, 550, 670], NOSE = 241; // terminal gates (z) and where the parked noses stop (x)
const LIVERY = [0xd7263d, 0x1f5fbf, 0x14a39a, 0xf28c28, 0x7b3fbf];
const WIND = new THREE.Vector3(-0.7, 0, 0.7).normalize(); // where the wind blows to: the socks point this way

const C = (r, g, b) => new THREE.Color().setRGB(r, g, b);
const UP = new THREE.Vector3(0, 1, 0);

// flat polygons lying on the ground: world-scale texture coordinates and a tint
class Flat {
  constructor(scale) { this.P = []; this.U = []; this.C = []; this.s = scale; }
  poly(pts, y, col) {
    const c = new THREE.Color(col);
    for (let i = 1; i < pts.length - 1; i++) for (const [x, z] of [pts[0], pts[i + 1], pts[i]]) { this.P.push(x, y, z); this.U.push(x / this.s, z / this.s); this.C.push(c.r, c.g, c.b); }
  }
  rect(x0, x1, z0, z1, y, col) { this.poly([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y, col); }
  geo() {
    const g = new THREE.BufferGeometry(), n = this.P.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    return g;
  }
}
// quads from an atlas: centre, right and up vectors, half sizes, [x, y, w, h] in pixels (they face right × up);
// flat() lays one on the ground, read facing along (fx, fz)
class Quads {
  constructor(aw, ah) { this.P = []; this.U = []; this.C = []; this.N = []; this.aw = aw; this.ah = ah; }
  uv(c, rt, up, hw, hh, u0, u1, v0, v1, col) {
    const pt = (sr, su) => [c.x + rt.x * hw * sr + up.x * hh * su, c.y + rt.y * hw * sr + up.y * hh * su, c.z + rt.z * hw * sr + up.z * hh * su];
    const n = new THREE.Vector3().crossVectors(rt, up).normalize(), k = col || C(1, 1, 1);
    const BL = pt(-1, -1), BR = pt(1, -1), TR = pt(1, 1), TL = pt(-1, 1);
    for (const [p, u, v] of [[BL, u0, v0], [BR, u1, v0], [TR, u1, v1], [BL, u0, v0], [TR, u1, v1], [TL, u0, v1]]) {
      this.P.push(...p); this.U.push(u, v); this.C.push(k.r, k.g, k.b); this.N.push(n.x, n.y, n.z);
    }
  }
  add(c, rt, up, hw, hh, rect, col, inset = 0) {
    const [x, y, w, h] = rect;
    this.uv(c, rt, up, hw, hh, (x + inset) / this.aw, (x + w - inset) / this.aw, 1 - (y + h - inset) / this.ah, 1 - (y + inset) / this.ah, col);
  }
  flat(x, y, z, fx, fz, hr, hf, rect, col, inset = 0) {
    this.add(new THREE.Vector3(x, y, z), new THREE.Vector3(-fz, 0, fx), new THREE.Vector3(fx, 0, fz), hr, hf, rect, col, inset);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    return g;
  }
}

// soft shade on the ground: blobs under aircraft and vehicles, fringes round buildings (they cast no real shadows
// this far from the car). Black, with the darkness in the vertex alpha; the texture is the soft radial spot.
class Shades {
  constructor() { this.P = []; this.U = []; this.C = []; }
  tri(a, b, c, ua, ub, uc, al) { for (const [p, u] of [[a, ua], [b, ub], [c, uc]]) { this.P.push(p[0], 0.05, p[1]); this.U.push(u[0], u[1]); this.C.push(0, 0, 0, al); } }
  // an elliptical blob: half sizes across (local x) and along (local z), turned by th like the thing above it
  blob(x, z, hx, hz, al, th = 0) {
    const c = Math.cos(th), s = Math.sin(th), P = (sx, sz) => [x + c * hx * sx + s * hz * sz, z - s * hx * sx + c * hz * sz];
    const A = P(-1, -1), B = P(1, -1), Cc = P(1, 1), D = P(-1, 1);
    this.tri(A, Cc, B, [0, 0], [1, 1], [1, 0], al); this.tri(A, D, Cc, [0, 0], [0, 1], [1, 1], al);
  }
  // a fringe m wide round a rectangle, mitred at the corners, darkest against the walls
  fringe(x0, x1, z0, z1, m, al) {
    for (const [p0, p1, n] of [[[x0, z0], [x1, z0], [0, -1]], [[x1, z0], [x1, z1], [1, 0]], [[x1, z1], [x0, z1], [0, 1]], [[x0, z1], [x0, z0], [-1, 0]]]) {
      const dx = Math.sign(p1[0] - p0[0]), dz = Math.sign(p1[1] - p0[1]);
      const q0 = [p0[0] + (n[0] - dx) * m, p0[1] + (n[1] - dz) * m], q1 = [p1[0] + (n[0] + dx) * m, p1[1] + (n[1] + dz) * m];
      this.tri(p0, p1, q1, [0.5, 0.5], [0.5, 0.5], [1, 0.5], al); this.tri(p0, q1, q0, [0.5, 0.5], [1, 0.5], [1, 0.5], al);
    }
  }
  geo() {
    const g = new THREE.BufferGeometry(), n = this.P.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 4));
    return g;
  }
}

// glowing things blend by adding light, so in fog they should fade to black, not to the fog colour
function addFog(mat) {
  mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', 'gl_FragColor.rgb *= 1.0 - fogFactor;')); };
  mat.customProgramCacheKey = () => 'add-fog';
  return mat;
}

// ---------- the ground ----------
function grassMaterial(arenaTex, gu) {
  const mat = new THREE.MeshStandardMaterial({ map: arenaTex('grass', TX.grass), roughness: 0.96, envMapIntensity: 0.45 });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uNight = gu.uNight;
    sh.vertexShader = 'varying vec2 vGW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGW = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = 'uniform float uNight;\nvarying vec2 vGW;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.5, 0.66), uNight); // grass is no longer bright green by moonlight
      float near = 1.0 - smoothstep(500.0, 1500.0, length((vGW - vec2(0.0, 560.0)) * vec2(1.6, 0.7)));
      float band = fract(vGW.x / 16.0), stripe = smoothstep(0.46, 0.54, band) - smoothstep(0.96, 1.0, band);   // mown in bands along the runway
      float big = sin(vGW.x * 0.0061 + sin(vGW.y * 0.0043) * 2.0) * sin(vGW.y * 0.0052 + 1.3);
      float fine = sin(vGW.x * 0.031 + vGW.y * 0.017) * sin(vGW.y * 0.027 - vGW.x * 0.011);
      diffuseColor.rgb *= (1.0 + (stripe - 0.5) * 0.16 * near) * (1.0 + 0.09 * big + 0.05 * fine);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.16, 1.05, 0.72), smoothstep(0.35, 0.95, big) * 0.55); // drier patches`);
  };
  mat.customProgramCacheKey = () => 'air-grass';
  return mat;
}

function hills(grp) {
  const N = 132, RING = [1950, 2300, 2700, 3200], r = rng(141), ph = Array.from({ length: 8 }, () => r() * 6.28);
  const gap = a => { let d = a - (Math.PI * 2 - 0.19); d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2; return 1 - 0.86 * Math.exp(-(d * d) / (0.13 * 0.13)); }; // a valley for the arrivals to come in over
  const H = (a, k) => k === 0 ? -3 : [0, 46, 105, 175][k] * gap(a) * (0.6 + 0.24 * Math.sin(3 * a + ph[k]) + 0.16 * Math.sin(7 * a + ph[k + 3] * 2) + 0.09 * Math.sin(17 * a + ph[k] * 3));
  const pts = RING.map((rad, k) => Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2, rr = rad * (1 + (k ? (r() - 0.5) * 0.05 : 0));
    return new THREE.Vector3(Math.sin(a) * rr, H(a, k) + (k ? (r() - 0.5) * 10 : 0), 500 + Math.cos(a) * rr);
  }));
  const P = [], Cc = [], c = new THREE.Color(), GR = ['#6f8f45', '#7d9a4f', '#68863f'].map(h => new THREE.Color(h)), FO = ['#2f5530', '#3a6234', '#335a2e'].map(h => new THREE.Color(h));
  for (let k = 0; k < RING.length - 1; k++) for (let i = 0; i < N; i++) {
    const a = pts[k][i], b = pts[k][(i + 1) % N], cc = pts[k + 1][(i + 1) % N], d = pts[k + 1][i];
    for (const tri of [[a, cc, b], [a, d, cc]]) { // facing up and in, towards the field
      const ang = (i / N) * 6.28, forest = Math.sin(ang * 9 + k * 1.7) + Math.sin(ang * 23 + 2) * 0.5 > 0.35 - k * 0.25;
      c.copy((forest ? FO : GR)[Math.floor(r() * 3)]);
      for (const v of tri) { P.push(v.x, v.y, v.z); Cc.push(c.r, c.g, c.b); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); g.computeVertexNormals();
  grp.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, envMapIntensity: 0.35 })));
  // the height of the hills at a point, from the ring the mesh is built on
  return (x, z) => {
    const a = (Math.atan2(x, z - 500) + Math.PI * 2) % (Math.PI * 2), d = Math.hypot(x, z - 500);
    for (let k = 0; k < RING.length - 1; k++) if (d < RING[k + 1]) return lerp(H(a, k), H(a, k + 1), Math.max(0, (d - RING[k]) / (RING[k + 1] - RING[k])));
    return H(a, RING.length - 1);
  };
}

// ---------- the arena ----------
export function buildAirfield(grp, { arenaTex }) {
  const r = rng(131);
  const B = [], AC = [], IN = [];  // buildings and street furniture; parked aircraft; the open hangar's lit inside
  const pave = new Flat(20), paint = new Quads(2048, 256), signs = new Quads(1024, 1024), glass = new Quads(256, 128), pools = new Quads(64, 64);
  const lights = new Lights(), shade = new Shades();
  const P = TX.AIR_PAINT, SG = TX.AIR_SIGNS, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const WHITE = C(0.92, 0.92, 0.9), YEL = C(0.95, 0.68, 0.08), RUB = C(0.1, 0.1, 0.1);
  const grassU = { uNight: { value: 0 } };

  // grass all round
  {
    const geo = new THREE.PlaneGeometry(7000, 7000, 40, 40); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, 500);
    const uv = geo.attributes.uv, p = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 8, p.getZ(i) / 8);
    const g = new THREE.Mesh(geo, grassMaterial(arenaTex, grassU)); g.receiveShadow = true; grp.add(g);
  }
  const hillY = hills(grp);

  // ---------- pavement: the runway, its shoulders and blast pads, the taxiway, links and aprons ----------
  const { half: RH, z0: Z0, z1: Z1 } = RWY;
  const T_RWY = 0xcfcfcb, T_SHO = 0x9d9d99, T_TWY = 0xb5b5b0, T_APR = 0xe6e4dd, T_PAD = 0x8f8f8b;
  pave.rect(-RH, RH, Z0, Z1, 0.014, T_RWY);
  pave.rect(RH, SHO, Z0, Z1, 0.014, T_SHO); pave.rect(-SHO, -RH, Z0, Z1, 0.014, T_SHO);
  pave.rect(-RH, RH, Z1, Z1 + 60, 0.014, T_PAD); pave.rect(-RH, RH, Z0 - 60, Z0, 0.014, T_PAD);
  pave.rect(TWY - TW, TWY + TW, -380, 1500, 0.014, T_TWY);
  for (const zc of LINKS) pave.rect(SHO, TWY - TW, zc - 11, zc + 11, 0.014, T_TWY);
  pave.rect(APRON.x0, APRON.x1, APRON.z0, APRON.z1, 0.014, T_APR);
  pave.rect(GA.x0, GA.x1, GA.z0, GA.z1, 0.014, T_APR);
  pave.rect(GA.x1, -SHO, -192, -168, 0.014, T_TWY);                   // a link from the runway to the hangars
  pave.rect(FIRE.x, -SHO, FIRE.z - 22, FIRE.z + 22, 0.014, T_APR);     // the fire station's forecourt
  pave.rect(-186, GA.x0, -224, -156, 0.014, 0x55524c);                 // the big hangar's floor, in its shade
  // the far runway, where the airliners come and go, its taxiway B and the links between them
  const { x: X2, half: H2, z0: Z20, z1: Z21 } = RWY2;
  pave.rect(X2 - H2, X2 + H2, Z20, Z21, 0.014, T_RWY);
  pave.rect(X2 + H2, X2 + H2 + 6, Z20, Z21, 0.014, T_SHO); pave.rect(X2 - H2 - 6, X2 - H2, Z20, Z21, 0.014, T_SHO);
  pave.rect(X2 - H2, X2 + H2, Z21, Z21 + 60, 0.014, T_PAD); pave.rect(X2 - H2, X2 + H2, Z20 - 60, Z20, 0.014, T_PAD);
  pave.rect(TWB - TW, TWB + TW, -771, 1896, 0.014, T_TWY);
  pave.rect(TWB + TW, X2 - H2, 1874, 1896, 0.014, T_TWY);              // onto the runway's far end
  pave.rect(-1180, TWB - TW, 289, 311, 0.014, T_TWY);                  // away east to the cargo sheds
  {
    const ex = (x0, z0, x1, z1, w) => { // a strip w wide along a line
      const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz), nx = -dz / l * w, nz = dx / l * w;
      const q = [[x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]];
      let a = 0; for (let i = 0; i < 4; i++) { const p0 = q[i], p1 = q[(i + 1) % 4]; a += p0[0] * p1[1] - p1[0] * p0[1]; }
      pave.poly(a > 0 ? q : q.reverse(), 0.014, T_TWY);
    };
    ex(X2 + 8, EXIT_Z + 18, TWB - 4, EXIT_Z - 84, 13);                 // the rapid exit
  }
  {
    const m = new THREE.Mesh(pave.geo(), new THREE.MeshStandardMaterial({ map: arenaTex('pavement', TX.pavement), vertexColors: true, roughness: 0.88, envMapIntensity: 0.55, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    m.receiveShadow = true; grp.add(m);
  }

  // ---------- paint: runway markings, rubber, taxiway lines ----------
  const W = P.white, IN64 = 64;
  const stripe = (x, z, fx, fz, hr, hf, col = WHITE) => paint.flat(x, 0.03, z, fx, fz, hr, hf, W, col, IN64);
  stripe(-RH + 0.6, (Z0 + Z1) / 2, 0, 1, 0.45, (Z1 - Z0) / 2); stripe(RH - 0.6, (Z0 + Z1) / 2, 0, 1, 0.45, (Z1 - Z0) / 2); // edge lines
  for (const [zt, f] of [[Z0, 1], [Z1, -1]]) { // each end: piano keys, the number, aiming points, touchdown bars
    for (let i = 0; i < 5; i++) for (const sd of [-1, 1]) stripe(sd * (3 + 3.6 * i), zt + f * 21, 0, 1, 0.9, 15);
    paint.flat(0, 0.03, zt + f * 74, 0, f, 5.2, 9, f > 0 ? P.n36 : P.n18, WHITE);
    paint.flat(0, 0.03, zt + f * 54, 0, f, 4.2, 7.5, f > 0 ? P.L : P.R, WHITE); // the left one of the two, landing north
    const show = z => z > -140 && z < 1190; // where the cars ramp, fly and land: kept clear of the big bars
    if (!show(zt + f * 400)) for (const sd of [-1, 1]) stripe(sd * 9.5, zt + f * 400, 0, 1, 2.6, 22.5);
    for (const [d, n] of [[150, 3], [450, 2], [600, 2]]) for (let k = 0; k < n; k++) for (const sd of [-1, 1]) {
      const zc = zt + f * (d + 11), x = sd * (4.6 + 2.9 * k); // skipped where it would run into a painted distance number
      if (show(zc)) continue;
      let hit = false; if (Math.abs(x) + 0.9 > 5.6) for (let n = 50; n <= 1100; n += 50) if (zc + 11 > n - 3.8 && zc - 11 < n - 1.0) hit = true;
      if (!hit) stripe(x, zc, 0, 1, 0.9, 11);
    }
    // the rubber the landing wheels have laid down
    paint.flat(0, 0.026, zt + f * 520, 0, 1, 13, 360, P.rubber, RUB);
    // the blast pad beyond: yellow chevrons pointing at the runway
    for (let k = 0; k < 3; k++) for (const sd of [-1, 1]) {
      const ax = sd * 0.8, az = -f * 0.6, l = Math.hypot(ax, az), cz = zt - f * (12 + k * 16);
      stripe(sd * 9.5, cz - f * 4.5, ax / l, az / l, 0.7, 11.5, YEL);
    }
  }
  for (let z = Z0 + 80; z < Z1 - 100; z += 50) stripe(0, z + 15, 0, 1, 0.45, 15); // centreline dashes
  // the far runway's markings, and taxiway B's yellow line
  stripe(X2 - H2 + 0.6, (Z20 + Z21) / 2, 0, 1, 0.45, (Z21 - Z20) / 2); stripe(X2 + H2 - 0.6, (Z20 + Z21) / 2, 0, 1, 0.45, (Z21 - Z20) / 2);
  for (const [zt, f] of [[Z20, 1], [Z21, -1]]) {
    for (let i = 0; i < 6; i++) for (const sd of [-1, 1]) stripe(X2 + sd * (3 + 3.4 * i), zt + f * 21, 0, 1, 0.9, 15);
    paint.flat(X2, 0.03, zt + f * 74, 0, f, 5.2, 9, f > 0 ? P.n36 : P.n18, WHITE);
    paint.flat(X2, 0.03, zt + f * 54, 0, f, 4.2, 7.5, f > 0 ? P.R : P.L, WHITE);
    for (const sd of [-1, 1]) stripe(X2 + sd * 10, zt + f * 400, 0, 1, 2.8, 24);
    for (const [d, n] of [[150, 3], [450, 2], [600, 2]]) for (let k = 0; k < n; k++) for (const sd of [-1, 1]) stripe(X2 + sd * (4.8 + 3 * k), zt + f * (d + 11), 0, 1, 0.9, 11);
  }
  paint.flat(X2, 0.026, Z21 - 470, 0, 1, 14, 340, P.rubber, RUB);
  for (let z = Z20 + 80; z < Z21 - 100; z += 50) stripe(X2, z + 15, 0, 1, 0.45, 15);
  stripe(TWB, 560, 0, 1, 0.22, 1310, YEL);
  stripe((TWB + X2 - H2) / 2 + 3, 1885, 1, 0, 0.22, (X2 - H2 - TWB) / 2 - 2, YEL);
  { const a = [X2 - 2, EXIT_Z - 2], b = [TWB + 2, EXIT_Z - 78], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); stripe((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, dx / l, dz / l, 0.22, l / 2, YEL); }
  // taxiway: yellow centreline, links curving off the runway centreline, holding lines across each link
  stripe(TWY, 560, 0, 1, 0.22, 940, YEL);
  for (const zc of LINKS) {
    stripe((SHO + TWY) / 2, zc, 1, 0, 0.22, (TWY - SHO) / 2, YEL);
    for (let k = 0; k < 8; k++) { // the lead-off line curving from the runway's centreline into the link
      const a0 = (k / 8) * Math.PI / 2, a1 = ((k + 1) / 8) * Math.PI / 2, R = 27, cx = 0, czc = zc - R;
      const p0 = [cx + R - R * Math.cos(a0), czc + R * Math.sin(a0)], p1 = [cx + R - R * Math.cos(a1), czc + R * Math.sin(a1)];
      const dx = p1[0] - p0[0], dz = p1[1] - p0[1], l = Math.hypot(dx, dz);
      stripe((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, dx / l, dz / l, 0.22, l / 2 + 0.1, YEL);
    }
    for (let k = 0; k < 4; k++) { // holding position: two solid lines, then two dashed
      const x = SHO + 6 + k * 0.9;
      if (k >= 2) stripe(x, zc, 0, 1, 0.15, 10.5, YEL);
      else for (let j = -5; j <= 4; j++) stripe(x, zc + j * 2.1 + 0.5, 0, 1, 0.15, 0.5, YEL);
    }
  }
  for (let k = 0; k < 5; k++) { // gate stands: a lead-in line to each nose
    const z = GATES[k]; stripe(lerp(APRON.x0 + 6, NOSE, 0.5), z, 1, 0, 0.2, (NOSE - APRON.x0 - 6) / 2, YEL);
    stripe(NOSE + 1.5, z, 0, 1, 0.25, 2.5, YEL);
  }
  {
    const m = new THREE.Mesh(paint.geo(), new THREE.MeshStandardMaterial({ map: arenaTex('airPaint', TX.airPaint), vertexColors: true, transparent: true, depthWrite: false, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    m.receiveShadow = true; m.renderOrder = -1.5; grp.add(m);
  }

  // ---------- runway, taxiway and approach lights ----------
  for (let z = Z0; z <= Z1 + 0.1; z += 60) for (const sd of [-1, 1]) { const x = sd * (RH + 1.2); if (standsFree(x, z)) { lights.add(x, 0.45, z, z > Z1 - 600 ? C(1, 0.75, 0.25) : L.edge, 4.2, 1.7); B.push(cyl(0.07, 0.09, 0.3, 6, x, 0.15, z, 0xe2b72f), cyl(0.11, 0.11, 0.12, 6, x, 0.36, z, 0xf2f2ee)); } }
  for (let z = Z0 + 15; z < Z1; z += 30) lights.add(0, 0.06, z, Z1 - z < 300 ? L.red : Z1 - z < 900 && Math.round(z / 30) % 2 ? L.red : L.cl, 2.6, 0.9);
  for (let x = -RH + 1; x <= RH - 0.9; x += 3) { lights.add(x, 0.3, Z0 - 0.5, L.green, 4.2, 1.8); lights.add(x, 0.3, Z1 + 0.5, L.red, 4.2, 1.8); }
  for (const [zt, f] of [[Z0, -1], [Z1, 1]]) { // approach lights: a crossbar every 30 m, a wide bar at 300 m, strobes running in
    for (let k = 1; k <= 30; k++) {
      const z = zt + f * 30 * k, wide = k === 10, n = wide ? 15 : 5, sp = wide ? 2 : 1.6, y = 0.9 + k * 0.03;
      for (let i = 0; i < n; i++) lights.add((i - (n - 1) / 2) * sp, y, z, L.white, 3.6, 1.5);
      B.push(box(0.16, y, 0.16, 0, y / 2, z, 0x9a9ea6), box((n - 1) * sp + 0.4, 0.14, 0.14, 0, y - 0.1, z, 0x7f838b));
      if (k > 10) lights.add(0, y + 0.5, z, L.strobe, 9, 3.6, 0.5, -(30 - k) * 0.035);
    }
  }
  for (let z = Z20; z <= Z21 + 0.1; z += 60) for (const sd of [-1, 1]) lights.add(X2 + sd * (H2 + 1.2), 0.45, z, z < Z20 + 600 ? C(1, 0.75, 0.25) : L.edge, 4.2, 1.7);
  for (let z = Z20 + 15; z < Z21; z += 30) lights.add(X2, 0.06, z, z - Z20 < 300 ? L.red : z - Z20 < 900 && Math.round(z / 30) % 2 ? L.red : L.cl, 2.6, 0.9);
  for (let x = -H2 + 1; x <= H2 - 0.9; x += 3) { lights.add(X2 + x, 0.3, Z21 + 0.5, L.green, 4.2, 1.8); lights.add(X2 + x, 0.3, Z20 - 0.5, L.red, 4.2, 1.8); }
  for (let k = 1; k <= 15; k++) { // the approach lights the arrivals come in over
    const z = Z21 + 30 * k, wide = k === 10, n = wide ? 15 : 5, sp = wide ? 2 : 1.6, y = Math.max(0, hillY(X2, z)) + 0.9 + k * 0.03;
    for (let i = 0; i < n; i++) lights.add(X2 + (i - (n - 1) / 2) * sp, y, z, L.white, 3.6, 1.5);
    B.push(box(0.16, y, 0.16, X2, y / 2, z, 0x9a9ea6), box((n - 1) * sp + 0.4, 0.14, 0.14, X2, y - 0.1, z, 0x7f838b));
    if (k > 4) lights.add(X2, y + 0.5, z, L.strobe, 9, 3.6, 0.5, -(15 - k) * 0.035);
  }
  for (let z = -760; z <= 1880; z += 40) for (const sd of [-1, 1]) {
    const x = TWB + sd * (TW + 0.6);
    if (sd > 0 && (Math.abs(z - (EXIT_Z - 70)) < 40 || z > 1860)) continue;
    lights.add(x, 0.35, z, L.blue, 3.6, 1.2);
  }
  for (let k = 0; k <= 12; k++) lights.add(lerp(X2 - 2, TWB + 2, k / 12), 0.06, lerp(EXIT_Z - 2, EXIT_Z - 78, k / 12), L.green, 2.8, 0.8);
  const taxiEdge = (x, z) => { lights.add(x, 0.35, z, L.blue, 3.6, 1.2); B.push(cyl(0.06, 0.08, 0.3, 6, x, 0.15, z, 0xe2b72f), cyl(0.1, 0.1, 0.1, 6, x, 0.35, z, 0x3a6ff0)); };
  for (let z = -380; z <= 1500; z += 30) for (const sd of [-1, 1]) {
    const x = TWY + sd * (TW + 0.6);
    if (sd < 0 && LINKS.some(zc => Math.abs(z - zc) < 13)) continue; // open where a link joins
    taxiEdge(x, z);
  }
  for (const zc of LINKS) {
    for (let x = SHO + 4; x < TWY - TW; x += 15) for (const sd of [-1, 1]) taxiEdge(x, zc + sd * 11.6);
    for (let k = 0; k <= 8; k++) { const a = (k / 8) * Math.PI / 2; lights.add(27 - 27 * Math.cos(a), 0.06, zc - 27 + 27 * Math.sin(a), L.green, 2.8, 0.8); }
    for (let x = 30; x < TWY; x += 8) lights.add(x, 0.06, zc, L.green, 2.8, 0.8);
  }

  // ---------- hangars along the west side, doors facing the runway ----------
  const hangar = o => {
    const { fx, cz, W: Wd, D, H, R } = o, xm = fx - D / 2, x0 = fx - D;
    shade.fringe(x0, fx + (o.open ? 0.8 : 0.5), cz - Wd / 2, cz + Wd / 2, Math.max(3, H * 0.35), 0.5);
    B.push(box(D, H, 0.5, xm, H / 2, cz - Wd / 2 + 0.25, o.wall), box(D, H, 0.5, xm, H / 2, cz + Wd / 2 - 0.25, o.wall), box(0.5, H, Wd, x0 + 0.25, H / 2, cz, o.wall));
    const Rad = (Wd * Wd / 4 + R * R) / (2 * R), half = Math.asin(Wd / 2 / Rad), yc = H - Rad * Math.cos(half);
    B.push(tint(new THREE.CylinderGeometry(Rad, Rad, D + 1.2, 30, 1, true, -half, 2 * half).rotateZ(-Math.PI / 2).rotateX(-Math.PI / 2).translate(xm, yc, cz), o.roof));
    for (const [x, f] of [[fx, 1], [x0, -1]]) { // the arched ends above the walls
      const v = [], N = 24;
      for (let i = 0; i < N; i++) {
        const a0 = -half + 2 * half * i / N, a1 = -half + 2 * half * (i + 1) / N;
        const p0 = [x, yc + Rad * Math.cos(a0), cz + Rad * Math.sin(a0)], p1 = [x, yc + Rad * Math.cos(a1), cz + Rad * Math.sin(a1)], c = [x, H, cz];
        v.push(...(f > 0 ? [c, p0, p1] : [c, p1, p0]));
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3)); g.computeVertexNormals();
      B.push(tint(g, o.end || o.wall));
    }
    for (let k = 1; k < 6; k++) { const a = -half + 2 * half * k / 6; B.push(tint(new THREE.BoxGeometry(D - 4, 0.08, 1.4).rotateX(a).translate(xm, yc + (Rad + 0.03) * Math.cos(a), cz + (Rad + 0.03) * Math.sin(a)), 0xdfe6ec)); } // skylights
    if (o.quonset) { B.push(box(0.4, 5.2, 8, fx + 0.2, 2.6, cz, o.door), box(0.5, 0.3, 8.6, fx + 0.25, 5.3, cz, 0x3a3d44)); lights.add(fx + 0.6, 6.2, cz, L.sodium, 2.2, 1.4); return; }
    B.push(box(1.0, 1.4, Wd + 0.4, fx + 0.35, H - 0.7, cz, 0x3a3d44)); // door header
    // the doors: tall sliding panels, a dark frame behind; the big one stands open with the panels stacked aside
    const nd = Math.max(4, Math.round(Wd / 8.5)), pw = Wd / nd;
    if (!o.open) {
      B.push(box(0.2, H - 1.4, Wd, fx - 0.05, (H - 1.4) / 2, cz, 0x2a2c31));
      for (let i = 0; i < nd; i++) {
        const z = cz - Wd / 2 + pw * (i + 0.5), c = new THREE.Color(o.door).multiplyScalar(i % 2 ? 1 : 0.93);
        B.push(box(0.36, H - 1.5, pw - 0.22, fx + 0.2, (H - 1.5) / 2, z, c.getHex()));
        for (let j = 1; j < 4; j++) B.push(box(0.42, 0.12, pw - 0.3, fx + 0.2, j * (H - 1.5) / 4, z, new THREE.Color(o.door).multiplyScalar(0.8).getHex()));
      }
    } else {
      const sideN = Math.ceil(nd / 4);
      for (const sd of [-1, 1]) for (let i = 0; i < sideN * 2; i++) {
        const z = cz + sd * (Wd / 2 - pw * (Math.floor(i / 2) + 0.5)), x = fx + 0.25 + (i % 2) * 0.45;
        B.push(box(0.36, H - 1.5, pw - 0.22, x, (H - 1.5) / 2, z, new THREE.Color(o.door).multiplyScalar(i % 2 ? 0.93 : 1).getHex()));
        for (let j = 1; j < 4; j++) B.push(box(0.42, 0.12, pw - 0.3, x, j * (H - 1.5) / 4, z, new THREE.Color(o.door).multiplyScalar(0.8).getHex()));
      }
      const zo = Wd / 2 - pw * sideN; // the opening runs from cz - zo to cz + zo
      // inside: walls, roof, a ceiling of light rows, workbenches; lit after dark (IN), dim by day
      const ic = 0xd8d6d0;
      IN.push(box(0.3, H, Wd - 1.4, x0 + 0.8, H / 2, cz, ic), box(D - 1.4, H, 0.3, xm, H / 2, cz - Wd / 2 + 0.8, ic), box(D - 1.4, H, 0.3, xm, H / 2, cz + Wd / 2 - 0.8, ic));
      IN.push(tint(new THREE.CylinderGeometry(Rad - 0.6, Rad - 0.6, D - 1.2, 30, 1, true, -half, 2 * half).rotateZ(-Math.PI / 2).rotateX(-Math.PI / 2).translate(xm, yc - 0.35, cz), 0xbfbdb7));
      for (let k = -2; k <= 2; k++) { const zz = cz + k * Wd * 0.16, yy = yc - 0.8 + Math.sqrt(Math.max(0, (Rad - 0.6) ** 2 - (zz - cz) ** 2)) - 1.2;
        const g = tint(new THREE.BoxGeometry(D - 8, 0.25, 0.7).translate(xm, yy, zz), 0xffffff), lc = g.attributes.color;
        for (let i = 0; i < lc.count; i++) lc.setXYZ(i, 6, 5.6, 5); // brighter than white: these glow
        IN.push(g); }
      for (const sd of [-1, 1]) for (let k = 0; k < 4; k++) IN.push(box(3.2, 1.0, 0.8, x0 + 6 + k * 9, 0.5, cz + sd * (Wd / 2 - 2), k % 2 ? 0xc2342b : 0x3a6fb4));
      IN.push(...place([airliner(0x13213d, { L: 17, R: 1.0 })], xm + 2, 0, cz, Math.PI / 2));
      IN.push(box(2.2, 1.3, 3.6, xm + 16, 0.65, cz - 7, 0xf2c12e), box(0.9, 0.9, 0.9, xm + 16, 1.6, cz - 8, 0x2a2c31)); // a tug
      pools.add(V(fx + 9, 0.04, cz), V(0, 0, -1), V(-1, 0, 0), zo + 6, 18, [0, 0, 64, 64], C(1, 0.82, 0.55));
      pools.add(V(xm, 0.04, cz), V(0, 0, -1), V(-1, 0, 0), Wd / 2, D / 2, [0, 0, 64, 64], C(0.9, 0.82, 0.68));
    }
    for (const sd of [-1, 1]) { // lamps over the doors
      B.push(box(0.6, 0.3, 0.9, fx + 0.6, H + 0.4, cz + sd * Wd * 0.3, 0x2a2c31));
      lights.add(fx + 0.9, H + 0.2, cz + sd * Wd * 0.3, L.sodium, 2.2, 1.6);
      pools.add(V(fx + 6, 0.045, cz + sd * Wd * 0.3), V(0, 0, -1), V(-1, 0, 0), 8, 9, [0, 0, 64, 64], C(0.9, 0.55, 0.25));
    }
    if (o.sign) { const hw = Math.min(Wd * 0.28, R * 1.9); signs.add(V(fx + 0.06, H + R * 0.4, cz), V(0, 0, -1), UP, hw, hw * 0.195, SG[o.sign]); }
    if (o.num) signs.add(V(fx + 0.08, H + R * 0.45, cz), V(0, 0, -1), UP, R * 0.38, R * 0.38, SG[o.num]);
  };
  hangar({ fx: GA.x0, cz: -190, W: 68, D: 56, H: 15, R: 10, wall: 0xe4e2dc, roof: 0xb8bdc4, end: 0xeeece6, door: 0x3f6fb5, open: true, sign: 'name' });
  hangar({ fx: GA.x0, cz: -112, W: 52, D: 46, H: 11, R: 7.5, wall: 0x99a58b, roof: 0x7a8472, door: 0xdcd7ca, num: 'h2' });
  hangar({ fx: GA.x0, cz: -48, W: 52, D: 46, H: 11, R: 7.5, wall: 0xc8b48e, roof: 0x8c7f6f, door: 0xe7e2d6, num: 'h3' });
  hangar({ fx: GA.x0, cz: 18, W: 48, D: 40, H: 9, R: 12, wall: 0xb7bdc5, roof: 0x8e959d, door: 0xc6463a, num: 'h4' });
  hangar({ fx: GA.x0, cz: 82, W: 26, D: 32, H: 0.6, R: 12.4, wall: 0x9ea3a8, roof: 0x9a9fa5, door: 0x6f767e, quonset: true }); // an old round-roofed one
  // light aircraft tied down on the apron in front, noses to the runway; a business jet outside the big hangar
  [0xd7263d, 0x1f5fbf, 0x2f9e5a, 0xf2a31b, 0x7b3fbf, 0x1aa0c8].forEach((c, i) => { const a = Math.PI / 2 + (r() - 0.5) * 0.1; AC.push(...place([lightPlane(c)], -96, 0, -2 + i * 22, a)); shade.blob(-96, -2 + i * 22, 5.8, 4.4, 0.42, a); shade.blob(-96, -2 + i * 22, 1.2, 4.6, 0.3, a); });
  AC.push(...place([airliner(0xb8902f, { L: 19, R: 1.1 })], -92, 0, -140, Math.PI / 2 - 0.25)); shade.blob(-92, -140, 1.9, 10.5, 0.5, Math.PI / 2 - 0.25); shade.blob(-92.4, -139.9, 9, 2.4, 0.38, Math.PI / 2 - 0.25);
  shade.blob(-80, -180, 2.6, 6, 0.45, 0.4);
  B.push(...place([box(2.4, 2.4, 7, 0, 1.6, 0, 0xc7262e), tint(new THREE.CylinderGeometry(1.1, 1.1, 5, 12).rotateX(Math.PI / 2).translate(0, 2.2, -1), 0xd8dce2), box(2.3, 1.6, 2, 0, 1.2, 3.6, 0xc7262e)], -80, 0, -180, 0.4)); // fuel truck

  // ---------- control tower ----------
  {
    const { x, z } = TOWER;
    B.push(box(18, 8, 14, x, 4, z, 0xd9d6cf), box(18.1, 1.6, 14.1, x, 5.4, z, 0x223040), box(18.6, 0.5, 14.6, x, 8.2, z, 0x9da3ab));
    shade.fringe(x - 9, x + 9, z - 7, z + 7, 3.5, 0.5);
    B.push(cyl(2.4, 3.0, 36, 14, x, 26, z, 0xece9e2), cyl(6.0, 2.4, 4, 16, x, 46, z, 0xd5d2cb), cyl(7.3, 7.3, 0.4, 16, x, 48.2, z, 0x5a5f68));
    B.push(cyl(7.7, 7.7, 0.8, 8, x, 53.8, z, 0x3b3f47), cyl(3.4, 3.4, 1.2, 8, x, 54.8, z, 0x9aa0a8));
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; B.push(box(0.26, 5.1, 0.26, x + Math.sin(a) * 6.6, 50.9, z + Math.cos(a) * 6.6, 0x2b2f36, a)); }
    for (const [ax, az, h] of [[1.5, 1, 7], [-1.8, 0.6, 5], [0.4, -2, 4]]) { B.push(cyl(0.08, 0.12, h, 5, x + ax, 55.4 + h / 2, z + az, 0xd8dadd)); lights.add(x + ax, 55.5 + h, z + az, L.red, 3, 1.8); }
    for (let i = 0; i < 8; i++) { // the cab: eight panes leaning out
      const a0 = i * Math.PI / 4, a1 = (i + 1) * Math.PI / 4, rb = 6.2, rt = 7.0, y0 = 48.4, y1 = 53.4;
      const pb0 = V(x + Math.sin(a0) * rb, y0, z + Math.cos(a0) * rb), pb1 = V(x + Math.sin(a1) * rb, y0, z + Math.cos(a1) * rb);
      const pt0 = V(x + Math.sin(a0) * rt, y1, z + Math.cos(a0) * rt), pt1 = V(x + Math.sin(a1) * rt, y1, z + Math.cos(a1) * rt);
      const c = pb0.clone().add(pb1).add(pt0).add(pt1).multiplyScalar(0.25), rt2 = pb1.clone().sub(pb0).normalize(), up2 = pt0.clone().add(pt1).sub(pb0).sub(pb1).normalize();
      glass.uv(c, rt2, up2, pb0.distanceTo(pb1) / 2 + 0.2, 2.55, 0.006, 0.025, 0.62, 0.97, C(0.75, 0.85, 0.9));
    }
    B.push(cyl(0.3, 0.3, 1.6, 8, x, 56.2, z, 0x3b3f47), cyl(0.55, 0.55, 0.7, 10, x, 57.3, z, 0xd9dde2));
    lights.add(x, 57.4, z, L.green, 9, 3.2, 2.4, 0); lights.add(x, 57.4, z, L.white, 9, 3.2, 2.4, 0.5); // the airport beacon, green then white
    signs.add(V(x + 9.06, 6.2, z), V(0, 0, -1), UP, 3.2, 1.0, SG.tower);
  }

  // ---------- fire station, its engines out front ----------
  {
    const { x, z } = FIRE, D = 26, Wd = 44, H = 9;
    shade.fringe(x - D, x, z - Wd / 2, z + Wd / 2, 3.5, 0.5);
    B.push(box(D, H, Wd, x - D / 2, H / 2, z, 0xd9d3c6), box(D + 0.8, 0.8, Wd + 0.8, x - D / 2, H + 0.4, z, 0x8a2a26), box(10, 6, 12, x - D - 3, 3, z + 10, 0xd9d3c6));
    for (let i = 0; i < 3; i++) { const zz = z - 13 + i * 13; B.push(box(0.3, 6, 10, x + 0.1, 3, zz, 0x2a2c31)); for (let j = 0; j < 6; j++) B.push(box(0.36, 0.85, 9.6, x + 0.2, 0.55 + j * 0.95, zz, j % 2 ? 0xb5241e : 0xc9302a)); }
    signs.add(V(x + 0.08, 7.6, z), V(0, 0, -1), UP, 8, 1.5, SG.fire);
    const truck = (tx, tz) => B.push(...place([box(2.6, 2.3, 9.5, 0, 1.75, 0, 0xd2231c), box(2.62, 1.0, 2.2, 0, 2.3, 3.6, 0x1d2633), box(2.4, 0.5, 6, 0, 3.15, -1.2, 0xc9ccd1), box(2.7, 0.35, 9.6, 0, 0.75, 0, 0xe8e8e2),
      box(1.4, 0.25, 0.4, 0, 3.0, 4.2, 0x2a6cff), ...[-3.2, 0.2, 3.2].flatMap(wz => [-1.2, 1.2].map(wx => tint(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 10).rotateZ(Math.PI / 2).translate(wx, 0.55, wz), 0x1c1d20)))], tx, 0, tz, Math.PI / 2));
    truck(x + 9, z - 13); truck(x + 9, z); shade.blob(x + 9, z - 13, 5.4, 1.8, 0.45); shade.blob(x + 9, z, 5.4, 1.8, 0.45);
    pools.add(V(x + 8, 0.045, z), V(0, 0, -1), V(-1, 0, 0), Wd / 2, 10, [0, 0, 64, 64], C(0.95, 0.72, 0.45));
  }

  // ---------- the terminal, its gates and airliners ----------
  {
    const x0 = 255, x1 = 300, za = 130, zb = 750, H = 16;
    shade.fringe(x0, x1, za, zb, 5, 0.45);
    B.push(box(x1 - x0, H, zb - za, (x0 + x1) / 2, H / 2, (za + zb) / 2, 0xcfd3d8), box(x1 - x0 + 14, 0.9, zb - za + 24, (x0 + x1) / 2 - 5, H + 0.45, (za + zb) / 2, 0xeceff2));
    for (let k = 0; k < 6; k++) B.push(box(6 + r() * 6, 2.4, 8 + r() * 10, x0 + 18 + r() * 16, H + 2, za + 60 + k * 100, 0xa7adb5)); // plant on the roof
    for (let z = za + 6; z < zb - 4; z += 12) { const k = Math.floor(r() * 4); glass.uv(V(x0 - 0.06, 7.5, z), V(0, 0, 1), UP, 6, 6.5, k / 4, (k + 1) / 4, 0, 1.3, C(1, 1, 1)); } // glass wall facing the field
    signs.add(V(x0 - 6.5, H + 5.4, (za + zb) / 2), V(0, 0, 1), UP, 22, 4.3, SG.name);
    B.push(box(0.4, 3.2, 40, x0 - 6.5, H + 1.3, (za + zb) / 2, 0x3b3f47));
    B.push(box(0.6, 2.4, zb - za + 24, x0 - 11.7, H - 0.5, (za + zb) / 2, 0xdfe3e7));
    signs.add(V(x0 - 12.05, H - 0.5, (za + zb) / 2), V(0, 0, 1), UP, 24, 1.1, SG.gates);
    GATES.forEach((gz, i) => {
      // the jet bridge: a rotunda by the building, a tunnel out to the plane's front door
      const rx = x0 - 6, rz = gz - 12, dx = NOSE - 6 - rx, dz = gz - 2.6 - rz, l = Math.hypot(dx, dz), ang = Math.atan2(dz, dx);
      B.push(cyl(2.6, 2.6, 4.2, 12, rx, 5.1, rz, 0xb9bec6), cyl(0.7, 0.7, 3, 8, rx, 1.5, rz, 0x6c7078));
      B.push(box(l, 3.0, 3.2, rx + dx / 2, 5.3, rz + dz / 2, 0xc3c8cf, -ang), box(0.5, 3.6, 0.5, rx + dx * 0.8, 1.8, rz + dz * 0.8, 0x6c7078));
      B.push(box(l + 0.1, 0.5, 3.3, rx + dx / 2, 3.65, rz + dz / 2, 0x3f4450, -ang));
      if (i === 2) return; // one gate waiting for its plane
      AC.push(...place([airliner(LIVERY[i])], NOSE - 19, 0, gz, Math.PI / 2));
      shade.blob(NOSE - 19, gz, 3.4, 21, 0.55, Math.PI / 2); shade.blob(NOSE - 20.5, gz, 17.5, 4.8, 0.4, Math.PI / 2); shade.blob(NOSE - 36.5, gz, 6.5, 2, 0.3, Math.PI / 2);
      B.push(...place([box(1.6, 1.2, 2.6, 0, 0.8, 0, 0xf2c12e), ...[1, 2, 3].map(k => box(1.5, 1.0, 2.4, 0, 0.9, -k * 3.2, 0x8d939b))], NOSE - 30, 0, gz + 9, Math.PI / 2 + 0.3)); // a baggage train
    });
    for (const [mx, mz] of [[128, 240], [128, 460], [128, 680], [196, 370], [196, 610]]) { // floodlight masts on the apron
      B.push(cyl(0.3, 0.5, 26, 8, mx, 13, mz, 0x8d929a), box(3, 1.2, 3, mx, 26.4, mz, 0x3b3f47));
      for (let k = 0; k < 6; k++) lights.add(mx - 1.6 + (k % 3) * 1.6 - 0.0, 25.9, mz - 1.0 + Math.floor(k / 3) * 2.0, k % 2 ? L.sodium : L.white, 3.2, 1.8);
      pools.add(V(mx + 10, 0.05, mz), V(0, 0, -1), V(-1, 0, 0), 38, 38, [0, 0, 64, 64], C(0.85, 0.7, 0.5));
    }
    pools.add(V(x0 - 14, 0.05, (za + zb) / 2), V(0, 0, -1), V(-1, 0, 0), (zb - za) / 2, 16, [0, 0, 64, 64], C(0.7, 0.62, 0.5));
    for (const [tx, tz] of [[322, 980], [352, 1012], [322, 1046]]) shade.blob(tx, tz, 17, 17, 0.5);
    for (const [tx, tz] of [[322, 980], [352, 1012], [322, 1046]]) B.push(cyl(13, 13, 11, 24, tx, 5.5, tz, 0xeceeef), cyl(13.05, 13.05, 1.2, 24, tx, 8.5, tz, 0x2b6fcf), cyl(12.5, 13, 0.6, 24, tx, 11.3, tz, 0xd9dcdf));
  }

  // ---------- radar, windsock poles, wind turbines ----------
  const RADAR = V(-330, 0, 1050);
  {
    const h = 18;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.push(dbox((qx, qy, qz) => [RADAR.x + sx * (qy > 0 ? 1.2 : 3.2) + qx * 0.12, qy > 0 ? h : 0, RADAR.z + sz * (qy > 0 ? 1.2 : 3.2) + qz * 0.12], 0xc9ccd1));
    for (let k = 1; k < 5; k++) { const y = k * h / 5, s = lerp(3.2, 1.2, y / h); B.push(box(s * 2, 0.15, 0.15, RADAR.x, y, RADAR.z - s, 0xc9ccd1), box(s * 2, 0.15, 0.15, RADAR.x, y, RADAR.z + s, 0xc9ccd1), box(0.15, 0.15, s * 2, RADAR.x - s, y, RADAR.z, 0xc9ccd1), box(0.15, 0.15, s * 2, RADAR.x + s, y, RADAR.z, 0xc9ccd1)); }
    B.push(box(3.4, 1.2, 3.4, RADAR.x, h + 0.6, RADAR.z, 0xe4e6e8));
    lights.add(RADAR.x, h + 5.6, RADAR.z, L.red, 3, 1.8);
  }
  const SOCKS = [V(-34, 0, 600), V(36, 0, 1290)];
  for (const s of SOCKS) B.push(cyl(0.09, 0.14, 6.5, 6, s.x, 3.25, s.z, 0xe8e8e8), box(0.9, 0.1, 0.1, s.x, 6.4, s.z, 0x9a9ea6));
  const TURB = [[1100, 2690], [1460, 2560], [1820, 2380], [2160, 2140], [1260, 3020], [1660, 2880], [2060, 2680], [-1500, 2650], [-1900, 2380]].map(([x, z]) => V(x, hillY(x, z) - 6, z));
  for (const t of TURB) { B.push(cyl(1.5, 2.6, 92, 10, t.x, t.y + 46, t.z, 0xf2f3f4), box(4, 4, 9, t.x, t.y + 92, t.z, 0xeceeef, Math.atan2(-WIND.x, -WIND.z))); lights.add(t.x, t.y + 94.5, t.z, L.red, 3.5, 6, 2.0, 0); }

  // ---------- trees: belts round the airfield and clumps beyond ----------
  {
    const parts = [tint(new THREE.CylinderGeometry(0.25, 0.4, 3, 5, 1, true).translate(0, 1.5, 0), 0x5b4330)];
    const crown = new THREE.IcosahedronGeometry(1, 0); crown.scale(3.2, 3.6, 3.2).translate(0, 5.4, 0); parts.push(tint(crown, 0xffffff));
    const crown2 = new THREE.IcosahedronGeometry(1, 0); crown2.scale(2.3, 2.6, 2.3).rotateY(0.6).translate(0.8, 7.8, -0.4); parts.push(tint(crown2, 0xffffff));
    const n = 520, trees = new THREE.InstancedMesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, envMapIntensity: 0.4 }), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), COLS = ['#3d6b2e', '#4a7a34', '#355f2a', '#5a8a3a', '#2f5527'];
    const ok = (x, z) => !(Math.abs(x) < 60 && (z < Z0 - 40 || z > Z1 + 40)) && !(x > 230 && x < 380 && z > 100 && z < 1100) && !(x < -110 && x > -360 && z > -260 && z < 1100)
      && !(x < -380 && x > -620) && !(z > 255 && z < 345 && x < -560);
    for (let i = 0; i < n; i++) {
      let x, z, tries = 0;
      do {
        const belt = r();
        if (belt < 0.62) { x = r() < 0.5 ? 400 + r() * 320 : -640 - r() * 380; z = -900 + r() * 3500; }
        else if (belt < 0.85) { x = (r() - 0.5) * 1500; z = 2450 + r() * 500; }
        else { x = (r() - 0.5) * 1400; z = -1350 + r() * 380; }
      } while (!ok(x, z) && ++tries < 20);
      const s = 0.8 + r() * 0.7;
      q.setFromEuler(e.set(0, r() * 6.3, 0));
      trees.setMatrixAt(i, m.compose(V(x, 0, z), q, V(s, s * (0.85 + r() * 0.35), s)));
      trees.setColorAt(i, c.set(COLS[Math.floor(r() * COLS.length)]));
    }
    trees.receiveShadow = false; grp.add(trees);
  }

  // ---------- meshes ----------
  const bm = new THREE.Mesh(merge(B), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.15, envMapIntensity: 0.8 }));
  grp.add(bm);
  const acMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.25, envMapIntensity: 1.0 });
  grp.add(new THREE.Mesh(merge(AC), acMat));
  // the open hangar's inside: dim by day; at night its light rows (colours above 1) glow, and it looks lit
  const inMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide, emissive: 0xfff1dc, emissiveIntensity: 0 });
  inMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
  inMat.customProgramCacheKey = () => 'air-inside';
  grp.add(new THREE.Mesh(merge(IN), inMat));
  const cw = arenaTex('curtain', TX.curtainWall);
  const glassMat = new THREE.MeshStandardMaterial({ map: cw.map, vertexColors: true, roughness: 0.12, metalness: 0.65, envMapIntensity: 1.5, emissive: 0xffffff, emissiveMap: cw.glow, emissiveIntensity: 0 });
  grp.add(new THREE.Mesh(glass.geo(), glassMat));
  const signTex = arenaTex('airSigns', TX.airSigns);
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, transparent: true, alphaTest: 0.04, roughness: 0.5, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  grp.add(new THREE.Mesh(signs.geo(), signMat));
  const poolMat = addFog(new THREE.MeshBasicMaterial({ map: arenaTex('soft', TX.soft), vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
  const pm = new THREE.Mesh(pools.geo(), poolMat); pm.renderOrder = 2; pm.visible = false; grp.add(pm);
  const glow = lights.points(false); grp.add(glow.pts);
  const sm = new THREE.Mesh(shade.geo(), new THREE.MeshBasicMaterial({ map: arenaTex('soft', TX.soft), vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  sm.renderOrder = -1.2; grp.add(sm);

  // the radar's antenna, turning
  const radar = new THREE.Mesh(merge([
    ...[tint(new THREE.CylinderGeometry(4.2, 4.2, 2.6, 16, 1, true, -0.62, 1.24), 0xe9ebed), box(0.25, 0.25, 2.1, 0, 0, 3.15, 0x9aa0a8), box(0.6, 0.6, 0.6, 0, 0, 2.1, 0x6c7078)].map(g => g.translate(0, 0, -3.6)),
    box(0.6, 3.4, 0.6, 0, -1.7, 0, 0x8d929a),
  ]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide }));
  radar.position.set(RADAR.x, 21.8, RADAR.z); grp.add(radar);

  // windsocks: rings of orange and white, swinging round with the gusts and fluttering
  const sockParts = [];
  for (let i = 0; i < 5; i++) { const r0 = lerp(0.48, 0.24, i / 5), r1 = lerp(0.48, 0.24, (i + 1) / 5); sockParts.push(tint(new THREE.CylinderGeometry(r1, r0, 0.9, 12, 2, true).rotateZ(-Math.PI / 2).translate(0.45 + i * 0.9, 0, 0), i % 2 ? 0xf4f4f0 : 0xff6a1a)); }
  const sockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  const sockU = { uTime: { value: 0 } };
  sockMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = sockU.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float k = position.x / 4.5; transformed.y += sin(position.x * 2.3 - uTime * 9.0) * 0.08 * k + sin(uTime * 13.0 + position.x) * 0.03 * k;
      transformed.z += cos(position.x * 1.9 - uTime * 7.0) * 0.07 * k;`);
  };
  sockMat.customProgramCacheKey = () => 'air-sock';
  const socks = new THREE.InstancedMesh(merge(sockParts), sockMat, SOCKS.length); socks.castShadow = true; socks.frustumCulled = false; grp.add(socks);

  // the turbines' rotors: a hub and three blades, each facing into the wind
  const blade = th => dbox((sx, sy, sz) => { const u = (sy + 1) / 2; return [sx * lerp(1.4, 0.35, u), lerp(1.2, 44, u), sz * lerp(0.35, 0.1, u)]; }, 0xf4f5f6).rotateZ(th);
  const rotor = new THREE.InstancedMesh(merge([blade(0), blade(2.094), blade(4.189), cyl(1.3, 1.6, 2.8, 10, 0, 0, 0, 0xeceeef).rotateX(Math.PI / 2)]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), TURB.length);
  rotor.frustumCulled = false; grp.add(rotor);
  const yawT = Math.atan2(-WIND.x, -WIND.z), qT = new THREE.Quaternion(), qR = new THREE.Quaternion(), mT = new THREE.Matrix4(), one = V(1, 1, 1), zAx = V(0, 0, 1), yAx = V(0, 1, 0), hub = V(), off = V(-WIND.x, 0, -WIND.z).multiplyScalar(5.6);
  const sQ = new THREE.Quaternion(), sQ2 = new THREE.Quaternion(), sE = new THREE.Euler();

  const traffic = createTraffic(grp, { mat: acMat, arenaTex });

  let t = r() * 100;
  return {
    traffic, sources: traffic.sources,
    launch: car => traffic.launch(car),
    setTime(T) {
      const night = T.lamps > 0.5 ? 1 : T.lamps > 0 ? 0.45 : 0;
      grassU.uNight.value = night > 0.5 ? 1 : night > 0 ? 0.2 : 0;
      glow.u.uI.value = night > 0.5 ? 1 : 0.6; glow.pts.visible = night > 0; glow.u.uFog.value.set(T.fogNear, T.fogFar * 1.15);
      poolMat.opacity = night > 0.5 ? 1 : 0.35; pm.visible = night > 0;
      glassMat.emissiveIntensity = night > 0.5 ? 1.25 : night > 0 ? 0.5 : 0.05;
      inMat.color.setScalar(night > 0.5 ? 0.9 : night > 0 ? 0.62 : 0.4); inMat.emissiveIntensity = night > 0.5 ? 0.62 : night > 0 ? 0.36 : 0.14;
      signMat.emissiveIntensity = night > 0.5 ? 0.85 : night > 0 ? 0.3 : 0;
      acMat.envMapIntensity = night > 0.5 ? 0.6 : 1;
      traffic.setTime(T);
    },
    update(dt, focus, cam, px, mode) {
      traffic.update(dt, cam, px, mode);
      t += dt;
      glow.u.uTime.value = t; if (px) glow.u.uPx.value = px;
      radar.rotation.y = t * 1.25;
      sockU.uTime.value = t;
      const gust = 0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1);
      SOCKS.forEach((s, i) => {
        sE.set(0, Math.atan2(-WIND.z, WIND.x) + Math.sin(t * 0.5 + i) * 0.22 + Math.sin(t * 1.7 + i * 2) * 0.06, -(1 - gust) * 0.75 - Math.sin(t * 2.3 + i) * 0.05, 'YXZ');
        sQ.setFromEuler(sE); mT.compose(V(s.x, 6.35, s.z), sQ, one); socks.setMatrixAt(i, mT);
      });
      socks.instanceMatrix.needsUpdate = true;
      TURB.forEach((p, i) => {
        qT.setFromAxisAngle(yAx, yawT); qR.setFromAxisAngle(zAx, t * 1.05 + i * 1.3); qT.multiply(qR);
        hub.set(p.x + off.x, p.y + 92.5, p.z + off.z); rotor.setMatrixAt(i, mT.compose(hub, qT, one));
      });
      rotor.instanceMatrix.needsUpdate = true;
    },
  };
}
