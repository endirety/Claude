// Ramp Wreck: drive off a ramp, crash, earn cash, upgrade.
// Physics: planck.js (Box2D). Units are metres, y points up.
(() => {
'use strict';
const pl = window.planck;
const $ = id => document.getElementById(id);
if (!pl) { $('load').textContent = 'The physics engine did not load. Check your connection and reload.'; return; }

const V = (x, y) => new pl.Vec2(x, y);
const STEP = 1 / 60, TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const money = n => '$' + Math.round(n).toLocaleString('en-US');
const mulberry = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16), t = f < 0 ? 0 : 255, p = Math.abs(f); const c = [n >> 16, n >> 8 & 255, n & 255].map(v => Math.round(v + (t - v) * p)); return `rgb(${c})`; };

// ---------- game data ----------
const rampH = l => 3 + l * 2.2;
const rampA = l => (24 + l * 1.3) * Math.PI / 180;
const nitroTime = l => 1.2 + l * 0.45;
const UPS = [
  { id: 'engine', name: 'Engine', max: 10, base: 60, k: 1.55, info: l => l ? `Top speed +${l * 12}%` : 'Stock engine' },
  { id: 'nitro', name: 'Nitro', max: 10, base: 80, k: 1.55, info: l => `${nitroTime(l).toFixed(1)} s of boost` },
  { id: 'ramp', name: 'Ramp', max: 10, base: 100, k: 1.62, info: l => `${Math.round(rampH(l))} m tall, ${Math.round(rampA(l) * 180 / Math.PI)}° lip` },
  { id: 'wings', name: 'Wings', max: 8, base: 150, k: 1.7, info: l => l ? `${(l * 3.75).toFixed(1).replace('.0', '')}% lift in the air` : 'Bolt on wings to glide' },
  { id: 'sponsor', name: 'Sponsors', max: 10, base: 120, k: 1.7, info: l => `Cash ×${(1 + l * 0.15).toFixed(2)}` },
];
const upCost = (u, l) => Math.round(u.base * u.k ** l / 5) * 5;

// cab: [rear x, front x, height, rear slant, front slant]
const CARS = [
  { id: 'hatch', name: 'Rust Bucket', price: 0, mult: 1, speed: 22, acc: 6, dens: 2, frag: 1.1,
    L: 3.7, H: 0.72, r: 0.33, wx: [-1.2, 1.17], wy: -0.3, cab: [-1.72, 0.5, 0.66, 0.22, 0.55], nose: 0.18, tail: 0.06, pil: [-0.82],
    col: '#e0573b', col2: '#f4ead8', bump: '#3a3d44', rim: '#c8ccd2' },
  { id: 'pickup', name: 'Hauler', price: 600, mult: 1.25, speed: 25, acc: 6.5, dens: 2.2, frag: 0.9,
    L: 4.9, H: 0.82, r: 0.42, wx: [-1.6, 1.5], wy: -0.32, cab: [-0.55, 0.95, 0.74, 0.06, 0.32], nose: 0.12, tail: 0.02, pil: [], bed: true,
    col: '#2f6fd6', col2: '#e9eef7', bump: '#c9ced6', rim: '#e6e8ec' },
  { id: 'muscle', name: 'Thunder V8', price: 2500, mult: 1.5, speed: 32, acc: 8, dens: 2.1, frag: 1,
    L: 4.7, H: 0.66, r: 0.37, wx: [-1.5, 1.55], wy: -0.28, cab: [-1.35, 0.35, 0.56, 0.55, 0.5], nose: 0.12, tail: 0.08, pil: [-0.82], stripe: true,
    col: '#f2bf12', col2: '#18171c', bump: '#d5d9de', rim: '#2a2a30' },
  { id: 'van', name: 'Party Van', price: 7000, mult: 2, speed: 27, acc: 6.5, dens: 1.9, frag: 1.2,
    L: 4.8, H: 1.05, r: 0.38, wx: [-1.6, 1.6], wy: -0.48, cab: [-2.35, 1.3, 0.8, 0.04, 0.55], nose: 0.3, tail: 0.03, pil: [-1.15, 0.15], two: true,
    col: '#47a7d8', col2: '#fbfbf8', bump: '#3a3d44', rim: '#d4d7dc' },
  { id: 'monster', name: 'Mega Mauler', price: 18000, mult: 2.5, speed: 31, acc: 8.5, dens: 2, frag: 0.8, hz: 2.4,
    L: 4.0, H: 0.85, r: 0.95, wx: [-1.45, 1.45], wy: -1.05, cab: [-0.6, 0.85, 0.7, 0.05, 0.3], nose: 0.15, tail: 0.05, pil: [], bed: true,
    col: '#16a59f', col2: '#f7d23a', bump: '#26262b', rim: '#f7d23a' },
  { id: 'comet', name: 'Comet GT', price: 45000, mult: 3.2, speed: 42, acc: 10, dens: 2, frag: 1, nb: 1.4,
    L: 4.4, H: 0.55, r: 0.36, wx: [-1.45, 1.45], wy: -0.22, cab: [-1.25, 0.85, 0.46, 0.85, 0.8], nose: 0.25, tail: 0.05, pil: [-0.55], spoiler: true,
    col: '#e3261f', col2: '#ffffff', bump: '#1f1f24', rim: '#d9dce1' },
];
const carById = id => CARS.find(c => c.id === id) || CARS[0];

const PT = {
  crate: { w: 0.9, h: 0.9, d: 0.5, val: 8, thr: 3.2 },
  barrel: { w: 0.62, h: 0.9, d: 0.7, val: 12, thr: 3.5 },
  boom: { w: 0.62, h: 0.9, d: 0.7, val: 40, thr: 2.2 },
  tire: { w: 0.95, h: 0.32, d: 0.6, val: 5, thr: 2.6 },
  cone: { w: 0.42, h: 0.62, d: 0.3, val: 3, thr: 2 },
};
// damage % at which each part comes off
const ORDER = [['bf', 10], ['hood', 20], ['br', 30], ['door', 42], ['w1', 54], ['roof', 64], ['w0', 78]];
const PART_NAME = { hood: 'Hood off!', door: 'Door off!', roof: 'Roof off!' };

// ---------- save ----------
const KEY = 'ramp-wreck-save-v1';
const fresh = () => ({ cash: 0, car: 'hatch', owned: ['hatch'], up: { engine: 0, nitro: 0, ramp: 0, wings: 0, sponsor: 0 }, best: 0, runs: 0, muted: false, hint: 2 });
let S = fresh();
function loadSave(data) {
  let d = data && data.up ? data : null;
  if (!d) { try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { d = null; } }
  const f = fresh();
  if (d && typeof d === 'object') {
    f.cash = Math.max(0, +d.cash || 0); f.best = +d.best || 0; f.runs = +d.runs || 0; f.muted = !!d.muted;
    f.hint = typeof d.hint === 'number' ? d.hint : 2;
    if (Array.isArray(d.owned)) f.owned = [...new Set(['hatch', ...d.owned.filter(id => CARS.some(c => c.id === id))])];
    if (f.owned.includes(d.car)) f.car = d.car;
    for (const u of UPS) f.up[u.id] = clamp(Math.floor(+(d.up && d.up[u.id]) || 0), 0, u.max);
  }
  S = f;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } }

// ---------- palettes ----------
const PAL = {
  day: { sky: ['#3a8fd6', '#8fcbee', '#ffe0b3'], sun: '#fff4c9', far: ['#cfc2de', '#b8a7cf'], mesa: ['#d98d55', '#b16a3d', '#c97c47'], hill: '#e2a467',
    dune: ['#ebb771', '#d89d58'], cactus: '#5b8748', sand: '#efc27c', dirt: '#d39858', deep: '#b97b45', edge: '#f8d9a0', road: '#41434b', roadTop: '#6a6d76',
    deck: '#e0412f', wood: '#8a5a2e', woodD: '#6a4222', cloud: 'rgba(255,255,255,.92)', sign: '#fffdf6', glass: 'rgba(160,214,240,.62)', night: false },
  night: { sky: ['#08112c', '#1a2a58', '#43507e'], sun: '#f2edd9', far: ['#2a3762', '#222d55'], mesa: ['#3d3762', '#2b2648', '#36315a'], hill: '#3f3a5c',
    dune: ['#4c4060', '#3e344f'], cactus: '#1f2c25', sand: '#7d625d', dirt: '#614a49', deep: '#4a383e', edge: '#977a70', road: '#2b2c33', roadTop: '#44464f',
    deck: '#b9362b', wood: '#5d4030', woodD: '#46301f', cloud: 'rgba(200,210,240,.16)', sign: '#d9d6ce', glass: 'rgba(120,160,200,.55)', night: true },
};
const mq = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : mq.matches; };
let P = isDark() ? PAL.night : PAL.day;
function themeChanged() { const np = isDark() ? PAL.night : PAL.day; if (np !== P) { P = np; makeBg(); drawPreviews(); } }
new MutationObserver(themeChanged).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
if (mq.addEventListener) mq.addEventListener('change', themeChanged);
const STARS = Array.from({ length: 70 }, () => [Math.random(), Math.random() * 0.6, Math.random() * 1.4 + 0.4]);
const CLOUDS = Array.from({ length: 6 }, (_, i) => [i / 6 + Math.random() * 0.1, 0.08 + Math.random() * 0.22, 0.7 + Math.random() * 0.8]);

// ---------- canvas ----------
const cv = $('cv'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1, BG = null;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = cv.clientWidth; H = cv.clientHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  makeBg();
}
const resizeObs = new ResizeObserver(resize);
resizeObs.observe(cv);

// background tiles, drawn once per size/theme and scrolled with parallax
function makeBg() {
  if (!W || !H) return;
  const TW = 1400;
  const mk = (h, fn) => { const c = document.createElement('canvas'); c.width = Math.round(TW * DPR); c.height = Math.round(h * DPR); const g = c.getContext('2d'); g.scale(DPR, DPR); fn(g, TW, h); return c; };
  const fh = Math.max(150, H * 0.36), mh = Math.max(110, H * 0.26), nh = Math.max(60, H * 0.13);
  const far = mk(fh, (g, w, h) => {
    const ridge = (amp, col, ph) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 7) g.lineTo(x, h - amp * (0.55 * Math.abs(Math.sin(Math.PI * 3 * x / w + ph)) + 0.3 * Math.abs(Math.sin(Math.PI * 7 * x / w + ph * 2)) + 0.15 * Math.abs(Math.sin(Math.PI * 17 * x / w + ph * 3))));
      g.lineTo(w, h); g.closePath(); g.fill();
    };
    ridge(h * 0.9, P.far[0], 0.4); ridge(h * 0.62, P.far[1], 1.3);
  });
  const mid = mk(mh, (g, w, h) => {
    const r = mulberry(7);
    const mesa = (x, b, tw, bw, m) => {
      const top = b - m, pts = [[x - bw / 2, b], [x - tw / 2, top], [x + tw / 2, top], [x + bw / 2, b]];
      g.save(); g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
      g.fillStyle = P.mesa[0]; g.fill(); g.clip();
      g.fillStyle = P.mesa[2]; g.fillRect(x - bw, top + m * 0.32, bw * 2, m * 0.07); g.fillRect(x - bw, top + m * 0.6, bw * 2, m * 0.05);
      g.fillStyle = P.mesa[1]; g.beginPath(); g.moveTo(x - bw / 2, b); g.lineTo(x - tw / 2, top); g.lineTo(x - tw / 2 + tw * 0.2, top); g.lineTo(x - bw / 2 + bw * 0.26, b); g.closePath(); g.fill();
      g.restore();
    };
    for (let i = 0; i < 4; i++) {
      const cx = (i + 0.2 + r() * 0.6) * w / 4, tw = 60 + r() * 150, bw = tw + 70 + r() * 60, m = h * (0.4 + r() * 0.45);
      for (const o of [-w, 0, w]) mesa(cx + o, h * 0.86, tw, bw, m);
    }
    g.fillStyle = P.hill; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 10) g.lineTo(x, h * 0.8 - h * 0.07 * Math.sin(TAU * 2 * x / w) - h * 0.04 * Math.sin(TAU * 5 * x / w + 1));
    g.lineTo(w, h); g.closePath(); g.fill();
  });
  const near = mk(nh, (g, w, h) => {
    const dune = (base, ph, col) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) g.lineTo(x, base + h * 0.12 * Math.sin(TAU * 3 * x / w + ph) + h * 0.08 * Math.sin(TAU * 7 * x / w + ph * 1.7));
      g.lineTo(w, h); g.closePath(); g.fill();
    };
    dune(h * 0.35, 0.7, P.dune[1]);
    const r = mulberry(11);
    g.strokeStyle = P.cactus; g.lineCap = 'round'; g.lineJoin = 'round';
    for (let i = 0; i < 6; i++) {
      const x = (i + r()) * w / 6, s = h * (0.45 + r() * 0.4), b = h * 0.62;
      g.lineWidth = s * 0.15; g.beginPath();
      g.moveTo(x, b); g.lineTo(x, b - s);
      g.moveTo(x, b - s * 0.42); g.lineTo(x - s * 0.26, b - s * 0.42); g.lineTo(x - s * 0.26, b - s * 0.72);
      g.moveTo(x, b - s * 0.55); g.lineTo(x + s * 0.24, b - s * 0.55); g.lineTo(x + s * 0.24, b - s * 0.8);
      g.stroke();
    }
    dune(h * 0.55, 2.1, P.dune[0]);
  });
  BG = { far, mid, near, TW, fh, mh, nh };
}

// ---------- car geometry & drawing ----------
function geo(s) {
  const hx = s.L / 2, hy = s.H / 2, [x0, x1, h, rs, fs] = s.cab, n = s.nose, t = s.tail;
  const shell = [[-hx, -hy + 0.12], [-hx + 0.12, -hy], [hx - 0.12, -hy], [hx, -hy + 0.12], [hx, hy - n], [hx - 0.35, hy], [-hx + 0.25, hy], [-hx, hy - t]];
  const cab = [[x0, hy], [x1, hy], [x1 - fs, hy + h], [x0 + rs, hy + h]];
  const dx0 = Math.max(x0 + 0.15, s.wx[0] + s.r + 0.08), dx1 = Math.min(x1 - 0.05, s.wx[1] - s.r - 0.08);
  const door = [[dx0, -hy + 0.1], [dx1, -hy + 0.1], [dx1, hy - 0.03], [dx0, hy - 0.03]];
  const hood = [[x1 + 0.03, hy - 0.1], [hx - 0.05, hy - n - 0.1], [hx - 0.05, hy - n + 0.02], [hx - 0.36, hy + 0.03], [x1 + 0.03, hy + 0.03]];
  const bf = [[hx - 0.1, -hy + 0.03], [hx + 0.08, -hy + 0.03], [hx + 0.08, -hy + 0.3], [hx - 0.1, -hy + 0.3]];
  const br = [[-hx - 0.08, -hy + 0.03], [-hx + 0.1, -hy + 0.03], [-hx + 0.1, -hy + 0.3], [-hx - 0.08, -hy + 0.3]];
  const wy0 = hy + 0.07, wy1 = hy + h - 0.08, k = y => (y - hy) / h;
  const xl = y => x0 + rs * k(y) + 0.09, xr = y => x1 - fs * k(y) - 0.09;
  const cuts = [-99, ...s.pil, 99], win = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i] + (i ? 0.05 : 0), b = cuts[i + 1] - (i < cuts.length - 2 ? 0.05 : 0);
    const bl = Math.max(xl(wy0), a), bR = Math.min(xr(wy0), b);
    let tl = Math.max(xl(wy1), a), tr = Math.min(xr(wy1), b);
    if (tr < tl) { const m = (tl + tr) / 2; tl = tr = m; }
    if (bR - bl > 0.1) win.push([[bl, wy0], [bR, wy0], [tr, wy1], [tl, wy1]]);
  }
  const head = [[hx - 0.01, hy - n - 0.05], [hx - 0.2, hy - n - 0.05], [hx - 0.2, hy - n - 0.17], [hx - 0.01, hy - n - 0.17]];
  const tailL = [[-hx + 0.01, hy - t - 0.05], [-hx + 0.13, hy - t - 0.05], [-hx + 0.13, hy - t - 0.22], [-hx + 0.01, hy - t - 0.22]];
  const dX = x1 - fs - 0.32;
  return { hx, hy, h, x0, x1, rs, fs, shell, cab, door, hood, bf, br, win, head, tailL, dX, dx1, colL: shade(s.col, 0.14) };
}
const G = s => s.g || (s.g = geo(s));
const DARK = 'rgba(22,18,26,.9)';
function poly(g, pts) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); }
function circ(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, TAU); }
function dummyHead(g, x, y, r) {
  g.fillStyle = '#f3c623'; circ(g, x, y, r); g.fill(); g.stroke();
  g.fillStyle = '#1d1a16';
  for (const a of [0, Math.PI]) { g.beginPath(); g.moveTo(x, y); g.arc(x, y, r * 0.6, a, a + Math.PI / 2); g.closePath(); g.fill(); }
}
function seatedDummy(g, q) {
  const x = q.dX, y = q.hy, h = q.h;
  g.lineWidth = 0.03; g.strokeStyle = DARK; g.fillStyle = '#e7b81c';
  g.fillRect(x - 0.3, y - 0.25, 0.28, h * 0.45 + 0.25); g.strokeRect(x - 0.3, y - 0.25, 0.28, h * 0.45 + 0.25);
  g.lineWidth = 0.08; g.strokeStyle = '#e7b81c'; g.beginPath(); g.moveTo(x - 0.16, y + h * 0.32); g.lineTo(x + 0.22, y + h * 0.18); g.stroke();
  g.lineWidth = 0.03; g.strokeStyle = DARK; dummyHead(g, x - 0.16, y + h * 0.62, Math.min(0.15, h * 0.24));
}
function drawRoof(g, c, inside) {
  const q = c.g;
  poly(g, q.cab); g.fillStyle = c.spec.two ? c.spec.col2 : c.spec.col; g.fill();
  if (inside && c.dummyIn) seatedDummy(g, q);
  g.fillStyle = P.glass; for (const w of q.win) { poly(g, w); g.fill(); }
  g.lineWidth = 0.035; g.strokeStyle = DARK; poly(g, q.cab); g.stroke();
  if (c.dmg > 18 && q.win.length) {
    const w = q.win[q.win.length - 1], cx = (w[0][0] + w[2][0]) / 2, cy = (w[0][1] + w[2][1]) / 2;
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 0.02; g.beginPath();
    for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3, l = 0.12 + (i % 3) * 0.06; g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l); }
    g.stroke();
  }
}
function drawWings(g, c) {
  const q = c.g, lv = c.wings, roof = !c.gone.has('roof');
  const x = roof ? (q.x0 + q.rs + q.x1 - q.fs) / 2 : q.x0 + 0.4, y = roof ? q.hy + q.h : q.hy;
  const ch = 0.55 + lv * 0.07;
  for (let i = 0; i < (lv >= 5 ? 2 : 1); i++) {
    const yy = y + 0.17 + i * 0.24;
    g.strokeStyle = DARK; g.lineWidth = 0.04; g.beginPath(); g.moveTo(x - ch * 0.25, y); g.lineTo(x - ch * 0.25, yy); g.moveTo(x + ch * 0.25, y); g.lineTo(x + ch * 0.25, yy); g.stroke();
    poly(g, [[x - ch / 2, yy], [x + ch / 2, yy + 0.02], [x + ch / 2, yy + 0.06], [x - ch / 2 + 0.1, yy + 0.11], [x - ch / 2, yy + 0.07]]);
    g.fillStyle = c.spec.col2; g.fill(); g.lineWidth = 0.025; g.stroke();
  }
}
function drawPartLocal(g, id, c) {
  const q = c.g, s = c.spec;
  g.lineWidth = 0.03; g.strokeStyle = DARK;
  if (id === 'roof') { drawRoof(g, c, false); return; }
  if (id === 'bf' || id === 'br') { poly(g, q[id]); g.fillStyle = s.bump; g.fill(); g.stroke(); return; }
  if (id === 'hood') { poly(g, q.hood); g.fillStyle = q.colL; g.fill(); g.stroke(); return; }
  if (id === 'door') {
    poly(g, q.door); g.fillStyle = s.col; g.fill(); g.stroke();
    g.fillStyle = DARK; g.fillRect(q.dx1 - 0.32, q.hy - 0.22, 0.18, 0.05);
  }
}
function drawCarBody(g, c) {
  const q = c.g, s = c.spec, gone = c.gone;
  g.lineJoin = 'round'; g.lineCap = 'round';
  if (c.wings > 0) drawWings(g, c);
  if (!gone.has('roof')) drawRoof(g, c, true);
  else {
    g.fillStyle = '#2a2730'; g.fillRect(q.dX - 0.42, q.hy - 0.05, 0.12, q.h * 0.55);
    if (c.dummyIn) seatedDummy(g, q);
  }
  // body shell with a shadow plane and a light edge
  poly(g, q.shell); g.fillStyle = s.col; g.fill();
  g.save(); g.clip();
  if (s.two) { g.fillStyle = s.col2; g.fillRect(-q.hx - 1, 0.06, s.L + 2, q.hy + 1); }
  if (s.stripe) { g.fillStyle = s.col2; g.fillRect(-q.hx - 1, -0.04, s.L + 2, 0.13); }
  g.fillStyle = 'rgba(0,0,0,.17)'; g.fillRect(-q.hx - 1, -q.hy - 1, s.L + 2, q.hy * 0.7 + 1);
  if (gone.has('hood')) { poly(g, q.hood); g.fillStyle = '#26232b'; g.fill(); g.fillStyle = '#6d717a'; g.fillRect(q.x1 + 0.2, q.hy - 0.3, Math.min(0.7, q.hx - q.x1 - 0.5), 0.26); }
  if (gone.has('door')) { poly(g, q.door); g.fillStyle = '#2b2730'; g.fill(); }
  g.fillStyle = '#17161b'; for (let i = 0; i < 2; i++) { circ(g, s.wx[i], s.wy, s.r + 0.07); g.fill(); }
  if (c.dmg > 0) { g.fillStyle = `rgba(35,22,14,${(c.dmg / 100 * 0.45).toFixed(3)})`; g.fillRect(-q.hx - 1, -q.hy - 1, s.L + 2, s.H + 2); }
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 0.035; g.beginPath(); g.moveTo(-q.hx + 0.3, q.hy - 0.04); g.lineTo(q.hx - 0.4, q.hy - 0.04); g.stroke();
  g.strokeStyle = DARK; g.lineWidth = 0.035; poly(g, q.shell); g.stroke();
  if (s.bed) { g.lineWidth = 0.03; g.beginPath(); g.moveTo(-q.hx + 0.15, q.hy - 0.13); g.lineTo(q.x0 - 0.05, q.hy - 0.13); g.stroke(); }
  if (s.spoiler) {
    g.beginPath(); g.moveTo(-q.hx + 0.4, q.hy); g.lineTo(-q.hx + 0.4, q.hy + 0.24); g.stroke();
    poly(g, [[-q.hx + 0.02, q.hy + 0.24], [-q.hx + 0.78, q.hy + 0.28], [-q.hx + 0.78, q.hy + 0.34], [-q.hx + 0.02, q.hy + 0.33]]); g.fillStyle = '#1f1f24'; g.fill();
  }
  if (!gone.has('door')) drawPartLocal(g, 'door', c);
  if (!gone.has('hood')) drawPartLocal(g, 'hood', c);
  if (!gone.has('bf')) drawPartLocal(g, 'bf', c);
  if (!gone.has('br')) drawPartLocal(g, 'br', c);
  poly(g, q.head); g.fillStyle = '#fff4c2'; g.fill();
  poly(g, q.tailL); g.fillStyle = '#ff3b3b'; g.fill();
}
function drawWheel(g, x, y, a, r, rim) {
  g.save(); g.translate(x, y); g.rotate(a);
  g.fillStyle = '#1d1c21'; circ(g, 0, 0, r); g.fill();
  if (r > 0.6) { for (let i = 0; i < 14; i++) { g.rotate(TAU / 14); g.fillRect(r - 0.05, -0.08, 0.1, 0.16); } }
  g.fillStyle = '#34333b'; circ(g, 0, 0, r * 0.84); g.fill();
  g.fillStyle = rim; circ(g, 0, 0, r * 0.56); g.fill();
  g.strokeStyle = '#7d828b'; g.lineWidth = r * 0.1; g.beginPath();
  for (let i = 0; i < 5; i++) { const b = i * TAU / 5; g.moveTo(0, 0); g.lineTo(Math.cos(b) * r * 0.5, Math.sin(b) * r * 0.5); }
  g.stroke();
  g.fillStyle = '#4b4e55'; circ(g, 0, 0, r * 0.17); g.fill();
  g.restore();
}
function drawPreviews() {
  for (const s of CARS) {
    const el = $('pv-' + s.id); if (!el) continue;
    const w = el.clientWidth || 190, h = el.clientHeight || 86;
    el.width = Math.round(w * DPR); el.height = Math.round(h * DPR);
    const g = el.getContext('2d'), q = G(s);
    const gl = s.wy - s.r, top = q.hy + q.h, wide = s.L + (s.r > 0.6 ? 1.3 : 0.4);
    const sc = Math.min(w * 0.86 / wide, h * 0.78 / (top - gl));
    g.setTransform(sc * DPR, 0, 0, -sc * DPR, w / 2 * DPR, (h * 0.9 + gl * sc) * DPR);
    g.fillStyle = 'rgba(0,0,0,.12)'; g.beginPath(); g.ellipse(0, gl, s.L * 0.55, 0.12, 0, 0, TAU); g.fill();
    drawCarBody(g, { spec: s, g: q, gone: new Set(), dmg: 0, dummyIn: true, wings: 0 });
    for (let i = 0; i < 2; i++) drawWheel(g, s.wx[i], s.wy, 0, s.r, s.rim);
  }
}

// ---------- world ----------
let world = null, R = null, surf = [], gpts = [], props = [], debris = [], planks = [], dummy = null, car = null;
let fx = [], pops = [], hit = null, smashQ = [], shake = 0, run = null, state = 'load';
const input = { l: false, r: false, n: false };
const carVTop = s => s.speed * (1 + 0.12 * S.up.engine);
const carAcc = s => s.acc * (1 + 0.07 * S.up.engine);

function tY(x) {
  const a = surf; if (!a.length || x <= a[0][0]) return 0;
  let lo = 0, hi = a.length - 1;
  if (x >= a[hi][0]) return a[hi][1];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m][0] <= x) lo = m; else hi = m; }
  const p = a[lo], q = a[hi], t = (x - p[0]) / ((q[0] - p[0]) || 1);
  return p[1] + (q[1] - p[1]) * t;
}
const firstIdx = (a, x) => { let lo = 0, hi = a.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m][0] <= x) lo = m; else hi = m; } return lo; };

function buildWorld() {
  world = new pl.World({ gravity: V(0, -10) });
  const spec = carById(S.car), vTop = carVTop(spec), acc = carAcc(spec);
  const RS = clamp(vTop * vTop / (2 * acc) * 1.1 + 30, 70, 320);
  const rh = rampH(S.up.ramp), ra = rampA(S.up.ramp), Rr = rh / (1 - Math.cos(ra)), lipX = RS + Rr * Math.sin(ra);
  const arc = [];
  for (let i = 0; i <= 30; i++) { const f = ra * i / 30; arc.push([RS + Rr * Math.sin(f), Rr * (1 - Math.cos(f)), f]); }
  R = { RS, rh, ra, Rr, lipX, arc };
  // landing zone: mounds and prop clusters
  const r = mulberry(1234 + S.runs * 7), feats = [];
  let x = lipX + 24;
  while (x < lipX + 1900) {
    const d = x - lipX;
    if (r() < 0.42) { const w = 4 + r() * 6, a = 0.3 + r() * Math.min(1.4, 0.4 + d / 500); feats.push({ m: 1, x, w, a }); x += w; }
    else { const pool = d < 60 ? ['cones', 'crates', 'tires'] : d < 200 ? ['crates', 'tires', 'barrels', 'cones', 'boom'] : ['crates', 'barrels', 'boom', 'wall', 'tires']; feats.push({ m: 0, x, t: pool[Math.floor(r() * pool.length)] }); x += 6; }
    x += 12 + r() * 18 + d * 0.035;
  }
  const land = [[lipX, 0]];
  for (const f of feats) if (f.m) { land.push([f.x, 0]); for (let i = 1; i < 10; i++) { const u = i / 10; land.push([f.x + f.w * u, f.a * (1 - Math.cos(TAU * u)) / 2]); } land.push([f.x + f.w, 0]); }
  const END = lipX + 2000; land.push([END, 0], [END + 8, 14]);
  gpts = [[-90, 0], [RS, 0], ...land];
  surf = [[-90, 0], ...arc.map(p => [p[0], p[1]]), ...land];
  const ground = world.createBody();
  ground.createFixture(new pl.Chain([[-90, 16], ...surf].map(p => V(p[0], p[1])), false), { friction: 0.9 });
  ground.setUserData({ k: 'ground' });
  props = []; debris = []; planks = []; dummy = null; fx = []; pops = []; hit = null; smashQ = [];
  for (const f of feats) if (!f.m) addCluster(f.t, f.x, r);
  world.on('post-solve', onSolve);
  car = makeCar(spec);
}

function addProp(t, x, y) {
  const T = PT[t];
  const b = world.createBody({ type: 'dynamic', position: V(x, y + T.h / 2 + 0.005), awake: false });
  b.createFixture(new pl.Box(T.w / 2, T.h / 2), { density: T.d, friction: 0.7, restitution: 0.1 });
  b.setUserData({ k: 'prop', t, smashed: false });
  props.push(b);
}
function addCluster(t, x, r) {
  if (t === 'crates') { const n = 2 + Math.floor(r() * 3); for (let row = 0; row < n; row++) for (let i = 0; i < n - row; i++) addProp('crate', x + (i + row * 0.5) * 0.93, row * 0.91); }
  else if (t === 'wall') { for (let row = 0; row < 5; row++) for (let i = 0; i < 3; i++) addProp('crate', x + i * 0.93, row * 0.91); }
  else if (t === 'barrels') { const n = 3 + Math.floor(r() * 3); for (let i = 0; i < n; i++) addProp('barrel', x + i * 0.66, 0); if (n > 3) addProp('barrel', x + 0.33, 0.91); }
  else if (t === 'boom') { addProp('crate', x, 0); addProp('boom', x + 1.0, 0); addProp('crate', x + 2.0, 0); if (r() < 0.5) addProp('boom', x + 1.0, 0.91); }
  else if (t === 'tires') { const k = 2 + Math.floor(r() * 2); for (let s = 0; s < k; s++) for (let j = 0; j < 4; j++) addProp('tire', x + s * 1.1, j * 0.33); }
  else if (t === 'cones') { for (let i = 0; i < 5; i++) addProp('cone', x + i * 1.4, 0); }
}

function makeCar(spec) {
  const q = G(spec), y0 = -spec.wy + spec.r + 0.03;
  const ch = world.createBody({ type: 'dynamic', position: V(0, y0), angularDamping: 0.05 });
  const fo = { density: spec.dens, friction: 0.55, restitution: 0.12, filterGroupIndex: -1 };
  ch.createFixture(new pl.Polygon(q.shell.map(p => V(p[0], p[1]))), fo);
  const cabFix = ch.createFixture(new pl.Polygon(q.cab.map(p => V(p[0], p[1]))), { ...fo, density: spec.dens * 0.4 });
  ch.setUserData({ k: 'car' });
  const wheels = [], joints = [];
  for (let i = 0; i < 2; i++) {
    const w = world.createBody({ type: 'dynamic', position: V(spec.wx[i], y0 + spec.wy), angularDamping: 0.2 });
    w.createFixture(new pl.Circle(spec.r), { density: spec.dens * 0.6, friction: 1.3, restitution: 0.1, filterGroupIndex: -1 });
    w.setUserData({ k: 'wheel', i, on: true });
    joints.push(world.createJoint(new pl.WheelJoint({ enableMotor: true, motorSpeed: 0, maxMotorTorque: 0, frequencyHz: spec.hz || 4.2, dampingRatio: 0.7 }, ch, w, w.getPosition(), V(0, 1))));
    wheels.push(w);
  }
  const mass = ch.getMass() + wheels[0].getMass() + wheels[1].getMass();
  const nitro = nitroTime(S.up.nitro) * (spec.nb ? 1.25 : 1);
  return { spec, g: q, ch, cabFix, wheels, joints, mass, vTop: carVTop(spec), torque: mass * carAcc(spec) * spec.r / 2, brake: mass * 4 * spec.r / 2,
    nitro, nitroMax: nitro, wings: S.up.wings, gone: new Set(), dmg: 0, dummyIn: true,
    launched: false, cut: false, air: false, rot: 0, flipN: 0, lastA: 0, still: 0, launchT: 0, boost: false, lastCrash: 0 };
}

// ---------- contacts, damage, destruction ----------
function onSolve(c, imp) {
  const A = c.getFixtureA().getBody(), B = c.getFixtureB().getBody();
  const ua = A.getUserData(), ub = B.getUserData(); if (!ua || !ub) return;
  const ni = imp.normalImpulses, n = (ni[0] || 0) + (ni[1] || 0); if (!(n > 0)) return;
  side(A, ua, n, c); side(B, ub, n, c);
}
function side(b, u, n, c) {
  if (u.k === 'car') {
    if (!car || b !== car.ch) return;
    const dv = n / car.mass;
    if (dv > 4 && (!hit || dv > hit.dv)) { const m = c.getWorldManifold(null), p = m && m.points && m.points[0], bp = b.getPosition(); hit = { dv, x: p ? p.x : bp.x, y: p ? p.y : bp.y }; }
  } else if (u.k === 'prop' && !u.smashed && state === 'run') {
    if (n / b.getMass() > PT[u.t].thr) smashQ.push(b);
  }
}
function crash(h) {
  const c = car, dv = h.dv;
  burst('spark', h.x, h.y, Math.min(36, dv * 1.4)); burst('dust', h.x, h.y, Math.min(14, dv * 0.6));
  if (dv > 9 && !c.gone.has('roof')) burst('glass', h.x, h.y + 0.6, Math.min(18, dv));
  shake = Math.min(1, shake + dv / 32);
  if (run && run.t - c.lastCrash > 0.08) { sfx.crash(dv); c.lastCrash = run.t; }
  if (state !== 'run') return;
  c.dmg = Math.min(100, c.dmg + (dv - 4) * 2.2 * c.spec.frag);
  if (dv > 15) detachNext();
  if (dv > 22) { detachNext(); if (c.gone.has('roof')) eject(); }
  if (dv > 18) pop(h.x, h.y + 2.5, 'Huge hit!', '#ffd84a');
}
const nextThr = () => { for (const [id, t] of ORDER) if (!car.gone.has(id)) return t; return 1e9; };
function detachNext() { for (const [id] of ORDER) if (!car.gone.has(id)) { detach(id); return; } }
function detach(id) {
  const c = car; if (c.gone.has(id)) return; c.gone.add(id);
  sfx.smash();
  if (id[0] === 'w') {
    const i = +id[1], w = c.wheels[i];
    if (c.joints[i]) { world.destroyJoint(c.joints[i]); c.joints[i] = null; }
    w.getUserData().on = false;
    const v = w.getLinearVelocity(); w.setLinearVelocity(V(v.x + rnd(-2, 4), v.y + rnd(3, 7)));
    const p = w.getPosition(); pop(p.x, p.y + 1.5, 'Wheel off!', '#fff');
    return;
  }
  if (id === 'roof') { if (c.cabFix) { c.ch.destroyFixture(c.cabFix); c.cabFix = null; } }
  const pts = c.g[id === 'roof' ? 'cab' : id];
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const pos = c.ch.getWorldPoint(V(cx, cy));
  const b = world.createBody({ type: 'dynamic', position: pos, angle: c.ch.getAngle(), angularDamping: 0.1 });
  const fo = { density: 1, friction: 0.6, restitution: 0.25, filterGroupIndex: -1 };
  try { b.createFixture(new pl.Polygon(pts.map(p => V(p[0] - cx, p[1] - cy))), fo); } catch (e) { b.createFixture(new pl.Box(0.2, 0.1), fo); }
  const v = c.ch.getLinearVelocityFromWorldPoint(pos);
  b.setLinearVelocity(V(v.x + rnd(-3, 3), v.y + rnd(2, 6))); b.setAngularVelocity(rnd(-9, 9));
  b.setUserData({ k: 'part', id, cx, cy });
  debris.push(b);
  if (id === 'roof') burst('glass', pos.x, pos.y, 16);
  if (PART_NAME[id]) pop(pos.x, pos.y + 1.5, PART_NAME[id], '#fff');
}
function eject() {
  const c = car; if (!c.dummyIn) return; c.dummyIn = false; if (run) run.eject = true;
  const a = c.ch.getAngle(), v = c.ch.getLinearVelocity(), sx = c.g.dX - 0.16, sy = c.g.hy + 0.1;
  const fo = { density: 1, friction: 0.6, restitution: 0.15, filterGroupIndex: -1 };
  const vx = v.x * 0.9 + 2, vy = v.y + 7;
  const mk = (lx, ly, shape, part) => {
    const b = world.createBody({ type: 'dynamic', position: c.ch.getWorldPoint(V(sx + lx, sy + ly)), angle: a, angularDamping: 0.3 });
    b.createFixture(shape, fo); b.setLinearVelocity(V(vx, vy)); b.setUserData({ k: 'dummy', part }); return b;
  };
  const torso = mk(0, 0.27, new pl.Box(0.15, 0.27), 'torso'), head = mk(0, 0.7, new pl.Circle(0.14), 'head');
  const legA = mk(0.3, -0.02, new pl.Box(0.4, 0.075), 'leg'), legB = mk(0.3, -0.02, new pl.Box(0.4, 0.075), 'legB');
  const armA = mk(0.22, 0.4, new pl.Box(0.27, 0.055), 'arm'), armB = mk(0.22, 0.4, new pl.Box(0.27, 0.055), 'armB');
  const J = (b, ax, ay, lo, hi) => world.createJoint(new pl.RevoluteJoint({ enableLimit: true, lowerAngle: lo, upperAngle: hi }, torso, b, c.ch.getWorldPoint(V(sx + ax, sy + ay))));
  J(head, 0, 0.54, -0.5, 0.5); J(legA, -0.05, 0.02, -1.6, 0.9); J(legB, -0.05, 0.02, -1.6, 0.9); J(armA, 0, 0.45, -2.6, 2.6); J(armB, 0, 0.45, -2.6, 2.6);
  dummy = { torso, parts: [legB, armB, torso, legA, head, armA] };
  const p = torso.getPosition(); pop(p.x, p.y + 2, 'Ejected!', '#ffd84a');
}
function smash(b) {
  const u = b.getUserData(); if (!u || u.smashed) return; u.smashed = true;
  const T = PT[u.t], p = b.getPosition(), px = p.x, py = p.y;
  run.smash++; run.smashCash += T.val;
  pop(px, py + 1.2, '+' + money(T.val), '#fff');
  sfx.smash();
  if (u.t === 'crate') {
    const v = b.getLinearVelocity(), vx = v.x, vy = v.y, a = b.getAngle();
    world.destroyBody(b); props.splice(props.indexOf(b), 1);
    for (let i = 0; i < 4; i++) {
      const pb = world.createBody({ type: 'dynamic', position: V(px + rnd(-0.3, 0.3), py + rnd(-0.3, 0.3)), angle: a + i * 0.8 });
      pb.createFixture(new pl.Box(0.45, 0.06), { density: 0.5, friction: 0.6, restitution: 0.2 });
      pb.setLinearVelocity(V(vx + rnd(-3, 3), vy + rnd(1, 5))); pb.setAngularVelocity(rnd(-10, 10));
      pb.setUserData({ k: 'plank' }); planks.push(pb);
    }
    while (planks.length > 80) world.destroyBody(planks.shift());
    burst('wood', px, py, 10);
  } else if (u.t === 'boom') {
    world.destroyBody(b); props.splice(props.indexOf(b), 1); explode(px, py);
  } else burst('spark', px, py, 6);
}
function explode(x, y) {
  for (let b = world.getBodyList(); b; b = b.getNext()) {
    if (!b.isDynamic()) continue;
    const p = b.getPosition(), dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy);
    if (d > 9) continue;
    const s = (1 - d / 9) * 14 * b.getMass(), k = d > 0.01 ? 1 / d : 0;
    b.applyLinearImpulse(V(dx * k * s, (dy * k + 0.8) * s), b.getWorldCenter(), true);
  }
  if (car && state === 'run') { const p = car.ch.getPosition(), d = Math.hypot(p.x - x, p.y - y); if (d < 9) car.dmg = Math.min(100, car.dmg + 30 * (1 - d / 9)); }
  burst('fire', x, y + 0.5, 36); burst('smoke', x, y + 1, 24); burst('spark', x, y, 30);
  shake = 1; sfx.boom(); pop(x, y + 3, 'Boom!', '#ff8a2a');
}

// ---------- particles & popups ----------
const PK = { spark: [-10, 0.25, 0.55], dust: [-0.5, 0.6, 1.1], smoke: [0.6, 1.2, 2], fire: [0.6, 0.3, 0.7], glass: [-10, 0.8, 1.4], wood: [-10, 0.6, 1.2], flame: [0, 0.1, 0.22] };
function burst(t, x, y, n) {
  const k = PK[t];
  for (let i = 0; i < n; i++) {
    if (fx.length > 520) fx.shift();
    const l = rnd(k[1], k[2]);
    const p = { t, x, y, vx: rnd(-4, 4), vy: rnd(1, 6), l, m: l, s: 0.1, g: k[0] };
    if (t === 'spark') { p.vx = rnd(-8, 8); p.vy = rnd(1, 9); }
    else if (t === 'dust') { p.vx = rnd(-3, 3); p.vy = rnd(0.3, 2); p.s = rnd(0.3, 0.6); }
    else if (t === 'smoke') { p.vx = rnd(-0.6, 0.6); p.vy = rnd(0.8, 1.8); p.s = rnd(0.25, 0.45); }
    else if (t === 'fire') { p.vx = rnd(-3, 3); p.vy = rnd(1, 5); p.s = rnd(0.3, 0.7); }
    else if (t === 'glass') p.s = rnd(0.05, 0.11);
    else if (t === 'wood') p.s = rnd(0.08, 0.18);
    else if (t === 'flame') { p.vx = 0; p.vy = 0; p.s = rnd(0.18, 0.32); }
    fx.push(p);
  }
  return fx[fx.length - 1];
}
function updFx() {
  for (let i = fx.length - 1; i >= 0; i--) {
    const q = fx[i]; q.l -= STEP;
    if (q.l <= 0) { fx.splice(i, 1); continue; }
    q.vy += q.g * STEP;
    if (q.t === 'dust' || q.t === 'smoke') q.vx *= 0.97;
    q.x += q.vx * STEP; q.y += q.vy * STEP;
    if (q.g < -1) { const gy = tY(q.x); if (q.y < gy) { q.y = gy; q.vy *= -0.3; q.vx *= 0.5; } }
  }
  for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += STEP; if (pops[i].t > 1.3) pops.splice(i, 1); }
}
function pop(x, y, text, col) { const o = pops.filter(p => p.t < 0.6).length; pops.push({ x, y, text, col, t: 0, o }); if (pops.length > 10) pops.shift(); }

// ---------- simulation step ----------
function step() {
  const c = car;
  if (c) {
    const ch = c.ch, a = ch.getAngle(), v = ch.getLinearVelocity(), sp = Math.hypot(v.x, v.y), running = state === 'run';
    for (const j of c.joints) if (j) {
      if (running && !c.cut) { j.setMotorSpeed(-c.vTop / c.spec.r); j.setMaxMotorTorque(c.torque); }
      else { j.setMotorSpeed(0); j.setMaxMotorTorque(state === 'garage' ? c.torque * 3 : c.brake); }
    }
    c.boost = false;
    if (running) {
      if (input.n && c.nitro > 0) {
        c.nitro = Math.max(0, c.nitro - STEP);
        const f = c.mass * 15 * (c.spec.nb || 1) * (1 + S.up.nitro * 0.04);
        ch.applyForceToCenter(V(Math.cos(a) * f, Math.sin(a) * f), true);
        c.boost = true;
        const e = ch.getWorldPoint(V(-c.g.hx - 0.1, -c.g.hy + 0.22));
        for (let i = 0; i < 2; i++) { const p = burst('flame', e.x, e.y, 1); p.vx = v.x - Math.cos(a) * 10 + rnd(-1, 1); p.vy = v.y - Math.sin(a) * 10 + rnd(-1, 1); }
      }
      const tilt = (input.l ? 1 : 0) - (input.r ? 1 : 0);
      if (tilt) ch.setAngularVelocity(clamp(ch.getAngularVelocity() + tilt * (c.air ? 10 : 4) * STEP, -6.5, 6.5));
      if (c.air && c.launched && c.wings) ch.applyForceToCenter(V(0, c.mass * 10 * 0.0375 * c.wings * clamp(v.x / 25, 0, 1)), true);
    }
    if (sp > 95) ch.setLinearVelocity(V(v.x * 95 / sp, v.y * 95 / sp));
  }
  world.step(STEP, 8, 3);
  if (hit && car) { const h = hit; hit = null; crash(h); }
  hit = null;
  if (smashQ.length) { const q = smashQ; smashQ = []; for (const b of q) smash(b); }
  if (car && state === 'run') {
    while (car.dmg >= nextThr()) detachNext();
    if (car.dummyIn && car.gone.has('roof') && car.dmg >= 70) eject();
  }
  if (car) track();
  updFx();
}

function touching(b) { for (let e = b.getContactList(); e; e = e.next) if (e.contact.isTouching()) return true; return false; }
function track() {
  const c = car, ch = c.ch, p = ch.getPosition(), v = ch.getLinearVelocity(), sp = Math.hypot(v.x, v.y), a = ch.getAngle();
  const wd = c.wheels.some(w => w.getUserData().on && touching(w)), bd = touching(ch);
  c.air = !wd && !bd;
  if (c.dmg > 45 && Math.random() < 0.25) { const q = ch.getWorldPoint(V(c.g.hx - 0.7, c.g.hy)); burst('smoke', q.x, q.y, 1); }
  if (c.dmg > 80 && Math.random() < 0.35) { const q = ch.getWorldPoint(V(c.g.hx - 0.7, c.g.hy)); burst('fire', q.x, q.y, 1); }
  if (state !== 'run') { c.lastA = a; return; }
  run.t += STEP; run.top = Math.max(run.top, sp);
  if (!c.launched && p.x > R.lipX + 0.3) { c.launched = true; c.launchT = run.t; $('hint').hidden = true; }
  if (c.launched) {
    run.dist = Math.max(run.dist, p.x - R.lipX);
    run.maxH = Math.max(run.maxH, p.y - tY(p.x));
    if (c.air) {
      run.air += STEP; c.rot += a - c.lastA;
      const f = Math.floor(Math.abs(c.rot) / TAU);
      if (f > c.flipN) { run.flips += f - c.flipN; c.flipN = f; pop(p.x, p.y + 2.5, c.rot > 0 ? 'Backflip!' : 'Frontflip!', '#7fe0ff'); sfx.ding(); }
    } else { c.rot = 0; c.flipN = 0; if (!c.cut && p.x - R.lipX > 4) c.cut = true; }
  }
  c.lastA = a;
  const dsp = dummy ? Math.hypot(dummy.torso.getLinearVelocity().x, dummy.torso.getLinearVelocity().y) : 0;
  c.still = sp < 0.8 && dsp < 1.5 ? c.still + STEP : 0;
  if (c.launched ? (c.still > 1.3 || run.t - c.launchT > 40) : (run.t > 4 && c.still > 1.5)) endRun();
}

// ---------- camera ----------
const cam = { x: 0, y: 2, S: 30, snap: true };
function updCam(dt) {
  if (!car || !W) return;
  const p = car.ch.getPosition();
  let tS, tx, ty;
  if (state === 'garage') {
    const r = $('garage').getBoundingClientRect(), sideP = r.width < W * 0.8;
    const fw = sideP ? r.left : W, fh = sideP ? H : r.top;
    tS = Math.min(fw * 0.62 / car.spec.L, fh * 0.42 / 2.6);
    const S0 = cam.snap ? tS : cam.S;
    tx = p.x - (fw / 2 - W / 2) / S0; ty = p.y + 0.4 + (fh * 0.52 - H / 2) / S0;
  } else {
    const v = car.ch.getLinearVelocity(), sp = Math.hypot(v.x, v.y), gy = tY(p.x), alt = Math.max(0, p.y - gy);
    tS = Math.min(Math.min(W / 18, H / 14) / (1 + sp / 60), H * 0.6 / (alt + 6));
    const S0 = cam.snap ? tS : cam.S;
    tx = p.x + W * 0.1 / S0 + clamp(v.x * 0.2, -4, 8);
    ty = Math.max(gy + 0.28 * H / S0, p.y - 0.3 * H / S0);
  }
  if (cam.snap) { cam.S = tS; cam.x = tx; cam.y = ty; cam.snap = false; return; }
  cam.S += (tS - cam.S) * Math.min(1, dt * 2.5);
  cam.x += (tx - cam.x) * Math.min(1, dt * 6);
  cam.y += (ty - cam.y) * Math.min(1, dt * 4);
}

// ---------- rendering ----------
const labels = [];
function drawBg() {
  const gsy = H / 2 + cam.y * cam.S;
  const ybF = lerp(H * 0.6, gsy, 0.08), ybM = lerp(H * 0.68, gsy, 0.2), ybN = lerp(H * 0.76, gsy, 0.45);
  const sky = ctx.createLinearGradient(0, 0, 0, ybF);
  sky.addColorStop(0, P.sky[0]); sky.addColorStop(0.6, P.sky[1]); sky.addColorStop(1, P.sky[2]);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  const sx = W * 0.8, sy = H * 0.17, sr = Math.max(26, Math.min(W, H) * 0.06);
  if (P.night) { ctx.fillStyle = '#fff'; for (const s of STARS) { ctx.globalAlpha = 0.5 + 0.5 * Math.sin(s[0] * 50 + performance.now() / 900); ctx.fillRect(s[0] * W, s[1] * H, s[2], s[2]); } ctx.globalAlpha = 1; }
  const glow = ctx.createRadialGradient(sx, sy, sr * 0.5, sx, sy, sr * 3.2);
  glow.addColorStop(0, P.night ? 'rgba(242,237,217,.25)' : 'rgba(255,244,201,.7)'); glow.addColorStop(1, 'rgba(255,244,201,0)');
  ctx.fillStyle = glow; ctx.fillRect(sx - sr * 3.2, sy - sr * 3.2, sr * 6.4, sr * 6.4);
  ctx.fillStyle = P.sun; circ(ctx, sx, sy, sr); ctx.fill();
  ctx.fillStyle = P.cloud;
  const t = performance.now() / 1000;
  for (const c of CLOUDS) {
    const w = 1.4 * W + 300, x = ((c[0] * w - cam.x * 2 - t * 6) % w + w) % w - 150, y = c[1] * H, s = c[2] * Math.max(40, H * 0.07);
    ctx.beginPath(); ctx.ellipse(x, y, s * 1.4, s * 0.45, 0, 0, TAU); ctx.ellipse(x - s * 0.5, y - s * 0.25, s * 0.6, s * 0.45, 0, 0, TAU); ctx.ellipse(x + s * 0.35, y - s * 0.35, s * 0.7, s * 0.55, 0, 0, TAU); ctx.fill();
  }
  if (!BG) return;
  const layer = (img, h, f, yb, base) => {
    const w = BG.TW; let ox = -((cam.x * 22 * f) % w); if (ox > 0) ox -= w;
    for (let x = ox; x < W; x += w) ctx.drawImage(img, x, yb - h, w, h);
    ctx.fillStyle = base; ctx.fillRect(0, yb - 1, W, H - yb + 1);
  };
  layer(BG.far, BG.fh, 0.05, ybF, P.far[1]);
  layer(BG.mid, BG.mh, 0.15, ybM, P.hill);
  layer(BG.near, BG.nh, 0.35, ybN, P.dune[0]);
}

function drawWorld() {
  const x0 = cam.x - W / 2 / cam.S - 3, x1 = cam.x + W / 2 / cam.S + 3, yb = cam.y - H / 2 / cam.S - 4;
  // ground in three strata following the surface
  const path = off => {
    const i0 = firstIdx(gpts, x0); ctx.beginPath(); ctx.moveTo(gpts[i0][0], yb);
    let i = i0; for (; i < gpts.length; i++) { ctx.lineTo(gpts[i][0], gpts[i][1] - off); if (gpts[i][0] > x1) break; }
    ctx.lineTo(gpts[Math.min(i, gpts.length - 1)][0], yb); ctx.closePath();
  };
  ctx.fillStyle = P.sand; path(0); ctx.fill();
  ctx.fillStyle = P.dirt; path(0.8); ctx.fill();
  ctx.fillStyle = P.deep; path(2.6); ctx.fill();
  ctx.strokeStyle = P.edge; ctx.lineWidth = 0.1; ctx.beginPath();
  { const i0 = firstIdx(gpts, x0); for (let i = i0; i < gpts.length; i++) { const p = gpts[i]; i === i0 ? ctx.moveTo(p[0], p[1] - 0.05) : ctx.lineTo(p[0], p[1] - 0.05); if (p[0] > x1) break; } }
  ctx.stroke();
  // runway
  const rx0 = Math.max(-90, x0), rx1 = Math.min(R.RS + 2, x1);
  if (rx1 > rx0) {
    ctx.fillStyle = P.road; ctx.fillRect(rx0, -0.55, rx1 - rx0, 0.55);
    ctx.fillStyle = P.roadTop; ctx.fillRect(rx0, -0.09, rx1 - rx0, 0.09);
    ctx.fillStyle = '#f2f2f2'; for (let x = Math.ceil(rx0 / 8) * 8; x < rx1; x += 8) ctx.fillRect(x, -0.32, 3, 0.08);
    if (x0 < 4 && x1 > 3) { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = (i + j) % 2 ? '#111' : '#fff'; ctx.fillRect(3 + i * 0.28, -0.55 + j * 0.28, 0.28, 0.28); } }
  }
  drawRamp(x0, x1);
  // distance signs, ticks, best flag
  labels.length = 0;
  for (let d = 10; d <= 2000; d += 10) {
    const x = R.lipX + d; if (x < x0 - 2) continue; if (x > x1 + 2) break;
    const y = tY(x);
    if (d % 50) { ctx.fillStyle = P.woodD; ctx.fillRect(x - 0.05, y, 0.1, 0.45); continue; }
    ctx.fillStyle = P.wood; ctx.fillRect(x - 0.08, y, 0.16, 2.4);
    ctx.fillStyle = P.sign; ctx.fillRect(x - 1.1, y + 2.3, 2.2, 1.05);
    ctx.strokeStyle = P.deck; ctx.lineWidth = 0.08; ctx.strokeRect(x - 1.1, y + 2.3, 2.2, 1.05);
    labels.push([x, y + 2.82, d + ' m', '#1c1a21', 0.62]);
  }
  if (S.best > 0) {
    const x = R.lipX + S.best;
    if (x > x0 - 3 && x < x1 + 3) {
      const y = tY(x);
      ctx.fillStyle = '#ececec'; ctx.fillRect(x - 0.06, y, 0.12, 4.6);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { ctx.fillStyle = (i + j) % 2 ? '#111' : '#fff'; ctx.fillRect(x + 0.06 + i * 0.35, y + 3.6 + j * 0.33, 0.35, 0.33); }
      labels.push([x + 0.8, y + 5.1, 'Best', P.night ? '#fff' : '#1c1a21', 0.55]);
    }
  }
  // props
  for (const b of props) {
    const p = b.getPosition(); if (p.x < x0 - 2 || p.x > x1 + 2) continue;
    const u = b.getUserData(), T = PT[u.t];
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(b.getAngle());
    drawProp(u.t, T.w / 2, T.h / 2, u.smashed);
    ctx.restore();
  }
  for (const b of planks) { const p = b.getPosition(); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(b.getAngle()); ctx.fillStyle = P.wood; ctx.fillRect(-0.45, -0.06, 0.9, 0.12); ctx.restore(); }
  // car shadow
  if (car) {
    const p = car.ch.getPosition(), gy = tY(p.x), alt = p.y - gy, k = clamp(1 - alt / 18, 0, 1);
    if (k > 0) { ctx.fillStyle = `rgba(40,20,10,${(0.28 * k).toFixed(3)})`; ctx.beginPath(); ctx.ellipse(p.x, gy + 0.03, car.spec.L * 0.55 * (0.5 + k * 0.5), 0.14, 0, 0, TAU); ctx.fill(); }
  }
  for (const b of debris) {
    const p = b.getPosition(), u = b.getUserData();
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(b.getAngle()); ctx.translate(-u.cx, -u.cy);
    drawPartLocal(ctx, u.id, car); ctx.restore();
  }
  if (car) drawCar(car);
  if (dummy) drawDummy();
  drawFx();
}

function drawRamp(x0, x1) {
  const { RS, lipX, rh, arc, Rr } = R;
  if (lipX < x0 - 2 || RS > x1 + 2) return;
  const ay = x => Rr - Math.sqrt(Math.max(0, Rr * Rr - (x - RS) ** 2));
  ctx.fillStyle = P.wood;
  for (let x = RS + 1.5; x < lipX - 0.5; x += 2.4) ctx.fillRect(x - 0.12, 0, 0.24, ay(x) - 0.15);
  ctx.fillRect(lipX - 0.4, 0, 0.4, rh - 0.15);
  ctx.strokeStyle = P.woodD; ctx.lineWidth = 0.1; ctx.beginPath();
  for (let x = RS + 1.5; x + 2.4 < lipX - 0.5; x += 2.4) { ctx.moveTo(x, 0.25); ctx.lineTo(x + 2.4, ay(x + 2.4) - 0.35); ctx.moveTo(x, ay(x) * 0.5); ctx.lineTo(x + 2.4, ay(x + 2.4) * 0.5); }
  ctx.stroke();
  const deck = off => { ctx.beginPath(); arc.forEach((p, i) => { const x = p[0] + Math.sin(p[2]) * off, y = p[1] - Math.cos(p[2]) * off; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); };
  ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
  ctx.strokeStyle = P.deck; ctx.lineWidth = 0.44; deck(0.22); ctx.stroke();
  ctx.setLineDash([0.9, 0.9]); ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.16; deck(0.22); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 0.05; deck(0.03); ctx.stroke();
}

function drawProp(t, hw, hh, smashed) {
  ctx.lineWidth = 0.04; ctx.strokeStyle = DARK;
  if (t === 'crate') {
    ctx.fillStyle = '#b7793d'; ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
    ctx.strokeStyle = '#7d4d22'; ctx.lineWidth = 0.08; ctx.strokeRect(-hw + 0.04, -hh + 0.04, hw * 2 - 0.08, hh * 2 - 0.08);
    ctx.beginPath(); ctx.moveTo(-hw + 0.08, -hh + 0.08); ctx.lineTo(hw - 0.08, hh - 0.08); ctx.stroke();
  } else if (t === 'barrel' || t === 'boom') {
    ctx.fillStyle = t === 'boom' ? '#d9302a' : '#2f74c0'; ctx.fillRect(-hw, -hh, hw * 2, hh * 2); ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(-hw + 0.08, -hh, 0.1, hh * 2);
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-hw, -hh * 0.38, hw * 2, 0.05); ctx.fillRect(-hw, hh * 0.38, hw * 2, 0.05);
    if (t === 'boom') { ctx.fillStyle = '#ffd23a'; poly(ctx, [[0, 0.22], [-0.2, -0.13], [0.2, -0.13]]); ctx.fill(); ctx.fillStyle = '#1d1a16'; ctx.fillRect(-0.025, -0.06, 0.05, 0.16); }
  } else if (t === 'tire') {
    ctx.fillStyle = '#26262b'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 0.12) : ctx.rect(-hw, -hh, hw * 2, hh * 2); ctx.fill();
    ctx.strokeStyle = '#4a4a52'; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.moveTo(-hw + 0.15, 0); ctx.lineTo(hw - 0.15, 0); ctx.stroke();
  } else if (t === 'cone') {
    ctx.fillStyle = '#ff7a1a'; poly(ctx, [[-0.2, -hh + 0.06], [0.2, -hh + 0.06], [0.04, hh], [-0.04, hh]]); ctx.fill();
    ctx.fillStyle = '#fff'; poly(ctx, [[-0.13, -0.02], [0.13, -0.02], [0.1, 0.1], [-0.1, 0.1]]); ctx.fill();
    ctx.fillStyle = '#2b2b30'; ctx.fillRect(-hw, -hh, hw * 2, 0.07);
  }
  if (smashed) { ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(-hw, -hh, hw * 2, hh * 2); }
}

function drawCar(c) {
  const ch = c.ch, p = ch.getPosition(), a = ch.getAngle(), q = c.g;
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a);
  if (P.night) {
    const hx = q.hx, hy = q.head[0][1] - 0.06;
    const lg = ctx.createLinearGradient(hx, 0, hx + 10, 0); lg.addColorStop(0, 'rgba(255,240,180,.45)'); lg.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = lg; poly(ctx, [[hx, hy + 0.05], [hx + 10, hy + 1.6], [hx + 10, hy - 2.2], [hx, hy - 0.12]]); ctx.fill();
  }
  ctx.strokeStyle = '#2a2a30'; ctx.lineWidth = 0.12; ctx.beginPath();
  for (let i = 0; i < 2; i++) if (c.joints[i]) { const lp = ch.getLocalPoint(c.wheels[i].getPosition()); ctx.moveTo(lp.x, -q.hy + 0.1); ctx.lineTo(lp.x, lp.y); }
  ctx.stroke();
  drawCarBody(ctx, c);
  ctx.restore();
  for (const w of c.wheels) { const wp = w.getPosition(); drawWheel(ctx, wp.x, wp.y, w.getAngle(), c.spec.r, c.spec.rim); }
}

function drawDummy() {
  for (const b of dummy.parts) {
    const p = b.getPosition(), u = b.getUserData(), far = u.part.endsWith('B');
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(b.getAngle());
    ctx.strokeStyle = DARK; ctx.lineWidth = 0.03; ctx.fillStyle = far ? '#c99a14' : '#f3c623';
    if (u.part === 'head') dummyHead(ctx, 0, 0, 0.14);
    else {
      const hw = u.part === 'torso' ? 0.15 : u.part.startsWith('leg') ? 0.4 : 0.27, hh = u.part === 'torso' ? 0.27 : u.part.startsWith('leg') ? 0.075 : 0.055;
      ctx.fillRect(-hw, -hh, hw * 2, hh * 2); ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
      if (u.part === 'torso') dummyHead(ctx, 0, 0.06, 0.08);
    }
    ctx.restore();
  }
}

function drawFx() {
  for (const q of fx) {
    const k = q.l / q.m;
    ctx.globalAlpha = Math.max(0, Math.min(1, k));
    switch (q.t) {
      case 'spark': ctx.strokeStyle = '#ffd36b'; ctx.lineWidth = 0.06; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 0.03, q.y - q.vy * 0.03); ctx.stroke(); break;
      case 'dust': ctx.globalAlpha = k * 0.55; ctx.fillStyle = P.sand; circ(ctx, q.x, q.y, q.s * (2 - k)); ctx.fill(); break;
      case 'smoke': ctx.globalAlpha = k * 0.45; ctx.fillStyle = '#3e3b40'; circ(ctx, q.x, q.y, q.s * (2.6 - 1.6 * k)); ctx.fill(); break;
      case 'fire': ctx.fillStyle = k > 0.5 ? '#ffd45a' : '#ff6a1f'; circ(ctx, q.x, q.y, q.s * (0.4 + k * 0.6)); ctx.fill(); break;
      case 'glass': ctx.fillStyle = '#d6f1ff'; ctx.fillRect(q.x, q.y, q.s, q.s); break;
      case 'wood': ctx.fillStyle = P.wood; ctx.fillRect(q.x, q.y, q.s * 2, q.s * 0.6); break;
      case 'flame': ctx.fillStyle = k > 0.55 ? '#fff1a8' : k > 0.3 ? '#ffa531' : '#5aa9ff'; circ(ctx, q.x, q.y, q.s * (0.5 + k * 0.5)); ctx.fill(); break;
    }
  }
  ctx.globalAlpha = 1;
}

function draw() {
  if (!W || !H || !world) return;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawBg();
  const sh = shake * 7, ox = rnd(-sh, sh), oy = rnd(-sh, sh);
  ctx.setTransform(DPR * cam.S, 0, 0, -DPR * cam.S, DPR * (W / 2 - cam.x * cam.S + ox), DPR * (H / 2 + cam.y * cam.S + oy));
  drawWorld();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const sx = x => W / 2 + (x - cam.x) * cam.S + ox, sy = y => H / 2 - (y - cam.y) * cam.S + oy;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [x, y, t, col, size] of labels) { ctx.font = `${Math.round(clamp(size * cam.S, 9, 26))}px "Lilita One", system-ui, sans-serif`; ctx.fillStyle = col; ctx.fillText(t, sx(x), sy(y)); }
  ctx.lineJoin = 'round';
  for (const p of pops) {
    const k = p.t / 1.3, fs = Math.round(clamp(cam.S * 0.9, 18, 30));
    ctx.globalAlpha = 1 - k * k; ctx.font = `${fs}px "Lilita One", system-ui, sans-serif`;
    const X = sx(p.x), Y = sy(p.y) - k * 46 - p.o * (fs + 6);
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(20,16,24,.85)'; ctx.strokeText(p.text, X, Y);
    ctx.fillStyle = p.col; ctx.fillText(p.text, X, Y);
  }
  ctx.globalAlpha = 1;
  shake *= 0.9;
}

// ---------- audio (synthesised, starts on first tap) ----------
const AU = {};
function auInit() {
  if (AU.c) { if (AU.c.resume) AU.c.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try {
    const c = AU.c = new AC();
    AU.m = c.createGain(); AU.m.gain.value = S.muted ? 0 : 0.7; AU.m.connect(c.destination);
    const nb = c.createBuffer(1, c.sampleRate, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    AU.nb = nb;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 650;
    AU.eg = c.createGain(); AU.eg.gain.value = 0; f.connect(AU.eg); AU.eg.connect(AU.m);
    AU.o = c.createOscillator(); AU.o.type = 'sawtooth'; AU.o.frequency.value = 40; AU.o.connect(f); AU.o.start();
    AU.o2 = c.createOscillator(); AU.o2.type = 'square'; AU.o2.frequency.value = 20; AU.o2.connect(f); AU.o2.start();
    const ns = c.createBufferSource(); ns.buffer = nb; ns.loop = true;
    const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1700; nf.Q.value = 0.7;
    AU.ng = c.createGain(); AU.ng.gain.value = 0; ns.connect(nf); nf.connect(AU.ng); AU.ng.connect(AU.m); ns.start();
  } catch (e) { AU.c = null; }
}
const sfx = {
  update() {
    if (!AU.c) return;
    const t = AU.c.currentTime; let f = 38, g = 0;
    if (car && state === 'run') {
      const v = car.ch.getLinearVelocity(), sp = Math.hypot(v.x, v.y), gear = Math.min(4, Math.floor(sp / 14)), r = (sp - gear * 14) / 14;
      f = car.cut ? 34 : 55 + r * 70 + gear * 10 + (car.air ? 40 : 0); g = car.cut ? 0.02 : 0.07;
    } else if (car && state === 'garage') g = 0.03;
    AU.o.frequency.setTargetAtTime(f, t, 0.06); AU.o2.frequency.setTargetAtTime(f / 2, t, 0.06);
    AU.eg.gain.setTargetAtTime(g, t, 0.1); AU.ng.gain.setTargetAtTime(car && car.boost ? 0.16 : 0, t, 0.05);
  },
  noise(dur, vol, freq, type) {
    if (!AU.c) return;
    const c = AU.c, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = AU.nb; f.type = type || 'lowpass'; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(AU.m); s.start(t, Math.random() * 0.4); s.stop(t + dur + 0.05);
  },
  tone(f0, f1, dur, vol, type) {
    if (!AU.c) return;
    const c = AU.c, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(AU.m); o.start(t); o.stop(t + dur + 0.05);
  },
  crash(dv) { const v = Math.min(1, dv / 25); this.noise(0.2 + v * 0.5, 0.2 + v * 0.6, 700 + v * 1500); this.tone(120, 40, 0.25 + v * 0.2, 0.1 + v * 0.3); },
  smash() { this.noise(0.12, 0.28, 2600, 'bandpass'); },
  boom() { this.noise(1.3, 0.9, 500); this.tone(90, 30, 0.9, 0.7); },
  ding() { this.tone(880, 1320, 0.18, 0.15, 'triangle'); },
};

// ---------- screens ----------
function setScreen(s) {
  state = s;
  $('garage').hidden = s !== 'garage';
  $('hud').hidden = s !== 'run';
  $('results').hidden = s !== 'results';
}
function enterGarage() {
  for (const k in input) input[k] = false;
  setScreen('garage'); renderGarage(); cam.snap = true;
}
function renderGarage() {
  $('gCash').textContent = money(S.cash);
  $('gBest').textContent = S.best ? `Best ${S.best} m` : 'No jumps yet';
  $('bMute').textContent = S.muted ? 'Sound off' : 'Sound on';
  $('ups').innerHTML = UPS.map(u => {
    const l = S.up[u.id], max = l >= u.max, c = upCost(u, l);
    return `<div class="up"><div><b>${u.name}</b><span>${u.info(l)}</span><div class="pips">${Array.from({ length: u.max }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</div></div>`
      + `<button id="buy-${u.id}" data-up="${u.id}" ${max || S.cash < c ? 'disabled' : ''}>${max ? 'Maxed' : money(c)}</button></div>`;
  }).join('');
  $('cars').innerHTML = CARS.map(c => {
    const own = S.owned.includes(c.id), sel = S.car === c.id;
    return `<div class="car${sel ? ' sel' : ''}"><canvas id="pv-${c.id}"></canvas><b>${c.name}</b><div class="cs"><span>Top speed ${Math.round(c.speed * 3.6)} km/h</span><span>Cash ×${c.mult}</span></div>`
      + `<button id="car-${c.id}" data-car="${c.id}" ${sel || (!own && S.cash < c.price) ? 'disabled' : ''}>${sel ? 'Driving' : own ? 'Drive this' : money(c.price)}</button></div>`;
  }).join('');
  if (!$('cars').hidden) drawPreviews();
}
function tab(cars) {
  $('tUp').classList.toggle('on', !cars); $('tCar').classList.toggle('on', cars);
  $('tUp').setAttribute('aria-selected', !cars); $('tCar').setAttribute('aria-selected', cars);
  $('ups').hidden = cars; $('cars').hidden = !cars;
  if (cars) drawPreviews();
}
function drive() {
  auInit();
  for (const k in input) input[k] = false;
  run = { t: 0, dist: 0, maxH: 0, air: 0, flips: 0, smash: 0, smashCash: 0, eject: false, top: 0 };
  $('hint').hidden = S.hint <= 0;
  setScreen('run');
}
function again() { buildWorld(); cam.snap = true; drive(); }
function estimate() {
  const c = car;
  const base = run.dist + run.air * 10 + run.flips * 40 + c.dmg * 1.5 + run.smashCash + (run.eject ? 60 : 0);
  return base * c.spec.mult * (1 + 0.15 * S.up.sponsor);
}
function endRun() {
  if (state !== 'run') return;
  const c = car, dmg = Math.round(c.dmg), dist = Math.round(run.dist);
  const rows = [
    ['Distance', dist + ' m', dist],
    ['Air time', run.air.toFixed(1) + ' s', Math.round(run.air * 10)],
    ['Flips', String(run.flips), run.flips * 40],
    ['Damage', dmg + '%', Math.round(dmg * 1.5)],
    ['Smashed', String(run.smash), run.smashCash],
  ];
  if (run.eject) rows.push(['Ejected', 'Dummy out', 60]);
  const base = rows.reduce((s, r) => s + r[2], 0), sp = 1 + 0.15 * S.up.sponsor, total = Math.round(base * c.spec.mult * sp);
  const best = c.launched && run.dist > S.best + 0.5;
  S.cash += total; S.runs++; if (S.hint > 0) S.hint--; if (best) S.best = dist; save();
  $('rTitle').textContent = !c.launched ? 'Short of the ramp' : best ? 'New record!' : dmg >= 60 ? 'Totaled!' : 'Wrecked!';
  $('rSub').textContent = `${c.spec.name} · ${dist} m · top speed ${Math.round(run.top * 3.6)} km/h`;
  const mx = Math.max(1, ...rows.map(r => r[2]));
  $('rRows').innerHTML = rows.map(r => `<div class="row"><span>${r[0]}</span><span class="v">${r[1]}</span><b>${money(r[2])}</b><div class="rb"><i style="width:${(r[2] / mx * 100).toFixed(1)}%"></i></div></div>`).join('');
  $('rMul').textContent = `${money(base)} × car ${c.spec.mult} × sponsors ${sp.toFixed(2)}`;
  $('rTotal').textContent = money(total);
  setScreen('results');
}

// ---------- input ----------
function hold(id, k) {
  const b = $(id);
  const on = e => { e.preventDefault(); input[k] = true; b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } };
  const off = () => { input[k] = false; b.classList.remove('on'); };
  b.addEventListener('pointerdown', on);
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, off);
  b.addEventListener('contextmenu', e => e.preventDefault());
}
hold('bL', 'l'); hold('bR', 'r'); hold('bN', 'n');
const KEYS = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'n', ArrowUp: 'n', KeyW: 'n' };
addEventListener('keydown', e => {
  const k = KEYS[e.code];
  if (k && state === 'run') { input[k] = true; e.preventDefault(); }
  if (e.code === 'Enter' && !e.repeat) { if (state === 'garage') { e.preventDefault(); drive(); } else if (state === 'results') { e.preventDefault(); again(); } }
});
addEventListener('keyup', e => { const k = KEYS[e.code]; if (k) input[k] = false; });
addEventListener('blur', () => { for (const k in input) input[k] = false; });

$('bDrive').addEventListener('click', drive);
$('bAgain').addEventListener('click', again);
$('bGarage').addEventListener('click', () => { buildWorld(); enterGarage(); });
$('bEnd').addEventListener('click', endRun);
$('tUp').addEventListener('click', () => tab(false));
$('tCar').addEventListener('click', () => tab(true));
$('ups').addEventListener('click', e => {
  const b = e.target.closest('button[data-up]'); if (!b) return;
  const u = UPS.find(x => x.id === b.dataset.up), l = S.up[u.id], c = upCost(u, l);
  if (l >= u.max || S.cash < c) return;
  S.cash -= c; S.up[u.id]++; save(); auInit(); sfx.ding();
  buildWorld(); renderGarage(); cam.snap = true;
});
$('cars').addEventListener('click', e => {
  const b = e.target.closest('button[data-car]'); if (!b) return;
  const c = carById(b.dataset.car);
  if (!S.owned.includes(c.id)) { if (S.cash < c.price) return; S.cash -= c.price; S.owned.push(c.id); }
  S.car = c.id; save(); auInit(); sfx.ding();
  buildWorld(); renderGarage(); cam.snap = true;
});
$('bMute').addEventListener('click', () => { S.muted = !S.muted; save(); if (AU.m) AU.m.gain.value = S.muted ? 0 : 0.7; renderGarage(); });
let resetArmed = 0;
$('bReset').addEventListener('click', () => {
  const b = $('bReset');
  if (Date.now() - resetArmed > 3000) { resetArmed = Date.now(); b.textContent = 'Tap again to reset'; setTimeout(() => { if (b.isConnected) b.textContent = 'Reset'; }, 3000); return; }
  resetArmed = 0; S = fresh(); save(); buildWorld(); renderGarage(); cam.snap = true;
});

// ---------- loop & boot ----------
let last = 0, acc = 0, hudN = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  acc += dt; let n = 0;
  while (acc >= STEP && n < 5) { step(); acc -= STEP; n++; }
  if (n === 5) acc = 0;
  updCam(dt); draw(); sfx.update();
  if (state === 'run' && hudN++ % 4 === 0) {
    const v = car.ch.getLinearVelocity();
    $('hDist').textContent = Math.round(run.dist) + ' m';
    $('hSpd').textContent = Math.round(Math.hypot(v.x, v.y) * 3.6) + ' km/h';
    $('hDmg').style.width = car.dmg.toFixed(1) + '%';
    $('hN').style.width = (car.nitro / car.nitroMax * 100).toFixed(1) + '%';
    $('hCash').textContent = money(estimate());
  }
  requestAnimationFrame(frame);
}
function start(data) {
  loadSave(data);
  resize();
  buildWorld();
  enterGarage();
  $('load').hidden = true;
  requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });
}
// test hook for automated checks
window.__rw = { get state() { return state; }, get run() { return run; }, get car() { return car; }, get S() { return S; }, input, drive, endRun };
if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(() => S);
if (window.claude && window.claude.hot && window.claude.hot.ready) window.claude.hot.ready(start);
else start((window.claude && window.claude.hot && window.claude.hot.data) || {});
})();
