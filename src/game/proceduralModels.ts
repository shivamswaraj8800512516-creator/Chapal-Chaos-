/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BirdSpecies,
  buildRealisticBird,
  buildRealisticCow,
  buildRealisticDog,
  buildRealisticGoat,
  buildRealisticHorse,
  buildRealisticOx,
  buildRealisticShip,
  ShipHandle,
  updateRealisticShip,
} from './realisticAnimals';
import {
  buildRealisticCropField,
  RealisticCropKind,
} from './realisticCrops';
import {
  buildRealisticMandir,
  MandirVariant,
} from './realisticMandir';
import {
  CropFieldInletNotch,
  VILLAGE_CANALS,
  VILLAGE_LAKE,
} from './villageLayout';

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
let _khanjaRoadPBR: PBRTextureSet;
let _khanjaSpurPBR: PBRTextureSet;
let _plasterPBR: PBRTextureSet;
let _clayWallPBR: PBRTextureSet;
let _thatchPBR: PBRTextureSet;
let _barkPBR: PBRTextureSet;
let _smoothBarkPBR: PBRTextureSet;
let _leafPBR: PBRTextureSet;
let _leafBoughPBR: PBRTextureSet;
let _bananaLeafPBR: PBRTextureSet;
let _palmFrondPBR: PBRTextureSet;
let _papayaLeafPBR: PBRTextureSet;
let _neemLeafPBR: PBRTextureSet;
let _ashokaLeafPBR: PBRTextureSet;
let _peepalLeafPBR: PBRTextureSet;
let _melaPlazaPBR: PBRTextureSet;
let _signTexture: THREE.CanvasTexture;

export function setTextureAnisotropy(aniso: number) {
  const clamped = Math.max(1, Math.min(16, Math.floor(aniso || 1)));
  if (clamped === _maxAnisotropy && _texturesInitialized) return;
  _maxAnisotropy = clamped;
  const sets = [
    _paverPBR, _asphaltPBR, _mudPBR, _rainyWetGrassPBR, _sarsonPBR, _grassPBR,
    _dirtPBR, _khanjaRoadPBR, _khanjaSpurPBR, _plasterPBR, _clayWallPBR, _thatchPBR,
    _barkPBR, _smoothBarkPBR, _leafPBR, _leafBoughPBR, _bananaLeafPBR, _palmFrondPBR,
    _papayaLeafPBR, _neemLeafPBR, _ashokaLeafPBR, _peepalLeafPBR, _melaPlazaPBR,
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

  // Helper: Photorealistic Seamless Botanical Clover + Grass + Wildflower + Earth Meadow PBR (zero plastic green!)
  const buildBotanicalMeadowPBR = (isWet: boolean, repeat: number, seedBase: number): PBRTextureSet => {
    const size = 512;
    const cMap = document.createElement('canvas');
    cMap.width = size;
    cMap.height = size;
    const ctx = cMap.getContext('2d')!;
    const img = ctx.createImageData(size, size);

    const cRough = document.createElement('canvas');
    cRough.width = size;
    cRough.height = size;
    const ctxR = cRough.getContext('2d')!;
    const imgR = ctxR.createImageData(size, size);

    const height = new Float32Array(size * size);
    const covMask = new Float32Array(size * size);

    // Layer 1: Organic mottled rural damp soil / sparse grass base
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const patch = fbmTile(u, v, 4, 4, seedBase);
        const clump = fbmTile(u, v, 14, 3, seedBase + 17);
        const micro = tileableNoise(u, v, 96, seedBase + 31);
        const flowBand = isWet ? fbmTile(u * 1.4, v * 0.7, 5, 3, seedBase + 47) : 1.0;
        const wetStreak = isWet ? clamp01((0.46 - flowBand) * 3.2) : 0.0;

        // Organic bare earth openings revealing warm damp mitti & grit
        const greenCov = clamp01((patch * 0.68 + clump * 0.48 - 0.34) * 2.55);
        covMask[y * size + x] = greenCov;

        const soilR = (isWet ? 76 : 122) + (clump - 0.5) * 32 + (micro - 0.5) * 26;
        const soilG = (isWet ? 68 : 108) + (clump - 0.5) * 28 + (micro - 0.5) * 24;
        const soilB = (isWet ? 56 : 86) + (clump - 0.5) * 22 + (micro - 0.5) * 20;

        const vegR = (isWet ? 42 : 66) + clump * 26 + (micro - 0.5) * 18;
        const vegG = (isWet ? 92 : 114) + clump * 38 + (micro - 0.5) * 22;
        const vegB = (isWet ? 38 : 42) + clump * 16 + (micro - 0.5) * 12;

        let r = lerp(soilR, vegR, greenCov * 0.85);
        let g = lerp(soilG, vegG, greenCov * 0.85);
        let b = lerp(soilB, vegB, greenCov * 0.85);
        let h = lerp(0.18 + micro * 0.14, 0.34 + clump * 0.18, greenCov);
        let rough = lerp(isWet ? 0.68 : 0.96, isWet ? 0.58 : 0.84, greenCov);

        if (isWet && wetStreak > 0.01) {
          r = lerp(r, 48 + micro * 12, wetStreak * 0.42);
          g = lerp(g, 82 + micro * 14, wetStreak * 0.42);
          b = lerp(b, 72 + micro * 16, wetStreak * 0.42);
          h = lerp(h, 0.12, wetStreak * 0.5);
          rough = lerp(rough, 0.24, wetStreak * 0.72);
        }

        const idx = (y * size + x) * 4;
        img.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
        img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
        img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
        img.data[idx + 3] = 255;

        const rv = Math.max(0, Math.min(255, Math.round(clamp01(rough) * 255)));
        imgR.data[idx] = rv;
        imgR.data[idx + 1] = rv;
        imgR.data[idx + 2] = rv;
        imgR.data[idx + 3] = 255;
        height[y * size + x] = clamp01(h);
      }
    }
    ctx.putImageData(img, 0, 0);
    ctxR.putImageData(imgR, 0, 0);

    // Deterministic seamless wrapped stamp helper (draws across all wrapped tile borders)
    const rng = (i: number, salt: number) => hash2(i * 13 + 7, salt * 29 + 3, 2048, seedBase + 101);
    const wrapDraw = (px: number, py: number, pad: number, fn: (ox: number, oy: number) => void) => {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ox = px + dx * size;
          const oy = py + dy * size;
          if (ox < -pad || ox > size + pad || oy < -pad || oy > size + pad) continue;
          fn(ox, oy);
        }
      }
    };
    const bumpDisc = (cx: number, cy: number, rad: number, delta: number) => {
      const rCeil = Math.ceil(rad);
      for (let dy = -rCeil; dy <= rCeil; dy++) {
        const y = ((Math.floor(cy) + dy) % size + size) % size;
        for (let dx = -rCeil; dx <= rCeil; dx++) {
          const d = Math.hypot(dx, dy);
          if (d > rad) continue;
          const x = ((Math.floor(cx) + dx) % size + size) % size;
          const falloff = 1 - d / rad;
          height[y * size + x] = clamp01(height[y * size + x] + delta * falloff);
        }
      }
    };

    // Layer 2: Crushed pale limestone / brick rubble chips embedded in exposed earth patches
    for (let i = 0; i < 85; i++) {
      const px = rng(i, 1) * size;
      const py = rng(i, 2) * size;
      if (covMask[Math.floor(py) * size + Math.floor(px)] > 0.62) continue;
      const rr = 2.5 + rng(i, 3) * 5.2;
      const shade = Math.round((isWet ? 102 : 148) + rng(i, 4) * 38);
      const warm = rng(i, 5) > 0.55 ? 10 : 0;
      wrapDraw(px, py, 10, (ox, oy) => {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(rng(i, 6) * Math.PI * 2);
        ctx.fillStyle = `rgba(${shade + warm}, ${shade}, ${shade - 8}, 0.86)`;
        ctx.beginPath();
        ctx.moveTo(-rr, -rr * 0.4);
        ctx.lineTo(rr * 0.3, -rr * 0.72);
        ctx.lineTo(rr, rr * 0.15);
        ctx.lineTo(rr * 0.25, rr * 0.68);
        ctx.lineTo(-rr * 0.7, rr * 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(38, 30, 22, 0.35)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.restore();
      });
      bumpDisc(px, py, rr, 0.22);
    }

    // Layer 3: Lush Three-Leaf Wild Clover (Khatti-Buti / Oxalis) Mats like IMG20261230150622
    const cloverTones = isWet
      ? ['#2f6f26', '#3d832c', '#2a6220', '#4f9132', '#39752a']
      : ['#4b8930', '#5b9c38', '#3e7728', '#6cac40', '#518b2d', '#73a845'];

    for (let i = 0; i < 360; i++) {
      const px = rng(i, 11) * size;
      const py = rng(i, 12) * size;
      const cm = covMask[Math.floor(py) * size + Math.floor(px)];
      if (cm < 0.28 && rng(i, 13) > 0.24) continue;
      const leafR = 4.2 + rng(i, 14) * 5.2;
      const rot = rng(i, 15) * Math.PI * 2;
      const col = cloverTones[i % cloverTones.length];
      wrapDraw(px, py, 16, (ox, oy) => {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(rot);
        // Subtle dark ground AO shadow underneath each clover cluster
        ctx.fillStyle = 'rgba(18, 34, 12, 0.32)';
        ctx.beginPath();
        ctx.arc(0.8, 1.3, leafR * 1.18, 0, Math.PI * 2);
        ctx.fill();
        // 3 heart-lobed leaflets radiating naturally
        for (let l = 0; l < 3; l++) {
          ctx.save();
          ctx.rotate((l * Math.PI * 2) / 3);
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(-leafR * 0.72, -leafR * 0.55, -leafR * 0.6, -leafR * 1.25, -leafR * 0.08, -leafR * 0.96);
          ctx.bezierCurveTo(leafR * 0.55, -leafR * 1.25, leafR * 0.72, -leafR * 0.55, 0, 0);
          ctx.fill();
          ctx.strokeStyle = 'rgba(26, 56, 16, 0.28)';
          ctx.lineWidth = 0.65;
          ctx.stroke();
          // Tiny pale midrib highlight
          ctx.strokeStyle = 'rgba(195, 232, 130, 0.26)';
          ctx.lineWidth = 0.55;
          ctx.beginPath();
          ctx.moveTo(0, -1);
          ctx.lineTo(0, -leafR * 0.66);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      });
      bumpDisc(px, py, leafR * 1.15, 0.16);
      // Slightly smoother organic wax on fresh clover leaves
      wrapDraw(px, py, 12, (ox, oy) => {
        ctxR.fillStyle = isWet ? 'rgba(110,110,110,0.45)' : 'rgba(178,178,178,0.42)';
        ctxR.beginPath();
        ctxR.arc(ox, oy, leafR * 1.05, 0, Math.PI * 2);
        ctxR.fill();
      });
    }

    // Layer 4: Broad Veined Wild Plant Leaves nestled in clover patches
    for (let i = 0; i < 24; i++) {
      const px = rng(i, 21) * size;
      const py = rng(i, 22) * size;
      if (covMask[Math.floor(py) * size + Math.floor(px)] < 0.45) continue;
      const lr = 10 + rng(i, 23) * 9;
      const rot = rng(i, 24) * Math.PI * 2;
      wrapDraw(px, py, 26, (ox, oy) => {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(rot);
        ctx.fillStyle = 'rgba(16, 32, 10, 0.28)';
        ctx.beginPath();
        ctx.ellipse(1.5, 2.0, lr, lr * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isWet ? '#377828' : '#539434';
        ctx.beginPath();
        ctx.ellipse(0, 0, lr, lr * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(182, 224, 118, 0.42)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-lr * 0.85, 0);
        ctx.lineTo(lr * 0.85, 0);
        ctx.stroke();
        ctx.restore();
      });
      bumpDisc(px, py, lr * 0.72, 0.14);
    }

    // Layer 5: Slender Curving Grass Blades peeking out across clover & soil edges
    for (let i = 0; i < 460; i++) {
      const px = rng(i, 31) * size;
      const py = rng(i, 32) * size;
      const ang = rng(i, 33) * Math.PI * 2;
      const len = 7 + rng(i, 34) * 14;
      const bend = (rng(i, 35) - 0.5) * 6;
      const bCol = isWet
        ? (i % 3 === 0 ? '#508d38' : '#326e26')
        : (i % 4 === 0 ? '#88a846' : i % 2 === 0 ? '#5f9a36' : '#407524');
      wrapDraw(px, py, 20, (ox, oy) => {
        ctx.strokeStyle = bCol;
        ctx.lineWidth = 1.0 + rng(i, 36) * 1.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.quadraticCurveTo(
          ox + Math.cos(ang) * len * 0.5 - Math.sin(ang) * bend,
          oy + Math.sin(ang) * len * 0.5 + Math.cos(ang) * bend,
          ox + Math.cos(ang) * len,
          oy + Math.sin(ang) * len
        );
        ctx.stroke();
      });
    }

    // Layer 6: Tiny Delicate White Desi Wildflowers scattered right inside clover mats
    for (let i = 0; i < 95; i++) {
      const px = rng(i, 41) * size;
      const py = rng(i, 42) * size;
      if (covMask[Math.floor(py) * size + Math.floor(px)] < 0.36) continue;
      const fr = 1.6 + rng(i, 43) * 1.4;
      const rot = rng(i, 44) * Math.PI * 2;
      wrapDraw(px, py, 8, (ox, oy) => {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(rot);
        ctx.fillStyle = 'rgba(246, 248, 242, 0.92)';
        for (let p = 0; p < 5; p++) {
          const a = (p * Math.PI * 2) / 5;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * fr, Math.sin(a) * fr, fr * 0.62, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#e5cf6a';
        ctx.beginPath();
        ctx.arc(0, 0, fr * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    }

    // Layer 7: Dry Curled Golden-Brown Fallen Leaves & Twig Flecks
    for (let i = 0; i < 18; i++) {
      const px = rng(i, 51) * size;
      const py = rng(i, 52) * size;
      const lr = 4.5 + rng(i, 53) * 5.0;
      const rot = rng(i, 54) * Math.PI * 2;
      wrapDraw(px, py, 14, (ox, oy) => {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(rot);
        ctx.fillStyle = isWet ? '#6c4d2e' : '#a9814c';
        ctx.beginPath();
        ctx.ellipse(0, 0, lr, lr * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(60, 40, 20, 0.45)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
        ctx.restore();
      });
    }

    const cNorm = createNormalFromHeight(height, size, isWet ? 3.8 : 4.2);
    return {
      map: configureTex(new THREE.CanvasTexture(cMap), repeat, repeat, true),
      normalMap: configureTex(new THREE.CanvasTexture(cNorm), repeat, repeat, false),
      roughnessMap: configureTex(new THREE.CanvasTexture(cRough), repeat, repeat, false),
    };
  };

  // 3b. Rain-Soaked Lush Monsoon Clover, Grass & Wildflower Meadow
  _rainyWetGrassPBR = buildBotanicalMeadowPBR(true, 52, 173);

  // 4. Real Indian Clover, Wildflower & Earth Meadow (Replaces flat plastic green!)
  _grassPBR = buildBotanicalMeadowPBR(false, 56, 211);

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

  // 5B. Authentic Indian Village Khanja Road (512px: Dusty Kachhi Mitti + 45° Herringbone Brick Lane + Grass Edge + Sunken Muddy Ditch)
  const sampleHerringbone = (u: number, v: number, repsU: number, repsV: number, seedBase: number) => {
    const px = u * repsU;
    const py = v * repsV;
    const S = px + py;
    const T = px - py;
    const ix = Math.floor(S);
    const iy = Math.floor(T);
    const k = ((ix + iy) % 4 + 4) % 4;
    let bx: number;
    let by: number;
    let bu: number;
    let bv: number;
    if (k === 0) {
      bx = ix; by = iy;
      bu = S - ix; bv = T - iy;
    } else if (k === 1) {
      bx = ix - 1; by = iy;
      bu = S - (ix - 1); bv = T - iy;
    } else if (k === 2) {
      bx = ix; by = iy;
      bu = T - iy; bv = S - ix;
    } else {
      bx = ix; by = iy - 1;
      bu = T - (iy - 1); bv = S - ix;
    }
    const edgeDist = Math.min(bu, 2 - bu, bv, 1 - bv);
    const bSeed = hash2(bx, by, 64, seedBase);
    const bSeed2 = hash2(bx + 19, by + 31, 64, seedBase + 13);
    const chipN = tileableNoise(u, v, 96, seedBase + 29);
    const groutW = 0.088 + (chipN - 0.5) * 0.05;
    const isMortar = edgeDist < groutW;
    const bevel = clamp01((edgeDist - groutW * 0.5) / 0.14);
    return { isMortar, bevel, bSeed, bSeed2, chipN };
  };

  const smoothBand = (edge0: number, edge1: number, x: number) => {
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  };

  _khanjaRoadPBR = buildPBRSet(512, 1, 1, 4.6, (_x, _y, u, v) => {
    const warp = fbmTile(u, v, 4, 3, 709);
    const warpFine = fbmTile(u, v, 12, 3, 727);
    const grain = fbmTile(u, v, 32, 2, 743);
    const grit = tileableNoise(u, v, 96, 757);
    const dustPatch = fbmTile(u, v, 6, 4, 773);
    const dustFine = fbmTile(u, v, 18, 3, 787);

    // Subtle organic horizontal wandering of lane boundaries along road length
    const wShift = (warp - 0.5) * 0.036 + (warpFine - 0.5) * 0.014;

    // 1. Compacted pale sandy-taupe / dusty ochre-grey village earth (left wide track: u 0.04..0.48)
    const wheelTrackL = Math.exp(-Math.pow((u - 0.22 + wShift * 0.4) / 0.068, 2));
    const wheelTrackR = Math.exp(-Math.pow((u - 0.38 + wShift * 0.3) / 0.055, 2));
    const trackPress = Math.min(1, wheelTrackL * 0.85 + wheelTrackR * 0.55);
    const isPebble = grit > 0.945 ? 1 : 0;
    const isStrawFleck = grit > 0.905 && grit < 0.922 && warpFine > 0.55 ? 1 : 0;

    let dustR = 178 + (grain - 0.5) * 32 + (dustPatch - 0.5) * 24 - trackPress * 14 + isPebble * 28 + isStrawFleck * 22;
    let dustG = 165 + (grain - 0.5) * 28 + (dustPatch - 0.5) * 22 - trackPress * 13 + isPebble * 26 + isStrawFleck * 14;
    let dustB = 144 + (grain - 0.5) * 24 + (dustPatch - 0.5) * 18 - trackPress * 11 + isPebble * 22 - isStrawFleck * 18;
    let dustH = 0.52 + (grain - 0.5) * 0.14 - trackPress * 0.09 + isPebble * 0.16;
    let dustRough = clamp01(0.9 - trackPress * 0.08 - isPebble * 0.12 + (grit - 0.5) * 0.08);

    // 2. Authentic 45° herringbone clay-brick khanja lane (u ~0.41..0.77), weathered & dust-buried!
    const brickLeftEdge = 0.41 + wShift * 1.4;
    const brickRightEdge = 0.765 + wShift * 0.85;
    const brickMask = smoothBand(brickLeftEdge - 0.045, brickLeftEdge + 0.055, u) *
      (1 - smoothBand(brickRightEdge - 0.025, brickRightEdge + 0.025, u));

    let r = dustR;
    let g = dustG;
    let b = dustB;
    let h = dustH;
    let rough = dustRough;

    if (brickMask > 0.01) {
      const hb = sampleHerringbone(u, v, 16, 12, 811);
      // Weathered sun-bleached terracotta/beige-grey bricks (never bright flat red!)
      const warmVar = (hb.bSeed - 0.5) * 26;
      const shadeVar = (hb.bSeed2 - 0.5) * 24;
      const bR = 178 + warmVar + shadeVar + (grain - 0.5) * 22;
      const bG = 158 + warmVar * 0.45 + shadeVar + (grain - 0.5) * 20;
      const bB = 136 - warmVar * 0.15 + shadeVar + (grain - 0.5) * 18;
      // Dusty mortar seams recessed cleanly between bricks
      const mR = 150 + (grain - 0.5) * 26;
      const mG = 138 + (grain - 0.5) * 22;
      const mB = 119 + (grain - 0.5) * 18;

      let brR = hb.isMortar ? mR : lerp(mR, bR, 0.45 + hb.bevel * 0.55);
      let brG = hb.isMortar ? mG : lerp(mG, bG, 0.45 + hb.bevel * 0.55);
      let brB = hb.isMortar ? mB : lerp(mB, bB, 0.45 + hb.bevel * 0.55);
      let brH = hb.isMortar ? 0.28 + grain * 0.08 : 0.62 + hb.bevel * 0.28 + (hb.bSeed2 - 0.5) * 0.08 + (grain - 0.5) * 0.08;
      let brRough = hb.isMortar ? 0.96 : clamp01(0.84 + (hb.bSeed - 0.5) * 0.1 + (grain - 0.5) * 0.08);

      // Irregular windblown dust patches partially burying sections of the herringbone brickwork
      const leftDrift = smoothBand(0.55, 0.39, u) * 0.68;
      const randomDrift = smoothBand(0.46, 0.74, dustPatch * 0.72 + dustFine * 0.28) * 0.76;
      const dustCover = clamp01(leftDrift + randomDrift * (1 - 0.35 * smoothBand(0.68, 0.74, u)));

      brR = lerp(brR, dustR, dustCover * 0.92);
      brG = lerp(brG, dustG, dustCover * 0.92);
      brB = lerp(brB, dustB, dustCover * 0.92);
      brH = lerp(brH, dustH + 0.04, dustCover * 0.72);
      brRough = lerp(brRough, dustRough, dustCover * 0.85);

      r = lerp(r, brR, brickMask);
      g = lerp(g, brG, brickMask);
      b = lerp(b, brB, brickMask);
      h = lerp(h, brH, brickMask);
      rough = lerp(rough, brRough, brickMask);
    }

    // 3. Narrow sparse grass/weed edge creeping onto right brick border (u ~0.76..0.83)
    //    AND lush grassy verge feather on both extreme sides (left u < 0.07, right u > 0.915)
    const grassBlade = fbmTile(u * 2.2, v * 2.2, 18, 2, 859);
    const grassClump = fbmTile(u, v, 10, 3, 877);
    const dryStraw = smoothBand(0.55, 0.82, fbmTile(u, v, 16, 2, 887));
    const grR = lerp(92 + grassBlade * 38, 152 + grassBlade * 24, dryStraw * 0.58);
    const grG = lerp(118 + grassBlade * 44, 138 + grassBlade * 22, dryStraw * 0.42);
    const grB = lerp(52 + grassBlade * 22, 86 + grassBlade * 16, dryStraw * 0.45);
    const grH = 0.58 + grassBlade * 0.28;

    const leftGrassMask = (1 - smoothBand(0.015, 0.085 + wShift * 0.6, u)) * (0.55 + grassClump * 0.45);
    const midShoulderGrass = smoothBand(0.745 + wShift * 0.5, 0.79 + wShift * 0.5, u) *
      (1 - smoothBand(0.82 + wShift * 0.4, 0.855 + wShift * 0.4, u)) *
      (0.38 + grassClump * 0.62);
    const rightGrassMask = smoothBand(0.905 + wShift * 0.4, 0.95 + wShift * 0.4, u);
    const grassMask = clamp01(Math.max(leftGrassMask, midShoulderGrass * 0.82, rightGrassMask));

    r = lerp(r, grR, grassMask);
    g = lerp(g, grG, grassMask);
    b = lerp(b, grB, grassMask);
    h = lerp(h, grH, grassMask);
    rough = lerp(rough, 0.88, grassMask);

    // 4. Sunken muddy drainage ditch / rutted earthen naali (u ~0.835..0.915)
    const ditchCenter = 0.875 + wShift * 0.35;
    const ditchMask = clamp01(1 - Math.abs(u - ditchCenter) / 0.048);
    const ditchSmooth = ditchMask * ditchMask * (3 - 2 * ditchMask);
    if (ditchSmooth > 0.01) {
      const rutGroove = Math.sin((u - ditchCenter) * 195 + warpFine * 4.5) * 0.5 + 0.5;
      const dampSoil = fbmTile(u, v, 14, 3, 907);
      const twigMask = tileableNoise(u * 0.5, v * 3.0, 28, 919) > 0.91 ? 1 : 0;
      const dtR = lerp(82 + dampSoil * 28, 128, twigMask * 0.65) - rutGroove * 14;
      const dtG = lerp(74 + dampSoil * 24, 108, twigMask * 0.62) - rutGroove * 12;
      const dtB = lerp(63 + dampSoil * 20, 78, twigMask * 0.45) - rutGroove * 10;
      const dtH = 0.14 + rutGroove * 0.12 + dampSoil * 0.1 + twigMask * 0.18;
      const dtRough = clamp01(0.54 + dampSoil * 0.24 - (1 - rutGroove) * 0.18 + twigMask * 0.35);

      r = lerp(r, dtR, ditchSmooth);
      g = lerp(g, dtG, ditchSmooth);
      b = lerp(b, dtB, ditchSmooth);
      h = lerp(h, dtH, ditchSmooth);
      rough = lerp(rough, dtRough, ditchSmooth);
    }

    return [r, g, b, h, rough];
  });

  // 5C. Narrow Rural Connecting Spur (Dusty Footpath + Scattered Weathered Khanja Brick Track)
  _khanjaSpurPBR = buildPBRSet(256, 1, 1, 3.8, (_x, _y, u, v) => {
    const warp = fbmTile(u, v, 4, 3, 937);
    const grain = fbmTile(u, v, 20, 2, 953);
    const dustPatch = fbmTile(u, v, 6, 3, 967);
    const grit = tileableNoise(u, v, 64, 977);
    const wShift = (warp - 0.5) * 0.05;

    let r = 176 + (grain - 0.5) * 30 + (dustPatch - 0.5) * 20 + (grit > 0.94 ? 22 : 0);
    let g = 160 + (grain - 0.5) * 26 + (dustPatch - 0.5) * 18 + (grit > 0.94 ? 20 : 0);
    let b = 136 + (grain - 0.5) * 22 + (dustPatch - 0.5) * 15 + (grit > 0.94 ? 16 : 0);
    let h = 0.48 + (grain - 0.5) * 0.14;
    let rough = clamp01(0.9 + (grit - 0.5) * 0.08);

    // Sparse central weathered brick spine peeking through dust on narrower village lanes
    const bCenter = 1 - smoothBand(0.18, 0.34, Math.abs(u - 0.5 + wShift));
    if (bCenter > 0.02) {
      const hb = sampleHerringbone(u, v, 8, 8, 991);
      const showBrick = clamp01(bCenter * (1 - smoothBand(0.32, 0.68, dustPatch)));
      const brR = hb.isMortar ? 148 : 176 + (hb.bSeed - 0.5) * 24;
      const brG = hb.isMortar ? 136 : 154 + (hb.bSeed - 0.5) * 18;
      const brB = hb.isMortar ? 116 : 130 + (hb.bSeed - 0.5) * 16;
      const brH = hb.isMortar ? 0.3 : 0.6 + hb.bevel * 0.22;
      r = lerp(r, brR, showBrick * 0.85);
      g = lerp(g, brG, showBrick * 0.85);
      b = lerp(b, brB, showBrick * 0.85);
      h = lerp(h, brH, showBrick * 0.78);
      rough = lerp(rough, hb.isMortar ? 0.95 : 0.84, showBrick * 0.8);
    }

    // Soft grassy edges blending seamlessly into Gaon ground
    const edgeDist = Math.min(u, 1 - u);
    const grassEdge = 1 - smoothBand(0.03, 0.15 + warp * 0.04, edgeDist);
    if (grassEdge > 0.01) {
      r = lerp(r, 98 + (grain - 0.5) * 26, grassEdge * 0.88);
      g = lerp(g, 122 + (grain - 0.5) * 30, grassEdge * 0.88);
      b = lerp(b, 58 + (grain - 0.5) * 18, grassEdge * 0.88);
      h = lerp(h, 0.56 + grain * 0.16, grassEdge * 0.7);
    }
    return [r, g, b, h, rough];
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

  // 10. Gnarled Tree Bark (Deep Furrows + Lichen + Moisture Crevices)
  _barkPBR = buildPBRSet(256, 2, 2.5, 4.5, (_x, _y, u, v) => {
    const ridge = fbmTile(u * 3, v * 0.4, 8, 4, 809);
    const fine = fbmTile(u * 6, v * 1.5, 16, 2, 811);
    const crack = Math.pow(clamp01(Math.abs(Math.sin(u * Math.PI * 2 * 10 + ridge * 3.2))), 0.58);
    const moss = clamp01((fbmTile(u, v, 6, 3, 827) - 0.62) * 3.4);
    const lichen = clamp01((fbmTile(u, v, 10, 2, 839) - 0.72) * 4.0);
    let r = lerp(64 + crack * 46 + (fine - 0.5) * 14, 68, moss);
    let g = lerp(49 + crack * 35 + (fine - 0.5) * 10, 92, moss);
    let b = lerp(38 + crack * 26 + (fine - 0.5) * 8, 45, moss);
    r = lerp(r, 128, lichen * 0.42);
    g = lerp(g, 134, lichen * 0.42);
    b = lerp(b, 114, lichen * 0.42);
    const h = 0.1 + crack * 0.8 + fine * 0.1;
    // Real tree bark is deeply matte & fibrous (never glossy plastic!)
    const rough = clamp01(0.92 + (1 - crack) * 0.06 - moss * 0.04);
    return [r, g, b, h, rough];
  });

  // 10b. Smooth Pale/Mottled Tropical Bark (Litchi, Jamun, Amrood & Young Limbs)
  _smoothBarkPBR = buildPBRSet(256, 2, 2.5, 3.1, (_x, _y, u, v) => {
    const grain = fbmTile(u * 2, v * 0.6, 8, 3, 853);
    const lenticel = clamp01(Math.sin(v * Math.PI * 2 * 18 + grain * 2.5) * 0.5 + 0.5);
    const ringBand = clamp01((lenticel - 0.78) * 4.5) * clamp01(tileableNoise(u, v, 16, 857) * 1.3);
    const moss = clamp01((fbmTile(u, v, 5, 3, 863) - 0.64) * 3.0);
    const base = 104 + (grain - 0.5) * 30 - ringBand * 22;
    const r = lerp(base + 14, 70, moss * 0.75);
    const g = lerp(base + 6, 88, moss * 0.75);
    const b = lerp(base - 8, 52, moss * 0.75);
    const h = 0.52 + (grain - 0.5) * 0.32 - ringBand * 0.28;
    const rough = clamp01(0.88 + ringBand * 0.09 + (grain - 0.5) * 0.06);
    return [r, g, b, h, rough];
  });

  // 10c. Seamless PBR Foliage Crown Texture (Overlapping Botanical Leaves + Lateral Veins + AO Crevices)
  _leafPBR = (() => {
    const size = 512;
    const cMap = document.createElement('canvas');
    cMap.width = size;
    cMap.height = size;
    const ctx = cMap.getContext('2d')!;
    const cRough = document.createElement('canvas');
    cRough.width = size;
    cRough.height = size;
    const ctxR = cRough.getContext('2d')!;
    const height = new Float32Array(size * size);

    ctx.fillStyle = '#1b3117';
    ctx.fillRect(0, 0, size, size);
    ctxR.fillStyle = '#ededed';
    ctxR.fillRect(0, 0, size, size);
    height.fill(0.1);

    const drawLeaf = (cx: number, cy: number, ang: number, len: number, wid: number, tone: number, elev: number) => {
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const px = cx + ox;
          const py = cy + oy;
          if (px < -90 || px > size + 90 || py < -90 || py > size + 90) continue;

          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(ang);
          // Soft ambient occlusion shadow beneath leaf
          ctx.fillStyle = 'rgba(12, 24, 10, 0.32)';
          ctx.beginPath();
          ctx.moveTo(-len * 0.48, 3);
          ctx.quadraticCurveTo(0, -wid + 3, len * 0.52, 3);
          ctx.quadraticCurveTo(0, wid + 3, -len * 0.48, 3);
          ctx.fill();

          const g = ctx.createLinearGradient(-len * 0.5, 0, len * 0.5, 0);
          const r0 = Math.round(64 + tone * 52);
          const g0 = Math.round(118 + tone * 66);
          const b0 = Math.round(42 + tone * 24);
          g.addColorStop(0, `rgb(${Math.round(r0 * 0.62)}, ${Math.round(g0 * 0.68)}, ${Math.round(b0 * 0.6)})`);
          g.addColorStop(0.5, `rgb(${r0}, ${g0}, ${b0})`);
          g.addColorStop(1, `rgb(${Math.min(238, r0 + 28)}, ${Math.min(246, g0 + 30)}, ${Math.min(185, b0 + 16)})`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(-len * 0.5, 0);
          ctx.quadraticCurveTo(-len * 0.12, -wid * 1.05, len * 0.5, 0);
          ctx.quadraticCurveTo(-len * 0.12, wid * 1.05, -len * 0.5, 0);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = `rgba(26, 52, 18, 0.36)`;
          ctx.lineWidth = 1.0;
          ctx.stroke();

          // Crisp central midrib vein + 5 pairs of angled lateral veins
          ctx.strokeStyle = `rgba(186, 222, 118, 0.52)`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-len * 0.46, 0);
          ctx.lineTo(len * 0.44, 0);
          ctx.stroke();

          ctx.strokeStyle = `rgba(168, 208, 102, 0.32)`;
          ctx.lineWidth = 0.9;
          for (let v = 0; v < 5; v++) {
            const vx = -len * 0.32 + (v / 4.5) * len * 0.62;
            const vw = wid * (0.72 - Math.abs(v - 1.8) * 0.12);
            ctx.beginPath();
            ctx.moveTo(vx, 0);
            ctx.lineTo(vx + len * 0.14, -vw);
            ctx.moveTo(vx, 0);
            ctx.lineTo(vx + len * 0.14, vw);
            ctx.stroke();
          }
          ctx.restore();

          ctxR.save();
          ctxR.translate(px, py);
          ctxR.rotate(ang);
          const rv = Math.round(lerp(246, 212, elev));
          ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
          ctxR.beginPath();
          ctxR.moveTo(-len * 0.5, 0);
          ctxR.quadraticCurveTo(0, -wid, len * 0.5, 0);
          ctxR.quadraticCurveTo(0, wid, -len * 0.5, 0);
          ctxR.fill();
          ctxR.restore();
        }
      }

      const cosA = Math.cos(-ang);
      const sinA = Math.sin(-ang);
      const rad = Math.ceil(Math.max(len * 0.55, wid * 1.1));
      for (let dy = -rad; dy <= rad; dy += 2) {
        for (let dx = -rad; dx <= rad; dx += 2) {
          const lx = (dx * cosA - dy * sinA) / (len * 0.5);
          const ly = (dx * sinA + dy * cosA) / wid;
          const dome = 1 - (lx * lx + ly * ly * 1.15);
          if (dome > 0) {
            const wx = (((Math.round(cx) + dx) % size) + size) % size;
            const wy = (((Math.round(cy) + dy) % size) + size) % size;
            const midrib = Math.exp(-Math.abs(ly) * 7) * 0.11;
            const lat = Math.max(0, Math.sin((lx * 6.5 - Math.abs(ly) * 2.2) * Math.PI)) * 0.035;
            const hVal = clamp01(0.24 + elev * 0.48 + Math.sqrt(dome) * 0.25 + midrib + lat);
            const idx = wy * size + wx;
            if (hVal > height[idx]) {
              height[idx] = hVal;
              if (wx + 1 < size) height[idx + 1] = Math.max(height[idx + 1], hVal);
              if (wy + 1 < size) height[idx + size] = Math.max(height[idx + size], hVal);
            }
          }
        }
      }
    };

    for (let i = 0; i < 210; i++) {
      const cx = hash2(i, 3, 256, 901) * size;
      const cy = hash2(i, 7, 256, 907) * size;
      const ang = hash2(i, 11, 256, 911) * Math.PI * 2;
      const len = 46 + hash2(i, 13, 256, 919) * 38;
      const wid = len * (0.28 + hash2(i, 17, 256, 929) * 0.12);
      const elev = i / 210;
      const tone = 0.2 + elev * 0.62 + (hash2(i, 19, 256, 937) - 0.5) * 0.24;
      drawLeaf(cx, cy, ang, len, wid, clamp01(tone), elev);
    }

    const cNorm = createNormalFromHeight(height, size, 4.4);
    return {
      map: configureTex(new THREE.CanvasTexture(cMap), 2, 2, true),
      normalMap: configureTex(new THREE.CanvasTexture(cNorm), 2, 2, false),
      roughnessMap: configureTex(new THREE.CanvasTexture(cRough), 2, 2, false),
    };
  })();

  // 10d. Alpha-Cutout Botanical Leafy Bough Card PBR (512px Woody Forked Twigs + Serrated Veined Leaf Sprays)
  _leafBoughPBR = (() => {
    const size = 512;
    const cMap = document.createElement('canvas');
    cMap.width = size;
    cMap.height = size;
    const ctx = cMap.getContext('2d')!;
    const cRough = document.createElement('canvas');
    cRough.width = size;
    cRough.height = size;
    const ctxR = cRough.getContext('2d')!;
    const height = new Float32Array(size * size);

    ctx.clearRect(0, 0, size, size);
    ctxR.fillStyle = '#e4e4e4';
    ctxR.fillRect(0, 0, size, size);
    height.fill(0.06);

    const S = 2; // 2x scale factor from 256 -> 512
    const twigs: Array<[number, number, number, number, number]> = [
      [128 * S, 252 * S, 128 * S, 64 * S, 10],
      [128 * S, 198 * S, 48 * S, 114 * S, 6.8],
      [128 * S, 184 * S, 208 * S, 110 * S, 6.6],
      [128 * S, 134 * S, 68 * S, 52 * S, 5.2],
      [128 * S, 128 * S, 190 * S, 48 * S, 5.2],
      [84 * S, 152 * S, 42 * S, 162 * S, 3.6],
      [172 * S, 146 * S, 214 * S, 158 * S, 3.6],
    ];
    twigs.forEach(([x0, y0, x1, y1, w]) => {
      ctx.strokeStyle = '#533822';
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.strokeStyle = '#755336';
      ctx.lineWidth = w * 0.35;
      ctx.beginPath();
      ctx.moveTo(x0 - w * 0.14, y0);
      ctx.lineTo(x1 - w * 0.1, y1);
      ctx.stroke();
    });

    const paintBoughLeaf = (cx: number, cy: number, ang: number, len: number, wid: number, tone: number, elev: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      // Petiole stem connecting leaf cleanly to twig
      ctx.strokeStyle = '#4e5f28';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-5, 0);
      ctx.lineTo(len * 0.08, 0);
      ctx.stroke();

      // Subtle under-leaf AO rim
      const r0 = Math.round(118 + tone * 72);
      const g0 = Math.round(166 + tone * 68);
      const b0 = Math.round(92 + tone * 38);
      const grad = ctx.createLinearGradient(0, 0, len, 0);
      grad.addColorStop(0, `rgb(${Math.round(r0 * 0.66)}, ${Math.round(g0 * 0.72)}, ${Math.round(b0 * 0.64)})`);
      grad.addColorStop(0.55, `rgb(${r0}, ${g0}, ${b0})`);
      grad.addColorStop(1, `rgb(${Math.min(248, r0 + 28)}, ${Math.min(252, g0 + 26)}, ${Math.min(200, b0 + 18)})`);
      ctx.fillStyle = grad;

      // Natural slightly arched tapered blade with crisp tip
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(len * 0.22, -wid * 1.12, len * 0.62, -wid * 0.92, len, 0);
      ctx.bezierCurveTo(len * 0.62, wid * 0.92, len * 0.22, wid * 1.12, 0, 0);
      ctx.closePath();
      ctx.fill();

      // Fine botanical edge contour so individual leaves read distinctly even up close
      ctx.strokeStyle = 'rgba(32, 62, 22, 0.34)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Crisp pale-yellow central midrib
      ctx.strokeStyle = 'rgba(222, 244, 168, 0.68)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.lineTo(len * 0.92, 0);
      ctx.stroke();

      // 5 pairs of curved lateral veins
      ctx.strokeStyle = 'rgba(206, 234, 148, 0.42)';
      ctx.lineWidth = 1.2;
      for (let v = 0; v < 5; v++) {
        const vx = len * (0.14 + v * 0.145);
        const vw = wid * (0.78 - Math.abs(v - 1.6) * 0.16);
        ctx.beginPath();
        ctx.moveTo(vx, 0);
        ctx.quadraticCurveTo(vx + len * 0.06, -vw * 0.55, vx + len * 0.14, -vw);
        ctx.moveTo(vx, 0);
        ctx.quadraticCurveTo(vx + len * 0.06, vw * 0.55, vx + len * 0.14, vw);
        ctx.stroke();
      }
      ctx.restore();

      ctxR.save();
      ctxR.translate(cx, cy);
      ctxR.rotate(ang);
      const rv = Math.round(lerp(246, 210, elev));
      ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
      ctxR.beginPath();
      ctxR.moveTo(0, 0);
      ctxR.quadraticCurveTo(len * 0.45, -wid, len, 0);
      ctxR.quadraticCurveTo(len * 0.45, wid, 0, 0);
      ctxR.fill();
      ctxR.restore();

      const cosA = Math.cos(-ang);
      const sinA = Math.sin(-ang);
      const rad = Math.ceil(Math.max(len, wid) + 2);
      for (let dy = -rad; dy <= rad; dy += 2) {
        for (let dx = -rad; dx <= rad; dx += 2) {
          const px = Math.round(cx) + dx;
          const py = Math.round(cy) + dy;
          if (px < 0 || px >= size || py < 0 || py >= size) continue;
          const lx = (dx * cosA - dy * sinA - len * 0.5) / (len * 0.5);
          const ly = (dx * sinA + dy * cosA) / wid;
          const dome = 1 - (lx * lx + ly * ly * 1.1);
          if (dome > 0) {
            const crease = Math.exp(-Math.abs(ly) * 6.5) * 0.12;
            const hVal = clamp01(0.28 + elev * 0.4 + Math.sqrt(dome) * 0.25 + crease);
            const idx = py * size + px;
            if (hVal > height[idx]) {
              height[idx] = hVal;
              if (px + 1 < size) height[idx + 1] = Math.max(height[idx + 1], hVal);
              if (py + 1 < size) height[idx + size] = Math.max(height[idx + size], hVal);
            }
          }
        }
      }
    };

    const anchors: Array<[number, number, number]> = [
      [126, 206, -2.5], [130, 204, -0.6], [104, 174, -2.4], [152, 172, -0.7],
      [96, 154, -2.7], [80, 140, -2.5], [62, 128, -2.8], [52, 118, -2.2],
      [78, 124, -1.9], [160, 152, -0.5], [178, 138, -0.7], [198, 122, -0.4],
      [206, 114, -1.0], [182, 120, -1.2], [116, 138, -2.2], [140, 138, -0.9],
      [106, 110, -2.3], [90, 94, -2.1], [74, 70, -2.4], [64, 56, -1.8],
      [88, 64, -1.5], [152, 108, -0.8], [168, 90, -1.0], [184, 66, -0.7],
      [192, 52, -1.3], [168, 62, -1.6], [126, 100, -1.8], [130, 94, -1.3],
      [122, 76, -1.7], [134, 72, -1.4], [128, 62, -1.57], [114, 52, -1.9],
      [142, 52, -1.2], [102, 188, -2.9], [154, 188, -0.25], [82, 158, -3.0],
      [174, 156, -0.15], [112, 84, -2.0], [144, 84, -1.1], [128, 122, -1.57],
      [118, 162, -2.1], [138, 162, -1.0], [92, 124, -2.3], [164, 124, -0.85],
      [108, 146, -2.6], [148, 146, -0.55], [76, 106, -2.2], [180, 104, -0.95],
      [124, 182, -2.0], [134, 182, -1.15], [98, 76, -1.9], [158, 76, -1.25],
      [126, 48, -1.57], [112, 62, -2.1], [144, 62, -1.0], [128, 144, -1.57],
    ];
    anchors.forEach(([ax, ay, baseAng], i) => {
      const len = (34 + hash2(i, 5, 64, 971) * 20) * S;
      const wid = len * (0.29 + hash2(i, 9, 64, 977) * 0.1);
      const elev = i / anchors.length;
      const tone = 0.2 + elev * 0.58 + (hash2(i, 13, 64, 983) - 0.5) * 0.22;
      paintBoughLeaf(ax * S, ay * S, baseAng + (hash2(i, 2, 64, 991) - 0.5) * 0.28, len, wid, clamp01(tone), elev);
    });

    const cNorm = createNormalFromHeight(height, size, 4.2);
    const mapTex = new THREE.CanvasTexture(cMap);
    mapTex.colorSpace = THREE.SRGBColorSpace;
    mapTex.anisotropy = _maxAnisotropy;
    mapTex.needsUpdate = true;

    const normTex = new THREE.CanvasTexture(cNorm);
    normTex.colorSpace = THREE.NoColorSpace;
    normTex.anisotropy = _maxAnisotropy;
    normTex.needsUpdate = true;

    const roughTex = new THREE.CanvasTexture(cRough);
    roughTex.colorSpace = THREE.NoColorSpace;
    roughTex.anisotropy = _maxAnisotropy;
    roughTex.needsUpdate = true;

    return { map: mapTex, normalMap: normTex, roughnessMap: roughTex };
  })();

  // 10e. Alpha-Cutout Natural Paddle Banana Frond PBR Texture (thick petiole + wind-slit blade + parallel veins)
  _bananaLeafPBR = (() => {
    const size = 512;
    const cMap = document.createElement('canvas');
    cMap.width = size;
    cMap.height = size;
    const ctx = cMap.getContext('2d')!;
    const cRough = document.createElement('canvas');
    cRough.width = size;
    cRough.height = size;
    const ctxR = cRough.getContext('2d')!;
    const height = new Float32Array(size * size);

    ctx.clearRect(0, 0, size, size);
    ctxR.fillStyle = '#cfcfcf';
    ctxR.fillRect(0, 0, size, size);
    height.fill(0.08);

    const cx = size * 0.5;
    const baseY = 508;
    const bladeStartY = 412;
    const tipY = 14;

    // 1. Thick pale-lime woody petiole from stem base up to blade shoulder
    const petGrad = ctx.createLinearGradient(0, baseY, 0, bladeStartY);
    petGrad.addColorStop(0, '#6a8234');
    petGrad.addColorStop(1, '#8ead3e');
    ctx.fillStyle = petGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 15, baseY);
    ctx.lineTo(cx + 15, baseY);
    ctx.lineTo(cx + 9, bladeStartY);
    ctx.lineTo(cx - 9, bladeStartY);
    ctx.closePath();
    ctx.fill();

    ctxR.fillStyle = '#dedede';
    ctxR.beginPath();
    ctxR.moveTo(cx - 15, baseY);
    ctxR.lineTo(cx + 15, baseY);
    ctxR.lineTo(cx + 9, bladeStartY);
    ctxR.lineTo(cx - 9, bladeStartY);
    ctxR.closePath();
    ctxR.fill();

    // 2. Broad organic paddle blade with natural wind-split notches
    const splitTargets = [
      { side: -1, yMid: 318, depth: 0.48, gap: 11 },
      { side: -1, yMid: 210, depth: 0.62, gap: 13 },
      { side: -1, yMid: 112, depth: 0.42, gap: 9 },
      { side: 1, yMid: 348, depth: 0.42, gap: 10 },
      { side: 1, yMid: 242, depth: 0.68, gap: 14 },
      { side: 1, yMid: 136, depth: 0.5, gap: 11 },
    ];
    const bladeHalfW = (t: number) => {
      // t = 0 at shoulder (y=412), 1 at tip (y=14)
      const roundBase = Math.pow(Math.sin(clamp01(t) * Math.PI * 0.94 + 0.06), 0.52);
      const tipTaper = 1 - Math.pow(clamp01(t), 4.2) * 0.88;
      return 206 * roundBase * tipTaper;
    };

    ctx.save();
    ctx.beginPath();
    const steps = 80;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = lerp(bladeStartY, tipY, t);
      const hw = bladeHalfW(t);
      if (i === 0) ctx.moveTo(cx, bladeStartY + 10);
      else ctx.lineTo(cx - hw, y);
    }
    ctx.lineTo(cx, tipY - 2);
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      const y = lerp(bladeStartY, tipY, t);
      const hw = bladeHalfW(t);
      ctx.lineTo(cx + hw, y);
    }
    ctx.closePath();
    ctx.clip();

    const bladeGrad = ctx.createLinearGradient(0, bladeStartY, 0, tipY);
    bladeGrad.addColorStop(0, '#448d24');
    bladeGrad.addColorStop(0.45, '#59aa2e');
    bladeGrad.addColorStop(0.85, '#72c239');
    bladeGrad.addColorStop(1, '#85cc46');
    ctx.fillStyle = bladeGrad;
    ctx.fillRect(0, 0, size, size);

    // Subtle sunlit longitudinal striping + darker midrib shadow
    const sideShade = ctx.createLinearGradient(cx - 210, 0, cx + 210, 0);
    sideShade.addColorStop(0, 'rgba(30, 74, 14, 0.25)');
    sideShade.addColorStop(0.25, 'rgba(130, 210, 62, 0.14)');
    sideShade.addColorStop(0.48, 'rgba(26, 62, 12, 0.18)');
    sideShade.addColorStop(0.5, 'rgba(180, 218, 102, 0.35)');
    sideShade.addColorStop(0.52, 'rgba(26, 62, 12, 0.18)');
    sideShade.addColorStop(0.75, 'rgba(148, 224, 70, 0.18)');
    sideShade.addColorStop(1, 'rgba(30, 74, 14, 0.25)');
    ctx.fillStyle = sideShade;
    ctx.fillRect(0, 0, size, size);

    // 36 Pairs of crisp oblique lateral banana leaf veins
    for (let v = 0; v < 36; v++) {
      const t = v / 35;
      const y = lerp(bladeStartY - 8, tipY + 14, t);
      const hw = bladeHalfW(t) * 0.96;
      const rise = 24 * (1 - t * 0.45);
      for (const side of [-1, 1]) {
        ctx.strokeStyle = v % 3 === 0 ? 'rgba(176, 228, 96, 0.48)' : 'rgba(34, 86, 18, 0.38)';
        ctx.lineWidth = v % 3 === 0 ? 2.4 : 1.6;
        ctx.beginPath();
        ctx.moveTo(cx, y);
        ctx.quadraticCurveTo(cx + side * hw * 0.55, y - rise * 0.35, cx + side * hw, y - rise);
        ctx.stroke();
      }
    }

    // Crisp tapering central midrib up the entire blade
    const ribGrad = ctx.createLinearGradient(0, bladeStartY, 0, tipY);
    ribGrad.addColorStop(0, '#9fc254');
    ribGrad.addColorStop(0.65, '#b6d86a');
    ribGrad.addColorStop(1, '#c8e47e');
    ctx.fillStyle = ribGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 8.5, bladeStartY);
    ctx.lineTo(cx + 8.5, bladeStartY);
    ctx.lineTo(cx + 1.8, tipY + 4);
    ctx.lineTo(cx - 1.8, tipY + 4);
    ctx.closePath();
    ctx.fill();

    // Carve natural crisp banana leaf wind-splits (destination-out cuts from outer edges inward)
    ctx.globalCompositeOperation = 'destination-out';
    for (const sp of splitTargets) {
      const tSplit = clamp01((bladeStartY - sp.yMid) / (bladeStartY - tipY));
      const outerX = cx + sp.side * (bladeHalfW(tSplit) + 18);
      const innerX = cx + sp.side * Math.max(22, bladeHalfW(tSplit) * (1 - sp.depth));
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.moveTo(outerX, sp.yMid - sp.gap);
      ctx.quadraticCurveTo((outerX + innerX) * 0.5, sp.yMid - sp.gap * 0.25, innerX, sp.yMid + 8);
      ctx.quadraticCurveTo((outerX + innerX) * 0.5, sp.yMid + sp.gap * 0.45, outerX, sp.yMid + 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();

    // Populate height buffer from alpha + midrib + lateral veins for normal map
    const imgData = ctx.getImageData(0, 0, size, size).data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        const a = imgData[idx * 4 + 3] / 255;
        if (a < 0.08) {
          height[idx] = 0.08;
          continue;
        }
        const dxRib = Math.abs(x - cx) / 14;
        const ribH = Math.exp(-dxRib * dxRib) * 0.42;
        const veinWave = Math.sin((y * 0.24 - Math.abs(x - cx) * 0.14)) * 0.06;
        height[idx] = clamp01(0.45 + ribH + veinWave);
      }
    }

    const cNorm = createNormalFromHeight(height, size, 3.2);
    const mapTex = new THREE.CanvasTexture(cMap);
    mapTex.colorSpace = THREE.SRGBColorSpace;
    mapTex.anisotropy = _maxAnisotropy;
    const normTex = new THREE.CanvasTexture(cNorm);
    normTex.colorSpace = THREE.NoColorSpace;
    normTex.anisotropy = _maxAnisotropy;
    const roughTex = new THREE.CanvasTexture(cRough);
    roughTex.colorSpace = THREE.NoColorSpace;
    roughTex.anisotropy = _maxAnisotropy;
    return { map: mapTex, normalMap: normTex, roughnessMap: roughTex };
  })();

  // 10f. Alpha-Cutout Lush Pinnate Coconut Palm Frond PBR (Thick Tapered Rachis + 46 Dense Overlapping Feathered Leaflets!)
  _palmFrondPBR = (() => {
    const size = 512;
    const S = 2;
    const cMap = document.createElement('canvas');
    cMap.width = size;
    cMap.height = size;
    const ctx = cMap.getContext('2d')!;
    const cRough = document.createElement('canvas');
    cRough.width = size;
    cRough.height = size;
    const ctxR = cRough.getContext('2d')!;
    const height = new Float32Array(size * size);

    ctx.clearRect(0, 0, size, size);
    ctxR.fillStyle = '#dcdcdc';
    ctxR.fillRect(0, 0, size, size);
    height.fill(0.08);

    // Thick tapering woody olive-amber rachis spine (24px base -> 7px tip, never disappears into a thin wire!)
    const spineGrad = ctx.createLinearGradient(0, 255 * S, 0, 12 * S);
    spineGrad.addColorStop(0, '#726b36');
    spineGrad.addColorStop(0.5, '#7e8f3d');
    spineGrad.addColorStop(1, '#92aa47');
    ctx.fillStyle = spineGrad;
    ctx.beginPath();
    ctx.moveTo(128 * S - 12, 255 * S);
    ctx.lineTo(128 * S + 12, 255 * S);
    ctx.lineTo(128 * S + 3.5, 12 * S);
    ctx.lineTo(128 * S - 3.5, 12 * S);
    ctx.closePath();
    ctx.fill();

    // Lush basal leaf sheath collar around lower rachis
    const pairs = 46;
    for (let i = 0; i < pairs; i++) {
      const t = i / (pairs - 1);
      const yBase = lerp(246, 14, t) * S;
      const env = Math.sin(clamp01((t + 0.06) / 1.06) * Math.PI);
      const len = (26 + Math.pow(env, 0.65) * 102) * S;
      const wid = (8.8 + env * 5.6) * S;
      const tone = 0.25 + (1 - Math.abs(t - 0.5) * 1.3) * 0.48 + (hash2(i, 3, 64, 1103) - 0.5) * 0.2;

      for (const side of [-1, 1]) {
        const ang = side === 1 ? -0.48 - t * 0.42 : Math.PI + 0.48 + t * 0.42;
        ctx.save();
        ctx.translate(128 * S + side * 2, yBase);
        ctx.rotate(ang);
        const r = Math.round(46 + tone * 40);
        const g = Math.round(108 + tone * 52);
        const b = Math.round(28 + tone * 18);
        const lg = ctx.createLinearGradient(0, 0, len, 0);
        lg.addColorStop(0, `rgb(${Math.round(r * 0.72)},${Math.round(g * 0.76)},${Math.round(b * 0.64)})`);
        lg.addColorStop(0.5, `rgb(${r},${g},${b})`);
        lg.addColorStop(1, `rgb(${Math.min(205, r + 32)},${Math.min(225, g + 30)},${Math.min(130, b + 16)})`);
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(-4, -wid * 0.55);
        ctx.quadraticCurveTo(len * 0.48, -wid * 0.78, len, 0);
        ctx.quadraticCurveTo(len * 0.48, wid * 0.78, -4, wid * 0.55);
        ctx.closePath();
        ctx.fill();

        // Pale central leaflet vein
        ctx.strokeStyle = 'rgba(196, 228, 120, 0.58)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len * 0.92, 0);
        ctx.stroke();
        ctx.restore();

        ctxR.save();
        ctxR.translate(128 * S + side * 2, yBase);
        ctxR.rotate(ang);
        ctxR.fillStyle = '#d4d4d4';
        ctxR.beginPath();
        ctxR.moveTo(-4, -wid * 0.55);
        ctxR.quadraticCurveTo(len * 0.48, -wid * 0.74, len, 0);
        ctxR.quadraticCurveTo(len * 0.48, wid * 0.74, -4, wid * 0.55);
        ctxR.closePath();
        ctxR.fill();
        ctxR.restore();
      }
    }

    // Re-stroke luminous woody spine ridge down the center so leaflet collars sit cleanly underneath
    ctx.strokeStyle = '#8fa446';
    ctx.lineCap = 'round';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(128 * S, 254 * S);
    ctx.lineTo(128 * S, 18 * S);
    ctx.stroke();

    // Populate height buffer from rendered frond alpha + center rachis ridge for real PBR normals
    const imgData = ctx.getImageData(0, 0, size, size).data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        const a = imgData[idx * 4 + 3] / 255;
        if (a < 0.08) {
          height[idx] = 0.08;
          continue;
        }
        const dxCenter = Math.abs(x - 128 * S) / 14;
        const rachisH = Math.exp(-dxCenter * dxCenter) * 0.45;
        height[idx] = clamp01(0.4 + rachisH);
      }
    }

    const cNorm = createNormalFromHeight(height, size, 2.8);
    const mapTex = new THREE.CanvasTexture(cMap);
    mapTex.colorSpace = THREE.SRGBColorSpace;
    mapTex.anisotropy = _maxAnisotropy;
    const normTex = new THREE.CanvasTexture(cNorm);
    normTex.colorSpace = THREE.NoColorSpace;
    normTex.anisotropy = _maxAnisotropy;
    const roughTex = new THREE.CanvasTexture(cRough);
    roughTex.colorSpace = THREE.NoColorSpace;
    roughTex.anisotropy = _maxAnisotropy;
    return { map: mapTex, normalMap: normTex, roughnessMap: roughTex };
  })();

  // 10g. Alpha-Cutout Multi-Lobed Star Papaya Leaf PBR Texture (with palmate vein ribs)
  _papayaLeafPBR = (() => {
    const size = 256;
    const cMap = document.createElement('canvas');
    cMap.width = size;
    cMap.height = size;
    const ctx = cMap.getContext('2d')!;
    const cRough = document.createElement('canvas');
    cRough.width = size;
    cRough.height = size;
    const ctxR = cRough.getContext('2d')!;
    const height = new Float32Array(size * size);

    ctx.clearRect(0, 0, size, size);
    ctxR.fillStyle = '#e6e6e6';
    ctxR.fillRect(0, 0, size, size);
    height.fill(0.1);

    const cx = 128;
    const cy = 138;
    const lobes = 7;
    for (let i = 0; i < lobes; i++) {
      const a = -Math.PI * 0.5 + ((i - 3) / 3) * 2.15;
      const len = i === 3 ? 112 : i === 2 || i === 4 ? 100 : i === 1 || i === 5 ? 82 : 58;
      const wid = i === 3 ? 26 : 21;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      const lg = ctx.createLinearGradient(0, 0, len, 0);
      lg.addColorStop(0, '#3a6b28');
      lg.addColorStop(0.6, '#568d38');
      lg.addColorStop(1, '#79a846');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.quadraticCurveTo(len * 0.3, -wid, len * 0.62, -wid * 0.72);
      ctx.lineTo(len * 0.78, -wid * 0.32);
      ctx.lineTo(len, 0);
      ctx.lineTo(len * 0.78, wid * 0.32);
      ctx.lineTo(len * 0.62, wid * 0.72);
      ctx.quadraticCurveTo(len * 0.3, wid, 0, 10);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(178, 214, 114, 0.62)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len * 0.88, 0);
      ctx.stroke();
      ctx.restore();
    }

    const cNorm = createNormalFromHeight(height, size, 2.5);
    const mapTex = new THREE.CanvasTexture(cMap);
    mapTex.colorSpace = THREE.SRGBColorSpace;
    mapTex.anisotropy = _maxAnisotropy;
    const normTex = new THREE.CanvasTexture(cNorm);
    normTex.colorSpace = THREE.NoColorSpace;
    normTex.anisotropy = _maxAnisotropy;
    const roughTex = new THREE.CanvasTexture(cRough);
    roughTex.colorSpace = THREE.NoColorSpace;
    roughTex.anisotropy = _maxAnisotropy;
    return { map: mapTex, normalMap: normTex, roughnessMap: roughTex };
  })();

  // 10h. Alpha-Cutout Pinnate Neem Leaflet Spray PBR Texture (512px delicate serrated bright-olive sprays with midribs)
  _neemLeafPBR = (() => {
    const size = 512;
    const S = 2;
    const cMap = document.createElement('canvas');
    cMap.width = size;
    cMap.height = size;
    const ctx = cMap.getContext('2d')!;
    const cRough = document.createElement('canvas');
    cRough.width = size;
    cRough.height = size;
    const ctxR = cRough.getContext('2d')!;
    const height = new Float32Array(size * size);
    ctx.clearRect(0, 0, size, size);
    ctxR.fillStyle = '#e5e5e5';
    ctxR.fillRect(0, 0, size, size);
    height.fill(0.12);

    const drawPinna = (sx: number, sy: number, ang: number, len: number, pairs: number, hueShift: number) => {
      ctx.save();
      ctx.translate(sx * S, sy * S);
      ctx.rotate(ang);
      ctx.strokeStyle = '#5c4b2c';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len * S, 0);
      ctx.stroke();

      for (let p = 0; p < pairs; p++) {
        const t = (p + 0.7) / (pairs + 0.6);
        const px = len * t * S;
        const lLen = ((1 - Math.abs(t - 0.42) * 0.85) * 36 + 12) * S;
        const lWid = (5.8 + (1 - t) * 2.5) * S;
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(px, 0);
          ctx.rotate(side * (0.92 - t * 0.28));
          const gVal = Math.min(208, 134 + hueShift + p * 5);
          const lg = ctx.createLinearGradient(0, 0, lLen, 0);
          lg.addColorStop(0, `rgb(${Math.round(52 + p * 3)}, ${Math.round(gVal * 0.82)}, ${Math.round(28 + hueShift * 0.25)})`);
          lg.addColorStop(1, `rgb(${Math.round(88 + p * 5)}, ${Math.min(225, gVal + 20)}, ${Math.round(44 + hueShift * 0.3)})`);
          ctx.fillStyle = lg;
          ctx.beginPath();
          // Serrated sickle-curved Neem leaflet silhouette
          ctx.moveTo(0, 0);
          ctx.lineTo(lLen * 0.22, -lWid * 0.85);
          ctx.lineTo(lLen * 0.34, -lWid * 0.68);
          ctx.lineTo(lLen * 0.5, -lWid * 0.96);
          ctx.lineTo(lLen * 0.64, -lWid * 0.66);
          ctx.lineTo(lLen * 0.82, -lWid * 0.42);
          ctx.lineTo(lLen, 0);
          ctx.quadraticCurveTo(lLen * 0.44, lWid * 0.82, 0, 0);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(205, 232, 130, 0.55)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(2, 0);
          ctx.lineTo(lLen * 0.9, 0);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    };

    const sprays: Array<[number, number, number, number, number, number]> = [
      [128, 224, -Math.PI * 0.5, 188, 8, 12],
      [124, 188, -Math.PI * 0.72, 140, 7, 4],
      [132, 188, -Math.PI * 0.28, 140, 7, 18],
      [120, 146, -Math.PI * 0.88, 120, 6, -8],
      [136, 146, -Math.PI * 0.12, 120, 6, 22],
      [128, 118, -Math.PI * 0.62, 110, 6, 26],
      [128, 118, -Math.PI * 0.38, 110, 6, 14],
    ];
    sprays.forEach((sp) => drawPinna(sp[0], sp[1], sp[2], sp[3], sp[4], sp[5]));

    const mapTex = new THREE.CanvasTexture(cMap);
    mapTex.colorSpace = THREE.SRGBColorSpace;
    mapTex.anisotropy = _maxAnisotropy;
    const normTex = new THREE.CanvasTexture(createNormalFromHeight(height, size, 2.4));
    normTex.colorSpace = THREE.NoColorSpace;
    normTex.anisotropy = _maxAnisotropy;
    const roughTex = new THREE.CanvasTexture(cRough);
    roughTex.colorSpace = THREE.NoColorSpace;
    roughTex.anisotropy = _maxAnisotropy;
    return { map: mapTex, normalMap: normTex, roughnessMap: roughTex };
  })();

  // 10i. Alpha-Cutout Drooping Lance-Shaped Ashoka Leaf Tuft PBR Texture (512px veined blades)
  _ashokaLeafPBR = (() => {
    const size = 512;
    const S = 2;
    const cMap = document.createElement('canvas');
    cMap.width = size;
    cMap.height = size;
    const ctx = cMap.getContext('2d')!;
    const cRough = document.createElement('canvas');
    cRough.width = size;
    cRough.height = size;
    const ctxR = cRough.getContext('2d')!;
    const height = new Float32Array(size * size);
    ctx.clearRect(0, 0, size, size);
    ctxR.fillStyle = '#e0e0e0';
    ctxR.fillRect(0, 0, size, size);
    height.fill(0.14);

    for (let i = 0; i < 28; i++) {
      const f = i / 27;
      const sx = (84 + f * 88 + Math.sin(i * 2.1) * 14) * S;
      const sy = (18 + (i % 4) * 16) * S;
      const ang = Math.PI * 0.5 + (f - 0.5) * 0.62 + Math.sin(i * 3.7) * 0.14;
      const len = (148 + (i % 5) * 16) * S;
      const wid = (10.5 + (i % 3) * 2.5) * S;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(ang);
      const lg = ctx.createLinearGradient(0, 0, len, 0);
      lg.addColorStop(0, i % 3 === 0 ? '#2b5820' : '#3a7029');
      lg.addColorStop(0.55, i % 2 === 0 ? '#558e35' : '#659e3c');
      lg.addColorStop(1, '#82b648');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(len * 0.34, -wid * 1.05, len, 0);
      ctx.quadraticCurveTo(len * 0.34, wid * 1.05, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(26, 52, 16, 0.32)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(196, 232, 128, 0.56)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len * 0.92, 0);
      ctx.stroke();
      ctx.restore();
    }

    const mapTex = new THREE.CanvasTexture(cMap);
    mapTex.colorSpace = THREE.SRGBColorSpace;
    mapTex.anisotropy = _maxAnisotropy;
    const normTex = new THREE.CanvasTexture(createNormalFromHeight(height, size, 2.5));
    normTex.colorSpace = THREE.NoColorSpace;
    normTex.anisotropy = _maxAnisotropy;
    const roughTex = new THREE.CanvasTexture(cRough);
    roughTex.colorSpace = THREE.NoColorSpace;
    roughTex.anisotropy = _maxAnisotropy;
    return { map: mapTex, normalMap: normTex, roughnessMap: roughTex };
  })();

  // 10j. Alpha-Cutout Heart-Shaped Peepal Leaf Bough PBR Texture (512px Ficus religiosa with delicate venation)
  _peepalLeafPBR = (() => {
    const size = 512;
    const S = 2;
    const cMap = document.createElement('canvas');
    cMap.width = size;
    cMap.height = size;
    const ctx = cMap.getContext('2d')!;
    const cRough = document.createElement('canvas');
    cRough.width = size;
    cRough.height = size;
    const ctxR = cRough.getContext('2d')!;
    const height = new Float32Array(size * size);
    ctx.clearRect(0, 0, size, size);
    ctxR.fillStyle = '#e3e3e3';
    ctxR.fillRect(0, 0, size, size);
    height.fill(0.14);

    ctx.strokeStyle = '#5c4630';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(128 * S, 228 * S);
    ctx.lineTo(128 * S, 86 * S);
    ctx.moveTo(128 * S, 174 * S);
    ctx.lineTo(66 * S, 114 * S);
    ctx.moveTo(128 * S, 166 * S);
    ctx.lineTo(190 * S, 108 * S);
    ctx.stroke();

    const drawHeartLeaf = (cx: number, cy: number, ang: number, sc: number, shade: number) => {
      ctx.save();
      ctx.translate(cx * S, cy * S);
      ctx.rotate(ang);
      ctx.scale(sc * S, sc * S);
      const lg = ctx.createLinearGradient(0, -18, 0, 32);
      lg.addColorStop(0, `rgb(${Math.round(52 + shade)}, ${Math.round(108 + shade * 1.4)}, ${Math.round(34 + shade * 0.4)})`);
      lg.addColorStop(1, `rgb(${Math.round(98 + shade * 1.2)}, ${Math.round(162 + shade * 1.2)}, ${Math.round(46 + shade * 0.5)})`);
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.bezierCurveTo(-18, -22, -26, 2, -14, 16);
      ctx.quadraticCurveTo(-5, 25, 0, 38);
      ctx.quadraticCurveTo(5, 25, 14, 16);
      ctx.bezierCurveTo(26, 2, 18, -22, 0, -8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(28, 56, 18, 0.35)';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // Delicate Peepal heart venation
      ctx.strokeStyle = 'rgba(202, 234, 128, 0.62)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 34);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(192, 226, 116, 0.42)';
      ctx.lineWidth = 0.7;
      for (let v = 0; v < 4; v++) {
        const vy = -2 + v * 6.5;
        const vw = 14 - v * 2.4;
        ctx.beginPath();
        ctx.moveTo(0, vy);
        ctx.lineTo(-vw, vy + 4);
        ctx.moveTo(0, vy);
        ctx.lineTo(vw, vy + 4);
        ctx.stroke();
      }
      ctx.restore();
    };

    const placements: Array<[number, number, number, number, number]> = [
      [128, 58, 3.14, 1.05, 22], [86, 78, 2.55, 0.96, 12], [170, 76, -2.55, 0.96, 16],
      [54, 116, 2.15, 0.92, 0], [202, 114, -2.1, 0.94, 18], [104, 108, 2.85, 1.0, 24],
      [152, 108, -2.8, 0.98, 10], [128, 128, 3.1, 1.08, 18], [74, 152, 2.35, 0.98, -6],
      [182, 152, -2.35, 0.98, 6], [106, 174, 2.7, 0.94, -4], [150, 176, -2.65, 0.92, 8],
      [128, 196, 3.08, 0.88, -10], [46, 158, 1.9, 0.82, -8], [208, 160, -1.9, 0.84, 4],
      [128, 92, 3.14, 0.92, 30], [92, 134, 2.6, 0.9, 14], [166, 134, -2.6, 0.9, 20],
    ];
    placements.forEach((p) => drawHeartLeaf(p[0], p[1], p[2], p[3], p[4]));

    const mapTex = new THREE.CanvasTexture(cMap);
    mapTex.colorSpace = THREE.SRGBColorSpace;
    mapTex.anisotropy = _maxAnisotropy;
    const normTex = new THREE.CanvasTexture(createNormalFromHeight(height, size, 2.5));
    normTex.colorSpace = THREE.NoColorSpace;
    normTex.anisotropy = _maxAnisotropy;
    const roughTex = new THREE.CanvasTexture(cRough);
    roughTex.colorSpace = THREE.NoColorSpace;
    roughTex.anisotropy = _maxAnisotropy;
    return { map: mapTex, normalMap: normTex, roughnessMap: roughTex };
  })();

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
export function getKhanjaRoadPBR(): PBRTextureSet { initProceduralTextures(); return _khanjaRoadPBR; }
export function getKhanjaSpurPBR(): PBRTextureSet { initProceduralTextures(); return _khanjaSpurPBR; }
export function getPlasterPBR(): PBRTextureSet { initProceduralTextures(); return _plasterPBR; }
export function getClayWallPBR(): PBRTextureSet { initProceduralTextures(); return _clayWallPBR; }
export function getThatchPBR(): PBRTextureSet { initProceduralTextures(); return _thatchPBR; }
export function getBarkPBR(): PBRTextureSet { initProceduralTextures(); return _barkPBR; }
export function getSmoothBarkPBR(): PBRTextureSet { initProceduralTextures(); return _smoothBarkPBR; }
export function getLeafPBR(): PBRTextureSet { initProceduralTextures(); return _leafPBR; }
export function getLeafBoughPBR(): PBRTextureSet { initProceduralTextures(); return _leafBoughPBR; }
export function getBananaLeafPBR(): PBRTextureSet { initProceduralTextures(); return _bananaLeafPBR; }
export function getPalmFrondPBR(): PBRTextureSet { initProceduralTextures(); return _palmFrondPBR; }
export function getPapayaLeafPBR(): PBRTextureSet { initProceduralTextures(); return _papayaLeafPBR; }
export function getNeemLeafPBR(): PBRTextureSet { initProceduralTextures(); return _neemLeafPBR; }
export function getAshokaLeafPBR(): PBRTextureSet { initProceduralTextures(); return _ashokaLeafPBR; }
export function getPeepalLeafPBR(): PBRTextureSet { initProceduralTextures(); return _peepalLeafPBR; }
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
  const wrap = new THREE.Group();
  wrap.name = 'TommyDog';
  const built = buildRealisticDog(false);
  built.group.rotation.y = Math.PI; // Preserve existing GameWorld -Z forward orientation
  wrap.add(built.group);
  return wrap;
}

// -------------------------------------------------------------
// 6. Procedural Desi Cow / Holstein Spotted Gai
// -------------------------------------------------------------
export function createDesiCow(): THREE.Group {
  const wrap = new THREE.Group();
  wrap.name = 'DesiCow';
  const built = buildRealisticCow();
  built.group.rotation.y = Math.PI; // Preserve existing GameWorld -Z forward orientation
  wrap.add(built.group);
  return wrap;
}

// -------------------------------------------------------------
// 7. Realistic White Goat / Bakri with Brass Bell Collar
// -------------------------------------------------------------
export function createCartoonGoat(): THREE.Group {
  const wrap = new THREE.Group();
  wrap.name = 'CartoonGoat';
  const built = buildRealisticGoat();
  built.group.rotation.y = Math.PI; // Preserve existing GameWorld -Z forward orientation
  wrap.add(built.group);
  return wrap;
}

// -------------------------------------------------------------
// 8. Realistic PUBG-Style PBR Trees (Shared Merged Prototypes)
// -------------------------------------------------------------
function prepareGeoForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

function addTransformedGeo(
  target: THREE.BufferGeometry[],
  geo: THREE.BufferGeometry,
  px: number,
  py: number,
  pz: number,
  rx: number = 0,
  ry: number = 0,
  rz: number = 0,
  sx: number = 1,
  sy: number = 1,
  sz: number = 1
) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(px, py, pz),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
    new THREE.Vector3(sx, sy, sz)
  );
  geo.applyMatrix4(m);
  target.push(prepareGeoForMerge(geo));
}

function createPerturbedFoliageGeo(radius: number, seed: number, detail: number = 1): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    const nx = vx / len;
    const ny = vy / len;
    const nz = vz / len;
    const n1 = Math.sin(nx * 4.3 + seed) * Math.cos(nz * 4.1 - seed * 0.7);
    const n2 = Math.sin((nx + ny) * 6.7 + seed * 1.9) * Math.cos((nz - ny) * 5.9 + seed * 0.4);
    const disp = 1 + n1 * 0.14 + n2 * 0.08 + (ny < -0.2 ? -0.1 : 0.04);
    pos.setXYZ(i, vx * disp, vy * disp, vz * disp);
  }
  geo.computeVertexNormals();
  return geo;
}

const _upVec = new THREE.Vector3(0, 1, 0);

/**
 * Connects exact 3D point `start` to `end` with a tapered cylinder embedded slightly
 * inside the parent node so limbs NEVER float or leave seams at any angle.
 */
function addAnchoredTaperedLimb(
  target: THREE.BufferGeometry[],
  start: THREE.Vector3,
  end: THREE.Vector3,
  rBot: number,
  rTop: number,
  radialSegs: number = 7,
  embedStart: number = 0.35
) {
  const dir = new THREE.Vector3().subVectors(end, start);
  const rawLen = dir.length();
  if (rawLen < 0.02) return;
  dir.normalize();
  const sPt = start.clone().addScaledVector(dir, -Math.min(rawLen * 0.45, rBot * embedStart));
  const fullLen = sPt.distanceTo(end);
  const mid = new THREE.Vector3().addVectors(sPt, end).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(_upVec, dir);
  const geo = new THREE.CylinderGeometry(rTop, rBot, fullLen, radialSegs, 1);
  geo.applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
  target.push(prepareGeoForMerge(geo));
}

/**
 * Builds a single continuous curved, smoothly tapered trunk/stalk along a CatmullRom spline.
 * Zero kinked cylinder joints, zero floating rings!
 */
function addCurvedTaperedTube(
  target: THREE.BufferGeometry[],
  points: THREE.Vector3[],
  rBot: number,
  rTop: number,
  tubularSegs: number = 14,
  radialSegs: number = 9
): THREE.CatmullRomCurve3 {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const verts: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const b = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, p);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Natural organic trunk swell near the ground flare (t < 0.2)
    const flare = t < 0.22 ? Math.pow(1 - t / 0.22, 2.2) * rBot * 0.34 : 0;
    const rad = rBot * (1 - t) + rTop * t + flare;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      n.copy(N).multiplyScalar(cosT);
      b.copy(B).multiplyScalar(sinT);
      const vx = p.x + (n.x + b.x) * rad;
      const vy = p.y + (n.y + b.y) * rad;
      const vz = p.z + (n.z + b.z) * rad;
      verts.push(vx, vy, vz);
      uvs.push(u * 2, t * 3.5);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const c = (i + 1) * stride + j;
      const d = (i + 1) * stride + (j + 1);
      const e = i * stride + (j + 1);
      idx.push(a, c, e, c, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  target.push(prepareGeoForMerge(geo));
  return curve;
}

/** Grounded root buttresses embedded deep into soil (y = -0.26) tapering straight into the trunk core */
function addGroundedRootButtresses(
  target: THREE.BufferGeometry[],
  count: number,
  rTrunk: number,
  spread: number,
  height: number,
  phase: number = 0.25
) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + phase + Math.sin(i * 3.7) * 0.14;
    const sp = spread * (0.86 + (i % 2) * 0.24);
    const start = new THREE.Vector3(Math.cos(a) * rTrunk * 0.42, height * (0.82 + (i % 2) * 0.16), Math.sin(a) * rTrunk * 0.42);
    const end = new THREE.Vector3(Math.cos(a) * sp, -0.28, Math.sin(a) * sp);
    addAnchoredTaperedLimb(target, start, end, rTrunk * 0.34, rTrunk * 0.22, 6, 0.2);
  }
}

function addLeafBoughCluster(
  target: THREE.BufferGeometry[],
  cx: number,
  cy: number,
  cz: number,
  yaw: number,
  tilt: number,
  cardW: number,
  cardH: number
) {
  // Three crossed angled alpha-tested leafy twig cards with gentle organic offsets (no flat box look)
  const baseGeo = (w: number, h: number, bend: number) => {
    const g = new THREE.PlaneGeometry(w, h, 2, 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i);
      const py = p.getY(i);
      const normX = px / (w * 0.5 || 1);
      const normY = py / (h * 0.5 || 1);
      p.setZ(i, -(normX * normX * 0.4 + normY * normY * 0.6) * bend);
    }
    g.computeVertexNormals();
    return g;
  };
  addTransformedGeo(target, baseGeo(cardW, cardH, cardW * 0.16), cx, cy, cz, tilt, yaw, 0.1);
  addTransformedGeo(target, baseGeo(cardW * 0.94, cardH * 0.94, cardW * 0.16), cx, cy + cardH * 0.04, cz, -tilt * 0.85, yaw + Math.PI * 0.48, -0.14);
  addTransformedGeo(target, baseGeo(cardW * 1.04, cardH * 0.92, cardW * 0.18), cx, cy + cardH * 0.12, cz, Math.PI * 0.4, yaw + 0.38, 0.08);
}

/**
 * Adds a full, dense, airy botanical foliage cluster strictly anchored around a branch tip
 * (completely replacing glossy plastic spheres!).
 */
function addLeafCanopyVolume(
  cardGeos: THREE.BufferGeometry[],
  anchor: THREE.Vector3,
  spreadR: number,
  spreadY: number,
  cardW: number,
  cardH: number,
  layers: number,
  seed: number
) {
  addLeafBoughCluster(cardGeos, anchor.x, anchor.y + spreadY * 0.18, anchor.z, seed * 1.7, 0.34, cardW * 1.12, cardH * 1.06);
  for (let i = 0; i < layers; i++) {
    const a = (i / layers) * Math.PI * 2 + seed * 0.91;
    const rad = spreadR * (0.55 + (i % 2) * 0.45);
    const dy = (i % 3 === 0 ? 0.25 : i % 3 === 1 ? -0.18 : 0.05) * spreadY;
    const ox = anchor.x + Math.cos(a) * rad;
    const oy = anchor.y + dy;
    const oz = anchor.z + Math.sin(a) * rad;
    addLeafBoughCluster(cardGeos, ox, oy, oz, -a + seed * 0.3, 0.38 + (i % 2) * 0.22, cardW, cardH);
  }
}

/** Adds an arched curved leaf/frond card with alpha-tested pinnate or lobed leaf texture anchored at (0,0,0) */
function buildCurvedAlphaFrondGeo(len: number, wid: number, archH: number, droop: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(wid, len, 4, 10);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const rawY = pos.getY(i) + len * 0.5;
    const t = rawY / len;
    // Graceful downward V-feather droop for outer leaflets along the arching palm rachis
    const vFold = Math.abs(x / (wid * 0.5 || 1)) * -0.22 * Math.sin(t * Math.PI);
    const archY = Math.sin(t * Math.PI * 0.72) * archH - t * t * droop;
    const fwdZ = t * len;
    pos.setXYZ(i, x, archY + vFold, fwdZ);
  }
  geo.computeVertexNormals();
  return geo;
}

const _treeWindUniforms = {
  uTreeWindTime: { value: 0 },
  uTreeWindStrength: { value: 1.0 },
  uTreeWindDir: { value: new THREE.Vector2(0.82, 0.57) },
};

export function updateTreeWind(
  dt: number,
  windStrength: number = 1.0,
  windDirX?: number,
  windDirZ?: number
) {
  const clampedStrength = Math.max(0.35, Math.min(2.8, windStrength));
  _treeWindUniforms.uTreeWindTime.value += dt * (0.9 + clampedStrength * 0.38);
  _treeWindUniforms.uTreeWindStrength.value +=
    (clampedStrength - _treeWindUniforms.uTreeWindStrength.value) * Math.min(1, dt * 3.5);
  if (typeof windDirX === 'number' && typeof windDirZ === 'number') {
    const len = Math.hypot(windDirX, windDirZ);
    if (len > 0.1) {
      const tx = windDirX / len;
      const tz = windDirZ / len;
      _treeWindUniforms.uTreeWindDir.value.x += (tx - _treeWindUniforms.uTreeWindDir.value.x) * Math.min(1, dt * 2.0);
      _treeWindUniforms.uTreeWindDir.value.y += (tz - _treeWindUniforms.uTreeWindDir.value.y) * Math.min(1, dt * 2.0);
    }
  }
}

export interface TreeWindOpts {
  macroAmp?: number;
  flutterAmp?: number;
  swayStartY?: number;
  swayScaleY?: number;
  /** Enables natural inner-canopy Ambient Occlusion darkening + warm sunlit tip lift (kills flat plastic look!) */
  canopyAO?: boolean;
  aoCenterY?: number;
  aoRadius?: number;
}

export function attachTreeWindShader(
  mat: THREE.MeshStandardMaterial,
  opts: TreeWindOpts = {}
): THREE.MeshStandardMaterial {
  const macroAmp = opts.macroAmp ?? 0.22;
  const flutterAmp = opts.flutterAmp ?? 0.08;
  const swayStartY = opts.swayStartY ?? 0.6;
  const swayScaleY = opts.swayScaleY ?? 6.8;
  const canopyAO = opts.canopyAO ?? false;
  const aoCenterY = opts.aoCenterY ?? 4.8;
  const aoRadius = opts.aoRadius ?? 3.2;

  mat.customProgramCacheKey = () =>
    `tree-wind-v2-${macroAmp.toFixed(3)}-${flutterAmp.toFixed(3)}-${swayStartY.toFixed(2)}-${swayScaleY.toFixed(2)}-${canopyAO ? `ao-${aoCenterY.toFixed(1)}-${aoRadius.toFixed(1)}` : 'noao'}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTreeWindTime = _treeWindUniforms.uTreeWindTime;
    shader.uniforms.uTreeWindStrength = _treeWindUniforms.uTreeWindStrength;
    shader.uniforms.uTreeWindDir = _treeWindUniforms.uTreeWindDir;
    shader.vertexShader = `uniform float uTreeWindTime;\nuniform float uTreeWindStrength;\nuniform vec2 uTreeWindDir;\n${canopyAO ? 'varying float vLeafAO;\nvarying float vLeafSun;\n' : ''}${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        float twx = instanceMatrix[3][0];
        float twz = instanceMatrix[3][2];
      #else
        float twx = modelMatrix[3][0];
        float twz = modelMatrix[3][2];
      #endif
      ${
        canopyAO
          ? `
      vec3 aoRel = vec3(position.x, position.y - ${aoCenterY.toFixed(2)}, position.z);
      float aoDist = clamp(length(aoRel) / ${Math.max(0.5, aoRadius).toFixed(2)}, 0.0, 1.25);
      vLeafAO = clamp(0.58 + aoDist * 0.34 + clamp(aoRel.y * 0.08, -0.14, 0.14), 0.56, 1.0);
      vLeafSun = clamp(smoothstep(-0.25, 0.85, aoRel.y / ${Math.max(0.5, aoRadius).toFixed(2)}) * 0.22, 0.0, 0.22);
      `
          : ''
      }
      float tPhase = twx * 0.17 + twz * 0.23;
      float tGust = 0.68 + 0.44 * sin(uTreeWindTime * 0.76 + twx * 0.055 - twz * 0.048);
      float tBend = pow(clamp((position.y - ${swayStartY.toFixed(2)}) / ${swayScaleY.toFixed(2)}, 0.0, 1.4), 1.45);
      float tWave = sin(uTreeWindTime * 1.42 + tPhase) + 0.32 * sin(uTreeWindTime * 2.65 + tPhase * 1.7);
      float tCross = cos(uTreeWindTime * 1.12 + tPhase * 0.89);
      transformed.x += (uTreeWindDir.x * (0.28 + tWave * 0.72) - uTreeWindDir.y * tCross * 0.46) * ${macroAmp.toFixed(3)} * tBend * tGust * uTreeWindStrength;
      transformed.z += (uTreeWindDir.y * (0.28 + tWave * 0.72) + uTreeWindDir.x * tCross * 0.46) * ${macroAmp.toFixed(3)} * tBend * tGust * uTreeWindStrength;
      ${
        flutterAmp > 0.001
          ? `
      float tOuter = clamp(length(position.xz) * 0.36 + tBend * 0.62, 0.0, 1.25);
      float tLeafFreq = uTreeWindTime * 3.8 + position.x * 1.9 + position.z * 1.7 + position.y * 1.15 + tPhase;
      transformed.x += sin(tLeafFreq) * ${flutterAmp.toFixed(3)} * tOuter * tGust * uTreeWindStrength;
      transformed.y += cos(tLeafFreq * 1.29) * ${(flutterAmp * 0.58).toFixed(3)} * tOuter * tGust * uTreeWindStrength;
      transformed.z += cos(tLeafFreq * 0.91) * ${(flutterAmp * 0.82).toFixed(3)} * tOuter * tGust * uTreeWindStrength;
      `
          : ''
      }
      `
    );

    if (canopyAO) {
      shader.fragmentShader = `varying float vLeafAO;\nvarying float vLeafSun;\n${shader.fragmentShader}`;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        diffuseColor.rgb *= vLeafAO * (vec3(1.0) + vec3(0.08, 0.12, 0.02) * vLeafSun);
        `
      );
    }
  };
  return mat;
}

// ---------------------------------------------------------------------------
// Shared Hyper-Real Individual-Leaf Shrub & Per-Petal Fluttering Flower System
// ---------------------------------------------------------------------------
let _singleLeafPBRCache: PBRTextureSet | null = null;
const _shrubGeoCache: Record<string, THREE.BufferGeometry> = {};
let _flowerGeoCache: THREE.BufferGeometry | null = null;
let _flowerSmallGeoCache: THREE.BufferGeometry | null = null;

export function getSingleBotanicalLeafPBR(): PBRTextureSet {
  if (_singleLeafPBRCache) return _singleLeafPBRCache;
  initProceduralTextures();
  const size = 256;
  const cMap = document.createElement('canvas');
  cMap.width = size;
  cMap.height = size;
  const ctx = cMap.getContext('2d')!;
  const cRough = document.createElement('canvas');
  cRough.width = size;
  cRough.height = size;
  const ctxR = cRough.getContext('2d')!;
  const height = new Float32Array(size * size);

  ctx.clearRect(0, 0, size, size);
  ctxR.fillStyle = '#e5e5e5';
  ctxR.fillRect(0, 0, size, size);
  height.fill(0.08);

  const cx = 128;
  // Slightly serrated ovate botanical leaf filling v: 18 (tip) -> 240 (petiole base)
  const buildPath = (targetCtx: CanvasRenderingContext2D) => {
    targetCtx.beginPath();
    targetCtx.moveTo(cx, 248);
    targetCtx.lineTo(cx, 224);
    const steps = 14;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const y = 224 - t * 204;
      const env = Math.sin(Math.pow(t, 0.78) * Math.PI);
      const serrate = i > 1 && i < steps ? (i % 2 === 0 ? 1.07 : 0.94) : 1.0;
      const w = 88 * env * serrate;
      targetCtx.lineTo(cx + w, y);
    }
    targetCtx.lineTo(cx, 12);
    for (let i = steps; i >= 1; i--) {
      const t = i / steps;
      const y = 224 - t * 204;
      const env = Math.sin(Math.pow(t, 0.78) * Math.PI);
      const serrate = i > 1 && i < steps ? (i % 2 === 0 ? 1.07 : 0.94) : 1.0;
      const w = 88 * env * serrate;
      targetCtx.lineTo(cx - w, y);
    }
    targetCtx.closePath();
  };

  const grad = ctx.createLinearGradient(0, 240, 0, 14);
  grad.addColorStop(0, '#4f6e28');
  grad.addColorStop(0.28, '#6f9f38');
  grad.addColorStop(0.7, '#99c94e');
  grad.addColorStop(1, '#c6e878');
  buildPath(ctx);
  ctx.fillStyle = grad;
  ctx.fill();

  // Soft edge depth contour
  ctx.strokeStyle = 'rgba(26, 52, 16, 0.36)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Clip veins tightly inside leaf contour
  ctx.save();
  buildPath(ctx);
  ctx.clip();

  // Subtle side-to-side leaf curvature shading (sunlit left/mid, cool right fold)
  const shade = ctx.createLinearGradient(40, 0, 216, 0);
  shade.addColorStop(0, 'rgba(24, 48, 12, 0.14)');
  shade.addColorStop(0.47, 'rgba(245, 255, 210, 0.14)');
  shade.addColorStop(0.52, 'rgba(20, 42, 10, 0.16)');
  shade.addColorStop(1, 'rgba(22, 46, 12, 0.12)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, size, size);

  // Crisp central midrib vein tapering toward tip
  ctx.strokeStyle = 'rgba(224, 246, 174, 0.78)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, 246);
  ctx.lineTo(cx, 22);
  ctx.stroke();

  // 7 pairs of gracefully arched lateral veins
  ctx.strokeStyle = 'rgba(210, 238, 152, 0.56)';
  ctx.lineWidth = 2.6;
  for (let v = 0; v < 7; v++) {
    const t = 0.14 + v * 0.115;
    const y0 = 224 - t * 198;
    const env = Math.sin(Math.pow(t, 0.78) * Math.PI);
    const span = 82 * env;
    ctx.beginPath();
    ctx.moveTo(cx, y0);
    ctx.quadraticCurveTo(cx + span * 0.45, y0 - 12, cx + span * 0.94, y0 - 26);
    ctx.moveTo(cx, y0);
    ctx.quadraticCurveTo(cx - span * 0.45, y0 - 12, cx - span * 0.94, y0 - 26);
    ctx.stroke();
  }
  ctx.restore();

  // Build crisp roughness map (strictly matte 0.84..0.95)
  buildPath(ctxR);
  ctxR.fillStyle = '#dcdcdc';
  ctxR.fill();

  // Build height map encoding V-fold midrib & lateral ridges
  for (let y = 0; y < size; y++) {
    const t = (224 - y) / 204;
    const env = t > 0 && t < 1 ? Math.sin(Math.pow(t, 0.78) * Math.PI) : 0;
    for (let x = 0; x < size; x++) {
      const dx = Math.abs(x - cx) / Math.max(1, 88 * env);
      if (dx <= 1.0 && env > 0.02) {
        const vFold = Math.min(1, dx) * 0.35;
        const rib = Math.exp(-Math.pow(dx * 10, 2)) * 0.28;
        const lat = Math.sin((t * 14 - dx * 3.8) * Math.PI * 2) * 0.06;
        height[y * size + x] = clamp01(0.45 + vFold * 0.45 + rib + lat);
      }
    }
  }

  const cNorm = createNormalFromHeight(height, size, 3.6);
  const mapTex = new THREE.CanvasTexture(cMap);
  mapTex.colorSpace = THREE.SRGBColorSpace;
  mapTex.anisotropy = _maxAnisotropy;
  const normTex = new THREE.CanvasTexture(cNorm);
  normTex.colorSpace = THREE.NoColorSpace;
  normTex.anisotropy = _maxAnisotropy;
  const roughTex = new THREE.CanvasTexture(cRough);
  roughTex.colorSpace = THREE.NoColorSpace;
  roughTex.anisotropy = _maxAnisotropy;
  _singleLeafPBRCache = { map: mapTex, normalMap: normTex, roughnessMap: roughTex };
  return _singleLeafPBRCache;
}

/**
 * Builds a genuine 3D leafy shrub made of individually curved, V-folded, serrated botanical leaf blades
 * fanning naturally out from ground-anchored shoots (ZERO green spheres, cards, or blobs!).
 */
export function getRealShrubLeafGeometry(variant: 'full' | 'hedge' = 'full'): THREE.BufferGeometry {
  if (_shrubGeoCache[variant]) return _shrubGeoCache[variant];

  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const leafInfo: number[] = []; // x: leafPhase (0..2pi), y: tipFactor (0..1)
  const idx: number[] = [];
  let vOff = 0;

  const tmpV = new THREE.Vector3();
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpE = new THREE.Euler();

  const appendLeafBlade = (
    ox: number,
    oy: number,
    oz: number,
    yaw: number,
    pitch: number,
    roll: number,
    len: number,
    wid: number,
    droop: number,
    phase: number,
    tintBright: number
  ) => {
    tmpE.set(pitch, yaw, roll, 'YXZ');
    tmpQ.setFromEuler(tmpE);
    tmpM.makeRotationFromQuaternion(tmpQ);

    // 7-vertex sculpted curved V-folded botanical blade (base, L/C/R mid, L/C/R upper, tip -> 8 vertices)
    const rows = [
      { t: 0.0, y: 0.0, z: 0.0, w: 0.14, fold: 0.0, shade: 0.62 },
      { t: 0.42, y: len * 0.14 - droop * 0.14, z: len * 0.42, w: 0.56, fold: wid * 0.18, shade: 0.9 },
      { t: 0.76, y: len * 0.16 - droop * 0.48, z: len * 0.76, w: 0.36, fold: wid * 0.12, shade: 1.04 },
      { t: 1.0, y: len * 0.08 - droop, z: len, w: 0.0, fold: 0.0, shade: 1.12 },
    ];

    const addV = (lx: number, ly: number, lz: number, uCoord: number, vCoord: number, tipF: number, shade: number) => {
      tmpV.set(lx, ly, lz).applyMatrix4(tmpM);
      pos.push(ox + tmpV.x, Math.max(0.01, oy + tmpV.y), oz + tmpV.z);
      uv.push(uCoord, vCoord);
      const b = Math.min(1.16, shade * tintBright);
      col.push(b * 0.96, b * 1.0, b * 0.92);
      leafInfo.push(phase, tipF);
    };

    // Row 0: base (single vertex)
    addV(0, rows[0].y, rows[0].z, 0.5, 0.0, 0.0, rows[0].shade);
    // Row 1: mid L, C, R
    addV(-wid * rows[1].w, rows[1].y + rows[1].fold, rows[1].z, 0.0, 0.42, 0.42, rows[1].shade);
    addV(0, rows[1].y, rows[1].z, 0.5, 0.42, 0.42, rows[1].shade * 0.94);
    addV(wid * rows[1].w, rows[1].y + rows[1].fold, rows[1].z, 1.0, 0.42, 0.42, rows[1].shade);
    // Row 2: upper L, C, R
    addV(-wid * rows[2].w, rows[2].y + rows[2].fold, rows[2].z, 0.0, 0.76, 0.76, rows[2].shade);
    addV(0, rows[2].y, rows[2].z, 0.5, 0.76, 0.76, rows[2].shade * 0.96);
    addV(wid * rows[2].w, rows[2].y + rows[2].fold, rows[2].z, 1.0, 0.76, 0.76, rows[2].shade);
    // Row 3: tip
    addV(0, rows[3].y, rows[3].z, 0.5, 1.0, 1.0, rows[3].shade);

    idx.push(
      vOff + 0, vOff + 2, vOff + 1,
      vOff + 0, vOff + 3, vOff + 2,
      vOff + 1, vOff + 2, vOff + 4,
      vOff + 2, vOff + 5, vOff + 4,
      vOff + 2, vOff + 3, vOff + 6,
      vOff + 2, vOff + 6, vOff + 5,
      vOff + 4, vOff + 5, vOff + 7,
      vOff + 5, vOff + 6, vOff + 7
    );
    vOff += 8;
  };

  if (variant === 'hedge') {
    // Low clipped rectangular-dome boxwood/hedge tuft packed with crisp outer leaves
    const layers = 4;
    for (let ly = 0; ly < layers; ly++) {
      const f = ly / (layers - 1);
      const count = ly === 0 ? 12 : ly === 1 ? 12 : ly === 2 ? 10 : 7;
      const rad = 0.34 * (1 - f * 0.42);
      const by = 0.08 + f * 0.48;
      for (let k = 0; k < count; k++) {
        const ang = (k / count) * Math.PI * 2 + ly * 0.58;
        const jitter = ((k * 17 + ly * 31) % 7) / 7;
        const ox = Math.cos(ang) * (rad * (0.68 + jitter * 0.34));
        const oz = Math.sin(ang) * (rad * (0.68 + jitter * 0.34));
        const len = 0.34 + (1 - f) * 0.08 + jitter * 0.06;
        const wid = 0.19 + jitter * 0.05;
        const pitch = -0.35 - f * 0.65 + (jitter - 0.5) * 0.25;
        const roll = (jitter - 0.5) * 0.38;
        const droop = 0.08 + (1 - f) * 0.08;
        appendLeafBlade(ox, by, oz, Math.atan2(ox, oz), pitch, roll, len, wid, droop, k * 1.17 + ly * 2.3, 0.84 + f * 0.2 + jitter * 0.08);
      }
    }
  } else {
    // Lush organic mounded flowering garden shrub (40 radiating V-folded botanical leaves!)
    const rings = [
      { n: 12, y: 0.12, r: 0.22, pitchBase: -0.25, len: 0.52, wid: 0.26, droop: 0.24 },
      { n: 11, y: 0.28, r: 0.18, pitchBase: -0.58, len: 0.5, wid: 0.25, droop: 0.2 },
      { n: 9, y: 0.44, r: 0.12, pitchBase: -0.88, len: 0.44, wid: 0.23, droop: 0.15 },
      { n: 6, y: 0.56, r: 0.06, pitchBase: -1.16, len: 0.38, wid: 0.2, droop: 0.1 },
    ];
    rings.forEach((rg, ri) => {
      for (let k = 0; k < rg.n; k++) {
        const ang = (k / rg.n) * Math.PI * 2 + ri * 0.72;
        const j = ((k * 13 + ri * 29) % 11) / 11;
        const ox = Math.cos(ang) * rg.r * (0.8 + j * 0.35);
        const oz = Math.sin(ang) * rg.r * (0.8 + j * 0.35);
        appendLeafBlade(
          ox,
          rg.y + (j - 0.5) * 0.06,
          oz,
          Math.atan2(ox, oz) + (j - 0.5) * 0.28,
          rg.pitchBase + (j - 0.5) * 0.24,
          (j - 0.5) * 0.42,
          rg.len * (0.88 + j * 0.26),
          rg.wid * (0.88 + j * 0.2),
          rg.droop,
          k * 1.43 + ri * 2.1,
          0.78 + ri * 0.1 + j * 0.12
        );
      }
    });
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aLeafInfo', new THREE.Float32BufferAttribute(leafInfo, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  _shrubGeoCache[variant] = geo;
  return geo;
}

/**
 * Matte PBR individual-leaf material with per-leaf independent wind flutter shader synced to global wind!
 */
export function createRealShrubLeafMaterial(isRainy: boolean = false): THREE.MeshStandardMaterial {
  const leafPBR = getSingleBotanicalLeafPBR();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: leafPBR.map,
    normalMap: leafPBR.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: leafPBR.roughnessMap,
    roughness: isRainy ? 0.8 : 0.92,
    metalness: 0.0,
    envMapIntensity: 0.1,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
  });
  mat.customProgramCacheKey = () => `real-shrub-leaf-wind-${isRainy ? 'r' : 'd'}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTreeWindTime = _treeWindUniforms.uTreeWindTime;
    shader.uniforms.uTreeWindStrength = _treeWindUniforms.uTreeWindStrength;
    shader.uniforms.uTreeWindDir = _treeWindUniforms.uTreeWindDir;
    shader.vertexShader = `uniform float uTreeWindTime;\nuniform float uTreeWindStrength;\nuniform vec2 uTreeWindDir;\nattribute vec2 aLeafInfo;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        float swx = instanceMatrix[3][0];
        float swz = instanceMatrix[3][2];
      #else
        float swx = modelMatrix[3][0];
        float swz = modelMatrix[3][2];
      #endif
      float sPhase = swx * 0.21 + swz * 0.19;
      float sGust = 0.65 + 0.48 * sin(uTreeWindTime * 0.95 + swx * 0.08 - swz * 0.07);
      float sHeight = clamp(position.y * 1.15, 0.0, 1.2);
      // Macro bush sway
      transformed.x += uTreeWindDir.x * sin(uTreeWindTime * 1.7 + sPhase) * 0.055 * sHeight * sGust * uTreeWindStrength;
      transformed.z += uTreeWindDir.y * cos(uTreeWindTime * 1.45 + sPhase) * 0.045 * sHeight * sGust * uTreeWindStrength;
      // Independent per-leaf flutter along each blade tip!
      float lTip = pow(max(0.0001, clamp(aLeafInfo.y, 0.0, 1.0)), 1.35);
      float lWave = sin(uTreeWindTime * 5.2 + aLeafInfo.x + sPhase * 2.1) + 0.45 * sin(uTreeWindTime * 9.3 + aLeafInfo.x * 2.3);
      transformed.x += lWave * 0.028 * lTip * sGust * uTreeWindStrength;
      transformed.y += cos(uTreeWindTime * 4.6 + aLeafInfo.x * 1.7 + sPhase) * 0.032 * lTip * sGust * uTreeWindStrength;
      transformed.z += sin(uTreeWindTime * 5.8 + aLeafInfo.x * 0.9 + sPhase * 1.5) * 0.024 * lTip * sGust * uTreeWindStrength;
      `
    );
  };
  return mat;
}

/**
 * Builds a real sculpted 3D multi-petal blossom (curved cupped teardrop petals + raised golden stamen disc).
 * Every petal stores unique (petalPhase, tipFactor, isPetal) in attribute `aPetalInfo` so EVERY petal
 * visibly flutters & curls independently in the breeze while the stamen center stays golden yellow!
 */
export function getRealMultiPetalFlowerGeometry(petalCount: number = 7): THREE.BufferGeometry {
  if (petalCount === 7 && _flowerGeoCache) return _flowerGeoCache;
  if (petalCount !== 7 && _flowerSmallGeoCache) return _flowerSmallGeoCache;

  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const petalInfo: number[] = []; // x: petalPhase, y: tipFactor (0..1), z: isPetal (0=golden core, 1=petal)
  const idx: number[] = [];
  let vOff = 0;

  // 1. Raised golden stamen dome core
  const coreSegs = 8;
  const coreR = 0.044;
  pos.push(0, 0.038, 0);
  uv.push(0.5, 0.5);
  col.push(1.0, 1.0, 1.0);
  petalInfo.push(0, 0, 0.0);
  const centerIdx = vOff++;

  for (let i = 0; i < coreSegs; i++) {
    const a = (i / coreSegs) * Math.PI * 2;
    pos.push(Math.cos(a) * coreR, 0.012, Math.sin(a) * coreR);
    uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
    col.push(0.92, 0.85, 0.65);
    petalInfo.push(a, 0.1, 0.0);
    vOff++;
  }
  for (let i = 0; i < coreSegs; i++) {
    const next = (i + 1) % coreSegs;
    idx.push(centerIdx, centerIdx + 1 + next, centerIdx + 1 + i);
  }

  // 2. Sculpted cupped teardrop petals radiating outward (each petal moves independently!)
  for (let p = 0; p < petalCount; p++) {
    const ang = (p / petalCount) * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const perpX = -sinA;
    const perpZ = cosA;
    const pPhase = p * ((Math.PI * 2) / petalCount) * 1.618 + 0.4;
    const pLen = 0.135 + (p % 2) * 0.016;
    const pWid = 0.046 + (p % 2) * 0.006;

    const addP = (r: number, side: number, h: number, tipF: number, bright: number) => {
      const px = cosA * r + perpX * side;
      const pz = sinA * r + perpZ * side;
      pos.push(px, h, pz);
      uv.push(0.5 + side / (pWid * 2), tipF);
      col.push(bright, bright * 0.99, bright);
      petalInfo.push(pPhase, tipF, 1.0);
    };

    const base = vOff;
    // Base hinge attached cleanly under golden core
    addP(coreR * 0.65, -pWid * 0.34, 0.006, 0.0, 0.78);
    addP(coreR * 0.65, pWid * 0.34, 0.006, 0.0, 0.78);
    // Mid cupped flare
    addP(coreR * 0.65 + pLen * 0.48, -pWid, 0.036, 0.48, 0.96);
    addP(coreR * 0.65 + pLen * 0.48, 0.0, 0.018, 0.48, 0.92);
    addP(coreR * 0.65 + pLen * 0.48, pWid, 0.036, 0.48, 0.96);
    // Outer soft curl
    addP(coreR * 0.65 + pLen * 0.85, -pWid * 0.74, 0.052, 0.84, 1.05);
    addP(coreR * 0.65 + pLen * 0.85, pWid * 0.74, 0.052, 0.84, 1.05);
    // Rounded tip
    addP(coreR * 0.65 + pLen, 0.0, 0.04, 1.0, 1.08);
    vOff += 8;

    idx.push(
      base + 0, base + 3, base + 2,
      base + 0, base + 1, base + 3,
      base + 1, base + 4, base + 3,
      base + 2, base + 3, base + 5,
      base + 3, base + 4, base + 6,
      base + 3, base + 6, base + 5,
      base + 5, base + 6, base + 7
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aPetalInfo', new THREE.Float32BufferAttribute(petalInfo, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  if (petalCount === 7) _flowerGeoCache = geo;
  else _flowerSmallGeoCache = geo;
  return geo;
}

/**
 * Velvet matte PBR petal material with real per-petal wind flutter & golden stamen center coloring!
 */
export function createRealFlowerPetalMaterial(swayAmp: number = 0.055): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.16,
    side: THREE.DoubleSide,
  });
  mat.customProgramCacheKey = () => `real-flower-petal-wind-${swayAmp.toFixed(3)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTreeWindTime = _treeWindUniforms.uTreeWindTime;
    shader.uniforms.uTreeWindStrength = _treeWindUniforms.uTreeWindStrength;
    shader.uniforms.uTreeWindDir = _treeWindUniforms.uTreeWindDir;
    shader.vertexShader = `uniform float uTreeWindTime;\nuniform float uTreeWindStrength;\nuniform vec2 uTreeWindDir;\nattribute vec3 aPetalInfo;\nvarying float vIsPetal;\nvarying float vPetalTip;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vIsPetal = aPetalInfo.z;
      vPetalTip = aPetalInfo.y;
      #ifdef USE_INSTANCING
        float fwx = instanceMatrix[3][0];
        float fwz = instanceMatrix[3][2];
      #else
        float fwx = modelMatrix[3][0];
        float fwz = modelMatrix[3][2];
      #endif
      float fPhase = fwx * 0.27 + fwz * 0.23;
      float fGust = 0.65 + 0.5 * sin(uTreeWindTime * 0.92 + fwx * 0.09 - fwz * 0.08);
      // Whole blossom gently rides the shrub sway
      transformed.x += uTreeWindDir.x * sin(uTreeWindTime * 1.7 + fPhase) * ${swayAmp.toFixed(3)} * fGust * uTreeWindStrength;
      transformed.z += uTreeWindDir.y * cos(uTreeWindTime * 1.45 + fPhase) * ${(swayAmp * 0.8).toFixed(3)} * fGust * uTreeWindStrength;
      // Independent PER-PETAL flutter ("ek ek pankhudi hile hawa me")!
      if (aPetalInfo.z > 0.5) {
        float pTip = pow(max(0.0001, clamp(aPetalInfo.y, 0.0, 1.0)), 1.32);
        float pFlap = sin(uTreeWindTime * 5.6 + aPetalInfo.x + fPhase * 3.1) + 0.42 * sin(uTreeWindTime * 10.4 + aPetalInfo.x * 2.7 + fwx);
        float pTwist = cos(uTreeWindTime * 4.4 + aPetalInfo.x * 1.9 + fwz);
        transformed.y += pFlap * 0.046 * pTip * fGust * uTreeWindStrength;
        transformed.x += (uTreeWindDir.x * 0.018 + pTwist * 0.016) * pTip * fGust * uTreeWindStrength;
        transformed.z += (uTreeWindDir.y * 0.018 - pTwist * 0.014) * pTip * fGust * uTreeWindStrength;
      }
      `
    );
    shader.fragmentShader = `varying float vIsPetal;\nvarying float vPetalTip;\n${shader.fragmentShader}`;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      // Keep stamen center sunny golden-amber regardless of instanceColor petal hue!
      vec3 coreGold = vec3(0.96, 0.72, 0.09);
      diffuseColor.rgb = mix(coreGold, diffuseColor.rgb * (0.86 + vPetalTip * 0.2), step(0.5, vIsPetal));
      `
    );
  };
  return mat;
}

// Unified wind profiles per species — EVERY part of a tree (trunk, limbs, twigs, leaves, fruits, buds)
// shares the EXACT same macroAmp, swayStartY, swayScaleY so parts NEVER detach/tear in the wind!
const WIND_STD = { macroAmp: 0.22, swayStartY: 0.2, swayScaleY: 7.4 };
const WIND_TALL = { macroAmp: 0.26, swayStartY: 0.2, swayScaleY: 8.6 };
const WIND_BANANA = { macroAmp: 0.2, swayStartY: 0.1, swayScaleY: 3.6 };
const WIND_PAPAYA = { macroAmp: 0.24, swayStartY: 0.15, swayScaleY: 4.5 };
const WIND_PALM = { macroAmp: 0.42, swayStartY: 0.3, swayScaleY: 11.2 };
const WIND_ASHOKA = { macroAmp: 0.28, swayStartY: 0.25, swayScaleY: 9.8 };

interface SharedTreeMaterials {
  bark: THREE.MeshStandardMaterial;
  barkTall: THREE.MeshStandardMaterial;
  barkAshoka: THREE.MeshStandardMaterial;
  smoothBark: THREE.MeshStandardMaterial;
  smoothBarkTall: THREE.MeshStandardMaterial;
  foliageBanyanCard: THREE.MeshStandardMaterial;
  foliageBanyanDeep: THREE.MeshStandardMaterial;
  foliageMangoCard: THREE.MeshStandardMaterial;
  foliageMangoDeep: THREE.MeshStandardMaterial;
  foliageLitchiCard: THREE.MeshStandardMaterial;
  foliageLitchiDeep: THREE.MeshStandardMaterial;
  foliageKathalCard: THREE.MeshStandardMaterial;
  foliageKathalDeep: THREE.MeshStandardMaterial;
  foliageJamunCard: THREE.MeshStandardMaterial;
  foliageJamunDeep: THREE.MeshStandardMaterial;
  foliageAmroodCard: THREE.MeshStandardMaterial;
  foliageAmroodDeep: THREE.MeshStandardMaterial;
  foliageNeemCard: THREE.MeshStandardMaterial;
  foliageNeemDeep: THREE.MeshStandardMaterial;
  foliageAshokaCard: THREE.MeshStandardMaterial;
  foliageAshokaDeep: THREE.MeshStandardMaterial;
  foliagePeepalCard: THREE.MeshStandardMaterial;
  foliagePeepalDeep: THREE.MeshStandardMaterial;
  bananaStem: THREE.MeshStandardMaterial;
  bananaLeaf: THREE.MeshStandardMaterial;
  papayaStem: THREE.MeshStandardMaterial;
  papayaLeaf: THREE.MeshStandardMaterial;
  palmTrunk: THREE.MeshStandardMaterial;
  palmFrond: THREE.MeshStandardMaterial;
}

let _treeMats: SharedTreeMaterials | null = null;
function getSharedTreeMaterials(): SharedTreeMaterials {
  if (_treeMats) return _treeMats;
  const bark = getBarkPBR();
  const smooth = getSmoothBarkPBR();
  const bough = getLeafBoughPBR();
  const banana = getBananaLeafPBR();
  const palm = getPalmFrondPBR();
  const papaya = getPapayaLeafPBR();
  const neem = getNeemLeafPBR();
  const ashoka = getAshokaLeafPBR();
  const peepal = getPeepalLeafPBR();

  const makeBarkMat = (tex: PBRTextureSet, wind: typeof WIND_STD, colorHex: number, roughness: number) =>
    attachTreeWindShader(
      new THREE.MeshStandardMaterial({
        color: colorHex,
        map: tex.map,
        normalMap: tex.normalMap,
        normalScale: new THREE.Vector2(1.75, 1.75),
        roughnessMap: tex.roughnessMap,
        roughness,
        metalness: 0.0,
        envMapIntensity: 0.14,
      }),
      { ...wind, flutterAmp: 0 }
    );

  const makeCardLeafMat = (
    colorHex: number,
    wind: typeof WIND_STD,
    aoCenterY: number,
    aoRadius: number,
    flutterAmp: number = 0.11
  ) =>
    attachTreeWindShader(
      new THREE.MeshStandardMaterial({
        color: colorHex,
        map: bough.map,
        normalMap: bough.normalMap,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughnessMap: bough.roughnessMap,
        roughness: 0.93,
        metalness: 0.0,
        envMapIntensity: 0.11,
        alphaTest: 0.36,
        side: THREE.DoubleSide,
      }),
      { ...wind, flutterAmp, canopyAO: true, aoCenterY, aoRadius }
    );

  const makeCustomCardLeafMat = (
    tex: PBRTextureSet,
    colorHex: number,
    wind: typeof WIND_STD,
    aoCenterY: number,
    aoRadius: number,
    flutterAmp: number = 0.12
  ) =>
    attachTreeWindShader(
      new THREE.MeshStandardMaterial({
        color: colorHex,
        map: tex.map,
        normalMap: tex.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: tex.roughnessMap,
        roughness: 0.91,
        metalness: 0.0,
        envMapIntensity: 0.11,
        alphaTest: 0.34,
        side: THREE.DoubleSide,
      }),
      { ...wind, flutterAmp, canopyAO: true, aoCenterY, aoRadius }
    );

  _treeMats = {
    bark: makeBarkMat(bark, WIND_STD, 0xb8a99a, 0.96),
    barkTall: makeBarkMat(bark, WIND_TALL, 0xb2a293, 0.96),
    barkAshoka: makeBarkMat(smooth, WIND_ASHOKA, 0x9b8d7e, 0.94),
    smoothBark: makeBarkMat(smooth, WIND_STD, 0xc7bdb0, 0.92),
    smoothBarkTall: makeBarkMat(smooth, WIND_TALL, 0xc2b9ac, 0.92),
    // Natural Indian botanical foliage tones (grounded velvety greens, ZERO washed-out neon glare!)
    foliageBanyanDeep: makeCardLeafMat(0x36592d, WIND_STD, 5.4, 3.6, 0.08),
    foliageBanyanCard: makeCardLeafMat(0x4f783b, WIND_STD, 5.4, 3.6, 0.12),
    foliageMangoDeep: makeCardLeafMat(0x2f5327, WIND_STD, 5.1, 3.2, 0.08),
    foliageMangoCard: makeCardLeafMat(0x497435, WIND_STD, 5.1, 3.2, 0.12),
    foliageLitchiDeep: makeCardLeafMat(0x3e642a, WIND_STD, 3.9, 2.3, 0.08),
    foliageLitchiCard: makeCardLeafMat(0x5d873a, WIND_STD, 3.9, 2.3, 0.12),
    foliageKathalDeep: makeCardLeafMat(0x284b25, WIND_TALL, 6.7, 3.1, 0.07),
    foliageKathalCard: makeCardLeafMat(0x3d6a33, WIND_TALL, 6.7, 3.1, 0.11),
    foliageJamunDeep: makeCardLeafMat(0x254629, WIND_TALL, 6.5, 2.8, 0.07),
    foliageJamunCard: makeCardLeafMat(0x37633b, WIND_TALL, 6.5, 2.8, 0.11),
    foliageAmroodDeep: makeCardLeafMat(0x426a2e, WIND_STD, 3.2, 2.1, 0.08),
    foliageAmroodCard: makeCardLeafMat(0x5e8a3d, WIND_STD, 3.2, 2.1, 0.12),
    foliageNeemDeep: makeCustomCardLeafMat(neem, 0xb2cf9e, WIND_TALL, 5.8, 3.1, 0.1),
    foliageNeemCard: makeCustomCardLeafMat(neem, 0xd2e6b8, WIND_TALL, 5.8, 3.1, 0.15),
    foliageAshokaDeep: makeCustomCardLeafMat(ashoka, 0xa5c998, WIND_ASHOKA, 5.6, 2.4, 0.08),
    foliageAshokaCard: makeCustomCardLeafMat(ashoka, 0xc8e2b2, WIND_ASHOKA, 5.6, 2.4, 0.12),
    foliagePeepalDeep: makeCustomCardLeafMat(peepal, 0xadd09a, WIND_STD, 5.6, 3.5, 0.09),
    foliagePeepalCard: makeCustomCardLeafMat(peepal, 0xd4e8b5, WIND_STD, 5.6, 3.5, 0.14),
    bananaStem: makeBarkMat(smooth, WIND_BANANA, 0x718544, 0.91),
    bananaLeaf: attachTreeWindShader(
      new THREE.MeshStandardMaterial({
        color: 0xdcedc8,
        map: banana.map,
        normalMap: banana.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: banana.roughnessMap,
        roughness: 0.85,
        metalness: 0.0,
        envMapIntensity: 0.12,
        alphaTest: 0.3,
        side: THREE.DoubleSide,
      }),
      { ...WIND_BANANA, flutterAmp: 0.14, canopyAO: true, aoCenterY: 3.1, aoRadius: 2.2 }
    ),
    papayaStem: makeBarkMat(smooth, WIND_PAPAYA, 0x858162, 0.92),
    papayaLeaf: attachTreeWindShader(
      new THREE.MeshStandardMaterial({
        color: 0xd6eac2,
        map: papaya.map,
        normalMap: papaya.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: papaya.roughnessMap,
        roughness: 0.89,
        metalness: 0.0,
        envMapIntensity: 0.11,
        alphaTest: 0.36,
        side: THREE.DoubleSide,
      }),
      { ...WIND_PAPAYA, flutterAmp: 0.12, canopyAO: true, aoCenterY: 4.1, aoRadius: 1.8 }
    ),
    palmTrunk: makeBarkMat(smooth, WIND_PALM, 0x9b8c7c, 0.94),
    palmFrond: attachTreeWindShader(
      new THREE.MeshStandardMaterial({
        color: 0xd4e6b4,
        map: palm.map,
        normalMap: palm.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: palm.roughnessMap,
        roughness: 0.87,
        metalness: 0.0,
        envMapIntensity: 0.11,
        alphaTest: 0.22,
        side: THREE.DoubleSide,
      }),
      { ...WIND_PALM, flutterAmp: 0.18, canopyAO: true, aoCenterY: 11.2, aoRadius: 3.8 }
    ),
  };
  return _treeMats;
}

let _banyanProto: THREE.Group | null = null;

export function createCartoonBanyanTree(scale: number = 1.0): THREE.Group {
  if (!_banyanProto) {
    const proto = new THREE.Group();
    proto.name = 'CartoonBanyanTree';
    const mats = getSharedTreeMaterials();

    const barkGeos: THREE.BufferGeometry[] = [];
    // 1. Deeply grounded root buttresses (y = -0.28 -> trunk spine)
    addGroundedRootButtresses(barkGeos, 6, 0.92, 1.65, 1.35, 0.32);

    // 2. Continuous curved gnarled trunk (no disconnected segments!)
    const trunkCurve = addCurvedTaperedTube(
      barkGeos,
      [
        new THREE.Vector3(0, -0.25, 0),
        new THREE.Vector3(0.08, 1.45, -0.06),
        new THREE.Vector3(-0.04, 3.05, 0.08),
        new THREE.Vector3(0.04, 4.35, 0.0),
      ],
      0.98,
      0.52,
      14,
      10
    );

    // 3. Primary limbs anchored explicitly inside the trunk spine + mid-tier bridging limbs + secondary twigs
    const forkPt = trunkCurve.getPointAt(0.84);
    const crownPt = trunkCurve.getPointAt(1.0);
    const primaryTips: THREE.Vector3[] = [];
    const midTips: THREE.Vector3[] = [];
    const limbSpecs: Array<{
      start: THREE.Vector3;
      mid: THREE.Vector3;
      end: THREE.Vector3;
      r0: number;
      r1: number;
      hasAerial?: boolean;
      isTop?: boolean;
    }> = [
      // Wide lower primary Bargad boughs forming the iconic spreading skirt
      { start: forkPt, mid: new THREE.Vector3(1.25, 4.35, 0.78), end: new THREE.Vector3(2.45, 4.88, 1.52), r0: 0.36, r1: 0.14, hasAerial: true },
      { start: forkPt, mid: new THREE.Vector3(-1.3, 4.32, -0.72), end: new THREE.Vector3(-2.6, 4.82, -1.32), r0: 0.37, r1: 0.14, hasAerial: true },
      { start: forkPt, mid: new THREE.Vector3(-1.02, 4.45, 1.08), end: new THREE.Vector3(-2.15, 5.02, 2.1), r0: 0.32, r1: 0.12, hasAerial: true },
      { start: forkPt, mid: new THREE.Vector3(1.1, 4.4, -1.0), end: new THREE.Vector3(2.22, 4.95, -2.02), r0: 0.32, r1: 0.12, hasAerial: true },
      // Mid-tier diagonal bridging limbs connecting outer skirt seamlessly into center dome
      { start: crownPt, mid: new THREE.Vector3(0.95, 4.85, 0.05), end: new THREE.Vector3(1.75, 5.42, 0.15), r0: 0.28, r1: 0.11, isTop: true },
      { start: crownPt, mid: new THREE.Vector3(-0.92, 4.9, -0.18), end: new THREE.Vector3(-1.68, 5.48, -0.35), r0: 0.27, r1: 0.11, isTop: true },
      { start: crownPt, mid: new THREE.Vector3(-0.12, 4.92, 0.92), end: new THREE.Vector3(-0.22, 5.5, 1.68), r0: 0.26, r1: 0.1, isTop: true },
      { start: crownPt, mid: new THREE.Vector3(0.18, 4.88, -0.9), end: new THREE.Vector3(0.32, 5.44, -1.62), r0: 0.26, r1: 0.1, isTop: true },
      // Low central hub limbs keeping dome grounded directly on top of trunk (NO detached cap!)
      { start: crownPt, mid: new THREE.Vector3(0.28, 5.0, 0.18), end: new THREE.Vector3(0.45, 5.72, 0.28), r0: 0.26, r1: 0.1, isTop: true },
      { start: crownPt, mid: new THREE.Vector3(-0.32, 5.02, -0.22), end: new THREE.Vector3(-0.52, 5.68, -0.36), r0: 0.25, r1: 0.1, isTop: true },
    ];

    limbSpecs.forEach((b, idx) => {
      const bCurve = addCurvedTaperedTube(barkGeos, [b.start, b.mid, b.end], b.r0, b.r1, 8, 7);
      if (b.isTop) midTips.push(b.end);
      else primaryTips.push(b.end);

      // Hanging aerial prop root curtain dropping EXACTLY from the underside of outer & mid limbs deep into soil!
      if (b.hasAerial) {
        for (const tRoot of [0.46, 0.72, 0.9]) {
          const dropTop = bCurve.getPointAt(tRoot);
          const swayX = (tRoot - 0.7) * 0.18;
          const dropBot = new THREE.Vector3(dropTop.x * 1.03 + swayX, -0.26, dropTop.z * 1.03);
          const rThick = tRoot === 0.72 ? 0.068 : 0.045;
          addAnchoredTaperedLimb(barkGeos, dropTop, dropBot, rThick, rThick * 0.74, 5, 0.45);
        }
      }

      // Secondary twigs branching straight from each primary limb to support outer leaf boughs
      const twigCount = b.isTop ? 1 : 2;
      for (let t = 0; t < twigCount; t++) {
        const side = t === 0 ? -1 : 1;
        const subStart = bCurve.getPointAt(b.isTop ? 0.62 : 0.56 + (side > 0 ? 0.16 : 0));
        const ang = Math.atan2(b.end.z, b.end.x) + (b.isTop ? 0 : side * 0.56) + idx * 0.04;
        const spread = b.isTop ? 0.85 : 1.25;
        const subEnd = new THREE.Vector3(
          subStart.x + Math.cos(ang) * spread,
          subStart.y + (b.isTop ? 0.36 : 0.42 + (side > 0 ? 0.14 : 0)),
          subStart.z + Math.sin(ang) * spread
        );
        addAnchoredTaperedLimb(barkGeos, subStart, subEnd, b.r1 * 0.95, 0.055, 6, 0.4);
        if (b.isTop) midTips.push(subEnd);
        else primaryTips.push(subEnd);
      }
    });

    const barkMesh = new THREE.Mesh(mergeGeometries(barkGeos, false), mats.bark);
    barkMesh.castShadow = true;
    barkMesh.receiveShadow = true;
    proto.add(barkMesh);

    // 4. Unified continuous dome canopy — overlapping skirt, mid-tier bridge, and inner core (ZERO detached tip!)
    const deepGeos: THREE.BufferGeometry[] = [];
    const outerGeos: THREE.BufferGeometry[] = [];
    // Inner fork fill so no hollow gap shows above the trunk
    addLeafCanopyVolume(deepGeos, new THREE.Vector3(0, 4.95, 0), 1.55, 0.85, 2.25, 2.0, 4, 0.9);
    primaryTips.forEach((tip, i) => {
      addLeafCanopyVolume(deepGeos, tip, 1.0, 0.72, 2.15, 1.9, 3, i * 1.4 + 0.4);
      addLeafCanopyVolume(outerGeos, tip.clone().add(new THREE.Vector3(0, 0.22, 0)), 1.38, 0.82, 2.4, 2.1, 3, i * 2.1 + 1.2);
    });
    midTips.forEach((tip, i) => {
      addLeafCanopyVolume(deepGeos, tip, 1.05, 0.65, 2.1, 1.88, 3, i * 1.7 + 3.1);
      addLeafCanopyVolume(outerGeos, tip.clone().add(new THREE.Vector3(0, 0.2, 0)), 1.32, 0.72, 2.25, 1.98, 3, i * 1.9 + 4.3);
    });
    // Integrated dome apex blended directly into the mid-tier canopy
    addLeafCanopyVolume(deepGeos, new THREE.Vector3(0, 5.6, 0), 1.3, 0.65, 2.2, 1.95, 4, 5.2);
    addLeafCanopyVolume(outerGeos, new THREE.Vector3(0, 5.92, 0), 1.42, 0.68, 2.3, 2.02, 4, 7.8);

    const deepMesh = new THREE.Mesh(mergeGeometries(deepGeos, false), mats.foliageBanyanDeep);
    deepMesh.castShadow = true;
    deepMesh.receiveShadow = true;
    proto.add(deepMesh);

    const outerMesh = new THREE.Mesh(mergeGeometries(outerGeos, false), mats.foliageBanyanCard);
    outerMesh.castShadow = true;
    outerMesh.receiveShadow = true;
    proto.add(outerMesh);

    _banyanProto = proto;
  }

  const tree = _banyanProto.clone(true);
  tree.scale.setScalar(scale);
  return tree;
}

// -------------------------------------------------------------
// 9. Authentic Gawn Mandir & Sahar Mandir
// -------------------------------------------------------------
export function createCartoonTemple(
  variant: MandirVariant = 'gawn',
  isLit: boolean = false,
  showSign: boolean = true
): THREE.Group {
  return buildRealisticMandir(variant, isLit, showSign);
}

// -------------------------------------------------------------
// 10. Cartoon Village Stone Well / Kuaan
// -------------------------------------------------------------
export function createCartoonWell(): THREE.Group {
  const well = new THREE.Group();
  well.name = 'CartoonWell';

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x7c746c, roughness: 0.88, metalness: 0.02 });
  const rimCapMat = new THREE.MeshStandardMaterial({ color: 0x9c9286, roughness: 0.82, metalness: 0.02 });
  const deepShaftMat = new THREE.MeshStandardMaterial({ color: 0x162426, roughness: 0.92, metalness: 0.05 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc29b61, roughness: 0.95 });

  // Ground stone plinth apron
  const apron = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.22, 0.14, 24), rimCapMat);
  apron.position.y = 0.07;
  apron.receiveShadow = true;
  well.add(apron);

  // Open hollow circular masonry stone well wall (LatheGeometry so water inside is 100% visible!)
  const wallProfile = [
    new THREE.Vector2(1.86, 0.12),
    new THREE.Vector2(1.74, 0.72),
    new THREE.Vector2(1.78, 1.08),
    new THREE.Vector2(1.78, 1.24),
    new THREE.Vector2(1.30, 1.24),
    new THREE.Vector2(1.28, 1.06),
    new THREE.Vector2(1.28, 0.18),
  ];
  const wallGeo = new THREE.LatheGeometry(wallProfile, 24);
  const wall = new THREE.Mesh(wallGeo, stoneMat);
  wall.castShadow = true;
  wall.receiveShadow = true;
  well.add(wall);

  // Dark deep wet shaft bottom beneath the water
  const shaftFloor = new THREE.Mesh(new THREE.CircleGeometry(1.29, 20), deepShaftMat);
  shaftFloor.rotation.x = -Math.PI / 2;
  shaftFloor.position.y = 0.22;
  well.add(shaftFloor);

  // Brim-near shimmering well water surface (visible right below coping!)
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x0d7fa8,
    roughness: 0.1,
    metalness: 0.35,
    transparent: true,
    opacity: 0.92,
  });
  const waterGeo = new THREE.CircleGeometry(1.28, 28);
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.94;
  water.receiveShadow = true;
  water.userData.isWaterSurface = true;
  water.userData.waterStyle = 'well';
  well.add(water);

  // Upright Wooden Gallows
  const postGeo = new THREE.CylinderGeometry(0.08, 0.09, 2.2, 8);
  const postL = new THREE.Mesh(postGeo, woodMat);
  postL.position.set(-1.38, 1.72, 0);
  postL.castShadow = true;
  well.add(postL);

  const postR = new THREE.Mesh(postGeo, woodMat);
  postR.position.set(1.38, 1.72, 0);
  postR.castShadow = true;
  well.add(postR);

  // Top beam
  const beamGeo = new THREE.BoxGeometry(2.96, 0.16, 0.16);
  const beam = new THREE.Mesh(beamGeo, woodMat);
  beam.position.set(0, 2.74, 0);
  beam.castShadow = true;
  well.add(beam);

  // Pulley (Girni) + Hanging Rope down to bucket hovering right above shimmering water
  const pulleyGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.14, 14);
  const pulley = new THREE.Mesh(pulleyGeo, woodMat);
  pulley.rotation.z = Math.PI / 2;
  pulley.position.set(0, 2.52, 0);
  well.add(pulley);

  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.18, 6), ropeMat);
  rope.position.set(0, 1.92, 0);
  well.add(rope);

  // Metal Bucket (Balti) partially filled right above the rippling water surface
  const bucketMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.72, roughness: 0.34 });
  const bucketGeo = new THREE.CylinderGeometry(0.2, 0.15, 0.34, 12);
  const bucket = new THREE.Mesh(bucketGeo, bucketMat);
  bucket.position.set(0, 1.16, 0);
  bucket.castShadow = true;
  well.add(bucket);

  // Filled water inside bucket top
  const bucketWater = new THREE.Mesh(
    new THREE.CircleGeometry(0.18, 12),
    new THREE.MeshStandardMaterial({ color: 0x189cc7, roughness: 0.12, metalness: 0.25 })
  );
  bucketWater.rotation.x = -Math.PI / 2;
  bucketWater.position.set(0, 1.32, 0);
  bucketWater.userData.isWaterSurface = true;
  bucketWater.userData.waterStyle = 'well';
  well.add(bucketWater);

  // Small terracotta matka sitting on well apron
  const matka = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.84 })
  );
  matka.scale.set(1.0, 0.88, 1.0);
  matka.position.set(1.12, 0.34, 1.25);
  matka.castShadow = true;
  well.add(matka);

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
    roughness: 0.42,
    metalness: 0.72,
  });

  const baseGeo = new THREE.CylinderGeometry(1.52, 1.64, 0.2, 20);
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.88 });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.1;
  base.receiveShadow = true;
  hp.add(base);

  const bodyGeo = new THREE.CylinderGeometry(0.23, 0.27, 1.5, 12);
  const body = new THREE.Mesh(bodyGeo, ironMat);
  body.position.set(0, 0.85, 0.08);
  body.castShadow = true;
  hp.add(body);

  const spoutGeo = new THREE.CylinderGeometry(0.068, 0.088, 0.56, 8);
  const spout = new THREE.Mesh(spoutGeo, ironMat);
  spout.position.set(0, 0.96, -0.34);
  spout.rotation.x = Math.PI / 3;
  hp.add(spout);

  const handleGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.3, 8);
  const handle = new THREE.Mesh(handleGeo, ironMat);
  handle.position.set(0, 1.45, 0.72);
  handle.rotation.x = -0.5;
  hp.add(handle);

  // Open brick/cement water catchment basin (Haudi) beneath the spout
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.88 });
  const troughX = 0;
  const troughZ = -0.78;
  const tw = 0.96;
  const td = 0.84;
  const wallH = 0.34;
  const wallT = 0.11;
  const makeWall = (w: number, d: number, ox: number, oz: number, h: number = wallH) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    m.position.set(troughX + ox, 0.2 + h * 0.5, troughZ + oz);
    m.castShadow = true;
    m.receiveShadow = true;
    hp.add(m);
  };
  makeWall(tw, wallT, 0, td * 0.5 - wallT * 0.5);
  makeWall(tw * 0.34, wallT, -tw * 0.33, -td * 0.5 + wallT * 0.5);
  makeWall(tw * 0.34, wallT, tw * 0.33, -td * 0.5 + wallT * 0.5);
  makeWall(wallT, td, -tw * 0.5 + wallT * 0.5, 0);
  makeWall(wallT, td, tw * 0.5 - wallT * 0.5, 0);

  // Damp floor inside basin
  const basinFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(tw - wallT * 2, td - wallT * 2),
    new THREE.MeshStandardMaterial({ color: 0x1d3b42, roughness: 0.45 })
  );
  basinFloor.rotation.x = -Math.PI / 2;
  basinFloor.position.set(troughX, 0.215, troughZ);
  hp.add(basinFloor);

  // Animated water filling the handpump basin
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.1,
    metalness: 0.28,
    transparent: true,
    opacity: 0.9,
  });
  const basinWater = new THREE.Mesh(new THREE.PlaneGeometry(tw - wallT * 1.8, td - wallT * 1.8, 6, 6), waterMat);
  basinWater.rotation.x = -Math.PI / 2;
  basinWater.position.set(troughX, 0.43, troughZ);
  basinWater.userData.isWaterSurface = true;
  basinWater.userData.waterStyle = 'tubewell';
  hp.add(basinWater);

  // Flowing parabolic pouring stream from spout mouth down into the basin water
  const jetCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.84, -0.56),
    new THREE.Vector3(0, 0.72, -0.68),
    new THREE.Vector3(0, 0.42, -0.74),
  ]);
  const jetMesh = new THREE.Mesh(
    new THREE.TubeGeometry(jetCurve, 10, 0.042, 8, false),
    new THREE.MeshStandardMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.82, roughness: 0.12 })
  );
  jetMesh.userData.isWaterJet = true;
  hp.add(jetMesh);

  // Wet overflow drain channel flowing out the front notch
  const runoff = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.92, 2, 6), waterMat);
  runoff.rotation.x = -Math.PI / 2;
  runoff.position.set(0, 0.23, troughZ - td * 0.5 - 0.36);
  runoff.userData.isWaterSurface = true;
  runoff.userData.waterStyle = 'canal';
  hp.add(runoff);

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
const _birdSpeciesCycle: BirdSpecies[] = ['pigeon', 'crow', 'sparrow', 'parrot'];
let _flyingBirdCounter = 0;

export function createFlyingBird(): THREE.Group {
  const species = _birdSpeciesCycle[_flyingBirdCounter++ % _birdSpeciesCycle.length];
  const bird = buildRealisticBird(species, true);
  bird.scale.setScalar(species === 'parrot' ? 1.24 : species === 'crow' ? 1.18 : species === 'pigeon' ? 1.12 : 0.96);
  return bird;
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

  // Two Realistic Russet-Chestnut Indian Oxen Harnessed at Front (+Z)
  [-0.65, 0.65].forEach((bx) => {
    const ox = buildRealisticOx(0.84);
    ox.group.position.set(bx, 0, 1.32);
    g.add(ox.group);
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

  // Realistic Trotting Chestnut-Bay Horse (+Z) with white socks, black mane/tail & bridle
  const horse = buildRealisticHorse();
  horse.position.set(0, 0, 1.25);
  horse.scale.setScalar(0.94);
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
// 37. Real 3D Indian Crop Fields (Sarson, Makka, Ganna, Dhan, Gehu, Kela)
//     PUBG-level GPU-instanced alpha-cutout clusters + rolling wind waves
// -------------------------------------------------------------
export type CropFieldKind = RealisticCropKind;

export function createCropField(
  kind: CropFieldKind,
  w: number,
  d: number,
  isRainy: boolean = false,
  inlets?: CropFieldInletNotch[]
): THREE.Group {
  return buildRealisticCropField(kind, w, d, isRainy, inlets);
}

// -------------------------------------------------------------
// 38. 5 Distinct Desi Fruit Trees for Gaon Bagicha
//     (Kela, Aam, Litchi, Kathal, Jamun — varied sizes & shapes!)
// -------------------------------------------------------------
export type FruitTreeKind =
  | 'kela'
  | 'aam'
  | 'litchi'
  | 'kathal'
  | 'jamun'
  | 'amrood'
  | 'papita'
  | 'nariyal'
  | 'neem'
  | 'ashoka'
  | 'peepal';

const _fruitTreeProtoCache = new Map<string, THREE.Group>();
let _kelaTreeVariantCounter = 0;

function paintFruitVertexColors(geo: THREE.BufferGeometry, topHex: number, botHex: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = Math.max(0.001, maxY - minY);
  const cTop = new THREE.Color(topHex);
  const cBot = new THREE.Color(botHex);
  const cTmp = new THREE.Color();
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / span));
    cTmp.copy(cBot).lerp(cTop, t);
    col[i * 3] = cTmp.r;
    col[i * 3 + 1] = cTmp.g;
    col[i * 3 + 2] = cTmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

function buildCurvedOrchardBananaGeo(length: number, radius: number, topHex: number, midHex: number, tipHex: number): THREE.BufferGeometry {
  const segs = 6;
  const radSegs = 6;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const cA = new THREE.Color();
  const cTop = new THREE.Color(topHex);
  const cMid = new THREE.Color(midHex);
  const cTip = new THREE.Color(tipHex);

  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const profile = s === 0 ? 0.35 : s === segs ? 0.18 : Math.sin(Math.pow(t, 0.75) * Math.PI * 0.92) * 1.05 + 0.18;
    const r = radius * Math.max(0.15, profile);
    const cx = Math.sin(t * Math.PI * 0.68) * length * 0.28;
    const cy = -t * length;

    if (s === segs) cA.copy(cTip);
    else if (s === 0) cA.setHex(0x657c2a);
    else cA.copy(cTop).lerp(cMid, t);

    for (let a = 0; a < radSegs; a++) {
      const ang = (a / radSegs) * Math.PI * 2;
      const ridge = 1 + 0.08 * Math.cos(ang * 5);
      pos.push(cx + Math.cos(ang) * r * ridge, cy, Math.sin(ang) * r * ridge);
      col.push(cA.r, cA.g, cA.b);
    }
  }
  for (let s = 0; s < segs; s++) {
    for (let a = 0; a < radSegs; a++) {
      const nextA = (a + 1) % radSegs;
      const v0 = s * radSegs + a;
      const v1 = s * radSegs + nextA;
      const v2 = (s + 1) * radSegs + a;
      const v3 = (s + 1) * radSegs + nextA;
      idx.push(v0, v2, v1, v1, v2, v3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildCurvedBananaFrondGeo(len: number, wid: number, archH: number = 0.62, droop: number = 0.68): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(wid, len, 4, 10);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    // y spans [-len/2 .. +len/2]; shift so base is at 0 and tip is at +len
    const rawY = pos.getY(i) + len * 0.5;
    const t = rawY / len; // 0 at petiole base, 1 at frond tip
    const vFold = Math.abs(x / (wid * 0.5 || 1)) * 0.12 * Math.sin(t * Math.PI);
    const archY = Math.sin(t * Math.PI * 0.72) * archH - t * t * droop;
    const fwdZ = t * len;
    pos.setXYZ(i, x, archY + vFold, fwdZ);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createFruitTree(kind: FruitTreeKind, scale: number = 1.0): THREE.Group {
  const kelaVar = kind === 'kela' ? (_kelaTreeVariantCounter++) % 3 : 0;
  const cacheKey = kind === 'kela' ? `kela_${kelaVar}` : kind;
  let proto = _fruitTreeProtoCache.get(cacheKey);
  if (!proto) {
    proto = new THREE.Group();
    proto.name = `FruitTree_${kind}`;
    const mats = getSharedTreeMaterials();

    const makeFruitMat = (hex: number, wind: typeof WIND_STD, roughness: number = 0.72, useVertexColors: boolean = false) =>
      attachTreeWindShader(
        new THREE.MeshStandardMaterial({
          color: useVertexColors ? 0xffffff : hex,
          vertexColors: useVertexColors,
          roughness,
          metalness: 0.0,
          envMapIntensity: 0.22,
        }),
        { ...wind, flutterAmp: 0.02 }
      );

    const makeStemFruitPair = (
      stemGeos: THREE.BufferGeometry[],
      fruitGeos: THREE.BufferGeometry[],
      branchPt: THREE.Vector3,
      dropLen: number,
      geo: THREE.BufferGeometry,
      sx: number = 1,
      sy: number = 1,
      sz: number = 1
    ) => {
      const fruitPt = new THREE.Vector3(branchPt.x, branchPt.y - dropLen, branchPt.z);
      addAnchoredTaperedLimb(stemGeos, branchPt, fruitPt, 0.028, 0.02, 5, 0.3);
      addTransformedGeo(fruitGeos, geo, fruitPt.x, fruitPt.y, fruitPt.z, 0, branchPt.x * 2, 0, sx, sy, sz);
    };

    if (kind === 'kela') {
      // Banana Plant: Continuous tapered fibrous pseudostem + 9 3D-petioled paddle banana fronds + curved peduncle stalk holding varied banana hands & bud
      const stemGeos: THREE.BufferGeometry[] = [];
      addGroundedRootButtresses(stemGeos, 4, 0.34, 0.65, 0.55, 0.4);
      const trunkCurve = addCurvedTaperedTube(
        stemGeos,
        [
          new THREE.Vector3(0, -0.25, 0),
          new THREE.Vector3(0.03, 1.35, -0.02),
          new THREE.Vector3(0, 2.95, 0),
        ],
        0.38,
        0.19,
        10,
        9
      );
      const crown = trunkCurve.getPointAt(1.0);

      // Arched curved peduncle stalk physically connecting the banana bunch & mocha bud straight into the stem apex!
      const stalkCurve = addCurvedTaperedTube(
        stemGeos,
        [
          crown.clone().add(new THREE.Vector3(0, -0.1, 0)),
          crown.clone().add(new THREE.Vector3(0.32, -0.05, 0.24)),
          crown.clone().add(new THREE.Vector3(0.46, -0.45, 0.35)),
          crown.clone().add(new THREE.Vector3(0.46, -0.95, 0.35)),
        ],
        0.072,
        0.045,
        8,
        6
      );

      // 9 arched ribbed paddle banana leaves in 2 natural tiers (5 outward sweeping + 4 upright crown leaves) anchored by curved 3D petiole ribs!
      const leafGeos: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 9; i++) {
        const outer = i < 5;
        const ang = outer
          ? (i / 5) * Math.PI * 2 + 0.22
          : ((i - 5) / 4) * Math.PI * 2 + 0.58;
        const len = outer ? 2.65 + (i % 2) * 0.22 : 2.32 + (i % 2) * 0.16;
        const archH = outer ? 0.58 : 0.72;
        const droop = outer ? 0.74 : 0.32;
        const tilt = outer ? -0.16 : -0.58;
        const baseY = crown.y - 0.1 + (outer ? 0 : 0.16);
        const frond = buildCurvedBananaFrondGeo(len, outer ? 1.18 : 1.05, archH, droop);
        addTransformedGeo(leafGeos, frond, crown.x, baseY, crown.z, tilt, ang, 0);

        // Matching solid 3D tapered curved petiole spine rooted inside pseudostem crown up past blade shoulder!
        const ribPts: THREE.Vector3[] = [];
        const eRot = new THREE.Euler(tilt, ang, 0, 'YXZ');
        for (let s = 0; s <= 4; s++) {
          const t = (s / 4) * 0.58;
          const ay = Math.sin(t * Math.PI * 0.72) * archH - t * t * droop;
          const pt = new THREE.Vector3(0, ay, t * len).applyEuler(eRot).add(new THREE.Vector3(crown.x, baseY, crown.z));
          ribPts.push(pt);
        }
        addCurvedTaperedTube(stemGeos, ribPts, 0.044, 0.016, 6, 5);
      }

      const stemMesh = new THREE.Mesh(mergeGeometries(stemGeos, false), mats.bananaStem);
      stemMesh.castShadow = true;
      stemMesh.receiveShadow = true;
      proto.add(stemMesh);

      const frondsMesh = new THREE.Mesh(mergeGeometries(leafGeos, false), mats.bananaLeaf);
      frondsMesh.castShadow = true;
      frondsMesh.receiveShadow = true;
      proto.add(frondsMesh);

      // Hanging curved banana hands with varied finger sizes & ripeness (0=Yellow, 1=Green, 2=Mix)!
      const bananaMat = makeFruitMat(0xffffff, WIND_BANANA, 0.54, true);
      const bananaGeos: THREE.BufferGeometry[] = [];
      const tiers = kelaVar === 0 ? 4 : kelaVar === 1 ? 3 : 5;
      const bScale = kelaVar === 0 ? 1.12 : kelaVar === 1 ? 0.86 : 1.0;
      for (let tier = 0; tier < tiers; tier++) {
        const tFrac = 0.42 + (tier / Math.max(1, tiers - 1)) * 0.45;
        const tPt = stalkCurve.getPointAt(Math.min(0.95, tFrac));
        const handCount = tier < 2 ? 7 : 6;
        // Pick color per hand: ripe yellow, lush green, or yellow-green mix
        const ripTier = kelaVar === 2 ? (tier < 2 ? 0 : tier === 2 ? 2 : 1) : kelaVar;
        const topHex = ripTier === 0 ? 0xfacc15 : ripTier === 1 ? 0x5ea828 : 0xd9f99d;
        const midHex = ripTier === 0 ? 0xf59e0b : ripTier === 1 ? 0x84cc16 : 0x84cc16;
        for (let b = 0; b < handCount; b++) {
          const ang = (b / handCount) * Math.PI * 1.45 - Math.PI * 0.35 + tier * 0.55;
          const fSize = bScale * (0.85 + ((b + tier) % 4) * 0.1) * (1 - tier * 0.08);
          const fGeo = buildCurvedOrchardBananaGeo(0.28 * fSize, 0.044 * fSize, topHex, midHex, 0x3f2310);
          addTransformedGeo(
            bananaGeos,
            fGeo,
            tPt.x + Math.cos(ang) * 0.1,
            tPt.y - 0.02,
            tPt.z + Math.sin(ang) * 0.1,
            Math.sin(ang) * 0.24,
            -ang,
            -Math.cos(ang) * 0.26
          );
        }
      }
      const bunchMesh = new THREE.Mesh(mergeGeometries(bananaGeos, false), bananaMat);
      bunchMesh.castShadow = true;
      proto.add(bunchMesh);

      const budPt = stalkCurve.getPointAt(1.0);
      const budMat = makeFruitMat(0x7c2238, WIND_BANANA, 0.78);
      const mochaGeo = new THREE.ConeGeometry(0.11, 0.3, 8);
      mochaGeo.rotateX(Math.PI);
      mochaGeo.translate(budPt.x, budPt.y - 0.12, budPt.z);
      const mocha = new THREE.Mesh(mochaGeo, budMat);
      mocha.castShadow = true;
      proto.add(mocha);
    } else if (kind === 'aam') {
      // Mango Tree: Continuous curved buttressed trunk + hierarchical limbs + twigs + airy alpha-cutout canopy + stemmed mangoes
      const barkGeos: THREE.BufferGeometry[] = [];
      const fruitStemGeos: THREE.BufferGeometry[] = [];
      const mangoGeos: THREE.BufferGeometry[] = [];

      addGroundedRootButtresses(barkGeos, 5, 0.72, 1.38, 1.25, 0.28);
      const trunkCurve = addCurvedTaperedTube(
        barkGeos,
        [
          new THREE.Vector3(0, -0.25, 0),
          new THREE.Vector3(0.05, 1.25, -0.04),
          new THREE.Vector3(-0.04, 2.45, 0.05),
          new THREE.Vector3(0, 3.45, 0),
        ],
        0.78,
        0.44,
        12,
        10
      );

      const fork = trunkCurve.getPointAt(0.86);
      const apex = trunkCurve.getPointAt(1.0);
      const tips: THREE.Vector3[] = [];
      const branchSpecs = [
        { s: fork, m: new THREE.Vector3(0.95, 3.7, 0.58), e: new THREE.Vector3(1.95, 4.55, 1.2), r0: 0.31, r1: 0.12 },
        { s: fork, m: new THREE.Vector3(-0.98, 3.65, -0.52), e: new THREE.Vector3(-2.05, 4.45, -1.08), r0: 0.32, r1: 0.12 },
        { s: fork, m: new THREE.Vector3(0.28, 3.8, -0.95), e: new THREE.Vector3(0.62, 4.68, -2.02), r0: 0.28, r1: 0.11 },
        { s: fork, m: new THREE.Vector3(-0.36, 3.85, 0.94), e: new THREE.Vector3(-0.78, 4.72, 1.98), r0: 0.28, r1: 0.11 },
        { s: apex, m: new THREE.Vector3(0.18, 4.6, -0.15), e: new THREE.Vector3(0.28, 5.75, -0.2), r0: 0.24, r1: 0.09 },
      ];

      branchSpecs.forEach((b, i) => {
        const bCurve = addCurvedTaperedTube(barkGeos, [b.s, b.m, b.e], b.r0, b.r1, 8, 7);
        tips.push(b.e);

        for (const side of [-1, 1]) {
          const st = bCurve.getPointAt(0.6);
          const ang = Math.atan2(b.e.z, b.e.x) + side * 0.52;
          const se = new THREE.Vector3(st.x + Math.cos(ang) * 1.15, st.y + 0.5, st.z + Math.sin(ang) * 1.15);
          addAnchoredTaperedLimb(barkGeos, st, se, b.r1 * 0.95, 0.05, 6, 0.4);
          tips.push(se);
        }

        // Hang varied-size mangoes (ripe yellow, raw green, & half-ripe green-yellow mix!)
        if (i < 4) {
          const mPalA = i === 0 ? [0xfacc15, 0xf59e0b] : i === 1 ? [0x65a30d, 0x84cc16] : [0x84cc16, 0xfacc15];
          const mPalB = i === 2 ? [0xf59e0b, 0xef4444] : i === 3 ? [0xa3e635, 0x4d7c0f] : [0xfde047, 0xf59e0b];
          const szA = 0.78 + (i % 3) * 0.18;
          const szB = 0.92 + ((i + 1) % 3) * 0.16;
          makeStemFruitPair(fruitStemGeos, mangoGeos, bCurve.getPointAt(0.72), 0.34, paintFruitVertexColors(new THREE.SphereGeometry(0.19, 8, 8), mPalA[0], mPalA[1]), 0.84 * szA, 1.24 * szA, 0.84 * szA);
          makeStemFruitPair(fruitStemGeos, mangoGeos, bCurve.getPointAt(0.95), 0.38, paintFruitVertexColors(new THREE.SphereGeometry(0.17, 8, 8), mPalB[0], mPalB[1]), 0.84 * szB, 1.24 * szB, 0.84 * szB);
        }
      });

      const barkMesh = new THREE.Mesh(mergeGeometries([...barkGeos, ...fruitStemGeos], false), mats.bark);
      barkMesh.castShadow = true;
      barkMesh.receiveShadow = true;
      proto.add(barkMesh);

      const deepGeos: THREE.BufferGeometry[] = [];
      const outerGeos: THREE.BufferGeometry[] = [];
      tips.forEach((t, i) => {
        addLeafCanopyVolume(deepGeos, t, 0.78, 0.62, 1.85, 1.65, 3, i * 1.3 + 0.2);
        addLeafCanopyVolume(outerGeos, t.clone().add(new THREE.Vector3(0, 0.22, 0)), 1.12, 0.75, 2.05, 1.8, 3, i * 1.9 + 1.1);
      });
      addLeafCanopyVolume(outerGeos, new THREE.Vector3(0, 6.1, 0), 1.35, 0.75, 2.15, 1.9, 4, 4.4);

      const deepMesh = new THREE.Mesh(mergeGeometries(deepGeos, false), mats.foliageMangoDeep);
      deepMesh.castShadow = true;
      deepMesh.receiveShadow = true;
      proto.add(deepMesh);

      const outerMesh = new THREE.Mesh(mergeGeometries(outerGeos, false), mats.foliageMangoCard);
      outerMesh.castShadow = true;
      outerMesh.receiveShadow = true;
      proto.add(outerMesh);

      const mangoMesh = new THREE.Mesh(mergeGeometries(mangoGeos, false), makeFruitMat(0xd9921e, WIND_STD, 0.66, true));
      mangoMesh.castShadow = true;
      proto.add(mangoMesh);
    } else if (kind === 'litchi') {
      // Litchi Tree: Pale smooth mottled curved trunk + forked limbs + dense umbrella sprigs + ruby litchi clusters on stems
      const barkGeos: THREE.BufferGeometry[] = [];
      const fruitStemGeos: THREE.BufferGeometry[] = [];
      const litchiGeos: THREE.BufferGeometry[] = [];

      addGroundedRootButtresses(barkGeos, 4, 0.44, 0.9, 0.78, 0.5);
      const trunkCurve = addCurvedTaperedTube(
        barkGeos,
        [
          new THREE.Vector3(0, -0.24, 0),
          new THREE.Vector3(-0.04, 1.1, 0.03),
          new THREE.Vector3(0.03, 2.25, -0.02),
        ],
        0.48,
        0.28,
        10,
        9
      );
      const fork = trunkCurve.getPointAt(0.88);
      const tips: THREE.Vector3[] = [];
      [
        { m: new THREE.Vector3(0.62, 2.65, 0.42), e: new THREE.Vector3(1.25, 3.35, 0.85) },
        { m: new THREE.Vector3(-0.65, 2.6, -0.38), e: new THREE.Vector3(-1.32, 3.28, -0.78) },
        { m: new THREE.Vector3(-0.18, 2.7, 0.68), e: new THREE.Vector3(-0.35, 3.45, 1.38) },
        { m: new THREE.Vector3(0.24, 2.75, -0.62), e: new THREE.Vector3(0.45, 3.55, -1.25) },
        { m: new THREE.Vector3(0.05, 3.15, 0.05), e: new THREE.Vector3(0.08, 4.15, 0.08) },
      ].forEach((b, i) => {
        const bc = addCurvedTaperedTube(barkGeos, [fork, b.m, b.e], 0.2, 0.085, 7, 7);
        tips.push(b.e);
        if (i < 4) {
          const hp = bc.getPointAt(0.82);
          const stemEnd = new THREE.Vector3(hp.x, hp.y - 0.36, hp.z);
          addAnchoredTaperedLimb(fruitStemGeos, hp, stemEnd, 0.025, 0.018, 5, 0.3);
          for (let k = 0; k < 3; k++) {
            const a = (k / 3) * Math.PI * 2 + i;
            addTransformedGeo(
              litchiGeos,
              new THREE.SphereGeometry(0.115, 7, 6),
              stemEnd.x + Math.cos(a) * 0.1,
              stemEnd.y - (k % 2) * 0.08,
              stemEnd.z + Math.sin(a) * 0.1
            );
          }
        }
      });

      const barkMesh = new THREE.Mesh(mergeGeometries([...barkGeos, ...fruitStemGeos], false), mats.smoothBark);
      barkMesh.castShadow = true;
      barkMesh.receiveShadow = true;
      proto.add(barkMesh);

      const deepGeos: THREE.BufferGeometry[] = [];
      const outerGeos: THREE.BufferGeometry[] = [];
      tips.forEach((t, i) => {
        addLeafCanopyVolume(deepGeos, t, 0.62, 0.48, 1.48, 1.32, 3, i * 1.5);
        addLeafCanopyVolume(outerGeos, t.clone().add(new THREE.Vector3(0, 0.16, 0)), 0.88, 0.56, 1.62, 1.45, 3, i * 2.1 + 0.7);
      });

      const deepMesh = new THREE.Mesh(mergeGeometries(deepGeos, false), mats.foliageLitchiDeep);
      deepMesh.castShadow = true;
      deepMesh.receiveShadow = true;
      proto.add(deepMesh);

      const outerMesh = new THREE.Mesh(mergeGeometries(outerGeos, false), mats.foliageLitchiCard);
      outerMesh.castShadow = true;
      outerMesh.receiveShadow = true;
      proto.add(outerMesh);

      const litchiMesh = new THREE.Mesh(mergeGeometries(litchiGeos, false), makeFruitMat(0xb92c43, WIND_STD, 0.74));
      litchiMesh.castShadow = true;
      proto.add(litchiMesh);
    } else if (kind === 'kathal') {
      // Jackfruit Tree: Tall rugged buttressed curved trunk + heavy anchored limbs + trunk-stalked bumpy jackfruits
      const barkGeos: THREE.BufferGeometry[] = [];
      const fruitStemGeos: THREE.BufferGeometry[] = [];
      const kathalGeos: THREE.BufferGeometry[] = [];

      addGroundedRootButtresses(barkGeos, 5, 0.82, 1.52, 1.45, 0.45);
      const trunkCurve = addCurvedTaperedTube(
        barkGeos,
        [
          new THREE.Vector3(0, -0.25, 0),
          new THREE.Vector3(0.06, 1.85, 0.03),
          new THREE.Vector3(-0.04, 3.65, -0.04),
          new THREE.Vector3(0.02, 4.95, 0),
        ],
        0.86,
        0.48,
        14,
        10
      );

      // Attach jackfruits via short woody stalks embedded straight into the trunk wall
      [
        { t: 0.34, ang: 0.25 },
        { t: 0.48, ang: 2.35 },
        { t: 0.58, ang: -1.45 },
        { t: 0.68, ang: 0.95 },
      ].forEach(({ t, ang }) => {
        const tp = trunkCurve.getPointAt(t);
        const r = 0.86 * (1 - t) + 0.48 * t;
        const start = new THREE.Vector3(tp.x + Math.cos(ang) * r * 0.72, tp.y, tp.z + Math.sin(ang) * r * 0.72);
        const end = new THREE.Vector3(tp.x + Math.cos(ang) * (r + 0.32), tp.y - 0.14, tp.z + Math.sin(ang) * (r + 0.32));
        addAnchoredTaperedLimb(fruitStemGeos, start, end, 0.055, 0.04, 5, 0.3);
        addTransformedGeo(kathalGeos, new THREE.IcosahedronGeometry(0.32, 1), end.x, end.y - 0.26, end.z, 0, ang, 0, 0.82, 1.38, 0.82);
      });

      const fork = trunkCurve.getPointAt(0.88);
      const tips: THREE.Vector3[] = [];
      [
        { m: new THREE.Vector3(0.95, 5.15, 0.62), e: new THREE.Vector3(1.95, 6.05, 1.2) },
        { m: new THREE.Vector3(-0.95, 5.05, -0.56), e: new THREE.Vector3(-2.0, 5.95, -1.15) },
        { m: new THREE.Vector3(0.22, 5.3, -0.88), e: new THREE.Vector3(0.45, 6.2, -1.85) },
        { m: new THREE.Vector3(-0.26, 5.35, 0.82), e: new THREE.Vector3(-0.55, 6.3, 1.75) },
        { m: new THREE.Vector3(0.1, 6.1, 0.1), e: new THREE.Vector3(0.12, 7.65, 0.1) },
      ].forEach((b) => {
        const bc = addCurvedTaperedTube(barkGeos, [fork, b.m, b.e], 0.28, 0.11, 8, 7);
        tips.push(b.e);
        const st = bc.getPointAt(0.68);
        const ang = Math.atan2(b.e.z, b.e.x) + 0.55;
        const se = new THREE.Vector3(st.x + Math.cos(ang) * 1.15, st.y + 0.48, st.z + Math.sin(ang) * 1.15);
        addAnchoredTaperedLimb(barkGeos, st, se, 0.1, 0.05, 6, 0.35);
        tips.push(se);
      });

      const barkMesh = new THREE.Mesh(mergeGeometries([...barkGeos, ...fruitStemGeos], false), mats.barkTall);
      barkMesh.castShadow = true;
      barkMesh.receiveShadow = true;
      proto.add(barkMesh);

      const deepGeos: THREE.BufferGeometry[] = [];
      const outerGeos: THREE.BufferGeometry[] = [];
      tips.forEach((t, i) => {
        addLeafCanopyVolume(deepGeos, t, 0.72, 0.65, 1.82, 1.68, 3, i * 1.4);
        addLeafCanopyVolume(outerGeos, t.clone().add(new THREE.Vector3(0, 0.22, 0)), 1.05, 0.78, 2.02, 1.85, 3, i * 2.1 + 0.6);
      });

      const deepMesh = new THREE.Mesh(mergeGeometries(deepGeos, false), mats.foliageKathalDeep);
      deepMesh.castShadow = true;
      deepMesh.receiveShadow = true;
      proto.add(deepMesh);

      const outerMesh = new THREE.Mesh(mergeGeometries(outerGeos, false), mats.foliageKathalCard);
      outerMesh.castShadow = true;
      outerMesh.receiveShadow = true;
      proto.add(outerMesh);

      const kathalMesh = new THREE.Mesh(mergeGeometries(kathalGeos, false), makeFruitMat(0x6e8c34, WIND_TALL, 0.88));
      kathalMesh.castShadow = true;
      proto.add(kathalMesh);
    } else if (kind === 'jamun') {
      // Jamun Tree: Tall upright curved pale bark trunk + ascending limbs + columnar alpha-cutout canopy + dark matte purple berry clusters
      const barkGeos: THREE.BufferGeometry[] = [];
      const fruitStemGeos: THREE.BufferGeometry[] = [];
      const jamunGeos: THREE.BufferGeometry[] = [];

      addGroundedRootButtresses(barkGeos, 4, 0.56, 1.05, 1.1, 0.22);
      const trunkCurve = addCurvedTaperedTube(
        barkGeos,
        [
          new THREE.Vector3(0, -0.25, 0),
          new THREE.Vector3(0.05, 1.9, -0.04),
          new THREE.Vector3(-0.04, 3.85, 0.04),
          new THREE.Vector3(0, 5.45, 0),
        ],
        0.58,
        0.3,
        14,
        9
      );

      const fork = trunkCurve.getPointAt(0.84);
      const tips: THREE.Vector3[] = [];
      [
        { m: new THREE.Vector3(0.55, 5.65, 0.35), e: new THREE.Vector3(1.18, 6.75, 0.72) },
        { m: new THREE.Vector3(-0.58, 5.75, -0.32), e: new THREE.Vector3(-1.18, 6.9, -0.68) },
        { m: new THREE.Vector3(-0.22, 5.85, 0.58), e: new THREE.Vector3(-0.42, 7.1, 1.15) },
        { m: new THREE.Vector3(0.24, 5.95, -0.55), e: new THREE.Vector3(0.42, 7.25, -1.08) },
        { m: new THREE.Vector3(0.04, 6.8, 0.04), e: new THREE.Vector3(0.02, 8.65, 0) },
      ].forEach((b, i) => {
        const bc = addCurvedTaperedTube(barkGeos, [fork, b.m, b.e], 0.2, 0.08, 7, 7);
        tips.push(b.e);
        if (i < 4) {
          const hp = bc.getPointAt(0.75);
          const stemEnd = new THREE.Vector3(hp.x, hp.y - 0.32, hp.z);
          addAnchoredTaperedLimb(fruitStemGeos, hp, stemEnd, 0.024, 0.016, 5, 0.3);
          for (let k = 0; k < 3; k++) {
            addTransformedGeo(
              jamunGeos,
              new THREE.CapsuleGeometry(0.072, 0.08, 4, 6),
              stemEnd.x + (k - 1) * 0.09,
              stemEnd.y - (k % 2) * 0.08,
              stemEnd.z
            );
          }
        }
      });

      const barkMesh = new THREE.Mesh(mergeGeometries([...barkGeos, ...fruitStemGeos], false), mats.smoothBarkTall);
      barkMesh.castShadow = true;
      barkMesh.receiveShadow = true;
      proto.add(barkMesh);

      const deepGeos: THREE.BufferGeometry[] = [];
      const outerGeos: THREE.BufferGeometry[] = [];
      tips.forEach((t, i) => {
        addLeafCanopyVolume(deepGeos, t, 0.62, 0.78, 1.56, 1.56, 3, i * 1.6);
        addLeafCanopyVolume(outerGeos, t.clone().add(new THREE.Vector3(0, 0.24, 0)), 0.88, 0.92, 1.72, 1.72, 3, i * 2.3 + 0.8);
      });

      const deepMesh = new THREE.Mesh(mergeGeometries(deepGeos, false), mats.foliageJamunDeep);
      deepMesh.castShadow = true;
      deepMesh.receiveShadow = true;
      proto.add(deepMesh);

      const outerMesh = new THREE.Mesh(mergeGeometries(outerGeos, false), mats.foliageJamunCard);
      outerMesh.castShadow = true;
      outerMesh.receiveShadow = true;
      proto.add(outerMesh);

      // Matte organic purple berry finish (no metallic chrome!)
      const jamunMesh = new THREE.Mesh(mergeGeometries(jamunGeos, false), makeFruitMat(0x4a235a, WIND_TALL, 0.72));
      jamunMesh.castShadow = true;
      proto.add(jamunMesh);
    } else if (kind === 'amrood') {
      // Guava Tree: Smooth mottled short-curved trunk + wide spreading limbs + airy alpha-cutout sprigs + stemmed guavas
      const barkGeos: THREE.BufferGeometry[] = [];
      const fruitStemGeos: THREE.BufferGeometry[] = [];
      const guavaGeos: THREE.BufferGeometry[] = [];

      addGroundedRootButtresses(barkGeos, 4, 0.38, 0.78, 0.62, 0.35);
      const trunkCurve = addCurvedTaperedTube(
        barkGeos,
        [
          new THREE.Vector3(0, -0.24, 0),
          new THREE.Vector3(0.06, 0.85, -0.05),
          new THREE.Vector3(-0.02, 1.8, 0.02),
        ],
        0.42,
        0.24,
        9,
        8
      );
      const fork = trunkCurve.getPointAt(0.84);
      const tips: THREE.Vector3[] = [];
      [
        { m: new THREE.Vector3(0.65, 2.15, 0.45), e: new THREE.Vector3(1.38, 2.85, 0.92) },
        { m: new THREE.Vector3(-0.68, 2.1, -0.4), e: new THREE.Vector3(-1.42, 2.75, -0.85) },
        { m: new THREE.Vector3(0.18, 2.22, -0.7), e: new THREE.Vector3(0.35, 2.95, -1.42) },
        { m: new THREE.Vector3(-0.28, 2.2, 0.65), e: new THREE.Vector3(-0.55, 2.92, 1.38) },
        { m: new THREE.Vector3(0.04, 2.55, 0.02), e: new THREE.Vector3(0.04, 3.62, 0.02) },
      ].forEach((b, i) => {
        const bc = addCurvedTaperedTube(barkGeos, [fork, b.m, b.e], 0.17, 0.075, 7, 7);
        tips.push(b.e);
        if (i < 4) {
          const gSz = 0.8 + (i % 3) * 0.2;
          const gPal = i === 0 ? [0xfacc15, 0xd9f99d] : i === 1 ? [0x65a30d, 0x84cc16] : [0xa3e635, 0xfde047];
          makeStemFruitPair(fruitStemGeos, guavaGeos, bc.getPointAt(0.82), 0.28, paintFruitVertexColors(new THREE.SphereGeometry(0.145, 7, 7), gPal[0], gPal[1]), gSz, gSz * 1.05, gSz);
        }
      });

      const barkMesh = new THREE.Mesh(mergeGeometries([...barkGeos, ...fruitStemGeos], false), mats.smoothBark);
      barkMesh.castShadow = true;
      barkMesh.receiveShadow = true;
      proto.add(barkMesh);

      const deepGeos: THREE.BufferGeometry[] = [];
      const outerGeos: THREE.BufferGeometry[] = [];
      tips.forEach((t, i) => {
        addLeafCanopyVolume(deepGeos, t, 0.65, 0.48, 1.45, 1.32, 3, i * 1.35);
        addLeafCanopyVolume(outerGeos, t.clone().add(new THREE.Vector3(0, 0.16, 0)), 0.92, 0.56, 1.58, 1.45, 3, i * 2.0 + 0.5);
      });

      const deepMesh = new THREE.Mesh(mergeGeometries(deepGeos, false), mats.foliageAmroodDeep);
      deepMesh.castShadow = true;
      deepMesh.receiveShadow = true;
      proto.add(deepMesh);

      const outerMesh = new THREE.Mesh(mergeGeometries(outerGeos, false), mats.foliageAmroodCard);
      outerMesh.castShadow = true;
      outerMesh.receiveShadow = true;
      proto.add(outerMesh);

      const guavaMesh = new THREE.Mesh(mergeGeometries(guavaGeos, false), makeFruitMat(0x95b84b, WIND_STD, 0.72, true));
      guavaMesh.castShadow = true;
      proto.add(guavaMesh);
    } else if (kind === 'papita') {
      // Papaya Tree: Smooth tapered continuous stem (NO donut rings!) + real 7-lobed alpha-tested star leaves on petioles
      // All parts share WIND_PAPAYA so leaves & fruits NEVER detach in the wind!
      const barkGeos: THREE.BufferGeometry[] = [];
      const papayaGeos: THREE.BufferGeometry[] = [];

      addGroundedRootButtresses(barkGeos, 4, 0.3, 0.58, 0.52, 0.3);
      const trunkCurve = addCurvedTaperedTube(
        barkGeos,
        [
          new THREE.Vector3(0, -0.25, 0),
          new THREE.Vector3(0.06, 1.65, -0.04),
          new THREE.Vector3(-0.02, 3.25, 0.03),
          new THREE.Vector3(0, 4.18, 0),
        ],
        0.32,
        0.16,
        12,
        9
      );
      const crown = trunkCurve.getPointAt(1.0);

      // 10 slender curving petioles radiating strictly from crown hub holding multi-lobed star papaya leaves!
      const leafGeos: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + (i % 2) * 0.18;
        const petLen = 0.85 + (i % 2) * 0.25;
        const elev = i < 5 ? 0.22 : 0.48;
        const petStart = crown.clone().add(new THREE.Vector3(0, i < 5 ? -0.18 : -0.02, 0));
        const petEnd = new THREE.Vector3(
          petStart.x + Math.sin(ang) * petLen,
          petStart.y + elev,
          petStart.z + Math.cos(ang) * petLen
        );
        addAnchoredTaperedLimb(barkGeos, petStart, petEnd, 0.038, 0.02, 5, 0.3);
        const leafGeo = buildCurvedAlphaFrondGeo(1.05, 1.08, 0.16, 0.34);
        addTransformedGeo(leafGeos, leafGeo, petEnd.x, petEnd.y, petEnd.z, -0.18, ang, 0);
      }

      // Papayas anchored directly tight against the upper stem with varied sizes & ripeness colors!
      const fruitRing = trunkCurve.getPointAt(0.84);
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * Math.PI * 2;
        const start = fruitRing.clone().add(new THREE.Vector3(Math.cos(a) * 0.12, (p % 2) * 0.18, Math.sin(a) * 0.12));
        const end = fruitRing.clone().add(new THREE.Vector3(Math.cos(a) * 0.28, (p % 2) * 0.18 - 0.14, Math.sin(a) * 0.28));
        addAnchoredTaperedLimb(barkGeos, start, end, 0.03, 0.02, 5, 0.3);
        const pSz = 0.78 + (p % 3) * 0.2;
        const pPal = p % 3 === 0 ? [0xf59e0b, 0xfacc15] : p % 3 === 1 ? [0x65a30d, 0x84cc16] : [0x84cc16, 0xfacc15];
        addTransformedGeo(papayaGeos, paintFruitVertexColors(new THREE.SphereGeometry(0.165, 7, 7), pPal[0], pPal[1]), end.x, end.y - 0.12, end.z, 0, a, 0, 0.78 * pSz, 1.38 * pSz, 0.78 * pSz);
      }

      const stemMesh = new THREE.Mesh(mergeGeometries(barkGeos, false), mats.papayaStem);
      stemMesh.castShadow = true;
      stemMesh.receiveShadow = true;
      proto.add(stemMesh);

      const crownMesh = new THREE.Mesh(mergeGeometries(leafGeos, false), mats.papayaLeaf);
      crownMesh.castShadow = true;
      crownMesh.receiveShadow = true;
      proto.add(crownMesh);

      const papayaMesh = new THREE.Mesh(mergeGeometries(papayaGeos, false), makeFruitMat(0x88b038, WIND_PAPAYA, 0.74, true));
      papayaMesh.castShadow = true;
      proto.add(papayaMesh);
    } else if (kind === 'nariyal') {
      // Coconut Palm (Nariyal): Curved ring-textured trunk + fibrous crownshaft hub + 14 3D woody rachis-backed feathered fronds + 4 spadix stalks with varied attached coconuts!
      const trunkGeos: THREE.BufferGeometry[] = [];
      const cocoGeos: THREE.BufferGeometry[] = [];

      addGroundedRootButtresses(trunkGeos, 5, 0.44, 0.85, 0.65, 0.2);
      const trunkCurve = addCurvedTaperedTube(
        trunkGeos,
        [
          new THREE.Vector3(0, -0.25, 0),
          new THREE.Vector3(0.28, 3.2, 0.08),
          new THREE.Vector3(0.75, 7.1, 0.26),
          new THREE.Vector3(1.18, 11.15, 0.48),
        ],
        0.46,
        0.22,
        20,
        10
      );
      const top = trunkCurve.getPointAt(1.0);

      // Fibrous swollen palm crownshaft / petiole sheath hub firmly unifying all stalks & fronds into the trunk
      addTransformedGeo(trunkGeos, new THREE.CylinderGeometry(0.29, 0.23, 0.68, 10), top.x, top.y - 0.12, top.z);
      addTransformedGeo(trunkGeos, new THREE.SphereGeometry(0.28, 8, 6), top.x, top.y + 0.18, top.z, 0, 0, 0, 1.0, 0.72, 1.0);

      // 4 heavy curved woody spadix stalks firmly rooted inside crownshaft holding 12 varied-size, multi-ripeness coconuts with calyx caps!
      const cocoPalettes: [number, number][] = [
        [0x4c8a22, 0x76ba32], // Tender bright green dab
        [0xd97706, 0xfacc15], // Golden-yellow king coconut
        [0x65a30d, 0xeab308], // Green-gold mixed half-ripe
        [0x784421, 0x4a2810], // Mature brown dry coconut
      ];
      for (let b = 0; b < 4; b++) {
        const bAng = (b / 4) * Math.PI * 2 + 0.35;
        const cA = Math.cos(bAng);
        const sA = Math.sin(bAng);
        const spadixCurve = addCurvedTaperedTube(
          trunkGeos,
          [
            top.clone().add(new THREE.Vector3(cA * 0.08, -0.1, sA * 0.08)),
            top.clone().add(new THREE.Vector3(cA * 0.34, -0.22, sA * 0.34)),
            top.clone().add(new THREE.Vector3(cA * 0.44, -0.58, sA * 0.44)),
          ],
          0.052,
          0.028,
          6,
          6
        );

        // 3 coconuts per spadix stalk — physically joined by short woody pedicels + brown calyx caps!
        for (let k = 0; k < 3; k++) {
          const tFr = 0.52 + k * 0.22;
          const anchorPt = spadixCurve.getPointAt(tFr);
          const subAng = bAng + (k - 1) * 0.62;
          const r = 0.165 + ((b * 3 + k) % 4) * 0.028; // Varied radius: 0.165m .. 0.249m
          const pal = cocoPalettes[(b + k) % cocoPalettes.length];
          const fruitPt = anchorPt.clone().add(new THREE.Vector3(Math.cos(subAng) * 0.14, -0.12 - (k % 2) * 0.05, Math.sin(subAng) * 0.14));

          addAnchoredTaperedLimb(trunkGeos, anchorPt, fruitPt, 0.032, 0.022, 5, 0.25);

          // Woody brown 5-lobed calyx cap gripping the coconut directly at the stem end!
          const calyxGeo = paintFruitVertexColors(new THREE.CylinderGeometry(r * 0.34, r * 0.58, r * 0.3, 7), 0x4b2e14, 0x6f4621);
          addTransformedGeo(cocoGeos, calyxGeo, fruitPt.x, fruitPt.y - r * 0.12, fruitPt.z, 0, subAng, 0);

          // Smooth ovoid coconut fruit nested right under its calyx cap
          const bodyGeo = paintFruitVertexColors(new THREE.SphereGeometry(r, 8, 7), pal[0], pal[1]);
          addTransformedGeo(
            cocoGeos,
            bodyGeo,
            fruitPt.x,
            fruitPt.y - r * 0.92,
            fruitPt.z,
            0.08 * (k - 1),
            subAng,
            0.08,
            0.92,
            1.16,
            0.92
          );
        }
      }

      // 14 arching lush pinnate palm fronds in 3 tiers + solid 3D tapered curving woody rachis spines embedded into trunk crown!
      const frondGeos: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 14; i++) {
        const tier = i < 5 ? 0 : i < 10 ? 1 : 2;
        const tierCount = tier === 2 ? 4 : 5;
        const tierIdx = tier === 0 ? i : tier === 1 ? i - 5 : i - 10;
        const ang = (tierIdx / tierCount) * Math.PI * 2 + tier * 0.42;
        const len = tier === 0 ? 3.95 + (i % 2) * 0.25 : tier === 1 ? 3.72 + (i % 2) * 0.22 : 2.95;
        const wid = tier === 0 ? 1.82 : tier === 1 ? 1.72 : 1.38;
        const archH = tier === 0 ? 0.72 : tier === 1 ? 1.08 : 1.25;
        const droop = tier === 0 ? 1.72 : tier === 1 ? 1.08 : 0.44;
        const tilt = tier === 0 ? -0.04 : tier === 1 ? -0.34 : -0.78;
        const baseY = top.y - 0.04 + tier * 0.14;

        const frond = buildCurvedAlphaFrondGeo(len, wid, archH, droop);
        addTransformedGeo(frondGeos, frond, top.x, baseY, top.z, tilt, ang, 0);

        // Curved 3D woody rachis tube anchored inside the crown hub along the frond centerline (~70% length)
        const rachisPts: THREE.Vector3[] = [];
        const fRot = new THREE.Euler(tilt, ang, 0, 'YXZ');
        for (let s = 0; s <= 5; s++) {
          const t = (s / 5) * 0.72;
          const ay = Math.sin(t * Math.PI * 0.72) * archH - t * t * droop;
          const p = new THREE.Vector3(0, ay, t * len).applyEuler(fRot).add(new THREE.Vector3(top.x, baseY, top.z));
          rachisPts.push(p);
        }
        addCurvedTaperedTube(trunkGeos, rachisPts, 0.056, 0.015, 7, 5);
      }

      const trunkMesh = new THREE.Mesh(mergeGeometries(trunkGeos, false), mats.palmTrunk);
      trunkMesh.castShadow = true;
      trunkMesh.receiveShadow = true;
      proto.add(trunkMesh);

      const palmCrown = new THREE.Mesh(mergeGeometries(frondGeos, false), mats.palmFrond);
      palmCrown.castShadow = true;
      palmCrown.receiveShadow = true;
      proto.add(palmCrown);

      const cocoMesh = new THREE.Mesh(mergeGeometries(cocoGeos, false), makeFruitMat(0xffffff, WIND_PALM, 0.72, true));
      cocoMesh.castShadow = true;
      proto.add(cocoMesh);
    } else if (kind === 'neem') {
      // Neem Tree: Slender clean trunk + V-forked spreading limbs + airy feathery pinnate bright-olive crown
      const barkGeos: THREE.BufferGeometry[] = [];
      addGroundedRootButtresses(barkGeos, 5, 0.46, 0.92, 0.85, 0.24);
      const trunkCurve = addCurvedTaperedTube(
        barkGeos,
        [
          new THREE.Vector3(0, -0.26, 0),
          new THREE.Vector3(0.06, 1.45, -0.04),
          new THREE.Vector3(-0.04, 2.85, 0.05),
          new THREE.Vector3(0.0, 3.85, 0.0),
        ],
        0.48,
        0.28,
        12,
        8
      );
      const fork = trunkCurve.getPointAt(0.85);
      const top = trunkCurve.getPointAt(1.0);
      const tips: THREE.Vector3[] = [];
      const bSpecs = [
        { s: fork, m: new THREE.Vector3(0.85, 4.3, 0.55), e: new THREE.Vector3(1.85, 5.15, 1.15) },
        { s: fork, m: new THREE.Vector3(-0.92, 4.35, -0.48), e: new THREE.Vector3(-1.95, 5.2, -1.02) },
        { s: fork, m: new THREE.Vector3(-0.58, 4.45, 0.85), e: new THREE.Vector3(-1.25, 5.35, 1.85) },
        { s: fork, m: new THREE.Vector3(0.65, 4.4, -0.82), e: new THREE.Vector3(1.38, 5.25, -1.78) },
        { s: top, m: new THREE.Vector3(0.28, 5.05, 0.15), e: new THREE.Vector3(0.42, 6.25, 0.28) },
        { s: top, m: new THREE.Vector3(-0.3, 5.08, -0.22), e: new THREE.Vector3(-0.55, 6.18, -0.35) },
      ];
      bSpecs.forEach((b, i) => {
        const bc = addCurvedTaperedTube(barkGeos, [b.s, b.m, b.e], 0.2, 0.085, 7, 6);
        tips.push(b.e);
        const subS = bc.getPointAt(0.58);
        const ang = Math.atan2(b.e.z, b.e.x) + (i % 2 === 0 ? 0.55 : -0.55);
        const subE = new THREE.Vector3(subS.x + Math.cos(ang) * 1.15, subS.y + 0.52, subS.z + Math.sin(ang) * 1.15);
        addAnchoredTaperedLimb(barkGeos, subS, subE, 0.09, 0.042, 5, 0.35);
        tips.push(subE);
      });
      const barkMesh = new THREE.Mesh(mergeGeometries(barkGeos, false), mats.barkTall);
      barkMesh.castShadow = true;
      barkMesh.receiveShadow = true;
      proto.add(barkMesh);

      const deepGeos: THREE.BufferGeometry[] = [];
      const outerGeos: THREE.BufferGeometry[] = [];
      addLeafCanopyVolume(deepGeos, new THREE.Vector3(0, 5.25, 0), 1.35, 0.8, 2.05, 1.85, 4, 1.3);
      tips.forEach((tip, i) => {
        addLeafCanopyVolume(deepGeos, tip, 0.88, 0.62, 1.95, 1.78, 3, i * 1.35 + 0.3);
        addLeafCanopyVolume(outerGeos, tip.clone().add(new THREE.Vector3(0, 0.22, 0)), 1.25, 0.72, 2.2, 1.95, 3, i * 1.9 + 1.1);
      });
      addLeafCanopyVolume(outerGeos, new THREE.Vector3(0, 6.35, 0), 1.35, 0.72, 2.15, 1.9, 4, 6.1);

      const deepMesh = new THREE.Mesh(mergeGeometries(deepGeos, false), mats.foliageNeemDeep);
      deepMesh.castShadow = true;
      deepMesh.receiveShadow = true;
      const outerMesh = new THREE.Mesh(mergeGeometries(outerGeos, false), mats.foliageNeemCard);
      outerMesh.castShadow = true;
      outerMesh.receiveShadow = true;
      proto.add(deepMesh, outerMesh);
    } else if (kind === 'ashoka') {
      // Ashoka Tree: Tall slender column trunk wrapped in dense drooping lance-shaped botanical sprays (ZERO cone hats!)
      const barkGeos: THREE.BufferGeometry[] = [];
      addGroundedRootButtresses(barkGeos, 4, 0.3, 0.62, 0.6, 0.18);
      addCurvedTaperedTube(
        barkGeos,
        [
          new THREE.Vector3(0, -0.26, 0),
          new THREE.Vector3(0.02, 3.2, -0.02),
          new THREE.Vector3(-0.01, 6.5, 0.01),
          new THREE.Vector3(0, 9.6, 0),
        ],
        0.31,
        0.09,
        12,
        7
      );
      const trunkMesh = new THREE.Mesh(mergeGeometries(barkGeos, false), mats.barkAshoka);
      trunkMesh.castShadow = true;
      trunkMesh.receiveShadow = true;
      proto.add(trunkMesh);

      const deepGeos: THREE.BufferGeometry[] = [];
      const outerGeos: THREE.BufferGeometry[] = [];
      // Build 11 spiraling overlapping vertical tiers of drooping Ashoka leaf cards tapering cleanly to the apex
      const tiers = 11;
      for (let t = 0; t < tiers; t++) {
        const f = t / (tiers - 1); // 0 bottom .. 1 apex
        const y = 2.0 + f * 7.55;
        // Graceful slender ovoid spindle profile: widest around lower-middle, tapering softly to crown tip
        const radProfile = Math.sin(Math.pow(1 - f, 0.85) * Math.PI * 0.56) * 1.18 + (1 - f) * 0.24;
        const count = f > 0.82 ? 4 : f > 0.55 ? 6 : 7;
        const cardW = 1.18 + (1 - f) * 0.62;
        const cardH = 1.78 + (1 - f) * 0.72;
        for (let k = 0; k < count; k++) {
          const ang = (k / count) * Math.PI * 2 + t * 0.72;
          const r = radProfile * (k % 2 === 0 ? 0.58 : 0.82);
          const card = new THREE.PlaneGeometry(cardW, cardH, 1, 2);
          // Slight natural outward bell flare so drooping leaves drape smoothly around trunk
          const pos = card.getAttribute('position');
          for (let vi = 0; vi < pos.count; vi++) {
            const vy = pos.getY(vi);
            if (vy < -0.1) pos.setZ(vi, 0.26 * (1 - f * 0.45));
          }
          card.computeVertexNormals();
          const target = k % 3 === 0 ? deepGeos : outerGeos;
          addTransformedGeo(
            target,
            card,
            Math.cos(ang) * r,
            y,
            Math.sin(ang) * r,
            0.18 + (1 - f) * 0.14,
            -ang + Math.PI * 0.5,
            (k % 2 === 0 ? 0.08 : -0.08)
          );
        }
      }
      // Crown apex crossed drooping tuft so tip looks leafy from every angle including top-down
      for (let c = 0; c < 3; c++) {
        const apexCard = new THREE.PlaneGeometry(1.15, 1.55, 1, 1);
        addTransformedGeo(outerGeos, apexCard, 0, 9.85, 0, 0.08, (c * Math.PI) / 3, 0);
      }

      const deepMesh = new THREE.Mesh(mergeGeometries(deepGeos, false), mats.foliageAshokaDeep);
      deepMesh.castShadow = true;
      deepMesh.receiveShadow = true;
      const outerMesh = new THREE.Mesh(mergeGeometries(outerGeos, false), mats.foliageAshokaCard);
      outerMesh.castShadow = true;
      outerMesh.receiveShadow = true;
      proto.add(deepMesh, outerMesh);
    } else if (kind === 'peepal') {
      // Peepal Tree: Broad muscular buttressed trunk + spreading curved dome of iconic heart-shaped leaves!
      const barkGeos: THREE.BufferGeometry[] = [];
      addGroundedRootButtresses(barkGeos, 6, 0.78, 1.48, 1.32, 0.3);
      const trunkCurve = addCurvedTaperedTube(
        barkGeos,
        [
          new THREE.Vector3(0, -0.26, 0),
          new THREE.Vector3(0.05, 1.4, -0.05),
          new THREE.Vector3(-0.04, 2.75, 0.04),
          new THREE.Vector3(0.0, 3.65, 0.0),
        ],
        0.82,
        0.44,
        12,
        10
      );
      const fork = trunkCurve.getPointAt(0.84);
      const crown = trunkCurve.getPointAt(1.0);
      const tips: THREE.Vector3[] = [];
      const limbDefs = [
        { s: fork, m: new THREE.Vector3(1.12, 4.15, 0.65), e: new THREE.Vector3(2.25, 4.88, 1.38), r0: 0.3 },
        { s: fork, m: new THREE.Vector3(-1.18, 4.12, -0.58), e: new THREE.Vector3(-2.35, 4.85, -1.2), r0: 0.3 },
        { s: fork, m: new THREE.Vector3(-0.78, 4.25, 1.05), e: new THREE.Vector3(-1.68, 5.05, 2.1), r0: 0.27 },
        { s: fork, m: new THREE.Vector3(0.85, 4.22, -1.02), e: new THREE.Vector3(1.75, 4.98, -2.02), r0: 0.27 },
        { s: crown, m: new THREE.Vector3(0.85, 4.85, 0.0), e: new THREE.Vector3(1.55, 5.65, 0.12), r0: 0.24 },
        { s: crown, m: new THREE.Vector3(-0.82, 4.9, -0.15), e: new THREE.Vector3(-1.5, 5.7, -0.25), r0: 0.24 },
        { s: crown, m: new THREE.Vector3(0.08, 5.0, 0.68), e: new THREE.Vector3(0.18, 5.92, 1.18), r0: 0.22 },
        { s: crown, m: new THREE.Vector3(-0.12, 4.98, -0.68), e: new THREE.Vector3(-0.22, 5.88, -1.16), r0: 0.22 },
      ];
      limbDefs.forEach((b, i) => {
        const bc = addCurvedTaperedTube(barkGeos, [b.s, b.m, b.e], b.r0, 0.1, 7, 6);
        tips.push(b.e);
        if (i < 4) {
          const subS = bc.getPointAt(0.58);
          const ang = Math.atan2(b.e.z, b.e.x) + (i % 2 === 0 ? 0.52 : -0.52);
          const subE = new THREE.Vector3(subS.x + Math.cos(ang) * 1.15, subS.y + 0.48, subS.z + Math.sin(ang) * 1.15);
          addAnchoredTaperedLimb(barkGeos, subS, subE, 0.12, 0.052, 5, 0.35);
          tips.push(subE);
        }
      });
      const barkMesh = new THREE.Mesh(mergeGeometries(barkGeos, false), mats.bark);
      barkMesh.castShadow = true;
      barkMesh.receiveShadow = true;
      proto.add(barkMesh);

      const deepGeos: THREE.BufferGeometry[] = [];
      const outerGeos: THREE.BufferGeometry[] = [];
      addLeafCanopyVolume(deepGeos, new THREE.Vector3(0, 5.15, 0), 1.55, 0.82, 2.25, 2.0, 4, 2.1);
      tips.forEach((tip, i) => {
        addLeafCanopyVolume(deepGeos, tip, 1.0, 0.68, 2.1, 1.9, 3, i * 1.5 + 0.2);
        addLeafCanopyVolume(outerGeos, tip.clone().add(new THREE.Vector3(0, 0.22, 0)), 1.38, 0.78, 2.38, 2.12, 3, i * 1.8 + 1.0);
      });
      addLeafCanopyVolume(outerGeos, new THREE.Vector3(0, 6.22, 0), 1.55, 0.72, 2.3, 2.05, 4, 5.6);

      const deepMesh = new THREE.Mesh(mergeGeometries(deepGeos, false), mats.foliagePeepalDeep);
      deepMesh.castShadow = true;
      deepMesh.receiveShadow = true;
      const outerMesh = new THREE.Mesh(mergeGeometries(outerGeos, false), mats.foliagePeepalCard);
      outerMesh.castShadow = true;
      outerMesh.receiveShadow = true;
      proto.add(deepMesh, outerMesh);
    }

    _fruitTreeProtoCache.set(cacheKey, proto);
  }

  const tree = proto.clone(true);
  tree.scale.setScalar(scale);
  return tree;
}

function makeBagichaChappalBoardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Rich teakwood plank background
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, '#7c4722');
  bg.addColorStop(0.5, '#693a1a');
  bg.addColorStop(1, '#582e13');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  // Horizontal plank seams & subtle wood grain
  ctx.strokeStyle = 'rgba(34, 15, 5, 0.55)';
  ctx.lineWidth = 4;
  [64, 128, 192].forEach((py) => {
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(512, py);
    ctx.stroke();
  });
  ctx.strokeStyle = 'rgba(180, 120, 68, 0.16)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 24; i++) {
    const gy = (i * 11 + 5) % 256;
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.bezierCurveTo(170, gy + ((i % 3) - 1) * 6, 340, gy - ((i % 2) * 5), 512, gy);
    ctx.stroke();
  }

  // Outer carved bevel border
  ctx.strokeStyle = '#3f1d0b';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 246);
  ctx.strokeStyle = 'rgba(245, 190, 120, 0.25)';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, 484, 228);

  // Text shadow & bold "Chappal" (gold) + "Chaos 3D" (crisp white)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(20, 8, 2, 0.85)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 4;

  ctx.font = '900 72px sans-serif';
  ctx.fillStyle = '#facc15';
  ctx.fillText('Chappal', 256, 72);

  ctx.font = '900 62px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Chaos 3D', 256, 142);

  // Blue Hawai Chappal silhouette icon at bottom
  ctx.save();
  ctx.translate(256, 206);
  ctx.rotate(-0.22);
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.ellipse(0, 2, 46, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#60a5fa';
  ctx.beginPath();
  ctx.ellipse(0, 0, 44, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  // Chappal V-strap
  ctx.strokeStyle = '#1e3a8a';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-20, -10);
  ctx.lineTo(14, 0);
  ctx.lineTo(-18, 11);
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = _maxAnisotropy;
  return tex;
}

export function createBagichaEntranceSign(): THREE.Group {
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
  [-1.7, 1.7].forEach((px) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.5, 8), postMat);
    p.position.set(px, 1.25, 0);
    p.castShadow = true;
    g.add(p);
  });
  const tex = makeBagichaChappalBoardTexture();
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(4.1, 2.0, 0.18),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62 })
  );
  board.position.set(0, 1.55, 0);
  board.castShadow = true;
  g.add(board);
  return g;
}

function createGardenBench(): THREE.Group {
  const bench = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.68 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 });

  // Cast-iron side frames & legs
  [-1.05, 1.05].forEach((lx) => {
    const legF = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.08), ironMat);
    legF.position.set(lx, 0.23, 0.26);
    const legB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.92, 0.08), ironMat);
    legB.position.set(lx, 0.46, -0.26);
    legB.rotation.x = -0.14;
    const seatBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.62), ironMat);
    seatBar.position.set(lx, 0.44, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.56), ironMat);
    arm.position.set(lx, 0.66, 0.02);
    const armPost = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.06), ironMat);
    armPost.position.set(lx, 0.55, 0.24);
    bench.add(legF, legB, seatBar, arm, armPost);
  });

  // Curved wooden seat slats
  [-0.18, 0, 0.18].forEach((sz) => {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.055, 0.14), woodMat);
    slat.position.set(0, 0.48, sz);
    slat.castShadow = true;
    bench.add(slat);
  });
  // Wooden backrest slats
  [0.64, 0.8, 0.95].forEach((by, bi) => {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.11, 0.05), woodMat);
    slat.position.set(0, by, -0.26 - bi * 0.025);
    slat.rotation.x = -0.15;
    slat.castShadow = true;
    bench.add(slat);
  });
  return bench;
}

/**
 * Full Gaon Bagicha Garden Sanctuary matching the custom Chappal Chaos 3D Orchard layout:
 * - Lush PBR lawn & winding sandy dirt path from East Bamboo Gate (+X) to Central Gazebo (-X)
 * - Tied bamboo entrance fence + "Chappal Chaos 3D" blue-chappal wood signboard on left gate wing
 * - Low weathered brick compound walls enclosing North, South & West sides
 * - Hexagonal terracotta clay-tile wooden Gazebo (Chhatri) with inner bench
 * - Ashlar stone-masonry Wishing Well (Kua) with timber pulley frame & hanging bucket
 * - 3 teak & cast-iron garden benches, mossy boulders, and 260+ colorful blooming flowerbeds
 */
export function createGaonBagichaGarden(w: number, d: number, isRainy: boolean): THREE.Group {
  const g = new THREE.Group();
  g.name = 'GaonBagichaGarden';

  const grass = isRainy ? getRainyWetGrassPBR() : getGrassPBR();
  const dirt = getDirtPBR();
  const paver = getPaverPBR();
  const plaster = getPlasterPBR();
  const smooth = getSmoothBarkPBR();

  // 1. Lush Garden Lawn Pad
  const lawnMat = new THREE.MeshStandardMaterial({
    color: isRainy ? 0x3b6e2f : 0x569638,
    map: grass.map,
    normalMap: grass.normalMap,
    roughnessMap: grass.roughnessMap,
    roughness: isRainy ? 0.65 : 0.88,
  });
  const lawn = new THREE.Mesh(new THREE.BoxGeometry(w, isRainy ? 0.14 : 0.07, d), lawnMat);
  lawn.position.set(0, isRainy ? 0.07 : 0.035, 0);
  lawn.receiveShadow = true;
  g.add(lawn);
  const groundY = isRainy ? 0.15 : 0.08;

  // 2. Winding Sunlit Sandy Dirt Footpath (Gate -> Central Gazebo + Spur to Wishing Well)
  const pathMat = new THREE.MeshStandardMaterial({
    color: isRainy ? 0x8a6b48 : 0xd6a56b,
    map: dirt.map,
    normalMap: dirt.normalMap,
    roughnessMap: dirt.roughnessMap,
    roughness: isRainy ? 0.62 : 0.9,
  });
  const mainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(w * 0.5 + 3.5, groundY, 0),
    new THREE.Vector3(w * 0.34, groundY, 0.8),
    new THREE.Vector3(w * 0.14, groundY, -0.6),
    new THREE.Vector3(-2.5, groundY, 0.5),
    new THREE.Vector3(-10.0, groundY, 0),
  ]);
  const buildRibbonMesh = (curve: THREE.CatmullRomCurve3, width: number, segs: number) => {
    const pts = curve.getPoints(segs);
    const verts: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const tang = curve.getTangent(i / segs).normalize();
      const perpX = -tang.z * width * 0.5;
      const perpZ = tang.x * width * 0.5;
      verts.push(p.x - perpX, p.y, p.z - perpZ, p.x + perpX, p.y, p.z + perpZ);
      uvs.push(0, i / 2, 1, i / 2);
      if (i < pts.length - 1) {
        const b = i * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, pathMat);
    mesh.receiveShadow = true;
    return mesh;
  };
  g.add(buildRibbonMesh(mainCurve, 4.4, 24));

  const wellSpur = new THREE.CatmullRomCurve3([
    new THREE.Vector3(w * 0.16, groundY, -0.6),
    new THREE.Vector3(6.8, groundY, -4.4),
    new THREE.Vector3(4.5, groundY, -8.5),
  ]);
  g.add(buildRibbonMesh(wellSpur, 2.7, 12));

  // 3. Tied Bamboo Front Entrance Fence (at +X edge) + Left Wooden Signboard ("Chappal Chaos 3D")
  const bambooMat = new THREE.MeshStandardMaterial({
    color: 0xc2954e,
    map: smooth.map,
    normalMap: smooth.normalMap,
    roughnessMap: smooth.roughnessMap,
    roughness: 0.72,
  });
  const lashMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.94 });
  const gateX = w * 0.5 - 0.9;
  const halfGateGap = 4.2;

  const addBambooWing = (zStart: number, zEnd: number) => {
    const minZ = Math.min(zStart, zEnd);
    const maxZ = Math.max(zStart, zEnd);
    const span = maxZ - minZ;
    const midZ = (minZ + maxZ) * 0.5;
    const postCount = Math.max(3, Math.round(span / 3.0) + 1);

    for (let i = 0; i < postCount; i++) {
      const pz = minZ + (i / (postCount - 1)) * span;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 1.65, 8), bambooMat);
      post.position.set(gateX, groundY + 0.82, pz);
      post.castShadow = true;
      g.add(post);

      [groundY + 0.58, groundY + 1.18].forEach((ry) => {
        const lash = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.032, 5, 10), lashMat);
        lash.position.set(gateX, ry, pz);
        lash.rotation.x = Math.PI / 2;
        g.add(lash);
      });
    }
    [groundY + 0.58, groundY + 1.18].forEach((ry) => {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, span + 0.35, 7), bambooMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(gateX, ry, midZ);
      rail.castShadow = true;
      g.add(rail);
    });
  };
  addBambooWing(halfGateGap, d * 0.5 - 1.1);
  addBambooWing(-d * 0.5 + 1.1, -halfGateGap);

  // Wooden "Chappal Chaos 3D" Signboard mounted on the Left Gate Wing (+Z side, facing +X road)
  const sign = createBagichaEntranceSign();
  sign.position.set(gateX + 0.35, groundY, halfGateGap + 3.2);
  sign.rotation.y = Math.PI / 2;
  g.add(sign);

  // 4. Low Weathered Brick Perimeter Compound Wall (North, South & West sides)
  const brickMat = new THREE.MeshStandardMaterial({
    color: 0x9c6b53,
    map: plaster.map,
    normalMap: plaster.normalMap,
    roughnessMap: plaster.roughnessMap,
    roughness: 0.9,
  });
  const copingMat = new THREE.MeshStandardMaterial({ color: 0xa8a29e, roughness: 0.86 });
  const addWallSegment = (wx: number, wz: number, lenX: number, lenZ: number, pillars: number, alongZ: boolean) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(lenX, 1.25, lenZ), brickMat);
    wall.position.set(wx, groundY + 0.62, wz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    g.add(wall);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(lenX + 0.14, 0.12, lenZ + 0.14), copingMat);
    cap.position.set(wx, groundY + 1.3, wz);
    g.add(cap);
    for (let i = 0; i < pillars; i++) {
      const t = i / (pillars - 1) - 0.5;
      const px = alongZ ? wx : wx + t * lenX;
      const pz = alongZ ? wz + t * lenZ : wz;
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.48, 0.62), brickMat);
      pil.position.set(px, groundY + 0.74, pz);
      pil.castShadow = true;
      g.add(pil);
    }
  };
  addWallSegment(-w * 0.5 + 0.5, 0, 0.45, d - 1.4, 7, true);
  addWallSegment(0, -d * 0.5 + 0.5, w - 1.4, 0.45, 7, false);
  addWallSegment(0, d * 0.5 - 0.5, w - 1.4, 0.45, 7, false);

  // 5. Central Hexagonal Terracotta-Roofed Wooden Gazebo (Chhatri) at (-10.5, 0)
  const gx = -10.5;
  const gz = 0;
  const gazebo = new THREE.Group();
  gazebo.position.set(gx, groundY, gz);
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xb6b2aa,
    map: paver.map,
    normalMap: paver.normalMap,
    roughnessMap: paver.roughnessMap,
    roughness: 0.88,
  });
  const plinth1 = new THREE.Mesh(new THREE.CylinderGeometry(4.55, 4.75, 0.24, 6), stoneMat);
  plinth1.position.y = 0.12;
  plinth1.receiveShadow = true;
  const plinth2 = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 4.25, 0.22, 6), stoneMat);
  plinth2.position.y = 0.35;
  plinth2.receiveShadow = true;
  gazebo.add(plinth1, plinth2);

  const gazeboWood = new THREE.MeshStandardMaterial({ color: 0x7c431e, roughness: 0.78 });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0xc2410c,
    map: plaster.map,
    normalMap: plaster.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.76,
  });
  const postRadius = 3.55;
  const postCoords: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < 6; i++) {
    // Rotate by +30deg so two front posts frame the +X entrance opening cleanly
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const px = Math.cos(a) * postRadius;
    const pz = Math.sin(a) * postRadius;
    postCoords.push({ x: px, z: pz });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.95, 8), gazeboWood);
    post.position.set(px, 0.46 + 1.47, pz);
    post.castShadow = true;
    gazebo.add(post);
  }
  // Wooden railings on sides 1..4 (keep side 5->0 at +X open as gazebo entryway)
  for (let i = 0; i < 5; i++) {
    const pA = postCoords[i];
    const pB = postCoords[i + 1];
    const mx = (pA.x + pB.x) * 0.5;
    const mz = (pA.z + pB.z) * 0.5;
    const segLen = Math.hypot(pB.x - pA.x, pB.z - pA.z);
    const yaw = Math.atan2(pB.x - pA.x, pB.z - pA.z);
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, segLen), gazeboWood);
    topRail.position.set(mx, 1.28, mz);
    topRail.rotation.y = yaw;
    const botRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.58, segLen), gazeboWood);
    botRail.position.set(mx, 0.78, mz);
    botRail.rotation.y = yaw;
    gazebo.add(topRail, botRail);
  }
  // Terracotta hexagonal tiled roof + hip ribs + top finial
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.95, 2.25, 6), roofMat);
  roof.position.y = 4.45;
  roof.castShadow = true;
  roof.receiveShadow = true;
  gazebo.add(roof);
  const eaves = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 0.18, 6), gazeboWood);
  eaves.position.y = 3.36;
  gazebo.add(eaves);
  const ribMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.8, metalness: 0.0, envMapIntensity: 0.18 });
  const ribTop = new THREE.Vector3(0, 5.56, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const ribBot = new THREE.Vector3(Math.cos(a) * 4.58, 3.4, Math.sin(a) * 4.58);
    const span = ribTop.distanceTo(ribBot);
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.11, span, 0.11), ribMat);
    rib.position.copy(ribTop).add(ribBot).multiplyScalar(0.5);
    rib.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ribTop.clone().sub(ribBot).normalize());
    gazebo.add(rib);
  }
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.5 }));
  finial.position.y = 5.65;
  gazebo.add(finial);

  // Wooden bench inside the gazebo facing +X entrance
  const innerBench = createGardenBench();
  innerBench.scale.setScalar(0.95);
  innerBench.position.set(-1.35, 0.46, 0);
  innerBench.rotation.y = Math.PI / 2;
  gazebo.add(innerBench);
  g.add(gazebo);

  // 6. Stone Masonry Wishing Well (Kua) with Hanging Bucket at (+4.5, -9.5)
  const wx = 4.5;
  const wz = -9.5;
  const wellGroup = new THREE.Group();
  wellGroup.position.set(wx, groundY, wz);
  const wellBase = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.25, 0.16, 16), stoneMat);
  wellBase.position.y = 0.08;
  wellBase.receiveShadow = true;
  const wellDrum = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.82, 1.15, 16), stoneMat);
  wellDrum.position.y = 0.68;
  wellDrum.castShadow = true;
  wellDrum.receiveShadow = true;
  const wellRim = new THREE.Mesh(new THREE.TorusGeometry(1.56, 0.24, 8, 18), stoneMat);
  wellRim.rotation.x = Math.PI / 2;
  wellRim.position.y = 1.24;
  wellRim.castShadow = true;
  const wellWater = new THREE.Mesh(
    new THREE.CircleGeometry(1.36, 16),
    new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.18, metalness: 0.25 })
  );
  wellWater.rotation.x = -Math.PI / 2;
  wellWater.position.y = 1.05;
  wellGroup.add(wellBase, wellDrum, wellRim, wellWater);

  // Wooden A-posts, crossbeam, rope & hanging bucket
  [-1.55, 1.55].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.55, 7), gazeboWood);
    post.position.set(px, 1.85, 0);
    post.castShadow = true;
    wellGroup.add(post);
  });
  const crossBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.65, 8), gazeboWood);
  crossBeam.rotation.z = Math.PI / 2;
  crossBeam.position.set(0, 3.05, 0);
  crossBeam.castShadow = true;
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.05, 6), lashMat);
  rope.position.set(0, 2.5, 0);
  const bucket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.24, 0.45, 10),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.78 })
  );
  bucket.position.set(0, 1.82, 0);
  bucket.castShadow = true;
  wellGroup.add(crossBeam, rope, bucket);
  g.add(wellGroup);

  // 7. Three Classic Garden Benches along the footpath
  [
    { x: 9.2, z: 6.4, ry: -Math.PI * 0.78 },
    { x: 9.8, z: -6.4, ry: -Math.PI * 0.22 },
    { x: -1.6, z: 6.2, ry: Math.PI * 0.85 },
  ].forEach((b) => {
    const bench = createGardenBench();
    bench.position.set(b.x, groundY, b.z);
    bench.rotation.y = b.ry;
    g.add(bench);
  });

  // 8. Weathered Grey Mossy Garden Boulders along footpath & flowerbeds
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x78716c,
    map: paver.map,
    normalMap: paver.normalMap,
    roughnessMap: paver.roughnessMap,
    roughness: 0.92,
  });
  [
    { x: 14.5, z: 4.5, r: 0.95, sy: 0.68 },
    { x: 15.8, z: -5.2, r: 0.78, sy: 0.65 },
    { x: 2.2, z: -5.4, r: 0.82, sy: 0.7 },
    { x: -4.2, z: 4.6, r: 0.72, sy: 0.62 },
    { x: 19.2, z: 7.4, r: 0.85, sy: 0.65 },
    { x: -14.5, z: -6.8, r: 0.92, sy: 0.68 },
  ].forEach((rk, ri) => {
    const rock = new THREE.Mesh(createPerturbedFoliageGeo(rk.r, ri * 2.1 + 1.4, 1), rockMat);
    rock.position.set(rk.x, groundY + rk.r * rk.sy * 0.42, rk.z);
    rock.scale.set(1.18, rk.sy, 0.98);
    rock.rotation.y = ri * 1.1;
    rock.castShadow = true;
    rock.receiveShadow = true;
    g.add(rock);
  });

  // 9. Lush Flowerbeds (Instanced PBR Shrub Mounds + 260 Vibrant Blossoms!)
  const bushSpots: Array<{ x: number; z: number; s: number }> = [
    // Flanking bamboo gate & entrance path
    { x: 21.5, z: 5.5, s: 1.25 }, { x: 21.5, z: -5.5, s: 1.25 },
    { x: 18.5, z: 6.2, s: 1.35 }, { x: 18.5, z: -6.0, s: 1.3 },
    { x: 15.2, z: 6.4, s: 1.2 }, { x: 14.8, z: -5.8, s: 1.15 },
    { x: 11.8, z: 4.8, s: 1.1 }, { x: 11.5, z: -4.6, s: 1.1 },
    // Along inner path, beside benches, well & gazebo
    { x: 5.8, z: 5.4, s: 1.25 }, { x: 5.2, z: -4.5, s: 1.1 },
    { x: 1.5, z: 4.8, s: 1.15 }, { x: -0.8, z: -5.2, s: 1.25 },
    { x: -5.2, z: 5.2, s: 1.2 }, { x: -5.5, z: -5.2, s: 1.25 },
    { x: -15.5, z: 4.5, s: 1.35 }, { x: -15.5, z: -4.5, s: 1.35 },
    { x: 7.5, z: -13.5, s: 1.3 }, { x: 1.5, z: -13.2, s: 1.25 },
    { x: 18.5, z: 12.5, s: 1.4 }, { x: 18.5, z: -12.5, s: 1.4 },
    { x: -10.5, z: 13.5, s: 1.35 }, { x: -10.5, z: -13.5, s: 1.35 },
  ];

  const shrubMat = createRealShrubLeafMaterial(isRainy);
  const shrubGeo = getRealShrubLeafGeometry('full');
  const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, bushSpots.length * 2);
  shrubInst.castShadow = true;
  shrubInst.receiveShadow = true;

  const flowerGeo = getRealMultiPetalFlowerGeometry(7);
  const flowerMat = createRealFlowerPetalMaterial(0.052);
  const flowersPerBush = 14;
  const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, bushSpots.length * flowersPerBush);
  const flowerPalette = [0xec4899, 0xef4444, 0xf97316, 0xfef08a, 0xa855f7, 0xffffff];
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  let fIdx = 0;

  bushSpots.forEach((bs, bi) => {
    for (let sub = 0; sub < 2; sub++) {
      const ox = sub === 0 ? 0 : (bi % 2 === 0 ? 0.72 : -0.72);
      const oz = sub === 0 ? 0 : (bi % 3 === 0 ? 0.52 : -0.52);
      const sc = bs.s * (sub === 0 ? 1.15 : 0.88);
      dummy.position.set(bs.x + ox, groundY, bs.z + oz);
      dummy.rotation.set(0, bi * 1.1 + sub * 1.8, 0);
      dummy.scale.set(sc * 1.25, sc * 0.96, sc * 1.18);
      dummy.updateMatrix();
      shrubInst.setMatrixAt(bi * 2 + sub, dummy.matrix);
      cTmp.setHex(sub === 0 ? 0xd9f2c8 : 0xebf8dc);
      shrubInst.setColorAt(bi * 2 + sub, cTmp);
    }
    for (let k = 0; k < flowersPerBush; k++) {
      const a = (k / flowersPerBush) * Math.PI * 2 + bi * 0.7;
      const r = (0.22 + (k % 3) * 0.28) * bs.s;
      const fx = bs.x + Math.cos(a) * r;
      const fz = bs.z + Math.sin(a) * r;
      const fy = groundY + (0.46 + (1 - (k % 3) * 0.24) * 0.28) * bs.s;
      dummy.position.set(fx, fy, fz);
      dummy.rotation.set(0.28 + (k % 2) * 0.26, a, ((k % 3) - 1) * 0.22);
      const fSc = (0.85 + ((bi + k) % 3) * 0.26) * (0.95 + bs.s * 0.12);
      dummy.scale.setScalar(fSc);
      dummy.updateMatrix();
      flowerInst.setMatrixAt(fIdx, dummy.matrix);
      cTmp.setHex(flowerPalette[(bi + k * 2) % flowerPalette.length]);
      flowerInst.setColorAt(fIdx, cTmp);
      fIdx++;
    }
  });
  shrubInst.instanceMatrix.needsUpdate = true;
  if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
  flowerInst.instanceMatrix.needsUpdate = true;
  if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
  shrubInst.computeBoundingSphere();
  flowerInst.computeBoundingSphere();
  g.add(shrubInst, flowerInst);

  return g;
}

// -------------------------------------------------------------
// 39. Village Lake / Pakka Talab + Monsoon Road Potholes + Fisherman NPC
// -------------------------------------------------------------
export interface LakeFishState {
  group: THREE.Group;
  tail: THREE.Mesh;
  rippleStart: THREE.Mesh;
  rippleEnd: THREE.Mesh;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  jumpH: number;
  period: number;
  jumpDur: number;
  phase: number;
  waterY: number;
}

export interface LakeLotusState {
  group: THREE.Group;
  baseY: number;
  phase: number;
  tiltAmp: number;
}

function buildLotusPetalGeo(len: number, wid: number, cupDepth: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(wid, len, 2, 4);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = Math.max(0, Math.min(1, (y + len * 0.5) / len)); // Clamp Float32 rounding so t never goes < 0
    // Natural teardrop lotus petal taper with delicate pointed tip
    const widthScale = Math.sin(Math.pow(t, 0.72) * Math.PI) * 1.12 + 0.08 * (1 - t);
    const nx = x * widthScale;
    const ny = t * len;
    // Concave boat cup + subtle outward curl at tip
    const edgeCup = (Math.abs(x) / Math.max(0.01, wid * 0.5)) * cupDepth * Math.sin(t * Math.PI);
    const archCurl = Math.sin(t * Math.PI * 0.85) * cupDepth * 0.6 - Math.pow(t, 3) * cupDepth * 0.35;
    pos.setXYZ(i, nx, ny, edgeCup + archCurl);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function buildNotchedLilyPadGeo(radius: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const notch = 0.24;
  shape.absarc(0, 0, radius, notch, Math.PI * 2 - notch, false);
  shape.lineTo(0, 0);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape, 18);
  geo.rotateX(-Math.PI / 2);
  // Subtle raised outer rim so pads read as crisp floating botanical bowls
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    const lift = Math.pow(Math.min(1, r / radius), 2) * 0.045;
    pos.setY(i, pos.getY(i) + lift);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildRealLotusBloom(
  petalMatOuter: THREE.MeshStandardMaterial,
  petalMatMid: THREE.MeshStandardMaterial,
  petalMatInner: THREE.MeshStandardMaterial,
  centerMat: THREE.MeshStandardMaterial,
  stamenMat: THREE.MeshStandardMaterial,
  scale: number
): THREE.Group {
  const flower = new THREE.Group();
  const outerGeo = buildLotusPetalGeo(0.46, 0.22, 0.075);
  const midGeo = buildLotusPetalGeo(0.39, 0.19, 0.085);
  const innerGeo = buildLotusPetalGeo(0.31, 0.16, 0.08);

  // Outer sweeping ring (8 petals)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const p = new THREE.Mesh(outerGeo, petalMatOuter);
    p.rotation.order = 'YXZ';
    p.rotation.y = a;
    p.rotation.x = 1.18; // ~68 deg wide open bloom
    p.position.set(Math.sin(a) * 0.05, 0.02, Math.cos(a) * 0.05);
    p.castShadow = true;
    flower.add(p);
  }
  // Middle cupped ring (7 petals staggered)
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.42;
    const p = new THREE.Mesh(midGeo, petalMatMid);
    p.rotation.order = 'YXZ';
    p.rotation.y = a;
    p.rotation.x = 0.78;
    p.position.set(Math.sin(a) * 0.035, 0.045, Math.cos(a) * 0.035);
    p.castShadow = true;
    flower.add(p);
  }
  // Inner upright cradling petals (6 petals)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2;
    const p = new THREE.Mesh(innerGeo, petalMatInner);
    p.rotation.order = 'YXZ';
    p.rotation.y = a;
    p.rotation.x = 0.4;
    p.position.set(Math.sin(a) * 0.022, 0.06, Math.cos(a) * 0.022);
    flower.add(p);
  }
  // Golden-amber flat-topped lotus seed pod (Kamal Gatta)
  const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.06, 0.14, 10), centerMat);
  pod.position.y = 0.11;
  flower.add(pod);
  // Delicate ring of golden stamens around seed pod
  const stamenGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.14, 4);
  for (let s = 0; s < 10; s++) {
    const a = (s / 10) * Math.PI * 2;
    const st = new THREE.Mesh(stamenGeo, stamenMat);
    st.position.set(Math.cos(a) * 0.125, 0.115, Math.sin(a) * 0.125);
    st.rotation.z = -Math.cos(a) * 0.28;
    st.rotation.x = Math.sin(a) * 0.28;
    flower.add(st);
  }
  flower.scale.setScalar(scale);
  return flower;
}

export function createVillageLake(isRainy: boolean): THREE.Group {
  const g = new THREE.Group();
  g.name = 'VillageLake';
  const waterY = isRainy ? 0.34 : 0.3;

  // Hollow sloped earthen embankment bowl (split into clean arc segments at Talab->Nahar sluice outlets!)
  const bankMat = new THREE.MeshStandardMaterial({
    color: isRainy ? 0x4b382a : 0x8d6e4c,
    roughness: 0.94,
    metalness: 0.0,
  });
  const bankProfile = [
    new THREE.Vector2(18.6, 0.0),
    new THREE.Vector2(17.1, 0.44),
    new THREE.Vector2(15.9, 0.46),
    new THREE.Vector2(14.9, 0.14),
    new THREE.Vector2(13.8, 0.04),
  ];

  const talabCanals = isRainy ? [] : VILLAGE_CANALS.filter((c) => c.source === 'talab');
  if (talabCanals.length === 0) {
    const bank = new THREE.Mesh(new THREE.LatheGeometry(bankProfile, 48), bankMat);
    bank.scale.set(1.18, 1, 0.85);
    bank.receiveShadow = true;
    g.add(bank);
  } else {
    const gaps = talabCanals
      .map((ch) => {
        const dxC = ch.b.x - ch.a.x;
        const dzC = ch.b.z - ch.a.z;
        const cLen = Math.hypot(dxC, dzC) || 1;
        const ux = dxC / cLen;
        const uz = dzC / cLen;
        // Exact ray intersection from ch.a toward ch.b with bank crest ellipse r=16.5 (rx=19.47, rz=14.025)
        const ax = ch.a.x - VILLAGE_LAKE.x;
        const az = ch.a.z - VILLAGE_LAKE.z;
        const rx = 16.5 * 1.18;
        const rz = 16.5 * 0.85;
        const qa = (ux * ux) / (rx * rx) + (uz * uz) / (rz * rz);
        const qb = (2 * ax * ux) / (rx * rx) + (2 * az * uz) / (rz * rz);
        const qc = (ax * ax) / (rx * rx) + (az * az) / (rz * rz) - 1;
        const disc = Math.max(0, qb * qb - 4 * qa * qc);
        const tHit = (-qb + Math.sqrt(disc)) / (2 * qa);
        const sx = ax + ux * tHit;
        const sz = az + uz * tHit;
        const phiRaw = Math.atan2(sx / 1.18, sz / 0.85);
        const phi = ((phiRaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const arcDs = 16.5 * Math.hypot(1.18 * Math.cos(phi), 0.85 * Math.sin(phi));
        const halfAng = ((ch.width + 0.52) * 0.5) / arcDs;
        return { ch, sx, sz, ux, uz, phi, halfAng };
      })
      .sort((u, v) => u.phi - v.phi);

    for (let i = 0; i < gaps.length; i++) {
      const cur = gaps[i];
      const next = gaps[(i + 1) % gaps.length];
      const startPhi = cur.phi + cur.halfAng;
      const endPhi = i + 1 < gaps.length ? next.phi - next.halfAng : next.phi - next.halfAng + Math.PI * 2;
      const arcLen = endPhi - startPhi;
      if (arcLen > 0.02) {
        const segs = Math.max(4, Math.round((arcLen / (Math.PI * 2)) * 56));
        const arcMesh = new THREE.Mesh(new THREE.LatheGeometry(bankProfile, segs, startPhi, arcLen), bankMat);
        arcMesh.scale.set(1.18, 1, 0.85);
        arcMesh.receiveShadow = true;
        g.add(arcMesh);
      }
    }

    // Sandstone Sluice Headgates (Mori / Naka Phatak) sealing bank ends cleanly at every Talab->Nahar mouth!
    const sluiceStoneMat = new THREE.MeshStandardMaterial({ color: 0xb79b76, roughness: 0.86 });
    const darkWetStoneMat = new THREE.MeshStandardMaterial({ color: 0x2f3b3e, roughness: 0.72 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.65 });
    const woodBeamMat = new THREE.MeshStandardMaterial({ color: 0x6b3e1b, roughness: 0.9 });

    gaps.forEach((gp) => {
      const sg = new THREE.Group();
      sg.position.set(gp.sx, 0, gp.sz);
      sg.rotation.y = Math.atan2(gp.ux, gp.uz);

      // Submerged stone sill floor bridging lake bed cleanly into canal bed
      const sill = new THREE.Mesh(new THREE.BoxGeometry(gp.ch.width + 0.3, 0.08, 5.2), darkWetStoneMat);
      sill.position.y = 0.04;
      sill.receiveShadow = true;
      sg.add(sill);

      // Left & Right masonry cheek walls (cover r=13.8..19.2 cleanly so NO cut bank gap ever shows)
      const cheekOff = gp.ch.width * 0.5 + 0.34;
      [-1, 1].forEach((side) => {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.64, 5.2), sluiceStoneMat);
        wall.position.set(side * cheekOff, 0.32, 0);
        wall.castShadow = true;
        wall.receiveShadow = true;
        sg.add(wall);

        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.15, 0.58), sluiceStoneMat);
        pillar.position.set(side * cheekOff, 0.58, 0.25);
        pillar.castShadow = true;
        sg.add(pillar);
      });

      // Overhead sluice gate beam + cast-iron control handwheel
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(gp.ch.width + 1.32, 0.22, 0.36), woodBeamMat);
      lintel.position.set(0, 1.16, 0.25);
      lintel.castShadow = true;
      sg.add(lintel);

      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.55, 6), ironMat);
      screw.position.set(0, 1.32, 0.25);
      sg.add(screw);

      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 6, 14), ironMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(0, 1.56, 0.25);
      sg.add(wheel);

      g.add(sg);
    });
  }

  // Dark wet silt lakebed well below the water surface
  const bed = new THREE.Mesh(
    new THREE.CircleGeometry(14.1, 44),
    new THREE.MeshStandardMaterial({ color: 0x10272e, roughness: 0.92, metalness: 0.04 })
  );
  bed.rotation.x = -Math.PI / 2;
  bed.scale.set(1.18, 0.85, 1);
  bed.position.y = 0.045;
  bed.receiveShadow = true;
  g.add(bed);

  // Reflective Shimmering Lake Water Surface (multi-ring Circle/Ring mesh well above recessed lakebed)
  const waterMat = new THREE.MeshStandardMaterial({
    color: isRainy ? 0x1e5c70 : 0x0e7490,
    roughness: 0.12,
    metalness: 0.25,
    envMapIntensity: 0.65,
  });
  const water = new THREE.Mesh(new THREE.RingGeometry(0.001, 15.65, 56, 10), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.scale.set(1.16, 0.84, 1);
  water.position.y = waterY;
  water.receiveShadow = true;
  water.userData.isWaterSurface = true;
  water.userData.waterStyle = 'lake';
  g.add(water);

  // Sandstone Pakka Ghat Steps on West side (-X)
  const ghatMat = new THREE.MeshStandardMaterial({ color: 0xc2a886, roughness: 0.86, metalness: 0.0 });
  for (let s = 0; s < 4; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.24, 9.2 - s * 0.4), ghatMat);
    step.position.set(-18.2 + s * 1.15, 0.42 - s * 0.08, 0);
    step.receiveShadow = true;
    step.castShadow = true;
    g.add(step);
  }

  // Real Notched Lily Pads, Multi-Layered Kamal (Lotus) Blooms & Unopened Buds
  const padMatDark = new THREE.MeshStandardMaterial({ color: 0x2f6b2f, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.2, side: THREE.DoubleSide });
  const padMatMid = new THREE.MeshStandardMaterial({ color: 0x3d8237, roughness: 0.76, metalness: 0.0, envMapIntensity: 0.2, side: THREE.DoubleSide });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x3f6e2d, roughness: 0.85, metalness: 0.0 });
  const petalPinkOuter = new THREE.MeshStandardMaterial({ color: 0xfce7f3, roughness: 0.68, metalness: 0.0, envMapIntensity: 0.16, side: THREE.DoubleSide });
  const petalPinkMid = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.66, metalness: 0.0, envMapIntensity: 0.16, side: THREE.DoubleSide });
  const petalPinkInner = new THREE.MeshStandardMaterial({ color: 0xdb2777, roughness: 0.66, metalness: 0.0, envMapIntensity: 0.16, side: THREE.DoubleSide });
  const petalWhiteOuter = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0.0, envMapIntensity: 0.16, side: THREE.DoubleSide });
  const petalWhiteMid = new THREE.MeshStandardMaterial({ color: 0xfdf2f8, roughness: 0.68, metalness: 0.0, envMapIntensity: 0.16, side: THREE.DoubleSide });
  const petalWhiteInner = new THREE.MeshStandardMaterial({ color: 0xfbcfe8, roughness: 0.68, metalness: 0.0, envMapIntensity: 0.16, side: THREE.DoubleSide });
  const centerMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.74, metalness: 0.0 });
  const stamenMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.72, metalness: 0.0 });

  const lotusStates: LakeLotusState[] = [];
  const padClusters: Array<{ x: number; z: number; r: number; hasBloom: boolean; isWhite?: boolean; hasBud?: boolean; stemH?: number }> = [
    { x: 5.5, z: 4.2, r: 1.05, hasBloom: true, stemH: 0.18 },
    { x: 6.9, z: 3.1, r: 0.78, hasBloom: false, hasBud: true },
    { x: 4.1, z: 5.1, r: 0.85, hasBloom: true, isWhite: true, stemH: 0.04 },
    { x: 8.6, z: -3.2, r: 1.12, hasBloom: true, stemH: 0.24 },
    { x: 7.4, z: -4.4, r: 0.76, hasBloom: false },
    { x: 9.8, z: -2.0, r: 0.9, hasBloom: true, isWhite: true, stemH: 0.06 },
    { x: -4.5, z: 5.8, r: 1.02, hasBloom: true, stemH: 0.2 },
    { x: -5.9, z: 4.9, r: 0.74, hasBloom: false, hasBud: true },
    { x: -7.5, z: -5.1, r: 1.14, hasBloom: true, stemH: 0.22 },
    { x: -6.1, z: -6.1, r: 0.82, hasBloom: false, hasBud: true },
    { x: 1.8, z: -6.4, r: 0.96, hasBloom: true, isWhite: true, stemH: 0.14 },
    { x: 3.1, z: -5.9, r: 0.7, hasBloom: false },
    { x: -1.8, z: 7.2, r: 0.92, hasBloom: true, stemH: 0.12 },
    { x: 11.4, z: 1.8, r: 0.88, hasBloom: false, hasBud: true },
  ];

  padClusters.forEach((pc, idx) => {
    const cluster = new THREE.Group();
    const pad = new THREE.Mesh(buildNotchedLilyPadGeo(pc.r), idx % 2 === 0 ? padMatDark : padMatMid);
    pad.rotation.y = idx * 1.65;
    pad.receiveShadow = true;
    cluster.add(pad);

    if (pc.hasBloom) {
      const sh = pc.stemH ?? 0.08;
      if (sh > 0.05) {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, sh + 0.12, 6), stemMat);
        stem.position.set(0.08, sh * 0.5, -0.05);
        stem.rotation.z = 0.08;
        cluster.add(stem);
      }
      const bloom = buildRealLotusBloom(
        pc.isWhite ? petalWhiteOuter : petalPinkOuter,
        pc.isWhite ? petalWhiteMid : petalPinkMid,
        pc.isWhite ? petalWhiteInner : petalPinkInner,
        centerMat,
        stamenMat,
        0.92 + (idx % 3) * 0.14
      );
      bloom.position.set(sh > 0.05 ? 0.08 : 0.0, sh + 0.04, sh > 0.05 ? -0.05 : 0.0);
      bloom.rotation.y = idx * 0.9;
      cluster.add(bloom);
    } else if (pc.hasBud) {
      const budStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.42, 5), stemMat);
      budStem.position.set(0.12, 0.2, 0.06);
      budStem.rotation.z = -0.14;
      cluster.add(budStem);
      const bud = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 8), petalPinkMid);
      bud.position.set(0.16, 0.48, 0.06);
      bud.rotation.z = -0.14;
      cluster.add(bud);
    }

    cluster.position.set(pc.x, waterY + 0.025, pc.z);
    g.add(cluster);
    lotusStates.push({
      group: cluster,
      baseY: waterY + 0.025,
      phase: idx * 0.87,
      tiltAmp: 0.032 + (idx % 3) * 0.008,
    });
  });

  // 15 Animated Jumping Fish (Rohu/Katla/Golden/Silver Carp) with forked wiggling tails & expanding splash ripple rings
  const fishStates: LakeFishState[] = [];
  const fishDefs = [
    { sx: -2.5, sz: 0.8, ex: 1.8, ez: 1.6, h: 1.95, period: 3.1, phase: 0.1, sc: 1.05, col: 0xd1d5db, belly: 0xf3f4f6 },
    { sx: 3.2, sz: -0.6, ex: 7.4, ez: 0.4, h: 2.25, period: 3.6, phase: 1.2, sc: 1.15, col: 0x9ca3af, belly: 0xf8fafc },
    { sx: -8.6, sz: 1.2, ex: -4.2, ez: -1.4, h: 1.8, period: 3.3, phase: 2.3, sc: 0.96, col: 0xe5c158, belly: 0xfef9c3 },
    { sx: 0.8, sz: 4.0, ex: -2.8, ez: 2.1, h: 1.65, period: 3.9, phase: 0.65, sc: 0.92, col: 0xcbd5e1, belly: 0xf1f5f9 },
    { sx: 5.5, sz: -4.6, ex: 2.2, ez: -2.2, h: 2.1, period: 3.4, phase: 1.85, sc: 1.08, col: 0x93c5fd, belly: 0xf8fafc },
    { sx: -1.2, sz: -3.2, ex: 2.6, ez: -0.6, h: 1.85, period: 3.8, phase: 2.95, sc: 1.0, col: 0xf59e0b, belly: 0xfef3c7 },
    { sx: -10.8, sz: -2.6, ex: -7.2, ez: 0.5, h: 1.55, period: 3.2, phase: 0.42, sc: 0.88, col: 0xe2e8f0, belly: 0xffffff },
    { sx: 8.8, sz: 2.2, ex: 11.8, ez: -0.8, h: 1.9, period: 3.5, phase: 1.55, sc: 1.02, col: 0xfbbf24, belly: 0xfef9c3 },
    { sx: -5.2, sz: 5.8, ex: -1.4, ez: 4.6, h: 1.5, period: 4.0, phase: 2.65, sc: 0.85, col: 0xa5b4fc, belly: 0xf8fafc },
    { sx: 4.4, sz: 5.2, ex: 8.2, ez: 3.4, h: 1.72, period: 3.0, phase: 0.95, sc: 0.94, col: 0xd6d3d1, belly: 0xf5f5f4 },
    { sx: -6.8, sz: -5.4, ex: -3.4, ez: -4.1, h: 1.88, period: 3.7, phase: 2.15, sc: 0.98, col: 0x67e8f9, belly: 0xecfeff },
    { sx: 1.6, sz: -6.2, ex: 5.0, ez: -4.8, h: 1.6, period: 4.2, phase: 3.4, sc: 0.9, col: 0xf97316, belly: 0xffedd5 },
    { sx: 9.6, sz: -3.8, ex: 6.4, ez: -1.6, h: 2.05, period: 3.45, phase: 1.05, sc: 1.1, col: 0xcbd5e1, belly: 0xffffff },
    { sx: -9.2, sz: 4.0, ex: -5.6, ez: 2.4, h: 1.75, period: 3.25, phase: 2.48, sc: 0.95, col: 0xfcd34d, belly: 0xfef9c3 },
    { sx: 0.2, sz: -0.2, ex: 3.8, ez: 2.6, h: 2.15, period: 2.95, phase: 0.3, sc: 1.12, col: 0xb0bec5, belly: 0xf8fafc },
  ];

  const rippleGeo = new THREE.RingGeometry(0.18, 0.34, 20);
  rippleGeo.rotateX(-Math.PI / 2);

  fishDefs.forEach((fd) => {
    const fishGroup = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: fd.col,
      roughness: 0.24,
      metalness: 0.58,
      envMapIntensity: 0.72,
    });
    const finMat = new THREE.MeshStandardMaterial({
      color: fd.belly,
      roughness: 0.45,
      metalness: 0.12,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), bodyMat);
    body.scale.set(0.46, 0.78, 1.95);
    fishGroup.add(body);

    const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.32, 3), finMat);
    dorsal.scale.set(0.25, 1, 1.4);
    dorsal.position.set(0, 0.21, -0.02);
    dorsal.rotation.x = -0.35;
    fishGroup.add(dorsal);

    const eyeGeo = new THREE.SphereGeometry(0.036, 6, 6);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.085, 0.055, 0.32);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.085;
    fishGroup.add(eyeL, eyeR);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.38, 3), finMat);
    tail.scale.set(0.18, 1, 1.2);
    tail.rotation.x = Math.PI / 2;
    tail.position.set(0, 0, -0.52);
    fishGroup.add(tail);

    fishGroup.scale.setScalar(fd.sc);
    fishGroup.visible = false;
    g.add(fishGroup);

    const rMatStart = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.0, side: THREE.DoubleSide });
    const rMatEnd = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.0, side: THREE.DoubleSide });
    const rippleStart = new THREE.Mesh(rippleGeo, rMatStart);
    rippleStart.position.set(fd.sx, waterY + 0.02, fd.sz);
    rippleStart.visible = false;
    const rippleEnd = new THREE.Mesh(rippleGeo, rMatEnd);
    rippleEnd.position.set(fd.ex, waterY + 0.02, fd.ez);
    rippleEnd.visible = false;
    g.add(rippleStart, rippleEnd);

    fishStates.push({
      group: fishGroup,
      tail,
      rippleStart,
      rippleEnd,
      startX: fd.sx,
      startZ: fd.sz,
      endX: fd.ex,
      endZ: fd.ez,
      jumpH: fd.h,
      period: fd.period,
      jumpDur: 0.96,
      phase: fd.phase,
      waterY,
    });
  });

  // Wooden mooring stakes
  const stakeMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.92, metalness: 0.0 });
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

  // Detailed Passenger Steamer Ship gently cruising the open center channel of Pakka Talab!
  const ship = buildRealisticShip(0.62);
  ship.group.position.set(0, waterY - 0.08, 0);
  g.add(ship.group);

  g.userData.lotusStates = lotusStates;
  g.userData.fishStates = fishStates;
  g.userData.lakeShip = ship;
  g.userData.lakeShipWaterY = waterY;
  return g;
}

export function updateVillageLake(lake: THREE.Group, time: number) {
  const lotusStates = lake.userData.lotusStates as LakeLotusState[] | undefined;
  if (lotusStates) {
    for (let i = 0; i < lotusStates.length; i++) {
      const l = lotusStates[i];
      l.group.position.y = l.baseY + Math.sin(time * 1.45 + l.phase) * 0.032;
      l.group.rotation.x = Math.sin(time * 1.12 + l.phase * 1.3) * l.tiltAmp;
      l.group.rotation.z = Math.cos(time * 0.96 + l.phase * 0.9) * l.tiltAmp;
    }
  }

  const fishStates = lake.userData.fishStates as LakeFishState[] | undefined;
  if (fishStates) {
    for (let i = 0; i < fishStates.length; i++) {
      const f = fishStates[i];
      const localT = (time + f.phase) % f.period;
      const inJump = localT < f.jumpDur;

      if (inJump) {
        const u = localT / f.jumpDur; // 0..1
        const x = f.startX + (f.endX - f.startX) * u;
        const z = f.startZ + (f.endZ - f.startZ) * u;
        const y = f.waterY - 0.12 + Math.sin(u * Math.PI) * f.jumpH;
        const dx = f.endX - f.startX;
        const dz = f.endZ - f.startZ;
        const horiz = Math.hypot(dx, dz) || 1;
        const vy = (Math.cos(u * Math.PI) * Math.PI * f.jumpH) / f.jumpDur;
        const vx = horiz / f.jumpDur;
        const yaw = Math.atan2(dx, dz);
        const pitch = -Math.atan2(vy, vx);
        f.group.visible = true;
        f.group.position.set(x, y, z);
        f.group.rotation.order = 'YXZ';
        f.group.rotation.set(pitch, yaw, 0);
        f.tail.rotation.y = Math.sin(time * 28 + f.phase) * 0.42;
      } else {
        f.group.visible = false;
      }

      // Entry splash ripple right as fish bursts out of water
      const startMat = f.rippleStart.material as THREE.MeshBasicMaterial;
      if (localT < 0.85) {
        const rp = localT / 0.85;
        f.rippleStart.visible = true;
        const sc = 0.65 + rp * 4.2;
        f.rippleStart.scale.set(sc, 1, sc);
        startMat.opacity = (1 - rp) * 0.72;
      } else {
        f.rippleStart.visible = false;
      }

      // Exit splash ripple right as fish plunges back into water
      const endElapsed = localT - f.jumpDur;
      const endMat = f.rippleEnd.material as THREE.MeshBasicMaterial;
      if (endElapsed >= 0 && endElapsed < 0.95) {
        const rp = endElapsed / 0.95;
        f.rippleEnd.visible = true;
        const sc = 0.65 + rp * 4.6;
        f.rippleEnd.scale.set(sc, 1, sc);
        endMat.opacity = (1 - rp) * 0.78;
      } else {
        f.rippleEnd.visible = false;
      }
    }
  }

  const ship = lake.userData.lakeShip as ShipHandle | undefined;
  if (ship) {
    const baseWaterY = (lake.userData.lakeShipWaterY as number) ?? 0.3;
    const ang = time * 0.24;
    const rx = 5.4;
    const rz = 2.6;
    const sx = Math.cos(ang) * rx;
    const sz = Math.sin(ang) * rz;
    const dx = -Math.sin(ang) * rx;
    const dz = Math.cos(ang) * rz;
    ship.group.position.set(sx, baseWaterY - 0.06 + Math.sin(time * 2.1) * 0.04, sz);
    ship.group.rotation.y = Math.atan2(dx, dz);
    updateRealisticShip(ship, time);
  }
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

interface FishermanRig {
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  reelCrankPivot: THREE.Group;
  rodPivot: THREE.Group;
  rodMidPivot: THREE.Group;
  rodTipPivot: THREE.Group;
  rodTipAnchor: THREE.Object3D;
  lineMesh: THREE.Mesh;
  bobberGroup: THREE.Group;
  rippleInner: THREE.Mesh;
  rippleOuter: THREE.Mesh;
  fishGroup: THREE.Group;
  fishTail: THREE.Mesh;
  localWaterY: number;
  baseCastDist: number;
  cyclePeriod: number;
  phaseOffset: number;
}

const _fmTipLocal = new THREE.Vector3();
const _fmBobLocal = new THREE.Vector3();
const _fmLineDir = new THREE.Vector3();
const _fmLineMid = new THREE.Vector3();
const _fmUp = new THREE.Vector3(0, 1, 0);
const _fmQuat = new THREE.Quaternion();

export function createFishermanNpc(variant: number = 0, localWaterY: number = 0.14): THREE.Group {
  const g = new THREE.Group();
  g.name = 'FishermanNpc';

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc68652, roughness: 0.78 });
  const kurtaColors = [0xf8fafc, 0x38bdf8, 0xf59e0b, 0x22c55e];
  const kurtaMat = new THREE.MeshStandardMaterial({
    color: kurtaColors[variant % kurtaColors.length],
    roughness: 0.86,
  });
  const gamchaColors = [0xdc2626, 0xeab308, 0x16a34a, 0xe11d48];
  const gamchaMat = new THREE.MeshStandardMaterial({
    color: gamchaColors[variant % gamchaColors.length],
    roughness: 0.88,
  });
  const dhotiMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.88 });
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0xb98528, roughness: 0.74 });
  const bambooTipMat = new THREE.MeshStandardMaterial({ color: 0xd4a44a, roughness: 0.68 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9 });
  const hatRimMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.92 });
  const reelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.35 });
  const guideMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 });

  // Slight natural fishing stance (left foot slightly forward)
  const legGeo = new THREE.CylinderGeometry(0.11, 0.088, 0.86, 8);
  const legL = new THREE.Mesh(legGeo, dhotiMat);
  legL.position.set(-0.18, 0.42, 0.08);
  legL.rotation.x = 0.08;
  legL.castShadow = true;
  const legR = new THREE.Mesh(legGeo, dhotiMat);
  legR.position.set(0.19, 0.42, -0.06);
  legR.rotation.x = -0.06;
  legR.castShadow = true;
  g.add(legL, legR);

  // Dhoti wrap around waist
  const dhotiWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.36, 0.32, 10), dhotiMat);
  dhotiWrap.position.set(0, 0.82, 0.01);
  dhotiWrap.castShadow = true;
  g.add(dhotiWrap);

  // Woven Bamboo Fish Basket (Tokri) resting beside fisherman with fish tails peeking out
  const tokriGroup = new THREE.Group();
  tokriGroup.position.set(-0.68, 0, 0.14);
  const tokri = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.23, 0.42, 12), bambooMat);
  tokri.position.y = 0.21;
  tokri.castShadow = true;
  tokriGroup.add(tokri);
  const tokriRim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.036, 6, 14), hatRimMat);
  tokriRim.rotation.x = Math.PI / 2;
  tokriRim.position.y = 0.42;
  tokriGroup.add(tokriRim);
  const catchMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.62, roughness: 0.28 });
  for (let fi = 0; fi < 2; fi++) {
    const fPeek = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 4), catchMat);
    fPeek.scale.set(0.42, 1, 1.1);
    fPeek.position.set(fi === 0 ? -0.1 : 0.12, 0.45, fi === 0 ? -0.05 : 0.06);
    fPeek.rotation.set(0.35 - fi * 0.6, fi * 0.9, 0.25 - fi * 0.4);
    tokriGroup.add(fPeek);
  }
  g.add(tokriGroup);

  // Articulated Torso Pivot (leans forward patiently / pulls back on fish bite!)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.86, 0.01);
  g.add(torsoPivot);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.32, 0.86, 10), kurtaMat);
  torso.position.set(0, 0.42, 0);
  torso.castShadow = true;
  torsoPivot.add(torso);

  // Desi Gamcha scarf draped over left shoulder
  const gamcha = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.42), gamchaMat);
  gamcha.position.set(-0.22, 0.52, 0.02);
  gamcha.rotation.z = 0.16;
  torsoPivot.add(gamcha);

  // Articulated Head + Bamboo Farmer Rain Hat (Jhapi)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.92, 0.04);
  torsoPivot.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), skinMat);
  head.position.set(0, 0.16, 0);
  head.castShadow = true;
  headPivot.add(head);

  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.64, 0.29, 14), hatMat);
  hat.position.set(0, 0.38, 0.0);
  hat.castShadow = true;
  headPivot.add(hat);

  const hatRim = new THREE.Mesh(new THREE.TorusGeometry(0.63, 0.025, 6, 16), hatRimMat);
  hatRim.rotation.x = Math.PI / 2;
  hatRim.position.set(0, 0.24, 0.0);
  headPivot.add(hatRim);

  // Left Arm (reaches across to steady lower rod grip)
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.28, 0.72, 0.08);
  torsoPivot.add(leftArmPivot);
  const leftUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.068, 0.48, 7), kurtaMat);
  leftUpper.position.set(0.08, -0.1, 0.18);
  leftUpper.rotation.set(Math.PI * 0.38, -0.25, 0.28);
  leftUpper.castShadow = true;
  leftArmPivot.add(leftUpper);
  const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 7, 6), skinMat);
  leftHand.position.set(0.24, -0.18, 0.36);
  leftArmPivot.add(leftHand);

  // Right Arm (holds rod reel / cranks handle while reeling!)
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.28, 0.72, 0.06);
  torsoPivot.add(rightArmPivot);
  const rightUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.068, 0.5, 7), kurtaMat);
  rightUpper.position.set(-0.02, -0.06, 0.22);
  rightUpper.rotation.set(Math.PI * 0.44, 0.08, -0.08);
  rightUpper.castShadow = true;
  rightArmPivot.add(rightUpper);
  const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.072, 7, 6), skinMat);
  rightHand.position.set(-0.04, -0.1, 0.44);
  rightArmPivot.add(rightHand);

  // Articulated 3-Segment Flexible Bamboo Fishing Rod (bends gracefully when a fish bites!)
  const rodPivot = new THREE.Group();
  rodPivot.name = 'fishRod';
  rodPivot.position.set(0.22, 0.58, 0.42);
  torsoPivot.add(rodPivot);

  // Cork butt grip
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.55, 8), gripMat);
  grip.rotation.x = Math.PI / 2;
  grip.position.set(0, 0, 0.02);
  grip.castShadow = true;
  rodPivot.add(grip);

  // Spinning Reel mounted under grip + animated crank handle
  const reelBody = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.09, 10), reelMat);
  reelBody.rotation.z = Math.PI / 2;
  reelBody.position.set(0, -0.09, 0.14);
  rodPivot.add(reelBody);
  const reelCrankPivot = new THREE.Group();
  reelCrankPivot.position.set(0.07, -0.09, 0.14);
  const crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.11, 0.022), guideMat);
  crankArm.position.y = 0.05;
  const crankKnob = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), gripMat);
  crankKnob.position.set(0.025, 0.1, 0);
  reelCrankPivot.add(crankArm, crankKnob);
  rodPivot.add(reelCrankPivot);

  // Segment 1: Lower bamboo shaft (1.35m)
  const seg1Len = 1.35;
  const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.048, seg1Len, 7), bambooMat);
  seg1.rotation.x = Math.PI / 2;
  seg1.position.set(0, 0, 0.25 + seg1Len * 0.5);
  seg1.castShadow = true;
  rodPivot.add(seg1);
  const guide1 = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 5, 10), guideMat);
  guide1.position.set(0, -0.04, 0.25 + seg1Len * 0.85);
  rodPivot.add(guide1);

  // Segment 2: Mid flex shaft (1.15m)
  const rodMidPivot = new THREE.Group();
  rodMidPivot.position.set(0, 0, 0.25 + seg1Len);
  rodPivot.add(rodMidPivot);
  const seg2Len = 1.15;
  const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.035, seg2Len, 6), bambooMat);
  seg2.rotation.x = Math.PI / 2;
  seg2.position.set(0, 0, seg2Len * 0.5);
  seg2.castShadow = true;
  rodMidPivot.add(seg2);
  const guide2 = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.007, 5, 8), guideMat);
  guide2.position.set(0, -0.026, seg2Len * 0.82);
  rodMidPivot.add(guide2);

  // Segment 3: Fine flexible tip shaft (0.95m)
  const rodTipPivot = new THREE.Group();
  rodTipPivot.position.set(0, 0, seg2Len);
  rodMidPivot.add(rodTipPivot);
  const seg3Len = 0.95;
  const seg3 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, seg3Len, 6), bambooTipMat);
  seg3.rotation.x = Math.PI / 2;
  seg3.position.set(0, 0, seg3Len * 0.5);
  rodTipPivot.add(seg3);

  const rodTipAnchor = new THREE.Object3D();
  rodTipAnchor.position.set(0, 0, seg3Len);
  rodTipPivot.add(rodTipAnchor);

  // Dynamic taut fishing line (unit-height cylinder oriented every frame between rodTipAnchor & bobber!)
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.9 });
  const lineMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.0, 4), lineMat);
  lineMesh.frustumCulled = false;
  g.add(lineMesh);

  // Detailed Red-and-White Floating Bobber (Taira) right on the water surface
  const baseCastDist = 4.6 + (variant % 3) * 0.55;
  const bobberGroup = new THREE.Group();
  bobberGroup.position.set(0.22, localWaterY, baseCastDist);
  const bobTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.25, roughness: 0.35 })
  );
  const bobBot = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 10, 7, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42 })
  );
  const bobPin = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.28, 5), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  bobPin.position.y = 0.09;
  bobberGroup.add(bobTop, bobBot, bobPin);
  g.add(bobberGroup);

  // Dual Concentric Expanding Water Ripple Rings around the bobber
  const rippleGeo = new THREE.RingGeometry(0.16, 0.27, 22);
  rippleGeo.rotateX(-Math.PI / 2);
  const rippleInner = new THREE.Mesh(
    rippleGeo,
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
  );
  rippleInner.position.set(0.22, localWaterY + 0.015, baseCastDist);
  const rippleOuter = new THREE.Mesh(
    rippleGeo,
    new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
  );
  rippleOuter.position.set(0.22, localWaterY + 0.015, baseCastDist);
  g.add(rippleInner, rippleOuter);

  // Jumping Silver Fish (splashes near the bobber when hooked/reeling!)
  const fishGroup = new THREE.Group();
  fishGroup.name = 'jumpingFish';
  fishGroup.position.set(0.22, localWaterY, baseCastDist);
  const fishMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.68, roughness: 0.24 });
  const fishBody = new THREE.Mesh(new THREE.SphereGeometry(0.18, 9, 7), fishMat);
  fishBody.scale.set(0.5, 0.82, 1.72);
  fishGroup.add(fishBody);
  const fishTail = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.26, 3), fishMat);
  fishTail.scale.set(0.22, 1, 1.15);
  fishTail.rotation.x = Math.PI / 2;
  fishTail.position.z = -0.32;
  fishGroup.add(fishTail);
  fishGroup.visible = false;
  g.add(fishGroup);

  const rig: FishermanRig = {
    torsoPivot,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    reelCrankPivot,
    rodPivot,
    rodMidPivot,
    rodTipPivot,
    rodTipAnchor,
    lineMesh,
    bobberGroup,
    rippleInner,
    rippleOuter,
    fishGroup,
    fishTail,
    localWaterY,
    baseCastDist,
    cyclePeriod: 8.4 + (variant % 4) * 1.15,
    phaseOffset: variant * 2.37,
  };
  g.userData.fishermanRig = rig;

  // Initialize exact line alignment at frame 0
  updateFishermanNpc(g, 0, variant);
  return g;
}

export function updateFishermanNpc(fg: THREE.Group, time: number, idx: number = 0) {
  const rig = fg.userData.fishermanRig as FishermanRig | undefined;
  if (!rig) return;

  const phase = ((time + rig.phaseOffset) % rig.cyclePeriod) / rig.cyclePeriod; // 0..1
  const breathe = Math.sin(time * 2.1 + idx * 1.3);

  let torsoPitch = 0.08 + breathe * 0.02;
  let torsoYaw = Math.sin(time * 0.65 + idx * 0.9) * 0.04;
  let rodPitch = -0.44; // negative X points upward (+Y/+Z)
  let rodYaw = torsoYaw * 0.5;
  let midBend = 0.06;
  let tipBend = 0.1;
  let rightArmCrank = 0;
  let bobX = 0.22 + Math.sin(time * 0.9 + idx) * 0.06;
  let bobZ = rig.baseCastDist + Math.cos(time * 0.7 + idx * 1.2) * 0.05;
  let bobY = rig.localWaterY + Math.sin(time * 2.8 + idx) * 0.022;
  let rippleBoost = 1.0;
  let rippleSpeed = 0.85;
  let fishVisible = false;

  if (phase < 0.44) {
    // Phase 1: Patient Waiting — gentle sway, subtle bobber ripple
    rodPitch = -0.42 + breathe * 0.025;
    midBend = 0.06 + Math.sin(time * 1.8 + idx) * 0.015;
    tipBend = 0.1 + Math.sin(time * 2.2 + idx) * 0.02;
  } else if (phase < 0.64) {
    // Phase 2: Fish Bite! — bobber plunges & darts, bamboo rod bends sharply downward!
    const bp = (phase - 0.44) / 0.2;
    const tug = 0.55 + Math.abs(Math.sin(bp * Math.PI * 5.0)) * 0.45;
    torsoPitch = -0.14 - tug * 0.08; // leans back fighting the pull
    rodPitch = -0.34 + tug * 0.22;
    midBend = 0.24 + tug * 0.22;
    tipBend = 0.36 + tug * 0.32;
    bobX = 0.22 + Math.sin(bp * Math.PI * 7.0) * 0.38;
    bobZ = rig.baseCastDist - bp * 0.35 + Math.cos(bp * Math.PI * 5.0) * 0.22;
    bobY = rig.localWaterY - 0.08 - tug * 0.06;
    rippleBoost = 1.85;
    rippleSpeed = 2.6;
  } else if (phase < 0.82) {
    // Phase 3: Hook Set & Reeling — rod lifted high, right arm cranking reel, fish leaps!
    const rp = (phase - 0.64) / 0.18;
    const pullArc = Math.sin(rp * Math.PI);
    torsoPitch = -0.12 + rp * 0.1;
    rodPitch = -0.78 - pullArc * 0.16;
    midBend = 0.22 + (1 - rp) * 0.18;
    tipBend = 0.3 + (1 - rp) * 0.24;
    rightArmCrank = rp * Math.PI * 10;
    bobX = 0.22 + Math.sin(rp * Math.PI * 3.0) * 0.22;
    bobZ = rig.baseCastDist - 0.35 - rp * 1.45;
    bobY = rig.localWaterY + Math.sin(rp * Math.PI * 4.0) * 0.05;
    rippleBoost = 1.7;
    rippleSpeed = 2.2;

    if (rp > 0.12 && rp < 0.82) {
      const fp = (rp - 0.12) / 0.7;
      fishVisible = true;
      rig.fishGroup.position.set(
        bobX + Math.sin(fp * Math.PI) * 0.32,
        rig.localWaterY - 0.05 + Math.sin(fp * Math.PI) * 1.15,
        bobZ + 0.15
      );
      rig.fishGroup.rotation.set(-(0.5 - fp) * 2.1, Math.PI * 0.15 + Math.sin(fp * Math.PI) * 0.5, 0);
      rig.fishTail.rotation.y = Math.sin(time * 32 + idx) * 0.45;
    }
  } else {
    // Phase 4: Cast Swing — draws rod overhead then whips forward sending bobber back out!
    const cp = (phase - 0.82) / 0.18;
    if (cp < 0.42) {
      const back = cp / 0.42;
      const ease = back * back * (3 - 2 * back);
      torsoPitch = -0.16 * ease;
      rodPitch = -0.72 - ease * 0.68; // swing up & behind head
      midBend = -0.06 * ease;
      tipBend = -0.08 * ease;
      bobZ = rig.baseCastDist - 1.8;
      bobY = rig.localWaterY + 0.3 + ease * 0.7;
    } else {
      const fwd = (cp - 0.42) / 0.58;
      const ease = 1 - Math.pow(1 - fwd, 3);
      torsoPitch = -0.16 * (1 - ease) + 0.1 * ease;
      rodPitch = -1.4 + ease * 0.98; // whip forward out to lake
      midBend = 0.08 * Math.sin(fwd * Math.PI);
      tipBend = 0.14 * Math.sin(fwd * Math.PI);
      bobZ = (rig.baseCastDist - 1.8) + ease * 1.8;
      bobY = rig.localWaterY + Math.sin(fwd * Math.PI) * 1.55;
      rippleBoost = fwd > 0.75 ? 1.9 : 0.7;
      rippleSpeed = fwd > 0.75 ? 2.4 : 1.0;
    }
  }

  rig.torsoPivot.rotation.set(torsoPitch, torsoYaw, 0);
  rig.headPivot.rotation.set(-torsoPitch * 0.55 + 0.08, torsoYaw * 0.6, 0);
  rig.rodPivot.rotation.set(rodPitch, rodYaw, 0);
  rig.rodMidPivot.rotation.x = midBend;
  rig.rodTipPivot.rotation.x = tipBend;

  // Reel handle & right hand cranking motion
  rig.reelCrankPivot.rotation.x = rightArmCrank;
  rig.rightArmPivot.rotation.set(
    rodPitch * 0.35 + Math.sin(rightArmCrank) * 0.12,
    Math.cos(rightArmCrank) * 0.06,
    0
  );
  rig.leftArmPivot.rotation.x = rodPitch * 0.32;

  rig.bobberGroup.position.set(bobX, bobY, bobZ);
  rig.bobberGroup.rotation.z = Math.sin(time * 3.4 + idx) * (phase >= 0.44 && phase < 0.64 ? 0.34 : 0.11);
  rig.fishGroup.visible = fishVisible;

  // Update concentric water ripple rings around the bobber
  const rInnerPhase = (time * rippleSpeed + idx * 0.41) % 1;
  const rOuterPhase = (time * rippleSpeed + idx * 0.41 + 0.5) % 1;
  const rMatIn = rig.rippleInner.material as THREE.MeshBasicMaterial;
  const rMatOut = rig.rippleOuter.material as THREE.MeshBasicMaterial;
  rig.rippleInner.position.set(bobX, rig.localWaterY + 0.015, bobZ);
  rig.rippleOuter.position.set(bobX, rig.localWaterY + 0.015, bobZ);
  const sIn = 0.75 + rInnerPhase * (2.2 * rippleBoost);
  const sOut = 0.75 + rOuterPhase * (2.2 * rippleBoost);
  rig.rippleInner.scale.set(sIn, 1, sIn);
  rig.rippleOuter.scale.set(sOut, 1, sOut);
  rMatIn.opacity = (1 - rInnerPhase) * Math.min(0.82, 0.42 * rippleBoost);
  rMatOut.opacity = (1 - rOuterPhase) * Math.min(0.75, 0.38 * rippleBoost);

  // Compute exact taut fishing line from rodTipAnchor to bobber in Fisherman local space
  fg.updateMatrixWorld(true);
  rig.rodTipAnchor.getWorldPosition(_fmTipLocal);
  fg.worldToLocal(_fmTipLocal);
  _fmBobLocal.set(bobX, bobY + 0.06, bobZ);

  _fmLineDir.subVectors(_fmBobLocal, _fmTipLocal);
  const lineLen = _fmLineDir.length();
  if (lineLen > 0.05 && Number.isFinite(lineLen)) {
    _fmLineMid.addVectors(_fmTipLocal, _fmBobLocal).multiplyScalar(0.5);
    rig.lineMesh.position.copy(_fmLineMid);
    rig.lineMesh.scale.set(1, lineLen, 1);
    _fmLineDir.multiplyScalar(1 / lineLen);
    _fmQuat.setFromUnitVectors(_fmUp, _fmLineDir);
    rig.lineMesh.quaternion.copy(_fmQuat);
    rig.lineMesh.visible = true;
  } else {
    rig.lineMesh.visible = false;
  }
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

  // Pair of Realistic Russet-Chestnut Indian Oxen pulling forward (+Z)
  [-0.78, 0.78].forEach((oxX, idx) => {
    const ox = buildRealisticOx(0.92);
    ox.group.name = idx === 0 ? 'oxLeft' : 'oxRight';
    ox.group.position.set(oxX, 0, 1.35);
    g.add(ox.group);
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

