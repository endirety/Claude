// Procedural 3D cars: the model, raycast suspension, air control, dents, flying parts and the crash-test dummy.
import * as THREE from '../vendor/three.min.js';
import * as TX from './textures.js';
import { GRAVITY, ROCKET } from './data.js';
import { GR, groups } from './world.js';
import { merge, tint, rng } from './geo.js';
import { litBySearchlight } from './searchlight.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const hash = i => (((i * 2654435761) >>> 0) % 10007) / 10007;
const TAU = Math.PI * 2, HP = Math.PI / 2;
const X = new THREE.Vector3(1, 0, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _qw = new THREE.Quaternion();
const _up = new THREE.Vector3(), _fw = new THREE.Vector3(), _rt = new THREE.Vector3();
const QZ90 = { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 };

// ---------- the shape of a car, as functions of (z along the car, t around the cross-section) ----------
function shapeFns(S) {
  const hw = S.W / 2, hl = S.L / 2, hh = S.H / 2, [z0, z1, ch, rs, fs, inset] = S.cab;
  const yW = -hh - S.clear + S.r, archR = S.r + 0.07, pe = S.pr || 6;
  const wPlan = z => { const u = Math.min(0.985, Math.abs(z) / hl); return hw * Math.pow(1 - Math.pow(u, pe), 1 / pe); };
  const yTop = z => {
    let y = hh;
    if (z > z1) { const t = (z - z1) / (hl - z1); y -= S.nose * t * t; }
    if (z < z0) { const t = (z0 - z) / (z0 + hl); y -= S.tail * t * t; }
    const u = Math.abs(z) / hl; if (u > 0.9) y -= 0.05 * ((u - 0.9) / 0.1) ** 2;
    return y;
  };
  const yBot = z => {
    let y = -hh; const u = Math.abs(z) / hl;
    if (u > 0.82) y += 0.1 * ((u - 0.82) / 0.18) ** 2;
    for (const w of S.wz) { const d = Math.abs(z - w); if (d < archR) y = Math.max(y, yW + Math.sqrt(archR * archR - d * d) * 0.97); }
    return Math.min(y, yTop(z) - 0.14);
  };
  const se = (t, k) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** (2 / k), Math.sign(s) * Math.abs(s) ** (2 / k)]; };
  const body = (z, t, out) => {
    const yt = yTop(z), yb = yBot(z), [xs, ys] = se(t, 4.5), w = wPlan(z) * (1 - 0.08 * Math.max(0, ys));
    return out.set(w * xs, (yt + yb) / 2 + (yt - yb) / 2 * ys, z);
  };
  const cabH = z => {
    const a = clamp((z - z0) / Math.max(0.01, rs), 0, 1), b = clamp((z1 - z) / Math.max(0.01, fs), 0, 1);
    return ch * Math.min(Math.sin(a * HP), Math.sin(b * HP));
  };
  const cabin = (z, t, out) => {
    const zz = clamp(z, z0, z1), base = yTop(zz) - 0.06, h = Math.max(0.004, cabH(zz)), wb = wPlan(zz) * 0.8, wt = Math.max(0.05, wb - inset);
    const [xs, ys] = se(t, 5), f = (ys + 1) / 2;
    return out.set(xs * (wb + (wt - wb) * f), base + f * h, zz);
  };
  const widthAt = (z, y) => {
    const yt = yTop(z), yb = yBot(z), ys = clamp((y - (yt + yb) / 2) / Math.max(0.01, (yt - yb) / 2), -1, 1);
    return wPlan(z) * Math.pow(Math.max(0, 1 - Math.abs(ys) ** 4.5), 1 / 4.5) * (1 - 0.08 * Math.max(0, ys));
  };
  return { hw, hl, hh, yW, archR, pe, wPlan, yTop, yBot, widthAt, body, cabin, cabH, z0, z1, ch, rs, fs, top: hh + ch };
}

// grid surface over (z, t); off pushes it outwards so panels sit on top of the body;
// edge > 0 adds a thin dark border in the vertex colours (the shut lines around a panel)
function surface(fn, za, zb, nz, ta, tb, nt, wrap, off = 0, edge = 0) {
  const zs = [], ts = [];
  const grid = (n, out) => { if (edge > 0) { out.push(0, edge); for (let i = 1; i < n; i++) out.push(edge + (1 - 2 * edge) * i / n); out.push(1 - edge, 1); } else for (let i = 0; i <= n; i++) out.push(i / n); };
  grid(nz, zs);
  if (wrap) for (let k = 0; k < nt; k++) ts.push(k / nt); else grid(nt, ts);
  const rows = zs.length, cols = ts.length, pos = [], idx = [], col = edge > 0 ? [] : null;
  const P = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3();
  for (let i = 0; i < rows; i++) {
    const z = za + (zb - za) * zs[i];
    for (let k = 0; k < cols; k++) {
      const t = ta + (tb - ta) * ts[k];
      fn(z, t, P);
      if (off) {
        fn(z, t + 0.01, A); fn(z, t - 0.01, B); fn(Math.min(zb, z + 0.01), t, C); fn(Math.max(za, z - 0.01), t, D);
        A.sub(B); C.sub(D); A.cross(C);
        if (A.lengthSq() > 1e-14) P.addScaledVector(A.normalize(), off);
      }
      pos.push(P.x, P.y, P.z);
      if (col) { const v = (i === 0 || i === rows - 1 || k === 0 || k === cols - 1) ? 0.16 : 1; col.push(v, v, v); }
    }
  }
  const segs = wrap ? cols : cols - 1;
  for (let i = 0; i < rows - 1; i++) for (let k = 0; k < segs; k++) {
    const k1 = wrap ? (k + 1) % cols : k + 1, a = i * cols + k, b = i * cols + k1, c = (i + 1) * cols + k1, d = (i + 1) * cols + k;
    idx.push(a, b, c, a, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
function cap(fn, z, nt, front) {
  const pos = [], idx = [], P = new THREE.Vector3(), ring = [];
  let cy = 0;
  for (let k = 0; k < nt; k++) { fn(z, k / nt * TAU, P); ring.push(P.x, P.y, P.z); cy += P.y; }
  pos.push(0, cy / nt, z, ...ring);
  for (let k = 0; k < nt; k++) { const a = 1 + k, b = 1 + (k + 1) % nt; if (front) idx.push(0, a, b); else idx.push(0, b, a); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}
function join(list) {
  const pos = [], idx = []; let o = 0;
  for (const g of list) { const p = g.attributes.position.array; for (const x of p) pos.push(x); for (const i of g.index.array) idx.push(i + o); o += p.length / 3; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

// a point on the upper half of the body at (z, x) and the outward normal there
function surfPoint(F, z, x, P, N) {
  let lo = 0, hi = HP; const ax = Math.abs(x);
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; F.body(z, m, P); if (P.x > ax) lo = m; else hi = m; }
  const t = x >= 0 ? (lo + hi) / 2 : Math.PI - (lo + hi) / 2;
  F.body(z, t + 0.01, _a); F.body(z, t - 0.01, _b); _a.sub(_b);
  F.body(z + 0.01, t, _c); F.body(z - 0.01, t, _d); _c.sub(_d);
  N.crossVectors(_a, _c).normalize(); if (N.y < 0) N.negate();
  return F.body(z, t, P);
}

// paint effects drawn per pixel from the rest position: crisp racing stripes, a side band and rust patches
const PAINT_PARS = `
varying vec3 vRest;
uniform vec3 uStripeCol, uBandCol, uRustCol;
uniform vec4 uStripe, uBand;
uniform float uRust, uRustScale, uFlake, uFlip, uDrip;
uniform vec3 uFlipA, uFlipB, uFlipC;
float ptHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ptNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ptHash(i), ptHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(ptHash(i + vec3(0.0, 1.0, 0.0)), ptHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(ptHash(i + vec3(0.0, 0.0, 1.0)), ptHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(ptHash(i + vec3(0.0, 1.0, 1.0)), ptHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
`;
const PAINT_FRAG = `
float ptRust = 0.0, ptDecal = 0.0;
if (uFlip > 0.5) { // colour-shift paint: the colour depends on the angle you look at it from
  float ptF = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
  diffuseColor.rgb = mix(mix(uFlipA, uFlipB, smoothstep(0.05, 0.55, ptF)), uFlipC, smoothstep(0.5, 0.92, ptF));
}
if (dot(vRest, vRest) > 1e-6) {
  if (uStripe.w > 0.5) {
    float ax = abs(vRest.x), aw = fwidth(ax) + 1e-4;
    float st = smoothstep(uStripe.x - aw, uStripe.x + aw, ax) * (1.0 - smoothstep(uStripe.y - aw, uStripe.y + aw, ax));
    st *= smoothstep(uStripe.z - 0.03, uStripe.z + 0.03, vRest.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, uStripeCol, st);
  }
  if (uBand.w > 0.5) {
    float y = vRest.y, aw = fwidth(y) + 1e-4, lo = uBand.x;
    if (uDrip > 0.5) { // frosting running down the sides: a scalloped edge with drips of different lengths
      float dz = vRest.z / 0.3, hh = ptHash(vec3(floor(dz), 3.7, 1.3)), zm = (fract(dz) - 0.5) * 0.3;
      float r = 0.038 + 0.02 * hh, len = 0.02 + 0.2 * hh * hh, ext = 0.03 * smoothstep(0.15, 0.0, abs(zm));
      if (abs(zm) < r) ext = max(ext, len + sqrt(r * r - zm * zm));
      lo -= ext;
    }
    float bd = smoothstep(lo - aw, lo + aw, y) * (1.0 - smoothstep(uBand.y - aw, uBand.y + aw, y)) * step(uBand.z, abs(vRest.x));
    diffuseColor.rgb = mix(diffuseColor.rgb, uBandCol, bd);
  }
}
`;
const RUST_FRAG = `
if (uRust > 0.0 && dot(vRest, vRest) > 1e-6) {
  vec3 rp = vRest * uRustScale;
  float n = ptNoise(rp * 3.1) * 0.62 + ptNoise(rp * 9.0) * 0.38;
  ptRust = smoothstep(1.0 - uRust, 1.06 - uRust, n);
  diffuseColor.rgb = mix(diffuseColor.rgb, uRustCol * (0.65 + 0.6 * ptNoise(rp * 26.0)), ptRust);
}
`;
// sponsor stickers (mods.js lays them out): each is projected from the side, or from above, onto the body as it was
// built, so it crumples with the dents and flies off with its panel. Mipmaps are picked from the rest position's
// derivatives, taken outside the loop.
export const DEC_N = 10;
const DECAL_PARS = `
uniform sampler2D uDecTex;
uniform vec4 uDecA[${DEC_N}], uDecB[${DEC_N}], uDecC[${DEC_N}]; // A: centre, half size; B: atlas rect; C: mode, cut, alpha, repeats
uniform int uDecN;
`;
const DECAL_FRAG = `
if (uDecN > 0 && gl_FrontFacing && dot(vRest, vRest) > 1e-6) { // outside faces only: not mirrored on the inside of a panel
  vec3 rdx = dFdx(vRest), rdy = dFdy(vRest);
  for (int i = 0; i < ${DEC_N}; i++) {
    if (i >= uDecN) break;
    vec4 A = uDecA[i], B = uDecB[i], C = uDecC[i];
    vec2 p, gx, gy;
    if (C.x < 0.5) { // on a side, read from that side
      if (abs(vRest.x) < C.y) continue;
      float sd = vRest.x > 0.0 ? -1.0 : 1.0;
      p = vec2(sd * (vRest.z - A.x), vRest.y - A.y); gx = vec2(sd * rdx.z, rdx.y); gy = vec2(sd * rdy.z, rdy.y);
    } else if (C.x < 1.5) { // on top, read from behind the car
      if (vRest.y < C.y) continue;
      p = vec2(A.x - vRest.x, vRest.z - A.y); gx = vec2(-rdx.x, rdx.z); gy = vec2(-rdy.x, rdy.z);
    } else if (C.x < 2.5) { // on the back
      if (vRest.z > C.y) continue;
      p = vec2(A.x - vRest.x, vRest.y - A.y); gx = vec2(-rdx.x, rdx.y); gy = vec2(-rdy.x, rdy.y);
    } else { // on top, read from in front of the car (the bonnet)
      if (vRest.y < C.y) continue;
      p = vec2(vRest.x - A.x, A.y - vRest.z); gx = vec2(rdx.x, -rdx.z); gy = vec2(rdy.x, -rdy.z);
    }
    vec2 uv = p / A.zw * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) continue;
    vec2 k = 0.5 * B.zw / A.zw * vec2(C.w, 1.0);
    uv.x = fract(uv.x * C.w);
    vec4 c = textureGrad(uDecTex, B.xy + uv * B.zw, gx * k, gy * k);
    float a = c.a * C.z;
    diffuseColor.rgb = mix(diffuseColor.rgb, c.rgb, a);
    ptDecal = max(ptDecal, a);
  }
}
`;
// metal flake: tiny tilted mirrors under the clear coat that glint as the light moves;
// faded out once a flake gets smaller than a pixel so far-away cars don't shimmer
const FLAKE_FRAG = `
if (uFlake > 0.0 && ptDecal < 0.5 && dot(vRest, vRest) > 1e-6) {
  vec3 fc = floor(vRest * 150.0);
  vec3 fh = vec3(ptHash(fc), ptHash(fc + 17.31), ptHash(fc + 41.73)) - 0.5;
  float fpx = length(fwidth(vRest)) * 150.0, fon = step(0.55, ptHash(fc + 7.77));
  normal = normalize(normal + fh * uFlake * fon * (1.0 - smoothstep(0.35, 1.2, fpx)));
}
`;
// colours for paints that change with the viewing angle: face-on, side-on, grazing
const FLIP = { shift: [0x4c17c4, 0x0a9c97, 0xe2bf3a], pearl: [0xf6f3ec, 0xefdff0, 0xcfe9e3] };
function paintShader(mat, S, dec = null) {
  const st = S.stripes != null, band = S.band != null, rust = S.rust || 0, fl = S.finish === 'flake', flip = FLIP[S.finish];
  if (!st && !band && !rust && !fl && !flip && !dec) return mat;
  const by = S.bandY || [-0.08, 0.04];
  const u = {
    uStripeCol: { value: new THREE.Color(st ? S.stripes : 0) }, uStripe: { value: new THREE.Vector4(0.1, 0.28, S.H * 0.2, st ? 1 : 0) },
    uBandCol: { value: new THREE.Color(band ? S.band : 0) }, uBand: { value: new THREE.Vector4(by[0], by[1], S.W * 0.3, band ? 1 : 0) },
    uRustCol: { value: new THREE.Color(S.rustCol ?? 0x7a3f1d) }, uRust: { value: rust }, uRustScale: { value: S.rustScale || 1 },
    uFlake: { value: fl ? 0.7 : 0 }, uFlip: { value: flip ? 1 : 0 }, uDrip: { value: S.drip ? 1 : 0 },
    uFlipA: { value: new THREE.Color(flip ? flip[0] : 0) }, uFlipB: { value: new THREE.Color(flip ? flip[1] : 0) }, uFlipC: { value: new THREE.Color(flip ? flip[2] : 0) },
    ...(dec || {}), // shared by the car's paints, so mods.js can change the stickers in place
  };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'attribute vec3 aRest;\nvarying vec3 vRest;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRest = aRest;');
    sh.fragmentShader = PAINT_PARS + (dec ? DECAL_PARS : '') + sh.fragmentShader
      .replace('#include <color_fragment>', PAINT_FRAG + (dec ? DECAL_FRAG : '') + RUST_FRAG + '\n#include <color_fragment>')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(mix(roughnessFactor, 0.85, ptRust), 0.36, ptDecal);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor *= 1.0 - ptDecal;') // vinyl, even on chrome
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FLAKE_FRAG)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n  material.clearcoat *= 1.0 - ptRust;\n#endif');
  };
  mat.customProgramCacheKey = () => `paint-${st}-${band}-${rust > 0}-${fl}-${!!flip}-${!!dec}`;
  return mat;
}

// how each kind of paint catches the light
const FINISH = {
  gloss: { metalness: 0.45, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06 },
  pearl: { metalness: 0.25, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 },
  matte: { metalness: 0.08, roughness: 0.68, clearcoat: 0 },
  flake: { metalness: 0.72, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.03 },
  chrome: { metalness: 1, roughness: 0.24, clearcoat: 0, envMapIntensity: 1.5 },
  shift: { metalness: 0.6, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.04 },
};

// rounded lamp lens facing +z, centred on the origin
function lampGeo(w, h, d, round) {
  const s = new THREE.Shape();
  if (round) s.absarc(0, 0, w / 2, 0, TAU, false);
  else {
    const r = Math.min(w, h) * 0.32, x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  }
  const bs = Math.min(w, h) * 0.12;
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: d * 0.5, bevelSize: bs, bevelOffset: -bs, bevelSegments: 2, curveSegments: round ? 20 : 5 });
  g.translate(0, 0, -d / 2);
  return g;
}
const LAMPS = { round: [0.17, 0.17, true], quad: [0.13, 0.13, true], rect: [0.3, 0.13, false], slim: [0.36, 0.075, false], tall: [0.13, 0.25, false], square: [0.2, 0.14, false] };

// bumper that follows the plan outline round the corners and tapers into the body at its ends
function bumperGeo(S, F, sz) {
  const { hw, hl, pe } = F, ze = hl * 0.985, big = !!S.soft, fh = F.yTop(sz * ze) - F.yBot(sz * ze);
  const hb = Math.min(big ? 0.12 : 0.075, fh * 0.25), lift = Math.min(big ? 0.16 : 0.1, hb + 0.03), d = big ? 0.14 : Math.max(0.06, Math.min(0.085, hb * 1.2));
  const wz = sz > 0 ? S.wz[1] : -S.wz[0];
  const zSide = Math.min(ze - 0.02, Math.max(ze - 0.6, wz + F.archR + 0.07));
  const th0 = Math.asin(Math.min(1, Math.pow(zSide / hl, pe / 2))), span = Math.PI - 2 * th0;
  const outline = (th, o) => {
    const c = Math.cos(th), s = Math.sin(th);
    const z = Math.min(ze, hl * Math.pow(Math.abs(s), 2 / pe));
    const yc = F.yBot(z) + lift, x = Math.sign(c) * hw * Math.pow(Math.abs(c), 2 / pe) * (F.widthAt(z, yc) / Math.max(0.01, F.wPlan(z)));
    return o.set(x, yc, z);
  };
  const P = new THREE.Vector3(), Q = new THREE.Vector3(), R = new THREE.Vector3();
  const fn = (u, t, out) => {
    const th = sz > 0 ? th0 + span * u : Math.PI - th0 - span * u;
    outline(th, P); outline(th + 0.004, Q); outline(th - 0.004, R);
    const tx = Q.x - R.x, tz = Q.z - R.z, tl = Math.hypot(tx, tz) || 1, nx = tz / tl, nz = -tx / tl;
    const taper = smoothstep(Math.min(u, 1 - u) / 0.14);
    const c = Math.cos(t), s = Math.sin(t), cx = Math.sign(c) * Math.sqrt(Math.abs(c)), cy = Math.sign(s) * Math.sqrt(Math.abs(s));
    const a = -0.012 + d * taper * (1 + cx) / 2, y = P.y + hb * (0.55 + 0.45 * taper) * cy;
    return out.set(P.x + nx * a, y, sz * (P.z + nz * a));
  };
  const g = surface(fn, 0, 1, 30, 0, TAU, 14, true);
  g.computeVertexNormals();
  const front = outline(HP, new THREE.Vector3());
  return { geo: g, plate: new THREE.Vector3(0, front.y, sz * (ze + d - 0.006)), top: front.y + hb, plateOK: hb > 0.065 };
}
const smoothstep = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

// nitro flame: two glowing cones pointing back out of the exhaust, fading out towards the tip
const FLAME_MATS = [], FLAME_COL = [0x2f4dff, 0xbfe0ff];
let flameHdr = 1;
// brighter than white when the bloom pass is on, so the flame glows
export function setFlameHdr(k) { flameHdr = k; FLAME_MATS.forEach((m, i) => m.color.set(FLAME_COL[i]).multiplyScalar(k)); }
function flameMesh() {
  if (!FLAME_MATS.length) { for (const c of FLAME_COL) FLAME_MATS.push(new THREE.MeshBasicMaterial({ color: c, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false })); setFlameHdr(flameHdr); }
  const g = new THREE.Group();
  [[0.12, 1.25, 0], [0.065, 0.7, 1]].forEach(([r, len, m]) => {
    const geo = new THREE.ConeGeometry(r, len, 14, 5, true).rotateX(-HP).translate(0, 0, -len / 2);
    const p = geo.attributes.position, col = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) { const t = clamp(-p.getZ(i) / len, 0, 1); col.set([1, 1, 1, (1 - t) ** 1.5], i * 4); }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const fm = new THREE.Mesh(geo, FLAME_MATS[m]); fm.renderOrder = 7; fm.frustumCulled = false;
    g.add(fm);
  });
  g.visible = false;
  return g;
}

class Helix extends THREE.Curve {
  constructor(r, h, turns) { super(); this.r = r; this.h = h; this.n = turns; }
  getPoint(t, out = new THREE.Vector3()) { const a = t * this.n * TAU; return out.set(Math.cos(a) * this.r, t * this.h, Math.sin(a) * this.r); }
}
// a coil-over shock standing on y = 0, len tall: body, shaft, spring and the two mounting eyes
function coiloverGeo(len, spring) {
  const parts = [
    tint(new THREE.CylinderGeometry(0.048, 0.048, len * 0.55, 10).translate(0, len * 0.3, 0), 0xc9ced6),
    tint(new THREE.CylinderGeometry(0.022, 0.022, len * 0.5, 8).translate(0, len * 0.72, 0), 0xf2f4f7),
    tint(new THREE.TubeGeometry(new Helix(0.078, len * 0.66, 6), 84, 0.015, 5, false).translate(0, len * 0.16, 0), spring),
  ];
  for (const y of [0.02, len - 0.02]) parts.push(tint(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 8).rotateZ(HP).translate(0, y, 0), 0x2b2c31));
  return merge(parts);
}

function wheelGeos(S) {
  const big = !!S.soft, r = S.r, w = r * (big ? 0.8 : 0.62), ri = r * (big ? 0.56 : 0.66);
  const prof = [[ri, -w * 0.46], [r * 0.9, -w / 2], [r * 0.975, -w * 0.43], [r, -w * 0.3], [r, w * 0.3], [r * 0.975, w * 0.43], [r * 0.9, w / 2], [ri, w * 0.46]].map(([x, y]) => new THREE.Vector2(x, y));
  const parts = [new THREE.LatheGeometry(prof, 30).rotateZ(-HP)];
  if (big) for (let i = 0; i < 22; i++) parts.push(new THREE.BoxGeometry(w * 0.9, r * 0.1, r * 0.22).translate(0, r + 0.02, 0).rotateX(i / 22 * TAU));
  const tire = merge(parts);
  const rim = [];
  rim.push(tint(new THREE.CylinderGeometry(ri * 0.97, ri * 0.97, w * 0.5, 26).rotateZ(HP), 0x3a3a3a));
  rim.push(tint(new THREE.CylinderGeometry(ri * 0.82, ri * 0.82, 0.02, 26).rotateZ(HP).translate(w * 0.26, 0, 0), 0x2a2a2a));
  for (let i = 0; i < 5; i++) rim.push(tint(new THREE.BoxGeometry(0.04, ri * 1.62, ri * 0.24).translate(w * 0.28, 0, 0).rotateX(i / 5 * TAU), 0xffffff));
  rim.push(tint(new THREE.CylinderGeometry(ri * 0.26, ri * 0.3, w * 0.16, 14).rotateZ(HP).translate(w * 0.3, 0, 0), 0xdddddd));
  return { tire, rim: merge(rim), w };
}

// a dented, rusty wreck for the landing field: the same body shapes as the cars, merged into one static mesh.
// Fits a 1.8 x 1.3 x 4.0 box centred on the origin (the prop's collider).
export function junkCarGeo(seed = 5) {
  const S = { L: 4.0, W: 1.8, H: 0.62, clear: 0.22, r: 0.32, tw: 0.76, wz: [-1.3, 1.3], cab: [-1.15, 0.55, 0.46, 0.42, 0.55, 0.14], nose: 0.13, tail: 0.08 };
  const F = shapeFns(S), ze = F.hl * 0.985, r = rng(seed);
  const body = join([surface(F.body, -ze, ze, 30, 0, TAU, 26, true), cap(F.body, ze, 26, true), cap(F.body, -ze, 26, false)]);
  const cabin = surface(F.cabin, F.z0, F.z1, 14, 0, TAU, 22, true);
  // dents: push the shell in around a few points
  const dents = [[0.7, 0.25, 1.9, 0.5, 0.2], [-0.2, 0.75, -0.3, 0.55, 0.14], [-0.9, 0.0, 0.6, 0.6, 0.16], [0.4, 0.3, -1.8, 0.45, 0.15]];
  const dent = g => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      for (const [dx, dy, dz, rad, depth] of dents) {
        const d = Math.hypot(x - dx, y - dy, z - dz);
        if (d < rad) { const k = depth * (1 - d / rad) ** 2 * (0.7 + 0.6 * r()); x -= Math.sign(dx || x) * k * 0.6; y -= k * (dy > 0.5 ? 1 : 0.4); z -= Math.sign(dz) * k * 0.5; }
      }
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  };
  const parts = [];
  // paint on the body, dark empty windows with a painted roof
  parts.push(tint(dent(body).toNonIndexed(), 0xffffff));
  const cab = dent(cabin).toNonIndexed(), cp = cab.attributes.position, cc = new Float32Array(cp.count * 3);
  for (let i = 0; i < cp.count; i++) { const roof = cp.getY(i) > F.hh + F.ch * 0.82; const v = roof ? 1 : 0.13; cc[i * 3] = cc[i * 3 + 1] = cc[i * 3 + 2] = v; }
  cab.setAttribute('color', new THREE.BufferAttribute(cc, 3)); parts.push(cab);
  // bumpers and wheels (one tyre flat)
  for (const sz of [1, -1]) parts.push(tint(new THREE.BoxGeometry(S.W * 0.62, 0.14, 0.12).translate(0, F.yBot(sz * ze) + 0.16, sz * (ze + 0.02)), 0x3b3d42));
  let wi = 0;
  for (const wz of S.wz) for (const sx of [1, -1]) {
    const flat = wi++ === 1, rr = S.r * (flat ? 0.86 : 1);
    parts.push(tint(new THREE.CylinderGeometry(rr, rr, 0.24, 16).rotateZ(HP).translate(sx * S.tw, F.yW - (S.r - rr), wz), 0x1b1b1e));
    parts.push(tint(new THREE.CylinderGeometry(rr * 0.55, rr * 0.55, 0.25, 12).rotateZ(HP).translate(sx * S.tw, F.yW - (S.r - rr), wz), 0x6b6258));
  }
  const g = merge(parts);
  // shift so the wheels touch the bottom of the box
  g.computeBoundingBox();
  g.translate(0, -0.65 - g.boundingBox.min.y, 0);
  g.setAttribute('aRest', new THREE.BufferAttribute(g.attributes.position.array.slice(), 3));
  return g;
}
export { paintShader };

let sharedTex = null;
const flipName = (n, back) => (n === 1 ? '' : n === 2 ? 'DOUBLE ' : n === 3 ? 'TRIPLE ' : `${n}× `) + (back ? 'BACKFLIP' : 'FRONTFLIP');
const rollName = n => (n === 1 ? '' : n === 2 ? 'DOUBLE ' : `${n}× `) + 'BARREL ROLL';

export class Car {
  constructor(spec, scene) {
    this.S = spec; this.scene = scene; this.F = shapeFns(spec);
    this.group = new THREE.Group(); this.root = new THREE.Group(); this.group.add(this.root);
    this.deform = []; this.parts = []; this.wheels = []; this.debris = []; this.ragdoll = []; this.events = []; this.mats = []; this.geos = [];
    const soft = !!spec.soft, om = TAU * (soft ? 1.25 : 1.75), k = spec.mass / 4 * om * om, sag = GRAVITY / (om * om), ls = soft ? 0.5 : 0.22, travel = soft ? 0.4 : 0.16;
    this.su = { k, c: 2 * 0.42 * Math.sqrt(k * spec.mass / 4), sag, ls, L0: ls + sag, lmin: ls - travel };
    this.rideH = this.F.hh + spec.clear; // body centre above the ground when parked
    this.dec = { // sponsor stickers, shared by the paints (mods.js fills them in)
      uDecTex: { value: null }, uDecN: { value: 0 },
      uDecA: { value: Array.from({ length: DEC_N }, () => new THREE.Vector4()) },
      uDecB: { value: Array.from({ length: DEC_N }, () => new THREE.Vector4()) },
      uDecC: { value: Array.from({ length: DEC_N }, () => new THREE.Vector4()) },
    };
    this.flameK = 1; this.wingK = 0; this.mods = null; // visible upgrades (mods.js)
    this.build();
    this.mode = 'idle'; this.rb = null; this.damage = 0; this.glassBroken = false; this.ejected = false;
    this.s = 0; this.v = 0; this.fuel = 0; this.touched = false; this.launched = false; this.air = false; this.airTime = 0; this.lastHit = 9;
    this.pitchAcc = 0; this.rollAcc = 0; this.flipsThisAir = 0; this.rollsThisAir = 0; this.sinceLaunch = 0; this.flipCount = { back: 0, front: 0, roll: 0 };
    this.speed = 0; this.maxZ = 0; this.landZ = null; this.pv = { x: 0, y: 0, z: 0 }; this.grounded = 0; this.scrape = 0;
    this.ray = null; this.cleanT = -1; this.log = null; // log: set by the replay recorder
    this.grip = 1; // how well the tyres hold the ground (the arena sets it)
    this.rocketT = 0; this.rocketFlame = null; this.boost = null; this.boostKey = ''; this.wob = { t: 9, k: 0 }; // boosts (boosts.js)
  }

  mat(m) { this.mats.push(m); return litBySearchlight(m); } // the helicopter's searchlight lights the car after dark
  addDeform(geo, colors = true) {
    if (colors && !geo.attributes.color) geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3));
    geo.computeVertexNormals();
    geo.userData.rest = geo.attributes.position.array.slice();
    geo.setAttribute('aRest', new THREE.BufferAttribute(geo.userData.rest.slice(), 3));
    this.deform.push(geo); this.geos.push(geo);
    return geo;
  }
  part(name, obj, o) { const p = { name, obj, off: false, hp: 20, mass: 15, kind: 'mesh', ...o }; this.parts.push(p); return p; }

  build() {
    const S = this.S, F = this.F, root = this.root;
    if (!sharedTex) sharedTex = { head: TX.dummyHead() };
    const pm = { color: S.paint, vertexColors: true, ...(FINISH[S.finish] || FINISH.gloss) };
    const paint = this.mat(paintShader(new THREE.MeshPhysicalMaterial(pm), S, this.dec));
    const paintDS = this.mat(paintShader(new THREE.MeshPhysicalMaterial({ ...pm, side: THREE.DoubleSide }), S, this.dec));
    const roofMat = S.roof ? this.mat(paintShader(new THREE.MeshPhysicalMaterial({ color: S.roof, metalness: 0.2, roughness: 0.35, clearcoat: 1, vertexColors: true, side: THREE.DoubleSide }), { W: S.W, H: S.H }, this.dec)) : paintDS;
    const trim = this.mat(new THREE.MeshStandardMaterial({ color: S.trim, metalness: 0.6, roughness: 0.35 }));
    const dark = this.mat(new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.75, vertexColors: true, side: THREE.DoubleSide }));
    const glass = this.mat(new THREE.MeshPhysicalMaterial({ color: 0x0b1218, metalness: 0.1, roughness: 0.03, transparent: true, opacity: 0.74, envMapIntensity: 2.6, clearcoat: 1, clearcoatRoughness: 0.02 }));
    const head = this.mat(new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xfff0c8, emissiveIntensity: 1.4, roughness: 0.2 }));
    const tail = this.mat(new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 1.1, roughness: 0.3 }));
    const rubber = this.rubber = this.mat(new THREE.MeshStandardMaterial({ color: 0x1c1c1f, roughness: 0.9 }));
    const rimMat = this.mat(new THREE.MeshStandardMaterial({ color: S.rim, metalness: 0.85, roughness: 0.28, vertexColors: true }));
    this.dummyMat = this.mat(new THREE.MeshStandardMaterial({ color: 0xf3c623, roughness: 0.55 }));
    this.headMat = this.mat(new THREE.MeshStandardMaterial({ map: sharedTex.head, roughness: 0.5 }));
    this.paint = paint; this.dark = dark; this.trim = trim;
    const mesh = (geo, m, parent = root, shadow = true) => {
      if (m.vertexColors && !geo.attributes.color) geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3));
      const o = new THREE.Mesh(geo, m); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); if (!this.geos.includes(geo)) this.geos.push(geo); return o; };
    const { hl, hw, hh, z0, z1, rs, fs } = F;
    const ze = hl * 0.985;

    // body shell with flat ends
    const bodyGeo = this.addDeform(join([surface(F.body, -ze, ze, 46, 0, TAU, 40, true), cap(F.body, ze, 40, true), cap(F.body, -ze, 40, false)]));
    this.bodyGeo = bodyGeo;
    mesh(bodyGeo, paint);

    // glass cabin with a painted roof, pillars and belt line on top
    this.glass = mesh(this.addDeform(surface(F.cabin, z0, z1, 26, 0, TAU, 32, true), false), glass, root, false);
    const frame = [];
    const side = (zA, zB, tA, tB) => { frame.push(surface(F.cabin, zA, zB, 6, tA, tB, 4, false, 0.012)); frame.push(surface(F.cabin, zA, zB, 6, Math.PI - tB, Math.PI - tA, 4, false, 0.012)); };
    side(z1 - fs - 0.02, z1, 0.42, 0.8);          // A pillars
    side(z0, z0 + rs + 0.03, 0.42, 0.8);          // C pillars
    side(z0, z1, -1.47, -1.02);                   // belt line under the windows
    const sideLen = (z1 - fs) - (z0 + rs), nb = Math.max(1, Math.round(sideLen / 1.25) - 1);
    for (let i = 1; i <= nb; i++) { const zb = z0 + rs + sideLen * i / (nb + 1); side(zb - 0.055, zb + 0.055, -1.3, 0.72); }
    if (S.quarter) side(z0, z0 + S.quarter, -1.3, 0.72); // solid rear quarter panels (van)
    if (S.hatch) frame.push(surface(F.cabin, z0, z0 + rs + 0.03, 6, 0, TAU, 32, true, 0.012)); // a box truck has a solid back
    mesh(this.addDeform(join(frame)), paintDS);
    const roofGeo = this.addDeform(surface(F.cabin, z0 + rs * 0.82, z1 - fs * 0.82, 10, 0.6, Math.PI - 0.6, 8, false, 0.014, 0.012));
    const roof = mesh(roofGeo, roofMat);
    this.part('roof', roof, { hp: 30, mass: 18, recenter: true, kind: 'patch' });
    if (S.rack) this.buildRack(roof, mesh, dark);
    mesh(this.addDeform(surface(F.body, z0, z1 + 0.02, 10, 0.75, Math.PI - 0.75, 8, false, 0.006)), dark); // dark interior floor

    // panels that can fly off
    const panel = (name, zA, zB, tA, tB, hp, mass, holeFn) => {
      if (zB - zA < 0.3) return null;
      const g = this.addDeform(surface(F.body, zA, zB, 12, tA, tB, 10, false, 0.011, 0.01));
      const m = mesh(g, paintDS);
      return this.part(name, m, { hp, mass, recenter: true, kind: 'patch', hole: holeFn });
    };
    const hood = panel('hood', z1 + 0.05, hl * 0.95, HP - 0.8, HP + 0.8, 18, 16, () => this.hole((x, y, z) => z > z1 + 0.05 && z < hl * 0.95 && y > F.yTop(z) - 0.12 && Math.abs(x) < F.wPlan(z) * 0.72));
    if (!S.bed) panel('trunk', -hl * 0.95, z0 - 0.05, HP - 0.8, HP + 0.8, 18, 12, () => this.hole((x, y, z) => z < z0 - 0.05 && z > -hl * 0.95 && y > F.yTop(z) - 0.12 && Math.abs(x) < F.wPlan(z) * 0.72));
    const dA = Math.max(S.wz[0] + F.archR + 0.06, z0 - 0.15), dB = Math.min(S.wz[1] - F.archR - 0.06, z1 + 0.3);
    for (const sx of [1, -1]) {
      const tA = sx > 0 ? -0.62 : Math.PI - 0.58, tB = sx > 0 ? 0.58 : Math.PI + 0.62;
      panel(sx > 0 ? 'doorL' : 'doorR', dA, dB, tA, tB, 22, 22, () => this.hole((x, y, z) => z > dA && z < dB && x * sx > F.wPlan(z) * 0.55 && y < F.yTop(z) - 0.06 && y > F.yBot(z) + 0.05));
    }
    if (S.scoop && hood) {
      const g = new THREE.BoxGeometry(0.56, 0.13, 0.72, 1, 1, 1), pp = g.attributes.position;
      for (let i = 0; i < pp.count; i++) if (pp.getY(i) > 0 && pp.getZ(i) < 0) pp.setY(i, -0.03); // slopes down towards the windscreen
      g.computeVertexNormals();
      const zc = (z1 + hl * 0.95) / 2, sc = mesh(g, paint, hood.obj); sc.position.set(0, F.yTop(zc) + 0.05, zc);
      this.scoop = sc; // a supercharger takes its place (mods.js)
      const intake = mesh(lampGeo(0.46, 0.08, 0.02, false), dark, sc, false); intake.position.set(0, 0.012, 0.36);
    }

    // pickup and monster truck bed
    if (S.bed) {
      mesh(this.addDeform(surface(F.body, -hl * 0.96, z0 - 0.04, 10, HP - 0.95, HP + 0.95, 8, false, 0.006)), dark);
      for (const sx of [1, -1]) { const r = mesh(new THREE.BoxGeometry(0.07, 0.26, z0 + hl * 0.96 - 0.05), paint); r.position.set(sx * (hw - 0.07), hh + 0.1, (z0 - hl * 0.96) / 2); }
      const tg = mesh(new THREE.BoxGeometry(S.W - 0.12, 0.3, 0.07), paint);
      tg.position.set(0, hh + 0.09, -hl * 0.955);
      { const a = tg.geometry.attributes.position.array.slice(); for (let i = 0; i < a.length; i += 3) { a[i + 1] += hh + 0.09; a[i + 2] -= hl * 0.955; } tg.geometry.setAttribute('aRest', new THREE.BufferAttribute(a, 3)); } // stickers
      this.part('tailgate', tg, { hp: 16, mass: 14, half: [hw - 0.06, 0.15, 0.05] });
    }

    // bumpers, grille and lights
    for (const sz of [1, -1]) {
      const bg = bumperGeo(S, F, sz);
      bg.geo.computeBoundingBox();
      const bb = bg.geo.boundingBox, bc = bb.getCenter(new THREE.Vector3()), bs = bb.getSize(new THREE.Vector3());
      bg.geo.translate(-bc.x, -bc.y, -bc.z);
      const bm = mesh(bg.geo, trim);
      bm.position.copy(bc);
      const plate = mesh(new THREE.BoxGeometry(0.42, 0.12, 0.012), this.plateMat || (this.plateMat = this.mat(new THREE.MeshStandardMaterial({ map: sharedTex.plate || (sharedTex.plate = TX.plate()), roughness: 0.5 }))), bm, false);
      plate.position.copy(bg.plate).sub(bc);
      this.part(sz > 0 ? 'bumperF' : 'bumperR', bm, { hp: 14, mass: 12, half: [bs.x / 2, Math.max(0.06, bs.y / 2), Math.max(0.06, bs.z / 2)] });
      if (!bg.plateOK) plate.visible = false;
      const zf = sz * ze, style = sz > 0 ? (S.lamp || 'rect') : (S.tailLamp || 'square');
      let [lw, lh, round] = LAMPS[style];
      const room = F.yTop(zf) - bg.top, mat = sz > 0 ? head : tail;
      const fit = Math.min(lh, room - 0.045), k = fit / lh;
      const lamp = () => {
        const g = new THREE.Group();
        const lens = new THREE.Mesh(lampGeo(lw * (round ? k : 1), lh * k, 0.028, round), mat); lens.position.z = 0.012; g.add(lens);
        const bz = new THREE.Mesh(lampGeo(lw * (round ? k : 1) + 0.03, lh * k + 0.03, 0.016, round), trim); g.add(bz);
        return g;
      };
      if (fit >= 0.06) { // on the end face, just under the bonnet line
        const ly = F.yTop(zf) - 0.03 - lh * k / 2, wF = F.widthAt(zf, ly), n = style === 'quad' ? 2 : 1, step = lw * (round ? k : 1) + 0.035;
        let inner = wF;
        for (const sx of [1, -1]) {
          const grp = new THREE.Group(); root.add(grp);
          for (let i = 0; i < n; i++) { const L = lamp(); L.position.x = -sx * i * step; grp.add(L); }
          const x0 = sx * (wF - step / 2 - 0.05);
          grp.position.set(x0, ly, sz * (ze + 0.003));
          if (sz < 0) grp.rotation.y = Math.PI;
          inner = Math.abs(x0) - (n - 0.5) * step;
          this.part(`light${sz > 0 ? 'F' : 'R'}${sx}`, grp, { hp: 5, kind: 'light' });
        }
        if (sz < 0) this.rearFace = { y0: bg.top + 0.02, y1: F.yTop(zf) - 0.035, x: inner - 0.05, z: zf }; // room for a sticker between the lamps
        if (sz > 0) { // grille between the headlights
          const gw = Math.max(0.2, 2 * (inner - 0.05)), gh = Math.min(0.16, room - 0.05);
          const gr = new THREE.Group(); root.add(gr);
          gr.add(new THREE.Mesh(lampGeo(gw, gh, 0.026, false), dark));
          for (let i = 0; i < 3; i++) { const bar = new THREE.Mesh(new THREE.BoxGeometry(gw * 0.9, 0.012, 0.012), trim); bar.position.set(0, (i - 1) * gh * 0.27, 0.02); gr.add(bar); }
          gr.position.set(0, Math.min(ly, bg.top + 0.02 + gh / 2), ze + 0.004);
          this.part('grille', gr, { hp: 9, mass: 4, half: [gw / 2, gh / 2, 0.03] });
        }
      } else { // low nose or tail: slim lamps lie on the sloping top surface
        lw = 0.34; lh = 0.075; round = false;
        const zl = sz * (ze - 0.17);
        if (sz < 0) this.rearFace = { y0: bg.top + 0.02, y1: F.yTop(zf) - 0.03, x: F.wPlan(zf) * 0.62, z: zf };
        for (const sx of [1, -1]) {
          const P = new THREE.Vector3(), N = new THREE.Vector3();
          surfPoint(F, zl, sx * F.wPlan(zl) * 0.6, P, N);
          const grp = new THREE.Group(); root.add(grp);
          const L = new THREE.Mesh(lampGeo(lw, lh, 0.024, false), mat); grp.add(L);
          const bz = new THREE.Mesh(lampGeo(lw + 0.026, lh + 0.026, 0.012, false), trim); bz.position.z = -0.006; grp.add(bz);
          grp.position.copy(P).addScaledVector(N, 0.004);
          grp.quaternion.setFromUnitVectors(_e.set(0, 0, 1), N);
          grp.rotateZ(sz * sx * 0.12);
          this.part(`light${sz > 0 ? 'F' : 'R'}${sx}`, grp, { hp: 5, kind: 'light' });
        }
        if (sz > 0) { // a dark intake in the nose instead of a grille
          const gw = S.W * 0.42, gr = new THREE.Group(); root.add(gr);
          gr.add(new THREE.Mesh(lampGeo(gw, 0.05, 0.02, false), dark));
          gr.position.set(0, bg.top + 0.03, ze + 0.002);
          this.part('grille', gr, { hp: 9, mass: 4, half: [gw / 2, 0.03, 0.03] });
        }
      }
    }
    this.exhaust = new THREE.Vector3(-hw * 0.5, F.yBot(-ze) + 0.06, -ze - 0.08);
    { const ex = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 10).rotateX(HP), trim); ex.position.copy(this.exhaust).z += 0.08; }
    this.flame = flameMesh(); this.flame.position.copy(this.exhaust).z -= 0.02; root.add(this.flame);

    // mirrors
    for (const sx of [1, -1]) {
      const g = new THREE.Group(); root.add(g);
      const zm = z1 - fs * 0.75, ym = F.yTop(zm) + 0.12;
      mesh(new THREE.BoxGeometry(0.1, 0.03, 0.05), trim, g).position.set(-sx * 0.05, -0.02, 0.01);
      const hs = mesh(new THREE.SphereGeometry(1, 14, 10), paint, g); hs.scale.set(0.1, 0.06, 0.045); hs.position.set(sx * 0.04, 0.02, 0);
      const mg = mesh(new THREE.CircleGeometry(1, 16), glass, g, false); mg.scale.set(0.085, 0.048, 1); mg.rotation.y = Math.PI; mg.position.set(sx * 0.04, 0.02, -0.042);
      g.position.set(sx * (F.wPlan(zm) * 0.86 + 0.1), ym, zm);
      this.part(`mirror${sx}`, g, { hp: 6, mass: 2, half: [0.04, 0.07, 0.09] });
    }
    if (S.spoiler) {
      const g = new THREE.Group(); root.add(g);
      const zs = -hl * 0.86, ys = F.yTop(zs);
      mesh(new THREE.BoxGeometry(S.W * 0.88, 0.04, 0.34), paint, g).position.set(0, 0.26, 0);
      for (const sx of [1, -1]) { mesh(new THREE.BoxGeometry(0.04, 0.24, 0.12), dark, g).position.set(sx * S.W * 0.3, 0.12, 0); mesh(new THREE.BoxGeometry(0.03, 0.12, 0.38), paint, g).position.set(sx * S.W * 0.44, 0.24, 0); }
      g.position.set(0, ys, zs);
      this.part('spoiler', g, { hp: 10, mass: 6, half: [S.W * 0.44, 0.15, 0.18] });
    }
    if (S.lightbar) {
      const lb = mesh(new THREE.BoxGeometry(S.W * 0.62, 0.09, 0.16), dark, roof);
      lb.position.set(0, hh + F.ch + 0.05, (z0 + rs + z1 - fs) / 2 + 0.15);
      for (let i = 0; i < 4; i++) mesh(new THREE.BoxGeometry(0.16, 0.07, 0.04), head, lb, false).position.set((i - 1.5) * 0.25, 0, 0.08);
    }

    if (S.cone) this.buildCone(mesh);
    if (S.hatch) this.buildHatch(mesh, trim, head);

    // inside: seats, dashboard, steering wheel and the crash-test dummy
    const zSeat = Math.min(z1 - fs - 0.38, (z0 + z1) / 2 + 0.25), xSeat = F.wPlan(zSeat) * 0.36, ySeat = F.yTop(zSeat) - 0.16;
    const seatGeo = new THREE.CapsuleGeometry(0.17, 0.3, 4, 10); seatGeo.scale(1, 1, 0.36);
    // seat backs stay under the glass: low sports cars get shorter ones
    const zt = zSeat - 0.32, yMax = F.yTop(zt) - 0.06 + F.cabH(zt) - 0.08, kS = clamp((yMax - ySeat + 0.02) / 0.64, 0.45, 1);
    for (const sx of [1, -1]) {
      const s = mesh(seatGeo, dark, root, false); s.position.set(sx * xSeat, ySeat - 0.02 + 0.32 * kS, zSeat - 0.27); s.rotation.x = -0.15; s.scale.y = kS;
      const c = mesh(new THREE.BoxGeometry(0.36, 0.1, 0.4), dark, root, false); c.position.set(sx * xSeat, ySeat + 0.02, zSeat - 0.05);
    }
    { const zd = z1 - fs * 0.55 - 0.05, d = mesh(new THREE.BoxGeometry(F.wPlan(zd) * 1.22, 0.12, 0.26), dark, root, false); d.position.set(0, F.yTop(zd) + 0.03, zd); }
    const steer = mesh(new THREE.TorusGeometry(0.15, 0.022, 6, 16), dark, root, false); steer.position.set(xSeat, ySeat + 0.4, zSeat + 0.36); steer.rotation.x = -0.5;
    const dm = new THREE.Group(); root.add(dm); this.seated = dm;
    const torso = mesh(new THREE.CapsuleGeometry(0.15, 0.24, 4, 10), this.dummyMat, dm, false); torso.position.set(0, 0.28, -0.08); torso.rotation.x = -0.12;
    const hd = mesh(new THREE.SphereGeometry(0.115, 18, 12), this.headMat, dm, false); hd.position.set(0, 0.62, -0.05); hd.rotation.y = -HP;
    for (const sx of [1, -1]) { const arm = mesh(new THREE.CapsuleGeometry(0.045, 0.32, 4, 8), this.dummyMat, dm, false); arm.position.set(sx * 0.17, 0.4, 0.14); arm.rotation.x = 1.15; arm.rotation.z = -sx * 0.15; }
    const sc = Math.min(1, (F.ch + 0.1) / 0.78);
    dm.scale.setScalar(sc); dm.position.set(xSeat, ySeat, zSeat);
    this.seat = { x: xSeat, y: ySeat, z: zSeat, sc }; // the passenger seat is at -x

    // wheels
    const wg = wheelGeos(S); this.geos.push(wg.tire, wg.rim);
    this.tireW = wg.w;
    S.wz.forEach((wz, iz) => {
      for (const sx of [1, -1]) {
        const pivot = new THREE.Group(), spinner = new THREE.Group(); pivot.add(spinner); this.group.add(pivot);
        const t = new THREE.Mesh(wg.tire, rubber), r = new THREE.Mesh(wg.rim, rimMat);
        t.castShadow = r.castShadow = true; t.receiveShadow = true;
        spinner.add(t, r); if (sx < 0) spinner.scale.x = -1;
        const w = { x: sx * S.tw, z: wz, ya: F.yW + this.su.ls, l: this.su.ls, spin: 0, ang: 0, pivot, spinner, off: false, contact: false, col: null, front: iz === 1, cp: new THREE.Vector3(), cn: new THREE.Vector3(0, 1, 0), slip: 0, load: 0 };
        pivot.position.set(w.x, w.ya - w.l, w.z);
        this.wheels.push(w);
        w.part = this.part(`wheel${this.wheels.length}`, pivot, { hp: 26, mass: S.soft ? 90 : 22, kind: 'wheel', wheel: w });
      }
    });
    if (S.gear) this.buildGear(mesh);
  }

  // the ice cream truck's giant cone on a stalk on the roof: a waffle cone, two scoops, sprinkles and a cherry.
  // It is its own part, so it can come off in a tumble; its origin sits on the roof, where the hits land
  buildCone(mesh) {
    const F = this.F, zc = F.z0 + 0.95, yr = F.yTop(zc) - 0.06 + F.cabH(zc), r = rng(31), P = [];
    P.push(tint(new THREE.CylinderGeometry(0.12, 0.2, 0.22, 12).translate(0, 0.11, 0), 0x3a3d44)); // the stalk
    const HS = 5, cg = new THREE.CylinderGeometry(0.46, 0.07, 1.0, 16, HS, true).translate(0, 0.72, 0).toNonIndexed();
    const ca = new THREE.Color(0xe6a95e), cb = new THREE.Color(0xc78640), cc = new Float32Array(cg.attributes.position.count * 3);
    for (let f = 0; f < cg.attributes.position.count / 3; f++) { // waffle: a checker of two browns round the cone
      const q = f >> 1, c = ((Math.floor(q / HS) + q % HS) & 1) ? ca : cb;
      for (let k = 0; k < 3; k++) cc.set([c.r, c.g, c.b], (f * 3 + k) * 3);
    }
    cg.setAttribute('color', new THREE.BufferAttribute(cc, 3)); P.push(cg);
    P.push(tint(new THREE.TorusGeometry(0.45, 0.055, 8, 24).rotateX(HP).translate(0, 1.22, 0), 0xd99a4e)); // the rim
    const PINK = 0xff8db6, MINT = 0x9fe8cf;
    P.push(tint(new THREE.SphereGeometry(0.5, 20, 14).scale(1, 0.8, 1).translate(0, 1.5, 0), PINK));
    P.push(tint(new THREE.TorusGeometry(0.46, 0.09, 8, 24).rotateX(HP).translate(0, 1.28, 0), PINK)); // where it bulges over the rim
    for (let i = 0; i < 7; i++) { // drips running down over the rim
      const a = i / 7 * TAU + 0.3, len = 0.08 + r() * 0.17;
      P.push(tint(new THREE.CapsuleGeometry(0.055, len, 3, 8).translate(Math.cos(a) * 0.475, 1.24 - len / 2, Math.sin(a) * 0.475), PINK));
    }
    P.push(tint(new THREE.SphereGeometry(0.42, 20, 14).scale(1, 0.85, 1).translate(0.03, 2.0, 0), MINT));
    P.push(tint(new THREE.TorusGeometry(0.385, 0.075, 8, 22).rotateX(HP).translate(0.03, 1.79, 0), MINT));
    const SPR = [0xff4f8b, 0x3fc9ff, 0xffd23f, 0xffffff, 0xb36bff, 0x4fd88f];
    for (let i = 0; i < 28; i++) { // sprinkles over the top of the mint scoop
      const u = r() * TAU, th = Math.acos(1 - r() * 0.75), nx = Math.sin(th) * Math.cos(u), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(u);
      const g = new THREE.BoxGeometry(0.08, 0.026, 0.026); g.rotateZ(r() * Math.PI); g.rotateY(r() * TAU);
      P.push(tint(g.translate(0.03 + nx * 0.42, 2.0 + ny * 0.36, nz * 0.42), SPR[i % SPR.length]));
    }
    P.push(tint(new THREE.SphereGeometry(0.12, 14, 10).translate(0.03, 2.44, 0), 0xe0142f)); // the cherry
    P.push(tint(new THREE.CylinderGeometry(0.013, 0.013, 0.2, 5).rotateZ(-0.55).translate(0.09, 2.6, 0), 0x5a2a12));
    const grp = new THREE.Group(), sc = 0.72;
    mesh(merge(P), this.mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 })), grp);
    grp.scale.setScalar(sc); grp.position.set(0, yr - 0.02, zc); this.root.add(grp);
    this.part('cone', grp, { hp: 7, mass: 12, half: [0.36, 0.95, 0.36], co: [0, 1.0, 0], reach: 1.9 }); // tall and top-heavy: any knock on the roof rocks it
  }

  // the serving hatch on the ice cream truck's kerb side (-x): a lit opening with tubs of ice cream, a counter
  // and a striped awning that can be torn off
  buildHatch(mesh, trim, head) {
    const F = this.F, za = -1.2, zb = -0.16, zm = (za + zb) / 2, w = zb - za;
    const yb = F.yTop(zm) - 0.06, y0 = yb + 0.17, y1 = yb + 0.6, h = y1 - y0;
    const g = new THREE.Group(); this.root.add(g);
    g.position.set(-(F.wPlan(zm) * 0.8 + 0.016), (y0 + y1) / 2, zm); g.rotation.y = -HP; // local x runs forward, local z points out
    mesh(lampGeo(w + 0.08, h + 0.08, 0.03, false), trim, g, false);
    const inside = this.mat(new THREE.MeshStandardMaterial({ color: 0x2b1d24, emissive: 0x4a2a1c, emissiveIntensity: 0.7, roughness: 0.8 }));
    mesh(lampGeo(w, h, 0.02, false), inside, g, false).position.z = 0.012;
    mesh(new THREE.BoxGeometry(w * 0.9, 0.03, 0.01), head, g, false).position.set(0, h / 2 - 0.05, 0.026); // the strip light inside
    const P = [], TUBS = [0xff8db6, 0xfff3e0, 0x9fe8cf, 0x6b3a24, 0xffd23f];
    TUBS.forEach((c, i) => P.push(tint(new THREE.BoxGeometry(0.15, 0.075, 0.02).translate((i - 2) * 0.18, -h / 2 + 0.08, 0.027), c)));
    P.push(tint(new THREE.BoxGeometry(w + 0.12, 0.035, 0.18).translate(0, -h / 2 - 0.03, 0.09), 0xe8eaed)); // the counter
    mesh(merge(P), this.mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })), g, false);
    // the awning: pink and white stripes, with a valance hanging off the front edge
    const A = [], N = 8, aw = w + 0.2, sw = aw / N;
    for (let i = 0; i < N; i++) {
      const c = i % 2 ? 0xfffaf4 : 0xff6fa3, x = -aw / 2 + sw * (i + 0.5);
      A.push(tint(new THREE.BoxGeometry(sw, 0.016, 0.34).translate(x, 0, 0.17), c));
      A.push(tint(new THREE.BoxGeometry(sw, 0.08, 0.012).translate(x, -0.04, 0.34), c));
    }
    const am = new THREE.Group(); g.add(am);
    mesh(merge(A), this.mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide })), am);
    am.position.set(0, h / 2 + 0.07, 0.02); am.rotation.x = 0.4;
    this.part('awning', am, { hp: 7, mass: 4, half: [aw / 2, 0.05, 0.18], at: new THREE.Vector3(g.position.x - 0.15, y1 + 0.06, zm) });
  }

  // roof rack with a surfboard; rides on the roof, so it flies off with it
  buildRack(roof, mesh, dark) {
    const F = this.F, za = F.z0 + 0.45, zb = F.z1 - F.fs - 0.05, zm = (za + zb) / 2;
    const yr = F.yTop(zm) - 0.06 + F.cabH(zm), xr = F.wPlan(zm) * 0.8 - this.S.cab[5] - 0.1;
    const bars = [];
    for (const sx of [1, -1]) {
      bars.push(new THREE.BoxGeometry(0.05, 0.05, zb - za).translate(sx * xr, yr + 0.1, zm));
      for (const z of [za + 0.05, zb - 0.05]) bars.push(new THREE.BoxGeometry(0.05, 0.1, 0.06).translate(sx * xr, yr + 0.05, z));
    }
    for (const z of [za + 0.25, zm, zb - 0.25]) bars.push(new THREE.BoxGeometry(xr * 2, 0.035, 0.05).translate(0, yr + 0.12, z));
    mesh(merge(bars), dark, roof);
    const len = Math.min(1.25, (zb - za) / 2 + 0.25);
    const board = merge([
      tint(new THREE.SphereGeometry(1, 24, 10).scale(0.29, 0.045, len), 0xff8a1c),
      tint(new THREE.SphereGeometry(1, 24, 10).scale(0.06, 0.047, len * 0.97), 0xfff4e0),
      tint(new THREE.BoxGeometry(0.012, 0.12, 0.16).translate(0, -0.06, -len * 0.8), 0x17181b), // fin
    ]);
    const bm = mesh(board, this.mat(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, clearcoat: 1, vertexColors: true })), roof);
    bm.position.set(0.12, yr + 0.21, zm); bm.rotation.set(0, 0.04, Math.PI);
  }

  // monster truck running gear under the body: frame, solid axles with diffs, coil-overs,
  // trailing links and driveshafts. The axles follow the wheels; the rest stretches to fit.
  buildGear(mesh) {
    const S = this.S, F = this.F, [zr, zf] = S.wz, zm = (zr + zf) / 2, yF = -F.hh - 0.06;
    const metal = this.mat(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.6, roughness: 0.42, vertexColors: true }));
    const frame = [], dk = 0x2e3036;
    for (const sx of [1, -1]) frame.push(tint(new THREE.BoxGeometry(0.1, 0.14, zf - zr + 0.9).translate(sx * 0.42, yF, zm), dk));
    for (const z of [zr - 0.3, zm, zf + 0.3]) frame.push(tint(new THREE.BoxGeometry(0.84, 0.09, 0.09).translate(0, yF, z), dk));
    frame.push(tint(new THREE.BoxGeometry(0.3, 0.24, 0.46).translate(0, yF - 0.14, zm), 0x3a3c42)); // transfer case
    mesh(merge(frame), metal, this.group, false);
    const half = S.tw - this.tireW * 0.42, rod = new THREE.CylinderGeometry(1, 1, 1, 8), axleParts = [
      tint(new THREE.CylinderGeometry(0.085, 0.085, half * 2, 12).rotateZ(HP), dk),
      tint(new THREE.SphereGeometry(0.2, 16, 12).scale(1, 0.92, 1.15).translate(0, -0.03, 0), 0x55585f),
      tint(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 14).rotateX(HP).translate(0, -0.03, 0.2), S.rim),
    ];
    for (const sx of [1, -1]) axleParts.push(tint(new THREE.CylinderGeometry(0.13, 0.11, 0.16, 12).rotateZ(HP).translate(sx * (half - 0.08), 0, 0), dk));
    const axleGeo = merge(axleParts); this.geos.push(rod);
    this.gear = { axles: [], rods: [] };
    const rodMesh = (thick, col) => { const m = mesh(rod, this.mat(new THREE.MeshStandardMaterial({ color: col, metalness: 0.6, roughness: 0.4 })), this.group, false); m.userData.t = thick; return m; };
    S.wz.forEach(wz => {
      const L = this.wheels.find(w => w.z === wz && w.x > 0), R = this.wheels.find(w => w.z === wz && w.x < 0);
      const ax = mesh(axleGeo, metal, this.group);
      const toMid = Math.sign(zm - wz), coils = [], links = []; // the diff cover faces the middle
      const len = Math.hypot(0.06, -F.hh + 0.04 - F.yW), cg = coiloverGeo(len, S.rim); this.geos.push(cg);
      for (const sx of [1, -1]) for (const dz of [-0.17, 0.17]) {
        const c = mesh(cg, metal, this.group, false);
        coils.push({ m: c, s: sx * (half - 0.3), dz, top: new THREE.Vector3(sx * (half - 0.36), -F.hh + 0.04, wz + dz), len });
      }
      for (const sx of [1, -1]) links.push({ m: rodMesh(0.032, 0x3a3c42), s: sx * 0.42, top: new THREE.Vector3(sx * 0.42, yF, wz + toMid * 0.95) });
      const shaft = { m: rodMesh(0.045, 0x9ea3ab), top: new THREE.Vector3(0, yF - 0.14, zm + Math.sign(wz - zm) * 0.23) };
      this.gear.axles.push({ ax, L, R, wz, toMid, coils, links, shaft });
    });
    this.syncGear();
  }
  syncGear() {
    const stretch = (m, a, b, thick) => {
      _d.subVectors(b, a); const len = _d.length();
      m.position.addVectors(a, b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(_up.set(0, 1, 0), _d.multiplyScalar(1 / (len || 1))); m.scale.set(thick, len, thick);
    };
    for (const A of this.gear.axles) {
      const yL = A.L.ya - A.L.l, yR = A.R.ya - A.R.l, xL = A.L.x, xR = A.R.x;
      const cy = (yL + yR) / 2, th = Math.atan2(yL - yR, xL - xR), c = Math.cos(th), sn = Math.sin(th);
      A.ax.position.set(0, cy, A.wz); A.ax.rotation.set(0, A.toMid > 0 ? 0 : Math.PI, A.toMid > 0 ? th : -th);
      const at = (s, dz, out) => out.set(s * c, cy + s * sn, A.wz + dz);
      for (const k of A.coils) {
        at(k.s, k.dz, _a); _d.subVectors(k.top, _a); const len = _d.length();
        k.m.position.copy(_a); k.m.quaternion.setFromUnitVectors(_up.set(0, 1, 0), _d.multiplyScalar(1 / len)); k.m.scale.set(1, len / k.len, 1);
      }
      for (const k of A.links) stretch(k.m, at(k.s, 0, _b), k.top, k.m.userData.t);
      stretch(A.shaft.m, at(0, A.toMid * 0.22, _c), A.shaft.top, A.shaft.m.userData.t);
    }
  }

  // ---------- garage / rails ----------
  park(pos, rotY) {
    this.group.position.set(pos.x, pos.y + this.rideH, pos.z);
    this.group.quaternion.setFromAxisAngle(_a.set(0, 1, 0), rotY);
    for (const w of this.wheels) { w.l = this.su.ls; w.pivot.position.set(w.x, w.ya - w.l, w.z); }
    if (this.gear) this.syncGear();
  }
  startRails(P, ups) {
    this.P = P; this.ups = ups; this.mode = 'rails'; this.s = P.carStartS; this.v = 0; this.t = 0;
    this.fuel = 1.2 + ups.nitro * 0.45; this.fuelMax = this.fuel;
    this.vTop = this.S.speed * (1 + 0.12 * ups.engine);
    this.railsPose(0);
  }
  railsPose(dt) {
    const P = this.P, q = P.at(this.s), su = this.su, F = this.F;
    const load = Math.cos(q.a) + this.v * this.v * q.k / GRAVITY;
    const l = clamp(su.L0 - su.sag * load, su.lmin, su.L0) + Math.sin(this.t * 37) * 0.004 * Math.min(1, this.v / 25);
    for (const w of this.wheels) { w.l = l; w.spin = this.v / this.S.r; }
    const hb = this.S.r - (F.yW + su.ls) + l, ny = Math.cos(q.a), nz = -Math.sin(q.a);
    this.group.position.set(0, q.y + ny * hb, q.z + nz * hb);
    this.group.quaternion.setFromAxisAngle(X, -q.a);
    this.railQ = q;
  }
  // returns true at the moment the car leaves the lip
  railsStep(dt, input) {
    const P = this.P, q = P.at(this.s), boost = input.nitro && this.fuel > 0;
    this.t += dt;
    const vTop = this.vTop * (boost ? 1.3 : 1);
    let a = this.S.acc * (1 + 0.04 * this.ups.engine) * clamp((vTop - this.v) / (0.3 * vTop), 0, 1);
    if (boost) { a += 10 * (this.S.nb || 1); this.fuel = Math.max(0, this.fuel - dt); }
    a += -GRAVITY * Math.sin(q.a) - 0.00035 * this.v * this.v - 0.12;
    this.v = Math.max(0, this.v + a * dt);
    this.s += this.v * dt;
    this.boosting = boost; this.speed = this.v;
    this.throttle = 1;
    if (this.s >= P.len) { this.s = P.len; this.railsPose(dt); return true; }
    this.railsPose(dt);
    return false;
  }

  // ---------- full physics from the lip on ----------
  launch(rw, R) {
    const S = this.S, F = this.F, q = this.railQ, g = this.group;
    const filter = GR.GROUND | GR.PROP;
    const desc = R.RigidBodyDesc.dynamic()
      .setTranslation(g.position.x, g.position.y, g.position.z)
      .setRotation({ x: g.quaternion.x, y: g.quaternion.y, z: g.quaternion.z, w: g.quaternion.w })
      .setLinvel(0, this.v * Math.sin(q.a), this.v * Math.cos(q.a))
      .setAngvel({ x: -this.v * q.k * 0.35, y: 0, z: 0 })
      .setCcdEnabled(true).setCanSleep(false)
      .setAdditionalMassProperties(S.mass, { x: 0, y: -F.hh * 0.35, z: 0.06 * S.L }, {
        x: S.mass / 12 * ((S.H + F.ch * 0.6) ** 2 + S.L ** 2) * 1.15,
        y: S.mass / 12 * (S.W ** 2 + S.L ** 2) * 1.15,
        z: S.mass / 12 * (S.W ** 2 + (S.H + F.ch * 0.6) ** 2) * 1.15,
      }, { x: 0, y: 0, z: 0, w: 1 });
    const rb = rw.createRigidBody(desc);
    const cg = groups(GR.CAR, filter), br = 0.06;
    rw.createCollider(R.ColliderDesc.roundCuboid(F.hw * 0.93 - br, F.hh * 0.96 - br, F.hl * 0.97 - br, br).setDensity(0).setFriction(0.55).setRestitution(0.12).setCollisionGroups(cg), rb);
    const cl = (F.z1 - F.z0) * 0.42, cy = F.hh + F.ch * 0.42;
    rw.createCollider(R.ColliderDesc.roundCuboid(F.wPlan((F.z0 + F.z1) / 2) * 0.68 - br, F.ch * 0.42 - br, cl - br, br).setTranslation(0, cy, (F.z0 + F.z1) / 2).setDensity(0).setFriction(0.5).setRestitution(0.1).setCollisionGroups(cg), rb);
    for (const w of this.wheels) w.col = rw.createCollider(R.ColliderDesc.ball(S.r * 0.78).setTranslation(w.x, F.yW + 0.12, w.z).setDensity(0).setFriction(0.7).setRestitution(0.1).setCollisionGroups(cg), rb);
    this.rb = rb; this.rw = rw; this.R = R; this.mode = 'phys'; this.launched = true;
    this.ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.pv = rb.linvel(); this.throttle = 0;
  }

  preStep(dt, input) {
    const rb = this.rb, S = this.S, su = this.su, m = S.mass;
    const t = rb.translation(), r = rb.rotation();
    _q.set(r.x, r.y, r.z, r.w);
    const up = _up.set(0, 1, 0).applyQuaternion(_q), fw = _fw.set(0, 0, 1).applyQuaternion(_q);
    let grounded = 0, scrape = 0;
    const filter = groups(GR.CAR, GR.GROUND | GR.PROP);
    for (const w of this.wheels) {
      if (w.off) { w.contact = false; continue; }
      const o = _a.set(w.x, w.ya, w.z).applyQuaternion(_q).add(t);
      this.ray.origin = { x: o.x, y: o.y, z: o.z }; this.ray.dir = { x: -up.x, y: -up.y, z: -up.z };
      const maxL = su.L0 + S.r;
      const hit = this.rw.castRayAndGetNormal(this.ray, maxL, true, undefined, filter, undefined, rb);
      if (!hit) { w.contact = false; w.l += (su.L0 - w.l) * Math.min(1, dt * 12); w.spin *= Math.exp(-dt * 0.4); continue; }
      const d = hit.timeOfImpact, l = Math.max(d - S.r, su.lmin);
      w.contact = true; w.l = l; grounded++; w.slip = 0;
      const P = _b.copy(o).addScaledVector(up, -d);
      const vp = rb.velocityAtPoint({ x: P.x, y: P.y, z: P.z });
      const u = -(vp.x * up.x + vp.y * up.y + vp.z * up.z); // compression speed
      let Fs = su.k * (su.L0 - l) + su.c * u;
      if (l < su.lmin + 0.04) Fs += su.k * 6 * (su.lmin + 0.04 - l);
      Fs = clamp(Fs, 0, m * GRAVITY * 12);
      if (d - S.r < su.lmin) scrape = 1;
      // tyre grip along the ground
      const n = _c.set(hit.normal.x, hit.normal.y, hit.normal.z);
      w.cp.copy(P); w.cn.copy(n); w.load = Fs / (m * GRAVITY * 0.25);
      const fg = _d.copy(fw).addScaledVector(n, -fw.dot(n));
      if (fg.lengthSq() < 1e-6) { const J0 = Fs * dt; rb.applyImpulseAtPoint({ x: up.x * J0, y: up.y * J0, z: up.z * J0 }, { x: P.x, y: P.y, z: P.z }, true); continue; }
      fg.normalize();
      const sg = _e.crossVectors(n, fg);
      const vLat = vp.x * sg.x + vp.y * sg.y + vp.z * sg.z, vLong = vp.x * fg.x + vp.y * fg.y + vp.z * fg.z;
      const mE = m / 4, maxJ = 1.05 * Fs * dt * this.grip; // grip: below 1 on ice
      const jLat = clamp(-vLat * mE * 0.9, -maxJ, maxJ);
      const brake = (this.touched ? 0.55 : 0.03) * this.grip;
      const jLong = -Math.sign(vLong) * Math.min(Math.abs(vLong) * mE, brake * Fs * dt);
      w.slip = Math.hypot(vLat, this.touched ? vLong : 0);
      const J = Fs * dt;
      rb.applyImpulseAtPoint({ x: up.x * J + sg.x * jLat + fg.x * jLong, y: up.y * J + sg.y * jLat + fg.y * jLong, z: up.z * J + sg.z * jLat + fg.z * jLong }, { x: P.x, y: P.y, z: P.z }, true);
      w.spin = vLong / S.r;
    }
    this.grounded = grounded; this.scrape = Math.max(scrape * Math.min(1, this.speed / 10), this.scrape * Math.exp(-dt * 6));
    this.lastHit += dt;
    const air = grounded === 0 && this.lastHit > 0.12;
    this.air = air;
    const lv = rb.linvel();
    const speed = Math.hypot(lv.x, lv.y, lv.z);
    if (air) {
      const av = rb.angvel();
      _qi.copy(_q).invert();
      const lw = _a.set(av.x, av.y, av.z).applyQuaternion(_qi);
      const k = this.touched ? 0.5 : 1;
      lw.x = clamp(lw.x + input.lean * 7.5 * k * dt, -5.5, 5.5);
      if (!this.touched) { const f = Math.exp(-2.5 * dt); lw.y *= f; lw.z *= f; }
      this.pitchAcc += lw.x * dt; this.rollAcc += lw.z * dt;
      this.trick();
      lw.applyQuaternion(_q);
      rb.setAngvel({ x: lw.x, y: lw.y, z: lw.z }, true);
      const wings = this.ups.wings;
      if (wings) rb.applyImpulse({ x: 0, y: m * GRAVITY * 0.035 * wings * clamp(Math.hypot(lv.x, lv.z) / 30, 0, 1) * dt, z: 0 }, true);
      if (!this.touched) this.airTime += dt;
    } else { this.pitchAcc = 0; this.rollAcc = 0; }
    this.boosting = false;
    if (input.nitro && this.fuel > 0) {
      const f = m * 10 * (S.nb || 1) * dt;
      rb.applyImpulse({ x: fw.x * f, y: fw.y * f, z: fw.z * f }, true);
      this.fuel = Math.max(0, this.fuel - dt); this.boosting = true;
    }
    // a roof rocket pushes along the flight path, so the stunt rings planned for it stay on the line
    if (this.rocketT > 0) {
      const f = m * ROCKET.acc * dt / Math.max(speed, 1e-3);
      if (speed > 2) rb.applyImpulse({ x: lv.x * f, y: lv.y * f, z: lv.z * f }, true);
      else { const g = m * ROCKET.acc * dt; rb.applyImpulse({ x: fw.x * g, y: fw.y * g, z: fw.z * g }, true); }
      this.rocketT = Math.max(0, this.rocketT - dt);
      if (this.rocketT === 0) this.events.push({ type: 'rocketOut' });
    }
    const kd = 0.00035 * speed * m * dt;
    rb.applyImpulse({ x: -lv.x * kd, y: -lv.y * kd, z: -lv.z * kd }, true);
    this.pv = rb.linvel();
  }
  trick() {
    const back = this.pitchAcc < 0, n = Math.floor(Math.abs(this.pitchAcc) / (TAU * 0.92));
    if (n > this.flipsThisAir) { this.flipsThisAir = n; this.flipCount[back ? 'back' : 'front']++; this.events.push({ type: 'trick', name: flipName(n, back), kind: 'flip' }); }
    const nr = Math.floor(Math.abs(this.rollAcc) / (TAU * 0.92));
    if (nr > this.rollsThisAir) { this.rollsThisAir = nr; this.flipCount.roll++; this.events.push({ type: 'trick', name: rollName(nr), kind: 'roll' }); }
  }

  postStep(dt) {
    const rb = this.rb, v = rb.linvel();
    const dx = v.x - this.pv.x, dy = v.y - this.pv.y + GRAVITY * dt, dz = v.z - this.pv.z, dv = Math.hypot(dx, dy, dz);
    this.speed = Math.hypot(v.x, v.y, v.z);
    const t = rb.translation();
    if (t.z > this.maxZ) this.maxZ = t.z;
    this.sinceLaunch += dt;
    if (!this.air) { this.flipsThisAir = 0; this.rollsThisAir = 0; }
    if (dv > 2.2) this.lastHit = 0;
    // the rear wheels still roll over the lip for a moment after launch: that is not a landing
    if (!this.touched && (dv > 2.2 || this.grounded > 0) && this.sinceLaunch > 0.3 && t.z > 2) {
      this.touched = true; this.landZ = t.z; this.events.push({ type: 'land', z: t.z, x: t.x });
      const r = rb.rotation(); this.cleanT = 1 - 2 * (r.x * r.x + r.z * r.z) > 0.8 ? 0 : -1;
    }
    // a clean landing: still upright on (at least) three wheels a moment after touching down
    if (this.cleanT >= 0) {
      const r = rb.rotation(), upY = 1 - 2 * (r.x * r.x + r.z * r.z);
      this.cleanT += dt;
      if (upY < 0.6) this.cleanT = -1;
      else if (this.cleanT > 0.9) { this.cleanT = -1; if (this.grounded >= 3) this.events.push({ type: 'clean', pos: new THREE.Vector3(t.x, t.y + 1.5, t.z) }); }
    }
    if (dv > 3.2) this.impact(dv, _a.set(dx / dv, dy / dv, dz / dv));
  }

  impact(dv, dirW, src = '') {
    const S = this.S, F = this.F, rb = this.rb, r = rb.rotation(), t = rb.translation();
    _q.set(r.x, r.y, r.z, r.w); _qi.copy(_q).invert();
    const d = _b.copy(dirW).applyQuaternion(_qi);
    const top = F.top * 0.92, bot = -F.hh - 0.05, cy = (top + bot) / 2, hy = (top - bot) / 2;
    const p = _c.set(-d.x * F.hw, cy - d.y * hy, -d.z * F.hl);
    const s = Math.max(Math.abs(p.x) / F.hw, Math.abs(p.y - cy) / hy, Math.abs(p.z) / F.hl) || 1;
    p.set(p.x / s, cy + (p.y - cy) / s, p.z / s);
    const wp = p.clone().applyQuaternion(_q).add(_e.set(t.x, t.y, t.z));
    const e = Math.max(0, dv - 4) * S.frag;
    if (e > 0) {
      this.dent(p, d, Math.min(0.42, 0.011 * e ** 1.15 + 0.012), Math.min(1.5, 0.55 + 0.035 * dv));
      this.damage = Math.min(100, this.damage + 0.9 * e ** 1.2);
    }
    const roofHit = p.y > F.hh + F.ch * 0.4;
    if (!this.glassBroken && (dv > 11 || (roofHit && dv > 7))) this.breakGlass();
    const loose = this.damage > 70 ? 1.6 : 1;
    for (const part of this.parts) {
      if (part.off) continue;
      const pp = this.partPos(part, _d), dist = pp.distanceTo(p);
      const reach = (part.reach || 1) * (1.1 + 0.03 * dv);
      if (dist > reach) continue;
      part.hp -= Math.max(0, dv - 4.5) * (1 - dist / reach) * S.frag * loose * (0.7 + Math.random() * 0.6);
      if (part.hp <= 0 && !(part.name === 'roof' && !this.glassBroken)) this.detach(part);
    }
    if (!this.ejected) {
      const roofGone = this.parts.some(q => q.name === 'roof' && q.off);
      if ((roofGone && dv > 6) || (this.glassBroken && dv > 22) || (this.damage >= 92 && dv > 9)) this.eject();
    }
    this.events.push({ type: 'impact', dv, pos: wp, roof: roofHit, dir: dirW.clone(), src });
    if (this.log) this.log('hit', dv);
  }
  partPos(part, out) {
    if (part.at) return out.copy(part.at); // a part inside another group says where it sits on the car
    if (part.kind === 'wheel') return out.set(part.wheel.x, part.wheel.ya - part.wheel.l, part.wheel.z);
    if (part.kind === 'patch') { if (!part.c) { part.obj.geometry.computeBoundingBox(); part.c = part.obj.geometry.boundingBox.getCenter(new THREE.Vector3()); } return out.copy(part.c); }
    return out.copy(part.obj.position);
  }

  dent(p, dir, amount, radius) {
    if (this.log) this.log('dent', p.clone(), dir.clone(), amount, radius);
    const r2 = radius * radius, maxD = 0.46;
    for (const g of this.deform) {
      const pos = g.attributes.position.array, rest = g.userData.rest, col = g.attributes.color ? g.attributes.color.array : null;
      let any = false;
      for (let i = 0; i < pos.length; i += 3) {
        const dx = rest[i] - p.x, dy = rest[i + 1] - p.y, dz = rest[i + 2] - p.z, q = dx * dx + dy * dy + dz * dz;
        if (q > r2) continue;
        any = true;
        const f = 1 - q / r2, w = f * f * amount * (0.6 + 0.8 * hash(i));
        pos[i] += dir.x * w; pos[i + 1] += dir.y * w; pos[i + 2] += dir.z * w;
        const ox = pos[i] - rest[i], oy = pos[i + 1] - rest[i + 1], oz = pos[i + 2] - rest[i + 2], ol = Math.hypot(ox, oy, oz);
        if (ol > maxD) { const k = maxD / ol; pos[i] = rest[i] + ox * k; pos[i + 1] = rest[i + 1] + oy * k; pos[i + 2] = rest[i + 2] + oz * k; }
        if (col) { const s = Math.min(0.5, f * amount * 3); for (let c = 0; c < 3; c++) col[i + c] = col[i + c] * (1 - s) + 0.42 * s; }
      }
      if (any) { g.attributes.position.needsUpdate = true; if (col) g.attributes.color.needsUpdate = true; g.userData.dirty = true; }
    }
  }
  hole(test) {
    const g = this.bodyGeo, rest = g.userData.rest, col = g.attributes.color.array;
    for (let i = 0; i < rest.length; i += 3) if (test(rest[i], rest[i + 1], rest[i + 2])) { col[i] = col[i + 1] = col[i + 2] = 0.07; }
    g.attributes.color.needsUpdate = true;
  }
  breakGlass() {
    if (this.log) this.log('glass');
    this.glassBroken = true; this.glass.visible = false;
    for (const p of this.parts) if (p.kind === 'light' && !p.off && Math.random() < 0.5) this.detach(p);
    this.events.push({ type: 'glass', pos: this.root.localToWorld(new THREE.Vector3(0, this.F.hh + this.F.ch * 0.5, (this.F.z0 + this.F.z1) / 2)) });
  }

  detach(part) {
    if (part.off) return;
    part.off = true;
    if (this.log) this.log('detach', this.parts.indexOf(part));
    const obj = part.obj, rw = this.rw, R = this.R;
    if (part.kind === 'light') { this.events.push({ type: 'glass', small: true, pos: obj.getWorldPosition(new THREE.Vector3()) }); this.looseVisual(part); return; }
    if (part.kind === 'gone') { this.looseVisual(part); return; }
    if (part.kind === 'wheel') { const w = part.wheel; if (w.col && rw) { rw.removeCollider(w.col, true); w.col = null; } }
    const { pos, quat } = this.looseVisual(part);
    let half;
    if (part.kind === 'patch') { const sz = part.home.sz; half = [Math.max(0.03, sz.x / 2), Math.max(0.03, sz.y / 2), Math.max(0.03, sz.z / 2)]; }
    else if (part.kind === 'wheel') half = [this.tireW / 2, this.S.r, this.S.r];
    else half = part.half || [0.1, 0.1, 0.1];
    this.events.push({ type: 'part', name: part.name, pos: pos.clone() });
    if (!rw || !this.rb) { this.debris.push({ obj, body: null }); return; }
    const lv = this.rb.velocityAtPoint({ x: pos.x, y: pos.y, z: pos.z });
    const out = _a.copy(pos).sub(this.group.position).normalize();
    const kick = 2 + Math.random() * 4;
    const b = rw.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
      .setLinvel(lv.x + out.x * kick, lv.y + out.y * kick + 2 + Math.random() * 3, lv.z + out.z * kick)
      .setAngvel({ x: (Math.random() - 0.5) * 14, y: (Math.random() - 0.5) * 14, z: (Math.random() - 0.5) * 14 })
      .setLinearDamping(0.08).setAngularDamping(0.3));
    const C = part.kind === 'wheel' ? R.ColliderDesc.cylinder(half[0], half[1]).setRotation(QZ90) : R.ColliderDesc.cuboid(half[0], half[1], half[2]);
    if (part.co) C.setTranslation(part.co[0], part.co[1], part.co[2]); // a collider away from the part's origin (wings hinge at the car)
    C.setMass(part.mass).setFriction(0.6).setRestitution(part.kind === 'wheel' ? 0.45 : 0.2).setCollisionGroups(groups(GR.DEBRIS, GR.GROUND | GR.PROP | GR.DEBRIS));
    rw.createCollider(C, b);
    this.debris.push({ obj, body: b });
  }
  // the mesh side of a part coming off: unhooked from the car and left in the world where it was.
  // The replay runs this again; refit() undoes it.
  looseVisual(part) {
    const obj = part.obj;
    if (part.kind === 'light' || part.kind === 'gone') { obj.visible = false; return null; }
    const home = part.home || (part.home = { parent: obj.parent, pos: obj.position.clone(), quat: obj.quaternion.clone(), c: null, sz: null });
    if (part.kind === 'patch') {
      const g = obj.geometry;
      if (!home.c) { g.computeBoundingBox(); home.c = g.boundingBox.getCenter(new THREE.Vector3()); home.sz = g.boundingBox.getSize(new THREE.Vector3()); }
      const c = home.c;
      g.translate(-c.x, -c.y, -c.z); obj.position.add(c);
      for (const ch of obj.children) ch.position.sub(c);
      this.deform = this.deform.filter(x => x !== g);
      g.computeVertexNormals();
    } else if (part.kind === 'wheel') {
      const w = part.wheel; w.off = true; w.contact = false;
      w.pivot.quaternion.multiply(_qw.setFromAxisAngle(X, w.ang)); w.spinner.rotation.x = 0;
    }
    obj.updateWorldMatrix(true, true);
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
    obj.matrixWorld.decompose(pos, quat, scl);
    obj.parent.remove(obj); this.scene.add(obj);
    obj.position.copy(pos); obj.quaternion.copy(quat);
    if (part.hole) part.hole();
    return { pos, quat };
  }
  // put a loose part back where it came from (the replay rewinds the crash)
  refit(part) {
    const obj = part.obj, home = part.home;
    if (part.kind === 'light' || part.kind === 'gone') { obj.visible = true; return; }
    if (!home) return;
    if (obj.parent) obj.parent.remove(obj);
    home.parent.add(obj); obj.position.copy(home.pos); obj.quaternion.copy(home.quat);
    if (part.kind === 'patch') {
      const g = obj.geometry, c = home.c;
      g.translate(c.x, c.y, c.z);
      for (const ch of obj.children) ch.position.add(c);
      if (!this.deform.includes(g)) this.deform.push(g);
    } else if (part.kind === 'wheel') part.wheel.off = false;
  }

  eject() {
    if (this.ejected || !this.rb) return;
    this.ejected = true; this.seated.visible = false;
    if (this.log) this.log('eject');
    const rw = this.rw, R = this.R, base = this.seated.getWorldPosition(new THREE.Vector3());
    base.y = Math.max(base.y, 0.9);
    const lv = this.rb.velocityAtPoint({ x: base.x, y: base.y, z: base.z });
    const up = _up.set(0, 1, 0).applyQuaternion(this.group.quaternion);
    const vx = lv.x * 0.8 + up.x * 4 + (Math.random() - 0.5) * 3, vy = Math.abs(lv.y) * 0.3 + 7 + Math.random() * 3, vz = lv.z * 0.8 + up.z * 4 + (Math.random() - 0.5) * 3;
    const groupsD = groups(GR.DUMMY, GR.GROUND | GR.PROP | GR.DEBRIS);
    const make = (geo, m, x, y, z, collider, mass) => {
      const o = new THREE.Mesh(geo, m); o.castShadow = true; this.scene.add(o); this.geos.push(geo);
      const b = rw.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(base.x + x, base.y + y, base.z + z).setLinvel(vx, vy, vz)
        .setAngvel({ x: (Math.random() - 0.5) * 10, y: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 10 }).setLinearDamping(0.05).setAngularDamping(0.4));
      rw.createCollider(collider.setMass(mass).setFriction(0.8).setRestitution(0.25).setCollisionGroups(groupsD), b);
      this.ragdoll.push({ obj: o, body: b });
      return b;
    };
    const torso = make(new THREE.CapsuleGeometry(0.15, 0.26, 4, 10), this.dummyMat, 0, 0, 0, R.ColliderDesc.capsule(0.13, 0.15), 30);
    const head = make(new THREE.SphereGeometry(0.12, 18, 12), this.headMat, 0, 0.42, 0, R.ColliderDesc.ball(0.12), 5);
    const joint = (b1, a1, b2, a2) => rw.createImpulseJoint(R.JointData.spherical(a1, a2), b1, b2, true);
    joint(torso, { x: 0, y: 0.3, z: 0 }, head, { x: 0, y: -0.12, z: 0 });
    for (const sx of [1, -1]) {
      const arm = make(new THREE.CapsuleGeometry(0.05, 0.34, 4, 8), this.dummyMat, sx * 0.22, 0.02, 0, R.ColliderDesc.capsule(0.17, 0.05), 4);
      joint(torso, { x: sx * 0.2, y: 0.2, z: 0 }, arm, { x: 0, y: 0.18, z: 0 });
      const leg = make(new THREE.CapsuleGeometry(0.065, 0.48, 4, 8), this.dummyMat, sx * 0.09, -0.55, 0, R.ColliderDesc.capsule(0.24, 0.065), 10);
      joint(torso, { x: sx * 0.09, y: -0.27, z: 0 }, leg, { x: 0, y: 0.28, z: 0 });
    }
    this.dummyBody = torso;
    this.events.push({ type: 'eject', pos: base.clone() });
  }

  // world positions used by effects and the camera
  exhaustWorld(out) { return this.root.localToWorld(out.copy(this.exhaust)); }
  hoodWorld(out) { return this.root.localToWorld(out.set(0, this.F.hh, this.F.hl * 0.6)); }
  forward(out) { return out.set(0, 0, 1).applyQuaternion(this.group.quaternion); }

  sync(dt) {
    if (this.rb) {
      const t = this.rb.translation(), q = this.rb.rotation();
      this.group.position.set(t.x, t.y, t.z); this.group.quaternion.set(q.x, q.y, q.z, q.w);
    }
    this.flames(!!this.boosting, this.rocketT > 0);
    this.wobble(dt);
    for (const w of this.wheels) {
      if (w.off) continue;
      w.pivot.position.set(w.x, w.ya - w.l, w.z);
      w.ang = (w.ang + w.spin * dt) % TAU; w.spinner.rotation.x = w.ang;
    }
    if (this.gear) this.syncGear();
    for (const g of this.deform) if (g.userData.dirty) { g.computeVertexNormals(); g.userData.dirty = false; }
    for (const list of [this.debris, this.ragdoll]) for (const d of list) {
      if (!d.body) continue;
      const t = d.body.translation(), q = d.body.rotation();
      d.obj.position.set(t.x, t.y, t.z); d.obj.quaternion.set(q.x, q.y, q.z, q.w);
    }
  }
  // the nitro flame and the roof rocket's flame, flickering (the replay sets them from its samples)
  flames(boost, rocket) {
    const R = Math.random, fl = this.flame, rf = this.rocketFlame;
    fl.visible = boost;
    if (boost) { const k = this.flameK; fl.scale.set((0.85 + R() * 0.3) * k, (0.85 + R() * 0.3) * k, (0.8 + R() * 0.45) * k); fl.children[1].scale.z = 0.75 + R() * 0.35; }
    if (rf) { rf.visible = rocket; if (rocket) { const w = 0.88 + R() * 0.24; rf.scale.set(w, w, 0.8 + R() * 0.5); rf.children[1].scale.z = 0.7 + R() * 0.45; } }
  }
  // squash and stretch of the body when the bouncy tyres throw it back up: a quick, wobbling spring
  squash(k) { this.wob.t = 0; this.wob.k = k; }
  wobble(dt) {
    const w = this.wob;
    if (w.t > 1.2) return;
    w.t += dt;
    const a = w.t > 1.2 ? 0 : w.k * Math.exp(-w.t * 7) * Math.cos(w.t * 30);
    this.root.scale.set(1 + a * 0.16, 1 - a * 0.26, 1 + a * 0.1);
  }
  dummyPos(out) { if (!this.dummyBody) return null; const t = this.dummyBody.translation(); return out.set(t.x, t.y, t.z); }

  dispose() {
    this.scene.remove(this.group);
    for (const list of [this.debris, this.ragdoll]) for (const d of list) this.scene.remove(d.obj);
    for (const g of this.geos) g.dispose();
    const free = o => o.traverse(c => { if (c.geometry) c.geometry.dispose(); });
    free(this.group); for (const list of [this.debris, this.ragdoll]) for (const d of list) free(d.obj);
    for (const m of this.mats) m.dispose();
    this.debris = []; this.ragdoll = []; this.rb = null; this.rw = null;
  }
}
