/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * High-craft procedural 3D Animals, Birds, Peacock (Mor), and Passenger Ship
 * faithfully modeled after the reference sheet:
 * - Dog (golden-tan & white with smiling mouth, tongue, floppy ears, red collar)
 * - Goat (creamy white, pink ears, curved brown horns, chin beard, udder, red collar + brass bell)
 * - Ox / Bail (russet-chestnut Indian Zebu, hump, dewlap, wide curved horns, rope collar + brass bell)
 * - Cow / Gai (glossy black-and-white Holstein spots, pink udder, horns, red collar + brass bell)
 * - Buffalo / Bhains (charcoal-slate coat, heavy ribbed crescent horns, rope collar + brass bell)
 * - Horse / Ghoda (chestnut-bay muscular build, white socks, black mane & tail, leather bridle)
 * - Sheep / Bhed (fluffy scalloped creamy-ivory wool fleece, rosy ears, smiling face)
 * - Peacock / Mor (royal blue iridescent body, crown crest, fanned emerald eye-spot train)
 * - 4 Bird Species: Pigeon, Crow, Sparrow, Parrot (scarlet/yellow/blue macaw)
 * - Passenger Steamer Ship (navy/red/white hull, lifebuoys, wheelhouse, striped funnel + smoke + wake)
 *
 * All builders face +Z canonically.
 */

import * as THREE from 'three';

export type BirdSpecies = 'pigeon' | 'crow' | 'sparrow' | 'parrot';

// ---------------------------------------------------------------------------
// 1. Cached Procedural PBR Fur / Wool / Feather Canvas Textures
// ---------------------------------------------------------------------------
interface CachedAnimalTextures {
  cowHolstein?: THREE.CanvasTexture;
  dogFur?: THREE.CanvasTexture;
  oxFur?: THREE.CanvasTexture;
  buffaloHide?: THREE.CanvasTexture;
  horseFur?: THREE.CanvasTexture;
  sheepWool?: THREE.CanvasTexture;
  sheepWoolBump?: THREE.CanvasTexture;
  peacockFan?: THREE.CanvasTexture;
  sparrowBack?: THREE.CanvasTexture;
}

const _texCache: CachedAnimalTextures = {};

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTex(c: HTMLCanvasElement, repeatX = 1, repeatY = 1, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawFurGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  lightColor: string,
  darkColor: string,
  count: number,
  seed: number
) {
  const rand = seededRand(seed);
  ctx.lineWidth = 1.2;
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 6 + rand() * 14;
    const ang = (rand() - 0.5) * 0.45;
    ctx.strokeStyle = i % 2 === 0 ? lightColor : darkColor;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
}

function getHolsteinCowFurTex(): THREE.CanvasTexture {
  if (_texCache.cowHolstein) return _texCache.cowHolstein;
  const [c, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#f6f5f0';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle warm shading belly-to-back
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(220,218,210,0.22)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(210,202,190,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Organic Holstein black blotches matching the reference cow
  const blotches: Array<Array<[number, number]>> = [
    [[40, 30], [95, 22], [122, 68], [105, 118], [62, 132], [28, 96]],
    [[165, 12], [238, 18], [268, 62], [242, 108], [186, 118], [148, 74]],
    [[295, 45], [348, 28], [392, 68], [365, 132], [312, 146], [278, 102]],
    [[405, 18], [472, 22], [498, 72], [468, 128], [422, 116], [396, 68]],
    [[120, 152], [168, 140], [192, 178], [154, 212], [112, 192]],
    [[248, 168], [295, 152], [316, 188], [286, 218], [238, 200]],
    [[438, 156], [488, 148], [506, 192], [464, 214], [428, 186]],
    [[12, 142], [48, 136], [62, 182], [28, 206], [4, 176]],
  ];
  ctx.fillStyle = '#1b1d24';
  blotches.forEach((poly) => {
    ctx.beginPath();
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) {
      const prev = poly[i - 1];
      const curr = poly[i];
      ctx.quadraticCurveTo(prev[0], prev[1], (prev[0] + curr[0]) * 0.5, (prev[1] + curr[1]) * 0.5);
    }
    ctx.closePath();
    ctx.fill();
  });

  drawFurGrain(ctx, 512, 256, 'rgba(255,255,255,0.08)', 'rgba(30,30,35,0.08)', 900, 101);
  _texCache.cowHolstein = finalizeTex(c, 1, 1, true);
  return _texCache.cowHolstein;
}

function getGoldenDogFurTex(): THREE.CanvasTexture {
  if (_texCache.dogFur) return _texCache.dogFur;
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#c27024');
  grad.addColorStop(0.55, '#d98a36');
  grad.addColorStop(1, '#e8b468');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  drawFurGrain(ctx, 256, 256, 'rgba(255,236,195,0.16)', 'rgba(115,55,14,0.14)', 700, 202);
  _texCache.dogFur = finalizeTex(c, 1, 1, true);
  return _texCache.dogFur;
}

function getRussetOxFurTex(): THREE.CanvasTexture {
  if (_texCache.oxFur) return _texCache.oxFur;
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#7c3412');
  grad.addColorStop(0.45, '#a44a1c');
  grad.addColorStop(0.85, '#b85c26');
  grad.addColorStop(1, '#7a3310');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  drawFurGrain(ctx, 256, 256, 'rgba(245,190,120,0.12)', 'rgba(55,18,5,0.16)', 850, 303);
  _texCache.oxFur = finalizeTex(c, 1, 1, true);
  return _texCache.oxFur;
}

function getBuffaloHideTex(): THREE.CanvasTexture {
  if (_texCache.buffaloHide) return _texCache.buffaloHide;
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#2c303a');
  grad.addColorStop(0.5, '#3b404c');
  grad.addColorStop(1, '#262a33');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  drawFurGrain(ctx, 256, 256, 'rgba(130,140,158,0.11)', 'rgba(12,14,18,0.2)', 750, 404);
  _texCache.buffaloHide = finalizeTex(c, 1, 1, true);
  return _texCache.buffaloHide;
}

function getChestnutHorseFurTex(): THREE.CanvasTexture {
  if (_texCache.horseFur) return _texCache.horseFur;
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#8d4316');
  grad.addColorStop(0.45, '#b65b22');
  grad.addColorStop(0.82, '#c86c2c');
  grad.addColorStop(1, '#8c3f14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  drawFurGrain(ctx, 256, 256, 'rgba(255,205,145,0.14)', 'rgba(72,26,6,0.14)', 950, 505);
  _texCache.horseFur = finalizeTex(c, 1, 1, true);
  return _texCache.horseFur;
}

function getSheepWoolTex(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  if (_texCache.sheepWool && _texCache.sheepWoolBump) {
    return { map: _texCache.sheepWool, bump: _texCache.sheepWoolBump };
  }
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#efe9dc';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#555555';
  bctx.fillRect(0, 0, 256, 256);

  const rand = seededRand(606);
  for (let i = 0; i < 420; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 7 + rand() * 11;
    // Soft wool curl shadow + puff highlight
    const g = ctx.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
    g.addColorStop(0, '#fcfaf4');
    g.addColorStop(0.7, '#efe7d6');
    g.addColorStop(1, '#d3c6b0');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    const bg = bctx.createRadialGradient(x - r * 0.18, y - r * 0.18, r * 0.08, x, y, r);
    bg.addColorStop(0, '#f4f4f4');
    bg.addColorStop(0.72, '#aaaaaa');
    bg.addColorStop(1, '#2a2a2a');
    bctx.fillStyle = bg;
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.fill();
  }
  _texCache.sheepWool = finalizeTex(c, 2, 2, true);
  _texCache.sheepWoolBump = finalizeTex(bc, 2, 2, false);
  return { map: _texCache.sheepWool, bump: _texCache.sheepWoolBump };
}

function getSparrowBackTex(): THREE.CanvasTexture {
  if (_texCache.sparrowBack) return _texCache.sparrowBack;
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#8b5a2b';
  ctx.fillRect(0, 0, 256, 256);
  const rand = seededRand(707);
  for (let i = 0; i < 240; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    ctx.fillStyle = i % 3 === 0 ? '#3b2410' : i % 3 === 1 ? '#b8844c' : '#e7d5bc';
    ctx.beginPath();
    ctx.ellipse(x, y, 4 + rand() * 6, 12 + rand() * 16, (rand() - 0.5) * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  _texCache.sparrowBack = finalizeTex(c, 1, 1, true);
  return _texCache.sparrowBack;
}

function getPeacockFanTexture(): THREE.CanvasTexture {
  if (_texCache.peacockFan) return _texCache.peacockFan;
  const [c, ctx] = makeCanvas(512, 320);
  ctx.clearRect(0, 0, 512, 320);
  const cx = 256;
  const cy = 298;

  // Draw 4 staggered concentric arcs of lush iridescent peacock plumes with eye-spots (ocelli)
  const rings = [
    { count: 21, r: 248, scale: 1.0, startA: Math.PI * 1.05, endA: Math.PI * 1.95 },
    { count: 16, r: 192, scale: 0.88, startA: Math.PI * 1.1, endA: Math.PI * 1.9 },
    { count: 11, r: 136, scale: 0.78, startA: Math.PI * 1.16, endA: Math.PI * 1.84 },
    { count: 7, r: 84, scale: 0.66, startA: Math.PI * 1.24, endA: Math.PI * 1.76 },
  ];

  // Rich emerald under-plumage glow
  const backGrad = ctx.createRadialGradient(cx, cy - 20, 12, cx, cy - 20, 238);
  backGrad.addColorStop(0, 'rgba(13, 108, 72, 0.96)');
  backGrad.addColorStop(0.65, 'rgba(20, 138, 88, 0.92)');
  backGrad.addColorStop(0.92, 'rgba(42, 168, 78, 0.68)');
  backGrad.addColorStop(1, 'rgba(42, 168, 78, 0)');
  ctx.fillStyle = backGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 238, Math.PI * 1.03, Math.PI * 1.97);
  ctx.lineTo(cx, cy);
  ctx.closePath();
  ctx.fill();

  rings.forEach((ring) => {
    for (let i = 0; i < ring.count; i++) {
      const t = ring.count === 1 ? 0.5 : i / (ring.count - 1);
      const ang = ring.startA + (ring.endA - ring.startA) * t;
      const ex = cx + Math.cos(ang) * ring.r;
      const ey = cy + Math.sin(ang) * ring.r;

      ctx.save();
      // Feather shaft & emerald barbules
      ctx.strokeStyle = 'rgba(128, 224, 108, 0.85)';
      ctx.lineWidth = 2.6 * ring.scale;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      // Translate to tip and align radially
      ctx.translate(ex, ey);
      ctx.rotate(ang + Math.PI / 2);
      ctx.scale(ring.scale, ring.scale);

      // Soft emerald outer fringe
      ctx.fillStyle = '#38b54a';
      ctx.beginPath();
      ctx.ellipse(0, 0, 23, 29, 0, 0, Math.PI * 2);
      ctx.fill();

      // Golden-bronze halo ring
      ctx.fillStyle = '#eab308';
      ctx.beginPath();
      ctx.ellipse(0, 2, 16.5, 20.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Bright lime-emerald collar
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.ellipse(0, 3, 12.8, 15.6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Vibrant turquoise eye ring
      ctx.fillStyle = '#06b6d4';
      ctx.beginPath();
      ctx.ellipse(0, 4, 9.6, 11.4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Iridescent royal-navy core pupil
      ctx.fillStyle = '#0f286e';
      ctx.beginPath();
      ctx.ellipse(0, 5, 5.8, 7.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tiny glossy sky catchlight
      ctx.fillStyle = '#7dd3fc';
      ctx.beginPath();
      ctx.arc(-1.8, 2.2, 1.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  });

  _texCache.peacockFan = finalizeTex(c, 1, 1, true);
  return _texCache.peacockFan;
}

// ---------------------------------------------------------------------------
// 2. Shared Anatomical Helpers
// ---------------------------------------------------------------------------
const _eyeBlackMat = new THREE.MeshStandardMaterial({ color: 0x0b0f17, roughness: 0.14, metalness: 0.12 });
const _eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const _hoofMat = new THREE.MeshStandardMaterial({ color: 0x26211e, roughness: 0.72, metalness: 0.08 });
const _brassMat = new THREE.MeshStandardMaterial({ color: 0xf5c542, metalness: 0.78, roughness: 0.24 });
const _redCollarMat = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.56 });
const _ropeCollarMat = new THREE.MeshStandardMaterial({ color: 0xb47b34, roughness: 0.92 });
const _pinkSkinMat = new THREE.MeshStandardMaterial({ color: 0xf4a5b2, roughness: 0.74 });
const _tongueMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.45 });
const _noseDarkMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.28 });

function addExpressiveEye(parent: THREE.Object3D, x: number, y: number, z: number, r: number) {
  const eye = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 7), _eyeBlackMat);
  eye.position.set(x, y, z);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(r * 0.34, 6, 5), _eyeWhiteMat);
  dot.position.set(x + (x >= 0 ? -r * 0.28 : r * 0.28), y + r * 0.28, z + r * 0.72);
  parent.add(eye, dot);
}

function addBrassBellCollar(
  parent: THREE.Object3D,
  y: number,
  z: number,
  radius: number,
  tiltX: number,
  useRope: boolean
) {
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(radius, useRope ? 0.045 : 0.04, 8, 18),
    useRope ? _ropeCollarMat : _redCollarMat
  );
  collar.position.set(0, y, z);
  collar.rotation.x = tiltX;
  parent.add(collar);

  const bellGroup = new THREE.Group();
  bellGroup.position.set(0, y - radius * 0.85, z + radius * 0.48);
  const bellCap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.088, 0.14, 10), _brassMat);
  bellCap.castShadow = true;
  const bellRim = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.016, 6, 12), _brassMat);
  bellRim.rotation.x = Math.PI / 2;
  bellRim.position.y = -0.068;
  const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 6), _brassMat);
  clapper.position.y = -0.092;
  bellGroup.add(bellCap, bellRim, clapper);
  parent.add(bellGroup);
}

function createCurvedHorn(pts: Array<[number, number, number]>, rBase: number, rTip: number, mat: THREE.Material): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const tubularSegs = 12;
  const radialSegs = 7;
  const geo = new THREE.TubeGeometry(curve, tubularSegs, rBase, radialSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, center);
    const scale = Math.max(0.08, 1 - t * (1 - rTip / Math.max(0.001, rBase)));
    for (let j = 0; j <= radialSegs; j++) {
      const idx = i * (radialSegs + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(scale).add(center);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

function addHoovedLeg(
  parent: THREE.Object3D,
  x: number,
  topY: number,
  z: number,
  rTop: number,
  rMid: number,
  rBot: number,
  legMat: THREE.Material,
  lowerMat?: THREE.Material,
  sockFraction = 0.0
) {
  const legG = new THREE.Group();
  legG.position.set(x, 0, z);
  const hoofH = 0.095;
  const totalLegH = Math.max(0.24, topY - hoofH);
  const upperH = totalLegH * (1 - sockFraction);
  const lowerH = totalLegH * sockFraction;

  if (lowerH > 0.04 && lowerMat) {
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rMid, upperH, 9), legMat);
    upper.position.y = hoofH + lowerH + upperH * 0.5;
    upper.castShadow = true;
    const knee = new THREE.Mesh(new THREE.SphereGeometry(rMid * 1.06, 8, 7), legMat);
    knee.position.y = hoofH + lowerH;
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(rMid * 0.96, rBot, lowerH, 9), lowerMat);
    lower.position.y = hoofH + lowerH * 0.5;
    lower.castShadow = true;
    legG.add(upper, knee, lower);
  } else {
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rMid, totalLegH * 0.54, 9), legMat);
    upper.position.y = hoofH + totalLegH * 0.73;
    upper.castShadow = true;
    const knee = new THREE.Mesh(new THREE.SphereGeometry(rMid * 1.06, 8, 7), legMat);
    knee.position.y = hoofH + totalLegH * 0.46;
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(rMid * 0.94, rBot, totalLegH * 0.46, 9), legMat);
    lower.position.y = hoofH + totalLegH * 0.23;
    lower.castShadow = true;
    legG.add(upper, knee, lower);
  }

  const hoof = new THREE.Mesh(new THREE.CylinderGeometry(rBot * 0.98, rBot * 1.18, hoofH, 8), _hoofMat);
  hoof.position.set(0, hoofH * 0.5, 0.015);
  hoof.castShadow = true;
  legG.add(hoof);
  parent.add(legG);
}

// ---------------------------------------------------------------------------
// 3. Dog (Golden-Tan & White, Happy Smiling Face, Red Collar)
// ---------------------------------------------------------------------------
export function buildRealisticDog(seated = false): {
  group: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
} {
  const g = new THREE.Group();
  g.name = seated ? 'ParkPuppy' : 'TommyDog';

  const tanMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getGoldenDogFurTex(),
    roughness: 0.86,
    metalness: 0.0,
  });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf9f6ef, roughness: 0.88, metalness: 0.0 });
  const earMat = new THREE.MeshStandardMaterial({ color: 0xb6601c, roughness: 0.86 });

  const body = new THREE.Group();
  g.add(body);

  if (seated) {
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), tanMat);
    torso.scale.set(0.92, 1.18, 1.12);
    torso.position.set(0, 0.36, -0.05);
    torso.rotation.x = -0.26;
    torso.castShadow = true;
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), whiteMat);
    chest.scale.set(0.86, 1.06, 0.72);
    chest.position.set(0, 0.42, 0.16);
    body.add(torso, chest);

    [-0.14, 0.14].forEach((lx) => {
      const fLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.4, 8), whiteMat);
      fLeg.position.set(lx, 0.2, 0.18);
      fLeg.castShadow = true;
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.072, 8, 6), whiteMat);
      paw.scale.set(0.95, 0.56, 1.32);
      paw.position.set(lx, 0.045, 0.24);
      const hThigh = new THREE.Mesh(new THREE.SphereGeometry(0.155, 9, 8), tanMat);
      hThigh.scale.set(0.82, 0.88, 1.18);
      hThigh.position.set(lx * 1.48, 0.18, -0.18);
      const hPaw = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), whiteMat);
      hPaw.scale.set(0.95, 0.54, 1.28);
      hPaw.position.set(lx * 1.48, 0.045, -0.02);
      g.add(fLeg, paw, hThigh, hPaw);
    });
  } else {
    // Athletic standing golden-tan & white village dog matching reference sheet
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 10), tanMat);
    chest.scale.set(0.88, 0.94, 1.12);
    chest.position.set(0, 0.48, 0.22);
    chest.castShadow = true;
    const chestWhite = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), whiteMat);
    chestWhite.scale.set(0.82, 0.92, 0.72);
    chestWhite.position.set(0, 0.44, 0.34);
    const belly = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.54, 10), tanMat);
    belly.rotation.x = Math.PI / 2;
    belly.scale.set(0.95, 1.0, 0.92);
    belly.position.set(0, 0.49, 0.0);
    belly.castShadow = true;
    const bellyUnder = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), whiteMat);
    bellyUnder.scale.set(0.76, 0.48, 1.85);
    bellyUnder.position.set(0, 0.34, 0.04);
    const rump = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10), tanMat);
    rump.scale.set(0.9, 0.92, 1.08);
    rump.position.set(0, 0.5, -0.26);
    rump.castShadow = true;
    body.add(chest, chestWhite, belly, bellyUnder, rump);

    // 4 tapered legs with crisp white socks & rounded paws
    const legs: Array<[number, number, boolean]> = [
      [-0.145, 0.26, true],
      [0.145, 0.26, true],
      [-0.145, -0.28, false],
      [0.145, -0.28, false],
    ];
    legs.forEach(([lx, lz, isFront]) => {
      if (!isFront) {
        const thigh = new THREE.Mesh(new THREE.SphereGeometry(0.115, 9, 8), tanMat);
        thigh.scale.set(0.74, 1.18, 1.1);
        thigh.position.set(lx, 0.39, lz);
        g.add(thigh);
      }
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.052, 0.22, 8), tanMat);
      upper.position.set(lx, 0.31, lz);
      upper.castShadow = true;
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.2, 8), whiteMat);
      sock.position.set(lx, 0.14, lz);
      sock.castShadow = true;
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 6), whiteMat);
      paw.scale.set(0.94, 0.58, 1.32);
      paw.position.set(lx, 0.042, lz + 0.04);
      g.add(upper, sock, paw);
    });
  }

  // Red Leather Collar + Gold Tag
  const collarY = seated ? 0.65 : 0.63;
  const collarZ = seated ? 0.08 : 0.33;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(seated ? 0.19 : 0.165, 0.032, 8, 16), _redCollarMat);
  collar.rotation.x = Math.PI / 2 + 0.26;
  collar.position.set(0, collarY, collarZ);
  const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.015, 8), _brassMat);
  tag.rotation.x = Math.PI / 2;
  tag.position.set(0, collarY - 0.09, collarZ + (seated ? 0.19 : 0.16));
  g.add(collar, tag);

  // Expressive Smiling Dog Head
  const head = new THREE.Group();
  head.position.set(0, seated ? 0.83 : 0.78, seated ? 0.12 : 0.42);
  g.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), tanMat);
  skull.scale.set(1.02, 0.94, 1.05);
  skull.castShadow = true;
  const faceBlaze = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), whiteMat);
  faceBlaze.scale.set(0.68, 0.95, 0.86);
  faceBlaze.position.set(0, -0.02, 0.13);
  const cheekL = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 7), whiteMat);
  cheekL.position.set(-0.09, -0.06, 0.14);
  const cheekR = cheekL.clone();
  cheekR.position.x = 0.09;
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), whiteMat);
  muzzle.scale.set(1.06, 0.78, 1.3);
  muzzle.position.set(0, -0.055, 0.22);
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), whiteMat);
  jaw.scale.set(0.95, 0.56, 1.15);
  jaw.position.set(0, -0.135, 0.21);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 7), _noseDarkMat);
  nose.scale.set(1.18, 0.82, 0.92);
  nose.position.set(0, -0.02, 0.35);
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.042, 7, 6), _tongueMat);
  tongue.scale.set(0.85, 0.36, 1.48);
  tongue.position.set(0, -0.122, 0.29);
  tongue.rotation.x = 0.42;
  head.add(skull, faceBlaze, cheekL, cheekR, muzzle, jaw, nose, tongue);

  addExpressiveEye(head, -0.09, 0.055, 0.195, 0.036);
  addExpressiveEye(head, 0.09, 0.055, 0.195, 0.036);

  // Soft Floppy Golden-Brown Ears
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.115, 9, 8), earMat);
    ear.scale.set(0.38, 1.42, 0.95);
    ear.position.set(side * 0.21, -0.01, -0.01);
    ear.rotation.set(0.16, 0, side * -0.34);
    ear.castShadow = true;
    head.add(ear);
  });

  // Curled Fluffy Tail with Crisp White Tip
  const tail = new THREE.Group();
  tail.name = 'dogTail';
  tail.position.set(0, seated ? 0.34 : 0.54, seated ? -0.35 : -0.42);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.16, -0.15),
    new THREE.Vector3(0, 0.33, -0.18),
    new THREE.Vector3(0, 0.44, -0.09),
  ]);
  const tailShaft = createCurvedHorn(
    tailCurve.getPoints(4).map((p) => [p.x, p.y, p.z]),
    0.06,
    0.038,
    tanMat
  );
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 7), whiteMat);
  tailTip.scale.set(0.9, 1.35, 0.95);
  tailTip.position.set(0, 0.44, -0.08);
  tail.add(tailShaft, tailTip);
  g.add(tail);

  if (seated) g.scale.setScalar(1.36);
  else g.scale.setScalar(1.06);

  return { group: g, head, tail };
}

// ---------------------------------------------------------------------------
// 4. Goat / Bakri (Creamy White, Horns, Beard, Pink Ears, Red Collar + Brass Bell)
// ---------------------------------------------------------------------------
export function buildRealisticGoat(): {
  group: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
} {
  const g = new THREE.Group();
  g.name = 'CartoonGoat';

  const coatMat = new THREE.MeshStandardMaterial({ color: 0xf7f3ea, roughness: 0.88, metalness: 0.0 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0x7c5a3c, roughness: 0.58 });

  // Smooth contoured torso
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), coatMat);
  torso.scale.set(0.84, 0.96, 1.56);
  torso.position.set(0, 0.62, 0);
  torso.castShadow = true;
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), coatMat);
  chest.position.set(0, 0.64, 0.28);
  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), coatMat);
  rump.position.set(0, 0.65, -0.28);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.175, 0.38, 10), coatMat);
  neck.position.set(0, 0.82, 0.36);
  neck.rotation.x = 0.58;
  neck.castShadow = true;
  const udder = new THREE.Mesh(new THREE.SphereGeometry(0.088, 8, 7), _pinkSkinMat);
  udder.position.set(0, 0.4, -0.18);
  g.add(torso, chest, rump, neck, udder);

  // Legs with cloven hooves
  [
    [-0.14, 0.27],
    [0.14, 0.27],
    [-0.14, -0.29],
    [0.14, -0.29],
  ].forEach(([lx, lz]) => {
    addHoovedLeg(g, lx, 0.52, lz, 0.072, 0.048, 0.04, coatMat);
  });

  // Red Collar + Hanging Brass Bell
  addBrassBellCollar(g, 0.78, 0.38, 0.145, Math.PI / 2 + 0.5, false);

  // Head + Goatee Beard + Curved Brown Horns + Pink Floppy Ears
  const head = new THREE.Group();
  head.position.set(0, 0.94, 0.48);
  g.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 9), coatMat);
  skull.scale.set(0.92, 0.96, 1.15);
  skull.castShadow = true;
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.105, 0.24, 9), coatMat);
  snout.rotation.x = Math.PI / 2 + 0.2;
  snout.position.set(0, -0.05, 0.19);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 7, 6), _pinkSkinMat);
  nose.scale.set(1.25, 0.8, 0.8);
  nose.position.set(0, -0.055, 0.31);
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.046, 0.18, 7), coatMat);
  beard.rotation.x = Math.PI - 0.18;
  beard.position.set(0, -0.175, 0.22);
  head.add(skull, snout, nose, beard);

  addExpressiveEye(head, -0.105, 0.045, 0.105, 0.03);
  addExpressiveEye(head, 0.105, 0.045, 0.105, 0.03);

  [-1, 1].forEach((side) => {
    const horn = createCurvedHorn(
      [
        [side * 0.065, 0.12, -0.01],
        [side * 0.1, 0.22, -0.08],
        [side * 0.145, 0.25, -0.2],
      ],
      0.034,
      0.01,
      hornMat
    );
    head.add(horn);

    const earOut = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 7), coatMat);
    earOut.scale.set(1.38, 0.42, 0.65);
    earOut.position.set(side * 0.19, 0.055, -0.01);
    earOut.rotation.z = side * -0.28;
    const earIn = new THREE.Mesh(new THREE.SphereGeometry(0.065, 7, 6), _pinkSkinMat);
    earIn.scale.set(1.2, 0.28, 0.48);
    earIn.position.set(side * 0.19, 0.042, 0.016);
    earIn.rotation.z = side * -0.28;
    head.add(earOut, earIn);
  });

  // Short Perky Upturned Tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.72, -0.44);
  const tailMesh = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.18, 7), coatMat);
  tailMesh.position.set(0, 0.07, -0.04);
  tailMesh.rotation.x = -0.48;
  tail.add(tailMesh);
  g.add(tail);

  return { group: g, head, tail };
}

// ---------------------------------------------------------------------------
// 5. Cow / Gai (Glossy Black-and-White Holstein Spots, Pink Udder, Red Collar + Bell)
// ---------------------------------------------------------------------------
export function buildRealisticCow(): {
  group: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
} {
  const g = new THREE.Group();
  g.name = 'DesiCow';

  const cowMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getHolsteinCowFurTex(),
    roughness: 0.78,
    metalness: 0.0,
  });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.8 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0x3f3b37, roughness: 0.52 });

  // Sculpted barrel body (capsule-style spheres so zero boxy corners!)
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.49, 14, 12), cowMat);
  torso.scale.set(0.92, 0.94, 1.72);
  torso.position.set(0, 1.06, 0.0);
  torso.castShadow = true;
  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.43, 12, 10), cowMat);
  shoulder.scale.set(0.88, 1.02, 0.95);
  shoulder.position.set(0, 1.12, 0.52);
  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.44, 12, 10), cowMat);
  rump.scale.set(0.9, 0.96, 0.94);
  rump.position.set(0, 1.1, -0.52);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.58, 10), cowMat);
  neck.position.set(0, 1.24, 0.76);
  neck.rotation.x = 0.72;
  neck.castShadow = true;
  g.add(torso, shoulder, rump, neck);

  // Prominent Pink Udder + 4 Teats
  const udder = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), _pinkSkinMat);
  udder.scale.set(1.02, 0.82, 1.14);
  udder.position.set(0, 0.64, -0.38);
  g.add(udder);
  [
    [-0.08, -0.32],
    [0.08, -0.32],
    [-0.08, -0.46],
    [0.08, -0.46],
  ].forEach(([tx, tz]) => {
    const teat = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.015, 0.12, 6), _pinkSkinMat);
    teat.position.set(tx, 0.46, tz);
    g.add(teat);
  });

  // 4 Tapered Legs + Dark Cloven Hooves
  [
    [-0.29, 0.54],
    [0.29, 0.54],
    [-0.29, -0.54],
    [0.29, -0.54],
  ].forEach(([lx, lz]) => {
    addHoovedLeg(g, lx, 0.86, lz, 0.125, 0.084, 0.072, whiteMat);
  });

  // Red Collar + Shiny Brass Bell (Ghanti)
  addBrassBellCollar(g, 1.16, 0.78, 0.275, Math.PI / 2 + 0.58, false);

  // Expressive Holstein Cow Head
  const head = new THREE.Group();
  head.position.set(0, 1.38, 1.04);
  g.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 10), _eyeBlackMat.clone());
  (skull.material as THREE.MeshStandardMaterial).color.setHex(0x202229);
  (skull.material as THREE.MeshStandardMaterial).roughness = 0.82;
  skull.scale.set(0.92, 0.96, 1.18);
  skull.castShadow = true;
  const blaze = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), whiteMat);
  blaze.scale.set(0.68, 0.82, 1.18);
  blaze.position.set(0, 0.04, 0.14);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), _pinkSkinMat);
  muzzle.scale.set(1.06, 0.8, 1.04);
  muzzle.position.set(0, -0.1, 0.3);
  [-0.068, 0.068].forEach((nx) => {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), _noseDarkMat);
    nostril.position.set(nx, -0.07, 0.47);
    head.add(nostril);
  });
  head.add(skull, blaze, muzzle);

  addExpressiveEye(head, -0.175, 0.065, 0.18, 0.044);
  addExpressiveEye(head, 0.175, 0.065, 0.18, 0.044);

  [-1, 1].forEach((side) => {
    const horn = createCurvedHorn(
      [
        [side * 0.15, 0.19, -0.02],
        [side * 0.25, 0.32, 0.01],
        [side * 0.23, 0.46, 0.07],
      ],
      0.048,
      0.014,
      hornMat
    );
    head.add(horn);

    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 7), skull.material as THREE.Material);
    ear.scale.set(1.45, 0.46, 0.65);
    ear.position.set(side * 0.29, 0.1, -0.04);
    ear.rotation.z = side * -0.18;
    const earIn = new THREE.Mesh(new THREE.SphereGeometry(0.088, 7, 6), _pinkSkinMat);
    earIn.scale.set(1.22, 0.3, 0.48);
    earIn.position.set(side * 0.29, 0.09, -0.01);
    earIn.rotation.z = side * -0.18;
    head.add(ear, earIn);
  });

  // Hanging Tufted Tail
  const tail = new THREE.Group();
  tail.position.set(0, 1.18, -0.84);
  const tShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.66, 7), whiteMat);
  tShaft.position.set(0, -0.32, -0.05);
  tShaft.rotation.x = 0.14;
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.068, 7, 6), skull.material as THREE.Material);
  tuft.scale.set(0.75, 1.65, 0.75);
  tuft.position.set(0, -0.66, -0.09);
  tail.add(tShaft, tuft);
  g.add(tail);

  return { group: g, head, tail };
}

// ---------------------------------------------------------------------------
// 6. Ox / Bail (Russet-Chestnut Desi Zebu, Hump, Dewlap, Wide Horns, Rope + Brass Bell)
// ---------------------------------------------------------------------------
export function buildRealisticOx(scale = 1.0): {
  group: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
} {
  const g = new THREE.Group();
  g.name = 'DesiOx';

  const oxMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getRussetOxFurTex(),
    roughness: 0.84,
    metalness: 0.0,
  });
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xc26e38, roughness: 0.88 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0xe6dac1, roughness: 0.48 });

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 12), oxMat);
  torso.scale.set(0.92, 0.94, 1.62);
  torso.position.set(0, 1.04, 0);
  torso.castShadow = true;
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), oxMat);
  chest.scale.set(0.9, 1.02, 0.95);
  chest.position.set(0, 1.08, 0.5);
  const hump = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), oxMat);
  hump.scale.set(0.82, 1.08, 1.24);
  hump.position.set(0, 1.48, 0.42);
  hump.castShadow = true;
  const dewlap = new THREE.Mesh(new THREE.SphereGeometry(0.24, 9, 8), bellyMat);
  dewlap.scale.set(0.42, 1.28, 1.15);
  dewlap.position.set(0, 0.92, 0.72);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.38, 0.56, 10), oxMat);
  neck.position.set(0, 1.22, 0.76);
  neck.rotation.x = 0.78;
  g.add(torso, chest, hump, dewlap, neck);

  [
    [-0.31, 0.52],
    [0.31, 0.52],
    [-0.31, -0.52],
    [0.31, -0.52],
  ].forEach(([lx, lz]) => {
    addHoovedLeg(g, lx, 0.85, lz, 0.138, 0.09, 0.078, oxMat);
  });

  // Braided Golden Rope Collar + Hanging Brass Bell
  addBrassBellCollar(g, 1.12, 0.78, 0.295, Math.PI / 2 + 0.62, true);

  // Expressive Ox Head + Wide Sweeping Curved Horns
  const head = new THREE.Group();
  head.position.set(0, 1.32, 1.04);
  g.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), oxMat);
  skull.scale.set(0.95, 0.96, 1.18);
  skull.castShadow = true;
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), bellyMat);
  muzzle.scale.set(1.06, 0.78, 1.06);
  muzzle.position.set(0, -0.09, 0.3);
  [-0.072, 0.072].forEach((nx) => {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), _noseDarkMat);
    nostril.position.set(nx, -0.07, 0.48);
    head.add(nostril);
  });
  head.add(skull, muzzle);

  addExpressiveEye(head, -0.185, 0.06, 0.18, 0.044);
  addExpressiveEye(head, 0.185, 0.06, 0.18, 0.044);

  [-1, 1].forEach((side) => {
    const horn = createCurvedHorn(
      [
        [side * 0.16, 0.18, -0.02],
        [side * 0.38, 0.28, 0.04],
        [side * 0.42, 0.48, 0.1],
        [side * 0.32, 0.56, 0.12],
      ],
      0.062,
      0.016,
      hornMat
    );
    head.add(horn);

    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 7), oxMat);
    ear.scale.set(1.42, 0.48, 0.65);
    ear.position.set(side * 0.29, 0.08, -0.04);
    ear.rotation.z = side * -0.26;
    head.add(ear);
  });

  // Swinging Tufted Tail
  const tail = new THREE.Group();
  tail.position.set(0, 1.14, -0.82);
  const tShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.025, 0.68, 7), oxMat);
  tShaft.position.set(0, -0.34, -0.06);
  tShaft.rotation.x = 0.15;
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.072, 7, 6), new THREE.MeshStandardMaterial({ color: 0x3b1f0f, roughness: 0.92 }));
  tuft.scale.set(0.75, 1.6, 0.75);
  tuft.position.set(0, -0.68, -0.1);
  tail.add(tShaft, tuft);
  g.add(tail);

  if (scale !== 1.0) g.scale.setScalar(scale);
  return { group: g, head, tail };
}

// ---------------------------------------------------------------------------
// 7. Buffalo / Bhains (Charcoal-Slate, Heavy Sweeping Crescent Horns, Rope + Bell)
// ---------------------------------------------------------------------------
export function buildRealisticBuffalo(): {
  group: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
} {
  const g = new THREE.Group();
  g.name = 'DesiBuffalo';

  const bufMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getBuffaloHideTex(),
    roughness: 0.84,
    metalness: 0.02,
  });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0xa69c88, roughness: 0.62 });
  const muzzleMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.56 });

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.58, 14, 12), bufMat);
  torso.scale.set(1.02, 0.96, 1.62);
  torso.position.set(0, 1.06, 0);
  torso.castShadow = true;
  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 10), bufMat);
  shoulder.scale.set(0.96, 1.06, 0.96);
  shoulder.position.set(0, 1.14, 0.52);
  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), bufMat);
  rump.scale.set(0.96, 0.96, 0.96);
  rump.position.set(0, 1.1, -0.52);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 0.58, 10), bufMat);
  neck.position.set(0, 1.24, 0.82);
  neck.rotation.x = 0.88;
  g.add(torso, shoulder, rump, neck);

  [
    [-0.36, 0.52],
    [0.36, 0.52],
    [-0.36, -0.54],
    [0.36, -0.54],
  ].forEach(([lx, lz]) => {
    addHoovedLeg(g, lx, 0.86, lz, 0.165, 0.105, 0.09, bufMat);
  });

  // Braided Golden Rope Collar + Hanging Brass Bell
  addBrassBellCollar(g, 1.16, 0.84, 0.345, Math.PI / 2 + 0.68, true);

  // Heavy Expressive Buffalo Head + Iconic Sweeping Crescent Horns
  const head = new THREE.Group();
  head.position.set(0, 1.32, 1.12);
  g.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), bufMat);
  skull.scale.set(1.0, 0.92, 1.22);
  skull.castShadow = true;
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), muzzleMat);
  muzzle.scale.set(1.12, 0.78, 1.05);
  muzzle.position.set(0, -0.1, 0.34);
  [-0.088, 0.088].forEach((nx) => {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 5), _noseDarkMat);
    nostril.position.set(nx, -0.07, 0.55);
    head.add(nostril);
  });
  head.add(skull, muzzle);

  addExpressiveEye(head, -0.215, 0.065, 0.2, 0.044);
  addExpressiveEye(head, 0.215, 0.065, 0.2, 0.044);

  // Thick Iconic Sweeping Crescent Horns curving wide back & slightly inward
  [-1, 1].forEach((side) => {
    const horn = createCurvedHorn(
      [
        [side * 0.18, 0.21, -0.02],
        [side * 0.48, 0.29, -0.16],
        [side * 0.62, 0.38, -0.34],
        [side * 0.48, 0.5, -0.44],
        [side * 0.26, 0.54, -0.4],
      ],
      0.088,
      0.028,
      hornMat
    );
    head.add(horn);

    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.125, 8, 7), bufMat);
    ear.scale.set(1.42, 0.45, 0.62);
    ear.position.set(side * 0.34, 0.06, -0.04);
    ear.rotation.z = side * -0.22;
    head.add(ear);
  });

  const tail = new THREE.Group();
  tail.position.set(0, 1.12, -0.92);
  const tShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.026, 0.68, 7), bufMat);
  tShaft.position.set(0, -0.34, -0.05);
  tShaft.rotation.x = 0.12;
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.075, 7, 6), muzzleMat);
  tuft.scale.set(0.75, 1.55, 0.75);
  tuft.position.set(0, -0.68, -0.08);
  tail.add(tShaft, tuft);
  g.add(tail);

  return { group: g, head, tail };
}

// ---------------------------------------------------------------------------
// 8. Horse / Ghoda (Chestnut-Bay, White Socks, Black Mane & Tail, Leather Bridle)
// ---------------------------------------------------------------------------
export function buildRealisticHorse(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'RealisticHorse';

  const horseMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getChestnutHorseFurTex(),
    roughness: 0.68,
    metalness: 0.04,
  });
  const sockMat = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.8 });
  const maneMat = new THREE.MeshStandardMaterial({ color: 0x1b1919, roughness: 0.86 });
  const bridleMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.62 });

  // Sculpted athletic barrel body
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.41, 14, 12), horseMat);
  torso.scale.set(0.84, 0.96, 1.88);
  torso.position.set(0, 1.16, 0);
  torso.castShadow = true;
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), horseMat);
  chest.scale.set(0.86, 1.04, 0.96);
  chest.position.set(0, 1.18, 0.54);
  const croup = new THREE.Mesh(new THREE.SphereGeometry(0.37, 12, 10), horseMat);
  croup.scale.set(0.88, 1.0, 1.04);
  croup.position.set(0, 1.22, -0.54);
  g.add(torso, chest, croup);

  // Muscular Arched Neck + Full Black Mane Crest
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 0.84, 10), horseMat);
  neck.position.set(0, 1.56, 0.68);
  neck.rotation.x = 0.52;
  neck.castShadow = true;
  g.add(neck);

  for (let mi = 0; mi < 7; mi++) {
    const t = mi / 6;
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.095, 7, 6), maneMat);
    tuft.scale.set(0.55, 1.4, 1.15);
    tuft.position.set(0, 1.38 + t * 0.62, 0.42 + t * 0.34);
    tuft.rotation.x = 0.52;
    g.add(tuft);
  }

  // Expressive Horse Head + Leather Bridle + Brass Rings
  const head = new THREE.Group();
  head.position.set(0, 1.88, 0.94);
  head.rotation.x = 0.32;
  g.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.185, 10, 9), horseMat);
  cranium.scale.set(0.86, 0.96, 1.28);
  cranium.castShadow = true;
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.145, 0.46, 9), horseMat);
  face.rotation.x = Math.PI / 2;
  face.position.set(0, -0.02, 0.28);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.096, 8, 7), new THREE.MeshStandardMaterial({ color: 0x3b2316, roughness: 0.68 }));
  muzzle.scale.set(1.0, 0.9, 1.12);
  muzzle.position.set(0, -0.02, 0.52);
  const forelock = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 6), maneMat);
  forelock.position.set(0, 0.12, 0.16);
  forelock.rotation.x = 1.18;
  head.add(cranium, face, muzzle, forelock);

  addExpressiveEye(head, -0.13, 0.05, 0.11, 0.032);
  addExpressiveEye(head, 0.13, 0.05, 0.11, 0.032);

  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 6), horseMat);
    ear.position.set(side * 0.09, 0.22, -0.04);
    ear.rotation.set(0.24, 0, side * -0.15);
    head.add(ear);

    const cheekStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 5), bridleMat);
    cheekStrap.rotation.x = Math.PI / 2;
    cheekStrap.position.set(side * 0.11, -0.02, 0.22);
    head.add(cheekStrap);
  });

  // Noseband + Brass Bit Rings
  const noseband = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.018, 6, 14), bridleMat);
  noseband.position.set(0, -0.02, 0.39);
  head.add(noseband);
  [-0.12, 0.12].forEach((rx) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.01, 6, 10), _brassMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(rx, -0.05, 0.42);
    head.add(ring);
  });

  // 4 Graceful Legs with White Lower Socks & Dark Hooves
  [
    [-0.22, 0.56],
    [0.22, 0.56],
    [-0.22, -0.58],
    [0.22, -0.58],
  ].forEach(([lx, lz]) => {
    addHoovedLeg(g, lx, 1.04, lz, 0.118, 0.068, 0.06, horseMat, sockMat, 0.42);
  });

  // Flowing Black Tail
  const tailCurve = createCurvedHorn(
    [
      [0, 1.24, -0.84],
      [0, 1.12, -1.04],
      [0, 0.82, -1.12],
      [0, 0.48, -1.06],
    ],
    0.09,
    0.03,
    maneMat
  );
  g.add(tailCurve);

  return g;
}

// ---------------------------------------------------------------------------
// 9. Sheep / Bhed (Fluffy Scalloped Creamy-Ivory Wool Fleece, Rosy Ears)
// ---------------------------------------------------------------------------
export function buildRealisticSheep(): {
  group: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
} {
  const g = new THREE.Group();
  g.name = 'RealisticSheep';

  const { map: woolMap, bump: woolBump } = getSheepWoolTex();
  const woolMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: woolMap,
    bumpMap: woolBump,
    bumpScale: 0.08,
    roughness: 0.96,
    metalness: 0.0,
  });
  const faceMat = new THREE.MeshStandardMaterial({ color: 0xf4e8d8, roughness: 0.84 });

  // Soft overlapping fluffy wool puff body
  const puffs: Array<[number, number, number, number]> = [
    [0, 0.62, 0, 0.38],
    [-0.16, 0.66, 0.18, 0.25],
    [0.16, 0.66, 0.18, 0.25],
    [-0.17, 0.64, -0.18, 0.25],
    [0.17, 0.64, -0.18, 0.25],
    [0, 0.78, 0.02, 0.27],
    [0, 0.74, 0.28, 0.25],
    [0, 0.72, -0.28, 0.24],
    [-0.22, 0.56, 0, 0.22],
    [0.22, 0.56, 0, 0.22],
  ];
  puffs.forEach(([px, py, pz, r]) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), woolMat);
    puff.position.set(px, py, pz);
    puff.castShadow = true;
    g.add(puff);
  });

  // Short cream legs with dark cloven hooves
  [
    [-0.18, 0.24],
    [0.18, 0.24],
    [-0.18, -0.24],
    [0.18, -0.24],
  ].forEach(([lx, lz]) => {
    addHoovedLeg(g, lx, 0.44, lz, 0.072, 0.056, 0.048, faceMat);
  });

  // Sweet Cream Face + Wool Top Tuft + Pink Drooping Ears
  const head = new THREE.Group();
  head.position.set(0, 0.78, 0.46);
  g.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.185, 11, 9), faceMat);
  skull.scale.set(0.95, 0.94, 1.24);
  skull.castShadow = true;
  const woolCap = new THREE.Mesh(new THREE.SphereGeometry(0.165, 9, 8), woolMat);
  woolCap.scale.set(1.06, 0.72, 0.92);
  woolCap.position.set(0, 0.14, -0.02);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.038, 7, 6), _pinkSkinMat);
  nose.scale.set(1.3, 0.82, 0.8);
  nose.position.set(0, -0.03, 0.22);
  head.add(skull, woolCap, nose);

  addExpressiveEye(head, -0.105, 0.04, 0.135, 0.032);
  addExpressiveEye(head, 0.105, 0.04, 0.135, 0.032);

  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 7), faceMat);
    ear.scale.set(1.42, 0.45, 0.62);
    ear.position.set(side * 0.21, 0.04, -0.02);
    ear.rotation.z = side * -0.26;
    const earIn = new THREE.Mesh(new THREE.SphereGeometry(0.072, 7, 6), _pinkSkinMat);
    earIn.scale.set(1.22, 0.28, 0.48);
    earIn.position.set(side * 0.21, 0.03, 0.01);
    earIn.rotation.z = side * -0.26;
    head.add(ear, earIn);
  });

  const tail = new THREE.Group();
  tail.position.set(0, 0.66, -0.44);
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 7), woolMat);
  tuft.scale.set(0.85, 1.15, 0.95);
  tuft.position.set(0, -0.02, -0.06);
  tail.add(tuft);
  g.add(tail);

  return { group: g, head, tail };
}

// ---------------------------------------------------------------------------
// 10. Peacock / Mor (Royal Cobalt Blue, Crown Crest, Fanned Eye-Spot Train)
// ---------------------------------------------------------------------------
export function buildRealisticPeacock(): {
  group: THREE.Group;
  head: THREE.Group;
  fan: THREE.Group;
} {
  const g = new THREE.Group();
  g.name = 'RealisticPeacock';

  const blueMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.34,
    metalness: 0.35,
  });
  const cobaltDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a8a,
    roughness: 0.38,
    metalness: 0.32,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0x15803d,
    roughness: 0.56,
    metalness: 0.2,
  });
  const beakMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0xc29568, roughness: 0.78 });

  // Plump iridescent royal-blue torso
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), blueMat);
  torso.scale.set(0.88, 0.95, 1.48);
  torso.position.set(0, 0.58, 0);
  torso.castShadow = true;
  const breast = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 9), blueMat);
  breast.scale.set(0.86, 1.08, 0.9);
  breast.position.set(0, 0.72, 0.24);
  g.add(torso, breast);

  // Folded teal-green wings
  [-0.22, 0.22].forEach((wx) => {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.16, 9, 8), wingMat);
    wing.scale.set(0.36, 0.78, 1.55);
    wing.position.set(wx, 0.62, -0.04);
    wing.rotation.y = wx > 0 ? -0.14 : 0.14;
    g.add(wing);
  });

  // Slender royal-blue legs + fanned toes
  [-0.09, 0.09].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.42, 7), legMat);
    leg.position.set(lx, 0.21, 0.02);
    g.add(leg);
    [-0.35, 0, 0.35].forEach((ang) => {
      const toe = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.008, 0.14, 5), legMat);
      toe.rotation.set(Math.PI / 2, 0, ang);
      toe.position.set(lx + Math.sin(ang) * 0.05, 0.015, 0.07 + Math.cos(ang) * 0.03);
      g.add(toe);
    });
  });

  // Graceful S-curved Neck + Head + White Cheek Patch + Crown Crest
  const head = new THREE.Group();
  head.position.set(0, 0.8, 0.32);
  g.add(head);

  const neck = createCurvedHorn(
    [
      [0, -0.06, -0.05],
      [0, 0.24, 0.06],
      [0, 0.48, 0.04],
    ],
    0.1,
    0.065,
    blueMat
  );
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), cobaltDarkMat);
  skull.scale.set(0.92, 0.92, 1.18);
  skull.position.set(0, 0.54, 0.06);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.12, 6), beakMat);
  beak.rotation.x = Math.PI / 2 + 0.12;
  beak.position.set(0, 0.52, 0.19);
  head.add(neck, skull, beak);

  // White cheek patches & glossy eyes
  [-0.082, 0.082].forEach((cx) => {
    const patch = new THREE.Mesh(new THREE.SphereGeometry(0.038, 7, 6), _eyeWhiteMat);
    patch.scale.set(0.42, 0.85, 1.25);
    patch.position.set(cx, 0.54, 0.09);
    head.add(patch);
  });
  addExpressiveEye(head, -0.088, 0.555, 0.105, 0.019);
  addExpressiveEye(head, 0.088, 0.555, 0.105, 0.019);

  // Crown Crest Fan (3 delicate blue-gold filaments)
  [-0.28, 0, 0.28].forEach((ang) => {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 4), cobaltDarkMat);
    stem.position.set(Math.sin(ang) * 0.045, 0.67, 0.04);
    stem.rotation.z = -ang;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.35 }));
    tip.position.set(Math.sin(ang) * 0.09, 0.74, 0.04);
    head.add(stem, tip);
  });

  // Magnificent Fanned Peacock Tail Train (Double-sided high-res eye-spot feather fan!)
  const fan = new THREE.Group();
  fan.position.set(0, 0.58, -0.26);
  const fanTex = getPeacockFanTexture();
  const fanMat = new THREE.MeshStandardMaterial({
    map: fanTex,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.42,
    metalness: 0.22,
  });
  const fanGeo = new THREE.PlaneGeometry(2.35, 1.48, 8, 4);
  // Subtle natural concave curve across fan feathers so it reads richly in 3D
  const fPos = fanGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < fPos.count; i++) {
    const fx = fPos.getX(i);
    const fy = fPos.getY(i);
    fPos.setZ(i, -(fx * fx) * 0.09 - (fy * fy) * 0.05);
  }
  fPos.needsUpdate = true;
  fanGeo.computeVertexNormals();
  fanGeo.computeBoundingSphere();

  const fanMesh = new THREE.Mesh(fanGeo, fanMat);
  fanMesh.position.set(0, 0.62, 0);
  fanMesh.castShadow = true;
  fan.add(fanMesh);
  g.add(fan);

  g.scale.setScalar(1.22);
  return { group: g, head, fan };
}

// ---------------------------------------------------------------------------
// 11. All 4 Bird Species: Pigeon, Crow, Sparrow, Parrot (Flying OR Grounded!)
// ---------------------------------------------------------------------------
export function buildRealisticBird(
  species: BirdSpecies = 'pigeon',
  flying: boolean = false
): THREE.Group {
  const g = new THREE.Group();
  g.name = `Bird_${species}`;

  const palettes = {
    pigeon: {
      body: 0x8a97a8,
      head: 0x627084,
      neck: 0x5c6990,
      belly: 0xaab4c2,
      wing: 0x94a3b8,
      wingBar: 0x262e3a,
      beak: 0x334155,
      leg: 0xd96b6b,
    },
    crow: {
      body: 0x181c24,
      head: 0x11151d,
      neck: 0x1e2538,
      belly: 0x1f242e,
      wing: 0x12161e,
      wingBar: 0x0a0d12,
      beak: 0x1e242c,
      leg: 0x262930,
    },
    sparrow: {
      body: 0x8b5a2b,
      head: 0x6b3e1d,
      neck: 0x2b1d12,
      belly: 0xede3d2,
      wing: 0x7c4c22,
      wingBar: 0x3b2410,
      beak: 0x3b2f28,
      leg: 0xc29268,
    },
    parrot: {
      body: 0xdc2626,
      head: 0xef4444,
      neck: 0xdc2626,
      belly: 0xe11d48,
      wing: 0xfacc15,
      wingBar: 0x1d4ed8,
      beak: 0x1e293b,
      leg: 0x64748b,
    },
  };

  const p = palettes[species];
  const bodyMat =
    species === 'sparrow'
      ? new THREE.MeshStandardMaterial({ color: 0xffffff, map: getSparrowBackTex(), roughness: 0.82 })
      : new THREE.MeshStandardMaterial({ color: p.body, roughness: species === 'crow' ? 0.36 : 0.62, metalness: species === 'crow' ? 0.22 : 0.04 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: p.belly, roughness: 0.72 });
  const headMat = new THREE.MeshStandardMaterial({ color: p.head, roughness: species === 'crow' ? 0.34 : 0.6 });
  const neckMat = new THREE.MeshStandardMaterial({ color: p.neck, roughness: 0.42, metalness: species === 'pigeon' ? 0.25 : 0.05 });
  const wingMat = new THREE.MeshStandardMaterial({ color: p.wing, roughness: 0.66 });
  const wingTipMat = new THREE.MeshStandardMaterial({ color: p.wingBar, roughness: 0.68 });
  const beakMat = new THREE.MeshStandardMaterial({ color: p.beak, roughness: 0.44 });
  const legMat = new THREE.MeshStandardMaterial({ color: p.leg, roughness: 0.78 });

  // Streamlined plump bird body
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), bodyMat);
  body.scale.set(0.82, 0.78, 1.52);
  body.castShadow = true;
  g.add(body);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.23, 9, 7), bellyMat);
  belly.scale.set(0.76, 0.68, 1.25);
  belly.position.set(0, -0.06, 0.06);
  g.add(belly);

  // Iridescent neck band (pigeon sheen / sparrow dark bib)
  const collar = new THREE.Mesh(new THREE.SphereGeometry(0.18, 9, 7), neckMat);
  collar.scale.set(0.88, 0.75, 0.85);
  collar.position.set(0, 0.14, 0.28);
  g.add(collar);

  // Head + Species Beak
  const head = new THREE.Group();
  head.position.set(0, 0.24, 0.38);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.165, 10, 8), headMat);
  skull.scale.set(0.92, 0.94, 1.08);
  head.add(skull);

  if (species === 'sparrow' || species === 'parrot') {
    [-0.1, 0.1].forEach((cx) => {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.082, 7, 6), _eyeWhiteMat);
      cheek.scale.set(0.55, 0.78, 1.15);
      cheek.position.set(cx, -0.015, 0.075);
      head.add(cheek);
    });
  }

  if (species === 'parrot') {
    // Bold curved macaw beak (ivory upper hook + dark lower jaw)
    const upperBeak = createCurvedHorn(
      [
        [0, 0.02, 0.12],
        [0, -0.01, 0.24],
        [0, -0.1, 0.27],
      ],
      0.062,
      0.012,
      new THREE.MeshStandardMaterial({ color: 0xf1ebd8, roughness: 0.4 })
    );
    const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.09, 6), beakMat);
    lowerBeak.rotation.x = Math.PI * 0.72;
    lowerBeak.position.set(0, -0.065, 0.18);
    head.add(upperBeak, lowerBeak);
  } else {
    const beakLen = species === 'crow' ? 0.25 : species === 'pigeon' ? 0.15 : 0.11;
    const beakR = species === 'crow' ? 0.056 : 0.04;
    const beak = new THREE.Mesh(new THREE.ConeGeometry(beakR, beakLen, 6), beakMat);
    beak.rotation.x = Math.PI / 2 + 0.08;
    beak.position.set(0, -0.02, 0.15 + beakLen * 0.45);
    head.add(beak);
  }

  addExpressiveEye(head, -0.118, 0.035, 0.095, 0.028);
  addExpressiveEye(head, 0.118, 0.035, 0.095, 0.028);
  g.add(head);

  // Tail Feathers (long scarlet + cobalt blue sweeping tail for Parrot!)
  const tailLen = species === 'parrot' ? 0.95 : 0.44;
  const tail = new THREE.Mesh(
    new THREE.ConeGeometry(species === 'parrot' ? 0.13 : 0.22, tailLen, 5),
    species === 'parrot' ? wingTipMat : wingTipMat
  );
  tail.scale.set(1.15, 0.18, 1.0);
  tail.rotation.x = -Math.PI / 2 - (species === 'parrot' ? 0.18 : 0.08);
  tail.position.set(0, species === 'parrot' ? -0.12 : 0.02, -0.34 - tailLen * 0.45);
  g.add(tail);

  if (species === 'parrot') {
    const tailRed = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.65, 5), bodyMat);
    tailRed.scale.set(1.0, 0.18, 1.0);
    tailRed.rotation.x = -Math.PI / 2 - 0.14;
    tailRed.position.set(0, -0.05, -0.58);
    g.add(tailRed);
  }

  // Articulated Wings (flapping out for flying birds; sleekly folded/angled for perched!)
  [-1, 1].forEach((side) => {
    const wp = new THREE.Group();
    wp.name = side < 0 ? 'wingL' : 'wingR';
    wp.position.set(side * 0.2, 0.09, 0.04);

    if (flying) {
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), wingMat);
      inner.scale.set(1.85, 0.12, 0.85);
      inner.position.set(side * 0.44, 0, -0.02);
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.72, 5), wingTipMat);
      outer.scale.set(1.0, 1.0, 0.16);
      outer.rotation.z = side * -Math.PI / 2;
      outer.position.set(side * 0.92, 0, -0.06);
      wp.add(inner, outer);
    } else {
      const folded = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 7), wingMat);
      folded.scale.set(0.32, 0.72, 1.68);
      folded.position.set(side * 0.04, -0.04, -0.08);
      const bar = new THREE.Mesh(new THREE.SphereGeometry(0.16, 7, 6), wingTipMat);
      bar.scale.set(0.28, 0.56, 1.25);
      bar.position.set(side * 0.06, -0.08, -0.22);
      wp.add(folded, bar);
    }
    g.add(wp);
  });

  // Slender bird legs (tucked neatly while flying, standing cleanly when perched!)
  if (!flying) {
    [-0.08, 0.08].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.24, 5), legMat);
      leg.position.set(lx, -0.22, -0.02);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.036, 5, 4), legMat);
      foot.scale.set(1.2, 0.4, 1.8);
      foot.position.set(lx, -0.34, 0.04);
      g.add(leg, foot);
    });
  }

  return g;
}

// ---------------------------------------------------------------------------
// 12. Passenger Steamer Ship (Navy/Red/White Hull, Lifebuoys, Striped Funnel + Wake!)
// ---------------------------------------------------------------------------
export interface ShipHandle {
  group: THREE.Group;
  smokePuffs: THREE.Mesh[];
  wakeRing: THREE.Mesh;
}

export function buildRealisticShip(scale = 1.0): ShipHandle {
  const g = new THREE.Group();
  g.name = 'PassengerShip';

  const navyMat = new THREE.MeshStandardMaterial({ color: 0x16325c, roughness: 0.42, metalness: 0.16 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.44, metalness: 0.08 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf6f7f9, roughness: 0.52, metalness: 0.06 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xdbe3ec, roughness: 0.72 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.14, metalness: 0.55 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.5 });

  // Lower Navy Hull (+Z bow forward!)
  const hullMid = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.92, 5.2), navyMat);
  hullMid.position.set(0, 0.36, -0.45);
  hullMid.castShadow = true;
  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.62, 2.75, 4), navyMat);
  bow.rotation.set(Math.PI / 2, Math.PI / 4, 0);
  bow.scale.set(1.02, 1.0, 0.58);
  bow.position.set(0, 0.42, 3.15);
  bow.castShadow = true;
  g.add(hullMid, bow);

  // Bold Red Hull Side Band
  const redMid = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.44, 5.26), redMat);
  redMid.position.set(0, 0.76, -0.45);
  const redBow = new THREE.Mesh(new THREE.ConeGeometry(1.66, 2.78, 4), redMat);
  redBow.rotation.set(Math.PI / 2, Math.PI / 4, 0);
  redBow.scale.set(1.02, 1.0, 0.25);
  redBow.position.set(0, 0.78, 3.18);
  g.add(redMid, redBow);

  // Crisp White Upper Deck Trim
  const deck = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.22, 5.4), whiteMat);
  deck.position.set(0, 1.08, -0.45);
  deck.receiveShadow = true;
  const deckSurface = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.08, 5.15), deckMat);
  deckSurface.position.set(0, 1.2, -0.45);
  g.add(deck, deckSurface);

  // Deck Railings along both sides
  [-1.16, 1.16].forEach((rx) => {
    const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 5.05, 5), whiteMat);
    topRail.rotation.x = Math.PI / 2;
    topRail.position.set(rx, 1.56, -0.45);
    g.add(topRail);
    for (let pz = -2.8; pz <= 1.9; pz += 0.94) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 5), whiteMat);
      post.position.set(rx, 1.38, pz);
      g.add(post);
    }
  });

  // 3 Orange-and-White Lifebuoys along each hull side!
  [-1.25, 1.25].forEach((sx) => {
    [-1.9, -0.3, 1.3].forEach((sz) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.075, 7, 14), redMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(sx, 0.88, sz);
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.076, 6, 8, Math.PI * 0.45), whiteMat);
      stripe.rotation.y = Math.PI / 2;
      stripe.position.set(sx, 0.88, sz);
      g.add(ring, stripe);
    });
    // Bow anchor hawse dot
    const anchor = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.036, 5, 10), darkMetal);
    anchor.rotation.y = Math.PI / 2;
    anchor.position.set(sx * 0.62, 0.62, 2.75);
    g.add(anchor);
  });

  // Lower Passenger Cabin + Windows
  const cabin1 = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.82, 3.65), whiteMat);
  cabin1.position.set(0, 1.62, -0.65);
  cabin1.castShadow = true;
  g.add(cabin1);
  for (let wz = -2.1; wz <= 0.7; wz += 0.68) {
    [-0.95, 0.95].forEach((wx) => {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.42), glassMat);
      win.position.set(wx, 1.68, wz);
      g.add(win);
    });
  }

  // Upper Bridge / Wheelhouse with Panoramic Windows
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.74, 1.92), whiteMat);
  bridge.position.set(0, 2.38, 0.1);
  bridge.castShadow = true;
  const bridgeGlass = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.34, 1.45), glassMat);
  bridgeGlass.position.set(0, 2.48, 0.28);
  const bridgeRoof = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.14, 2.15), whiteMat);
  bridgeRoof.position.set(0, 2.8, 0.08);
  g.add(bridge, bridgeGlass, bridgeRoof);

  // Iconic Red-and-White Striped Smokestack Funnel
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.15, 12), redMat);
  funnel.position.set(0, 2.85, -1.35);
  funnel.rotation.x = -0.14;
  funnel.castShadow = true;
  const fStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.365, 0.24, 12), whiteMat);
  fStripe.position.set(0, 2.98, -1.37);
  fStripe.rotation.x = -0.14;
  const fCap = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.16, 12), darkMetal);
  fCap.position.set(0, 3.38, -1.42);
  fCap.rotation.x = -0.14;
  g.add(funnel, fStripe, fCap);

  // Front Mast + Radar Crossbar
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 1.25, 6), whiteMat);
  mast.position.set(0, 3.42, 0.55);
  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.06), darkMetal);
  crossbar.position.set(0, 3.72, 0.55);
  g.add(mast, crossbar);

  // Animated White Steam / Smoke Puffs rising from the funnel
  const smokeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.78 });
  const smokePuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.24 + i * 0.08, 8, 7), smokeMat.clone());
    puff.position.set(0, 3.6 + i * 0.35, -1.55 - i * 0.42);
    g.add(puff);
    smokePuffs.push(puff);
  }

  // Sparkling White Bow Water Wake Ring around waterline
  const wakeGeo = new THREE.RingGeometry(2.1, 2.85, 22);
  wakeGeo.rotateX(-Math.PI / 2);
  const wakeRing = new THREE.Mesh(
    wakeGeo,
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
  );
  wakeRing.scale.set(0.75, 1, 1.48);
  wakeRing.position.set(0, 0.04, 0.45);
  g.add(wakeRing);

  g.scale.setScalar(scale);
  return { group: g, smokePuffs, wakeRing };
}

export function updateRealisticShip(ship: ShipHandle, time: number) {
  for (let i = 0; i < ship.smokePuffs.length; i++) {
    const puff = ship.smokePuffs[i];
    const p = (time * 0.65 + i * 0.25) % 1;
    puff.position.set(Math.sin(time * 1.4 + i) * 0.14, 3.55 + p * 1.65, -1.48 - p * 1.75);
    const sc = 0.55 + p * 1.25;
    puff.scale.setScalar(sc);
    (puff.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.72;
  }
  const wp = 1 + Math.sin(time * 2.8) * 0.06;
  ship.wakeRing.scale.set(0.75 * wp, 1, 1.48 * wp);
  ship.group.rotation.z = Math.sin(time * 1.7) * 0.032;
  ship.group.rotation.x = Math.cos(time * 1.3) * 0.018;
}
