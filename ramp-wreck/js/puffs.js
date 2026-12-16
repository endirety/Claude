// Puffs of steam or smoke rising from points: each puff is a soft card that turns to face the camera, rises, swells,
// drifts with the wind and fades, all worked out on the GPU from the time, so any number of them is one draw call.
import * as THREE from '../vendor/three.min.js';

const VS = /* glsl */`
  attribute vec3 aSrc; attribute float aPh, aSeed;
  uniform float uTime, uRate, uRise, uSize0, uSize1, uWind; varying vec2 vUv; varying float vAge;
  #include <fog_pars_vertex>
  void main() {
    float age = fract(uTime * uRate + aPh); vAge = age;
    vec3 c = aSrc + vec3(sin(aSeed * 17.0) * 0.7 * age + age * age * uWind, age * uRise, cos(aSeed * 23.0) * 0.7 * age);
    float sz = mix(uSize0, uSize1, sqrt(age)), a = aSeed * 6.28 + age * 1.2;
    vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * sz;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec4 mvPosition = viewMatrix * vec4(c + right * q.x + up * q.y, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    vUv = position.xy + 0.5;
    #include <fog_vertex>
  }`;
const FS = /* glsl */`
  uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv; varying float vAge;
  #include <fog_pars_fragment>
  void main() {
    vec2 d = vUv - 0.5; float r = length(d) * 2.0;
    float lump = 0.82 + 0.18 * sin(atan(d.y, d.x) * 5.0 + vAge * 9.0) * r;
    float a = smoothstep(1.0, 0.15, r / lump) * smoothstep(0.0, 0.12, vAge) * pow(1.0 - vAge, 1.6) * uAlpha;
    gl_FragColor = vec4(uColor, a);
    #include <fog_fragment>
  }`;

// srcs: points the puffs come from. Returns the uniforms: uTime to advance, uColor and uAlpha for the time of day.
export function createPuffs(grp, srcs, { puffs = 10, rate = 0.16, rise = 9, size0 = 1, size1 = 4.6, wind = 2.2, color = '#e9edf2', alpha = 0.5 } = {}) {
  const n = srcs.length * puffs;
  const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
  const V = new Float32Array(n * 3), P = new Float32Array(n), S = new Float32Array(n);
  srcs.forEach((v, i) => { for (let k = 0; k < puffs; k++) { const j = i * puffs + k; V.set([v.x, v.y, v.z], j * 3); P[j] = k / puffs + i * 0.37; S[j] = (i * 7 + k * 3) % 11 / 11; } });
  geo.setAttribute('aSrc', new THREE.InstancedBufferAttribute(V, 3));
  geo.setAttribute('aPh', new THREE.InstancedBufferAttribute(P, 1));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(S, 1));
  geo.instanceCount = n;
  const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 }, uRate: { value: rate }, uRise: { value: rise }, uSize0: { value: size0 }, uSize1: { value: size1 }, uWind: { value: wind },
    uColor: { value: new THREE.Color(color) }, uAlpha: { value: alpha },
  }]);
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, fog: true }));
  m.frustumCulled = false; m.renderOrder = 4; grp.add(m);
  return u;
}
