// Upgrades you can see on the car, added as they are bought:
// - Sponsors: stickers, one more at most levels (the doors, the bonnet, a racing number on the roof, two small ones,
//   a chequered sill strip, the back, the boot lid). The paint shader draws them, so they dent with the panels.
// - Engine: a chrome supercharger through the bonnet from level 4, bigger at each level. It shakes as the engine
//   revs and flies off with the bonnet.
// - Nitro: blue bottles riding on the passenger seat (or in a truck's bed) from level 3, a second one from level 7,
//   and a bigger flame out of the exhaust.
// - Wings: glider wings that shoot out of the sides after take-off, longer at each level. They snap off when they
//   touch the ground or take a knock.
import * as THREE from '../vendor/three.min.js';
import { stickerAtlas, STICKERS } from './textures.js';
import { merge, tint } from './geo.js';
import { DEC_N } from './car.js';

const HP = Math.PI / 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const BLOWER_LV = 4;
const NOS_LV = [3, 7];
const WING = { c0: 0.62, c1: 0.24, sweep: 0.34, open: 0.45 }; // root and tip chord, sweep back, seconds to open
const wingSpan = lv => 0.42 + 0.1 * lv;
// out-back easing: shoots a little past 1, then settles
const ease = k => { k = clamp(k, 0, 1); const t = k - 1; return 1 + 2.9 * t * t * t + 1.9 * t * t; };

let MATS = null; // shared by every car
function mats() {
  if (MATS) return MATS;
  MATS = {
    chrome: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.95, roughness: 0.2, envMapIntensity: 1.5 }),
    wing: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.32, envMapIntensity: 1.2 }),
    nos: new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 }),
    navR: new THREE.MeshBasicMaterial({ color: 0xff2a22, toneMapped: false }),
    navG: new THREE.MeshBasicMaterial({ color: 0x2bff5a, toneMapped: false }),
  };
  return MATS;
}
const white = g => { g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); return g; };

// ---------- models ----------
// supercharger: base plate on the bonnet, a finned case, the drive belt at the front and a bug-catcher scoop on
// top. Origin at the middle of the base, +z forward; 0.5 long.
function blowerGeo() {
  const al = 0xb4bac3, dk = 0x1c1d22, P = [];
  P.push(tint(new THREE.BoxGeometry(0.42, 0.045, 0.52).translate(0, 0.022, 0), dk)); // manifold plate
  P.push(tint(new THREE.BoxGeometry(0.34, 0.15, 0.46).translate(0, 0.12, 0), al)); // the case
  for (const sx of [1, -1]) {
    for (let i = 0; i < 5; i++) P.push(tint(new THREE.BoxGeometry(0.03, 0.012, 0.43).translate(sx * 0.18, 0.066 + i * 0.026, 0), al)); // fins
    P.push(tint(new THREE.CylinderGeometry(0.03, 0.03, 0.47, 12).rotateX(HP).translate(sx * 0.16, 0.2, 0), al)); // rounded top edges
  }
  P.push(tint(new THREE.BoxGeometry(0.36, 0.17, 0.025).translate(0, 0.12, 0.24), al)); // front cover
  P.push(tint(new THREE.BoxGeometry(0.085, 0.2, 0.03).translate(0, 0.09, 0.262), dk)); // the drive belt
  for (const y of [0.16, 0.02]) P.push(tint(new THREE.CylinderGeometry(0.03, 0.03, 0.035, 14).rotateX(HP).translate(0, y, 0.272), al));
  // bug-catcher scoop: wide and low, open at the front, with butterfly plates in the mouth
  const sc = new THREE.BoxGeometry(0.28, 0.11, 0.3), pp = sc.attributes.position;
  for (let i = 0; i < pp.count; i++) if (pp.getY(i) > 0 && pp.getZ(i) > 0) pp.setY(i, 0.075); // the top rises to the mouth
  sc.computeVertexNormals();
  P.push(tint(sc.translate(0, 0.25, -0.015), al));
  P.push(tint(new THREE.BoxGeometry(0.24, 0.1, 0.02).translate(0, 0.255, 0.131), dk));
  for (const x of [-0.08, 0, 0.08]) P.push(tint(new THREE.BoxGeometry(0.012, 0.095, 0.012).translate(x, 0.255, 0.137), al));
  P.push(tint(new THREE.BoxGeometry(0.3, 0.02, 0.32).translate(0, 0.196, -0.015), dk)); // gasket under the scoop
  return merge(P);
}
// a nitrous bottle, standing: 0.5 tall
function nosGeo() {
  const blue = 0x1f5fe0, P = [];
  P.push(tint(new THREE.CylinderGeometry(0.075, 0.075, 0.36, 20).translate(0, 0.18, 0), blue));
  P.push(tint(new THREE.SphereGeometry(0.075, 20, 8, 0, Math.PI * 2, 0, HP).translate(0, 0.36, 0), blue));
  P.push(tint(new THREE.CylinderGeometry(0.0765, 0.0765, 0.09, 20).translate(0, 0.21, 0), 0xf3f2ec)); // label band
  P.push(tint(new THREE.CylinderGeometry(0.0768, 0.0768, 0.02, 20).translate(0, 0.21, 0), 0xe3241b));
  P.push(tint(new THREE.CylinderGeometry(0.022, 0.026, 0.07, 10).translate(0, 0.46, 0), 0xc3c8cf)); // valve
  P.push(tint(new THREE.BoxGeometry(0.075, 0.022, 0.022).translate(0, 0.49, 0), 0xe3241b));
  return merge(P);
}
// one wing, root at the origin, reaching out along +x and swept back; the leading edge faces +z.
// Bare metal with a painted band near the tip.
function wingGeo(span) {
  const { c0, c1, sweep } = WING;
  const piece = (x0, x1, col) => { // the planform between x0 and x1 along the span
    const at = x => { const t = x / span; return [c0 / 2 - sweep * t, c0 / 2 - sweep * t - (c0 + (c1 - c0) * t)]; };
    const [l0, t0] = at(x0), [l1, t1] = at(x1), sh = new THREE.Shape();
    sh.moveTo(x0, l0); sh.lineTo(x1, l1); sh.lineTo(x1, t1); sh.lineTo(x0, t0); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.032, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 2, curveSegments: 1 });
    g.deleteAttribute('uv');
    return tint(g.translate(0, 0, -0.016).rotateX(HP), col);
  };
  const a = span * 0.7, b = span * 0.86;
  return merge([piece(0, a, 0xd3d8df), piece(a, b, 0xe3241b), piece(b, span, 0xd3d8df)]);
}
// ---------- stickers ----------
// where each sticker goes on this car, and the Sponsors level that adds it. side: projected from the side
// (a, b = z, y); top: from above (x, z); back: from behind (x, y). cut keeps it off the other faces.
function stickerLayout(car, blower) {
  const S = car.S, F = car.F, out = [];
  const dA = Math.max(S.wz[0] + F.archR + 0.06, F.z0 - 0.15), dB = Math.min(S.wz[1] - F.archR - 0.06, F.z1 + 0.3);
  const dc = (dA + dB) / 2, dl = dB - dA, yT = F.yTop(dc), yB = F.yBot(dc), cut = F.hw * 0.55;
  const side = (lvl, key, z, y, w, h, rep = 1) => out.push({ lvl, key, mode: 0, a: z, b: y, w, h, cut, rep });
  if (S.cone) { // the ice cream truck wears its own signs whatever the Sponsors level: its name on the box, a cone by the hatch
    const yb = F.yTop(-1) - 0.06; // foot of the box
    side(0, 'icecream', F.z0 + 0.8, yb + 0.86, 1.04, 0.39); side(0, 'conepic', -0.62, yb + 0.4, 0.4, 0.4);
  }
  const top = (lvl, key, x, z, w, h, yMin, front = false) => out.push({ lvl, key, mode: front ? 3 : 1, a: x, b: z, w, h, cut: yMin, rep: 1 });
  const back = (lvl, key, x, y, w, h, zMax) => out.push({ lvl, key, mode: 2, a: x, b: y, w, h, cut: zMax, rep: 1 });
  // 1: the big one on the doors
  const w = Math.min(Math.min(0.42, (yT - yB) * 0.55) * 2, dl * 0.8), h = w / 2;
  const yc = (yT + yB) / 2 + (yT - yB) * 0.04;
  side(1, 'crashco', dc, yc, w, h);
  let low = yc - h / 2; // bottom of the lowest sticker so far
  // 4 and 5: two small ones, beside the big one if there is room, else under it
  const w2 = Math.min(0.34, w * 0.52), h2 = w2 / 2, gap = (dl - w) / 2;
  if (gap >= w2 + 0.08) { side(4, 'nitro', dB - gap / 2, yc, w2, h2); side(5, 'dentz', dA + gap / 2, yc, w2, h2); }
  else if (low - (yB + 0.06) >= h2 + 0.03) {
    const y2 = low - 0.02 - h2 / 2;
    side(4, 'nitro', dc + w2 / 2 + 0.02, y2, w2, h2); side(5, 'dentz', dc - w2 / 2 - 0.02, y2, w2, h2);
    low = y2 - h2 / 2;
  }
  // 6: a chequered strip along the sill (the pattern repeats rather than stretches)
  const hs = 0.05, ys = yB + 0.07;
  if (low - (ys + hs / 2) > 0.02) { const ws = dl - 0.12; side(6, 'checker', dc, ys, ws, hs, Math.max(1, Math.round(ws / hs / 13))); }
  // 2: the bonnet, in front of a supercharger or scoop
  const hZ = F.hl * 0.93;
  const zA = blower ? blower.zEnd + 0.04 : S.scoop ? (F.z1 + F.hl * 0.95) / 2 + 0.4 : F.z1 + 0.09;
  if (hZ - zA > 0.22) {
    const zc = (zA + hZ) / 2, wh = Math.min(F.wPlan(zc) * 2 * 0.6, (hZ - zA) * 2 * 0.9);
    top(2, 'bolt', 0, zc, wh, wh / 2, Math.min(F.yTop(zA), F.yTop(hZ)) - 0.07, true); // read from the front, like a race car's
  }
  // 3: the racing number on the roof
  const rA = F.z0 + F.rs, rB = F.z1 - F.fs, zr = (rA + rB) / 2;
  const d = clamp(Math.min(F.wPlan(zr) * 2 * 0.5, rB - rA + 0.3), 0.3, 0.56);
  top(3, 'n_' + S.id, 0, zr, d, d, F.yTop(zr) - 0.06 + F.ch * 0.6);
  // 7: on the back: a truck's tailgate, or between the tail lamps
  if (car.parts.some(p => p.name === 'tailgate')) { const wk = Math.min(0.5, S.W - 0.4); back(7, 'king', 0, F.hh + 0.09, wk, wk / 2, -F.hl * 0.955 - 0.02); }
  else if (car.rearFace) {
    const r = car.rearFace, wk = Math.min(2 * r.x, (r.y1 - r.y0) * 2.6, 0.62);
    if (wk > 0.26) back(7, 'king', 0, (r.y0 + r.y1) / 2, wk, wk / 2, r.z + 0.03);
  }
  // 8: the boot lid
  if (!S.bed) {
    const tA = -F.hl * 0.93, tB = F.z0 - 0.06;
    if (tB - tA > 0.4) { const zc = (tA + tB) / 2, wt = Math.min(F.wPlan(zc) * 2 * 0.56, (tB - tA) * 2 * 0.85); top(8, 'smash', 0, zc, wt, wt / 2, Math.min(F.yTop(tA), F.yTop(tB)) - 0.07); }
  }
  return out;
}

// ---------- the mods on one car ----------
class Mods {
  constructor(car) {
    this.car = car; this.lv = { engine: 0, nitro: 0, wings: 0, sponsor: 0 };
    this.blower = null; this.nos = []; this.wings = null; this.slots = [];
    this.anim = []; this.showT = -1; this.shaking = false; this.flameT = 0; this.t = 0;
    car.dec.uDecTex.value = stickerAtlas();
  }
  // bring the car up to these upgrade levels; anim: show off what is new (a purchase in the garage)
  set(ups, anim = false) {
    const car = this.car, old = this.lv;
    const lv = this.lv = { engine: ups.engine || 0, nitro: ups.nitro || 0, wings: ups.wings || 0, sponsor: ups.sponsor || 0 };
    // supercharger
    const bl = lv.engine >= BLOWER_LV ? lv.engine : 0;
    if (bl !== (this.blower ? this.blower.lv : 0)) {
      this.dropBlower();
      if (bl) { this.addBlower(bl); if (anim) this.grow(this.blower.grp); }
    }
    if (car.scoop) car.scoop.visible = !this.blower;
    this.placeShoe();
    // nitro bottles and flame
    const nn = lv.nitro >= NOS_LV[1] ? 2 : lv.nitro >= NOS_LV[0] ? 1 : 0;
    if (nn !== this.nos.length) {
      for (const o of this.nos) { o.parent.remove(o); o.geometry.dispose(); }
      this.nos = [];
      this.addNos(nn);
      if (anim && this.nos.length) this.grow(this.nos[this.nos.length - 1]);
    }
    car.flameK = 1 + 0.035 * lv.nitro;
    if (anim && lv.nitro > old.nitro) this.flameT = 0.6; // a blast out of the exhaust
    // wings
    if (lv.wings !== (this.wings ? this.wings.lv : 0)) {
      this.dropWings();
      if (lv.wings) this.addWings(lv.wings);
      if (anim && lv.wings) this.showT = 0;
    }
    // stickers
    this.stickers(anim ? old.sponsor : null);
  }

  grow(o) { this.anim.push({ k: 'grow', o, s: o.scale.x, t: 0 }); o.scale.setScalar(0.001); }

  stickers(oldLv) {
    const d = this.car.dec;
    const slots = this.slots = stickerLayout(this.car, this.blower).filter(s => s.lvl <= this.lv.sponsor).slice(0, DEC_N);
    slots.forEach((s, i) => {
      const [x, y, w, h] = STICKERS[s.key];
      d.uDecA.value[i].set(s.a, s.b, s.w / 2, s.h / 2);
      d.uDecB.value[i].set((x + 1) / 1024, 1 - (y + h - 1) / 1024, (w - 2) / 1024, (h - 2) / 1024);
      d.uDecC.value[i].set(s.mode, s.cut, 1, s.rep);
      if (oldLv != null && s.lvl > oldLv) { d.uDecC.value[i].z = 0; this.anim.push({ k: 'slap', i, w: s.w / 2, h: s.h / 2, t: 0 }); }
    });
    d.uDecN.value = slots.length;
  }

  addBlower(lv) {
    const car = this.car, F = car.F, hood = car.parts.find(p => p.name === 'hood');
    const s = 0.85 + 0.05 * (lv - BLOWER_LV), L = 0.5 * s, z = F.z1 + 0.11 + L / 2;
    const slope = Math.atan2(F.yTop(z + 0.05) - F.yTop(z - 0.05), 0.1);
    const grp = new THREE.Group(); grp.position.set(0, F.yTop(z) + 0.006, z); grp.rotation.x = -slope; grp.scale.setScalar(s);
    const m = new THREE.Mesh(blowerGeo(), mats().chrome); m.castShadow = true; m.receiveShadow = true; grp.add(m);
    (hood && !hood.off ? hood.obj : car.root).add(grp);
    this.blower = { lv, grp, s, zEnd: z + L / 2, rx: -slope };
  }
  dropBlower() {
    const b = this.blower; if (!b) return;
    b.grp.parent.remove(b.grp); b.grp.children[0].geometry.dispose(); this.blower = null; this.shaking = false;
  }
  // the lucky horseshoe (a boost) sits on the bonnet too: in front of the supercharger
  placeShoe() {
    const car = this.car, F = car.F, shoe = car.boost && car.boost.shoe;
    if (!shoe) return;
    const sc = shoe.grp.scale.x;
    let z = F.z1 + (F.hl * 0.95 - F.z1) * 0.6;
    if (this.blower) z = Math.max(z, this.blower.zEnd + 0.17 * sc); else if (car.S.scoop) z = Math.max(z, F.hl * 0.86);
    shoe.grp.position.set(0, F.yTop(z) + 0.011 + 0.226 * sc, z);
  }

  addNos(n) {
    const car = this.car, F = car.F, S = car.S;
    for (let i = 0; i < n; i++) {
      const o = new THREE.Mesh(nosGeo(), mats().nos); o.castShadow = true;
      if (S.bed) { // standing in the bed, against the cab
        const z = F.z0 - 0.17; o.position.set(n > 1 ? (i ? -0.22 : 0.22) : 0.22, F.yTop(z) - 0.004, z);
      } else { // riding shotgun, on the passenger seat
        const st = car.seat, roof = F.yTop(st.z) - 0.06 + F.cabH(st.z) - 0.05, y = st.y + 0.07;
        const k = Math.min(st.sc, (roof - y) / 0.52);
        o.scale.setScalar(k); o.position.set(-st.x + (n > 1 ? (i ? -0.09 : 0.09) * k : 0), y, st.z - 0.04);
      }
      car.root.add(o); this.nos.push(o);
    }
  }

  addWings(lv) {
    const car = this.car, S = car.S, F = car.F, span = wingSpan(lv);
    const dA = Math.max(S.wz[0] + F.archR + 0.06, F.z0 - 0.15), dB = Math.min(S.wz[1] - F.archR - 0.06, F.z1 + 0.3);
    const z = (dA + dB) / 2 - 0.05, y = F.yBot(z) + (F.yTop(z) - F.yBot(z)) * 0.24, x = F.widthAt(z, y) - 0.03;
    const geo = wingGeo(span), tipZ = WING.c0 / 2 - WING.sweep - WING.c1 / 2;
    const fin = new THREE.BoxGeometry(0.026, 0.24, WING.c1 * 0.95), fp = fin.attributes.position;
    for (let i = 0; i < fp.count; i++) if (fp.getY(i) > 0) fp.setZ(i, fp.getZ(i) * 0.6 - 0.05); // swept back and tapered
    fin.computeVertexNormals(); fin.translate(span + 0.006, 0.11, tipZ); white(fin);
    const light = new THREE.SphereGeometry(0.03, 10, 8).translate(span + 0.006, 0.0, tipZ + WING.c1 / 2 + 0.01);
    const slot = new THREE.BoxGeometry(0.03, 0.03, WING.c0 + 0.04); // where the wing comes out
    car.geos.push(geo, fin, light, slot);
    const list = [];
    for (const sx of [1, -1]) {
      const hinge = new THREE.Group(); hinge.position.set(sx * x, y, z); car.root.add(hinge);
      const wm = new THREE.Mesh(geo, mats().wing); wm.castShadow = true; wm.receiveShadow = true; hinge.add(wm);
      const fm = new THREE.Mesh(fin, car.paint); fm.castShadow = true; hinge.add(fm);
      hinge.add(new THREE.Mesh(light, sx > 0 ? mats().navR : mats().navG));
      const sm = new THREE.Mesh(slot, car.dark); sm.position.set(sx * (x + 0.038), y, z); car.root.add(sm); // just proud of the door
      hinge.visible = false; hinge.scale.set(sx * 0.001, 1, 1);
      const part = car.part(sx > 0 ? 'wingL' : 'wingR', hinge, { hp: Infinity, mass: 10, half: [span / 2, 0.035, 0.2], co: [sx * span / 2, 0, -0.05] });
      list.push({ sx, hinge, part, slot: sm, tip: new THREE.Vector3(span, 0, tipZ) });
    }
    this.wings = { lv, span, list, open: false };
    car.wingK = 0;
  }
  dropWings() {
    const W = this.wings, car = this.car; if (!W) return;
    for (const w of W.list) { w.hinge.parent.remove(w.hinge); w.slot.parent.remove(w.slot); }
    car.parts = car.parts.filter(p => !W.list.some(w => w.part === p));
    this.wings = null; car.wingK = 0;
  }
  // how far out the wings are: 0 folded away, 1 open (the replay sets this from its samples)
  setWing(k) {
    const W = this.wings; this.car.wingK = k;
    if (!W) return;
    const e = Math.max(0.001, ease(k));
    for (const w of W.list) { // not once it has come off (the replay rewinds the car, so ask where the wing is)
      if (w.hinge.parent !== this.car.root) continue;
      w.hinge.visible = k > 0.002; w.hinge.scale.set(w.sx * e, 1, 1);
    }
  }

  // every frame (not in the replay): the supercharger's shake, the wings, and the garage show-off animations
  tick(dt, state) {
    const car = this.car;
    this.t += dt;
    // the supercharger rocks on its mounts with the engine; still once the car is airborne
    const b = this.blower;
    if (b) {
      const amp = car.mode === 'rails' ? 0.008 + 0.012 * clamp(car.v / 30, 0, 1) : car.mode === 'idle' ? 0.004 : 0;
      if (amp > 0) { this.shaking = true; b.grp.rotation.z = Math.sin(this.t * 61) * amp + (Math.random() - 0.5) * amp; b.grp.rotation.x = b.rx + Math.sin(this.t * 47) * amp * 0.4; }
      else if (this.shaking) { this.shaking = false; b.grp.rotation.z = 0; b.grp.rotation.x = b.rx; }
    }
    // the wings open after take-off and snap off when a tip touches the ground
    const W = this.wings;
    if (W && car.launched && car.rb) {
      const k = clamp((car.sinceLaunch - 0.1) / WING.open, 0, 1);
      if (k > 0 && !W.open) { W.open = true; car.events.push({ type: 'wings' }); }
      if (k !== car.wingK) this.setWing(k);
      for (const w of W.list) {
        if (w.part.off) continue;
        if (k >= 1 && w.part.hp === Infinity) w.part.hp = 1.5; // fragile once open
        if (car.touched && w.hinge.localToWorld(_t.copy(w.tip)).y < 0.06) car.detach(w.part);
      }
    } else if (W && this.showT >= 0) { // garage: a quick show of the new wings
      this.showT += dt;
      const s = this.showT, k = s < WING.open ? s / WING.open : s < 2.2 ? 1 : 1 - (s - 2.2) / 0.35;
      this.setWing(clamp(k, 0, 1));
      if (s > 2.55) { this.showT = -1; this.setWing(0); }
    }
    // a blast of flame when the nitro is upgraded
    if (this.flameT > 0) { this.flameT -= dt; car.flames(this.flameT > 0, false); }
    // things popping into place
    const d = car.dec;
    for (let i = this.anim.length - 1; i >= 0; i--) {
      const a = this.anim[i]; a.t += dt;
      if (a.k === 'slap') { // a sticker slapped on: big and faint, then down to size
        const k = clamp(a.t / 0.32, 0, 1), sc = 1 + 0.6 * (1 - ease(k));
        if (a.i < d.uDecN.value) { d.uDecA.value[a.i].z = a.w * sc; d.uDecA.value[a.i].w = a.h * sc; d.uDecC.value[a.i].z = clamp(k * 3, 0, 1); }
        if (k >= 1) this.anim.splice(i, 1);
      } else if (a.k === 'grow') {
        const k = clamp(a.t / 0.45, 0, 1);
        a.o.scale.setScalar(a.s * Math.max(0.001, ease(k)));
        if (k >= 1) this.anim.splice(i, 1);
      }
    }
  }
}
const _t = new THREE.Vector3();

export function modCar(car, ups, anim = false) {
  const M = car.mods || (car.mods = new Mods(car));
  M.set(ups, anim);
  return M;
}
