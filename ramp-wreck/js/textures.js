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
export const CAR_NUMBERS = { hatch: 13, pickup: 42, muscle: 8, van: 27, monster: 99, comet: 1, icecream: 31 };
export const STICKERS = {
  crashco: [0, 0, 512, 256], bolt: [512, 0, 512, 256],
  nitro: [0, 256, 256, 128], dentz: [256, 256, 256, 128], smash: [512, 256, 256, 128], king: [768, 256, 256, 128],
  checker: [0, 384, 832, 64], // 16 repeats of a two-square pattern, so it tiles
};
Object.keys(CAR_NUMBERS).forEach((id, i) => { STICKERS['n_' + id] = [(i % 6) * 170, 448 + Math.floor(i / 6) * 170, 170, 170]; });
// the ice cream truck's own signs: its name on the box and a cone on the door
STICKERS.icecream = [176, 628, 512, 192]; STICKERS.conepic = [704, 628, 192, 192];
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
    cell(g, 'icecream', (w, h) => { // the truck's name board: pink letters on cream, with sprinkles round the edge
      path(g, 8, 16, w - 16, h - 32, 46); g.fillStyle = '#fff8f0'; g.fill(); g.lineWidth = 9; g.strokeStyle = '#6b3a24'; g.stroke();
      const cols = ['#ff5c93', '#3fc9ff', '#ffd23f', '#5fd6a4', '#b36bff'], rr = rng(77);
      for (let i = 0, n = 0; i < 200 && n < 30; i++) {
        const x = 34 + rr() * (w - 68), y = 34 + rr() * (h - 68);
        if (y > 52 && y < h - 52) continue; // only above and below the letters
        g.save(); g.translate(x, y); g.rotate(rr() * Math.PI); g.fillStyle = cols[n % 5]; path(g, -10, -3.5, 20, 7, 3.5); g.fill(); g.restore(); n++;
      }
      text(g, 'ICE CREAM', w / 2, h / 2 + 6, LF, 100, w - 80, '#ff5c93', '#6b3a24', 14);
    });
    cell(g, 'conepic', (w, h) => { // a cartoon cone: waffle, two scoops and a cherry
      g.translate(w / 2, 0); g.lineJoin = 'round';
      const ink = '#6b3a24', cone = () => { g.beginPath(); g.moveTo(-46, 104); g.lineTo(46, 104); g.lineTo(0, 184); g.closePath(); };
      cone(); g.fillStyle = '#e3a75c'; g.fill();
      g.save(); cone(); g.clip(); g.strokeStyle = '#b8772f'; g.lineWidth = 4;
      for (let i = -7; i <= 7; i++) { g.beginPath(); g.moveTo(i * 15 - 50, 104); g.lineTo(i * 15 + 50, 184); g.moveTo(i * 15 + 50, 104); g.lineTo(i * 15 - 50, 184); g.stroke(); }
      g.restore(); cone(); g.lineWidth = 6; g.strokeStyle = ink; g.stroke();
      const blob = (x, y, r, c) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = c; g.fill(); g.lineWidth = 6; g.strokeStyle = ink; g.stroke(); };
      blob(0, 90, 46, '#ff8db6'); blob(0, 52, 38, '#9fe8cf');
      g.beginPath(); g.moveTo(2, 14); g.quadraticCurveTo(8, 0, 22, -6); g.lineWidth = 5; g.strokeStyle = ink; g.stroke();
      blob(0, 20, 12, '#e0142f');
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

// ---------- Neon City ----------
// a stroke drawn nine times, shifted by the texture size, so lines that run off one edge come back on the other
function wrapStroke(g, w, h, pts) {
  for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + ox, y + oy) : g.moveTo(x + ox, y + oy))); g.stroke();
  }
}
// worn city asphalt: patchy wear, sealed cracks, oil stains and grit
export const asphalt = () => make(512, 512, (g, w, h) => {
  g.fillStyle = '#505257'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 520, ['#585a5f', '#47494e', '#5c5e64', '#43454a'], 10, 42, 0.3, 61);
  const r = rng(62);
  for (let i = 0; i < 6; i++) { // tar-sealed cracks wander across
    let x = r() * w, y = r() * h, a = r() * 6.28; const pts = [[x, y]];
    for (let k = 0; k < 22; k++) { a += (r() - 0.5) * 1.1; x += Math.cos(a) * 9; y += Math.sin(a) * 9; pts.push([x, y]); }
    g.strokeStyle = 'rgba(18,18,22,.5)'; g.lineWidth = 2.5 + r() * 3; g.lineJoin = 'round'; wrapStroke(g, w, h, pts);
  }
  speckle(g, w, h, 16, ['#2d2e32', '#333438'], 14, 36, 0.3, 63); // oil
  speckle(g, w, h, 5200, ['#6c6e74', '#393b3f', '#7a7c82', '#2f3034'], 0.5, 1.7, 0.6, 64);
});
// the landing strip is a fresh, dark boulevard: a double yellow line down the middle, dashed white lanes
export const road = () => make(512, 512, (g, w, h) => {
  g.fillStyle = '#34363a'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 420, ['#3a3c41', '#2e3034', '#3e4045'], 10, 36, 0.3, 65);
  for (const u of [0.31, 0.69]) { g.fillStyle = 'rgba(20,20,24,.18)'; g.fillRect(u * w - 20, 0, 40, h); } // darker wheel paths
  g.fillStyle = '#f2b81c'; g.fillRect(w / 2 - 7, 0, 4, h); g.fillRect(w / 2 + 3, 0, 4, h);
  g.fillStyle = 'rgba(244,244,238,.9)'; for (const u of [1 / 3 - 0.16, 2 / 3 + 0.16]) for (let k = 0; k < 4; k++) g.fillRect(u * w - 3, k * 128 + 32, 6, 64);
  speckle(g, w, h, 4200, ['#4a4c51', '#25262a', '#56585d'], 0.5, 1.4, 0.55, 66);
});
// concrete crash barriers painted in red and white blocks, 4 m each; u runs along (8 m a tile), v up the face
export const barrier = () => make(512, 64, (g, w, h) => {
  for (let k = 0; k < 2; k++) { g.fillStyle = k ? '#d63a32' : '#e9e6df'; g.fillRect(k * 256, 0, 256, h); }
  speckle(g, w, h, 900, ['rgba(0,0,0,.25)', 'rgba(255,255,255,.3)'], 0.6, 1.8, 0.5, 67);
  const grd = g.createLinearGradient(0, h, 0, h * 0.55); grd.addColorStop(0, 'rgba(40,36,30,.55)'); grd.addColorStop(1, 'rgba(40,36,30,0)');
  g.fillStyle = grd; g.fillRect(0, h * 0.55, w, h * 0.45); // road grime at the foot
  g.fillStyle = 'rgba(20,20,20,.75)'; g.fillRect(0, 0, 3, h); g.fillRect(256, 0, 3, h); // joints between the blocks
});
// a cast-iron manhole cover seen from above: a rim, a diamond grip pattern and two pry holes (mapped onto a disc)
export const manhole = () => make(128, 128, (g, w, h) => {
  g.fillStyle = '#2e3034'; g.fillRect(0, 0, w, h);
  g.save(); g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.clip();
  g.fillStyle = '#55585e'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#7a7e85'; g.lineWidth = 3;
  for (let k = -128; k < 256; k += 12) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 128, 128); g.stroke(); g.beginPath(); g.moveTo(k + 128, 0); g.lineTo(k, 128); g.stroke(); }
  g.restore();
  g.lineWidth = 7; g.strokeStyle = '#6b6e74'; g.beginPath(); g.arc(64, 64, 55, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 2; g.strokeStyle = '#1d1e21'; g.beginPath(); g.arc(64, 64, 61, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#16171a'; for (const x of [42, 86]) { g.beginPath(); g.ellipse(x, 64, 5, 3, 0, 0, Math.PI * 2); g.fill(); }
  speckle(g, w, h, 300, ['rgba(0,0,0,.35)', 'rgba(160,110,70,.35)'], 0.5, 1.6, 0.6, 71); // grime and rust
});
// log-cabin walls: 12 round logs a tile (4 m), lit from above, with pale chinking between them, grain and knots
export const logs = () => make(512, 512, (g, w, h) => {
  const n = 12, lh = h / n, r = rng(72);
  g.fillStyle = '#d9cbb0'; g.fillRect(0, 0, w, h); // the chinking shows in the gaps
  for (let i = 0; i < n; i++) {
    const y = i * lh, tone = 0.86 + r() * 0.22;
    const grd = g.createLinearGradient(0, y, 0, y + lh);
    const c = (k, a = 1) => `rgba(${Math.round(150 * tone * k)},${Math.round(98 * tone * k)},${Math.round(58 * tone * k)},${a})`;
    grd.addColorStop(0, c(0.62)); grd.addColorStop(0.2, c(1.02)); grd.addColorStop(0.45, c(1.12)); grd.addColorStop(0.8, c(0.78)); grd.addColorStop(1, c(0.5));
    g.fillStyle = grd; g.fillRect(0, y + 2.5, w, lh - 5);
    for (let k = 0; k < 16; k++) { // grain running along the log
      const yy = y + 6 + r() * (lh - 12), a = 0.6 + r() * 2.2, f = 0.004 + r() * 0.01, ph = r() * 6;
      g.strokeStyle = `rgba(70,40,18,${0.08 + r() * 0.14})`; g.lineWidth = 0.8 + r() * 1.4; g.beginPath();
      for (let x = 0; x <= w; x += 16) { const Y = yy + Math.sin(x * f * 6.283 / 1 + ph) * a; x ? g.lineTo(x, Y) : g.moveTo(x, Y); }
      g.stroke();
    }
    for (let k = 0; k < 2 + Math.floor(r() * 2); k++) { // knots
      const kx = r() * w, ky = y + lh * (0.3 + r() * 0.4), kr = 2.5 + r() * 4;
      for (const ox of [-w, 0, w]) { g.fillStyle = 'rgba(60,32,14,.65)'; g.beginPath(); g.ellipse(kx + ox, ky, kr * 1.6, kr, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(95,58,28,.5)'; g.lineWidth = 1.2; g.beginPath(); g.ellipse(kx + ox, ky, kr * 2.6, kr * 1.5, 0, 0, 7); g.stroke(); }
    }
    g.fillStyle = 'rgba(40,24,12,.55)'; g.fillRect(0, y + lh - 3.5, w, 2); // the shadow under each log
  }
  speckle(g, w, h, 1400, ['rgba(40,22,10,.5)', 'rgba(255,230,190,.35)'], 0.5, 1.5, 0.45, 73);
});
// the lodge's sign: a dark board with a cream border, carved letters and a little mountain
export const lodgeSign = () => make(512, 128, (g, w, h) => {
  const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#5a3720'); grd.addColorStop(1, '#3c2414');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  const r = rng(74);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(20,10,4,${0.08 + r() * 0.12})`; g.fillRect(0, r() * h, w, 1 + r()); }
  g.strokeStyle = '#efe1c2'; g.lineWidth = 5; g.strokeRect(9, 9, w - 18, h - 18);
  g.fillStyle = '#efe1c2'; for (const [x, y] of [[20, 20], [w - 20, 20], [20, h - 20], [w - 20, h - 20]]) { g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); }
  g.save(); g.translate(68, h / 2 + 2); // the mountain: two peaks with snowy tops
  g.fillStyle = '#9fb3c8'; g.beginPath(); g.moveTo(-36, 24); g.lineTo(-8, -26); g.lineTo(6, -6); g.lineTo(16, -18); g.lineTo(38, 24); g.closePath(); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(-17, -10); g.lineTo(-8, -26); g.lineTo(1, -12); g.lineTo(-4, -8); g.lineTo(-9, -13); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(10, -10); g.lineTo(16, -18); g.lineTo(23, -8); g.lineTo(18, -10); g.closePath(); g.fill();
  g.restore();
  g.font = '64px "Lilita One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillText('PEAK LODGE', w / 2 + 40, h / 2 + 7);
  g.fillStyle = '#f3e6c8'; g.fillText('PEAK LODGE', w / 2 + 38, h / 2 + 4);
});
// the roadside diner's roof sign: a cream board with red letters; glow: the letters alone, as neon, for the night
export function dinerSign() {
  const draw = glow => (g, w, h) => {
    if (glow) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); }
    else {
      g.fillStyle = '#f4ead2'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 22); g.fill();
      g.lineWidth = 9; g.strokeStyle = '#c8282e'; g.beginPath(); g.roundRect(10, 10, w - 20, h - 20, 18); g.stroke();
    }
    g.font = '68px "Lilita One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (glow) { g.shadowColor = '#ff3048'; g.shadowBlur = 14; g.fillStyle = '#ff6a78'; g.fillText("DUSTY'S DINER", w / 2, h / 2 + 5); g.shadowBlur = 0; g.fillStyle = '#ffd6da'; g.fillText("DUSTY'S DINER", w / 2, h / 2 + 5); }
    else { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillText("DUSTY'S DINER", w / 2 + 3, h / 2 + 8); g.fillStyle = '#d42a2a'; g.fillText("DUSTY'S DINER", w / 2, h / 2 + 5); }
  };
  return { map: make(512, 128, draw(false)), glow: make(512, 128, draw(true)) };
}
// the pole sign by the road: EATS on a teal board ringed with bulbs; two glow maps light alternate bulbs so they chase
export function eatsSign() {
  const bulbs = [];
  for (let i = 0; i < 14; i++) bulbs.push([28 + i * (456 / 13), 26], [28 + i * (456 / 13), 230]);
  for (let i = 1; i < 6; i++) bulbs.push([26, 26 + i * (204 / 6)], [486, 26 + i * (204 / 6)]);
  const draw = mode => (g, w, h) => {
    const glow = mode !== 'map';
    if (glow) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); }
    else {
      g.fillStyle = '#14868a'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 30); g.fill();
      g.lineWidth = 10; g.strokeStyle = '#ffcf3a'; g.beginPath(); g.roundRect(46, 46, w - 92, h - 92, 16); g.stroke();
    }
    bulbs.forEach(([x, y], i) => {
      const on = mode === 'map' || (i % 2 === (mode === 'a' ? 0 : 1));
      if (!on) return;
      g.fillStyle = glow ? '#ffe9a8' : '#fff3c4'; if (glow) { g.shadowColor = '#ffb020'; g.shadowBlur = 10; }
      g.beginPath(); g.arc(x, y, glow ? 9 : 8, 0, 7); g.fill(); g.shadowBlur = 0;
    });
    g.font = '140px "Lilita One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (glow) { g.shadowColor = '#ffb020'; g.shadowBlur = 16; g.fillStyle = '#ffe08a'; } else g.fillStyle = '#fffaf0';
    g.fillText('EATS', w / 2, h / 2 + 10); g.shadowBlur = 0;
  };
  return { map: make(512, 256, draw('map')), a: make(512, 256, draw('a')), b: make(512, 256, draw('b')) };
}
// the water tower's tank: weathered silver paint, rust runs and the name of the place on the side facing the field
export const waterTank = () => make(1024, 256, (g, w, h) => {
  g.fillStyle = '#c3c9cf'; g.fillRect(0, 0, w, h);
  const r = rng(75);
  for (let i = 0; i < 120; i++) { const x = r() * w, len = 20 + r() * 120; g.fillStyle = `rgba(${120 + r() * 40},${70 + r() * 20},${40 + r() * 20},${0.05 + r() * 0.12})`; g.fillRect(x, r() * 40, 1.5 + r() * 3, len); }
  g.fillStyle = 'rgba(0,0,0,.18)'; for (const y of [10, h - 14]) g.fillRect(0, y, w, 4);
  g.font = '118px "Lilita One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const x of [768, 768 - w]) { g.fillStyle = 'rgba(60,10,10,.35)'; g.fillText('RAMP WRECK', x + 4, h / 2 + 10); g.fillStyle = '#c8282e'; g.fillText('RAMP WRECK', x, h / 2 + 6); }
  speckle(g, w, h, 900, ['rgba(90,60,40,.4)', 'rgba(255,255,255,.3)'], 0.6, 2, 0.5, 76);
});
// a cardboard box: kraft paper, packing tape over the top, FRAGILE stamps and this-way-up arrows
export const cardboard = () => make(256, 256, (g, w, h) => {
  g.fillStyle = '#b8874f'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 260, ['#c39460', '#a97b45', '#bf8e56'], 6, 22, 0.35, 68);
  const r = rng(69);
  for (let i = 0; i < 50; i++) { g.fillStyle = `rgba(120,80,40,${0.05 + r() * 0.08})`; g.fillRect(0, r() * h, w, 1); }
  g.fillStyle = 'rgba(232,214,170,.7)'; g.fillRect(w / 2 - 22, 0, 44, h); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(w / 2 - 22, 0, 6, h);
  g.save(); g.translate(64, 186); g.rotate(-0.18);
  g.strokeStyle = '#c8202a'; g.lineWidth = 4; g.strokeRect(-46, -15, 92, 30);
  g.fillStyle = '#c8202a'; g.font = '800 21px Barlow, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FRAGILE', 0, 1);
  g.restore();
  g.fillStyle = 'rgba(30,22,14,.8)';
  for (const x of [176, 206]) { g.beginPath(); g.moveTo(x, 40); g.lineTo(x + 11, 56); g.lineTo(x + 4, 56); g.lineTo(x + 4, 76); g.lineTo(x - 4, 76); g.lineTo(x - 4, 56); g.lineTo(x - 11, 56); g.closePath(); g.fill(); }
  g.fillStyle = 'rgba(60,40,20,.45)'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3); g.fillRect(0, 0, 3, h); g.fillRect(w - 3, 0, 3, h);
});

// an air cargo case: brushed aluminium in a riveted frame, a band in the cargo line's orange, a plane and a stencil
export const cargoCase = () => make(256, 256, (g, w, h) => {
  const base = g.createLinearGradient(0, 0, w, h); base.addColorStop(0, '#d5dae1'); base.addColorStop(1, '#a9b0ba');
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  const r = rng(91);
  for (let i = 0; i < 140; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '60,70,85'},${0.04 + r() * 0.06})`; g.fillRect(0, r() * h, w, 1); } // brushed
  g.fillStyle = '#7e8691'; g.fillRect(0, 0, w, 14); g.fillRect(0, h - 14, w, 14); g.fillRect(0, 0, 14, h); g.fillRect(w - 14, 0, 14, h);
  g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 14, w, 2); g.fillRect(14, 0, 2, h);
  g.fillStyle = '#5c636d'; for (let k = 0; k < 12; k++) { const t = 24 + k * 19; for (const [x, y] of [[7, t], [w - 7, t], [t, 7], [t, h - 7]]) { g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); } }
  g.fillStyle = '#ff6a1a'; g.fillRect(14, 150, w - 28, 40); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(14, 186, w - 28, 4);
  g.fillStyle = '#fff'; g.font = '800 27px Barlow, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('AIR CARGO', w / 2, 171);
  g.save(); g.translate(w / 2, 86); g.rotate(-Math.PI / 4); g.scale(2.3, 2.3); g.fillStyle = '#2a3a63'; // a plane from above
  g.beginPath(); g.ellipse(0, 0, 2.4, 17, 0, 0, 7); g.fill();
  g.beginPath(); g.moveTo(0, -3); g.lineTo(17, 5); g.lineTo(17, 8); g.lineTo(0, 4); g.lineTo(-17, 8); g.lineTo(-17, 5); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(0, 11); g.lineTo(7, 15); g.lineTo(7, 17); g.lineTo(0, 15.5); g.lineTo(-7, 17); g.lineTo(-7, 15); g.closePath(); g.fill();
  g.restore();
  g.fillStyle = '#20232a'; g.font = '700 13px Barlow, Arial, sans-serif'; g.textAlign = 'left'; g.fillText('JFX 0' + (400 + Math.floor(r() * 500)), 22, 214);
  for (let k = 0; k < 22; k++) g.fillRect(150 + k * 4, 206, r() < 0.5 ? 1 : 2, 16); // a barcode
});

// Neon signs (made-up places), all in one atlas of glowing tubes on black: [x, y, w, h] in pixels, 1024 square.
// Drawn for additive blending, so black is see-through and the glow just adds light.
export const NEON = {
  wreck: [0, 0, 768, 160], diner: [0, 160, 384, 160], pizza: [384, 160, 384, 160],
  arcade: [0, 320, 384, 160], karaoke: [384, 320, 384, 160], noodles: [0, 480, 384, 160], motel: [384, 480, 384, 160],
  open: [0, 640, 384, 128], crashco: [384, 640, 384, 128],
  heart: [0, 768, 192, 192], cocktail: [192, 768, 192, 192], star: [384, 768, 192, 192], bolt: [576, 768, 192, 192],
  hotel: [768, 0, 128, 1024], club: [896, 0, 128, 600], bar: [896, 600, 128, 424],
};
export const NEON_COLS = { wreck: '#ff3d8b', diner: '#29e6ff', pizza: '#ff8a1c', arcade: '#b45cff', karaoke: '#ff3dd2', noodles: '#ffe23a', motel: '#ff2f4f', open: '#3dff7a', crashco: '#ff4a2a', heart: '#ff2f6d', cocktail: '#29e6ff', star: '#ffe23a', bolt: '#7dff3a', hotel: '#29e6ff', club: '#ff3dd2', bar: '#b45cff' };
let neonTex = null;
export function neonSigns() {
  if (neonTex) return neonTex;
  const LF = px => `${px}px "Lilita One", Impact, sans-serif`;
  // a tube: a wide soft glow, a tighter glow, then a hot pale core
  const tube = (g, col, draw, lw = 5) => {
    g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = col; g.shadowColor = col;
    g.shadowBlur = 26; g.lineWidth = lw * 1.7; draw(); g.shadowBlur = 12; g.lineWidth = lw; draw();
    g.shadowBlur = 3; g.lineWidth = lw * 0.42; g.strokeStyle = 'rgba(255,255,255,.88)'; draw();
    g.shadowBlur = 0;
  };
  const word = (g, s, x, y, px, maxW, col, lw) => {
    g.font = LF(px); const k = Math.min(1, maxW / g.measureText(s).width); g.font = LF(px * k);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    tube(g, col, () => g.strokeText(s, x, y), lw);
  };
  const shape = (g, col, pts, close = true, lw = 6) => tube(g, col, () => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); g.stroke(); }, lw);
  const cell = (g, k, draw) => { const [x, y, w, h] = NEON[k]; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(w, h, NEON_COLS[k]); g.restore(); };
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
  cell(g, 'wreck', (w, h, col) => { // the game's own sign, with a little ramp and a car flying off it
    word(g, 'RAMP WRECK', w / 2 + 40, h / 2 + 4, 112, 560, col, 6);
    shape(g, '#ffe23a', [[22, 124], [96, 124], [96, 84]], false, 5);
    shape(g, '#29e6ff', [[100, 58], [134, 44], [146, 60], [112, 74]], true, 5);
  });
  cell(g, 'diner', (w, h, col) => { word(g, 'DINER', w / 2, h / 2 + 4, 104, 320, col, 6); shape(g, '#ff3d8b', [[40, 138], [w - 40, 138]], false, 5); });
  cell(g, 'pizza', (w, h, col) => {
    word(g, 'PIZZA', w / 2 + 40, h / 2 + 4, 96, 250, col, 6);
    shape(g, '#ffe23a', [[22, 40], [92, 52], [44, 128]], true, 5); // a slice, with pepperoni
    tube(g, '#ff2f4f', () => { for (const [x, y] of [[52, 62], [62, 86]]) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.stroke(); } }, 4);
  });
  cell(g, 'arcade', (w, h, col) => {
    word(g, 'ARCADE', w / 2 + 34, h / 2 + 4, 92, 260, col, 6);
    const px = [[0, 0, 1, 0, 0, 0, 1, 0], [0, 0, 0, 1, 0, 1, 0, 0], [0, 0, 1, 1, 1, 1, 1, 0], [0, 1, 1, 0, 1, 0, 1, 1], [1, 1, 1, 1, 1, 1, 1, 1], [1, 0, 1, 1, 1, 1, 0, 1], [1, 0, 1, 0, 0, 1, 0, 1]];
    tube(g, '#3dff7a', () => { px.forEach((row, j) => row.forEach((v, i) => { if (v) g.strokeRect(16 + i * 9, 46 + j * 9, 6, 6); })); }, 3);
  });
  cell(g, 'karaoke', (w, h, col) => {
    word(g, 'KARAOKE', w / 2 + 30, h / 2 + 4, 88, 270, col, 6);
    tube(g, '#29e6ff', () => { g.beginPath(); g.ellipse(36, 58, 14, 18, 0, 0, 7); g.stroke(); g.beginPath(); g.moveTo(36, 78); g.lineTo(36, 118); g.moveTo(22, 118); g.lineTo(50, 118); g.stroke(); }, 5);
  });
  cell(g, 'noodles', (w, h, col) => {
    word(g, 'NOODLES', w / 2 + 36, h / 2 + 4, 84, 270, col, 6);
    tube(g, '#ff3d8b', () => { g.beginPath(); g.arc(44, 84, 30, 0, Math.PI); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(30, 70); g.lineTo(70, 28); g.moveTo(44, 70); g.lineTo(80, 36); g.stroke(); }, 5);
  });
  cell(g, 'motel', (w, h, col) => {
    word(g, 'MOTEL', w / 2, h / 2 - 6, 96, 300, col, 6);
    shape(g, '#ffe23a', [[60, 136], [300, 136], [290, 126], [300, 136], [290, 146]], false, 5); // an arrow
  });
  cell(g, 'open', (w, h, col) => { word(g, 'OPEN 24H', w / 2, h / 2 + 4, 80, 320, col, 6); });
  cell(g, 'crashco', (w, h, col) => { word(g, 'CRASHCO', w / 2, h / 2 + 4, 84, 320, col, 6); });
  cell(g, 'heart', (w, h, col) => tube(g, col, () => { g.beginPath(); g.moveTo(96, 156); g.bezierCurveTo(10, 96, 34, 24, 96, 62); g.bezierCurveTo(158, 24, 182, 96, 96, 156); g.stroke(); }, 7));
  cell(g, 'cocktail', (w, h, col) => { shape(g, col, [[40, 42], [152, 42], [96, 106]], true, 6); shape(g, col, [[96, 106], [96, 158], [66, 162], [126, 162]], false, 6); tube(g, '#ff3dd2', () => { g.beginPath(); g.arc(136, 40, 12, 0, 7); g.stroke(); }, 5); });
  cell(g, 'star', (w, h, col) => { const p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 30 : 74; p.push([96 + Math.cos(a) * r, 102 + Math.sin(a) * r]); } shape(g, col, p, true, 7); });
  cell(g, 'bolt', (w, h, col) => shape(g, col, [[112, 20], [54, 106], [96, 106], [74, 174], [142, 80], [100, 80], [124, 20]], true, 6));
  const stack = (k, s, px) => cell(g, k, (w, h, col) => { const n = s.length, step = (h - 40) / n; for (let i = 0; i < n; i++) word(g, s[i], w / 2, 20 + step * (i + 0.5) + 4, px, w - 26, col, 6); g.strokeStyle = col; tube(g, col, () => g.strokeRect(8, 8, w - 16, h - 16), 4); });
  stack('hotel', 'HOTEL', 132); stack('club', 'CLUB', 120); stack('bar', 'BAR', 112);
  neonTex = new THREE.CanvasTexture(c); neonTex.colorSpace = THREE.SRGBColorSpace; neonTex.anisotropy = aniso;
  return neonTex;
}

// Billboards on the rooftops: the car sponsors' ads, 4 in a 1024 x 512 atlas (each 512 x 256)
export const BOARDS = ['crashco', 'nitro', 'dentz', 'king'];
export function billboards() {
  const st = stickerAtlas().image, BF = px => `800 ${px}px Barlow, Arial, sans-serif`;
  const ads = [
    ['crashco', '#ffd21f', '#121214', "WE'VE SEEN WORSE"], ['nitro', '#14121c', '#7dff3a', 'GO FASTER. GO NOW.'],
    ['dentz', '#e3241b', '#fff', 'GRIP IT. RIP IT.'], ['king', '#5a23c8', '#ffc43d', 'BE THE KING'],
  ];
  return make(1024, 512, g => {
    ads.forEach(([k, bg, fg, line], i) => {
      const x = (i % 2) * 512, y = Math.floor(i / 2) * 256, [sx, sy, sw, sh] = STICKERS[k];
      g.fillStyle = bg; g.fillRect(x, y, 512, 256);
      g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(x, y, 512, 20);
      const s = Math.min(330 / sw, 170 / sh); g.drawImage(st, sx, sy, sw, sh, x + 256 - sw * s / 2, y + 100 - sh * s / 2, sw * s, sh * s);
      g.font = BF(34); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg; g.fillText(line, x + 256, y + 214);
      g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 6; g.strokeRect(x + 3, y + 3, 506, 250);
    });
  });
}

// The city as seen in reflections: a ring of building outlines (white, for tinting) and their lights
export function cityRing() {
  const W = 2048, H = 256, r = rng(70);
  const shapes = document.createElement('canvas'); shapes.width = W; shapes.height = H;
  const lights = document.createElement('canvas'); lights.width = W; lights.height = H;
  const gs = shapes.getContext('2d'), gl = lights.getContext('2d');
  gl.fillStyle = '#000'; gl.fillRect(0, 0, W, H);
  const NEONS = ['#ff3d8b', '#29e6ff', '#b45cff', '#ffe23a', '#3dff7a', '#ff8a1c'];
  let x = 0;
  while (x < W) {
    const bw = 14 + r() * 46, top = H * (0.18 + r() * 0.62), tall = r() < 0.18, t = tall ? top - H * 0.15 : top;
    const wins = [];
    for (let wy = t + 5; wy < H - 4; wy += 6) for (let wx = x + 3; wx < x + bw - 3; wx += 5) if (r() < 0.42) { const c = r(); wins.push([wx, wy, c < 0.6 ? '#ffc27a' : c < 0.9 ? '#fff1d6' : '#9ccfff', 0.5 + r() * 0.5]); }
    const neon = r() < 0.3 ? [NEONS[Math.floor(r() * NEONS.length)], t + 8 + r() * (H - t) * 0.6, Math.min(bw - 6, 10 + r() * 26), 3 + r() * 4] : null;
    for (const ox of x + bw > W ? [0, -W] : [0]) { // the last one wraps round to the start
      gs.fillStyle = '#fff'; gs.fillRect(x + ox, t, bw, H - t);
      if (tall) gs.fillRect(x + ox + bw / 2 - 1, t - 16, 2, 16); // a mast
      for (const [wx, wy, c, a] of wins) { gl.globalAlpha = a; gl.fillStyle = c; gl.fillRect(wx + ox, wy, 2, 2); }
      gl.globalAlpha = 1;
      if (neon) { const [c, ny, nw, nh] = neon; gl.shadowColor = c; gl.shadowBlur = 10; gl.fillStyle = c; gl.fillRect(x + ox + 3, ny, nw, nh); gl.shadowBlur = 0; }
    }
    x += bw + (r() < 0.25 ? r() * 10 : 0);
  }
  const tex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t; };
  return { shapes: tex(shapes), lights: tex(lights) };
}

// ---------- Jet Field ----------
// a 20 m square of airfield concrete: 5 m slabs, each a shade off its neighbours, aggregate, hairline cracks and
// the dark sealant in the joints (tinted per surface by vertex colour: runway, shoulder, taxiway, apron)
export const pavement = () => make(512, 512, (g, w, h) => {
  g.fillStyle = '#a9a9a4'; g.fillRect(0, 0, w, h);
  const r = rng(71), S = 128;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const v = r(); g.fillStyle = v < 0.5 ? `rgba(60,60,58,${0.03 + v * 0.1})` : `rgba(255,255,250,${(v - 0.5) * 0.14})`; g.fillRect(i * S, j * S, S, S);
  }
  speckle(g, w, h, 520, ['#b4b4ae', '#9a9a95', '#a2a29c', '#bab9b2'], 8, 30, 0.25, 72);
  for (let i = 0; i < 9; i++) { // hairline cracks, kept inside a slab
    const sx = Math.floor(r() * 4) * S, sy = Math.floor(r() * 4) * S;
    let x = sx + 20 + r() * (S - 40), y = sy + 20 + r() * (S - 40), a = r() * 6.28; const pts = [[x, y]];
    for (let k = 0; k < 9; k++) { a += (r() - 0.5) * 1.2; x = Math.min(sx + S - 6, Math.max(sx + 6, x + Math.cos(a) * 7)); y = Math.min(sy + S - 6, Math.max(sy + 6, y + Math.sin(a) * 7)); pts.push([x, y]); }
    g.strokeStyle = 'rgba(50,50,48,.35)'; g.lineWidth = 1.2; g.beginPath(); pts.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke();
  }
  speckle(g, w, h, 10, ['#77776f', '#6f6f68'], 10, 26, 0.18, 73); // old stains
  speckle(g, w, h, 5600, ['#8c8c87', '#c4c4be', '#7e7e7a', '#d0d0c9'], 0.5, 1.6, 0.55, 74);
  g.fillStyle = 'rgba(44,44,42,.6)'; // sealed joints between the slabs (split across the edges, so the tile wraps cleanly)
  for (let k = 0; k <= 4; k++) { g.fillRect(k * S - 1.1, 0, 2.2, h); g.fillRect(0, k * S - 1.1, w, 2.2); }
});

// mown grass (an 8 m square): mixed greens, a scatter of short blades and a few clover flowers
export const grass = () => make(512, 512, (g, w, h) => {
  g.fillStyle = '#5c8a39'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 900, ['#689644', '#537e33', '#71a049', '#4d7a2f', '#7b9d47'], 6, 28, 0.25, 75);
  const r = rng(76);
  for (let i = 0; i < 9000; i++) {
    const x = r() * w, y = r() * h, l = 2 + r() * 5, a = -Math.PI / 2 + (r() - 0.5) * 0.9, dx = Math.cos(a) * l, dy = Math.sin(a) * l;
    g.strokeStyle = r() < 0.5 ? 'rgba(128,176,74,.5)' : 'rgba(38,68,24,.45)'; g.lineWidth = 1;
    for (const ox of x < 8 ? [0, w] : x > w - 8 ? [0, -w] : [0]) for (const oy of y < 8 ? [0, h] : y > h - 8 ? [0, -h] : [0]) {
      g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + dx, y + oy + dy); g.stroke();
    }
  }
  speckle(g, w, h, 160, ['#f1eed2', '#ffffff', '#e4dc8a', '#d9c9e8'], 0.8, 1.7, 0.75, 77);
});

// runway paint, in one atlas: plain white, rubber laid down by landing wheels (dark streaks, for multiplying in
// with alpha), the runway numbers and the letters for parallel runways, and an airliner's shadow seen from above
// (nose towards the bottom). Cells are 256 px: [x, y, w, h]
export const AIR_PAINT = { white: [0, 0, 256, 256], rubber: [256, 0, 256, 256], n36: [512, 0, 256, 256], n18: [768, 0, 256, 256],
  L: [1024, 0, 256, 256], R: [1280, 0, 256, 256], plane: [1536, 0, 256, 256] };
export const airPaint = () => make(2048, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  const r = rng(78); // rubber: streaks along v, thickest down the wheel tracks, fading out at both ends
  for (let i = 0; i < 260; i++) {
    const track = r() < 0.5 ? 0.3 : 0.7, u = track + (r() + r() + r() - 1.5) * 0.16, x = 256 + u * 256, y0 = r() * 120, len = 60 + r() * 160;
    const grd = g.createLinearGradient(0, y0, 0, Math.min(256, y0 + len)); const a = 0.05 + r() * 0.12;
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(0.3, `rgba(0,0,0,${a})`); grd.addColorStop(0.7, `rgba(0,0,0,${a})`); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(x, y0, 1 + r() * 4, len);
  }
  const fade = g.createLinearGradient(0, 0, 0, 256); // the whole patch fades in and out along the runway
  fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.15, 'rgba(0,0,0,0)'); fade.addColorStop(0.85, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = fade; g.fillRect(256, 0, 256, 256); g.globalCompositeOperation = 'source-over';
  for (const [t, x0] of [['36', 512], ['18', 768], ['L', 1024], ['R', 1280]]) { // tall, narrow block numbers, as painted on runways
    g.save(); g.translate(x0 + 128, 128); g.scale(t.length > 1 ? 0.62 : 0.9, 1); g.fillStyle = '#fff';
    g.font = '800 250px Barlow, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 0, 10); g.restore();
  }
  { // an airliner's shadow: 40 m across the cell, 6.4 px a metre, its middle in the middle of the cell
    g.save(); g.translate(1536 + 128, 128); g.scale(6.4, 6.4); g.fillStyle = '#fff';
    const poly = pts => { g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath(); g.fill(); };
    g.beginPath(); g.ellipse(0, 0.5, 2.0, 18.6, 0, 0, Math.PI * 2); g.fill();                        // fuselage
    for (const sd of [-1, 1]) {
      poly([[sd * 1.2, 3.5], [sd * 17, -5.2], [sd * 17, -7.6], [sd * 1.2, -4.2]]);                // wings
      poly([[sd * 0.6, -14.6], [sd * 6.4, -17.9], [sd * 6.4, -19.2], [sd * 0.6, -17.4]]);         // tailplanes
      g.beginPath(); g.ellipse(sd * 6.2, 1.6, 1.1, 2.3, 0, 0, Math.PI * 2); g.fill();               // engines
    }
    g.restore();
  }
});

// signs for the buildings: the airfield's name, big hangar numbers and the terminal's lettering. [x, y, w, h] in a 1024 square
export const AIR_SIGNS = { name: [0, 0, 1024, 200], h1: [0, 200, 200, 200], h2: [200, 200, 200, 200], h3: [400, 200, 200, 200], h4: [600, 200, 200, 200],
  fire: [0, 400, 640, 120], gates: [0, 520, 1024, 110], tower: [640, 400, 384, 120] };
export const airSigns = () => make(1024, 1024, (g) => {
  g.clearRect(0, 0, 1024, 1024);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  { // JET FIELD, with a swept wing under the words
    g.fillStyle = '#ff5a2c'; g.beginPath(); g.moveTo(90, 170); g.quadraticCurveTo(520, 120, 950, 150); g.lineTo(980, 136); g.quadraticCurveTo(520, 96, 70, 158); g.closePath(); g.fill();
    g.font = '150px "Lilita One", Impact, sans-serif'; g.lineJoin = 'round';
    g.strokeStyle = '#13213d'; g.lineWidth = 16; g.strokeText('JET FIELD', 512, 84);
    g.fillStyle = '#ffffff'; g.fillText('JET FIELD', 512, 84);
    g.fillStyle = '#ff5a2c'; g.fillText('JET', 512 - 205, 84);
  }
  ['1', '2', '3', '4'].forEach((t, i) => { // door numbers in a ring
    const cx = i * 200 + 100, cy = 300;
    g.fillStyle = '#f4f1ea'; g.beginPath(); g.arc(cx, cy, 92, 0, 7); g.fill();
    g.strokeStyle = '#13213d'; g.lineWidth = 10; g.beginPath(); g.arc(cx, cy, 84, 0, 7); g.stroke();
    g.fillStyle = '#13213d'; g.font = '800 130px Barlow, Arial, sans-serif'; g.fillText(t, cx, cy + 6);
  });
  g.fillStyle = '#c8202a'; g.fillRect(0, 400, 640, 120); // the fire station's name board
  g.fillStyle = '#fff'; g.font = '800 76px Barlow, Arial, sans-serif'; g.fillText('FIRE  RESCUE', 320, 462);
  g.fillStyle = '#13213d'; g.fillRect(640, 400, 384, 120); // the tower's name plate
  g.fillStyle = '#fff'; g.font = '800 60px Barlow, Arial, sans-serif'; g.fillText('TOWER', 832, 462);
  g.font = '800 84px Barlow, Arial, sans-serif'; g.fillStyle = '#ffffff'; // the terminal's gate lettering
  g.fillText('DEPARTURES  ·  ARRIVALS', 512, 578);
});

// the terminal's glass wall: 4 bays of 8 panes (12 m each) over two 5 m storeys, sky reflected in the panes and the
// rooms behind them; the second texture has the lit rooms alone, for the windows after dark
export function curtainWall() {
  const W = 1024, H = 256, PW = 32, SH = 128, r = rng(79), lay = [];
  for (let i = 0; i < 64; i++) { const v = r(); lay.push(v < 0.42 ? 2 : v < 0.7 ? 1 : 0); }
  lay[0] = 2; // the control tower's cab uses this pane
  const tone = lay.map(() => (r() < 0.78 ? 0 : 1));
  const draw = glow => (g) => {
    g.fillStyle = glow ? '#000' : '#4a5d70'; g.fillRect(0, 0, W, H);
    for (let row = 0; row < 2; row++) for (let i = 0; i < 32; i++) {
      const k = row * 32 + i, s = lay[k], x = i * PW, y = row * SH;
      if (!glow) {
        const grd = g.createLinearGradient(0, y, 0, y + SH); grd.addColorStop(0, '#a8bfd4'); grd.addColorStop(0.55, '#5f7891'); grd.addColorStop(1, '#394a5c');
        g.fillStyle = grd; g.fillRect(x, y, PW, SH);
        if (s) { g.fillStyle = s === 2 ? 'rgba(255,224,170,.22)' : 'rgba(255,236,205,.09)'; g.fillRect(x + 2, y + 8, PW - 4, SH - 32); }
        g.fillStyle = 'rgba(255,255,255,.11)'; g.beginPath(); g.moveTo(x + 6, y + 4); g.lineTo(x + 18, y + 4); g.lineTo(x + 8, y + 64); g.lineTo(x + 2, y + 64); g.fill();
      } else if (s) {
        g.fillStyle = s === 2 ? (tone[k] ? '#d9e6ff' : '#ffd79c') : '#4a3c2c'; g.fillRect(x + 2, y + 4, PW - 4, SH - 26);
        if (s === 2) { g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x + 2, y + 5, PW - 4, 5); } // the ceiling lights
      }
    }
    g.fillStyle = glow ? '#000' : '#2b3138'; for (let row = 0; row < 2; row++) g.fillRect(0, row * SH + SH - 22, W, 22); // floor slabs
    g.fillStyle = glow ? '#000' : '#d3d8de';
    for (let i = 0; i <= 32; i++) g.fillRect(i * PW - 2, 0, 4, H);
    for (let row = 0; row < 2; row++) { g.fillRect(0, row * SH, W, 3); g.fillRect(0, row * SH + SH - 23, W, 2); }
  };
  return { map: make(W, H, draw(false)), glow: make(W, H, draw(true)) };
}
