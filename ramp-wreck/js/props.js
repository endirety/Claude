// Things to smash on the landing field: crates, barrels, explosive barrels, tyres, cones, junk cars.
import * as THREE from '../vendor/three.min.js';
import * as TX from './textures.js';
import { PROPS } from './data.js';
import { rng, merge, tint } from './geo.js';
import { GR, groups } from './world.js';

// where everything stands: clusters that get further apart down the field
export function propLayout() {
  const r = rng(77), out = [];
  const add = (type, x, y, z, ry = 0) => out.push({ type, x, y, z, ry });
  const kinds = ['crates', 'barrels', 'junk', 'boom', 'tires', 'wall', 'cones', 'junk2', 'barrels', 'boom', 'crates', 'tires'];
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
function junkGeo() {
  const parts = [], box = (w, h, d, x, y, z, c) => parts.push(tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c));
  box(1.8, 0.62, 4.0, 0, -0.2, 0, 0xffffff);
  box(1.62, 0.5, 1.9, 0, 0.36, -0.25, 0x30363d);
  box(1.5, 0.06, 1.7, 0, 0.63, -0.25, 0xd8d8d8);
  box(1.84, 0.18, 0.22, 0, -0.42, 2.02, 0x4a4a4a); box(1.84, 0.18, 0.22, 0, -0.42, -2.02, 0x4a4a4a);
  for (const x of [-0.8, 0.8]) for (const z of [-1.3, 1.3]) parts.push(tint(new THREE.CylinderGeometry(0.33, 0.33, 0.26, 14).rotateZ(Math.PI / 2).translate(x, -0.32, z), 0x18181a));
  return merge(parts);
}

let assets = null;
export function propAssets() {
  if (assets) return assets;
  const cap = new THREE.MeshStandardMaterial({ color: 0x3a3d44, metalness: 0.6, roughness: 0.45 });
  const barrel = new THREE.CylinderGeometry(0.31, 0.31, 0.92, 20);
  assets = {
    geo: { crate: new THREE.BoxGeometry(0.9, 0.9, 0.9), barrel, boom: barrel, tire: new THREE.TorusGeometry(0.32, 0.155, 10, 24).rotateX(Math.PI / 2), cone: coneGeo(), junk: junkGeo() },
    mat: {
      crate: new THREE.MeshStandardMaterial({ map: TX.crate(), roughness: 0.85 }),
      barrel: [new THREE.MeshStandardMaterial({ map: TX.barrel(false), metalness: 0.35, roughness: 0.42 }), cap, cap],
      boom: [new THREE.MeshStandardMaterial({ map: TX.barrel(true), metalness: 0.3, roughness: 0.42 }), cap, cap],
      tire: new THREE.MeshStandardMaterial({ color: 0x1e1e22, roughness: 0.88 }),
      cone: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }),
      junk: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.3 }),
    },
  };
  return assets;
}

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _z = new THREE.Vector3(0, 0, 0), _y = new THREE.Vector3(0, 1, 0);
const RUST = ['#8a4b2a', '#6d5a4a', '#7b3f2c', '#5d6b70', '#9c6a3a', '#5a4636'];

export class Props {
  constructor(scene) {
    const A = propAssets();
    this.layout = propLayout();
    const counts = {};
    for (const L of this.layout) counts[L.type] = (counts[L.type] || 0) + 1;
    this.meshes = {};
    for (const t in counts) {
      const m = new THREE.InstancedMesh(A.geo[t], A.mat[t], counts[t]);
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
      scene.add(m); this.meshes[t] = m;
    }
    const idx = {}, c = new THREE.Color(), r = rng(3);
    this.list = this.layout.map(L => {
      const i = idx[L.type] = (idx[L.type] ?? -1) + 1;
      if (L.type === 'junk') this.meshes.junk.setColorAt(i, c.set(RUST[Math.floor(r() * RUST.length)]));
      return { ...L, i, mesh: this.meshes[L.type], spec: PROPS[L.type], body: null, alive: true, hit: false, vx: 0, vy: 0, vz: 0 };
    });
    this.armed = false;
    this.reset();
  }
  // back to the starting layout, without physics
  reset() {
    for (const p of this.list) {
      p.alive = true; p.hit = false; p.body = null; p.vx = p.vy = p.vz = 0;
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
      let C;
      switch (p.type) {
        case 'crate': C = R.ColliderDesc.cuboid(0.45, 0.45, 0.45); break;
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
  sync() {
    for (const p of this.list) {
      if (!p.body || !p.alive || p.body.isSleeping()) continue;
      const t = p.body.translation(), q = p.body.rotation();
      p.mesh.setMatrixAt(p.i, _m.compose(_p.set(t.x, t.y, t.z), _q.set(q.x, q.y, q.z, q.w), _s));
      p.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  remove(p, rw) {
    if (p.body) rw.removeRigidBody(p.body);
    p.body = null; p.alive = false;
    p.mesh.setMatrixAt(p.i, _m.compose(_p.set(0, -50, 0), _q.identity(), _z));
    p.mesh.instanceMatrix.needsUpdate = true;
  }
  drop() { for (const p of this.list) p.body = null; } // the physics world was freed
}

// a few props standing around the garage turntable, just for looks
export function pitDecor(parent) {
  const A = propAssets(), g = new THREE.Group();
  const put = (t, x, y, z, ry = 0) => { const m = new THREE.Mesh(A.geo[t], A.mat[t]); m.position.set(x, y + 0.12, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; g.add(m); };
  // the garage camera looks along (-0.83, -0.55): stacks behind the car, crates and cones off to the sides
  for (let j = 0; j < 4; j++) put('tire', -5.9, 0.155 + j * 0.31, -0.2, j);
  for (let j = 0; j < 3; j++) put('tire', -6.3, 0.155 + j * 0.31, 0.75, j + 2);
  put('barrel', -2.3, 0.46, -5.7, 0.3); put('boom', -1.5, 0.46, -6.2, 1.1); put('barrel', -3.1, 0.46, -6.3, 2);
  put('crate', -5.6, 0.45, 3.6, 0.2); put('crate', -6.3, 0.45, 4.3, -0.1); put('crate', -5.9, 1.35, 3.95, 0.5);
  put('cone', 1.2, 0.35, -6.6); put('cone', 4.6, 0.35, -5.0); put('cone', -7.2, 0.35, -2.6);
  parent.add(g);
  return g;
}
