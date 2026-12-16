// Effects: billboard particles (smoke, dust, fire, sparks, nitro flame), flying shards,
// floating cash popups and camera shake.
import * as THREE from '../vendor/three.min.js';
import * as TX from './textures.js';

const VS = /* glsl */`
  attribute vec3 iPos; attribute vec4 iCol; attribute vec2 iSR;
  varying vec2 vUv; varying vec4 vCol;
  #include <fog_pars_vertex>
  void main() {
    vUv = uv; vCol = iCol;
    vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
    vCol.a *= smoothstep(0.3, 0.9 + iSR.x * 0.45, -mvPosition.z); // fade out what the camera flies into
    float c = cos(iSR.y), s = sin(iSR.y);
    mvPosition.xy += mat2(c, s, -s, c) * position.xy * iSR.x;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const FS = /* glsl */`
  uniform sampler2D map; varying vec2 vUv; varying vec4 vCol;
  #include <fog_pars_fragment>
  void main() {
    float a = texture2D(map, vUv).a * vCol.a;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vCol.rgb, a);
    #include <fog_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function layer(tex, additive, max) {
  const quad = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index; geo.setAttribute('position', quad.attributes.position); geo.setAttribute('uv', quad.attributes.uv);
  const mk = n => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
  const iPos = mk(3), iCol = mk(4), iSR = mk(2);
  geo.setAttribute('iPos', iPos); geo.setAttribute('iCol', iCol); geo.setAttribute('iSR', iSR);
  geo.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]),
    vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, fog: !additive,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  mat.uniforms.map.value = tex;
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = additive ? 6 : 5;
  return { geo, mesh, iPos, iCol, iSR, max };
}

// tyre marks: a ring buffer of dark quads laid on the ground behind skidding wheels
const SK_MAX = 1200;
function skidLayer() {
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(SK_MAX * 12), 3).setUsage(THREE.DynamicDrawUsage);
  const col = new THREE.BufferAttribute(new Float32Array(SK_MAX * 16), 4).setUsage(THREE.DynamicDrawUsage);
  const idx = new Uint16Array(SK_MAX * 6);
  for (let i = 0; i < SK_MAX; i++) { const v = i * 4; idx.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], i * 6); }
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.setAttribute('position', pos); geo.setAttribute('color', col);
  geo.setDrawRange(0, 0);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 2;
  return { geo, mesh, pos, col, n: 0, head: 0, prev: new Map() };
}

const C = h => new THREE.Color(h);
const COL = {
  smoke0: C('#4a4642'), smoke1: C('#9c958c'), dark0: C('#1d1b1a'), dark1: C('#5a5550'),
  dust0: C('#d8b48a'), dust1: C('#e8d2b4'), fire0: C('#ffe08a'), fire1: C('#ff3d0f'),
  spark0: C('#fff6c8'), spark1: C('#ff8a1c'), nitro0: C('#d8ecff'), nitro1: C('#5a3cff'),
  haze0: C('#8fa4c4'), haze1: C('#c9cfd8'), skid: C('#2a211b'), white: C('#ffffff'),
  rfire0: C('#ffcf6e'), rfire1: C('#ff3a00'), trail0: C('#f4eee4'), trail1: C('#8e877c'),
  snow0: C('#ffffff'), snow1: C('#dce6f2'),
};
const GROUND = { // dust kicked up and tyre marks left, per arena
  desert: { dust0: '#d8b48a', dust1: '#e8d2b4', skid: '#2a211b' },
  snow: { dust0: '#f6f9fd', dust1: '#dfe8f3', skid: '#7f92ad' },
  city: { dust0: '#8f9196', dust1: '#c3c5ca', skid: '#0e0e10' }, // grey grit and tyre smoke, black rubber
  air: { dust0: '#a3a39d', dust1: '#d4d3cc', skid: '#141414' },  // concrete dust off the runway
};
const CONF = ['#ff4a1c', '#ffd23f', '#3fd0ff', '#7cff5a', '#ff5fa2', '#a873ff', '#ffffff'].map(h => new THREE.Color(h));
export const GOLD = ['#ffd23f', '#ffb514', '#fff0a6', '#e89a00'].map(h => new THREE.Color(h)); // coins for the lucky horseshoe
const SPRINKLES = ['#ff4f8b', '#3fc9ff', '#ffd23f', '#ffffff', '#b36bff', '#4fd88f'].map(h => new THREE.Color(h));
const SCOOPS = ['#ff8db6', '#9fe8cf', '#fff3e0', '#7a4528', '#ffe07a'].map(h => new THREE.Color(h));
const R = Math.random, rs = (a = 1) => (R() - 0.5) * 2 * a;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

export class FX {
  constructor(scene, heightAt) {
    this.scene = scene; this.heightAt = heightAt;
    const tex = TX.soft();
    this.layers = [layer(tex, false, 700), layer(tex, true, 700)];
    for (const L of this.layers) scene.add(L.mesh);
    this.ps = [];
    const sg = new THREE.TetrahedronGeometry(1); sg.scale(1, 0.4, 1);
    this.shardMesh = new THREE.InstancedMesh(sg, new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.25 }), 320);
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shardMesh.setColorAt(0, COL.white);
    this.shardMesh.count = 0; this.shardMesh.frustumCulled = false; this.shardMesh.castShadow = true;
    scene.add(this.shardMesh);
    this.shards = [];
    this.sk = skidLayer(); scene.add(this.sk.mesh);
    // confetti: small paper squares that flutter down
    this.confMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.17, 0.11), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.55, metalness: 0.15 }), 420);
    this.confMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.confMesh.setColorAt(0, COL.white);
    this.confMesh.count = 0; this.confMesh.frustumCulled = false;
    scene.add(this.confMesh);
    this.conf = [];
    this.popBox = document.getElementById('pops'); this.pops = [];
    this.trauma = 0; this.time = 0; this.hdr = 1;
  }

  // h: how much brighter than white the particle may get when the bloom pass is on (0 = never)
  p(L, x, y, z, vx, vy, vz, life, s0, s1, c0, c1, a, drag = 1, grav = 0, h = 0) {
    if (this.ps.length >= 1350) return;
    this.ps.push({ L, x, y, z, vx, vy, vz, life, max: life, s0, s1, c0, c1, a, drag, grav, rot: R() * 6.28, vr: rs(1.5), k: 1 + (this.hdr - 1) * h });
  }
  smoke(pos, n = 6, scale = 1, dark = false) {
    for (let i = 0; i < n; i++) this.p(0, pos.x + rs(0.4 * scale), pos.y + rs(0.3), pos.z + rs(0.4 * scale), rs(1.2), 1 + R() * 1.6, rs(1.2), 1.8 + R() * 1.6, (0.8 + R() * 0.6) * scale, (3 + R() * 2.5) * scale, dark ? COL.dark0 : COL.smoke0, dark ? COL.dark1 : COL.smoke1, dark ? 0.75 : 0.55, 0.6, -0.4);
  }
  dust(pos, n = 10, scale = 1, vel) {
    for (let i = 0; i < n; i++) {
      const a = R() * 6.28, sp = (2 + R() * 4) * scale;
      this.p(0, pos.x + rs(0.5 * scale), Math.max(0.2, pos.y), pos.z + rs(0.5 * scale), Math.cos(a) * sp + (vel ? vel.x * 0.3 : 0), 0.6 + R() * 2 * scale, Math.sin(a) * sp + (vel ? vel.z * 0.3 : 0), 1.4 + R() * 1.4, (0.9 + R()) * scale, (3.5 + R() * 3) * scale, COL.dust0, COL.dust1, 0.5, 1.4, 0.6);
    }
  }
  fire(pos, n = 8, scale = 1) {
    for (let i = 0; i < n; i++) this.p(1, pos.x + rs(0.6 * scale), pos.y + rs(0.4 * scale), pos.z + rs(0.6 * scale), rs(2 * scale), 1.5 + R() * 3 * scale, rs(2 * scale), 0.45 + R() * 0.5, (1.4 + R()) * scale, 0.4 * scale, COL.fire0, COL.fire1, 0.75, 1.2, -2, 0.12);
  }
  sparks(pos, n = 12, speed = 8, dir) {
    for (let i = 0; i < n; i++) {
      _v.set(rs(), R() * 0.9 + 0.1, rs()).normalize().multiplyScalar(speed * (0.4 + R() * 0.8));
      if (dir) _v.addScaledVector(dir, speed * 0.4);
      this.p(1, pos.x, pos.y, pos.z, _v.x, _v.y, _v.z, 0.3 + R() * 0.5, 0.16 + R() * 0.1, 0.04, COL.spark0, COL.spark1, 1, 0.4, 14, 1);
    }
  }
  flame(pos, back, vel) {
    for (let i = 0; i < 3; i++) {
      const sp = 9 + R() * 6;
      this.p(1, pos.x + rs(0.04), pos.y + rs(0.04), pos.z + rs(0.04), vel.x + back.x * sp + rs(0.7), vel.y + back.y * sp + rs(0.7), vel.z + back.z * sp + rs(0.7), 0.12 + R() * 0.1, 0.42 + R() * 0.2, 0.1, COL.nitro0, COL.nitro1, 0.7, 4, 0, 1);
    }
    // a lingering heat haze of blue-grey puffs
    if (R() < 0.35) this.p(0, pos.x, pos.y, pos.z, vel.x * 0.85 + back.x * 3 + rs(0.5), vel.y * 0.85 + back.y * 3 + 0.6, vel.z * 0.85 + back.z * 3 + rs(0.5), 0.7 + R() * 0.5, 0.5, 1.8, COL.haze0, COL.haze1, 0.22, 1.2, -0.2);
  }
  // the roof rocket's exhaust: fire spitting back out of the nozzle and a thick white smoke trail left hanging in the air
  // prev: where the nozzle was last frame, so the smoke stays one unbroken trail however far the car moved
  rocketTrail(pos, back, vel, prev) {
    for (let i = 0; i < 5; i++) {
      const sp = 6 + R() * 8;
      this.p(1, pos.x + rs(0.06), pos.y + rs(0.06), pos.z + rs(0.06), vel.x + back.x * sp + rs(1.4), vel.y + back.y * sp + rs(1.4), vel.z + back.z * sp + rs(1.4), 0.18 + R() * 0.14, 0.95 + R() * 0.45, 0.2, COL.rfire0, COL.rfire1, 0.9, 3, 0, 0.45);
    }
    const d = prev ? Math.hypot(pos.x - prev.x, pos.y - prev.y, pos.z - prev.z) : 0, n = Math.min(10, Math.max(2, Math.ceil(d / 0.36)));
    for (let i = 0; i < n; i++) {
      const k = prev && d < 30 ? (i + R()) / n : R() * 0.4, x = prev && d < 30 ? prev.x + (pos.x - prev.x) * k : pos.x, y = prev && d < 30 ? prev.y + (pos.y - prev.y) * k : pos.y, z = prev && d < 30 ? prev.z + (pos.z - prev.z) * k : pos.z;
      this.p(0, x + back.x * 0.5 + rs(0.12), y + back.y * 0.5 + rs(0.12), z + back.z * 0.5 + rs(0.12), vel.x * 0.1 + back.x * 1.5 + rs(0.7), vel.y * 0.1 + back.y * 1.5 + rs(0.7) + 0.35, vel.z * 0.1 + back.z * 1.5 + rs(0.7), 2.6 + R() * 1.8, 1 + R() * 0.5, 4.2 + R() * 2.2, COL.trail0, COL.trail1, 0.62, 0.9, -0.06);
    }
  }
  // a soft puff of dust kicked up by a sliding tyre
  trail(pos, vel, k = 1) {
    this.p(0, pos.x + rs(0.15), pos.y + 0.15, pos.z + rs(0.15), vel.x * 0.25 + rs(0.8), 0.5 + R() * 1.2 * k, vel.z * 0.25 + rs(0.8), 1.1 + R() * 1.1, 0.5 + 0.4 * k, (2 + R() * 1.6) * (0.6 + 0.4 * k), COL.dust0, COL.dust1, 0.42 * k, 1.6, 0.25);
  }
  // lay a strip of tyre mark: key names the wheel, side is the axle direction along the ground;
  // a = 0 lifts the tyre and starts a new strip next time
  skid(key, p, side, width, a) {
    const K = this.sk, pv = K.prev.get(key);
    if (!p || a <= 0.02) { if (pv) K.prev.delete(key); return; }
    const hw = width * 0.5;
    if (!pv) { K.prev.set(key, { x: p.x, y: p.y, z: p.z, sx: side.x * hw, sy: side.y * hw, sz: side.z * hw, a }); return; }
    const d = Math.hypot(p.x - pv.x, p.y - pv.y, p.z - pv.z);
    if (d < 0.22) return;
    if (d > 3) { K.prev.set(key, { x: p.x, y: p.y, z: p.z, sx: side.x * hw, sy: side.y * hw, sz: side.z * hw, a }); return; }
    const i = K.head, P = K.pos.array, Cc = K.col.array, o = i * 12, sx = side.x * hw, sy = side.y * hw, sz = side.z * hw, lift = 0.03;
    P[o] = pv.x - pv.sx; P[o + 1] = pv.y - pv.sy + lift; P[o + 2] = pv.z - pv.sz;
    P[o + 3] = pv.x + pv.sx; P[o + 4] = pv.y + pv.sy + lift; P[o + 5] = pv.z + pv.sz;
    P[o + 6] = p.x - sx; P[o + 7] = p.y - sy + lift; P[o + 8] = p.z - sz;
    P[o + 9] = p.x + sx; P[o + 10] = p.y + sy + lift; P[o + 11] = p.z + sz;
    const c = i * 16, mk = COL.skid;
    for (let v = 0; v < 4; v++) { Cc[c + v * 4] = mk.r; Cc[c + v * 4 + 1] = mk.g; Cc[c + v * 4 + 2] = mk.b; Cc[c + v * 4 + 3] = v < 2 ? pv.a : a; }
    K.pos.addUpdateRange(o, 12); K.col.addUpdateRange(c, 16);
    K.pos.needsUpdate = true; K.col.needsUpdate = true;
    K.head = (i + 1) % SK_MAX; K.n = Math.min(SK_MAX, K.n + 1);
    K.geo.setDrawRange(0, K.n * 6);
    pv.x = p.x; pv.y = p.y; pv.z = p.z; pv.sx = sx; pv.sy = sy; pv.sz = sz; pv.a = a;
  }
  explosion(pos, scale = 1) {
    this.fire(pos, 26, 1.6 * scale);
    for (let i = 0; i < 14; i++) this.p(1, pos.x, pos.y + 0.5, pos.z, rs(9 * scale), 3 + R() * 9 * scale, rs(9 * scale), 0.5 + R() * 0.6, 2.2 * scale, 0.6, COL.fire0, COL.fire1, 0.8, 1.6, -1);
    this.smoke(pos, 16, 1.7 * scale, true);
    this.sparks(pos, 30, 16 * scale);
    this.dust(pos, 12, 1.4 * scale);
  }

  confetti(pos, n = 80, power = 1, cols = CONF) {
    for (let i = 0; i < n; i++) {
      if (this.conf.length >= 420) this.conf.shift();
      const a = R() * 6.28, sp = (2 + R() * 7) * power;
      this.conf.push({ x: pos.x + rs(0.4), y: pos.y + rs(0.3), z: pos.z + rs(0.4), vx: Math.cos(a) * sp, vy: (5 + R() * 10) * power, vz: Math.sin(a) * sp,
        rx: R() * 6, ry: R() * 6, rz: R() * 6, wx: rs(10), wy: rs(10), wz: rs(10), ph: R() * 6.28, life: 4.5 + R() * 2.5, col: cols[(R() * cols.length) | 0] });
    }
  }

  shard(pos, vel, color, size, life = 3 + R() * 2, long = 1) {
    if (this.shards.length >= 320) this.shards.shift();
    this.shards.push({ x: pos.x, y: pos.y, z: pos.z, vx: vel.x, vy: vel.y, vz: vel.z, rx: R() * 6, ry: R() * 6, rz: R() * 6, wx: rs(14), wy: rs(14), wz: rs(14), sx: size * long, sy: size, sz: size, life, max: life, col: new THREE.Color(color) });
  }
  shatter(pos, vel, n = 26, color = 0xbfe3f2, size = 0.07, speed = 5) {
    for (let i = 0; i < n; i++) this.shard(pos, _v.set(vel.x * 0.6 + rs(speed), vel.y * 0.4 + R() * speed, vel.z * 0.6 + rs(speed)), color, size * (0.5 + R()));
  }
  splinters(pos, vel, n = 12) {
    for (let i = 0; i < n; i++) this.shard(pos, _v.set(vel.x * 0.5 + rs(6), vel.y * 0.3 + 2 + R() * 6, vel.z * 0.5 + rs(6)), R() < 0.5 ? 0xb87a40 : 0x8f5627, 0.08 + R() * 0.1, 4 + R() * 2, 3);
  }

  // the arena's ground: what the tyres throw up and the marks they leave
  setGround(kind) {
    const G = GROUND[kind] || GROUND.desert;
    COL.dust0.set(G.dust0); COL.dust1.set(G.dust1); COL.skid.set(G.skid);
  }
  // a snowman hit hard: a burst of powder, lumps of snow, and its hat, carrot and scarf thrown clear
  snowBurst(pos, vel, scarf) {
    for (let i = 0; i < 14; i++) {
      const a = R() * 6.28, sp = 2 + R() * 5;
      this.p(0, pos.x + rs(0.4), pos.y + rs(0.6), pos.z + rs(0.4), vel.x * 0.3 + Math.cos(a) * sp, 1 + R() * 4, vel.z * 0.3 + Math.sin(a) * sp, 0.9 + R() * 1, 0.7 + R() * 0.4, 2 + R() * 1.4, COL.snow0, COL.snow1, 0.62, 1.8, 0.8);
    }
    for (let i = 0; i < 16; i++) this.shard(pos, _v.set(vel.x * 0.5 + rs(5), vel.y * 0.3 + 2 + R() * 6, vel.z * 0.5 + rs(5)), 0xf2f6fb, 0.1 + R() * 0.15, 2.5 + R() * 2);
    this.shard(_s.copy(pos).setY(pos.y + 0.9), _v.set(vel.x * 0.4 + rs(3), 6 + R() * 4, vel.z * 0.4 + rs(3)), 0x1c1d22, 0.17, 4.5, 1.2);
    this.shard(_s.copy(pos).setY(pos.y + 0.6), _v.set(vel.x * 0.5 + rs(4), 4 + R() * 4, vel.z * 0.5 + rs(4)), 0xff7a12, 0.05, 4.5, 4);
    if (scarf != null) this.shard(_s.copy(pos).setY(pos.y + 0.4), _v.set(vel.x * 0.5 + rs(4), 3 + R() * 4, vel.z * 0.5 + rs(4)), scarf, 0.08, 4.5, 3);
  }
  // a present smashed open: scraps of paper in its colour, bits of gold ribbon and a pop of confetti
  giftBurst(pos, vel, paper) {
    for (let i = 0; i < 12; i++) this.shard(pos, _v.set(vel.x * 0.5 + rs(6), vel.y * 0.3 + 2 + R() * 6, vel.z * 0.5 + rs(6)), paper, 0.1 + R() * 0.1, 3 + R() * 2);
    for (let i = 0; i < 6; i++) this.shard(pos, _v.set(vel.x * 0.4 + rs(5), 3 + R() * 6, vel.z * 0.4 + rs(5)), 0xffcf3f, 0.045, 3.5 + R() * 1.5, 4);
    this.confetti(pos, 24, 0.7);
  }

  // the ice cream truck hits hard: lumps of ice cream, bits of waffle cone, soft splats and a shower of sprinkles
  creamBurst(pos, vel, k = 1) {
    const n = Math.round(9 * k);
    for (let i = 0; i < n; i++) this.shard(pos, _v.set(vel.x * 0.5 + rs(6), vel.y * 0.3 + 3 + R() * 7, vel.z * 0.5 + rs(6)), SCOOPS[i % SCOOPS.length], 0.15 + R() * 0.14, 3.5 + R() * 2);
    for (let i = 0; i < 5; i++) this.shard(pos, _v.set(vel.x * 0.5 + rs(5), 2 + R() * 6, vel.z * 0.5 + rs(5)), 0xd99a4e, 0.09 + R() * 0.06, 3.5 + R() * 2, 2.2);
    for (let i = 0; i < n; i++) {
      const c = SCOOPS[i % 3], a = R() * 6.28, sp = 1.5 + R() * 4;
      this.p(0, pos.x + rs(0.4), pos.y + R() * 0.6, pos.z + rs(0.4), vel.x * 0.25 + Math.cos(a) * sp, 1 + R() * 3, vel.z * 0.25 + Math.sin(a) * sp, 0.7 + R() * 0.6, 0.5 + R() * 0.3, 1.3 + R() * 0.8, c, c, 0.75, 2, 1.2);
    }
    this.confetti(pos, Math.round(36 * k), 0.75, SPRINKLES);
  }

  popup(text, pos, cls = '') {
    // the same callout again while the last one is still up (a chain of barrels going off, a run of crates):
    // one label that counts up and pops again, not a pile of them on one spot
    const cash = /^\+\$(\d+)$/.exec(text);
    for (const p of this.pops) {
      if (p.cls !== cls || p.t > 0.85) continue;
      if (cash && p.cash) { p.cash += +cash[1]; p.el.textContent = `+$${p.cash}`; }
      else if (!cash && p.base === text) { p.n++; p.el.textContent = `${text} ×${p.n}`; }
      else continue;
      p.t = Math.min(p.t, 0.06); p.pos.lerp(pos, 0.35); p.w = 0;
      return;
    }
    const el = document.createElement('div');
    el.className = 'pop ' + cls; el.textContent = text;
    this.popBox.appendChild(el);
    this.pops.push({ el, pos: pos.clone(), t: 0, life: 1.7, cls, base: text, n: 1, cash: cash ? +cash[1] : 0, w: 0, h: 0, lift: 0, x: 0, y: 0, id: this.popId = (this.popId || 0) + 1 });
  }
  shake(a) { this.trauma = Math.min(1, this.trauma + a * (this.shakeK ?? 1)); }
  // additive particles (fire, sparks, flame) get brighter than white when the bloom pass can make them glow
  setHdr(k) { this.hdr = k; }
  shakeOffset(out) {
    const k = this.trauma * this.trauma, t = this.time * 31;
    return out.set(Math.sin(t * 1.3) * 0.5 + Math.sin(t * 2.9) * 0.3, Math.sin(t * 1.7 + 2) * 0.5 + Math.sin(t * 3.3) * 0.3, Math.sin(t * 1.1 + 4) * 0.4).multiplyScalar(k * 0.55);
  }

  clear() {
    this.ps.length = 0; this.shards.length = 0; this.shardMesh.count = 0; this.conf.length = 0; this.confMesh.count = 0;
    for (const p of this.pops) p.el.remove();
    this.pops.length = 0; this.trauma = 0;
    for (const L of this.layers) L.geo.instanceCount = 0;
    this.sk.n = 0; this.sk.head = 0; this.sk.prev.clear(); this.sk.geo.setDrawRange(0, 0);
  }

  update(dt, cam, W, H) {
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.4);
    const n = [0, 0];
    for (let i = this.ps.length - 1; i >= 0; i--) {
      const p = this.ps[i];
      p.life -= dt;
      if (p.life <= 0) { this.ps[i] = this.ps[this.ps.length - 1]; this.ps.pop(); continue; }
      const dr = Math.exp(-p.drag * dt);
      p.vx *= dr; p.vy = p.vy * dr - p.grav * dt; p.vz *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
      if (p.y < 0.05 && p.grav > 0) { p.y = 0.05; p.vy *= -0.3; }
      const L = this.layers[p.L], k = n[p.L]++;
      if (k >= L.max) continue;
      const t = 1 - p.life / p.max, a = p.a * Math.min(1, t * 10) * (1 - t) ** 1.3;
      _c.copy(p.c0).lerp(p.c1, t).multiplyScalar(p.k);
      L.iPos.array.set([p.x, p.y, p.z], k * 3);
      L.iCol.array.set([_c.r, _c.g, _c.b, a], k * 4);
      L.iSR.array[k * 2] = p.s0 + (p.s1 - p.s0) * t; L.iSR.array[k * 2 + 1] = p.rot;
    }
    this.layers.forEach((L, j) => {
      L.geo.instanceCount = Math.min(n[j], L.max);
      L.iPos.needsUpdate = true; L.iCol.needsUpdate = true; L.iSR.needsUpdate = true;
    });

    const sm = this.shardMesh;
    let j = 0;
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life -= dt;
      if (s.life <= 0) { this.shards.splice(i, 1); continue; }
      s.vy -= 12 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      const g = this.heightAt(s.z, s.x) + s.sy * 0.4;
      if (s.y < g) { s.y = g; s.vy = Math.abs(s.vy) > 1.5 ? -s.vy * 0.3 : 0; s.vx *= 0.6; s.vz *= 0.6; s.wx *= 0.5; s.wy *= 0.5; s.wz *= 0.5; }
      s.rx += s.wx * dt; s.ry += s.wy * dt; s.rz += s.wz * dt;
      const k = Math.min(1, s.life / 0.6);
      _m.compose(_v.set(s.x, s.y, s.z), _q.setFromEuler(_e.set(s.rx, s.ry, s.rz)), _s.set(s.sx * k, s.sy * k, s.sz * k));
      sm.setMatrixAt(j, _m); sm.setColorAt(j, s.col); j++;
    }
    sm.count = j; sm.instanceMatrix.needsUpdate = true; if (sm.instanceColor) sm.instanceColor.needsUpdate = true;

    const cm = this.confMesh, dr = Math.exp(-2 * dt);
    j = 0;
    for (let i = this.conf.length - 1; i >= 0; i--) {
      const c = this.conf[i];
      c.life -= dt;
      if (c.life <= 0) { this.conf.splice(i, 1); continue; }
      const g = this.heightAt(c.z, c.x) + 0.02;
      if (c.y > g) {
        c.vx *= dr; c.vz *= dr; c.vy = c.vy * dr - 7 * dt;
        c.x += (c.vx + Math.sin(this.time * 3.1 + c.ph) * 0.9) * dt; c.y += c.vy * dt; c.z += (c.vz + Math.cos(this.time * 2.7 + c.ph) * 0.9) * dt;
        c.rx += c.wx * dt; c.ry += c.wy * dt; c.rz += c.wz * dt;
        if (c.y <= g) { c.y = g; c.rx = -Math.PI / 2; c.rz = 0; }
      }
      const k = Math.min(1, c.life / 0.5);
      _m.compose(_v.set(c.x, c.y, c.z), _q.setFromEuler(_e.set(c.rx, c.ry, c.rz)), _s.set(k, k, k));
      cm.setMatrixAt(j, _m); cm.setColorAt(j, c.col); j++;
    }
    cm.count = j; cm.instanceMatrix.needsUpdate = true; if (cm.instanceColor) cm.instanceColor.needsUpdate = true;

    const vis = [];
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.t += dt;
      if (p.t > p.life) { p.el.remove(); this.pops.splice(i, 1); continue; }
      _v.copy(p.pos).project(cam);
      if (_v.z > 1) { p.el.style.opacity = 0; continue; }
      if (!p.w) { p.w = p.el.offsetWidth * 0.92; p.h = p.el.offsetHeight * 0.7; } // the text, not its shadow
      p.x = (_v.x * 0.5 + 0.5) * W; p.y = (-_v.y * 0.5 + 0.5) * H - p.t * 55;
      vis.push(p);
    }
    // labels that would cover each other are stacked: the older one keeps its place, the newer one rises above it
    vis.sort((a, b) => a.id - b.id);
    for (let i = 0; i < vis.length; i++) {
      const a = vis[i]; let want = 0;
      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        for (let j = 0; j < i; j++) {
          const b = vis[j], gap = (a.h + b.h) / 2 + 2, ay = a.y - want, by = b.y - b.lift;
          if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(ay - by) < gap) { want = a.y - (by - gap); moved = true; }
        }
        if (!moved) break;
      }
      a.lift += (want - a.lift) * Math.min(1, dt * 14);
      const y = a.y - a.lift;
      const o = a.t < 0.12 ? a.t / 0.12 : 1 - Math.max(0, (a.t - a.life * 0.6) / (a.life * 0.4));
      const s = 0.55 + 0.45 * Math.min(1, a.t * 7) + (a.t < 0.25 ? Math.sin(a.t / 0.25 * Math.PI) * 0.25 : 0);
      a.el.style.transform = `translate3d(${a.x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-50%) scale(${s.toFixed(3)})`;
      a.el.style.opacity = o.toFixed(3);
    }
  }
}
