/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * PUBG-Level Dense, GPU-Instanced, Rolling-Wind-Wave Indian Village Crop Fields
 * Matching the 6-panel reference sheet:
 * - Dhan (Rice): dense neon-emerald paddy blades standing in shimmering shallow water
 * - Gehu (Wheat): thick Erangel-style golden wheat sea with bearded ears & diagonal wind waves
 * - Ekh (Sugarcane): tall purple-and-cream jointed canes, leafy fountains & rustic low wooden fence
 * - Makka (Corn): tall leafy stalks with golden corn cobs (bhutta), husks & feathery tassels
 * - Sarso (Mustard): vibrant canary-yellow mustard blossom sea over dense green foliage
 * - Kela (Banana): lush plantation grove with ribbed sweeping leaves & hanging green banana bunches
 *
 * Every field includes a weathered wooden signboard on twin posts & runs smoothly via GPU InstancedMesh
 * + GLSL vertex-shader rolling wind waves (roots locked tightly to soil/water!).
 */

import * as THREE from 'three';
import type { CropFieldInletNotch } from './villageLayout';

export type RealisticCropKind = 'sarson' | 'makka' | 'ganna' | 'dhan' | 'gehu' | 'kela';

// Shared GPU Wind Uniforms updated once per frame in GameWorld.tick()
export const cropWindUniforms = {
  uTime: { value: 0 },
  uWindStrength: { value: 1.0 },
  uWindDir: { value: new THREE.Vector2(0.86, 0.51) },
};

export function updateCropWind(
  dt: number,
  strength: number = 1.0,
  windX: number = 0,
  windZ: number = 0
): void {
  cropWindUniforms.uTime.value += dt * (0.95 + Math.min(2.2, strength) * 0.42);
  cropWindUniforms.uWindStrength.value +=
    (Math.max(0.45, Math.min(2.6, strength)) - cropWindUniforms.uWindStrength.value) *
    Math.min(1, dt * 3.0);
  const len = Math.hypot(windX, windZ);
  if (len > 0.4) {
    cropWindUniforms.uWindDir.value.set(windX / len, windZ / len);
  }
}

export function attachCropWindShader(
  mat: THREE.MeshStandardMaterial,
  swayAmp: number,
  waveFreq: number = 0.24,
  useHeightY: boolean = false,
  maxH: number = 1.0
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCropTime = cropWindUniforms.uTime;
    shader.uniforms.uCropWindStrength = cropWindUniforms.uWindStrength;
    shader.uniforms.uCropWindDir = cropWindUniforms.uWindDir;
    shader.uniforms.uCropSwayAmp = { value: swayAmp };
    shader.uniforms.uCropWaveFreq = { value: waveFreq };
    shader.uniforms.uCropMaxH = { value: Math.max(0.05, maxH) };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uCropTime;
        uniform float uCropWindStrength;
        uniform vec2 uCropWindDir;
        uniform float uCropSwayAmp;
        uniform float uCropWaveFreq;
        uniform float uCropMaxH;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 _cropWorld = vec3(0.0);
        #ifdef USE_INSTANCING
          _cropWorld = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
          _cropWorld = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #endif
        float _hNorm = ${useHeightY ? 'clamp(transformed.y / uCropMaxH, 0.0, 1.0)' : 'clamp(uv.y, 0.0, 1.0)'};
        float _bend = pow(max(0.0001, _hNorm), 1.6);
        float _wavePhase = dot(_cropWorld.xz, uCropWindDir) * uCropWaveFreq - uCropTime * 2.1;
        float _gust = sin(_wavePhase) * 0.65 + sin(_wavePhase * 1.9 + _cropWorld.x * 0.13) * 0.35;
        float _flutter = sin(uCropTime * 4.4 + _cropWorld.z * 0.9 + transformed.x * 2.8) * 0.14;
        float _disp = (_gust + _flutter) * uCropSwayAmp * uCropWindStrength * _bend;
        transformed.x += uCropWindDir.x * _disp;
        transformed.z += uCropWindDir.y * _disp;
        transformed.y -= abs(_disp) * 0.18 * _bend;`
      );
  };
  mat.customProgramCacheKey = () =>
    `crop-wind-${swayAmp.toFixed(2)}-${waveFreq.toFixed(2)}-${useHeightY ? 1 : 0}-${maxH.toFixed(2)}`;
}

// ---------------------------------------------------------------------------
// Cached Procedural Alpha-Cutout / PBR Botanical Crop Textures
// ---------------------------------------------------------------------------
const _cropTexCache: Record<string, THREE.CanvasTexture> = {};

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finalizeTex(c: HTMLCanvasElement, repeatY = 1, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.repeat.set(1, repeatY);
  t.needsUpdate = true;
  return t;
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getDhanClusterTex(): THREE.CanvasTexture {
  if (_cropTexCache.dhan) return _cropTexCache.dhan;
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  const rand = seeded(11);
  // 24 lush neon-emerald paddy blades fanning up from root tuft
  for (let i = 0; i < 24; i++) {
    const baseX = 96 + (rand() - 0.5) * 64;
    const tipX = baseX + (rand() - 0.5) * 145;
    const tipY = 16 + rand() * 88;
    const ctrlX = (baseX + tipX) * 0.5 + (rand() - 0.5) * 28;
    const ctrlY = 128 + rand() * 44;
    const w = 5 + rand() * 4.5;

    const grad = ctx.createLinearGradient(baseX, 254, tipX, tipY);
    grad.addColorStop(0, '#166534');
    grad.addColorStop(0.45, '#22c55e');
    grad.addColorStop(0.85, '#65d637');
    grad.addColorStop(1, '#a3e635');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(baseX - w * 0.5, 256);
    ctx.quadraticCurveTo(ctrlX - w * 0.45, ctrlY, tipX, tipY);
    ctx.quadraticCurveTo(ctrlX + w * 0.45, ctrlY, baseX + w * 0.5, 256);
    ctx.closePath();
    ctx.fill();
  }
  _cropTexCache.dhan = finalizeTex(c);
  return _cropTexCache.dhan;
}

function getGehuClusterTex(): THREE.CanvasTexture {
  if (_cropTexCache.gehu) return _cropTexCache.gehu;
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  const rand = seeded(22);

  // 18 arching golden wheat stems + rich bearded wheat ears (baali)
  for (let i = 0; i < 18; i++) {
    const bx = 66 + (i / 17) * 124 + (rand() - 0.5) * 18;
    const tilt = (rand() - 0.5) * 95;
    const tx = bx + tilt;
    const ty = 26 + rand() * 56;
    const cx = bx + tilt * 0.35;
    const cy = 148;

    const sGrad = ctx.createLinearGradient(bx, 256, tx, ty);
    sGrad.addColorStop(0, '#8f6218');
    sGrad.addColorStop(0.5, '#d49d27');
    sGrad.addColorStop(1, '#f4c542');
    ctx.strokeStyle = sGrad;
    ctx.lineWidth = 4.2 + rand() * 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, 256);
    ctx.quadraticCurveTo(cx, cy, tx, ty + 34);
    ctx.stroke();

    // Side golden wheat leaf blade
    ctx.fillStyle = '#c89226';
    const lx = bx + tilt * 0.25;
    ctx.beginPath();
    ctx.moveTo(lx, 180);
    ctx.quadraticCurveTo(lx + (i % 2 === 0 ? 34 : -34), 152, lx + (i % 2 === 0 ? 52 : -52), 162);
    ctx.quadraticCurveTo(lx + (i % 2 === 0 ? 22 : -22), 166, lx, 188);
    ctx.fill();

    // Plump beaded golden wheat ear (baali)
    const ang = Math.atan2(ty - cy, tx - cx) + Math.PI / 2;
    ctx.save();
    ctx.translate(tx, ty + 28);
    ctx.rotate(ang * 0.65);
    for (let k = 0; k < 6; k++) {
      const ky = -k * 9.5;
      ctx.fillStyle = k % 2 === 0 ? '#facc15' : '#eab308';
      ctx.beginPath();
      ctx.ellipse(-6, ky, 5.2, 8.2, -0.35, 0, Math.PI * 2);
      ctx.ellipse(6, ky, 5.2, 8.2, 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    // Delicate golden whiskers (awns)
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 1.4;
    for (let w = -2; w <= 2; w++) {
      ctx.beginPath();
      ctx.moveTo(w * 2.5, -52);
      ctx.lineTo(w * 6.5, -74);
      ctx.stroke();
    }
    ctx.restore();
  }
  _cropTexCache.gehu = finalizeTex(c);
  return _cropTexCache.gehu;
}

function getSarsonClusterTex(): THREE.CanvasTexture {
  if (_cropTexCache.sarson) return _cropTexCache.sarson;
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  const rand = seeded(33);

  // Branching lush green lower stems & broad leaves
  for (let i = 0; i < 14; i++) {
    const bx = 86 + rand() * 84;
    const tx = 42 + rand() * 172;
    const ty = 38 + rand() * 110;
    ctx.strokeStyle = i % 2 === 0 ? '#2f7a24' : '#3d8f2c';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(bx, 256);
    ctx.quadraticCurveTo((bx + tx) * 0.5, 175, tx, ty);
    ctx.stroke();
  }
  // Broad green lower mustard leaves
  for (let i = 0; i < 18; i++) {
    const lx = 44 + rand() * 168;
    const ly = 135 + rand() * 115;
    ctx.fillStyle = i % 2 === 0 ? '#2d7d26' : '#3ea02f';
    ctx.beginPath();
    ctx.ellipse(lx, ly, 16 + rand() * 12, 9 + rand() * 6, (rand() - 0.5) * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  // Dense vivid canary-yellow 4-petal mustard blossom clusters floating across upper half!
  for (let i = 0; i < 78; i++) {
    const fx = 28 + rand() * 200;
    const fy = 16 + rand() * 142;
    const pr = 7.5 + rand() * 5.5;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(rand() * Math.PI);
    const col = i % 3 === 0 ? '#fef08a' : i % 3 === 1 ? '#fde047' : '#facc15';
    ctx.fillStyle = col;
    for (let p = 0; p < 4; p++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.ellipse(pr * 0.65, 0, pr * 0.58, pr * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ca8a04';
    ctx.beginPath();
    ctx.arc(0, 0, pr * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  _cropTexCache.sarson = finalizeTex(c);
  return _cropTexCache.sarson;
}

function getMakkaPlantTex(): THREE.CanvasTexture {
  if (_cropTexCache.makka) return _cropTexCache.makka;
  const [c, ctx] = makeCanvas(256, 384);
  ctx.clearRect(0, 0, 256, 384);

  // Sturdy tall central cornstalk
  const stGrad = ctx.createLinearGradient(118, 384, 138, 64);
  stGrad.addColorStop(0, '#2e6f1e');
  stGrad.addColorStop(0.6, '#4d9c2a');
  stGrad.addColorStop(1, '#65b836');
  ctx.fillStyle = stGrad;
  ctx.fillRect(118, 72, 20, 312);

  // Wide drooping ribbed corn ribbon leaves (left & right alternating up the stalk)
  const leaves = [
    { y: 310, side: -1, len: 108, droop: 44 },
    { y: 292, side: 1, len: 112, droop: 42 },
    { y: 245, side: -1, len: 116, droop: 36 },
    { y: 225, side: 1, len: 114, droop: 38 },
    { y: 178, side: -1, len: 104, droop: 28 },
    { y: 158, side: 1, len: 106, droop: 30 },
    { y: 116, side: -1, len: 86, droop: 18 },
    { y: 102, side: 1, len: 88, droop: 16 },
  ];
  leaves.forEach((lf) => {
    const sx = lf.side < 0 ? 119 : 137;
    const ex = sx + lf.side * lf.len;
    const grad = ctx.createLinearGradient(sx, lf.y, ex, lf.y + lf.droop);
    grad.addColorStop(0, '#2f7f22');
    grad.addColorStop(0.55, '#4ead2f');
    grad.addColorStop(1, '#7cd644');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sx, lf.y - 12);
    ctx.quadraticCurveTo(sx + lf.side * lf.len * 0.55, lf.y - 44, ex, lf.y + lf.droop);
    ctx.quadraticCurveTo(sx + lf.side * lf.len * 0.5, lf.y - 8, sx, lf.y + 12);
    ctx.closePath();
    ctx.fill();
  });

  // 2 Crisp Golden Corn Cobs (Bhutta) peeking from peeled green husks!
  [
    { x: 106, y: 214, ang: -0.45 },
    { x: 152, y: 188, ang: 0.42 },
  ].forEach((cob) => {
    ctx.save();
    ctx.translate(cob.x, cob.y);
    ctx.rotate(cob.ang);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.ellipse(0, -16, 14, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    // Kernel rows texture
    ctx.strokeStyle = '#ca8a04';
    ctx.lineWidth = 1.6;
    for (let r = -38; r <= 6; r += 8) {
      ctx.beginPath();
      ctx.moveTo(-11, r);
      ctx.lineTo(11, r);
      ctx.stroke();
    }
    // Green outer husk sheath
    ctx.fillStyle = '#479427';
    ctx.beginPath();
    ctx.moveTo(-16, 16);
    ctx.quadraticCurveTo(-22, -10, -8, -32);
    ctx.lineTo(-4, 6);
    ctx.lineTo(4, 6);
    ctx.lineTo(10, -30);
    ctx.quadraticCurveTo(22, -8, 16, 16);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });

  // Feathery golden tassel crown on top
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  [-32, -18, -6, 6, 18, 32].forEach((dx, idx) => {
    ctx.beginPath();
    ctx.moveTo(128, 76);
    ctx.quadraticCurveTo(128 + dx * 0.5, 42, 128 + dx, 14 + (idx % 2) * 14);
    ctx.stroke();
  });

  _cropTexCache.makka = finalizeTex(c);
  return _cropTexCache.makka;
}

function getSugarcaneCaneTex(): THREE.CanvasTexture {
  if (_cropTexCache.cane) return _cropTexCache.cane;
  const [c, ctx] = makeCanvas(128, 256);
  // Alternating glossy plum-purple & pale-cream sugarcane internodes matching reference Ekh!
  const nodes = 8;
  const segH = 256 / nodes;
  for (let i = 0; i < nodes; i++) {
    const y = i * segH;
    const grad = ctx.createLinearGradient(0, y, 0, y + segH);
    grad.addColorStop(0, '#e8e0cf');
    grad.addColorStop(0.12, '#7e4e7c');
    grad.addColorStop(0.45, '#58295c');
    grad.addColorStop(0.84, '#7d4d7b');
    grad.addColorStop(0.95, '#ece4d2');
    grad.addColorStop(1, '#b8ab8e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, 128, segH);
  }
  _cropTexCache.cane = finalizeTex(c, 1, true);
  return _cropTexCache.cane;
}

function getSugarcaneLeavesTex(): THREE.CanvasTexture {
  if (_cropTexCache.caneLeaves) return _cropTexCache.caneLeaves;
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  const rand = seeded(44);
  for (let i = 0; i < 16; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const sx = 128 + (rand() - 0.5) * 16;
    const sy = 212 + rand() * 34;
    const len = 85 + rand() * 44;
    const tipX = sx + side * len;
    const tipY = 18 + rand() * 140;
    const ctrlX = sx + side * len * 0.45;
    const ctrlY = Math.min(sy, tipY) - 42;
    const grad = ctx.createLinearGradient(sx, sy, tipX, tipY);
    grad.addColorStop(0, '#2a7c1f');
    grad.addColorStop(0.55, '#4eb632');
    grad.addColorStop(1, '#84e148');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sx - 6, sy);
    ctx.quadraticCurveTo(ctrlX, ctrlY - 12, tipX, tipY);
    ctx.quadraticCurveTo(ctrlX, ctrlY + 6, sx + 6, sy);
    ctx.closePath();
    ctx.fill();
  }
  _cropTexCache.caneLeaves = finalizeTex(c);
  return _cropTexCache.caneLeaves;
}

function getBananaLeafTex(): THREE.CanvasTexture {
  if (_cropTexCache.bananaLeaf) return _cropTexCache.bananaLeaf;
  const [c, ctx] = makeCanvas(512, 256);
  ctx.clearRect(0, 0, 512, 256);

  // Thick tapering pale-lime petiole stem at left (0 -> 96) connecting solidly into blade!
  const stemGrad = ctx.createLinearGradient(0, 128, 120, 128);
  stemGrad.addColorStop(0, '#6a9435');
  stemGrad.addColorStop(1, '#9cd14b');
  ctx.strokeStyle = stemGrad;
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(4, 128);
  ctx.lineTo(118, 128);
  ctx.stroke();

  // Broad, lush paddle-shaped tropical banana leaf blade with subtle natural edge splits!
  const grad = ctx.createLinearGradient(68, 0, 504, 0);
  grad.addColorStop(0, '#2d7a1d');
  grad.addColorStop(0.42, '#4ba829');
  grad.addColorStop(0.78, '#6dc834');
  grad.addColorStop(1, '#96e246');
  ctx.fillStyle = grad;

  ctx.beginPath();
  ctx.moveTo(74, 128);
  ctx.bezierCurveTo(106, 26, 260, 14, 412, 26);
  ctx.bezierCurveTo(474, 34, 502, 82, 506, 128);
  ctx.bezierCurveTo(502, 174, 474, 222, 412, 230);
  ctx.bezierCurveTo(260, 242, 106, 230, 74, 128);
  ctx.closePath();
  ctx.fill();

  // Subtle natural banana-leaf wind notches along outer edges (carved cleanly with destination-out)
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  [
    { x: 210, y: 18, dir: 1, d: 34 },
    { x: 342, y: 20, dir: 1, d: 28 },
    { x: 268, y: 238, dir: -1, d: 32 },
    { x: 396, y: 228, dir: -1, d: 24 },
  ].forEach((s) => {
    ctx.beginPath();
    ctx.moveTo(s.x - 4, s.y);
    ctx.lineTo(s.x + 8, s.y + s.dir * s.d);
    ctx.lineTo(s.x + 3, s.y);
    ctx.closePath();
    ctx.fill();
  });
  ctx.restore();

  // Prominent pale yellow-green tapering central midrib
  ctx.strokeStyle = '#d9f99d';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(64, 128);
  ctx.lineTo(494, 128);
  ctx.stroke();

  // Crisp parallel lateral veins fanning outward from midrib
  ctx.strokeStyle = 'rgba(24, 82, 16, 0.36)';
  ctx.lineWidth = 2.0;
  for (let vx = 94; vx < 486; vx += 14) {
    const span = Math.sin(((vx - 74) / 432) * Math.PI) * 96;
    if (span < 12) continue;
    ctx.beginPath();
    ctx.moveTo(vx, 128);
    ctx.lineTo(vx + 16, 128 - span);
    ctx.moveTo(vx, 128);
    ctx.lineTo(vx + 16, 128 + span);
    ctx.stroke();
  }

  _cropTexCache.bananaLeaf = finalizeTex(c);
  return _cropTexCache.bananaLeaf;
}

// ---------------------------------------------------------------------------
// Geometry Helpers
// ---------------------------------------------------------------------------
function createStarClusterGeo(width: number, height: number, planes: 2 | 3 = 3): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const hw = width * 0.5;
  let vOff = 0;

  for (let p = 0; p < planes; p++) {
    const ang = (p * Math.PI) / planes;
    const dx = Math.cos(ang) * hw;
    const dz = Math.sin(ang) * hw;
    // 2 vertical segments so curved wind bend looks extra smooth & organic!
    for (let s = 0; s <= 2; s++) {
      const ty = s / 2;
      const py = ty * height;
      positions.push(-dx, py, -dz, dx, py, dz);
      uvs.push(0, ty, 1, ty);
    }
    indices.push(
      vOff + 0, vOff + 1, vOff + 2,
      vOff + 1, vOff + 3, vOff + 2,
      vOff + 2, vOff + 3, vOff + 4,
      vOff + 3, vOff + 5, vOff + 4
    );
    vOff += 6;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createCropFieldSign(title: string, subtitle: string): THREE.Group {
  const sign = new THREE.Group();
  const [c, ctx] = makeCanvas(256, 128);
  // Warm rustic timber plank board
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#9c5d2d');
  grad.addColorStop(0.5, '#82491f');
  grad.addColorStop(1, '#683816');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#4a250d';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 120);
  // Subtle wood grain lines
  ctx.strokeStyle = 'rgba(55, 25, 8, 0.25)';
  ctx.lineWidth = 2;
  for (let y = 20; y < 120; y += 22) {
    ctx.beginPath();
    ctx.moveTo(8, y);
    ctx.lineTo(248, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#fefcf5';
  ctx.textAlign = 'center';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(title, 128, 58);
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(subtitle, 128, 98);
  const tex = finalizeTex(c);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f3e19, roughness: 0.92 });
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 1.32, 0.14),
    [
      woodMat, woodMat, woodMat, woodMat,
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 }),
      woodMat,
    ]
  );
  board.position.set(0, 1.32, 0);
  board.castShadow = true;
  sign.add(board);

  [-0.95, 0.95].forEach((px) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 0.18), woodMat);
    post.position.set(px, 0.67, -0.02);
    post.castShadow = true;
    sign.add(post);
  });
  return sign;
}

// ---------------------------------------------------------------------------
// Main PUBG-Level Dense Crop Field Builder
// ---------------------------------------------------------------------------
export function buildRealisticCropField(
  kind: RealisticCropKind,
  w: number,
  d: number,
  isRainy: boolean = false,
  inlets: CropFieldInletNotch[] = []
): THREE.Group {
  const group = new THREE.Group();
  group.name = `CropField_${kind}`;

  // 1. Field Base Soil / Flooded Paddy Water Bed
  const soilColor =
    kind === 'dhan'
      ? isRainy ? 0x2f5a6c : 0x3b6e80
      : kind === 'gehu'
      ? 0x8f6c3a
      : kind === 'kela'
      ? 0x8b673f
      : isRainy ? 0x4b382a : 0x5c4028;

  const bed = new THREE.Mesh(
    new THREE.BoxGeometry(w, 0.1, d),
    new THREE.MeshStandardMaterial({
      color: soilColor,
      roughness: kind === 'dhan' || isRainy ? 0.24 : 0.95,
      metalness: kind === 'dhan' ? 0.28 : 0.0,
    })
  );
  bed.position.y = 0.05;
  bed.receiveShadow = true;
  group.add(bed);

  // Sky-reflecting standing paddy water layer inside Dhan (Rice) field!
  if (kind === 'dhan' || isRainy) {
    const waterPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(w - 0.9, d - 0.9),
      new THREE.MeshStandardMaterial({
        color: kind === 'dhan' ? 0x67a7c4 : 0x4a6b78,
        roughness: 0.08,
        metalness: 0.52,
        transparent: true,
        opacity: kind === 'dhan' ? 0.82 : 0.58,
      })
    );
    waterPlane.rotation.x = -Math.PI / 2;
    waterPlane.position.y = kind === 'dhan' ? 0.205 : 0.175;
    waterPlane.receiveShadow = true;
    waterPlane.userData.isWaterSurface = true;
    waterPlane.userData.waterStyle = 'paddy';
    group.add(waterPlane);
  }

  // 2. Raised Grassy-Earth Mend (Bund Borders) — carved cleanly at any Canal Inlet Naka notches!
  const bundMat = new THREE.MeshStandardMaterial({
    color: isRainy ? 0x4f682f : 0x628c38,
    roughness: 0.94,
  });
  const nakaCurbMat = new THREE.MeshStandardMaterial({
    color: 0x7c5836,
    roughness: 0.92,
  });
  const bundThick = 0.8;
  const bundH = kind === 'dhan' ? 0.34 : 0.24;

  const splitRanges = (halfSpan: number, sideInlets: CropFieldInletNotch[]): Array<[number, number]> => {
    const holes = sideInlets
      .map((nl) => [nl.offset - nl.width * 0.5, nl.offset + nl.width * 0.5] as [number, number])
      .sort((a, b) => a[0] - b[0]);
    const out: Array<[number, number]> = [];
    let cur = -halfSpan;
    for (const [hs, he] of holes) {
      const clampS = Math.max(-halfSpan, hs);
      if (clampS > cur + 0.35) out.push([cur, clampS]);
      cur = Math.max(cur, Math.min(halfSpan, he));
    }
    if (halfSpan > cur + 0.35) out.push([cur, halfSpan]);
    return out;
  };

  (
    [
      { side: 'north' as const, halfSpan: (w + bundThick) * 0.5, horizontal: true, fixedCoord: -d / 2 },
      { side: 'south' as const, halfSpan: (w + bundThick) * 0.5, horizontal: true, fixedCoord: d / 2 },
      { side: 'west' as const, halfSpan: d * 0.5, horizontal: false, fixedCoord: -w / 2 },
      { side: 'east' as const, halfSpan: d * 0.5, horizontal: false, fixedCoord: w / 2 },
    ] as const
  ).forEach((edge) => {
    const edgeInlets = inlets.filter((nl) => nl.side === edge.side);
    const segs = splitRanges(edge.halfSpan, edgeInlets);
    segs.forEach(([s0, s1]) => {
      const len = s1 - s0;
      const mid = (s0 + s1) * 0.5;
      const bm = new THREE.Mesh(
        new THREE.BoxGeometry(edge.horizontal ? len : bundThick, bundH, edge.horizontal ? bundThick : len),
        bundMat
      );
      bm.position.set(edge.horizontal ? mid : edge.fixedCoord, bundH * 0.5, edge.horizontal ? edge.fixedCoord : mid);
      bm.receiveShadow = true;
      group.add(bm);
    });

    // Naka inlet cheek curbs + irrigated soaking water pool pouring inside dry crop fields!
    edgeInlets.forEach((nl) => {
      const dirIn = edge.side === 'north' || edge.side === 'west' ? 1 : -1;
      [-1, 1].forEach((sideSign) => {
        const offAlong = nl.offset + sideSign * (nl.width * 0.5 + 0.16);
        const curb = new THREE.Mesh(
          new THREE.BoxGeometry(edge.horizontal ? 0.32 : 1.15, bundH + 0.08, edge.horizontal ? 1.15 : 0.32),
          nakaCurbMat
        );
        curb.position.set(
          edge.horizontal ? offAlong : edge.fixedCoord + dirIn * 0.25,
          (bundH + 0.08) * 0.5,
          edge.horizontal ? edge.fixedCoord + dirIn * 0.25 : offAlong
        );
        curb.receiveShadow = true;
        group.add(curb);
      });

      if (kind !== 'dhan') {
        const spillLen = Math.min(7.5, (edge.horizontal ? d : w) * 0.36);
        const spillW = nl.width + 1.1;
        const nakaPool = new THREE.Mesh(
          new THREE.PlaneGeometry(edge.horizontal ? spillW : spillLen, edge.horizontal ? spillLen : spillW, 4, 8),
          new THREE.MeshStandardMaterial({
            color: 0x3b7a8c,
            roughness: 0.1,
            metalness: 0.48,
            transparent: true,
            opacity: 0.84,
          })
        );
        nakaPool.rotation.x = -Math.PI / 2;
        const inset = spillLen * 0.46;
        nakaPool.position.set(
          edge.horizontal ? nl.offset : edge.fixedCoord + dirIn * inset,
          0.162,
          edge.horizontal ? edge.fixedCoord + dirIn * inset : nl.offset
        );
        nakaPool.userData.isWaterSurface = true;
        nakaPool.userData.waterStyle = 'paddy';
        group.add(nakaPool);

        // Wet dark irrigation furrow extending deeper between the crop rows
        const furrowLen = Math.min((edge.horizontal ? d : w) * 0.62, 14.0);
        const furrow = new THREE.Mesh(
          new THREE.PlaneGeometry(edge.horizontal ? 1.25 : furrowLen, edge.horizontal ? furrowLen : 1.25, 2, 8),
          new THREE.MeshStandardMaterial({
            color: 0x2f687a,
            roughness: 0.12,
            metalness: 0.42,
            transparent: true,
            opacity: 0.78,
          })
        );
        furrow.rotation.x = -Math.PI / 2;
        furrow.position.set(
          edge.horizontal ? nl.offset : edge.fixedCoord + dirIn * (furrowLen * 0.48),
          0.145,
          edge.horizontal ? edge.fixedCoord + dirIn * (furrowLen * 0.48) : nl.offset
        );
        furrow.userData.isWaterSurface = true;
        furrow.userData.waterStyle = 'paddy';
        group.add(furrow);
      }
    });
  });

  const dummy = new THREE.Object3D();
  const cVar = new THREE.Color();

  // 3. Dense GPU-Instanced Crop Foliage with Rolling Wind Waves!
  if (kind === 'dhan' || kind === 'gehu' || kind === 'sarson' || kind === 'makka') {
    const cfg = {
      dhan: {
        step: 0.88,
        cw: 1.08,
        ch: 1.18,
        planes: 3 as 2 | 3,
        tex: getDhanClusterTex(),
        sway: 0.24,
        baseY: 0.12,
        tintA: 0xffffff,
        hslVar: 0.03,
      },
      gehu: {
        step: 0.86,
        cw: 1.24,
        ch: 1.48,
        planes: 3 as 2 | 3,
        tex: getGehuClusterTex(),
        sway: 0.34,
        baseY: 0.08,
        tintA: 0xffffff,
        hslVar: 0.028,
      },
      sarson: {
        step: 0.92,
        cw: 1.32,
        ch: 1.42,
        planes: 3 as 2 | 3,
        tex: getSarsonClusterTex(),
        sway: 0.3,
        baseY: 0.08,
        tintA: 0xffffff,
        hslVar: 0.024,
      },
      makka: {
        step: 1.18,
        cw: 1.56,
        ch: 2.55,
        planes: 2 as 2 | 3,
        tex: getMakkaPlantTex(),
        sway: 0.32,
        baseY: 0.08,
        tintA: 0xffffff,
        hslVar: 0.035,
      },
    }[kind];

    const cols = Math.max(6, Math.floor((w - 1.6) / cfg.step));
    const rows = Math.max(6, Math.floor((d - 1.6) / cfg.step));
    const count = cols * rows;

    const geo = createStarClusterGeo(cfg.cw, cfg.ch, cfg.planes);
    const mat = new THREE.MeshStandardMaterial({
      color: cfg.tintA,
      map: cfg.tex,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.11,
    });
    attachCropWindShader(mat, cfg.sway, kind === 'gehu' ? 0.22 : 0.26, false, cfg.ch);

    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.receiveShadow = true;
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const jx = Math.sin(idx * 12.9898) * cfg.step * 0.28;
        const jz = Math.cos(idx * 78.233) * cfg.step * 0.28;
        const px = -w * 0.5 + 1.15 + c * cfg.step + jx;
        const pz = -d * 0.5 + 1.15 + r * cfg.step + jz;
        const sy = 0.86 + ((idx * 37) % 10) * 0.034;
        const sxz = 0.9 + ((idx * 19) % 7) * 0.035;
        dummy.position.set(px, cfg.baseY, pz);
        dummy.rotation.set(0, ((idx * 1.618) % 1) * Math.PI * 2, 0);
        dummy.scale.set(sxz, sy, sxz);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);

        cVar.setHex(0xffffff);
        cVar.offsetHSL(((idx % 5) - 2) * 0.008, 0, ((idx % 4) - 1.5) * cfg.hslVar);
        inst.setColorAt(idx, cVar);
        idx++;
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  } else if (kind === 'ganna') {
    // Ekh (Sugarcane): Dense purple-and-cream jointed canes + sweeping green leaf fountains + wooden rail fence!
    const step = 1.2;
    const cols = Math.max(5, Math.floor((w - 2.0) / step));
    const rows = Math.max(5, Math.floor((d - 2.0) / step));
    const count = cols * rows;

    const caneGeo = new THREE.CylinderGeometry(0.08, 0.105, 3.15, 7);
    caneGeo.translate(0, 1.575, 0); // pivot at root y = 0 so wind locks root tightly!
    const caneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getSugarcaneCaneTex(),
      roughness: 0.76,
      metalness: 0.02,
      envMapIntensity: 0.14,
    });
    attachCropWindShader(caneMat, 0.24, 0.2, true, 3.15);

    const leafGeo = createStarClusterGeo(1.95, 1.75, 3);
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0xe6f2d8,
      map: getSugarcaneLeavesTex(),
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.11,
    });
    attachCropWindShader(leafMat, 0.32, 0.2, false, 1.75);

    const instCanes = new THREE.InstancedMesh(caneGeo, caneMat, count);
    const instLeaves = new THREE.InstancedMesh(leafGeo, leafMat, count);
    instCanes.castShadow = true;
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const jx = Math.sin(idx * 12.9898) * 0.28;
        const jz = Math.cos(idx * 78.233) * 0.28;
        const px = -w * 0.5 + 1.35 + c * step + jx;
        const pz = -d * 0.5 + 1.35 + r * step + jz;
        const sy = 0.88 + ((idx * 31) % 9) * 0.04;
        dummy.position.set(px, 0.08, pz);
        dummy.rotation.set(0, ((idx * 2.13) % 1) * Math.PI * 2, 0);
        dummy.scale.set(1, sy, 1);
        dummy.updateMatrix();
        instCanes.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(px, 0.08 + 2.35 * sy, pz);
        dummy.scale.set(0.95 + (idx % 3) * 0.08, sy, 0.95 + (idx % 3) * 0.08);
        dummy.updateMatrix();
        instLeaves.setMatrixAt(idx, dummy.matrix);
        idx++;
      }
    }
    instCanes.instanceMatrix.needsUpdate = true;
    instLeaves.instanceMatrix.needsUpdate = true;
    instCanes.computeBoundingSphere();
    instLeaves.computeBoundingSphere();
    group.add(instCanes, instLeaves);

    // Rustic low wooden fence framing the Sugarcane field (leaving any canal Naka entrance rail-free!)
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x8b6238, roughness: 0.92 });
    const postCountX = Math.max(4, Math.floor(w / 4.2));
    (
      [
        { side: 'north' as const, fz: -d * 0.5 - 0.1 },
        { side: 'south' as const, fz: d * 0.5 + 0.1 },
      ] as const
    ).forEach(({ side, fz }) => {
      const sideInlets = inlets.filter((nl) => nl.side === side);
      const railSegs = splitRanges(w * 0.5 + 0.1, sideInlets);
      railSegs.forEach(([s0, s1]) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(s1 - s0, 0.12, 0.12), fenceMat);
        rail.position.set((s0 + s1) * 0.5, 0.72, fz);
        group.add(rail);
      });
      for (let i = 0; i <= postCountX; i++) {
        const px = -w * 0.5 + (i / postCountX) * w;
        if (sideInlets.some((nl) => Math.abs(px - nl.offset) < nl.width * 0.5 + 0.35)) continue;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.95, 0.18), fenceMat);
        post.position.set(px, 0.48, fz);
        group.add(post);
      }
    });
  } else if (kind === 'kela') {
    // Kela (Banana Plantation): Ultra-realistic botanical banana trees with broad arching leaves,
    // heavy multi-hand curved banana bunches (varied sizes, ripe yellow, raw green, & yellow-green mix) + maroon mocha bud!
    const step = 3.6;
    const cols = Math.max(4, Math.floor((w - 2.0) / step));
    const rows = Math.max(4, Math.floor((d - 2.0) / step));

    // Curved V-trough banana frond with distinct upright petiole curve + graceful outer arch!
    const leafGeo = new THREE.PlaneGeometry(3.6, 1.55, 10, 2);
    const lp = leafGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < lp.count; i++) {
      const lx = lp.getX(i) + 1.8; // root at x = 0 inside trunk crown hub
      const ty = lp.getY(i);
      const t = Math.max(0, Math.min(1, lx / 3.6));
      // Natural banana V-trough upward fold from midrib
      const vCup = Math.abs(ty / 0.775) * 0.16 * Math.sin(t * Math.PI);
      // Rises gracefully from petiole (t=0..0.35), then arches smoothly downward toward tip!
      const arch = Math.sin(t * Math.PI * 0.76) * 0.78 - Math.pow(t, 2.2) * 0.96;
      lp.setXYZ(i, lx, arch + vCup, ty);
    }
    lp.needsUpdate = true;
    leafGeo.computeVertexNormals();
    leafGeo.computeBoundingSphere();

    // Sculpted curved botanical banana finger geometry (6-ribbed cross section + dark blossom tip)
    const buildBananaFingerGeo = (length: number, radius: number, ripenessMode: number, handRatio: number): THREE.BufferGeometry => {
      const segs = 6;
      const radSegs = 6;
      const pos: number[] = [];
      const col: number[] = [];
      const idx: number[] = [];
      const cA = new THREE.Color();
      const cGreen = new THREE.Color(0x5ea828);
      const cLime = new THREE.Color(0xa3d936);
      const cYellow = new THREE.Color(0xfacc15);
      const cGold = new THREE.Color(0xf59e0b);
      const cTip = new THREE.Color(0x3f2310);

      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        // Plump in middle, tapered cleanly at stem (t=0) and blossom tip (t=1)
        const profile = s === 0 ? 0.35 : s === segs ? 0.18 : Math.sin(Math.pow(t, 0.75) * Math.PI * 0.92) * 1.05 + 0.18;
        const r = radius * Math.max(0.15, profile);
        // Natural upward banana crescent curve!
        const cx = Math.sin(t * Math.PI * 0.68) * length * 0.28;
        const cy = -t * length;

        if (s === segs) {
          cA.copy(cTip);
        } else if (s === 0) {
          cA.setHex(0x657c2a);
        } else if (ripenessMode === 0) {
          // Ripe bright golden yellow with subtle warm blush
          cA.copy(cYellow).lerp(cGold, t * 0.35);
        } else if (ripenessMode === 1) {
          // Fresh raw orchard green
          cA.copy(cGreen).lerp(cLime, t * 0.45);
        } else {
          // Half-ripe Mix: upper hands yellower, lower hands & ridges greener!
          const mixT = Math.max(0, Math.min(1, 0.72 - handRatio * 0.55 + t * 0.25));
          cA.copy(cLime).lerp(cYellow, mixT);
        }

        for (let a = 0; a < radSegs; a++) {
          const ang = (a / radSegs) * Math.PI * 2;
          // Slight 5-6 angled banana ridge shading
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
      g.computeBoundingSphere();
      return g;
    };

    const pseudostemMat = new THREE.MeshStandardMaterial({
      color: 0x62853a,
      roughness: 0.86,
      metalness: 0.01,
      envMapIntensity: 0.12,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0xe4f0d4,
      map: getBananaLeafTex(),
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.84,
      metalness: 0.0,
      envMapIntensity: 0.11,
    });
    attachCropWindShader(leafMat, 0.32, 0.18, false, 1.2);

    const bananaFingerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.48,
      metalness: 0.02,
    });
    const stalkMat = new THREE.MeshStandardMaterial({ color: 0x4d7c22, roughness: 0.72 });
    const budMat = new THREE.MeshStandardMaterial({ color: 0x7f1d3a, roughness: 0.7 });

    const plantCount = cols * rows;
    const trunkBaseGeo = new THREE.CylinderGeometry(0.21, 0.31, 3.05, 8);
    trunkBaseGeo.translate(0, 1.525, 0);
    const stalkBaseGeo = new THREE.CylinderGeometry(0.052, 0.036, 1.0, 6);
    stalkBaseGeo.translate(0, -0.5, 0);
    const mochaBaseGeo = new THREE.ConeGeometry(0.11, 0.34, 8);
    mochaBaseGeo.rotateX(Math.PI);

    const instTrunks = new THREE.InstancedMesh(trunkBaseGeo, pseudostemMat, plantCount);
    const instLeaves = new THREE.InstancedMesh(leafGeo, leafMat, plantCount * 9);
    const instStalks = new THREE.InstancedMesh(stalkBaseGeo, stalkMat, plantCount);
    const instMochas = new THREE.InstancedMesh(mochaBaseGeo, budMat, plantCount);
    instTrunks.castShadow = true;
    instLeaves.castShadow = true;

    // 3 InstancedMeshes for curved banana fingers (Yellow, Green, Mixed Yellow-Green)
    const maxFingersPerBucket = plantCount * 28;
    const instFingerBuckets = [0, 1, 2].map(
      (rip) => new THREE.InstancedMesh(buildBananaFingerGeo(0.32, 0.05, rip, 0.5), bananaFingerMat, maxFingersPerBucket)
    );
    const bucketCounts = [0, 0, 0];

    const mPlant = new THREE.Matrix4();
    const mLocal = new THREE.Matrix4();
    const qTmp = new THREE.Quaternion();
    const eTmp = new THREE.Euler();
    const vPos = new THREE.Vector3();
    const vSc = new THREE.Vector3();

    let idx = 0;
    let leafIdx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = -w * 0.5 + 1.8 + c * step + Math.sin(idx * 7.1) * 0.32;
        const pz = -d * 0.5 + 1.8 + r * step + Math.cos(idx * 11.3) * 0.32;
        const sc = 0.88 + ((idx * 17) % 7) * 0.065;

        // 1. Trunk instance
        dummy.position.set(px, 0.08, pz);
        dummy.rotation.set(0, (idx * 0.7) % (Math.PI * 2), 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        instTrunks.setMatrixAt(idx, dummy.matrix);

        // 2. 9 radiating natural banana leaves (5 outer sweeping fronds + 4 upright upper center fronds!)
        for (let li = 0; li < 9; li++) {
          const isUpper = li >= 5;
          const yaw = isUpper
            ? ((li - 5) * Math.PI * 2) / 4 + idx * 0.65 + 0.35
            : (li * Math.PI * 2) / 5 + idx * 0.45;
          const tiltZ = isUpper ? 0.52 + (li % 2) * 0.1 : 0.1 + (li % 2) * 0.1;
          const lSc = sc * (isUpper ? 0.84 : 1.04);
          dummy.position.set(px, 0.08 + (isUpper ? 2.94 : 2.74) * sc, pz);
          dummy.rotation.set(0, yaw, tiltZ);
          dummy.scale.set(lSc, lSc, lSc);
          dummy.updateMatrix();
          instLeaves.setMatrixAt(leafIdx++, dummy.matrix);
        }

        // 3. Hanging Banana Bunch (varied bunch size + ripeness: Yellow, Green, or Mixed!)
        const bunchSizeMult = 0.78 + ((idx * 29) % 5) * 0.14;
        const ripenessMode = idx % 3;
        const handCount = 4 + (idx % 3);
        const hangAng = (idx * 1.9) % (Math.PI * 2);
        const bx = px + Math.cos(hangAng) * 0.46 * sc;
        const by = 0.08 + 2.25 * sc;
        const bz = pz + Math.sin(hangAng) * 0.46 * sc;
        const stalkLen = (0.36 + handCount * 0.2) * bunchSizeMult;

        dummy.position.set(bx, by, bz);
        dummy.rotation.set(0, -hangAng, 0);
        dummy.scale.set(bunchSizeMult, stalkLen, bunchSizeMult);
        dummy.updateMatrix();
        instStalks.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(bx, by - stalkLen - 0.14 * bunchSizeMult, bz);
        dummy.rotation.set(0, -hangAng, 0);
        dummy.scale.set(bunchSizeMult, bunchSizeMult, bunchSizeMult);
        dummy.updateMatrix();
        instMochas.setMatrixAt(idx, dummy.matrix);

        // Parent bunch transform
        mPlant.compose(
          vPos.set(bx, by, bz),
          qTmp.setFromEuler(eTmp.set(0, -hangAng, 0)),
          vSc.set(1, 1, 1)
        );

        for (let hIdx = 0; hIdx < handCount; hIdx++) {
          const hy = -0.14 - hIdx * 0.2 * bunchSizeMult;
          const handRotY = hIdx * 0.95;
          const handRip = ripenessMode === 2 ? (hIdx < 2 ? 0 : hIdx === 2 ? 2 : 1) : ripenessMode;
          const tierScale = hIdx < 2 ? 1.15 : hIdx < 4 ? 0.98 : 0.82;
          const fingersInHand = 6 + (hIdx < 2 ? 2 : 0);
          const fanArc = Math.PI * 1.28;

          for (let f = 0; f < fingersInHand; f++) {
            const frac = fingersInHand > 1 ? f / (fingersInHand - 1) - 0.5 : 0;
            const fYaw = frac * fanArc + handRotY;
            const fScale = bunchSizeMult * tierScale * (0.86 + ((f + hIdx + idx) % 4) * 0.1);
            const lx = Math.cos(fYaw) * 0.09;
            const lz = Math.sin(fYaw) * 0.09;
            mLocal.compose(
              vPos.set(lx, hy, lz),
              qTmp.setFromEuler(eTmp.set(0, -fYaw, 0.24 + Math.abs(frac) * 0.16)),
              vSc.set(fScale, fScale, fScale)
            );
            mLocal.premultiply(mPlant);
            const bCount = bucketCounts[handRip];
            if (bCount < maxFingersPerBucket) {
              instFingerBuckets[handRip].setMatrixAt(bCount, mLocal);
              bucketCounts[handRip] = bCount + 1;
            }
          }
        }
        idx++;
      }
    }

    instTrunks.instanceMatrix.needsUpdate = true;
    instLeaves.instanceMatrix.needsUpdate = true;
    instStalks.instanceMatrix.needsUpdate = true;
    instMochas.instanceMatrix.needsUpdate = true;
    instTrunks.computeBoundingSphere();
    instLeaves.computeBoundingSphere();
    instStalks.computeBoundingSphere();
    instMochas.computeBoundingSphere();
    group.add(instTrunks, instLeaves, instStalks, instMochas);

    instFingerBuckets.forEach((instF, ri) => {
      instF.count = bucketCounts[ri];
      if (instF.count > 0) {
        instF.instanceMatrix.needsUpdate = true;
        instF.computeBoundingSphere();
        group.add(instF);
      }
    });
  }

  // 4. Rustic Desi Scarecrow (Bijuka) in Sarson / Gehu / Makka fields
  if (kind === 'sarson' || kind === 'makka' || kind === 'gehu') {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.95 });
    const shirtMat = new THREE.MeshStandardMaterial({
      color: kind === 'sarson' ? 0xdc2626 : kind === 'makka' ? 0x2563eb : 0x16a34a,
      roughness: 0.9,
    });
    const potMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.75, 6), poleMat);
    post.position.set(0, 1.38, 0);
    post.castShadow = true;
    const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.0, 6), poleMat);
    cross.rotation.z = Math.PI / 2;
    cross.position.set(0, 2.15, 0);
    const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.95, 0.35), shirtMat);
    shirt.position.set(0, 2.02, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 9, 8), potMat);
    head.position.set(0, 2.76, 0);
    group.add(post, cross, shirt, head);
  }

  // 5. Rustic Wooden Field Signboard matching the Reference Sheet (main fields only)
  if (w >= 18 && d >= 16) {
    const signMeta: Record<RealisticCropKind, [string, string]> = {
      dhan: ['Dhan', '(Rice)'],
      gehu: ['Gehu', '(Wheat)'],
      ganna: ['Ekh', '(Sugarcane)'],
      makka: ['Makka', '(Corn)'],
      sarson: ['Sarso', '(Mustard)'],
      kela: ['Kela', '(Banana)'],
    };
    const [title, subtitle] = signMeta[kind];
    const sign = createCropFieldSign(title, subtitle);
    sign.position.set(-w * 0.28, 0.05, d * 0.5 + 0.85);
    group.add(sign);
  }

  return group;
}
