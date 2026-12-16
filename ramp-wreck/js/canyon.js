// Desert Canyon dressing: walls of layered red sandstone down both sides of the field (buttes and mesas standing on
// slopes of scree), hoodoos in groups, and a natural arch. The layers run at the same heights right across the canyon,
// as they do in real ones. Everything is flat-shaded rock in a handful of draw calls.
import * as THREE from '../vendor/three.min.js';
import { rng, jitter, merge, tint } from './geo.js';
import * as TX from './textures.js';

// the sandstone layers from the bottom up, 5 m each, repeating: thick red beds with thin pale ones between
const STRATA = ['#b14e2c', '#b65530', '#c3633a', '#e2a873', '#a9452a', '#c96c3d', '#cc7140', '#dd935c', '#9b3f27', '#b8592f', '#e8bc8a', '#c4663b'].map(h => new THREE.Color(h));
const SANDTOP = new THREE.Color('#dcae7a'), SAND = new THREE.Color('#d6aa74');
const BAND = 5;

// colour each face by the layer it sits in; sand lies on the flat tops and ledges and blows up round the feet
const SOFT = new THREE.Color('#c46a3e');
function paint(g, seed, soft = 0) {
  const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3), r = rng(seed), c = new THREE.Color();
  for (let t = 0; t < p.count; t += 3) {
    const x = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3, y = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3, z = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3;
    const k = Math.floor((y + 3 * Math.sin(x * 0.031 + z * 0.023) + 1.5 * Math.sin(z * 0.11 - x * 0.05)) / BAND);
    c.copy(STRATA[((k % STRATA.length) + STRATA.length) % STRATA.length]).lerp(SOFT, soft);
    if (n.getY(t) > 0.72) c.lerp(SANDTOP, 0.6);
    c.multiplyScalar(0.92 + r() * 0.12);
    for (let k2 = 0; k2 < 3; k2++) col.set([c.r, c.g, c.b], (t + k2) * 3);
  }
  // blend into the sand at the foot (done after, from the height above the ground under each face)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function footBlend(g, ground) {
  const p = g.attributes.position, col = g.attributes.color, c = new THREE.Color();
  for (let t = 0; t < p.count; t += 3) {
    const x = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3, y = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3, z = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3;
    const k = 1 - (y - ground(x, z)) / 6;
    if (k <= 0) continue;
    c.setRGB(col.getX(t), col.getY(t), col.getZ(t)).lerp(SAND, Math.min(1, k) * 0.7);
    for (let k2 = 0; k2 < 3; k2++) col.setXYZ(t + k2, c.r, c.g, c.b);
  }
  return g;
}

// a butte: a cliff with a ragged cap standing on a skirt of scree, as a surface of revolution roughed up
const BUTTE = [[1.75, -0.04], [1.5, 0.06], [1.22, 0.17], [1.04, 0.27], [1.0, 0.3], [0.99, 0.36], [0.97, 0.43], [1.0, 0.5], [0.96, 0.57], [0.95, 0.64],
  [0.97, 0.7], [0.93, 0.77], [0.92, 0.84], [0.93, 0.9], [0.9, 0.96], [0.93, 0.975], [0.9, 1.0], [0.5, 1.006], [0, 1.0]];
function butte(R, H, sx, sz, rot, seed) {
  const pts = BUTTE.map(([a, b]) => new THREE.Vector2(a * R, b * H));
  const g = jitter(new THREE.LatheGeometry(pts, 11 + seed % 5), R * 0.09, seed);
  g.scale(sx, 1, sz).rotateY(rot);
  return g;
}

// a hoodoo, one unit tall: knobbly bulges up a thin column and a darker cap stone balanced on top
const HOODOO = [[1.25, -0.03], [1.1, 0.05], [0.8, 0.14], [0.9, 0.24], [0.62, 0.36], [0.75, 0.47], [0.55, 0.6], [0.66, 0.7], [0.46, 0.8], [0.5, 0.86], [0.36, 0.905],
  [0.85, 0.915], [0.92, 0.96], [0.62, 1.0], [0, 1.0]];
function hoodooGeo() {
  const g = jitter(new THREE.LatheGeometry(HOODOO.map(([a, b]) => new THREE.Vector2(a, b)), 8), 0.07, 91);
  const p = g.attributes.position, col = new Float32Array(p.count * 3), cap = new THREE.Color('#6f3420'), c = new THREE.Color(), r = rng(92);
  for (let t = 0; t < p.count; t += 3) {
    const y = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3;
    c.copy(y > 0.905 ? cap : STRATA[[0, 2, 1, 5, 6, 2, 7, 1][Math.min(7, Math.max(0, Math.floor(y * 8)))]]).lerp(SOFT, 0.35).multiplyScalar(0.9 + r() * 0.14);
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (t + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// a natural arch: a rock band swept over a half-ellipse (span along z), thick at the legs and thinner over the top
function archGeo(S, H) {
  const N = 30, M = 10, rows = [], P = [];
  for (let i = 0; i <= N; i++) {
    const th = -0.22 + (Math.PI + 0.44) * i / N, s = Math.max(0, Math.sin(th));
    const cy = H * Math.sin(th), cz = -S * Math.cos(th);
    let ty = H * Math.cos(th), tz = S * Math.sin(th); const tl = Math.hypot(ty, tz); ty /= tl; tz /= tl;
    const a = 8 + 4.5 * (1 - s), b = 5.5 + 7.5 * Math.pow(1 - s, 1.5), ring = [];
    for (let j = 0; j < M; j++) { const f = j / M * Math.PI * 2; ring.push([Math.cos(f) * a, cy - tz * Math.sin(f) * b, cz + ty * Math.sin(f) * b]); }
    rows.push(ring);
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = rows[i][j], b = rows[i][(j + 1) % M], c = rows[i + 1][(j + 1) % M], d = rows[i + 1][j];
    P.push(...a, ...d, ...c, ...a, ...c, ...b);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  return jitter(g, 2.2, 93);
}

// ground: the height of the desert floor; keepOut(x, z, r): true where nothing may stand (the field, stands, the dust devil...)
export const ARCH = { x: 222, z: 720 };
export const DINER = { x: 74, z: 46 };

// a square-section beam from a to b, for lattice towers
const _up = new THREE.Vector3(0, 1, 0);
function beam(a, b, w) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const g = new THREE.BoxGeometry(w, L, w).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, d.normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
// a box with half-round ends, long along z: the shape of a railroad-car diner
function capsule(D, L, y0, y1, seg = 12) {
  const r = D / 2, h = y1 - y0, half = (L - D) / 2, yc = y0 + h / 2;
  return [new THREE.BoxGeometry(D, h, L - D).translate(0, yc, 0),
    new THREE.CylinderGeometry(r, r, h, seg, 1, false, -Math.PI / 2, Math.PI).translate(0, yc, half),
    new THREE.CylinderGeometry(r, r, h, seg, 1, false, Math.PI / 2, Math.PI).translate(0, yc, -half)];
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Dusty's: a chrome-and-enamel roadside diner by the start with its sign on the roof, an EATS sign on a pole, two old
// gas pumps under a canopy, a water tower and a windpump turning in the wind. Neon, windows and lamps come on at dusk.
function diner(grp, ground) {
  const { x: X, z: Z } = DINER, Y = ground(X, Z), D = 7, L = 16, r = D / 2, half = (L - D) / 2;
  const col = [], chrome = [], glass = [], steel = [], lamp = [];
  const RED = 0xd03a36, CREAM = 0xf3ead6, ROOF = 0xe9e4da, POST = 0xe8e2d6;
  // the body: a stone footing, a chrome skirt, a band of windows, red enamel with a cream stripe, a flat roof
  for (const g of capsule(D + 0.3, L + 0.3, -0.4, 0.3)) col.push(tint(g, 0x6e6259));
  chrome.push(...capsule(D, L, 0.3, 1.3));
  glass.push(...capsule(D - 0.12, L - 0.12, 1.3, 2.8));
  for (const g of capsule(D, L, 2.8, 3.22)) col.push(tint(g, RED));
  for (const g of capsule(D + 0.02, L + 0.02, 3.22, 3.4)) col.push(tint(g, CREAM));
  for (const g of capsule(D, L, 3.4, 3.6)) col.push(tint(g, RED));
  for (const g of capsule(D + 0.6, L + 0.6, 3.6, 3.85)) col.push(tint(g, ROOF));
  // window posts all round
  for (let k = 0; k <= 6; k++) for (const s of [-1, 1]) col.push(tint(new THREE.BoxGeometry(0.16, 1.5, 0.14).translate(s * (r - 0.02), 2.05, -half + k * half / 3), POST));
  for (const e of [-1, 1]) for (const a of [-0.5, 0, 0.5]) { const th = a * Math.PI / 2; col.push(tint(new THREE.BoxGeometry(0.16, 1.5, 0.14).rotateY(th).translate(Math.sin(th) * (r - 0.02), 2.05, e * (half + Math.cos(th) * (r - 0.02))), POST)); }
  // the entrance porch on the front, with a glass door and a step
  col.push(tint(new THREE.BoxGeometry(1.4, 3.0, 2.8).translate(-r - 0.55, 1.5, 0), RED), tint(new THREE.BoxGeometry(1.8, 0.2, 3.3).translate(-r - 0.62, 3.1, 0), ROOF));
  col.push(tint(new THREE.BoxGeometry(1.6, 0.25, 3.4).translate(-r - 1.15, 0.12, 0), 0x9a948c));
  glass.push(new THREE.PlaneGeometry(1.3, 2.2).rotateY(-Math.PI / 2).translate(-r - 1.27, 1.4, 0));
  // a lamp over the door
  lamp.push(new THREE.SphereGeometry(0.16, 10, 6).translate(-r - 1.35, 2.75, 0));
  // the sign on the roof
  const ds = TX.dinerSign();
  const signMat = new THREE.MeshStandardMaterial({ map: ds.map, emissiveMap: ds.glow, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6 });
  grp.add(new THREE.Mesh(new THREE.PlaneGeometry(8.5, 2.12).rotateY(-Math.PI / 2).translate(X - r + 0.88, Y + 5.12, Z), signMat));
  col.push(tint(new THREE.BoxGeometry(0.14, 2.2, 8.7).translate(-r + 0.97, 5.12, 0), 0x3b3a3a));
  for (const zz of [-3.4, 0, 3.4]) steel.push(new THREE.BoxGeometry(0.12, 0.3, 0.12).translate(-r + 0.97, 3.95, zz));
  // the EATS sign on its pole, turned towards the start of the field
  const es = TX.eatsSign(), yaw = -2.03, nx = Math.sin(yaw), nz = Math.cos(yaw), PX = -r - 9, PZ = -13;
  const eatsMat = new THREE.MeshStandardMaterial({ map: es.map, emissiveMap: es.a, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.55 });
  grp.add(new THREE.Mesh(new THREE.PlaneGeometry(6, 3).rotateY(yaw).translate(X + PX, Y + 10.1, Z + PZ), eatsMat));
  col.push(tint(new THREE.BoxGeometry(6.15, 3.15, 0.22).rotateY(yaw).translate(PX - nx * 0.13, 10.1, PZ - nz * 0.13), 0x2b2f33));
  steel.push(new THREE.CylinderGeometry(0.2, 0.26, 10.2, 10).translate(PX - nx * 0.3, 5.1, PZ - nz * 0.3));
  // two gas pumps under a canopy with a light in it
  const CX = -1.5, CZ = -21;
  col.push(tint(new THREE.BoxGeometry(9, 0.6, 6.5).translate(CX, 4.95, CZ), CREAM), tint(new THREE.BoxGeometry(9.1, 0.32, 6.6).translate(CX, 4.6, CZ), RED));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) steel.push(new THREE.BoxGeometry(0.28, 4.45, 0.28).translate(CX + sx * 3.6, 2.22, CZ + sz * 2.5));
  col.push(tint(new THREE.BoxGeometry(1.5, 0.3, 4.8).translate(CX, 0.15, CZ), 0xb9b3a8));
  for (const zz of [-1.3, 1.3]) {
    col.push(tint(new THREE.BoxGeometry(0.62, 1.55, 0.5).translate(CX, 1.07, CZ + zz), RED), tint(new THREE.BoxGeometry(0.5, 0.36, 0.52).translate(CX - 0.07, 1.25, CZ + zz), CREAM));
    col.push(tint(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 14).rotateZ(Math.PI / 2).translate(CX, 2.05, CZ + zz), CREAM));
    col.push(tint(new THREE.BoxGeometry(0.06, 0.06, 0.6).translate(CX - 0.34, 1.2, CZ + zz + 0.2), 0x222222));
  }
  lamp.push(new THREE.BoxGeometry(6, 0.06, 3.6).translate(CX, 4.43, CZ));
  // the water tower behind
  const WX = 15, WZ = 9, TH = 12, tankTex = TX.waterTank();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) steel.push(beam(V(WX + sx * 2.7, -0.3, WZ + sz * 2.7), V(WX + sx * 2.05, TH, WZ + sz * 2.05), 0.3));
  for (const y of [4, 8]) {
    const k = y / TH, o = 2.7 - 0.65 * k, c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const [ax, az] = c[i], [bx, bz] = c[(i + 1) % 4]; steel.push(beam(V(WX + ax * o, y, WZ + az * o), V(WX + bx * o, y, WZ + bz * o), 0.14)); }
  }
  steel.push(new THREE.CylinderGeometry(3.4, 1.3, 0.9, 24).translate(WX, TH - 0.35, WZ), new THREE.ConeGeometry(3.75, 1.9, 24).translate(WX, TH + 5 + 0.95, WZ));
  steel.push(new THREE.TorusGeometry(3.75, 0.07, 4, 36).rotateX(Math.PI / 2).translate(WX, TH + 0.15, WZ), new THREE.TorusGeometry(3.75, 0.05, 4, 36).rotateX(Math.PI / 2).translate(WX, TH + 1.05, WZ));
  grp.add(new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 5, 28, 1, true).translate(X + WX, Y + TH + 2.5, Z + WZ), new THREE.MeshStandardMaterial({ map: tankTex, metalness: 0.35, roughness: 0.55 })));
  // the windpump: a lattice tower, a gearbox with its tail vane and the wheel of blades
  const MX = 5, MZ = 28, MH = 11, base = 1.7, top = 0.32, legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const legAt = ([sx, sz], y) => { const o = base + (top - base) * y / MH; return V(MX + sx * o, y, MZ + sz * o); };
  for (const l of legs) steel.push(beam(legAt(l, -0.3), legAt(l, MH), 0.13));
  const lv = [0.4, 3.6, 6.6, 9.1, MH];
  for (let j = 0; j < lv.length; j++) for (let i = 0; i < 4; i++) {
    const a = legs[i], b = legs[(i + 1) % 4];
    steel.push(beam(legAt(a, lv[j]), legAt(b, lv[j]), 0.07));
    if (j < lv.length - 1) steel.push(beam(legAt(a, lv[j]), legAt(b, lv[j + 1]), 0.045), beam(legAt(b, lv[j]), legAt(a, lv[j + 1]), 0.045));
  }
  steel.push(beam(V(MX, 0, MZ), V(MX, MH + 0.3, MZ), 0.05));
  col.push(tint(new THREE.BoxGeometry(1.1, 0.55, 0.55).translate(MX + 0.1, MH + 0.55, MZ), 0x7a8088));
  steel.push(beam(V(MX + 0.5, MH + 0.6, MZ), V(MX + 3.4, MH + 0.75, MZ), 0.09));
  col.push(tint(new THREE.BoxGeometry(2.1, 1.35, 0.05).translate(MX + 3.5, MH + 0.85, MZ), RED));
  const blades = [new THREE.CylinderGeometry(0.22, 0.22, 0.45, 10).rotateZ(Math.PI / 2)];
  for (let i = 0; i < 18; i++) blades.push(new THREE.BoxGeometry(0.03, 1.35, 0.42).rotateY(0.45).translate(0, 1.55, 0).rotateX(i / 18 * Math.PI * 2));
  for (let i = 0; i < 6; i++) blades.push(new THREE.BoxGeometry(0.04, 0.9, 0.04).translate(0, 0.65, 0).rotateX(i / 6 * Math.PI * 2));
  blades.push(new THREE.TorusGeometry(2.24, 0.035, 4, 40).rotateY(Math.PI / 2), new THREE.TorusGeometry(0.88, 0.03, 4, 24).rotateY(Math.PI / 2));
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x9ea6ae, metalness: 0.6, roughness: 0.45 });
  const wheel = new THREE.Mesh(merge(blades), steelMat); wheel.position.set(X + MX - 0.7, Y + MH + 0.58, Z + MZ); wheel.castShadow = true; grp.add(wheel);
  // put it together: one mesh per material
  const add = (list, mat, shadow = true) => { const m = new THREE.Mesh(merge(list).translate(X, Y, Z), mat); m.castShadow = shadow; m.receiveShadow = true; grp.add(m); return m; };
  add(col, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.05 }));
  add(chrome, new THREE.MeshStandardMaterial({ color: 0xe8ecf0, metalness: 1, roughness: 0.16 }));
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x24313b, roughness: 0.12, metalness: 0.5, emissive: 0xffc27a, emissiveIntensity: 0.05 });
  add(glass, glassMat, false);
  add(steel, steelMat);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff1d6, toneMapped: false });
  add(lamp, lampMat, false);
  // light falling on the sand from the windows, the door and the canopy after dark
  const pools = [], soft = TX.soft();
  for (const zz of [-6, -3, 3, 6]) pools.push(new THREE.PlaneGeometry(4, 3).rotateX(-Math.PI / 2).translate(-r - 1.8, 0.05, zz));
  pools.push(new THREE.PlaneGeometry(4.5, 4.5).rotateX(-Math.PI / 2).translate(-r - 2.4, 0.06, 0), new THREE.PlaneGeometry(10, 8.5).rotateX(-Math.PI / 2).translate(CX, 0.32, CZ));
  const poolMat = new THREE.MeshBasicMaterial({ map: soft, color: 0xffc888, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const pool = new THREE.Mesh(merge(pools).translate(X, Y, Z), poolMat); pool.renderOrder = 2; grp.add(pool);
  let t = 0, chase = 0;
  return {
    setTime(T) {
      const k = T.lamps || 0;
      glassMat.emissiveIntensity = k > 0.5 ? 2.2 : k > 0 ? 1.1 : 0.05;
      signMat.emissiveIntensity = k > 0.5 ? 2.6 : k > 0 ? 1.5 : 0;
      eatsMat.emissiveIntensity = k > 0.5 ? 2.2 : k > 0 ? 1.3 : 0;
      lampMat.color.setRGB(1, 0.94, 0.84).multiplyScalar(k > 0.5 ? 2.6 : k > 0 ? 1.4 : 0.7);
      poolMat.opacity = k > 0.5 ? 0.75 : k > 0 ? 0.28 : 0; pool.visible = k > 0;
    },
    update(dt) {
      t += dt;
      wheel.rotation.x += dt * (2.4 + 1.3 * Math.sin(t * 0.23) + 0.6 * Math.sin(t * 0.71));
      if ((chase += dt) > 0.45) { chase = 0; eatsMat.emissiveMap = eatsMat.emissiveMap === es.a ? es.b : es.a; }
    },
  };
}
export function buildCanyon(grp, { ground = () => 0, keepOut = () => false } = {}) {
  const r = rng(404), walls = [];
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, envMapIntensity: 0.45 });
  const put = (g, x, z, sink = 2) => { g.translate(x, ground(x, z) - sink, z); g.computeVertexNormals(); return g; };
  // the canyon walls: a row of long buttes each side, a taller row behind, the inner foot never nearer the field than 200 m
  for (const side of [-1, 1]) {
    for (let z = -560 + r() * 80; z < 1750;) {
      const R = 40 + r() * 55, H = 60 + r() * 100, sx = 0.8 + r() * 0.35, sz = 1.3 + r() * 1.5, x = side * (200 + R * 1.75 * sx + r() * 110), rot = (r() - 0.5) * 0.5;
      if (side > 0 && Math.abs(z - ARCH.z) < R * sz * 1.75 + 70) { z += 40; continue; }
      walls.push(put(butte(R, H, sx, sz, rot, walls.length + 1), x, z));
      z += R * sz * 1.5 + 20 + r() * 110;
    }
    for (let z = -700 + r() * 150; z < 2000;) {
      const R = 70 + r() * 80, H = 110 + r() * 120, sz = 1.2 + r() * 1.2, x = side * (500 + r() * 220);
      walls.push(put(butte(R, H, 0.9 + r() * 0.3, sz, (r() - 0.5) * 0.6, walls.length + 1), x, z));
      z += R * sz * 1.6 + 60 + r() * 160;
    }
  }
  const nWalls = walls.length;
  walls.push(put(archGeo(44, 60), ARCH.x, ARCH.z, 0));
  for (const s of [-1, 1]) walls.push(put(butte(17, 10, 1, 1.2, 0, 200 + s), ARCH.x, ARCH.z + s * 45, 1));
  const geo = merge(walls.map((g, i) => paint(g, 500 + i, i >= nWalls ? 0.55 : 0)));
  footBlend(geo, ground);
  const wm = new THREE.Mesh(geo, rockMat); grp.add(wm);

  // hoodoos in groups between the field and the walls
  const spots = [];
  for (let c = 0; spots.length < 80 && c < 400; c++) {
    const side = c % 2 ? 1 : -1, cx = side * (165 + r() * 40), cz = -380 + r() * 1900;
    if (keepOut(cx, cz, 22)) continue;
    const n = 4 + Math.floor(r() * 8);
    for (let k = 0; k < n && spots.length < 80; k++) {
      const a = r() * 6.28, d = 4 + r() * 22, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (!keepOut(x, z, 4)) spots.push([x, z, 9 + r() * r() * 20, 1.9 + r() * 1.9]);
    }
  }
  const hm = new THREE.InstancedMesh(hoodooGeo(), rockMat, spots.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  spots.forEach(([x, z, h, w], i) => {
    hm.setMatrixAt(i, m.compose(v.set(x, ground(x, z) - 0.4, z), q.setFromEuler(e.set((r() - 0.5) * 0.08, r() * 6.3, (r() - 0.5) * 0.08)), sc.set(w, h, w * (0.8 + r() * 0.4))));
    hm.setColorAt(i, col.setScalar(0.88 + r() * 0.2));
  });
  grp.add(hm);
  const shop = diner(grp, ground);
  return { walls: wm, hoodoos: hm, setTime: shop.setTime, update: shop.update };
}
