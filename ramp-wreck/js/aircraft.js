// Aircraft for Jet Field, all built from simple shapes with vertex colours, nose along +z and wheels on y = 0:
// airliners (in any airline's colours, at any size), a little high-wing four-seater and the air show's jets.
import * as THREE from '../vendor/three.min.js';
import { merge, tint } from './geo.js';

const C = (r, g, b) => new THREE.Color().setRGB(r, g, b);

// ---------- builders ----------
export function box(w, h, d, x, y, z, col, ry = 0) { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); return tint(g.translate(x, y, z), col); }
export function cyl(rt, rb, h, seg, x, y, z, col, open = false) { return tint(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).translate(x, y, z), col); }
// a box whose eight corners are moved: f(sx, sy, sz) gives the corner with those signs (keep +x on the +x side)
export function dbox(f, col) {
  const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const v = f(Math.sign(p.getX(i)), Math.sign(p.getY(i)), Math.sign(p.getZ(i))); p.setXYZ(i, v[0], v[1], v[2]); }
  g.computeVertexNormals();
  return tint(g, col);
}
export const lerp = (a, b, t) => a + (b - a) * t;
// move and turn a list of geometries (about y, then to x, y, z)
export const place = (list, x, y, z, ry = 0, s = 1) => list.map(g => g.clone().scale(s, s, s).rotateY(ry).translate(x, y, z));


// ---------- aircraft (built nose along +z, wheels on y = 0) ----------
// an airliner: a fuselage shaped from a cylinder, swept wings, engines under them, a tail in the airline's colour
export function airliner(livery, { L: len = 38, R = 2.0, gear = true } = {}) {
  const parts = [], liv = new THREE.Color(livery), white = new THREE.Color(0xf3f4f6), belly = new THREE.Color(0xc5c9cf), glass = new THREE.Color(0x18202b);
  const yc = R + 1.9; // the fuselage's axis, high enough for the engines to clear the ground
  { // fuselage: radius and lift along its length (0 at the tail, 1 at the nose)
    let g = new THREE.CylinderGeometry(1, 1, 1, 16, 34, false).rotateX(Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const s = p.getZ(i) + 0.5, x = p.getX(i), y = p.getY(i);
      let rr = 1, yo = 0;
      if (s > 0.86) { const t = (s - 0.86) / 0.14; rr = Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.3))); yo = -0.22 * t * t; }
      else if (s < 0.24) { const t = (0.24 - s) / 0.24; rr = 1 - 0.8 * Math.pow(t, 1.35); yo = (1 - rr) * 0.88; }
      p.setXYZ(i, x * rr * R, (y * rr + yo) * R + yc, (s - 0.5) * len);
    }
    g = g.toNonIndexed(); g.computeVertexNormals();
    const q = g.attributes.position, col = new Float32Array(q.count * 3), c = new THREE.Color();
    for (let t = 0; t < q.count; t += 3) {
      let cx = 0, cy = 0, cz = 0; for (let k = 0; k < 3; k++) { cx += q.getX(t + k) / 3; cy += q.getY(t + k) / 3; cz += q.getZ(t + k) / 3; }
      const s = cz / len + 0.5, ny = (cy - yc) / R, nx = cx / R;
      c.copy(white);
      if (ny < -0.42) c.copy(belly);
      if (s > 0.2 && s < 0.87 && ny < -0.05 && ny > -0.42) c.copy(liv);           // the cheatline
      if (s < 0.25 && ny > 0.05) c.copy(liv);                                       // the tail cone in the colours
      if (s > 0.895 && s < 0.935 && ny > 0.2 && Math.abs(nx) < 0.9) c.copy(glass);  // cockpit windows
      for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (t + k) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
    for (const sd of [-1, 1]) { // the row of cabin windows, a dark band along each side
      const a0 = 0.26, a1 = 0.4, z0 = (0.25 - 0.5) * len, z1 = (0.86 - 0.5) * len, rr = R * 1.012;
      const P = (a, z) => [sd * Math.cos(a) * rr, yc + Math.sin(a) * rr, z];
      const v = sd > 0 ? [P(a0, z0), P(a0, z1), P(a1, z1), P(a0, z0), P(a1, z1), P(a1, z0)] : [P(a0, z0), P(a1, z1), P(a0, z1), P(a0, z0), P(a1, z0), P(a1, z1)];
      const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3)); wg.computeVertexNormals();
      parts.push(tint(wg, 0x1c2531));
    }
  }
  const wy = yc - R * 0.55; // wing root height (a low wing)
  const S = len / 38;
  const wing = (sd, x0, x1, le0, te0, le1, te1, y0, dih, t0, t1, col) => dbox((sx, sy, sz) => {
    const u = sd > 0 ? (sx + 1) / 2 : (1 - sx) / 2;
    return [sd * lerp(x0, x1, u), y0 + u * dih + sy * lerp(t0, t1, u) / 2, sz > 0 ? lerp(le0, le1, u) : lerp(te0, te1, u)];
  }, col);
  for (const sd of [-1, 1]) {
    parts.push(wing(sd, R * 0.8, 17 * S, 3.5 * S, -4.2 * S, -5.2 * S, -7.6 * S, wy, 1.3 * S, 0.7 * S, 0.18 * S, 0xe9ebee));
    parts.push(dbox((sx, sy, sz) => [sd * 17 * S + sx * 0.09 + sd * 0.09, wy + 1.3 * S + (sy + 1) * 0.9 * S, sz > 0 ? (-5.2 + (sy + 1) * 0.6) * S : -7.4 * S], livery)); // winglet
    parts.push(wing(sd, R * 0.3, 6.4 * S, -14.6 * S, -17.4 * S, -17.9 * S, -19.2 * S, yc + R * 0.35, 0.5 * S, 0.3 * S, 0.1 * S, 0xe9ebee)); // tailplane
    // engine: a nacelle hung from the wing on a pylon
    const ex = sd * 6.2 * S, ey = wy - 1.25 * S, ez = 1.6 * S, er = 1.12 * S;
    parts.push(tint(new THREE.CylinderGeometry(er, er * 0.82, 4.4 * S, 14, 1, true).rotateX(Math.PI / 2).translate(ex, ey, ez), 0xdfe2e6));
    parts.push(tint(new THREE.CircleGeometry(er * 0.92, 14).translate(ex, ey, ez + 2.2 * S), 0x2a2e35));
    parts.push(tint(new THREE.CircleGeometry(er * 0.7, 12).rotateY(Math.PI).translate(ex, ey, ez - 2.2 * S), 0x3b3f46));
    parts.push(tint(new THREE.TorusGeometry(er * 0.98, 0.09 * S, 6, 14).translate(ex, ey, ez + 2.2 * S), 0xc9ccd1)); // the lip
    parts.push(box(0.3 * S, 1.0 * S, 3.4 * S, ex, wy - 0.45 * S, ez - 0.6 * S, 0xd8dbe0));
  }
  parts.push(dbox((sx, sy, sz) => { // the fin
    const u = (sy + 1) / 2;
    return [sx * lerp(0.32, 0.12, u) * S, lerp(yc + R * 0.6, yc + R * 0.6 + 7.6 * S, u), sz > 0 ? lerp(-12.6, -17.6, u) * S : lerp(-18.2, -19.6, u) * S];
  }, livery));
  if (gear) parts.push(airlinerGear({ L: len, R }));
  return merge(parts);
}
// its landing gear on its own, for aircraft that fold it away
export function airlinerGear({ L: len = 38, R = 2.0 } = {}) {
  const S = len / 38, yc = R + 1.9, wy = yc - R * 0.55, parts = [];
  const wheel = (x, z) => tint(new THREE.CylinderGeometry(0.5 * S, 0.5 * S, 0.34 * S, 10).rotateZ(Math.PI / 2).translate(x, 0.5 * S, z), 0x1c1d20);
  parts.push(box(0.22 * S, yc - R * 0.8, 0.22 * S, 0, (yc - R * 0.8) / 2 + 0.4, 13.6 * S, 0x9a9da3), wheel(-0.25 * S, 13.6 * S), wheel(0.25 * S, 13.6 * S));
  for (const sd of [-1, 1]) {
    parts.push(box(0.3 * S, wy - 0.5, 0.3 * S, sd * 2.9 * S, wy / 2, -1.2 * S, 0x9a9da3));
    for (const dz of [-0.6, 0.6]) for (const dx of [-0.3, 0.3]) parts.push(wheel(sd * 2.9 * S + dx * S, (-1.2 + dz) * S));
  }
  return merge(parts);
}
// where an airliner's lights are (local, nose along +z): kind nav/beacon/strobe/land/taxi; period and phase if it flashes
export function airlinerLights({ L: len = 38, R = 2.0 } = {}) {
  const S = len / 38, yc = R + 1.9, wy = yc - R * 0.55, tip = [17 * S, wy + 1.3 * S, -5.6 * S];
  return [
    { p: [tip[0], tip[1], tip[2]], c: C(1, 0.08, 0.05), i: 5, s: 1.6, k: 'nav' },   // red on the left wingtip (left is +x, facing +z)
    { p: [-tip[0], tip[1], tip[2]], c: C(0.12, 1, 0.3), i: 5, s: 1.6, k: 'nav' },   // green on the right
    { p: [0, yc + R * 0.7, -len / 2 - 0.1], c: C(1, 1, 1), i: 3.5, s: 1.3, k: 'nav' },
    { p: [0, yc + R + 0.1, -2 * S], c: C(1, 0.1, 0.05), i: 7, s: 2.2, k: 'beacon', per: 1.1, ph: 0 },
    { p: [0, yc - R - 0.1, 3 * S], c: C(1, 0.1, 0.05), i: 7, s: 2.2, k: 'beacon', per: 1.1, ph: 0.5 },
    ...[1, -1].flatMap(sd => [0, 0.09].map(ph => ({ p: [sd * tip[0], tip[1], -6.8 * S], c: C(0.9, 0.95, 1), i: 12, s: 3.4, k: 'strobe', per: 1.3, ph }))),
    ...[1, -1].map(sd => ({ p: [sd * 3.4 * S, wy - 0.2, 3.2 * S], c: C(1, 0.97, 0.9), i: 14, s: 4.2, k: 'land' })),
    { p: [0, 1.4 * S, 13.8 * S], c: C(1, 0.97, 0.9), i: 8, s: 2.8, k: 'taxi' },
  ];
}

// the air show's jet: a sleek two-seat trainer in the team's colours (dark blue, an orange flash, white underneath)
export function showJet() {
  const p = [], blue = new THREE.Color(0x173a8a), orange = new THREE.Color(0xff6a1a), white = new THREE.Color(0xf2f3f5);
  { // fuselage: a pointed nose, a fat middle, tapering to the jet pipe
    let g = new THREE.CylinderGeometry(1, 1, 1, 12, 20, false).rotateX(Math.PI / 2);
    const q = g.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const s = q.getZ(i) + 0.5, x = q.getX(i), y = q.getY(i);
      const rr = s > 0.72 ? Math.pow(Math.max(0, 1 - (s - 0.72) / 0.28), 0.8) : s < 0.12 ? 0.62 + 0.38 * (s / 0.12) : 1;
      q.setXYZ(i, x * rr * 0.62, y * rr * 0.72 + 1.6 + (s > 0.72 ? -(s - 0.72) * 0.6 : 0), (s - 0.5) * 11.5);
    }
    g = g.toNonIndexed(); g.computeVertexNormals();
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
    for (let t = 0; t < pos.count; t += 3) {
      let cy = 0, cz = 0; for (let k = 0; k < 3; k++) { cy += pos.getY(t + k) / 3; cz += pos.getZ(t + k) / 3; }
      const c = cy < 1.45 ? white : (cz > 1.2 && cz < 3.2) || (cz > -4.2 && cz < -3.4) ? orange : blue;
      for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (t + k) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); p.push(g);
  }
  const canopy = new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2); canopy.scale(0.48, 0.55, 2.1).translate(0, 2.08, 2.2); p.push(tint(canopy, 0x1b2a3c));
  for (const sd of [-1, 1]) {
    p.push(dbox((sx, sy, sz) => { const u = sd > 0 ? (sx + 1) / 2 : (1 - sx) / 2; return [sd * lerp(0.5, 4.6, u), 1.35 + u * 0.15 + sy * lerp(0.14, 0.05, u), sz > 0 ? lerp(1.2, -2.3, u) : lerp(-2.6, -3.3, u)]; }, 0x173a8a)); // wing
    p.push(dbox((sx, sy, sz) => { const u = sd > 0 ? (sx + 1) / 2 : (1 - sx) / 2; return [sd * lerp(4.5, 4.75, u), 1.5 + sy * 0.05, sz > 0 ? -2.25 : -3.3]; }, 0xff6a1a)); // wingtip flash
    p.push(dbox((sx, sy, sz) => { const u = sd > 0 ? (sx + 1) / 2 : (1 - sx) / 2; return [sd * lerp(0.4, 2.1, u), 1.7 + sy * 0.04, sz > 0 ? lerp(-4.0, -5.0, u) : lerp(-5.4, -5.7, u)]; }, 0x173a8a)); // tailplane
    p.push(box(0.35, 0.5, 1.6, sd * 0.68, 1.55, 0.6, 0x10141a)); // intakes
  }
  p.push(dbox((sx, sy, sz) => { const u = (sy + 1) / 2; return [sx * lerp(0.1, 0.04, u), lerp(2.0, 3.6, u), sz > 0 ? lerp(-3.4, -5.1, u) : lerp(-5.6, -5.9, u)]; }, 0x173a8a)); // fin
  p.push(tint(new THREE.CylinderGeometry(0.4, 0.44, 0.5, 12, 1, true).rotateX(Math.PI / 2).translate(0, 1.6, -5.9), 0x3a3d44));
  p.push(tint(new THREE.CircleGeometry(0.38, 12).rotateY(Math.PI).translate(0, 1.6, -6.1), 0x15161a));
  return merge(p);
}
// its lights: wingtip navigation lights, a strobe on the fin and the glow of the jet pipe
export const SHOW_LIGHTS = [
  { p: [4.75, 1.5, -2.8], c: C(1, 0.08, 0.05), i: 5, s: 1.4, k: 'nav' },
  { p: [-4.75, 1.5, -2.8], c: C(0.12, 1, 0.3), i: 5, s: 1.4, k: 'nav' },
  { p: [0, 3.65, -5.6], c: C(0.9, 0.95, 1), i: 11, s: 3, k: 'strobe', per: 1.0, ph: 0 },
  { p: [0, 1.6, -6.4], c: C(1, 0.55, 0.2), i: 7, s: 2.6, k: 'pipe' },
];

// a little high-wing four-seater with a propeller
export function lightPlane(col) {
  const p = [], c = col, w = 0xf4f4f2;
  p.push(dbox((sx, sy, sz) => [sx * (sz > 0 ? 0.55 : 0.6), sy > 0 ? (sz > 0 ? 1.55 : 1.95) : 0.55, sz > 0 ? 2.4 : -0.6], w)); // cabin and engine
  p.push(dbox((sx, sy, sz) => [sx * (sz > 0 ? 0.6 : 0.12), sy > 0 ? (sz > 0 ? 1.95 : 1.45) : (sz > 0 ? 0.55 : 1.2), sz > 0 ? -0.6 : -4.4], w)); // tail cone
  p.push(dbox((sx, sy, sz) => [sx * 0.62, sy > 0 ? 1.5 : 1.0, sz > 0 ? 1.7 : -0.1], 0x1d2633)); // side windows
  p.push(box(11, 0.14, 1.55, 0, 2.02, 0.75, w), box(11.02, 0.15, 0.32, 0, 2.02, 1.4, c)); // wing, its leading edge in colour
  for (const sd of [-1, 1]) p.push(dbox((sx, sy, sz) => [sd * (sy > 0 ? 2.6 : 0.62) + sx * 0.04, sy > 0 ? 1.98 : 0.8, 0.9 + sz * 0.05], 0xcfd2d6)); // struts
  p.push(dbox((sx, sy, sz) => [sx * 0.05, sy > 0 ? 3.0 : 1.5, sz > 0 ? (sy > 0 ? -3.7 : -3.0) : -4.5], c)); // fin
  p.push(box(3.4, 0.08, 0.8, 0, 1.5, -4.0, w));
  p.push(tint(new THREE.CylinderGeometry(0.05, 0.28, 0.4, 8).rotateX(Math.PI / 2).translate(0, 1.05, 2.62), 0x30333a)); // spinner
  p.push(box(0.12, 1.7, 0.06, 0, 1.05, 2.82, 0x26282d)); // propeller
  for (const [x, z] of [[0, 2.0], [-1.2, 0.2], [1.2, 0.2]]) p.push(tint(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 8).rotateZ(Math.PI / 2).translate(x, 0.22, z), 0x1c1d20));
  p.push(box(0.6, 0.12, 0.12, 0, 0.62, 0.2, 0xcfd2d6), box(2.4, 0.06, 0.1, 0, 0.42, 0.2, 0xcfd2d6)); // gear legs
  return merge(p);
}

