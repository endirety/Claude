// Screens: loading, garage (upgrades and cars), HUD with touch controls, countdown and results.
import { UPS, CARS, upCost } from './data.js';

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
  back: svg('<path d="M12.5 4.5a7.5 7.5 0 1 1-7 4.8" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><path d="M2.2 4.2l2 6.6 6.2-3z"/>'),
  fwd: svg('<path d="M11.5 4.5a7.5 7.5 0 1 0 7 4.8" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><path d="M21.8 4.2l-2 6.6-6.2-3z"/>'),
  coin: svg('<circle cx="12" cy="12" r="10" fill="#ffd23f"/><circle cx="12" cy="12" r="7.2" fill="none" stroke="#c98a00" stroke-width="1.6"/><path d="M12 7.5v9M14.3 9.6c-.3-.8-1.2-1.3-2.3-1.3-1.4 0-2.3.7-2.3 1.8 0 2.6 4.8 1.4 4.8 3.8 0 1.1-1 1.9-2.5 1.9-1.2 0-2.2-.6-2.5-1.5" stroke="#8a5a00" stroke-width="1.6" fill="none" stroke-linecap="round"/>'),
};

export function createUI(h) {
  const el = {
    load: $('load'), loadBar: $('loadBar'), loadTxt: $('loadTxt'),
    garage: $('garage'), hud: $('hud'), results: $('results'), count: $('count'),
    gCash: $('gCash'), gBest: $('gBest'), upList: $('upList'), carView: $('carView'), carCard: $('carCard'),
    bDrive: $('bDrive'), bSound: $('bSound'), bMusic: $('bMusic'), panel: $('gPanel'),
    hDist: $('hDist'), hDistLab: $('hDistLab'), hSpd: $('hSpd'), hDmg: $('hDmg'), hDmgBar: $('hDmgBar'), hCash: $('hCash'),
    bEnd: $('bEnd'), bNitro: $('bNitro'), bBack: $('bBack'), bFwd: $('bFwd'), trick: $('trick'), hint: $('hint'),
    rTitle: $('rTitle'), rSub: $('rSub'), rDist: $('rDist'), rRows: $('rRows'), rMul: $('rMul'), rTotal: $('rTotal'),
    bGarage: $('bGarage'), bAgain: $('bAgain'), flash: $('flash'), fade: $('fade'),
  };
  let tab = 'up', carIdx = 0, save = null;

  $('icoCoin').innerHTML = ICON.coin;
  el.bBack.innerHTML = ICON.back + '<span>BACK</span>';
  el.bFwd.innerHTML = ICON.fwd + '<span>FWD</span>';
  el.bNitro.insertAdjacentHTML('afterbegin', ICON.nitro);

  const tap = (b, fn) => b.addEventListener('click', e => { e.preventDefault(); fn(); });
  document.querySelectorAll('.tab').forEach(b => tap(b, () => { tab = b.dataset.tab; h.click(); if (tab === 'car') carIdx = Math.max(0, CARS.findIndex(c => c.id === save.car)); render(); }));
  tap(el.bDrive, () => h.drive());
  tap(el.bSound, () => h.toggleSound());
  tap(el.bMusic, () => h.toggleMusic());
  tap($('cPrev'), () => { carIdx = (carIdx + CARS.length - 1) % CARS.length; h.swoosh(); render(); });
  tap($('cNext'), () => { carIdx = (carIdx + 1) % CARS.length; h.swoosh(); render(); });
  tap(el.bEnd, () => h.endRun());
  tap(el.bGarage, () => h.garage());
  tap(el.bAgain, () => h.again());
  // swipe between cars
  let sx = null;
  el.carView.addEventListener('pointerdown', e => { sx = e.clientX; });
  el.carView.addEventListener('pointerup', e => { if (sx === null) return; const d = e.clientX - sx; sx = null; if (Math.abs(d) > 50) { carIdx = (carIdx + (d < 0 ? 1 : CARS.length - 1)) % CARS.length; h.swoosh(); render(); } });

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
  function stat(name, v) { return `<div class="st"><span>${name}</span><div class="sb"><i style="width:${Math.round(Math.min(1, v) * 100)}%"></i></div></div>`; }
  function renderCar() {
    const c = CARS[carIdx], own = save.owned.includes(c.id), sel = save.car === c.id, can = save.cash >= c.price;
    el.carCard.innerHTML = `<div class="cn">${c.name}<span class="mul">×${c.mult} cash</span></div>
      <div class="stats">${stat('Speed', c.speed / 44)}${stat('Accel', c.acc / 12)}${stat('Weight', c.mass / 2600)}</div>
      <div class="dots">${CARS.map((x, i) => `<i class="${i === carIdx ? 'on' : ''} ${save.owned.includes(x.id) ? 'own' : ''}"></i>`).join('')}</div>
      <button class="cbtn ${sel ? 'sel' : own ? '' : can ? 'buyc' : 'no'}" id="cBtn">${sel ? 'Driving' : own ? 'Select' : `Buy ${fmt(c.price)}`}</button>`;
    tap($('cBtn'), () => { if (sel) return; if (own) h.selectCar(c.id); else h.buyCar(c.id); });
    h.previewCar(c.id);
  }
  function render() {
    if (!save) return;
    el.gCash.textContent = fmt(save.cash);
    el.gBest.textContent = `${Math.round(save.best)} m`;
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    el.upList.classList.toggle('hidden', tab !== 'up'); el.carView.classList.toggle('hidden', tab !== 'car');
    if (tab === 'up') { renderUps(); h.previewCar(null); } else renderCar();
    el.bSound.innerHTML = save.muted ? ICON.soundOff : ICON.sound;
    el.bMusic.innerHTML = save.music ? ICON.music : ICON.musicOff;
    el.bSound.classList.toggle('off', save.muted); el.bMusic.classList.toggle('off', !save.music);
  }

  let trickT = null, countT = null;
  return {
    el,
    loading(f, txt) { el.loadBar.style.width = `${Math.round(f * 100)}%`; if (txt) el.loadTxt.textContent = txt; },
    hideLoading() { el.load.classList.add('gone'); setTimeout(() => el.load.remove(), 700); },
    loadError(msg) { el.loadTxt.textContent = msg; el.load.classList.add('err'); },
    show(state) {
      el.garage.classList.toggle('hidden', state !== 'garage');
      el.hud.classList.toggle('hidden', state !== 'run' && state !== 'countdown');
      el.results.classList.toggle('hidden', state !== 'results');
      if (state !== 'countdown') el.count.classList.add('hidden');
      if (state === 'garage') { tab = tab || 'up'; render(); }
      if (state === 'countdown') { el.bEnd.classList.add('hidden'); el.trick.className = 'trick'; }
    },
    render(s) { save = s; render(); },
    flashCash() { el.gCash.parentElement.classList.remove('bump'); void el.gCash.offsetWidth; el.gCash.parentElement.classList.add('bump'); },
    deny(btn) { const b = btn || el.bDrive; b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); },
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
    hint(txt) { el.hint.textContent = txt || ''; el.hint.classList.toggle('hidden', !txt); },
    flash(a = 0.6) { el.flash.style.transition = 'none'; el.flash.style.opacity = a; void el.flash.offsetWidth; el.flash.style.transition = 'opacity .5s'; el.flash.style.opacity = 0; },
    fade(on) { el.fade.classList.toggle('on', on); },
    results(r) {
      el.rTitle.textContent = r.title; el.rSub.textContent = r.sub || '';
      el.results.classList.toggle('record', !!r.record);
      el.rDist.textContent = '0';
      el.rRows.innerHTML = r.rows.map((x, i) => `<div class="row" style="animation-delay:${0.15 + i * 0.09}s"><span>${x[0]}</span><em>${x[1]}</em><b>${fmt(x[2])}</b></div>`).join('');
      el.rMul.innerHTML = r.mults.map(m => `<span>${m}</span>`).join('');
      el.rTotal.textContent = '$0';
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
