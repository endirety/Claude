// Ramp Wreck: records every run and plays it back like a TV replay. Cameras by the lip, alongside the
// flight and down at the crash, with slow motion where it counts. Effects, sounds and dents are logged as
// they happen and fired again on cue, so the car crumples and parts fly off at the right moment.
import * as THREE from '../vendor/three.min.js';

const TAU = Math.PI * 2, DEG = 180 / Math.PI;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (k, dt) => 1 - Math.exp(-k * dt);
// a window over game time: 0 outside [a, b], 1 inside, with soft edges e wide
const win = (t, a, b, e) => smooth((t - a + e) / e) * (1 - smooth((t - b) / e));
const STEP = 1 / 65; // game seconds between samples
const MAX = 4000; // samples kept: about a minute
const CW = 15; // numbers per car sample before the wheels: position, rotation, boost, engine sound, roof rocket, wings
const FX_NAMES = ['smoke', 'dust', 'fire', 'sparks', 'flame', 'trail', 'skid', 'explosion', 'confetti', 'shard', 'shatter', 'splinters', 'shake', 'rocketTrail', 'snowBurst', 'giftBurst'];
const SND_NAMES = ['impact', 'glass', 'boom', 'wood', 'thud', 'part', 'swoosh', 'ring', 'pin', 'strike', 'cheer', 'target', 'rocket', 'kaboom', 'boing', 'poof', 'gift'];
const HIDE = new THREE.Matrix4().compose(new THREE.Vector3(0, -50, 0), new THREE.Quaternion(), new THREE.Vector3(0, 0, 0));
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _one = new THREE.Vector3(1, 1, 1);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const copyArg = x => (x && x.isVector3 ? x.clone() : x);

// a growable float array with w numbers per sample
class Buf {
  constructor(w) { this.w = w; this.a = new Float32Array(w * 256); this.n = 0; }
  add() {
    if ((this.n + 1) * this.w > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
    return this.n++ * this.w;
  }
}

export function createReplay({ fx, snd, stands, ui, heightAt, arena = () => 'desert', extra = [] }) {
  let R = null, P = null, depth = 0; // R: the recording, P: the playback

  // effects, sounds, the crowd and screen flashes are logged while recording (outermost calls only,
  // so an explosion isn't logged again as the fire and sparks it is made of)
  const objs = {};
  const hook = (obj, names, ch) => {
    objs[ch] = obj;
    for (const k of names) {
      const f = obj[k];
      if (typeof f !== 'function') continue;
      obj[k] = function (...args) {
        if (R && R.on && depth === 0) R.ev.push({ t: R.now, ch, k, a: args.map(copyArg) });
        depth++;
        try { return f.apply(this, args); } finally { depth--; }
      };
    }
  };
  hook(fx, FX_NAMES, 'fx'); hook(snd, SND_NAMES, 'snd'); hook(stands, ['cheer'], 'crowd'); hook(ui, ['flash'], 'ui');
  for (const [obj, names, ch] of extra) hook(obj, names, ch);

  // ---------- recording ----------
  function begin(car, props, rings) {
    P = null;
    R = {
      car, props, rings, on: false, live: true, now: 0, last: -1,
      T: new Buf(1), C: new Buf(CW + 2 * car.wheels.length), tracks: [], ev: [],
      // what a replay rewinds the car to: its panels and paint as they are now
      geo: car.deform.map(g => ({ g, pos: g.attributes.position.array.slice(), col: g.attributes.color ? g.attributes.color.array.slice() : null })),
      inst: null, nDeb: 0, nRag: 0, propSeen: new Set(), ringSeen: rings.list.map(() => false), launchT: null, launchI: 0, touchT: null,
    };
    // dents, glass, parts and the dummy are logged as long as the recording lasts (also after the run ends)
    car.log = (k, ...a) => { if (R && R.live && R.car === car) R.ev.push({ t: R.now, ch: 'car', k, a }); };
  }
  function setRec(on) {
    if (!R) return;
    if (on && !R.inst) R.inst = Object.values(R.props.meshes).map(m => ({ m, a: m.instanceMatrix.array.slice() })); // the props, settled
    R.on = on;
  }
  // game time of the frame being simulated: set before the physics step, so what happens in it is logged at that time
  function now(t) { if (R && R.on) R.now = t; }

  // once a frame during the run, after physics; eng: the engine sound settings [on, rpm, throttle, speed, boost, scrape]
  function sample(eng, launched, touched) {
    if (!R || !R.on) return;
    const car = R.car, rl = R.rings.list;
    for (let i = 0; i < rl.length; i++) if (rl[i].passed && !R.ringSeen[i]) { R.ringSeen[i] = true; R.ev.push({ t: R.now, ch: 'ring', k: 'pass', a: [i, rl[i].hit] }); }
    if (R.T.n >= MAX || R.now - R.last < STEP - 1e-6) return;
    R.last = R.now;
    const i = R.T.n;
    R.T.a[R.T.add()] = R.now;
    if (launched && R.launchT === null) { R.launchT = R.now; R.launchI = i; }
    if (touched && R.touchT === null) R.touchT = R.now;
    const o = R.C.add(), a = R.C.a, g = car.group, q = g.quaternion;
    a[o] = g.position.x; a[o + 1] = g.position.y; a[o + 2] = g.position.z;
    a[o + 3] = q.x; a[o + 4] = q.y; a[o + 5] = q.z; a[o + 6] = q.w;
    a[o + 7] = car.boosting ? 1 : 0;
    a[o + 8] = eng[0] ? 1 : 0; a[o + 9] = eng[1]; a[o + 10] = eng[2]; a[o + 11] = eng[3]; a[o + 12] = eng[5];
    a[o + 13] = car.rocketT > 0 ? 1 : 0;
    a[o + 14] = car.wingK;
    car.wheels.forEach((w, k) => { a[o + CW + 2 * k] = w.l; a[o + CW + 2 * k + 1] = w.spin; });
    // loose parts, dummy pieces and props that start moving get a track from now on
    while (R.nDeb < car.debris.length) R.tracks.push({ ref: car.debris[R.nDeb++].obj, kind: 'deb', start: i, b: new Buf(8) });
    while (R.nRag < car.ragdoll.length) R.tracks.push({ ref: car.ragdoll[R.nRag++].obj, kind: 'rag', start: i, b: new Buf(8) });
    for (const p of R.props.list) {
      if (R.propSeen.has(p) || (p.alive && (!p.body || p.body.isSleeping()))) continue;
      R.propSeen.add(p); R.tracks.push({ ref: p, kind: 'prop', start: i, b: new Buf(8) });
    }
    for (const k of R.tracks) {
      const j = k.b.add(), b = k.b.a;
      if (k.kind === 'prop') {
        const p = k.ref;
        if (!p.alive || !p.body) { b[j + 7] = 0; continue; }
        const t = p.body.translation(), r = p.body.rotation();
        b[j] = t.x; b[j + 1] = t.y; b[j + 2] = t.z; b[j + 3] = r.x; b[j + 4] = r.y; b[j + 5] = r.z; b[j + 6] = r.w; b[j + 7] = 1;
      } else {
        const ob = k.ref, t = ob.position, r = ob.quaternion;
        b[j] = t.x; b[j + 1] = t.y; b[j + 2] = t.z; b[j + 3] = r.x; b[j + 4] = r.y; b[j + 5] = r.z; b[j + 6] = r.w; b[j + 7] = 1;
      }
    }
  }

  // ---------- playback ----------
  const ready = () => !!(R && R.launchT !== null && R.T.n - R.launchI > 15);
  function idxAt(t) { const T = R.T.a; let lo = 0, hi = R.T.n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (T[m] <= t) lo = m; else hi = m - 1; } return lo; }
  function carAt(t, out) { const o = idxAt(t) * R.C.w, a = R.C.a; return out.set(a[o], a[o + 1], a[o + 2]); }
  function velAt(t, out) {
    const i = idxAt(t), i0 = Math.max(0, i - 2), i1 = Math.min(R.T.n - 1, i + 2), a = R.C.a, w = R.C.w, dt = R.T.a[i1] - R.T.a[i0] || 1;
    return out.set((a[i1 * w] - a[i0 * w]) / dt, (a[i1 * w + 1] - a[i0 * w + 1]) / dt, (a[i1 * w + 2] - a[i0 * w + 2]) / dt);
  }

  function start() {
    if (!ready()) return false;
    R.on = false; R.live = false;
    const car = R.car, T = R.T.a, n = R.T.n;
    // rewind: parts back on (newest first), panels and paint as they were, glass and dummy back in
    for (let j = R.ev.length - 1; j >= 0; j--) { const e = R.ev[j]; if (e.ch === 'car' && e.k === 'detach') car.refit(car.parts[e.a[0]]); }
    for (const s of R.geo) {
      const pa = s.g.attributes.position; pa.array.set(s.pos); pa.needsUpdate = true;
      if (s.col) { const ca = s.g.attributes.color; ca.array.set(s.col); ca.needsUpdate = true; }
      s.g.userData.dirty = true;
    }
    car.glass.visible = true; car.seated.visible = true;
    for (const d of car.ragdoll) d.obj.visible = false;
    if (R.inst) for (const s of R.inst) { s.m.instanceMatrix.array.set(s.a); s.m.instanceMatrix.needsUpdate = true; }
    for (const r of R.rings.list) { r.passed = false; r.hit = false; r.t = 0; r.g.visible = true; }
    fx.clear();

    // the timeline: the take-off, the flight (sped up when long), the crash in slow motion, the aftermath
    const tZ = T[n - 1], tL = R.launchT, t0 = Math.max(T[0], tL - 1);
    let tI = R.touchT;
    if (tI !== null) { // the hardest hit soon after touching down gets the slow motion
      let best = 7;
      for (const e of R.ev) if (e.ch === 'car' && e.k === 'hit' && e.t >= R.touchT - 0.05 && e.t <= R.touchT + 2 && e.t <= tZ && e.a[0] > best) { best = e.a[0]; tI = e.t; }
    }
    const tE = tI === null ? tZ : Math.min(tZ, tI + 3.3);
    // rings slow things down for a moment too: the first one and the gold one
    const ringT = R.ev.filter((e, j, all) => e.ch === 'ring' && e.a[1] && e.t < tE && ((R.rings.list[e.a[0]] || {}).gold || all.findIndex(x => x.ch === 'ring' && x.a[1]) === j)).map(e => e.t);
    const lipEnd = tI === null ? Math.min(tE, tL + 0.75) : Math.max(t0 + 0.5, Math.min(tI - 0.6, tL + 0.75));
    // a long flight cuts to the news helicopter over the landing zone partway through, and is sped up less to make room
    const heli = tI !== null && tI - 0.6 - lipEnd > 2.4;
    const fa = tL + 0.7, fb = (tI === null ? tE : tI) - 0.7, fast = fb > fa ? clamp((fb - fa) / (heli ? 2.9 : 1.8), 1, 8) : 1;
    const slow = (r, k, w) => Math.min(r, lerp(r, k, w));
    const rate = t => {
      let r = fb > fa ? lerp(1, fast, win(t, fa, fb, 0.4)) : 1;
      if (tI !== null && t > tI + 1.3) r = Math.max(r, lerp(1, 1.4, smooth((t - tI - 1.3) / 0.4)));
      r = slow(r, 0.4, win(t, tL - 0.06, tL + 0.36, 0.25));
      for (const tr of ringT) r = slow(r, 0.55, win(t, tr - 0.08, tr + 0.12, 0.18));
      if (tI !== null) r = slow(r, 0.3, win(t, tI - 0.1, tI + 0.65, 0.28));
      return r;
    };
    const shots = [{ k: 'lip', a: t0 }];
    if (tI === null) { if (tE > lipEnd + 0.3) shots.push({ k: 'fly', a: lipEnd }); }
    else {
      let s = lipEnd;
      if (tI - 0.6 > s + 0.5) {
        shots.push({ k: 'fly', a: s });
        if (heli) { // the cut comes 40% of the way through in screen time, not game time
          let real = 0, t = s; const total = [];
          for (; t < tI - 0.6; t += 0.01) { real += 0.01 / rate(t); total.push(real); }
          const j = total.findIndex(v => v >= real * 0.4);
          shots.push({ k: 'heli', a: s + Math.max(0, j) * 0.01 });
        }
        s = tI - 0.6;
      }
      shots.push({ k: 'hit', a: s });
      if (tE > tI + 2.1) shots.push({ k: 'after', a: tI + 1.6 });
    }
    P = {
      clock: t0, t0, tL, tI, tE, rate, rateNow: 1, shots, si: -1, shot: null, i: idxAt(t0), ei: 0, snap: true,
      cam: { pos: new THREE.Vector3(), look: new THREE.Vector3(), off: new THREE.Vector3(), fov: 45 },
      saved: { wheels: car.wheels.map(w => [w.l, w.ang, w.spin]), boost: car.boosting, wing: car.wingK },
    };
    applyEvents(t0, true); // whatever happened before the start (nothing to see yet)
    return true;
  }

  function applyEvents(t, silent) {
    const ev = R.ev, car = R.car;
    while (P.ei < ev.length && ev[P.ei].t <= t) {
      const e = ev[P.ei++], a = e.a;
      if (e.ch === 'car') {
        if (e.k === 'dent') car.dent(a[0], a[1], a[2], a[3]);
        else if (e.k === 'detach') car.looseVisual(car.parts[a[0]]);
        else if (e.k === 'glass') car.glass.visible = false;
        else if (e.k === 'eject') car.seated.visible = false;
      } else if (e.ch === 'ring') { const r = R.rings.list[a[0]]; if (r) { r.passed = true; r.hit = a[1]; r.t = 0; } }
      else if (e.ch === 'fx') { if (e.k === 'skid' || !silent) fx[e.k](...a); }
      else if (!silent) objs[e.ch][e.k](...a); // sounds, the crowd, screen flashes, the target
    }
  }

  function poseCar(dts) {
    const T = R.T.a, n = R.T.n;
    while (P.i < n - 2 && T[P.i + 1] <= P.clock) P.i++;
    const i = P.i, j = Math.min(i + 1, n - 1), f = j > i ? clamp((P.clock - T[i]) / (T[j] - T[i]), 0, 1) : 0;
    const car = R.car, a = R.C.a, o = i * R.C.w, o1 = j * R.C.w, g = car.group;
    g.position.set(lerp(a[o], a[o1], f), lerp(a[o + 1], a[o1 + 1], f), lerp(a[o + 2], a[o1 + 2], f));
    g.quaternion.slerpQuaternions(_q.set(a[o + 3], a[o + 4], a[o + 5], a[o + 6]), _q2.set(a[o1 + 3], a[o1 + 4], a[o1 + 5], a[o1 + 6]), f);
    car.boosting = a[o + 7] > 0.5;
    car.flames(car.boosting, a[o + 13] > 0.5);
    car.wobble(dts);
    if (car.mods) car.mods.setWing(lerp(a[o + 14], a[o1 + 14], f));
    car.wheels.forEach((w, k) => {
      if (w.off) return;
      w.l = lerp(a[o + CW + 2 * k], a[o1 + CW + 2 * k], f); w.spin = a[o + CW + 2 * k + 1];
      w.ang = (w.ang + w.spin * dts) % TAU;
      w.pivot.position.set(w.x, w.ya - w.l, w.z); w.spinner.rotation.x = w.ang;
    });
    if (car.gear) car.syncGear();
    return f;
  }

  function poseTracks(f) {
    const i = P.i;
    for (const k of R.tracks) {
      const live = k.start <= i;
      if (k.kind === 'rag') k.ref.visible = live;
      if (!live) continue;
      const b = k.b.a, last = (k.b.n - 1) * 8, o = Math.min((i - k.start) * 8, last), o1 = Math.min(o + 8, last);
      if (k.kind === 'prop') {
        const p = k.ref;
        if (b[o + 7] < 0.5) p.mesh.setMatrixAt(p.i, HIDE);
        else {
          const g = b[o1 + 7] > 0.5 ? f : 0;
          _p.set(lerp(b[o], b[o1], g), lerp(b[o + 1], b[o1 + 1], g), lerp(b[o + 2], b[o1 + 2], g));
          _q.set(b[o + 3], b[o + 4], b[o + 5], b[o + 6]).slerp(_q2.set(b[o1 + 3], b[o1 + 4], b[o1 + 5], b[o1 + 6]), g);
          p.mesh.setMatrixAt(p.i, _m.compose(_p, _q, _one));
        }
        p.mesh.instanceMatrix.needsUpdate = true;
      } else {
        const ob = k.ref;
        ob.position.set(lerp(b[o], b[o1], f), lerp(b[o + 1], b[o1 + 1], f), lerp(b[o + 2], b[o1 + 2], f));
        ob.quaternion.set(b[o + 3], b[o + 4], b[o + 5], b[o + 6]).slerp(_q2.set(b[o1 + 3], b[o1 + 4], b[o1 + 5], b[o1 + 6]), f);
      }
    }
  }

  // advance by dt real seconds; the returned rate is how fast game time runs (slow motion below 1)
  function step(dt) {
    if (!P) return { rate: 1, done: true };
    const r = P.rate(P.clock), dts = dt * r;
    P.clock = Math.min(P.tE, P.clock + dts);
    while (P.si + 1 < P.shots.length && P.clock >= P.shots[P.si + 1].a) { P.shot = P.shots[++P.si]; setupShot(P.shot); P.snap = true; }
    const f = poseCar(dts);
    applyEvents(P.clock, false);
    for (const g of R.car.deform) if (g.userData.dirty) { g.computeVertexNormals(); g.userData.dirty = false; }
    poseTracks(f);
    R.rings.update(Math.min(dts, dt)); // rings bob and twinkle at most in real time, even while the flight is sped up
    P.rateNow = r;
    return { rate: r, done: P.clock >= P.tE - 1e-6 };
  }

  function setupShot(s) {
    const car = R.car;
    if (s.k === 'lip') { // a crane shot beside the lip, high enough to see over the ramp's side wall
      carAt(P.tL, _a);
      s.pos = new THREE.Vector3(_a.x + 7.2, _a.y + 2.3, _a.z + 3.6);
    } else if (s.k === 'hit') { // down on the ground, ahead of the crash and off to the side
      carAt(P.tI, _a); velAt(P.tI - 0.12, _b); _b.y = 0;
      if (_b.lengthSq() < 0.5) _b.set(0, 0, 1);
      _b.normalize();
      const x = _a.x + _b.x * 10 + _b.z * 10.5, z = _a.z + _b.z * 10 - _b.x * 10.5; // far enough to stay out of the dust
      s.pos = new THREE.Vector3(x, heightAt(z, x) + 2, z);
    } else if (s.k === 'heli') { // hovering beyond the landing zone and to the side (over the street in the city), looking back up the flight
      carAt(P.tI, _a);
      let peak = _a.y; // above the highest point still to come, so it looks down on the car with the ground behind it
      for (let t = s.a; t < P.tI; t += 0.05) peak = Math.max(peak, carAt(t, _b).y);
      const city = arena() === 'city', H = Math.max(peak + 16, _a.y + 31), h = Math.max(40, (H - _a.y) * 0.85);
      const x = _a.x + (city ? 5 : h * 0.74), z = _a.z + (city ? h : h * 0.67);
      s.pos = new THREE.Vector3(x, Math.max(H, heightAt(z, x) + 25), z); s.t = 0;
    } else if (s.k === 'after') { // a slow orbit round the wreck, starting from where the crash camera was
      const p = car.group.position, c = P.cam.pos;
      s.ang = Math.atan2(c.x - p.x, c.z - p.z); s.ctr = p.clone(); s.vel = new THREE.Vector3();
    }
  }

  // the replay camera this frame; aspect: screen width / height
  function camera(dt, aspect) {
    const s = P.shot, c = P.cam, car = R.car, p = car.group.position;
    // TV-style zoom: the lens keeps the car about the same size whatever the distance (the bars hide a fifth of the height)
    const zoom = (d, size, lo, hi) => clamp(2 * Math.atan(size / (Math.max(0.5, d) * Math.min(1, aspect) * 0.8)) * DEG, lo, hi);
    const L = Math.max(3.4, car.S.L);
    let fov = 45, k = 9;
    _c.copy(p);
    if (!s || s.k === 'lip' || s.k === 'hit') {
      c.pos.copy(s ? s.pos : _a.set(p.x + 6, p.y + 1, p.z + 4));
      fov = zoom(c.pos.distanceTo(p), L * (s && s.k === 'hit' ? 1.15 : 0.9), 13, 64);
    } else if (s.k === 'fly') { // alongside, a little behind, looking where the car is heading
      velAt(P.clock, _b);
      c.pos.set(p.x + 8.5, p.y + 1.4, p.z - 4.5);
      fov = zoom(9.8, L * 1.25, 30, 72);
      // lead the car, but by no more than a third of the half-width in view, so a narrow phone screen keeps it in shot
      const half = 9.8 * Math.tan(fov / DEG / 2) * aspect, lead = _b.length() * 0.08;
      if (lead > 0.01) _c.addScaledVector(_b, Math.min(lead, half * 0.33) / lead * 0.08);
    } else if (s.k === 'heli') { // a long lens from a hovering helicopter: it drifts, and the operator's hands shake a little
      s.t += dt;
      c.pos.set(s.pos.x + Math.sin(s.t * 0.5) * 1.2, s.pos.y + Math.sin(s.t * 0.37) * 0.6, s.pos.z + Math.sin(s.t * 0.29 + 1) * 1.2);
      const d = c.pos.distanceTo(p), j = d * 0.003;
      _c.x += (Math.sin(s.t * 2.3) + Math.sin(s.t * 3.7 + 1) * 0.5) * j;
      _c.y += (Math.sin(s.t * 1.9 + 2) + Math.sin(s.t * 4.1) * 0.4) * j;
      fov = zoom(d, L * 1.15, 4, 40); k = 7;
    } else {
      s.ang += dt * 0.32;
      velAt(P.clock, _b); s.vel.lerp(_b, damp(4, dt));
      _a.copy(p).addScaledVector(s.vel, 0.35); // lead a sliding wreck a little so it stays in the middle
      s.ctr.lerp(_a, damp(6, dt));
      const r = 11;
      c.pos.set(s.ctr.x + Math.sin(s.ang) * r, Math.max(s.ctr.y, 0) + 3.4, s.ctr.z + Math.cos(s.ang) * r);
      _c.copy(s.ctr);
      fov = zoom(r, L * 1.5, 30, 72); k = 6;
    }
    const gy = heightAt(c.pos.z, c.pos.x) + 0.6;
    if (c.pos.y < gy) c.pos.y = gy;
    // the aim is smoothed as an offset from the car, so the car can't slip out of shot even when the replay runs fast
    _c.sub(p);
    if (P.snap) { c.off.copy(_c); c.fov = fov; P.snap = false; }
    else { c.off.lerp(_c, damp(k, dt)); c.fov += (fov - c.fov) * damp(5, dt); }
    c.look.copy(p).add(c.off);
    return c;
  }

  // engine sound settings at the replay's current moment
  function engine() {
    const a = R.C.a, o = P.i * R.C.w;
    return [a[o + 8] > 0.5, a[o + 9], a[o + 10], a[o + 11], a[o + 7] > 0.5, a[o + 12], a[o + 13] > 0.5];
  }

  // end of the replay (or skipped): everything still to come happens at once, without the effects,
  // and the car, the loose parts and the props go back onto their physics bodies
  function finish() {
    if (!P) return;
    applyEvents(Infinity, true);
    const car = R.car;
    car.wheels.forEach((w, k) => { [w.l, w.ang, w.spin] = P.saved.wheels[k]; });
    car.boosting = P.saved.boost;
    if (car.mods) car.mods.setWing(P.saved.wing);
    car.wob.t = 9; car.root.scale.set(1, 1, 1); // no squash left over from a bounce cut short
    for (const d of car.ragdoll) d.obj.visible = true;
    car.sync(0);
    R.props.syncAll();
    R.rings.update(1);
    P = null; R.live = true;
  }

  return {
    begin, setRec, now, sample, ready, start, step, camera, engine, finish,
    clear() { R = null; P = null; },
    get playing() { return !!P; },
    get touched() { return !!P && R.touchT !== null && P.clock >= R.touchT; },
    get slow() { return !!P && P.rateNow < 0.55; },
    get shot() { return P && P.shot ? P.shot.k : null; },
    get clock() { return P ? P.clock - P.t0 : 0; },
    get info() { return R && { n: R.T.n, ev: R.ev.length, tracks: R.tracks.length, launchT: R.launchT, touchT: R.touchT, clock: P && P.clock, tE: P && P.tE, shot: P && P.shot && P.shot.k }; },
  };
}
