// All textures are painted on canvases at start-up: no image files to download.
import * as THREE from '../vendor/three.min.js';

let aniso = 4;
export function setAniso(a) { aniso = a; }

function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function make(w, h, draw, opt = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opt.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}
// speckles that wrap around the edges so the texture tiles without seams
function speckle(g, w, h, n, cols, r0, r1, a, seed) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, s = r0 + r() * (r1 - r0);
    g.globalAlpha = a * (0.5 + r() * 0.5); g.fillStyle = cols[Math.floor(r() * cols.length)];
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      const X = x + ox, Y = y + oy; if (X < -s || X > w + s || Y < -s || Y > h + s) continue;
      g.beginPath(); g.ellipse(X, Y, s, s * (0.6 + r() * 0.4), r() * 3, 0, Math.PI * 2); g.fill();
    }
  }
  g.globalAlpha = 1;
}

export const sand = () => make(512, 512, (g, w, h) => {
  g.fillStyle = '#dcae74'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 900, ['#e9c18c', '#cf9f66', '#c9955a', '#f2d09c'], 6, 26, 0.22, 1);
  speckle(g, w, h, 3500, ['#b98447', '#f5d7a8', '#a8763f'], 0.6, 2.2, 0.5, 2);
});

export const dirt = () => make(512, 512, (g, w, h) => {
  g.fillStyle = '#c08c57'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 700, ['#cf9d68', '#ad7a48', '#b8844f'], 8, 30, 0.25, 3);
  const r = rng(4);
  for (const cx of [0.3, 0.7]) {
    g.fillStyle = 'rgba(90,56,30,.16)'; g.fillRect(cx * w - 26, 0, 52, h);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(80,50,25,${0.05 + r() * 0.08})`; g.fillRect(cx * w - 26 + r() * 52, 0, 1 + r() * 2, h); }
  }
  speckle(g, w, h, 3000, ['#8f633a', '#e0b888'], 0.6, 2, 0.5, 5);
});

// fresh snow: soft blue-grey shading, wind ripples and a scatter of glints
export const snow = () => make(512, 512, (g, w, h) => {
  g.fillStyle = '#eef3f8'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 700, ['#dde6f0', '#f8fbff', '#d3deeb', '#e6edf5'], 8, 30, 0.35, 41);
  const r = rng(42);
  for (let i = 0; i < 26; i++) { // ripples the wind has drawn in the snow
    const y0 = r() * h, a = 3 + r() * 6, f = 0.012 + r() * 0.02, ph = r() * 6, x0 = r() * w, len = 90 + r() * 200;
    g.strokeStyle = `rgba(150,170,200,${0.08 + r() * 0.1})`; g.lineWidth = 1.5 + r() * 2.5; g.beginPath();
    for (let x = 0; x <= len; x += 6) { const X = (x0 + x) % w, y = y0 + Math.sin(x * f + ph) * a; if (x === 0 || X < 6) g.moveTo(X, y); else g.lineTo(X, y); }
    g.stroke();
  }
  speckle(g, w, h, 2600, ['#c5d2e2', '#ffffff', '#b8c7da'], 0.5, 1.8, 0.55, 43);
});

// packed snow on the landing field: smoothed by the groomer, with icy streaks down the middle
export const snowpack = () => make(512, 512, (g, w, h) => {
  g.fillStyle = '#dbe4ee'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 600, ['#e8eef5', '#cbd7e4', '#d2dde9'], 8, 30, 0.3, 44);
  const r = rng(45);
  for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(${150 + r() * 30},${175 + r() * 30},${205 + r() * 30},${0.05 + r() * 0.1})`; g.fillRect(r() * w, 0, 1 + r() * 3, h); }
  for (const cx of [0.32, 0.68]) { g.fillStyle = 'rgba(120,150,185,.1)'; g.fillRect(cx * w - 22, 0, 44, h); }
  speckle(g, w, h, 2400, ['#aebfd3', '#ffffff'], 0.5, 1.6, 0.5, 46);
});

// orange plastic snow fence: a diamond lattice with holes (drawn with alpha, for alphaTest)
export const snowFence = () => make(256, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = '#ff6a1c'; g.lineWidth = 9; g.lineCap = 'square';
  for (let x = -h; x < w + h; x += 32) { g.beginPath(); g.moveTo(x, 10); g.lineTo(x + h - 20, h - 10); g.stroke(); g.beginPath(); g.moveTo(x, h - 10); g.lineTo(x + h - 20, 10); g.stroke(); }
  g.fillStyle = '#ff6a1c'; g.fillRect(0, 4, w, 10); g.fillRect(0, h - 14, w, 10);
  g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 12, w, 2); g.fillRect(0, h - 6, w, 2);
});

export const deck = () => make(256, 512, (g, w, h) => {
  g.fillStyle = '#3b3d44'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 2500, ['#4a4c54', '#2e3035', '#55575e'], 0.6, 2.2, 0.6, 6);
  g.fillStyle = '#ffcc1f'; g.fillRect(6, 0, 9, h); g.fillRect(w - 15, 0, 9, h);
  g.fillStyle = '#f4f4f0'; g.fillRect(w / 2 - 4, 0, 8, h * 0.5);
  g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 2);
});

export const plywood = () => make(512, 512, (g, w, h) => {
  g.fillStyle = '#c99258'; g.fillRect(0, 0, w, h);
  const r = rng(7);
  for (let i = 0; i < 90; i++) {
    const y0 = r() * h, a = 2 + r() * 5, f = 0.01 + r() * 0.02, ph = r() * 6;
    g.strokeStyle = `rgba(120,70,30,${0.08 + r() * 0.12})`; g.lineWidth = 1 + r() * 2.5; g.beginPath();
    for (let x = 0; x <= w; x += 8) { const y = y0 + Math.sin(x * f + ph) * a; x ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
  g.fillStyle = 'rgba(70,40,15,.55)'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h); g.fillRect(w / 2, 0, 2, h);
  g.fillStyle = 'rgba(60,40,20,.6)'; for (let y = 24; y < h; y += 64) for (const x of [12, w / 2 + 12, w / 2 - 10, w - 12]) { g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); }
});

export const crate = () => make(256, 256, (g, w, h) => {
  g.fillStyle = '#bd7f42'; g.fillRect(0, 0, w, h);
  const r = rng(8);
  for (let i = 0; i < 4; i++) { g.fillStyle = `rgba(${150 + r() * 40},${90 + r() * 30},${40 + r() * 20},.35)`; g.fillRect(0, i * 64, w, 64); g.fillStyle = 'rgba(60,30,10,.5)'; g.fillRect(0, i * 64, w, 3); }
  for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(110,60,20,${0.1 + r() * 0.15})`; g.lineWidth = 1; g.beginPath(); const y = r() * h; g.moveTo(0, y); g.lineTo(w, y + r() * 6 - 3); g.stroke(); }
  g.fillStyle = '#8f5627'; g.fillRect(0, 0, w, 26); g.fillRect(0, h - 26, w, 26); g.fillRect(0, 0, 26, h); g.fillRect(w - 26, 0, 26, h);
  g.save(); g.translate(w / 2, h / 2); g.rotate(Math.PI / 4); g.fillRect(-170, -12, 340, 24); g.restore();
  g.strokeStyle = 'rgba(50,25,8,.6)'; g.lineWidth = 3; g.strokeRect(13, 13, w - 26, h - 26); g.strokeRect(1.5, 1.5, w - 3, h - 3);
  g.fillStyle = '#3a2a1a'; for (const [x, y] of [[13, 13], [w - 13, 13], [13, h - 13], [w - 13, h - 13]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
});

export const barrel = boom => make(256, 128, (g, w, h) => {
  const base = boom ? '#d8302a' : '#2f74c0';
  const grd = g.createLinearGradient(0, 0, w, 0);
  for (let i = 0; i <= 4; i++) { grd.addColorStop(i / 4, base); if (i < 4) grd.addColorStop((i + 0.5) / 4, boom ? '#f04c3f' : '#4a91de'); }
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, h * 0.3, w, 5); g.fillRect(0, h * 0.68, w, 5); g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
  if (boom) {
    g.fillStyle = '#ffd23a'; g.fillRect(0, h * 0.4, w, h * 0.2);
    g.fillStyle = '#1d1a16'; for (let x = -20; x < w + 20; x += 24) { g.beginPath(); g.moveTo(x, h * 0.6); g.lineTo(x + 12, h * 0.4); g.lineTo(x + 22, h * 0.4); g.lineTo(x + 10, h * 0.6); g.fill(); }
    for (const cx of [w * 0.25, w * 0.75]) { g.fillStyle = '#ffd23a'; g.beginPath(); g.moveTo(cx, h * 0.08); g.lineTo(cx + 15, h * 0.3); g.lineTo(cx - 15, h * 0.3); g.fill(); g.fillStyle = '#1d1a16'; g.fillRect(cx - 2, h * 0.14, 4, 9); }
  }
  speckle(g, w, h, 300, ['rgba(0,0,0,.5)', 'rgba(255,255,255,.4)'], 0.5, 1.6, 0.4, 9);
});

export const hazard = () => make(256, 64, (g, w, h) => {
  g.fillStyle = '#ffcc1f'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#1b1a1f'; for (let x = -64; x < w + 64; x += 64) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 32, 0); g.lineTo(x + 64, 0); g.lineTo(x + 32, h); g.fill(); }
});

export const checker = () => make(64, 64, (g, w) => {
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4'; g.fillRect(i * 16, j * 16, 16, 16); }
});

export const sign = text => make(256, 128, (g, w, h) => {
  g.fillStyle = '#fffdf6'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#e0412f'; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, h - 12);
  g.fillStyle = '#1c1a21'; g.font = '64px "Lilita One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 4);
});

export const banner = text => make(1024, 160, (g, w, h) => {
  const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#ff6a2b'); grd.addColorStop(1, '#e2311c');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) for (const x0 of [0, w - 80]) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(x0 + i * 40, j * 40, 40, 40); }
  g.font = 'italic 112px "Lilita One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 14; g.strokeStyle = '#3a0d06'; g.strokeText(text, w / 2, h / 2 + 6);
  g.fillStyle = '#fff'; g.fillText(text, w / 2, h / 2 + 6);
});

export const groundNumber = text => make(256, 128, (g, w, h) => {
  g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '96px "Lilita One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 6);
});

export const soft = () => make(64, 64, (g, w, h) => {
  const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.4, 'rgba(255,255,255,.55)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
}, { linear: true });

export const dummyHead = () => make(256, 128, (g, w, h) => {
  g.fillStyle = '#f3c623'; g.fillRect(0, 0, w, h);
  for (const cx of [w * 0.25, w * 0.75]) {
    const cy = h * 0.52, r = 22;
    g.fillStyle = '#1d1a16'; g.beginPath(); g.arc(cx, cy, r + 3, 0, 7); g.fill();
    g.fillStyle = '#f3c623'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.fillStyle = '#1d1a16';
    for (const a of [0, Math.PI]) { g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, a, a + Math.PI / 2); g.closePath(); g.fill(); }
  }
});

export const rubber = () => make(128, 128, (g, w, h) => {
  g.fillStyle = '#242428'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#1a1a1d'; for (let y = 0; y < h; y += 16) { g.fillRect(0, y, w, 7); }
  speckle(g, w, h, 300, ['#34343a', '#151517'], 0.5, 1.5, 0.6, 10);
});
export const plate = () => make(256, 72, (g, w, h) => {
  g.fillStyle = '#f4f2ea'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#2546a8'; g.fillRect(0, 0, 34, h);
  g.strokeStyle = '#26282e'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
  g.fillStyle = '#ffd23f'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.fillText('RW', 17, h / 2 + 5);
  g.fillStyle = '#1b1c20'; g.font = 'bold 46px sans-serif'; g.fillText('WRECK', 34 + (w - 34) / 2, h / 2 + 16);
});

// Sponsor stickers for the cars (made-up brands), all in one atlas: [x, y, w, h] in pixels, 1024 square.
// The roof roundels carry each car's racing number.
export const CAR_NUMBERS = { hatch: 13, pickup: 42, muscle: 8, van: 27, monster: 99, comet: 1 };
export const STICKERS = {
  crashco: [0, 0, 512, 256], bolt: [512, 0, 512, 256],
  nitro: [0, 256, 256, 128], dentz: [256, 256, 256, 128], smash: [512, 256, 256, 128], king: [768, 256, 256, 128],
  checker: [0, 384, 832, 64], // 16 repeats of a two-square pattern, so it tiles
};
Object.keys(CAR_NUMBERS).forEach((id, i) => { STICKERS['n_' + id] = [i * 170, 448, 170, 170]; });
let stickerTex = null;
export function stickerAtlas() {
  if (stickerTex) return stickerTex;
  const LF = px => `${px}px "Lilita One", Impact, sans-serif`, BF = px => `800 ${px}px Barlow, Arial, sans-serif`;
  const path = (g, x, y, w, h, r) => { // a rounded rectangle (roundRect is missing on older phones)
    r = Math.min(r, w / 2, h / 2);
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  };
  // text centred on (x, y), shrunk to fit maxW, with an optional outline drawn under the fill
  const text = (g, s, x, y, font, px, maxW, fill, stroke = null, lw = 0) => {
    g.font = font(px); const k = Math.min(1, maxW / g.measureText(s).width); g.font = font(px * k);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.strokeText(s, x, y); }
    g.fillStyle = fill; g.fillText(s, x, y);
  };
  const cell = (g, k, draw) => { const [x, y, w, h] = STICKERS[k]; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(w, h); g.restore(); };
  stickerTex = make(1024, 1024, g => {
    g.clearRect(0, 0, 1024, 1024);
    cell(g, 'crashco', (w, h) => { // a slanted red badge
      g.translate(w / 2, h / 2); g.transform(1, 0, -0.22, 1, 0, 0);
      path(g, -212, -92, 424, 184, 28); g.fillStyle = '#121214'; g.fill();
      path(g, -200, -80, 400, 160, 20); g.fillStyle = '#e3241b'; g.fill();
      g.save(); g.clip(); g.fillStyle = '#ffd21f'; g.fillRect(-210, 34, 420, 60); g.restore();
      path(g, -188, -68, 376, 136, 13); g.strokeStyle = '#fff'; g.lineWidth = 5; g.stroke();
      text(g, 'CRASHCO', 0, -20, LF, 104, 330, '#fff', '#121214', 14);
      text(g, 'CRASH TESTED', 0, 52, BF, 27, 300, '#121214');
    });
    cell(g, 'bolt', (w, h) => { // an oil-can oval with a lightning bolt
      const cx = w / 2, cy = h / 2;
      for (const [rx, ry, c] of [[238, 112, '#121214'], [230, 104, '#ffc21a'], [218, 92, '#fff'], [208, 82, '#16307a']]) { g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = c; g.fill(); }
      g.beginPath(); // the bolt
      [[150, 38], [96, 136], [132, 136], [104, 218], [182, 106], [144, 106], [178, 38]].forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
      g.closePath(); g.fillStyle = '#ffd21f'; g.fill(); g.strokeStyle = '#121214'; g.lineWidth = 6; g.lineJoin = 'round'; g.stroke();
      text(g, 'BOLT', 300, 108, LF, 112, 210, '#fff', '#0b1840', 10);
      text(g, 'MOTOR OIL', 300, 172, BF, 30, 190, '#ffd21f');
    });
    cell(g, 'nitro', (w, h) => {
      g.translate(w / 2, h / 2); g.transform(1, 0, -0.2, 1, 0, 0);
      path(g, -112, -44, 224, 88, 16); g.fillStyle = '#0d0f14'; g.fill(); g.strokeStyle = '#19b4ff'; g.lineWidth = 7; g.stroke();
      text(g, 'NITRO', -24, 2, LF, 56, 140, '#fff', '#19b4ff', 6);
      text(g, 'X', 70, 2, LF, 84, 60, '#9cff2e', '#0d0f14', 8);
    });
    cell(g, 'dentz', (w, h) => {
      path(g, 12, 18, 232, 92, 14); g.fillStyle = '#ffd21f'; g.fill();
      g.save(); g.clip(); g.fillStyle = '#121214'; g.fillRect(0, 84, w, 40); g.restore();
      path(g, 12, 18, 232, 92, 14); g.strokeStyle = '#121214'; g.lineWidth = 7; g.stroke();
      text(g, 'DENTZ', w / 2, 52, LF, 60, 200, '#121214');
      text(g, 'T Y R E S', w / 2, 97, BF, 19, 180, '#fff');
    });
    cell(g, 'smash', (w, h) => { // a cartoon burst
      const burst = (rx, ry, k) => { g.beginPath(); for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2, r = i % 2 ? k : 1; g.lineTo(w / 2 + Math.cos(a) * rx * r, h / 2 + Math.sin(a) * ry * r); } g.closePath(); };
      burst(122, 60, 0.72); g.fillStyle = '#121214'; g.fill();
      burst(114, 53, 0.72); g.fillStyle = '#ff6a12'; g.fill();
      burst(92, 41, 0.75); g.fillStyle = '#ffd21f'; g.fill();
      text(g, 'SMASH!', w / 2, h / 2 + 2, LF, 54, 160, '#fff', '#121214', 9);
    });
    cell(g, 'king', (w, h) => {
      path(g, 10, 24, 236, 80, 40); g.fillStyle = '#121214'; g.fill(); g.strokeStyle = '#ffc43d'; g.lineWidth = 6; g.stroke();
      g.beginPath(); [[30, 86], [30, 46], [46, 62], [58, 40], [70, 62], [86, 46], [86, 86]].forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
      g.fillStyle = '#ffc43d'; g.fill();
      text(g, 'RAMP KING', 162, 66, LF, 40, 140, '#ffc43d');
    });
    cell(g, 'checker', (w, h) => { // two rows of squares between red lines
      g.fillStyle = '#e3241b'; g.fillRect(0, 2, w, 5); g.fillRect(0, h - 7, w, 5);
      for (let i = 0; i < w / 26; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#121214' : '#fbfbf6'; g.fillRect(i * 26, 6 + j * 26, 26, 26); }
    });
    for (const id in CAR_NUMBERS) cell(g, 'n_' + id, (w, h) => { // racing roundel
      g.beginPath(); g.arc(w / 2, h / 2, 80, 0, Math.PI * 2); g.fillStyle = '#121214'; g.fill();
      g.beginPath(); g.arc(w / 2, h / 2, 71, 0, Math.PI * 2); g.fillStyle = '#fbfbf6'; g.fill();
      text(g, String(CAR_NUMBERS[id]), w / 2, h / 2 + 5, LF, 104, 112, '#121214');
    });
  });
  stickerTex.wrapS = stickerTex.wrapT = THREE.ClampToEdgeWrapping;
  return stickerTex;
}
