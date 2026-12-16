// The CRASH TV news helicopter: it loiters behind the garage, follows every run from above and to the side, and circles
// the wreck afterwards. Rotors turn, nav lights blink, and after dark it holds a searchlight on the car.
import * as THREE from '../vendor/three.min.js';
import { setSearchlight } from './searchlight.js';
import { merge, tint } from './geo.js';

const RED = 0xd8282e, WHITE = 0xf2f2f0, DARK = 0x2a2d33, GLASS = 0x1a2633;

function body() {
  const P = [];
  // the cabin: a stretched ball, red below the waist and white above, with the windscreen wrapped round the front
  const cab = new THREE.SphereGeometry(1, 16, 12).toNonIndexed(), p = cab.attributes.position, c = new Float32Array(p.count * 3), cw = new THREE.Color(WHITE), cr = new THREE.Color(RED), cg = new THREE.Color(GLASS), k = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    k.copy(y < -0.12 ? cr : (z > 0.35 && y > -0.12 && y < 0.78) || (z > 0.05 && Math.abs(x) > 0.55 && y > 0.05 && y < 0.62) ? cg : cw);
    for (let j = 0; j < 3; j++) c.set([k.r, k.g, k.b], (i + j) * 3);
  }
  cab.setAttribute('color', new THREE.BufferAttribute(c, 3));
  P.push(cab.scale(1.15, 1.05, 1.9).translate(0, 1.3, 0.4));
  P.push(tint(new THREE.BoxGeometry(1.1, 0.5, 1.7).translate(0, 2.32, -0.25), WHITE));            // engine cowl
  P.push(tint(new THREE.BoxGeometry(1.12, 0.08, 1.72).translate(0, 2.1, -0.25), RED));
  P.push(tint(new THREE.CylinderGeometry(0.09, 0.09, 0.45, 8).translate(0, 2.75, 0), DARK));     // rotor mast
  P.push(tint(new THREE.CylinderGeometry(0.3, 0.13, 4.3, 10).rotateX(Math.PI / 2).translate(0, 1.6, -3.1), WHITE)); // tail boom
  P.push(tint(new THREE.CylinderGeometry(0.305, 0.3, 0.6, 10).rotateX(Math.PI / 2).translate(0, 1.6, -1.3), RED));
  P.push(tint(new THREE.BoxGeometry(0.08, 1.25, 0.75).rotateX(-0.35).translate(0, 2.05, -5.05), RED));  // tail fin
  P.push(tint(new THREE.BoxGeometry(1.5, 0.06, 0.42).translate(0, 1.62, -4.55), WHITE));         // stabiliser
  for (const s of [-1, 1]) {                                                                     // skids and struts
    P.push(tint(new THREE.BoxGeometry(0.09, 0.09, 2.9).translate(s * 0.88, 0.05, 0.35), DARK));
    P.push(tint(new THREE.BoxGeometry(0.09, 0.09, 0.35).rotateX(-0.7).translate(s * 0.88, 0.12, 1.88), DARK));
    for (const z of [-0.25, 1.0]) P.push(tint(new THREE.BoxGeometry(0.07, 0.72, 0.07).rotateZ(s * 0.35).translate(s * 0.75, 0.4, z), DARK));
  }
  P.push(tint(new THREE.SphereGeometry(0.24, 10, 8).translate(0, 0.42, 1.95), DARK));           // camera ball under the nose
  return merge(P);
}
function mainRotor() {
  const P = [tint(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 10), DARK)];
  for (let i = 0; i < 4; i++) P.push(tint(new THREE.BoxGeometry(5.3, 0.04, 0.3).translate(2.7, 0, 0).rotateY(i * Math.PI / 2), DARK));
  return merge(P);
}
function tailRotor() {
  const P = [];
  for (let i = 0; i < 2; i++) P.push(tint(new THREE.BoxGeometry(0.04, 1.15, 0.13).rotateX(i * Math.PI / 2), DARK));
  return merge(P);
}

// the searchlight beam: a cone from the belly to the ground, brighter near the lamp and soft at its edges
const BEAM_VS = /* glsl */`
  varying float vV; varying vec3 vN, vW;
  void main() { vV = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vW = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const BEAM_FS = /* glsl */`
  uniform float uI; varying float vV; varying vec3 vN, vW;
  void main() {
    float edge = smoothstep(0.0, 0.7, abs(dot(normalize(vN), normalize(vW))));
    float a = (0.18 + 0.82 * vV * vV) * edge * uI;
    gl_FragColor = vec4(vec3(1.0, 0.96, 0.86) * a, 1.0);
  }`;

export function createChopper(scene, { soft, heightAt = () => 0 } = {}) {
  const root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.2 });
  const hull = new THREE.Mesh(body(), mat); hull.castShadow = true; tilt.add(hull);
  const rotor = new THREE.Mesh(mainRotor(), mat); rotor.position.set(0, 2.98, 0); tilt.add(rotor);
  const blur = new THREE.Mesh(new THREE.CircleGeometry(5.6, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x30343a, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
  blur.position.set(0, 2.98, 0); tilt.add(blur);
  const tail = new THREE.Mesh(tailRotor(), mat); tail.position.set(0.17, 2.1, -5.15); tilt.add(tail);
  // nav lights: red to port, green to starboard, a white strobe on the tail and a red beacon on top
  const lamp = (col, x, y, z, r = 0.07) => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), new THREE.MeshBasicMaterial({ color: col, toneMapped: false })); m.position.set(x, y, z); tilt.add(m); return m; };
  const port = lamp(0xff2020, 1.16, 1.25, 0.5), star = lamp(0x20ff40, -1.16, 1.25, 0.5), strobe = lamp(0xffffff, 0, 2.62, -5.4, 0.09), beacon = lamp(0xff2a1a, 0, 2.62, -0.95, 0.1);
  scene.add(root);
  // the searchlight and the patch of light it puts on the ground
  const beamU = { uI: { value: 0 } };
  const beam = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 24, 1, true).translate(0, -0.5, 0), new THREE.ShaderMaterial({ uniforms: beamU, vertexShader: BEAM_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  beam.frustumCulled = false; beam.renderOrder = 5; beam.visible = false; scene.add(beam);
  const spot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: soft, color: 0xfff4dc, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  spot.renderOrder = 3; spot.visible = false; scene.add(spot);

  const pos = new THREE.Vector3(-70, 30, -90), vel = new THREE.Vector3(), goal = new THREE.Vector3(), aim = new THREE.Vector3(), last = new THREE.Vector3(), fv = new THREE.Vector3();
  const _d = new THREE.Vector3(), _q2 = new THREE.Vector3(), _q = new THREE.Quaternion(), down = new THREE.Vector3(0, -1, 0), dir = new THREE.Vector3(), lastRun = new THREE.Vector3();
  let t = 0, yaw = 0, night = 0, haveLast = false, wreck = null, chasing = false, hidden = false, lightFrom = null;
  const HZ = 115; // where it waits over the field for the car to come flying past
  return {
    group: root,
    setTime(T) { night = T.lamps > 0.5 ? 1 : T.lamps > 0 ? 0.35 : 0; },
    // while the replay films from inside it, the helicopter and its beam are hidden, and the light shines from the camera
    setHidden(on, from = null) { hidden = on; root.visible = !on; if (on) beam.visible = false; lightFrom = on ? from : null; },
    update(dt, focus, mode = 'run', arena = 'desert', cam = null) {
      if (dt <= 0) return;
      t += dt;
      // how fast the car is going, from how far it moved
      if (haveLast) fv.copy(focus).sub(last).divideScalar(dt); else fv.set(0, 0, 0);
      if (fv.lengthSq() > 9000) fv.set(0, 0, 0);
      last.copy(focus); haveLast = true;
      const city = arena === 'city';
      if (mode === 'garage') {
        wreck = null; chasing = false;
        // loiter far behind the turntable where the garage camera looks, drifting round a slow circle
        const a = t * 0.11;
        if (city) goal.set(Math.cos(a) * 12, 64, -40 + Math.sin(a) * 26);
        else goal.set(-60 + Math.cos(a) * 18, 19 + Math.sin(a * 1.7) * 1.5, -80 + Math.sin(a) * 18);
        aim.set(0, 10, -60);
      } else if (mode === 'replay' || mode === 'results') {
        // circle the wreck (where the car came to rest, not wherever the replay has it)
        if (!wreck) wreck = lastRun.clone();
        const a = t * 0.16;
        goal.set(wreck.x + Math.cos(a) * (city ? 14 : 34), wreck.y + (city ? 40 : 30), wreck.z + Math.sin(a) * (city ? 30 : 34));
        aim.copy(mode === 'replay' ? focus : wreck); // the searchlight follows the car through the replay
      } else {
        wreck = null;
        // run: wait over the field beside the flight path, filming the car as it comes; once it has flown past,
        // chase it from above and to one side (over the street in the city)
        if (focus.z > HZ - 12) chasing = true;
        if (!chasing) goal.set(city ? 12 : 27, city ? 46 : 26, HZ);
        else goal.set(focus.x + (city ? 7 : 30), Math.max(focus.y, 0) + (city ? 40 : 27), focus.z - 22 + fv.z * 0.35);
        aim.copy(focus); lastRun.copy(focus);
      }
      // fly there: a spring with a speed limit, so it lags a fast car and catches up when it stops
      _d.subVectors(goal, pos);
      vel.addScaledVector(_d, 1.3 * dt).multiplyScalar(Math.exp(-2.1 * dt));
      if (vel.length() > 75) vel.setLength(75);
      pos.addScaledVector(vel, dt);
      pos.y = Math.max(pos.y, heightAt(pos.z, pos.x) + 12);
      root.position.copy(pos);
      // face the way it flies when going fast, otherwise turn to look at the action
      const sp = Math.hypot(vel.x, vel.z), want = sp > 8 ? Math.atan2(vel.x, vel.z) : Math.atan2(aim.x - pos.x, aim.z - pos.z);
      let dy = want - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); yaw += dy * Math.min(1, dt * 1.6);
      root.rotation.y = yaw;
      // nose down with speed, lean into turns, and a gentle hover bob
      const fwd = vel.x * Math.sin(yaw) + vel.z * Math.cos(yaw), side = vel.x * Math.cos(yaw) - vel.z * Math.sin(yaw);
      tilt.rotation.x += (Math.min(0.32, Math.max(-0.2, fwd * 0.006)) - tilt.rotation.x) * Math.min(1, dt * 2);
      tilt.rotation.z += (Math.max(-0.35, Math.min(0.35, -dy * 0.6 - side * 0.004)) - tilt.rotation.z) * Math.min(1, dt * 2);
      tilt.position.y = Math.sin(t * 1.3) * 0.25;
      rotor.rotation.y += dt * 31; tail.rotation.x += dt * 52;
      beacon.visible = (t % 1.2) < 0.16; strobe.visible = ((t + 0.5) % 1.0) < 0.07;
      // the searchlight after dark, on the car
      const on = night > 0 && mode !== 'garage';
      spot.visible = on; beam.visible = on && !hidden;
      if (!on && cam) setSearchlight(cam, pos, aim, 1, 0);
      if (on) {
        const gy = heightAt(aim.z, aim.x) + 0.05;
        const src = lightFrom ? _d.set(lightFrom.x, lightFrom.y + 3, lightFrom.z) : _d.set(0, 0.35, 0.9).applyEuler(root.rotation).add(pos);
        dir.copy(aim).setY(gy).sub(src); const L = dir.length();
        beam.position.copy(src); beam.quaternion.copy(_q.setFromUnitVectors(down, dir.normalize())); beam.scale.set(4.2, L, 4.2);
        beamU.uI.value = 0.22 * night;
        spot.position.set(aim.x, gy, aim.z); spot.scale.setScalar(11); spot.material.opacity = 0.42 * night;
        if (cam) setSearchlight(cam, src, _q2.set(aim.x, Math.max(gy, aim.y - 0.4), aim.z), 5.5, 2.6 * night); // and on the car itself
      }
    },
  };
}
