// Screens: loading, garage (upgrades and cars), HUD with touch controls, countdown and results.
import { UPS, CARS, PAINTS, BOOSTS, ARENAS, paintById, upCost, boostCost, missionInfo, arenaById, arenaOpen } from './data.js';
import { drawCover } from './photo.js';

const $ = id => document.getElementById(id);
const fmt = n => '$' + Math.round(n).toLocaleString('en-US');
const svg = (body, extra = '') => `<svg viewBox="0 0 24 24" ${extra}>${body}</svg>`;
export const ICON = {
  engine: svg('<path d="M13.5 2 4.5 13.5h6.2L9.6 22l9.4-12.2h-6.3z"/>'),
  nitro: svg('<path d="M12.3 2c.9 3.6 5.2 5.3 5.2 10.4a5.5 5.5 0 0 1-11 0c0-2.9 1.6-4.4 2.2-6.9 1.1 1 1.9 2.3 2 4 1.3-1.9 1.9-4.3 1.6-7.5z"/>'),
  ramp: svg('<path d="M2 20.5h20V7.5L2 20.5z"/><path d="M5 16.5c3-1.9 6.5-3.8 13-5.6" stroke="#0003" stroke-width="1.4" fill="none"/>'),
  wings: svg('<path d="M1.5 15.5C6 7 14.5 5.2 22.5 7.6v3.1c-6.9-.9-13.2 1.4-17.9 7.3z"/><path d="M8 13.5l8.5-3" stroke="#0003" stroke-width="1.3"/>'),
  sponsor: svg('<circle cx="12" cy="12" r="9.5"/><path d="M12 5.8v12.4M15.2 8.7c-.4-1.1-1.6-1.8-3.2-1.8-1.9 0-3.2 1-3.2 2.5 0 3.6 6.6 1.9 6.6 5.3 0 1.5-1.4 2.6-3.4 2.6-1.7 0-3-.8-3.5-2.1" stroke="#1a1410" stroke-width="2" fill="none" stroke-linecap="round"/>'),
  sound: svg('<path d="M3.5 9h4l5-4.2v14.4l-5-4.2h-4z"/><path d="M16 8.2a5.2 5.2 0 0 1 0 7.6M18.6 5.6a8.8 8.8 0 0 1 0 12.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  soundOff: svg('<path d="M3.5 9h4l5-4.2v14.4l-5-4.2h-4z"/><path d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'),
  music: svg('<path d="M9 17.5V5.2l11-2.2v12.6" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="6.2" cy="17.6" r="3"/><circle cx="17.2" cy="15.6" r="3"/>'),
  musicOff: svg('<path d="M9 17.5V5.2l11-2.2v12.6" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="6.2" cy="17.6" r="3"/><circle cx="17.2" cy="15.6" r="3"/><path d="M3 3l18 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'),
  day: svg('<circle cx="12" cy="12" r="4.6"/><path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3M4.8 4.8l2.1 2.1M17.1 17.1l2.1 2.1M4.8 19.2l2.1-2.1M17.1 6.9l2.1-2.1" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>'),
  dusk: svg('<path d="M5.5 16.5a6.5 6.5 0 0 1 13 0z"/><path d="M2 19.6h20M12 4.2v3M4.6 8.6l2 1.8M19.4 8.6l-2 1.8" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>'),
  night: svg('<path d="M15.6 2.6A9.6 9.6 0 1 0 21.4 15 7.6 7.6 0 0 1 15.6 2.6z"/><circle cx="18.6" cy="5.4" r="1.1"/><circle cx="21" cy="9.6" r=".8"/>'),
  back: svg('<path d="M12.5 4.5a7.5 7.5 0 1 1-7 4.8" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><path d="M2.2 4.2l2 6.6 6.2-3z"/>'),
  fwd: svg('<path d="M11.5 4.5a7.5 7.5 0 1 0 7 4.8" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><path d="M21.8 4.2l-2 6.6-6.2-3z"/>'),
  goal_jump: svg('<path d="M2 20.5h20V7.5L2 20.5z"/>'),
  goal_flips: svg('<path d="M12.5 4.5a7.5 7.5 0 1 1-7 4.8" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/><path d="M2.2 4.2l2 6.6 6.2-3z"/>'),
  goal_smash: svg('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4.5 4.5l15 15M19.5 4.5l-15 15" stroke="#0004" stroke-width="2"/>'),
  goal_air: svg('<circle cx="12" cy="12" r="9.5"/><path d="M12 6.5V12l3.5 2.5" stroke="#0006" stroke-width="2.2" fill="none" stroke-linecap="round"/>'),
  goal_speed: svg('<path d="M2.5 17a9.5 9.5 0 1 1 19 0z"/><path d="M12 17l4.5-6" stroke="#0006" stroke-width="2.4" stroke-linecap="round"/>'),
  goal_wreck: svg('<path d="M6 2.5h12l-4.5 6.5 4.5 4-7.5 8.5 1.5-7-4-3z"/>'),
  goal_boom: svg('<path d="M12 1.5l2.3 5.6 5.9-1.8-2.9 5.4 5.2 3.3-6 .9.4 6.1-4.9-3.6-4.9 3.6.4-6.1-6-.9 5.2-3.3-2.9-5.4 5.9 1.8z"/>'),
  goal_eject: svg('<circle cx="12" cy="4.8" r="3"/><path d="M7 22l2-9-3-2 2-3h8l2 3-3 2 2 9h-3l-1.5-6h-1L10 22z"/>'),
  goal_pins: svg('<path d="M12 1.8c1.6 0 2.4 1.3 2.2 2.9-.2 1.4-1 2.2-1 3.4 0 1.5 3.3 3.6 3.3 7.6 0 3.2-1.6 5.6-2.6 6.6h-3.8c-1-1-2.6-3.4-2.6-6.6 0-4 3.3-6.1 3.3-7.6 0-1.2-.8-2-1-3.4-.2-1.6.6-2.9 2.2-2.9z"/><path d="M9.9 6.4h4.2M10.1 8h3.8" stroke="#d3202c" stroke-width="1.1"/>'),
  goal_strike: svg('<path d="M7 2.5c1.1 0 1.7.9 1.5 2-.1 1-.7 1.5-.7 2.4 0 1 2.3 2.5 2.3 5.3 0 2.2-1.1 3.9-1.8 4.6H5.7c-.7-.7-1.8-2.4-1.8-4.6 0-2.8 2.3-4.3 2.3-5.3 0-.9-.6-1.4-.7-2.4-.2-1.1.4-2 1.5-2z" transform="rotate(-24 7 10)"/><path d="M15.5 4.5c1.1 0 1.7.9 1.5 2-.1 1-.7 1.5-.7 2.4 0 1 2.3 2.5 2.3 5.3 0 2.2-1.1 3.9-1.8 4.6h-2.6c-.7-.7-1.8-2.4-1.8-4.6 0-2.8 2.3-4.3 2.3-5.3 0-.9-.6-1.4-.7-2.4-.2-1.1.4-2 1.5-2z" transform="rotate(30 15.5 12)"/><circle cx="12" cy="20" r="3.2" fill="#0007"/>'),
  goal_rings: svg('<circle cx="12" cy="12" r="7.6" fill="none" stroke="#fff" stroke-width="3.2"/><path d="M1.8 12h4.4M17.8 12h4.4" stroke="#fff" stroke-opacity=".6" stroke-width="2" stroke-linecap="round"/>'),
  goal_gold: svg('<circle cx="12" cy="12" r="8.4" fill="none" stroke="#fff" stroke-width="2.8"/><path d="M12 6.9l1.5 3.1 3.4.5-2.5 2.4.6 3.4L12 14.7l-3 1.6.6-3.4-2.5-2.4 3.4-.5z"/>'),
  goal_target: svg('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6.6" fill="#0005"/><circle cx="12" cy="12" r="3.4"/>'),
  goal_bull: svg('<circle cx="12" cy="12" r="10" fill="#0004"/><circle cx="12" cy="12" r="6.6"/><circle cx="12" cy="12" r="3.2" fill="#0006"/><path d="M12 12l8.5-8.5M17.4 3.2l3.4.1-.1 3.4" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/>'),
  goal_land: svg('<path d="M3 14l2.2-5h13.6L21 14v4H3z"/><circle cx="7.5" cy="18" r="2.6" fill="#0007"/><circle cx="16.5" cy="18" r="2.6" fill="#0007"/>'),
  garage: svg('<path d="M1.8 10.6 12 3.4l10.2 7.2v10.1h-3.4v-7.9H5.2v7.9H1.8z"/><path d="M7 15.2h10M7 17.6h10M7 20h10" stroke="currentColor" stroke-width="1.5"/>'),
  share: svg('<path d="M12 2.6 7 7.6h3.4v7.6h3.2V7.6H17z"/><path d="M5.2 11.2v9.4h13.6v-9.4" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>'),
  save: svg('<path d="M12 16.4 7 11.4h3.4V3.6h3.2v7.8H17z"/><path d="M5.2 14.2v6.4h13.6v-6.4" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>'),
  replay: svg('<path d="M4.6 13.2a7.6 7.6 0 1 0 2.3-6.4" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M3.2 3.6l.6 6.4 6.1-1.9z"/><path d="M10.4 9.3v6.4l5.2-3.2z"/>'),
  b_rocket: svg('<path d="M20.8 3.2c-4.1-.4-7.6 1.2-10.4 4L7.9 9.7l6.4 6.4 2.5-2.5c2.8-2.8 4.4-6.3 4-10.4z"/><circle cx="15.2" cy="8.8" r="1.8" fill="#0005"/><path d="M7.9 9.7l-3.7.3-2.2 3 4.4.8zM14.3 16.1l-.3 3.7-3 2.2-.8-4.4z"/><path d="M9.6 11.4c-2.4.9-4.6 3.5-5.8 8.8 5.3-1.2 7.9-3.4 8.8-5.8z" fill="#ffe14d"/>'),
  b_tnt: svg('<rect x="3.6" y="9.4" width="4.6" height="11.8" rx="1.2"/><rect x="9.7" y="9.4" width="4.6" height="11.8" rx="1.2"/><rect x="15.8" y="9.4" width="4.6" height="11.8" rx="1.2"/><path d="M3 13.3h18v2.5H3z" fill="#0006"/><path d="M12 9.4c0-2.7 1.3-4.6 3.8-5.5" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><path d="M17.8 1l.8 1.8 1.9.3-1.4 1.3.4 1.9-1.7-1-1.7 1 .4-1.9-1.4-1.3 1.9-.3z" fill="#ffe14d"/>'),
  b_bouncy: svg('<circle cx="12" cy="9.2" r="7.2"/><circle cx="12" cy="9.2" r="3.2" fill="#0005"/><path d="M4 21.6h16" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><path d="M5.6 18.3l-1.5 1.4M18.4 18.3l1.5 1.4M12 18.1v1.7" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/>'),
  b_lucky: svg('<path d="M4.4 3h4.1l-.3 8.7a3.8 3.8 0 0 0 7.6 0L15.5 3h4.1l.2 8.8a7.8 7.8 0 0 1-15.6 0z" fill="#ffd23f"/><circle cx="6.5" cy="6.2" r=".95" fill="#8a5a00"/><circle cx="6.7" cy="10.4" r=".95" fill="#8a5a00"/><circle cx="17.5" cy="6.2" r=".95" fill="#8a5a00"/><circle cx="17.3" cy="10.4" r=".95" fill="#8a5a00"/>'),
  mtn: svg('<path d="M14.2 4.5 22.5 19.5h-21l6.1-10 3.4 5.3z"/><path d="M14.2 4.5l2.6 4.7-1.4 1.1-1.2-1.3-1.3 1.6-.9-1.1z" fill="rgba(255,255,255,.55)"/>'),
  lock: svg('<rect x="5" y="10.5" width="14" height="11" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2.6"/>'),
  check: svg('<path d="M4.5 12.8l4.6 4.6L19.8 6.7" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>'),
  gift: svg('<rect x="3.6" y="10.2" width="16.8" height="10.6" rx="1.6"/><rect x="2.4" y="6.8" width="19.2" height="4.4" rx="1.3"/><path d="M12 6.8v14" stroke="#0005" stroke-width="2.6"/><path d="M12 6.8C10.4 3.2 6.4 2.9 6.5 5.2c.1 1.6 3 1.6 5.5 1.6zM12 6.8c1.6-3.6 5.6-3.9 5.5-1.6-.1 1.6-3 1.6-5.5 1.6z" fill="none" stroke="currentColor" stroke-width="1.9"/>'),
  gear: svg('<circle cx="12" cy="12" r="8.1" fill="none" stroke="currentColor" stroke-width="3.4" stroke-dasharray="3.2 3.16"/><circle cx="12" cy="12" r="6.1" fill="none" stroke="currentColor" stroke-width="3"/>'),
  buzz: svg('<rect x="7.6" y="3" width="8.8" height="18" rx="2.2"/><path d="M3.6 8.2v7.6M20.4 8.2v7.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><rect x="10.3" y="17.4" width="3.4" height="1.6" rx=".8" fill="#0004"/>'),
  shake: svg('<path d="M4 8.6h3.6l1.7-2.6h5.4l1.7 2.6H20a1.4 1.4 0 0 1 1.4 1.4v8.4a1.4 1.4 0 0 1-1.4 1.4H4a1.4 1.4 0 0 1-1.4-1.4V10A1.4 1.4 0 0 1 4 8.6z"/><circle cx="12" cy="14" r="3.4" fill="#0005"/><circle cx="12" cy="14" r="2" />'),
  gfx: svg('<path d="M12 2.4l2.5 7.1 7.1 2.5-7.1 2.5-2.5 7.1-2.5-7.1L2.4 12l7.1-2.5z"/><path d="M19 2.6l.9 2.5 2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9z" opacity=".75"/>'),
  reset: svg('<path d="M5.6 9.2A7.2 7.2 0 1 1 4.8 14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M2.8 4.6l.9 6.4 6.2-1.6z"/>'),
  coin: svg('<circle cx="12" cy="12" r="10" fill="#ffd23f"/><circle cx="12" cy="12" r="7.2" fill="none" stroke="#c98a00" stroke-width="1.6"/><path d="M12 7.5v9M14.3 9.6c-.3-.8-1.2-1.3-2.3-1.3-1.4 0-2.3.7-2.3 1.8 0 2.6 4.8 1.4 4.8 3.8 0 1.1-1 1.9-2.5 1.9-1.2 0-2.2-.6-2.5-1.5" stroke="#8a5a00" stroke-width="1.6" fill="none" stroke-linecap="round"/>'),
};

function speedLines(seed) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  let r = seed;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  g.translate(256, 256);
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2, r0 = 150 + rnd() * 80, r1 = 372, w = 1 + rnd() * 3, al = 0.22 + rnd() * 0.5;
    g.save(); g.rotate(a);
    const grd = g.createLinearGradient(r0, 0, r1, 0);
    grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.4, `rgba(255,255,255,${al})`); grd.addColorStop(1, `rgba(255,255,255,${al})`);
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(r0, 0); g.lineTo(r1, -w); g.lineTo(r1, w); g.closePath(); g.fill();
    g.restore();
  }
  return c.toDataURL();
}

// paper confetti raining over the results card after a new record
function confettiRain() {
  const box = document.createElement('div'); box.className = 'confetti';
  const cols = ['#ff4a1c', '#ffd23f', '#3fd0ff', '#7cff5a', '#ff5fa2', '#a873ff', '#ffffff'];
  let html = '';
  for (let i = 0; i < 70; i++) {
    const w = 6 + Math.random() * 6, hgt = w * (1.2 + Math.random() * 0.6);
    html += `<i style="left:${(Math.random() * 100).toFixed(1)}%;width:${w.toFixed(1)}px;height:${hgt.toFixed(1)}px;background:${cols[i % cols.length]};` +
      `animation-duration:${(2.2 + Math.random() * 1.8).toFixed(2)}s;animation-delay:${(Math.random() * 0.9).toFixed(2)}s;` +
      `--dx:${Math.round((Math.random() - 0.5) * 160)}px;--r:${Math.round((Math.random() - 0.5) * 1080)}deg"></i>`;
  }
  box.innerHTML = html;
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 5200);
}

// paint swatch: a little ball that hints at the finish (gloss, pearl, flake, chrome, colour shift)
const hex = c => '#' + c.toString(16).padStart(6, '0');
const mixC = (c, t, k) => hex([16, 8, 0].reduce((a, sh) => a | Math.round(((c >> sh) & 255) * (1 - k) + ((t >> sh) & 255) * k) << sh, 0));
function swatchBg(p, stock) {
  const c = p.col ?? stock, b = hex(c), hi = mixC(c, 0xffffff, 0.6), lo = mixC(c, 0, 0.5);
  if (p.fin === 'matte') return `radial-gradient(circle at 35% 30%, ${mixC(c, 0xffffff, 0.12)}, ${b} 70%)`;
  if (p.fin === 'pearl') return `radial-gradient(circle at 34% 28%, #fff 0 12%, ${b} 40%, #e3d6ee 68%, #bfe2dc)`;
  if (p.fin === 'chrome') return `linear-gradient(140deg, ${hi} 0%, ${b} 28%, ${lo} 47%, ${mixC(c, 0xffffff, 0.45)} 60%, ${b} 78%, ${hi})`;
  if (p.fin === 'shift') return 'conic-gradient(from 210deg, #14b8a6, #3b46d9, #a33bd9, #e6b43a, #14b8a6)';
  const dots = p.fin === 'flake' ? 'radial-gradient(circle at 30% 64%, #fff 0 1.5px, transparent 2px), radial-gradient(circle at 66% 38%, #fff 0 1.2px, transparent 1.8px), radial-gradient(circle at 58% 74%, #ffffffaa 0 1px, transparent 1.6px), ' : '';
  return `${dots}radial-gradient(circle at 34% 28%, ${hi} 0, ${b} 46%, ${lo} 100%)`;
}

// the picture on each arena's card: sky, the skyline, the ground, a ramp, and the arena's own touches
const artCache = {};
// Neon City at night: a moon over the skyline, lit windows, neon signs glowing in the wet street, the ramp and a cab
function cityArt(g) {
  const W = 600, H = 240, hz = 148; let seed = 11; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const sky = g.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, '#05060f'); sky.addColorStop(0.55, '#181036'); sky.addColorStop(1, '#62306c');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff'; for (let i = 0; i < 46; i++) { g.globalAlpha = 0.25 + R() * 0.55; g.fillRect(R() * W, R() * hz * 0.55, 1.3, 1.3); }
  g.globalAlpha = 1;
  const mg = g.createRadialGradient(498, 42, 0, 498, 42, 60); mg.addColorStop(0, 'rgba(220,225,255,.35)'); mg.addColorStop(1, 'rgba(220,225,255,0)');
  g.fillStyle = mg; g.fillRect(420, 0, 160, 110);
  g.fillStyle = '#eef1ff'; g.beginPath(); g.arc(498, 42, 15, 0, 7); g.fill();
  g.fillStyle = '#0c0a20'; g.beginPath(); g.arc(506, 37, 13.5, 0, 7); g.fill();
  const glowText = (t, x, y, px, col, vertical = false) => {
    g.save(); g.font = `${px}px "Lilita One", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = col; g.fillStyle = col;
    const draw = () => { if (vertical) [...t].forEach((ch, i) => g.fillText(ch, x, y + i * px * 0.92)); else g.fillText(t, x, y); };
    g.shadowBlur = 18; draw(); g.shadowBlur = 6; draw(); g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.75)'; g.font = `${px * 0.96}px "Lilita One", Impact, sans-serif`; draw();
    g.restore();
  };
  // the skyline: far towers in haze, then the near blocks, all with lit windows
  for (const [col, h0, h1, wmin, lit, a] of [['#231a40', 40, 104, 16, 0.25, 0.45], ['#100d1d', 34, 120, 30, 0.42, 1]]) {
    let x = -16;
    while (x < W) {
      const w = wmin + R() * 40, h = h0 + R() * (h1 - h0);
      g.fillStyle = col; g.fillRect(x, hz - h, w, h);
      if (R() < 0.25) g.fillRect(x + w / 2 - 1, hz - h - 14, 2, 14);
      for (let wy = hz - h + 6; wy < hz - 6; wy += 7) for (let wx = x + 4; wx < x + w - 4; wx += 6) if (R() < lit) { g.globalAlpha = a * (0.5 + R() * 0.5); g.fillStyle = R() < 0.8 ? '#ffc27a' : '#a9d4ff'; g.fillRect(wx, wy, 2.5, 3.5); }
      g.globalAlpha = 1; x += w + R() * 5;
    }
  }
  // the street: wet asphalt, with the neon running down it in streaks
  const gr = g.createLinearGradient(0, hz, 0, H); gr.addColorStop(0, '#221b33'); gr.addColorStop(1, '#0d0b14');
  g.fillStyle = gr; g.fillRect(0, hz, W, H - hz);
  const SIGNS = [[86, '#29e6ff', 'HOTEL', 17, true, 54], [520, '#ff3d8b', 'BAR', 19, true, 70], [300, '#ffe23a', 'NOODLES', 20, false, 108], [176, '#b45cff', 'ARCADE', 15, false, 116], [430, '#3dff7a', '24H', 16, false, 112]];
  for (const [x, col] of SIGNS) { const st = g.createLinearGradient(0, hz, 0, H); st.addColorStop(0, col + '88'); st.addColorStop(1, col + '00'); g.fillStyle = st; g.fillRect(x - 9, hz + 2, 18, H - hz); }
  g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.moveTo(268, hz); g.lineTo(332, hz); g.lineTo(520, H); g.lineTo(80, H); g.fill();
  g.strokeStyle = '#f2b81c'; g.lineWidth = 2; g.beginPath(); g.moveTo(298, hz); g.lineTo(292, H); g.moveTo(302, hz); g.lineTo(308, H); g.stroke();
  g.strokeStyle = 'rgba(240,240,235,.8)'; g.setLineDash([10, 12]); g.lineWidth = 2;
  for (const [a, b] of [[285, 200], [315, 400]]) { g.beginPath(); g.moveTo(a, hz); g.lineTo(b, H); g.stroke(); }
  g.setLineDash([]);
  for (const [x, col, t, px, v, y] of SIGNS) glowText(t, x, y, px, col, v);
  // street lamps with warm halos
  for (const [x, y, k] of [[40, 214, 1], [140, 178, 0.7], [470, 178, 0.7], [565, 214, 1]]) {
    g.fillStyle = '#1b1a22'; g.fillRect(x - 1.5 * k, y - 70 * k, 3 * k, 70 * k);
    const hg = g.createRadialGradient(x, y - 70 * k, 0, x, y - 70 * k, 26 * k); hg.addColorStop(0, 'rgba(255,200,120,.9)'); hg.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = hg; g.fillRect(x - 30 * k, y - 100 * k, 60 * k, 60 * k);
    const pg = g.createRadialGradient(x, y, 0, x, y, 40 * k); pg.addColorStop(0, 'rgba(255,180,100,.35)'); pg.addColorStop(1, 'rgba(255,180,100,0)');
    g.fillStyle = pg; g.beginPath(); g.ellipse(x, y, 40 * k, 9 * k, 0, 0, 7); g.fill();
  }
  // the ramp, and a yellow cab waiting on the strip
  g.fillStyle = '#2a2c34'; g.beginPath(); g.moveTo(40, 214); g.lineTo(178, 214); g.quadraticCurveTo(205, 207, 222, 178); g.lineTo(222, 214); g.lineTo(240, 214); g.lineTo(240, 224); g.lineTo(40, 224); g.fill();
  g.fillStyle = '#ffcc1f'; g.beginPath(); g.moveTo(214, 188); g.lineTo(222, 178); g.lineTo(222, 188); g.fill();
  g.fillStyle = 'rgba(255,61,139,.85)'; g.fillRect(40, 214, 200, 2);
  const tx = 392, ty = 196;
  g.fillStyle = '#f7c21b'; g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx + 56, ty); g.lineTo(tx + 58, ty - 9); g.lineTo(tx + 44, ty - 11); g.lineTo(tx + 36, ty - 20); g.lineTo(tx + 14, ty - 20); g.lineTo(tx + 8, ty - 11); g.lineTo(tx - 2, ty - 9); g.closePath(); g.fill();
  g.fillStyle = '#16151c'; g.fillRect(tx + 1, ty - 6, 56, 3); g.fillRect(tx + 16, ty - 18, 9, 6); g.fillRect(tx + 27, ty - 18, 8, 6);
  g.fillStyle = '#fff3c8'; g.fillRect(tx + 20, ty - 24, 12, 4);
  g.fillStyle = '#111'; for (const wx of [tx + 11, tx + 45]) { g.beginPath(); g.arc(wx, ty + 1, 5, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(255,240,180,.9)'; g.fillRect(tx - 2, ty - 8, 3, 3);
}
// Jet Field at dusk: the runway running off to the hills, the tower and a hangar, an airliner coming in, and the
// display team climbing away trailing smoke
function airArt(g) {
  const W = 600, H = 240, hz = 150; let seed = 5; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const sky = g.createLinearGradient(0, 0, 0, hz);
  sky.addColorStop(0, '#2b3e8c'); sky.addColorStop(0.5, '#9a6aa6'); sky.addColorStop(0.82, '#ff9a62'); sky.addColorStop(1, '#ffd394');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  const sun = g.createRadialGradient(150, hz - 6, 0, 150, hz - 6, 140); sun.addColorStop(0, 'rgba(255,246,214,1)'); sun.addColorStop(0.08, 'rgba(255,226,170,.95)'); sun.addColorStop(1, 'rgba(255,170,110,0)');
  g.fillStyle = sun; g.fillRect(0, 0, W, hz);
  for (const [col, base, amp, f, ph] of [['#7b6f97', hz - 4, 22, 0.011, 1], ['#4d6152', hz + 1, 14, 0.019, 3]]) { // two ranges of hills
    g.fillStyle = col; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 6) g.lineTo(x, base - amp * (0.55 + 0.45 * Math.sin(x * f + ph)) - 4 * Math.sin(x * f * 3.7 + ph));
    g.lineTo(W, H); g.fill();
  }
  g.strokeStyle = 'rgba(240,236,246,.85)'; g.lineWidth = 1.2; // wind turbines on the far hills
  for (const [x, y, a] of [[372, 124, 0.3], [400, 120, 1.4], [430, 126, 2.2], [560, 122, 0.9]]) {
    g.beginPath(); g.moveTo(x, y + 22); g.lineTo(x, y); g.stroke();
    for (let k = 0; k < 3; k++) { const b = a + k * 2.094; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * 10, y + Math.sin(b) * 10); g.stroke(); }
  }
  const gr = g.createLinearGradient(0, hz, 0, H); gr.addColorStop(0, '#6f8a4a'); gr.addColorStop(1, '#44702f');
  g.fillStyle = gr; g.fillRect(0, hz, W, H - hz);
  g.fillStyle = 'rgba(255,255,255,.06)'; // mown stripes
  for (let k = -8; k < 9; k += 2) { g.beginPath(); g.moveTo(300 + k * 18, hz); g.lineTo(300 + (k + 1) * 18, hz); g.lineTo(300 + (k + 1) * 140, H); g.lineTo(300 + k * 140, H); g.fill(); }
  // the runway, its lines and lights
  const rx = (u, y) => 300 + u * (16 + (y - hz) / (H - hz) * 184); // u from -1 (left edge) to 1, at height y
  g.fillStyle = '#7d7f84'; g.beginPath(); g.moveTo(rx(-1, hz), hz); g.lineTo(rx(1, hz), hz); g.lineTo(rx(1, H), H); g.lineTo(rx(-1, H), H); g.fill();
  g.fillStyle = 'rgba(0,0,0,.14)'; g.beginPath(); g.moveTo(rx(-0.3, hz), hz); g.lineTo(rx(0.3, hz), hz); g.lineTo(rx(0.3, H), H); g.lineTo(rx(-0.3, H), H); g.fill(); // tyre rubber
  g.fillStyle = '#f4f4f0';
  for (const u of [-0.94, 0.94]) { g.beginPath(); g.moveTo(rx(u - 0.02, hz), hz); g.lineTo(rx(u + 0.02, hz), hz); g.lineTo(rx(u + 0.02, H), H); g.lineTo(rx(u - 0.02, H), H); g.fill(); }
  for (let k = 0; k < 9; k++) { // centreline dashes, closer together into the distance
    const y0 = hz + (H - hz) * Math.pow(k / 9, 1.8), y1 = hz + (H - hz) * Math.pow((k + 0.5) / 9, 1.8);
    g.beginPath(); g.moveTo(rx(-0.025, y0), y0); g.lineTo(rx(0.025, y0), y0); g.lineTo(rx(0.025, y1), y1); g.lineTo(rx(-0.025, y1), y1); g.fill();
  }
  for (let k = 0; k < 6; k++) for (const sd of [-1, 1]) { const u = sd * (0.2 + k * 0.12), y0 = 224, y1 = 240; g.beginPath(); g.moveTo(rx(u - 0.04, y0), y0); g.lineTo(rx(u + 0.04, y0), y0); g.lineTo(rx(u + 0.04, y1), y1); g.lineTo(rx(u - 0.04, y1), y1); g.fill(); } // piano keys
  for (let k = 0; k < 14; k++) { const y = hz + (H - hz) * Math.pow(k / 14, 1.7); for (const u of [-1.06, 1.06]) { const r = 0.8 + (y - hz) / 40; const lg = g.createRadialGradient(rx(u, y), y, 0, rx(u, y), y, r * 3); lg.addColorStop(0, 'rgba(255,236,190,1)'); lg.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = lg; g.beginPath(); g.arc(rx(u, y), y, r * 3, 0, 7); g.fill(); } }
  // a hangar on the left, the tower on the right
  g.fillStyle = '#8f9aa6'; g.fillRect(14, 120, 112, 34);
  g.fillStyle = '#b9c2cb'; g.beginPath(); g.moveTo(10, 122); g.quadraticCurveTo(70, 92, 130, 122); g.fill();
  g.fillStyle = '#2d5fa8'; g.fillRect(26, 128, 88, 26); g.fillStyle = 'rgba(0,0,0,.18)'; for (let k = 1; k < 5; k++) g.fillRect(26 + k * 17.6, 128, 1.5, 26);
  g.fillStyle = '#d9dde2'; g.fillRect(508, 62, 12, 92); g.fillRect(498, 140, 32, 14);
  g.fillStyle = '#c9ced5'; g.beginPath(); g.moveTo(494, 62); g.lineTo(534, 62); g.lineTo(528, 54); g.lineTo(500, 54); g.fill();
  const cab = g.createLinearGradient(0, 38, 0, 54); cab.addColorStop(0, '#9ef0ff'); cab.addColorStop(1, '#3aa8d8');
  g.fillStyle = cab; g.beginPath(); g.moveTo(492, 54); g.lineTo(536, 54); g.lineTo(540, 38); g.lineTo(488, 38); g.fill();
  g.fillStyle = '#3e434b'; g.fillRect(488, 34, 52, 4); g.fillRect(512, 22, 2, 12);
  g.fillStyle = '#ff3b30'; g.beginPath(); g.arc(513, 21, 2.2, 0, 7); g.fill();
  // an airliner on approach, landing lights on
  g.fillStyle = '#eef0f4'; g.beginPath(); g.ellipse(248, 98, 13, 2.6, -0.08, 0, 7); g.fill();
  g.fillRect(244, 93, 2, 10); g.beginPath(); g.moveTo(236, 99); g.lineTo(229, 92); g.lineTo(233, 92); g.lineTo(241, 98); g.fill();
  const ll = g.createRadialGradient(258, 100, 0, 258, 100, 12); ll.addColorStop(0, 'rgba(255,255,240,1)'); ll.addColorStop(0.2, 'rgba(255,250,220,.8)'); ll.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = ll; g.beginPath(); g.arc(258, 100, 12, 0, 7); g.fill();
  // the display team climbing away to the right, trailing smoke
  const trail = (x0, y0, cx, cy, x1, y1, col) => {
    for (const [w, a] of [[9, 0.25], [5, 0.5], [2.2, 0.95]]) { g.strokeStyle = col.replace('A', a); g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke(); }
    const ang = Math.atan2(y1 - cy, x1 - cx); g.save(); g.translate(x1, y1); g.rotate(ang); g.fillStyle = '#1c2f6e';
    g.beginPath(); g.moveTo(9, 0); g.lineTo(-6, -2); g.lineTo(-7, 0); g.lineTo(-6, 2); g.fill();
    g.beginPath(); g.moveTo(1, 0); g.lineTo(-4, -6); g.lineTo(-5, -6); g.lineTo(-3, 0); g.lineTo(-5, 6); g.lineTo(-4, 6); g.fill(); g.restore();
  };
  trail(170, 120, 300, 108, 408, 30, 'rgba(255,255,255,A)');
  trail(160, 128, 292, 116, 392, 52, 'rgba(255,112,40,A)'); trail(176, 112, 314, 100, 428, 14, 'rgba(255,112,40,A)');
  trail(150, 136, 282, 124, 372, 74, 'rgba(56,160,255,A)'); trail(184, 104, 326, 90, 450, 4, 'rgba(56,160,255,A)');
  // the ramp, as in every arena
  g.fillStyle = '#3b3d44'; g.beginPath(); g.moveTo(40, 212); g.lineTo(178, 212); g.quadraticCurveTo(205, 205, 222, 176); g.lineTo(222, 212); g.lineTo(240, 212); g.lineTo(240, 222); g.lineTo(40, 222); g.fill();
  g.fillStyle = '#ffcc1f'; g.beginPath(); g.moveTo(214, 186); g.lineTo(222, 176); g.lineTo(222, 186); g.fill();
  void R;
}
function arenaArt(id) {
  if (artCache[id]) return artCache[id];
  const c = document.createElement('canvas'); c.width = 600; c.height = 240; const g = c.getContext('2d');
  if (id === 'city') { cityArt(g); return (artCache[id] = c.toDataURL('image/jpeg', 0.88)); }
  if (id === 'air') { airArt(g); return (artCache[id] = c.toDataURL('image/jpeg', 0.88)); }
  let seed = id === 'snow' ? 7 : 3; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const snow = id === 'snow', W = 600, H = 240, hz = 160;
  const sky = g.createLinearGradient(0, 0, 0, hz);
  if (snow) { sky.addColorStop(0, '#1d58c4'); sky.addColorStop(0.6, '#7db6ee'); sky.addColorStop(1, '#e8f1fb'); }
  else { sky.addColorStop(0, '#2459bd'); sky.addColorStop(0.6, '#7fb2e8'); sky.addColorStop(1, '#f6d9b2'); }
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  const sun = g.createRadialGradient(470, 52, 0, 470, 52, 90); sun.addColorStop(0, 'rgba(255,250,235,1)'); sun.addColorStop(0.12, 'rgba(255,246,220,.95)'); sun.addColorStop(1, 'rgba(255,240,210,0)');
  g.fillStyle = sun; g.fillRect(0, 0, W, H);
  if (snow) {
    for (const [x0, w, h, rock] of [[-40, 260, 120, '#7d8ca3'], [150, 300, 150, '#6f7f97'], [380, 280, 112, '#8493a9'], [520, 200, 90, '#7a89a0']]) {
      const ax = x0 + w * (0.4 + R() * 0.2), ay = hz - h;
      g.fillStyle = rock; g.beginPath(); g.moveTo(x0, hz); g.lineTo(ax, ay); g.lineTo(x0 + w, hz); g.fill();
      g.fillStyle = '#f5f9fd'; g.beginPath(); g.moveTo(ax, ay); // the snowcap, with a ragged lower edge
      const L = ax - (ax - x0) * 0.45, Rr = ax + (x0 + w - ax) * 0.45, cy = ay + h * 0.45;
      g.lineTo(Rr, cy); for (let k = 1; k < 6; k++) { const x = Rr + (L - Rr) * k / 6; g.lineTo(x, cy + (k % 2 ? 14 : -6) + R() * 6); } g.lineTo(L, cy); g.fill();
      g.fillStyle = 'rgba(40,60,100,.18)'; g.beginPath(); g.moveTo(ax, ay); g.lineTo(x0 + w, hz); g.lineTo(ax + (x0 + w - ax) * 0.2, hz); g.fill();
    }
  } else {
    for (const [x0, w, h, col] of [[-30, 220, 70, '#c56a3c'], [170, 150, 96, '#b4532d'], [380, 260, 60, '#cf7a45'], [520, 140, 84, '#a94a2a']]) {
      g.fillStyle = col; g.beginPath(); g.moveTo(x0, hz); g.lineTo(x0 + 18, hz - h); g.lineTo(x0 + w - 18, hz - h); g.lineTo(x0 + w, hz); g.fill();
      g.fillStyle = 'rgba(255,220,170,.22)'; for (let k = 1; k < 4; k++) g.fillRect(x0 + 6 + k * 3, hz - h + k * h / 4, w - 12 - k * 6, 4);
      g.fillStyle = 'rgba(80,20,0,.2)'; g.beginPath(); g.moveTo(x0 + w * 0.55, hz - h); g.lineTo(x0 + w - 18, hz - h); g.lineTo(x0 + w, hz); g.lineTo(x0 + w * 0.6, hz); g.fill();
    }
  }
  const gr = g.createLinearGradient(0, hz, 0, H);
  if (snow) { gr.addColorStop(0, '#dfe9f5'); gr.addColorStop(1, '#f7fafd'); } else { gr.addColorStop(0, '#d9a56b'); gr.addColorStop(1, '#ecc48e'); }
  g.fillStyle = gr; g.fillRect(0, hz, W, H - hz);
  // the strip and the ramp
  g.fillStyle = snow ? 'rgba(150,175,210,.35)' : 'rgba(150,95,50,.3)'; g.beginPath(); g.moveTo(250, hz); g.lineTo(330, hz); g.lineTo(470, H); g.lineTo(160, H); g.fill();
  g.fillStyle = '#3b3d44'; g.beginPath(); g.moveTo(40, 212); g.lineTo(178, 212); g.quadraticCurveTo(205, 205, 222, 176); g.lineTo(222, 212); g.lineTo(240, 212); g.lineTo(240, 222); g.lineTo(40, 222); g.fill();
  g.fillStyle = '#ffcc1f'; g.beginPath(); g.moveTo(214, 186); g.lineTo(222, 176); g.lineTo(222, 186); g.fill();
  if (snow) {
    const BUL = ['#ff3b30', '#ffd60a', '#30d158', '#0a84ff'];
    for (let k = 0; k < 13; k++) { const x = 48 + k * 13.5, y = k < 10 ? 207 : 207 - (k - 9) * 8; g.fillStyle = BUL[k % 4]; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); }
    for (const [x, y, sc] of [[60, 168, 1], [92, 176, 0.8], [522, 176, 1.1], [560, 168, 0.9], [355, 162, 0.55], [395, 164, 0.6], [130, 160, 0.5]]) {
      for (let k = 0; k < 3; k++) {
        const w = (26 - k * 6) * sc, top = y - (26 + k * 14) * sc, base = y - k * 12 * sc;
        g.fillStyle = '#245a36'; g.beginPath(); g.moveTo(x - w, base); g.lineTo(x, top); g.lineTo(x + w, base); g.fill();
        g.fillStyle = '#f2f6fb'; g.beginPath(); g.moveTo(x - w * 0.55, base - (base - top) * 0.45); g.lineTo(x, top); g.lineTo(x + w * 0.55, base - (base - top) * 0.45); g.fill();
      }
    }
    // a snowman by the strip
    g.fillStyle = '#ffffff'; for (const [y, r] of [[200, 15], [180, 11], [164, 8]]) { g.beginPath(); g.arc(470, y, r, 0, 7); g.fill(); }
    g.fillStyle = '#1c1d22'; g.fillRect(463, 147, 14, 10); g.fillRect(459, 156, 22, 3); g.fillStyle = '#ff7a12'; g.beginPath(); g.moveTo(470, 163); g.lineTo(482, 165); g.lineTo(470, 167); g.fill();
    g.fillStyle = '#d8202c'; g.fillRect(461, 171, 18, 5);
    g.fillStyle = '#fff'; for (let k = 0; k < 70; k++) { g.globalAlpha = 0.5 + R() * 0.5; g.beginPath(); g.arc(R() * W, R() * H, 0.8 + R() * 2.2, 0, 7); g.fill(); }
    g.globalAlpha = 1;
  } else {
    for (const [x, y, sc] of [[80, 196, 1], [540, 204, 1.2], [120, 175, 0.6], [440, 172, 0.55]]) {
      g.fillStyle = '#4f8236'; const rr = 7 * sc;
      g.fillRect(x - rr / 2, y - 52 * sc, rr, 52 * sc); g.fillRect(x - 20 * sc, y - 34 * sc, 5 * sc, 16 * sc); g.fillRect(x - 20 * sc, y - 22 * sc, 17 * sc, 5 * sc);
      g.fillRect(x + 13 * sc, y - 42 * sc, 5 * sc, 18 * sc); g.fillRect(x + 3 * sc, y - 28 * sc, 15 * sc, 5 * sc);
    }
    for (const [x, col] of [[452, '#2f74c0'], [470, '#d8302a'], [488, '#2f74c0']]) { g.fillStyle = col; g.fillRect(x, 186, 14, 20); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x, 192, 14, 2); g.fillRect(x, 199, 14, 2); }
  }
  return (artCache[id] = c.toDataURL('image/jpeg', 0.86));
}

export function createUI(h) {
  const el = {
    load: $('load'), loadBar: $('loadBar'), loadTxt: $('loadTxt'),
    garage: $('garage'), hud: $('hud'), results: $('results'), count: $('count'),
    gCash: $('gCash'), gBest: $('gBest'), upList: $('upList'), carView: $('carView'), carCard: $('carCard'),
    bDrive: $('bDrive'), bSound: $('bSound'), bMusic: $('bMusic'), bTime: $('bTime'), panel: $('gPanel'),
    hDist: $('hDist'), hDistLab: $('hDistLab'), hSpd: $('hSpd'), hDmg: $('hDmg'), hDmgBar: $('hDmgBar'), hCash: $('hCash'),
    bEnd: $('bEnd'), bNitro: $('bNitro'), bBack: $('bBack'), bFwd: $('bFwd'), trick: $('trick'), hint: $('hint'),
    rTitle: $('rTitle'), rSub: $('rSub'), rDist: $('rDist'), rRows: $('rRows'), rMul: $('rMul'), rTotal: $('rTotal'),
    bGarage: $('bGarage'), bAgain: $('bAgain'), flash: $('flash'), fade: $('fade'),
    goalList: $('goalList'), goal: $('goal'), goalTxt: $('goalTxt'), goalCash: $('goalCash'),
    vig: $('vig'), vigB: $('vigB'), vigR: $('vigR'), spd: $('spd'), paintBox: $('paintBox'),
    replay: $('replay'), bReplay: $('bReplay'), rpSlow: $('rpSlow'), rpCam: $('rpCam'), rpTc: $('rpTc'),
    bShot: $('bShot'), shot: $('shot'), shotImg: $('shotImg'), bShotBack: $('bShotBack'), bShare: $('bShare'),
    boostList: $('boostList'), hBoost: $('hBoost'), bArena: $('bArena'), arenas: $('arenas'), arenaList: $('arenaList'),
    bSet: $('bSet'), settings: $('settings'), setList: $('setList'),
    bGift: $('bGift'), gift: $('gift'), gBox: $('gBox'), gRew: $('gRew'), gConf: $('gConf'), gTitle: $('gTitle'), bGiftOk: $('bGiftOk'),
  };
  // speed-line frames: thin streaks round the screen edge, cycled to flicker
  const spdI = [...el.spd.children];
  spdI.forEach((d, i) => { d.style.backgroundImage = `url(${speedLines(7 + i * 131)})`; });
  const fxv = { spd: -1, b: -1, r: -1, i: 0, t: 0 };
  const setO = (node, key, v) => { if (Math.abs(fxv[key] - v) > 0.008 || (v === 0 && fxv[key] !== 0)) { fxv[key] = v; node.style.opacity = v.toFixed(3); } };
  let tab = 'up', carIdx = 0, save = null, paintSel = null;
  // fade the bottom of the result rows while more of them are hidden below
  const moreRows = () => { const r = el.rRows; r.classList.toggle('more', r.scrollTop + r.clientHeight < r.scrollHeight - 4); };
  el.rRows.addEventListener('scroll', moreRows, { passive: true });

  $('icoCoin').innerHTML = ICON.coin;
  el.bBack.innerHTML = ICON.back + '<span>BACK</span>';
  el.bFwd.innerHTML = ICON.fwd + '<span>FWD</span>';
  el.bNitro.insertAdjacentHTML('afterbegin', ICON.nitro);
  el.bReplay.innerHTML = ICON.replay + '<span>REPLAY</span>';
  el.bGarage.innerHTML = ICON.garage + '<span>GARAGE</span>';
  el.bShot.firstElementChild.innerHTML = ICON.share + 'SHARE';

  const tap = (b, fn) => b.addEventListener('click', e => { e.preventDefault(); fn(); });
  const deny = b => { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); };
  document.querySelectorAll('.tab').forEach(b => tap(b, () => { tab = b.dataset.tab; h.click(); paintSel = null; if (tab === 'car') carIdx = Math.max(0, CARS.findIndex(c => c.id === save.car)); render(); }));
  tap(el.bDrive, () => h.drive());
  tap(el.bSound, () => h.toggleSound());
  tap(el.bMusic, () => h.toggleMusic());
  tap(el.bTime, () => h.toggleTime());
  const stepCar = d => { carIdx = (carIdx + d + CARS.length) % CARS.length; paintSel = null; h.swoosh(); render(); };
  tap($('cPrev'), () => stepCar(-1));
  tap($('cNext'), () => stepCar(1));
  tap(el.bEnd, () => h.endRun());
  tap(el.bGarage, () => h.garage());
  tap(el.bAgain, () => h.again());
  tap(el.bReplay, () => h.replay());
  // the crash photo: a share card to send to friends (the system share sheet where there is one, else a download)
  const shot = { file: null, url: '', text: '', canShare: false, open: false, n: 0 };
  const thumb = document.createElement('canvas'); thumb.width = 160; thumb.height = 150;
  const closeShot = () => {
    if (!shot.open) return;
    shot.open = false; el.shot.classList.remove('on');
    setTimeout(() => { if (!shot.open) el.shot.classList.add('hidden'); }, 260);
  };
  tap(el.bShot, () => h.share());
  tap(el.bShotBack, () => { h.click(); closeShot(); });
  el.shot.addEventListener('click', e => { if (e.target === el.shot) closeShot(); });
  tap(el.bShare, async () => {
    if (!shot.file) return;
    h.click();
    if (shot.canShare) { try { await navigator.share({ files: [shot.file], title: 'Ramp Wreck', text: shot.text }); } catch (e) { /* closed or not allowed */ } return; }
    const a = document.createElement('a'); a.href = shot.url; a.download = shot.file.name; document.body.appendChild(a); a.click(); a.remove();
  });
  el.replay.addEventListener('pointerdown', e => { e.preventDefault(); h.skipReplay(); });
  // the arena picker
  const ar = { open: false };
  const closeArenas = () => {
    if (!ar.open) return;
    ar.open = false; el.arenas.classList.remove('on');
    setTimeout(() => { if (!ar.open) el.arenas.classList.add('hidden'); }, 260);
  };
  function renderArenas() {
    el.arenaList.innerHTML = ARENAS.map(a => {
      const open = arenaOpen(a, save.best), sel = save.arena === a.id, k = Math.min(1, save.best / Math.max(1, a.unlock));
      const lock = open ? '' : `<span class="alock">${ICON.lock}<b>Jump ${a.unlock} m to unlock</b><span class="abar"><i style="width:${(k * 100).toFixed(1)}%"></i></span><small>Best ${Math.round(save.best)} m</small></span>`;
      const go = sel ? `<span class="ago here">${ICON.check}HERE</span>` : open ? '<span class="ago">GO</span>' : `<span class="ago no">${ICON.lock}</span>`;
      return `<button class="acard ${sel ? 'sel' : ''} ${open ? '' : 'lock'}" data-id="${a.id}"><span class="art" style="background-image:url(${arenaArt(a.id)})"></span>${lock}<span class="ainfo"><span class="amid"><b class="an">${a.name}</b><span class="ad">${a.info}</span></span>${go}</span></button>`;
    }).join('');
    el.arenaList.querySelectorAll('.acard').forEach(b => tap(b, () => {
      const id = b.dataset.id;
      if (id === save.arena) { h.click(); closeArenas(); return; }
      if (h.arena(id) === false) deny(b); else closeArenas();
    }));
  }
  tap(el.bArena, () => { if (h.openArenas() === false) return; renderArenas(); ar.open = true; el.arenas.classList.remove('hidden'); requestAnimationFrame(() => el.arenas.classList.add('on')); });
  tap($('bArenaX'), () => { h.click(); closeArenas(); });
  el.arenas.addEventListener('click', e => { if (e.target === el.arenas) { h.click(); closeArenas(); } });
  // the settings sheet
  const st = { open: false, armT: null };
  const canBuzz = typeof navigator.vibrate === 'function';
  const GFX_INFO = { auto: 'Sharp, with glow. Steps down by itself if your device struggles', fast: 'Smoother on older phones: no glow, lower resolution', best: 'Full resolution and glow, always' };
  const closeSettings = () => {
    if (!st.open) return;
    st.open = false; el.settings.classList.remove('on'); clearTimeout(st.armT);
    setTimeout(() => { if (!st.open) el.settings.classList.add('hidden'); }, 260);
  };
  function renderSettings() {
    const tog = (k, on) => `<button class="tog ${on ? 'on' : ''}" data-k="${k}" aria-label="${k}" aria-pressed="${on}"><i></i></button>`;
    const row = (ic, icon, name, info, right) => `<div class="srow"><div class="uic ic-s-${ic}">${icon}</div><span class="smid"><b>${name}</b><small>${info}</small></span>${right}</div>`;
    el.setList.innerHTML = [
      row('sound', ICON.sound, 'Sound effects', 'Engines, crashes and the crowd', tog('muted', !save.muted)),
      row('music', ICON.music, 'Music', 'The garage and race tunes', tog('music', save.music)),
      canBuzz ? row('buzz', ICON.buzz, 'Vibration', 'Buzz on big hits and explosions', tog('haptics', save.haptics !== false)) : '',
      row('shake', ICON.shake, 'Camera shake', 'The screen jolts on impacts', tog('shake', save.shake !== false)),
      `<div class="srow col"><div class="shead"><div class="uic ic-s-gfx">${ICON.gfx}</div><span class="smid"><b>Graphics</b><small>${GFX_INFO[save.gfx] || GFX_INFO.auto}</small></span></div>
        <div class="seg">${['auto', 'fast', 'best'].map(g => `<button data-g="${g}" class="${save.gfx === g ? 'on' : ''}">${g[0].toUpperCase() + g.slice(1)}</button>`).join('')}</div></div>`,
      row('reset', ICON.reset, 'Start over', 'Erase all cash, cars and records', '<button class="sreset" id="bReset">Reset</button>'),
      '<p class="sfoot">Ramp Wreck · 3D by three.js · physics by Rapier · fonts Lilita One and Barlow (SIL Open Font License)</p>',
    ].join('');
    el.setList.querySelectorAll('.tog').forEach(b => tap(b, () => {
      const k = b.dataset.k, on = !b.classList.contains('on');
      h.setting(k, k === 'muted' ? !on : on); renderSettings();
    }));
    el.setList.querySelectorAll('.seg button').forEach(b => tap(b, () => { if (save.gfx !== b.dataset.g) { h.setting('gfx', b.dataset.g); renderSettings(); } }));
    const rb = $('bReset');
    tap(rb, () => {
      if (rb.classList.contains('armed')) { clearTimeout(st.armT); h.reset(); return; }
      h.click(); rb.classList.add('armed'); rb.textContent = 'Tap again to erase';
      clearTimeout(st.armT); st.armT = setTimeout(() => { rb.classList.remove('armed'); rb.textContent = 'Reset'; }, 3500);
    });
  }
  tap(el.bSet, () => { if (h.openSettings() === false) return; renderSettings(); st.open = true; el.settings.classList.remove('hidden'); requestAnimationFrame(() => el.settings.classList.add('on')); });
  tap($('bSetX'), () => { h.click(); closeSettings(); });
  el.settings.addEventListener('click', e => { if (e.target === el.settings) { h.click(); closeSettings(); } });
  // the free gift: a chip under the arena button counts down, then wobbles; tapping it opens the box
  const gf = { open: false, timers: [], g: null };
  const later = (ms, fn) => gf.timers.push(setTimeout(fn, ms));
  const clock = ms => { const t = Math.ceil(ms / 1000), hh = Math.floor(t / 3600), mm = Math.floor(t / 60) % 60, ss = t % 60; return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`; };
  function renderGift() {
    if (!save) return;
    const show = save.runs >= 1, left = save.giftAt - Date.now(), ready = left <= 0;
    el.bGift.classList.toggle('hidden', !show);
    if (!show) return;
    const html = ready ? `${ICON.gift}<span>FREE GIFT</span>` : `${ICON.gift}<span>${clock(left)}</span>`;
    if (el.bGift.innerHTML !== html) el.bGift.innerHTML = html;
    el.bGift.classList.toggle('ready', ready);
  }
  setInterval(() => { if (!el.garage.classList.contains('hidden')) renderGift(); }, 1000);
  const confetti = () => {
    const cols = ['#ff4f9a', '#ffd54a', '#52c6ff', '#7ee8a0', '#ff7d2c', '#b994ff', '#ffffff'];
    let html = '';
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2, d = 90 + Math.random() * 130;
      html += `<i style="--x:${(Math.cos(a) * d).toFixed(0)}px;--y:${(Math.sin(a) * d * 0.8 - 60).toFixed(0)}px;--r:${(Math.random() * 900 - 450).toFixed(0)}deg;--c:${cols[i % cols.length]};--d:${(Math.random() * 0.12).toFixed(2)}s"></i>`;
    }
    el.gConf.innerHTML = html;
  };
  function openGift() {
    const g = h.openGift();
    if (!g) { deny(el.bGift); return; }
    gf.open = true; gf.g = g; gf.timers.forEach(clearTimeout); gf.timers = [];
    el.gift.classList.remove('open', 'done'); el.gConf.innerHTML = ''; el.gTitle.textContent = 'FREE GIFT!';
    el.gBox.classList.remove('wob'); void el.gBox.offsetWidth;
    if (g.boost) {
      const b = BOOSTS.find(x => x.id === g.boost);
      el.gRew.innerHTML = `<div class="gbig ic-b-${b.id}">${ICON['b_' + b.id]}</div><b>${b.name}</b><small>Free boost, ready for your next run</small>`;
    } else el.gRew.innerHTML = `<div class="gcash">${ICON.coin}<span id="gAmt">$0</span></div>${g.mult > 1 ? `<div class="glucky">×${g.mult} BONUS!</div>` : ''}`;
    el.gift.classList.remove('hidden'); requestAnimationFrame(() => el.gift.classList.add('on'));
    later(450, () => el.gBox.classList.add('wob'));
    [520, 690, 860, 1100, 1300, 1500].forEach(t => later(t, () => h.tick()));
    later(1800, () => {
      el.gift.classList.add('open'); confetti(); h.giftPop(); el.gTitle.textContent = g.boost ? 'FREE BOOST!' : { 3: 'JACKPOT!', 2: 'BIG GIFT!', 1.5: 'NICE ONE!' }[g.mult] || 'FREE GIFT!';
      if (!g.boost) { // the cash counts up
        const amt = $('gAmt'), t0 = performance.now(), dur = 750;
        const step = () => { const k = Math.min(1, (performance.now() - t0) / dur), e = 1 - (1 - k) ** 3; amt.textContent = fmt(g.cash * e); if (k < 1 && gf.open) requestAnimationFrame(step); };
        requestAnimationFrame(step);
      }
    });
    later(2500, () => el.gift.classList.add('done'));
  }
  function closeGift() {
    if (!gf.open) return;
    gf.open = false; gf.timers.forEach(clearTimeout); gf.timers = [];
    el.gift.classList.remove('on');
    setTimeout(() => { if (!gf.open) { el.gift.classList.add('hidden'); el.gift.classList.remove('open', 'done'); el.gConf.innerHTML = ''; } }, 260);
    h.giftDone(gf.g); gf.g = null; renderGift();
  }
  tap(el.bGift, () => { if (el.bGift.classList.contains('ready')) openGift(); else { h.click(); deny(el.bGift); } });
  tap(el.bGiftOk, () => closeGift());
  // swipe between cars
  let sx = null;
  el.carView.addEventListener('pointerdown', e => { sx = e.clientX; });
  el.carView.addEventListener('pointerup', e => { if (sx === null) return; const d = e.clientX - sx; sx = null; if (Math.abs(d) > 50) stepCar(d < 0 ? 1 : -1); });

  // hold-to-use buttons that work with several fingers at once
  const hold = (b, on, off) => {
    const ids = new Set();
    b.addEventListener('pointerdown', e => { e.preventDefault(); ids.add(e.pointerId); try { b.setPointerCapture(e.pointerId); } catch (x) { /* old browsers */ } b.classList.add('on'); on(); });
    const up = e => { if (!ids.delete(e.pointerId)) return; if (!ids.size) { b.classList.remove('on'); off(); } };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, up);
    b.addEventListener('contextmenu', e => e.preventDefault());
  };
  hold(el.bNitro, () => h.input('nitro', true), () => h.input('nitro', false));
  hold(el.bBack, () => h.input('back', true), () => h.input('back', false));
  hold(el.bFwd, () => h.input('fwd', true), () => h.input('fwd', false));

  function renderUps() {
    el.upList.innerHTML = UPS.map(u => {
      const l = save.up[u.id], max = l >= u.max, cost = max ? 0 : upCost(u, l), can = !max && save.cash >= cost;
      const pips = Array.from({ length: u.max }, (_, i) => `<i class="${i < l ? 'f' : ''}"></i>`).join('');
      return `<div class="up"><div class="uic ic-${u.id}">${ICON[u.id]}</div>
        <div class="umid"><div class="un">${u.name}<span>${max ? 'MAX' : `Lv ${l}`}</span></div><div class="pips">${pips}</div><div class="ui">${u.info(l)}${max ? '' : ` → <b>${u.info(l + 1)}</b>`}</div></div>
        <button class="buy ${can ? '' : 'no'} ${max ? 'max' : ''}" data-up="${u.id}">${max ? 'MAX' : fmt(cost)}</button></div>`;
    }).join('');
    el.upList.querySelectorAll('.buy').forEach(b => tap(b, () => h.buyUp(b.dataset.up)));
  }
  function renderBoosts() {
    el.boostList.innerHTML = BOOSTS.map(b => {
      const on = save.armed.includes(b.id), cost = boostCost(b, save.best), can = save.cash >= cost;
      return `<div class="up bst ${on ? 'armed' : ''}"><div class="uic ic-b-${b.id}">${ICON['b_' + b.id]}</div>
        <div class="umid"><div class="un">${b.name}</div><div class="ui">${b.info}</div></div>
        <button class="buy ${on ? 'armd' : can ? '' : 'no'}" data-b="${b.id}" aria-label="${on ? 'Sell back ' + b.name : 'Buy ' + b.name}">${on ? ICON.check + 'ARMED' : fmt(cost)}</button></div>`;
    }).join('') + `<div class="gnote">Boosts last one run. Tap <b>ARMED</b> to sell one back.</div>`;
    el.boostList.querySelectorAll('.buy').forEach(b => tap(b, () => { if (h.boost(b.dataset.b) === false) deny(b); }));
  }
  const GOAL_COL = { jump: 'goal', flips: 'goal2', smash: 'goal', air: 'goal3', speed: 'goal2', wreck: 'goal2', boom: 'goal', eject: 'goal3', land: 'goal3', pins: 'goal2', strike: 'goal', rings: 'goal3', gold: 'goal', target: 'goal2', bull: 'goal' };
  function renderGoals() {
    const list = save.ms.active.map(k => missionInfo(save.ms, k));
    el.goalList.innerHTML = list.map(m => `<div class="gl"><div class="uic ic-${GOAL_COL[m.kind] || 'goal'}">${ICON['goal_' + m.kind] || ''}</div>
      <div class="gt">${m.text}<small>GOAL ${m.tier + 1}</small></div><div class="gr">+${fmt(m.reward)}</div></div>`).join('')
      + `<div class="gnote">${list.length ? 'Finish goals during a run to earn the cash.' : 'Every goal done. Legend!'}</div>`;
  }
  function stat(name, v) { return `<div class="st"><span>${name}</span><div class="sb"><i style="width:${Math.round(Math.min(1, v) * 100)}%"></i></div></div>`; }
  function renderCar() {
    const c = CARS[carIdx], own = save.owned.includes(c.id), sel = save.car === c.id, can = save.cash >= c.price;
    const cur = save.paint[c.id] || 'stock', pv = paintSel || cur, P = paintById(pv), pOwn = save.paints.includes(pv);
    // the main button buys the car first, then a paint being tried on, else selects
    const buyPaint = own && !pOwn, pCan = save.cash >= P.price;
    const cls = buyPaint ? (pCan ? 'buyc' : 'no') : sel ? 'sel' : own ? '' : can ? 'buyc' : 'no';
    const txt = buyPaint ? `Buy paint ${fmt(P.price)}` : sel ? 'Driving' : own ? 'Select' : `Buy ${fmt(c.price)}`;
    el.carCard.innerHTML = `<div class="cn">${c.name}<span class="mul">×${c.mult} cash</span></div>
      <div class="stats">${stat('Speed', c.speed / 44)}${stat('Accel', c.acc / 12)}${stat('Weight', c.mass / 2600)}</div>
      <div class="dots">${CARS.map((x, i) => `<i class="${i === carIdx ? 'on' : ''} ${save.owned.includes(x.id) ? 'own' : ''}"></i>`).join('')}</div>
      <button class="cbtn ${cls}" id="cBtn">${txt}</button>`;
    const btn = $('cBtn');
    tap(btn, () => {
      if (buyPaint) { const was = paintSel; paintSel = null; if (!h.paintCar(c.id, pv)) { paintSel = was; deny(btn); } return; }
      if (sel) return;
      if (own) h.selectCar(c.id);
      else { const was = paintSel; h.buyCar(c.id); if (save.owned.includes(c.id) && was && save.paints.includes(was)) { paintSel = null; h.paintCar(c.id, was); } }
    });
    const st = pOwn ? (own ? (pv === cur ? '<em>✓ On your car</em>' : '') : '<em class="dim">Buy the car to paint it</em>') : `<em class="cost">${fmt(P.price)}</em>`;
    el.paintBox.innerHTML = `<div class="plab"><span>PAINT</span><b>${P.name}</b>${st}</div>
      <div class="sws">${PAINTS.map(p => `<button class="sw ${p.id === pv ? 'on' : ''} ${save.paints.includes(p.id) ? '' : 'lock'}" data-p="${p.id}" aria-label="${p.name}" style="background:${swatchBg(p, c.paint)}"></button>`).join('')}</div>`;
    el.paintBox.querySelectorAll('.sw').forEach(b => tap(b, () => {
      const id = b.dataset.p;
      if (own && save.paints.includes(id)) { paintSel = null; if (id !== cur) h.paintCar(c.id, id); else { h.click(); render(); } return; }
      paintSel = id === cur ? null : id; h.click(); render();
    }));
    h.previewCar(c.id, pv);
  }
  function render() {
    if (!save) return;
    el.gCash.textContent = fmt(save.cash);
    el.gBest.textContent = `${Math.round(save.best)} m`;
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    el.upList.classList.toggle('hidden', tab !== 'up'); el.carView.classList.toggle('hidden', tab !== 'car'); el.goalList.classList.toggle('hidden', tab !== 'goal');
    el.boostList.classList.toggle('hidden', tab !== 'boost'); el.paintBox.classList.toggle('hidden', tab !== 'car');
    if (tab === 'up') { renderUps(); h.previewCar(null); } else if (tab === 'goal') { renderGoals(); h.previewCar(null); } else if (tab === 'boost') { renderBoosts(); h.previewCar(null); } else renderCar();
    // the boosts waiting for the next run ride along on the DRIVE button
    const chips = BOOSTS.filter(b => save.armed.includes(b.id)).map(b => `<i class="ic-b-${b.id}">${ICON['b_' + b.id]}</i>`).join('');
    el.bDrive.innerHTML = 'DRIVE' + (chips ? `<span class="dchips">${chips}</span>` : '');
    el.bSound.innerHTML = save.muted ? ICON.soundOff : ICON.sound;
    el.bMusic.innerHTML = save.music ? ICON.music : ICON.musicOff;
    el.bSound.classList.toggle('off', save.muted); el.bMusic.classList.toggle('off', !save.music);
    el.bTime.innerHTML = ICON[save.time] || ICON.day;
    el.bSet.innerHTML = ICON.gear;
    renderGift();
    el.bArena.innerHTML = `${ICON.mtn}<span>${arenaById(save.arena).name}</span><i class="chev"></i>`;
    el.bArena.classList.toggle('new', !!save.newArena);
  }

  let trickT = null, countT = null, goalT = null;
  return {
    el,
    loading(f, txt) { el.loadBar.parentNode.classList.remove('ind'); el.loadBar.style.width = `${Math.round(f * 100)}%`; if (txt) el.loadTxt.textContent = txt; },
    hideLoading() { el.load.classList.add('gone'); setTimeout(() => { el.load.remove(); clearInterval(window.__tips); }, 700); },
    loadError(msg) { el.loadTxt.textContent = msg; el.load.classList.add('err'); },
    show(state) {
      el.garage.classList.toggle('hidden', state !== 'garage');
      el.hud.classList.toggle('hidden', state !== 'run' && state !== 'countdown');
      el.results.classList.toggle('hidden', state !== 'results');
      if (state !== 'results') closeShot();
      if (state !== 'garage') { closeArenas(); closeSettings(); closeGift(); }
      // replay: letterbox bars slide in once the overlay is showing
      el.replay.classList.toggle('hidden', state !== 'replay');
      if (state === 'replay') { el.rpSlow.classList.remove('on'); requestAnimationFrame(() => requestAnimationFrame(() => el.replay.classList.add('on'))); }
      else el.replay.classList.remove('on');
      if (state !== 'countdown') el.count.classList.add('hidden');
      if (state === 'garage') { tab = tab || 'up'; render(); }
      if (state === 'countdown') { el.bEnd.classList.add('hidden'); el.trick.className = 'trick'; el.goal.classList.remove('show'); }
      el.vig.classList.toggle('on', state === 'run' || state === 'countdown' || state === 'results' || state === 'replay');
      if (state !== 'run') this.speedFx(0, 0, 0);
    },
    // speed lines (0..1), nitro glow (0..1) and red hit flash (0..1)
    speedFx(sp, boost, hurt) {
      const a = Math.min(0.9, sp * 0.55 + boost * 0.5);
      setO(el.spd, 'spd', a); setO(el.vigB, 'b', Math.min(1, boost * 0.85)); setO(el.vigR, 'r', Math.min(1, hurt * hurt * 1.1));
      const now = performance.now();
      if (a > 0.01 && now - fxv.t > 50) {
        fxv.t = now; const k = (fxv.i + 1 + (Math.random() < 0.5 ? 1 : 0)) % 3;
        spdI[fxv.i].style.opacity = 0; spdI[k].style.opacity = 1; fxv.i = k;
      }
    },
    render(s) { save = s; render(); },
    flashCash() { el.gCash.parentElement.classList.remove('bump'); void el.gCash.offsetWidth; el.gCash.parentElement.classList.add('bump'); },
    deny(btn) { deny(btn || el.bDrive); },
    // panel rectangle, so the 3D view can keep the car clear of it
    panelRect() { return el.garage.classList.contains('hidden') ? null : el.panel.getBoundingClientRect(); },
    hud(d) {
      el.hDist.textContent = Math.max(0, Math.round(d.dist));
      el.hDistLab.textContent = d.landed ? 'JUMP' : 'DISTANCE';
      el.hSpd.textContent = `${Math.round(d.speed * 3.6)} km/h`;
      el.hDmg.textContent = `${Math.round(d.dmg)}%`;
      el.hDmgBar.style.width = `${Math.min(100, d.dmg)}%`;
      el.hCash.textContent = fmt(d.cash);
      el.bNitro.style.setProperty('--f', d.fuel.toFixed(3));
      el.bNitro.classList.toggle('empty', d.fuel <= 0.001);
      el.bEnd.classList.toggle('hidden', !d.canEnd);
    },
    countdown(n) {
      el.count.classList.remove('hidden');
      el.count.textContent = n > 0 ? String(n) : 'GO!';
      el.count.className = 'count ' + (n > 0 ? '' : 'go');
      void el.count.offsetWidth; el.count.classList.add('cpop');
      clearTimeout(countT);
      if (n <= 0) countT = setTimeout(() => el.count.classList.add('hidden'), 700);
    },
    trick(txt, cls = '') {
      el.trick.textContent = txt; el.trick.className = 'trick ' + cls;
      void el.trick.offsetWidth; el.trick.classList.add('show');
      clearTimeout(trickT); trickT = setTimeout(() => el.trick.classList.remove('show'), 1300);
    },
    goal(text, reward) {
      el.goalTxt.textContent = text; el.goalCash.textContent = `+${fmt(reward)}`;
      el.goal.classList.remove('show'); void el.goal.offsetWidth; el.goal.classList.add('show');
      clearTimeout(goalT); goalT = setTimeout(() => el.goal.classList.remove('show'), 2600);
    },
    // boost chips under the run's cash: lit while the boost is still to come, dimmed once it is used
    hudBoosts(list) {
      el.hBoost.innerHTML = BOOSTS.filter(b => list.includes(b.id)).map(b => `<i class="ic-b-${b.id}" data-b="${b.id}">${ICON['b_' + b.id]}<em></em></i>`).join('');
    },
    boostState(id, used, badge = '') {
      const c = el.hBoost.querySelector(`[data-b="${id}"]`);
      if (!c) return;
      if (used !== null) c.classList.toggle('used', used);
      const em = c.querySelector('em'); em.textContent = badge; em.classList.toggle('on', !!badge);
      c.classList.remove('kick'); void c.offsetWidth; c.classList.add('kick');
    },
    hint(txt) { el.hint.textContent = txt || ''; el.hint.classList.toggle('hidden', !txt); },
    flash(a = 0.6) { el.flash.style.transition = 'none'; el.flash.style.opacity = a; void el.flash.offsetWidth; el.flash.style.transition = 'opacity .5s'; el.flash.style.opacity = 0; },
    fade(on) { el.fade.classList.toggle('on', on); },
    get shotOpen() { return shot.open; },
    get sheetOpen() { return ar.open || st.open || gf.open; },
    closeSheets() { closeArenas(); closeSettings(); if (el.gift.classList.contains('done')) closeGift(); },
    get giftOpen() { return gf.open; },
    closeShot,
    // show the share card (a canvas): it becomes a JPEG file for the share sheet
    openShot(card, text) {
      shot.open = true; shot.file = null; shot.text = text;
      el.bShare.disabled = true; el.shotImg.removeAttribute('src');
      el.shot.classList.remove('hidden'); requestAnimationFrame(() => requestAnimationFrame(() => { if (shot.open) el.shot.classList.add('on'); }));
      card.toBlob(b => {
        if (!b) return;
        if (shot.url) URL.revokeObjectURL(shot.url);
        shot.url = URL.createObjectURL(b); el.shotImg.src = shot.url;
        shot.file = new File([b], 'ramp-wreck.jpg', { type: 'image/jpeg' });
        try { shot.canShare = !!(navigator.canShare && navigator.canShare({ files: [shot.file] })); } catch (e) { shot.canShare = false; }
        el.bShare.innerHTML = shot.canShare ? ICON.share + 'SHARE' : ICON.save + 'SAVE';
        el.bShare.disabled = false;
      }, 'image/jpeg', 0.9);
    },
    replaySlow(on) { if (on !== el.rpSlow.classList.contains('on')) el.rpSlow.classList.toggle('on', on); },
    // the chopper cam's viewfinder, with a running timecode (minutes, seconds, frames)
    replayCam(on, secs = 0) {
      if (on !== el.rpCam.classList.contains('on')) el.rpCam.classList.toggle('on', on);
      if (!on) return;
      const f = Math.floor(secs * 25), tc = [Math.floor(f / 1500), Math.floor(f / 25) % 60, f % 25].map(n => String(n).padStart(2, '0')).join(':');
      if (el.rpTc.textContent !== tc) el.rpTc.textContent = tc;
    },
    results(r) {
      el.rTitle.textContent = r.title; el.rSub.textContent = r.sub || '';
      el.results.classList.toggle('record', !!r.record);
      el.rDist.textContent = '0';
      el.rRows.classList.toggle('dense', r.rows.length > 7);
      el.rRows.scrollTop = 0;
      el.rRows.innerHTML = r.rows.map((x, i) => `<div class="row ${x[3] === 'goal' ? 'goalrow' : x[3] === 'unlock' ? 'unlockrow' : ''}" style="animation-delay:${0.15 + i * 0.09}s"><span>${x[3] === 'unlock' ? ICON.mtn : ''}${x[0]}</span><em>${x[1]}</em><b>${x[2] == null ? '' : fmt(x[2])}</b></div>`).join('');
      el.rMul.innerHTML = r.mults.map(m => `<span>${m}</span>`).join('');
      requestAnimationFrame(moreRows);
      el.rTotal.textContent = '$0';
      el.bReplay.classList.toggle('hidden', !r.replay);
      el.bReplay.classList.toggle('glow', !!r.big);
      // the photo pops onto its button with a camera click
      el.bShot.classList.toggle('hidden', !r.shot); el.bShot.classList.remove('pop');
      if (r.shot) {
        drawCover(thumb, r.shot); el.bShot.style.backgroundImage = `url(${thumb.toDataURL('image/jpeg', 0.85)})`;
        void el.bShot.offsetWidth; el.bShot.classList.add('pop');
        const n = ++shot.n; setTimeout(() => { if (n === shot.n && !el.results.classList.contains('hidden')) h.shutter(); }, 850);
      }
      if (r.record) confettiRain();
      const t0 = performance.now(), dur = 1300 + Math.min(900, r.total * 2);
      let lastTick = 0;
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / dur), e = 1 - (1 - k) ** 3;
        el.rDist.textContent = Math.round(r.dist * Math.min(1, k * 1.6));
        el.rTotal.textContent = fmt(r.total * e);
        if (k < 1) { if (performance.now() - lastTick > 70) { lastTick = performance.now(); h.tick(); } requestAnimationFrame(step); } else h.counted();
      };
      setTimeout(() => requestAnimationFrame(step), 450);
    },
  };
}
