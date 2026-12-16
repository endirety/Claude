// Ramp Wreck: start-up, game states, camera, physics stepping, scoring and saving.
import * as THREE from '../vendor/three.min.js';
import RAPIER from '../vendor/rapier.mjs';
import { GRAVITY, UPS, CARS, upCost, carById, carSpec, paintById, PAY, loadSave, writeSave, freshSave, GFX, rollGift, GIFT_EVERY, missionInfo, nextMission, boostById, boostCost, ROCKET, LUCKY, ARENAS, arenaById, arenaOpen, arenaTime } from './data.js';
import { setAniso } from './textures.js';
import * as SND from './audio.js';
import { createWorld, PIT, PIT_TOP } from './world.js';
import { Props, pitDecor, propAssets, propGlow } from './props.js';
import { Car } from './car.js';
import { FX, GOLD } from './fx.js';
import { createUI } from './ui.js';
import { createPost } from './post.js';
import { setFlameHdr } from './car.js';
import { createRings, planRun, RING_KICK } from './rings.js';
import { createReplay } from './replay.js';
import { createTarget } from './target.js';
import { createPhoto, shareCard } from './photo.js';
import { dressCar, setBoostHdr, rocketNozzle, fuseTip } from './boosts.js';
import { modCar } from './mods.js';

const mobile = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const fmt = n => '$' + Math.round(n).toLocaleString('en-US');
// short vibrations on phones that support them (Android); throttled so a long crash doesn't buzz nonstop
let buzzT = 0;
const buzz = p => { const now = performance.now(); if (now < buzzT || !navigator.vibrate || (S && S.haptics === false)) return; buzzT = now + 110; try { navigator.vibrate(p); } catch (e) { /* not allowed */ } };
const PART_LABEL = { hood: 'HOOD!', trunk: 'TRUNK!', doorL: 'DOOR!', doorR: 'DOOR!', roof: 'ROOF OFF!', bumperF: 'BUMPER!', bumperR: 'BUMPER!', spoiler: 'SPOILER!', tailgate: 'TAILGATE!', grille: 'GRILLE!', wingL: 'WING!', wingR: 'WING!', cone: 'BRAIN FREEZE!', awning: 'AWNING!' };
const CRASH_WORDS = ['CRUNCH!', 'SMASH!', 'KABLAM!', 'WRECKED!', 'OUCH!'];

let S, ui, renderer, camera, W, props, decor, fx, rings, replay, target, photo, shareInfo = null, car = null, rw = null, bestFlag, post = null, slowBloom = 0;
const _dbs = new THREE.Vector2(), _col = new THREE.Color();
// boost effects the replay plays back as they happened (hooked by the recorder)
const bfx = { squash: k => { if (car) car.squash(k); } };
let state = 'boot', busy = false, time = 0, timeScale = 1, slowT = 0, run = null, previewId = null, garageAngle = 0.6;
const input = { nitro: false, back: false, fwd: false, kNitro: false, kBack: false, kFwd: false };
let engArgs = [false, 0, 0, 0, false, 0]; // the engine sound's settings this frame (the replay records them)
const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50, orbit: 0, snap: true, mode: '' };
let freeCam = null; // test hook
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _l = new THREE.Vector3(), _s = new THREE.Vector3(), _f = new THREE.Vector3(), _ax = new THREE.Vector3(), _sd = new THREE.Vector3();

// ---------- garage actions ----------
const H = {
  click: () => SND.play.click(),
  swoosh: () => SND.play.swoosh(),
  tick: () => SND.play.tick(),
  counted: () => SND.play.coin(),
  input: (k, v) => { input[k] = v; },
  drive: () => { if (state === 'garage') startRun(); },
  again: () => { if (state === 'results') startRun(); },
  garage: () => { if (state === 'results') toGarage(); },
  endRun: () => { if (state === 'run' && run && run.launched) run.forceEnd = true; },
  toggleSound: () => { S.muted = !S.muted; SND.setSound(!S.muted); writeSave(S); ui.render(S); },
  toggleMusic: () => { S.music = !S.music; SND.setMusic(S.music); writeSave(S); ui.render(S); },
  // the settings sheet
  openSettings() { if (busy || state !== 'garage') return false; SND.play.click(); return true; },
  setting(k, v) {
    if (busy || state !== 'garage') return;
    if (k === 'muted') { if (S.muted !== v) H.toggleSound(); SND.play.click(); return; }
    if (k === 'music') { if (S.music !== v) H.toggleMusic(); SND.play.click(); return; }
    if (k === 'haptics') { S.haptics = v; if (v) { buzzT = 0; buzz(45); } }
    else if (k === 'shake') { S.shake = v; fx.shakeK = v ? 1 : 0; fx.shake(0.45); }
    else if (k === 'gfx' && GFX.includes(v)) { S.gfx = v; applyGfx(); }
    else return;
    SND.play.click(); writeSave(S); ui.render(S);
  },
  // the free gift: what's inside is settled and saved as it opens; the box comes back in a few hours
  openGift() {
    if (busy || state !== 'garage' || S.runs < 1 || Date.now() < S.giftAt) return null;
    const g = rollGift(S.best, S.armed);
    if (g.boost) S.armed.push(g.boost); else S.cash += g.cash;
    S.giftAt = Date.now() + GIFT_EVERY; writeSave(S);
    SND.play.swoosh();
    return g;
  },
  giftPop() { SND.play.gift(); SND.play.coin(); buzzT = 0; buzz([30, 30, 60]); },
  giftDone(g) {
    if (state !== 'garage') return;
    if (g && g.boost) showGarageCar(previewId || S.car);
    SND.play.coin(); ui.render(S); ui.flashCash();
  },
  // start again from nothing: the settings stay, everything else goes, and the game reloads
  reset() {
    if (busy || state !== 'garage') return;
    busy = true;
    const f = freshSave(); for (const k of ['muted', 'music', 'haptics', 'shake', 'gfx']) f[k] = S[k];
    S = f; writeSave(S);
    ui.fade(true); setTimeout(() => location.reload(), 300);
  },
  async toggleTime() {
    if (busy || state !== 'garage') return;
    busy = true;
    const order = ['day', 'dusk', 'night'];
    S.time = order[(order.indexOf(S.time) + 1) % order.length]; S.times[S.arena] = S.time; writeSave(S);
    SND.play.swoosh(); ui.render(S);
    ui.fade(true); await sleep(230);
    W.setTime(S.time); target.setTime(S.time);
    ui.fade(false); busy = false;
  },
  buyUp(id) {
    const u = UPS.find(x => x.id === id), l = S.up[id];
    if (l >= u.max) return;
    const c = upCost(u, l);
    if (S.cash < c) { SND.play.deny(); return; }
    S.cash -= c; S.up[id]++; writeSave(S);
    SND.play.coin(); ui.flashCash();
    if (id === 'ramp') { W.buildTrack(S.up.ramp); SND.play.wood(); }
    if (car && car.mods && state === 'garage' && !previewId) { // the upgrade shows on the car
      modCar(car, S.up, true);
      if (id === 'wings') SND.play.swoosh();
      else if (id === 'nitro') SND.play.nitro();
      else if (id === 'engine' && S.up.engine >= 4) SND.play.thud(0.5);
      else if (id === 'sponsor') SND.play.spray();
    }
    ui.render(S);
  },
  buyCar(id) {
    const c = carById(id);
    if (S.owned.includes(id)) return;
    if (S.cash < c.price) { SND.play.deny(); return; }
    S.cash -= c.price; S.owned.push(id); S.car = id; writeSave(S);
    SND.play.record(); ui.flashCash(); ui.render(S);
  },
  selectCar(id) { if (!S.owned.includes(id)) return; S.car = id; writeSave(S); SND.play.click(); ui.render(S); },
  // paint: owned paint goes straight on; a new one is bought first
  paintCar(id, pid) {
    if (!S.owned.includes(id)) return;
    const p = paintById(pid);
    if (!S.paints.includes(p.id)) {
      if (S.cash < p.price) { SND.play.deny(); return false; }
      S.cash -= p.price; S.paints.push(p.id); SND.play.record(); ui.flashCash();
    } else SND.play.spray();
    if (p.id === 'stock') delete S.paint[id]; else S.paint[id] = p.id;
    writeSave(S); ui.render(S);
    return true;
  },
  previewCar(id, pid) {
    if (id !== previewId) { // a taste of the ice cream truck's tune when you look at it
      if (id && carById(id).hatch) SND.jingle(true, 2); else if (previewId && carById(previewId).hatch) SND.jingle(false);
    }
    previewId = id; if (state === 'garage') showGarageCar(id || S.car, pid);
  },
  // a boost for the next run: bought and armed, or sold back for what it cost
  boost(id) {
    const b = boostById(id);
    if (busy || state !== 'garage' || !b) return;
    const cost = boostCost(b, S.best);
    if (S.armed.includes(id)) { S.armed = S.armed.filter(x => x !== id); S.cash += cost; SND.play.swoosh(); }
    else {
      if (S.cash < cost) { SND.play.deny(); return false; }
      S.cash -= cost; S.armed.push(id); SND.play.coin();
      if (id === 'bouncy') SND.play.boing(1); else if (id === 'rocket') SND.play.swoosh();
    }
    ui.flashCash(); writeSave(S); ui.render(S);
    showGarageCar(previewId || S.car);
    return true;
  },
  // the arena picker opens (and the NEW badge goes)
  openArenas() {
    if (busy || state !== 'garage') return false;
    SND.play.click();
    if (S.newArena) { S.newArena = false; writeSave(S); ui.render(S); }
    return true;
  },
  // move to another arena, if it is open yet
  arena(id) {
    const a = arenaById(id);
    if (busy || state !== 'garage' || a.id !== id) return false;
    if (!arenaOpen(a, S.best)) { SND.play.deny(); return false; }
    S.times[S.arena] = S.time; S.arena = id; S.time = arenaTime(S, id); writeSave(S);
    switchArena(id);
    return true;
  },
  // the crash again, TV style
  async replay() {
    if (busy || state !== 'results' || !replay.ready()) return;
    busy = true;
    SND.play.click();
    ui.fade(true); await sleep(240);
    if (state !== 'results' || !replay.start()) { ui.fade(false); busy = false; return; }
    target.reset(); SND.jingle(false);
    slowT = 0; timeScale = 1; popQ.length = 0;
    state = 'replay'; ui.show('replay'); SND.setDuck(0.55);
    ui.fade(false);
    busy = false;
  },
  skipReplay() { if (state === 'replay') endReplay(); },
  shutter: () => SND.play.shutter(),
  // the share card of this run's photo
  share() {
    if (busy || state !== 'results' || !photo.has || !shareInfo) return;
    SND.play.click();
    ui.openShot(shareCard(photo.canvas, shareInfo), shareInfo.text);
  },
};

async function endReplay() {
  if (busy || state !== 'replay') return;
  busy = true;
  ui.fade(true); await sleep(240);
  replay.finish(); ui.replayCam(false); W.chopper.setHidden(false);
  timeScale = 1; slowT = 0; popQ.length = 0;
  state = 'results'; ui.show('results'); SND.setDuck(1);
  cam.snap = true;
  ui.fade(false);
  busy = false;
}

async function switchArena(id) {
  busy = true;
  SND.play.swoosh(); ui.render(S);
  ui.fade(true); await sleep(260);
  try {
    applyArena(id);
    if (post) renderer.setRenderTarget(post.target);
    renderer.compile(W.scene, camera);
  } catch (e) { console.error(e); }
  finally { renderer.setRenderTarget(null); ui.fade(false); busy = false; }
}
// the arena's world, props, garage dressing, dust and music
function applyArena(id) {
  const a = arenaById(id);
  W.time = S.time; W.setArena(a.id, a.ground); target.setTime(S.time); ui.render(S);
  props.dispose(); props = new Props(W.scene, a.id);
  if (decor) {
    W.pit.remove(decor);
    const A = propAssets(), keepG = new Set(Object.values(A.geo)), keepM = new Set(Object.values(A.mat).flat().concat([W.xmas.bulb, W.xmas.star]));
    decor.traverse(o => {
      if (o.geometry && !keepG.has(o.geometry)) o.geometry.dispose();
      for (const m of [].concat(o.material || [])) if (!keepM.has(m)) m.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
  }
  decor = pitDecor(W.pit, a.id, W.xmas);
  fx.setGround(a.id); SND.setFlavor(a.id);
}

const paintOf = id => (S.paint && S.paint[id]) || 'stock';
const armedKey = () => S.armed.slice().sort().join(',');
function showGarageCar(id, pid = paintOf(id)) {
  if (car && car.S.id === id && car.S.paintId === pid && !car.launched && car.boostKey === armedKey()) { modCar(car, S.up); return; }
  if (car) car.dispose();
  car = new Car(carSpec(id, pid), W.scene);
  dressCar(car, S.armed); modCar(car, S.up);
  W.scene.add(car.group);
  parkOnTurntable();
}
function parkOnTurntable() {
  if (!car) return;
  car.park(_v.set(PIT.x, PIT_TOP, PIT.z), W.turntable.rotation.y + 0.9);
}

function placeBestFlag() {
  bestFlag.visible = S.best > 3;
  bestFlag.position.set(-6.5, 0, S.best);
}

// ---------- a run ----------
async function startRun() {
  if (busy) return;
  busy = true;
  SND.unlock(); SND.play.click();
  ui.fade(true); await sleep(260);
  freeWorld(); SND.jingle(false);
  if (car) { car.dispose(); car = null; }
  fx.clear(); props.reset();
  rw = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  rw.timestep = 1 / 60;
  W.addStatic(rw, RAPIER);
  props.spawn(rw, RAPIER);
  const boosts = S.armed.slice(); S.armed = []; writeSave(S); // boosts are used up by the run
  car = new Car(carSpec(S.car, paintOf(S.car)), W.scene);
  dressCar(car, boosts); modCar(car, S.up);
  W.scene.add(car.group);
  car.startRails(W.track, S.up); car.grip = arenaById(S.arena).grip;
  const plan = planRun(W.track, car, S.up, boosts.includes('rocket'));
  rings.build(plan.rings);
  { // the first run's target is where holding the nitro takes you; after that it moves, so the nitro has to be judged
    const hi = plan.landZ, lo = Math.min(hi, Math.max(plan.minZ + 3, hi * 0.72));
    target.place(S.runs === 0 ? hi : lo + Math.random() * (hi - lo));
  }
  replay.begin(car, props, rings);
  photo.clear(); shareInfo = null;
  run = { shotAt: null, shotKind: '', t: 0, simT: 0, countdown: 3.2, beep: 4, launched: false, landed: false, landZ: 0, smashed: 0, smashCash: 0, booms: 0, slowUsed: false, restT: 0, endT: null, forceEnd: false, sinceLaunch: 0, sinceLand: 0, smokeT: 0, rpm: 0.2, maxSpeed: 0, clean: false, goalsDone: [], boostK: 0, hurt: 0, pins: 0, strikes: 0, rings: 0, gold: 0, target: 0, prevP: null,
    boosts, lucky: boosts.includes('lucky'), tnt: 0, bounces: 0, bounceT: -9, rocket: 0, spent: null, fuseT: 0, coinT: -9, nozzleP: null, creamN: 0, creamT: -9 };
  if (car.boost.tnt) car.boost.tnt.spark.visible = true; // the fuse is lit
  ui.hudBoosts(boosts); if (run.lucky) ui.boostState('lucky', null, `×${LUCKY}`);
  slowT = 0; timeScale = 1; popQ.length = 0;
  state = 'countdown'; ui.show('countdown');
  if (car.S.hatch) SND.jingle(true); // the ice cream truck rolls up to the line playing its tune
  cam.snap = true; camera.clearViewOffset();
  ui.hint(S.hint > 0 ? 'Hold NITRO to launch faster!' : '');
  SND.setDuck(0.55);
  ui.fade(false);
  busy = false;
}
function freeWorld() {
  if (!rw) return;
  props.drop();
  rw.free(); rw = null;
}

async function toGarage() {
  if (busy) return;
  busy = true;
  ui.fade(true); await sleep(260);
  freeWorld(); SND.jingle(false);
  if (car) { car.dispose(); car = null; }
  fx.clear(); props.reset(); rings.clear(); replay.clear(); target.clear(); photo.clear(); shareInfo = null;
  state = 'garage'; ui.show('garage'); ui.render(S);
  showGarageCar(previewId || S.car);
  cam.snap = true;
  SND.setDuck(1);
  ui.fade(false);
  busy = false;
}

function onLaunch() {
  run.launched = true;
  props.armed = true;
  SND.play.swoosh();
  ui.hint(S.hint > 0 ? 'Hold ↺ or ↻ to flip!' : '');
  if (car.boost.rocket) { // the roof rocket lights off the lip
    car.rocketT = ROCKET.time; run.rocket = 1;
    SND.play.rocket(); fx.shake(0.4); buzzT = 0; buzz([30, 25, 80]); W.stands.cheer(0.8);
    ui.trick('ROCKET!', 'boom'); ui.boostState('rocket', null);
    rocketNozzle(car, _v); fx.explosion(_v, 0.35);
  }
}

function runCash() {
  const dist = run.landed ? run.landZ : Math.max(0, car.group.position.z);
  const tumble = run.landed ? Math.max(0, car.maxZ - run.landZ) * 0.5 : 0;
  const c = car.flipCount;
  const base = dist * PAY.perMeter + tumble + car.airTime * PAY.perAirSecond + (c.back + c.front) * PAY.perFlip + c.roll * PAY.perRoll + car.damage * PAY.perDamage + run.smashCash + (car.ejected ? PAY.eject : 0) + (run.clean ? PAY.clean : 0) + run.strikes * PAY.strike + run.rings * PAY.ring + run.gold * PAY.gold + (run.target === 2 ? PAY.bull : run.target === 1 ? PAY.target : 0) + (run.tnt ? PAY.tnt : 0) + run.bounces * PAY.boing;
  return base * carById(S.car).mult * (1 + S.up.sponsor * 0.15) * (run.lucky ? LUCKY : 1);
}

function finishRun() {
  state = 'results';
  SND.jingleBreak(); // if the truck's tune is still going, it winds down
  replay.setRec(false);
  if (car.rb && (run.shotAt !== null || !photo.has)) { snapPhoto(run.shotAt !== null ? run.shotKind : 'rest'); run.shotAt = null; }
  const dist = Math.max(0, Math.round(run.landed ? run.landZ : car.maxZ));
  const tumble = run.landed ? Math.round(Math.max(0, car.maxZ - run.landZ)) : 0;
  const c = car.flipCount, flips = c.back + c.front, dmg = Math.round(car.damage);
  const rows = [
    ['Jump', `${dist} m`, dist * PAY.perMeter],
    tumble > 3 ? ['Tumble', `${tumble} m`, Math.round(tumble * 0.5)] : null,
    ['Air time', `${car.airTime.toFixed(1)} s`, Math.round(car.airTime * PAY.perAirSecond)],
    flips ? ['Flips', `×${flips}`, flips * PAY.perFlip] : null,
    c.roll ? ['Barrel rolls', `×${c.roll}`, c.roll * PAY.perRoll] : null,
    ['Damage', `${dmg}%`, Math.round(dmg * PAY.perDamage)],
    run.smashed ? ['Smashed', `×${run.smashed}`, run.smashCash] : null,
    car.ejected ? ['Dummy ejected', '', PAY.eject] : null,
    run.clean ? ['Perfect landing', '', PAY.clean] : null,
    run.strikes ? ['Strike!', run.strikes > 1 ? `×${run.strikes}` : '10 pins', run.strikes * PAY.strike] : null,
    run.rings ? ['Rings', `×${run.rings}`, run.rings * PAY.ring] : null,
    run.gold ? ['Gold ring', run.gold > 1 ? `×${run.gold}` : '', run.gold * PAY.gold] : null,
    run.target ? [run.target === 2 ? 'Bullseye!' : 'Landed on target', '', run.target === 2 ? PAY.bull : PAY.target] : null,
    run.tnt ? ['TNT', 'KABOOM', PAY.tnt] : null,
    run.bounces ? ['Bounces', `×${run.bounces}`, run.bounces * PAY.boing] : null,
  ].filter(Boolean);
  const sub = rows.reduce((a, r) => a + r[2], 0);
  const carMult = carById(S.car).mult, spon = 1 + S.up.sponsor * 0.15, luck = run.lucky ? LUCKY : 1;
  checkGoals();
  let goalCash = 0;
  for (const k of run.goalsDone) {
    const m = missionInfo(S.ms, k);
    rows.push([m.text, 'GOAL', m.reward, 'goal']); goalCash += m.reward;
    S.ms.tier[k] = m.tier + 1;
    S.ms.active = S.ms.active.filter(x => x !== k);
  }
  while (S.ms.active.length < 3) { const k = nextMission(S.ms, Math.max(S.best, dist)); if (!k) break; S.ms.active.push(k); }
  const total = Math.round(sub * carMult * spon * luck) + goalCash;
  const record = dist > S.best;
  const title = dmg >= 90 ? 'TOTALED!' : dmg >= 55 ? 'WRECKED!' : dmg >= 20 ? 'SMASHED!' : 'NICE JUMP!';
  const before = S.best;
  S.cash += total; S.runs++; if (record) S.best = dist; if (S.hint > 0) S.hint--;
  const opened = ARENAS.filter(a => a.unlock > 0 && before < a.unlock && S.best >= a.unlock); // a new arena to try
  if (opened.length) { S.newArena = true; for (const a of opened) rows.push([`New arena: ${a.name}`, 'UNLOCKED', null, 'unlock']); }
  writeSave(S); placeBestFlag();
  const mults = [];
  if (carMult !== 1) mults.push(`${carById(S.car).name} ×${carMult}`);
  if (spon !== 1) mults.push(`Sponsors ×${spon.toFixed(2)}`);
  if (luck !== 1) mults.push(`Lucky ×${luck}`);
  shareInfo = shareData(title, dist, total, dmg, flips, c.roll, record);
  ui.results({ title, sub: record ? 'NEW RECORD!' : `Best ${Math.round(S.best)} m`, record, dist, rows, mults, total, replay: replay.ready(), big: dmg >= 55 || record || car.ejected || run.strikes > 0 || run.booms > 0, shot: photo.has ? photo.canvas : null });
  ui.show('results'); ui.hint('');
  if (record) SND.play.record();
  SND.setDuck(1);
  window.__lastRun = { dist, total, rows, dmg, flips, rolls: c.roll, smashed: run.smashed, ejected: car.ejected, clean: run.clean, pins: run.pins, strikes: run.strikes, rings: run.rings, gold: run.gold, target: run.target, goals: run.goalsDone.slice(), active: S.ms.active.slice() };
}

// ---------- physics ----------
function stepPhysics(dt, inp) {
  const sim = dt * timeScale, n = Math.max(1, Math.ceil(sim * 60 - 0.01)), h = sim / n;
  rw.timestep = h;
  for (let i = 0; i < n; i++) {
    if (car.mode === 'rails') { if (state === 'run' && car.railsStep(h, inp)) { car.launch(rw, RAPIER); onLaunch(); } }
    else if (car.mode === 'phys') car.preStep(h, inp);
    rw.step();
    if (car.mode === 'phys') car.postStep(h);
    props.detect(h, GRAVITY, onPropHit);
  }
}

function carVel(out) {
  if (car.rb) { const v = car.rb.linvel(); return out.set(v.x, v.y, v.z); }
  const q = car.railQ; return q ? out.set(0, Math.sin(q.a) * car.v, Math.cos(q.a) * car.v) : out.set(0, 0, 0);
}

// popups queue up, most important first, so a big crash doesn't stack ten labels on one spot
const popQ = []; let popT = 0;
function pop(text, pos, cls = '', prio = 1) {
  const c = /^\+\$(\d+)$/.exec(text); // cash still waiting its turn is added up, so none of it is dropped below
  if (c) for (const q of popQ) if (q.cash && q.cls === cls) { q.cash += +c[1]; q.text = `+$${q.cash}`; return; }
  popQ.push({ text, pos: pos.clone(), cls, prio, cash: c ? +c[1] : 0 });
  if (popQ.length > 4) { let mi = 0; for (let i = 1; i < popQ.length; i++) if (popQ[i].prio < popQ[mi].prio) mi = i; popQ.splice(mi, 1); }
}
function updatePops(dt) {
  popT -= dt;
  if (popT > 0 || !popQ.length) return;
  let bi = 0; for (let i = 1; i < popQ.length; i++) if (popQ[i].prio > popQ[bi].prio) bi = i;
  const q = popQ.splice(bi, 1)[0];
  popT = 0.15;
  fx.popup(q.text, q.pos, q.cls);
}

function onPropHit(p, dv) {
  run.smashed++; run.smashCash += p.spec.val;
  const t = p.body.translation(), pos = new THREE.Vector3(t.x, t.y, t.z), lv = p.body.linvel(), vel = new THREE.Vector3(lv.x, lv.y, lv.z);
  pop(`+$${p.spec.val}`, pos, '', 1.5);
  if (run.lucky) fx.confetti(pos, 8, 0.6, GOLD);
  if (p.type === 'crate') { SND.play.wood(); fx.splinters(pos, vel, 14); fx.dust(pos, 4, 0.7); props.remove(p, rw); }
  else if (p.type === 'gift') { SND.play.gift(); fx.giftBurst(pos, vel, p.mesh.getColorAt(p.i, _col).getHex()); fx.dust(pos, 3, 0.6); props.remove(p, rw); }
  else if (p.type === 'snowman') { SND.play.thud(Math.min(1, dv / 12)); p.burstT = 0.2; } // bursts in a moment, after bowling into the next one
  else if (p.type === 'boom') explode(p, pos);
  else if (p.type === 'junk') { SND.play.impact(0.55); fx.sparks(pos, 18, 8); fx.shatter(pos, vel, 14); }
  else if (p.type === 'pin') SND.play.pin(Math.min(1, dv / 10));
  else SND.play.thud(Math.min(1, dv / 12));
}

function onPinDown(p, n, m) {
  run.pins++;
  if (n < m) return;
  run.strikes++;
  const t = p.body.translation();
  SND.play.strike(); ui.trick('STRIKE!', 'gold'); buzzT = 0; buzz([40, 30, 70]); W.stands.cheer(1);
  pop(`STRIKE! +$${PAY.strike}`, _v.set(t.x, t.y + 2.5, t.z), 'big', 4.5);
  fx.confetti(_v.set(t.x, t.y + 1.5, t.z), 90);
}

// snowmen burst a moment after a hard hit: long enough to knock into their neighbours first
function updateSnowmen(dt) {
  for (const p of props.pins) {
    if (!(p.burstT > 0) || !p.alive || !p.body) continue;
    p.burstT -= dt;
    if (p.burstT > 0) continue;
    const t = p.body.translation(), lv = p.body.linvel();
    if (!p.down) { const [n, m] = props.knock(p); onPinDown(p, n, m); }
    fx.snowBurst(_v.set(t.x, t.y, t.z), _w.set(lv.x, lv.y, lv.z), p.mesh.getColorAt(p.i, _col).getHex());
    SND.play.poof(Math.min(1, Math.hypot(lv.x, lv.y, lv.z) / 10));
    props.remove(p, rw);
  }
}

// through a ring: cash, a kick of speed and a burst of light
function onRing(r) {
  if (r.gold) run.gold++; else run.rings++;
  const n = run.rings + run.gold, m = car.S.mass, pos = _v.set(r.x, r.y, r.z);
  car.rb.applyImpulse({ x: 0, y: m * RING_KICK.y, z: m * RING_KICK.z }, true);
  SND.play.ring(r.gold, n); buzz(r.gold ? [30, 30, 50] : 28);
  ui.trick(r.gold ? 'GOLD RING!' : n > 1 ? `RING ×${n}!` : 'RING!', r.gold ? 'gold' : 'ring');
  pop(`+$${r.gold ? PAY.gold : PAY.ring}`, _w.copy(pos).setY(pos.y + 2.2), '', 4.2);
  fx.sparks(pos, r.gold ? 46 : 30, r.gold ? 14 : 10); fx.confetti(pos, r.gold ? 60 : 24, 0.8);
  run.boostK = 1; W.stands.cheer(r.gold ? 0.9 : 0.5);
}

// came down on the painted target: a bonus, and a big one dead centre
function onTarget(k) {
  run.target = k;
  const pos = _w.set(0, 1.2, target.z);
  target.flash(k); SND.play.target(k);
  if (k === 2) {
    ui.trick('BULLSEYE!', 'gold'); buzzT = 0; buzz([40, 30, 90]); W.stands.cheer(1);
    fx.confetti(pos, 130, 1.1); pop(`BULLSEYE! +$${PAY.bull}`, _v.set(0, 3.2, target.z), 'big', 5.5);
  } else {
    ui.trick('ON TARGET!'); buzz(45); W.stands.cheer(0.7);
    fx.confetti(pos, 60, 0.9); pop(`+$${PAY.target}`, _v.set(0, 3, target.z), '', 4.6);
  }
}

// an explosion throws everything loose away from it: props, parts off the car and the dummy. Returns the push
// function, so the car can be thrown too.
function blast(pos, R, power) {
  const push = (body, mass, k = 1) => {
    const t = body.translation(); _w.set(t.x - pos.x, t.y - pos.y + 0.8, t.z - pos.z);
    const d = _w.length(); if (d > R || d < 1e-3) return 0;
    const f = (1 - d / R) * power * k;
    _w.multiplyScalar(f * mass / d);
    body.applyImpulse({ x: _w.x, y: _w.y, z: _w.z }, true);
    return f;
  };
  for (const q of props.list) if (q.body && q.alive) push(q.body, q.spec.mass);
  for (const d of car.debris) if (d.body) push(d.body, d.body.mass());
  for (const d of car.ragdoll) push(d.body, d.body.mass());
  return push;
}

function explode(p, pos) {
  props.remove(p, rw);
  run.booms++; planShot('boom', 0.1);
  SND.play.boom(); fx.explosion(pos); fx.shake(0.85); ui.flash(0.4); buzzT = 0; buzz([70, 40, 110]);
  pop('BOOM!', _v.copy(pos).setY(pos.y + 1.5), 'boom', 3); W.stands.cheer(0.8);
  const push = blast(pos, 8, 15);
  if (car.rb) {
    const t = car.rb.translation(); _w.set(t.x - pos.x, t.y - pos.y + 0.8, t.z - pos.z);
    const f = push(car.rb, car.S.mass, 0.75);
    if (f > 0) {
      car.rb.applyTorqueImpulse({ x: (Math.random() - 0.5) * car.S.mass * 3, y: (Math.random() - 0.5) * car.S.mass, z: (Math.random() - 0.5) * car.S.mass * 3 }, true);
      car.impact(4 + f * 1.4, _w.normalize());
      if (!run.slowUsed) { run.slowUsed = true; slowT = 1.1; }
    }
  }
}

// the TNT goes off: the car is thrown up in a fireball, dented all over, and the dummy is blown out of it
function blowTnt() {
  const T = car.boost.tnt;
  if (!T || T.part.off || !car.rb || run.tnt) return;
  run.tnt = 1;
  const pos = T.grp.getWorldPosition(new THREE.Vector3()), m = car.S.mass, rb = car.rb, R = Math.random;
  car.detach(T.part); // the bundle is gone (logged, so the replay hides it at the same moment)
  ui.boostState('tnt', true);
  rb.applyImpulse({ x: (R() - 0.5) * m * 4, y: m * (9 + R() * 2.5), z: (R() - 0.35) * m * 3 }, true);
  rb.applyTorqueImpulse({ x: (R() - 0.5) * m * 7, y: (R() - 0.5) * m * 2.5, z: (R() - 0.5) * m * 7 }, true);
  const away = car.group.position.clone().sub(pos).normalize();
  car.impact(26, away, 'tnt');
  car.impact(19, new THREE.Vector3(R() - 0.5, 0.6 + R() * 0.4, R() - 0.5).normalize(), 'tnt');
  if (!car.glassBroken) car.breakGlass();
  car.eject();
  blast(pos, 12, 18);
  SND.play.kaboom(); fx.explosion(pos, 1.6); fx.explosion(_v.copy(pos).setY(pos.y + 1.3), 0.9); fx.shake(1.5); ui.flash(0.8);
  buzzT = 0; buzz([90, 40, 160]); W.stands.cheer(1);
  ui.trick('KABOOM!', 'boom'); pop(`KABOOM! +$${PAY.tnt}`, _v.copy(pos).setY(pos.y + 2.4), 'boom', 6);
  if (!run.slowUsed) { run.slowUsed = true; slowT = 1.4; }
  planShot('boom', 0.09);
}

// bouncy tyres: a hard hit from below throws the car back up, a little less each time
const MAX_BOUNCES = 6;
function bounce(dv) {
  if (!car.rb || run.bounces >= MAX_BOUNCES || run.simT - run.bounceT < 0.28) return;
  const n = ++run.bounces, m = car.S.mass, up = Math.min(12.5, 3.5 + dv * 0.7) * (1 - (n - 1) * 0.08), R = Math.random;
  run.bounceT = run.simT;
  car.rb.applyImpulse({ x: 0, y: m * up, z: 0 }, true);
  car.rb.applyTorqueImpulse({ x: (R() - 0.5) * m * 1.2, y: 0, z: (R() - 0.5) * m * 1.2 }, true);
  bfx.squash(clamp(dv / 14, 0.45, 1));
  SND.play.boing(n); buzz(30);
  const p = car.group.position;
  pop(`${n > 1 ? `BOING ×${n}` : 'BOING!'} +$${PAY.boing}`, _v.copy(p).setY(p.y + 1.8), 'boing', 3.5);
  fx.dust(_v.copy(p).setY(Math.max(0.3, p.y - car.rideH)), 10, 0.9, carVel(_w));
  if (n === 1) ui.trick('BOING!', 'boing');
  ui.boostState('bouncy', n >= MAX_BOUNCES, String(n));
}

function handleEvents() {
  let tntGo = false, bounceDv = 0;
  const B = car.boost;
  for (const e of car.events) {
    if (e.type === 'impact') {
      if (run.launched && e.src !== 'tnt') {
        if (B.tnt && e.dv > 8) tntGo = true;
        if (B.bouncy && car.touched && e.dv > 5.5 && e.dir.y > 0.45) bounceDv = Math.max(bounceDv, e.dv);
        if (run.lucky && e.dv > 9 && run.simT - run.coinT > 0.3) { run.coinT = run.simT; fx.confetti(e.pos, 16, 0.8, GOLD); }
      }
      const s = clamp((e.dv - 3) / 30, 0, 1);
      SND.play.impact(s);
      fx.shake(0.12 + s * 0.6);
      if (e.dv > 7) { buzz(Math.round(12 + s * 70)); run.hurt = Math.max(run.hurt, s); }
      fx.sparks(e.pos, (6 + s * 30) | 0, 4 + s * 12);
      if (car.S.cone && run.launched && e.dv > 10) { // the music box breaks, and the ice cream goes everywhere
        SND.jingleBreak();
        if (run.creamN < 4 && run.simT - run.creamT > 0.3) { run.creamN++; run.creamT = run.simT; fx.creamBurst(e.pos, carVel(_v), 0.7 + s); }
      }
      if (e.pos.y < 1.6) fx.dust(e.pos, (3 + s * 16) | 0, 0.6 + s * 1.3, carVel(_v));
      if (run.launched && !run.slowUsed && e.dv > 14) { run.slowUsed = true; slowT = 1.15; ui.flash(0.3); }
      if (run.launched && e.dv > 9) planShot('crash', 0.13);
      if (e.dv > 17) pop(CRASH_WORDS[(Math.random() * CRASH_WORDS.length) | 0], _v.copy(e.pos).setY(e.pos.y + 1.2), 'part', 1);
    } else if (e.type === 'glass') {
      SND.play.glass(); fx.shatter(e.pos, carVel(_v), e.small ? 8 : 40, 0xbfe3f2, e.small ? 0.05 : 0.075);
    } else if (e.type === 'part') {
      SND.play.part(); fx.sparks(e.pos, 10, 6);
      if (e.name === 'cone') { SND.jingleBreak(); fx.creamBurst(e.pos, carVel(_v), 0.6); }
      if (PART_LABEL[e.name]) pop(PART_LABEL[e.name], e.pos, 'part', 2);
      else if (e.name.startsWith('wheel')) pop('WHEEL!', e.pos, 'part', 2.5);
    } else if (e.type === 'wings') { // glider wings shoot out
      SND.play.swoosh(); pop('WINGS!', _v.copy(car.group.position).setY(car.group.position.y + 1.4), '', 2);
    } else if (e.type === 'eject') {
      SND.play.flip(); ui.trick('EJECTED!', 'gold'); pop(`+$${PAY.eject}`, e.pos, '', 4); W.stands.cheer(0.9);
    } else if (e.type === 'trick') {
      SND.play.flip(); ui.trick(e.name + '!'); W.stands.cheer(0.7);
      pop(`+$${e.kind === 'roll' ? PAY.perRoll : PAY.perFlip}`, car.group.position, '', 4);
    } else if (e.type === 'clean') {
      run.clean = true; SND.play.record(); ui.trick('PERFECT LANDING!', 'gold'); pop(`+$${PAY.clean}`, e.pos, '', 4); W.stands.cheer(0.9); SND.play.cheer(0.7);
    } else if (e.type === 'rocketOut') { // burnt out: the spent rocket falls away, trailing smoke
      const r = B.rocket;
      if (r && !r.part.off) { car.detach(r.part); run.spent = { obj: r.grp, t: 1.6 }; }
      ui.boostState('rocket', true);
    } else if (e.type === 'land') {
      run.landed = true; run.landZ = Math.max(0, e.z); buzz(40);
      { const k = clamp(run.landZ / 160, 0.3, 1); W.stands.cheer(k); SND.play.cheer(k * 0.8); }
      pop(`${Math.round(run.landZ)} m`, _v.copy(car.group.position).setY(car.group.position.y + 2), 'big', 5);
      const tk = target.score(e.x || 0, e.z);
      if (tk) onTarget(tk);
      if (run.landZ > S.best && S.best > 0) {
        if (tk) setTimeout(() => { if (state === 'run') ui.trick('NEW RECORD!', 'gold'); }, 1200); else ui.trick('NEW RECORD!', 'gold');
        SND.play.record(); fx.confetti(_v.copy(car.group.position).setY(car.group.position.y + 1.5), 110);
      }
      ui.hint('');
    }
  }
  car.events.length = 0;
  if (tntGo) blowTnt();
  if (bounceDv) bounce(bounceDv);
}

// ---------- crash photo ----------
// a second camera takes one picture per run: the crash (an explosion beats it), or the top of the jump if the car
// never really crashed, or the wreck at rest. Kinds in order of preference; a better one replaces a worse one.
const SHOT_RANK = { rest: 0, air: 1, crash: 2, boom: 3 };
function planShot(kind, delay) {
  if (!run || state !== 'run') return;
  const have = Math.max(photo.has ? SHOT_RANK[photo.kind] : -1, run.shotAt !== null ? SHOT_RANK[run.shotKind] : -1);
  if (SHOT_RANK[kind] <= have) return;
  run.shotAt = run.simT + delay; run.shotKind = kind;
}
// where the camera stands: on the +x side the sun is behind the camera and the grandstands are behind the car.
// [side, angle ahead of square-on (radians), distance in car lengths, height]; the next spot if something blocks the view
const SHOT_SPOTS = {
  crash: [[1, 0.42, 2.2, 1.6], [1, -0.45, 2.2, 1.6], [1, 0.42, 3, 4.5], [-1, 0.42, 2.2, 1.8], [-1, -0.45, 2.6, 4]],
  air: [[1, -0.25, 2.6, -2.6], [1, 0.3, 2.6, -1.5], [-1, -0.25, 2.6, -2.6]],
};
SHOT_SPOTS.boom = SHOT_SPOTS.crash; SHOT_SPOTS.rest = [[1, 0.5, 2.3, 2.6], [1, -0.5, 2.3, 2.6], [-1, 0.5, 2.3, 2.6], [-1, -0.5, 2.3, 2.6]];
let shotRay = null;
function clearView(from, to, room) {
  _w.copy(to).sub(from); const d = _w.length(); if (d < 0.1) return true; _w.divideScalar(d);
  if (!shotRay) shotRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  shotRay.origin = { x: from.x, y: from.y, z: from.z }; shotRay.dir = { x: _w.x, y: _w.y, z: _w.z };
  const hit = rw.castRay(shotRay, d, true, undefined, undefined, undefined, car.rb);
  return !hit || hit.timeOfImpact > d - room;
}
// how good a camera spot is: nothing in the way, and no floodlight tower standing straight up out of the car
function spotScore(pos, look, L) {
  if (!clearView(pos, look, L * 0.75)) return -1;
  const ax = look.x - pos.x, az = look.z - pos.z, a0 = Math.atan2(ax, az), d0 = Math.hypot(ax, az);
  let s = 1;
  for (const [px, pz] of W.poles) {
    const bx = px - pos.x, bz = pz - pos.z, d = Math.hypot(bx, bz);
    if (d < d0 || d > 110) continue;
    let da = Math.abs(Math.atan2(bx, bz) - a0); if (da > Math.PI) da = 2 * Math.PI - da;
    if (da < 0.17) s -= 0.5;
  }
  return s;
}
function snapPhoto(kind) {
  const p = car.group.position, S0 = car.S, L = Math.max(3.6, S0.L, (S0.clear + S0.H + S0.r * 2) * 1.4), spots = SHOT_SPOTS[kind]; // tall trucks need room too
  const look = _l.copy(p); look.y += kind === 'air' ? 0 : 0.35;
  const pos = _t, best = new THREE.Vector3();
  let top = -2;
  for (let i = 0; i < spots.length; i++) {
    const [side, ang, dl, hgt] = spots[i], d = dl * L;
    pos.set(p.x + side * Math.cos(ang) * d, 0, p.z + Math.sin(ang) * d);
    const g = W.heightAt(pos.z, pos.x);
    pos.y = kind === 'air' ? Math.max(g + 1.5, p.y + hgt) : g + hgt;
    const sc = spotScore(pos, look, L) - i * 0.01; // the earlier spots are the better pictures
    if (sc > top) { top = sc; best.copy(pos); }
    if (sc > 0.9) break;
  }
  photo.take(renderer, c => { if (post) post.render(W.scene, c); else renderer.render(W.scene, c); }, best, look, kind === 'boom' ? 56 : kind === 'air' ? 46 : 48, kind);
}
// what the share card says
const SITE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(location.hostname) && !/^\d+(\.\d+)+$/.test(location.hostname) ? location.host : 'ramp-wreck.pages.dev';
function shareData(title, dist, total, dmg, flips, rolls, record) {
  const name = carById(S.car).name, d = new Date(), p2 = n => String(n).padStart(2, '0');
  const badge = record ? 'NEW\nRECORD!' : run.tnt ? 'KABOOM!' : run.target === 2 ? 'BULLSEYE!' : run.strikes ? 'STRIKE!' : car.ejected ? 'EJECTED!' : run.booms ? 'KABOOM!' : run.gold ? 'GOLD\nRING!' : null;
  const chips = [
    run.target === 2 && badge !== 'BULLSEYE!' ? 'BULLSEYE' : run.target === 1 ? 'ON TARGET' : null,
    run.strikes && badge !== 'STRIKE!' ? 'STRIKE' : null,
    run.tnt && badge !== 'KABOOM!' ? 'TNT' : null,
    run.rocket ? 'ROCKET' : null,
    run.bounces > 1 ? `${run.bounces} BOINGS` : null,
    car.ejected && badge !== 'EJECTED!' ? 'EJECTED' : null,
    flips ? `${flips} FLIP${flips > 1 ? 'S' : ''}` : null,
    rolls ? `${rolls} ROLL${rolls > 1 ? 'S' : ''}` : null,
    `${dmg}% WRECKED`,
    run.smashed > 1 ? `${run.smashed} SMASHED` : null,
    `${car.airTime.toFixed(1)}s AIR`,
  ].filter(Boolean);
  const text = `I launched my ${name} ${dist} m off the ramp in Ramp Wreck and wrecked it ${dmg}%${record ? ' (new record!)' : ''}. Can you beat that? https://${SITE}`;
  return { title, dist, total, car: name, badge, chips, site: SITE, date: `'${p2(d.getFullYear() % 100)} ${p2(d.getMonth() + 1)} ${p2(d.getDate())}`, text };
}

// ---------- goals ----------
function runStats() {
  const c = car.flipCount;
  return { dist: run.landed ? run.landZ : 0, flips: c.back + c.front, smashed: run.smashed, air: car.airTime, kmh: run.maxSpeed * 3.6, dmg: car.damage, booms: run.booms, eject: car.ejected ? 1 : 0, clean: run.clean ? 1 : 0, pins: run.pins, strikes: run.strikes, rings: run.rings + run.gold, gold: run.gold, target: run.target ? 1 : 0, bull: run.target === 2 ? 1 : 0 };
}
function checkGoals() {
  const st = runStats();
  for (const k of S.ms.active) {
    if (run.goalsDone.includes(k)) continue;
    const m = missionInfo(S.ms, k);
    if (st[m.stat] >= m.target - 1e-6) { run.goalsDone.push(k); ui.goal(m.text, m.reward); SND.play.coin(); }
  }
}

// skid marks and dust where the tyres slide over the ground after the landing
function tyreMarks(fdt) {
  _ax.set(1, 0, 0).applyQuaternion(car.group.quaternion);
  carVel(_w);
  for (const w of car.wheels) {
    if (w.off || !w.contact || !car.touched) { fx.skid(w, null); continue; }
    const k = clamp((w.slip - 1.2) / 8, 0, 1) * clamp(0.35 + w.load * 0.45, 0.35, 1);
    _sd.copy(_ax).addScaledVector(w.cn, -_ax.dot(w.cn));
    if (_sd.lengthSq() < 1e-4) { fx.skid(w, null); continue; }
    _sd.normalize();
    fx.skid(w, w.cp, _sd, car.tireW * 0.9, k * 0.62);
    if (w.slip > 3 && Math.random() < fdt * (8 + w.slip * 1.2)) fx.trail(w.cp, _w, clamp(w.slip / 18, 0.25, 1));
  }
}

function updateRun(dt) {
  const inp = { lean: (input.fwd || input.kFwd ? 1 : 0) - (input.back || input.kBack ? 1 : 0), nitro: input.nitro || input.kNitro };
  if (state === 'countdown') {
    run.countdown -= dt;
    const n = Math.ceil(run.countdown);
    if (n < run.beep && n >= 1) { run.beep = n; ui.countdown(n); SND.play.beep(false); }
    if (run.countdown <= 0) {
      state = 'run'; ui.show('run'); ui.countdown(0); SND.play.beep(true); replay.setRec(true);
      if (W.life && W.life.launch) W.life.launch(car.group.position); // at Jet Field: the display team roars over
    }
    stepPhysics(dt, { lean: 0, nitro: false });
  } else {
    run.t += dt; run.simT += dt * timeScale;
    replay.now(run.simT);
    stepPhysics(dt, inp);
  }
  handleEvents();
  car.sync(dt * timeScale);
  props.sync();
  if (run.launched) { props.pinCheck(onPinDown); updateSnowmen(dt * timeScale); }
  if (car.rb) { // rings count only on the way out, before the first touch down
    const p = car.group.position;
    if (run.prevP) rings.check(run.prevP, p, r => { if (!car.touched) onRing(r); else r.hit = false; });
    run.prevP = (run.prevP || new THREE.Vector3()).copy(p);
  }
  rings.update(dt * timeScale);
  const fdt = dt * timeScale;
  if (car.boosting) { car.exhaustWorld(_v); car.forward(_f).multiplyScalar(-1); fx.flame(_v, _f, carVel(_w)); }
  updateBoosts(dt, fdt);
  run.boostK += ((car.boosting ? 1 : 0) - run.boostK) * damp(car.boosting ? 8 : 3, dt);
  run.hurt = Math.max(0, run.hurt - dt * 1.6);
  if (car.rb) tyreMarks(fdt);
  if (car.rb && car.damage > 45) {
    run.smokeT -= fdt;
    if (run.smokeT <= 0) { run.smokeT = car.damage > 80 ? 0.05 : 0.11; car.hoodWorld(_v); fx.smoke(_v, 1, 0.6, car.damage > 75); if (car.damage > 88 && Math.random() < 0.35) fx.fire(_v, 1, 0.5); }
  }
  if (state === 'run') { run.maxSpeed = Math.max(run.maxSpeed, car.speed); checkGoals(); }
  if (run.launched && car.rb && !car.touched && car.rb.linvel().y < 0) planShot('air', 0);
  if (run.launched) {
    run.sinceLaunch += dt;
    if (car.touched) run.sinceLand += dt;
    run.restT = car.speed < 1.0 ? run.restT + dt : 0;
    if (run.endT === null && (run.forceEnd || (car.touched && run.restT > 1.3) || run.sinceLand > 13 || run.sinceLaunch > 40)) run.endT = 0;
    if (run.endT !== null) { run.endT += dt; if (run.endT > (run.forceEnd ? 0.15 : 1.1)) finishRun(); }
  }
  if (state === 'run') replay.sample(engArgs, run.launched, car.touched);
  ui.speedFx(state === 'run' ? clamp((car.speed - 28) / 45, 0, 1) * (car.touched ? 0 : 1) : 0, run.boostK, run.hurt);
  ui.hud({
    dist: run.landed ? run.landZ : Math.max(0, car.group.position.z), landed: run.landed, speed: car.speed, dmg: car.damage,
    cash: runCash(), fuel: car.fuelMax ? car.fuel / car.fuelMax : 0, canEnd: run.launched && run.sinceLaunch > 1.5 && run.endT === null,
  });
}

// boost effects that run every frame: the rocket's exhaust, sparks off the TNT fuse, smoke from the spent rocket
function updateBoosts(dt, fdt) {
  const B = car.boost;
  if (car.rocketT > 0 && B.rocket && !B.rocket.part.off) {
    rocketNozzle(car, _v); car.forward(_f).multiplyScalar(-1);
    fx.rocketTrail(_v, _f, carVel(_w), run.nozzleP);
    run.nozzleP = (run.nozzleP || new THREE.Vector3()).copy(_v);
  }
  if (B.tnt && !run.tnt) {
    run.fuseT -= fdt;
    if (run.fuseT <= 0) { run.fuseT = 0.05; fuseTip(car, _v); fx.sparks(_v, 1, 1.8); }
    if (state === 'run' && car.touched && run.sinceLand > 0.65) blowTnt(); // a soft landing still sets it off
  }
  if (run.spent) {
    run.spent.t -= fdt;
    if (run.spent.t <= 0) run.spent = null;
    else if (Math.random() < 0.7) { run.spent.obj.getWorldPosition(_v); fx.smoke(_v, 1, 0.5 + run.spent.t * 0.25); }
  }
}

// engine pitch from a pretend gearbox
function gearRpm(f) {
  const g = [0, 0.2, 0.4, 0.6, 0.8, 1.25];
  let i = 0; while (i < 4 && f > g[i + 1]) i++;
  return 0.3 + 0.7 * clamp((f - g[i]) / (g[i + 1] - g[i]), 0, 1);
}
function engineSound(dt) {
  if (state === 'replay') { SND.engineUpdate(...replay.engine()); return; }
  if (!car || state === 'garage' || state === 'boot') { SND.engineUpdate(false, 0, 0, 0, false, 0); return; }
  let on = true, rpm, thr = 0;
  const nit = input.nitro || input.kNitro;
  if (state === 'countdown') { rpm = nit ? 0.75 : 0.16; thr = nit ? 1 : 0.15; }
  else if (car.mode === 'rails') { rpm = gearRpm(car.v / car.vTop); thr = 1; }
  else {
    const target = car.touched ? 0.14 : car.boosting ? 1 : 0.55;
    run.rpm += (target - run.rpm) * damp(car.touched ? 2 : 4, dt);
    rpm = run.rpm; thr = car.boosting ? 1 : 0;
    on = !(car.touched && car.damage > 65) && state !== 'results';
  }
  if (car.mode === 'rails') run.rpm = rpm;
  engArgs = [on, rpm, thr, car.speed, car.boosting, car.scrape, car.rocketT > 0];
  SND.engineUpdate(...engArgs);
}

// the news helicopter's rotor: louder the nearer it is, panned to its side of the screen, pitched up as it closes in
const _hc = new THREE.Vector3(), _hr = new THREE.Vector3();
let heliD = -1, heliClose = 0;
function chopperSound(dt) {
  if (!W.chopper || state === 'boot' || dt <= 0) { SND.chopperSound(0); heliD = -1; return; }
  if (state === 'replay' && replay.shot === 'heli') { SND.chopperSound(0.6, 0, 1); heliD = -1; return; } // inside it
  _hc.subVectors(W.chopper.group.position, camera.position);
  const d = Math.max(1, _hc.length());
  let closing = heliD < 0 ? 0 : (heliD - d) / dt; heliD = d;
  if (Math.abs(closing) > 150) closing = heliClose; // a camera cut, not real motion
  heliClose += (Math.max(-70, Math.min(70, closing)) - heliClose) * damp(6, dt);
  const dop = 343 / (343 - heliClose);
  _hr.set(1, 0, 0).applyQuaternion(camera.quaternion);
  const level = Math.min(1, (24 / d) ** 1.1) * (state === 'garage' ? 0.6 : 1);
  SND.chopperSound(level, Math.max(-1, Math.min(1, _hc.dot(_hr) / d)) * 0.85, dop);
}

// Jet Field's aircraft: the loudest airliner and the display team, panned and pitched like the helicopter
const _jc = new THREE.Vector3();
function jetSounds() {
  const src = W.life && W.life.sources;
  let jl = 0, jp = 0, jd = 1, ll = 0, lpn = 0, ld = 1;
  if (src && state !== 'boot') {
    _hr.set(1, 0, 0).applyQuaternion(camera.quaternion);
    for (const s of src) {
      const loud = s.loud; if (loud <= 0) continue;
      _jc.subVectors(s.pos, camera.position);
      const d = Math.max(1, _jc.length()), level = Math.min(1, ((s.kind === 'jets' ? 130 : 150) / d) ** 1.25) * loud;
      const closing = -s.vel.dot(_jc) / d, dop = clamp(343 / (343 - clamp(closing, -200, 200)), 0.6, 1.8), pan = clamp(_jc.dot(_hr) / d, -1, 1) * 0.85;
      if (s.kind === 'jets') { jl = level; jp = pan; jd = dop; } else if (level > ll) { ll = level; lpn = pan; ld = dop; }
    }
  }
  const k = state === 'garage' ? 0.7 : 1;
  SND.jetSound('liner', ll * k, lpn, ld); SND.jetSound('jets', jl * k, jp, jd);
}

// ---------- camera ----------
function updateCamera(dt) {
  let fov = 55, k = 5;
  const aspect = innerWidth / innerHeight, portrait = aspect < 1;
  if (state === 'replay') {
    const c = replay.camera(dt, aspect);
    camera.clearViewOffset();
    camera.position.copy(c.pos).addScaledVector(fx.shakeOffset(_s), 0.7); camera.lookAt(c.look);
    camera.fov = c.fov; camera.updateProjectionMatrix();
    return;
  }
  if (freeCam) { // test hook: a fixed camera for close-up renders
    camera.clearViewOffset(); camera.position.copy(freeCam.pos); camera.lookAt(freeCam.look);
    camera.fov = freeCam.fov || 40; camera.updateProjectionMatrix(); return;
  }
  // narrow portrait screens get a wider lens; wide screens pull the camera in so the car stays big
  const zoom = portrait ? 1 : clamp(1.22 - aspect * 0.2, 0.8, 1);
  const fovAdd = portrait ? clamp((1 - aspect) * 20, 0, 11) : -3;
  if (state === 'garage' || state === 'boot') {
    const rect = ui.panelRect(), Wd = innerWidth, Ht = innerHeight;
    let fw = 1, fh = 1, ox = 0, oy = 0;
    if (rect && rect.width > 0) {
      if (rect.width < Wd * 0.9) { fw = (Wd - rect.width) / Wd; ox = rect.width / 2; fh = (Ht - 64) / Ht; oy = -32; } // panel at the side; keep clear of the top bar
      else { fh = (rect.top - 70) / Ht; oy = (Ht - rect.top - 70) / 2; }
    }
    if (ox || oy) camera.setViewOffset(Wd, Ht, ox, oy, Wd, Ht); else camera.clearViewOffset();
    fov = aspect < 1 ? 56 : 42;
    const vh = fov * Math.PI / 360, hh = Math.atan(Math.tan(vh) * aspect);
    const half = Math.min(Math.atan(Math.tan(hh) * fw), Math.atan(Math.tan(vh) * Math.max(0.3, fh)));
    // fit the car's length and height (the monster truck is tall) into the free part of the screen
    const S0 = car ? car.S : { L: 4.5, W: 1.9, tw: 0.8, clear: 0.3, H: 0.6 }, L = S0.L, ht = S0.clear + S0.H + (car ? car.F.ch : 0.7);
    const R = Math.max(L * 0.52, 0.5 * Math.hypot(L, Math.max(S0.W, 2 * S0.tw + (car ? car.tireW : 0.2))));
    const vHalf = Math.atan(Math.tan(vh) * Math.max(0.3, fh));
    const d = clamp(Math.max((R + 0.3) / Math.sin(half), (ht * 0.55 + 0.25) / Math.tan(vHalf)), 6, 24);
    const az = 0.98 + Math.sin(time * 0.13) * 0.06; // sun from the side of the view
    _t.set(PIT.x + Math.sin(az) * d, PIT_TOP + 1.0 + d * 0.12, PIT.z + Math.cos(az) * d);
    _l.set(PIT.x, PIT_TOP + Math.max(0.75, ht * 0.44), PIT.z);
    k = 3;
  } else if (car) {
    camera.clearViewOffset();
    const p = car.group.position, sp = car.speed;
    if (!run.launched) {
      cam.mode = 'chase';
      // follow the deck: on the drop the camera stays above the slope behind the car
      const lift = p.y - W.heightAt(p.z, 0), back = (7 + sp * 0.06) * zoom, bz = p.z - back;
      const deckBehind = bz > W.track.startZ ? W.heightAt(bz, 0) + lift : p.y;
      _t.set(p.x * 0.5, Math.max(p.y, deckBehind) + (2.3 + sp * 0.015) * zoom, bz);
      const lz = p.z + 6, ahead = lz < 0 ? W.heightAt(lz, 0) + lift : p.y;
      _l.set(p.x, p.y + 0.9 + (ahead - p.y) * 0.5, lz);
      fov = 58 + Math.min(18, sp * 0.3); k = 9;
      if (state === 'countdown') {
        // intro: swing from the front corner of the car round to the chase position
        const u = smooth((3.2 - run.countdown) / 2.7), a = 2.5 * (1 - u), r = 6.2 * zoom;
        _v.set(p.x + Math.sin(a) * r, p.y + 0.55 + 0.5 * u, p.z - Math.cos(a) * r);
        _t.lerpVectors(_v, _t, u * u);
        _v.set(p.x, p.y + 0.35, p.z);
        _l.lerpVectors(_v, _l, u * u);
        fov = 50 + 8 * u; k = 12;
      }
    } else if (!car.touched) {
      cam.mode = 'air';
      carVel(_v);
      const s2 = Math.min(sp, 40);
      _t.set(p.x + (5.5 + s2 * 0.08) * zoom, p.y + (2.2 + s2 * 0.03) * zoom, p.z - (6 + s2 * 0.1) * zoom);
      const ahead = Math.min(sp * 0.12, 2.5) / Math.max(sp, 0.01);
      _l.copy(p).addScaledVector(_v, ahead);
      fov = 60 + Math.min(10, sp * 0.14); k = 4.5;
    } else {
      if (cam.mode !== 'crash') { cam.mode = 'crash'; cam.orbit = Math.atan2(cam.pos.x - p.x, cam.pos.z - p.z); }
      cam.orbit += dt * 0.28;
      const r = (9.5 + Math.min(sp, 25) * 0.18) * zoom;
      _t.set(p.x + Math.sin(cam.orbit) * r, Math.max(p.y, 0) + 3.4 * zoom, p.z + Math.cos(cam.orbit) * r);
      _l.copy(p);
      fov = 55; k = 2.6;
    }
    // lead the targets by the car's speed so the smoothing doesn't leave the camera trailing far behind
    if (state === 'run') {
      carVel(_v); const lead = cam.mode === 'crash' ? 0.5 : 1;
      _t.addScaledVector(_v, lead / k); _l.addScaledVector(_v, lead / (k * 1.5));
    }
    if (run && cam.mode !== 'crash') fov += run.boostK * (cam.mode === 'chase' ? 7 : 4);
    fov = Math.min(fov + fovAdd, portrait ? 84 : 76);
  }
  if (cam.snap) { cam.pos.copy(_t); cam.look.copy(_l); cam.fov = fov; cam.snap = false; }
  cam.pos.lerp(_t, damp(k, dt)); cam.look.lerp(_l, damp(k * 1.5, dt));
  const gy = W.heightAt(cam.pos.z, cam.pos.x) + 0.8;
  if (cam.pos.y < gy) cam.pos.y = gy;
  camera.position.copy(cam.pos).add(fx.shakeOffset(_s));
  camera.lookAt(cam.look);
  cam.fov += (fov - cam.fov) * damp(3, dt);
  camera.fov = cam.fov; camera.updateProjectionMatrix();
}

// ---------- frame ----------
let last = 0, frameAcc = 0, frames = 0, pr = 1, prMax = 1, prT = -3; // the first seconds include shader compiles: not counted
const forceBloom = /[?&]bloom/.test(location.search);
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  if (post) { renderer.getDrawingBufferSize(_dbs); post.setSize(_dbs.x, _dbs.y); }
}
// glow on bright things; dropped for good if the device can't keep up even at the lowest resolution
function setBloom(on) {
  if (!on && post) { post.dispose(); post = null; console.log('bloom off'); }
  if (on && !post) { try { post = createPost(renderer, { samples: mobile ? 2 : 4 }); } catch (e) { post = null; } if (post) resize(); }
  fx.setHdr(post ? 2.4 : 1); setFlameHdr(post ? 2.6 : 1); setBoostHdr(post ? 2.6 : 1); if (rings) rings.setHdr(post ? 2.4 : 1); if (target) target.setHdr(post ? 2.4 : 1); if (W) W.setHdr(!!post);
}
// the graphics setting: auto starts sharp and steps down when frames run slow, fast starts low, best never steps down
function applyGfx() {
  prMax = S.gfx === 'fast' ? 1 : Math.min(devicePixelRatio || 1, mobile && S.gfx !== 'best' ? 1.75 : 2);
  pr = prMax; renderer.setPixelRatio(pr); resize();
  slowBloom = 0; prT = -1.5; frameAcc = 0; frames = 0;
  setBloom(S.gfx !== 'fast' && !/[?&]nobloom/.test(location.search));
}
function adapt(dt) {
  if (S.gfx === 'best') return;
  frameAcc += dt; frames++; prT += dt;
  if (prT < 0) { frameAcc = 0; frames = 0; return; }
  if (prT < 2.5) return;
  const avg = frameAcc / frames; frameAcc = 0; frames = 0; prT = 0;
  // too slow: the glow goes first (after two slow spells), then the resolution comes down step by step
  if (avg > 0.024 && post && !forceBloom) { if (++slowBloom >= 2) setBloom(false); return; }
  slowBloom = 0;
  if (avg > 0.024 && pr > 1) { pr = Math.max(1, pr - 0.25); renderer.setPixelRatio(pr); resize(); }
  else if (avg < 0.0135 && pr < prMax) { pr = Math.min(prMax, pr + 0.125); renderer.setPixelRatio(pr); resize(); }
}
let testK = 1; // test hook: slows the whole game down, to frame a moment for a screenshot
function frame(now) {
  const dt = Math.min(1 / 20, Math.max(0, (now - (last || now)) / 1000)) * testK;
  last = now; time += dt;
  if (slowT > 0) { slowT -= dt; timeScale = slowT > 0.45 ? 0.28 : 0.28 + 0.72 * (1 - slowT / 0.45); if (slowT <= 0) timeScale = 1; }
  SND.setSlowmo(clamp((1 - timeScale) / 0.72, 0, 1));
  if (state === 'garage' || state === 'boot') {
    if (!freeCam) W.turntable.rotation.y += dt * 0.35;
    parkOnTurntable();
  } else if ((state === 'countdown' || state === 'run') && car && rw) updateRun(dt);
  else if (state === 'replay') {
    const r = replay.step(dt);
    timeScale = r.rate; ui.replaySlow(replay.slow);
    const heli = replay.shot === 'heli'; // the camera is in the helicopter: hide it, and show the TV viewfinder
    ui.replayCam(heli, replay.clock); W.chopper.setHidden(heli, heli ? camera.position : null);
    if (r.done) endReplay();
  }
  else if (state === 'results' && car && rw) {
    stepPhysics(dt, { lean: 0, nitro: false }); car.events.length = 0; car.sync(dt); props.sync();
  }
  if (car && car.boost) car.boost.tick();
  if (car && car.mods && state !== 'replay') car.mods.tick(dt * (state === 'garage' || state === 'boot' ? 1 : timeScale), state);
  if (car && state !== 'garage' && state !== 'boot') target.update(dt * timeScale, car.group.position, state === 'replay' ? replay.touched : car.touched);
  updatePops(dt);
  engineSound(dt);
  fx.update(dt * (state === 'garage' ? 1 : timeScale), camera, innerWidth, innerHeight);
  updateCamera(dt);
  W.update(dt, car && state !== 'garage' ? car.group.position : _v.set(PIT.x, 0, PIT.z), camera, state);
  chopperSound(dt);
  jetSounds();
  if (state === 'run' && run && run.shotAt !== null && run.simT >= run.shotAt && car && car.rb) { snapPhoto(run.shotKind); run.shotAt = null; }
  renderer.info.reset();
  if (post) post.render(W.scene, camera); else renderer.render(W.scene, camera);
  adapt(dt);
}

// ---------- start-up ----------
async function start(hot) {
  S = loadSave(hot);
  ui = createUI(H);
  try {
    ui.loading(0.08, 'Loading fonts…');
    await Promise.race([Promise.all(['64px "Lilita One"', '700 16px Barlow', '800 16px Barlow', '600 16px Barlow'].map(f => document.fonts.load(f))), sleep(3500)]).catch(() => {});
    ui.loading(0.3, 'Starting the physics engine…');
    await RAPIER.init();
    ui.loading(0.55, { snow: 'Building Frosty Peaks…', city: 'Lighting up Neon City…', air: 'Clearing the runway…' }[S.arena] || 'Building the desert…');
    await sleep(30);
    const canvas = document.getElementById('cv');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.info.autoReset = false; // counted per frame, across the bloom passes too
    prMax = S.gfx === 'fast' ? 1 : Math.min(devicePixelRatio || 1, mobile && S.gfx !== 'best' ? 1.75 : 2); pr = prMax;
    renderer.setPixelRatio(pr);
    setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
    camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 6000);
    resize();
    addEventListener('resize', resize);
    W = createWorld(renderer, { mobile, arena: S.arena, friction: arenaById(S.arena).ground });
    W.buildTrack(S.up.ramp);
    W.onTime = T => propGlow(T.neon || 1);
    W.onWeed = p => { if (state === 'run' && fx) { SND.play.swoosh(); pop('TUMBLEWEED!', p, 'part', 0.5); fx.dust(p, 3, 0.6); } };
    if (S.time !== 'day') W.setTime(S.time); else W.onTime(W.timeT);
    ui.loading(0.8, 'Placing the crates…');
    await sleep(20);
    props = new Props(W.scene, S.arena);
    decor = pitDecor(W.pit, S.arena, W.xmas);
    fx = new FX(W.scene, (z, x) => W.heightAt(z, x)); fx.setGround(S.arena); fx.shakeK = S.shake ? 1 : 0;
    SND.setFlavor(S.arena);
    rings = createRings(W.scene);
    target = createTarget(W.scene, (z, x) => W.heightAt(z, x)); target.setTime(S.time);
    photo = createPhoto();
    replay = createReplay({ fx, snd: SND.play, stands: W.stands, ui, heightAt: (z, x) => W.heightAt(z, x), arena: () => W.arena, extra: [[target, ['flash'], 'target'], [bfx, ['squash'], 'boost']] });
    setBloom(S.gfx !== 'fast' && !/[?&]nobloom/.test(location.search));
    bestFlag = makeBestFlag(); W.scene.add(bestFlag); placeBestFlag();
    showGarageCar(S.car);
    state = 'garage'; ui.show('garage'); ui.render(S);
    ui.loading(1, 'Ready!');
    if (post) renderer.setRenderTarget(post.target); // shaders are compiled for where they will draw
    renderer.compile(W.scene, camera);
    renderer.setRenderTarget(null);
    renderer.setAnimationLoop(frame);
    setTimeout(() => ui.hideLoading(), 250);
  } catch (e) {
    console.error(e);
    ui.loadError('Could not start: ' + (e && e.message ? e.message : e) + '. Try another browser.');
  }
}

function makeBestFlag() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 8), new THREE.MeshStandardMaterial({ color: 0xe8e8e8, metalness: 0.6, roughness: 0.4 }));
  pole.position.y = 2.1; pole.castShadow = true; g.add(pole);
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#ffd23f'; x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#1c1a21'; x.font = '64px "Lilita One", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('BEST', 128, 68);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8 }));
  flag.position.set(0, 3.7, 0.95); flag.rotation.y = Math.PI / 2; g.add(flag);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.8 }));
  ring.position.y = 0.03; g.add(ring);
  return g;
}

// ---------- input ----------
const unlockAudio = () => { SND.unlock(); if (S) { SND.setSound(!S.muted); SND.setMusic(S.music); } };
for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) addEventListener(ev, unlockAudio, { capture: true, passive: true });
const KEYS = { ArrowLeft: 'kBack', KeyA: 'kBack', ArrowRight: 'kFwd', KeyD: 'kFwd', Space: 'kNitro', ArrowUp: 'kNitro', KeyW: 'kNitro' };
addEventListener('keydown', e => {
  if (KEYS[e.code]) { input[KEYS[e.code]] = true; e.preventDefault(); return; }
  if (e.repeat) return;
  if (ui && ui.shotOpen) { if (e.code === 'Escape' || e.code === 'Enter') ui.closeShot(); return; }
  if (ui && ui.sheetOpen) { if (e.code === 'Escape') { SND.play.click(); ui.closeSheets(); } return; }
  if (state === 'replay') { if (e.code === 'Enter' || e.code === 'Escape' || e.code === 'Space') H.skipReplay(); return; }
  if (e.code === 'Enter') { if (state === 'garage') H.drive(); else if (state === 'results') H.again(); }
  if (e.code === 'Escape') { if (state === 'results') H.garage(); else H.endRun(); }
  if (e.code === 'KeyR' && state === 'results') H.replay();
});
addEventListener('keyup', e => { if (KEYS[e.code]) input[KEYS[e.code]] = false; });
addEventListener('blur', () => { for (const k in input) input[k] = false; });

// hooks for automated tests
window.__rw = {
  get state() { return state; }, get car() { return car; }, get run() { return run; }, get S() { return S; }, get W() { return W; }, get props() { return props; },
  input, drive: () => H.drive(), again: () => H.again(), garage: () => H.garage(), end: () => H.endRun(), buy: id => H.buyUp(id),
  get camera() { return camera; }, get fx() { return fx; }, get rings() { return rings; }, get replay() { return replay; }, playReplay: () => H.replay(), skipReplay: () => H.skipReplay(), get ui() { return ui; }, get bloom() { return !!post; }, get post() { return post; }, setBloom, audioLevel: () => SND.meter(), phoneShare: () => SND.phoneShare(), jingle: () => SND.jingleOn(), get audioState() { return SND.state(); }, setFreeCam(c) { freeCam = c && { pos: new THREE.Vector3().copy(c.pos), look: new THREE.Vector3().copy(c.look), fov: c.fov }; },
  showCar(id, pid) { previewId = id; showGarageCar(id, pid); }, slowmo(k) { testK = Math.max(0.0005, k); },
  arm(list) { S.armed = list.slice(); writeSave(S); ui.render(S); if (state === 'garage') showGarageCar(previewId || S.car); }, boost: id => H.boost(id),
  arena: id => H.arena(id), get decor() { return decor; },
  cheer: k => W.stands.cheer(k), setTime: t => { W.setTime(t); target.setTime(t); }, get target() { return target; }, get photo() { return photo; }, share: () => H.share(), get shareInfo() { return shareInfo; },
  info: () => { const i = renderer.info; return { calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, tex: i.memory.textures, progs: i.programs.length, pr: renderer.getPixelRatio() }; },
  setSave(d) { S = loadSave(d); writeSave(S); W.buildTrack(S.up.ramp); ui.render(S); placeBestFlag(); if (state === 'garage') showGarageCar(S.car); },
};

const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => S);
if (hot && hot.ready) hot.ready(start);
else start((hot && hot.data) || null);
