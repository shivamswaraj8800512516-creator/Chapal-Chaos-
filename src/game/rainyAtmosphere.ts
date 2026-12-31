/**
 * Lively Muddy Indian Rainy-Season Atmosphere (Rainy Map ONLY)
 * - Irregular wet mud patches with puddles & muddy footprints (CanvasTexture alpha blobs)
 * - Instanced raindrop puddle ripple rings & ground splash bursts around the player
 * - Colorful multi-panel InstancedMesh NPC umbrellas precisely locked to right-hand bone
 * - Natural monsoon wind gusts (umbrellas wobble, tilt & occasionally invert humorously!)
 * - Android-optimized: only 3 umbrella draw calls + 2 splash/ripple draw calls
 */

import * as THREE from 'three';
import { GraphicsQuality, GRAPHICS_PRESETS } from './graphicsQuality';
import {
  distanceToNearestVillageRoad,
  VILLAGE_BAZAAR,
  VILLAGE_LAKE,
} from './villageLayout';

export interface MudPatchSpec {
  x: number;
  z: number;
  r: number;
  hasPuddle: boolean;
}

export interface RippleSlot {
  x: number;
  z: number;
  age: number;
  life: number;
  maxScale: number;
  isSplash: boolean;
}

export interface RainyAtmosphereHandle {
  mudPatches: MudPatchSpec[];
  umbrellaShafts: THREE.InstancedMesh;
  umbrellaCanopies: THREE.InstancedMesh;
  umbrellaTips: THREE.InstancedMesh;
  hasUmbrella: boolean[];
  isCarefulNpc: boolean[];
  canopyColors: number[];
  umbrellaInvertTimers: number[];
  rippleInst: THREE.InstancedMesh;
  splashInst: THREE.InstancedMesh;
  ripples: RippleSlot[];
  splashes: RippleSlot[];
  gustStrength: number;
  gustAngle: number;
  gustClock: number;
  clock: number;
  mudReactCooldown: number[];
}

const _d = new THREE.Object3D();
const _c = new THREE.Color();
const _upVec = new THREE.Vector3();

// Vibrant Indian rainy-day umbrella palette
const UMBRELLA_PALETTE = [
  0xdc2626, // Sindoori Red
  0x0284c7, // Monsoon Blue
  0xf59e0b, // Saffron Yellow
  0x16a34a, // Parrot Green
  0xdb2777, // Festive Pink
  0x7c3aed, // Royal Violet
  0xea580c, // Bright Orange
  0x0d9488, // Teal
  0x1e3a8a, // Classic Navy
];

export const RAINY_MUD_DIALOGUES = [
  'Arre kichad!',
  'Meri nayi chappal!',
  'Chhapak! Poora bheeg gaya!',
  'Baap re kitna kichad hai!',
  'Dheere chalo phisal jaoge!',
  'Pant kharab ho gayi!',
];

export const RAINY_WIND_DIALOGUES = [
  'Arre chhata ulat gaya!',
  'Hawa ne chhata udha diya!',
  'Pakdo chhata pakdo!',
  'Toofan aa gaya re!',
];

// Procedural irregular organic mud + puddle + footprint texture
let _mudTexCache: THREE.CanvasTexture[] | null = null;
function getMudBlobTextures(): THREE.CanvasTexture[] {
  if (_mudTexCache) return _mudTexCache;
  _mudTexCache = [0, 1, 2].map((seed) => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 256);

    const rng = (n: number) => {
      const s = Math.sin((seed + 1) * 91.7 + n * 47.3) * 43758.5453;
      return s - Math.floor(s);
    };

    // Irregular overlapping wet mud lobes
    ctx.save();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rng(i) * 0.4;
      const dist = i < 3 ? rng(i + 20) * 18 : 26 + rng(i + 40) * 42;
      const cx = 128 + Math.cos(a) * dist;
      const cy = 128 + Math.sin(a) * dist;
      const rad = i < 3 ? 52 + rng(i + 60) * 20 : 28 + rng(i + 80) * 28;
      const g = ctx.createRadialGradient(cx, cy, rad * 0.15, cx, cy, rad);
      g.addColorStop(0, 'rgba(66, 42, 24, 0.92)');
      g.addColorStop(0.65, 'rgba(84, 54, 30, 0.72)');
      g.addColorStop(1, 'rgba(60, 38, 22, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle glossy dark rain-puddle pools inside the mud patch
    for (let p = 0; p < 2; p++) {
      const px = 112 + (rng(p + 110) - 0.5) * 48;
      const py = 118 + (rng(p + 120) - 0.5) * 46;
      const rx = 26 + rng(p + 130) * 22;
      const ry = 18 + rng(p + 140) * 16;
      const pg = ctx.createRadialGradient(px, py, 4, px, py, rx);
      pg.addColorStop(0, 'rgba(54, 82, 96, 0.85)');
      pg.addColorStop(0.7, 'rgba(42, 66, 78, 0.55)');
      pg.addColorStop(1, 'rgba(42, 66, 78, 0)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, rng(p + 150) * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Muddy footprints along outer rim
    ctx.fillStyle = 'rgba(38, 22, 12, 0.55)';
    for (let f = 0; f < 5; f++) {
      const fx = 72 + f * 24 + (f % 2) * 6;
      const fy = 158 - f * 18 + (f % 2) * 10;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(-0.6 + (f % 2) * 0.25);
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.5, 9.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, 11.5, 3.8, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
  return _mudTexCache;
}

// Radial striped umbrella canopy texture for vibrant multi-panel Indian designs
let _umbrellaCanopyTex: THREE.CanvasTexture | null = null;
function getUmbrellaCanopyTexture(): THREE.CanvasTexture {
  if (_umbrellaCanopyTex) return _umbrellaCanopyTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const panels = 8;
  for (let i = 0; i < panels; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#d9d9d9';
    ctx.fillRect((i * 256) / panels, 0, 256 / panels, 128);
  }
  // Crisp scalloped dark seam lines + white outer trim border
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 3;
  for (let i = 0; i < panels; i++) {
    const x = (i * 256) / panels;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  ctx.fillRect(0, 112, 256, 16);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _umbrellaCanopyTex = tex;
  return tex;
}

export function buildRainyMudPatches(
  scene: THREE.Scene,
  quality: GraphicsQuality
): MudPatchSpec[] {
  const textures = getMudBlobTextures();
  const mats = textures.map(
    (map) =>
      new THREE.MeshStandardMaterial({
        map,
        transparent: true,
        opacity: 0.94,
        roughness: 0.24,
        metalness: 0.14,
        envMapIntensity: 0.72,
        depthWrite: false,
      })
  );

  const count = quality === 'low' ? 32 : quality === 'medium' ? 46 : 58;
  const patches: MudPatchSpec[] = [];
  const geo = new THREE.PlaneGeometry(1, 1);

  for (let attempt = 0; attempt < count * 5 && patches.length < count; attempt++) {
    const x = (Math.sin(attempt * 12.9898) * 43758.5453 % 1) * 145;
    const z = (Math.cos(attempt * 78.233) * 12345.6789 % 1) * 145;
    // Skip right on top of the deep lake
    const ldx = (x - VILLAGE_LAKE.x) / (VILLAGE_LAKE.rx + 4);
    const ldz = (z - VILLAGE_LAKE.z) / (VILLAGE_LAKE.rz + 4);
    if (ldx * ldx + ldz * ldz < 1) continue;

    // Encourage patches along roadsides & walking areas, and avoid overlapping the center of Bazaar stalls
    const dRoad = distanceToNearestVillageRoad(x, z);
    if (Math.abs(x - VILLAGE_BAZAAR.x) < 12 && Math.abs(z - VILLAGE_BAZAAR.z) < 9) continue;
    if (dRoad < -0.35) continue; // Keep center khanja brickwork visible; pool rain mud along edges/ditches

    const tooClose = patches.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 6.5);
    if (tooClose) continue;

    const r = 3.2 + (attempt % 5) * 0.95;
    const mesh = new THREE.Mesh(geo, mats[attempt % mats.length]);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = (attempt * 1.37) % (Math.PI * 2);
    mesh.scale.set(r * 2.1, r * (1.7 + (attempt % 3) * 0.25), 1);
    mesh.position.set(x, dRoad < 1.2 ? 0.175 : 0.085, z);
    mesh.renderOrder = 3;
    scene.add(mesh);

    patches.push({ x, z, r, hasPuddle: attempt % 2 === 0 });

    // Reflective real-time rainwater puddle pool sitting cleanly on major mud patches!
    if (attempt % 2 === 0) {
      const puddleW = r * (1.28 + (attempt % 3) * 0.16);
      const puddleH = r * (1.02 + ((attempt + 1) % 3) * 0.14);
      const puddle = new THREE.Mesh(
        new THREE.CircleGeometry(1, 20),
        new THREE.MeshStandardMaterial({
          color: 0x1e404d,
          roughness: 0.06,
          metalness: 0.35,
          transparent: true,
          opacity: 0.86,
          depthWrite: false,
        })
      );
      puddle.rotation.x = -Math.PI / 2;
      puddle.rotation.z = (attempt * 1.37) % (Math.PI * 2);
      puddle.scale.set(puddleW, puddleH, 1);
      puddle.position.set(x, dRoad < 1.2 ? 0.181 : 0.095, z);
      puddle.renderOrder = 4;
      puddle.userData.isWaterSurface = true;
      puddle.userData.waterStyle = 'puddle';
      scene.add(puddle);
    }
  }

  // Add subtle wet roadside mud puddles right near the Bazaar & Chaupal entry walkways
  [
    { x: -16, z: 26, r: 3.8 },
    { x: 18, z: 16, r: 3.5 },
    { x: -28, z: 18, r: 4.1 },
    { x: 24, z: -20, r: 3.6 },
    { x: -42, z: -12, r: 4.2 },
    { x: 42, z: -18, r: 3.8 },
    { x: 0, z: 10, r: 4.4 },
    { x: -10, z: -16, r: 3.9 },
    { x: 12, z: -4, r: 3.6 },
    { x: 34, z: 22, r: 4.0 },
  ].forEach((sp, i) => {
    const m = new THREE.Mesh(geo, mats[i % mats.length]);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = i * 1.1;
    m.scale.set(sp.r * 2.1, sp.r * 1.8, 1);
    m.position.set(sp.x, 0.174, sp.z);
    m.renderOrder = 3;
    scene.add(m);

    // Mirror-reflective roadside puddle surface over mud hollow
    const puddle = new THREE.Mesh(
      new THREE.CircleGeometry(1, 22),
      new THREE.MeshStandardMaterial({
        color: 0x1d3f4c,
        roughness: 0.06,
        metalness: 0.35,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      })
    );
    puddle.rotation.x = -Math.PI / 2;
    puddle.rotation.z = i * 1.1;
    puddle.scale.set(sp.r * 1.32, sp.r * 1.06, 1);
    puddle.position.set(sp.x, 0.181, sp.z);
    puddle.renderOrder = 4;
    puddle.userData.isWaterSurface = true;
    puddle.userData.waterStyle = 'puddle';
    scene.add(puddle);

    patches.push({ x: sp.x, z: sp.z, r: sp.r, hasPuddle: true });
  });

  return patches;
}

export function createRainyAtmosphere(
  scene: THREE.Scene,
  crowdCount: number,
  quality: GraphicsQuality
): RainyAtmosphereHandle {
  const mudPatches = buildRainyMudPatches(scene, quality);

  // 3 InstancedMesh layers for ALL colorful NPC umbrellas (only 3 draw calls total!)
  const shaftGeo = new THREE.CylinderGeometry(0.032, 0.032, 1.55, 5);
  shaftGeo.translate(0, 0.775, 0); // Origin right at the NPC hand grip!
  const shaftMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.5 });
  const umbrellaShafts = new THREE.InstancedMesh(shaftGeo, shaftMat, crowdCount);

  const canopyGeo = new THREE.ConeGeometry(1.08, 0.44, 10, 1, false);
  canopyGeo.translate(0, 1.48, 0); // Mounted near top of shaft above head!
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getUmbrellaCanopyTexture(),
    roughness: 0.42,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const umbrellaCanopies = new THREE.InstancedMesh(canopyGeo, canopyMat, crowdCount);

  const tipGeo = new THREE.ConeGeometry(0.06, 0.18, 6);
  tipGeo.translate(0, 1.75, 0);
  const tipMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.65 });
  const umbrellaTips = new THREE.InstancedMesh(tipGeo, tipMat, crowdCount);

  [umbrellaShafts, umbrellaCanopies, umbrellaTips].forEach((m) => {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.castShadow = quality !== 'low';
    scene.add(m);
  });

  const hasUmbrella: boolean[] = [];
  const isCarefulNpc: boolean[] = [];
  const canopyColors: number[] = [];
  const umbrellaInvertTimers: number[] = [];
  const mudReactCooldown: number[] = [];

  for (let i = 0; i < crowdCount; i++) {
    const carries = i % 10 < 6 || i % 7 === 0; // ~66% carry umbrellas, ~34% walk bare-headed!
    hasUmbrella.push(carries);
    isCarefulNpc.push(i % 3 === 0);
    const colHex = UMBRELLA_PALETTE[i % UMBRELLA_PALETTE.length];
    canopyColors.push(colHex);
    umbrellaInvertTimers.push(0);
    mudReactCooldown.push(0);
    _c.setHex(colHex);
    umbrellaCanopies.setColorAt(i, _c);
  }
  if (umbrellaCanopies.instanceColor) umbrellaCanopies.instanceColor.needsUpdate = true;

  // Instanced raindrop puddle ripples & ground splash bursts (Android-friendly!)
  const pScale = GRAPHICS_PRESETS[quality].foliageMultiplier;
  const rippleCount = Math.max(18, Math.round(44 * pScale));
  const splashCount = Math.max(14, Math.round(30 * pScale));

  const rippleGeo = new THREE.RingGeometry(0.22, 0.29, 16);
  rippleGeo.rotateX(-Math.PI / 2);
  const rippleMat = new THREE.MeshBasicMaterial({
    color: 0xcbe4f5,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rippleInst = new THREE.InstancedMesh(rippleGeo, rippleMat, rippleCount);
  rippleInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rippleInst.frustumCulled = false;
  scene.add(rippleInst);

  // Delicate open raindrop splash crown instead of chunky solid cones
  const splashGeo = new THREE.CylinderGeometry(0.16, 0.04, 0.15, 7, 1, true);
  splashGeo.translate(0, 0.075, 0);
  const splashMat = new THREE.MeshBasicMaterial({
    color: 0xd6ecfa,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const splashInst = new THREE.InstancedMesh(splashGeo, splashMat, splashCount);
  splashInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  splashInst.frustumCulled = false;
  scene.add(splashInst);

  const ripples: RippleSlot[] = Array.from({ length: rippleCount }, (_, i) => ({
    x: (Math.random() - 0.5) * 60,
    z: (Math.random() - 0.5) * 60,
    age: (i / rippleCount) * 0.85,
    life: 0.72 + Math.random() * 0.35,
    maxScale: 1.0 + Math.random() * 0.9,
    isSplash: false,
  }));

  const splashes: RippleSlot[] = Array.from({ length: splashCount }, (_, i) => ({
    x: (Math.random() - 0.5) * 52,
    z: (Math.random() - 0.5) * 52,
    age: (i / splashCount) * 0.4,
    life: 0.32 + Math.random() * 0.16,
    maxScale: 0.7 + Math.random() * 0.65,
    isSplash: true,
  }));

  return {
    mudPatches,
    umbrellaShafts,
    umbrellaCanopies,
    umbrellaTips,
    hasUmbrella,
    isCarefulNpc,
    canopyColors,
    umbrellaInvertTimers,
    rippleInst,
    splashInst,
    ripples,
    splashes,
    gustStrength: 0,
    gustAngle: 0.45,
    gustClock: 0,
    clock: 0,
    mudReactCooldown,
  };
}

// Sync one NPC umbrella exactly to their right-hand position, facing angle & wind wobble!
export function setNpcUmbrellaMatrix(
  atm: RainyAtmosphereHandle,
  idx: number,
  x: number,
  bobY: number,
  z: number,
  rotY: number,
  walkCycle: number,
  isAngry: boolean
): void {
  if (!atm.hasUmbrella[idx]) {
    _d.position.set(0, -60, 0);
    _d.scale.set(0.001, 0.001, 0.001);
    _d.updateMatrix();
    atm.umbrellaShafts.setMatrixAt(idx, _d.matrix);
    atm.umbrellaCanopies.setMatrixAt(idx, _d.matrix);
    atm.umbrellaTips.setMatrixAt(idx, _d.matrix);
    return;
  }

  const sinR = Math.sin(rotY);
  const cosR = Math.cos(rotY);
  // Hand anchor matches GameWorld.syncCrowdMatrices right-arm position cleanly!
  const handX = x + cosR * 0.44 + sinR * 0.12;
  const handZ = z - sinR * 0.44 + cosR * 0.12;
  const handY = bobY + (isAngry ? 1.48 : 1.18);

  // Subtle walking bounce + strong-wind monsoon tilt/wobble
  const wob = Math.sin(walkCycle * 1.1 + idx) * (0.06 + atm.gustStrength * 0.18);
  const tiltX = isAngry ? -0.45 : atm.gustStrength * 0.42 * Math.cos(atm.gustAngle - rotY) + wob * 0.5;
  const tiltZ = isAngry ? 0.25 : atm.gustStrength * 0.36 * Math.sin(atm.gustAngle - rotY) - wob;

  _d.position.set(handX, handY, handZ);
  _d.rotation.set(tiltX, rotY, tiltZ);
  _d.scale.set(1, 1, 1);
  _d.updateMatrix();
  atm.umbrellaShafts.setMatrixAt(idx, _d.matrix);
  atm.umbrellaTips.setMatrixAt(idx, _d.matrix);

  // Hilarious wind-inverted umbrella cone when gust flips it inside-out!
  const inverted = atm.umbrellaInvertTimers[idx] > 0;
  if (inverted) {
    _upVec.set(0, 2.96, 0).applyEuler(_d.rotation);
    _d.scale.set(1.06, -1.0, 1.06);
    _d.position.set(handX + _upVec.x, handY + _upVec.y, handZ + _upVec.z);
    _d.updateMatrix();
  }
  atm.umbrellaCanopies.setMatrixAt(idx, _d.matrix);
}

export function commitUmbrellaMatrices(atm: RainyAtmosphereHandle): void {
  atm.umbrellaShafts.instanceMatrix.needsUpdate = true;
  atm.umbrellaCanopies.instanceMatrix.needsUpdate = true;
  atm.umbrellaTips.instanceMatrix.needsUpdate = true;
}

export function updateRainyAtmosphere(
  atm: RainyAtmosphereHandle,
  dt: number,
  playerX: number,
  playerZ: number
): void {
  atm.clock += dt;
  atm.gustClock += dt;

  // Periodic natural monsoon wind gusts (~every 14 seconds)
  const gCycle = atm.gustClock % 14;
  if (gCycle > 9.5 && gCycle < 13.0) {
    const t = (gCycle - 9.5) / 3.5;
    atm.gustStrength = Math.sin(t * Math.PI);
  } else {
    atm.gustStrength = Math.max(0, atm.gustStrength - dt * 1.8);
  }

  for (let i = 0; i < atm.umbrellaInvertTimers.length; i++) {
    if (atm.umbrellaInvertTimers[i] > 0) atm.umbrellaInvertTimers[i] -= dt;
    if (atm.mudReactCooldown[i] > 0) atm.mudReactCooldown[i] -= dt;
  }

  // Update raindrop puddle ripples around the player & mud patches
  for (let i = 0; i < atm.ripples.length; i++) {
    const rp = atm.ripples[i];
    rp.age += dt;
    if (rp.age >= rp.life) {
      rp.age = 0;
      if (atm.mudPatches.length > 0 && i % 2 === 0) {
        const mp = atm.mudPatches[(i + Math.floor(atm.clock * 7)) % atm.mudPatches.length];
        rp.x = mp.x + (Math.random() - 0.5) * mp.r * 1.3;
        rp.z = mp.z + (Math.random() - 0.5) * mp.r * 1.3;
      } else {
        rp.x = playerX + (Math.random() - 0.5) * 62;
        rp.z = playerZ + (Math.random() - 0.5) * 62;
      }
      rp.life = 0.65 + Math.random() * 0.35;
      rp.maxScale = 0.9 + Math.random() * 0.85;
    }
    const p = rp.age / rp.life;
    const sc = 0.25 + p * rp.maxScale;
    _d.position.set(rp.x, 0.185, rp.z);
    _d.rotation.set(0, 0, 0);
    _d.scale.set(sc, 1, sc);
    _d.updateMatrix();
    atm.rippleInst.setMatrixAt(i, _d.matrix);
  }
  atm.rippleInst.instanceMatrix.needsUpdate = true;

  // Update tiny ground raindrop splash bursts around the player
  for (let i = 0; i < atm.splashes.length; i++) {
    const sp = atm.splashes[i];
    sp.age += dt;
    if (sp.age >= sp.life) {
      sp.age = 0;
      sp.x = playerX + (Math.random() - 0.5) * 52;
      sp.z = playerZ + (Math.random() - 0.5) * 52;
      sp.life = 0.28 + Math.random() * 0.14;
    }
    const p = sp.age / sp.life;
    const h = Math.sin(p * Math.PI) * sp.maxScale;
    _d.position.set(sp.x, 0.12, sp.z);
    _d.rotation.set(0, i * 1.2, 0);
    _d.scale.set(0.5 + p * 0.8, Math.max(0.01, h), 0.5 + p * 0.8);
    _d.updateMatrix();
    atm.splashInst.setMatrixAt(i, _d.matrix);
  }
  atm.splashInst.instanceMatrix.needsUpdate = true;
}
