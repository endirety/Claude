// Sound, all synthesised with Web Audio. Tuned for phone speakers: most of the energy sits
// between 250 Hz and 4 kHz, and a compressor keeps everything loud without clipping.
let ac = null, sfx, mus, comp, out, slowLP, noise, eng = null;
let soundOn = true, musicOn = true, duck = 1;

const ok = () => ac && ac.state === 'running';
const biquad = (type, f, q = 0.7, gain = 0) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return b; };
const gainNode = v => { const g = ac.createGain(); g.gain.value = v; return g; };
function shaper(k) { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); } return c; }
function loopNoise() { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; s.start(ac.currentTime, Math.random() * 1.5); return s; }

// iPhones mute Web Audio when the ring/silent switch is on. Asking for a "playback" audio session
// (Safari 16.4+), or keeping a silent <audio> element looping (older iOS), lets the game be heard anyway.
let silentEl = null;
function iosPlayback() {
  try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { /* not supported */ }
  if (!silentEl) {
    const n = 4000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
    b.fill(128, 44);
    silentEl = document.createElement('audio');
    silentEl.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
    silentEl.loop = true; silentEl.setAttribute('playsinline', ''); silentEl.setAttribute('x-webkit-airplay', 'deny');
  }
  if (silentEl.paused && !document.hidden) silentEl.play().catch(() => {});
}

export function unlock() {
  if (soundOn || musicOn) iosPlayback();
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ac = new AC({ latencyHint: 'interactive' }); } catch (e) { try { ac = new AC(); } catch (e2) { return; } }
    comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.25;
    out = gainNode(soundOn ? 1 : 0); comp.connect(out); out.connect(ac.destination);
    // phone speakers can't play bass: cut it steeply before the compressor so it doesn't squash
    // the part they can play, and lift the presence range a little. Computers keep the low end.
    const phone = matchMedia('(pointer: coarse)').matches;
    const pre = gainNode(phone ? 1.25 : 1);
    if (phone) {
      const h1 = biquad('highpass', 210, 0.75), h2 = biquad('highpass', 210, 0.75), pres = biquad('peaking', 2600, 0.9, 4), sh = biquad('highshelf', 6500, 0.7, -3);
      pre.connect(h1); h1.connect(h2); h2.connect(pres); pres.connect(sh); sh.connect(comp);
    } else { const h = biquad('highpass', 35, 0.7); pre.connect(h); h.connect(comp); }
    slowLP = biquad('lowpass', 20000, 0.5); slowLP.connect(pre);
    sfx = gainNode(1); sfx.connect(slowLP);
    mus = gainNode(0); mus.connect(pre);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // iOS only starts audio after a sound plays inside a tap
    const s = ac.createBufferSource(); s.buffer = ac.createBuffer(1, 1, 22050); s.connect(ac.destination); s.start(0);
    buildEngine();
    setInterval(schedule, 30);
    document.addEventListener('visibilitychange', () => {
      if (!ac) return;
      if (document.hidden) { ac.suspend(); if (silentEl) silentEl.pause(); } else if (soundOn) ac.resume().catch(() => {});
    });
  }
  if (ac.state !== 'running' && !document.hidden) ac.resume().catch(() => {});
  applyMusic();
}

// loudness of everything coming out, 0..1 (used by the automated tests)
let an = null, anBuf = null;
export function meter() {
  if (!ac) return -1;
  if (!an) { an = ac.createAnalyser(); an.fftSize = 2048; anBuf = new Float32Array(an.fftSize); out.connect(an); }
  an.getFloatTimeDomainData(anBuf);
  let s = 0; for (const x of anBuf) s += x * x;
  return Math.sqrt(s / anBuf.length);
}

export const state = () => (ac ? ac.state : 'none');
// share of the output's energy that phone speakers can play (250 Hz to 5 kHz), for the tests
export function phoneShare() {
  if (!an) meter();
  if (!an) return -1;
  const f = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(f);
  let all = 0, mid = 0; const hz = ac.sampleRate / an.fftSize;
  for (let i = 1; i < f.length; i++) { const e = 10 ** (f[i] / 10), fr = i * hz; all += e; if (fr >= 250 && fr <= 5000) mid += e; }
  return all > 0 ? mid / all : 0;
}
export function setSound(on) { soundOn = on; if (out) out.gain.setTargetAtTime(on ? 1 : 0, ac.currentTime, 0.02); }
export function setMusic(on) { musicOn = on; applyMusic(); }
export function setDuck(v) { duck = v; applyMusic(); }
function applyMusic() { if (mus) mus.gain.setTargetAtTime(musicOn ? 0.3 * duck : 0, ac.currentTime, 0.3); }
export function setSlowmo(k) { if (slowLP) slowLP.frequency.setTargetAtTime(20000 * (1 - k) + 650 * k, ac.currentTime, 0.05); }

// ---------- engine, wind, nitro and scraping loops ----------
function buildEngine() {
  const t = ac.currentTime;
  const o1 = ac.createOscillator(); o1.type = 'sawtooth';
  const o2 = ac.createOscillator(); o2.type = 'sawtooth'; o2.detune.value = 14;
  const o3 = ac.createOscillator(); o3.type = 'square';
  const mix = gainNode(0.5), sub = gainNode(0.4);
  o1.connect(mix); o2.connect(mix); o3.connect(sub); sub.connect(mix);
  // amplitude wobble at the firing rate makes it sound like pistons rather than a buzzer
  const am = gainNode(0.75), lfo = ac.createOscillator(), lfoG = gainNode(0.3);
  lfo.connect(lfoG); lfoG.connect(am.gain); mix.connect(am);
  const shp = ac.createWaveShaper(); shp.curve = shaper(3); shp.oversample = '2x'; am.connect(shp);
  const hp = biquad('highpass', 110), pk = biquad('peaking', 950, 1.1, 8), lp = biquad('lowpass', 2000, 0.8), g = gainNode(0);
  shp.connect(hp); hp.connect(pk); pk.connect(lp); lp.connect(g); g.connect(sfx);
  const layer = (type, f, q) => { const n = loopNoise(), b = biquad(type, f, q), gg = gainNode(0); n.connect(b); b.connect(gg); gg.connect(sfx); return [gg, b]; };
  const [gIntake] = layer('bandpass', 1500, 0.9), [gWind, bWind] = layer('bandpass', 650, 0.5), [gNitro] = layer('highpass', 2200), [gScrape] = layer('bandpass', 3200, 1.6);
  // roof rocket: a rough roar with a crackle (noise through a distorting shaper) and a hiss on top
  const rn = loopNoise(), rb = biquad('bandpass', 560, 0.45), rs = ac.createWaveShaper(); rs.curve = shaper(6);
  const rl = biquad('lowpass', 2400, 0.6), gRocket = gainNode(0);
  rn.connect(rb); rb.connect(rs); rs.connect(rl); rl.connect(gRocket); gRocket.connect(sfx);
  const [gHiss] = layer('highpass', 3600);
  for (const o of [o1, o2, o3, lfo]) o.start(t);
  eng = { o1, o2, o3, lfo, lp, g, gIntake, gWind, bWind, gNitro, gScrape, gRocket, gHiss };
}
// rpm 0..1, throttle 0..1, speed m/s, boost bool, scrape 0..1, rocket bool (the roof rocket is burning)
export function engineUpdate(on, rpm, throttle, speed, boost, scrape, rocket = false) {
  if (!eng || !ok()) return;
  const t = ac.currentTime, f = 46 + rpm * 165;
  for (const o of [eng.o1, eng.o2]) o.frequency.setTargetAtTime(f, t, 0.025);
  eng.o3.frequency.setTargetAtTime(f / 2, t, 0.025); eng.lfo.frequency.setTargetAtTime(f / 2, t, 0.025);
  eng.lp.frequency.setTargetAtTime(700 + throttle * 1800 + rpm * 1400, t, 0.05);
  eng.g.gain.setTargetAtTime(on ? 0.11 + throttle * 0.14 : 0, t, 0.07);
  eng.gIntake.gain.setTargetAtTime(on ? throttle * rpm * 0.06 : 0, t, 0.08);
  const w = Math.min(1, speed / 75);
  eng.gWind.gain.setTargetAtTime(w * w * 0.55, t, 0.1); eng.bWind.frequency.setTargetAtTime(380 + w * 900, t, 0.1);
  eng.gNitro.gain.setTargetAtTime(boost ? 0.22 : 0, t, 0.04);
  eng.gScrape.gain.setTargetAtTime(Math.min(0.32, scrape), t, 0.04);
  eng.gRocket.gain.setTargetAtTime(rocket ? 0.3 : 0, t, rocket ? 0.03 : 0.12);
  eng.gHiss.gain.setTargetAtTime(rocket ? 0.16 : 0, t, rocket ? 0.03 : 0.1);
}

// ---------- the TV helicopter: blade slap, turbine whine and tail-rotor buzz ----------
// The slap is noise pulsed at the blade-pass rate: an oscillator with a custom wave (a sharp hit that dies away, once
// per cycle) drives the gain. Its level, filtering, pan and pitch follow where the helicopter is.
let rot = null;
function pulseWave(k, N) { // e^(-k·phase) per cycle as a band-limited wave (the DC part is added on the gain instead)
  const re = new Float32Array(N + 1), im = new Float32Array(N + 1), c = 2 * (1 - Math.exp(-k));
  for (let n = 1; n <= N; n++) {
    const w = 2 * Math.PI * n, d = k * k + w * w, x = Math.PI * n / (N + 1), s = Math.sin(x) / x; // Lanczos taper: no ringing
    re[n] = c * k / d * s; im[n] = c * w / d * s;
  }
  return ac.createPeriodicWave(re, im, { disableNormalization: true });
}
function buildRotor() {
  const t = ac.currentTime, K = 6.5, DEPTH = 1.5;
  const lfo = ac.createOscillator(); lfo.setPeriodicWave(pulseWave(K, 28)); lfo.frequency.value = 12.5;
  const depth = gainNode(DEPTH), am = gainNode(DEPTH * (1 - Math.exp(-K)) / K + 0.05); // the wave's mean, plus a floor of rotor wash
  lfo.connect(depth); depth.connect(am.gain);
  const n = loopNoise(), b1 = biquad('bandpass', 460, 0.75), b2 = biquad('bandpass', 1350, 1.3), g2 = gainNode(0.5);
  n.connect(b1); b1.connect(am); n.connect(b2); b2.connect(g2); g2.connect(am);
  const thump = ac.createOscillator(); thump.frequency.value = 72; const gT = gainNode(0.2); thump.connect(gT); gT.connect(am); // felt on computers
  const lp = biquad('lowpass', 4000, 0.6); am.connect(lp);
  // the turbine's whine and the tail rotor's buzz run steadily under the slap
  const w1 = ac.createOscillator(); w1.frequency.value = 3150; const w2 = ac.createOscillator(); w2.frequency.value = 1575;
  const gW = gainNode(0.011); w1.connect(gW); w2.connect(gW); gW.connect(lp);
  const tr = ac.createOscillator(); tr.type = 'sawtooth'; tr.frequency.value = 79;
  const bT = biquad('bandpass', 760, 2.2), gTr = gainNode(0.045); tr.connect(bT); bT.connect(gTr); gTr.connect(lp);
  const g = gainNode(0), pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
  lp.connect(g); if (pan) { g.connect(pan); pan.connect(sfx); } else g.connect(sfx);
  for (const o of [lfo, thump, w1, w2, tr]) o.start(t);
  rot = { lfo, b1, b2, thump, w1, w2, tr, bT, lp, g, pan };
}
// level 0..1 (how near it is), pan -1..1 (left or right of the camera), dop: Doppler factor (above 1 while it closes in)
export function chopperSound(level, pan = 0, dop = 1) {
  if (!ok()) return;
  if (!rot) { if (level <= 0.002) return; buildRotor(); }
  const t = ac.currentTime, f = (p, v, tc = 0.12) => p.setTargetAtTime(v, t, tc);
  f(rot.g.gain, level * 0.22, 0.15);
  f(rot.lp.frequency, 700 + 5200 * level ** 0.7, 0.2); // far away, only the low thud carries
  f(rot.lfo.frequency, 12.5 * dop); f(rot.b1.frequency, 460 * dop); f(rot.b2.frequency, 1350 * dop); f(rot.thump.frequency, 72 * dop);
  f(rot.w1.frequency, 3150 * dop); f(rot.w2.frequency, 1575 * dop); f(rot.tr.frequency, 79 * dop); f(rot.bT.frequency, 760 * dop);
  if (rot.pan) f(rot.pan.pan, pan, 0.1);
}

// ---------- jets: an airliner's turbofans, the display team's roar ----------
const jv = {};
function roughWave() { // a lumpy wave, for the crackle in a jet's roar
  const N = 24, re = new Float32Array(N), im = new Float32Array(N);
  for (let k = 1; k < N; k++) { const a = 1 / k, ph = Math.random() * 6.28; re[k] = a * Math.cos(ph); im[k] = a * Math.sin(ph); }
  return ac.createPeriodicWave(re, im);
}
function buildJet(kind) {
  const t = ac.currentTime, n = loopNoise(), lp = biquad('lowpass', 1500, 0.5), g = gainNode(0), pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
  let v;
  if (kind === 'jets') { // tearing broadband noise with a crackle in it, over a low rumble
    const b1 = biquad('bandpass', 520, 0.6), b2 = biquad('bandpass', 1500, 0.9), g2 = gainNode(0.55), am = gainNode(0.7);
    const lfo = ac.createOscillator(); lfo.setPeriodicWave(roughWave()); lfo.frequency.value = 9;
    const depth = gainNode(0.35); lfo.connect(depth); depth.connect(am.gain);
    n.connect(b1); b1.connect(am); n.connect(b2); b2.connect(g2); g2.connect(am); am.connect(lp);
    const rum = biquad('lowpass', 260, 0.7), gR = gainNode(0.8); n.connect(rum); rum.connect(gR); gR.connect(lp);
    lfo.start(t);
    v = { lp, g, pan, set: (f, d) => { f(b1.frequency, 520 * d); f(b2.frequency, 1500 * d); f(lfo.frequency, 9 * d); } };
  } else { // a deep rush of air with the fan's whine on top
    const b1 = biquad('bandpass', 380, 0.5); n.connect(b1); b1.connect(lp);
    const w1 = ac.createOscillator(); w1.frequency.value = 2350; const w2 = ac.createOscillator(); w2.type = 'triangle'; w2.frequency.value = 1180;
    const gW = gainNode(0.02); w1.connect(gW); w2.connect(gW); gW.connect(lp);
    w1.start(t); w2.start(t);
    v = { lp, g, pan, set: (f, d) => { f(b1.frequency, 380 * d); f(w1.frequency, 2350 * d); f(w2.frequency, 1180 * d); } };
  }
  lp.connect(g); if (pan) { g.connect(pan); pan.connect(sfx); } else g.connect(sfx);
  jv[kind] = v;
}
// kind 'liner' or 'jets'; level 0..1, pan -1..1, dop: Doppler factor (above 1 while it closes in)
export function jetSound(kind, level, pan = 0, dop = 1) {
  if (!ok()) return;
  if (!jv[kind]) { if (level <= 0.002) return; buildJet(kind); }
  const v = jv[kind], t = ac.currentTime, f = (p, x, tc = 0.12) => p.setTargetAtTime(x, t, tc);
  f(v.g.gain, level * (kind === 'jets' ? 0.42 : 0.3), 0.15);
  f(v.lp.frequency, (kind === 'jets' ? 600 + 6400 * level ** 0.6 : 420 + 4200 * level ** 0.7), 0.2); // far off, only the rumble carries
  v.set(f, dop);
  if (v.pan) f(v.pan.pan, pan, 0.1);
}

// ---------- one-shot sounds ----------
function env(g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
function burst(t, dur, peak, type, f, q, dest, sweepTo) {
  const s = ac.createBufferSource(); s.buffer = noise;
  const b = biquad(type, f, q); if (sweepTo) b.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = ac.createGain(); env(g, t, 0.004, peak, dur);
  s.connect(b); b.connect(g); g.connect(dest || sfx);
  s.start(t, Math.random() * Math.max(0, 1.9 - dur)); s.stop(t + dur + 0.05);
}
function tone(t, f0, f1, dur, peak, type, dest, a) {
  const o = ac.createOscillator(); o.type = type || 'sine';
  o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ac.createGain(); env(g, t, a || 0.004, peak, dur);
  o.connect(g); g.connect(dest || sfx); o.start(t); o.stop(t + dur + 0.05);
}
const R = Math.random;
export const play = {
  impact(s) { // s: strength 0..1
    if (!ok()) return; const t = ac.currentTime;
    burst(t, 0.12 + s * 0.45, 0.25 + s * 0.8, 'bandpass', 700 + s * 1100, 0.7);
    burst(t, 0.06, 0.25 + s * 0.4, 'highpass', 2600);
    tone(t, 170, 55, 0.22 + s * 0.2, 0.3 + s * 0.5);
    const base = 220 + R() * 380;
    [1, 2.41, 3.93, 5.87].forEach((r, i) => tone(t, base * r, base * r * 0.985, 0.18 + s * 0.6 / (i + 1), (0.05 + s * 0.12) / (i + 1), 'triangle'));
    if (s > 0.5) for (let i = 0; i < 6; i++) burst(t + 0.05 + R() * 0.4, 0.05, 0.1 + s * 0.15, 'bandpass', 1500 + R() * 2500, 2);
  },
  glass() {
    if (!ok()) return; const t = ac.currentTime;
    burst(t, 0.4, 0.55, 'highpass', 3600);
    for (let i = 0; i < 12; i++) { const f = 2500 + R() * 3800; tone(t + R() * 0.45, f, f, 0.05 + R() * 0.12, 0.05 + R() * 0.06); }
  },
  boom() {
    if (!ok()) return; const t = ac.currentTime;
    burst(t, 1.7, 1, 'lowpass', 2600, 0.7, null, 150);
    tone(t, 110, 32, 1.1, 0.9);
    for (let i = 0; i < 14; i++) burst(t + 0.05 + R() * 0.9, 0.04, 0.25, 'bandpass', 900 + R() * 2400, 1.5);
  },
  wood() { if (!ok()) return; const t = ac.currentTime; burst(t, 0.14, 0.45, 'bandpass', 720, 1.4); tone(t, 260, 190, 0.09, 0.25, 'triangle'); },
  thud(s) { if (!ok()) return; const t = ac.currentTime; burst(t, 0.12, 0.2 + s * 0.3, 'lowpass', 700); tone(t, 160, 70, 0.12, 0.2 + s * 0.2); },
  part() { if (!ok()) return; const t = ac.currentTime; burst(t, 0.28, 0.45, 'bandpass', 1900, 1.2, null, 800); const f = 500 + R() * 400; tone(t, f, f * 0.97, 0.35, 0.12, 'triangle'); },
  nitro() { if (!ok()) return; const t = ac.currentTime; burst(t, 0.5, 0.55, 'bandpass', 500, 0.8, null, 3400); },
  click() { if (!ok()) return; tone(ac.currentTime, 1500, 1500, 0.04, 0.14, 'triangle'); },
  coin() { if (!ok()) return; const t = ac.currentTime; tone(t, 1318.5, 1318.5, 0.09, 0.2, 'square'); tone(t + 0.075, 1760, 1760, 0.32, 0.18, 'square'); burst(t, 0.2, 0.07, 'highpass', 7000); },
  tick() { if (!ok()) return; tone(ac.currentTime, 2100, 2100, 0.025, 0.08, 'square'); },
  beep(hi) { if (!ok()) return; const f = hi ? 1320 : 660; tone(ac.currentTime, f, f, hi ? 0.5 : 0.16, 0.22, 'square'); },
  flip() { if (!ok()) return; const t = ac.currentTime; [880, 1109, 1319, 1760].forEach((f, i) => tone(t + i * 0.055, f, f, 0.14, 0.13, 'triangle')); },
  record() { if (!ok()) return; const t = ac.currentTime; [523, 659, 784, 1047, 1319].forEach((f, i) => tone(t + i * 0.09, f, f, 0.32, 0.16, 'square')); },
  deny() { if (!ok()) return; tone(ac.currentTime, 220, 180, 0.18, 0.18, 'square'); },
  swoosh() { if (!ok()) return; burst(ac.currentTime, 0.32, 0.28, 'bandpass', 800, 1, null, 2600); },
  ring(gold, n = 1) { // through a ring: a whoosh and a bright chime that climbs with each ring in a row
    if (!ok()) return; const t = ac.currentTime, up = 2 ** (Math.min(6, n - 1) * 2 / 12);
    burst(t, 0.35, 0.3, 'bandpass', 600, 0.9, null, 4200);
    const notes = gold ? [784, 988, 1175, 1568, 1976] : [659, 831, 988];
    notes.forEach((f, i) => { tone(t + i * 0.055, f * up, f * up, gold ? 0.5 : 0.3, gold ? 0.13 : 0.12, 'triangle'); tone(t + i * 0.055, f * up * 2, f * up * 2, 0.18, 0.03, 'sine'); });
    burst(t + 0.05, gold ? 0.6 : 0.35, 0.08, 'highpass', 7500);
  },
  spray() { // spray can: a quick rattle, then the hiss
    if (!ok()) return; const t = ac.currentTime;
    for (let i = 0; i < 3; i++) { const f = 2300 + R() * 700; tone(t + i * 0.05, f, f * 0.9, 0.03, 0.07, 'square'); }
    burst(t + 0.15, 0.45, 0.34, 'highpass', 4300);
    burst(t + 0.15, 0.45, 0.14, 'bandpass', 7200, 0.8);
  },
  poof(s = 0.6) { // a snowman bursting: a soft whump and a crunchy spray of snow
    if (!ok()) return; const t = ac.currentTime;
    burst(t, 0.3, 0.4 + s * 0.3, 'lowpass', 900, 0.7, null, 280); tone(t, 125, 55, 0.18, 0.3 + s * 0.15);
    burst(t + 0.02, 0.24, 0.2, 'bandpass', 3300, 1.3, null, 1700);
  },
  gift() { // a present bursting open: a papery rip and a sparkle of little bells
    if (!ok()) return; const t = ac.currentTime;
    burst(t, 0.12, 0.32, 'bandpass', 2300, 1.2, null, 4400);
    [1568, 2093, 2637, 3136].forEach((f, i) => { tone(t + 0.03 + i * 0.045, f, f, 0.4, 0.07, 'sine'); tone(t + 0.03 + i * 0.045, f * 2.76, f * 2.76, 0.12, 0.018, 'sine'); });
  },
  pin(s = 0.5) { // hollow plastic clack
    if (!ok()) return; const t = ac.currentTime, f = 880 + R() * 260;
    burst(t, 0.07, 0.3 + s * 0.3, 'bandpass', 2300 + R() * 500, 2.2);
    tone(t, f, f * 0.8, 0.09, 0.16 + s * 0.12, 'triangle'); tone(t + 0.004, f * 1.72, f * 1.5, 0.05, 0.08, 'triangle');
  },
  target(k = 1) { // landing on the target: a deep thump and a bell; the bullseye gets a fanfare and the crowd
    if (!ok()) return; const t = ac.currentTime;
    tone(t, 130, 48, 0.4, 0.7); burst(t, 0.22, 0.35, 'lowpass', 900);
    const notes = k === 2 ? [523, 659, 784, 1047, 1319, 1568] : [784, 1175, 1568];
    notes.forEach((f, i) => { tone(t + 0.07 + i * 0.075, f, f, k === 2 ? 0.42 : 0.32, 0.13, 'square'); tone(t + 0.07 + i * 0.075, f * 2, f * 2, 0.22, 0.035, 'sine'); });
    if (k === 2) play.cheer(1);
  },
  shutter() { // a camera: the mirror flips up, the shutter snaps, the film winds on
    if (!ok()) return; const t = ac.currentTime;
    burst(t, 0.03, 0.42, 'bandpass', 3400, 1.3); tone(t, 2300, 1100, 0.025, 0.1, 'square');
    burst(t + 0.065, 0.045, 0.36, 'bandpass', 2100, 1.1); tone(t + 0.065, 1500, 700, 0.035, 0.09, 'square');
    for (let i = 0; i < 5; i++) burst(t + 0.16 + i * 0.028, 0.02, 0.09, 'bandpass', 5200, 2);
  },
  strike() { // fanfare and the crowd going wild
    if (!ok()) return; const t = ac.currentTime;
    [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(t + i * 0.07, f, f, 0.3, 0.14, 'square'));
    play.cheer(1);
  },
  rocket() { // the roof rocket lights: a thump, then a rising FWOOSH
    if (!ok()) return; const t = ac.currentTime;
    tone(t, 140, 60, 0.3, 0.6); burst(t, 0.12, 0.5, 'lowpass', 1400);
    burst(t + 0.03, 0.9, 0.7, 'bandpass', 380, 0.7, null, 2600);
    burst(t + 0.05, 0.6, 0.25, 'highpass', 4000);
    for (let i = 0; i < 8; i++) burst(t + 0.05 + R() * 0.5, 0.03, 0.18, 'bandpass', 1200 + R() * 2600, 2);
  },
  kaboom() { // the TNT: a blast bigger than a barrel, with a second crack and debris raining down
    if (!ok()) return; const t = ac.currentTime;
    burst(t, 0.09, 1, 'highpass', 1800);
    burst(t, 1.9, 1, 'lowpass', 3200, 0.6, null, 120);
    tone(t, 120, 26, 1.5, 1); tone(t + 0.02, 240, 60, 0.6, 0.55, 'triangle');
    burst(t + 0.11, 1.3, 0.75, 'bandpass', 900, 0.6, null, 260);
    for (let i = 0; i < 26; i++) burst(t + 0.08 + R() ** 1.5 * 2, 0.03 + R() * 0.03, 0.12 + R() * 0.22, 'bandpass', 700 + R() * 3200, 1.6);
  },
  boing(n = 1) { // cartoon spring: a wobbling slide up, a little higher with every bounce
    if (!ok()) return; const t = ac.currentTime, k = 2 ** (Math.min(7, n - 1) / 12), dur = 0.5;
    const o = ac.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(230 * k, t); o.frequency.exponentialRampToValueAtTime(560 * k, t + 0.12); o.frequency.exponentialRampToValueAtTime(400 * k, t + dur);
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 17; lg.gain.setValueAtTime(70 * k, t); lg.gain.exponentialRampToValueAtTime(8 * k, t + dur);
    lfo.connect(lg); lg.connect(o.frequency);
    const g = ac.createGain(); env(g, t, 0.006, 0.42, dur);
    o.connect(g); g.connect(sfx); o.start(t); o.stop(t + dur + 0.05); lfo.start(t); lfo.stop(t + dur + 0.05);
    tone(t, 1400 * k, 900 * k, 0.12, 0.06, 'square');
    burst(t, 0.06, 0.25, 'lowpass', 600);
  },
  cheer(s = 0.6) { // a swell of crowd noise and a patter of claps; s: 0..1
    if (!ok()) return; const t = ac.currentTime, len = 1.2 + s * 0.65;
    const n = ac.createBufferSource(); n.buffer = noise;
    const b = biquad('bandpass', 1050, 0.55), g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12 + s * 0.2, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    n.connect(b); b.connect(g); g.connect(sfx); n.start(t, 0); n.stop(t + len + 0.05);
    for (let i = 0, k = Math.round(14 + s * 32); i < k; i++) burst(t + 0.08 + R() ** 1.4 * (len - 0.3), 0.03, 0.06 + R() * 0.1 + s * 0.04, 'bandpass', 1300 + R() * 1700, 1.4);
  },
};

// ---------- music: a looping 8-bar rock groove, scheduled ahead of time ----------
const BPM = 118, ST = 60 / BPM / 4;
const mtof = m => 440 * 2 ** ((m - 69) / 12);
const CHORDS = [[57, 0], [53, 1], [48, 1], [55, 1], [57, 0], [53, 1], [55, 1], [52, 1]]; // Am F C G Am F G E
const KICK = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0];
const SNARE = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1];
const BASS = [1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1, 0];
const ARP = [0, 1, 2, 1, 0, 2, 1, 2];
const SYN = [0, 1, 2, 3, 2, 1, 2, 3, 0, 2, 1, 3, 2, 3, 1, 2];
let nextT = 0, stepI = 0, bells = false, synth = false;
// each arena's touch on the music: sleigh bells over the beat in the snow, a synth arpeggio and claps in the city
export function setFlavor(arena) { bells = arena === 'snow'; synth = arena === 'city'; }
function schedule() {
  if (jg && ok()) jingleSchedule();
  if (!ok() || !musicOn) { if (ac) nextT = ac.currentTime + 0.05; return; }
  if (nextT < ac.currentTime) nextT = ac.currentTime + 0.05;
  while (nextT < ac.currentTime + 0.15) { musicStep(stepI, nextT); nextT += ST; stepI = (stepI + 1) % 128; }
}
function musicStep(i, t) {
  const s = i % 16, bar = Math.floor(i / 16), [root, maj] = CHORDS[bar];
  if (KICK[s]) { tone(t, 150, 42, 0.22, 0.85, 'sine', mus); burst(t, 0.02, 0.25, 'highpass', 3000, 0.7, mus); }
  if (SNARE[s] && !(s === 15 && bar % 2 === 0)) {
    burst(t, 0.16, 0.42, 'bandpass', 1900, 0.8, mus); tone(t, 210, 160, 0.08, 0.22, 'triangle', mus);
    if (synth) for (let k = 0; k < 3; k++) burst(t + k * 0.011, 0.05, 0.22, 'bandpass', 1250, 1.4, mus); // a clap on top
  }
  if (s % 2 === 0) {
    if (bells) { // a shake of sleigh bells on every eighth, harder on the beat
      const k = s % 4 === 0 ? 1 : 0.6;
      burst(t, 0.1, 0.2 * k, 'bandpass', 6800 + R() * 900, 3, mus); burst(t + 0.018, 0.07, 0.12 * k, 'bandpass', 8600, 3, mus);
      tone(t, 4186, 4186, 0.07, 0.022 * k, 'sine', mus); tone(t + 0.01, 5588, 5588, 0.06, 0.016 * k, 'sine', mus);
    } else burst(t, s % 8 === 6 ? 0.12 : 0.035, 0.16, 'highpass', 7500, 0.8, mus);
  }
  if (BASS[s]) {
    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(root - 12 + (s === 14 ? 12 : 0));
    const f = biquad('lowpass', 1100, 2), g = ac.createGain(); env(g, t, 0.005, 0.32, ST * 1.8);
    o.connect(f); f.connect(g); g.connect(mus); o.start(t); o.stop(t + ST * 2);
  }
  if (synth) { // sixteenth-note arpeggio on a sawtooth through a sweeping filter, and a soft pad on each chord
    const iv = maj ? [0, 4, 7, 12] : [0, 3, 7, 12], m = root + 12 + iv[SYN[s]] + (s >= 8 && bar % 2 ? 12 : 0);
    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m);
    const f = biquad('lowpass', 900 + 1500 * (0.5 + 0.5 * Math.sin((i / 128) * Math.PI * 4)), 6), g = ac.createGain(); env(g, t, 0.004, 0.05, ST * 0.9);
    o.connect(f); f.connect(g); g.connect(mus); o.start(t); o.stop(t + ST);
    if (s === 0) for (const k of maj ? [0, 4, 7] : [0, 3, 7]) for (const d of [-6, 6]) {
      const p = ac.createOscillator(); p.type = 'sawtooth'; p.frequency.value = mtof(root + k); p.detune.value = d;
      const pf = biquad('lowpass', 700, 0.7), pg = ac.createGain();
      pg.gain.setValueAtTime(0.0001, t); pg.gain.linearRampToValueAtTime(0.018, t + 0.35); pg.gain.linearRampToValueAtTime(0.0001, t + ST * 16);
      p.connect(pf); pf.connect(pg); pg.connect(mus); p.start(t); p.stop(t + ST * 16 + 0.05);
    }
    return;
  }
  if (s % 2 === 0) { const iv = maj ? [0, 4, 7] : [0, 3, 7], m = root + 12 + iv[ARP[(s / 2) % 8]]; tone(t, mtof(m), mtof(m), ST * 1.6, 0.06, 'square', mus); }
}

// ---------- the ice cream truck's chimes: a tune from a tinny roof speaker that winds down like a broken music box ----------
// [note, eighths]: 8 bars in C, then round again
const JINGLE = [
  [76, 1], [79, 1], [84, 2], [79, 1], [76, 1], [84, 2], [86, 1], [84, 1], [83, 1], [81, 1], [79, 4],
  [77, 1], [81, 1], [86, 2], [81, 1], [77, 1], [86, 2], [88, 1], [86, 1], [84, 1], [83, 1], [84, 4],
  [79, 1], [81, 1], [79, 1], [76, 1], [84, 2], [76, 2], [77, 1], [79, 1], [77, 1], [74, 1], [83, 2], [74, 2],
  [76, 1], [77, 1], [79, 1], [81, 1], [83, 1], [84, 1], [86, 1], [88, 1], [84, 2], [79, 2], [84, 4],
];
const JBASS = [[60, 64], [67, 71], [65, 69], [60, 64], [60, 64], [67, 71], [65, 67], [60, 64]]; // each bar: a low note on beats 1 and 3, another on 2 and 4
const JE = 0.2; // seconds per eighth
let jg = null, jbus = null;
function jingleBus() {
  if (jbus) return jbus;
  jbus = gainNode(0);
  const hp = biquad('highpass', 420, 0.7), pk = biquad('peaking', 1900, 1.1, 6), sh = ac.createWaveShaper(), lp = biquad('lowpass', 5200, 0.7), g = gainNode(0.55);
  sh.curve = shaper(2.4); sh.oversample = '2x';
  jbus.connect(hp); hp.connect(pk); pk.connect(sh); sh.connect(lp); lp.connect(g); g.connect(sfx);
  return jbus;
}
function chime(t, f, len, v) { // a bright music-box note: a triangle and a quick high ping
  const o1 = ac.createOscillator(), o2 = ac.createOscillator(), g1 = ac.createGain(), g2 = ac.createGain();
  o1.type = 'triangle'; o1.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f * 4.02;
  env(g1, t, 0.008, 0.16 * v, 0.45 + len * 0.5); env(g2, t, 0.004, 0.05 * v, 0.12);
  o1.connect(g1); o2.connect(g2); g1.connect(jbus); g2.connect(jbus);
  o1.start(t); o2.start(t); o1.stop(t + 0.5 + len * 0.5); o2.stop(t + 0.16);
}
// on: start the tune (bars: play only that many bars, for a taste in the garage); off: stop it
export function jingle(on, bars = 0) {
  if (!ac) return;
  const now = ac.currentTime, b = jingleBus();
  if (on) {
    if (jg && !jg.dying && !jg.stopAt === !bars) return;
    jg = { i: 0, pos: 0, t: now + 0.06, rate: 1, dying: false, stopAt: bars ? bars * 8 : 0 };
    b.gain.cancelScheduledValues(now); b.gain.setTargetAtTime(1, now, 0.01);
  } else if (jg) { jg = null; b.gain.cancelScheduledValues(now); b.gain.setTargetAtTime(0, now, 0.06); }
}
// the crash: each note comes slower and flatter, a little out of tune, until it stops
export function jingleBreak() { if (jg && !jg.dying) jg.dying = true; }
export const jingleOn = () => !!jg;
function jingleSchedule() {
  while (jg && jg.t < ac.currentTime + 0.15) {
    const [m, len] = JINGLE[jg.i], J = jg;
    let k = 1, end = false;
    if (J.dying) { J.rate *= 0.8; k = J.rate * (1 + (R() - 0.5) * 0.05); end = J.rate < 0.33; }
    const step = JE / (J.dying ? J.rate : 1), dur = Math.min(len * step, 0.75);
    chime(J.t, mtof(m) * k, Math.min(dur, 0.8), J.dying ? 0.8 + J.rate * 0.2 : 1);
    for (let b = Math.ceil(J.pos / 2) * 2; b < J.pos + len; b += 2) { // the low notes on the beats under this note
      const [lo, hi] = JBASS[Math.floor(b / 8) % 8];
      chime(J.t + (b - J.pos) * step, mtof((b / 2) % 2 ? hi : lo) * k, 0.25, 0.5);
    }
    J.t += dur; J.pos += len; J.i = (J.i + 1) % JINGLE.length; if (J.i === 0) J.pos = 0;
    if (end || (J.stopAt && J.pos >= J.stopAt)) { // let the last note ring, then close the speaker
      jbus.gain.setTargetAtTime(0, J.t + 0.35, 0.12); jg = null;
    }
  }
}
