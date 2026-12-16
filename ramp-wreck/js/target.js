// Ramp Wreck: a landing target painted on the sand where a perfect run comes down (nitro held all the
// way, every ring hit). Land on it for a bonus; dead centre is a BULLSEYE. A glowing arrow hangs over
// it so it can be seen from the top of the ramp; it gets out of the way as the car comes in.
import * as THREE from '../vendor/three.min.js';
import { rng } from './geo.js';

export const TARGET_R = 12, BULL_R = 3;
const TAU = Math.PI * 2;
const BANDS = [[12, '#f3ede2'], [9.9, '#df2a2e'], [7.4, '#f3ede2'], [5.2, '#df2a2e'], [BULL_R, '#ffcf3a']]; // outer radius (m), colour
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

function targetTexture() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), k = S / 2 / TARGET_R, m = S / 2;
  for (const [r, col] of BANDS) { x.beginPath(); x.arc(m, m, r * k, 0, TAU); x.fillStyle = col; x.fill(); }
  x.strokeStyle = 'rgba(50, 18, 10, .38)'; x.lineWidth = 6; // thin dark rims between the bands
  for (const [r] of BANDS) { x.beginPath(); x.arc(m, m, r * k - 3, 0, TAU); x.stroke(); }
  // lettering round the outer band
  x.fillStyle = '#c81e25'; x.font = `${Math.round(1.35 * k)}px "Lilita One", Impact, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  const words = '★ LAND HERE ★ BULLSEYE BONUS ★ LAND HERE ★ BULLSEYE BONUS ', rr = 10.95 * k;
  const step = TAU / words.length;
  for (let i = 0; i < words.length; i++) {
    const a = i * step - Math.PI / 2;
    x.save(); x.translate(m + Math.cos(a) * rr, m + Math.sin(a) * rr); x.rotate(a + Math.PI / 2); x.fillText(words[i], 0, 0); x.restore();
  }
  // a cross on the bull
  x.strokeStyle = 'rgba(60, 30, 0, .55)'; x.lineWidth = 0.22 * k; x.lineCap = 'round';
  x.beginPath(); x.moveTo(m - 1.2 * k, m); x.lineTo(m + 1.2 * k, m); x.moveTo(m, m - 1.2 * k); x.lineTo(m, m + 1.2 * k); x.stroke();
  // worn paint: the sand shows through in specks and a few scuffs
  const r = rng(9);
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 3200; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * m, s = 0.8 + r() * r() * 6;
    x.globalAlpha = 0.2 + r() * 0.65; x.beginPath(); x.arc(m + Math.cos(a) * d, m + Math.sin(a) * d, s, 0, TAU); x.fill();
  }
  x.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU, d = (0.25 + r() * 0.7) * m, len = 0.4 + r() * 0.8;
    x.globalAlpha = 0.25 + r() * 0.3; x.lineWidth = 4 + r() * 10;
    x.beginPath(); x.arc(m, m, d, a, a + len); x.stroke();
  }
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function arrowGeo() { // a fat arrow pointing down, tip at the origin
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(1.45, 1.55); s.lineTo(0.6, 1.55); s.lineTo(0.6, 3.2); s.lineTo(-0.6, 3.2); s.lineTo(-0.6, 1.55); s.lineTo(-1.45, 1.55); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.09, bevelSegments: 2, curveSegments: 1 });
  g.translate(0, 0, -0.18);
  return g;
}

export function createTarget(scene, heightAt) {
  const tex = targetTexture();
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.92, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.05,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(TARGET_R, 72).rotateX(-Math.PI / 2), mat);
  disc.receiveShadow = true; disc.renderOrder = 1;
  const arrowMat = new THREE.MeshStandardMaterial({ color: 0xffc23a, emissive: 0xff8a10, emissiveIntensity: 0.85, roughness: 0.38, metalness: 0.1 });
  const arrow = new THREE.Mesh(arrowGeo(), arrowMat); arrow.castShadow = true;
  // a shockwave ring that runs out over the sand when you land on the target
  const waveMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const wave = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 72).rotateX(-Math.PI / 2), waveMat); wave.renderOrder = 2;
  const g = new THREE.Group(); g.add(disc, arrow, wave); g.visible = false; scene.add(g);
  let time = 0, z = 0, gone = 0, flashT = 9, flashK = 0, base = 0.05, hdr = 1;
  return {
    get z() { return z; }, get placed() { return g.visible; },
    place(zz) { z = zz; g.position.set(0, heightAt(zz, 0) + 0.02, zz); g.visible = true; gone = 0; flashT = 9; waveMat.opacity = 0; },
    clear() { g.visible = false; },
    reset() { gone = 0; flashT = 9; }, // the replay starts the run again
    // 2: bullseye, 1: on the target, 0: missed
    score(x, zz) { if (!g.visible) return 0; const d = Math.hypot(x, zz - z); return d <= BULL_R ? 2 : d <= TARGET_R ? 1 : 0; },
    flash(k) { flashT = 0; flashK = k; },
    setTime(t) { base = t === 'night' ? 0.32 : t === 'dusk' ? 0.13 : 0.05; },
    setHdr(k) { hdr = k; },
    // carPos: where the car is; landed: it has come down, so the arrow can go
    update(dt, carPos, landed) {
      if (!g.visible) return;
      time += dt;
      const d = carPos ? Math.hypot(carPos.x, carPos.z - z) : 999;
      gone = clamp(gone + dt * ((landed || d < 34) ? 2.5 : -1.5), 0, 1);
      const s = 1 - smooth(gone);
      arrow.visible = s > 0.01;
      arrow.scale.setScalar(Math.max(0.001, s) * 1.6);
      arrow.position.y = 8.5 + Math.sin(time * 2.2) * 0.45;
      arrow.rotation.y = time * 1.3;
      arrowMat.emissiveIntensity = (0.7 + 0.25 * Math.sin(time * 5)) * (hdr > 1 ? 1.6 : 1);
      flashT += dt;
      const f = Math.max(0, 1 - flashT / 1.3);
      mat.emissiveIntensity = base + f * f * (flashK === 2 ? 1.1 : 0.6);
      const w = clamp(flashT / 0.9, 0, 1);
      waveMat.opacity = flashT < 0.9 ? (1 - w) * (flashK === 2 ? 1 : 0.7) * (hdr > 1 ? 1.4 : 1) : 0;
      wave.scale.setScalar(TARGET_R * (0.3 + 1.5 * (1 - (1 - w) ** 2)));
    },
  };
}
