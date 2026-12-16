// The news helicopter's searchlight on the car. A real spot light would put its cost on every pixel of the scene,
// day and night, so the light is worked out in the car's own shaders instead: only the car's pixels pay for it.
// The pool of light on the ground is a soft glow drawn by chopper.js.
import * as THREE from '../vendor/three.min.js';

// position and direction in view space (the shaders light in view space), colour times intensity (black: off),
// and the cosine of the cone's half-angle
const SPOT = { uSpotPos: { value: new THREE.Vector3() }, uSpotDir: { value: new THREE.Vector3(0, -1, 0) }, uSpotCol: { value: new THREE.Color(0, 0, 0) }, uSpotCos: { value: 0.98 } };
const PARS = 'uniform vec3 uSpotPos, uSpotDir, uSpotCol;\nuniform float uSpotCos;\n';
const FRAG = /* glsl */`
  if (uSpotCol.r + uSpotCol.g + uSpotCol.b > 0.0) {
    vec3 sL = normalize(uSpotPos - geometryPosition);
    float sK = smoothstep(uSpotCos, mix(uSpotCos, 1.0, 0.45), dot(-sL, uSpotDir)) * saturate(dot(geometryNormal, sL));
    reflectedLight.directDiffuse += uSpotCol * sK * BRDF_Lambert(material.diffuseColor);
    reflectedLight.directSpecular += uSpotCol * sK * BRDF_GGX(sL, geometryViewDir, geometryNormal, material);
  }
`;

// give a material the searchlight (standard and physical materials only), keeping any shader changes it already has
export function litBySearchlight(m) {
  if (!m.isMeshStandardMaterial) return m;
  const inner = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    inner.call(m, sh, r);
    Object.assign(sh.uniforms, SPOT);
    sh.fragmentShader = PARS + sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FRAG);
  };
  m.customProgramCacheKey = () => key.call(m) + '|spot';
  return m;
}

const _p = new THREE.Vector3(), _t = new THREE.Vector3();
// aim the light: from and at are world positions, radius is the width of the beam where it reaches the target
export function setSearchlight(camera, from, at, radius, intensity, color = 0xfff1dc) {
  if (intensity <= 0) { SPOT.uSpotCol.value.setRGB(0, 0, 0); return; }
  camera.updateMatrixWorld();
  const m = camera.matrixWorldInverse;
  _p.copy(from).applyMatrix4(m); _t.copy(at).applyMatrix4(m);
  SPOT.uSpotPos.value.copy(_p);
  SPOT.uSpotDir.value.subVectors(_t, _p).normalize();
  SPOT.uSpotCos.value = Math.cos(Math.atan2(radius, from.distanceTo(at)));
  SPOT.uSpotCol.value.set(color).multiplyScalar(intensity);
}
