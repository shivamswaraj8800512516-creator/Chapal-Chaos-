/**
 * Rich Procedural Indian City Details & Living World Population
 * - Street shops: Pan Shop, Sabzi Thela Cart, Food/Chaat Stall, Kirana/Bakery Storefront
 * - Civic landmarks: City Bus Stop, Animated Tiered Fountain, Neighborhood Park
 * - Traffic infrastructure: Cycling Traffic Signals, Yellow-Black Road Dividers, Signboards, Electric Poles
 * - Instanced street furniture: Benches, Paired Swachh Dustbins, Bollards, Planter Shrubs, Curb Details
 * - Ambient living city activities: Chatting NPC groups, Stall Vendors, Zebra-Crossing Pedestrians
 * - Android-optimized: Shared materials, InstancedMesh batches, and spatial distance culling
 */

import * as THREE from 'three';
import { GraphicsQuality, GRAPHICS_PRESETS } from './graphicsQuality';
import {
  createBagichaEntranceSign,
  createFruitTree,
  createRealFlowerPetalMaterial,
  createRealShrubLeafMaterial,
  getGrassPBR,
  getPaverPBR,
  getPlasterPBR,
  getRealMultiPetalFlowerGeometry,
  getRealShrubLeafGeometry,
} from './proceduralModels';
import { buildRealisticDog } from './realisticAnimals';

export interface TrafficSignalHandle {
  redMat: THREE.MeshStandardMaterial;
  yellowMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
  axis: 'ns' | 'ew';
}

export interface CrossingPedestrian {
  group: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  armL: THREE.Mesh;
  armR: THREE.Mesh;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  phase: number;
  speed: number;
  axis: 'ns' | 'ew';
}

export interface AmbientNpcHandle {
  group: THREE.Group;
  head: THREE.Mesh;
  armR: THREE.Mesh;
  phase: number;
  kind: 'chat' | 'vendor' | 'wait';
}

export interface FountainJetHandle {
  ring: THREE.Mesh;
  jets: THREE.Mesh[];
  phase: number;
}

export interface CityWorldActivity {
  signals: TrafficSignalHandle[];
  pedestrians: CrossingPedestrian[];
  ambientNpcs: AmbientNpcHandle[];
  fountains: FountainJetHandle[];
  swingPivots: Array<{ pivot: THREE.Object3D; phase: number }>;
  dogTails: Array<{ tail: THREE.Object3D; head: THREE.Object3D; phase: number }>;
  cullGroups: Array<{ group: THREE.Group; x: number; z: number; maxDist: number }>;
  signalClock: number;
  animClock: number;
  cullTick: number;
}

export interface CityObstacleReg {
  (x: number, z: number, radius: number, maxY: number): void;
}

// ---------------------------------------------------------------------------
// Geometry & Road Clearance Helpers (Preserves EVERY road & roundabout clear!)
// ---------------------------------------------------------------------------
export function isClearOfCityRoads(x: number, z: number, pad: number = 1.6): boolean {
  const ax = Math.abs(x);
  const az = Math.abs(z);

  // Central Chowk roundabout + island (inner island handled explicitly by caller)
  if (Math.hypot(x, z) < 25.8 + pad) return false;

  // 4 Secondary roundabouts at (±64, ±64)
  const rbs = [
    [-64, -64],
    [64, -64],
    [-64, 64],
    [64, 64],
  ];
  for (let i = 0; i < rbs.length; i++) {
    if (Math.hypot(x - rbs[i][0], z - rbs[i][1]) < 13.8 + pad) return false;
  }

  // Main avenues (width 14 => ±7)
  if (ax < 7.5 + pad || az < 7.5 + pad) return false;

  // Secondary avenues (width 10 => ±5 around ±64)
  if (Math.abs(ax - 64) < 5.5 + pad || Math.abs(az - 64) < 5.5 + pad) return false;

  // Outer perimeter avenue (width 9 => ±4.5 around ±114)
  if (Math.abs(ax - 114) < 5.0 + pad || Math.abs(az - 114) < 5.0 + pad) return false;

  // Keep inside perimeter road ring
  if (ax > 108 || az > 108) return false;

  return true;
}

// Cached CanvasTexture Signboards (zero duplicate GPU textures)
const _signCache = new Map<string, THREE.CanvasTexture>();
function makeSignTexture(
  text: string,
  bgHex: string,
  fgHex: string,
  borderHex: string = '#fbbf24',
  subText?: string
): THREE.CanvasTexture {
  const key = `${text}|${bgHex}|${fgHex}|${borderHex}|${subText || ''}`;
  const cached = _signCache.get(key);
  if (cached) return cached;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 250, 58);
  ctx.fillStyle = fgHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (subText) {
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText(text, 128, 24);
    ctx.font = 'bold 13px sans-serif';
    ctx.globalAlpha = 0.88;
    ctx.fillText(subText, 128, 46);
    ctx.globalAlpha = 1;
  } else {
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(text, 128, 33);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _signCache.set(key, tex);
  return tex;
}

// Shared lightweight PBR materials
const _m = {
  metalDark: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.65 }),
  poleGrey: new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.78, metalness: 0.18 }),
  concrete: new THREE.MeshStandardMaterial({ color: 0xb8bec6, roughness: 0.9, metalness: 0.02 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.88 }),
  woodLight: new THREE.MeshStandardMaterial({ color: 0xb57c44, roughness: 0.85 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.34, metalness: 0.72 }),
  grass: new THREE.MeshStandardMaterial({ color: 0x2f7d32, roughness: 0.9 }),
  grassAlt: new THREE.MeshStandardMaterial({ color: 0x3f8f3d, roughness: 0.88 }),
  sandstone: new THREE.MeshStandardMaterial({ color: 0xd1b38e, roughness: 0.86 }),
  yellowPaint: new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.62 }),
  blackPaint: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 }),
  greenBin: new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.58 }),
  blueBin: new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.58 }),
  awningRed: new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.78 }),
  awningGreen: new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.78 }),
  awningBlue: new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.78 }),
  awningOrange: new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.78 }),
  skinColors: [0xd9a074, 0xc68658, 0xb57245, 0xe0b08a],
  kurtaColors: [0x2563eb, 0xdc2626, 0x059669, 0xd97706, 0x7c3aed, 0x0891b2, 0xe11d48, 0x4f46e5, 0xca8a04],
};

// ---------------------------------------------------------------------------
// 1. Authentic Indian Street Shops & Food Stalls
// ---------------------------------------------------------------------------
export function createPanShop(label: string = 'RAJU PAAN BHANDAR'): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.3, 1.9), new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.82 }));
  base.position.y = 1.15;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  // Open counter bay
  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.14, 0.8), _m.woodLight);
  counter.position.set(0, 1.02, 0.92);
  g.add(counter);

  // Inner dark recess
  const inside = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.05, 0.12), _m.blackPaint);
  inside.position.set(0, 1.62, 0.92);
  g.add(inside);

  // Hanging colorful snack sachets along window frame
  const sachetCols = [0xfacc15, 0xef4444, 0x22c55e, 0x38bdf8, 0xf97316];
  for (let i = 0; i < 6; i++) {
    const bag = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.28, 0.06),
      new THREE.MeshStandardMaterial({ color: sachetCols[i % sachetCols.length], roughness: 0.55 })
    );
    bag.position.set(-0.78 + i * 0.31, 1.88, 1.04);
    g.add(bag);
  }

  // Green & gold betel jars on counter
  for (let j = 0; j < 3; j++) {
    const jar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.26, 8),
      new THREE.MeshStandardMaterial({ color: j === 1 ? 0x16a34a : 0xd97706, roughness: 0.35 })
    );
    jar.position.set(-0.55 + j * 0.55, 1.21, 1.02);
    g.add(jar);
  }

  // Slanted striped awning
  const awning = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.12, 1.25), _m.awningGreen);
  awning.position.set(0, 2.38, 0.98);
  awning.rotation.x = 0.28;
  awning.castShadow = true;
  g.add(awning);

  // Hand-painted Paan signboard
  const signMat = new THREE.MeshStandardMaterial({
    map: makeSignTexture(label, '#14532d', '#fef08a', '#f59e0b', 'Meetha Paan · Masala'),
    roughness: 0.65,
  });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.56, 0.1), signMat);
  sign.position.set(0, 2.84, 0.98);
  g.add(sign);

  return g;
}

export function createSabziCart(hasUmbrella: boolean = true): THREE.Group {
  const g = new THREE.Group();

  // Wooden flatbed cart body
  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.28, 1.4), _m.wood);
  bed.position.y = 0.88;
  bed.castShadow = true;
  bed.receiveShadow = true;
  g.add(bed);

  // Side rails
  const railGeo = new THREE.BoxGeometry(2.46, 0.14, 0.1);
  [-0.68, 0.68].forEach((rz) => {
    const rail = new THREE.Mesh(railGeo, _m.woodLight);
    rail.position.set(0, 1.06, rz);
    g.add(rail);
  });

  // 4 Spoked wooden cart wheels
  const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.12, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  [
    [-0.95, 0.4, 0.72],
    [0.95, 0.4, 0.72],
    [-0.95, 0.4, -0.72],
    [0.95, 0.4, -0.72],
  ].forEach(([wx, wy, wz]) => {
    const w = new THREE.Mesh(wheelGeo, _m.metalDark);
    w.position.set(wx, wy, wz);
    w.castShadow = true;
    g.add(w);
  });

  // Fresh colorful Indian vegetable piles!
  const piles = [
    { x: -0.75, z: -0.22, col: 0xdc2626, r: 0.28 }, // Tomatoes
    { x: -0.22, z: -0.24, col: 0x16a34a, r: 0.3 },  // Cabbage / Spinach
    { x: 0.32, z: -0.22, col: 0xf97316, r: 0.26 },  // Carrots
    { x: 0.82, z: -0.2, col: 0x7e22ce, r: 0.25 },   // Brinjal
    { x: -0.58, z: 0.28, col: 0xfacc15, r: 0.26 },  // Lemons / Bananas
    { x: 0.05, z: 0.28, col: 0xa16207, r: 0.28 },   // Potatoes
    { x: 0.65, z: 0.28, col: 0x84cc16, r: 0.25 },   // Bhindi / Mirchi
  ];
  const pileGeo = new THREE.DodecahedronGeometry(0.28, 0);
  piles.forEach((p) => {
    const m = new THREE.Mesh(
      pileGeo,
      new THREE.MeshStandardMaterial({ color: p.col, roughness: 0.78 })
    );
    m.scale.set(p.r / 0.26, 0.72, p.r / 0.26);
    m.position.set(p.x, 1.12, p.z);
    g.add(m);
  });

  // Push handles
  [-0.5, 0.5].forEach((hz) => {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.08, 0.08), _m.woodLight);
    h.position.set(1.45, 0.94, hz);
    g.add(h);
  });

  // Optional colorful street umbrella
  if (hasUmbrella) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 2.35, 6), _m.steel);
    pole.position.set(0, 1.95, 0);
    g.add(pole);
    const umb = new THREE.Mesh(
      new THREE.ConeGeometry(1.75, 0.58, 8),
      Math.random() > 0.5 ? _m.awningBlue : _m.awningRed
    );
    umb.position.set(0, 3.05, 0);
    umb.castShadow = true;
    g.add(umb);
  }

  return g;
}

export function createFoodStall(
  title: string = 'SHARMA CHAAT',
  sub: string = 'Golgappa · Tikki',
  awningMat: THREE.Material = _m.awningOrange,
  isLit: boolean = false
): THREE.Group {
  const g = new THREE.Group();

  // Lower painted body
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 1.05, 1.85),
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.78 })
  );
  base.position.y = 0.525;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  // Stainless steel counter
  const top = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.12, 1.98), _m.steel);
  top.position.y = 1.08;
  g.add(top);

  // Steel pots / chafing trays
  for (let i = 0; i < 3; i++) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.22, 10), _m.steel);
    pot.position.set(-0.95 + i * 0.95, 1.24, 0.15);
    g.add(pot);
    const food = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.05, 10),
      new THREE.MeshStandardMaterial({ color: i === 0 ? 0xf59e0b : i === 1 ? 0xdc2626 : 0x16a34a, roughness: 0.6 })
    );
    food.position.set(-0.95 + i * 0.95, 1.35, 0.15);
    g.add(food);
  }

  // 4 Corner steel support poles
  [
    [-1.62, -0.85],
    [1.62, -0.85],
    [-1.62, 0.85],
    [1.62, 0.85],
  ].forEach(([px, pz]) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.55, 6), _m.metalDark);
    p.position.set(px, 1.28, pz);
    g.add(p);
  });

  // Corrugated sloped roof + cloth awning
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.14, 2.45), awningMat);
  roof.position.set(0, 2.62, 0.12);
  roof.rotation.x = 0.12;
  roof.castShadow = true;
  g.add(roof);

  // Signboard banner
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(3.45, 0.62, 0.12),
    new THREE.MeshStandardMaterial({
      map: makeSignTexture(title, '#7c2d12', '#fef08a', '#fbbf24', sub),
      roughness: 0.62,
      emissive: isLit ? 0x451a03 : 0x000000,
      emissiveIntensity: isLit ? 0.35 : 0,
    })
  );
  sign.position.set(0, 3.02, 0.98);
  g.add(sign);

  // Hanging bulb
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 8),
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: isLit ? 1.4 : 0.25,
    })
  );
  bulb.position.set(0, 2.4, 0.65);
  g.add(bulb);

  return g;
}

export function createKiranaShop(
  title: string,
  sub: string,
  wallHex: number,
  awningMat: THREE.Material,
  isLit: boolean = false
): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 4.2, 4.2),
    new THREE.MeshStandardMaterial({ color: wallHex, roughness: 0.88 })
  );
  body.position.y = 2.1;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Concrete parapet roof trim
  const trim = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.3, 4.5), _m.concrete);
  trim.position.y = 4.3;
  g.add(trim);

  // Rolled shutter + display doorway
  const shutter = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.35, 0.14), _m.poleGrey);
  shutter.position.set(0, 1.35, 2.12);
  g.add(shutter);

  // Interior warm shopfront glow window
  const windowGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 1.85),
    new THREE.MeshStandardMaterial({
      color: isLit ? 0xfef3c7 : 0x334155,
      emissive: isLit ? 0xf59e0b : 0x000000,
      emissiveIntensity: isLit ? 0.55 : 0,
      roughness: 0.4,
    })
  );
  windowGlow.position.set(0, 1.38, 2.2);
  g.add(windowGlow);

  // Hanging colorful retail strips
  const cols = [0xef4444, 0xfacc15, 0x22c55e, 0x38bdf8, 0xf97316];
  for (let i = 0; i < 6; i++) {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.72, 0.08),
      new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: 0.6 })
    );
    strip.position.set(-1.5 + i * 0.6, 2.02, 2.28);
    g.add(strip);
  }

  // Shopfront awning
  const awn = new THREE.Mesh(new THREE.BoxGeometry(5.7, 0.14, 1.65), awningMat);
  awn.position.set(0, 2.75, 2.78);
  awn.rotation.x = 0.25;
  awn.castShadow = true;
  g.add(awn);

  // Hand-painted shop sign
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 0.92, 0.18),
    new THREE.MeshStandardMaterial({
      map: makeSignTexture(title, '#1e3a8a', '#fef08a', '#ffffff', sub),
      roughness: 0.65,
      emissive: isLit ? 0x172554 : 0x000000,
      emissiveIntensity: isLit ? 0.35 : 0,
    })
  );
  sign.position.set(0, 3.65, 2.22);
  g.add(sign);

  // Small concrete step
  const step = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.2, 0.9), _m.concrete);
  step.position.set(0, 0.1, 2.52);
  step.receiveShadow = true;
  g.add(step);

  return g;
}

// ---------------------------------------------------------------------------
// 2. Civic Indian City Landmarks (Bus Stop, Fountain, Small Park, Signboards)
// ---------------------------------------------------------------------------
export function createCityBusStop(isLit: boolean = false): THREE.Group {
  const g = new THREE.Group();

  // Base platform slab
  const slab = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.2, 2.4), _m.concrete);
  slab.position.y = 0.1;
  slab.receiveShadow = true;
  g.add(slab);

  // Back glass/blue painted steel frame
  const back = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 2.45, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.52, metalness: 0.3 })
  );
  back.position.set(0, 1.42, -0.92);
  back.castShadow = true;
  g.add(back);

  // Route timetable board inside shelter
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 1.05, 0.08),
    new THREE.MeshStandardMaterial({
      map: makeSignTexture('CITY BUS STOP', '#0f172a', '#fde047', '#38bdf8', 'Route: 101 · 204 · Metro'),
      roughness: 0.5,
      emissive: isLit ? 0x082f49 : 0x000000,
      emissiveIntensity: isLit ? 0.45 : 0,
    })
  );
  board.position.set(0, 1.65, -0.82);
  g.add(board);

  // Side support pillars
  [-2.48, 2.48].forEach((px) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.75, 0.18), _m.metalDark);
    col.position.set(px, 1.48, -0.88);
    g.add(col);
    const colF = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.65, 0.14), _m.metalDark);
    colF.position.set(px, 1.44, 0.88);
    g.add(colF);
  });

  // Curved-feel yellow-edged canopy roof
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(5.8, 0.18, 2.55),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.52, metalness: 0.25 })
  );
  roof.position.set(0, 2.84, 0.05);
  roof.rotation.x = 0.08;
  roof.castShadow = true;
  g.add(roof);

  // Waiting bench
  const seat = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.1, 0.56), _m.wood);
  seat.position.set(0, 0.62, -0.45);
  g.add(seat);
  [-1.4, 0, 1.4].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.42), _m.metalDark);
    leg.position.set(lx, 0.36, -0.45);
    g.add(leg);
  });

  // Tall circular yellow bus pole sign
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.6, 8), _m.metalDark);
  pole.position.set(3.15, 1.8, 0.6);
  g.add(pole);
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 12), _m.yellowPaint);
  badge.rotation.x = Math.PI / 2;
  badge.position.set(3.15, 3.45, 0.6);
  g.add(badge);

  return g;
}

export function createCityFountain(radius: number = 3.8): {
  group: THREE.Group;
  handle: FountainJetHandle;
} {
  const g = new THREE.Group();

  // Open hollow carved stone basin rim (LatheGeometry so animated pool water shines inside!)
  const basinProfile = [
    new THREE.Vector2(radius + 0.35, 0.0),
    new THREE.Vector2(radius + 0.12, 0.58),
    new THREE.Vector2(radius - 0.12, 0.6),
    new THREE.Vector2(radius - 0.24, 0.54),
    new THREE.Vector2(radius - 0.26, 0.16),
    new THREE.Vector2(0.0, 0.16),
  ];
  const rim = new THREE.Mesh(new THREE.LatheGeometry(basinProfile, 28), _m.sandstone);
  rim.castShadow = true;
  rim.receiveShadow = true;
  g.add(rim);

  // Inner animated water disc (tagged so GameWorld upgrades it to GLSL animated water!)
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(radius - 0.25, 28),
    new THREE.MeshStandardMaterial({ color: 0x0e8ca3, roughness: 0.12, metalness: 0.22 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.46;
  water.userData.isWaterSurface = true;
  water.userData.waterStyle = 'fountain';
  g.add(water);

  // Central sandstone pedestal & upper tier bowl
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.72, 1.9, 12), _m.sandstone);
  ped.position.y = 1.05;
  ped.castShadow = true;
  g.add(ped);

  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.42, radius * 0.18, 0.36, 16), _m.sandstone);
  bowl.position.y = 1.98;
  bowl.castShadow = true;
  g.add(bowl);

  const topNozzle = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), _m.steel);
  topNozzle.position.y = 2.38;
  g.add(topNozzle);

  // Lightweight animated translucent water spray arcs/jets
  const sprayMat = new THREE.MeshBasicMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.52, 0.05, 6, 20), sprayMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.62;
  g.add(ring);

  const jets: THREE.Mesh[] = [];
  const jetGeo = new THREE.ConeGeometry(0.11, 1.25, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const j = new THREE.Mesh(jetGeo, sprayMat);
    j.position.set(Math.cos(a) * 0.48, 2.7, Math.sin(a) * 0.48);
    j.rotation.z = -Math.cos(a) * 0.45;
    j.rotation.x = Math.sin(a) * 0.45;
    g.add(j);
    jets.push(j);
  }

  return { group: g, handle: { ring, jets, phase: Math.random() * Math.PI * 2 } };
}

export function createSmallCityPark(w: number = 14, d: number = 12): {
  group: THREE.Group;
  fountain?: FountainJetHandle;
} {
  const g = new THREE.Group();

  // Raised park lawn pad
  const lawn = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d), _m.grass);
  lawn.position.y = 0.08;
  lawn.receiveShadow = true;
  g.add(lawn);

  // Low brick/stone border wall with 2 open walkways
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.88 });
  const borderN = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, 0.34), wallMat);
  borderN.position.set(0, 0.25, -d / 2 + 0.17);
  const borderS = new THREE.Mesh(new THREE.BoxGeometry(w * 0.36, 0.5, 0.34), wallMat);
  borderS.position.set(-w * 0.32, 0.25, d / 2 - 0.17);
  const borderS2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.36, 0.5, 0.34), wallMat);
  borderS2.position.set(w * 0.32, 0.25, d / 2 - 0.17);
  const borderE = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, d), wallMat);
  borderE.position.set(w / 2 - 0.17, 0.25, 0);
  const borderW = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, d), wallMat);
  borderW.position.set(-w / 2 + 0.17, 0.25, 0);
  g.add(borderN, borderS, borderS2, borderE, borderW);

  // Paved cross walkway inside park
  const pNS = new THREE.Mesh(new THREE.PlaneGeometry(2.2, d - 0.4), _m.sandstone);
  pNS.rotation.x = -Math.PI / 2;
  pNS.position.y = 0.175;
  pNS.receiveShadow = true;
  const pEW = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.4, 2.0), _m.sandstone);
  pEW.rotation.x = -Math.PI / 2;
  pEW.position.y = 0.176;
  pEW.receiveShadow = true;
  g.add(pNS, pEW);

  // Small central fountain
  const { group: fGroup, handle: fHandle } = createCityFountain(2.0);
  fGroup.position.y = 0.16;
  g.add(fGroup);

  // 4 corner lush flowering garden beds (real 3D individual-leaf shrubs + per-petal fluttering flowers!)
  const shrubGeo = getRealShrubLeafGeometry('full');
  const parkLeafMat = createRealShrubLeafMaterial(false);
  const bloomGeo = getRealMultiPetalFlowerGeometry(7);
  const bloomMat = createRealFlowerPetalMaterial(0.05);
  const bedCols = [0xf59e0b, 0xec4899, 0xef4444, 0xfacc15, 0xffffff, 0xa855f7];

  const bedSpots: Array<{ x: number; z: number; s: number }> = [];
  [
    [-w * 0.3, -d * 0.28],
    [w * 0.3, -d * 0.28],
    [-w * 0.3, d * 0.28],
    [w * 0.3, d * 0.28],
  ].forEach(([fx, fz]) => {
    const patch = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.22, 1.9), _m.grassAlt);
    patch.position.set(fx, 0.22, fz);
    g.add(patch);
    for (let k = 0; k < 3; k++) {
      bedSpots.push({ x: fx - 0.72 + k * 0.72, z: fz, s: 0.78 + (k % 2) * 0.14 });
    }
  });
  const sInst = new THREE.InstancedMesh(shrubGeo, parkLeafMat, bedSpots.length);
  const fPer = 6;
  const fInst = new THREE.InstancedMesh(bloomGeo, bloomMat, bedSpots.length * fPer);
  const bDummy = new THREE.Object3D();
  const bCol = new THREE.Color();
  let fIdx = 0;
  bedSpots.forEach((sp, i) => {
    bDummy.position.set(sp.x, 0.26, sp.z);
    bDummy.rotation.set(0, i * 1.3, 0);
    bDummy.scale.set(sp.s * 1.15, sp.s * 0.9, sp.s * 1.15);
    bDummy.updateMatrix();
    sInst.setMatrixAt(i, bDummy.matrix);
    bCol.setHex(i % 2 === 0 ? 0xdcf4cb : 0xeaf8db);
    sInst.setColorAt(i, bCol);
    const hex = bedCols[i % bedCols.length];
    for (let b = 0; b < fPer; b++) {
      const ba = (b / fPer) * Math.PI * 2 + i * 0.6;
      const br = (0.18 + (b % 2) * 0.14) * sp.s;
      bDummy.position.set(sp.x + Math.cos(ba) * br, 0.26 + (0.44 + (b % 2) * 0.16) * sp.s, sp.z + Math.sin(ba) * br);
      bDummy.rotation.set(0.32, ba, ((b % 3) - 1) * 0.2);
      bDummy.scale.setScalar(0.88 * sp.s);
      bDummy.updateMatrix();
      fInst.setMatrixAt(fIdx, bDummy.matrix);
      bCol.setHex(b === 0 ? 0xfacc15 : hex);
      fInst.setColorAt(fIdx, bCol);
      fIdx++;
    }
  });
  sInst.instanceMatrix.needsUpdate = true;
  if (sInst.instanceColor) sInst.instanceColor.needsUpdate = true;
  fInst.instanceMatrix.needsUpdate = true;
  if (fInst.instanceColor) fInst.instanceColor.needsUpdate = true;
  sInst.computeBoundingSphere();
  fInst.computeBoundingSphere();
  g.add(sInst, fInst);

  // 2 benches facing the fountain
  [
    { x: -3.2, z: 0, rot: Math.PI / 2 },
    { x: 3.2, z: 0, rot: -Math.PI / 2 },
  ].forEach((b) => {
    const bg = createBenchMesh();
    bg.position.set(b.x, 0.16, b.z);
    bg.rotation.y = b.rot;
    g.add(bg);
  });

  return { group: g, fountain: fHandle };
}

function makeRedDustbinTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 128, 160);
  // Crisp white trash-bin pictogram
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.strokeRect(44, 52, 40, 56);
  ctx.fillRect(38, 42, 52, 7);
  ctx.beginPath();
  ctx.moveTo(56, 62); ctx.lineTo(56, 98);
  ctx.moveTo(64, 62); ctx.lineTo(64, 98);
  ctx.moveTo(72, 62); ctx.lineTo(72, 98);
  ctx.stroke();
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('USE ME', 64, 134);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createClassicParkLantern(isLit: boolean): THREE.Group {
  const g = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.72 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.42, 8), ironMat);
  base.position.y = 0.21;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.095, 2.05, 8), ironMat);
  post.position.y = 1.42;
  post.castShadow = true;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.11, 0.14, 6), ironMat);
  collar.position.y = 2.48;
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfbbf24,
    emissiveIntensity: isLit ? 1.55 : 0.78,
    roughness: 0.28,
  });
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.15, 0.42, 6), glassMat);
  glass.position.y = 2.75;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.26, 6), ironMat);
  cap.position.y = 3.09;
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), ironMat);
  tip.position.y = 3.24;
  g.add(base, post, collar, glass, cap, tip);
  return g;
}

function createParkBenchDetailed(): THREE.Group {
  const b = new THREE.Group();
  const teak = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.68, metalness: 0.0 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.46, metalness: 0.68 });
  [-1.08, 1.08].forEach((lx) => {
    const legF = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 0.08), iron);
    legF.position.set(lx, 0.24, 0.24);
    const legB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.94, 0.08), iron);
    legB.position.set(lx, 0.47, -0.25);
    legB.rotation.x = -0.14;
    const seatFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.58), iron);
    seatFrame.position.set(lx, 0.45, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.54), iron);
    arm.position.set(lx, 0.68, 0.02);
    const armPost = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.06), iron);
    armPost.position.set(lx, 0.56, 0.23);
    b.add(legF, legB, seatFrame, arm, armPost);
  });
  [-0.18, 0, 0.18].forEach((sz) => {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.055, 0.14), teak);
    slat.position.set(0, 0.5, sz);
    slat.castShadow = true;
    b.add(slat);
  });
  [0.64, 0.8, 0.95].forEach((by, bi) => {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.11, 0.05), teak);
    slat.position.set(0, by, -0.26 - bi * 0.024);
    slat.rotation.x = -0.15;
    slat.castShadow = true;
    b.add(slat);
  });
  return b;
}

function createCuteParkPuppy(): { group: THREE.Group; tail: THREE.Object3D; head: THREE.Object3D } {
  const built = buildRealisticDog(true);
  return { group: built.group, tail: built.tail, head: built.head };
}

/**
 * Grand Hero City Park matching the custom Chappal Chaos 3D Park design:
 * - Cream sandstone perimeter wall with stone-capped pillars & railing slats
 * - Flagstone entrance walkway with terracotta brick edging leading to circular fountain plaza
 * - Tiered glowing aqua-blue fountain with animated water jets ringed by clipped real-leaf hedges & flowers
 * - Hexagonal red-tiled wooden Gazebo (Chhatri) behind fountain with inner bench
 * - Wooden "Chappal Chaos 3D" entrance sign + twin warm glowing wrought-iron park lanterns
 * - Red & yellow striped umbrella café table set, 4 curved benches, animated blue/red swing set
 * - Cute wagging-tail sitting puppy dog, red wheeled "USE ME" dustbin
 * - 2 tall swaying Coconut palms behind gazebo + Mango, Neem, Peepal & Ashoka framing trees
 */
export function createHeroCityPark(
  w: number = 36,
  d: number = 32,
  isLit: boolean = false
): {
  group: THREE.Group;
  fountain: FountainJetHandle;
  swingPivot: THREE.Object3D;
  dogTail: THREE.Object3D;
  dogHead: THREE.Object3D;
} {
  const g = new THREE.Group();
  g.name = 'HeroCityPark';

  const grassPBR = getGrassPBR();
  const paverPBR = getPaverPBR();
  const plasterPBR = getPlasterPBR();

  // 1. Lush Park Lawn Base
  const lawnMat = new THREE.MeshStandardMaterial({
    color: 0x5ea634,
    map: grassPBR.map,
    normalMap: grassPBR.normalMap,
    roughnessMap: grassPBR.roughnessMap,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  const lawn = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, d), lawnMat);
  lawn.position.y = 0.09;
  lawn.receiveShadow = true;
  g.add(lawn);
  const groundY = 0.18;

  // 2. Warm Sandstone Flagstone Walkway, Circular Fountain Plaza & Terracotta Brick Curb Edging
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd4b692,
    map: paverPBR.map,
    normalMap: paverPBR.normalMap,
    roughnessMap: paverPBR.roughnessMap,
    roughness: 0.86,
    metalness: 0.0,
  });
  const brickCurbMat = new THREE.MeshStandardMaterial({
    color: 0xb85233,
    map: plasterPBR.map,
    normalMap: plasterPBR.normalMap,
    roughness: 0.88,
    metalness: 0.0,
  });

  // Entrance path (-Z gate -> circular plaza)
  const frontPath = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.05, 11.4), stoneMat);
  frontPath.position.set(0, groundY + 0.025, -10.5);
  frontPath.receiveShadow = true;
  g.add(frontPath);

  // Back path (circular plaza -> gazebo plinth)
  const backPath = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.05, 6.2), stoneMat);
  backPath.position.set(0, groundY + 0.025, 7.6);
  backPath.receiveShadow = true;
  g.add(backPath);

  // Central circular stone plaza
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.45, 0.06, 36), stoneMat);
  plaza.position.set(0, groundY + 0.03, -0.4);
  plaza.receiveShadow = true;
  g.add(plaza);

  // Terracotta brick curb edging lining BOTH sides of entrance walkway
  [-2.78, 2.78].forEach((cx) => {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 9.6), brickCurbMat);
    curb.position.set(cx, groundY + 0.11, -11.4);
    curb.castShadow = true;
    curb.receiveShadow = true;
    g.add(curb);
  });

  // 3. Cream Sandstone Perimeter Wall + Stone-Capped Pillars + Top Railing Slats (wide open gate at -Z!)
  const wallCreamMat = new THREE.MeshStandardMaterial({
    color: 0xdecbb0,
    map: plasterPBR.map,
    normalMap: plasterPBR.normalMap,
    roughness: 0.9,
    metalness: 0.0,
  });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xb99d7c, roughness: 0.85, metalness: 0.0 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x7c4a2b, roughness: 0.72, metalness: 0.15 });

  const addPerimeterWall = (wx: number, wz: number, len: number, alongZ: boolean) => {
    const seg = new THREE.Mesh(
      new THREE.BoxGeometry(alongZ ? 0.48 : len, 1.35, alongZ ? len : 0.48),
      wallCreamMat
    );
    seg.position.set(wx, groundY + 0.675, wz);
    seg.castShadow = true;
    seg.receiveShadow = true;
    g.add(seg);

    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(alongZ ? 0.62 : len + 0.12, 0.14, alongZ ? len + 0.12 : 0.62),
      capMat
    );
    cap.position.set(wx, groundY + 1.42, wz);
    g.add(cap);

    // Top decorative wood/iron balustrade bar
    const topBar = new THREE.Mesh(
      new THREE.BoxGeometry(alongZ ? 0.1 : len, 0.08, alongZ ? len : 0.1),
      railMat
    );
    topBar.position.set(wx, groundY + 1.88, wz);
    g.add(topBar);

    const railCount = Math.max(4, Math.floor(len / 0.85));
    for (let r = 1; r < railCount; r++) {
      const off = (r / railCount - 0.5) * len;
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.06), railMat);
      slat.position.set(alongZ ? wx : wx + off, groundY + 1.66, alongZ ? wz + off : wz);
      g.add(slat);
    }

    const pillarCount = Math.max(2, Math.round(len / 6.5) + 1);
    for (let i = 0; i < pillarCount; i++) {
      const t = pillarCount === 1 ? 0 : i / (pillarCount - 1) - 0.5;
      const px = alongZ ? wx : wx + t * len;
      const pz = alongZ ? wz + t * len : wz;
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.98, 0.76), wallCreamMat);
      pil.position.set(px, groundY + 0.99, pz);
      pil.castShadow = true;
      const pCap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.92), capMat);
      pCap.position.set(px, groundY + 2.05, pz);
      g.add(pil, pCap);
    }
  };
  // Back (+Z), West (-X), East (+X) walls + split Front (-Z) walls leaving a grand 8.6m front entrance!
  addPerimeterWall(0, d * 0.5 - 0.35, w - 0.7, false);
  addPerimeterWall(-w * 0.5 + 0.35, 0, d - 0.7, true);
  addPerimeterWall(w * 0.5 - 0.35, 0, d - 0.7, true);
  addPerimeterWall(-w * 0.305, -d * 0.5 + 0.35, 13.0, false);
  addPerimeterWall(w * 0.305, -d * 0.5 + 0.35, 13.0, false);

  // 4. Wooden "Chappal Chaos 3D" Signboard on left side of entrance walkway (facing -Z street)
  const sign = createBagichaEntranceSign();
  sign.position.set(-5.8, groundY, -12.8);
  sign.rotation.y = Math.PI;
  sign.scale.setScalar(0.94);
  g.add(sign);

  // 5. Twin Glowing Black Cast-Iron Park Lanterns flanking the front walkway
  [-3.25, 3.25].forEach((lx) => {
    const lantern = createClassicParkLantern(isLit);
    lantern.position.set(lx, groundY, -10.8);
    g.add(lantern);
  });

  // 6. Central Tiered Glowing Blue Fountain (0, -0.4)
  const fGroup = new THREE.Group();
  fGroup.position.set(0, groundY + 0.04, -0.4);
  const rimStone = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 3.0, 0.68, 28), stoneMat);
  rimStone.position.y = 0.34;
  rimStone.castShadow = true;
  rimStone.receiveShadow = true;
  const coping = new THREE.Mesh(new THREE.TorusGeometry(2.74, 0.2, 8, 28), capMat);
  coping.rotation.x = Math.PI / 2;
  coping.position.y = 0.68;
  const blueWaterMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0369a1,
    emissiveIntensity: 0.42,
    roughness: 0.14,
    metalness: 0.18,
  });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(2.58, 28), blueWaterMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.62;
  const centerPed = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.72, 1.35, 14), stoneMat);
  centerPed.position.y = 1.02;
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 0.45, 0.28, 16), capMat);
  bowl.position.y = 1.56;
  const topSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.46, 12), stoneMat);
  topSpout.position.y = 1.88;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.35, 1.68, 28),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.56, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.65;
  const jetMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.6,
    transparent: true,
    opacity: 0.76,
    roughness: 0.12,
  });
  const jets: THREE.Mesh[] = [];
  const mainPlume = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.65, 10), jetMat);
  mainPlume.position.y = 2.75;
  fGroup.add(rimStone, coping, pool, centerPed, bowl, topSpout, ring, mainPlume);
  jets.push(mainPlume);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const j = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 1.28, 6), jetMat);
    j.position.set(Math.cos(a) * 0.52, 2.15, Math.sin(a) * 0.52);
    j.rotation.z = -Math.cos(a) * 0.46;
    j.rotation.x = Math.sin(a) * 0.46;
    fGroup.add(j);
    jets.push(j);
  }
  g.add(fGroup);
  const fountainHandle: FountainJetHandle = { ring, jets, phase: 0.25 };

  // 7. Hexagonal Red-Tiled Wooden Gazebo (Chhatri) behind the fountain at (0, +10.2)
  const gazebo = new THREE.Group();
  gazebo.position.set(0, groundY, 10.2);
  const pl1 = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.75, 0.26, 6), stoneMat);
  pl1.position.y = 0.13;
  pl1.receiveShadow = true;
  const pl2 = new THREE.Mesh(new THREE.CylinderGeometry(4.05, 4.22, 0.24, 6), stoneMat);
  pl2.position.y = 0.38;
  pl2.receiveShadow = true;
  gazebo.add(pl1, pl2);

  const gWood = new THREE.MeshStandardMaterial({ color: 0x854d1e, roughness: 0.72, metalness: 0.0 });
  const gRoof = new THREE.MeshStandardMaterial({
    color: 0xc83e18,
    map: plasterPBR.map,
    normalMap: plasterPBR.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.76,
    metalness: 0.0,
  });
  const posts: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < 6; i++) {
    // Rotate so flat front opening faces -Z (toward the fountain!)
    const a = (i / 6) * Math.PI * 2 - Math.PI / 3;
    const px = Math.cos(a) * 3.45;
    const pz = Math.sin(a) * 3.45;
    posts.push({ x: px, z: pz });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.165, 3.05, 8), gWood);
    post.position.set(px, 0.5 + 1.52, pz);
    post.castShadow = true;
    gazebo.add(post);
  }
  // Railings on 5 sides (leave front -Z side open!)
  for (let i = 0; i < 6; i++) {
    const pA = posts[i];
    const pB = posts[(i + 1) % 6];
    const mz = (pA.z + pB.z) * 0.5;
    if (mz < -2.2) continue; // Keep -Z fountain-facing entrance wide open!
    const mx = (pA.x + pB.x) * 0.5;
    const len = Math.hypot(pB.x - pA.x, pB.z - pA.z);
    const yaw = Math.atan2(pB.x - pA.x, pB.z - pA.z);
    const topR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, len), gWood);
    topR.position.set(mx, 1.32, mz);
    topR.rotation.y = yaw;
    const botR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.56, len), gWood);
    botR.position.set(mx, 0.8, mz);
    botR.rotation.y = yaw;
    gazebo.add(topR, botR);
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.95, 2.3, 6), gRoof);
  roof.position.y = 4.62;
  roof.castShadow = true;
  const eaves = new THREE.Mesh(new THREE.CylinderGeometry(4.45, 4.45, 0.18, 6), gWood);
  eaves.position.y = 3.5;
  gazebo.add(roof, eaves);
  const ribMat = new THREE.MeshStandardMaterial({ color: 0x992b12, roughness: 0.78, metalness: 0.0 });
  const ribTop = new THREE.Vector3(0, 5.75, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 3;
    const ribBot = new THREE.Vector3(Math.cos(a) * 4.58, 3.54, Math.sin(a) * 4.58);
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.11, ribTop.distanceTo(ribBot), 0.11), ribMat);
    rib.position.copy(ribTop).add(ribBot).multiplyScalar(0.5);
    rib.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ribTop.clone().sub(ribBot).normalize());
    gazebo.add(rib);
  }
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.45 }));
  finial.position.y = 5.86;
  gazebo.add(finial);
  const gBench = createParkBenchDetailed();
  gBench.scale.setScalar(0.95);
  gBench.position.set(0, 0.5, 1.4);
  gBench.rotation.y = Math.PI;
  gazebo.add(gBench);
  g.add(gazebo);

  // 8. Left Lawn: Red & Yellow Striped Garden Umbrella + Round Table + 2 Wooden Chairs
  const cafe = new THREE.Group();
  cafe.position.set(-10.8, groundY, -1.8);
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.74 });
  const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.12, 10), woodMat);
  tBase.position.y = 0.06;
  const tPed = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.85, 8), woodMat);
  tPed.position.y = 0.48;
  const tTop = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, 0.09, 16), woodMat);
  tTop.position.y = 0.9;
  tTop.castShadow = true;
  const umbPole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.75, 8), woodMat);
  umbPole.position.y = 2.05;
  cafe.add(tBase, tPed, tTop, umbPole);

  // 8 alternating Red & Yellow striped triangular canopy panels
  const redUmb = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.78, side: THREE.DoubleSide });
  const yelUmb = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.78, side: THREE.DoubleSide });
  for (let s = 0; s < 8; s++) {
    const segGeo = new THREE.ConeGeometry(2.55, 0.95, 8, 1, true, (s / 8) * Math.PI * 2, Math.PI / 4);
    const seg = new THREE.Mesh(segGeo, s % 2 === 0 ? redUmb : yelUmb);
    seg.position.y = 3.05;
    seg.castShadow = true;
    cafe.add(seg);
  }
  [-1.58, 1.58].forEach((cx, ci) => {
    const chair = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.52), woodMat);
    seat.position.y = 0.48;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.5, 0.06), woodMat);
    back.position.set(0, 0.76, -0.24);
    [-0.22, 0.22].forEach((lx) => {
      [-0.2, 0.2].forEach((lz) => {
        const lg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.06), woodMat);
        lg.position.set(lx, 0.24, lz);
        chair.add(lg);
      });
    });
    chair.add(seat, back);
    chair.position.set(cx, 0, 0);
    chair.rotation.y = ci === 0 ? Math.PI / 2 : -Math.PI / 2;
    cafe.add(chair);
  });
  g.add(cafe);

  // 9. Four Classic Park Benches facing the Fountain Plaza
  [
    { x: -7.4, z: -5.4, ry: Math.PI * 0.28 },
    { x: 7.4, z: -5.4, ry: -Math.PI * 0.28 },
    { x: -9.6, z: 6.4, ry: Math.PI * 0.68 },
    { x: 9.6, z: 6.4, ry: -Math.PI * 0.68 },
  ].forEach((bp) => {
    const bench = createParkBenchDetailed();
    bench.position.set(bp.x, groundY, bp.z);
    bench.rotation.y = bp.ry;
    g.add(bench);
  });

  // 10. Right Lawn: Blue & Red Playground Swing Set (Animated swinging plank seat!)
  const swingGroup = new THREE.Group();
  swingGroup.position.set(11.4, groundY, 0.2);
  swingGroup.rotation.y = -0.35;
  const bluePipe = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.38, metalness: 0.48 });
  const redPipe = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.4 });
  const chainMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.35, metalness: 0.8 });

  const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 4.4, 10), redPipe);
  topBar.rotation.z = Math.PI / 2;
  topBar.position.y = 3.55;
  topBar.castShadow = true;
  swingGroup.add(topBar);

  [-2.05, 2.05].forEach((ax) => {
    [-1, 1].forEach((sz) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 3.88, 8), bluePipe);
      leg.position.set(ax, 1.76, sz * 0.78);
      leg.rotation.x = -sz * 0.38;
      leg.castShadow = true;
      swingGroup.add(leg);
    });
    const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.55, 7), bluePipe);
    brace.rotation.x = Math.PI / 2;
    brace.position.set(ax, 1.65, 0);
    swingGroup.add(brace);
  });

  const swingPivot = new THREE.Group();
  swingPivot.position.set(0, 3.52, 0);
  [-0.95, 0.95].forEach((cx) => {
    const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.65, 6), chainMat);
    ch.position.set(cx, -1.32, 0);
    swingPivot.add(ch);
  });
  const sSeat = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.11, 0.62), redPipe);
  sSeat.position.y = -2.65;
  sSeat.castShadow = true;
  swingPivot.add(sSeat);
  swingGroup.add(swingPivot);
  g.add(swingGroup);

  // 11. Cute Sitting Brown & White Puppy Dog on Right Lawn (Animated wagging tail & head!)
  const puppy = createCuteParkPuppy();
  puppy.group.position.set(7.8, groundY, -8.2);
  puppy.group.rotation.y = Math.PI * 0.78;
  g.add(puppy.group);

  // 12. Far Right Edge: Bright Red Wheeled Park Dustbin ("USE ME")
  const binGroup = new THREE.Group();
  binGroup.position.set(14.4, groundY, -7.8);
  binGroup.rotation.y = -0.3;
  const binRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48, metalness: 0.05 });
  const binFrontTex = makeRedDustbinTexture();
  const binBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.25, 0.85), [
    binRed, binRed, binRed, binRed,
    new THREE.MeshStandardMaterial({ map: binFrontTex, roughness: 0.48 }),
    binRed,
  ]);
  binBody.position.y = 0.76;
  binBody.castShadow = true;
  const binLid = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.14, 0.96), binRed);
  binLid.position.y = 1.44;
  binLid.rotation.x = 0.04;
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 });
  [-0.5, 0.5].forEach((wx) => {
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.1, 10), wheelMat);
    wh.rotation.z = Math.PI / 2;
    wh.position.set(wx, 0.18, 0.28);
    binGroup.add(wh);
  });
  binGroup.add(binBody, binLid);
  g.add(binGroup);

  // 13. Real 3D Individual-Leaf Clipped Hedges & Vibrant Multi-Petal Fluttering Flowers!
  const hedgeGeo = getRealShrubLeafGeometry('hedge');
  const fullGeo = getRealShrubLeafGeometry('full');
  const leafMat = createRealShrubLeafMaterial(false);
  const flowerGeo = getRealMultiPetalFlowerGeometry(7);
  const flowerMat = createRealFlowerPetalMaterial(0.055);

  const hedgeSpots: Array<{ x: number; z: number; sx: number; sy: number; sz: number }> = [];
  // Straight walkway borders flanking brick curbs (-Z entrance!)
  for (let z = -14.8; z <= -7.6; z += 1.05) {
    hedgeSpots.push({ x: -3.72, z, sx: 1.45, sy: 1.25, sz: 1.45 });
    hedgeSpots.push({ x: 3.72, z, sx: 1.45, sy: 1.25, sz: 1.45 });
  }
  // Complete clipped circular hedge collar wrapping the central blue fountain!
  const ringCount = 20;
  for (let i = 0; i < ringCount; i++) {
    const a = (i / ringCount) * Math.PI * 2;
    hedgeSpots.push({
      x: Math.cos(a) * 3.55,
      z: -0.4 + Math.sin(a) * 3.55,
      sx: 1.38,
      sy: 0.96,
      sz: 1.38,
    });
  }

  const hedgeInst = new THREE.InstancedMesh(hedgeGeo, leafMat, hedgeSpots.length);
  const hDummy = new THREE.Object3D();
  const hCol = new THREE.Color();
  hedgeSpots.forEach((hs, i) => {
    hDummy.position.set(hs.x, groundY, hs.z);
    hDummy.rotation.set(0, i * 0.92, 0);
    hDummy.scale.set(hs.sx, hs.sy, hs.sz);
    hDummy.updateMatrix();
    hedgeInst.setMatrixAt(i, hDummy.matrix);
    hCol.setHSL(0.28 + (i % 3) * 0.015, 0.34, 0.8 + (i % 2) * 0.08);
    hedgeInst.setColorAt(i, hCol);
  });
  hedgeInst.instanceMatrix.needsUpdate = true;
  if (hedgeInst.instanceColor) hedgeInst.instanceColor.needsUpdate = true;
  hedgeInst.computeBoundingSphere();
  hedgeInst.receiveShadow = true;
  g.add(hedgeInst);

  // Lush corner & lawn flowering shrub clusters with independently fluttering petals!
  const flowShrubSpots: Array<{ x: number; z: number; s: number }> = [
    // Flanking entrance sign & corner lawns
    { x: -7.8, z: -12.2, s: 1.2 }, { x: -10.2, z: -11.8, s: 1.25 }, { x: -14.2, z: -11.5, s: 1.35 },
    { x: -14.8, z: -5.2, s: 1.3 }, { x: -14.2, z: 2.2, s: 1.2 }, { x: -13.5, z: 8.8, s: 1.35 },
    { x: -7.4, z: 12.6, s: 1.2 }, { x: 7.4, z: 12.6, s: 1.2 },
    { x: 13.8, z: 8.5, s: 1.35 }, { x: 14.5, z: 3.8, s: 1.25 },
    { x: 11.2, z: -11.8, s: 1.25 }, { x: 7.8, z: -12.2, s: 1.15 }, { x: 14.6, z: -11.4, s: 1.3 },
    // Soft flower borders flanking the back side of the fountain hedge & gazebo corners
    { x: -5.6, z: 3.8, s: 1.05 }, { x: 5.6, z: 3.8, s: 1.05 },
    { x: -5.8, z: -4.2, s: 1.0 }, { x: 5.8, z: -4.2, s: 1.0 },
  ];
  const fullInst = new THREE.InstancedMesh(fullGeo, leafMat, flowShrubSpots.length);
  const fPerShrub = 11;
  const fPerHedge = 2;
  const totalFl = flowShrubSpots.length * fPerShrub + hedgeSpots.length * fPerHedge;
  const bloomInst = new THREE.InstancedMesh(flowerGeo, flowerMat, totalFl);
  const flPalette = [0xec4899, 0xf97316, 0xef4444, 0xfacc15, 0xa855f7, 0xffffff];
  let bIdx = 0;

  flowShrubSpots.forEach((fs, i) => {
    hDummy.position.set(fs.x, groundY, fs.z);
    hDummy.rotation.set(0, i * 1.4, 0);
    hDummy.scale.set(fs.s * 1.2, fs.s * 1.02, fs.s * 1.18);
    hDummy.updateMatrix();
    fullInst.setMatrixAt(i, hDummy.matrix);
    hCol.setHex(i % 2 === 0 ? 0xdff5ca : 0xecfadc);
    fullInst.setColorAt(i, hCol);

    for (let k = 0; k < fPerShrub; k++) {
      const a = (k / fPerShrub) * Math.PI * 2 + i * 0.65;
      const r = (0.24 + (k % 3) * 0.24) * fs.s;
      hDummy.position.set(fs.x + Math.cos(a) * r, groundY + (0.48 + (1 - (k % 3) * 0.22) * 0.26) * fs.s, fs.z + Math.sin(a) * r);
      hDummy.rotation.set(0.28 + (k % 2) * 0.26, a, ((k % 3) - 1) * 0.2);
      hDummy.scale.setScalar((0.88 + (k % 3) * 0.24) * fs.s);
      hDummy.updateMatrix();
      bloomInst.setMatrixAt(bIdx, hDummy.matrix);
      hCol.setHex(flPalette[(i + k * 2) % flPalette.length]);
      bloomInst.setColorAt(bIdx, hCol);
      bIdx++;
    }
  });
  // Dot colorful fluttering blooms along the walkway hedges & fountain collar too!
  hedgeSpots.forEach((hs, i) => {
    for (let k = 0; k < fPerHedge; k++) {
      const ox = (Math.cos(i * 2.1 + k * 3.1) * 0.28) * hs.sx;
      const oz = (Math.sin(i * 2.7 + k * 2.3) * 0.28) * hs.sz;
      hDummy.position.set(hs.x + ox, groundY + 0.56 * hs.sy, hs.z + oz);
      hDummy.rotation.set(0.22, i + k * 1.9, (k === 0 ? 0.14 : -0.14));
      hDummy.scale.setScalar(0.88 + ((i + k) % 3) * 0.18);
      hDummy.updateMatrix();
      bloomInst.setMatrixAt(bIdx, hDummy.matrix);
      hCol.setHex(flPalette[(i + k * 3) % flPalette.length]);
      bloomInst.setColorAt(bIdx, hCol);
      bIdx++;
    }
  });
  fullInst.instanceMatrix.needsUpdate = true;
  if (fullInst.instanceColor) fullInst.instanceColor.needsUpdate = true;
  bloomInst.instanceMatrix.needsUpdate = true;
  if (bloomInst.instanceColor) bloomInst.instanceColor.needsUpdate = true;
  fullInst.computeBoundingSphere();
  bloomInst.computeBoundingSphere();
  fullInst.castShadow = true;
  fullInst.receiveShadow = true;
  g.add(fullInst, bloomInst);

  // 14. Shading Trees inside Park Perimeter (2 Coconut Palms flanking Gazebo + Mango, Neem, Peepal & Ashoka!)
  const treeDefs: Array<{ kind: 'nariyal' | 'aam' | 'neem' | 'peepal' | 'ashoka'; x: number; z: number; sc: number }> = [
    { kind: 'nariyal', x: -6.8, z: 12.2, sc: 0.92 },
    { kind: 'nariyal', x: 6.8, z: 12.2, sc: 0.95 },
    { kind: 'aam', x: -13.2, z: -8.6, sc: 1.05 },
    { kind: 'peepal', x: 13.8, z: -3.2, sc: 0.96 },
    { kind: 'neem', x: -14.2, z: 5.2, sc: 0.95 },
    { kind: 'ashoka', x: -13.6, z: 11.4, sc: 0.88 },
    { kind: 'ashoka', x: 13.6, z: 11.4, sc: 0.92 },
  ];
  treeDefs.forEach((td, i) => {
    const tr = createFruitTree(td.kind, td.sc);
    tr.position.set(td.x, groundY, td.z);
    tr.rotation.y = i * 1.3;
    g.add(tr);
  });

  // 2 mossy corner park boulders
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x78716c, map: paverPBR.map, normalMap: paverPBR.normalMap, roughness: 0.92 });
  [{ x: 12.2, z: -10.8, r: 0.72 }, { x: -12.4, z: -12.2, r: 0.65 }].forEach((rk, ri) => {
    const bld = new THREE.Mesh(new THREE.DodecahedronGeometry(rk.r, 1), rockMat);
    bld.position.set(rk.x, groundY + rk.r * 0.38, rk.z);
    bld.scale.set(1.3, 0.68, 0.95);
    bld.rotation.y = ri * 1.2;
    bld.castShadow = true;
    bld.receiveShadow = true;
    g.add(bld);
  });

  return { group: g, fountain: fountainHandle, swingPivot, dogTail: puppy.tail, dogHead: puppy.head };
}

function createBenchMesh(): THREE.Group {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.5), _m.wood);
  seat.position.y = 0.46;
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.42, 0.08), _m.woodLight);
  back.position.set(0, 0.76, -0.22);
  back.rotation.x = -0.14;
  g.add(seat, back);
  [-0.72, 0.72].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.42), _m.metalDark);
    leg.position.set(lx, 0.23, 0);
    g.add(leg);
  });
  return g;
}

export function createTrafficSignalPole(axis: 'ns' | 'ew', isLit: boolean = false): {
  group: THREE.Group;
  handle: TrafficSignalHandle;
} {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 5.4, 8), _m.metalDark);
  pole.position.y = 2.7;
  pole.castShadow = true;
  g.add(pole);

  // Horizontal overhead arm
  const arm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.14), _m.metalDark);
  arm.position.set(1.25, 5.15, 0);
  g.add(arm);

  // Signal housing box
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.24, 0.42), _m.blackPaint);
  box.position.set(2.35, 4.68, 0);
  g.add(box);

  const redMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xef4444,
    emissiveIntensity: 0.9,
    roughness: 0.28,
  });
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xeab308,
    emissiveIntensity: 0.08,
    roughness: 0.28,
  });
  const greenMat = new THREE.MeshStandardMaterial({
    color: 0x16a34a,
    emissive: 0x22c55e,
    emissiveIntensity: isLit ? 0.12 : 0.08,
    roughness: 0.28,
  });

  const lensGeo = new THREE.SphereGeometry(0.14, 8, 8);
  const rL = new THREE.Mesh(lensGeo, redMat);
  rL.position.set(2.35, 5.05, 0.2);
  const yL = new THREE.Mesh(lensGeo, yellowMat);
  yL.position.set(2.35, 4.68, 0.2);
  const gL = new THREE.Mesh(lensGeo, greenMat);
  gL.position.set(2.35, 4.31, 0.2);
  g.add(rL, yL, gL);

  // Matching rear-facing lenses (so visible from both directions)
  const rL2 = new THREE.Mesh(lensGeo, redMat);
  rL2.position.set(2.35, 5.05, -0.2);
  const yL2 = new THREE.Mesh(lensGeo, yellowMat);
  yL2.position.set(2.35, 4.68, -0.2);
  const gL2 = new THREE.Mesh(lensGeo, greenMat);
  gL2.position.set(2.35, 4.31, -0.2);
  g.add(rL2, yL2, gL2);

  return { group: g, handle: { redMat, yellowMat, greenMat, axis } };
}

export function createCitySignboard(text: string, subText: string = '', bgHex: string = '#15803d'): THREE.Group {
  const g = new THREE.Group();
  const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 3.8, 6), _m.poleGrey);
  postL.position.set(-1.1, 1.9, 0);
  const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 3.8, 6), _m.poleGrey);
  postR.position.set(1.1, 1.9, 0);
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(2.85, 0.92, 0.1),
    new THREE.MeshStandardMaterial({
      map: makeSignTexture(text, bgHex, '#ffffff', '#e2e8f0', subText),
      roughness: 0.55,
    })
  );
  board.position.set(0, 3.45, 0);
  board.castShadow = true;
  g.add(postL, postR, board);
  return g;
}

// ---------------------------------------------------------------------------
// 3. Lightweight Ambient People (Chatting Locals, Vendors, Zebra Crossers)
// ---------------------------------------------------------------------------
function createMiniPerson(kurtaHex: number, skinHex: number, isFemale: boolean): {
  group: THREE.Group;
  head: THREE.Mesh;
  armL: THREE.Mesh;
  armR: THREE.Mesh;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
} {
  const group = new THREE.Group();
  const kurtaMat = new THREE.MeshStandardMaterial({ color: kurtaHex, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.6 });
  const pantMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88 });

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(isFemale ? 0.25 : 0.27, isFemale ? 0.42 : 0.3, 0.95, 7),
    kurtaMat
  );
  body.position.y = 1.05;
  group.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 7), skinMat);
  head.position.y = 1.76;
  group.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.23, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), _m.blackPaint);
  hair.position.y = 1.79;
  group.add(hair);

  const armGeo = new THREE.BoxGeometry(0.12, 0.52, 0.12);
  const armL = new THREE.Mesh(armGeo, kurtaMat);
  armL.position.set(-0.32, 1.18, 0);
  const armR = new THREE.Mesh(armGeo, kurtaMat);
  armR.position.set(0.32, 1.18, 0);
  group.add(armL, armR);

  const legGeo = new THREE.BoxGeometry(0.14, 0.55, 0.14);
  const legL = new THREE.Mesh(legGeo, pantMat);
  legL.position.set(-0.13, 0.3, 0);
  const legR = new THREE.Mesh(legGeo, pantMat);
  legR.position.set(0.13, 0.3, 0);
  group.add(legL, legR);

  return { group, head, armL, armR, legL, legR };
}

// ---------------------------------------------------------------------------
// 4. Main City World Enrichment Builder (Called by GameWorld.buildCityStreets)
// ---------------------------------------------------------------------------
export function populateCityWorldDetails(
  scene: THREE.Scene,
  isLit: boolean,
  quality: GraphicsQuality,
  registerObstacle: CityObstacleReg,
  addStreetLamp: (x: number, z: number, rotY: number) => void
): CityWorldActivity {
  const activity: CityWorldActivity = {
    signals: [],
    pedestrians: [],
    ambientNpcs: [],
    fountains: [],
    swingPivots: [],
    dogTails: [],
    cullGroups: [],
    signalClock: 0,
    animClock: 0,
    cullTick: 0,
  };

  const propMult = GRAPHICS_PRESETS[quality].foliageMultiplier; // Scales cleanly Low/Med/High!
  const addCulled = (group: THREE.Group, x: number, z: number, maxDist: number = 148) => {
    group.position.set(x, 0, z);
    scene.add(group);
    activity.cullGroups.push({ group, x, z, maxDist });
  };

  // A. Yellow-Black Painted Median Road Dividers on Main 14m Avenues (strictly clear of roundabouts!)
  const divPositions: Array<{ x: number; z: number; vertical: boolean }> = [];
  const divSegments = [
    { from: -102, to: -78 },
    { from: -50, to: -32 },
    { from: 32, to: 50 },
    { from: 78, to: 102 },
  ];
  divSegments.forEach(({ from, to }) => {
    for (let p = from; p <= to; p += 2.6) {
      divPositions.push({ x: 0, z: p, vertical: true });
      divPositions.push({ x: p, z: 0, vertical: false });
    }
  });
  const divGeo = new THREE.BoxGeometry(0.42, 0.34, 2.35);
  const divMesh = new THREE.InstancedMesh(divGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 }), divPositions.length);
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  divPositions.forEach((d, idx) => {
    dummy.position.set(d.x, 0.17, d.z);
    dummy.rotation.set(0, d.vertical ? 0 : Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    divMesh.setMatrixAt(idx, dummy.matrix);
    cTmp.setHex(idx % 2 === 0 ? 0xfacc15 : 0x1e293b);
    divMesh.setColorAt(idx, cTmp);
  });
  divMesh.instanceMatrix.needsUpdate = true;
  if (divMesh.instanceColor) divMesh.instanceColor.needsUpdate = true;
  divMesh.receiveShadow = true;
  scene.add(divMesh);

  // B. Central Chowk Tiered Fountain surrounding the existing rotary pillar
  const chowkFountain = createCityFountain(5.6);
  chowkFountain.group.position.set(0, 0.36, 0);
  scene.add(chowkFountain.group);
  activity.fountains.push(chowkFountain.handle);

  // C. Grand Hero City Park (Chappal Chaos 3D Central Park at (-34, 35)!) + Secondary SE-NE Park
  const heroPark = createHeroCityPark(36, 32, isLit);
  addCulled(heroPark.group, -34, 35, 220);
  activity.fountains.push(heroPark.fountain);
  activity.swingPivots.push({ pivot: heroPark.swingPivot, phase: 0.35 });
  activity.dogTails.push({ tail: heroPark.dogTail, head: heroPark.dogHead, phase: 0.8 });
  // Core structural obstacle colliders inside Hero Park (fountain basin + gazebo plinth)
  registerObstacle(-34, 35 - 0.4, 3.1, 3.6);
  registerObstacle(-34, 35 + 10.2, 4.1, 6.0);

  const park2 = createSmallCityPark(14, 11);
  addCulled(park2.group, 34, -49.5, 185);
  if (park2.fountain) activity.fountains.push(park2.fountain);

  // D. Street Shops, Food Stalls, Pan Shops, Sabzi Carts & Market Clusters (Strictly off-road!)
  const marketCluster = new THREE.Group();
  const shopDefs: Array<{
    kind: 'pan' | 'sabzi' | 'food' | 'kirana';
    x: number;
    z: number;
    rot: number;
    title?: string;
    sub?: string;
    wall?: number;
    awning?: THREE.Material;
  }> = [
    // Chai Chowk & Samosa Adda Market Strip (NE Inner)
    { kind: 'food', x: 22, z: -12.5, rot: 0, title: 'SAMOSA ADDA', sub: 'Chutney · Kachori', awning: _m.awningOrange },
    { kind: 'pan', x: 28, z: -12, rot: 0, title: 'CHACHA PAAN' },
    { kind: 'sabzi', x: 34, z: -11.5, rot: 0.1 },
    { kind: 'food', x: 40, z: -12.5, rot: 0, title: 'RAJU GOLGAPPA', sub: 'Tikha · Meetha', awning: _m.awningRed },
    { kind: 'kirana', x: 48, z: -14.5, rot: 0, title: 'GUPTA KIRANA', sub: 'Ration & Cold Drink', wall: 0xe6d5b8, awning: _m.awningBlue },

    // Panipuri & Coaching Lane Market (NW Inner)
    { kind: 'food', x: -24, z: -12.5, rot: 0, title: 'SHARMA CHAAT', sub: 'Aloo Tikki · Chaat', awning: _m.awningRed },
    { kind: 'pan', x: -30, z: -12, rot: 0, title: 'BANARAS PAAN' },
    { kind: 'sabzi', x: -36, z: -11.5, rot: -0.08 },
    { kind: 'kirana', x: -46, z: -14.5, rot: 0, title: 'STUDENT BOOKS', sub: 'Stationery · Xerox', wall: 0xd0e2f0, awning: _m.awningGreen },

    // South Bazaar Avenue (SW & SE Inner)
    { kind: 'food', x: 22, z: 12.5, rot: Math.PI, title: 'BHAIYA MOMOS', sub: 'Veg · Paneer · Fried', awning: _m.awningBlue },
    { kind: 'sabzi', x: 29, z: 11.8, rot: Math.PI + 0.05 },
    { kind: 'pan', x: 35, z: 12.2, rot: Math.PI, title: 'MUNNA PAAN' },
    { kind: 'kirana', x: 46, z: 14.5, rot: Math.PI, title: 'CITY MEDICAL', sub: '24x7 Chemist Store', wall: 0xe8f5e9, awning: _m.awningGreen },

    { kind: 'food', x: -22, z: 12.5, rot: Math.PI, title: 'PAV BHAJI HUB', sub: 'Butter Special', awning: _m.awningOrange },
    { kind: 'sabzi', x: -29, z: 11.8, rot: Math.PI - 0.1 },
    { kind: 'pan', x: -36, z: 12.2, rot: Math.PI, title: 'DUBEY PAAN' },
    { kind: 'kirana', x: -47, z: 14.5, rot: Math.PI, title: 'VERMA BAKERY', sub: 'Patties · Cakes', wall: 0xf5d6ba, awning: _m.awningRed },

    // Outer Mohalla Bazaar Strips (Along ±78..±88, near ±64 avenues)
    { kind: 'kirana', x: 80, z: -14.5, rot: 0, title: 'SHREE MOBILE', sub: 'Recharge & Repair', wall: 0xcbd5e1, awning: _m.awningBlue },
    { kind: 'food', x: 88, z: -12.5, rot: 0, title: 'TANDOOR EXPRESS', sub: 'Roti · Dal Tadka', awning: _m.awningOrange },
    { kind: 'sabzi', x: 96, z: -11.8, rot: 0.08 },

    { kind: 'kirana', x: -82, z: 14.5, rot: Math.PI, title: 'AGGARWAL SWEETS', sub: 'Jalebi · Ladoo', wall: 0xfde68a, awning: _m.awningRed },
    { kind: 'food', x: -91, z: 12.5, rot: Math.PI, title: 'POHA JALEBI', sub: 'Morning Nashta', awning: _m.awningOrange },
    { kind: 'sabzi', x: -98, z: 11.8, rot: Math.PI },

    // Vertical Avenue Stalls (Along x = ±12.5)
    { kind: 'sabzi', x: 12.2, z: 36, rot: Math.PI / 2 },
    { kind: 'pan', x: 12.4, z: 44, rot: Math.PI / 2, title: 'BOMBAY PAAN' },
    { kind: 'food', x: -12.5, z: -38, rot: -Math.PI / 2, title: 'CHINESE NOODLES', sub: 'Chowmein · Chilli', awning: _m.awningRed },
    { kind: 'sabzi', x: -12.2, z: -46, rot: -Math.PI / 2 },
    { kind: 'pan', x: 12.4, z: -40, rot: Math.PI / 2, title: 'GURU PAAN' },
    { kind: 'sabzi', x: -12.2, z: 34, rot: -Math.PI / 2 },
  ];

  shopDefs.forEach((s, idx) => {
    if (!isClearOfCityRoads(s.x, s.z, 0.8)) return;
    let mesh: THREE.Group;
    let rad = 1.6;
    let maxY = 3.6;
    if (s.kind === 'pan') {
      mesh = createPanShop(s.title);
      rad = 1.35;
      maxY = 3.2;
    } else if (s.kind === 'sabzi') {
      mesh = createSabziCart(idx % 3 !== 2);
      rad = 1.25;
      maxY = 3.1;
    } else if (s.kind === 'food') {
      mesh = createFoodStall(s.title, s.sub, s.awning || _m.awningOrange, isLit);
      rad = 1.9;
      maxY = 3.5;
    } else {
      mesh = createKiranaShop(s.title || 'KIRANA', s.sub || 'Daily Needs', s.wall || 0xe2d5c3, s.awning || _m.awningBlue, isLit);
      rad = 2.9;
      maxY = 4.6;
    }
    const holder = new THREE.Group();
    holder.add(mesh);
    holder.rotation.y = s.rot;
    addCulled(holder, s.x, s.z, s.kind === 'kirana' ? 195 : 155);
    registerObstacle(s.x, s.z, rad, maxY);

    // Add a natural stall vendor standing behind/beside each stall
    if (propMult >= 0.5 || idx % 2 === 0) {
      const vOff = s.kind === 'kirana' ? 2.85 : s.kind === 'food' ? -1.2 : 0.95;
      const vx = s.x + Math.sin(s.rot) * vOff;
      const vz = s.z + Math.cos(s.rot) * vOff;
      const vp = createMiniPerson(
        _m.kurtaColors[(idx * 3 + 2) % _m.kurtaColors.length],
        _m.skinColors[idx % _m.skinColors.length],
        s.kind === 'sabzi' && idx % 2 === 0
      );
      vp.group.position.set(vx, 0, vz);
      vp.group.rotation.y = s.rot;
      scene.add(vp.group);
      activity.ambientNpcs.push({
        group: vp.group,
        head: vp.head,
        armR: vp.armR,
        phase: idx * 1.13,
        kind: 'vendor',
      });
    }
  });
  scene.add(marketCluster);

  // E. 6 Authentic City Bus Stops placed along main & secondary sidewalks
  const busStopSpots = [
    { x: 10.6, z: -50, rot: Math.PI / 2 },
    { x: -10.6, z: 50, rot: -Math.PI / 2 },
    { x: -42, z: -10.6, rot: 0 },
    { x: 42, z: 10.6, rot: Math.PI },
    { x: 74, z: -36, rot: Math.PI / 2 },
    { x: -74, z: 36, rot: -Math.PI / 2 },
  ];
  busStopSpots.forEach((bs, bi) => {
    if (!isClearOfCityRoads(bs.x, bs.z, 0.2)) return;
    const stop = createCityBusStop(isLit);
    stop.rotation.y = bs.rot;
    addCulled(stop, bs.x, bs.z, 175);
    registerObstacle(bs.x, bs.z, 2.2, 3.2);

    // 1-2 waiting commuters
    for (let c = 0; c < (propMult >= 0.7 ? 2 : 1); c++) {
      const lx = -1.1 + c * 2.0;
      const lz = 0.25;
      const wx = bs.x + lx * Math.cos(bs.rot) + lz * Math.sin(bs.rot);
      const wz = bs.z - lx * Math.sin(bs.rot) + lz * Math.cos(bs.rot);
      const wp = createMiniPerson(
        _m.kurtaColors[(bi * 2 + c + 1) % _m.kurtaColors.length],
        _m.skinColors[(bi + c) % _m.skinColors.length],
        c === 1
      );
      wp.group.position.set(wx, 0.16, wz);
      wp.group.rotation.y = bs.rot;
      scene.add(wp.group);
      activity.ambientNpcs.push({ group: wp.group, head: wp.head, armR: wp.armR, phase: bi * 2 + c, kind: 'wait' });
    }
  });

  // F. Cycling Traffic Signals at Central Chowk + Secondary Roundabouts
  const signalSpecs: Array<{ x: number; z: number; rot: number; axis: 'ns' | 'ew' }> = [
    // Central Chowk approaches
    { x: -8.6, z: -26.5, rot: 0, axis: 'ns' },
    { x: 8.6, z: 26.5, rot: Math.PI, axis: 'ns' },
    { x: -26.5, z: 8.6, rot: Math.PI / 2, axis: 'ew' },
    { x: 26.5, z: -8.6, rot: -Math.PI / 2, axis: 'ew' },
    // Secondary roundabout signals
    { x: -71.5, z: -49.5, rot: 0, axis: 'ns' },
    { x: 56.5, z: -49.5, rot: 0, axis: 'ns' },
    { x: -56.5, z: 49.5, rot: Math.PI, axis: 'ns' },
    { x: 71.5, z: 49.5, rot: Math.PI, axis: 'ns' },
  ];
  signalSpecs.forEach((sp) => {
    const { group, handle } = createTrafficSignalPole(sp.axis, isLit);
    group.position.set(sp.x, 0, sp.z);
    group.rotation.y = sp.rot;
    scene.add(group);
    activity.signals.push(handle);
    registerObstacle(sp.x, sp.z, 0.42, 6.2);
  });

  // G. Directional Indian Road Signboards
  [
    { x: 9.8, z: -29.5, rot: 0, title: 'CHAI CHOWK', sub: '← Metro · Bazaar →', bg: '#15803d' },
    { x: -9.8, z: 29.5, rot: Math.PI, title: 'CENTRAL PARK', sub: '↑ Chowk · Colony →', bg: '#1d4ed8' },
    { x: -29.5, z: -9.8, rot: -Math.PI / 2, title: 'PANIPURI LANE', sub: '← Verma Bakery', bg: '#15803d' },
    { x: 29.5, z: 9.8, rot: Math.PI / 2, title: 'SAMOSA ADDA', sub: '→ Gupta Kirana', bg: '#1d4ed8' },
    { x: 56, z: -10, rot: Math.PI / 2, title: 'HOSPITAL +', sub: '24 Hr Emergency', bg: '#0369a1' },
  ].forEach((sg) => {
    const s = createCitySignboard(sg.title, sg.sub, sg.bg);
    s.rotation.y = sg.rot;
    addCulled(s, sg.x, sg.z, 175);
  });

  // H. Instanced Street Furniture: Benches, Paired Swachh Dustbins, Bollards, Electric Poles & Planter Shrubs!
  const benchSpots: Array<{ x: number; z: number; rot: number }> = [];
  const binSpots: Array<{ x: number; z: number; green: boolean }> = [];
  const bollardSpots: Array<{ x: number; z: number }> = [];
  const poleSpots: Array<{ x: number; z: number; rot: number }> = [];
  const shrubSpots: Array<{ x: number; z: number; sc: number }> = [];

  for (let p = -98; p <= 98; p += 22) {
    // Along central avenues
    if (Math.abs(p) > 29 && Math.abs(Math.abs(p) - 64) > 16) {
      benchSpots.push({ x: -9.2, z: p, rot: Math.PI / 2 });
      benchSpots.push({ x: 9.2, z: p + 8, rot: -Math.PI / 2 });
      binSpots.push({ x: -8.8, z: p + 2.2, green: true });
      binSpots.push({ x: -8.8, z: p + 2.85, green: false });
      binSpots.push({ x: 8.8, z: p - 2.2, green: true });
      binSpots.push({ x: 8.8, z: p - 2.85, green: false });
      shrubSpots.push({ x: -9.6, z: p - 5, sc: 0.9 });
      shrubSpots.push({ x: 9.6, z: p + 5, sc: 0.85 });

      // Cross avenue furniture
      binSpots.push({ x: p, z: -8.8, green: true });
      binSpots.push({ x: p + 0.65, z: -8.8, green: false });
      shrubSpots.push({ x: p + 4, z: 9.6, sc: 0.95 });
    }
    // Electric poles along secondary avenues (±64)
    if (Math.abs(p) > 15 && Math.abs(Math.abs(p) - 64) > 14) {
      poleSpots.push({ x: -70.8, z: p, rot: 0 });
      poleSpots.push({ x: 70.8, z: p, rot: Math.PI });
      poleSpots.push({ x: p, z: -70.8, rot: Math.PI / 2 });
      poleSpots.push({ x: p, z: 70.8, rot: -Math.PI / 2 });
    }
  }

  // Secondary avenue streetlights for consistent night illumination
  [-88, -40, 40, 88].forEach((pos) => {
    addStreetLamp(-70.2, pos, 0);
    addStreetLamp(70.2, pos, Math.PI);
    addStreetLamp(pos, -70.2, -Math.PI / 2);
    addStreetLamp(pos, 70.2, Math.PI / 2);
  });

  // Safety bollards ringing Central Chowk outer sidewalk edge
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const bx = Math.cos(a) * 26.8;
    const bz = Math.sin(a) * 26.8;
    if (Math.abs(bx) < 8 || Math.abs(bz) < 8) continue; // Keep road openings clear!
    bollardSpots.push({ x: bx, z: bz });
  }

  // Instanced Benches (seat + back merged visually as 2 ultra-cheap InstancedMeshes!)
  if (benchSpots.length > 0) {
    const seatInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.75, 0.12, 0.52), _m.wood, benchSpots.length);
    const backInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.75, 0.44, 0.1), _m.woodLight, benchSpots.length);
    benchSpots.forEach((b, i) => {
      dummy.position.set(b.x, 0.44, b.z);
      dummy.rotation.set(0, b.rot, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      seatInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(b.x - Math.sin(b.rot) * 0.22, 0.72, b.z - Math.cos(b.rot) * 0.22);
      dummy.updateMatrix();
      backInst.setMatrixAt(i, dummy.matrix);
    });
    seatInst.instanceMatrix.needsUpdate = true;
    backInst.instanceMatrix.needsUpdate = true;
    scene.add(seatInst, backInst);
  }

  // Instanced Paired Swachh Dustbins
  if (binSpots.length > 0) {
    const binInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.24, 0.2, 0.68, 8),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58 }),
      binSpots.length
    );
    binSpots.forEach((bn, i) => {
      dummy.position.set(bn.x, 0.34, bn.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      binInst.setMatrixAt(i, dummy.matrix);
      cTmp.setHex(bn.green ? 0x16a34a : 0x0284c7);
      binInst.setColorAt(i, cTmp);
    });
    binInst.instanceMatrix.needsUpdate = true;
    if (binInst.instanceColor) binInst.instanceColor.needsUpdate = true;
    scene.add(binInst);
  }

  // Instanced Roadside Bollards
  if (bollardSpots.length > 0) {
    const bolInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.14, 0.78, 8), _m.yellowPaint, bollardSpots.length);
    bollardSpots.forEach((bl, i) => {
      dummy.position.set(bl.x, 0.39, bl.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bolInst.setMatrixAt(i, dummy.matrix);
    });
    bolInst.instanceMatrix.needsUpdate = true;
    scene.add(bolInst);
  }

  // Instanced Indian Concrete Electric Poles + Cross-Arms
  if (poleSpots.length > 0) {
    const pShaft = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.18, 7.6, 6), _m.concrete, poleSpots.length);
    const pArm = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 0.14, 0.16), _m.metalDark, poleSpots.length);
    poleSpots.forEach((pl, i) => {
      dummy.position.set(pl.x, 3.8, pl.z);
      dummy.rotation.set(0, pl.rot, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pShaft.setMatrixAt(i, dummy.matrix);
      dummy.position.set(pl.x, 7.15, pl.z);
      dummy.updateMatrix();
      pArm.setMatrixAt(i, dummy.matrix);
    });
    pShaft.instanceMatrix.needsUpdate = true;
    pArm.instanceMatrix.needsUpdate = true;
    scene.add(pShaft, pArm);
  }

  // Instanced Sidewalk Terracotta Planters with Real 3D Individual-Leaf Shrubs & Fluttering-Petal Flowers!
  if (shrubSpots.length > 0) {
    const potInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.56, 0.44, 0.48, 10),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9, metalness: 0.0 }),
      shrubSpots.length
    );
    const shGeo = getRealShrubLeafGeometry('full');
    const shMat = createRealShrubLeafMaterial(false);
    const shInst = new THREE.InstancedMesh(shGeo, shMat, shrubSpots.length);

    const bloomsPerPot = 7;
    const bloomMat = createRealFlowerPetalMaterial(0.048);
    const bloomInst = new THREE.InstancedMesh(getRealMultiPetalFlowerGeometry(7), bloomMat, shrubSpots.length * bloomsPerPot);
    const bloomPalette = [0xec4899, 0xf97316, 0xef4444, 0xfacc15, 0xa855f7, 0xffffff];

    let fIdx = 0;
    shrubSpots.forEach((sh, i) => {
      dummy.position.set(sh.x, 0.24, sh.z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(sh.sc, 1, sh.sc);
      dummy.updateMatrix();
      potInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(sh.x, 0.38, sh.z);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.scale.set(sh.sc * 1.05, sh.sc * 0.92, sh.sc * 1.05);
      dummy.updateMatrix();
      shInst.setMatrixAt(i, dummy.matrix);
      cTmp.setHSL(0.28 + (i % 3) * 0.02, 0.34, 0.8 + (i % 2) * 0.1);
      shInst.setColorAt(i, cTmp);

      const hex = bloomPalette[i % bloomPalette.length];
      for (let b = 0; b < bloomsPerPot; b++) {
        const ba = (b / bloomsPerPot) * Math.PI * 2 + i * 0.5;
        const br = (0.18 + (b % 2) * 0.16) * sh.sc;
        dummy.position.set(sh.x + Math.cos(ba) * br, 0.72 + (b % 2) * 0.18 * sh.sc, sh.z + Math.sin(ba) * br);
        dummy.rotation.set(0.32, ba, ((b % 3) - 1) * 0.18);
        dummy.scale.setScalar(sh.sc * 0.9);
        dummy.updateMatrix();
        bloomInst.setMatrixAt(fIdx, dummy.matrix);
        cTmp.setHex(b === 0 ? 0xfacc15 : hex);
        bloomInst.setColorAt(fIdx, cTmp);
        fIdx++;
      }
    });
    potInst.instanceMatrix.needsUpdate = true;
    shInst.instanceMatrix.needsUpdate = true;
    bloomInst.instanceMatrix.needsUpdate = true;
    if (shInst.instanceColor) shInst.instanceColor.needsUpdate = true;
    if (bloomInst.instanceColor) bloomInst.instanceColor.needsUpdate = true;
    shInst.computeBoundingSphere();
    bloomInst.computeBoundingSphere();
    scene.add(potInst, shInst, bloomInst);
  }

  // I. Ambient Chatting NPC Pairs around Parks, Tea Stalls & Market Areas
  const chatPairs = [
    { x: -14.5, z: -15.5 },
    { x: 25.5, z: -15.2 },
    { x: 37, z: -15.2 },
    { x: -27, z: -15.2 },
    { x: 26, z: 15.2 },
    { x: -26, z: 15.2 },
    { x: -38.5, z: 32 },
    { x: 34, z: -42 },
    { x: 56, z: -50 },
    { x: -56, z: 50 },
  ];
  chatPairs.forEach((cp, ci) => {
    if (propMult < 0.5 && ci % 2 === 1) return;
    if (!isClearOfCityRoads(cp.x, cp.z, 0.6)) return;
    for (let k = 0; k < 2; k++) {
      const ang = ci * 0.9 + k * Math.PI;
      const p = createMiniPerson(
        _m.kurtaColors[(ci * 3 + k * 2) % _m.kurtaColors.length],
        _m.skinColors[(ci + k) % _m.skinColors.length],
        (ci + k) % 3 === 0
      );
      p.group.position.set(cp.x + Math.cos(ang) * 0.72, 0, cp.z + Math.sin(ang) * 0.72);
      p.group.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang));
      scene.add(p.group);
      activity.ambientNpcs.push({
        group: p.group,
        head: p.head,
        armR: p.armR,
        phase: ci * 1.4 + k * 2.1,
        kind: 'chat',
      });
    }
  });

  // J. Ambient Pedestrians Walking Across Zebra Crosswalks!
  const crossings: Array<{ sx: number; sz: number; ex: number; ez: number; axis: 'ns' | 'ew' }> = [
    { sx: -7.6, sz: -27.5, ex: 7.6, ez: -27.5, axis: 'ew' },
    { sx: 7.6, sz: 27.5, ex: -7.6, ez: 27.5, axis: 'ew' },
    { sx: -27.5, sz: -7.6, ex: -27.5, ez: 7.6, axis: 'ns' },
    { sx: 27.5, sz: 7.6, ex: 27.5, ez: -7.6, axis: 'ns' },
    { sx: -69.5, sz: -49, ex: -58.5, ez: -49, axis: 'ew' },
    { sx: 58.5, sz: -49, ex: 69.5, ez: -49, axis: 'ew' },
    { sx: -69.5, sz: 49, ex: -58.5, ez: 49, axis: 'ew' },
    { sx: 58.5, sz: 49, ex: 69.5, ez: 49, axis: 'ew' },
  ];
  crossings.forEach((cr, idx) => {
    const count = propMult >= 0.7 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const mp = createMiniPerson(
        _m.kurtaColors[(idx * 2 + k + 4) % _m.kurtaColors.length],
        _m.skinColors[(idx + k) % _m.skinColors.length],
        (idx + k) % 2 === 1
      );
      scene.add(mp.group);
      activity.pedestrians.push({
        group: mp.group,
        legL: mp.legL,
        legR: mp.legR,
        armL: mp.armL,
        armR: mp.armR,
        startX: k === 0 ? cr.sx : cr.ex,
        startZ: k === 0 ? cr.sz : cr.ez,
        endX: k === 0 ? cr.ex : cr.sx,
        endZ: k === 0 ? cr.ez : cr.sz,
        phase: (idx * 0.31 + k * 0.55) % 1,
        speed: 0.16 + (idx % 3) * 0.03,
        axis: cr.axis,
      });
    }
  });

  return activity;
}

// ---------------------------------------------------------------------------
// 5. Lightweight Per-Frame Update (Signals, Pedestrians, Fountains, Distance LOD)
// ---------------------------------------------------------------------------
export function updateCityWorldActivity(
  act: CityWorldActivity,
  dt: number,
  playerX: number,
  playerZ: number
): void {
  act.signalClock = (act.signalClock + dt) % 16; // 16s full cycle (Green -> Yellow -> Red)
  act.animClock += dt;
  const t = act.animClock;

  // Cycle traffic signals naturally: 0-6.5s NS Green, 6.5-8s NS Yellow, 8-14.5s EW Green, 14.5-16s EW Yellow
  const c = act.signalClock;
  for (let i = 0; i < act.signals.length; i++) {
    const s = act.signals[i];
    let state: 'g' | 'y' | 'r' = 'r';
    if (s.axis === 'ns') {
      state = c < 6.5 ? 'g' : c < 8 ? 'y' : 'r';
    } else {
      state = c < 8 ? 'r' : c < 14.5 ? 'g' : 'y';
    }
    s.redMat.emissiveIntensity = state === 'r' ? 1.15 : 0.06;
    s.yellowMat.emissiveIntensity = state === 'y' ? 1.15 : 0.06;
    s.greenMat.emissiveIntensity = state === 'g' ? 1.15 : 0.06;
  }

  // Animated fountain spray pulse
  for (let i = 0; i < act.fountains.length; i++) {
    const f = act.fountains[i];
    const pulse = 0.88 + Math.sin(t * 4.5 + f.phase) * 0.14;
    f.ring.scale.setScalar(0.92 + ((t * 0.85 + f.phase) % 1) * 0.42);
    for (let j = 0; j < f.jets.length; j++) {
      f.jets[j].scale.set(1, pulse + (j % 2) * 0.12, 1);
    }
  }

  // Animated playground swing gentle back-and-forth arc
  for (let i = 0; i < act.swingPivots.length; i++) {
    const sw = act.swingPivots[i];
    sw.pivot.rotation.x = Math.sin(t * 1.9 + sw.phase) * 0.34;
  }

  // Cute sitting park puppy wagging tail & gentle head tilt
  for (let i = 0; i < act.dogTails.length; i++) {
    const dg = act.dogTails[i];
    dg.tail.rotation.y = Math.sin(t * 7.8 + dg.phase) * 0.58;
    dg.head.rotation.z = Math.sin(t * 1.6 + dg.phase) * 0.12;
  }

  // Subtle ambient chatting/vendor/waiting body motion
  for (let i = 0; i < act.ambientNpcs.length; i++) {
    const n = act.ambientNpcs[i];
    if (!n.group.visible) continue;
    if (n.kind === 'chat') {
      n.head.rotation.y = Math.sin(t * 2.1 + n.phase) * 0.25;
      n.armR.rotation.x = Math.sin(t * 3.4 + n.phase) * 0.45 - 0.35;
    } else if (n.kind === 'vendor') {
      n.armR.rotation.x = Math.sin(t * 2.8 + n.phase) * 0.55 - 0.4;
    } else {
      n.head.rotation.y = Math.sin(t * 1.1 + n.phase) * 0.45;
    }
  }

  // Zebra-crossing pedestrians synced smoothly with their crossing signal
  for (let i = 0; i < act.pedestrians.length; i++) {
    const p = act.pedestrians[i];
    const canWalk =
      p.axis === 'ew' ? c < 7.2 || p.phase > 0.15 : c >= 7.8 && c < 15.2 || p.phase > 0.15;
    if (canWalk) {
      p.phase += p.speed * dt;
      if (p.phase >= 1) {
        p.phase = 0;
        const tx = p.startX; p.startX = p.endX; p.endX = tx;
        const tz = p.startZ; p.startZ = p.endZ; p.endZ = tz;
      }
    }
    const px = p.startX + (p.endX - p.startX) * p.phase;
    const pz = p.startZ + (p.endZ - p.startZ) * p.phase;
    p.group.position.set(px, 0, pz);
    p.group.rotation.y = Math.atan2(p.endX - p.startX, p.endZ - p.startZ);
    const swing = canWalk ? Math.sin(t * 7.5 + i * 1.3) * 0.52 : 0;
    p.legL.rotation.x = swing;
    p.legR.rotation.x = -swing;
    p.armL.rotation.x = -swing * 0.7;
    p.armR.rotation.x = swing * 0.7;
  }

  // Distance-based LOD / visibility culling every 6 frames (huge Android mobile FPS win!)
  act.cullTick = (act.cullTick + 1) % 6;
  if (act.cullTick === 0) {
    for (let i = 0; i < act.cullGroups.length; i++) {
      const cg = act.cullGroups[i];
      const dx = cg.x - playerX;
      const dz = cg.z - playerZ;
      cg.group.visible = dx * dx + dz * dz <= cg.maxDist * cg.maxDist;
    }
  }
}
