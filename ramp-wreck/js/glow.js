// Lights that glow: points that stay a couple of pixels across however far away they are, steady or flashing,
// added onto the scene (and so into the bloom). Used for Jet Field's runway lights and the aircraft's lights.
import * as THREE from '../vendor/three.min.js';

const C = (r, g, b) => new THREE.Color().setRGB(r, g, b);

// ---------- lights: glowing points that keep a few pixels across far away; some flash ----------
const GLOW_VS = /* glsl */`
  attribute vec3 aCol, aFx; // colour times brightness; size in metres, flash period (0: steady), phase
  uniform float uTime, uPx, uI; uniform vec2 uFog;
  varying vec3 vCol;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float d = max(1.0, -mv.z), on = 1.0;
    if (aFx.y > 0.0) { float ph = fract(uTime / aFx.y + aFx.z); on = smoothstep(0.0, 0.02, ph) * (1.0 - smoothstep(0.06, 0.13, ph)); }
    float px = aFx.x * uPx / d, s = clamp(px, 2.0, 64.0);
    vCol = aCol * uI * on * (1.0 - smoothstep(uFog.x, uFog.y, d)) * clamp(px / s, 0.45, 1.0);
    gl_PointSize = s;
    gl_Position = on < 0.002 ? vec4(0.0, 0.0, -2.0, 1.0) : projectionMatrix * mv;
  }`;
const GLOW_FS = /* glsl */`
  varying vec3 vCol;
  void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0; float r2 = dot(c, c);
    if (r2 > 1.0) discard;
    gl_FragColor = vec4(vCol * exp(-r2 * 4.5) * (1.0 - r2), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
export class Lights {
  constructor() { this.P = []; this.C = []; this.F = []; }
  add(x, y, z, col, i, size, period = 0, phase = 0) { this.P.push(x, y, z); this.C.push(col.r * i, col.g * i, col.b * i); this.F.push(size, period, phase); }
  points(dynamic) {
    const g = new THREE.BufferGeometry();
    const pa = new THREE.Float32BufferAttribute(this.P, 3); if (dynamic) pa.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', pa);
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.F, 3));
    const u = { uTime: { value: 0 }, uPx: { value: 800 }, uI: { value: 1 }, uFog: { value: new THREE.Vector2(200, 2600) } };
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, vertexShader: GLOW_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false; pts.renderOrder = 6;
    return { pts, u };
  }
}
export const L = { edge: C(1, 0.84, 0.6), cl: C(1, 0.93, 0.82), red: C(1, 0.09, 0.05), green: C(0.18, 1, 0.42), blue: C(0.16, 0.36, 1), sodium: C(1, 0.6, 0.26),
  white: C(1, 0.96, 0.9), strobe: C(0.8, 0.9, 1) };

