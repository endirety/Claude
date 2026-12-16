// Small geometry helpers shared by the world and the cars.
import * as THREE from '../vendor/three.min.js';

export function rng(s) {
  return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// give a geometry one flat vertex colour so differently coloured pieces can share a mesh
export function tint(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

// join geometries into one non-indexed geometry (positions, normals, uvs, colours)
export function merge(list) {
  const geos = list.map(g => g.index ? g.toNonIndexed() : g);
  const hasUV = geos.every(g => g.attributes.uv), hasCol = geos.some(g => g.attributes.color);
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  const uv = hasUV ? new Float32Array(n * 2) : null, col = hasCol ? new Float32Array(n * 3).fill(1) : null;
  let o = 0;
  for (const g of geos) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (uv) uv.set(g.attributes.uv.array, o * 2);
    if (col && g.attributes.color) col.set(g.attributes.color.array, o * 3);
    o += c;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3(), _m = new THREE.Vector3();
// matrix that turns a unit box (or cylinder) into a bar from a to b
export function barMatrix(a, b, thick, out) {
  _d.subVectors(b, a); const len = _d.length();
  _q.setFromUnitVectors(_up, _d.multiplyScalar(1 / (len || 1)));
  _m.addVectors(a, b).multiplyScalar(0.5);
  return out.compose(_m, _q, new THREE.Vector3(thick, len, thick));
}

// flat-shaded version of a geometry with a little random jitter: rocks, mesas
export function jitter(geo, amount, seed) {
  const r = rng(seed), p = geo.attributes.position, map = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let d = map.get(k); if (!d) { d = [(r() - 0.5) * amount, (r() - 0.5) * amount, (r() - 0.5) * amount]; map.set(k, d); }
    p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
  }
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}
