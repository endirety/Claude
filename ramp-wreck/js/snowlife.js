// Frosty Peaks dressing: a timber ski lodge beside the field (snow on the roof, warm windows after sunset, fairy lights
// along the eaves, smoke from the chimney) and a chairlift climbing the hillside with its chairs going round.
import * as THREE from '../vendor/three.min.js';
import { merge, tint } from './geo.js';
import { createPuffs } from './puffs.js';
import * as TX from './textures.js';

export const LODGE = { x: 66, z: 46, w: 18, d: 12 };           // centre, length along z, depth along x
export const LIFT = { x0: 100, z0: 112, x1: 700, z1: 640 };    // bottom and top stations

// how far a point is from the lift line (trees are kept off it, like a cut through the forest)
export function liftClear(x, z, pad = 7) {
  const ax = LIFT.x1 - LIFT.x0, az = LIFT.z1 - LIFT.z0, L2 = ax * ax + az * az;
  const t = Math.max(0, Math.min(1, ((x - LIFT.x0) * ax + (z - LIFT.z0) * az) / L2));
  return Math.hypot(x - (LIFT.x0 + ax * t), z - (LIFT.z0 + az * t)) > pad;
}
export const lodgeClear = (x, z, pad = 6) => !(Math.abs(x - LODGE.x) < LODGE.d / 2 + pad && Math.abs(z - LODGE.z) < LODGE.w / 2 + pad);

// the northern lights for clear nights: a ring of glowing curtains low in the sky all round, folding and drifting,
// green at the hem and violet above, with rays running up them. Everything is worked out in the shader.
const AURORA_VS = /* glsl */`
  uniform float uTime; varying vec2 vUv;
  void main() {
    float az = position.x * 6.2831853, t = uTime;
    float R = 2300.0 * (1.0 + 0.05 * sin(az * 5.0 + t * 0.07) + 0.025 * sin(az * 11.0 - t * 0.12));
    float base = 0.1 + 0.035 * sin(az * 4.0 + t * 0.05) + 0.015 * sin(az * 9.0 - t * 0.09);
    float top = base + 0.3 + 0.12 * sin(az * 3.0 - t * 0.04);
    vUv = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(sin(az) * R, mix(base, top, position.y) * 2300.0, cos(az) * R, 1.0);
  }`;
const AURORA_FS = /* glsl */`
  uniform float uTime, uI; varying vec2 vUv;
  void main() {
    float u = vUv.x, v = vUv.y, t = uTime;
    float rays = 0.5 + 0.5 * pow(0.5 + 0.5 * sin(u * 900.0 + 4.0 * sin(u * 53.0 + t * 0.25) + t * 0.5), 3.0);
    rays *= 0.8 + 0.2 * sin(u * 2300.0 + t * 1.3);
    float patchy = smoothstep(-0.15, 0.85, sin(u * 18.85 + t * 0.03 + 1.0) * 0.6 + sin(u * 43.98 - t * 0.05) * 0.4 + 0.2);
    float prof = smoothstep(0.0, 0.06, v) * pow(1.0 - v, 1.5) * (0.5 + 1.3 * exp(-v * 7.0));
    vec3 col = mix(vec3(0.12, 1.0, 0.48), vec3(0.62, 0.2, 1.0), smoothstep(0.25, 0.85, v));
    col = mix(col, vec3(0.7, 1.0, 0.8), exp(-v * 18.0) * 0.45);
    gl_FragColor = vec4(col * prof * patchy * rays * uI, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
function aurora(grp) {
  const C = 256, pos = [], idx = [];
  for (let i = 0; i <= C; i++) pos.push(i / C, 0, 0, i / C, 1, 0);
  for (let i = 0; i < C; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const u = { uTime: { value: 0 }, uI: { value: 0 } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, vertexShader: AURORA_VS, fragmentShader: AURORA_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
  m.frustumCulled = false; m.renderOrder = -5; m.visible = false; grp.add(m);
  return { mesh: m, u };
}

function box(w, h, d, x, y, z, col) { return tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), col); }

function lodge(grp, ground, bulbMat) {
  const { x, z, w, d } = LODGE, y0 = ground(x, z) - 0.2, H = 4.6, R = 5.8, hw = w / 2, hd = d / 2;
  const logs = [], dark = [], snow = [], stone = [];
  // log walls: the long front (facing the field, -x) and back, the gable ends with their triangles
  const wall = (len, x0, z0, rotY) => { const g = new THREE.PlaneGeometry(len, H).translate(0, H / 2, 0).rotateY(rotY).translate(x0, y0, z0), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 4, uv.getY(i) * H / 4); logs.push(g); };
  wall(w, x - hd, z, -Math.PI / 2); wall(w, x + hd, z, Math.PI / 2); wall(d, x, z - hw, Math.PI); wall(d, x, z + hw, 0);
  for (const s of [-1, 1]) { // gable triangles, facing out of each end
    const g = new THREE.BufferGeometry(), zz = z + s * hw, A = [x - hd, y0 + H, zz], B = [x + hd, y0 + H, zz], C = [x, y0 + H + R, zz];
    const v0 = H / 4, v1 = (H + R) / 4; // carry on the wall's log courses
    const [P, U] = s > 0 ? [[...A, ...B, ...C], [0, v0, d / 4, v0, d / 8, v1]] : [[...A, ...C, ...B], [0, v0, d / 8, v1, d / 4, v0]];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.computeVertexNormals(); logs.push(g);
  }
  // the roof: two steep slabs with a thick layer of snow on top, overhanging the walls
  const slope = Math.atan2(R, hd), run = Math.hypot(R, hd) + 1.6;
  for (const s of [-1, 1]) { // s -1: the slope facing the field, +1 the back; each runs from the ridge out past the eave
    const slab = tint(new THREE.BoxGeometry(run, 0.35, w + 2.4).translate(s * (run / 2 - 0.2), 0, 0).rotateZ(-s * slope), 0x4b3324);
    const cap = tint(new THREE.BoxGeometry(run, 0.5, w + 2.6).translate(s * (run / 2 - 0.2), 0.42, 0).rotateZ(-s * slope), 0xffffff);
    dark.push(slab.translate(x, y0 + H + R + 0.1, z)); snow.push(cap.translate(x, y0 + H + R + 0.1, z));
  }
  // a stone footing, a chimney at the back, a porch roof over the door
  stone.push(box(d + 0.4, 0.8, w + 0.4, x, y0 + 0.4, z, 0x7d838c));
  stone.push(box(1.5, R + 3.6, 1.5, x + hd - 2.4, y0 + H + (R + 3.6) / 2 - 1.2, z + hw - 3.5, 0x6f747c));
  snow.push(box(1.7, 0.3, 1.7, x + hd - 2.4, y0 + H + R + 2.55, z + hw - 3.5, 0xffffff));
  dark.push(box(2.6, 0.25, 4.6, x - hd - 1.2, y0 + 3.05, z, 0x4b3324)); snow.push(box(2.8, 0.3, 4.8, x - hd - 1.2, y0 + 3.27, z, 0xffffff));
  for (const s of [-1, 1]) dark.push(box(0.22, 3.05, 0.22, x - hd - 2.3, y0 + 1.52, z + s * 2.1, 0x4b3324));
  dark.push(box(0.12, 2.05, 1.6, x - hd - 0.04, y0 + 0.8 + 1.02, z, 0x3a281c)); // door
  dark.push(box(0.6, 0.3, 4.4, x - hd - 0.3, y0 + 0.65, z, 0x6a4a32)); // a step up to it
  // the log ends crossing at the corners, a course every 0.33 m, alternately along x and along z
  const ends = [];
  for (let k = 0; k < Math.floor(H / (4 / 12)); k++) {
    const yy = y0 + (k + 0.5) * (4 / 12), alongX = k % 2 === 0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const g = new THREE.CylinderGeometry(0.16, 0.16, 1.2, 8, 1);
      if (alongX) g.rotateZ(Math.PI / 2).translate(x + sx * (hd + 0.25), yy, z + sz * (hw - 0.12)); else g.rotateX(Math.PI / 2).translate(x + sx * (hd - 0.12), yy, z + sz * (hw + 0.25));
      ends.push(tint(g, k % 3 ? 0x8a5a36 : 0x7a4e2e));
    }
  }
  dark.push(merge(ends));
  // windows: dark glass that glows warm after sunset, in wooden frames
  const glass = [];
  for (const zz of [-6.6, -3.6, 3.6, 6.6]) {
    glass.push(new THREE.PlaneGeometry(1.5, 1.6).rotateY(-Math.PI / 2).translate(x - hd - 0.03, y0 + 2.6, z + zz));
    dark.push(box(0.1, 1.9, 0.16, x - hd - 0.05, y0 + 2.6, z + zz - 0.83, 0x3a281c), box(0.1, 1.9, 0.16, x - hd - 0.05, y0 + 2.6, z + zz + 0.83, 0x3a281c));
    dark.push(box(0.12, 0.16, 1.8, x - hd - 0.06, y0 + 1.72, z + zz, 0x3a281c));
    snow.push(box(0.3, 0.14, 1.8, x - hd - 0.12, y0 + 1.6, z + zz, 0xffffff));
    dark.push(box(0.06, 1.6, 0.08, x - hd - 0.07, y0 + 2.6, z + zz, 0x3a281c), box(0.06, 0.08, 1.5, x - hd - 0.07, y0 + 2.75, z + zz, 0x3a281c)); // the bars across the panes
  }
  for (const s of [-1, 1]) {
    glass.push(new THREE.PlaneGeometry(2.2, 2).rotateY(s < 0 ? Math.PI : 0).translate(x, y0 + H + 1.6, z + s * (hw + 0.03)));
    dark.push(box(0.08, 2, 0.06, x, y0 + H + 1.6, z + s * (hw + 0.07), 0x3a281c), box(2.2, 0.08, 0.06, x, y0 + H + 1.75, z + s * (hw + 0.07), 0x3a281c));
    dark.push(box(2.5, 0.16, 0.12, x, y0 + H + 0.52, z + s * (hw + 0.08), 0x3a281c), box(2.5, 0.16, 0.12, x, y0 + H + 2.68, z + s * (hw + 0.08), 0x3a281c));
  }
  const logTex = TX.logs();
  grp.add(new THREE.Mesh(merge(logs), new THREE.MeshStandardMaterial({ map: logTex, roughness: 0.85, side: THREE.DoubleSide })));
  const rest = new THREE.Mesh(merge([...dark, ...stone]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  rest.castShadow = true; rest.receiveShadow = true; grp.add(rest);
  const sm = new THREE.Mesh(merge(snow), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, envMapIntensity: 0.8 }));
  sm.castShadow = true; sm.receiveShadow = true; grp.add(sm);
  const winMat = new THREE.MeshStandardMaterial({ color: 0x2a2f38, emissive: 0xffa34d, emissiveIntensity: 0, roughness: 0.25, metalness: 0.3 });
  grp.add(new THREE.Mesh(merge(glass), winMat));
  // fairy lights along the front eave, in a gentle sag between hooks
  const tipH = (run - 0.2) * Math.cos(slope), tipY = y0 + H + R + 0.1 - (run - 0.2) * Math.sin(slope); // where the front slope ends
  const bulbs = [], cols = [0xff3b3b, 0xffc93b, 0x3bd36b, 0x3b8bff, 0xff7bd5], eaveY = tipY - 0.3, eaveX = x - tipH - 0.05;
  for (let i = 0; i <= 44; i++) { const t = i / 44, zz = z - hw - 1 + t * (w + 2), sag = Math.sin((t * 8 % 1) * Math.PI) * 0.22; bulbs.push([eaveX, eaveY - sag, zz]); }
  const bm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 0), bulbMat, bulbs.length), m = new THREE.Matrix4(), c = new THREE.Color();
  bulbs.forEach((b, i) => { bm.setMatrixAt(i, m.makeTranslation(b[0], b[1], b[2])); bm.setColorAt(i, c.set(cols[i % cols.length])); });
  grp.add(bm);
  // a sign over the porch
  const signTex = TX.lodgeSign();
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1).rotateY(-Math.PI / 2).translate(x - hd - 2.36, y0 + 4.05, z), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7, emissive: 0xffffff, emissiveIntensity: 0, emissiveMap: signTex }));
  grp.add(sign);
  const backing = new THREE.Mesh(merge([box(0.1, 1.24, 4.56, x - hd - 2.3, y0 + 4.05, z, 0x2c1a0e), ...[-1.6, 1.6].map(o => box(0.14, 0.5, 0.14, x - hd - 2.3, y0 + 3.4, z + o, 0x2c1a0e))]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  backing.castShadow = true; grp.add(backing);
  // icicles hanging from both eaves and the porch roof
  const ice = [], rr = (() => { let k = 7; return () => (k = (k * 16807) % 2147483647) / 2147483647; })();
  const icicles = (x0, y, za, zb, n) => { for (let i = 0; i < n; i++) { const len = 0.15 + rr() * rr() * 1.1, rad = 0.045 + rr() * 0.05; ice.push(new THREE.ConeGeometry(rad, len, 5, 1, true).rotateX(Math.PI).translate(x0, y - len / 2, za + (zb - za) * (i + 0.2 + rr() * 0.6) / n)); } };
  for (const s of [-1, 1]) icicles(x + s * (tipH - 0.05), tipY - 0.15, z - hw - 1.1, z + hw + 1.1, 46);
  icicles(x - hd - 2.45, y0 + 2.9, z - 2.3, z + 2.3, 12);
  grp.add(new THREE.Mesh(merge(ice), new THREE.MeshStandardMaterial({ color: 0xd8efff, roughness: 0.08, metalness: 0.1, envMapIntensity: 1.6, side: THREE.DoubleSide })));
  // warm light from the windows and the door falling on the snow after dark
  const pools = [], gy = ground(x - hd - 3, z) + 0.05;
  for (const zz of [-6.6, -3.6, 0, 3.6, 6.6]) pools.push(new THREE.PlaneGeometry(zz ? 4.2 : 3.4, zz ? 3.4 : 4.4).rotateX(-Math.PI / 2).translate(x - hd - (zz ? 1.9 : 2.4), gy, z + zz));
  const poolMat = new THREE.MeshBasicMaterial({ map: TX.soft(), color: 0xffb066, transparent: true, opacity: 0, depthWrite: false, fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const pool = new THREE.Mesh(merge(pools), poolMat); pool.renderOrder = 2; grp.add(pool);
  const smoke = createPuffs(grp, [{ x: x + hd - 2.4, y: y0 + H + R + 2.8, z: z + hw - 3.5 }], { puffs: 12, rate: 0.09, rise: 16, size0: 0.9, size1: 5.5, wind: 6, color: '#e7ecf2', alpha: 0.45 });
  return { winMat, smoke, sign, poolMat };
}

// the chairlift: steel towers up the slope, two sagging cables and chairs going up one side and down the other
function chairlift(grp, ground) {
  const { x0, z0, x1, z1 } = LIFT, ax = x1 - x0, az = z1 - z0, L = Math.hypot(ax, az), dx = ax / L, dz = az / L, px = -dz, pz = dx;
  const yaw = Math.atan2(dx, dz), N = Math.round(L / 62), TOWER = 10, OFF = 2.2;
  const parts = [], tops = [];
  // the highest snow under each stretch of cable, so a tower is made taller where the slope bulges up between two
  const peak = (s0, s1) => { let m = -1e9; for (let s = Math.max(0, s0); s <= Math.min(L, s1); s += 2) m = Math.max(m, ground(x0 + dx * s, z0 + dz * s)); return m; };
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = x0 + ax * t, z = z0 + az * t, g = ground(x, z) - 1.2, end = i === 0 || i === N;
    const h = end ? TOWER - 3 : Math.max(TOWER, peak((i - 1) / N * L, (i + 1) / N * L) + 7.5 - g);
    parts.push(tint(new THREE.CylinderGeometry(0.28, 0.4, h + 1.2, 8).translate(x, g + (h + 1.2) / 2, z), 0x8a929c));
    parts.push(tint(new THREE.BoxGeometry(OFF * 2 + 1.2, 0.35, 0.4).rotateY(yaw).translate(x, g + h + 1.2, z), 0x5d646e));
    if (i === 0 || i === N) { // the stations: a hut and a big wheel the cable turns round
      const o = i === 0 ? -4 : 4;
      parts.push(tint(new THREE.BoxGeometry(6, 3.2, 5).rotateY(yaw).translate(x + dx * o, g + 1.6 + 1.2, z + dz * o), 0x9a3b2e));
      parts.push(tint(new THREE.BoxGeometry(6.6, 0.5, 5.6).rotateY(yaw).translate(x + dx * o, g + 4.6, z + dz * o), 0xf4f7fb));
      parts.push(tint(new THREE.CylinderGeometry(OFF + 0.2, OFF + 0.2, 0.3, 20).translate(x, g + h + 0.9, z), 0x4a5058));
    }
    tops.push(new THREE.Vector3(x, g + h + 1.0, z));
  }
  const tm = new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4 }));
  tm.castShadow = true; grp.add(tm);
  // cable heights along the line, with a sag between towers
  const cableY = s => { const f = Math.max(0, Math.min(N - 1e-6, s / L * N)), i = Math.floor(f), u = f - i; return tops[i].y + (tops[i + 1].y - tops[i].y) * u - Math.sin(u * Math.PI) * 1.1; };
  const pts = [];
  for (const side of [-1, 1]) for (let k = 0; k < N * 8; k++) {
    for (const s of [k, k + 1].map(j => j / (N * 8) * L)) pts.push(x0 + dx * s + px * OFF * side, cableY(s), z0 + dz * s + pz * OFF * side);
  }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  grp.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0x23262b })));
  // the chairs: a hanger, a seat for two, a back and a safety bar
  const chair = merge([
    tint(new THREE.BoxGeometry(0.07, 2.2, 0.07).translate(0, -1.1, 0), 0x3a3f46),
    tint(new THREE.BoxGeometry(1.7, 0.12, 0.62).translate(0, -2.2, 0.12), 0x2d6fd6),
    tint(new THREE.BoxGeometry(1.7, 0.62, 0.1).translate(0, -1.92, -0.17), 0x2d6fd6),
    tint(new THREE.BoxGeometry(1.75, 0.06, 0.06).translate(0, -1.75, 0.5), 0x3a3f46),
  ]);
  const loop = 2 * L + 2 * Math.PI * OFF, NC = Math.floor(loop / 24), chairs = new THREE.InstancedMesh(chair, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3 }), NC);
  chairs.frustumCulled = false; grp.add(chairs);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  return t => {
    for (let i = 0; i < NC; i++) { // up one side, round the wheel at the top, down the other side and round the bottom wheel
      const s = ((i / NC) * loop + t * 2.6) % loop, arc = Math.PI * OFF;
      let along, lat, turn;
      if (s < L) { along = s; lat = OFF; turn = 0; }
      else if (s < L + arc) { const a = (s - L) / OFF; along = L + Math.sin(a) * OFF; lat = Math.cos(a) * OFF; turn = a; }
      else if (s < 2 * L + arc) { along = 2 * L + arc - s; lat = -OFF; turn = Math.PI; }
      else { const a = (s - 2 * L - arc) / OFF; along = -Math.sin(a) * OFF; lat = -Math.cos(a) * OFF; turn = Math.PI + a; }
      p.set(x0 + dx * along + px * lat, cableY(along), z0 + dz * along + pz * lat);
      q.setFromEuler(e.set(0, yaw + turn, Math.sin(t * 0.9 + i) * 0.03));
      chairs.setMatrixAt(i, m.compose(p, q, one));
    }
    chairs.instanceMatrix.needsUpdate = true;
  };
}

export function buildSnowLife(grp, { ground = () => 0, bulbMat } = {}) {
  const L = lodge(grp, ground, bulbMat), lift = chairlift(grp, ground), sky = aurora(grp);
  let t = 0;
  return {
    setTime(T) {
      L.winMat.emissiveIntensity = T.lamps > 0.5 ? 2.2 : T.lamps > 0 ? 1.3 : 0.06;
      L.poolMat.opacity = T.lamps > 0.5 ? 0.8 : T.lamps > 0 ? 0.3 : 0; L.poolMat.visible = T.lamps > 0;
      L.sign.material.emissiveIntensity = T.lamps > 0.5 ? 0.35 : 0;
      L.smoke.uColor.value.set(T.smoke || '#e7ecf2'); L.smoke.uAlpha.value = T.smokeA ?? 0.45;
      sky.u.uI.value = T.aurora || 0; sky.mesh.visible = !!T.aurora;
    },
    update(dt, focus) {
      t += dt; L.smoke.uTime.value = t; lift(t);
      if (sky.mesh.visible) { sky.u.uTime.value = t; if (focus) sky.mesh.position.set(focus.x, 0, focus.z); }
    },
  };
}
