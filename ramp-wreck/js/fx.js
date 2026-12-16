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

const C = h => new THREE.Color(h);
const COL = {
  smoke0: C('#4a4642'), smoke1: C('#9c958c'), dark0: C('#1d1b1a'), dark1: C('#5a5550'),
  dust0: C('#d8b48a'), dust1: C('#e8d2b4'), fire0: C('#ffe08a'), fire1: C('#ff3d0f'),
  spark0: C('#fff6c8'), spark1: C('#ff8a1c'), nitro0: C('#d8ecff'), nitro1: C('#5a3cff'),
  white: C('#ffffff'),
};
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
    this.popBox = document.getElementById('pops'); this.pops = [];
    this.trauma = 0; this.time = 0;
  }

  p(L, x, y, z, vx, vy, vz, life, s0, s1, c0, c1, a, drag = 1, grav = 0) {
    if (this.ps.length >= 1350) return;
    this.ps.push({ L, x, y, z, vx, vy, vz, life, max: life, s0, s1, c0, c1, a, drag, grav, rot: R() * 6.28, vr: rs(1.5) });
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
    for (let i = 0; i < n; i++) this.p(1, pos.x + rs(0.6 * scale), pos.y + rs(0.4 * scale), pos.z + rs(0.6 * scale), rs(2 * scale), 1.5 + R() * 3 * scale, rs(2 * scale), 0.45 + R() * 0.5, (1.4 + R()) * scale, 0.4 * scale, COL.fire0, COL.fire1, 0.9, 1.2, -2);
  }
  sparks(pos, n = 12, speed = 8, dir) {
    for (let i = 0; i < n; i++) {
      _v.set(rs(), R() * 0.9 + 0.1, rs()).normalize().multiplyScalar(speed * (0.4 + R() * 0.8));
      if (dir) _v.addScaledVector(dir, speed * 0.4);
      this.p(1, pos.x, pos.y, pos.z, _v.x, _v.y, _v.z, 0.3 + R() * 0.5, 0.16 + R() * 0.1, 0.04, COL.spark0, COL.spark1, 1, 0.4, 14);
    }
  }
  flame(pos, back, vel) {
    for (let i = 0; i < 3; i++) {
      const sp = 7 + R() * 5;
      this.p(1, pos.x + rs(0.05), pos.y + rs(0.05), pos.z + rs(0.05), vel.x + back.x * sp + rs(0.8), vel.y + back.y * sp + rs(0.8), vel.z + back.z * sp + rs(0.8), 0.12 + R() * 0.08, 0.55 + R() * 0.25, 0.12, COL.nitro0, COL.nitro1, 0.95, 4, 0);
    }
  }
  explosion(pos, scale = 1) {
    this.fire(pos, 26, 1.6 * scale);
    for (let i = 0; i < 14; i++) this.p(1, pos.x, pos.y + 0.5, pos.z, rs(9 * scale), 3 + R() * 9 * scale, rs(9 * scale), 0.5 + R() * 0.6, 2.2 * scale, 0.6, COL.fire0, COL.fire1, 1, 1.6, -1);
    this.smoke(pos, 16, 1.7 * scale, true);
    this.sparks(pos, 30, 16 * scale);
    this.dust(pos, 12, 1.4 * scale);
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

  popup(text, pos, cls = '') {
    const el = document.createElement('div');
    el.className = 'pop ' + cls; el.textContent = text;
    this.popBox.appendChild(el);
    this.pops.push({ el, pos: pos.clone(), t: 0, life: 1.7, off: (this.pops.length % 4) * 30 });
  }
  shake(a) { this.trauma = Math.min(1, this.trauma + a); }
  shakeOffset(out) {
    const k = this.trauma * this.trauma, t = this.time * 31;
    return out.set(Math.sin(t * 1.3) * 0.5 + Math.sin(t * 2.9) * 0.3, Math.sin(t * 1.7 + 2) * 0.5 + Math.sin(t * 3.3) * 0.3, Math.sin(t * 1.1 + 4) * 0.4).multiplyScalar(k * 0.55);
  }

  clear() {
    this.ps.length = 0; this.shards.length = 0; this.shardMesh.count = 0;
    for (const p of this.pops) p.el.remove();
    this.pops.length = 0; this.trauma = 0;
    for (const L of this.layers) L.geo.instanceCount = 0;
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
      _c.copy(p.c0).lerp(p.c1, t);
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

    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.t += dt;
      if (p.t > p.life) { p.el.remove(); this.pops.splice(i, 1); continue; }
      _v.copy(p.pos).project(cam);
      if (_v.z > 1) { p.el.style.opacity = 0; continue; }
      const x = (_v.x * 0.5 + 0.5) * W, y = (-_v.y * 0.5 + 0.5) * H - p.off - p.t * 55;
      const o = p.t < 0.12 ? p.t / 0.12 : 1 - Math.max(0, (p.t - p.life * 0.6) / (p.life * 0.4));
      const s = 0.55 + 0.45 * Math.min(1, p.t * 7) + (p.t < 0.25 ? Math.sin(p.t / 0.25 * Math.PI) * 0.25 : 0);
      p.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-50%) scale(${s.toFixed(3)})`;
      p.el.style.opacity = o.toFixed(3);
    }
  }
}
