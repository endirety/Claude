// Life in the desert: tumbleweeds bowling across the landing field in the wind (the car punts them into the air),
// vultures circling high over the landing zone, and a dust devil wandering out on the flats.
import * as THREE from '../vendor/three.min.js';
import { rng, merge } from './geo.js';

// lanes across the field that miss the grandstands (they stand beside z 22..74, 150..198 and 330..370)
export const LANES = [[84, 142], [206, 322], [378, 620]];
const X0 = -150, X1 = 150;

// a tangle of bent twigs: thin arcs of torus at random tilts, a few shades of straw
function weedGeo() {
  const r = rng(77), parts = [];
  const cols = ['#9b7a4a', '#b08c56', '#7f6038', '#c3a06a', '#8d6c40'].map(c => new THREE.Color(c));
  for (let i = 0; i < 34; i++) {
    const rad = 0.5 + r() * 0.48, arc = Math.PI * (1.1 + r() * 0.9);
    const g = new THREE.TorusGeometry(rad, 0.032 + r() * 0.024, 3, 9, arc);
    g.rotateZ(r() * Math.PI * 2); g.rotateX(r() * Math.PI); g.rotateY(r() * Math.PI * 2);
    g.translate((r() - 0.5) * 0.18, (r() - 0.5) * 0.18, (r() - 0.5) * 0.18);
    const c = cols[i % cols.length], n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
  }
  return merge(parts);
}

// a soaring bird: a slim body, broad fingered wings and a fan of tail, wingspan about 3 m
function birdGeo() {
  const P = [], C = [];
  const dark = new THREE.Color('#2b241f'), pale = new THREE.Color('#5a4c40'), head = new THREE.Color('#b0614f');
  const tri = (a, b, c, col) => { P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) C.push(col.r, col.g, col.b); };
  for (const s of [-1, 1]) {
    // wing: shoulder to tip, swept a little, the trailing edge lighter underneath
    const sh = [0.12 * s, 0, 0.18], sb = [0.12 * s, 0, -0.22], mid = [0.85 * s, 0.05, 0.16], midB = [0.85 * s, 0.05, -0.32], tip = [1.52 * s, 0.12, -0.04], tipB = [1.45 * s, 0.1, -0.3];
    tri(sh, mid, sb, dark); tri(sb, mid, midB, pale); tri(mid, tip, midB, dark); tri(midB, tip, tipB, pale);
    tri(sb, mid, sh, dark); tri(midB, mid, sb, pale); tri(midB, tip, mid, dark); tri(tipB, tip, midB, pale); // both faces
  }
  // body and tail
  const nose = [0, 0, 0.62], tail = [0, 0.02, -0.5], l = [-0.13, 0, 0], rr = [0.13, 0, 0], up = [0, 0.1, 0.05], dn = [0, -0.1, 0.05];
  tri(nose, up, l, dark); tri(nose, rr, up, dark); tri(nose, l, dn, dark); tri(nose, dn, rr, dark);
  tri(tail, l, up, dark); tri(tail, up, rr, dark); tri(tail, dn, l, dark); tri(tail, rr, dn, dark);
  const tf = [[-0.26, 0, -0.86], [0.26, 0, -0.86]];
  tri([0, 0.01, -0.42], tf[0], tf[1], dark); tri([0, 0.01, -0.42], tf[1], tf[0], dark);
  tri([0, 0.03, 0.62], [-0.05, 0.02, 0.48], [0.05, 0.02, 0.48], head);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.computeVertexNormals();
  return g;
}

// a swirling column of sand: a flared open cylinder whose streaks spiral up, faded at both ends
const DEVIL_VS = /* glsl */`
  uniform float uTime; varying vec2 vUv; varying float vH; varying vec3 vN, vV;
  #include <fog_pars_vertex>
  void main() {
    vUv = uv; vH = uv.y;
    vec3 p = position;
    p.x += sin(uv.y * 3.2 + uTime * 0.9) * uv.y * uv.y * 4.0;
    p.z += cos(uv.y * 2.6 + uTime * 0.7) * uv.y * uv.y * 3.0;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    vN = normalMatrix * normal; vV = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const DEVIL_FS = /* glsl */`
  uniform float uTime; uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv; varying float vH; varying vec3 vN, vV;
  #include <fog_pars_fragment>
  float h21(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    // wrap-safe streaks: the angle runs round in whole cells so the seam doesn't show
    vec2 q = vec2(vUv.x * 8.0 + uTime * 1.3 - vUv.y * 5.0, vUv.y * 6.0 - uTime * 1.6);
    float n = vn(vec2(mod(q.x, 8.0), q.y)) * 0.65 + vn(vec2(mod(q.x * 2.0, 16.0), q.y * 2.1 + 3.0)) * 0.35;
    float a = (0.25 + 0.75 * smoothstep(0.3, 0.72, n)) * smoothstep(0.0, 0.05, vH) * (1.0 - smoothstep(0.42, 1.0, vH));
    a *= smoothstep(0.0, 0.55, abs(dot(normalize(vN), normalize(vV)))); // soft at the sides, where we look through the edge
    gl_FragColor = vec4(uColor * (0.85 + 0.3 * n), a * uAlpha);
    #include <fog_fragment>
  }`;

export function buildDesertLife(grp, { ground = () => 0, onPunt = null } = {}) {
  const r = rng(303);
  // ---- tumbleweeds
  const N = 8;
  const weeds = new THREE.InstancedMesh(weedGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.4 }), N);
  weeds.castShadow = true; weeds.frustumCulled = false;
  grp.add(weeds);
  const W = [];
  const respawn = (w, first) => {
    const lane = LANES[Math.floor(r() * LANES.length)];
    w.s = 0.45 + r() * 0.4; w.x = first ? X0 + r() * (X1 - X0) : X0 - r() * 60; w.z = lane[0] + r() * (lane[1] - lane[0]);
    w.vx = 3.2 + r() * 3.4; w.vz = (r() - 0.5) * 1.2; w.vy = 0; w.y = ground(w.x, w.z) + w.s;
    w.q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)); w.spin = 1; w.punt = 0;
  };
  for (let i = 0; i < N; i++) { const w = {}; respawn(w, true); W.push(w); }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _ax = new THREE.Vector3(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
  const lastFocus = new THREE.Vector3(), carV = new THREE.Vector3(); let haveFocus = false;

  // ---- vultures
  const B = 3;
  const birdMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  const flap = { value: 0 };
  birdMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = flap;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; attribute float aPh;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float wf = max(0.0, abs(position.x) - 0.12);
        float burst = smoothstep(0.55, 0.9, sin(uTime * 0.37 + aPh * 6.28)); // now and then a few slow beats, mostly gliding
        transformed.y += (sin(uTime * 6.5 + aPh * 20.0) * burst * 0.55 + 0.06) * wf * wf;`);
  };
  birdMat.customProgramCacheKey = () => 'vulture';
  const birds = new THREE.InstancedMesh(birdGeo(), birdMat, B);
  birds.geometry.setAttribute('aPh', new THREE.InstancedBufferAttribute(new Float32Array([0.1, 0.45, 0.8]), 1));
  birds.frustumCulled = false; birds.castShadow = false;
  grp.add(birds);
  const BIRD = [0, 1, 2].map(i => ({ cx: 10 + i * 18, cz: 230 + i * 40, rad: 45 + i * 20, y: 44 + i * 11, w: (0.17 - i * 0.025) * (i === 1 ? -1 : 1), a: i * 2.1 }));

  // ---- dust devil
  const devilU = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uColor: { value: new THREE.Color('#d8b48c') }, uAlpha: { value: 0.5 } }]);
  const devilGeo = new THREE.CylinderGeometry(14, 2.6, 64, 28, 10, true).translate(0, 32, 0);
  const devil = new THREE.Mesh(devilGeo, new THREE.ShaderMaterial({ uniforms: devilU, vertexShader: DEVIL_VS, fragmentShader: DEVIL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true }));
  devil.renderOrder = 1; devil.frustumCulled = false;
  grp.add(devil);
  let t = 0;

  return {
    weeds: W, devil,
    setTime(T) { devilU.uColor.value.set(T.dust || '#d8b48c'); devilU.uAlpha.value = T.dustA ?? 0.5; },
    update(dt, focus) {
      t += dt; flap.value = t; devilU.uTime.value = t;
      // the car's speed, from how far it moved this frame
      if (haveFocus && dt > 0) carV.copy(focus).sub(lastFocus).divideScalar(dt); else carV.set(0, 0, 0);
      if (carV.lengthSq() > 2500) carV.set(0, 0, 0); // a jump back to the start, not a speed
      lastFocus.copy(focus); haveFocus = true;
      for (let i = 0; i < N; i++) {
        const w = W[i];
        // the wind pushes it along; it hops and rolls, and a punted weed sails with the car's push
        w.vy -= (w.punt > 0 ? 9.8 : 13) * dt;
        w.vx += ((3.2 + (i % 4) * 0.9) - w.vx) * Math.min(1, dt * (w.punt > 0 ? 0.25 : 1.2));
        w.vz *= Math.exp(-dt * (w.punt > 0 ? 0.3 : 1.5));
        w.x += w.vx * dt; w.z += w.vz * dt; w.y += w.vy * dt; w.punt -= dt;
        const g = ground(w.x, w.z) + w.s * 0.92;
        if (w.y < g) { w.y = g; w.vy = Math.abs(w.vy) > 1 ? Math.abs(w.vy) * 0.42 + 0.6 + r() * 1.8 : 1.1 + r() * 2.4; }
        // the car runs into it: away it goes
        const dx = w.x - focus.x, dz = w.z - focus.z, dy = w.y - focus.y, d2 = dx * dx + dz * dz;
        if (d2 < (w.s + 1.8) ** 2 && Math.abs(dy) < w.s + 1.6 && carV.lengthSq() > 9) {
          const d = Math.sqrt(d2) || 1;
          w.vx = carV.x * 0.7 + dx / d * 4; w.vz = carV.z * 0.7 + dz / d * 4; w.vy = 7 + carV.length() * 0.18 + r() * 4;
          w.spin = 3.5; w.punt = 2.5;
          if (onPunt) onPunt(_p.set(w.x, w.y + 1, w.z));
        }
        w.spin += (1 - w.spin) * Math.min(1, dt * 0.6);
        // roll about the axis across the direction of travel
        const sp = Math.hypot(w.vx, w.vz);
        if (sp > 0.01) { _ax.set(w.vz, 0, -w.vx).divideScalar(sp); _q.setFromAxisAngle(_ax, sp / w.s * dt * w.spin); w.q.premultiply(_q); }
        if (w.x > X1 || w.z > 900 || w.z < -60 || Math.abs(w.x) > 400) respawn(w, false);
        _m.compose(_p.set(w.x, w.y, w.z), w.q, _s.setScalar(w.s));
        weeds.setMatrixAt(i, _m);
      }
      weeds.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < B; i++) {
        const b = BIRD[i], a = b.a + t * b.w;
        const x = b.cx + Math.cos(a) * b.rad, z = b.cz + Math.sin(a) * b.rad, y = b.y + Math.sin(t * 0.21 + i) * 4;
        const head = Math.atan2(-Math.sin(a) * Math.sign(b.w), Math.cos(a) * Math.sign(b.w)); // the way round the circle
        _q.setFromEuler(_e.set(0, head, 0.32 * Math.sign(b.w))); // banked into the turn
        _m.compose(_p.set(x, y, z), _q, _s.setScalar(1.7));
        birds.setMatrixAt(i, _m);
      }
      birds.instanceMatrix.needsUpdate = true;
      // the dust devil wanders slowly to and fro out on the flats
      const dvx = 150 + Math.sin(t * 0.045) * 28, dvz = 470 + Math.sin(t * 0.031 + 1) * 95;
      devil.position.set(dvx, ground(dvx, dvz) - 1, dvz);
      devil.rotation.y = -t * 2.2;
    },
  };
}
