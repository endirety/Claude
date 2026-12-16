// Boost models on the car: a roof rocket, a bundle of TNT, bouncy tyres and a lucky horseshoe.
// They sit on the car's panels, so they fly off with them. The TNT and the rocket are parts of the car too:
// the TNT vanishes when it goes off and the spent rocket falls away, and the replay rewinds both.
import * as THREE from '../vendor/three.min.js';
import * as TX from './textures.js';
import { merge, tint } from './geo.js';

const HP = Math.PI / 2, TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const R = Math.random;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// the rocket's flame: a fat orange cone round a hot yellow core; brighter than white when the bloom pass is on
const RF_MATS = [], RF_COL = [0xff4208, 0xffd27a], RF_K = [0.3, 1]; // how much of the bloom boost each cone takes
let hdr = 1, sparkMat = null, labelTex = null;
export function setBoostHdr(k) {
  hdr = k;
  RF_MATS.forEach((m, i) => m.color.set(RF_COL[i]).multiplyScalar(1 + (k - 1) * RF_K[i])); // the outer cone stays orange, the core glows
  if (sparkMat) sparkMat.color.set(0xffc061).multiplyScalar(k);
}
function rocketFlame(r, len) {
  if (!RF_MATS.length) {
    for (const c of RF_COL) RF_MATS.push(new THREE.MeshBasicMaterial({ color: c, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false }));
    setBoostHdr(hdr);
  }
  const g = new THREE.Group();
  [[r, len, 0], [r * 0.52, len * 0.58, 1]].forEach(([rr, l, m]) => {
    const geo = new THREE.ConeGeometry(rr, l, 16, 6, true).rotateX(-HP).translate(0, 0, -l / 2);
    const p = geo.attributes.position, col = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) { const t = clamp(-p.getZ(i) / l, 0, 1); col.set([1, 1, 1, (1 - t) ** 1.3], i * 4); }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const fm = new THREE.Mesh(geo, RF_MATS[m]); fm.renderOrder = 7; fm.frustumCulled = false;
    g.add(fm);
  });
  g.visible = false;
  return g;
}

// the label on the dynamite
function tntLabel() {
  if (labelTex) return labelTex;
  const c = document.createElement('canvas'); c.width = 128; c.height = 48;
  const g = c.getContext('2d');
  g.fillStyle = '#f3e7c6'; g.fillRect(0, 0, 128, 48);
  g.fillStyle = '#1b1712'; g.fillRect(0, 0, 128, 5); g.fillRect(0, 43, 128, 5);
  g.font = '34px "Lilita One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('TNT', 64, 26);
  labelTex = new THREE.CanvasTexture(c); labelTex.colorSpace = THREE.SRGBColorSpace;
  return labelTex;
}

// rocket pointing +z, centred on the origin: L long, sitting on legs h tall
function rocketGeo(L, h) {
  const r = 0.12, white = 0xf4f1ea, red = 0xd9261b, dark = 0x26272c, metal = 0x8a8f97;
  const z0 = -L / 2, zb = z0 + 0.08, bl = L * 0.6, ze = zb + bl, nl = L / 2 - ze;
  const parts = [];
  parts.push(tint(new THREE.CylinderGeometry(r, r, bl, 22).rotateX(HP).translate(0, 0, zb + bl / 2), white));
  for (const z of [zb + 0.12, ze - 0.1]) parts.push(tint(new THREE.CylinderGeometry(r + 0.005, r + 0.005, 0.055, 22, 1, true).rotateX(HP).translate(0, 0, z), red));
  // ogive nose
  const prof = [[r, 0], [r * 0.97, 0.22], [r * 0.85, 0.46], [r * 0.62, 0.7], [r * 0.3, 0.9], [0.001, 1]].map(([x, y]) => new THREE.Vector2(x, y * nl));
  parts.push(tint(new THREE.LatheGeometry(prof, 22).rotateX(HP).translate(0, 0, ze), red));
  // nozzle bell and a dark plate closing the back of the body
  parts.push(tint(new THREE.CylinderGeometry(0.07, 0.098, 0.1, 18, 1, true).rotateX(HP).translate(0, 0, z0 + 0.05), dark));
  parts.push(tint(new THREE.CircleGeometry(r, 22).rotateY(Math.PI).translate(0, 0, zb), dark));
  // four swept fins in an X
  const fin = new THREE.Shape();
  fin.moveTo(0.3, r - 0.01); fin.lineTo(-0.02, r - 0.01); fin.lineTo(-0.1, r + 0.17); fin.lineTo(0.07, r + 0.17); fin.closePath();
  const fg = new THREE.ExtrudeGeometry(fin, { depth: 0.016, bevelEnabled: false }).translate(0, 0, -0.008).rotateY(-HP);
  for (let k = 0; k < 4; k++) parts.push(tint(fg.clone().translate(0, 0, zb).rotateZ(Math.PI / 4 + k * HP), red));
  // straps and legs down to the roof
  for (const z of [zb + 0.24, ze - 0.24]) {
    parts.push(tint(new THREE.TorusGeometry(r + 0.01, 0.013, 6, 26).translate(0, 0, z), dark));
    for (const sx of [1, -1]) parts.push(tint(new THREE.BoxGeometry(0.035, h + 0.04, 0.04).translate(sx * r * 0.62, -r - h / 2 + 0.03, z), metal));
    parts.push(tint(new THREE.BoxGeometry(r * 2.2, 0.018, 0.07).translate(0, -r - h + 0.01, z), dark));
  }
  return merge(parts);
}

// five sticks taped together, a fuse curling out of the top; bottom of the bundle at y = -0.052
function tntGeo() {
  const red = 0xc6241b, tan = 0xe9d6a6, tape = 0x1d1c21, parts = [];
  for (const [y, z] of [[0, -0.105], [0, 0], [0, 0.105], [0.09, -0.0525], [0.09, 0.0525]]) {
    parts.push(tint(new THREE.CylinderGeometry(0.052, 0.052, 0.42, 14).rotateZ(HP).translate(0, y, z), red));
    parts.push(tint(new THREE.CylinderGeometry(0.044, 0.044, 0.43, 14).rotateZ(HP).translate(0, y, z), tan)); // paper ends
  }
  for (const x of [-0.13, 0.13]) parts.push(tint(new THREE.BoxGeometry(0.036, 0.205, 0.322).translate(x, 0.04, 0), tape));
  const fuse = new THREE.CatmullRomCurve3([V(0.02, 0.12, 0.01), V(0.05, 0.19, -0.02), V(0.11, 0.225, 0.01), V(0.155, 0.2, 0.05)]);
  parts.push(tint(new THREE.TubeGeometry(fuse, 18, 0.009, 6, false), 0x3c2c1c));
  return merge(parts);
}

// U-shaped lucky horseshoe on a little chrome stand, opening upwards; origin at the middle of the U
function shoeGeo() {
  const gap = TAU * 0.32, rr = 0.13, parts = [];
  parts.push(tint(new THREE.TorusGeometry(rr, 0.032, 10, 30, TAU - gap).rotateZ(HP + gap / 2), 0xffffff));
  for (const a of [HP + gap / 2, HP - gap / 2]) parts.push(tint(new THREE.BoxGeometry(0.07, 0.03, 0.074).translate(Math.cos(a) * rr, Math.sin(a) * rr + 0.012, 0), 0xffffff));
  for (let i = 0; i < 6; i++) { // nail holes
    const a = HP + gap / 2 + 0.35 + i * (TAU - gap - 0.7) / 5;
    parts.push(tint(new THREE.CylinderGeometry(0.009, 0.009, 0.07, 6).rotateX(HP).translate(Math.cos(a) * rr, Math.sin(a) * rr, 0), 0x6a4a10));
  }
  parts.push(tint(new THREE.CylinderGeometry(0.018, 0.03, 0.075, 12).translate(0, -rr - 0.06, 0), 0xc8ccd4));
  return merge(parts);
}

// put the boosts in list on a car (garage or run). Returns car.boost.
export function dressCar(car, list) {
  const S = car.S, F = car.F, has = id => list.includes(id);
  const B = { list: list.slice(), rocket: null, tnt: null, shoe: null, bouncy: has('bouncy'),
    tick() { if (B.tnt && B.tnt.spark.visible) { const s = 0.15 + R() * 0.1; B.tnt.spark.scale.set(s, s, s); } } };
  car.boost = B; car.boostKey = B.list.slice().sort().join(',');
  const part = n => car.parts.find(p => p.name === n);
  const roof = part('roof'), hood = part('hood'), trunk = part('trunk');
  const roofY = z => F.yTop(z) - 0.06 + F.cabH(z) + 0.016;
  const flatA = F.z0 + F.rs, flatB = F.z1 - F.fs;
  const mesh = (geo, mat, parent, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); car.geos.push(geo); return m; };

  // TNT: in the truck bed, on a long boot lid, or else on the back of the roof
  let tntRoofZ = null;
  if (has('tnt')) {
    const zb0 = -F.hl * 0.95, deck = (F.z0 - 0.05) - zb0;
    let parent = car.root, pos;
    if (S.bed) { const z = (F.z0 - 0.04 - F.hl * 0.96) / 2; pos = V(0, F.yTop(z) + 0.058, z); }
    else if (deck > 0.75) { const z = S.spoiler ? F.z0 - 0.26 : (F.z0 - 0.05 + zb0) / 2 + 0.05; pos = V(0, F.yTop(z) + 0.066, z); if (trunk) parent = trunk.obj; } // in front of a spoiler
    else { const z = flatA + 0.21; pos = V(0, roofY(z) + 0.053, z); parent = roof.obj; tntRoofZ = z; }
    const grp = new THREE.Group(); grp.position.copy(pos); parent.add(grp);
    mesh(tntGeo(), car.mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.02 })), grp);
    const lab = mesh(new THREE.PlaneGeometry(0.2, 0.075), car.mat(new THREE.MeshStandardMaterial({ map: tntLabel(), roughness: 0.7 })), grp, false);
    lab.position.set(0, 0.06, -0.163); lab.rotation.set(-0.38, Math.PI, 0);
    if (!sparkMat) { sparkMat = new THREE.SpriteMaterial({ map: TX.soft(), color: 0xffc061, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }); setBoostHdr(hdr); }
    const spark = new THREE.Sprite(sparkMat); spark.position.set(0.155, 0.2, 0.05); spark.scale.setScalar(0.18); spark.visible = false; spark.renderOrder = 8; grp.add(spark);
    B.tnt = { grp, spark, tip: spark.position, part: car.part('tnt', grp, { kind: 'gone', hp: Infinity }) };
  }

  // rocket: along the middle of the roof (on top of the surfboard on the van's rack, above the monster's light bar)
  if (has('rocket')) {
    const L = clamp(flatB - flatA + 0.3, 1.0, 1.32);
    let z = (flatA + flatB) / 2 - 0.05;
    if (tntRoofZ !== null) z = Math.max(z, tntRoofZ + 0.17 + 0.05 + L / 2);
    let base = roofY(z), h = S.lightbar ? 0.15 : 0.09;
    if (S.rack) { const za = F.z0 + 0.45, zb = F.z1 - F.fs - 0.05, zm = (za + zb) / 2; base = F.yTop(zm) - 0.06 + F.cabH(zm) + 0.26; h = 0.05; }
    const grp = new THREE.Group(); grp.position.set(0, base + h + 0.12, z); roof.obj.add(grp);
    mesh(rocketGeo(L, h), car.mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.12 })), grp);
    const flame = rocketFlame(0.15, 2.1); flame.position.z = -L / 2 - 0.02; grp.add(flame);
    car.rocketFlame = flame;
    B.rocket = { grp, flame, nozzle: V(0, 0, -L / 2 - 0.08), part: car.part('rocket', grp, { hp: Infinity, mass: 24, half: [0.17, 0.17, L / 2] }) };
  }

  // lucky horseshoe: a gold ornament on the bonnet
  if (has('lucky')) {
    let z = F.z1 + (F.hl * 0.95 - F.z1) * 0.6;
    if (S.scoop) z = Math.max(z, F.hl * 0.86);
    const sc = S.soft ? 1.25 : 1, grp = new THREE.Group(); grp.position.set(0, F.yTop(z) + 0.011 + 0.226 * sc, z); (hood ? hood.obj : car.root).add(grp);
    grp.scale.setScalar(sc);
    mesh(shoeGeo(), car.mat(new THREE.MeshStandardMaterial({ color: 0xffc43d, vertexColors: true, metalness: 1, roughness: 0.24, envMapIntensity: 1.4 })), grp);
    B.shoe = { grp };
  }

  // bouncy tyres: bright pink rubber
  if (car.rubber) {
    car.rubber.color.set(B.bouncy ? 0xff3d9e : 0x1c1c1f); car.rubber.roughness = B.bouncy ? 0.42 : 0.9;
  }
  return B;
}
// world position of a boost's effect point: the rocket nozzle or the end of the TNT's fuse
export function rocketNozzle(car, out) { const r = car.boost && car.boost.rocket; return r ? r.grp.localToWorld(out.copy(r.nozzle)) : null; }
export function fuseTip(car, out) { const t = car.boost && car.boost.tnt; return t ? t.grp.localToWorld(out.copy(t.tip)) : null; }
