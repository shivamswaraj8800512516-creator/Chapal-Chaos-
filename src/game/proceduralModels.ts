/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

// Cached shared materials & procedural PBR texture sets
let _texturesInitialized = false;
let _maxAnisotropy = 4;

let _paverPBR: PBRTextureSet;
let _asphaltPBR: PBRTextureSet;
let _mudPBR: PBRTextureSet;
let _rainyWetGrassPBR: PBRTextureSet;
let _sarsonPBR: PBRTextureSet;
let _grassPBR: PBRTextureSet;
let _dirtPBR: PBRTextureSet;
let _plasterPBR: PBRTextureSet;
let _clayWallPBR: PBRTextureSet;
let _thatchPBR: PBRTextureSet;
let _barkPBR: PBRTextureSet;
let _melaPlazaPBR: PBRTextureSet;
let _signTexture: THREE.CanvasTexture;

export function setTextureAnisotropy(aniso: number) {
  const clamped = Math.max(1, Math.min(16, Math.floor(aniso || 1)));
  if (clamped === _maxAnisotropy && _texturesInitialized) return;
  _maxAnisotropy = clamped;
  const sets = [
    _paverPBR, _asphaltPBR, _mudPBR, _rainyWetGrassPBR, _sarsonPBR, _grassPBR,
    _dirtPBR, _plasterPBR, _clayWallPBR, _thatchPBR, _barkPBR, _melaPlazaPBR,
  ];
  sets.forEach((s) => {
    if (!s) return;
    s.map.anisotropy = _maxAnisotropy;
    s.normalMap.anisotropy = _maxAnisotropy;
    s.roughnessMap.anisotropy = _maxAnisotropy;
  });
  if (_signTexture) _signTexture.anisotropy = _maxAnisotropy;
}

// Deterministic hash for seamless tileable noise
function hash2(x: number, y: number, period: number, seed: number): number {
  const wx = ((x % period) + period) % period;
  const wy = ((y % period) + period) % period;
  let n = Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileableNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2(x0, y0, period, seed);
  const n10 = hash2(x0 + 1, y0, period, seed);
  const n01 = hash2(x0, y0 + 1, period, seed);
  const n11 = hash2(x0 + 1, y0 + 1, period, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbmTile(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += tileableNoise(u, v, p, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function configureTex(tex: THREE.CanvasTexture, repeatX: number, repeatY: number, isColor: boolean): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = _maxAnisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createNormalFromHeight(height: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const at = (x: number, y: number) => height[(((y % size) + size) % size) * size + (((x % size) + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = at(x - 1, y - 1);
      const t = at(x, y - 1);
      const tr = at(x + 1, y - 1);
      const l = at(x - 1, y);
      const r = at(x + 1, y);
      const bl = at(x - 1, y + 1);
      const b = at(x, y + 1);
      const br = at(x + 1, y + 1);
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function buildPBRSet(
  size: number,
  repeatX: number,
  repeatY: number,
  normalStrength: number,
  pixelFn: (x: number, y: number, u: number, v: number) => [number, number, number, number, number] // r, g, b, height(0..1), roughness(0..1)
): PBRTextureSet {
  const cMap = document.createElement('canvas');
  cMap.width = size;
  cMap.height = size;
  const ctxMap = cMap.getContext('2d')!;
  const imgMap = ctxMap.createImageData(size, size);

  const cRough = document.createElement('canvas');
  cRough.width = size;
  cRough.height = size;
  const ctxRough = cRough.getContext('2d')!;
  const imgRough = ctxRough.createImageData(size, size);

  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const [r, g, b, h, rough] = pixelFn(x, y, u, v);
      const i = y * size + x;
      const idx = i * 4;
      imgMap.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      imgMap.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      imgMap.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      imgMap.data[idx + 3] = 255;
      height[i] = clamp01(h);
      const rv = Math.max(0, Math.min(255, Math.round(clamp01(rough) * 255)));
      imgRough.data[idx] = rv;
      imgRough.data[idx + 1] = rv;
      imgRough.data[idx + 2] = rv;
      imgRough.data[idx + 3] = 255;
    }
  }
  ctxMap.putImageData(imgMap, 0, 0);
  ctxRough.putImageData(imgRough, 0, 0);
  const cNorm = createNormalFromHeight(height, size, normalStrength);

  return {
    map: configureTex(new THREE.CanvasTexture(cMap), repeatX, repeatY, true),
    normalMap: configureTex(new THREE.CanvasTexture(cNorm), repeatX, repeatY, false),
    roughnessMap: configureTex(new THREE.CanvasTexture(cRough), repeatX, repeatY, false),
  };
}

export function initProceduralTextures() {
  if (_texturesInitialized) return;
  _texturesInitialized = true;

  // 1. Interlocking City Stone Pavers (256px crisp tiled, high repeat)
  _paverPBR = buildPBRSet(256, 20, 20, 3.2, (_x, _y, u, v) => {
    const rows = 8;
    const cols = 4;
    const row = Math.floor(v * rows);
    const shift = (row % 2) * 0.5;
    const cu = (u * cols + shift) % 1;
    const cv = (v * rows) % 1;
    const edgeU = Math.min(cu, 1 - cu);
    const edgeV = Math.min(cv, 1 - cv);
    const grout = edgeU < 0.045 || edgeV < 0.065;
    const bevel = Math.min(1, Math.min(edgeU / 0.09, edgeV / 0.12));
    const tileSeed = hash2(Math.floor(u * cols + shift), row, 16, 11);
    const grain = fbmTile(u, v, 16, 3, 21);
    const stain = fbmTile(u, v, 4, 3, 47);

    if (grout) {
      const m = 66 + grain * 24 - stain * 14;
      return [m + 2, m + 1, m - 2, 0.12 + grain * 0.08, 0.96];
    }
    const base = 114 + tileSeed * 34 + (grain - 0.5) * 28 - stain * 22;
    const warm = (tileSeed - 0.5) * 14;
    return [
      base + warm + 4,
      base + warm * 0.3,
      base - warm * 0.6 + 6,
      0.55 + bevel * 0.35 + (grain - 0.5) * 0.12,
      lerp(0.68, 0.88, 1 - stain * 0.45 + grain * 0.15),
    ];
  });

  // 2. Weathered Asphalt Road with Mineral Aggregate
  _asphaltPBR = buildPBRSet(256, 4, 18, 2.4, (_x, _y, u, v) => {
    const agg = tileableNoise(u, v, 64, 91);
    const patch = fbmTile(u, v, 6, 3, 105);
    const micro = tileableNoise(u, v, 32, 77);
    // Subtle worn darker tire tracks
    const tireL = Math.exp(-Math.pow((u - 0.28) / 0.13, 2));
    const tireR = Math.exp(-Math.pow((u - 0.72) / 0.13, 2));
    const track = Math.min(1, tireL + tireR);
    const base = 46 + (agg - 0.5) * 26 + (patch - 0.5) * 18 - track * 9;
    return [
      base + micro * 8,
      base + micro * 8 + 1,
      base + micro * 9 + 4,
      0.35 + agg * 0.45 + patch * 0.2,
      clamp01(0.82 - track * 0.22 + (agg - 0.5) * 0.18),
    ];
  });

  // 3. Monsoon Rainy Wet Mud & Glossy Puddles
  _mudPBR = buildPBRSet(256, 16, 16, 3.6, (_x, _y, u, v) => {
    const macro = fbmTile(u, v, 4, 4, 131);
    const detail = fbmTile(u, v, 16, 3, 149);
    const grit = tileableNoise(u, v, 64, 163);
    const puddle = clamp01((0.44 - macro) * 5.2);
    // Rich dark wet clay earth vs reflective rain water pools
    const earthR = 76 + detail * 32 + grit * 14;
    const earthG = 58 + detail * 24 + grit * 10;
    const earthB = 46 + detail * 18 + grit * 8;
    const watR = 54 + detail * 18;
    const watG = 66 + detail * 20;
    const watB = 78 + detail * 22;
    return [
      lerp(earthR, watR, puddle),
      lerp(earthG, watG, puddle),
      lerp(earthB, watB, puddle),
      lerp(0.35 + detail * 0.55 + grit * 0.1, 0.08, puddle),
      lerp(0.76 - detail * 0.18, 0.06, puddle),
    ];
  });

  // 3b. Rain-Soaked Lush Monsoon Grass with Shallow Flowing Sheet Channels
  _rainyWetGrassPBR = buildPBRSet(256, 28, 28, 3.2, (_x, _y, u, v) => {
    const flowBand = fbmTile(u * 1.4, v * 0.7, 5, 4, 173);
    const clump = fbmTile(u, v, 16, 3, 191);
    const blade = tileableNoise(u, v, 64, 211);
    const wetStreak = clamp01((0.46 - flowBand) * 3.8);
    // Rich vibrant wet emerald grass visible underneath + glossy rain channels
    const grassR = 32 + clump * 24 + blade * 16;
    const grassG = 86 + clump * 42 + blade * 26;
    const grassB = 34 + clump * 16 + blade * 10;
    const streamR = 46 + blade * 14;
    const streamG = 88 + blade * 16;
    const streamB = 72 + blade * 18;
    return [
      lerp(grassR, streamR, wetStreak * 0.58),
      lerp(grassG, streamG, wetStreak * 0.58),
      lerp(grassB, streamB, wetStreak * 0.58),
      lerp(0.32 + clump * 0.44 + blade * 0.24, 0.14, wetStreak),
      lerp(0.62 + blade * 0.16, 0.22, wetStreak),
    ];
  });

  // 4. Natural Indian Grass & Meadow Field (Replaces flat neon cartoon green)
  _grassPBR = buildPBRSet(256, 28, 28, 2.8, (_x, _y, u, v) => {
    const patch = fbmTile(u, v, 5, 4, 211);
    const clump = fbmTile(u, v, 16, 3, 229);
    const blade = tileableNoise(u, v, 64, 241);
    const drySoil = clamp01((patch - 0.66) * 3.5);
    const r = lerp(56 + clump * 34 + blade * 18, 128 + blade * 24, drySoil);
    const g = lerp(94 + clump * 44 + blade * 24, 108 + blade * 22, drySoil);
    const b = lerp(38 + clump * 18 + blade * 10, 62 + blade * 14, drySoil);
    return [r, g, b, 0.25 + clump * 0.45 + blade * 0.3, clamp01(0.84 + blade * 0.12 - drySoil * 0.06)];
  });

  // 5. Packed Ochre Village Dirt Road with Pebbles & Wagon Ruts
  _dirtPBR = buildPBRSet(256, 10, 22, 3.0, (_x, _y, u, v) => {
    const n1 = fbmTile(u, v, 6, 4, 307);
    const n2 = fbmTile(u, v, 24, 2, 319);
    const peb = tileableNoise(u, v, 64, 331);
    const rutL = Math.exp(-Math.pow((u - 0.26) / 0.09, 2));
    const rutR = Math.exp(-Math.pow((u - 0.74) / 0.09, 2));
    const rut = Math.min(1, rutL + rutR);
    const isPeb = peb > 0.92 ? 1 : 0;
    const baseR = 148 + (n1 - 0.5) * 42 + (n2 - 0.5) * 26 - rut * 26 + isPeb * 28;
    const baseG = 112 + (n1 - 0.5) * 34 + (n2 - 0.5) * 20 - rut * 20 + isPeb * 26;
    const baseB = 72 + (n1 - 0.5) * 24 + (n2 - 0.5) * 14 - rut * 14 + isPeb * 22;
    return [
      baseR, baseG, baseB,
      0.45 + n2 * 0.3 + isPeb * 0.22 - rut * 0.28,
      clamp01(0.92 - rut * 0.12 - isPeb * 0.1),
    ];
  });

  // 6. Lush Sarson (Mustard Crop) Field
  _sarsonPBR = buildPBRSet(256, 8, 8, 3.8, (_x, _y, u, v) => {
    const rowWave = Math.sin(u * Math.PI * 2 * 10 + fbmTile(u, v, 6, 2, 401) * 1.4) * 0.5 + 0.5;
    const cluster = fbmTile(u, v, 16, 3, 419);
    const speck = tileableNoise(u, v, 64, 433);
    const bloom = clamp01((cluster * 0.7 + rowWave * 0.45 - 0.36) * 2.8);
    const r = lerp(42 + speck * 22, 214 + speck * 32, bloom);
    const g = lerp(74 + speck * 28, 178 + speck * 34, bloom);
    const b = lerp(28 + speck * 12, 24 + speck * 18, bloom);
    return [r, g, b, 0.2 + rowWave * 0.35 + bloom * 0.4 + speck * 0.08, clamp01(0.86 - bloom * 0.1)];
  });

  // 7. Architectural Stucco / Plaster Wall (tinted per Mohalla house)
  _plasterPBR = buildPBRSet(256, 2, 2, 2.2, (_x, _y, u, v) => {
    const stucco = fbmTile(u, v, 10, 4, 503);
    const micro = tileableNoise(u, v, 64, 521);
    const grime = Math.pow(clamp01(v * 1.15), 2.4) * 0.22; // Darker near ground
    const streak = fbmTile(u * 2.5, v * 0.5, 8, 3, 541) * grime;
    const lum = 228 + (stucco - 0.5) * 28 + (micro - 0.5) * 14 - streak * 80 - grime * 34;
    return [lum, lum - 2, lum - 5, 0.42 + stucco * 0.38 + micro * 0.2, clamp01(0.84 + micro * 0.12 - streak * 0.08)];
  });

  // 8. Village Clay Mud-Plaster Wall
  _clayWallPBR = buildPBRSet(256, 2, 1.5, 3.0, (_x, _y, u, v) => {
    const smear = fbmTile(u, v, 8, 4, 601);
    const strawFleck = tileableNoise(u, v, 48, 617) > 0.9 ? 1 : 0;
    const bottomDark = Math.pow(v, 3) * 0.28;
    const r = 166 + (smear - 0.5) * 42 + strawFleck * 34 - bottomDark * 60;
    const g = 112 + (smear - 0.5) * 30 + strawFleck * 28 - bottomDark * 48;
    const b = 68 + (smear - 0.5) * 20 + strawFleck * 12 - bottomDark * 32;
    return [r, g, b, 0.35 + smear * 0.5 + strawFleck * 0.12, 0.94];
  });

  // 9. Layered Woven Thatch Straw Roof
  _thatchPBR = buildPBRSet(256, 3, 2, 4.0, (_x, _y, u, v) => {
    const strand = tileableNoise(u * 6, v * 0.6, 16, 701);
    const coarse = fbmTile(u, v, 8, 3, 719);
    const tier = Math.sin(v * Math.PI * 2 * 6) * 0.5 + 0.5;
    const shade = 0.72 + tier * 0.28;
    const r = (182 + strand * 48 + (coarse - 0.5) * 32) * shade;
    const g = (142 + strand * 38 + (coarse - 0.5) * 24) * shade;
    const b = (76 + strand * 22 + (coarse - 0.5) * 14) * shade;
    return [r, g, b, 0.2 + strand * 0.55 + tier * 0.25, 0.96];
  });

  // 10. Gnarled Tree Bark
  _barkPBR = buildPBRSet(256, 2, 2.5, 4.2, (_x, _y, u, v) => {
    const ridge = fbmTile(u * 3, v * 0.4, 8, 4, 809);
    const crack = Math.pow(clamp01(Math.abs(Math.sin(u * Math.PI * 2 * 10 + ridge * 3.0))), 0.6);
    const moss = clamp01((fbmTile(u, v, 6, 3, 827) - 0.64) * 3.2);
    const r = lerp(68 + crack * 44, 72, moss);
    const g = lerp(52 + crack * 34, 92, moss);
    const b = lerp(40 + crack * 26, 48, moss);
    return [r, g, b, 0.15 + crack * 0.85, 0.94];
  });

  // 11. Festive Indian Mela Sandstone / Terracotta Courtyard Tile
  _melaPlazaPBR = buildPBRSet(256, 18, 18, 3.0, (_x, _y, u, v) => {
    const tiles = 6;
    const cu = (u * tiles) % 1;
    const cv = (v * tiles) % 1;
    const tx = Math.floor(u * tiles);
    const ty = Math.floor(v * tiles);
    const checker = (tx + ty) % 2 === 0;
    const seam = cu < 0.04 || cu > 0.96 || cv < 0.04 || cv > 0.96;
    const n = fbmTile(u, v, 12, 3, 907);
    if (seam) {
      return [56 + n * 14, 48 + n * 12, 42 + n * 10, 0.15, 0.94];
    }
    const r = (checker ? 148 : 118) + (n - 0.5) * 26;
    const g = (checker ? 114 : 92) + (n - 0.5) * 20;
    const b = (checker ? 84 : 74) + (n - 0.5) * 16;
    return [r, g, b, 0.65 + n * 0.3, clamp01(0.76 + (n - 0.5) * 0.18)];
  });

  // 12. Crisp Vintage Hand-Painted Shop Sign
  const c6 = document.createElement('canvas');
  c6.width = 512;
  c6.height = 128;
  const ctx6 = c6.getContext('2d')!;
  const grad = ctx6.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#991b1b');
  grad.addColorStop(1, '#7f1d1d');
  ctx6.fillStyle = grad;
  ctx6.fillRect(0, 0, 512, 128);
  ctx6.strokeStyle = '#fbbf24';
  ctx6.lineWidth = 8;
  ctx6.strokeRect(4, 4, 504, 120);
  ctx6.strokeStyle = '#fef3c7';
  ctx6.lineWidth = 2;
  ctx6.strokeRect(12, 12, 488, 104);
  ctx6.fillStyle = '#fef9c3';
  ctx6.font = 'bold 34px sans-serif';
  ctx6.textAlign = 'center';
  ctx6.textBaseline = 'middle';
  ctx6.fillText('SHARMA JI CHAI & SWEETS', 256, 64);
  _signTexture = new THREE.CanvasTexture(c6);
  _signTexture.colorSpace = THREE.SRGBColorSpace;
  _signTexture.anisotropy = _maxAnisotropy;
}

export function getPaverPBR(): PBRTextureSet { initProceduralTextures(); return _paverPBR; }
export function getAsphaltPBR(): PBRTextureSet { initProceduralTextures(); return _asphaltPBR; }
export function getMudPBR(): PBRTextureSet { initProceduralTextures(); return _mudPBR; }
export function getRainyWetGrassPBR(): PBRTextureSet { initProceduralTextures(); return _rainyWetGrassPBR; }
export function getSarsonPBR(): PBRTextureSet { initProceduralTextures(); return _sarsonPBR; }
export function getGrassPBR(): PBRTextureSet { initProceduralTextures(); return _grassPBR; }
export function getDirtPBR(): PBRTextureSet { initProceduralTextures(); return _dirtPBR; }
export function getPlasterPBR(): PBRTextureSet { initProceduralTextures(); return _plasterPBR; }
export function getClayWallPBR(): PBRTextureSet { initProceduralTextures(); return _clayWallPBR; }
export function getThatchPBR(): PBRTextureSet { initProceduralTextures(); return _thatchPBR; }
export function getBarkPBR(): PBRTextureSet { initProceduralTextures(); return _barkPBR; }
export function getMelaPlazaPBR(): PBRTextureSet { initProceduralTextures(); return _melaPlazaPBR; }

// Legacy single-map getters kept for backwards compatibility
export function getPaverTexture() { initProceduralTextures(); return _paverPBR.map; }
export function getMudTexture() { initProceduralTextures(); return _mudPBR.map; }
export function getSarsonTexture() { initProceduralTextures(); return _sarsonPBR.map; }
export function getCartoonGrassTexture() { initProceduralTextures(); return _grassPBR.map; }
export function getCartoonDirtTexture() { initProceduralTextures(); return _dirtPBR.map; }
export function getSignTexture() { initProceduralTextures(); return _signTexture; }

// -------------------------------------------------------------
// 1. Procedural Player: The Turbo Flying Hawai Chappal Glider
// -------------------------------------------------------------
export function createPlayerGlider(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'PlayerGlider';

  // Helper: contoured Hawai Chappal footprint shape
  const makeSoleShape = (w: number, l: number) => {
    const s = new THREE.Shape();
    const hw = w * 0.5;
    const hl = l * 0.5;
    s.moveTo(-hw * 0.72, -hl);
    s.quadraticCurveTo(0, -hl * 1.12, hw * 0.72, -hl);
    s.bezierCurveTo(hw * 1.08, -hl * 0.4, hw * 1.04, hl * 0.35, hw * 0.78, hl * 0.92);
    s.quadraticCurveTo(0, hl * 1.08, -hw * 0.78, hl * 0.92);
    s.bezierCurveTo(-hw * 1.02, hl * 0.35, -hw * 1.06, -hl * 0.4, -hw * 0.72, -hl);
    return s;
  };

  // Part 1: White Beveled Rubber Sole
  const soleGeo = new THREE.ExtrudeGeometry(makeSoleShape(1.28, 2.38), {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 3,
    curveSegments: 16,
  });
  soleGeo.rotateX(Math.PI / 2);
  const soleMat = new THREE.MeshStandardMaterial({
    color: 0xe5e7eb,
    roughness: 0.82,
    metalness: 0.04,
  });
  const sole = new THREE.Mesh(soleGeo, soleMat);
  sole.position.y = 0.14;
  sole.castShadow = true;
  sole.receiveShadow = true;
  group.add(sole);

  // Part 2: Classic Hawai Blue Textured Insole Pad
  const padGeo = new THREE.ExtrudeGeometry(makeSoleShape(1.14, 2.22), {
    depth: 0.035,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.018,
    bevelSegments: 2,
    curveSegments: 16,
  });
  padGeo.rotateX(Math.PI / 2);
  const padMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d4ed8,
    roughness: 0.52,
    metalness: 0.08,
    clearcoat: 0.25,
    clearcoatRoughness: 0.45,
  });
  const pad = new THREE.Mesh(padGeo, padMat);
  pad.position.y = 0.21;
  pad.receiveShadow = true;
  group.add(pad);

  // Part 3: Curved Rubber V-Straps & Toe Post
  const strapMat = new THREE.MeshPhysicalMaterial({
    color: 0x2563eb,
    roughness: 0.42,
    metalness: 0.1,
    clearcoat: 0.3,
    clearcoatRoughness: 0.4,
  });
  const toePeg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.34, 12), strapMat);
  toePeg.position.set(0, 0.34, -0.58);
  toePeg.castShadow = true;
  group.add(toePeg);

  const strapCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.46, -0.58),
    new THREE.Vector3(-0.28, 0.48, -0.2),
    new THREE.Vector3(-0.46, 0.34, 0.2),
    new THREE.Vector3(-0.5, 0.18, 0.36),
  ]);
  const strapCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.46, -0.58),
    new THREE.Vector3(0.28, 0.48, -0.2),
    new THREE.Vector3(0.46, 0.34, 0.2),
    new THREE.Vector3(0.5, 0.18, 0.36),
  ]);
  [strapCurveL, strapCurveR].forEach((curve) => {
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.055, 8, false), strapMat);
    mesh.castShadow = true;
    group.add(mesh);
  });

  // Part 4: Twin Brushed Metallic Turbo Rocket Boosters
  const thrusterMat = new THREE.MeshPhysicalMaterial({
    color: 0xd97706,
    roughness: 0.22,
    metalness: 0.92,
    clearcoat: 0.75,
    clearcoatRoughness: 0.18,
  });
  const trimSteelMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.24,
    metalness: 0.94,
  });
  const outerFlameMat = new THREE.MeshBasicMaterial({
    color: 0xff5a1f,
    transparent: true,
    opacity: 0.85,
  });
  const coreFlameMat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.95,
  });

  [-0.46, 0.46].forEach((tx) => {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.19, 0.78, 16), thrusterMat);
    body.rotation.x = Math.PI / 2;
    body.position.set(tx, 0.24, 1.18);
    body.castShadow = true;
    group.add(body);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.024, 8, 16), trimSteelMat);
    ring.position.set(tx, 0.24, 1.0);
    group.add(ring);

    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.155, 0.16, 16), trimSteelMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(tx, 0.24, 1.62);
    group.add(nozzle);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.56, 12), outerFlameMat);
    flame.rotation.x = Math.PI / 2;
    flame.position.set(tx, 0.24, 1.94);
    group.add(flame);

    const core = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.34, 10), coreFlameMat);
    core.rotation.x = Math.PI / 2;
    core.position.set(tx, 0.24, 1.84);
    group.add(core);
  });

  // Part 5: Pilot Figure (Desi Hero Rider)
  const kidGroup = new THREE.Group();
  kidGroup.position.set(0, 0.26, 0.16);

  const jacketMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.72, metalness: 0.05 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.34, 6, 12), jacketMat);
  torso.position.y = 0.44;
  torso.rotation.x = 0.18;
  torso.castShadow = true;
  kidGroup.add(torso);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc98c5b, roughness: 0.58 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 16), skinMat);
  head.position.set(0, 0.88, -0.05);
  head.castShadow = true;
  kidGroup.add(head);

  const hairMat = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.82 });
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hairCap.position.set(0, 0.91, -0.03);
  kidGroup.add(hairCap);

  // Pilot aviator goggles rim
  const gogglesMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.88,
    clearcoat: 1.0,
  });
  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.08), gogglesMat);
  goggles.position.set(0, 0.9, -0.23);
  kidGroup.add(goggles);

  const scarfMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.86 });
  const scarfNeck = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.045, 8, 16), scarfMat);
  scarfNeck.rotation.x = Math.PI / 2;
  scarfNeck.position.set(0, 0.69, -0.02);
  kidGroup.add(scarfNeck);

  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.78), scarfMat);
  scarfTail.position.set(0.06, 0.68, 0.36);
  scarfTail.rotation.set(0.14, -0.08, 0.08);
  scarfTail.castShadow = true;
  kidGroup.add(scarfTail);

  group.add(kidGroup);
  return group;
}

// -------------------------------------------------------------
// 2. Procedural Indian Auto Rickshaw (Clearcoat Yellow & Green)
// -------------------------------------------------------------
export function createAutoRickshaw(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'AutoRickshaw';
  const auto = new THREE.Group();
  auto.rotation.y = Math.PI;
  root.add(auto);

  const greenMat = new THREE.MeshPhysicalMaterial({
    color: 0x166534,
    roughness: 0.28,
    metalness: 0.35,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.62, 2.86), greenMat);
  chassis.position.y = 0.66;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  auto.add(chassis);

  const yellowMat = new THREE.MeshPhysicalMaterial({
    color: 0xeab308,
    roughness: 0.32,
    metalness: 0.2,
    clearcoat: 0.85,
    clearcoatRoughness: 0.16,
  });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.74, 2.24), yellowMat);
  roof.position.set(0, 1.5, 0.22);
  roof.castShadow = true;
  roof.receiveShadow = true;
  auto.add(roof);

  const canopyTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.84, 0.84, 2.24, 12, 1, false, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.88 })
  );
  canopyTop.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  canopyTop.scale.set(1, 1, 0.24);
  canopyTop.position.set(0, 1.86, 0.22);
  auto.add(canopyTop);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.52, 0.92), yellowMat);
  hood.position.set(0, 1.05, -1.12);
  hood.rotation.x = 0.38;
  hood.castShadow = true;
  auto.add(hood);

  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.96, roughness: 0.16 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    roughness: 0.06,
    metalness: 0.85,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.82,
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.62), glassMat);
  glass.position.set(0, 1.37, -0.82);
  glass.rotation.x = -0.3;
  auto.add(glass);

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.88, roughness: 0.28 });
  const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 16);
  const rimGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.24, 12);

  [
    [0, 0.33, -1.12],
    [-0.86, 0.33, 0.86],
    [0.86, 0.33, 0.86],
  ].forEach(([wx, wy, wz]) => {
    const tire = new THREE.Mesh(wheelGeo, tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(wx, wy, wz);
    tire.castShadow = true;
    auto.add(tire);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(wx, wy, wz);
    auto.add(rim);
  });

  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 1.4,
    roughness: 0.15,
  });
  const headlight = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.12, 14), lightMat);
  headlight.rotation.x = Math.PI / 2;
  headlight.position.set(0, 0.96, -1.56);
  auto.add(headlight);

  const headRing = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.02, 8, 16), chromeMat);
  headRing.position.set(0, 0.96, -1.6);
  auto.add(headRing);

  const tailMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.1 });
  [-0.56, 0.56].forEach((tx) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.06), tailMat);
    tl.position.set(tx, 0.72, 1.45);
    auto.add(tl);
  });

  const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 0.1), chromeMat);
  bumper.position.set(0, 0.44, 1.46);
  bumper.castShadow = true;
  auto.add(bumper);

  return root;
}

// -------------------------------------------------------------
// 3. Procedural Aunty with Belan (Rolling Pin)
// -------------------------------------------------------------
export function createAunty(sareeColor: number = 0xbe185d): THREE.Group {
  const aunty = new THREE.Group();
  aunty.name = 'AuntyNPC';

  const sareeMat = new THREE.MeshStandardMaterial({ color: sareeColor, roughness: 0.8 });
  const skirtGeo = new THREE.CylinderGeometry(0.35, 0.55, 1.1, 12);
  const skirt = new THREE.Mesh(skirtGeo, sareeMat);
  skirt.position.y = 0.55;
  skirt.castShadow = true;
  aunty.add(skirt);

  const torsoGeo = new THREE.BoxGeometry(0.5, 0.55, 0.35);
  const torsoMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.7 });
  const torso = new THREE.Mesh(torsoGeo, torsoMat);
  torso.position.y = 1.35;
  aunty.add(torso);

  const headGeo = new THREE.SphereGeometry(0.22, 12, 12);
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.6 });
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 1.8;
  aunty.add(head);

  const bunGeo = new THREE.SphereGeometry(0.14, 10, 10);
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
  const bun = new THREE.Mesh(bunGeo, hairMat);
  bun.position.set(0, 1.9, -0.18);
  aunty.add(bun);

  const armGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.45, 8);
  const arm = new THREE.Mesh(armGeo, skinMat);
  arm.position.set(0.38, 1.3, 0.15);
  arm.rotation.x = -Math.PI / 4;
  aunty.add(arm);

  const belanMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
  const belanGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.65, 8);
  const belan = new THREE.Mesh(belanGeo, belanMat);
  belan.name = 'belanWeapon';
  belan.position.set(0.42, 1.45, 0.4);
  belan.rotation.x = Math.PI / 3;
  belan.rotation.z = 0.2;
  aunty.add(belan);

  return aunty;
}

// -------------------------------------------------------------
// 4. Procedural Uncle / Sharma Ji (Lungi & Gamchha)
// -------------------------------------------------------------
export function createUncle(lungiColor: number = 0x0284c7): THREE.Group {
  const uncle = new THREE.Group();
  uncle.name = 'UncleNPC';

  const lungiMat = new THREE.MeshStandardMaterial({ color: lungiColor, roughness: 0.85 });
  const lungiGeo = new THREE.CylinderGeometry(0.32, 0.42, 1.15, 12);
  const lungi = new THREE.Mesh(lungiGeo, lungiMat);
  lungi.position.y = 0.58;
  lungi.castShadow = true;
  uncle.add(lungi);

  const banyanMat = new THREE.MeshStandardMaterial({ color: 0xf3f4f6, roughness: 0.9 });
  const banyanGeo = new THREE.BoxGeometry(0.48, 0.58, 0.32);
  const banyan = new THREE.Mesh(banyanGeo, banyanMat);
  banyan.position.y = 1.38;
  uncle.add(banyan);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.6 });
  const headGeo = new THREE.SphereGeometry(0.22, 12, 12);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 1.82;
  uncle.add(head);

  const stacheGeo = new THREE.BoxGeometry(0.18, 0.05, 0.06);
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
  const stache = new THREE.Mesh(stacheGeo, blackMat);
  stache.position.set(0, 1.76, 0.22);
  uncle.add(stache);

  const gamchhaMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.8 });
  const gamchhaGeo = new THREE.TorusGeometry(0.22, 0.06, 8, 16);
  const gamchha = new THREE.Mesh(gamchhaGeo, gamchhaMat);
  gamchha.position.set(0, 1.66, 0.05);
  gamchha.rotation.x = Math.PI / 2;
  uncle.add(gamchha);

  const paperMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.8 });
  const paperGeo = new THREE.BoxGeometry(0.3, 0.4, 0.05);
  const paper = new THREE.Mesh(paperGeo, paperMat);
  paper.position.set(0.36, 1.25, 0.2);
  paper.rotation.y = -0.4;
  uncle.add(paper);

  return uncle;
}

// -------------------------------------------------------------
// 5. Procedural Tommy (Indie Street Dog)
// -------------------------------------------------------------
export function createStreetDog(): THREE.Group {
  const dog = new THREE.Group();
  dog.name = 'TommyDog';

  const furMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.8 });

  const bodyGeo = new THREE.BoxGeometry(0.36, 0.36, 0.75);
  const body = new THREE.Mesh(bodyGeo, furMat);
  body.position.y = 0.42;
  body.castShadow = true;
  dog.add(body);

  const headGeo = new THREE.BoxGeometry(0.26, 0.26, 0.32);
  const head = new THREE.Mesh(headGeo, furMat);
  head.position.set(0, 0.62, -0.42);
  dog.add(head);

  const snoutGeo = new THREE.BoxGeometry(0.16, 0.14, 0.2);
  const snout = new THREE.Mesh(snoutGeo, darkMat);
  snout.position.set(0, 0.58, -0.62);
  dog.add(snout);

  const earGeo = new THREE.ConeGeometry(0.08, 0.16, 4);
  const earL = new THREE.Mesh(earGeo, furMat);
  earL.position.set(-0.12, 0.8, -0.38);
  dog.add(earL);

  const earR = new THREE.Mesh(earGeo, furMat);
  earR.position.set(0.12, 0.8, -0.38);
  dog.add(earR);

  const legGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.32, 6);
  const positions = [
    [-0.14, 0.16, -0.22],
    [0.14, 0.16, -0.22],
    [-0.14, 0.16, 0.22],
    [0.14, 0.16, 0.22],
  ];
  positions.forEach(([x, y, z]) => {
    const leg = new THREE.Mesh(legGeo, furMat);
    leg.position.set(x, y, z);
    dog.add(leg);
  });

  const tailGeo = new THREE.CylinderGeometry(0.04, 0.03, 0.35, 6);
  const tail = new THREE.Mesh(tailGeo, furMat);
  tail.name = 'dogTail';
  tail.position.set(0, 0.55, 0.45);
  tail.rotation.x = -0.8;
  dog.add(tail);

  return dog;
}

// -------------------------------------------------------------
// 6. Procedural Desi Cow / Nandi
// -------------------------------------------------------------
export function createDesiCow(): THREE.Group {
  const cow = new THREE.Group();
  cow.name = 'DesiCow';

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.75 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.5, metalness: 0.3 });

  const bodyGeo = new THREE.BoxGeometry(0.9, 1.0, 1.8);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 1.05;
  body.castShadow = true;
  cow.add(body);

  const humpGeo = new THREE.SphereGeometry(0.35, 10, 10);
  const hump = new THREE.Mesh(humpGeo, bodyMat);
  hump.position.set(0, 1.62, -0.35);
  cow.add(hump);

  const headGeo = new THREE.BoxGeometry(0.5, 0.55, 0.65);
  const head = new THREE.Mesh(headGeo, bodyMat);
  head.position.set(0, 1.38, -1.05);
  cow.add(head);

  // Golden Bell around neck
  const bellMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.8, roughness: 0.2 });
  const bellGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.16, 8);
  const bell = new THREE.Mesh(bellGeo, bellMat);
  bell.position.set(0, 0.95, -0.85);
  cow.add(bell);

  const hornGeo = new THREE.ConeGeometry(0.08, 0.38, 6);
  const hornL = new THREE.Mesh(hornGeo, hornMat);
  hornL.position.set(-0.25, 1.74, -1.05);
  hornL.rotation.z = 0.4;
  cow.add(hornL);

  const hornR = new THREE.Mesh(hornGeo, hornMat);
  hornR.position.set(0.25, 1.74, -1.05);
  hornR.rotation.z = -0.4;
  cow.add(hornR);

  const legGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.65, 8);
  const legCoords = [
    [-0.32, 0.32, -0.6],
    [0.32, 0.32, -0.6],
    [-0.32, 0.32, 0.6],
    [0.32, 0.32, 0.6],
  ];
  legCoords.forEach(([x, y, z]) => {
    const leg = new THREE.Mesh(legGeo, bodyMat);
    leg.position.set(x, y, z);
    cow.add(leg);
  });

  return cow;
}

// -------------------------------------------------------------
// 7. Cartoon Goat / Bakri
// -------------------------------------------------------------
export function createCartoonGoat(): THREE.Group {
  const goat = new THREE.Group();
  goat.name = 'CartoonGoat';

  const furMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 }); // Warm brown
  const hornMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.4 });

  const bodyGeo = new THREE.BoxGeometry(0.45, 0.5, 0.8);
  const body = new THREE.Mesh(bodyGeo, furMat);
  body.position.y = 0.55;
  goat.add(body);

  const headGeo = new THREE.BoxGeometry(0.25, 0.28, 0.35);
  const head = new THREE.Mesh(headGeo, furMat);
  head.position.set(0, 0.8, -0.4);
  goat.add(head);

  // Tiny horns
  const hornGeo = new THREE.ConeGeometry(0.04, 0.2, 6);
  const h1 = new THREE.Mesh(hornGeo, hornMat);
  h1.position.set(-0.08, 1.0, -0.38);
  h1.rotation.x = -0.4;
  goat.add(h1);

  const h2 = new THREE.Mesh(hornGeo, hornMat);
  h2.position.set(0.08, 1.0, -0.38);
  h2.rotation.x = -0.4;
  goat.add(h2);

  // Floppy ears
  const earGeo = new THREE.BoxGeometry(0.18, 0.05, 0.08);
  const ear = new THREE.Mesh(earGeo, furMat);
  ear.position.set(0, 0.88, -0.38);
  goat.add(ear);

  // Legs
  const legGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.35, 6);
  [[-0.15, -0.25], [0.15, -0.25], [-0.15, 0.25], [0.15, 0.25]].forEach(([x, z]) => {
    const leg = new THREE.Mesh(legGeo, furMat);
    leg.position.set(x, 0.18, z);
    goat.add(leg);
  });

  return goat;
}

// -------------------------------------------------------------
// 8. Cartoon Banyan / Peepal Tree (Puffy Clouds 3D Style)
// -------------------------------------------------------------
export function createCartoonBanyanTree(scale: number = 1.0): THREE.Group {
  const tree = new THREE.Group();
  tree.name = 'CartoonBanyanTree';
  const bark = getBarkPBR();

  const trunkMat = new THREE.MeshStandardMaterial({
    map: bark.map,
    normalMap: bark.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughnessMap: bark.roughnessMap,
    roughness: 0.94,
    metalness: 0.02,
  });

  // Flared trunk base + main gnarled stem
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.58 * scale, 1.15 * scale, 4.9 * scale, 12), trunkMat);
  trunk.position.y = 2.45 * scale;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  // Heavy spreading branches
  [
    { rx: 0.42, rz: -0.45, x: 0.85, z: 0.65 },
    { rx: -0.35, rz: 0.48, x: -0.95, z: -0.55 },
    { rx: 0.12, rz: 0.52, x: -0.8, z: 0.25 },
  ].forEach((b) => {
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * scale, 0.36 * scale, 3.2 * scale, 8), trunkMat);
    limb.position.set(b.x * scale, 4.3 * scale, b.z * scale);
    limb.rotation.set(b.rx, 0, b.rz);
    limb.castShadow = true;
    tree.add(limb);
  });

  // Multi-tone realistic forest foliage canopy (replaces bright cartoon lime balls)
  const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x2f5d32, roughness: 0.88, metalness: 0.02 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x1f4424, roughness: 0.92, metalness: 0.01 });
  const leafMat3 = new THREE.MeshStandardMaterial({ color: 0x457436, roughness: 0.84, metalness: 0.02 });

  const foliageClusters = [
    { x: 0, y: 5.9 * scale, z: 0, r: 2.7 * scale, sy: 0.78, mat: leafMat1 },
    { x: -1.85 * scale, y: 5.3 * scale, z: 1.15 * scale, r: 2.15 * scale, sy: 0.74, mat: leafMat2 },
    { x: 1.85 * scale, y: 5.1 * scale, z: -1.0 * scale, r: 2.05 * scale, sy: 0.72, mat: leafMat3 },
    { x: 1.25 * scale, y: 5.45 * scale, z: 1.65 * scale, r: 1.95 * scale, sy: 0.75, mat: leafMat1 },
    { x: -1.45 * scale, y: 5.65 * scale, z: -1.55 * scale, r: 2.25 * scale, sy: 0.76, mat: leafMat2 },
    { x: 0.15 * scale, y: 7.05 * scale, z: 0.1 * scale, r: 1.75 * scale, sy: 0.78, mat: leafMat3 },
  ];

  foliageClusters.forEach((c) => {
    const geo = new THREE.DodecahedronGeometry(c.r, 1);
    const crown = new THREE.Mesh(geo, c.mat);
    crown.position.set(c.x, c.y, c.z);
    crown.scale.set(1.06, c.sy, 1.04);
    crown.castShadow = true;
    crown.receiveShadow = true;
    tree.add(crown);
  });

  // Draped aerial banyan roots
  const rootGeo = new THREE.CylinderGeometry(0.05 * scale, 0.035 * scale, 3.6 * scale, 6);
  [
    [-1.55, 2.7, 0.85],
    [1.45, 2.5, -0.65],
    [0.85, 2.4, 1.2],
  ].forEach(([rx, ry, rz]) => {
    const root = new THREE.Mesh(rootGeo, trunkMat);
    root.position.set(rx * scale, ry * scale, rz * scale);
    root.castShadow = true;
    tree.add(root);
  });

  return tree;
}

// -------------------------------------------------------------
// 9. Realistic Sandstone Village Temple / Mandir
// -------------------------------------------------------------
export function createCartoonTemple(): THREE.Group {
  const mandir = new THREE.Group();
  mandir.name = 'CartoonMandir';
  const plaster = getPlasterPBR();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x993a2a,
    map: plaster.map,
    normalMap: plaster.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: plaster.roughnessMap,
    roughness: 0.86,
  });
  const base = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.85, 9.2), stoneMat);
  base.position.y = 0.42;
  base.castShadow = true;
  base.receiveShadow = true;
  mandir.add(base);

  const step = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.42, 1.5), stoneMat);
  step.position.set(0, 0.21, 4.9);
  step.receiveShadow = true;
  mandir.add(step);

  const sanctumMat = new THREE.MeshStandardMaterial({
    color: 0xf4dfb4,
    map: plaster.map,
    normalMap: plaster.normalMap,
    roughnessMap: plaster.roughnessMap,
    roughness: 0.82,
  });
  const sanctum = new THREE.Mesh(new THREE.BoxGeometry(6.5, 4.5, 6.5), sanctumMat);
  sanctum.position.y = 3.05;
  sanctum.castShadow = true;
  sanctum.receiveShadow = true;
  mandir.add(sanctum);

  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0xc2410c,
    normalMap: plaster.normalMap,
    roughness: 0.65,
  });
  [-2.6, 2.6].forEach((px) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 4.2, 14), pillarMat);
    p.position.set(px, 2.95, 3.85);
    p.castShadow = true;
    mandir.add(p);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.28, 0.75), stoneMat);
    cap.position.set(px, 5.0, 3.85);
    mandir.add(cap);
  });

  const shikharMat = new THREE.MeshStandardMaterial({
    color: 0xd96126,
    map: plaster.map,
    normalMap: plaster.normalMap,
    roughness: 0.68,
  });
  const tier1 = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.9, 5.6), shikharMat);
  tier1.position.y = 5.6;
  tier1.castShadow = true;
  mandir.add(tier1);
  const shikhar = new THREE.Mesh(new THREE.ConeGeometry(3.35, 5.2, 4), shikharMat);
  shikhar.position.y = 8.4;
  shikhar.rotation.y = Math.PI / 4;
  shikhar.castShadow = true;
  mandir.add(shikhar);

  const brassMat = new THREE.MeshStandardMaterial({ color: 0xf5c542, metalness: 0.94, roughness: 0.14 });
  const kalash = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 16), brassMat);
  kalash.position.y = 11.25;
  mandir.add(kalash);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.65, 10), brassMat);
  spire.position.y = 11.75;
  mandir.add(spire);

  const flagMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.6, side: THREE.DoubleSide });
  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0);
  flagShape.lineTo(1.7, 0.42);
  flagShape.lineTo(0, 0.85);
  flagShape.closePath();
  const flag = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), flagMat);
  flag.position.set(0.05, 11.15, 0);
  flag.rotation.y = Math.PI / 2;
  mandir.add(flag);

  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.3, 0.42, 14), brassMat);
  bell.position.set(0, 4.4, 3.85);
  mandir.add(bell);

  return mandir;
}

// -------------------------------------------------------------
// 10. Cartoon Village Stone Well / Kuaan
// -------------------------------------------------------------
export function createCartoonWell(): THREE.Group {
  const well = new THREE.Group();
  well.name = 'CartoonWell';

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.85 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });

  // Circular Stone Wall
  const wallGeo = new THREE.CylinderGeometry(1.6, 1.8, 1.2, 16);
  const wall = new THREE.Mesh(wallGeo, stoneMat);
  wall.position.y = 0.6;
  wall.castShadow = true;
  well.add(wall);

  // Deep Water disc
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.1, metalness: 0.5 });
  const waterGeo = new THREE.CircleGeometry(1.3, 16);
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.5;
  water.userData.isWaterSurface = true;
  water.userData.waterStyle = 'well';
  well.add(water);

  // Upright Wooden Gallows
  const postGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.2, 8);
  const postL = new THREE.Mesh(postGeo, woodMat);
  postL.position.set(-1.2, 1.7, 0);
  well.add(postL);

  const postR = new THREE.Mesh(postGeo, woodMat);
  postR.position.set(1.2, 1.7, 0);
  well.add(postR);

  // Top beam
  const beamGeo = new THREE.BoxGeometry(2.6, 0.15, 0.15);
  const beam = new THREE.Mesh(beamGeo, woodMat);
  beam.position.set(0, 2.7, 0);
  well.add(beam);

  // Pulley (Girni)
  const pulleyGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.1, 12);
  const pulley = new THREE.Mesh(pulleyGeo, woodMat);
  pulley.rotation.z = Math.PI / 2;
  pulley.position.set(0, 2.5, 0);
  well.add(pulley);

  // Metal Bucket
  const bucketMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.3 });
  const bucketGeo = new THREE.CylinderGeometry(0.18, 0.14, 0.35, 10);
  const bucket = new THREE.Mesh(bucketGeo, bucketMat);
  bucket.position.set(0, 1.6, 0);
  well.add(bucket);

  return well;
}

// -------------------------------------------------------------
// 11. Cartoon Bullock Cart / Bail-Gadi
// -------------------------------------------------------------
export function createCartoonBullockCart(): THREE.Group {
  const cart = new THREE.Group();
  cart.name = 'BullockCart';

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.9 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });

  // Chassis Bed
  const bedGeo = new THREE.BoxGeometry(2.2, 0.2, 3.4);
  const bed = new THREE.Mesh(bedGeo, woodMat);
  bed.position.y = 1.1;
  bed.castShadow = true;
  cart.add(bed);

  // Side Railings
  const railGeo = new THREE.BoxGeometry(0.1, 0.6, 3.4);
  const railL = new THREE.Mesh(railGeo, woodMat);
  railL.position.set(-1.05, 1.45, 0);
  cart.add(railL);

  const railR = new THREE.Mesh(railGeo, woodMat);
  railR.position.set(1.05, 1.45, 0);
  cart.add(railR);

  // Big Spoked Wooden Wheels
  const wheelGeo = new THREE.CylinderGeometry(1.0, 1.0, 0.18, 16);
  const wL = new THREE.Mesh(wheelGeo, wheelMat);
  wL.rotation.z = Math.PI / 2;
  wL.position.set(-1.25, 1.0, 0);
  wL.castShadow = true;
  cart.add(wL);

  const wR = new THREE.Mesh(wheelGeo, wheelMat);
  wR.rotation.z = Math.PI / 2;
  wR.position.set(1.25, 1.0, 0);
  wR.castShadow = true;
  cart.add(wR);

  // Piles of Golden Straw on cart
  const strawMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.95 });
  const strawGeo = new THREE.DodecahedronGeometry(0.9);
  const straw = new THREE.Mesh(strawGeo, strawMat);
  straw.position.set(0, 1.8, -0.2);
  cart.add(straw);

  return cart;
}

// -------------------------------------------------------------
// 12. Cartoon Boundary Perimeter Fence with Colorful Buntings
// -------------------------------------------------------------
export function createPerimeterFence(width: number): THREE.Group {
  const fence = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
  const flagColors = [0xef4444, 0xf59e0b, 0x10b981, 0x3b82f6, 0xec4899];

  const postCount = Math.floor(width / 4);
  for (let i = 0; i <= postCount; i++) {
    const x = -width / 2 + i * 4;
    const postGeo = new THREE.BoxGeometry(0.25, 1.8, 0.25);
    const post = new THREE.Mesh(postGeo, woodMat);
    post.position.set(x, 0.9, 0);
    fence.add(post);

    // Colorful triangle bunting on top
    if (i < postCount) {
      const col = flagColors[i % flagColors.length];
      const flagMat = new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide });
      const fGeo = new THREE.ConeGeometry(0.3, 0.5, 3);
      const f = new THREE.Mesh(fGeo, flagMat);
      f.rotation.z = Math.PI;
      f.position.set(x + 2, 1.4, 0);
      fence.add(f);
    }
  }

  // Horizontal rails
  const railGeo = new THREE.BoxGeometry(width, 0.12, 0.1);
  const r1 = new THREE.Mesh(railGeo, woodMat);
  r1.position.set(0, 0.6, 0);
  fence.add(r1);

  const r2 = new THREE.Mesh(railGeo, woodMat);
  r2.position.set(0, 1.2, 0);
  fence.add(r2);

  return fence;
}

// -------------------------------------------------------------
// 13. Procedural Handpump (Gaon Mode)
// -------------------------------------------------------------
export function createDesiHandpump(): THREE.Group {
  const hp = new THREE.Group();
  hp.name = 'DesiHandpump';

  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x166534,
    roughness: 0.4,
    metalness: 0.8,
  });

  const baseGeo = new THREE.CylinderGeometry(1.4, 1.5, 0.2, 16);
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.9 });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.1;
  base.receiveShadow = true;
  hp.add(base);

  const bodyGeo = new THREE.CylinderGeometry(0.24, 0.28, 1.5, 12);
  const body = new THREE.Mesh(bodyGeo, ironMat);
  body.position.y = 0.85;
  body.castShadow = true;
  hp.add(body);

  const spoutGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.55, 8);
  const spout = new THREE.Mesh(spoutGeo, ironMat);
  spout.position.set(0, 0.95, -0.4);
  spout.rotation.x = Math.PI / 3;
  hp.add(spout);

  const handleGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.3, 8);
  const handle = new THREE.Mesh(handleGeo, ironMat);
  handle.position.set(0, 1.45, 0.65);
  handle.rotation.x = -0.5;
  hp.add(handle);

  return hp;
}

// -------------------------------------------------------------
// 14. Procedural Chai Stall / Tapri
// -------------------------------------------------------------
export function createChaiTapri(): THREE.Group {
  const stall = new THREE.Group();
  stall.name = 'ChaiTapri';

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.9, roughness: 0.2 });

  const tableGeo = new THREE.BoxGeometry(2.4, 1.0, 1.2);
  const table = new THREE.Mesh(tableGeo, woodMat);
  table.position.y = 0.5;
  table.castShadow = true;
  stall.add(table);

  const kettleGeo = new THREE.CylinderGeometry(0.22, 0.26, 0.45, 12);
  const kettle = new THREE.Mesh(kettleGeo, steelMat);
  kettle.position.set(-0.6, 1.22, 0);
  stall.add(kettle);

  const trayGeo = new THREE.BoxGeometry(0.8, 0.08, 0.6);
  const tray = new THREE.Mesh(trayGeo, steelMat);
  tray.position.set(0.4, 1.04, 0);
  stall.add(tray);

  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.8 });
  const canopyGeo = new THREE.BoxGeometry(2.8, 0.15, 1.8);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 2.5, 0);
  canopy.rotation.x = 0.1;
  stall.add(canopy);

  const pillarGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.0, 6);
  const p1 = new THREE.Mesh(pillarGeo, woodMat);
  p1.position.set(-1.2, 1.5, -0.6);
  stall.add(p1);

  const p2 = new THREE.Mesh(pillarGeo, woodMat);
  p2.position.set(1.2, 1.5, -0.6);
  stall.add(p2);

  return stall;
}

// -------------------------------------------------------------
// 15. Procedural Mohalla House / Haveli / Complex (5 Distinct Designs & Sizes)
// -------------------------------------------------------------
export function createMohallaHouse(
  colorHex: number,
  height: number = 8,
  isNight: boolean = false,
  variant: number = 0,
  width: number = 6.0,
  depth: number = 6.0
): THREE.Group {
  const house = new THREE.Group();
  const plaster = getPlasterPBR();

  const wallMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    map: plaster.map,
    normalMap: plaster.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: plaster.roughnessMap,
    roughness: 0.88,
    metalness: 0.03,
  });

  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.92 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.82 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.75 });
  const terracottaMat = new THREE.MeshStandardMaterial({ color: 0xb45309, normalMap: plaster.normalMap, roughness: 0.78 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.88, roughness: 0.22 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.65 });
  const acMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.5, metalness: 0.3 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.4 });
  const litGlassMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.15,
    roughness: 0.25,
  });
  const darkGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.88,
    clearcoat: 1.0,
  });

  const v = ((variant % 5) + 5) % 5;
  const hw = width * 0.5;
  const hd = depth * 0.5;

  // Base concrete plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(width + 0.35, 0.46, depth + 0.35), plinthMat);
  plinth.position.y = 0.23;
  plinth.receiveShadow = true;
  house.add(plinth);

  // Main body (varies by architectural archetype)
  if (v === 1) {
    // Variant 1: Stepped Modern Concrete & Glass Apartment Block with Penthouse Setback
    const lowerH = height * 0.72;
    const upperH = height * 0.28;
    const baseBldg = new THREE.Mesh(new THREE.BoxGeometry(width, lowerH, depth), wallMat);
    baseBldg.position.y = lowerH / 2;
    baseBldg.castShadow = true;
    baseBldg.receiveShadow = true;
    house.add(baseBldg);

    const upperBldg = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, upperH, depth * 0.74), wallMat);
    upperBldg.position.set(-width * 0.08, lowerH + upperH / 2, -depth * 0.06);
    upperBldg.castShadow = true;
    upperBldg.receiveShadow = true;
    house.add(upperBldg);

    // Concrete horizontal slab bands
    for (let sy = 3.0; sy < lowerH; sy += 2.8) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(width + 0.36, 0.22, depth + 0.36), plinthMat);
      slab.position.y = sy;
      house.add(slab);
    }

    // Terrace glass railing around upper setback
    const terraceRail = new THREE.Mesh(new THREE.BoxGeometry(width * 0.96, 0.65, depth * 0.96), darkGlassMat);
    terraceRail.position.y = lowerH + 0.32;
    house.add(terraceRail);

    // Vertical glass stairwell strip
    const stairStrip = new THREE.Mesh(new THREE.BoxGeometry(1.1, lowerH - 0.6, 0.2), isNight ? litGlassMat : darkGlassMat);
    stairStrip.position.set(hw - 0.9, lowerH * 0.5, hd + 0.04);
    house.add(stairStrip);
  } else if (v === 2) {
    // Variant 2: Heritage Desi Haveli with Verandah Colonnade & Rooftop Chhatri Cupola
    const mainBldg = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth * 0.84), wallMat);
    mainBldg.position.set(0, height / 2, -depth * 0.08);
    mainBldg.castShadow = true;
    mainBldg.receiveShadow = true;
    house.add(mainBldg);

    // Front colonnade balcony & arched pillars
    const porchFloor = new THREE.Mesh(new THREE.BoxGeometry(width + 0.2, 0.25, depth * 0.32), terracottaMat);
    porchFloor.position.set(0, 3.1, hd - depth * 0.12);
    porchFloor.castShadow = true;
    house.add(porchFloor);

    [-hw + 0.45, 0, hw - 0.45].forEach((px) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.0, 12), terracottaMat);
      col.position.set(px, 1.5, hd + 0.05);
      col.castShadow = true;
      house.add(col);
    });

    // Decorative parapet + Rooftop Chhatri Dome Pavilion
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.65, depth * 0.86), terracottaMat);
    parapet.position.set(0, height + 0.32, -depth * 0.08);
    house.add(parapet);

    const chhatriBase = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.3, 1.9), plinthMat);
    chhatriBase.position.set(-hw * 0.3, height + 0.78, -depth * 0.1);
    house.add(chhatriBase);
    [-0.7, 0.7].forEach((cx) => {
      [-0.7, 0.7].forEach((cz) => {
        const cp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.4, 8), terracottaMat);
        cp.position.set(-hw * 0.3 + cx, height + 1.55, -depth * 0.1 + cz);
        house.add(cp);
      });
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), terracottaMat);
    dome.position.set(-hw * 0.3, height + 2.2, -depth * 0.1);
    dome.castShadow = true;
    house.add(dome);
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 8), brassMat);
    finial.position.set(-hw * 0.3, height + 3.4, -depth * 0.1);
    house.add(finial);
  } else if (v === 3) {
    // Variant 3: Sloped Roof Bungalow / Kothi with Side Wing Extension
    const kothiH = Math.min(height, 7.6);
    const mainBldg = new THREE.Mesh(new THREE.BoxGeometry(width, kothiH, depth * 0.88), wallMat);
    mainBldg.position.set(0, kothiH / 2, -depth * 0.06);
    mainBldg.castShadow = true;
    mainBldg.receiveShadow = true;
    house.add(mainBldg);

    // Side Garage / Living Room Annex
    const wing = new THREE.Mesh(new THREE.BoxGeometry(width * 0.42, kothiH * 0.62, depth * 0.78), wallMat);
    wing.position.set(hw + width * 0.16, kothiH * 0.31, 0);
    wing.castShadow = true;
    wing.receiveShadow = true;
    house.add(wing);

    // Pitched Terracotta/Slate Hipped Roof
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(width, depth) * 0.76, 2.5, 4), terracottaMat);
    roof.position.set(0, kothiH + 1.25, -depth * 0.06);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    house.add(roof);

    // Front porch canopy
    const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(width * 0.48, 0.2, 1.5), terracottaMat);
    porchRoof.position.set(0, 2.8, hd + 0.35);
    porchRoof.castShadow = true;
    house.add(porchRoof);
  } else if (v === 4) {
    // Variant 4: Commercial Corner Shop / Coaching Complex with Rooftop Hoarding
    const bldg = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMat);
    bldg.position.y = height / 2;
    bldg.castShadow = true;
    bldg.receiveShadow = true;
    house.add(bldg);

    const parapet = new THREE.Mesh(new THREE.BoxGeometry(width + 0.28, 0.75, depth + 0.28), trimMat);
    parapet.position.y = height + 0.38;
    house.add(parapet);

    // Ground floor full-width signboard & awning
    const signPanel = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.88, 1.05, 0.22),
      new THREE.MeshStandardMaterial({ map: getSignTexture(), roughness: 0.5 })
    );
    signPanel.position.set(0, 2.95, hd + 0.14);
    house.add(signPanel);

    const awning = new THREE.Mesh(new THREE.BoxGeometry(width * 0.92, 0.16, 1.25), accentMat);
    awning.position.set(0, 2.3, hd + 0.56);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    house.add(awning);

    // Rooftop Commercial Billboard Frame
    [-width * 0.28, width * 0.28].forEach((bx) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.6, 8), railMat);
      post.position.set(bx, height + 1.8, hd - 0.6);
      house.add(post);
    });
    const billboard = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.72, 1.5, 0.18),
      new THREE.MeshStandardMaterial({ map: getSignTexture(), roughness: 0.4, emissive: isNight ? 0x331100 : 0x000000 })
    );
    billboard.position.set(0, height + 2.35, hd - 0.6);
    billboard.castShadow = true;
    house.add(billboard);
  } else {
    // Variant 0: Classic Indian Mohalla Apartment with Cantilever Balcony & Syntex Tank
    const bldg = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMat);
    bldg.position.y = height / 2;
    bldg.castShadow = true;
    bldg.receiveShadow = true;
    house.add(bldg);

    const parapet = new THREE.Mesh(new THREE.BoxGeometry(width + 0.28, 0.72, depth + 0.28), trimMat);
    parapet.position.y = height + 0.36;
    parapet.castShadow = true;
    house.add(parapet);

    const ledge = new THREE.Mesh(new THREE.BoxGeometry(width + 0.44, 0.18, depth + 0.44), plinthMat);
    ledge.position.y = height - 0.02;
    house.add(ledge);

    // Projecting front balcony on 1st floor
    if (height >= 6) {
      const balcSlab = new THREE.Mesh(new THREE.BoxGeometry(width * 0.62, 0.16, 1.15), plinthMat);
      balcSlab.position.set(-width * 0.1, 3.0, hd + 0.56);
      balcSlab.castShadow = true;
      house.add(balcSlab);
      const balcRail = new THREE.Mesh(new THREE.BoxGeometry(width * 0.62, 0.62, 0.08), railMat);
      balcRail.position.set(-width * 0.1, 3.38, hd + 1.1);
      house.add(balcRail);
    }

    const awning = new THREE.Mesh(new THREE.BoxGeometry(width * 0.7, 0.15, 1.05), accentMat);
    awning.position.set(0, 2.3, hd + 0.48);
    awning.rotation.x = 0.25;
    awning.castShadow = true;
    house.add(awning);
  }

  // Rooftop Syntex water tank (shared realism detail on flat-roof buildings)
  if (v !== 3) {
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.65, 1.15, 14),
      new THREE.MeshStandardMaterial({ color: v === 1 ? 0x0284c7 : 0x111827, roughness: 0.38, metalness: 0.18 })
    );
    tank.position.set(hw * 0.45, height + 1.15, -hd * 0.42);
    tank.castShadow = true;
    house.add(tank);
  }

  // Multi-floor windows scaled dynamically to building width & height
  const winCols = width >= 7.2 ? [-width * 0.32, 0, width * 0.32] : [-width * 0.26, width * 0.26];
  const maxWinH = v === 1 ? height * 0.68 : v === 3 ? Math.min(height, 7.2) - 0.8 : height - 0.9;
  for (let floorY = 3.5; floorY < maxWinH; floorY += 2.7) {
    winCols.forEach((wx, idx) => {
      const isWarmLit = isNight && (Math.floor(floorY + colorHex + idx + v) % 3 !== 0);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.24, 1.44, 0.12), frameMat);
      frame.position.set(wx, floorY, hd + 0.03);
      house.add(frame);

      const glass = new THREE.Mesh(new THREE.BoxGeometry(1.04, 1.24, 0.16), isWarmLit ? litGlassMat : darkGlassMat);
      glass.position.set(wx, floorY, hd + 0.04);
      house.add(glass);

      const chajja = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.12, 0.46), plinthMat);
      chajja.position.set(wx, floorY + 0.78, hd + 0.22);
      chajja.castShadow = true;
      house.add(chajja);
    });

    // Side wall AC outdoor unit
    const ac = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.5, 0.75), acMat);
    ac.position.set(hw + 0.15, floorY - 0.2, -0.5);
    house.add(ac);
  }

  return house;
}

// -------------------------------------------------------------
// 16. Realistic Gaon Dwellings (4 Distinct Village House Designs & Sizes)
// -------------------------------------------------------------
export function createVillageHut(
  thatchColor: number = 0xd9a04c,
  variant: number = 0,
  scale: number = 1.0
): THREE.Group {
  const hut = new THREE.Group();
  const clay = getClayWallPBR();
  const thatch = getThatchPBR();
  const bark = getBarkPBR();

  const wallMat = new THREE.MeshStandardMaterial({
    map: clay.map,
    normalMap: clay.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: clay.roughnessMap,
    roughness: 0.95,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: thatchColor,
    map: thatch.map,
    normalMap: thatch.normalMap,
    normalScale: new THREE.Vector2(1.5, 1.5),
    roughnessMap: thatch.roughnessMap,
    roughness: 0.96,
  });
  const khaprelMat = new THREE.MeshStandardMaterial({
    color: 0x9a3412,
    normalMap: thatch.normalMap,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughness: 0.85,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x451a03,
    normalMap: bark.normalMap,
    roughness: 0.88,
  });
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x6b5c4d, roughness: 0.94 });

  const v = ((variant % 4) + 4) % 4;
  if (v === 1) {
    // Variant 1: Round Bhunga / Mud Kotha with Conical Straw Roof
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.15, 0.35, 18), plinthMat);
    plinth.position.y = 0.17;
    plinth.receiveShadow = true;
    hut.add(plinth);

    const wall = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.75, 3.1, 18), wallMat);
    wall.position.y = 1.75;
    wall.castShadow = true;
    wall.receiveShadow = true;
    hut.add(wall);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.35, 2.4, 18), roofMat);
    roof.position.y = 4.35;
    roof.castShadow = true;
    hut.add(roof);

    const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.1, 0.25), woodMat);
    door.position.set(0, 1.25, 2.65);
    hut.add(door);
  } else if (v === 2) {
    // Variant 2: Two-Room L-Shaped Gaon Makan with Terracotta Khaprel Roof
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.38, 5.4), plinthMat);
    plinth.position.y = 0.19;
    plinth.receiveShadow = true;
    hut.add(plinth);

    const mainWall = new THREE.Mesh(new THREE.BoxGeometry(6.6, 3.6, 4.6), wallMat);
    mainWall.position.y = 2.0;
    mainWall.castShadow = true;
    mainWall.receiveShadow = true;
    hut.add(mainWall);

    const wingWall = new THREE.Mesh(new THREE.BoxGeometry(3.0, 3.0, 2.8), wallMat);
    wingWall.position.set(1.8, 1.7, 2.4);
    wingWall.castShadow = true;
    hut.add(wingWall);

    const roofMain = new THREE.Mesh(new THREE.ConeGeometry(5.2, 2.2, 4), khaprelMat);
    roofMain.position.y = 4.8;
    roofMain.rotation.y = Math.PI / 4;
    roofMain.castShadow = true;
    hut.add(roofMain);

    const roofWing = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.5, 4), khaprelMat);
    roofWing.position.set(1.8, 3.9, 2.4);
    roofWing.rotation.y = Math.PI / 4;
    roofWing.castShadow = true;
    hut.add(roofWing);

    const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.3, 0.22), woodMat);
    door.position.set(-1.3, 1.35, 2.34);
    hut.add(door);
  } else if (v === 3) {
    // Variant 3: Wide Chaupal / Store House with Bamboo Verandah Porch
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.4, 6.2), plinthMat);
    plinth.position.y = 0.2;
    plinth.receiveShadow = true;
    hut.add(plinth);

    const wall = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.5, 4.2), wallMat);
    wall.position.set(0, 1.95, -0.6);
    wall.castShadow = true;
    wall.receiveShadow = true;
    hut.add(wall);

    // Tall central thatch roof extending over verandah
    const roof = new THREE.Mesh(new THREE.ConeGeometry(5.4, 2.7, 4), roofMat);
    roof.position.set(0, 4.85, 0.15);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    hut.add(roof);

    // Bamboo porch posts
    [-2.7, -0.9, 0.9, 2.7].forEach((px) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.2, 8), woodMat);
      post.position.set(px, 1.8, 2.55);
      post.castShadow = true;
      hut.add(post);
    });

    const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 0.22), woodMat);
    door.position.set(0, 1.4, 1.52);
    hut.add(door);
  } else {
    // Variant 0: Classic Rectangular Clay Hut with Bamboo Awning & Matka Pots
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.35, 5.0), plinthMat);
    plinth.position.y = 0.17;
    plinth.receiveShadow = true;
    hut.add(plinth);

    const wall = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.3, 4.6), wallMat);
    wall.position.y = 1.85;
    wall.castShadow = true;
    wall.receiveShadow = true;
    hut.add(wall);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.55, 2.55, 4), roofMat);
    roof.position.y = 4.55;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    hut.add(roof);

    const porch = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 1.3), roofMat);
    porch.position.set(0, 2.55, 2.85);
    porch.rotation.x = 0.25;
    hut.add(porch);

    [-1.4, 1.4].forEach((px) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.4, 8), woodMat);
      post.position.set(px, 1.35, 3.35);
      hut.add(post);
    });

    const door = new THREE.Mesh(new THREE.BoxGeometry(1.26, 2.26, 0.22), woodMat);
    door.position.set(0, 1.32, 2.33);
    hut.add(door);
  }

  hut.scale.setScalar(scale);
  return hut;
}

// -------------------------------------------------------------
// 17. Procedural Flying Chappal Projectile
// -------------------------------------------------------------
export function createChappalMesh(type: 'hawai' | 'rocket' | 'triple' | 'bomb'): THREE.Group {
  const group = new THREE.Group();

  let soleColor = 0xf1f5f9;
  let strapColor = 0x1d4ed8;
  if (type === 'rocket') {
    soleColor = 0xfed7aa;
    strapColor = 0xdc2626;
  } else if (type === 'triple') {
    soleColor = 0xd1fae5;
    strapColor = 0x059669;
  } else if (type === 'bomb') {
    soleColor = 0xfef08a;
    strapColor = 0xb91c1c;
  }

  const soleGeo = new THREE.CylinderGeometry(0.19, 0.17, 0.065, 14);
  soleGeo.scale(1.0, 1.0, 2.0);
  const sole = new THREE.Mesh(
    soleGeo,
    new THREE.MeshStandardMaterial({ color: soleColor, roughness: 0.52, metalness: 0.06 })
  );
  sole.castShadow = true;
  group.add(sole);

  const strap = new THREE.Mesh(
    new THREE.TorusGeometry(0.12, 0.026, 8, 12, Math.PI),
    new THREE.MeshPhysicalMaterial({ color: strapColor, roughness: 0.36, clearcoat: 0.4 })
  );
  strap.position.set(0, 0.04, -0.08);
  strap.rotation.set(0, Math.PI / 2, 0);
  group.add(strap);

  if (type === 'rocket') {
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.1, 0.42, 10),
      new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.9 })
    );
    flame.position.set(0, 0, 0.48);
    flame.rotation.x = Math.PI / 2;
    group.add(flame);
  } else if (type === 'bomb') {
    const fuse = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xff2200, emissiveIntensity: 2.2 })
    );
    fuse.position.set(0, 0.12, 0.2);
    group.add(fuse);
  }

  return group;
}

// -------------------------------------------------------------
// 18. City / Night Street Lamp (with toggleable bulb emissive)
// -------------------------------------------------------------
export function createStreetLamp(isLit: boolean = false): THREE.Group {
  const group = new THREE.Group();

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.6 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 6.2, 8), poleMat);
  pole.position.y = 3.1;
  group.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.12), poleMat);
  arm.position.set(0.65, 6.0, 0);
  group.add(arm);

  const bulbMat = new THREE.MeshStandardMaterial({
    color: isLit ? 0xfef08a : 0x94a3b8,
    emissive: isLit ? 0xfbbf24 : 0x000000,
    emissiveIntensity: isLit ? 2.4 : 0,
    roughness: 0.2,
  });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), bulbMat);
  bulb.position.set(1.3, 5.8, 0);
  bulb.name = 'lampBulb';
  group.add(bulb);

  return group;
}

// -------------------------------------------------------------
// 19. Desi Electric Transformer Pole (sparks on Bijli Gul!)
// -------------------------------------------------------------
export function createTransformerPole(): THREE.Group {
  const group = new THREE.Group();

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7, metalness: 0.4 });
  const poleL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 7.2, 8), poleMat);
  poleL.position.set(-0.9, 3.6, 0);
  group.add(poleL);

  const poleR = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 7.2, 8), poleMat);
  poleR.position.set(0.9, 3.6, 0);
  group.add(poleR);

  const bar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.18, 0.2), poleMat);
  bar.position.set(0, 4.4, 0);
  group.add(bar);

  const boxMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.7 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.3, 1.1), boxMat);
  box.position.set(0, 5.15, 0);
  group.add(box);

  const warnMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.3 });
  const warn = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.35, 0.06), warnMat);
  warn.position.set(0, 5.15, 0.58);
  group.add(warn);

  return group;
}

// -------------------------------------------------------------
// 20. Village Sarson (Mustard) Field Patch
// -------------------------------------------------------------
export function createSarsonPatch(w: number, d: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, d);
  const pbr = getSarsonPBR();
  const mat = new THREE.MeshStandardMaterial({
    map: pbr.map,
    normalMap: pbr.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: pbr.roughnessMap,
    roughness: 0.9,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.02;
  mesh.receiveShadow = true;
  return mesh;
}

// -------------------------------------------------------------
// 21. Floating Mid-Air Power-Up Rotating Beacon
// -------------------------------------------------------------
export function createPowerUpMesh(colorHex: string): THREE.Group {
  const group = new THREE.Group();

  const orbGeo = new THREE.OctahedronGeometry(0.95, 1);
  const orbMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    emissive: new THREE.Color(colorHex),
    emissiveIntensity: 1.15,
    roughness: 0.15,
    metalness: 0.45,
  });
  const orb = new THREE.Mesh(orbGeo, orbMat);
  orb.name = 'powerOrb';
  group.add(orb);

  const ringGeo = new THREE.TorusGeometry(1.42, 0.11, 8, 22);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(colorHex),
    emissiveIntensity: 0.85,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.name = 'powerRing';
  group.add(ring);

  // Beacon light pillar visible from the sky
  const beamGeo = new THREE.CylinderGeometry(0.28, 0.65, 9.0, 10, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = -2.8;
  group.add(beam);

  return group;
}

// -------------------------------------------------------------
// 22. Golden VIP Target Halo
// -------------------------------------------------------------
export function createVipHalo(): THREE.Group {
  const group = new THREE.Group();
  const haloMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
    metalness: 0.8,
    roughness: 0.1,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.1, 8, 20), haloMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.15;
  group.add(ring);

  const crown = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.08, 6, 16), haloMat);
  crown.rotation.x = Math.PI / 2;
  crown.position.y = 2.65;
  group.add(crown);

  return group;
}

// -------------------------------------------------------------
// 23. Red LPG Gas Cylinder (explodes in a chain reaction!)
// -------------------------------------------------------------
export function createLPGCylinder(): THREE.Group {
  const group = new THREE.Group();
  const redMat = new THREE.MeshPhysicalMaterial({
    color: 0xb91c1c,
    roughness: 0.28,
    metalness: 0.65,
    clearcoat: 0.85,
    clearcoatRoughness: 0.18,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.65 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.22, metalness: 0.92 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.2, 16), darkMat);
  base.position.y = 0.1;
  base.castShadow = true;
  group.add(base);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 1.35, 20), redMat);
  body.position.y = 0.85;
  body.castShadow = true;
  group.add(body);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.48, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), redMat);
  dome.position.y = 1.5;
  dome.castShadow = true;
  group.add(dome);

  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.495, 0.495, 0.14, 20),
    new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.5 })
  );
  stripe.position.y = 1.05;
  group.add(stripe);

  const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.24, 10), brassMat);
  valve.position.y = 2.02;
  group.add(valve);

  const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.28, 12, 1, true), darkMat);
  guard.position.y = 2.04;
  group.add(guard);

  return group;
}

// -------------------------------------------------------------
// 24. Golden Samosa Bonus Target
// -------------------------------------------------------------
export function createGoldenSamosa(): THREE.Group {
  const group = new THREE.Group();
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xf5b301,
    emissive: 0xd97706,
    emissiveIntensity: 0.65,
    metalness: 0.82,
    roughness: 0.16,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const samosa = new THREE.Mesh(new THREE.ConeGeometry(1.18, 1.82, 3), goldMat);
  samosa.rotation.z = Math.PI * 0.15;
  samosa.castShadow = true;
  group.add(samosa);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.42, 0.09, 10, 28),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.52, 7.8, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beam.position.y = -2.0;
  group.add(beam);

  return group;
}

// -------------------------------------------------------------
// 25. Festive Indian Mela Arch Gate
// -------------------------------------------------------------
export function createMelaArch(): THREE.Group {
  const group = new THREE.Group();
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.45 });
  const topMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.45 });
  const bulbColors = [0xfef08a, 0x38bdf8, 0xfb7185, 0x4ade80];

  [-6, 6].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 8.5, 1.1), pillarMat);
    pillar.position.set(px, 4.25, 0);
    group.add(pillar);
  });

  const beam = new THREE.Mesh(new THREE.BoxGeometry(14.5, 1.6, 1.4), topMat);
  beam.position.set(0, 8.6, 0);
  group.add(beam);

  for (let i = 0; i < 9; i++) {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 8, 8),
      new THREE.MeshBasicMaterial({ color: bulbColors[i % bulbColors.length] })
    );
    bulb.position.set(-5.6 + i * 1.4, 7.6, 0.8);
    group.add(bulb);
  }

  return group;
}

// Helper: Procedural painted signboard texture for Mela stalls & rides
function makeMelaSignTexture(label: string, bgColor: string, textColor: string = '#ffffff'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 58);
  ctx.fillStyle = textColor;
  ctx.font = 'bold 28px Arial Black, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 33);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// -------------------------------------------------------------
// 26. Giant Indian Mela Ferris Wheel (Bada Jhula!)
// -------------------------------------------------------------
export function createFerrisWheel(): {
  group: THREE.Group;
  wheelGroup: THREE.Group;
  gondolas: THREE.Group[];
} {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, metalness: 0.55, roughness: 0.35 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.42,
    metalness: 0.65,
    roughness: 0.25,
  });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.7, roughness: 0.3 });

  // Heavy base platform + Boarding Fence + Ticket Booth
  const platform = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.75, 10.2), baseMat);
  platform.position.y = 0.37;
  platform.receiveShadow = true;
  group.add(platform);

  // Safety railing around perimeter
  [
    [0, 1.15, 5.0, 12.0, 0.08, 0.08],
    [0, 1.15, -5.0, 12.0, 0.08, 0.08],
    [-6.0, 1.15, 0, 0.08, 0.08, 10.0],
    [6.0, 1.15, 0, 0.08, 0.08, 10.0],
  ].forEach(([rx, ry, rz, rw, rh, rd]) => {
    const r = new THREE.Mesh(new THREE.BoxGeometry(rw, rh, rd), railMat);
    r.position.set(rx, ry, rz);
    group.add(r);
  });

  // Front Ticket Counter & Lit Sign
  const kiosk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 1.6), new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.45 }));
  kiosk.position.set(-4.6, 1.45, 4.2);
  kiosk.castShadow = true;
  group.add(kiosk);
  const signTex = makeMelaSignTexture('BADA JHULA', '#be123c', '#fef08a');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.3, 0.3), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 2.8, 5.1);
  group.add(sign);

  // Twin A-frame support legs + cross struts
  const legGeo = new THREE.CylinderGeometry(0.28, 0.44, 16.5, 10);
  [-2.7, 2.7].forEach((zOff) => {
    const legL = new THREE.Mesh(legGeo, steelMat);
    legL.position.set(-3.4, 7.6, zOff);
    legL.rotation.z = -0.22;
    legL.castShadow = true;
    group.add(legL);

    const legR = new THREE.Mesh(legGeo, steelMat);
    legR.position.set(3.4, 7.6, zOff);
    legR.rotation.z = 0.22;
    legR.castShadow = true;
    group.add(legR);

    const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 5.4, 8), rimMat);
    brace.rotation.z = Math.PI / 2;
    brace.position.set(0, 6.4, zOff);
    group.add(brace);
  });

  // Central hub axle
  const hubY = 14.8;
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 6.4, 14), rimMat);
  axle.rotation.x = Math.PI / 2;
  axle.position.y = hubY;
  group.add(axle);

  // Rotating Wheel Group
  const wheelGroup = new THREE.Group();
  wheelGroup.position.y = hubY;
  group.add(wheelGroup);

  const radius = 11.2;
  const rimGeo = new THREE.TorusGeometry(radius, 0.25, 8, 36);
  const innerRimGeo = new THREE.TorusGeometry(radius * 0.62, 0.15, 6, 28);
  [-1.9, 1.9].forEach((zOff) => {
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.z = zOff;
    wheelGroup.add(rim);

    const innerRim = new THREE.Mesh(innerRimGeo, steelMat);
    innerRim.position.z = zOff;
    wheelGroup.add(innerRim);
  });

  // 24 Glowing Festival LED Bulbs on both rims
  const bulbCols = [0xfef08a, 0x38bdf8, 0xfb7185, 0x4ade80];
  for (let b = 0; b < 24; b++) {
    const ba = (b / 24) * Math.PI * 2;
    const bx = Math.cos(ba) * radius;
    const by = Math.sin(ba) * radius;
    const bMat = new THREE.MeshBasicMaterial({ color: bulbCols[b % bulbCols.length] });
    [-2.18, 2.18].forEach((bz) => {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), bMat);
      bulb.position.set(bx, by, bz);
      wheelGroup.add(bulb);
    });
  }

  const gondolaColors = [0xff006e, 0x06d6a0, 0x38bdf8, 0xfbbf24, 0xa855f7, 0xf97316];
  const gondolas: THREE.Group[] = [];
  const count = 12;

  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2;
    const gx = Math.cos(ang) * radius;
    const gy = Math.sin(ang) * radius;

    // Twin radial spokes
    [-1.9, 1.9].forEach((zOff) => {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, radius, 6), steelMat);
      spoke.position.set(gx * 0.5, gy * 0.5, zOff);
      spoke.rotation.z = ang - Math.PI / 2;
      wheelGroup.add(spoke);
    });

    // Crossbar & hanging gondola cabin
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4.1, 8), rimMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(gx, gy, 0);
    wheelGroup.add(bar);

    const gondola = new THREE.Group();
    gondola.position.set(gx, gy, 0);

    const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.35, 6), steelMat);
    hanger.position.y = -0.68;
    gondola.add(hanger);

    const cabColor = gondolaColors[i % gondolaColors.length];
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 1.1, 2.25),
      new THREE.MeshPhysicalMaterial({ color: cabColor, roughness: 0.25, clearcoat: 0.85 })
    );
    cabin.position.y = -1.85;
    cabin.castShadow = true;
    gondola.add(cabin);

    // Side canopy posts + glowing interior lantern + pagoda roof
    [-0.78, 0.78].forEach((px) => {
      [-0.95, 0.95].forEach((pz) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.95, 6), rimMat);
        post.position.set(px, -1.15, pz);
        gondola.add(post);
      });
    });

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(1.55, 0.65, 4),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.35 })
    );
    roof.position.y = -0.68;
    roof.rotation.y = Math.PI / 4;
    gondola.add(roof);

    wheelGroup.add(gondola);
    gondolas.push(gondola);
  }

  return { group, wheelGroup, gondolas };
}

// -------------------------------------------------------------
// 27. Merry-Go-Round (Chakri Carousel - Scalloped Marquee & Horses)
// -------------------------------------------------------------
export function createMerryGoRound(): {
  group: THREE.Group;
  rotorGroup: THREE.Group;
  horses: THREE.Group[];
} {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.55 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.75, roughness: 0.22 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 7.8, 0.68, 28), baseMat);
  base.position.y = 0.34;
  base.receiveShadow = true;
  group.add(base);

  const rotorGroup = new THREE.Group();
  group.add(rotorGroup);

  const deck = new THREE.Mesh(
    new THREE.CylinderGeometry(6.8, 7.0, 0.35, 28),
    new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.38 })
  );
  deck.position.y = 0.8;
  rotorGroup.add(deck);

  const centerPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, 5.4, 16), goldMat);
  centerPillar.position.y = 3.5;
  rotorGroup.add(centerPillar);

  // Ornate striped marquee skirt + glowing bulbs
  const fascia = new THREE.Mesh(
    new THREE.CylinderGeometry(7.1, 7.1, 0.9, 24, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, side: THREE.DoubleSide })
  );
  fascia.position.y = 5.4;
  rotorGroup.add(fascia);

  const bulbCols = [0xfef08a, 0x38bdf8, 0xfb7185, 0x4ade80];
  for (let b = 0; b < 20; b++) {
    const ba = (b / 20) * Math.PI * 2;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 6, 6),
      new THREE.MeshBasicMaterial({ color: bulbCols[b % bulbCols.length] })
    );
    bulb.position.set(Math.cos(ba) * 7.16, 5.4, Math.sin(ba) * 7.16);
    rotorGroup.add(bulb);
  }

  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(7.3, 2.8, 20),
    new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.38 })
  );
  canopy.position.y = 7.1;
  canopy.castShadow = true;
  rotorGroup.add(canopy);

  const finial = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.6, 8), goldMat);
  finial.position.y = 9.1;
  rotorGroup.add(finial);

  const horseColors = [0xffffff, 0xfb7185, 0x38bdf8, 0xfbbf24, 0x4ade80, 0xf472b6, 0xa78bfa, 0xf97316];
  const horses: THREE.Group[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = 5.0;
    const px = Math.cos(a) * r;
    const pz = Math.sin(a) * r;

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.1, 8), goldMat);
    pole.position.set(px, 3.4, pz);
    rotorGroup.add(pole);

    const horse = new THREE.Group();
    horse.position.set(px, 2.0, pz);
    horse.rotation.y = -a;

    const hMat = new THREE.MeshPhysicalMaterial({ color: horseColors[i % horseColors.length], roughness: 0.28, clearcoat: 0.85 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.56, 1.35), hMat);
    body.castShadow = true;
    horse.add(body);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.72, 0.34), hMat);
    neck.position.set(0, 0.45, 0.48);
    neck.rotation.x = -0.38;
    horse.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.48), hMat);
    head.position.set(0, 0.78, 0.72);
    head.rotation.x = 0.25;
    horse.add(head);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.65, 6), goldMat);
    tail.position.set(0, -0.05, -0.78);
    tail.rotation.x = -0.65;
    horse.add(tail);
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.16, 0.55), goldMat);
    saddle.position.y = 0.28;
    horse.add(saddle);

    rotorGroup.add(horse);
    horses.push(horse);
  }

  return { group, rotorGroup, horses };
}

// -------------------------------------------------------------
// 28. Colombus / Naav Jhula (Polished Dragon Ship Swing)
// -------------------------------------------------------------
export function createPirateSwing(): {
  group: THREE.Group;
  swingPivot: THREE.Group;
} {
  const group = new THREE.Group();
  const legMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.55, roughness: 0.35 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.25 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });

  // Boarding platform & safety rails
  const platform = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.55, 6.8), deckMat);
  platform.position.y = 0.28;
  platform.receiveShadow = true;
  group.add(platform);

  const signTex = makeMelaSignTexture('COLOMBUS NAAV', '#0369a1', '#fef08a');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.35, 0.28), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 2.6, 3.6);
  group.add(sign);

  const pivotY = 12.2;
  const legGeo = new THREE.CylinderGeometry(0.24, 0.38, 13.4, 10);
  [-2.6, 2.6].forEach((zOff) => {
    const l1 = new THREE.Mesh(legGeo, legMat);
    l1.position.set(-3.2, 6.2, zOff);
    l1.rotation.z = -0.25;
    l1.castShadow = true;
    group.add(l1);
    const l2 = new THREE.Mesh(legGeo, legMat);
    l2.position.set(3.2, 6.2, zOff);
    l2.rotation.z = 0.25;
    l2.castShadow = true;
    group.add(l2);
  });

  const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 6.4, 12), goldMat);
  topBar.rotation.x = Math.PI / 2;
  topBar.position.y = pivotY;
  group.add(topBar);

  const swingPivot = new THREE.Group();
  swingPivot.position.y = pivotY;
  group.add(swingPivot);

  [-1.35, 1.35].forEach((zOff) => {
    const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 9.8, 8), goldMat);
    armL.position.set(-1.4, -4.7, zOff);
    armL.rotation.z = -0.25;
    swingPivot.add(armL);
    const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 9.8, 8), goldMat);
    armR.position.set(1.4, -4.7, zOff);
    armR.rotation.z = 0.25;
    swingPivot.add(armR);
  });

  // Detailed multi-section Dragon / Columbus Boat Hull + Passenger Benches + Flag Masts
  const boatMat = new THREE.MeshPhysicalMaterial({ color: 0xe11d48, roughness: 0.28, clearcoat: 0.85 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(8.8, 1.65, 2.85), boatMat);
  hull.position.y = -9.4;
  hull.castShadow = true;
  swingPivot.add(hull);

  // Wooden deck + 6 passenger bench rows + safety bars
  const boatDeck = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.18, 2.5), deckMat);
  boatDeck.position.y = -8.52;
  swingPivot.add(boatDeck);

  for (let s = -3.2; s <= 3.2; s += 1.28) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 2.2), goldMat);
    seat.position.set(s, -8.25, 0);
    swingPivot.add(seat);
  }

  const prowL = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3.4, 4), goldMat);
  prowL.rotation.z = Math.PI / 2;
  prowL.position.set(-5.7, -8.2, 0);
  swingPivot.add(prowL);

  const prowR = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3.4, 4), goldMat);
  prowR.rotation.z = -Math.PI / 2;
  prowR.position.set(5.7, -8.2, 0);
  swingPivot.add(prowR);

  // Central ship mast & festive tricolor pennant
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.2, 8), goldMat);
  mast.position.set(0, -7.2, 0);
  swingPivot.add(mast);
  const sail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.4, 1.8), new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.5 }));
  sail.position.set(0, -6.9, 0);
  swingPivot.add(sail);

  return { group, swingPivot };
}

// -------------------------------------------------------------
// 29. Maut Ka Kuan (Well of Death — 2 Stunt Cars + 2 Stunt Bikes Together!)
// -------------------------------------------------------------
function makeMautStuntCar(colorHex: number): THREE.Group {
  const car = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({ color: colorHex, roughness: 0.22, metalness: 0.35, clearcoat: 0.9 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.85, clearcoat: 1.0 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.25 });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff0033 });

  // Lower boxy hatchback chassis (Maruti 800 vibe!)
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.62, 2.75), bodyMat);
  chassis.position.y = 0.42;
  chassis.castShadow = true;
  car.add(chassis);

  // Upper cabin & windshield
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.52, 1.45), bodyMat);
  cabin.position.set(0, 0.96, -0.15);
  car.add(cabin);
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.44, 1.38), glassMat);
  windshield.position.set(0, 0.96, -0.12);
  car.add(windshield);

  // Stunt driver leaning out wave
  const driver = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 }));
  driver.position.set(0.55, 0.98, 0.15);
  car.add(driver);

  // 4 Wheels + Alloy Rims
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
  const hubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.26, 8);
  [
    [-0.68, 0.32, 0.88],
    [0.68, 0.32, 0.88],
    [-0.68, 0.32, -0.88],
    [0.68, 0.32, -0.88],
  ].forEach(([wx, wy, wz]) => {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, wy, wz);
    car.add(w);
    const hub = new THREE.Mesh(hubGeo, rimMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(wx, wy, wz);
    car.add(hub);
  });

  // Glowing twin headlights & taillights
  [-0.45, 0.45].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.08), headlightMat);
    hl.position.set(hx, 0.46, 1.39);
    car.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.08), tailMat);
    tl.position.set(hx, 0.46, -1.39);
    car.add(tl);
  });

  return car;
}

function makeMautStuntBike(colorHex: number): THREE.Group {
  const bike = new THREE.Group();
  const frameMat = new THREE.MeshPhysicalMaterial({ color: colorHex, metalness: 0.55, roughness: 0.25, clearcoat: 0.85 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.85 });
  const riderMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xd97706, emissiveIntensity: 0.25 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 1.85), frameMat);
  body.position.y = 0.45;
  bike.add(body);

  const fairing = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 6), frameMat);
  fairing.rotation.x = Math.PI / 2;
  fairing.position.set(0, 0.65, 0.85);
  bike.add(fairing);

  const hl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  hl.position.set(0, 0.65, 1.18);
  bike.add(hl);

  const wheelGeo = new THREE.TorusGeometry(0.36, 0.11, 8, 14);
  [0.72, -0.72].forEach((wz) => {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.rotation.y = Math.PI / 2;
    w.position.set(0, 0.36, wz);
    bike.add(w);
  });

  const riderTorso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.65, 0.34), frameMat);
  riderTorso.position.set(0, 0.96, -0.05);
  riderTorso.rotation.x = 0.4;
  bike.add(riderTorso);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 10), riderMat);
  helmet.position.set(0, 1.38, 0.12);
  bike.add(helmet);

  return bike;
}

export function createMautKaKuan(): {
  group: THREE.Group;
  vehicles: Array<{ pivot: THREE.Group; speed: number }>;
} {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 });
  const hoopMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.35 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.45 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.45 });

  // Outer conical/cylindrical wooden arena drum wall (bottom r=7.8 -> top r=10.2, height 7.8)
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(10.2, 7.8, 7.8, 32, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85, side: THREE.DoubleSide })
  );
  wall.position.y = 3.9;
  group.add(wall);

  // Steel reinforcement hoops around drum exterior
  [1.8, 4.4, 7.0].forEach((hy) => {
    const r = 7.8 + (hy / 7.8) * (10.2 - 7.8) + 0.08;
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(r, 0.16, 8, 32), hoopMat);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = hy;
    group.add(hoop);
  });

  const floor = new THREE.Mesh(new THREE.CylinderGeometry(7.8, 7.8, 0.35, 28), woodMat);
  floor.position.y = 0.17;
  floor.receiveShadow = true;
  group.add(floor);

  // Upper spectator gallery ring + safety railing + cheering audience silhouettes
  const gallery = new THREE.Mesh(new THREE.RingGeometry(10.1, 11.7, 32), woodMat);
  gallery.rotation.x = -Math.PI / 2;
  gallery.position.y = 7.75;
  group.add(gallery);

  const topRim = new THREE.Mesh(new THREE.TorusGeometry(10.2, 0.25, 8, 32), trimMat);
  topRim.rotation.x = Math.PI / 2;
  topRim.position.y = 8.45;
  group.add(topRim);

  const specCols = [0xf43f5e, 0x38bdf8, 0xfacc15, 0x22c55e, 0xa855f7, 0xf97316];
  for (let s = 0; s < 10; s++) {
    const sa = (s / 10) * Math.PI * 2 + 0.2;
    const spec = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.3, 1.3, 8),
      new THREE.MeshStandardMaterial({ color: specCols[s % specCols.length], roughness: 0.65 })
    );
    spec.position.set(Math.cos(sa) * 10.9, 8.4, Math.sin(sa) * 10.9);
    group.add(spec);

    if (s % 2 === 0) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      lamp.position.set(Math.cos(sa) * 10.2, 8.85, Math.sin(sa) * 10.2);
      group.add(lamp);
    }
  }

  // Overhead Maut Ka Kuan signboard arch
  const signTex = makeMelaSignTexture('MAUT KA KUAN', '#b91c1c', '#fef08a');
  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 2.1, 0.45),
    new THREE.MeshStandardMaterial({ map: signTex, emissive: 0x220000 })
  );
  signBoard.position.set(0, 9.8, 10.3);
  group.add(signBoard);

  [-4.2, 4.2].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 2.8, 8), goldMat);
    post.position.set(px, 8.7, 10.3);
    group.add(post);
  });

  // 4 Stunt Vehicles (2 Cars + 2 Bikes) orbiting simultaneously on the wall!
  const vehicleSpecs: Array<{
    type: 'car' | 'bike';
    color: number;
    y: number;
    angle: number;
    speed: number;
  }> = [
    { type: 'car', color: 0xef4444, y: 3.6, angle: 0, speed: 3.05 },
    { type: 'car', color: 0x38bdf8, y: 5.5, angle: Math.PI * 0.9, speed: 2.5 },
    { type: 'bike', color: 0xfacc15, y: 2.35, angle: Math.PI * 0.45, speed: 4.15 },
    { type: 'bike', color: 0x22c55e, y: 4.65, angle: Math.PI * 1.45, speed: 3.65 },
  ];

  const vehicles: Array<{ pivot: THREE.Group; speed: number }> = [];
  vehicleSpecs.forEach((vs) => {
    const pivot = new THREE.Group();
    pivot.rotation.y = vs.angle;
    group.add(pivot);

    // Wall radius at height vs.y (linear interpolation 7.8 -> 10.2)
    const wallR = 7.8 + (vs.y / 7.8) * (10.2 - 7.8) - 0.32;
    const mesh = vs.type === 'car' ? makeMautStuntCar(vs.color) : makeMautStuntBike(vs.color);
    mesh.position.set(wallR, vs.y, 0);
    // Bank ~72 degrees inward against the wooden wall!
    mesh.rotation.z = Math.PI / 2.35;
    pivot.add(mesh);

    vehicles.push({ pivot, speed: vs.speed });
  });

  return { group, vehicles };
}

// -------------------------------------------------------------
// 30. Indian Mela Mithai Stall (Jalebi, Gulab Jamun, Rasgulla, Barfi, Chaat, Kulfi)
// -------------------------------------------------------------
export function createMithaiStall(label: string, accentColorHex: number): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });
  const counterMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 });
  const roofMat = new THREE.MeshStandardMaterial({ color: accentColorHex, roughness: 0.5 });

  // Stall counter
  const counter = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.35, 2.4), counterMat);
  counter.position.set(0, 0.68, 0.3);
  group.add(counter);

  // Back wall
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(5.8, 3.6, 0.25), woodMat);
  backWall.position.set(0, 1.8, -1.3);
  group.add(backWall);

  // Corner poles + awning canopy
  [-2.7, 2.7].forEach((px) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.8, 8), woodMat);
    pole.position.set(px, 1.9, 1.35);
    group.add(pole);
  });

  const awning = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.3, 3.6), roofMat);
  awning.position.set(0, 3.7, 0.15);
  awning.rotation.x = 0.16;
  group.add(awning);

  // Painted signboard
  const bgCss = `#${new THREE.Color(accentColorHex).getHexString()}`;
  const signTex = makeMelaSignTexture(label, bgCss, '#ffffff');
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 1.0, 0.18),
    new THREE.MeshBasicMaterial({ map: signTex })
  );
  sign.position.set(0, 4.35, 1.35);
  group.add(sign);

  // 3D Mithai Trays & Sweet Pyramids on the counter
  const trayMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.75, roughness: 0.2 });
  const sweetColors = [0xf97316, 0x7c2d12, 0xf8fafc, 0xfde047, 0xec4899];
  [-1.5, 0, 1.5].forEach((tx, idx) => {
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.56, 0.1, 14), trayMat);
    tray.position.set(tx, 1.41, 0.35);
    group.add(tray);

    const sweetMat = new THREE.MeshStandardMaterial({
      color: sweetColors[(idx + label.length) % sweetColors.length],
      roughness: 0.35,
    });
    for (let s = 0; s < 4; s++) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), sweetMat);
      const a = (s / 3) * Math.PI * 2;
      ball.position.set(
        tx + (s === 3 ? 0 : Math.cos(a) * 0.22),
        1.56 + (s === 3 ? 0.24 : 0),
        0.35 + (s === 3 ? 0 : Math.sin(a) * 0.22)
      );
      group.add(ball);
    }
  });

  return group;
}

// -------------------------------------------------------------
// 31. Mela Activity Booth (Balloon Shoot, Ring Toss, Magic Show)
// -------------------------------------------------------------
export function createMelaActivityBooth(
  title: string,
  kind: 'balloon' | 'ring' | 'magic'
): THREE.Group {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
  const colorHex = kind === 'balloon' ? '#db2777' : kind === 'ring' ? '#0284c7' : '#7c3aed';

  const base = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.1, 3.0), frameMat);
  base.position.set(0, 0.55, 0);
  group.add(base);

  const backdrop = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 4.2, 0.3),
    new THREE.MeshStandardMaterial({ color: kind === 'magic' ? 0x312e81 : 0x0f172a, roughness: 0.7 })
  );
  backdrop.position.set(0, 2.6, -1.35);
  group.add(backdrop);

  const signTex = makeMelaSignTexture(title, colorHex, '#ffd166');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.15, 0.2), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 4.9, -1.1);
  group.add(sign);

  if (kind === 'balloon') {
    const bCols = [0xef4444, 0xfacc15, 0x22c55e, 0x38bdf8, 0xa855f7];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 5; c++) {
        const b = new THREE.Mesh(
          new THREE.SphereGeometry(0.32, 8, 8),
          new THREE.MeshStandardMaterial({ color: bCols[(r + c) % bCols.length], roughness: 0.25 })
        );
        b.position.set(-2.0 + c * 1.0, 2.2 + r * 1.0, -1.05);
        group.add(b);
      }
    }
  } else if (kind === 'ring') {
    const pegMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.5, roughness: 0.3 });
    for (let i = 0; i < 6; i++) {
      const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.7, 8), pegMat);
      peg.position.set(-2.0 + i * 0.8, 1.45, 0.2);
      group.add(peg);
    }
  } else {
    const hat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 0.9, 12),
      new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.3 })
    );
    hat.position.set(0, 1.65, 0);
    group.add(hat);
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 0.08, 14),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3 })
    );
    brim.position.set(0, 1.2, 0);
    group.add(brim);
  }

  return group;
}

// -------------------------------------------------------------
// 32. Floating 3D Mela Balloon
// -------------------------------------------------------------
export function createFloatingBalloon(colorHex: number): THREE.Group {
  const group = new THREE.Group();
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.75, 10, 10),
    new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.22, metalness: 0.1 })
  );
  sphere.scale.y = 1.18;
  group.add(sphere);

  const str = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 2.2, 4),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc })
  );
  str.position.y = -1.7;
  group.add(str);
  return group;
}

// -------------------------------------------------------------
// 33. Fluffy 3D Sky Cloud (Badal Hazard)
// -------------------------------------------------------------
export function createSkyCloud(isStormy: boolean = false): THREE.Group {
  const group = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: isStormy ? 0x64748b : 0xfaf7f2,
    roughness: 0.96,
    metalness: 0.0,
    transparent: true,
    opacity: isStormy ? 0.92 : 0.86,
  });

  const puffs = [
    { x: 0, y: 0.35, z: 0, r: 1.4 },
    { x: -1.18, y: 0.05, z: 0.15, r: 1.08 },
    { x: 1.24, y: 0.08, z: -0.1, r: 1.12 },
    { x: -0.45, y: 0.22, z: 0.88, r: 0.94 },
    { x: 0.48, y: 0.2, z: -0.82, r: 0.9 },
    { x: 0.15, y: 0.62, z: 0.12, r: 0.88 },
  ];
  puffs.forEach((p) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(p.r, 14, 12), cloudMat);
    m.position.set(p.x, p.y, p.z);
    m.scale.y = 0.64;
    group.add(m);
  });

  return group;
}

// -------------------------------------------------------------
// 34. Animated 3D Flying Bird (Pakshi Hazard)
// -------------------------------------------------------------
export function createFlyingBird(): THREE.Group {
  const group = new THREE.Group();
  const bodyColor = Math.random() > 0.5 ? 0x1e293b : 0x7c2d12;
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.65 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
  const beakMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 8), bodyMat);
  body.scale.set(0.95, 0.75, 1.55);
  group.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), bodyMat);
  head.position.set(0, 0.18, 0.56);
  group.add(head);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.28, 6), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.15, 0.82);
  group.add(beak);

  const wingGeo = new THREE.BoxGeometry(1.15, 0.08, 0.42);
  const wingLPivot = new THREE.Group();
  wingLPivot.name = 'wingL';
  wingLPivot.position.set(-0.22, 0.1, 0.05);
  const wingLMesh = new THREE.Mesh(wingGeo, wingMat);
  wingLMesh.position.x = -0.58;
  wingLPivot.add(wingLMesh);
  group.add(wingLPivot);

  const wingRPivot = new THREE.Group();
  wingRPivot.name = 'wingR';
  wingRPivot.position.set(0.22, 0.1, 0.05);
  const wingRMesh = new THREE.Mesh(wingGeo, wingMat);
  wingRMesh.position.x = 0.58;
  wingRPivot.add(wingRMesh);
  group.add(wingRPivot);

  return group;
}

// -------------------------------------------------------------
// 35. Break Dance Ride (Tilted Spinning Turntable + 4 Spider Clusters)
// -------------------------------------------------------------
export function createBreakDanceRide(): {
  group: THREE.Group;
  turntable: THREE.Group;
  clusters: THREE.Group[];
  cars: THREE.Group[];
} {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e1b4b, metalness: 0.5, roughness: 0.45 });
  const neonPink = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 0.65, roughness: 0.3 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.22 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 9.2, 0.7, 28), baseMat);
  base.position.y = 0.35;
  base.receiveShadow = true;
  group.add(base);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(8.8, 0.18, 8, 36), neonPink);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.72;
  group.add(rim);

  // Perimeter LED festival bulbs + safety guardrail posts
  const bdBulbs = [0xfef08a, 0x38bdf8, 0xf43f5e, 0x4ade80];
  for (let b = 0; b < 20; b++) {
    const ba = (b / 20) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 6), goldMat);
    post.position.set(Math.cos(ba) * 9.0, 0.85, Math.sin(ba) * 9.0);
    group.add(post);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), new THREE.MeshBasicMaterial({ color: bdBulbs[b % 4] }));
    bulb.position.set(Math.cos(ba) * 8.85, 0.88, Math.sin(ba) * 8.85);
    group.add(bulb);
  }

  const tiltGroup = new THREE.Group();
  tiltGroup.position.y = 0.85;
  tiltGroup.rotation.x = 0.1;
  group.add(tiltGroup);

  const turntable = new THREE.Group();
  tiltGroup.add(turntable);

  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(7.8, 7.9, 0.32, 28),
    new THREE.MeshPhysicalMaterial({ color: 0x312e81, metalness: 0.7, roughness: 0.22, clearcoat: 0.8 })
  );
  disc.receiveShadow = true;
  turntable.add(disc);

  const centerCone = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.8, 16), goldMat);
  centerCone.position.y = 1.5;
  turntable.add(centerCone);
  const discoStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), neonPink);
  discoStar.position.y = 3.2;
  turntable.add(discoStar);

  const signTex = makeMelaSignTexture('BREAK DANCE', '#be185d', '#fef08a');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.4, 0.3), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 5.2, -8.5);
  group.add(sign);

  const carColors = [0xef4444, 0x22c55e, 0x38bdf8, 0xfacc15, 0xa855f7, 0xf97316];
  const clusters: THREE.Group[] = [];
  const cars: THREE.Group[] = [];

  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const cluster = new THREE.Group();
    cluster.position.set(Math.cos(ang) * 4.5, 0.35, Math.sin(ang) * 4.5);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.45, 12), goldMat);
    cluster.add(hub);

    for (let j = 0; j < 3; j++) {
      const ca = (j / 3) * Math.PI * 2;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 1.9), goldMat);
      arm.position.set(Math.cos(ca) * 0.95, 0.1, Math.sin(ca) * 0.95);
      arm.rotation.y = -ca + Math.PI / 2;
      cluster.add(arm);

      const car = new THREE.Group();
      car.position.set(Math.cos(ca) * 1.95, 0.45, Math.sin(ca) * 1.95);
      const pod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.75, 0.62, 0.68, 14),
        new THREE.MeshPhysicalMaterial({ color: carColors[(i + j) % carColors.length], roughness: 0.22, clearcoat: 0.9 })
      );
      pod.castShadow = true;
      car.add(pod);
      // High-back sports backrest + lap safety bar
      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.65, 0.22), baseMat);
      seatBack.position.set(0, 0.48, -0.48);
      car.add(seatBack);
      const lapBar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.08), goldMat);
      lapBar.position.set(0, 0.35, 0.22);
      car.add(lapBar);
      cluster.add(car);
      cars.push(car);
    }
    turntable.add(cluster);
    clusters.push(cluster);
  }

  return { group, turntable, clusters, cars };
}

// -------------------------------------------------------------
// 36. Dragon Coaster / Caterpillar Ride (Elevated Track + Moving Train)
// -------------------------------------------------------------
export function createDragonCoaster(): {
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  cars: THREE.Group[];
} {
  const group = new THREE.Group();
  const pts: THREE.Vector3[] = [];
  const segs = 16;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const rx = 10.5 + Math.cos(a * 2) * 1.4;
    const rz = 7.4;
    const ry = 2.6 + Math.sin(a * 2) * 1.65 + (Math.cos(a) > 0.3 ? 1.1 : 0);
    pts.push(new THREE.Vector3(Math.cos(a) * rx, ry, Math.sin(a) * rz));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);

  const trackMat = new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.65, roughness: 0.3 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.55, roughness: 0.35 });
  const tieMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 });
  const track = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.24, 8, true), trackMat);
  track.castShadow = true;
  group.add(track);

  // Track crosstie sleepers & diagonal brace legs along track
  for (let i = 0; i < 36; i++) {
    const u = i / 36;
    const p = curve.getPointAt(u);
    const tan = curve.getTangentAt(u);
    const tie = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 0.26), tieMat);
    tie.position.set(p.x, p.y - 0.16, p.z);
    tie.lookAt(p.x + tan.x, p.y - 0.16 + tan.y, p.z + tan.z);
    group.add(tie);
  }
  for (let i = 0; i < 12; i++) {
    const p = curve.getPointAt(i / 12);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, p.y, 8), pillarMat);
    col.position.set(p.x, p.y * 0.5, p.z);
    col.castShadow = true;
    group.add(col);
  }

  const signTex = makeMelaSignTexture('DRAGON COASTER', '#15803d', '#fef08a');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.5, 0.3), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 6.2, -8.5);
  group.add(sign);

  // 5 Articulated Dragon Train Cars with Dorsal Fins & Crest
  const cars: THREE.Group[] = [];
  const scaleColors = [0x16a34a, 0x22c55e, 0xfacc15, 0x22c55e, 0x16a34a];
  for (let c = 0; c < 5; c++) {
    const car = new THREE.Group();
    const carMat = new THREE.MeshPhysicalMaterial({
      color: scaleColors[c],
      roughness: 0.25,
      clearcoat: 0.85,
    });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.85, 1.75), carMat);
    hull.position.y = 0.45;
    hull.castShadow = true;
    car.add(hull);

    // Dorsal spine spike on each coach
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 4), pillarMat);
    spike.position.set(0, 1.05, 0);
    car.add(spike);

    if (c === 0) {
      // Fierce Dragon Head + Horns + Fangs!
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.66, 1.25, 8), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.32 }));
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, 0.6, 1.28);
      car.add(snout);
      [-0.35, 0.35].forEach((ex) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
        eye.position.set(ex, 0.88, 0.92);
        car.add(eye);
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.55, 6), pillarMat);
        horn.position.set(ex * 1.1, 1.22, 0.35);
        horn.rotation.x = -0.35;
        car.add(horn);
      });
    }
    group.add(car);
    cars.push(car);
  }

  return { group, curve, cars };
}

// -------------------------------------------------------------
// 37. Ranger / Frisbee Pendulum Ride
// -------------------------------------------------------------
export function createRangerPendulum(): {
  group: THREE.Group;
  armPivot: THREE.Group;
  gondolaDisc: THREE.Group;
} {
  const group = new THREE.Group();
  const legMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, metalness: 0.55, roughness: 0.35 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xbe123c, emissiveIntensity: 0.3, roughness: 0.35 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.25 });

  const basePad = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.45, 7.6), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 }));
  basePad.position.y = 0.22;
  group.add(basePad);

  const pivotY = 14.5;
  const legGeo = new THREE.CylinderGeometry(0.28, 0.44, 15.6, 10);
  [-2.6, 2.6].forEach((zOff) => {
    const l1 = new THREE.Mesh(legGeo, legMat);
    l1.position.set(-3.4, 7.2, zOff);
    l1.rotation.z = -0.22;
    l1.castShadow = true;
    group.add(l1);
    const l2 = new THREE.Mesh(legGeo, legMat);
    l2.position.set(3.4, 7.2, zOff);
    l2.rotation.z = 0.22;
    l2.castShadow = true;
    group.add(l2);
    const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 5.2, 8), goldMat);
    brace.rotation.z = Math.PI / 2;
    brace.position.set(0, 7.5, zOff);
    group.add(brace);
  });

  const signTex = makeMelaSignTexture('RANGER PENDULUM', '#0369a1', '#fef08a');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.3, 0.28), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 16.0, 2.8);
  group.add(sign);

  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 6.2, 12), goldMat);
  axle.rotation.x = Math.PI / 2;
  axle.position.y = pivotY;
  group.add(axle);

  const armPivot = new THREE.Group();
  armPivot.position.y = pivotY;
  group.add(armPivot);

  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 11.2, 10), accentMat);
  boom.position.y = -5.5;
  boom.castShadow = true;
  armPivot.add(boom);

  const counterWeight = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.45, 1.65), goldMat);
  counterWeight.position.y = 2.6;
  armPivot.add(counterWeight);

  const gondolaDisc = new THREE.Group();
  gondolaDisc.position.y = -11.0;
  armPivot.add(gondolaDisc);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.95, 0.42, 10, 28), goldMat);
  ring.rotation.x = Math.PI / 2;
  ring.castShadow = true;
  gondolaDisc.add(ring);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const seat = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.72, 0.55),
      new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0xf43f5e : 0x38bdf8, roughness: 0.4 })
    );
    seat.position.set(Math.cos(a) * 2.95, -0.35, Math.sin(a) * 2.95);
    seat.rotation.y = -a;
    gondolaDisc.add(seat);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xfef08a : 0x38bdf8 }));
    bulb.position.set(Math.cos(a) * 3.35, 0.15, Math.sin(a) * 3.35);
    gondolaDisc.add(bulb);
  }

  return { group, armPivot, gondolaDisc };
}

// -------------------------------------------------------------
// 38. Drop Tower / Tower Jhula (24m Lattice Mast + Dropping Ring)
// -------------------------------------------------------------
export function createDropTower(): {
  group: THREE.Group;
  carriage: THREE.Group;
} {
  const group = new THREE.Group();
  const towerMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.75, roughness: 0.25 });
  const neonMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.9 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.0, 0.85, 20), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 }));
  base.position.y = 0.42;
  group.add(base);

  // 4-Column open steel lattice mast + guide rails
  [
    [-0.65, -0.65], [0.65, -0.65], [-0.65, 0.65], [0.65, 0.65],
  ].forEach(([cx, cz]) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 23.2, 8), towerMat);
    col.position.set(cx, 12.0, cz);
    col.castShadow = true;
    group.add(col);
  });

  // Decorative glowing rings + truss cross-struts along mast
  for (let y = 3; y <= 22; y += 3.2) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.16, 1.48), neonMat);
    band.position.y = y;
    group.add(band);
  }

  const crown = new THREE.Mesh(new THREE.OctahedronGeometry(1.5, 0), neonMat);
  crown.position.y = 24.4;
  group.add(crown);

  const signTex = makeMelaSignTexture('DROP TOWER', '#7c2d12', '#fef08a');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.3, 0.3), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 22.8, 1.2);
  group.add(sign);

  const carriage = new THREE.Group();
  carriage.position.y = 4.0;
  group.add(carriage);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(2.35, 0.38, 10, 24),
    new THREE.MeshPhysicalMaterial({ color: 0xdc2626, roughness: 0.22, clearcoat: 0.85 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.castShadow = true;
  carriage.add(ring);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.82, 0.55), neonMat);
    seat.position.set(Math.cos(a) * 2.6, 0.1, Math.sin(a) * 2.6);
    seat.rotation.y = -a;
    carriage.add(seat);
  }

  return { group, carriage };
}

// -------------------------------------------------------------
// 39. Wave Swinger / Hawa Jhula (Chair-O-Planes)
// -------------------------------------------------------------
export function createWaveSwinger(): {
  group: THREE.Group;
  canopyGroup: THREE.Group;
  chairs: THREE.Group[];
} {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.55 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.75, roughness: 0.25 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.8, 0.65, 24), baseMat);
  base.position.y = 0.32;
  group.add(base);

  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.45, 7.2, 16), goldMat);
  pillar.position.y = 4.0;
  pillar.castShadow = true;
  group.add(pillar);

  const tilt = new THREE.Group();
  tilt.position.y = 7.6;
  tilt.rotation.z = 0.12;
  group.add(tilt);

  const canopyGroup = new THREE.Group();
  tilt.add(canopyGroup);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 5.2, 1.15, 24), new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.4 }));
  canopyGroup.add(rim);

  const wsBulbs = [0xfef08a, 0x38bdf8, 0xfb7185, 0x4ade80];
  for (let b = 0; b < 18; b++) {
    const ba = (b / 18) * Math.PI * 2;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 6), new THREE.MeshBasicMaterial({ color: wsBulbs[b % 4] }));
    bulb.position.set(Math.cos(ba) * 5.85, 0, Math.sin(ba) * 5.85);
    canopyGroup.add(bulb);
  }

  const dome = new THREE.Mesh(new THREE.ConeGeometry(5.8, 2.2, 24), goldMat);
  dome.position.y = 1.65;
  dome.castShadow = true;
  canopyGroup.add(dome);

  const chairs: THREE.Group[] = [];
  const chairCols = [0x38bdf8, 0xfacc15, 0x4ade80, 0xfb7185, 0xa855f7, 0xf97316];
  const chainMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.25 });

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(a) * 5.0, -0.35, Math.sin(a) * 5.0);
    pivot.rotation.y = -a;

    [-0.26, 0.26].forEach((cz) => {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 4.2, 6), chainMat);
      chain.position.set(0, -2.1, cz);
      pivot.add(chain);
    });

    const cMat = new THREE.MeshPhysicalMaterial({ color: chairCols[i % chairCols.length], roughness: 0.3, clearcoat: 0.8 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.62), cMat);
    seat.position.y = -4.2;
    seat.castShadow = true;
    pivot.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.68, 0.58), cMat);
    back.position.set(-0.26, -3.9, 0);
    pivot.add(back);

    canopyGroup.add(pivot);
    chairs.push(pivot);
  }

  return { group, canopyGroup, chairs };
}

// -------------------------------------------------------------
// 40. Monster / Octopus Ride (6 Articulated Sweeping Arms + Twin Pods)
// -------------------------------------------------------------
export function createOctopusRide(): {
  group: THREE.Group;
  rotor: THREE.Group;
  arms: THREE.Group[];
  pods: THREE.Group[];
} {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.65 });
  const bodyMat = new THREE.MeshPhysicalMaterial({ color: 0x9333ea, roughness: 0.25, clearcoat: 0.85 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 0.6, 24), baseMat);
  base.position.y = 0.3;
  group.add(base);

  const rotor = new THREE.Group();
  rotor.position.y = 1.6;
  group.add(rotor);

  // Grinning Purple Octopus Head Dome + Crown + Eyes
  const head = new THREE.Mesh(new THREE.SphereGeometry(2.15, 20, 14), bodyMat);
  head.position.y = 1.5;
  head.castShadow = true;
  rotor.add(head);

  const crown = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.3, 6), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.25 }));
  crown.position.y = 3.85;
  rotor.add(crown);

  [-0.75, 0.75].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    eye.position.set(ex, 1.85, 1.84);
    rotor.add(eye);
  });

  const arms: THREE.Group[] = [];
  const pods: THREE.Group[] = [];
  const podCols = [0xf43f5e, 0x22c55e, 0x38bdf8, 0xfacc15, 0xf97316, 0xec4899];

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const armHolder = new THREE.Group();
    armHolder.rotation.y = a;

    const armPivot = new THREE.Group();
    armPivot.position.set(1.5, 0.2, 0);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 6.2, 10), bodyMat);
    beam.rotation.z = Math.PI / 2;
    beam.position.x = 3.1;
    beam.castShadow = true;
    armPivot.add(beam);

    const podGroup = new THREE.Group();
    podGroup.position.set(6.2, 0.2, 0);
    const podMat = new THREE.MeshPhysicalMaterial({ color: podCols[i % podCols.length], roughness: 0.22, clearcoat: 0.85 });
    [-0.95, 0.95].forEach((pz) => {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.62, 0.78, 14), podMat);
      pod.position.z = pz;
      pod.castShadow = true;
      podGroup.add(pod);
    });
    armPivot.add(podGroup);
    armHolder.add(armPivot);
    rotor.add(armHolder);

    arms.push(armPivot);
    pods.push(podGroup);
  }

  return { group, rotor, arms, pods };
}

// -------------------------------------------------------------
// 41. Tora-Tora Ride (Twin Tilting Sweeping Booms + Caged Gondolas)
// -------------------------------------------------------------
export function createToraToraRide(): {
  group: THREE.Group;
  rotor: THREE.Group;
  armGroup: THREE.Group;
} {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
  const neonOrange = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.45, metalness: 0.6, roughness: 0.3 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.2, 0.6, 20), baseMat);
  base.position.y = 0.3;
  group.add(base);

  const signTex = makeMelaSignTexture('TORA - TORA', '#c2410c', '#fef08a');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.35, 0.28), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 5.8, -7.2);
  group.add(sign);

  const rotor = new THREE.Group();
  rotor.position.y = 2.4;
  group.add(rotor);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.95, 4.2, 12), chromeMat);
  rotor.add(mast);

  const armGroup = new THREE.Group();
  armGroup.position.y = 1.6;
  rotor.add(armGroup);

  const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 11.4, 10), neonOrange);
  crossbar.rotation.z = Math.PI / 2;
  crossbar.castShadow = true;
  armGroup.add(crossbar);

  [-5.6, 5.6].forEach((bx, idx) => {
    const cage = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 1.5, 3.0),
      new THREE.MeshPhysicalMaterial({ color: idx === 0 ? 0xe11d48 : 0x0284c7, roughness: 0.25, clearcoat: 0.85 })
    );
    cage.position.set(bx, -0.4, 0);
    cage.castShadow = true;
    armGroup.add(cage);

    const rollBar = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.08, 6, 12), chromeMat);
    rollBar.position.set(bx, 0.35, 0);
    armGroup.add(rollBar);
  });

  return { group, rotor, armGroup };
}

// -------------------------------------------------------------
// 42. Bumper Cars Arena (Dodgems / Dancing Car Pavilion)
// -------------------------------------------------------------
export function createBumperCarsArena(): {
  group: THREE.Group;
  cars: Array<{ mesh: THREE.Group; x: number; z: number; vx: number; vz: number }>;
} {
  const group = new THREE.Group();
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.78, roughness: 0.18 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.42 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.55, roughness: 0.3 });

  // Steel oval bumper rink floor
  const floor = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.45, 11.6), floorMat);
  floor.position.y = 0.22;
  floor.receiveShadow = true;
  group.add(floor);

  // Bumper rails
  const railMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.45 });
  [
    [0, 0.65, -5.7, 15.2, 0.55, 0.3],
    [0, 0.65, 5.7, 15.2, 0.55, 0.3],
    [-7.5, 0.65, 0, 0.3, 0.55, 11.6],
    [7.5, 0.65, 0, 0.3, 0.55, 11.6],
  ].forEach(([rx, ry, rz, rw, rh, rd]) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(rw, rh, rd), railMat);
    rail.position.set(rx, ry, rz);
    group.add(rail);
  });

  // Pavilion corner posts & lit canopy roof
  [
    [-7.2, -5.4], [7.2, -5.4], [-7.2, 5.4], [7.2, 5.4],
  ].forEach(([px, pz]) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 4.6, 8), goldMat);
    post.position.set(px, 2.5, pz);
    group.add(post);
  });

  const roof = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.6, 12.0), canopyMat);
  roof.position.y = 4.95;
  roof.castShadow = true;
  group.add(roof);

  const signTex = makeMelaSignTexture('DANCING BUMPER CAR', '#6d28d9', '#fef08a');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(8.8, 1.35, 0.25), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 5.8, 6.0);
  group.add(sign);

  const carCols = [0xef4444, 0x38bdf8, 0xfacc15, 0x22c55e, 0xf97316, 0xec4899, 0xa855f7, 0x14b8a6];
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.92 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.2 });

  const cars: Array<{ mesh: THREE.Group; x: number; z: number; vx: number; vz: number }> = [];
  for (let i = 0; i < 8; i++) {
    const c = new THREE.Group();
    const bumperRing = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.19, 8, 16), rubberMat);
    bumperRing.rotation.x = Math.PI / 2;
    bumperRing.position.y = 0.22;
    c.add(bumperRing);

    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.74, 0.56, 14),
      new THREE.MeshPhysicalMaterial({ color: carCols[i], roughness: 0.2, clearcoat: 0.92 })
    );
    body.position.y = 0.46;
    c.add(body);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.16), rubberMat);
    seat.position.set(0, 0.85, -0.35);
    c.add(seat);

    [-0.28, 0.28].forEach((hx) => {
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      hl.position.set(hx, 0.48, 0.65);
      c.add(hl);
    });

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 4.1, 6), poleMat);
    pole.position.set(0, 2.55, -0.32);
    c.add(pole);

    const cx = ((i % 4) - 1.5) * 3.1;
    const cz = (Math.floor(i / 4) - 0.5) * 4.4;
    c.position.set(cx, 0.45, cz);
    group.add(c);

    const ang = i * 1.1 + 0.5;
    cars.push({ mesh: c, x: cx, z: cz, vx: Math.cos(ang) * 4.5, vz: Math.sin(ang) * 4.2 });
  }

  return { group, cars };
}

// -------------------------------------------------------------
// 43. Disco Ride (U-Shaped Half-Pipe + Spinning Disco Disc)
// -------------------------------------------------------------
export function createDiscoRide(): {
  group: THREE.Group;
  carriage: THREE.Group;
  disc: THREE.Group;
} {
  const group = new THREE.Group();
  const trackMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, metalness: 0.65, roughness: 0.3 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.5, roughness: 0.35 });

  // U-shaped half-pipe rails
  const pts: THREE.Vector3[] = [];
  for (let i = -8; i <= 8; i++) {
    const x = i * 1.05;
    const y = 0.95 + Math.pow(x / 8.4, 2) * 5.8;
    pts.push(new THREE.Vector3(x, y, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  [-0.9, 0.9].forEach((zOff) => {
    const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.22, 8, false), trackMat);
    rail.position.z = zOff;
    rail.castShadow = true;
    group.add(rail);
  });

  [-7.5, -4, 0, 4, 7.5].forEach((px) => {
    const py = 0.95 + Math.pow(px / 8.4, 2) * 5.8;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, py, 8), pillarMat);
    post.position.set(px, py * 0.5, 0);
    group.add(post);
  });

  const signTex = makeMelaSignTexture('DISCO JHULA', '#db2777', '#fef08a');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.3, 0.25), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 8.2, 0);
  group.add(sign);

  const carriage = new THREE.Group();
  group.add(carriage);

  const disc = new THREE.Group();
  carriage.add(disc);

  const plate = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 2.8, 0.42, 20),
    new THREE.MeshPhysicalMaterial({ color: 0xfacc15, metalness: 0.75, roughness: 0.2, clearcoat: 0.9 })
  );
  plate.position.y = 0.65;
  plate.castShadow = true;
  disc.add(plate);

  for (let s = 0; s < 8; s++) {
    const sa = (s / 8) * Math.PI * 2;
    const seat = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.62, 0.45),
      new THREE.MeshStandardMaterial({ color: s % 2 === 0 ? 0xe11d48 : 0x38bdf8, roughness: 0.4 })
    );
    seat.position.set(Math.cos(sa) * 2.15, 1.12, Math.sin(sa) * 2.15);
    seat.rotation.y = -sa + Math.PI / 2;
    disc.add(seat);
  }

  const discoBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.68, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.98, roughness: 0.08, emissive: 0x38bdf8, emissiveIntensity: 0.42 })
  );
  discoBall.position.y = 2.05;
  disc.add(discoBall);

  return { group, carriage, disc };
}

// -------------------------------------------------------------
// 44. Bhoot Bangla / Haunted House (Mirror Maze + Moving Ghosts)
// -------------------------------------------------------------
export function createHauntedHouse(): {
  group: THREE.Group;
  ghosts: THREE.Group[];
  eyes: THREE.MeshBasicMaterial;
} {
  const group = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e1b2e, roughness: 0.88 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x31102f, roughness: 0.78 });
  const eyes = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xa855f7 });

  const mainHall = new THREE.Mesh(new THREE.BoxGeometry(10.5, 6.2, 8.2), wallMat);
  mainHall.position.y = 3.1;
  mainHall.castShadow = true;
  mainHall.receiveShadow = true;
  group.add(mainHall);

  // Twin crooked gothic turrets
  [-4.6, 4.6].forEach((tx, idx) => {
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.7, 9.2, 8), wallMat);
    turret.position.set(tx, 4.6, 2.8);
    turret.rotation.z = idx === 0 ? 0.06 : -0.06;
    turret.castShadow = true;
    group.add(turret);

    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.1, 3.8, 8), roofMat);
    spire.position.set(tx + (idx === 0 ? -0.25 : 0.25), 11.0, 2.8);
    spire.castShadow = true;
    group.add(spire);
  });

  // Giant Scary Skull Entrance Arch + Glowing Green Eyes
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 1.2, 16), wallMat);
  arch.rotation.x = Math.PI / 2;
  arch.position.set(0, 2.6, 4.3);
  group.add(arch);

  const doorway = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.6, 0.35), new THREE.MeshBasicMaterial({ color: 0x030712 }));
  doorway.position.set(0, 1.8, 4.18);
  group.add(doorway);

  [-0.95, 0.95].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), eyes);
    eye.position.set(ex, 5.2, 4.2);
    group.add(eye);
  });

  // Glowing jack-o'-lantern torches & crooked graveyard fence
  const torchMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  [-2.6, 2.6].forEach((fx) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.1, 8), wallMat);
    post.position.set(fx, 1.05, 5.1);
    group.add(post);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), torchMat);
    lantern.position.set(fx, 2.2, 5.1);
    group.add(lantern);
  });

  const signTex = makeMelaSignTexture('BHOOT BANGLA', '#3b0764', '#4ade80');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.5, 0.3), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 7.2, 4.35);
  group.add(sign);

  // Orbiting glowing ghosts outside Bhoot Bangla
  const ghosts: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const shroud = new THREE.Mesh(
      new THREE.ConeGeometry(0.65, 1.5, 10),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: i % 2 === 0 ? 0x22c55e : 0xa855f7, emissiveIntensity: 0.7, transparent: true, opacity: 0.85 })
    );
    g.add(shroud);
    const gHead = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), emberMat);
    gHead.position.y = 0.78;
    g.add(gHead);
    group.add(g);
    ghosts.push(g);
  }

  return { group, ghosts, eyes };
}

// -------------------------------------------------------------
// 45. Chhoti Railgadi / Toy Train Loop
// -------------------------------------------------------------
export function createToyTrainRide(): {
  group: THREE.Group;
  trainPivot: THREE.Group;
  bogies: THREE.Group[];
} {
  const group = new THREE.Group();
  const radius = 8.4;
  const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.3 });
  const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });

  [radius - 0.55, radius + 0.55].forEach((r) => {
    const rail = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 6, 48), railMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.y = 0.14;
    group.add(rail);
  });

  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const tie = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.24), sleeperMat);
    tie.position.set(Math.cos(a) * radius, 0.06, Math.sin(a) * radius);
    tie.rotation.y = -a;
    group.add(tie);
  }

  const signTex = makeMelaSignTexture('CHHOTI RAILGADI', '#0369a1', '#fef08a');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.3, 0.25), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 3.6, 0);
  group.add(sign);
  const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.4, 8), sleeperMat);
  signPost.position.y = 1.7;
  group.add(signPost);

  const trainPivot = new THREE.Group();
  group.add(trainPivot);

  const bogies: THREE.Group[] = [];
  const colors = [0xdc2626, 0xfacc15, 0x22c55e, 0x38bdf8];
  for (let b = 0; b < 4; b++) {
    const ang = -b * 0.34;
    const bogie = new THREE.Group();
    bogie.position.set(Math.cos(ang) * radius, 0.2, Math.sin(ang) * radius);
    bogie.rotation.y = -ang;

    const mat = new THREE.MeshPhysicalMaterial({ color: colors[b], roughness: 0.25, clearcoat: 0.85 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.25, b === 0 ? 1.35 : 1.05, 2.1), mat);
    body.position.y = 0.72;
    body.castShadow = true;
    bogie.add(body);

    // 4 Bogie wheels
    [-0.64, 0.64].forEach((wx) => {
      [-0.65, 0.65].forEach((wz) => {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 10), wheelMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, 0.16, wz);
        bogie.add(w);
      });
    });

    if (b === 0) {
      // Steam funnel + boiler front + glowing headlamp
      const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.2, 12), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 }));
      boiler.rotation.x = Math.PI / 2;
      boiler.position.set(0, 0.8, 0.75);
      bogie.add(boiler);
      const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.65, 10), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.25 }));
      chimney.position.set(0, 1.45, 1.05);
      bogie.add(chimney);
      const headlamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      headlamp.position.set(0, 0.85, 1.38);
      bogie.add(headlamp);
    } else {
      // Canopy roof on passenger coaches
      const cRoof = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.14, 2.2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
      cRoof.position.y = 1.32;
      bogie.add(cRoof);
    }

    trainPivot.add(bogie);
    bogies.push(bogie);
  }

  return { group, trainPivot, bogies };
}

// -------------------------------------------------------------
// 46. Mini Helicopter / Car Kiddie Ride
// -------------------------------------------------------------
export function createKiddieHelicopterRide(): {
  group: THREE.Group;
  rotor: THREE.Group;
  arms: THREE.Group[];
  blades: THREE.Mesh[];
} {
  const group = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(5.6, 6.0, 0.55, 20),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.55 })
  );
  base.position.y = 0.28;
  group.add(base);

  const rotor = new THREE.Group();
  rotor.position.y = 0.6;
  group.add(rotor);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.35, 3.2, 16),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.6, roughness: 0.3 })
  );
  hub.position.y = 1.6;
  hub.castShadow = true;
  rotor.add(hub);

  const signTex = makeMelaSignTexture('HELI KIDDIE RIDE', '#0369a1', '#fef08a');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.15, 0.25), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 4.2, 0);
  rotor.add(sign);

  const arms: THREE.Group[] = [];
  const blades: THREE.Mesh[] = [];
  const cols = [0xef4444, 0x22c55e, 0xf97316, 0xa855f7, 0x38bdf8, 0xfacc15];
  const armMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.25 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.85, clearcoat: 1.0 });

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const holder = new THREE.Group();
    holder.rotation.y = a;

    const armPivot = new THREE.Group();
    armPivot.position.set(1.1, 1.6, 0);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.8, 8), armMat);
    pole.rotation.z = Math.PI / 2;
    pole.position.x = 1.9;
    armPivot.add(pole);

    const heli = new THREE.Group();
    heli.position.set(3.9, 0.35, 0);
    heli.rotation.y = Math.PI / 2;
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.75, 12, 10),
      new THREE.MeshPhysicalMaterial({ color: cols[i], roughness: 0.22, clearcoat: 0.88 })
    );
    body.scale.set(0.85, 0.75, 1.45);
    body.castShadow = true;
    heli.add(body);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), glassMat);
    canopy.position.set(0, 0.22, 0.35);
    heli.add(canopy);

    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.35, 8), armMat);
    tail.rotation.x = Math.PI / 2;
    tail.position.set(0, 0.15, -1.25);
    heli.add(tail);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 0.16), armMat);
    blade.position.y = 0.75;
    heli.add(blade);
    blades.push(blade);

    armPivot.add(heli);
    holder.add(armPivot);
    rotor.add(holder);
    arms.push(armPivot);
  }

  return { group, rotor, arms, blades };
}

// -------------------------------------------------------------
// 47. Jumping Jhula / Bouncy Castle (Inflatable Fort + Jumping Figures)
// -------------------------------------------------------------
export function createBouncyCastle(): {
  group: THREE.Group;
  jumpers: THREE.Mesh[];
} {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.45 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.45 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
  const trampMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65 });

  // Inflatable Cushion Base
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.1, 8.2), baseMat);
  cushion.position.y = 0.55;
  cushion.castShadow = true;
  cushion.receiveShadow = true;
  group.add(cushion);

  const floor = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.2, 6.6), trampMat);
  floor.position.y = 1.12;
  group.add(floor);

  // Front Inflatable Entrance Slide Ramp
  const slide = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.45, 2.4), yellowMat);
  slide.position.set(0, 0.62, 4.9);
  slide.rotation.x = 0.35;
  slide.castShadow = true;
  group.add(slide);

  // 4 Bouncy Inflatable Corner Turrets
  [
    [-3.6, -3.6], [3.6, -3.6], [-3.6, 3.6], [3.6, 3.6],
  ].forEach(([tx, tz]) => {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 4.4, 14), wallMat);
    tower.position.set(tx, 2.2, tz);
    tower.castShadow = true;
    group.add(tower);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.6, 14), yellowMat);
    cone.position.set(tx, 5.15, tz);
    cone.castShadow = true;
    group.add(cone);
  });

  // Side inflatable mesh walls
  [
    [0, 2.1, -3.7, 6.8, 2.0, 0.6],
    [-3.7, 2.1, 0, 0.6, 2.0, 6.8],
    [3.7, 2.1, 0, 0.6, 2.0, 6.8],
  ].forEach(([wx, wy, wz, ww, wh, wd]) => {
    const w = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, wd), wallMat);
    w.position.set(wx, wy, wz);
    group.add(w);
  });

  const signTex = makeMelaSignTexture('BOUNCY CASTLE', '#db2777', '#fef08a');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.2, 0.28), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 4.8, 3.8);
  group.add(sign);

  // Bouncing inflatable kids/balls inside the castle
  const jumpers: THREE.Mesh[] = [];
  const jCols = [0xfef08a, 0x38bdf8, 0xf97316, 0xa855f7, 0xf43f5e];
  for (let i = 0; i < 5; i++) {
    const j = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 12, 10),
      new THREE.MeshStandardMaterial({ color: jCols[i], roughness: 0.35 })
    );
    j.position.set(((i % 3) - 1) * 1.8, 2.0, (Math.floor(i / 3) - 0.5) * 2.2);
    j.castShadow = true;
    group.add(j);
    jumpers.push(j);
  }

  return { group, jumpers };
}

// -------------------------------------------------------------
// 48. Gaon Tractor with Loaded Crop Trolley (Faces +Z)
// -------------------------------------------------------------
export function createVillageTractor(variantIdx: number = 0): THREE.Group {
  const g = new THREE.Group();
  g.name = 'VillageTractor';

  const bodyColors = [0xdc2626, 0x1d4ed8, 0x15803d]; // Mahindra Red, Swaraj Blue, Eicher Green
  const bodyCol = bodyColors[variantIdx % bodyColors.length];
  const paintMat = new THREE.MeshPhysicalMaterial({ color: bodyCol, roughness: 0.34, metalness: 0.3, clearcoat: 0.7 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.6, metalness: 0.55 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.2, metalness: 0.9 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, metalness: 0.35 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.68 });

  // Tractor Hood (+Z front)
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.88, 1.85), paintMat);
  hood.position.set(0, 1.08, 1.45);
  hood.castShadow = true;
  g.add(hood);

  // Front Silver Radiator Grille + Twin Round Headlights
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.65, 0.08), chromeMat);
  grille.position.set(0, 1.08, 2.39);
  g.add(grille);

  const hlMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 1.2 });
  [-0.58, 0.58].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 12), hlMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(hx, 1.15, 2.25);
    g.add(hl);
  });

  // Tall Vertical Black Exhaust Pipe
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 1.45, 8), darkMetal);
  exhaust.position.set(0.42, 2.05, 1.65);
  exhaust.castShadow = true;
  g.add(exhaust);

  // Chassis & Driver Deck
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.38, 2.1), darkMetal);
  chassis.position.set(0, 0.65, 0.8);
  g.add(chassis);

  // Rear Mudguards
  [-0.86, 0.86].forEach((mx) => {
    const fender = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 1.25), paintMat);
    fender.position.set(mx, 1.45, 0.1);
    fender.castShadow = true;
    g.add(fender);
  });

  // Steering Wheel + Driver with Turban
  const wheelPost = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.72, 8), darkMetal);
  wheelPost.position.set(0, 1.38, 0.62);
  wheelPost.rotation.x = -0.5;
  g.add(wheelPost);
  const steer = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 8, 14), darkMetal);
  steer.rotation.x = Math.PI / 2.8;
  steer.position.set(0, 1.62, 0.5);
  g.add(steer);

  const driverTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.68, 8), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 }));
  driverTorso.position.set(0, 1.55, 0.05);
  g.add(driverTorso);
  const driverHead = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), skinMat);
  driverHead.position.set(0, 2.02, 0.05);
  g.add(driverHead);
  const pagdi = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.075, 8, 12), new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.7 }));
  pagdi.rotation.x = Math.PI / 2;
  pagdi.position.set(0, 2.13, 0.05);
  g.add(pagdi);

  // Huge Rear Lugged Tractor Wheels + Smaller Front Wheels
  const rearTireGeo = new THREE.CylinderGeometry(0.84, 0.84, 0.42, 18);
  const rearRimGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.45, 14);
  [-0.92, 0.92].forEach((wx) => {
    const t = new THREE.Mesh(rearTireGeo, tireMat);
    t.rotation.z = Math.PI / 2;
    t.position.set(wx, 0.84, 0.05);
    t.castShadow = true;
    g.add(t);
    const r = new THREE.Mesh(rearRimGeo, rimMat);
    r.rotation.z = Math.PI / 2;
    r.position.set(wx, 0.84, 0.05);
    g.add(r);
  });

  const frontTireGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.26, 14);
  [-0.68, 0.68].forEach((wx) => {
    const t = new THREE.Mesh(frontTireGeo, tireMat);
    t.rotation.z = Math.PI / 2;
    t.position.set(wx, 0.44, 2.0);
    t.castShadow = true;
    g.add(t);
  });

  // Hitch Bar + Farm Trolley Behind (-Z)
  const hitch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.95), darkMetal);
  hitch.position.set(0, 0.62, -0.75);
  g.add(hitch);

  const trolleyMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.72 });
  const trolleyBed = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.82, 2.45), trolleyMat);
  trolleyBed.position.set(0, 1.08, -2.15);
  trolleyBed.castShadow = true;
  trolleyBed.receiveShadow = true;
  g.add(trolleyBed);

  // Golden Wheat / Hay Heap in Trolley
  const cropMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.95 });
  const cropHeap = new THREE.Mesh(new THREE.DodecahedronGeometry(0.92, 0), cropMat);
  cropHeap.scale.set(0.95, 0.55, 1.15);
  cropHeap.position.set(0, 1.62, -2.15);
  g.add(cropHeap);

  const trolleyTireGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.26, 14);
  [-1.02, 1.02].forEach((wx) => {
    const t = new THREE.Mesh(trolleyTireGeo, tireMat);
    t.rotation.z = Math.PI / 2;
    t.position.set(wx, 0.48, -2.15);
    t.castShadow = true;
    g.add(t);
  });

  return g;
}

// -------------------------------------------------------------
// 49. Moving Bail-Gadi (Twin White Bullocks + Wooden Spoked Cart) (Faces +Z)
// -------------------------------------------------------------
export function createMovingBailGadi(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'MovingBailGadi';

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.88 });
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.84 });
  const oxMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.5 });
  const hayMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.95 });

  // Wooden Cart Bed (-Z rear half)
  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.2, 2.7), woodMat);
  bed.position.set(0, 1.02, -1.1);
  bed.castShadow = true;
  g.add(bed);

  [-0.9, 0.9].forEach((rx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 2.7), bambooMat);
    rail.position.set(rx, 1.38, -1.1);
    g.add(rail);
  });

  // Loaded Golden Hay & Grain Sacks
  const hay = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 0), hayMat);
  hay.scale.set(0.95, 0.65, 1.15);
  hay.position.set(0, 1.55, -1.2);
  hay.castShadow = true;
  g.add(hay);

  // Two Big Spoked Wooden Wheels
  [-1.08, 1.08].forEach((wx) => {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.09, 8, 18), woodMat);
    rim.rotation.y = Math.PI / 2;
    rim.position.set(wx, 0.92, -1.1);
    rim.castShadow = true;
    g.add(rim);
    for (let s = 0; s < 4; s++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.82, 6), bambooMat);
      spoke.rotation.x = (s * Math.PI) / 4;
      spoke.position.set(wx, 0.92, -1.1);
      g.add(spoke);
    }
  });

  // Central Draft Pole + Wooden Yoke Bar (+Z)
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.4, 8), woodMat);
  pole.rotation.x = Math.PI / 2;
  pole.position.set(0, 1.08, 0.85);
  g.add(pole);

  const yoke = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 0.14), woodMat);
  yoke.position.set(0, 1.36, 1.52);
  g.add(yoke);

  // Two White Indian Bullocks Harnessed at Front (+Z)
  [-0.65, 0.65].forEach((bx) => {
    const ox = new THREE.Group();
    ox.position.set(bx, 0, 1.32);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 1.35), oxMat);
    torso.position.set(0, 0.96, 0);
    torso.castShadow = true;
    ox.add(torso);

    const hump = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), oxMat);
    hump.position.set(0, 1.38, 0.25);
    ox.add(hump);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.4, 0.48), oxMat);
    head.position.set(0, 1.18, 0.78);
    ox.add(head);

    [-0.16, 0.16].forEach((hx) => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.34, 6), hornMat);
      horn.position.set(hx, 1.46, 0.78);
      horn.rotation.set(0.35, 0, hx < 0 ? 0.35 : -0.35);
      ox.add(horn);
    });

    [
      [-0.2, -0.45],
      [0.2, -0.45],
      [-0.2, 0.45],
      [0.2, 0.45],
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.62, 6), oxMat);
      leg.position.set(lx, 0.31, lz);
      ox.add(leg);
    });

    g.add(ox);
  });

  return g;
}

// -------------------------------------------------------------
// 50. Desi Horse Tanga (Carriage + Trotting Horse + Canopy) (Faces +Z)
// -------------------------------------------------------------
export function createHorseTanga(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'HorseTanga';

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.75 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7, side: THREE.DoubleSide });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.3 });
  const horseMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.72 });
  const maneMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.85 });

  // Carriage Box (-Z)
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.56, 1.85), woodMat);
  body.position.set(0, 1.05, -0.95);
  body.castShadow = true;
  g.add(body);

  // Curved Arched Canopy Hood
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 1.85, 12, 1, false, 0, Math.PI), canopyMat);
  hood.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  hood.position.set(0, 1.48, -0.98);
  hood.castShadow = true;
  g.add(hood);

  // Canopy Corner Poles + Brass Lanterns
  [
    [-0.74, -0.15],
    [0.74, -0.15],
    [-0.74, -1.78],
    [0.74, -1.78],
  ].forEach(([px, pz]) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6), goldMat);
    post.position.set(px, 1.45, pz);
    g.add(post);
  });

  // Two Tall Spoked Carriage Wheels
  [-0.88, 0.88].forEach((wx) => {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.075, 8, 18), woodMat);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(wx, 0.78, -0.95);
    wheel.castShadow = true;
    g.add(wheel);
    for (let s = 0; s < 4; s++) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.52, 6), goldMat);
      sp.rotation.x = (s * Math.PI) / 4;
      sp.position.set(wx, 0.78, -0.95);
      g.add(sp);
    }
  });

  // Twin Shafts connecting Carriage to Horse
  [-0.4, 0.4].forEach((sx) => {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.8, 6), woodMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.set(sx, 1.02, 0.6);
    g.add(shaft);
  });

  // Trotting Brown Horse (+Z)
  const horse = new THREE.Group();
  horse.position.set(0, 0, 1.25);

  const hBody = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.66, 1.45), horseMat);
  hBody.position.set(0, 1.08, 0);
  hBody.castShadow = true;
  horse.add(hBody);

  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.72, 0.34), horseMat);
  neck.position.set(0, 1.55, 0.62);
  neck.rotation.x = 0.42;
  horse.add(neck);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.52), horseMat);
  head.position.set(0, 1.82, 0.88);
  head.rotation.x = 0.3;
  horse.add(head);

  const mane = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.65, 0.14), maneMat);
  mane.position.set(0, 1.62, 0.52);
  mane.rotation.x = 0.42;
  horse.add(mane);

  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.02, 0.75, 6), maneMat);
  tail.position.set(0, 1.0, -0.82);
  tail.rotation.x = -0.45;
  horse.add(tail);

  [
    [-0.18, -0.5],
    [0.18, -0.5],
    [-0.18, 0.5],
    [0.18, 0.5],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.78, 6), horseMat);
    leg.position.set(lx, 0.39, lz);
    horse.add(leg);
  });

  g.add(horse);
  return g;
}

// -------------------------------------------------------------
// 51. Desi Kaala Bicycle with Basket & Rider (Faces +Z)
// -------------------------------------------------------------
export function createDesiCycle(riderColor: number = 0x0284c7): THREE.Group {
  const g = new THREE.Group();
  g.name = 'DesiCycle';

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4, metalness: 0.6 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.88 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.3, metalness: 0.85 });
  const basketMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.85 });

  // Front & Rear Thin Spoked Wheels
  [-0.64, 0.64].forEach((wz) => {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 18), tireMat);
    tire.rotation.y = Math.PI / 2;
    tire.position.set(0, 0.42, wz);
    tire.castShadow = true;
    g.add(tire);
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.8, 4), silverMat);
      sp.rotation.x = (s * Math.PI) / 3;
      sp.position.set(0, 0.42, wz);
      g.add(sp);
    }
  });

  // Classic Diamond Steel Frame
  const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), frameMat);
  topBar.rotation.x = Math.PI / 2;
  topBar.position.set(0, 0.92, 0);
  g.add(topBar);

  const seatTube = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 6), frameMat);
  seatTube.position.set(0, 0.72, -0.28);
  seatTube.rotation.x = -0.22;
  g.add(seatTube);

  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.85, 6), frameMat);
  fork.position.set(0, 0.78, 0.52);
  fork.rotation.x = -0.26;
  g.add(fork);

  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.68, 6), silverMat);
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, 1.18, 0.46);
  g.add(handlebar);

  // Front Wicker Basket + Rear Carrier
  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.28), basketMat);
  basket.position.set(0, 0.98, 0.68);
  g.add(basket);

  const carrier = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.45), frameMat);
  carrier.position.set(0, 0.88, -0.64);
  g.add(carrier);

  // Cyclist Rider
  const shirtMat = new THREE.MeshStandardMaterial({ color: riderColor, roughness: 0.78 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.65 });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.62, 8), shirtMat);
  torso.position.set(0, 1.38, -0.14);
  torso.rotation.x = 0.28;
  torso.castShadow = true;
  g.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), skinMat);
  head.position.set(0, 1.82, -0.02);
  g.add(head);

  return g;
}

// -------------------------------------------------------------
// 52. City Sports / Commuter Motorbike + Helmeted Rider (Faces +Z)
// -------------------------------------------------------------
export function createCityMotorbike(paintColor: number = 0xdc2626): THREE.Group {
  const g = new THREE.Group();
  g.name = 'CityMotorbike';

  const paintMat = new THREE.MeshPhysicalMaterial({ color: paintColor, roughness: 0.2, metalness: 0.5, clearcoat: 0.95 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.75 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.16, metalness: 0.92 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 });

  [-0.76, 0.76].forEach((wz) => {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.18, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(0, 0.36, wz);
    tire.castShadow = true;
    g.add(tire);
    const alloy = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.2, 10), chromeMat);
    alloy.rotation.z = Math.PI / 2;
    alloy.position.set(0, 0.36, wz);
    g.add(alloy);
  });

  // Engine + Fuel Tank + Seat + Silencer
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.44, 0.65), chromeMat);
  engine.position.set(0, 0.52, 0.04);
  g.add(engine);

  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.68), paintMat);
  tank.position.set(0, 0.94, 0.25);
  tank.castShadow = true;
  g.add(tank);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.78), darkMat);
  seat.position.set(0, 0.86, -0.36);
  g.add(seat);

  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.95, 8), chromeMat);
  exhaust.rotation.x = Math.PI / 2 - 0.15;
  exhaust.position.set(0.24, 0.44, -0.45);
  g.add(exhaust);

  const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.38, 0.36), paintMat);
  fairing.position.set(0, 0.98, 0.72);
  g.add(fairing);

  const hl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.1, 12),
    new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 1.5 })
  );
  hl.rotation.x = Math.PI / 2;
  hl.position.set(0, 0.96, 0.92);
  g.add(hl);

  // Rider with Glossy Helmet
  const jacket = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.66, 8), darkMat);
  jacket.position.set(0, 1.32, -0.15);
  jacket.rotation.x = 0.38;
  jacket.castShadow = true;
  g.add(jacket);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), paintMat);
  helmet.position.set(0, 1.74, 0.04);
  g.add(helmet);

  return g;
}

// -------------------------------------------------------------
// 53. City Sedan / Hatchback Taxi Car (Faces +Z)
// -------------------------------------------------------------
export function createCityCar(paintColor: number = 0xf8fafc): THREE.Group {
  const g = new THREE.Group();
  g.name = 'CityCar';

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: paintColor,
    roughness: 0.18,
    metalness: 0.38,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.06,
    metalness: 0.85,
    clearcoat: 1.0,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });

  // Lower Car Body (4.1m long)
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.68, 4.1), bodyMat);
  lower.position.set(0, 0.62, 0);
  lower.castShadow = true;
  lower.receiveShadow = true;
  g.add(lower);

  // Upper Cabin Glasshouse
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.58, 2.05), glassMat);
  cabin.position.set(0, 1.24, -0.18);
  cabin.castShadow = true;
  g.add(cabin);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 1.95), bodyMat);
  roof.position.set(0, 1.54, -0.18);
  g.add(roof);

  // Headlights (+Z front) & Taillights (-Z back)
  const hlMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 1.5 });
  [-0.64, 0.64].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), hlMat);
    hl.position.set(hx, 0.68, 2.06);
    g.add(hl);
  });

  const tlMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.2 });
  [-0.64, 0.64].forEach((tx) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.15, 0.08), tlMat);
    tl.position.set(tx, 0.72, -2.06);
    g.add(tl);
  });

  // 4 Alloy Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 16);
  const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.26, 12);
  [
    [-0.94, 1.25],
    [0.94, 1.25],
    [-0.94, -1.25],
    [0.94, -1.25],
  ].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(wheelGeo, darkMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.36, wz);
    w.castShadow = true;
    g.add(w);
    const r = new THREE.Mesh(rimGeo, rimMat);
    r.rotation.z = Math.PI / 2;
    r.position.set(wx, 0.36, wz);
    g.add(r);
  });

  return g;
}

// -------------------------------------------------------------
// 54. City Public Transport Bus (Large Red/Cream DTC-style Coach) (Faces +Z)
// -------------------------------------------------------------
export function createCityBus(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'CityBus';

  const redMat = new THREE.MeshPhysicalMaterial({ color: 0xdc2626, roughness: 0.28, metalness: 0.2, clearcoat: 0.75 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.8, clearcoat: 0.9 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.3, metalness: 0.8 });

  // Main Lower Red Hull (6.4m long)
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.25, 6.4), redMat);
  hull.position.set(0, 1.05, 0);
  hull.castShadow = true;
  hull.receiveShadow = true;
  g.add(hull);

  // Cream Middle Stripe & Upper Window Band
  const band = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.24, 6.42), creamMat);
  band.position.set(0, 1.56, 0);
  g.add(band);

  const windowBox = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.92, 6.26), glassMat);
  windowBox.position.set(0, 2.12, 0);
  g.add(windowBox);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.26, 6.38), creamMat);
  roof.position.set(0, 2.71, 0);
  roof.castShadow = true;
  g.add(roof);

  // Roof Luggage Carrier Bars
  const rackMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.6 });
  const rack = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 4.4), rackMat);
  rack.position.set(0, 2.94, -0.3);
  g.add(rack);

  // Glowing Destination Board ("CHOWK BUS") on Front (+Z)
  const signTex = makeMelaSignTexture('CITY EXPRESS', '#111827', '#facc15');
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.32, 0.08), new THREE.MeshBasicMaterial({ map: signTex }));
  board.position.set(0, 2.66, 3.21);
  g.add(board);

  // Twin Front Headlights (+Z)
  const hlMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 1.5 });
  [-0.82, 0.82].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), hlMat);
    hl.position.set(hx, 0.84, 3.22);
    g.add(hl);
  });

  // 4 Large Heavy Bus Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.34, 16);
  const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.36, 12);
  [
    [-1.16, 1.9],
    [1.16, 1.9],
    [-1.16, -1.9],
    [1.16, -1.9],
  ].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.52, wz);
    w.castShadow = true;
    g.add(w);
    const r = new THREE.Mesh(rimGeo, rimMat);
    r.rotation.z = Math.PI / 2;
    r.position.set(wx, 0.52, wz);
    g.add(r);
  });

  return g;
}

// -------------------------------------------------------------
// 55. Colorful Indian Highway Tata Truck ("HORN OK PLEASE") (Faces +Z)
// -------------------------------------------------------------
export function createCityTruck(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'CityTruck';

  const cabMat = new THREE.MeshPhysicalMaterial({ color: 0xf59e0b, roughness: 0.26, metalness: 0.28, clearcoat: 0.8 });
  const trimRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
  const cargoWood = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.82 });
  const tarpMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.85 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.85 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });

  // Heavy Steel Chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.3, 6.4), new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.7 }));
  chassis.position.set(0, 0.65, 0);
  g.add(chassis);

  // Orange-Yellow Painted Cab (+Z)
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.28, 1.95, 1.95), cabMat);
  cab.position.set(0, 1.72, 2.15);
  cab.castShadow = true;
  g.add(cab);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.12, 1.05, 0.75), trimRed);
  hood.position.set(0, 1.25, 3.22);
  hood.castShadow = true;
  g.add(hood);

  // Windshield + Garland Crown Crown Roof
  const wind = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.65, 0.08), glassMat);
  wind.position.set(0, 2.18, 3.13);
  g.add(wind);

  const crown = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.42, 1.85), trimRed);
  crown.position.set(0, 2.86, 2.12);
  crown.castShadow = true;
  g.add(crown);

  // Headlights
  const hlMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 1.5 });
  [-0.78, 0.78].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.08), hlMat);
    hl.position.set(hx, 0.96, 3.6);
    g.add(hl);
  });

  // Wooden Cargo Bed (-Z) + Blue Tarpaulin Load
  const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.36, 1.55, 4.15), cargoWood);
  cargo.position.set(0, 1.55, -1.15);
  cargo.castShadow = true;
  cargo.receiveShadow = true;
  g.add(cargo);

  const tarp = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 0), tarpMat);
  tarp.scale.set(0.9, 0.48, 1.5);
  tarp.position.set(0, 2.45, -1.15);
  g.add(tarp);

  // Iconic "HORN OK PLEASE" Rear Board (-Z)
  const hornTex = makeMelaSignTexture('HORN OK PLEASE', '#facc15', '#dc2626');
  const rearBoard = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.52, 0.08), new THREE.MeshBasicMaterial({ map: hornTex }));
  rearBoard.rotation.y = Math.PI;
  rearBoard.position.set(0, 1.52, -3.25);
  g.add(rearBoard);

  // 6 Heavy Truck Wheels (2 front + 4 rear dual-axle)
  const wheelGeo = new THREE.CylinderGeometry(0.54, 0.54, 0.34, 16);
  const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.36, 12);
  [
    [-1.14, 2.45],
    [1.14, 2.45],
    [-1.14, -0.7],
    [1.14, -0.7],
    [-1.14, -2.05],
    [1.14, -2.05],
  ].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.54, wz);
    w.castShadow = true;
    g.add(w);
    const r = new THREE.Mesh(rimGeo, rimMat);
    r.rotation.z = Math.PI / 2;
    r.position.set(wx, 0.54, wz);
    g.add(r);
  });

  return g;
}


// -------------------------------------------------------------
// 37. Real 3D Indian Crop Fields (Sarson, Makka, Ganna, Dhan, Gehu)
// -------------------------------------------------------------
export type CropFieldKind = 'sarson' | 'makka' | 'ganna' | 'dhan' | 'gehu';

export function createCropField(
  kind: CropFieldKind,
  w: number,
  d: number,
  isRainy: boolean = false
): THREE.Group {
  const group = new THREE.Group();
  group.name = `CropField_${kind}`;

  // Soil / flooded paddy bed + raised earthen Mend (bund) borders
  const soilColor =
    kind === 'dhan'
      ? isRainy
        ? 0x2f4858
        : 0x3b5c4f
      : kind === 'gehu'
      ? 0x7c5832
      : isRainy
      ? 0x4b382a
      : 0x5c4028;

  const bedMat = new THREE.MeshStandardMaterial({
    color: soilColor,
    roughness: kind === 'dhan' || isRainy ? 0.25 : 0.94,
    metalness: kind === 'dhan' ? 0.28 : isRainy ? 0.14 : 0.02,
  });
  const bed = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), bedMat);
  bed.position.y = 0.05;
  bed.receiveShadow = true;
  group.add(bed);

  // Shimmering paddy water layer inside Dhan (Rice) field (or standing monsoon water in rainy)
  if (kind === 'dhan' || isRainy) {
    const waterH = kind === 'dhan' ? 0.08 : 0.05;
    const waterMat = new THREE.MeshStandardMaterial({
      color: kind === 'dhan' ? 0x387478 : 0x4a6b78,
      roughness: 0.08,
      metalness: 0.48,
      transparent: true,
      opacity: kind === 'dhan' ? 0.78 : 0.62,
    });
    const waterPlane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.9, d - 0.9), waterMat);
    waterPlane.rotation.x = -Math.PI / 2;
    waterPlane.position.y = 0.1 + waterH;
    waterPlane.receiveShadow = true;
    waterPlane.userData.isWaterSurface = true;
    waterPlane.userData.waterStyle = 'paddy';
    group.add(waterPlane);
  }

  // Raised earthen Mend (bund walls) framing the khet
  const bundMat = new THREE.MeshStandardMaterial({
    color: isRainy ? 0x57412f : 0x7b5c3b,
    roughness: 0.95,
  });
  const bundThick = 0.75;
  const bundH = kind === 'dhan' ? 0.34 : 0.24;
  [
    { bw: w + bundThick, bd: bundThick, bx: 0, bz: -d / 2 },
    { bw: w + bundThick, bd: bundThick, bx: 0, bz: d / 2 },
    { bw: bundThick, bd: d, bx: -w / 2, bz: 0 },
    { bw: bundThick, bd: d, bx: w / 2, bz: 0 },
  ].forEach((b) => {
    const bm = new THREE.Mesh(new THREE.BoxGeometry(b.bw, bundH, b.bd), bundMat);
    bm.position.set(b.bx, bundH * 0.5, b.bz);
    bm.receiveShadow = true;
    bm.castShadow = true;
    group.add(bm);
  });

  // Grid-planted InstancedMesh 3D stalks + crop heads (zero draw-call bloat!)
  const stepX = kind === 'ganna' ? 2.1 : kind === 'makka' ? 2.0 : 1.75;
  const stepZ = kind === 'ganna' ? 2.1 : kind === 'makka' ? 2.0 : 1.75;
  const cols = Math.max(4, Math.floor((w - 2.2) / stepX));
  const rows = Math.max(4, Math.floor((d - 2.2) / stepZ));
  const count = cols * rows;

  const stalkGeo =
    kind === 'ganna'
      ? new THREE.CylinderGeometry(0.085, 0.11, 3.25, 6)
      : kind === 'makka'
      ? new THREE.CylinderGeometry(0.065, 0.1, 2.25, 6)
      : kind === 'sarson'
      ? new THREE.CylinderGeometry(0.045, 0.08, 1.15, 5)
      : kind === 'gehu'
      ? new THREE.CylinderGeometry(0.04, 0.065, 1.05, 5)
      : new THREE.ConeGeometry(0.22, 0.72, 5); // dense rice tussock clump

  const stalkColor =
    kind === 'ganna'
      ? 0x5d8233
      : kind === 'makka'
      ? 0x2e7d32
      : kind === 'sarson'
      ? 0x3b7a2a
      : kind === 'gehu'
      ? 0xc89b3c
      : 0x22c55e;

  const stalkMat = new THREE.MeshStandardMaterial({
    color: stalkColor,
    roughness: 0.84,
    metalness: 0.02,
  });

  const headGeo =
    kind === 'sarson'
      ? new THREE.DodecahedronGeometry(0.32, 0) // bright yellow sarson flower crown
      : kind === 'makka'
      ? new THREE.CylinderGeometry(0.075, 0.11, 0.44, 6) // golden corn cob / bhutta
      : kind === 'ganna'
      ? new THREE.ConeGeometry(0.45, 0.95, 5) // bursting leafy cane plume
      : kind === 'gehu'
      ? new THREE.CylinderGeometry(0.065, 0.085, 0.42, 5) // wheat ear / baali
      : new THREE.SphereGeometry(0.14, 5, 4); // golden rice grain tip

  const headColor =
    kind === 'sarson'
      ? 0xfacc15
      : kind === 'makka'
      ? 0xf59e0b
      : kind === 'ganna'
      ? 0x4d9e36
      : kind === 'gehu'
      ? 0xfde047
      : 0xeab308;

  const headMat = new THREE.MeshStandardMaterial({
    color: headColor,
    roughness: 0.72,
    metalness: 0.04,
  });

  const instStalks = new THREE.InstancedMesh(stalkGeo, stalkMat, count);
  const instHeads = new THREE.InstancedMesh(headGeo, headMat, count);
  instStalks.castShadow = true;
  instStalks.receiveShadow = true;
  instHeads.castShadow = true;

  const dummy = new THREE.Object3D();
  const cVar = new THREE.Color();
  const stalkH =
    kind === 'ganna' ? 3.25 : kind === 'makka' ? 2.25 : kind === 'sarson' ? 1.15 : kind === 'gehu' ? 1.05 : 0.72;

  let idx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const jx = (Math.sin(idx * 12.9898) * 0.5) * 0.55;
      const jz = (Math.cos(idx * 78.233) * 0.5) * 0.55;
      const px = -w * 0.5 + 1.4 + c * stepX + jx;
      const pz = -d * 0.5 + 1.4 + r * stepZ + jz;
      const sy = 0.85 + ((idx * 37) % 10) * 0.032;
      const swayX = Math.sin(idx * 1.7) * 0.07;
      const swayZ = Math.cos(idx * 2.3) * 0.07;

      dummy.position.set(px, 0.1 + (stalkH * sy) * 0.5, pz);
      dummy.rotation.set(swayX, (idx * 1.37) % (Math.PI * 2), swayZ);
      dummy.scale.set(1, sy, 1);
      dummy.updateMatrix();
      instStalks.setMatrixAt(idx, dummy.matrix);

      cVar.setHex(stalkColor);
      cVar.offsetHSL(((idx % 5) - 2) * 0.012, 0, ((idx % 4) - 1.5) * 0.03);
      instStalks.setColorAt(idx, cVar);

      if (kind === 'makka') {
        // Corn cob sticking out diagonally at mid-height of the maize stalk
        dummy.position.set(px + 0.14, 0.1 + stalkH * sy * 0.58, pz + 0.06);
        dummy.rotation.set(0.35, (idx * 1.37) % (Math.PI * 2), -0.65);
        dummy.scale.set(1, 1, 1);
      } else if (kind === 'ganna') {
        // Inverted fountain crown at the top of tall sugarcane
        dummy.position.set(px, 0.1 + stalkH * sy + 0.15, pz);
        dummy.rotation.set(Math.PI + swayX, (idx * 0.9) % (Math.PI * 2), swayZ);
        dummy.scale.set(1.15, 1.0, 1.15);
      } else {
        dummy.position.set(px, 0.1 + stalkH * sy + (kind === 'sarson' ? 0.18 : 0.14), pz);
        dummy.rotation.set(swayX * 1.5, (idx * 1.1) % (Math.PI * 2), swayZ * 1.5);
        dummy.scale.set(1, sy, 1);
      }
      dummy.updateMatrix();
      instHeads.setMatrixAt(idx, dummy.matrix);
      idx++;
    }
  }
  instStalks.instanceMatrix.needsUpdate = true;
  if (instStalks.instanceColor) instStalks.instanceColor.needsUpdate = true;
  instHeads.instanceMatrix.needsUpdate = true;
  instStalks.computeBoundingSphere();
  instHeads.computeBoundingSphere();
  group.add(instStalks);
  group.add(instHeads);

  // Add a rustic Desi Scarecrow (Bijuka) in Sarson / Gehu / Makka fields
  if (kind === 'sarson' || kind === 'makka' || kind === 'gehu') {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.95 });
    const shirtMat = new THREE.MeshStandardMaterial({
      color: kind === 'sarson' ? 0xdc2626 : kind === 'makka' ? 0x2563eb : 0x16a34a,
      roughness: 0.9,
    });
    const potMat = new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.8 });
    const vPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.5, 6), poleMat);
    vPost.position.y = 1.25;
    group.add(vPost);
    const armBar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.9, 6), poleMat);
    armBar.rotation.z = Math.PI / 2;
    armBar.position.y = 1.85;
    group.add(armBar);
    const shirt = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 0.36), shirtMat);
    shirt.position.y = 1.75;
    group.add(shirt);
    const pot = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), potMat);
    pot.position.y = 2.42;
    group.add(pot);
  }

  return group;
}

// -------------------------------------------------------------
// 38. 5 Distinct Desi Fruit Trees for Gaon Bagicha
//     (Kela, Aam, Litchi, Kathal, Jamun — varied sizes & shapes!)
// -------------------------------------------------------------
export type FruitTreeKind = 'kela' | 'aam' | 'litchi' | 'kathal' | 'jamun';

export function createFruitTree(kind: FruitTreeKind, scale: number = 1.0): THREE.Group {
  const tree = new THREE.Group();
  tree.name = `FruitTree_${kind}`;
  const bark = getBarkPBR();
  const trunkMat = new THREE.MeshStandardMaterial({
    map: bark.map,
    normalMap: bark.normalMap,
    roughnessMap: bark.roughnessMap,
    roughness: 0.92,
  });

  if (kind === 'kela') {
    // Banana Plant: Compact, thick green layered pseudostem + huge arching paddle leaves + hanging yellow banana bunch!
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.72 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.62, side: THREE.DoubleSide });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * scale, 0.38 * scale, 3.1 * scale, 10), stemMat);
    stem.position.y = 1.55 * scale;
    stem.castShadow = true;
    tree.add(stem);

    // 7 Broad Arching Banana Leaves
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2;
      const leafPivot = new THREE.Group();
      leafPivot.position.set(0, 2.95 * scale, 0);
      leafPivot.rotation.y = ang;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.62 * scale, 0.05 * scale, 2.35 * scale), leafMat);
      blade.position.set(0, 0.25 * scale, 1.18 * scale);
      blade.rotation.x = 0.32 + (i % 2) * 0.14;
      blade.castShadow = true;
      leafPivot.add(blade);
      tree.add(leafPivot);
    }

    // Hanging Banana Bunch + Maroon Flower Bud (Mocha)
    const bananaMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
    const budMat = new THREE.MeshStandardMaterial({ color: 0x881337, roughness: 0.65 });
    const bunch = new THREE.Group();
    bunch.position.set(0.35 * scale, 2.45 * scale, 0.28 * scale);
    for (let b = 0; b < 6; b++) {
      const ang = (b / 6) * Math.PI * 2;
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.065 * scale, 0.28 * scale, 4, 6), bananaMat);
      finger.position.set(Math.cos(ang) * 0.16 * scale, -(b % 2) * 0.15 * scale, Math.sin(ang) * 0.16 * scale);
      finger.rotation.z = 0.35;
      bunch.add(finger);
    }
    const mocha = new THREE.Mesh(new THREE.ConeGeometry(0.14 * scale, 0.36 * scale, 8), budMat);
    mocha.rotation.x = Math.PI;
    mocha.position.y = -0.35 * scale;
    bunch.add(mocha);
    tree.add(bunch);
    return tree;
  }

  if (kind === 'aam') {
    // Mango Tree: Broad majestic rounded dome + heavy spreading branches + golden-green mangoes!
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.55 * scale, 0.92 * scale, 3.6 * scale, 10), trunkMat);
    trunk.position.y = 1.8 * scale;
    trunk.castShadow = true;
    tree.add(trunk);

    [
      { x: 0.8, z: 0.5, rx: 0.35, rz: -0.45 },
      { x: -0.8, z: -0.4, rx: -0.32, rz: 0.45 },
      { x: 0.2, z: -0.8, rx: -0.45, rz: -0.1 },
    ].forEach((br) => {
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * scale, 0.36 * scale, 2.4 * scale, 8), trunkMat);
      limb.position.set(br.x * scale, 3.4 * scale, br.z * scale);
      limb.rotation.set(br.rx, 0, br.rz);
      limb.castShadow = true;
      tree.add(limb);
    });

    const leafDark = new THREE.MeshStandardMaterial({ color: 0x1e5631, roughness: 0.84 });
    const leafMid = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.8 });
    [
      { x: 0, y: 5.5, z: 0, r: 2.9, m: leafDark },
      { x: -1.8, y: 4.8, z: 0.9, r: 2.0, m: leafMid },
      { x: 1.9, y: 4.7, z: -0.8, r: 2.05, m: leafMid },
      { x: 0.8, y: 5.0, z: 1.8, r: 1.9, m: leafDark },
      { x: -0.9, y: 5.1, z: -1.7, r: 1.85, m: leafMid },
    ].forEach((c) => {
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(c.r * scale, 1), c.m);
      crown.position.set(c.x * scale, c.y * scale, c.z * scale);
      crown.scale.set(1.12, 0.78, 1.1);
      crown.castShadow = true;
      crown.receiveShadow = true;
      tree.add(crown);
    });

    const mangoMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.38 });
    [
      [1.4, 3.85, 0.9],
      [-1.5, 3.9, -0.8],
      [0.6, 3.7, -1.6],
      [-0.7, 3.8, 1.5],
      [2.1, 4.1, 0.2],
      [-2.0, 4.0, 0.6],
    ].forEach(([mx, my, mz]) => {
      const mango = new THREE.Mesh(new THREE.SphereGeometry(0.22 * scale, 8, 8), mangoMat);
      mango.scale.set(0.85, 1.25, 0.85);
      mango.position.set(mx * scale, my * scale, mz * scale);
      tree.add(mango);
    });
    return tree;
  }

  if (kind === 'litchi') {
    // Litchi Tree: Compact round umbrella evergreen + slender multi-stem + ruby red litchi clusters!
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x8d6e63, roughness: 0.9 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * scale, 0.52 * scale, 2.5 * scale, 8), stemMat);
    base.position.y = 1.25 * scale;
    base.castShadow = true;
    tree.add(base);

    const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.82 });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.78 });
    [
      { x: 0, y: 4.1, z: 0, r: 2.1, m: leafMat1 },
      { x: -1.1, y: 3.6, z: 0.8, r: 1.45, m: leafMat2 },
      { x: 1.15, y: 3.7, z: -0.7, r: 1.45, m: leafMat1 },
      { x: 0.5, y: 3.5, z: 1.2, r: 1.35, m: leafMat2 },
    ].forEach((c) => {
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(c.r * scale, 1), c.m);
      crown.position.set(c.x * scale, c.y * scale, c.z * scale);
      crown.scale.set(1.08, 0.82, 1.08);
      crown.castShadow = true;
      tree.add(crown);
    });

    const litchiMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.48 });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const cluster = new THREE.Group();
      cluster.position.set(Math.cos(ang) * 1.65 * scale, (3.1 + (i % 2) * 0.4) * scale, Math.sin(ang) * 1.65 * scale);
      for (let k = 0; k < 3; k++) {
        const berry = new THREE.Mesh(new THREE.SphereGeometry(0.14 * scale, 7, 6), litchiMat);
        berry.position.set((k - 1) * 0.14 * scale, -(k % 2) * 0.14 * scale, (k % 2) * 0.1 * scale);
        cluster.add(berry);
      }
      tree.add(cluster);
    }
    return tree;
  }

  if (kind === 'kathal') {
    // Jackfruit Tree: Tall rugged broadleaf + heavy oval green jackfruits growing right off the trunk!
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.62 * scale, 0.96 * scale, 4.8 * scale, 10), trunkMat);
    trunk.position.y = 2.4 * scale;
    trunk.castShadow = true;
    tree.add(trunk);

    const leafMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.86 });
    const leafTop = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.82 });
    [
      { x: 0, y: 6.8, z: 0, r: 2.55, m: leafMat },
      { x: -1.5, y: 5.9, z: 1.0, r: 1.85, m: leafTop },
      { x: 1.6, y: 6.1, z: -0.9, r: 1.9, m: leafMat },
      { x: 0.2, y: 8.2, z: 0.2, r: 1.75, m: leafTop },
    ].forEach((c) => {
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(c.r * scale, 1), c.m);
      crown.position.set(c.x * scale, c.y * scale, c.z * scale);
      crown.scale.set(1.0, 0.92, 1.0);
      crown.castShadow = true;
      tree.add(crown);
    });

    // Iconic large bumpy Jackfruits hanging directly from the trunk!
    const kathalMat = new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.85 });
    [
      [0.62, 2.2, 0.15],
      [-0.58, 2.85, 0.25],
      [0.2, 3.3, -0.62],
      [-0.25, 1.75, -0.55],
    ].forEach(([kx, ky, kz]) => {
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.36 * scale, 9, 8), kathalMat);
      fruit.scale.set(0.78, 1.45, 0.78);
      fruit.position.set(kx * scale, ky * scale, kz * scale);
      fruit.castShadow = true;
      tree.add(fruit);
    });
    return tree;
  }

  // Jamun Tree: Tall slender upright columnar-oval shape + deep purple jamun berry clusters!
  const jamunTrunkMat = new THREE.MeshStandardMaterial({ color: 0x9e9589, roughness: 0.88 });
  const jTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.36 * scale, 0.62 * scale, 5.2 * scale, 9), jamunTrunkMat);
  jTrunk.position.y = 2.6 * scale;
  jTrunk.castShadow = true;
  tree.add(jTrunk);

  const jLeafDark = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.86 });
  const jLeafMid = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.82 });
  [
    { x: 0, y: 6.2, z: 0, r: 1.75, sy: 1.45, m: jLeafDark },
    { x: 0.75, y: 5.5, z: 0.55, r: 1.25, sy: 1.35, m: jLeafMid },
    { x: -0.75, y: 5.7, z: -0.5, r: 1.3, sy: 1.35, m: jLeafDark },
    { x: 0, y: 8.3, z: 0, r: 1.35, sy: 1.45, m: jLeafMid },
  ].forEach((c) => {
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(c.r * scale, 1), c.m);
    crown.position.set(c.x * scale, c.y * scale, c.z * scale);
    crown.scale.set(0.88, c.sy, 0.88);
    crown.castShadow = true;
    tree.add(crown);
  });

  const jamunMat = new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.32, metalness: 0.12 });
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const jCluster = new THREE.Group();
    jCluster.position.set(Math.cos(ang) * 1.15 * scale, (4.7 + (i % 3) * 0.75) * scale, Math.sin(ang) * 1.15 * scale);
    for (let k = 0; k < 3; k++) {
      const berry = new THREE.Mesh(new THREE.CapsuleGeometry(0.085 * scale, 0.1 * scale, 4, 6), jamunMat);
      berry.position.set((k - 1) * 0.11 * scale, -(k % 2) * 0.12 * scale, 0);
      jCluster.add(berry);
    }
    tree.add(jCluster);
  }
  return tree;
}

export function createBagichaEntranceSign(): THREE.Group {
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
  [-1.9, 1.9].forEach((px) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.2, 8), postMat);
    p.position.set(px, 1.6, 0);
    p.castShadow = true;
    g.add(p);
  });
  const tex = makeMelaSignTexture('GAON BAGICHA • AAM KELA', '#15803d', '#fef08a');
  const board = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.95, 0.16), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
  board.position.set(0, 2.7, 0);
  board.castShadow = true;
  g.add(board);
  return g;
}

// -------------------------------------------------------------
// 39. Village Lake / Pakka Talab + Monsoon Road Potholes + Fisherman NPC
// -------------------------------------------------------------
export function createVillageLake(isRainy: boolean): THREE.Group {
  const g = new THREE.Group();
  g.name = 'VillageLake';

  // Muddy / Sandstone outer embankment ring
  const bankMat = new THREE.MeshStandardMaterial({
    color: isRainy ? 0x4b382a : 0x8d6e4c,
    roughness: 0.94,
  });
  const bank = new THREE.Mesh(new THREE.CylinderGeometry(16.8, 18.2, 0.28, 32), bankMat);
  bank.scale.set(1.18, 1, 0.85);
  bank.position.y = 0.14;
  bank.receiveShadow = true;
  g.add(bank);

  // Shimmering Lake Water Surface
  const waterMat = new THREE.MeshStandardMaterial({
    color: isRainy ? 0x1e5c70 : 0x0e7490,
    roughness: 0.18,
    metalness: 0.25,
    envMapIntensity: 0.65,
  });
  const water = new THREE.Mesh(new THREE.CylinderGeometry(15.2, 15.2, 0.22, 32), waterMat);
  water.scale.set(1.16, 1, 0.84);
  water.position.y = isRainy ? 0.24 : 0.2;
  water.receiveShadow = true;
  water.userData.isWaterSurface = true;
  water.userData.waterStyle = 'lake';
  g.add(water);

  // Sandstone Pakka Ghat Steps on West side (-X)
  const ghatMat = new THREE.MeshStandardMaterial({ color: 0xc2a886, roughness: 0.86 });
  for (let s = 0; s < 4; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.24, 9.2 - s * 0.4), ghatMat);
    step.position.set(-18.2 + s * 1.15, 0.42 - s * 0.08, 0);
    step.receiveShadow = true;
    step.castShadow = true;
    g.add(step);
  }

  // Lily pads & Lotus blooms
  const padMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.72 });
  const lotusMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.5 });
  [
    [5.5, 4.2],
    [8.2, -3.5],
    [-4.5, 5.8],
    [-7.2, -5.2],
    [2.0, -6.4],
  ].forEach(([lx, lz], i) => {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.04, 12), padMat);
    pad.position.set(lx, (isRainy ? 0.36 : 0.32), lz);
    g.add(pad);
    if (i % 2 === 0) {
      const lotus = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), lotusMat);
      lotus.position.set(lx, (isRainy ? 0.5 : 0.46), lz);
      g.add(lotus);
    }
  });

  // Wooden mooring stakes
  const stakeMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.92 });
  [
    [-14.5, -5.4],
    [-14.5, 5.4],
    [14.2, 6.2],
  ].forEach(([sx, sz]) => {
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.5, 7), stakeMat);
    stake.position.set(sx, 0.75, sz);
    stake.castShadow = true;
    g.add(stake);
  });

  return g;
}

export function createRoadPothole(radius: number = 1.65): THREE.Group {
  const g = new THREE.Group();
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x3b2718, roughness: 0.95 });
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x3d5563,
    roughness: 0.06,
    metalness: 0.55,
  });

  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.24, 7, 16), rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.scale.set(1.2, 0.82, 0.45);
  rim.position.y = 0.02;
  g.add(rim);

  const pool = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.95, 16), puddleMat);
  pool.rotation.x = -Math.PI / 2;
  pool.scale.set(1.2, 0.82, 1);
  pool.position.y = 0.035;
  pool.receiveShadow = true;
  g.add(pool);

  return g;
}

export function createFishermanNpc(variant: number = 0): THREE.Group {
  const g = new THREE.Group();
  g.name = 'FishermanNpc';

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc68652, roughness: 0.75 });
  const kurtaColors = [0xf8fafc, 0x38bdf8, 0xf59e0b, 0x22c55e];
  const kurtaMat = new THREE.MeshStandardMaterial({ color: kurtaColors[variant % kurtaColors.length], roughness: 0.82 });
  const dhotiMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 });
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.8 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.88 });

  // Wading legs
  [-0.18, 0.18].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.85, 8), dhotiMat);
    leg.position.set(lx, 0.42, 0);
    leg.castShadow = true;
    g.add(leg);
  });

  // Torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.95, 10), kurtaMat);
  torso.position.set(0, 1.25, 0);
  torso.castShadow = true;
  g.add(torso);

  // Head + Traditional Desi Bamboo Farmer Rain Hat (Jhapi)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), skinMat);
  head.position.set(0, 1.92, 0.04);
  head.castShadow = true;
  g.add(head);

  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.3, 12), hatMat);
  hat.position.set(0, 2.15, 0.02);
  hat.castShadow = true;
  g.add(hat);

  // Woven Bamboo Fish Basket (Tokri) sitting beside fisherman
  const tokri = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.42, 10), bambooMat);
  tokri.position.set(-0.62, 0.22, 0.18);
  tokri.castShadow = true;
  g.add(tokri);

  // Animated Fishing Rod + Line + Bobber Group
  const rodGroup = new THREE.Group();
  rodGroup.name = 'fishRod';
  rodGroup.position.set(0.24, 1.38, 0.28);

  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.055, 2.6, 7), bambooMat);
  rod.rotation.x = Math.PI / 3;
  rod.position.set(0, 0.65, 1.05);
  rod.castShadow = true;
  rodGroup.add(rod);

  const lineMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.35, 4), lineMat);
  line.position.set(0, 0.55, 2.15);
  rodGroup.add(line);

  const bobber = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.4 })
  );
  bobber.position.set(0, -0.1, 2.15);
  rodGroup.add(bobber);
  g.add(rodGroup);

  // Jumping Silver Fish (animated up & down in water!)
  const fishGroup = new THREE.Group();
  fishGroup.name = 'jumpingFish';
  fishGroup.position.set(0.24, 0.35, 2.45);
  const fishMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.72, roughness: 0.22 });
  const fishBody = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), fishMat);
  fishBody.scale.set(0.55, 0.8, 1.65);
  fishGroup.add(fishBody);
  const fishTail = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 4), fishMat);
  fishTail.rotation.x = Math.PI / 2;
  fishTail.position.z = -0.28;
  fishGroup.add(fishTail);
  g.add(fishGroup);

  return g;
}

// -------------------------------------------------------------
// 40. Flowing Rainwater Sheet Texture (Transparent streaks over grass!)
// -------------------------------------------------------------
export function createFlowingWaterTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Subtle translucent turquoise-slate base sheet wash
  ctx.fillStyle = 'rgba(110, 175, 205, 0.22)';
  ctx.fillRect(0, 0, size, size);

  // Diagonal flowing water current streaks & foam wisps (tiled seamlessly!)
  for (let i = 0; i < 68; i++) {
    const sx = ((i * 53) % size);
    const sy = ((i * 89) % size);
    const len = 34 + (i % 4) * 14;
    const thick = 1.6 + (i % 3) * 1.1;
    const grad = ctx.createLinearGradient(sx, sy, sx + len, sy + len * 0.55);
    grad.addColorStop(0, 'rgba(224, 242, 254, 0)');
    grad.addColorStop(0.5, i % 3 === 0 ? 'rgba(224, 247, 255, 0.68)' : 'rgba(147, 213, 245, 0.45)');
    grad.addColorStop(1, 'rgba(224, 242, 254, 0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = thick;
    ctx.lineCap = 'round';
    [-size, 0, size].forEach((ox) => {
      [-size, 0, size].forEach((oy) => {
        ctx.beginPath();
        ctx.moveTo(sx + ox, sy + oy);
        ctx.lineTo(sx + ox + len, sy + oy + len * 0.55);
        ctx.stroke();
      });
    });
  }

  // Tiny raindrop ripple ovals
  for (let r = 0; r < 18; r++) {
    const rx = ((r * 73 + 21) % (size - 28)) + 14;
    const ry = ((r * 97 + 13) % (size - 28)) + 14;
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.52)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(rx, ry, 7 + (r % 4) * 2.5, 4 + (r % 3) * 1.5, 0.25, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = _maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

// -------------------------------------------------------------
// 41. Empty Plowed Field (Jutai Khet) + Bullock Hal & Tractor Hal
// -------------------------------------------------------------
export function createEmptyPlowedField(w: number, d: number, isRainy: boolean = false): THREE.Group {
  const g = new THREE.Group();
  g.name = 'EmptyPlowedField';

  // Rich freshly-tilled dark moist earth bed
  const soilMat = new THREE.MeshStandardMaterial({
    color: isRainy ? 0x3b281b : 0x5c3d24,
    roughness: isRainy ? 0.42 : 0.94,
    metalness: isRainy ? 0.14 : 0.02,
  });
  const bed = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), soilMat);
  bed.position.y = 0.05;
  bed.receiveShadow = true;
  g.add(bed);

  // Raised Earthen Mend (bund walls) framing the plowed field
  const bundMat = new THREE.MeshStandardMaterial({ color: isRainy ? 0x4f3827 : 0x7c5c3b, roughness: 0.95 });
  const bt = 0.85;
  const bh = 0.28;
  [
    { bw: w + bt, bd: bt, bx: 0, bz: -d / 2 },
    { bw: w + bt, bd: bt, bx: 0, bz: d / 2 },
    { bw: bt, bd: d, bx: -w / 2, bz: 0 },
    { bw: bt, bd: d, bx: w / 2, bz: 0 },
  ].forEach((b) => {
    const bm = new THREE.Mesh(new THREE.BoxGeometry(b.bw, bh, b.bd), bundMat);
    bm.position.set(b.bx, bh * 0.5, b.bz);
    bm.castShadow = true;
    bm.receiveShadow = true;
    g.add(bm);
  });

  // Freshly turned parallel soil furrow ridges (InstancedMesh Kud / Nali)
  const ridgeSpacing = 1.4;
  const ridgeCount = Math.max(6, Math.floor((d - 2.4) / ridgeSpacing));
  const ridgeGeo = new THREE.CylinderGeometry(0.16, 0.34, w - 2.4, 5);
  ridgeGeo.rotateZ(Math.PI / 2);
  const ridgeMat = new THREE.MeshStandardMaterial({
    color: isRainy ? 0x2e1f14 : 0x4a2f1a,
    roughness: isRainy ? 0.38 : 0.96,
  });
  const ridges = new THREE.InstancedMesh(ridgeGeo, ridgeMat, ridgeCount);
  ridges.receiveShadow = true;
  ridges.castShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < ridgeCount; i++) {
    const pz = -d * 0.5 + 1.5 + i * ridgeSpacing;
    dummy.position.set(0, 0.14, pz);
    dummy.updateMatrix();
    ridges.setMatrixAt(i, dummy.matrix);
  }
  ridges.instanceMatrix.needsUpdate = true;
  ridges.computeBoundingSphere();
  g.add(ridges);

  return g;
}

export function createBullockHalPlow(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'BullockHalPlow';

  const oxWhite = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85 });
  const oxTan = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.72, roughness: 0.38 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc68652, roughness: 0.75 });
  const dhotiMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.86 });
  const pagdiMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.8 });

  // Pair of Indian Oxen pulling forward (+Z)
  [-0.78, 0.78].forEach((oxX, idx) => {
    const ox = new THREE.Group();
    ox.name = idx === 0 ? 'oxLeft' : 'oxRight';
    ox.position.set(oxX, 0, 1.35);
    const mat = idx === 0 ? oxWhite : oxTan;

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.82, 1.55), mat);
    body.position.set(0, 1.05, 0);
    body.castShadow = true;
    ox.add(body);

    const hump = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), mat);
    hump.position.set(0, 1.5, 0.45);
    ox.add(hump);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.56), mat);
    head.position.set(0, 1.25, 0.95);
    head.castShadow = true;
    ox.add(head);

    [-0.22, 0.22].forEach((hx) => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.42, 6), hornMat);
      horn.position.set(hx, 1.55, 0.95);
      horn.rotation.z = hx > 0 ? -0.45 : 0.45;
      ox.add(horn);
    });

    [-0.2, 0.2].forEach((lx) => {
      [-0.5, 0.5].forEach((lz) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.72, 7), mat);
        leg.position.set(lx, 0.36, lz);
        leg.castShadow = true;
        ox.add(leg);
      });
    });

    g.add(ox);
  });

  // Wooden Yoke (Jua) + Long Draw Beam (Haris)
  const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.0, 8), woodMat);
  yoke.rotation.z = Math.PI / 2;
  yoke.position.set(0, 1.48, 1.82);
  yoke.castShadow = true;
  g.add(yoke);

  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 2.75, 8), woodMat);
  beam.rotation.x = Math.PI / 2 - 0.24;
  beam.position.set(0, 1.05, 0.55);
  beam.castShadow = true;
  g.add(beam);

  // Desi Wooden Plow (Hal) + Iron Share (Fali) digging into furrow
  const plowBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.95), woodMat);
  plowBody.position.set(0, 0.28, -0.75);
  plowBody.rotation.x = 0.25;
  plowBody.castShadow = true;
  g.add(plowBody);

  const fali = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 4), ironMat);
  fali.rotation.x = Math.PI / 2 + 0.3;
  fali.position.set(0, 0.14, -0.35);
  g.add(fali);

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.15, 7), woodMat);
  handle.rotation.x = -0.38;
  handle.position.set(0, 0.85, -1.1);
  g.add(handle);

  // Farmer walking behind holding the Hal
  const farmer = new THREE.Group();
  farmer.name = 'farmer';
  farmer.position.set(0.15, 0, -1.65);
  [-0.14, 0.14].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.82, 7), dhotiMat);
    leg.position.set(lx, 0.41, 0);
    leg.castShadow = true;
    farmer.add(leg);
  });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.9, 8), dhotiMat);
  torso.position.set(0, 1.2, 0);
  torso.rotation.x = 0.22;
  torso.castShadow = true;
  farmer.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 7), skinMat);
  head.position.set(0, 1.82, 0.12);
  farmer.add(head);
  const pagdi = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.09, 6, 12), pagdiMat);
  pagdi.rotation.x = Math.PI / 2;
  pagdi.position.set(0, 1.96, 0.12);
  farmer.add(pagdi);
  g.add(farmer);

  return g;
}

export function createTractorWithHal(): THREE.Group {
  const g = createVillageTractor(1);
  const ironFrameMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48, metalness: 0.35 });
  const tineMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.35 });

  // Heavy rear 5-tine iron cultivator plow (Tractor Hal)
  const frame = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.14, 0.95), ironFrameMat);
  frame.position.set(0, 0.56, -2.35);
  frame.castShadow = true;
  g.add(frame);

  [-1.0, -0.5, 0, 0.5, 1.0].forEach((tx, idx) => {
    const tz = idx % 2 === 0 ? -2.15 : -2.58;
    const tine = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.62, 0.12), tineMat);
    tine.position.set(tx, 0.32, tz);
    tine.rotation.x = 0.25;
    tine.castShadow = true;
    g.add(tine);
  });

  // Hitch links
  [-0.5, 0.5].forEach((hx) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.0), tineMat);
    bar.position.set(hx, 0.56, -1.65);
    g.add(bar);
  });

  return g;
}

// -------------------------------------------------------------
// 42. Gaon Haat Bazaar (Multi-Stall Harvest Market Plaza)
// -------------------------------------------------------------
export function createGaonBazaar(isRainy: boolean): THREE.Group {
  const g = new THREE.Group();
  g.name = 'GaonHaatBazaar';

  // Stone-cobble / dry raised earthen haat chowk floor
  const plazaMat = new THREE.MeshStandardMaterial({
    color: isRainy ? 0x6b5642 : 0xb8966e,
    roughness: isRainy ? 0.7 : 0.94,
  });
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(40, isRainy ? 0.24 : 0.12, 30), plazaMat);
  plaza.position.y = isRainy ? 0.12 : 0.06;
  plaza.receiveShadow = true;
  g.add(plaza);

  // Welcome Bamboo Gate & Festive Bazaar Sign on South entrance (+Z)
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.88 });
  [-4.2, 4.2].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 4.2, 8), bambooMat);
    post.position.set(px, 2.1, 14.5);
    post.castShadow = true;
    g.add(post);
  });
  const bannerTex = makeMelaSignTexture('GAON HAAT BAZAAR • TAJA FASAL', '#b45309', '#fef08a');
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 1.35, 0.2),
    new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.5 })
  );
  banner.position.set(0, 3.85, 14.5);
  banner.castShadow = true;
  g.add(banner);

  // Helper to construct each colorful Desi Bazaar Mandi Stall
  const buildStall = (
    sx: number,
    sz: number,
    rotY: number,
    awningHex: number,
    title: string,
    produceKind: 'sarson' | 'gehu' | 'makka' | 'ganna' | 'dhan' | 'bagicha'
  ) => {
    const st = new THREE.Group();
    st.position.set(sx, isRainy ? 0.2 : 0.1, sz);
    st.rotation.y = rotY;

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.88 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: awningHex, roughness: 0.72, side: THREE.DoubleSide });

    // Wooden counter & 4 bamboo canopy poles
    const counter = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.95, 1.9), tableMat);
    counter.position.set(0, 0.48, 0);
    counter.castShadow = true;
    counter.receiveShadow = true;
    st.add(counter);

    [
      [-2.1, -0.95],
      [2.1, -0.95],
      [-2.1, 0.95],
      [2.1, 0.95],
    ].forEach(([px, pz]) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 3.1, 7), woodMat);
      pole.position.set(px, 1.55, pz);
      pole.castShadow = true;
      st.add(pole);
    });

    const roof = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.14, 2.8), canopyMat);
    roof.position.set(0, 3.05, 0.12);
    roof.rotation.x = 0.14;
    roof.castShadow = true;
    st.add(roof);

    const signT = makeMelaSignTexture(title, '#1e293b', '#fde047');
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.56, 0.1),
      new THREE.MeshStandardMaterial({ map: signT, roughness: 0.5 })
    );
    signBoard.position.set(0, 2.75, 1.45);
    st.add(signBoard);

    // Produce Heaps, Sacks (Bori) & Baskets (Tokri) on & around counter!
    const sackMat = new THREE.MeshStandardMaterial({ color: 0xc29b61, roughness: 0.95 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.25 });

    // Hanging Brass Taraju Scale
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 6), brassMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(-1.3, 2.15, 0.65);
    st.add(bar);
    [-0.45, 0.45].forEach((px) => {
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.12, 0.08, 10), brassMat);
      pan.position.set(-1.3 + px, 1.75, 0.65);
      st.add(pan);
    });

    // Gunny Sack (Bori) next to stall
    [-1.4, 1.5].forEach((bx) => {
      const bori = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.82, 8), sackMat);
      bori.position.set(bx, 0.41, 1.25);
      bori.castShadow = true;
      st.add(bori);
    });

    // Distinct Crop / Fruit Stock Display on counter
    if (produceKind === 'sarson') {
      const m = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.82 });
      [-0.7, 0.4, 1.3].forEach((hx) => {
        const heap = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.52, 8), m);
        heap.position.set(hx, 1.2, 0.2);
        st.add(heap);
      });
    } else if (produceKind === 'gehu') {
      const m = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.86 });
      [-0.8, 0.2, 1.2].forEach((hx) => {
        const sheaf = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.68, 8), m);
        sheaf.position.set(hx, 1.25, 0.15);
        st.add(sheaf);
      });
    } else if (produceKind === 'makka') {
      const cobMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.65 });
      for (let c = 0; c < 8; c++) {
        const cob = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.34, 4, 6), cobMat);
        cob.rotation.set(0.3, c * 0.6, Math.PI / 2);
        cob.position.set(-1.1 + (c % 4) * 0.65, 1.12 + Math.floor(c / 4) * 0.18, 0.15);
        st.add(cob);
      }
    } else if (produceKind === 'ganna') {
      const caneMat = new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.6 });
      for (let k = 0; k < 7; k++) {
        const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 2.2, 6), caneMat);
        cane.position.set(-1.2 + k * 0.38, 1.15, -0.65);
        cane.rotation.x = 0.22;
        st.add(cane);
      }
    } else if (produceKind === 'dhan') {
      const riceMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 });
      [-0.7, 0.4, 1.3].forEach((hx) => {
        const bowl = new THREE.Mesh(new THREE.ConeGeometry(0.54, 0.48, 8), riceMat);
        bowl.position.set(hx, 1.18, 0.15);
        st.add(bowl);
      });
    } else {
      // Bagicha fruits: Mango, Banana, Litchi, Kathal, Jamun!
      [
        { x: -1.3, c: 0xf59e0b, r: 0.22 },
        { x: -0.5, c: 0xfacc15, r: 0.22 },
        { x: 0.3, c: 0xe11d48, r: 0.2 },
        { x: 1.1, c: 0x84cc16, r: 0.32 },
        { x: 1.7, c: 0x581c87, r: 0.2 },
      ].forEach((f) => {
        const tok = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.28, 0.24, 8), sackMat);
        tok.position.set(f.x, 1.07, 0.18);
        st.add(tok);
        const fr = new THREE.Mesh(new THREE.SphereGeometry(f.r, 8, 7), new THREE.MeshStandardMaterial({ color: f.c, roughness: 0.45 }));
        fr.position.set(f.x, 1.24, 0.18);
        st.add(fr);
      });
    }

    // Shopkeeper behind counter
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc68652, roughness: 0.75 });
    const kMat = new THREE.MeshStandardMaterial({ color: awningHex, roughness: 0.82 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.9, 8), kMat);
    body.position.set(0, 1.15, -1.25);
    st.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 7), skinMat);
    head.position.set(0, 1.82, -1.25);
    st.add(head);

    g.add(st);
  };

  buildStall(-12, -10, 0, 0xd97706, 'SARSON MANDI', 'sarson');
  buildStall(-2, -11, 0, 0xca8a04, 'GEHU BHANDAR', 'gehu');
  buildStall(8, -11, 0, 0x16a34a, 'BHUTTA DUKAAN', 'makka');
  buildStall(14.5, -2, -Math.PI / 2, 0x059669, 'GANNA & GUD', 'ganna');
  buildStall(13.5, 8, -Math.PI / 2, 0x0284c7, 'DHAN CHAWAL', 'dhan');
  buildStall(-13.5, 4, Math.PI / 2, 0xe11d48, 'BAGICHA PHAL', 'bagicha');

  // Central Haat Stone Chabutra & Fruit Cart Display
  const centerPad = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 4.6, 0.42, 12),
    new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.9 })
  );
  centerPad.position.set(0, isRainy ? 0.32 : 0.22, 0);
  centerPad.receiveShadow = true;
  g.add(centerPad);

  return g;
}

export function createHarvestWorker(
  produceKind: 'sarson' | 'gehu' | 'makka' | 'ganna' | 'dhan' | 'bagicha',
  variant: number = 0
): THREE.Group {
  const g = new THREE.Group();
  g.name = `HarvestWorker_${produceKind}`;

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc68652, roughness: 0.75 });
  const kurtaHex = [0xf8fafc, 0x38bdf8, 0xf59e0b, 0x22c55e, 0xe11d48, 0xa855f7][variant % 6];
  const kurtaMat = new THREE.MeshStandardMaterial({ color: kurtaHex, roughness: 0.84 });
  const dhotiMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.88 });
  const basketMat = new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.9 });

  const leftLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.76, 7), dhotiMat);
  leftLeg.name = 'leftLeg';
  leftLeg.position.set(-0.14, 0.38, 0);
  leftLeg.castShadow = true;
  g.add(leftLeg);

  const rightLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.76, 7), dhotiMat);
  rightLeg.name = 'rightLeg';
  rightLeg.position.set(0.14, 0.38, 0);
  rightLeg.castShadow = true;
  g.add(rightLeg);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.88, 9), kurtaMat);
  torso.position.set(0, 1.15, 0);
  torso.castShadow = true;
  g.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 9, 8), skinMat);
  head.position.set(0, 1.78, 0);
  head.castShadow = true;
  g.add(head);

  // White/Saffron Gamchha wrap on head
  const pagdi = new THREE.Mesh(
    new THREE.TorusGeometry(0.21, 0.075, 6, 12),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.85 })
  );
  pagdi.rotation.x = Math.PI / 2;
  pagdi.position.set(0, 1.92, 0);
  g.add(pagdi);

  const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.42, 4, 6), kurtaMat);
  armL.name = 'armL';
  armL.position.set(-0.34, 1.32, 0);
  g.add(armL);

  const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.42, 4, 6), kurtaMat);
  armR.name = 'armR';
  armR.position.set(0.34, 1.32, 0);
  g.add(armR);

  // Full Loaded Crop/Fruit Tokri Basket carried on head!
  const carryLoad = new THREE.Group();
  carryLoad.name = 'carryLoad';
  carryLoad.position.set(0, 2.08, 0);

  const tokri = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.28, 0.28, 10), basketMat);
  tokri.castShadow = true;
  carryLoad.add(tokri);

  if (produceKind === 'ganna') {
    const caneMat = new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.65 });
    for (let k = -1; k <= 1; k++) {
      const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.2, 6), caneMat);
      cane.rotation.x = Math.PI / 2;
      cane.position.set(k * 0.12, 0.18, 0);
      carryLoad.add(cane);
    }
  } else {
    const loadHex =
      produceKind === 'sarson'
        ? 0xfacc15
        : produceKind === 'gehu'
        ? 0xeab308
        : produceKind === 'makka'
        ? 0xf59e0b
        : produceKind === 'dhan'
        ? 0xf1f5f9
        : 0xe11d48;
    const mound = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 9, 7),
      new THREE.MeshStandardMaterial({ color: loadHex, roughness: 0.65 })
    );
    mound.scale.set(1.0, 0.72, 1.0);
    mound.position.y = 0.18;
    carryLoad.add(mound);
  }
  g.add(carryLoad);

  return g;
}

