// Grandstands along the left of the landing strip: stepped stands with ad boards and flags, full of
// low-poly spectators who bounce and throw their arms up when something big happens.
import * as THREE from '../vendor/three.min.js';
import { rng, merge, tint } from './geo.js';

const STANDS = [[22, 52], [150, 48], [330, 40]]; // start z and length of each stand
const X0 = -21, TIERS = 5, TD = 1.25, TH = 0.5, BASE = 1.1; // front edge, tiers, tier depth/rise, front wall height
const SHIRTS = ['#e8402a', '#2f7de1', '#f6c529', '#36b37e', '#f26b9a', '#8c5cf0', '#ffffff', '#ff8a1c', '#1d2b4f', '#19b5c2', '#d9d9d9', '#b51d4a'];
const SKIN = ['#f1c7a5', '#e0ac87', '#c68b63', '#a16a46', '#7b4a2e', '#f6d5bd'];

// footprint of the stands, so scenery keeps out of them
export const standsFree = (x, z) => !(x < X0 + 2 && x > X0 - TIERS * TD - 5 && STANDS.some(([a, l]) => z > a - 5 && z < a + l + 5));

// eight ads in a 4 x 2 grid of 512 x 128 cells (the same shape as a 4 m board)
function adBoards() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 256;
  const g = c.getContext('2d');
  const ads = [
    ['#ff4a1c', '#ffd23f', 'RAMP WRECK'], ['#1d2b4f', '#3fd0ff', 'NITRO X'], ['#ffd23f', '#1c1a21', 'BIG AIR'], ['#16121c', '#ff5fa2', 'CRASH TV'],
    ['#36b37e', '#ffffff', 'TURBO COLA'], ['#ffffff', '#e0412f', 'JUNKYARD JOE\'S'], ['#8c5cf0', '#ffffff', 'FLIP IT!'], ['#e8402a', '#ffffff', 'SMASH & CO'],
  ];
  ads.forEach(([bg, fg, t], i) => {
    const x = (i % 4) * 512, y = Math.floor(i / 4) * 128;
    g.fillStyle = bg; g.fillRect(x, y, 512, 128);
    g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(x, y, 512, 12);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = 74; g.font = `${fs}px "Lilita One", Impact, sans-serif`;
    const w = g.measureText(t).width; if (w > 440) { fs = Math.floor(fs * 440 / w); g.font = `${fs}px "Lilita One", Impact, sans-serif`; }
    g.fillStyle = fg; g.fillText(t, x + 256, y + 70);
    g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(x + 508, y, 4, 128);
  });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

// a spectator facing +x with feet at the origin; aArm marks arm vertices (+1 / -1 for the side) so the shader can raise them
function personGeo() {
  const parts = [];
  const add = (geo, col, arm = 0) => {
    const g = tint(geo, col), n = g.attributes.position.count;
    g.setAttribute('aArm', new THREE.BufferAttribute(new Float32Array(n).fill(arm), 1));
    parts.push(g);
  };
  add(new THREE.BoxGeometry(0.26, 0.5, 0.3).translate(0, 0.25, 0), 0x2d3550);            // legs (jeans)
  add(new THREE.CylinderGeometry(0.17, 0.2, 0.56, 6, 1, true).translate(0, 0.78, 0), 0xffffff);  // shirt: tinted per person (ends hidden by head and legs)
  for (const s of [1, -1]) add(new THREE.BoxGeometry(0.1, 0.5, 0.1).translate(0, 0.78, s * 0.25), 0xffffff, s);
  const g = merge(parts);
  // merge() drops custom attributes, so rebuild aArm in the same order
  const arm = new Float32Array(g.attributes.position.count); let o = 0;
  for (const p of parts) { const a = p.attributes.aArm.array; arm.set(a, o); o += a.length; }
  g.setAttribute('aArm', new THREE.BufferAttribute(arm, 1));
  return g;
}

// bounce (and arm raise) shared by the bodies and heads: uJump is how excited the crowd is
function crowdShader(mat, uni, arms) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = uni.uTime; sh.uniforms.uJump = uni.uJump;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uJump; attribute float aPh; ${arms ? 'attribute float aArm;' : ''}
        float crowdUp() { return clamp(uJump * (0.55 + 0.45 * sin(aPh * 17.0)), 0.0, 1.0); }
        vec3 armRot(vec3 v, float side, float up) {
          float a = -side * up * 2.5, c = cos(a), s = sin(a);
          vec2 p = v.yz - vec2(1.0, side * 0.25);
          return vec3(v.x, vec2(c * p.x - s * p.y, s * p.x + c * p.y) + vec2(1.0, side * 0.25));
        }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        ${arms ? `if (aArm != 0.0) { float upN = crowdUp(); float aN = -aArm * upN * 2.5; objectNormal.yz = mat2(cos(aN), sin(aN), -sin(aN), cos(aN)) * objectNormal.yz; }` : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float up = crowdUp();
        ${arms ? 'if (aArm != 0.0) transformed = armRot(transformed, aArm, up);' : ''}
        float hop = max(0.0, sin(uTime * (8.0 + fract(aPh * 7.3) * 3.0) + aPh * 6.2832));
        transformed.y += hop * hop * 0.32 * uJump + sin(uTime * 1.6 + aPh * 40.0) * 0.015;`);
  };
  mat.customProgramCacheKey = () => 'crowd' + (arms ? 'A' : 'H');
  return mat;
}

export function createStands(scene) {
  const r = rng(404);
  const uni = { uTime: { value: 0 }, uJump: { value: 0 } };
  const solid = [], boards = [], flags = [], people = [];
  const concrete = ['#b9b2a8', '#a8a197', '#c4bdb3'];
  for (const [za, L] of STANDS) {
    const zc = za + L / 2;
    // front wall and stepped tiers, each a solid block down to the ground
    solid.push(tint(new THREE.BoxGeometry(0.5, BASE, L).translate(X0 - 0.25, BASE / 2, zc), 0x34353b));
    for (let i = 0; i < TIERS; i++) {
      const h = BASE + TH * (i + 1), xf = X0 - 0.5 - TD * i;
      solid.push(tint(new THREE.BoxGeometry(TD, h, L).translate(xf - TD / 2, h / 2, zc), concrete[i % 3]));
      solid.push(tint(new THREE.BoxGeometry(0.06, 0.06, L).translate(xf - 0.02, h + 0.02, zc), 0xe9e4da)); // nosing stripe
    }
    const xb = X0 - 0.5 - TD * TIERS, hb = BASE + TH * TIERS;
    solid.push(tint(new THREE.BoxGeometry(0.4, hb + 1.6, L + 0.4).translate(xb - 0.2, (hb + 1.6) / 2, zc), 0x8d877e)); // back wall
    for (const s of [-1, 1]) solid.push(tint(new THREE.BoxGeometry(TD * TIERS + 0.9, hb + 0.6, 0.35).translate(X0 - (TD * TIERS + 0.9) / 2, (hb + 0.6) / 2, zc + s * (L / 2 + 0.17)), 0x7d776f));
    // ad boards along the front wall, a different brand every few metres
    for (let z = za; z < za + L - 0.5; z += 4) {
      const w = Math.min(4, za + L - z), k = Math.floor(r() * 8), u0 = (k % 4) / 4, u1 = u0 + 0.25 * (w / 4), v1 = 1 - Math.floor(k / 4) * 0.5, v0 = v1 - 0.5;
      const g = new THREE.PlaneGeometry(w, BASE - 0.2).rotateY(Math.PI / 2).translate(X0 + 0.01, BASE / 2, z + w / 2);
      const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) < 0.5 ? u0 : u1, uv.getY(i) < 0.5 ? v0 : v1);
      boards.push(g);
    }
    // flags on poles along the top of the back wall
    for (let z = za + 2; z < za + L; z += 5) {
      solid.push(tint(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6).translate(xb - 0.2, hb + 1.6 + 1.6, z), 0xd8d8d8));
      const fg = new THREE.PlaneGeometry(1.1, 0.62, 6, 1).translate(0.55, 0, 0).rotateY(-Math.PI / 2).translate(xb - 0.2, hb + 1.6 + 2.8, z);
      const p = fg.attributes.position, n = p.count, d = new Float32Array(n), ph = new Float32Array(n).fill(r() * 6.28);
      for (let i = 0; i < n; i++) d[i] = Math.abs(p.getZ(i) - z) / 1.1;
      fg.setAttribute('aD', new THREE.BufferAttribute(d, 1)); fg.setAttribute('aFp', new THREE.BufferAttribute(ph, 1));
      flags.push(tint(fg, SHIRTS[Math.floor(r() * SHIRTS.length)]));
    }
    // spectators on every tier
    for (let i = 0; i < TIERS; i++) {
      const y = BASE + TH * (i + 1), x = X0 - 0.5 - TD * i - TD * 0.55;
      for (let z = za + 0.5; z < za + L - 0.4; z += 0.6 + r() * 0.25) {
        if (r() < 0.12) continue;
        people.push({ x: x + (r() - 0.5) * 0.3, y, z, s: 0.88 + r() * 0.24, ry: (r() - 0.5) * 0.5, shirt: SHIRTS[Math.floor(r() * SHIRTS.length)], skin: SKIN[Math.floor(r() * SKIN.length)], ph: r() });
      }
    }
  }

  const solidMesh = new THREE.Mesh(merge(solid), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  solidMesh.castShadow = true; solidMesh.receiveShadow = true; scene.add(solidMesh);
  const adTex = adBoards();
  const boardMat = new THREE.MeshStandardMaterial({ map: adTex, emissive: 0xffffff, emissiveMap: adTex, emissiveIntensity: 0, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const boardMesh = new THREE.Mesh(merge(boards), boardMat);
  boardMesh.receiveShadow = true; scene.add(boardMesh);

  // flags ripple in the wind
  const fg = merge(flags), fa = [], fp = [];
  for (const f of flags) { fa.push(...f.attributes.aD.array); fp.push(...f.attributes.aFp.array); }
  fg.setAttribute('aD', new THREE.BufferAttribute(new Float32Array(fa), 1)); fg.setAttribute('aFp', new THREE.BufferAttribute(new Float32Array(fp), 1));
  const flagMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  flagMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = uni.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; attribute float aD, aFp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sin(uTime * 5.0 + aFp - aD * 4.0) * 0.16 * aD; transformed.y -= aD * aD * 0.08;');
  };
  flagMat.customProgramCacheKey = () => 'flag';
  const flagMesh = new THREE.Mesh(fg, flagMat); scene.add(flagMesh);

  // the crowd: bodies (shirt colour per person) and heads (skin colour), moved together by the shader
  const n = people.length;
  const body = new THREE.InstancedMesh(personGeo(), crowdShader(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), uni, true), n);
  const head = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.135, 0).translate(0, 1.2, 0), crowdShader(new THREE.MeshStandardMaterial({ roughness: 0.7 }), uni, false), n);
  const ph = new Float32Array(n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), yA = new THREE.Vector3(0, 1, 0);
  people.forEach((p, i) => {
    m.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(yA, p.ry), new THREE.Vector3(p.s, p.s, p.s));
    body.setMatrixAt(i, m); head.setMatrixAt(i, m);
    body.setColorAt(i, c.set(p.shirt)); head.setColorAt(i, c.set(p.skin));
    ph[i] = p.ph;
  });
  body.geometry.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1));
  head.geometry.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1));
  body.receiveShadow = head.receiveShadow = true;
  body.computeBoundingSphere(); head.computeBoundingSphere();
  scene.add(body, head);

  let excite = 0;
  return {
    count: n,
    // the ad boards light up after dark
    setBoards(k) { boardMat.emissiveIntensity = k * 1.1; },
    // something big happened: k = 0..1
    cheer(k) { excite = Math.max(excite, Math.min(1, k)); },
    update(dt) {
      uni.uTime.value += dt;
      excite = Math.max(0, excite - dt * 0.22);
      uni.uJump.value += (excite - uni.uJump.value) * Math.min(1, dt * 6);
    },
  };
}
