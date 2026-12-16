// Jet Field's traffic: airliners landing on and taking off from the far runway, one taxiing past the terminal, and
// the air show: five jets that roar in low over the car trailing coloured smoke, pull up into the vertical far down
// the runway and split in a bomb burst. All their lights move with them, they lay shadows on the grass, and they say
// where they are so the game can play their roar.
import * as THREE from '../vendor/three.min.js';
import * as TX from './textures.js';
import { airliner, airlinerGear, airlinerLights, showJet, SHOW_LIGHTS } from './aircraft.js';
import { Lights } from './glow.js';

export const RWY2 = { x: -480, half: 22, z0: -900, z1: 1900 }; // the far runway (18L/36R), used landing and taking off towards -z
export const TWB = -560;                                       // its parallel taxiway, B
export const EXIT_Z = 520;                                     // where the rapid exit leaves the runway for taxiway B
const TD = RWY2.z1 - 300;                                      // where arrivals put their wheels down
const LIVERIES = [0xd7263d, 0x1f5fbf, 0x14a39a, 0xf28c28, 0x7b3fbf, 0x2f9e5a, 0x13213d, 0xb8902f];
const MARK = 0xff00ff;                                         // the livery the airliners are built in, repainted later
const DEG = Math.PI / 180;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const glideY = d => 0.0524 * d * smooth(-50, 420, d); // a 3° approach, flaring over the last few hundred metres

// a route along the ground: straight legs with their corners rounded off; at(s) gives the point s metres along it
export class Route {
  constructor(pts, R = 40) {
    const P = [pts[0].slice()];
    for (let i = 1; i < pts.length - 1; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], [cx, cz] = pts[i + 1];
      let d1x = bx - ax, d1z = bz - az; const l1 = Math.hypot(d1x, d1z); d1x /= l1; d1z /= l1;
      let d2x = cx - bx, d2z = cz - bz; const l2 = Math.hypot(d2x, d2z); d2x /= l2; d2z /= l2;
      const dot = Math.max(-1, Math.min(1, d1x * d2x + d1z * d2z)), ang = Math.acos(dot);
      if (ang < 1e-3) { P.push([bx, bz]); continue; }
      const t = Math.min(R * Math.tan(ang / 2), l1 / 2, l2 / 2), r = t / Math.tan(ang / 2);
      const p1x = bx - d1x * t, p1z = bz - d1z * t, p2x = bx + d2x * t, p2z = bz + d2z * t;
      let nx = d2x - d1x * dot, nz = d2z - d1z * dot; const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;
      const ox = p1x + nx * r, oz = p1z + nz * r, v1x = p1x - ox, v1z = p1z - oz, v2x = p2x - ox, v2z = p2z - oz;
      const n = Math.max(2, Math.ceil(ang / 0.06)), sa = Math.sin(ang);
      for (let k = 0; k <= n; k++) { const u = k / n, a = Math.sin((1 - u) * ang) / sa, b = Math.sin(u * ang) / sa; P.push([ox + v1x * a + v2x * b, oz + v1z * a + v2z * b]); }
    }
    P.push(pts[pts.length - 1].slice());
    this.P = P; this.S = [0]; this.Y = [];
    for (let i = 1; i < P.length; i++) this.S.push(this.S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    for (let i = 0; i < P.length; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; this.Y.push(Math.atan2(b[0] - a[0], b[1] - a[1])); }
    this.len = this.S[this.S.length - 1];
  }
  // the point s along it, and the heading there (yaw: the turn about y that takes +z to it)
  at(s, out) {
    const S = this.S; s = Math.max(0, Math.min(this.len, s));
    let lo = 0, hi = S.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const a = this.P[lo], b = this.P[hi], u = (s - S[lo]) / Math.max(1e-6, S[hi] - S[lo]);
    let dy = this.Y[hi] - this.Y[lo]; dy -= Math.round(dy / (2 * Math.PI)) * 2 * Math.PI;
    out.x = a[0] + (b[0] - a[0]) * u; out.z = a[1] + (b[1] - a[1]) * u; out.yaw = this.Y[lo] + dy * u;
    return out;
  }
}
// arrivals: down the approach, along the runway, off at the rapid exit onto taxiway B, then away east to the cargo sheds
export const ARRIVE = new Route([[RWY2.x, 7000], [RWY2.x, EXIT_Z], [TWB, EXIT_Z - 80], [TWB, 300], [-1150, 300]], 60);
// departures: up taxiway B, onto the runway's far end, then the take-off run and away south
export const DEPART = new Route([[TWB, 1420], [TWB, 1885], [RWY2.x, 1885], [RWY2.x, -12000]], 34);
const S_TD = 7000 - TD, S_LINEUP = DEPART.len - (1845 + 12000);
const TAXI = new Route([[92, 1470], [92, -330]]);

// ---------- smoke trails: ribbons that face the camera, widen and fade as they age ----------
const SMOKE_VS = /* glsl */`
  attribute vec3 aDir, aCol; attribute vec2 aAS; // age 0..1 (more: none), side -1/1
  uniform float uW0, uW1;
  varying vec3 vCol; varying vec2 vAS; varying float vD;
  void main() {
    vec3 wp = position;
    vec3 sd = cross(aDir, cameraPosition - wp); float l = length(sd); sd = l > 1e-4 ? sd / l : vec3(0.0, 1.0, 0.0);
    wp += sd * aAS.y * mix(uW0, uW1, sqrt(clamp(aAS.x, 0.0, 1.0)));
    vCol = aCol; vAS = aAS;
    vec4 mv = viewMatrix * vec4(wp, 1.0); vD = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const SMOKE_FS = /* glsl */`
  uniform vec3 uLight, uFogCol; uniform vec2 uFog, uNear; uniform float uA, uGlow;
  varying vec3 vCol; varying vec2 vAS; varying float vD;
  void main() {
    float age = vAS.x; if (age > 1.0) discard;
    float a = (1.0 - vAS.y * vAS.y) * smoothstep(0.0, 0.012, age) * pow(1.0 - age, 1.5) * uA;
    a *= 0.25 + 0.75 * smoothstep(uNear.x, uNear.y, vD); // thinner close by, so a trail overhead doesn't fill the screen
    float f = smoothstep(uFog.x, uFog.y, vD);
    vec3 c = vCol * uLight * (0.92 + 0.08 * vAS.y);
    if (uGlow > 0.5) gl_FragColor = vec4(c * a * (1.0 - f) * 1.15, 1.0); // after dark: trails of light
    else gl_FragColor = vec4(mix(c, uFogCol, f), a * (1.0 - 0.6 * f));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const TRAIL = 200, EMIT = 0.075, LIFE = 15; // points in each jet's trail, seconds between them, seconds a trail lasts
const JETS = 5;
const FORM = [[0, 0, 0], [-13, -2.5, 16], [13, -2.5, 16], [-26, -5, 32], [26, -5, 32]]; // each jet: right, up and behind the leader
const BURST = [null, 225, 135, 315, 45].map(a => (a === null ? null : a * DEG));         // where each splits off to; the leader climbs on
const FAN = [0, -28, 28, -56, 56].map(a => a * DEG), FAN_R = 300, FAN_UP = [10 * DEG, 6 * DEG, 6 * DEG, 4 * DEG, 4 * DEG]; // the fan break: turns and climbs
const SMOKE = ['#ffffff', '#ff6a1a', '#ff6a1a', '#2e9bff', '#2e9bff'];

export function createTraffic(grp, { mat, arenaTex }) {
  const lights = new Lights(), anchors = [];
  const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3(), _x = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3(), _b = new THREE.Vector3();
  const at = { x: 0, z: 0, yaw: 0 };
  const paintTex = arenaTex('airPaint', TX.airPaint), PC = TX.AIR_PAINT.plane;

  // ---------- airliners: folding gear, repainted for each flight, their lights and a shadow on the ground ----------
  const shadowGeo = new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2);
  {
    const uv = shadowGeo.attributes.uv, u0 = (PC[0] + 2) / 2048, u1 = (PC[0] + PC[2] - 2) / 2048;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? 254 / 256 : 2 / 256);
  }
  const liner = () => {
    const geo = airliner(MARK, { gear: false }), body = new THREE.Mesh(geo, mat), gear = new THREE.Mesh(airlinerGear(), mat), g = new THREE.Group();
    g.add(body, gear); g.visible = false; grp.add(g);
    const col = geo.attributes.color, mk = new THREE.Color(MARK), idx = [];
    for (let i = 0; i < col.count; i++) if (Math.abs(col.getX(i) - mk.r) + Math.abs(col.getY(i) - mk.g) + Math.abs(col.getZ(i) - mk.b) < 0.02) idx.push(i);
    const sh = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: paintTex, color: 0x000000, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    sh.renderOrder = -1; sh.visible = false; grp.add(sh);
    const first = anchors.length;
    for (const a of airlinerLights()) { anchors.push({ ...a, obj: g }); lights.add(0, -1e4, 0, a.c, a.i, a.s, a.per || 0, a.ph || 0); }
    const p = { g, gear, sh, first, route: null, s: 0, v: 0, y: 0, pitch: 0, phase: 'off', t: 0, cool: 0, land: false, taxi: false, loud: 0, pos: g.position, vel: new THREE.Vector3(), last: new THREE.Vector3() };
    p.paint = hex => { const c = new THREE.Color(hex); for (const i of idx) col.setXYZ(i, c.r, c.g, c.b); col.needsUpdate = true; };
    return p;
  };
  const A = liner(), B = liner(), C = liner(), PLANES = [A, B, C];
  let livery = Math.floor(Math.random() * LIVERIES.length);
  const fly = (p, route, s, phase) => { p.paint(LIVERIES[livery++ % LIVERIES.length]); p.route = route; p.s = s; p.phase = phase; p.t = 0; p.g.visible = true; p.gear.visible = true; p.y = 0; p.pitch = 0; p.gam = 0; p.v = 0; p.fresh = true; };
  // put it where its route, height and attitude say
  const put = p => {
    p.route.at(p.s, at);
    p.pos.set(at.x, p.y, at.z);
    p.g.rotation.set(-p.pitch, at.yaw, 0, 'YXZ');
  };

  // ---------- the show's jets: one instanced mesh, their lights, their smoke ----------
  const jets = new THREE.InstancedMesh(showJet(), mat, JETS); jets.frustumCulled = false; jets.visible = false; grp.add(jets);
  for (let j = 0; j < JETS; j++) for (const a of SHOW_LIGHTS) { anchors.push({ ...a, jet: j }); lights.add(0, -1e4, 0, a.c, a.i, a.s, a.per || 0, (a.ph || 0) + j * 0.17); }
  const glow = lights.points(true); grp.add(glow.pts);
  const lp = glow.pts.geometry.attributes.position;
  const jetM = Array.from({ length: JETS }, () => new THREE.Matrix4());

  const NV = JETS * TRAIL * 2;
  const SM = new Float32Array(NV * 3), SD = new Float32Array(NV * 3), SA = new Float32Array(NV * 2), SC = new Float32Array(NV * 3);
  const idx = [];
  for (let j = 0; j < JETS; j++) for (let i = 0; i < TRAIL - 1; i++) { const a = (j * TRAIL + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const sg = new THREE.BufferGeometry();
  const sp = new THREE.BufferAttribute(SM, 3).setUsage(THREE.DynamicDrawUsage), sdir = new THREE.BufferAttribute(SD, 3).setUsage(THREE.DynamicDrawUsage), sas = new THREE.BufferAttribute(SA, 2).setUsage(THREE.DynamicDrawUsage);
  sg.setAttribute('position', sp); sg.setAttribute('aDir', sdir); sg.setAttribute('aAS', sas); sg.setAttribute('aCol', new THREE.BufferAttribute(SC, 3)); sg.setIndex(idx);
  const cc = new THREE.Color();
  for (let j = 0; j < JETS; j++) { cc.set(SMOKE[j]); for (let i = 0; i < TRAIL * 2; i++) SC.set([cc.r, cc.g, cc.b], (j * TRAIL * 2 + i) * 3); }
  const su = { uW0: { value: 1.3 }, uW1: { value: 11 }, uLight: { value: new THREE.Color(1, 1, 1) }, uFogCol: { value: new THREE.Color() }, uFog: { value: new THREE.Vector2(400, 4000) }, uNear: { value: new THREE.Vector2(15, 90) }, uA: { value: 0.85 }, uGlow: { value: 0 } };
  const smokeMat = new THREE.ShaderMaterial({ uniforms: su, vertexShader: SMOKE_VS, fragmentShader: SMOKE_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const smoke = new THREE.Mesh(sg, smokeMat); smoke.frustumCulled = false; smoke.renderOrder = 5; smoke.visible = false; grp.add(smoke);
  const trails = Array.from({ length: JETS }, () => ({ P: [], emit: 0 })); // each point: [x, y, z, time]

  // ---------- the show's flight path, from the distance flown ----------
  // straight and level towards the pull-up point O on heading h; a quarter loop up; then each jet pulls out of the
  // vertical towards its own side and rolls upright (the leader climbs on), and flies away
  const show = { on: false, kind: '', s: 0, t: 0, last: -1e9, lastRun: -1e9, O: new THREE.Vector3(), h: new THREE.Vector3(0, 0, 1), rt: new THREE.Vector3(), S1: 1100, v: 130, R1: 250, R2: 200, end: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3() };
  const UPV = new THREE.Vector3(0, 1, 0);
  function jetAt(j, s, out, fwd, up) {
    const { O, h, rt, S1, R1, R2 } = show, [ox, oy] = FORM[j];
    const q1 = Math.PI / 2 * R1, q2 = Math.PI / 2 * R2;
    const base = _q.copy(O).addScaledVector(rt, ox);
    if (s < S1) { out.copy(base).addScaledVector(h, s - S1).addScaledVector(UPV, oy * (1 - smooth(S1 - 200, S1, s))); fwd.copy(h); up.copy(UPV); return; }
    s -= S1;
    if (show.mode === 'fan') { // each turns away to its own side, banked over, climbing; the leader climbs straight on
      const F = FAN[j], sg = Math.sign(F) || 1, La = FAN_R * Math.abs(F), u = Math.min(s, La), a = u / FAN_R, cl = Math.sin(FAN_UP[j]);
      const side = _b.copy(rt).multiplyScalar(sg);
      out.copy(base).addScaledVector(h, FAN_R * Math.sin(a)).addScaledVector(side, FAN_R * (1 - Math.cos(a))).addScaledVector(UPV, s * cl);
      fwd.copy(h).multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
      if (s > La) out.addScaledVector(fwd, s - La);
      const bank = F ? 1.05 * smooth(0, 0.18 * La, s) * (1 - smooth(0.82 * La, La, s)) : 0;
      const inward = _x.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(h, -Math.sin(a));
      up.copy(UPV).multiplyScalar(Math.cos(bank)).addScaledVector(inward, Math.sin(bank));
      fwd.addScaledVector(UPV, cl).normalize();
      return;
    }
    if (s < q1) {
      const a = s / R1;
      out.copy(base).addScaledVector(h, R1 * Math.sin(a)).addScaledVector(UPV, R1 * (1 - Math.cos(a)));
      fwd.copy(h).multiplyScalar(Math.cos(a)).addScaledVector(UPV, Math.sin(a)); up.copy(h).multiplyScalar(-Math.sin(a)).addScaledVector(UPV, Math.cos(a));
      return;
    }
    s -= q1;
    const Q = base.addScaledVector(h, R1).addScaledVector(UPV, R1); // the top of the quarter loop: going straight up
    const ang = BURST[j];
    if (ang === null) { out.copy(Q).addScaledVector(UPV, s); fwd.copy(UPV); up.copy(h).negate(); return; }
    const b = _b.copy(h).multiplyScalar(Math.cos(ang)).addScaledVector(rt, Math.sin(ang));
    if (s < q2) {
      const be = s / R2, k = smooth(0, 0.3, be / (Math.PI / 2));
      out.copy(Q).addScaledVector(b, R2 * (1 - Math.cos(be))).addScaledVector(UPV, R2 * Math.sin(be));
      fwd.copy(b).multiplyScalar(Math.sin(be)).addScaledVector(UPV, Math.cos(be));
      up.copy(b).multiplyScalar(Math.cos(be)).addScaledVector(UPV, -Math.sin(be)).multiplyScalar(k).addScaledVector(h, -(1 - k)).normalize(); // rolls to face its way out first
      return;
    }
    s -= q2; // level and inverted at first: half-roll upright, then fly away, sinking a little
    out.copy(Q).addScaledVector(b, R2 + s).addScaledVector(UPV, R2 - s * 0.06); fwd.copy(b).addScaledVector(UPV, -0.06).normalize();
    const roll = Math.PI * (1 - smooth(20, 260, s)), side = _x.crossVectors(fwd, UPV).normalize();
    up.copy(UPV).multiplyScalar(Math.cos(roll)).addScaledVector(side, Math.sin(roll));
  }
  function startShow(kind, O, h, S1, v) {
    show.on = true; show.kind = kind; show.mode = kind === 'run' ? 'fan' : 'burst'; show.s = 40; show.t = 0; show.v = v; show.O.copy(O); show.h.copy(h).normalize(); show.S1 = S1; show.R1 = kind === 'run' ? 250 : 200; show.R2 = kind === 'run' ? 200 : 160;
    show.rt.set(-show.h.z, 0, show.h.x); // the jets' right-hand side is -rt; rt only spreads the formation
    show.end = S1 + (show.mode === 'fan' ? 2600 : Math.PI / 2 * (show.R1 + show.R2) + 1700);
    show.last = performance.now() / 1000;
    jets.visible = true; smoke.visible = true;
    for (const tr of trails) { tr.P.length = 0; tr.emit = 0; }
  }

  // ---------- frustum, for not popping in or out where someone could see ----------
  const frustum = new THREE.Frustum(), _sph = new THREE.Sphere(), _pm = new THREE.Matrix4();
  const seen = (x, y, z) => { _sph.center.set(x, y, z); _sph.radius = 40; return frustum.intersectsSphere(_sph); };
  const seenAt = (route, s) => { route.at(s, at); return seen(at.x, 5, at.z); };

  // ---------- the three airliners' days ----------
  function stepArrival(p, dt) {
    if (p.phase === 'off') { p.cool -= dt; if (p.cool <= 0) { fly(p, ARRIVE, S_TD - 3300, 'approach'); p.v = 72; p.land = true; p.taxi = false; } return; }
    p.t += dt;
    if (p.phase === 'approach') {
      p.v = Math.max(66, p.v - dt * 0.2); p.s += p.v * dt;
      const d = S_TD - p.s; p.y = glideY(d);
      p.pitch = (2.6 + 3.2 * (1 - smooth(20, 380, d))) * DEG;
      p.loud = 0.55;
      if (d <= 0) { p.phase = 'rollout'; p.t = 0; p.y = 0; }
    } else if (p.phase === 'rollout') {
      p.v = Math.max(12, p.v - dt * (p.t > 2 ? 2.4 : 0.6)); p.s += p.v * dt;
      p.pitch = Math.max(0, 5.8 - Math.max(0, p.t - 1.2) * 2.6) * DEG; // the nose comes down
      p.loud = p.t > 1.5 && p.t < 11 ? 1 : 0.5;                     // reverse thrust
      if (p.v <= 12.01) { p.phase = 'taxi'; p.t = 0; p.land = false; p.taxi = true; }
    } else {
      p.v += (10 - p.v) * Math.min(1, dt * 0.3); p.s += p.v * dt; p.loud = 0.25;
      if (p.s >= p.route.len - 1 || (p.t > 30 && !seen(p.pos.x, 5, p.pos.z))) { p.phase = 'off'; p.g.visible = false; p.cool = 6 + Math.random() * 14; }
    }
  }
  function stepDeparture(p, dt) {
    if (p.phase === 'off') { p.cool -= dt; if (p.cool <= 0 && !seenAt(DEPART, 0)) { fly(p, DEPART, 0, 'taxi'); p.v = 9; p.land = false; p.taxi = true; } return; }
    p.t += dt;
    if (p.phase === 'taxi') {
      p.v = Math.min(9, Math.sqrt(Math.max(0, 2 * 0.9 * (S_LINEUP - p.s)))); p.s = Math.min(S_LINEUP, p.s + Math.max(0.3, p.v) * dt); p.loud = 0.25;
      if (p.s >= S_LINEUP - 0.05) { p.phase = 'hold'; p.t = 0; p.v = 0; p.land = true; }
    } else if (p.phase === 'hold') { p.loud = 0.3 + 0.4 * smooth(2, 5, p.t); if (p.t > 5) { p.phase = 'roll'; p.t = 0; } }
    else {
      p.v = Math.min(90, p.v + dt * (p.phase === 'roll' ? 2.5 : 1.0)); p.loud = 1;
      if (p.v > 70) p.pitch = Math.min(9 * DEG, p.pitch + dt * 3.0 * DEG);
      if (p.phase === 'roll' && p.pitch > 6.5 * DEG) { p.phase = 'climb'; p.t = 0; }
      if (p.phase === 'climb') {
        p.gam = Math.min(8 * DEG, p.gam + dt * 2.2 * DEG);
        if (p.t > 4) p.gear.visible = false;
        if (p.t > 25) p.land = false;
        p.taxi = false; p.loud = Math.max(0.55, 1 - p.t * 0.012);
      }
      p.s += p.v * Math.cos(p.gam) * dt; p.y += p.v * Math.sin(p.gam) * dt;
      if ((p.y > 1300 || p.s > p.route.len - 100) && !seen(p.pos.x, p.pos.y, p.pos.z)) { p.phase = 'off'; p.g.visible = false; p.cool = 10 + Math.random() * 16; }
    }
  }
  function stepTaxi(p, dt) {
    if (p.phase === 'off') { p.cool -= dt; if (p.cool <= 0 && !seenAt(TAXI, 0)) { fly(p, TAXI, 0, 'taxi'); p.v = 8.5; p.land = false; p.taxi = true; } return; }
    p.t += dt; p.loud = 0.22;
    if (p.s < TAXI.len) p.s = Math.min(TAXI.len, p.s + p.v * dt);
    else if (!seen(p.pos.x, 5, p.pos.z)) { p.phase = 'off'; p.g.visible = false; p.cool = 4 + Math.random() * 10; } // waits at the end till no one is looking
  }
  // on arriving in the arena: everyone somewhere along the way
  fly(A, ARRIVE, S_TD - 2200, 'approach'); A.v = 68; A.land = true; A.taxi = false;
  fly(B, DEPART, S_LINEUP, 'roll'); B.v = 26; B.s += 26 * 26 / 5; B.land = true;
  fly(C, TAXI, 380, 'taxi'); C.v = 8.5; C.taxi = true;

  // ---------- each frame: lights where the aircraft are, shadows under them ----------
  const sunOff = new THREE.Vector2(0.5, 0.5); let shadeK = 0.4;
  function placeLights() {
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      if (a.jet !== undefined) {
        if (!jets.visible) { lp.setXYZ(i, 0, -1e4, 0); continue; }
        _v.set(a.p[0], a.p[1], a.p[2]).applyMatrix4(jetM[a.jet]); lp.setXYZ(i, _v.x, _v.y, _v.z); continue;
      }
      const o = a.obj, pl = o === A.g ? A : o === B.g ? B : C;
      if (!o.visible || (a.k === 'land' && !pl.land) || (a.k === 'taxi' && !pl.taxi)) { lp.setXYZ(i, 0, -1e4, 0); continue; }
      _v.set(a.p[0], a.p[1], a.p[2]).applyMatrix4(o.matrixWorld); lp.setXYZ(i, _v.x, _v.y, _v.z);
    }
    lp.needsUpdate = true;
  }
  function placeShadow(p) {
    const h = p.y + 3.6, k = shadeK * (1 - smooth(20, 170, h * sunOff.length())); // cast from the body, a few metres up
    p.sh.visible = p.g.visible && k > 0.01;
    if (!p.sh.visible) return;
    p.sh.position.set(p.pos.x + sunOff.x * h, 0.07, p.pos.z + sunOff.y * h);
    p.sh.rotation.y = p.g.rotation.y;
    p.sh.material.opacity = k;
  }

  function stepShow(dt) {
    if (!show.on) return;
    show.t += dt; show.s += show.v * dt;
    for (let j = 0; j < JETS; j++) {
      const s = show.s - FORM[j][2];
      jetAt(j, Math.max(0, s), _p, _f, _u);
      _x.crossVectors(_u, _f).normalize(); _u.crossVectors(_f, _x).normalize();
      jetM[j].makeBasis(_x, _u, _f).setPosition(_p);
      jets.setMatrixAt(j, jetM[j]);
      const tr = trails[j], smoking = s < show.end - 500;
      tr.emit -= dt;
      if (smoking && tr.emit <= 0) {
        tr.emit += EMIT; if (tr.emit < 0) tr.emit = EMIT;
        tr.P.push([_p.x - _f.x * 6.3 + _u.x * 1.6, _p.y - _f.y * 6.3 + _u.y * 1.6, _p.z - _f.z * 6.3 + _u.z * 1.6, show.t]);
        if (tr.P.length > TRAIL) tr.P.shift();
      }
      if (j === 0) { show.pos.copy(_p); show.vel.copy(_f).multiplyScalar(show.v); }
    }
    jets.instanceMatrix.needsUpdate = true;
    if (show.s > show.end) jets.visible = false;
    if (show.s > show.end && trails.every(tr => !tr.P.length || show.t - tr.P[tr.P.length - 1][3] > LIFE)) { show.on = false; smoke.visible = false; return; }
    // the ribbons, oldest point first; spare points sit at the oldest one, aged out, so their quads draw nothing
    for (let j = 0; j < JETS; j++) {
      const P = trails[j].P, n = P.length, base = j * TRAIL * 2;
      for (let i = 0; i < TRAIL; i++) {
        const k = Math.max(0, i - (TRAIL - n)), pt = P[Math.min(k, n - 1)];
        let age = 2, dx = 0, dy = 1, dz = 0, x = 0, y = -1e4, z = 0;
        if (pt && i >= TRAIL - n) {
          age = (show.t - pt[3]) / LIFE; x = pt[0]; y = pt[1]; z = pt[2];
          const a = P[Math.max(0, k - 1)], b = P[Math.min(n - 1, k + 1)];
          dx = b[0] - a[0]; dy = b[1] - a[1]; dz = b[2] - a[2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
        } else if (n) { x = P[0][0]; y = P[0][1]; z = P[0][2]; }
        for (let sd = 0; sd < 2; sd++) {
          const v = base + i * 2 + sd;
          SM[v * 3] = x; SM[v * 3 + 1] = y; SM[v * 3 + 2] = z;
          SD[v * 3] = dx; SD[v * 3 + 1] = dy; SD[v * 3 + 2] = dz;
          SA[v * 2] = age; SA[v * 2 + 1] = sd ? 1 : -1;
        }
      }
    }
    sp.needsUpdate = true; sdir.needsUpdate = true; sas.needsUpdate = true;
  }

  const src = p => ({ kind: 'liner', get pos() { return p.pos; }, get vel() { return p.vel; }, get loud() { return p.g.visible ? p.loud : 0; } });
  return {
    // where the noisy things are, for the game to play them
    sources: [src(A), src(B), src(C), { kind: 'jets', get pos() { return show.pos; }, get vel() { return show.vel; }, get loud() { return show.on && jets.visible ? 1 : 0; } }],
    get showOn() { return show.on; },
    // the air show over a run: the jets come in low from behind the car as it sets off, race on down the runway and fan out
    launch(car) {
      const now = performance.now() / 1000;
      if ((show.on && show.kind === 'run') || now - show.lastRun < 45) return; // a show in the garage gives way
      show.lastRun = now;
      const z = car ? car.z : 0, pz = Math.max(560, z + 720);
      startShow('run', _v.set(-6, 40, pz), _f.set(0, 0, 1), pz - (z - 240), 140);
    },
    setTime(T) {
      const night = T.lamps > 0.5 ? 1 : T.lamps > 0 ? 0.45 : 0;
      glow.u.uI.value = night > 0.5 ? 1 : night > 0 ? 0.85 : 0.65; glow.u.uFog.value.set(T.fogNear * 2, T.fogFar * 1.6);
      su.uFogCol.value.set(T.fog); su.uFog.value.set(T.fogNear, T.fogFar * 1.1);
      su.uGlow.value = night > 0.5 ? 1 : 0;
      smokeMat.blending = night > 0.5 ? THREE.AdditiveBlending : THREE.NormalBlending; smokeMat.needsUpdate = true;
      su.uW0.value = night > 0.5 ? 0.4 : 1.3; su.uW1.value = night > 0.5 ? 2.4 : 11; su.uNear.value.set(night > 0.5 ? 40 : 15, night > 0.5 ? 220 : 90);
      su.uLight.value.set(night > 0.5 ? '#ffe2bd' : night > 0 ? '#ffd2b0' : '#ffffff');
      su.uA.value = night > 0.5 ? 0.85 : 0.8;
      const sy = Math.max(0.12, T.sun[1]);
      sunOff.set(-T.sun[0] / sy, -T.sun[2] / sy); shadeK = night > 0.5 ? 0.16 : night > 0 ? 0.32 : 0.45;
    },
    update(dt, cam, px, mode) {
      if (cam) { _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(_pm); }
      glow.u.uTime.value += dt; if (px) glow.u.uPx.value = px;
      if (dt > 0) {
        stepArrival(A, dt); stepDeparture(B, dt); stepTaxi(C, dt);
        // in the garage the team now and then sweeps in low over the turntable and pulls up beyond
        if (mode === 'garage' && !show.on && performance.now() / 1000 - show.last > 70) {
          const h = _f.set(-0.83, 0, -0.56).normalize();
          startShow('garage', _v.set(30, 0, -24).addScaledVector(h, 1150).setY(64), h, 1150 + 320, 125);
        }
        stepShow(dt);
      }
      for (const p of PLANES) {
        if (p.phase !== 'off') { put(p); p.g.updateMatrixWorld(); if (dt > 0 && !p.fresh) p.vel.subVectors(p.pos, p.last).divideScalar(dt); p.last.copy(p.pos); p.fresh = false; }
        placeShadow(p);
      }
      placeLights();
    },
  };
}
