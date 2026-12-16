// Things to smash on the landing field: crates, barrels, explosive barrels, tyres, cones, junk cars.
import * as THREE from '../vendor/three.min.js';
import * as TX from './textures.js';
import { PROPS } from './data.js';
import { rng, merge, tint } from './geo.js';
import { GR, groups } from './world.js';
import { junkCarGeo, paintShader } from './car.js';

// where everything stands: clusters that get further apart down the field
// in the snow, crates are wrapped presents and the bowling pins are snowmen; in the city (see SKIN below) the crates
// are cardboard boxes, the junk cars are taxis and the pins glow
const SWAP = { snow: { crate: 'gift', pin: 'snowman' } };
export function propLayout(arena = 'desert') {
  const r = rng(77), out = [], sw = SWAP[arena] || {};
  const add = (type, x, y, z, ry = 0, set = -1) => out.push({ type: sw[type] || type, x, y: type === 'pin' && sw.pin ? y - 0.02 : y, z, ry, set });
  const kinds = ['crates', 'barrels', 'junk', 'boom', 'pins', 'wall', 'cones', 'junk2', 'barrels', 'boom', 'crates', 'tires'];
  let sets = 0;
  for (let k = 0; ; k++) {
    const z0 = 16 + 9 * k ** 1.45;
    if (z0 > 1000) break;
    const kind = kinds[k % kinds.length], xo = (r() - 0.5) * 2.4;
    if (kind === 'crates') {
      for (let row = 0; row < 3; row++) for (let i = 0; i < 3 - row; i++) add('crate', xo + (i - (2 - row) / 2) * 0.92, 0.45 + row * 0.9, z0, (r() - 0.5) * 0.1);
    } else if (kind === 'wall') {
      for (let row = 0; row < 2; row++) for (let i = 0; i < 4; i++) add('crate', (i - 1.5) * 0.92 + (row ? 0.25 : 0), 0.45 + row * 0.9, z0, 0);
    } else if (kind === 'barrels') {
      for (let i = 0; i < 6; i++) add(i === 4 ? 'boom' : 'barrel', xo + (i % 3 - 1) * 0.7, 0.46, z0 + Math.floor(i / 3) * 0.7, r() * 6);
    } else if (kind === 'boom') {
      add('boom', xo - 0.36, 0.46, z0); add('boom', xo + 0.36, 0.46, z0); add('boom', xo, 0.46, z0 + 0.64);
      add('crate', xo - 1.7, 0.45, z0 + 0.3, 0.3); add('crate', xo + 1.7, 0.45, z0 + 0.3, -0.2);
    } else if (kind === 'tires') {
      for (const sx of [-1, 1]) for (let j = 0; j < 4; j++) add('tire', xo + sx * 0.6, 0.155 + j * 0.31, z0, r() * 6);
    } else if (kind === 'pins') { // ten giant bowling pins, point towards the ramp
      for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) add('pin', xo * 0.4 + (i - row / 2) * 1.5, 0.95, z0 + row * 1.3, (r() - 0.5) * 0.5, sets);
      sets++;
    } else if (kind === 'cones') {
      for (let row = 0; row < 2; row++) for (let i = 0; i < 4; i++) add('cone', (i - 1.5) * 2 + (row ? 1 : 0), 0.35, z0 + row * 3);
    } else if (kind === 'junk') {
      add('junk', xo, 0.66, z0, Math.PI / 2 + (r() - 0.5) * 0.3);
      add('tire', xo + 2.6, 0.155, z0 - 1); add('tire', xo + 2.6, 0.465, z0 - 1);
    } else if (kind === 'junk2') {
      const ry = Math.PI / 2 + (r() - 0.5) * 0.2;
      add('junk', xo, 0.66, z0, ry); add('junk', xo + 0.1, 1.97, z0, ry + 0.06);
    }
    if (k % 2) add('cone', 6 + r() * 2, 0.35, z0 + r() * 3);
    else add('cone', -6 - r() * 2, 0.35, z0 + r() * 3);
  }
  return out;
}

function coneGeo() {
  const cone = new THREE.ConeGeometry(0.2, 0.62, 16, 12, true).translate(0, 0.02, 0);
  const p = cone.attributes.position, col = [], o = new THREE.Color(0xff6412), w = new THREE.Color(0xf4f4f4);
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), c = y > 0.0 && y < 0.13 ? w : o; col.push(c.r, c.g, c.b); }
  cone.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return merge([cone, tint(new THREE.BoxGeometry(0.46, 0.06, 0.46).translate(0, -0.32, 0), 0xd9520c)]);
}
// a giant bowling pin (1.9 m), centred on its middle so it matches the physics body; red bands round the neck
function pinGeo() {
  const key = [[0.001, 0], [0.13, 0], [0.21, 0.1], [0.275, 0.3], [0.302, 0.56], [0.282, 0.8], [0.215, 1.04], [0.128, 1.24], [0.114, 1.36], [0.138, 1.52], [0.16, 1.68], [0.148, 1.8], [0.098, 1.875], [0.001, 1.9]];
  const curve = new THREE.SplineCurve(key.map(([x, y]) => new THREE.Vector2(x, y))), fine = curve.getSpacedPoints(400);
  // a light profile, plus rows right at the edges of the two red bands so they stay crisp
  const edges = [1.2, 1.27, 1.34, 1.41], red = y => (y > 1.2 && y < 1.27) || (y > 1.34 && y < 1.41);
  const xAt = y => { for (let i = 1; i < fine.length; i++) if (fine[i].y >= y) { const a = fine[i - 1], b = fine[i], t = (y - a.y) / (b.y - a.y || 1); return a.x + (b.x - a.x) * t; } return 0.001; };
  const pts = curve.getSpacedPoints(40).filter(v => edges.every(e => Math.abs(v.y - e) > 0.02));
  for (const e of edges) for (const d of [-0.001, 0.001]) pts.push(new THREE.Vector2(xAt(e + d), e + d));
  pts.sort((a, b) => a.y - b.y);
  const geo = new THREE.LatheGeometry(pts, 16).translate(0, -0.95, 0);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3), w = new THREE.Color(0xf6f3ec), rc = new THREE.Color(0xd3202c);
  for (let i = 0; i < p.count; i++) { const c = red(p.getY(i) + 0.95) ? rc : w; col.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
// a taxi: the junk car with a lit sign on the roof (the paint shader adds the black band down the sides)
function taxiGeo() {
  const g = junkCarGeo(5); g.computeBoundingBox();
  const bb = g.boundingBox, top = bb.max.y, sign = [];
  sign.push(tint(new THREE.BoxGeometry(0.62, 0.2, 0.26).translate(0, top + 0.1, -0.15), 0xfff3c8));
  sign.push(tint(new THREE.BoxGeometry(0.5, 0.04, 0.2).translate(0, top + 0.005, -0.15), 0x222226));
  const out = merge([g, ...sign]), n = out.attributes.position.count, rest = new Float32Array(n * 3);
  rest.set(g.attributes.aRest.array); // the sign keeps a rest position of zero: no band, no rust on it
  out.setAttribute('aRest', new THREE.BufferAttribute(rest, 3));
  return out;
}
// parts that keep their own colour on an instanced prop (the instance colour tints the rest)
function own(geo, on = 1) { const g = geo.index ? geo.toNonIndexed() : geo; g.setAttribute('aOwn', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(on), 1)); return g; }
// merge() keeps positions, normals, uvs and colours; this carries the aOwn flags across too
function mergeOwn(list) {
  const geos = list.map(g => g.index ? g.toNonIndexed() : g), out = merge(geos), own = [];
  for (const g of geos) { const a = g.attributes.aOwn, n = g.attributes.position.count; for (let i = 0; i < n; i++) own.push(a ? a.getX(i) : 0); }
  out.setAttribute('aOwn', new THREE.BufferAttribute(new Float32Array(own), 1));
  return out;
}
function ownColour(mat) {
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aOwn;')
      .replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.rgb *= instanceColor.rgb;', 'vColor.rgb *= mix(instanceColor.rgb, vec3(1.0), aOwn);'));
  };
  mat.customProgramCacheKey = () => 'own';
  return mat;
}
// a present: wrapping paper (tinted per gift) with a gold ribbon both ways round and a bow on top
function giftGeo() {
  const box = own(new THREE.BoxGeometry(0.9, 0.9, 0.9), 0), rib = [];
  rib.push(new THREE.BoxGeometry(0.916, 0.916, 0.16), new THREE.BoxGeometry(0.16, 0.916, 0.916));
  for (const a of [-1, 1]) rib.push(new THREE.TorusGeometry(0.12, 0.035, 6, 14).rotateY(Math.PI / 2).rotateZ(a * 0.75).translate(a * 0.1, 0.52, 0));
  rib.push(new THREE.SphereGeometry(0.06, 8, 6).translate(0, 0.47, 0));
  const ribbon = rib.map(g => { const t = tint(g, 0xffcf3f); const uv = new Float32Array(t.attributes.position.count * 2).fill(0.02); t.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return own(t); });
  return mergeOwn([tint(box, 0xffffff), ...ribbon]);
}
// a snowman, centred on its middle like the physics body: three balls of snow, coal eyes and buttons,
// a carrot nose and stick arms, a black hat, and a scarf that takes the instance colour; it faces the ramp (-z)
function snowmanGeo() {
  const W = 0xf6f9fc, COAL = 0x1c1d22, P = [];
  P.push(own(tint(new THREE.SphereGeometry(0.46, 16, 12).translate(0, -0.47, 0), W)));
  P.push(own(tint(new THREE.SphereGeometry(0.34, 14, 10).translate(0, 0.14, 0), W)));
  P.push(own(tint(new THREE.SphereGeometry(0.25, 14, 10).translate(0, 0.6, 0), W)));
  P.push(own(tint(new THREE.CylinderGeometry(0.15, 0.16, 0.26, 12).translate(0, 0.9, 0), COAL)));
  P.push(own(tint(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 14).translate(0, 0.78, 0), COAL)));
  P.push(own(tint(new THREE.CylinderGeometry(0.162, 0.162, 0.05, 12).translate(0, 0.815, 0), 0xc4232d)));
  P.push(own(tint(new THREE.ConeGeometry(0.045, 0.22, 8).rotateX(-Math.PI / 2).translate(0, 0.6, -0.33), 0xff7a12)));
  for (const x of [-0.085, 0.085]) P.push(own(tint(new THREE.SphereGeometry(0.03, 6, 4).translate(x, 0.67, -0.225), COAL)));
  for (const [y, z] of [[0.26, -0.31], [0.12, -0.34], [-0.02, -0.33]]) P.push(own(tint(new THREE.SphereGeometry(0.035, 6, 4).translate(0, y, z), COAL)));
  for (const a of [-1, 1]) P.push(own(tint(new THREE.CylinderGeometry(0.022, 0.03, 0.62, 5).rotateZ(a * 1.05).translate(a * 0.55, 0.32, 0), 0x5a3a22)));
  P.push(own(tint(new THREE.TorusGeometry(0.235, 0.065, 8, 20).rotateX(Math.PI / 2).translate(0, 0.4, 0), 0xffffff), 0));
  P.push(own(tint(new THREE.BoxGeometry(0.12, 0.34, 0.06).rotateZ(0.15).translate(0.13, 0.25, -0.22), 0xffffff), 0)); // scarf tail
  return mergeOwn(P);
}
// gift wrap: white paper with soft diagonal stripes, so the instance colour shows through as two shades
let wrapTex = null;
const wrap = () => wrapTex || (wrapTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); g.fillStyle = 'rgba(0,0,0,.16)';
  for (let k = -128; k < 256; k += 32) { g.beginPath(); g.moveTo(k + 8, 0); g.lineTo(k + 20, 0); g.lineTo(k + 20 - 128, 128); g.lineTo(k + 8 - 128, 128); g.fill(); }
  g.fillStyle = '#fff'; g.fillRect(0, 0, 8, 8);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
})());

let assets = null;
export function propAssets() {
  if (assets) return assets;
  const cap = new THREE.MeshStandardMaterial({ color: 0x3a3d44, metalness: 0.6, roughness: 0.45 });
  const barrel = new THREE.CylinderGeometry(0.31, 0.31, 0.92, 20);
  assets = {
    geo: { crate: new THREE.BoxGeometry(0.9, 0.9, 0.9), barrel, boom: barrel, tire: new THREE.TorusGeometry(0.32, 0.155, 10, 24).rotateX(Math.PI / 2), cone: coneGeo(), junk: junkCarGeo(), pin: pinGeo(), gift: giftGeo(), snowman: snowmanGeo() },
    mat: {
      crate: new THREE.MeshStandardMaterial({ map: TX.crate(), roughness: 0.85 }),
      barrel: [new THREE.MeshStandardMaterial({ map: TX.barrel(false), metalness: 0.35, roughness: 0.42 }), cap, cap],
      boom: [new THREE.MeshStandardMaterial({ map: TX.barrel(true), metalness: 0.3, roughness: 0.42 }), cap, cap],
      tire: new THREE.MeshStandardMaterial({ color: 0x1e1e22, roughness: 0.88 }),
      cone: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }),
      pin: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0, envMapIntensity: 1.2 }),
      gift: ownColour(new THREE.MeshStandardMaterial({ map: wrap(), vertexColors: true, roughness: 0.42, metalness: 0.05 })),
      snowman: ownColour(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, envMapIntensity: 0.8 })),
      junk: paintShader(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.35 }), { rust: 0.38, rustCol: 0xd8823f, rustScale: 1.6, W: 1.8, H: 0.62 }),
      // the city's skins (SKIN): kraft boxes, yellow cabs, and pins whose red bands glow
      crate_city: new THREE.MeshStandardMaterial({ map: TX.cardboard(), roughness: 0.92 }),
      junk_city: paintShader(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3 }), { rust: 0.1, rustCol: 0xa0602f, rustScale: 1.6, W: 1.8, H: 0.62, band: 0x18181c, bandY: [0.02, 0.11] }),
      crate_air: new THREE.MeshStandardMaterial({ map: TX.cargoCase(), roughness: 0.35, metalness: 0.55, envMapIntensity: 1.1 }),
      pin_city: glowBands(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0, envMapIntensity: 1.2, emissive: 0xff2a7a, emissiveIntensity: 1.6 })),
    },
  };
  assets.geo.junk_city = taxiGeo();
  return assets;
}
// only the coloured bands of a pin glow (white has a high green channel, the red bands almost none)
function glowBands(mat) {
  mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= smoothstep(0.5, 0.1, vColor.g);'); };
  mat.customProgramCacheKey = () => 'glow-bands';
  return mat;
}
// how bright the glowing props are: follows the time of day
export function propGlow(k) { propAssets().mat.pin_city.emissiveIntensity = 0.6 + k * 0.5; }
const SKIN = { city: { crate: 1, junk: 1, pin: 1 }, air: { crate: 1 } };
const skinned = (A, kind, t, arena) => (SKIN[arena] && SKIN[arena][t] && A[kind][t + '_' + arena]) || A[kind][t];

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _z = new THREE.Vector3(0, 0, 0), _y = new THREE.Vector3(0, 1, 0);
const RUST = ['#46657a', '#6e5f42', '#4b6847', '#8a3a2c', '#5f5a52', '#7d6f52', '#3d4b6b'];
const TAXI = ['#f7c21b', '#f2b90f', '#ffcc29', '#f5bd12', '#efb20c'];
export const PAPER = ['#d8202c', '#1f9a4c', '#2a63d6', '#8d3fd8', '#e8457f', '#0fa3a3', '#f2f0ea'];
const SCARF = ['#d8202c', '#1f9a4c', '#2a63d6', '#ff9f0a', '#8d3fd8'];

export class Props {
  constructor(scene, arena = 'desert') {
    const A = propAssets();
    this.scene = scene; this.arena = arena;
    this.layout = propLayout(arena);
    const counts = {};
    for (const L of this.layout) counts[L.type] = (counts[L.type] || 0) + 1;
    this.meshes = {};
    for (const t in counts) {
      const m = new THREE.InstancedMesh(skinned(A, 'geo', t, arena), skinned(A, 'mat', t, arena), counts[t]);
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
      scene.add(m); this.meshes[t] = m;
    }
    const idx = {}, c = new THREE.Color(), r = rng(3);
    this.list = this.layout.map(L => {
      const i = idx[L.type] = (idx[L.type] ?? -1) + 1;
      if (L.type === 'junk') this.meshes.junk.setColorAt(i, c.set(arena === 'city' ? TAXI[Math.floor(r() * TAXI.length)] : RUST[Math.floor(r() * RUST.length)]));
      if (L.type === 'gift') this.meshes.gift.setColorAt(i, c.set(PAPER[Math.floor(r() * PAPER.length)]));
      if (L.type === 'snowman') this.meshes.snowman.setColorAt(i, c.set(SCARF[Math.floor(r() * SCARF.length)]));
      return { ...L, i, mesh: this.meshes[L.type], spec: PROPS[L.type], body: null, alive: true, hit: false, down: false, vx: 0, vy: 0, vz: 0 };
    });
    this.pins = this.list.filter(p => p.type === 'pin' || p.type === 'snowman');
    this.armed = false;
    this.reset();
  }
  // back to the starting layout, without physics
  reset() {
    for (const p of this.list) {
      p.alive = true; p.hit = false; p.down = false; p.body = null; p.vx = p.vy = p.vz = 0; p.burstT = 0;
      p.mesh.setMatrixAt(p.i, _m.compose(_p.set(p.x, p.y, p.z), _q.setFromAxisAngle(_y, p.ry), _s));
    }
    for (const t in this.meshes) this.meshes[t].instanceMatrix.needsUpdate = true;
    this.armed = false;
  }
  spawn(rw, R) {
    const filter = GR.GROUND | GR.CAR | GR.PROP | GR.DEBRIS | GR.DUMMY;
    for (const p of this.list) {
      _q.setFromAxisAngle(_y, p.ry);
      const b = rw.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }).setLinearDamping(0.05).setAngularDamping(0.25));
      if (p.type === 'pin') { // a fat belly and a thin neck: heavy at the bottom like the real thing
        const f = groups(GR.PROP, filter);
        rw.createCollider(R.ColliderDesc.cylinder(0.42, 0.28).setTranslation(0, -0.45, 0).setMass(p.spec.mass * 0.8).setFriction(0.5).setRestitution(0.3).setCollisionGroups(f), b);
        rw.createCollider(R.ColliderDesc.capsule(0.38, 0.14).setTranslation(0, 0.42, 0).setMass(p.spec.mass * 0.2).setFriction(0.5).setRestitution(0.3).setCollisionGroups(f), b);
        p.body = b; continue;
      }
      if (p.type === 'snowman') { // three balls of snow, most of the weight in the bottom one
        const f = groups(GR.PROP, filter);
        for (const [rad, y, k] of [[0.46, -0.47, 0.6], [0.34, 0.14, 0.28], [0.25, 0.6, 0.12]]) rw.createCollider(R.ColliderDesc.ball(rad).setTranslation(0, y, 0).setMass(p.spec.mass * k).setFriction(0.5).setRestitution(0.15).setCollisionGroups(f), b);
        p.body = b; continue;
      }
      let C;
      switch (p.type) {
        case 'crate': case 'gift': C = R.ColliderDesc.cuboid(0.45, 0.45, 0.45); break;
        case 'barrel': case 'boom': C = R.ColliderDesc.cylinder(0.46, 0.31); break;
        case 'tire': C = R.ColliderDesc.cylinder(0.155, 0.47); break;
        case 'cone': C = R.ColliderDesc.cone(0.34, 0.22); break;
        default: C = R.ColliderDesc.cuboid(0.9, 0.65, 2.0);
      }
      C.setMass(p.spec.mass).setFriction(0.7).setRestitution(p.type === 'tire' ? 0.45 : 0.12).setCollisionGroups(groups(GR.PROP, filter));
      rw.createCollider(C, b);
      p.body = b;
    }
  }
  // after each physics step: which props just got hit hard enough to count
  detect(dt, g, onHit) {
    for (const p of this.list) {
      if (!p.body || !p.alive) continue;
      if (p.body.isSleeping()) { p.vx = p.vy = p.vz = 0; continue; }
      const v = p.body.linvel();
      const dv = Math.hypot(v.x - p.vx, v.y - p.vy + g * dt, v.z - p.vz);
      p.vx = v.x; p.vy = v.y; p.vz = v.z;
      if (this.armed && !p.hit && dv > p.spec.thr) { p.hit = true; onHit(p, dv); }
    }
  }
  // pins that have toppled since the last call: onDown(pin, downInSet, setSize)
  pinCheck(onDown) {
    for (const p of this.pins) {
      if (p.down || !p.body || !p.alive) continue;
      const q = p.body.rotation(), upY = 1 - 2 * (q.x * q.x + q.z * q.z), t = p.body.translation();
      if (upY < 0.55 || t.y < 0.5) {
        p.down = true;
        let n = 0, m = 0; for (const o of this.pins) if (o.set === p.set) { m++; if (o.down) n++; }
        onDown(p, n, m);
      }
    }
  }
  // count a pin or snowman as down without waiting for it to topple: [down in its set, set size]
  knock(p) {
    p.down = true;
    let n = 0, m = 0; for (const o of this.pins) if (o.set === p.set) { m++; if (o.down) n++; }
    return [n, m];
  }
  dispose() { for (const t in this.meshes) { this.scene.remove(this.meshes[t]); this.meshes[t].dispose(); } }
  sync() {
    for (const p of this.list) {
      if (!p.body || !p.alive || p.body.isSleeping()) continue;
      const t = p.body.translation(), q = p.body.rotation();
      p.mesh.setMatrixAt(p.i, _m.compose(_p.set(t.x, t.y, t.z), _q.set(q.x, q.y, q.z, q.w), _s));
      p.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  // every prop straight from its body (after a replay has moved the meshes about)
  syncAll() {
    for (const p of this.list) {
      if (!p.alive) p.mesh.setMatrixAt(p.i, _m.compose(_p.set(0, -50, 0), _q.identity(), _z));
      else if (p.body) { const t = p.body.translation(), q = p.body.rotation(); p.mesh.setMatrixAt(p.i, _m.compose(_p.set(t.x, t.y, t.z), _q.set(q.x, q.y, q.z, q.w), _s)); }
    }
    for (const t in this.meshes) this.meshes[t].instanceMatrix.needsUpdate = true;
  }
  remove(p, rw) {
    if (p.body) rw.removeRigidBody(p.body);
    p.body = null; p.alive = false;
    p.mesh.setMatrixAt(p.i, _m.compose(_p.set(0, -50, 0), _q.identity(), _z));
    p.mesh.instanceMatrix.needsUpdate = true;
  }
  drop() { for (const p of this.list) p.body = null; } // the physics world was freed
}

// a Christmas tree for the snowy garage: tiers of branches, a spiral of coloured bulbs and a gold star
export const XMAS_BULBS = ['#ff3b30', '#ffd60a', '#30d158', '#0a84ff', '#ff9f0a', '#ff4fa3'];
function xmasTree(bulbMat, starMat) {
  const g = new THREE.Group(), parts = [tint(new THREE.CylinderGeometry(0.2, 0.28, 1, 8).translate(0, 0.5, 0), 0x5b3e2c)];
  const tiers = [[1.55, 1.7, 0.7], [1.25, 1.55, 1.6], [0.95, 1.4, 2.45], [0.62, 1.2, 3.25]];
  for (const [rad, hh, y] of tiers) {
    parts.push(tint(new THREE.ConeGeometry(rad, hh, 12, 1, true).translate(0, y + hh / 2, 0), 0x245a36));
    parts.push(tint(new THREE.ConeGeometry(rad * 0.8, hh * 0.42, 12, 1, true).translate(0, y + hh * 0.79, 0), 0xf2f6fb));
  }
  const tree = new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }));
  tree.castShadow = tree.receiveShadow = true; g.add(tree);
  const n = 46, im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.075, 0), bulbMat, n), m = new THREE.Matrix4(), c = new THREE.Color();
  for (let i = 0; i < n; i++) { // wound round the tree from the bottom to near the top
    const t = i / n, y = 0.95 + t * 3.25, rad = 1.5 * (1 - t * 0.86) + 0.08, a = t * Math.PI * 2 * 5.3;
    im.setMatrixAt(i, m.makeTranslation(Math.cos(a) * rad, y, Math.sin(a) * rad)); im.setColorAt(i, c.set(XMAS_BULBS[i % XMAS_BULBS.length]));
  }
  g.add(im);
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.13 : 0.32; i ? shape.lineTo(Math.cos(a) * r, Math.sin(a) * r) : shape.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const star = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false }).translate(0, 0, -0.035), starMat);
  star.position.y = 4.72; g.add(star);
  return g;
}

// for the airfield's garage: a turbofan on its transport stand, and a baggage cart piled with suitcases
const B = (w, h, d, x, y, z, col, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); return tint(g.translate(x, y, z), col); };
function engineStandGeo() {
  const p = [], cy = 1.42, X = g => g.rotateZ(-Math.PI / 2); // the engine's axis along x, the wide intake end at +x
  p.push(tint(X(new THREE.CylinderGeometry(1.0, 0.9, 2.9, 28, 1, true)).translate(0, cy, 0), 0xe3e6ea));
  p.push(tint(X(new THREE.CylinderGeometry(0.86, 0.95, 2.8, 28, 1, true)).scale(-1, 1, 1).translate(0, cy, 0), 0x2b2f36)); // the inside, turned to face in
  p.push(tint(new THREE.TorusGeometry(0.98, 0.07, 8, 28).rotateY(Math.PI / 2).translate(1.45, cy, 0), 0xc4c8ce));       // the lip
  p.push(tint(new THREE.CircleGeometry(0.9, 28).rotateY(Math.PI / 2).translate(1.1, cy, 0), 0x30343b));
  for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2; p.push(tint(new THREE.BoxGeometry(0.03, 0.74, 0.13).rotateY(0.45).translate(0, 0.5, 0).rotateX(a).translate(1.12, cy, 0), 0xa4aab2)); } // fan blades
  p.push(tint(new THREE.ConeGeometry(0.27, 0.55, 18).rotateZ(-Math.PI / 2).translate(1.36, cy, 0), 0xeef0f3));          // spinner
  p.push(tint(new THREE.ConeGeometry(0.5, 1.1, 20).rotateZ(Math.PI / 2).translate(-1.95, cy, 0), 0x6c7179));            // exhaust cone
  p.push(tint(new THREE.CircleGeometry(0.86, 24).rotateY(-Math.PI / 2).translate(-1.4, cy, 0), 0x1d1f24));
  for (const x of [-0.85, 0.75]) { // the cradle: yellow saddles on a frame with castors
    p.push(B(0.2, 0.62, 1.5, x, 0.62, 0, 0xf2c230), B(0.22, 0.12, 1.9, x, 0.28, 0, 0xe0ad1c));
    for (const z of [-0.7, 0.7]) p.push(tint(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 12).rotateX(Math.PI / 2).translate(x, 0.13, z), 0x1d1e22));
  }
  for (const z of [-0.82, 0.82]) p.push(B(2.3, 0.12, 0.12, -0.05, 0.34, z, 0xe0ad1c));
  p.push(B(0.9, 0.08, 0.08, 1.6, 0.3, 0, 0x8a8f97)); // tow bar
  return merge(p);
}
function bagCartGeo() {
  const p = [], r = rng(57), BAGS = [0xd8202c, 0x0fa3a3, 0x1f2f5f, 0xf2b90f, 0x8d3fd8, 0xc8ccd2, 0x2f9e5a, 0xff6a1a];
  p.push(B(2.6, 0.12, 1.4, 0, 0.52, 0, 0x55606e));
  for (const x of [-1.27, 1.27]) for (const z of [-0.67, 0.67]) p.push(B(0.06, 0.55, 0.06, x, 0.85, z, 0x8a939e));
  for (const z of [-0.67, 0.67]) p.push(B(2.6, 0.05, 0.05, 0, 1.1, z, 0x8a939e));
  for (const x of [-0.95, 0.95]) for (const z of [-0.62, 0.62]) p.push(tint(new THREE.CylinderGeometry(0.21, 0.21, 0.13, 14).rotateX(Math.PI / 2).translate(x, 0.21, z * 1.1), 0x1d1e22));
  p.push(B(0.9, 0.06, 0.06, 1.7, 0.36, 0, 0x8a939e));
  let x = -1.05, k = 0;
  while (x < 1.05) { // suitcases: some standing, some lying down, a handle on each
    const stand = r() < 0.6, w = 0.32 + r() * 0.2, hgt = stand ? 0.55 + r() * 0.22 : 0.24 + r() * 0.06, d = stand ? 0.26 + r() * 0.06 : 0.5 + r() * 0.25, col = BAGS[k++ % BAGS.length];
    const z = (r() - 0.5) * 0.5, y0 = 0.58, dark = new THREE.Color(col).multiplyScalar(0.7).getHex();
    p.push(B(w, hgt, d, x + w / 2, y0 + hgt / 2, z, col));
    p.push(B(w * 0.98 + 0.01, hgt * 0.92, 0.02, x + w / 2, y0 + hgt / 2, z + d / 2, dark), B(0.05, 0.05, d * 0.5, x + w / 2, y0 + hgt + 0.04, z, 0x24262b));
    if (!stand) { const s = 0.3 + r() * 0.12; p.push(B(s, 0.2, 0.42, x + w / 2 + (r() - 0.5) * 0.1, y0 + hgt + 0.1, z, BAGS[k++ % BAGS.length])); } // a holdall on top
    x += w + 0.04;
  }
  return merge(p);
}

// a few props standing around the garage turntable, just for looks
export function pitDecor(parent, arena = 'desert', lights = null) {
  const A = propAssets(), g = new THREE.Group();
  const put = (t, x, y, z, ry = 0, col) => {
    let m; const geo = skinned(A, 'geo', t, arena), mat = skinned(A, 'mat', t, arena);
    if (col) { m = new THREE.InstancedMesh(geo, mat, 1); m.setMatrixAt(0, new THREE.Matrix4()); m.setColorAt(0, new THREE.Color(col)); } // takes a colour like the props on the field
    else m = new THREE.Mesh(geo, mat);
    m.position.set(x, y + 0.12, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; g.add(m);
    return m;
  };
  if (arena === 'snow') {
    // the garage camera looks along (-0.83, -0.55): the tree stands behind the car, presents under it, a snowman to one side
    const tree = xmasTree(lights.bulb, lights.star); tree.position.set(-6.6, 0.12, 0.6); g.add(tree);
    put('gift', -5.2, 0.45, -0.9, 0.3, PAPER[0]); put('gift', -5.5, 0.45, 1.9, -0.25, PAPER[1]); put('gift', -4.9, 0.45, 0.6, 0.6, PAPER[2]);
    const small = put('gift', -5.25, 1.12, -0.75, 0.9, PAPER[4]); small.scale.setScalar(0.5); small.position.y = 0.12 + 0.9 + 0.225;
    put('snowman', -5.4, 0.93, 4.1, -0.6, SCARF[0]);
    put('barrel', -2.3, 0.46, -5.7, 0.3); put('boom', -1.5, 0.46, -6.2, 1.1);
    put('cone', 1.2, 0.35, -6.6); put('cone', 4.6, 0.35, -5.0); put('cone', -7.2, 0.35, -2.6);
    parent.add(g);
    return g;
  }
  if (arena === 'air') {
    // an engine on its stand behind the car (its fan turned to the camera), a baggage cart off to the right, cargo cases and cones
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35, envMapIntensity: 1, side: THREE.DoubleSide });
    const eng = new THREE.Mesh(engineStandGeo(), mat); eng.position.set(-6.8, 0.12, 0.9); eng.rotation.y = -0.85; eng.castShadow = eng.receiveShadow = true; g.add(eng);
    const cart = new THREE.Mesh(bagCartGeo(), mat); cart.position.set(-2.6, 0.12, -6.4); cart.rotation.y = 0.55; cart.castShadow = cart.receiveShadow = true; g.add(cart);
    put('crate', -5.4, 0.45, 4.2, 0.2); put('crate', -6.2, 0.45, 4.9, -0.15); put('crate', -5.8, 1.35, 4.55, 0.45);
    put('cone', 1.2, 0.35, -6.6); put('cone', 4.6, 0.35, -5.0); put('cone', -8.4, 0.35, -2.2); put('cone', -4.2, 0.35, 6.8);
    parent.add(g);
    return g;
  }
  if (arena === 'city') {
    // a cab parked behind the car, boxes and tyres stacked by it, cones and barrels about
    put('junk', -6.4, 0.66, 1.2, 0.35, TAXI[0]);
    for (let j = 0; j < 4; j++) put('tire', -5.6, 0.155 + j * 0.31, -2.6, j);
    put('crate', -5.2, 0.45, 4.6, 0.2); put('crate', -6.1, 0.45, 5.1, -0.15); put('crate', -5.6, 1.35, 4.85, 0.45);
    put('barrel', -2.3, 0.46, -5.7, 0.3); put('boom', -1.5, 0.46, -6.2, 1.1);
    put('cone', 1.2, 0.35, -6.6); put('cone', 4.6, 0.35, -5.0); put('cone', -7.6, 0.35, -1.2);
    parent.add(g);
    return g;
  }
  // the garage camera looks along (-0.83, -0.55): stacks behind the car, crates and cones off to the sides
  for (let j = 0; j < 4; j++) put('tire', -5.9, 0.155 + j * 0.31, -0.2, j);
  for (let j = 0; j < 3; j++) put('tire', -6.3, 0.155 + j * 0.31, 0.75, j + 2);
  put('barrel', -2.3, 0.46, -5.7, 0.3); put('boom', -1.5, 0.46, -6.2, 1.1); put('barrel', -3.1, 0.46, -6.3, 2);
  put('crate', -5.6, 0.45, 3.6, 0.2); put('crate', -6.3, 0.45, 4.3, -0.1); put('crate', -5.9, 1.35, 3.95, 0.5);
  put('cone', 1.2, 0.35, -6.6); put('cone', 4.6, 0.35, -5.0); put('cone', -7.2, 0.35, -2.6);
  parent.add(g);
  return g;
}
