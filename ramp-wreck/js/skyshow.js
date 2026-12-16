// The show in the sky: a CRASH TV blimp that circles the arena with a scrolling LED screen down each side, and after
// dark, searchlights that sweep the sky like a film premiere. Both are cheap: a few hundred triangles and some beams.
import * as THREE from '../vendor/three.min.js';
import { merge, tint } from './geo.js';
import * as TX from './textures.js';

// ---------- the searchlight beams: long cones from a lamp on the ground, fading up into the sky ----------
const SKY_VS = /* glsl */`
  varying float vT; varying vec3 vN, vV;
  void main() { vT = position.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const SKY_FS = /* glsl */`
  uniform float uI; uniform vec3 uCol; varying float vT; varying vec3 vN, vV;
  void main() {
    float ndv = abs(dot(normalize(vN), normalize(vV)));
    float core = ndv * ndv * (0.4 + 0.6 * ndv);            // soft and round across the beam, no hard edge
    float len = vT * 1500.0;                                // metres from the lamp
    float fall = (0.22 + 0.78 / (1.0 + len / 140.0)) * pow(1.0 - vT, 1.4); // bright at the lens, thinning out up high
    gl_FragColor = vec4(uCol * (uI * core * fall), 1.0);
  }`;

// where the lamps stand in each arena (x, z): along the boulevard in the city, behind the crowd and across the field elsewhere
const LAMPS = { city: [[-40, 150], [40, 230], [-40, 780], [40, 860]], desert: [[-52, 120], [-52, 520], [64, 300], [64, 760]], snow: [[-52, 120], [-52, 520], [64, 300], [64, 760]], air: [[-48, 120], [-48, 480], [62, 300], [62, 900]] };
// the blimp's circuit: centre z, radius and height
const ROUTE = { city: [380, 330, 215], desert: [420, 300, 140], snow: [420, 300, 155], air: [420, 300, 160] };

function ledScreen() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#060507'; g.fillRect(0, 0, c.width, c.height);
  const items = [['CRASH TV', '#ff4a2c'], ['RAMP WRECK LIVE', '#ffd23f'], ['BIGGEST JUMP WINS', '#ffffff'], ['SMASH IT!', '#3fd0ff']];
  g.font = '86px "Lilita One", Impact, sans-serif'; g.textBaseline = 'middle';
  let x = 40;
  for (let k = 0; k < 2; k++) for (const [t, col] of items) { // twice round, so the loop is seamless across the whole width
    g.fillStyle = col; g.fillText(t, x, 68); x += g.measureText(t).width + 40;
    g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(x, 64, 9, 0, Math.PI * 2); g.fill(); x += 50;
  }
  // stretch what was drawn to fill the width exactly, then lay a grid of dark gaps over it, like LED pixels
  const w = x, img = document.createElement('canvas'); img.width = c.width; img.height = c.height;
  img.getContext('2d').drawImage(c, 0, 0, w, c.height, 0, 0, c.width, c.height);
  g.clearRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0);
  g.fillStyle = 'rgba(0,0,0,.55)';
  for (let i = 0; i < c.width; i += 6) g.fillRect(i, 0, 2, c.height);
  for (let j = 0; j < c.height; j += 6) g.fillRect(0, j, c.width, 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

// the blimp, nose along +z, 44 m long
function blimpGeo() {
  const L = 44, R = 6.6, pts = [];
  for (let i = 0; i <= 28; i++) {
    const t = i / 28, s = t < 0.34 ? Math.sin((t / 0.34) * Math.PI / 2) ** 0.85 : Math.cos(((t - 0.34) / 0.66) * Math.PI / 2) ** 0.7;
    pts.push(new THREE.Vector2(Math.max(0.001, R * s), L / 2 - t * L));
  }
  const hull = new THREE.LatheGeometry(pts, 28).rotateX(Math.PI / 2); // axis along z, nose at +z
  const P = [tint(hull, 0xdfe3e9)];
  // tail fins: a swept trapezoid, top, bottom and both sides
  const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(8.2, 0); fin.lineTo(6.8, 5.2); fin.lineTo(3.1, 5.2); fin.closePath();
  const fg = new THREE.ExtrudeGeometry(fin, { depth: 0.36, bevelEnabled: false }).translate(-8.2, 0, -0.18).rotateY(Math.PI / 2); // shape x -> -z
  for (let k = 0; k < 4; k++) P.push(tint(fg.clone().translate(0, 1.9, -L / 2 + 9.6).rotateZ(k * Math.PI / 2), 0xd8262e));
  // the gondola under the front, with a band of windows
  P.push(tint(new THREE.BoxGeometry(2.6, 2.1, 7.5).translate(0, -R - 0.6, 4), 0xf2f2f2));
  P.push(tint(new THREE.BoxGeometry(2.66, 0.62, 6.2).translate(0, -R - 0.35, 4.2), 0x1c2533));
  // two engine pods on short struts
  for (const s of [1, -1]) {
    P.push(tint(new THREE.CylinderGeometry(0.55, 0.45, 2.4, 10).rotateX(Math.PI / 2).translate(s * 3.4, -R - 0.2, 2.2), 0x9aa1aa));
    P.push(tint(new THREE.BoxGeometry(1.6, 0.2, 0.5).translate(s * 2.3, -R - 0.2, 2.2), 0x9aa1aa));
  }
  return merge(P);
}

export function createSkyShow(scene) {
  // beams
  const beamGeo = new THREE.CylinderGeometry(1, 0.025, 1, 20, 1, true).translate(0, 0.5, 0);
  const beamU = { uI: { value: 0 }, uCol: { value: new THREE.Color(0.82, 0.9, 1) } };
  const beamMat = new THREE.ShaderMaterial({ uniforms: beamU, vertexShader: SKY_VS, fragmentShader: SKY_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const beams = [], drums = [], glows = [];
  // each lamp: a little trailer, a drum that turns with its beam, and a hot glow on the lens
  const trailerGeo = merge([tint(new THREE.BoxGeometry(1.9, 0.5, 2.6).translate(0, 0.55, 0), 0x2b2f36), tint(new THREE.BoxGeometry(0.3, 1.3, 0.3).translate(0, 1.2, 0), 0x3a3f47),
    tint(new THREE.CylinderGeometry(0.36, 0.36, 0.25, 10).rotateZ(Math.PI / 2).translate(0.95, 0.36, -0.6), 0x111111), tint(new THREE.CylinderGeometry(0.36, 0.36, 0.25, 10).rotateZ(Math.PI / 2).translate(-0.95, 0.36, -0.6), 0x111111)]);
  const drumGeo = merge([tint(new THREE.CylinderGeometry(0.78, 0.66, 1.5, 14).translate(0, 0.2, 0), 0x4a5059), tint(new THREE.CylinderGeometry(0.7, 0.7, 0.06, 14).translate(0, 0.97, 0), 0xfff4e0)]);
  const lampMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.45 });
  const glowMat = new THREE.SpriteMaterial({ map: TX.soft(), color: 0xfff3e0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false });
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(beamGeo, beamMat); m.frustumCulled = false; m.renderOrder = 4; m.visible = false; scene.add(m); beams.push(m);
    const tr = new THREE.Mesh(trailerGeo, lampMat); tr.visible = false; scene.add(tr);
    const d = new THREE.Mesh(drumGeo, lampMat); d.position.y = 1.9; tr.add(d); drums.push(d);
    const gl = new THREE.Sprite(glowMat); gl.scale.setScalar(4.6); gl.renderOrder = 5; tr.add(gl); glows.push(gl);
  }

  // blimp
  const blimp = new THREE.Group(), body = new THREE.Group(); blimp.add(body);
  const hullMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.42 });
  body.add(new THREE.Mesh(blimpGeo(), hullMat));
  const ledTex = ledScreen(), ledMat = new THREE.MeshBasicMaterial({ map: ledTex, toneMapped: false });
  for (const s of [1, -1]) {
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(21, 2.9).rotateY(s * Math.PI / 2), ledMat);
    scr.position.set(s * 6.62, 0.2, 1.2); body.add(scr);
  }
  const navLamp = (col, x, y, z, r = 0.32) => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), new THREE.MeshBasicMaterial({ color: col, toneMapped: false })); m.position.set(x, y, z); body.add(m); return m; };
  navLamp(0xff2020, 6.4, 0, -2); navLamp(0x20ff40, -6.4, 0, -2);
  const strobe = navLamp(0xffffff, 0, 7.1, -14.2, 0.4), belly = navLamp(0xff2a1a, 0, -7.7, 4, 0.3);
  scene.add(blimp);

  let t = 0, night = 0, ang = 0.6, route = ROUTE.desert, lamps = LAMPS.desert;
  const _d = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  return {
    blimp,
    setArena(id) {
      route = ROUTE[id] || ROUTE.desert; lamps = LAMPS[id] || LAMPS.desert;
      beamU.uCol.value.setRGB(...(id === 'city' ? [0.8, 0.88, 1] : [1, 0.95, 0.85]));
      glowMat.color.setRGB(...(id === 'city' ? [0.85, 0.92, 1] : [1, 0.95, 0.86]));
      lamps.forEach(([x, z], i) => { beams[i].position.set(x, 2.9, z); drums[i].parent.position.set(x, 0, z); });
    },
    setTime(T) {
      night = T.lamps > 0.5 ? 1 : T.lamps > 0 ? 0.3 : 0;
      beamU.uI.value = 0.3 * night;
      for (const b of beams) b.visible = night > 0;
      for (const d of drums) d.parent.visible = night > 0;
      glowMat.opacity = night > 0.5 ? 1 : 0.55;
      hullMat.envMapIntensity = night > 0.5 ? 0.35 : 1; // the night sky's low glow lit the belly like a lamp: keep it to a sheen
      hullMat.emissive.setRGB(...(night > 0.5 ? [0.05, 0.06, 0.08] : [0, 0, 0]));
      ledMat.color.setScalar(night > 0.5 ? 1.7 : night > 0 ? 1.25 : 1);
    },
    update(dt) {
      t += dt;
      // the beams sweep round and lean in and out, each at its own pace
      if (night > 0) beams.forEach((b, i) => {
        const az = t * (0.21 + i * 0.03) * (i % 2 ? 1 : -1) + i * 1.7, tilt = 0.3 + 0.13 * Math.sin(t * 0.27 + i * 2.1);
        _d.set(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az));
        b.quaternion.setFromUnitVectors(up, _d); b.scale.set(34, 1500, 34);
        drums[i].quaternion.copy(b.quaternion); glows[i].position.set(0, 1.9, 0).addScaledVector(_d, 1.05);
        b.position.set(lamps[i][0] + _d.x * 1.0, 2.9 + _d.y, lamps[i][1] + _d.z * 1.0);
      });
      // the blimp drifts round its circuit
      const [cz, rad, alt] = route;
      ang += dt * 5.5 / rad;
      blimp.position.set(Math.cos(ang) * rad, alt + Math.sin(t * 0.23) * 2.5, cz + Math.sin(ang) * rad);
      blimp.rotation.y = Math.atan2(-Math.sin(ang), Math.cos(ang)); // heading along the circle
      body.rotation.z = Math.sin(t * 0.31) * 0.02; body.rotation.x = Math.sin(t * 0.19) * 0.015;
      ledTex.offset.x = (ledTex.offset.x + dt * 0.035) % 1;
      strobe.visible = (t % 1.4) < 0.08; belly.visible = (t % 1.1) < 0.5;
    },
  };
}
