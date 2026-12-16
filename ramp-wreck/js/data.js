// Game data: upgrades, cars, props, economy and the save file.

export const GRAVITY = 12; // a bit stronger than Earth so jumps feel punchy

export const nitroTime = l => 1.2 + l * 0.45;
// tower: drop-in height before the runway; kick: kicker lip height; angle: lip angle
export const rampSpec = l => ({ tower: l ? 4 + l * 4 : 0, kick: 2.6 + l * 0.85, angle: (25 + l * 1.3) * Math.PI / 180 });

export const UPS = [
  { id: 'engine', name: 'Engine', max: 10, base: 60, k: 1.55, info: l => l ? `+${l * 12}% top speed` : 'Stock engine' },
  { id: 'nitro', name: 'Nitro', max: 10, base: 80, k: 1.55, info: l => `${nitroTime(l).toFixed(1)} s of boost` },
  { id: 'ramp', name: 'Mega ramp', max: 10, base: 100, k: 1.62, info: l => { const r = rampSpec(l); return (r.tower ? `${r.tower} m tower, ` : 'No tower, ') + `${r.kick.toFixed(1)} m kicker`; } },
  { id: 'wings', name: 'Wings', max: 8, base: 150, k: 1.7, info: l => l ? `${Math.round(l * 3.5)}% lift in the air` : 'Glide farther' },
  { id: 'sponsor', name: 'Sponsors', max: 10, base: 120, k: 1.7, info: l => `Cash ×${(1 + l * 0.15).toFixed(2)}` },
];
export const upCost = (u, l) => Math.round(u.base * u.k ** l / 5) * 5;

// Boosts: bought in the garage for one run, used up when it starts. The price grows with the best jump.
export const BOOSTS = [
  { id: 'rocket', name: 'Roof Rocket', base: 140, info: 'Fires off the lip: a monster jump' },
  { id: 'tnt', name: 'TNT', base: 110, info: 'Goes off on the first big hit. KABOOM!' },
  { id: 'bouncy', name: 'Bouncy Tyres', base: 80, info: 'BOING! Bounce back up off the ground' },
  { id: 'lucky', name: 'Lucky Horseshoe', base: 150, info: '×1.5 cash for one run' },
];
export const boostById = id => BOOSTS.find(b => b.id === id);
// a free gift in the garage every few hours: cash that grows with the best jump (now and then a lucky ×1.5 to ×3), or a boost
export const GIFT_EVERY = 4 * 3600e3;
export function rollGift(best, armed, r = Math.random) {
  const free = BOOSTS.filter(b => !armed.includes(b.id));
  if (free.length && r() < 0.22) return { boost: free[Math.floor(r() * free.length)].id };
  const x = r(), mult = x < 0.06 ? 3 : x < 0.2 ? 2 : x < 0.45 ? 1.5 : 1;
  return { cash: Math.round((120 + Math.min(best, 1500) * 1.6) * mult / 10) * 10, mult };
}

// Arenas: where the ramp stands. One opens up when the best jump reaches `unlock` metres.
// grip: how well tyres hold on the landing field (on ice the car slides on and on); ground: its friction
export const ARENAS = [
  { id: 'desert', name: 'Desert Canyon', unlock: 0, info: 'Red rock, hot sand and cactus country', grip: 1, ground: 0.85 },
  { id: 'snow', name: 'Frosty Peaks', unlock: 120, info: 'Icy landings that slide on and on. Snowman bowling!', grip: 0.5, ground: 0.4 },
  { id: 'city', name: 'Neon City', unlock: 250, info: 'Skyscrapers, neon and wet streets. Smash the taxis!', grip: 0.8, ground: 0.7, time: 'night' },
  { id: 'air', name: 'Jet Field', unlock: 400, info: 'Crash down a real runway. Jets, hangars and an air show!', grip: 0.95, ground: 0.8, time: 'dusk' },
];
export const arenaById = id => ARENAS.find(a => a.id === id) || ARENAS[0];
export const arenaOpen = (a, best) => best >= a.unlock;
// each arena keeps its own time of day; one never visited starts at its own (the city at night)
export const arenaTime = (s, id) => (s.times && s.times[id]) || arenaById(id).time || 'day';
export const boostCost = (b, best) => Math.round(b.base * (1 + best / 150) / 10) * 10;
export const ROCKET = { acc: 10, time: 1.7 }; // thrust (m/s² along the car) and how long it burns
export const LUCKY = 1.5;

// Car shapes. Local frame: x right, y up, z forward, origin at the body centre.
// cab: [rear z, front z, height, rear slant, front slant, inset]
export const CARS = [
  { id: 'hatch', name: 'Rust Bucket', price: 0, mult: 1, speed: 26, acc: 7, mass: 1100, frag: 1.15,
    L: 3.9, W: 1.72, H: 0.62, clear: 0.26, r: 0.32, tw: 0.74, wz: [-1.28, 1.24],
    cab: [-1.85, 0.55, 0.66, 0.18, 0.62, 0.16], nose: 0.16, tail: 0.05,
    paint: 0xe0573b, trim: 0x2f3138, rim: 0xc8ccd2, lamp: 'round', tailLamp: 'square', rust: 0.3 },
  { id: 'pickup', name: 'Hauler', price: 600, mult: 1.25, speed: 28, acc: 7.5, mass: 1800, frag: 0.95,
    L: 5.2, W: 1.95, H: 0.78, clear: 0.36, r: 0.42, tw: 0.84, wz: [-1.75, 1.6],
    cab: [-0.75, 0.85, 0.78, 0.08, 0.4, 0.1], nose: 0.12, tail: 0, bed: true,
    paint: 0x2f6fd6, trim: 0xc9ced6, rim: 0xe6e8ec, lamp: 'rect', tailLamp: 'tall' },
  { id: 'muscle', name: 'Thunder V8', price: 2500, mult: 1.5, speed: 35, acc: 9, mass: 1500, frag: 1,
    L: 4.8, W: 1.9, H: 0.6, clear: 0.2, r: 0.36, tw: 0.82, wz: [-1.55, 1.5],
    cab: [-1.25, 0.35, 0.55, 0.55, 0.6, 0.14], nose: 0.1, tail: 0.06, stripes: 0x17161b, scoop: true,
    paint: 0xf2bf12, trim: 0xd5d9de, rim: 0x2a2a30, lamp: 'quad', tailLamp: 'rect' },
  { id: 'van', name: 'Party Van', price: 7000, mult: 2, speed: 29, acc: 7, mass: 2000, frag: 1.2,
    L: 5.0, W: 1.95, H: 0.95, clear: 0.28, r: 0.38, tw: 0.85, wz: [-1.6, 1.65],
    cab: [-2.4, 1.45, 0.95, 0.05, 0.65, 0.06], nose: 0.28, tail: 0.03, roof: 0xfbfbf8,
    paint: 0x47a7d8, trim: 0x2f3138, rim: 0xd4d7dc, lamp: 'rect', tailLamp: 'tall', band: 0xff5fa2, bandY: [-0.07, 0.05], quarter: 0.55, rack: true },
  { id: 'icecream', name: 'Brain Freeze', price: 11000, mult: 2.2, speed: 30, acc: 7.8, mass: 2300, frag: 1.25,
    L: 5.3, W: 2.0, H: 0.95, clear: 0.3, r: 0.4, tw: 0.86, wz: [-1.72, 1.72],
    cab: [-2.55, 1.3, 1.2, 0.06, 0.62, 0.04], nose: 0.3, tail: 0.03, roof: 0xfff6ee, quarter: 2.55,
    paint: 0xfff1e4, trim: 0xd9dde2, rim: 0xf4f5f7, lamp: 'round', tailLamp: 'tall', band: 0xff8db6, bandY: [1.02, 2.4], drip: true, cone: true, hatch: true },
  { id: 'monster', name: 'Mega Mauler', price: 18000, mult: 2.5, speed: 33, acc: 9.5, mass: 2600, frag: 0.85, soft: true,
    L: 4.2, W: 2.0, H: 0.8, clear: 1.5, r: 0.95, tw: 1.25, wz: [-1.55, 1.55],
    cab: [-0.65, 0.8, 0.72, 0.08, 0.35, 0.1], nose: 0.14, tail: 0.03, bed: true, lightbar: true, gear: true,
    paint: 0x16a59f, trim: 0x232328, rim: 0xf7d23a, lamp: 'round', tailLamp: 'square' },
  { id: 'comet', name: 'Comet GT', price: 45000, mult: 3.2, speed: 44, acc: 12, mass: 1350, frag: 1, nb: 1.3,
    L: 4.5, W: 1.98, H: 0.5, clear: 0.14, r: 0.36, tw: 0.86, wz: [-1.45, 1.5],
    cab: [-1.15, 0.75, 0.46, 0.85, 0.85, 0.16], nose: 0.2, tail: 0.04, spoiler: true,
    paint: 0xe3261f, trim: 0x1f1f24, rim: 0xd9dce1, lamp: 'slim', tailLamp: 'slim', roof: 0x18181c },
];
export const carById = id => CARS.find(c => c.id === id) || CARS[0];

// Paint jobs: bought once, then free on every car. 'stock' is each car's own colour.
// fin is how the paint catches the light (FINISH in car.js).
export const PAINTS = [
  { id: 'stock', name: 'Factory', price: 0 },
  { id: 'red', name: 'Candy Red', price: 250, col: 0xd0121c, fin: 'gloss' },
  { id: 'lime', name: 'Toxic Lime', price: 400, col: 0x7ccf1f, fin: 'gloss' },
  { id: 'pink', name: 'Hot Pink', price: 600, col: 0xff4f9a, fin: 'gloss' },
  { id: 'pearl', name: 'Pearl White', price: 900, col: 0xf1eee6, fin: 'pearl' },
  { id: 'navy', name: 'Midnight Blue', price: 1500, col: 0x13307e, fin: 'flake' },
  { id: 'matte', name: 'Matte Black', price: 2000, col: 0x1d1e22, fin: 'matte' },
  { id: 'purple', name: 'Purple Flake', price: 3500, col: 0x6a24d6, fin: 'flake' },
  { id: 'gold', name: 'Gold Chrome', price: 7000, col: 0xffb43a, fin: 'chrome' },
  { id: 'shift', name: 'Chameleon', price: 12000, col: 0x0a9c97, fin: 'shift' },
];
export const paintById = id => PAINTS.find(p => p.id === id) || PAINTS[0];
const lum = c => (0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255;
const near = (a, b) => Math.abs(((a >> 16) & 255) - ((b >> 16) & 255)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs((a & 255) - (b & 255)) < 150;
// a car's build spec with a paint job on it; fresh paint covers the rust
export function carSpec(id, paintId = 'stock') {
  const c = carById(id), p = paintById(paintId);
  if (p.id === 'stock') return { ...c, paintId: 'stock' };
  const s = { ...c, paintId: p.id, paint: p.col, finish: p.fin, rust: 0 };
  if (s.stripes != null) s.stripes = lum(p.col) < 0.25 ? 0xf3f3f0 : 0x17161b; // keep racing stripes visible
  if (s.band != null && near(p.col, s.band)) s.band = lum(p.col) < 0.6 ? 0xffffff : 0x17161b;
  if (s.roof != null && near(p.col, s.roof)) s.roof = lum(p.col) < 0.5 ? 0xfbfbf8 : 0x18181c; // two-tone stays two-tone
  return s;
}

// Smashable things on the landing field. thr: speed change (m/s) that counts as smashed.
export const PROPS = {
  crate: { val: 8, thr: 4, mass: 40, size: [0.9, 0.9, 0.9] },
  barrel: { val: 12, thr: 4.5, mass: 60, size: [0.62, 0.92, 0.62] },
  boom: { val: 40, thr: 3, mass: 60, size: [0.62, 0.92, 0.62] },
  tire: { val: 5, thr: 3.5, mass: 15, size: [0.95, 0.32, 0.95] },
  cone: { val: 3, thr: 2.5, mass: 4, size: [0.45, 0.7, 0.45] },
  junk: { val: 30, thr: 3, mass: 900, size: [1.8, 1.3, 4.0] },
  pin: { val: 10, thr: 2.2, mass: 70, size: [0.6, 1.9, 0.6] },
  gift: { val: 10, thr: 4, mass: 30, size: [0.9, 0.9, 0.9] },
  snowman: { val: 12, thr: 2.2, mass: 60, size: [0.9, 1.85, 0.9] },
};

// Cash for each part of a run, before multipliers.
export const PAY = { perMeter: 1, perAirSecond: 10, perFlip: 50, perRoll: 40, perDamage: 1.5, eject: 75, clean: 60, strike: 250, ring: 40, gold: 150, target: 100, bull: 300, tnt: 200, boing: 30 };

// Goals: three are active at once; each kind gets harder every time one is done.
// stat names the number from a run that is compared with the step.
export const MISSIONS = {
  jump: { steps: [35, 55, 80, 120, 170, 240, 330, 450, 600, 800], stat: 'dist', text: v => `Jump ${v} m` },
  flips: { steps: [1, 2, 3, 4, 5, 7, 9, 12], stat: 'flips', text: v => (v === 1 ? 'Do a flip' : `Do ${v} flips in one run`) },
  smash: { steps: [2, 4, 6, 9, 12, 16, 20], stat: 'smashed', text: v => `Smash ${v} things in one run` },
  air: { steps: [2, 3, 4, 5, 6.5, 8, 10, 12], stat: 'air', text: v => `Stay in the air for ${v} s` },
  speed: { steps: [90, 120, 150, 190, 230, 280, 330], stat: 'kmh', text: v => `Hit ${v} km/h` },
  wreck: { steps: [30, 50, 70, 90, 100], stat: 'dmg', text: v => (v >= 100 ? 'Total your car: 100% damage' : `Wreck your car to ${v}% damage`) },
  boom: { steps: [1, 2, 3, 4], stat: 'booms', text: v => (v === 1 ? 'Blow up an explosive barrel' : `Blow up ${v} explosive barrels in one run`) },
  eject: { steps: [1], stat: 'eject', text: () => 'Throw the dummy out of the car' },
  land: { steps: [1, 1, 1], stat: 'clean', text: () => 'Land a jump on all four wheels' },
  pins: { steps: [3, 6, 9], stat: 'pins', text: v => `Knock down ${v} bowling pins` },
  strike: { steps: [1, 1, 1], stat: 'strikes', text: () => 'Bowl a STRIKE: all 10 pins down' },
  rings: { steps: [1, 2, 3, 4, 6], stat: 'rings', text: v => (v === 1 ? 'Fly through a ring' : `Fly through ${v} rings in one run`) },
  gold: { steps: [1, 1], stat: 'gold', text: () => 'Fly through the gold ring', minBest: 150 }, // needs nitro left for the air
  target: { steps: [1, 1, 1], stat: 'target', text: () => 'Land on the target' },
  bull: { steps: [1, 1], stat: 'bull', text: () => 'Land dead centre: BULLSEYE', minBest: 60 },
};
export const missionReward = tier => Math.round((60 + 40 * tier) * 1.42 ** tier / 10) * 10;
const FIRST_GOALS = ['jump', 'flips', 'smash'];
// next goal: a kind that isn't active yet, still has steps left and is within reach (best jump so far)
export function nextMission(ms, best = 0) {
  const open = Object.keys(MISSIONS).filter(k => !ms.active.includes(k) && (ms.tier[k] || 0) < MISSIONS[k].steps.length && best >= (MISSIONS[k].minBest || 0));
  if (!open.length) return null;
  open.sort((a, b) => (ms.tier[a] || 0) - (ms.tier[b] || 0));
  const few = open.slice(0, 3);
  return few[Math.floor(Math.random() * few.length)];
}
export const missionInfo = (ms, k) => { const t = ms.tier[k] || 0, m = MISSIONS[k]; return { kind: k, tier: t, target: m.steps[t], text: m.text(m.steps[t]), reward: missionReward(t), stat: m.stat }; };

const KEY = 'ramp-wreck-save-v1';
// graphics: auto lets the game lower the glow and resolution when frames run slow; fast starts low; best keeps everything on
export const GFX = ['auto', 'fast', 'best'];
export const freshSave = () => ({ cash: 0, car: 'hatch', owned: ['hatch'], up: { engine: 0, nitro: 0, ramp: 0, wings: 0, sponsor: 0 }, best: 0, runs: 0, muted: false, music: true, hint: 2, time: 'day', times: {}, paints: ['stock'], paint: {}, armed: [], arena: 'desert', newArena: false, haptics: true, shake: true, gfx: 'auto', giftAt: 0, ms: { tier: {}, active: [...FIRST_GOALS] } });

export function loadSave(data) {
  let d = data && data.up ? data : null;
  if (!d) { try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { d = null; } }
  const f = freshSave();
  if (d && typeof d === 'object') {
    f.cash = Math.max(0, +d.cash || 0); f.best = +d.best || 0; f.runs = +d.runs || 0;
    f.muted = !!d.muted; f.music = d.music !== false; f.hint = typeof d.hint === 'number' ? d.hint : 2;
    if (['day', 'dusk', 'night'].includes(d.time)) f.time = d.time;
    if (d.times && typeof d.times === 'object') for (const a of ARENAS) if (['day', 'dusk', 'night'].includes(d.times[a.id])) f.times[a.id] = d.times[a.id];
    if (Array.isArray(d.owned)) f.owned = [...new Set(['hatch', ...d.owned.filter(id => CARS.some(c => c.id === id))])];
    if (f.owned.includes(d.car)) f.car = d.car;
    if (Array.isArray(d.paints)) f.paints = [...new Set(['stock', ...d.paints.filter(id => PAINTS.some(p => p.id === id))])];
    if (d.paint && typeof d.paint === 'object') for (const c of CARS) if (f.paints.includes(d.paint[c.id]) && d.paint[c.id] !== 'stock') f.paint[c.id] = d.paint[c.id];
    for (const u of UPS) f.up[u.id] = Math.min(u.max, Math.max(0, Math.floor(+(d.up && d.up[u.id]) || 0)));
    if (Array.isArray(d.armed)) f.armed = BOOSTS.map(b => b.id).filter(id => d.armed.includes(id));
    if (ARENAS.some(a => a.id === d.arena && arenaOpen(a, f.best))) f.arena = d.arena;
    if (!d.times) f.times[f.arena] = f.time; // an older save: its one time of day belongs to the arena it was in
    f.time = arenaTime(f, f.arena);
    f.newArena = !!d.newArena;
    f.haptics = d.haptics !== false; f.shake = d.shake !== false; if (GFX.includes(d.gfx)) f.gfx = d.gfx;
    f.giftAt = Math.min(Math.max(0, +d.giftAt || 0), Date.now() + GIFT_EVERY); // a clock turned back doesn't lock the gift for days
    if (d.ms && typeof d.ms === 'object') {
      for (const k in MISSIONS) { const t = Math.floor(+(d.ms.tier && d.ms.tier[k]) || 0); if (t > 0) f.ms.tier[k] = Math.min(MISSIONS[k].steps.length, t); }
      const act = Array.isArray(d.ms.active) ? d.ms.active.filter(k => MISSIONS[k] && (f.ms.tier[k] || 0) < MISSIONS[k].steps.length) : [];
      f.ms.active = [...new Set(act)].slice(0, 3);
    }
    while (f.ms.active.length < 3) { const k = nextMission(f.ms, f.best); if (!k) break; f.ms.active.push(k); }
  }
  return f;
}
export function writeSave(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private browsing */ } }
export function eraseSave() { try { localStorage.removeItem(KEY); } catch (e) { /* private browsing */ } }
