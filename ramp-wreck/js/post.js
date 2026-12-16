// Bloom: the scene is drawn into a half-float buffer, its brightest parts are blurred down a chain of
// smaller buffers and added back, then the result is tone mapped onto the screen.
// Returns null where float render targets aren't supported; the game then draws straight to the screen.
import * as THREE from '../vendor/three.min.js';

const VS = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// bright pass with a soft knee, fused with the first downsample
const PRE = /* glsl */`
  uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uTh, uKnee; varying vec2 vUv;
  vec3 pick(vec2 uv) {
    vec3 c = texture2D(tSrc, uv).rgb;
    float br = max(c.r, max(c.g, c.b));
    float s = clamp(br - uTh + uKnee, 0.0, 2.0 * uKnee); s = s * s / (4.0 * uKnee + 1e-4);
    return c * max(s, br - uTh) / max(br, 1e-4);
  }
  void main() {
    vec2 o = uTexel;
    vec3 c = pick(vUv) * 4.0 + pick(vUv + vec2(-o.x, -o.y)) + pick(vUv + vec2(o.x, -o.y)) + pick(vUv + vec2(-o.x, o.y)) + pick(vUv + vec2(o.x, o.y));
    gl_FragColor = vec4(min(c / 8.0, vec3(64.0)), 1.0);
  }`;

// dual-filter downsample and upsample (cheap, smooth, wide)
const DOWN = /* glsl */`
  uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
  void main() {
    vec2 o = uTexel;
    vec3 c = texture2D(tSrc, vUv).rgb * 4.0 + texture2D(tSrc, vUv - o).rgb + texture2D(tSrc, vUv + o).rgb
      + texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb + texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb;
    gl_FragColor = vec4(c / 8.0, 1.0);
  }`;
const UP = /* glsl */`
  uniform sampler2D tSrc, tAdd; uniform vec2 uTexel; varying vec2 vUv;
  void main() {
    vec2 o = uTexel;
    vec3 c = texture2D(tSrc, vUv + vec2(-o.x * 2.0, 0.0)).rgb + texture2D(tSrc, vUv + vec2(o.x * 2.0, 0.0)).rgb
      + texture2D(tSrc, vUv + vec2(0.0, -o.y * 2.0)).rgb + texture2D(tSrc, vUv + vec2(0.0, o.y * 2.0)).rgb
      + (texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb + texture2D(tSrc, vUv + vec2(o.x, o.y)).rgb
      + texture2D(tSrc, vUv + vec2(-o.x, -o.y)).rgb + texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb) * 2.0;
    gl_FragColor = vec4(c / 12.0 + texture2D(tAdd, vUv).rgb, 1.0);
  }`;

const FINAL = /* glsl */`
  uniform sampler2D tScene, tBloom; uniform float uStrength; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb * uStrength;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function createPost(renderer, { levels = 5, strength = 0.5, threshold = 1.3, knee = 0.55, samples = 4 } = {}) {
  const ext = renderer.extensions;
  if (!(ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'))) return null;
  const opt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthBuffer: true });
  const down = [], up = [];
  for (let i = 0; i < levels; i++) down.push(new THREE.WebGLRenderTarget(4, 4, opt));
  for (let i = 0; i < levels - 1; i++) up.push(new THREE.WebGLRenderTarget(4, 4, opt));

  const mat = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  const pre = mat(PRE, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uTh: { value: threshold }, uKnee: { value: knee } });
  const dn = mat(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const upm = mat(UP, { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const fin = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FINAL, uniforms: { tScene: { value: scene.texture }, tBloom: { value: null }, uStrength: { value: strength } }, depthTest: false, depthWrite: false });

  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(tri, fin); quad.frustumCulled = false;
  const qScene = new THREE.Scene(); qScene.add(quad);
  const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pass = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(qScene, qCam); };

  let W = 4, H = 4;
  const post = {
    strength, target: scene,
    setSize(w, h) {
      W = Math.max(4, w | 0); H = Math.max(4, h | 0);
      scene.setSize(W, H);
      let w2 = W, h2 = H;
      for (let i = 0; i < levels; i++) { w2 = Math.max(2, Math.ceil(w2 / 2)); h2 = Math.max(2, Math.ceil(h2 / 2)); down[i].setSize(w2, h2); if (i < levels - 1) up[i].setSize(w2, h2); }
    },
    render(sc, cam) {
      renderer.setRenderTarget(scene);
      renderer.render(sc, cam);
      // bright pass straight from the full-size scene into the first half-size level
      pre.uniforms.tSrc.value = scene.texture; pre.uniforms.uTexel.value.set(1 / W, 1 / H);
      pass(pre, down[0]);
      for (let i = 1; i < levels; i++) {
        dn.uniforms.tSrc.value = down[i - 1].texture; dn.uniforms.uTexel.value.set(1 / down[i - 1].width, 1 / down[i - 1].height);
        pass(dn, down[i]);
      }
      let src = down[levels - 1];
      for (let i = levels - 2; i >= 0; i--) {
        upm.uniforms.tSrc.value = src.texture; upm.uniforms.tAdd.value = down[i].texture; upm.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
        pass(upm, up[i]); src = up[i];
      }
      fin.uniforms.tBloom.value = src.texture; fin.uniforms.uStrength.value = post.strength;
      pass(fin, null);
    },
    dispose() {
      scene.dispose(); for (const t of [...down, ...up]) t.dispose();
      for (const m of [pre, dn, upm, fin]) m.dispose();
      tri.dispose();
    },
  };
  return post;
}
