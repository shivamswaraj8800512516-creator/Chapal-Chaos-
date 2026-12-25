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

  // Outer carved stone basin rim
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.35, 0.58, 24), _m.sandstone);
  rim.position.y = 0.29;
  rim.castShadow = true;
  rim.receiveShadow = true;
  g.add(rim);

  // Inner animated water disc (tagged so GameWorld upgrades it to GLSL animated water!)
  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(radius - 0.32, radius - 0.32, 0.46, 24),
    new THREE.MeshStandardMaterial({ color: 0x0e8ca3, roughness: 0.14, metalness: 0.2 })
  );
  water.position.y = 0.32;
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

  // 4 corner marigold flowerbeds
  const bedMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.78 });
  const bedCols = [0xf59e0b, 0xef4444, 0xfacc15, 0xec4899];
  [
    [-w * 0.3, -d * 0.28],
    [w * 0.3, -d * 0.28],
    [-w * 0.3, d * 0.28],
    [w * 0.3, d * 0.28],
  ].forEach(([fx, fz], i) => {
    const patch = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 1.8), _m.grassAlt);
    patch.position.set(fx, 0.22, fz);
    g.add(patch);
    for (let k = 0; k < 3; k++) {
      const fl = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.32, 0),
        i === 0 ? bedMat : new THREE.MeshStandardMaterial({ color: bedCols[(i + k) % bedCols.length], roughness: 0.78 })
      );
      fl.position.set(fx - 0.65 + k * 0.65, 0.44, fz);
      g.add(fl);
    }
  });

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

  // C. Small Neighborhood Park + Fountain + Devotees Area (Clean clearance from houses & roads)
  const park1 = createSmallCityPark(14, 11);
  addCulled(park1.group, -34, 49.5, 185);
  if (park1.fountain) activity.fountains.push(park1.fountain);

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

  // Instanced Sidewalk Planter Shrubs & Pots
  if (shrubSpots.length > 0) {
    const potInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.55, 0.42, 0.48, 8),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9 }),
      shrubSpots.length
    );
    const shInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.62, 0),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }),
      shrubSpots.length
    );
    shrubSpots.forEach((sh, i) => {
      dummy.position.set(sh.x, 0.24, sh.z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(sh.sc, 1, sh.sc);
      dummy.updateMatrix();
      potInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(sh.x, 0.76, sh.z);
      dummy.scale.set(sh.sc * 1.1, sh.sc * 0.95, sh.sc * 1.1);
      dummy.updateMatrix();
      shInst.setMatrixAt(i, dummy.matrix);
      cTmp.setHSL(0.29 + (i % 4) * 0.02, 0.56, 0.28 + (i % 3) * 0.05);
      shInst.setColorAt(i, cTmp);
    });
    potInst.instanceMatrix.needsUpdate = true;
    shInst.instanceMatrix.needsUpdate = true;
    if (shInst.instanceColor) shInst.instanceColor.needsUpdate = true;
    scene.add(potInst, shInst);
  }

  // I. Ambient Chatting NPC Pairs around Parks, Tea Stalls & Market Areas
  const chatPairs = [
    { x: -14.5, z: -15.5 },
    { x: 25.5, z: -15.2 },
    { x: 37, z: -15.2 },
    { x: -27, z: -15.2 },
    { x: 26, z: 15.2 },
    { x: -26, z: 15.2 },
    { x: -34, z: 50 },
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
