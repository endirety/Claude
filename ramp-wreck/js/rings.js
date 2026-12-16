// Stunt rings over the landing field: fly through one for cash and a kick of speed that carries
// you on to the next. They sit on the path of a run with the nitro held down; the gold ring hangs
// higher, so it takes nitro saved for the air (nose up) to reach it.
import * as THREE from '../vendor/three.min.js';
import { GRAVITY, ROCKET } from './data.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const RING_R = 3.3;                 // catch radius
export const RING_KICK = { z: 5, y: 2.5 }; // speed added when you pass through (m/s)
const BULBS = 18, MAX = 7, WHITE = new THREE.Color(1, 1, 1);

// Simulate the ideal run: the ramp with nitro held (same maths as Car.railsStep), then the flight
// with gravity, wing lift, drag and any nitro left (along the velocity). Normal rings kick the car
// as it passes them, so later rings follow the kicked path. landZ: where that perfect run comes down;
// minZ: where a run without any nitro does. rocket: a roof rocket fires at the lip (also along the velocity).
export const planRings = (P, car, ups, rocket) => planRun(P, car, ups, rocket).rings;
export function planRun(P, car, ups, rocket = false) {
  const S = car.S, dt = 1 / 60;
  const vTop0 = S.speed * (1 + 0.12 * ups.engine), acc = S.acc * (1 + 0.04 * ups.engine), nb = 10 * (S.nb || 1);
  const ramp = fuel => { // down the ramp, nitro held while it lasts: the launch at the lip
    let s = P.carStartS, v = 0;
    for (let i = 0; i < 20000 && s < P.len; i++) {
      const q = P.at(s), boost = fuel > 0, vTop = vTop0 * (boost ? 1.3 : 1);
      let a = acc * clamp((vTop - v) / (0.3 * vTop), 0, 1);
      if (boost) { a += nb; fuel = Math.max(0, fuel - dt); }
      a += -GRAVITY * Math.sin(q.a) - 0.00035 * v * v - 0.12;
      v = Math.max(0, v + a * dt); s += v * dt;
    }
    const q = P.at(P.len), su = car.su, load = Math.cos(q.a) + v * v * q.k / GRAVITY;
    const l = clamp(su.L0 - su.sag * load, su.lmin, su.L0), hb = S.r - (car.F.yW + su.ls) + l;
    return { y: q.y + Math.cos(q.a) * hb, z: q.z - Math.sin(q.a) * hb, vy: v * Math.sin(q.a), vz: v * Math.cos(q.a), fuel };
  };
  let start = ramp(0);
  const fly = (zs, onRing) => {
    let { y, z, vy, vz, fuel: f } = start, k = 0, rk = rocket ? ROCKET.time : 0;
    for (let i = 0; i < 6000; i++) {
      const sp = Math.hypot(vy, vz);
      vy -= GRAVITY * dt;
      if (ups.wings) vy += GRAVITY * 0.035 * ups.wings * clamp(Math.abs(vz) / 30, 0, 1) * dt;
      if (f > 0) { vy += nb * vy / sp * dt; vz += nb * vz / sp * dt; f -= dt; }
      if (rk > 0) { vy += ROCKET.acc * vy / sp * dt; vz += ROCKET.acc * vz / sp * dt; rk -= dt; }
      const kd = 0.00035 * sp * dt; vy -= vy * kd; vz -= vz * kd;
      const pz = z, py = y; y += vy * dt; z += vz * dt;
      while (zs && k < zs.length && z >= zs[k]) { const t = (zs[k] - pz) / (z - pz || 1); const r = onRing(k, py + (y - py) * t); if (r) { vy += r.y; vz += r.z; } k++; }
      if (z > 2 && y <= car.rideH) return z;
    }
    return z;
  };
  const minZ = fly(null);
  start = ramp(1.2 + ups.nitro * 0.45);
  const D0 = fly(null);
  const n = clamp(Math.round(D0 / 40), 1, 6), zs = [];
  for (let i = 0; i < n; i++) zs.push(D0 * (0.2 + 0.65 * (i + 0.5) / n));
  const rings = [];
  const landZ = fly(zs, (i, y) => {
    const gold = n >= 2 && i === n - 1;
    rings.push({ z: zs[i], y: Math.max(RING_R + 0.5, y + (gold ? RING_R + 4 : 0)), x: 0, gold });
    return gold ? null : RING_KICK;
  });
  return { rings, landZ, minZ };
}

export function createRings(scene) {
  const COL = { blue: new THREE.Color(0x2fc8ff), gold: new THREE.Color(0xffc23a) };
  const torus = new THREE.TorusGeometry(RING_R, 0.3, 12, 64);
  const bulbGeo = new THREE.SphereGeometry(0.2, 8, 6);
  const bulbs = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), MAX * BULBS);
  bulbs.count = 0; bulbs.frustumCulled = false; scene.add(bulbs);
  const list = [], _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _c = new THREE.Color();
  let hdr = 1, time = 0;

  function clear() {
    for (const r of list) { scene.remove(r.g); r.mat.dispose(); }
    list.length = 0; bulbs.count = 0;
  }
  return {
    get list() { return list; },
    setHdr(k) { hdr = k; },
    build(plan) {
      clear();
      for (const p of plan.slice(0, MAX)) {
        const col = p.gold ? COL.gold : COL.blue;
        const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1, metalness: 0.3, roughness: 0.35 });
        const g = new THREE.Group(), ring = new THREE.Mesh(torus, mat);
        ring.castShadow = true; g.add(ring);
        g.position.set(p.x, p.y, p.z); scene.add(g);
        list.push({ ...p, g, mat, passed: false, hit: false, t: 0, ph: Math.random() * 6 });
      }
    },
    // the car moved from a to b: rings whose plane it crossed are passed; the ones it went through are hit
    check(a, b, onHit) {
      for (const r of list) {
        if (r.passed || !(a.z < r.z && b.z >= r.z)) continue;
        r.passed = true;
        const t = (r.z - a.z) / (b.z - a.z || 1), x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
        if (Math.hypot(x - r.x, y - r.y) < RING_R) { r.hit = true; r.t = 0; onHit(r); }
      }
    },
    update(dt) {
      time += dt;
      let n = 0;
      for (const r of list) {
        r.t += dt;
        const bob = Math.sin(time * 1.6 + r.ph) * 0.12;
        r.g.position.y = r.y + bob;
        let s = 1, e = 1;
        if (r.hit) { // flash, swell and fade out
          const k = clamp(r.t / 0.45, 0, 1); s = 1 + 0.5 * k; e = 1 + 3 * (1 - k);
          r.g.visible = k < 1;
        } else if (r.passed) e = 0.45; // missed: dims
        r.g.scale.setScalar(s); r.mat.emissiveIntensity = e;
        if (!r.g.visible || r.hit) continue; // a ring you went through drops its bulbs at once
        // chasing marquee bulbs round the rim
        const col = r.gold ? COL.gold : COL.blue;
        for (let i = 0; i < BULBS; i++) {
          const a = (i / BULBS) * Math.PI * 2, on = ((i + Math.floor(time * 9)) % 3) === 0;
          _p.set(r.x + Math.cos(a) * RING_R * s, r.y + bob + Math.sin(a) * RING_R * s, r.z - 0.3); // on the face you fly at
          bulbs.setMatrixAt(n, _m.makeTranslation(_p.x, _p.y, _p.z));
          _c.copy(col).lerp(WHITE, on ? 0.6 : 0.35).multiplyScalar(on ? (hdr > 1 ? 1.7 : 1.2) : 0.9);
          bulbs.setColorAt(n, _c); n++;
        }
      }
      bulbs.count = n;
      bulbs.instanceMatrix.needsUpdate = true; if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
    },
    clear,
  };
}
