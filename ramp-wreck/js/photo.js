// Crash photos: a second camera takes a picture of the big moment of each run (the crash, or the jump if the
// car never really crashed). The results card shows it, and it becomes a share card: logo, the photo as a
// polaroid, the distance, the cash and the best moments, and the address of the game.
import * as THREE from '../vendor/three.min.js';

export const PHOTO_W = 960, PHOTO_H = 720; // 4:3
const DISPLAY = '"Lilita One", Impact, sans-serif';

export function createPhoto() {
  const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 6000);
  const shot = document.createElement('canvas'); shot.width = PHOTO_W; shot.height = PHOTO_H;
  const sx = shot.getContext('2d');
  let has = false, kind = '';
  return {
    canvas: shot,
    get has() { return has; },
    get kind() { return kind; },
    clear() { has = false; kind = ''; },
    // draw the scene from pos towards look, with hfov degrees across the picture, then keep the middle 4:3 of
    // the frame; it has to be read back in the same task as the drawing, before the browser shows the frame
    take(renderer, draw, pos, look, hfov, k) {
      const c = renderer.domElement, W = c.width, H = c.height, A = W / H, a = PHOTO_W / PHOTO_H;
      const th = Math.tan(hfov * Math.PI / 360);
      cam.aspect = A;
      cam.fov = 2 * Math.atan(th / Math.min(A, a)) * 180 / Math.PI;
      cam.updateProjectionMatrix();
      cam.position.copy(pos); cam.lookAt(look); cam.updateMatrixWorld();
      draw(cam);
      const cw = A < a ? W : H * a, ch = A < a ? W / a : H;
      sx.drawImage(c, (W - cw) / 2, (H - ch) / 2, cw, ch, 0, 0, PHOTO_W, PHOTO_H);
      has = true; kind = k;
    },
  };
}

// fill a canvas with the photo, cropped to cover it (for the thumbnail on the results card)
export function drawCover(dst, src) {
  const x = dst.getContext('2d'), a = dst.width / dst.height, b = src.width / src.height;
  const sw = a < b ? src.height * a : src.width, sh = a < b ? src.height : src.width / a;
  x.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, dst.width, dst.height);
}

function rrect(x, l, t, w, h, r) {
  x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath();
}
// text with a solid drop (like the game's logo) and a soft shadow under it
function chunky(x, text, px, py, fill, drop, d) {
  x.save();
  x.shadowColor = 'rgba(0, 0, 0, .45)'; x.shadowBlur = d * 2.2; x.shadowOffsetY = d * 1.6;
  x.fillStyle = drop; x.fillText(text, px, py + d);
  x.restore();
  x.fillStyle = fill; x.fillText(text, px, py);
}
function starburst(x, cx, cy, r0, r1, n) {
  x.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2, r = i % 2 ? r0 : r1; x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
  x.closePath();
}

// the share card, 1080 x 1350. info: { title, dist, total, car, chips: [], badge, site, date }
export function shareCard(photo, info) {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  let seed = (info.dist * 7919 + info.total * 31) | 0 || 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // background: a warm glow behind the photo, sun rays and a scatter of confetti
  const bg = x.createRadialGradient(540, 600, 40, 540, 640, 1000);
  bg.addColorStop(0, '#6a2f3f'); bg.addColorStop(0.5, '#2c1828'); bg.addColorStop(1, '#0f0b14');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  x.save(); x.translate(540, 620); x.fillStyle = '#ffb347'; x.globalAlpha = 0.06;
  for (let i = 0; i < 20; i++) { x.rotate(Math.PI / 10); x.beginPath(); x.moveTo(0, 0); x.lineTo(1500, -150); x.lineTo(1500, 150); x.closePath(); x.fill(); }
  x.restore();
  const CF = ['#ff4a1c', '#ffd23f', '#3fd0ff', '#7cff5a', '#ff5fa2', '#a873ff', '#ffffff'];
  for (let i = 0; i < 46; i++) { // down the sides, clear of the words
    const px = rnd() < 0.5 ? 8 + rnd() * 72 : W - 80 + rnd() * 72, py = 40 + rnd() * (H - 120);
    x.save(); x.translate(px, py); x.rotate(rnd() * 6.28); x.globalAlpha = 0.35 + rnd() * 0.4;
    x.fillStyle = CF[i % CF.length]; const s = 7 + rnd() * 9; x.fillRect(-s / 2, -s * 0.7, s, s * 1.4);
    x.restore();
  }

  // logo
  x.save(); x.translate(540, 160); x.rotate(-0.045);
  x.font = `132px ${DISPLAY}`; x.textBaseline = 'alphabetic'; x.textAlign = 'left';
  const w1 = x.measureText('RAMP ').width, w2 = x.measureText('WRECK').width, x0 = -(w1 + w2) / 2;
  chunky(x, 'RAMP ', x0, 0, '#ffffff', '#b3260c', 10);
  chunky(x, 'WRECK', x0 + w1, 0, '#ffd23f', '#a86b00', 10);
  x.restore();

  // the photo as a polaroid, taped on
  const pw = 800, ph = 600, bw = 23, bb = 100, fw = pw + bw * 2, fh = ph + bw + bb;
  x.save(); x.translate(540, 598); x.rotate(-0.035);
  x.save(); x.shadowColor = 'rgba(0, 0, 0, .6)'; x.shadowBlur = 54; x.shadowOffsetY = 22;
  x.fillStyle = '#f5f1e8'; x.fillRect(-fw / 2, -fh / 2, fw, fh);
  x.restore();
  const px = -fw / 2 + bw, py = -fh / 2 + bw;
  x.drawImage(photo, px, py, pw, ph);
  const vg = x.createRadialGradient(px + pw / 2, py + ph / 2, ph * 0.3, px + pw / 2, py + ph / 2, ph * 0.9);
  vg.addColorStop(0, 'rgba(0, 0, 0, 0)'); vg.addColorStop(1, 'rgba(10, 4, 14, .42)');
  x.fillStyle = vg; x.fillRect(px, py, pw, ph);
  x.strokeStyle = 'rgba(0, 0, 0, .2)'; x.lineWidth = 2; x.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
  // the orange date stamp of an old film camera
  x.save(); x.font = '700 36px Barlow, sans-serif'; x.textAlign = 'right'; x.textBaseline = 'alphabetic';
  x.shadowColor = 'rgba(255, 96, 0, .95)'; x.shadowBlur = 12; x.fillStyle = '#ffa84a';
  x.fillText(info.date, px + pw - 24, py + ph - 22); x.restore();
  // caption written on the white strip
  x.textBaseline = 'alphabetic';
  x.textAlign = 'left'; x.fillStyle = '#2b2233'; x.font = `66px ${DISPLAY}`;
  x.fillText(info.title, px + 4, py + ph + 76);
  x.textAlign = 'right'; x.fillStyle = '#8b8490'; x.font = '800 30px Barlow, sans-serif';
  x.fillText(info.car.toUpperCase(), px + pw - 4, py + ph + 66);
  // tape on the top corners
  for (const s of [-1, 1]) {
    x.save(); x.translate(s * (fw / 2 - 52), -fh / 2 + 6); x.rotate(s * 0.62);
    x.fillStyle = 'rgba(250, 238, 205, .78)'; x.fillRect(-92, -24, 184, 48);
    x.fillStyle = 'rgba(0, 0, 0, .05)'; for (let i = -92; i < 92; i += 9) x.fillRect(i, -24, 3, 48);
    x.restore();
  }
  // a sticker for the best feat: record, bullseye, strike...
  if (info.badge) {
    x.save(); x.translate(fw / 2 - 92, -fh / 2 + 172); x.rotate(0.22);
    x.shadowColor = 'rgba(0, 0, 0, .45)'; x.shadowBlur = 18; x.shadowOffsetY = 8;
    starburst(x, 0, 0, 104, 122, 18); x.fillStyle = '#ffd23f'; x.fill();
    x.shadowColor = 'transparent';
    starburst(x, 0, 0, 92, 108, 18); x.strokeStyle = '#ff4a1c'; x.lineWidth = 5; x.stroke();
    x.fillStyle = '#2b1a10'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const lines = info.badge.split('\n');
    x.font = `100px ${DISPLAY}`;
    const fs = Math.min(lines.length > 1 ? 42 : 48, 100 * 168 / Math.max(...lines.map(l => x.measureText(l).width)));
    x.font = `${fs.toFixed(1)}px ${DISPLAY}`;
    lines.forEach((l, i) => x.fillText(l, 0, (i - (lines.length - 1) / 2) * fs * 0.98 + 3));
    x.restore();
  }
  x.restore();

  // the numbers
  const sy = 1024;
  x.textBaseline = 'alphabetic';
  x.font = '800 30px Barlow, sans-serif'; x.fillStyle = 'rgba(255, 255, 255, .62)';
  x.textAlign = 'left'; x.fillText('JUMP', 104, sy);
  x.textAlign = 'right'; x.fillText('EARNED', W - 104, sy);
  x.textAlign = 'left'; x.font = `140px ${DISPLAY}`;
  const dist = String(info.dist), dw = x.measureText(dist).width;
  chunky(x, dist, 96, sy + 128, '#ffffff', '#b3260c', 9);
  x.font = `60px ${DISPLAY}`; x.fillStyle = 'rgba(255, 255, 255, .7)'; x.fillText('m', 96 + dw + 14, sy + 128);
  x.textAlign = 'right'; x.font = `108px ${DISPLAY}`;
  chunky(x, '$' + info.total.toLocaleString('en-US'), W - 96, sy + 124, '#ffd23f', '#7a4f00', 8);

  // the best moments, as chips
  const chips = info.chips.slice(0, 4);
  if (chips.length) {
    x.font = '800 29px Barlow, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const ws = chips.map(t => x.measureText(t).width + 44), gap = 14, tot = ws.reduce((a, b) => a + b, 0) + gap * (chips.length - 1);
    let cx = (W - tot) / 2; const cy = sy + 162;
    chips.forEach((t, i) => {
      rrect(x, cx, cy, ws[i], 52, 26); x.fillStyle = 'rgba(255, 255, 255, .1)'; x.fill();
      x.strokeStyle = 'rgba(255, 255, 255, .16)'; x.lineWidth = 2; x.stroke();
      x.fillStyle = '#ffffff'; x.fillText(t, cx + ws[i] / 2, cy + 27);
      cx += ws[i] + gap;
    });
  }

  // and where to play
  x.textBaseline = 'alphabetic'; x.textAlign = 'center';
  const a1 = 'CAN YOU BEAT IT?  ', a2 = info.site;
  x.font = '800 31px Barlow, sans-serif'; const t1 = x.measureText(a1).width;
  x.font = '800 33px Barlow, sans-serif'; const t2 = x.measureText(a2).width;
  const fx0 = (W - t1 - t2) / 2, fy = H - 40;
  x.textAlign = 'left';
  x.font = '800 31px Barlow, sans-serif'; x.fillStyle = 'rgba(255, 255, 255, .78)'; x.fillText(a1, fx0, fy);
  x.font = '800 33px Barlow, sans-serif'; x.fillStyle = '#ffd23f'; x.fillText(a2, fx0 + t1, fy);
  return c;
}
