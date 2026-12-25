/**
 * Rich Procedural Indian Village Details & Living Rural Activity
 * Applied strictly to the Village Map (preserves Rainy, City, Night, Mela untouched).
 * - Extra wheat, rice, mustard & sugarcane crop patches
 * - Animated irrigation water channels (GLSL-upgraded), wooden footbridges & diesel water pumps
 * - Buffaloes, chickens, cows & goats with natural head-bob, tail-swish & pecking animations
 * - Living mud-house courtyards: charpais, terracotta matkas, chulha cooking areas & instanced fences
 * - Village commerce: tea stalls, kirana shop, vegetable carts & bicycle repair shop
 * - Mango trees, banyans, instanced bamboo clusters, bushes & roadside plants
 * - Farmers tending fields, sitting/chatting villagers on charpais/chaupal & shopkeepers
 * - Small village temple, direction signboards, instanced electricity poles & village streetlights
 * - Android optimized: InstancedMesh batching, shared materials & distance culling
 */

import * as THREE from 'three';
import { createSabziCart } from './cityDetails';
import { GraphicsQuality, GRAPHICS_PRESETS } from './graphicsQuality';
import {
  distanceToNearestVillageRoad,
  VILLAGE_BAGICHA,
  VILLAGE_BAZAAR,
  VILLAGE_CROP_FIELDS,
  VILLAGE_HUTS,
  VILLAGE_LAKE,
  VILLAGE_PLOWED_FIELDS,
} from './villageLayout';

export interface AnimatedVillageAnimal {
  group: THREE.Group;
  head: THREE.Group;
  tail?: THREE.Mesh;
  kind: 'buffalo' | 'cow' | 'goat' | 'chicken';
  homeX: number;
  homeZ: number;
  phase: number;
  wanderRadius: number;
  speed: number;
}

export interface AnimatedVillagePerson {
  group: THREE.Group;
  head: THREE.Mesh;
  armR: THREE.Mesh;
  kind: 'farmer' | 'chat' | 'sitting' | 'vendor';
  phase: number;
}

export interface WaterPumpHandle {
  stream: THREE.Mesh;
  wheel: THREE.Mesh;
  phase: number;
}

export interface VillageWorldActivity {
  animals: AnimatedVillageAnimal[];
  people: AnimatedVillagePerson[];
  pumps: WaterPumpHandle[];
  fires: THREE.Mesh[];
  cullGroups: Array<{ group: THREE.Group; x: number; z: number; maxDist: number }>;
  clock: number;
  cullTick: number;
}

export interface VillagePlacementCallbacks {
  registerObstacle: (kind: 'house' | 'tree', x: number, z: number, r: number, maxY: number) => void;
  addCropPatch: (kind: 'sarson' | 'gehu' | 'makka' | 'ganna' | 'dhan', x: number, z: number, w: number, d: number) => void;
  addBanyanTree: (x: number, z: number, scale: number) => void;
  addMangoTree: (x: number, z: number, scale: number) => void;
  addChaiTapri: (x: number, z: number, rotY: number) => void;
  addSmallTemple: (x: number, z: number, rotY: number) => void;
  addWell: (x: number, z: number) => void;
  addHandpump: (x: number, z: number, rotY: number) => void;
  addStreetLamp: (x: number, z: number, rotY: number) => void;
}

// Cached signboard textures
const _vSignCache = new Map<string, THREE.CanvasTexture>();
function makeVillageSign(text: string, bg: string, fg: string, sub?: string): THREE.CanvasTexture {
  const key = `${text}|${bg}|${fg}|${sub || ''}`;
  const found = _vSignCache.get(key);
  if (found) return found;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 250, 58);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (sub) {
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText(text, 128, 24);
    ctx.font = 'bold 13px sans-serif';
    ctx.globalAlpha = 0.9;
    ctx.fillText(sub, 128, 46);
    ctx.globalAlpha = 1;
  } else {
    ctx.font = 'bold 23px sans-serif';
    ctx.fillText(text, 128, 33);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _vSignCache.set(key, tex);
  return tex;
}

// Shared lightweight PBR materials
const _vm = {
  wood: new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.9 }),
  woodLight: new THREE.MeshStandardMaterial({ color: 0xb07a45, roughness: 0.88 }),
  bamboo: new THREE.MeshStandardMaterial({ color: 0x5c8a32, roughness: 0.82 }),
  rope: new THREE.MeshStandardMaterial({ color: 0xd4a373, roughness: 0.95 }),
  clay: new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9 }),
  terracotta: new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.84 }),
  stone: new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.55 }),
  blueTarp: new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.72 }),
  greenTarp: new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.78 }),
  darkSkin: new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.82 }),
  cowWhite: new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.86 }),
  cowBrown: new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.86 }),
  skinColors: [0xc68658, 0xb57245, 0xd9a074, 0x9c5f39],
  kurtaColors: [0xf59e0b, 0x0284c7, 0xdc2626, 0x16a34a, 0xf8fafc, 0xe11d48, 0x7c3aed, 0xea580c],
};

// Check if (x,z) is clear of roads, crop fields, plowed fields, bazaar, bagicha & lake
function isOpenVillageMeadow(x: number, z: number, pad: number = 3.0): boolean {
  if (Math.abs(x) > 172 || Math.abs(z) > 172) return false;
  if (distanceToNearestVillageRoad(x, z) < pad) return false;

  // Bazaar
  if (Math.abs(x - VILLAGE_BAZAAR.x) < VILLAGE_BAZAAR.w * 0.5 + pad && Math.abs(z - VILLAGE_BAZAAR.z) < VILLAGE_BAZAAR.d * 0.5 + pad) {
    return false;
  }
  // Bagicha
  if (Math.abs(x - VILLAGE_BAGICHA.x) < VILLAGE_BAGICHA.w * 0.5 + pad && Math.abs(z - VILLAGE_BAGICHA.z) < VILLAGE_BAGICHA.d * 0.5 + pad) {
    return false;
  }
  // Lake ellipse
  const ldx = (x - VILLAGE_LAKE.x) / (VILLAGE_LAKE.rx + 4 + pad);
  const ldz = (z - VILLAGE_LAKE.z) / (VILLAGE_LAKE.rz + 4 + pad);
  if (ldx * ldx + ldz * ldz < 1) return false;

  // Crop & plowed fields
  for (const f of VILLAGE_CROP_FIELDS) {
    if (Math.abs(x - f.x) < f.w * 0.5 + pad && Math.abs(z - f.z) < f.d * 0.5 + pad) return false;
  }
  for (const p of VILLAGE_PLOWED_FIELDS) {
    if (Math.abs(x - p.x) < p.w * 0.5 + pad && Math.abs(z - p.z) < p.d * 0.5 + pad) return false;
  }

  return true;
}

// ---------------------------------------------------------------------------
// 1. Mud-House Courtyard Props (Charpai, Clay Matkas, Clay Chulha Fire)
// ---------------------------------------------------------------------------
function createCharpai(): THREE.Group {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 1.0), _vm.rope);
  top.position.y = 0.44;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  const frameGeoL = new THREE.BoxGeometry(2.0, 0.1, 0.08);
  [-0.5, 0.5].forEach((rz) => {
    const f = new THREE.Mesh(frameGeoL, _vm.wood);
    f.position.set(0, 0.42, rz);
    g.add(f);
  });
  const legGeo = new THREE.CylinderGeometry(0.05, 0.045, 0.46, 6);
  [
    [-0.9, -0.45],
    [0.9, -0.45],
    [-0.9, 0.45],
    [0.9, 0.45],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, _vm.wood);
    leg.position.set(lx, 0.23, lz);
    g.add(leg);
  });
  return g;
}

function createClayPotsCluster(): THREE.Group {
  const g = new THREE.Group();
  const matkaGeo = new THREE.SphereGeometry(0.24, 9, 7);
  [
    { x: 0, z: 0, s: 1.0 },
    { x: 0.46, z: 0.14, s: 0.82 },
    { x: 0.22, z: -0.32, s: 0.72 },
  ].forEach((p) => {
    const m = new THREE.Mesh(matkaGeo, _vm.terracotta);
    m.scale.set(p.s, p.s * 0.92, p.s);
    m.position.set(p.x, 0.22 * p.s, p.z);
    g.add(m);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * p.s, 0.11 * p.s, 0.12 * p.s, 8), _vm.terracotta);
    neck.position.set(p.x, 0.43 * p.s, p.z);
    g.add(neck);
  });
  return g;
}

function createChulhaCookingArea(): { group: THREE.Group; fire: THREE.Mesh } {
  const g = new THREE.Group();
  const stove = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.34, 0.65), _vm.clay);
  stove.position.y = 0.17;
  g.add(stove);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.26, 9), _vm.metal);
  pot.position.set(0, 0.44, 0);
  g.add(pot);
  const fire = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.32, 6),
    new THREE.MeshBasicMaterial({ color: 0xff6b00 })
  );
  fire.position.set(0, 0.24, 0.28);
  g.add(fire);
  // Small firewood logs
  const log = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 5), _vm.wood);
  log.rotation.x = Math.PI / 2;
  log.position.set(0, 0.06, 0.36);
  g.add(log);
  return { group: g, fire };
}

// ---------------------------------------------------------------------------
// 2. Village Shops: Kirana Dukaan & Bicycle Repair Shop
// ---------------------------------------------------------------------------
function createVillageKiranaShop(): THREE.Group {
  const g = new THREE.Group();
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 3.1, 3.4),
    new THREE.MeshStandardMaterial({ color: 0xe9d5b0, roughness: 0.9 })
  );
  wall.position.y = 1.55;
  wall.castShadow = true;
  wall.receiveShadow = true;
  g.add(wall);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.2, 4.4), _vm.greenTarp);
  roof.position.set(0, 3.15, 0.35);
  roof.rotation.x = 0.14;
  roof.castShadow = true;
  g.add(roof);
  const counter = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.95, 0.72), _vm.woodLight);
  counter.position.set(0, 0.48, 1.9);
  g.add(counter);
  // Jute grain sacks beside shop
  [-1.9, -1.45].forEach((sx, i) => {
    const sack = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.56 + i * 0.08, 7), _vm.rope);
    sack.position.set(sx, 0.28, 1.85);
    g.add(sack);
  });
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.68, 0.12),
    new THREE.MeshStandardMaterial({
      map: makeVillageSign('VERMA KIRANA', '#14532d', '#fef08a', 'Atta · Daal · Tel · Chai'),
      roughness: 0.68,
    })
  );
  sign.position.set(0, 3.55, 1.82);
  g.add(sign);
  return g;
}

function createCycleRepairShop(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.18, 3.2), _vm.clay);
  base.position.y = 0.09;
  g.add(base);
  // 4 bamboo corner posts
  [
    [-1.9, -1.35],
    [1.9, -1.35],
    [-1.9, 1.35],
    [1.9, 1.35],
  ].forEach(([px, pz]) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2.75, 6), _vm.wood);
    p.position.set(px, 1.4, pz);
    g.add(p);
  });
  // Blue tarp shade
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 3.7), _vm.blueTarp);
  roof.position.set(0, 2.8, 0);
  roof.rotation.x = 0.12;
  roof.castShadow = true;
  g.add(roof);
  // Hanging & leaning spare bicycle wheels
  const wheelGeo = new THREE.TorusGeometry(0.45, 0.06, 6, 14);
  for (let i = 0; i < 3; i++) {
    const w = new THREE.Mesh(wheelGeo, _vm.darkSkin);
    w.position.set(-1.3 + i * 0.65, 1.95, 1.3);
    g.add(w);
  }
  const leanWheel = new THREE.Mesh(wheelGeo, _vm.darkSkin);
  leanWheel.position.set(1.35, 0.52, 1.15);
  leanWheel.rotation.y = 0.35;
  g.add(leanWheel);
  // Air pump stand
  const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.9, 6), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }));
  pump.position.set(0.55, 0.54, 0.95);
  g.add(pump);
  // Signboard
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 0.62, 0.1),
    new THREE.MeshStandardMaterial({
      map: makeVillageSign('CYCLE MISTRI', '#0c4a6e', '#fef08a', 'Hawa · Puncture · Repair'),
      roughness: 0.65,
    })
  );
  sign.position.set(0, 3.16, 1.42);
  g.add(sign);
  return g;
}

// ---------------------------------------------------------------------------
// 3. Irrigation Channels, Wooden Footbridge & Diesel Tube-Well Water Pump
// ---------------------------------------------------------------------------
function createIrrigationChannel(pA: { x: number; z: number }, pB: { x: number; z: number }, width: number = 2.6): THREE.Group {
  const g = new THREE.Group();
  const dx = pB.x - pA.x;
  const dz = pB.z - pA.z;
  const len = Math.hypot(dx, dz);
  const midX = (pA.x + pB.x) * 0.5;
  const midZ = (pA.z + pB.z) * 0.5;
  const angle = Math.atan2(dx, dz);

  const bank = new THREE.Mesh(new THREE.BoxGeometry(width + 1.0, 0.14, len + 0.6), _vm.clay);
  bank.position.y = 0.07;
  bank.receiveShadow = true;
  g.add(bank);

  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(width, len),
    new THREE.MeshStandardMaterial({ color: 0x168aad, roughness: 0.16, metalness: 0.18 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.165;
  water.userData.isWaterSurface = true;
  water.userData.waterStyle = 'canal';
  g.add(water);

  g.position.set(midX, 0, midZ);
  g.rotation.y = angle;
  return g;
}

function createSmallWoodenBridge(width: number = 3.8): THREE.Group {
  const g = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.18, 3.2), _vm.wood);
  deck.position.y = 0.34;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);
  [-1.4, 1.4].forEach((rz) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.1, 0.1), _vm.woodLight);
    rail.position.set(0, 1.05, rz);
    g.add(rail);
    [-width * 0.44, 0, width * 0.44].forEach((px) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.85, 0.12), _vm.wood);
      post.position.set(px, 0.72, rz);
      g.add(post);
    });
  });
  return g;
}

function createDieselWaterPump(): { group: THREE.Group; handle: WaterPumpHandle } {
  const g = new THREE.Group();
  const pad = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.24, 2.2), _vm.stone);
  pad.position.y = 0.12;
  g.add(pad);
  const engine = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.78, 0.75),
    new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.55, metalness: 0.35 })
  );
  engine.position.set(-0.35, 0.63, 0);
  engine.castShadow = true;
  g.add(engine);
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 12), _vm.darkSkin);
  wheel.rotation.x = Math.PI / 2;
  wheel.position.set(-0.35, 0.65, 0.44);
  g.add(wheel);
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.25, 8), _vm.metal);
  pipe.rotation.z = Math.PI / 2;
  pipe.position.set(0.65, 0.88, 0);
  g.add(pipe);
  // Brick collection trough
  const trough = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.38, 1.2), _vm.terracotta);
  trough.position.set(1.25, 0.24, 0);
  g.add(trough);
  const tWater = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.95),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.16 })
  );
  tWater.rotation.x = -Math.PI / 2;
  tWater.position.set(1.25, 0.45, 0);
  tWater.userData.isWaterSurface = true;
  g.add(tWater);
  // Gushing water stream
  const stream = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.14, 0.52, 7),
    new THREE.MeshBasicMaterial({ color: 0xbfe7ff, transparent: true, opacity: 0.72 })
  );
  stream.position.set(1.26, 0.66, 0);
  g.add(stream);
  return { group: g, handle: { stream, wheel, phase: Math.random() * Math.PI * 2 } };
}

// ---------------------------------------------------------------------------
// 4. Village Animals (Buffaloes, Cows, Goats, Chickens)
// ---------------------------------------------------------------------------
function createVillageQuadruped(kind: 'buffalo' | 'cow' | 'goat'): {
  group: THREE.Group;
  head: THREE.Group;
  tail: THREE.Mesh;
} {
  const g = new THREE.Group();
  const isBuf = kind === 'buffalo';
  const isGoat = kind === 'goat';
  const sc = isBuf ? 1.15 : isGoat ? 0.52 : 0.96;
  const mat = isBuf ? _vm.darkSkin : isGoat ? _vm.cowWhite : _vm.cowBrown;

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.86 * sc, 0.68 * sc, 1.55 * sc), mat);
  body.position.y = 0.85 * sc;
  body.castShadow = true;
  g.add(body);

  const legGeo = new THREE.BoxGeometry(0.16 * sc, 0.62 * sc, 0.16 * sc);
  [
    [-0.28, -0.52],
    [0.28, -0.52],
    [-0.28, 0.52],
    [0.28, 0.52],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, mat);
    leg.position.set(lx * sc, 0.31 * sc, lz * sc);
    g.add(leg);
  });

  const head = new THREE.Group();
  head.position.set(0, 1.02 * sc, 0.82 * sc);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.46 * sc, 0.42 * sc, 0.58 * sc), mat);
  skull.position.z = 0.2 * sc;
  head.add(skull);

  if (isBuf || kind === 'cow') {
    const hornGeo = new THREE.ConeGeometry(0.06 * sc, 0.38 * sc, 5);
    [-1, 1].forEach((side) => {
      const h = new THREE.Mesh(hornGeo, _vm.rope);
      h.position.set(side * 0.28 * sc, 0.26 * sc, 0.1 * sc);
      h.rotation.z = side * (isBuf ? -0.95 : -0.5);
      h.rotation.x = isBuf ? -0.5 : 0;
      head.add(h);
    });
  }
  g.add(head);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06 * sc, 0.48 * sc, 0.06 * sc), mat);
  tail.position.set(0, 0.72 * sc, -0.82 * sc);
  g.add(tail);

  return { group: g, head, tail };
}

function createVillageChicken(variant: number): { group: THREE.Group; head: THREE.Group } {
  const g = new THREE.Group();
  const cols = [0xf8fafc, 0xb45309, 0xd97706, 0x7c2d12];
  const mat = new THREE.MeshStandardMaterial({ color: cols[variant % cols.length], roughness: 0.85 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 7, 6), mat);
  body.scale.set(0.85, 0.78, 1.2);
  body.position.y = 0.24;
  g.add(body);
  const head = new THREE.Group();
  head.position.set(0, 0.36, 0.22);
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 6), mat);
  head.add(h);
  const comb = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.12), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
  comb.position.set(0, 0.12, 0.02);
  head.add(comb);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.11, 4), new THREE.MeshStandardMaterial({ color: 0xfacc15 }));
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, -0.02, 0.14);
  head.add(beak);
  g.add(head);
  return { group: g, head };
}

// ---------------------------------------------------------------------------
// 5. Village People (Farmers, Sitting on Charpais, Chatting, Vendors)
// ---------------------------------------------------------------------------
function createVillagePerson(variant: number, sitting: boolean = false): {
  group: THREE.Group;
  head: THREE.Mesh;
  armR: THREE.Mesh;
} {
  const g = new THREE.Group();
  const kurtaMat = new THREE.MeshStandardMaterial({
    color: _vm.kurtaColors[variant % _vm.kurtaColors.length],
    roughness: 0.86,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: _vm.skinColors[variant % _vm.skinColors.length],
    roughness: 0.62,
  });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.92, 7), kurtaMat);
  body.position.y = sitting ? 0.88 : 1.04;
  g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 7), skinMat);
  head.position.y = sitting ? 1.56 : 1.72;
  g.add(head);
  // Turban / dupatta accent
  if (variant % 2 === 0) {
    const pagdi = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.08, 6, 10),
      new THREE.MeshStandardMaterial({ color: variant % 4 === 0 ? 0xf59e0b : 0xef4444, roughness: 0.85 })
    );
    pagdi.rotation.x = Math.PI / 2;
    pagdi.position.y = sitting ? 1.7 : 1.86;
    g.add(pagdi);
  }
  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 0.12), kurtaMat);
  armR.position.set(0.32, sitting ? 0.96 : 1.14, 0);
  g.add(armR);
  return { group: g, head, armR };
}

function createVillageSignboard(text: string, sub: string): THREE.Group {
  const g = new THREE.Group();
  [-0.95, 0.95].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.1, 6), _vm.wood);
    post.position.set(px, 1.55, 0);
    g.add(post);
  });
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(2.55, 0.82, 0.1),
    new THREE.MeshStandardMaterial({
      map: makeVillageSign(text, '#7c2d12', '#fef08a', sub),
      roughness: 0.68,
    })
  );
  board.position.set(0, 2.75, 0);
  g.add(board);
  return g;
}

// ---------------------------------------------------------------------------
// 6. Main Village Enrichment Builder
// ---------------------------------------------------------------------------
export function populateVillageWorldDetails(
  scene: THREE.Scene,
  quality: GraphicsQuality,
  cb: VillagePlacementCallbacks
): VillageWorldActivity {
  const act: VillageWorldActivity = {
    animals: [],
    people: [],
    pumps: [],
    fires: [],
    cullGroups: [],
    clock: 0,
    cullTick: 0,
  };
  const mult = GRAPHICS_PRESETS[quality].foliageMultiplier;
  const addCulled = (group: THREE.Group, x: number, z: number, maxDist: number = 180) => {
    group.position.set(x, 0, z);
    scene.add(group);
    act.cullGroups.push({ group, x, z, maxDist });
  };

  // A. Extra Crop Patches (Wheat, Rice, Mustard & Sugarcane) for lush patchwork farmland
  const extraCrops: Array<{ kind: 'sarson' | 'gehu' | 'ganna' | 'dhan'; x: number; z: number; w: number; d: number }> = [
    { kind: 'gehu', x: 8, z: -84, w: 22, d: 18 },
    { kind: 'sarson', x: -92, z: 12, w: 20, d: 16 },
    { kind: 'dhan', x: -64, z: 96, w: 22, d: 18 },
    { kind: 'ganna', x: 84, z: 8, w: 18, d: 18 },
  ];
  extraCrops.forEach((ec) => cb.addCropPatch(ec.kind, ec.x, ec.z, ec.w, ec.d));

  // B. Irrigation Channels (Nahar) + Small Wooden Bridges + Diesel Water Pumps
  const channels = [
    { a: { x: 96, z: 62 }, b: { x: 74, z: 102 }, w: 2.8, bridge: { x: 85, z: 82, rot: 0.5 } },
    { a: { x: 118, z: 46 }, b: { x: 128, z: -34 }, w: 2.5, bridge: { x: 123, z: 6, rot: 0.1 } },
    { a: { x: -104, z: -82 }, b: { x: -84, z: -116 }, w: 2.4, bridge: { x: -94, z: -99, rot: 0.5 } },
    { a: { x: 42, z: -114 }, b: { x: 18, z: -84 }, w: 2.3, bridge: null },
  ];
  channels.forEach((ch) => {
    scene.add(createIrrigationChannel(ch.a, ch.b, ch.w));
    if (ch.bridge) {
      const br = createSmallWoodenBridge(4.0);
      br.position.set(ch.bridge.x, 0, ch.bridge.z);
      br.rotation.y = ch.bridge.rot;
      scene.add(br);
    }
  });

  // Diesel Tube-Well Water Pumps near active crop fields
  [
    { x: -104, z: -78, rot: 0 },
    { x: 108, z: -50, rot: Math.PI },
    { x: 40, z: 116, rot: 0.4 },
  ].forEach((ps) => {
    if (!isOpenVillageMeadow(ps.x, ps.z, 1.0) && Math.abs(ps.x) < 100) return;
    const { group, handle } = createDieselWaterPump();
    group.rotation.y = ps.rot;
    addCulled(group, ps.x, ps.z, 165);
    act.pumps.push(handle);
    cb.registerObstacle('house', ps.x, ps.z, 1.5, 2.0);
  });

  // Extra Wells & Hand Pumps across hamlets
  cb.addWell(-74, -36);
  cb.addHandpump(22, 18, 0.5);
  cb.addHandpump(-62, 36, -0.4);
  cb.addHandpump(98, 34, 1.2);

  // C. Small Extra Village Temple near NW hamlet
  cb.addSmallTemple(-86, -68, 0.4);

  // D. Village Shops: Extra Tea Stalls, Kirana, Vegetable Carts & Cycle Repair Shop
  cb.addChaiTapri(24, 2, -0.6);
  cb.addChaiTapri(-44, 18, 0.5);
  cb.addChaiTapri(84, -42, Math.PI * 0.8);

  const kirana = createVillageKiranaShop();
  kirana.rotation.y = -0.35;
  addCulled(kirana, -24, -18, 190);
  cb.registerObstacle('house', -24, -18, 2.6, 4.0);

  const cycleShop = createCycleRepairShop();
  cycleShop.rotation.y = 0.45;
  addCulled(cycleShop, 26, -12, 185);
  cb.registerObstacle('house', 26, -12, 2.4, 3.6);

  [
    { x: -12, z: 18, rot: 0.25 },
    { x: 18, z: -26, rot: -0.35 },
    { x: -52, z: 22, rot: 0.7 },
    { x: 88, z: 32, rot: Math.PI },
  ].forEach((sc, i) => {
    const cart = createSabziCart(i % 2 === 0);
    cart.rotation.y = sc.rot;
    addCulled(cart, sc.x, sc.z, 165);
    cb.registerObstacle('house', sc.x, sc.z, 1.3, 3.1);
  });

  // E. Living Mud-House Courtyards (Charpais, Clay Matkas, Chulha Cooking Areas + Sitting Villagers)
  VILLAGE_HUTS.forEach((hut, hi) => {
    if (mult < 0.5 && hi % 2 === 1) return;
    const fx = Math.sin(hut.r);
    const fz = Math.cos(hut.r);
    const cx = hut.x + fx * (4.4 * hut.s);
    const cz = hut.z + fz * (4.4 * hut.s);
    if (distanceToNearestVillageRoad(cx, cz) < 1.8) return;

    const yard = new THREE.Group();
    const charpai = createCharpai();
    charpai.position.set(-1.1, 0, 0);
    charpai.rotation.y = 0.25;
    yard.add(charpai);

    const pots = createClayPotsCluster();
    pots.position.set(1.2, 0, -0.5);
    yard.add(pots);

    if (hi % 2 === 0) {
      const ch = createChulhaCookingArea();
      ch.group.position.set(1.0, 0, 0.9);
      yard.add(ch.group);
      act.fires.push(ch.fire);
    }

    // Add a villager sitting on the charpai at every 3rd house
    if (hi % 3 === 0) {
      const vp = createVillagePerson(hi, true);
      vp.group.position.set(-1.1, 0.08, 0);
      vp.group.rotation.y = 0.25;
      yard.add(vp.group);
      act.people.push({ group: vp.group, head: vp.head, armR: vp.armR, kind: 'sitting', phase: hi * 0.9 });
    }

    yard.rotation.y = hut.r;
    addCulled(yard, cx, cz, 145);
  });

  // F. Instanced Village Wooden/Bamboo Fences along fields & hamlets
  const fencePosts: Array<{ x: number; z: number; rot: number }> = [];
  VILLAGE_CROP_FIELDS.forEach((cf) => {
    const hw = cf.w * 0.5 + 1.1;
    const hd = cf.d * 0.5 + 1.1;
    for (let s = -hw; s <= hw; s += 3.8) {
      if (Math.abs(s) > 3.2) {
        fencePosts.push({ x: cf.x + s, z: cf.z - hd, rot: 0 });
        fencePosts.push({ x: cf.x + s, z: cf.z + hd, rot: 0 });
      }
    }
    for (let s = -hd + 3; s <= hd - 3; s += 3.8) {
      fencePosts.push({ x: cf.x - hw, z: cf.z + s, rot: Math.PI / 2 });
      fencePosts.push({ x: cf.x + hw, z: cf.z + s, rot: Math.PI / 2 });
    }
  });
  if (fencePosts.length > 0) {
    const dummy = new THREE.Object3D();
    const postInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.09, 1.15, 5), _vm.wood, fencePosts.length);
    const railInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.6, 0.1, 0.08), _vm.woodLight, fencePosts.length);
    fencePosts.forEach((fp, i) => {
      dummy.position.set(fp.x, 0.57, fp.z);
      dummy.rotation.set(0, fp.rot, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(fp.x, 0.82, fp.z);
      dummy.updateMatrix();
      railInst.setMatrixAt(i, dummy.matrix);
    });
    postInst.instanceMatrix.needsUpdate = true;
    railInst.instanceMatrix.needsUpdate = true;
    scene.add(postInst, railInst);
  }

  // G. Instanced Tall Bamboo Clusters (Baans) near sugarcane, pond & edges
  const bambooClusters = [
    { x: 146, z: -48 }, { x: 144, z: -64 }, { x: 142, z: 74 }, { x: 102, z: 82 },
    { x: -138, z: 122 }, { x: -144, z: -28 }, { x: 32, z: 132 }, { x: -48, z: -132 },
  ];
  const stalksPer = mult >= 0.7 ? 10 : 6;
  const totalStalks = bambooClusters.length * stalksPer;
  const stalkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.12, 8.2, 5), _vm.bamboo, totalStalks);
  const leafInst = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1.15, 2.2, 6),
    new THREE.MeshStandardMaterial({ color: 0x3f7d20, roughness: 0.88 }),
    totalStalks
  );
  const dObj = new THREE.Object3D();
  let sIdx = 0;
  bambooClusters.forEach((bc, bi) => {
    for (let k = 0; k < stalksPer; k++) {
      const a = (k / stalksPer) * Math.PI * 2 + bi;
      const r = 0.6 + (k % 3) * 0.9;
      const hSc = 0.78 + ((bi + k) % 4) * 0.14;
      dObj.position.set(bc.x + Math.cos(a) * r, 4.1 * hSc, bc.z + Math.sin(a) * r);
      dObj.rotation.set(Math.sin(a) * 0.08, a, Math.cos(a) * 0.08);
      dObj.scale.set(1, hSc, 1);
      dObj.updateMatrix();
      stalkInst.setMatrixAt(sIdx, dObj.matrix);
      dObj.position.set(bc.x + Math.cos(a) * r, 8.0 * hSc, bc.z + Math.sin(a) * r);
      dObj.scale.set(0.95, 0.95, 0.95);
      dObj.updateMatrix();
      leafInst.setMatrixAt(sIdx, dObj.matrix);
      sIdx++;
    }
  });
  stalkInst.instanceMatrix.needsUpdate = true;
  leafInst.instanceMatrix.needsUpdate = true;
  scene.add(stalkInst, leafInst);

  // H. Extra Mango & Banyan Shade Trees across open meadows
  [
    { x: -16, z: -56, t: 'aam' }, { x: 46, z: -72, t: 'banyan' }, { x: -78, z: 62, t: 'aam' },
    { x: 66, z: 64, t: 'aam' }, { x: 18, z: 66, t: 'banyan' }, { x: -24, z: -124, t: 'aam' },
    { x: 148, z: -12, t: 'aam' }, { x: -148, z: 48, t: 'banyan' },
  ].forEach((tr, ti) => {
    if (!isOpenVillageMeadow(tr.x, tr.z, 2.5)) return;
    if (tr.t === 'aam') cb.addMangoTree(tr.x, tr.z, 0.95 + (ti % 2) * 0.14);
    else cb.addBanyanTree(tr.x, tr.z, 0.92 + (ti % 2) * 0.15);
  });

  // I. Animals: Buffaloes, Cows, Goats & Chickens with Natural Animations!
  const buffaloSpots = [
    { x: 98, z: 54 }, { x: 102, z: 72 }, { x: 76, z: 108 }, { x: -46, z: -96 },
    { x: 118, z: -26 }, { x: -116, z: 22 },
  ];
  buffaloSpots.forEach((sp, i) => {
    if (mult < 0.5 && i % 2 === 1) return;
    const b = createVillageQuadruped('buffalo');
    b.group.position.set(sp.x, 0, sp.z);
    scene.add(b.group);
    act.animals.push({
      group: b.group, head: b.head, tail: b.tail, kind: 'buffalo',
      homeX: sp.x, homeZ: sp.z, phase: i * 1.3, wanderRadius: 2.8, speed: 0.45,
    });
  });

  const cowSpots = [
    { x: -38, z: -28 }, { x: 42, z: -48 }, { x: 74, z: 22 }, { x: -84, z: 46 }, { x: -18, z: 104 },
  ];
  cowSpots.forEach((sp, i) => {
    const c = createVillageQuadruped('cow');
    c.group.position.set(sp.x, 0, sp.z);
    scene.add(c.group);
    act.animals.push({
      group: c.group, head: c.head, tail: c.tail, kind: 'cow',
      homeX: sp.x, homeZ: sp.z, phase: i * 1.7, wanderRadius: 3.2, speed: 0.55,
    });
  });

  const goatSpots = [
    { x: -56, z: 18 }, { x: 48, z: 32 }, { x: -102, z: -48 }, { x: 94, z: -64 },
  ];
  goatSpots.forEach((sp, i) => {
    const gt = createVillageQuadruped('goat');
    gt.group.position.set(sp.x, 0, sp.z);
    scene.add(gt.group);
    act.animals.push({
      group: gt.group, head: gt.head, tail: gt.tail, kind: 'goat',
      homeX: sp.x, homeZ: sp.z, phase: i * 2.1, wanderRadius: 2.4, speed: 0.85,
    });
  });

  // Pecking chicken flocks near huts & bazaar
  const chickenCenters = [
    { x: -46, z: 10 }, { x: 42, z: 8 }, { x: -36, z: 30 }, { x: -110, z: -36 }, { x: 112, z: 38 },
  ];
  chickenCenters.forEach((cc, ci) => {
    const flockCount = mult >= 0.7 ? 4 : 2;
    for (let k = 0; k < flockCount; k++) {
      const ch = createVillageChicken(ci + k);
      const x = cc.x + Math.cos(k * 1.6) * 1.6;
      const z = cc.z + Math.sin(k * 1.6) * 1.6;
      ch.group.position.set(x, 0, z);
      scene.add(ch.group);
      act.animals.push({
        group: ch.group, head: ch.head, kind: 'chicken',
        homeX: cc.x, homeZ: cc.z, phase: ci * 1.9 + k * 1.2, wanderRadius: 2.2, speed: 1.4,
      });
    }
  });

  // J. Farmers Tending Crop Fields + Chatting Villagers at Chaupal & Bazaar
  VILLAGE_CROP_FIELDS.forEach((cf, fi) => {
    const count = mult >= 0.7 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const fp = createVillagePerson(fi * 2 + k, false);
      fp.group.position.set(cf.x + (k === 0 ? -5 : 6), 0, cf.z + (k === 0 ? 4 : -4));
      fp.group.rotation.y = fi + k;
      scene.add(fp.group);
      act.people.push({ group: fp.group, head: fp.head, armR: fp.armR, kind: 'farmer', phase: fi * 1.5 + k * 2.2 });
    }
  });

  // Chatting circle around Bargad Chaupal (-34, 24)
  for (let i = 0; i < (mult >= 0.5 ? 5 : 3); i++) {
    const a = (i / 5) * Math.PI * 2;
    const cp = createVillagePerson(i + 3, i % 2 === 0);
    cp.group.position.set(-34 + Math.cos(a) * 6.4, i % 2 === 0 ? 0.32 : 0.36, 24 + Math.sin(a) * 6.4);
    cp.group.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
    scene.add(cp.group);
    act.people.push({ group: cp.group, head: cp.head, armR: cp.armR, kind: i % 2 === 0 ? 'sitting' : 'chat', phase: i * 1.2 });
  }

  // K. Direction Signboards, Instanced Electricity Poles & Warm Village Streetlights
  [
    { x: -18, z: 22, rot: 0.3, t: 'GAON BAZAAR', s: 'Taaza Fasal & Chai' },
    { x: 96, z: 54, rot: -1.1, t: 'PAKKA TALAB', s: 'Ghat & Machhli' },
    { x: 46, z: -30, rot: -0.6, t: 'GAON MANDIR', s: 'Shanti Mandir' },
    { x: -82, z: 76, rot: 0.8, t: 'GAON BAGICHA', s: 'Aam · Kela · Litchi' },
  ].forEach((sg) => {
    const board = createVillageSignboard(sg.t, sg.s);
    board.rotation.y = sg.rot;
    addCulled(board, sg.x, sg.z, 175);
  });

  const poleCoords = [
    [-86, -18], [-58, -22], [-22, -4], [18, -4], [52, -18], [88, -18],
    [-16, 44], [2, 74], [2, 118], [48, 28], [-64, 52],
  ];
  const poleShaft = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.16, 7.2, 6), _vm.stone, poleCoords.length);
  const poleArm = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.12, 0.14), _vm.metal, poleCoords.length);
  poleCoords.forEach(([px, pz], i) => {
    dObj.position.set(px, 3.6, pz);
    dObj.rotation.set(0, i * 0.4, 0);
    dObj.scale.set(1, 1, 1);
    dObj.updateMatrix();
    poleShaft.setMatrixAt(i, dObj.matrix);
    dObj.position.set(px, 6.75, pz);
    dObj.updateMatrix();
    poleArm.setMatrixAt(i, dObj.matrix);
  });
  poleShaft.instanceMatrix.needsUpdate = true;
  poleArm.instanceMatrix.needsUpdate = true;
  scene.add(poleShaft, poleArm);

  // Village streetlights at key crossroads & Bazaar
  [
    { x: -24, z: 16, r: 0 }, { x: 20, z: 14, r: Math.PI },
    { x: -26, z: 28, r: -0.6 }, { x: 46, z: -26, r: 0.4 },
    { x: 96, z: 60, r: 1.5 }, { x: -84, z: 80, r: -0.8 },
  ].forEach((lp) => cb.addStreetLamp(lp.x, lp.z, lp.r));

  return act;
}

// ---------------------------------------------------------------------------
// 7. Per-Frame Ambient Village Animation & Distance Culling
// ---------------------------------------------------------------------------
export function updateVillageWorldActivity(
  act: VillageWorldActivity,
  dt: number,
  playerX: number,
  playerZ: number
): void {
  act.clock += dt;
  const t = act.clock;

  // Animals grazing, tail-swishing & pecking
  for (let i = 0; i < act.animals.length; i++) {
    const a = act.animals[i];
    const ang = t * a.speed * 0.25 + a.phase;
    const tx = a.homeX + Math.cos(ang) * a.wanderRadius;
    const tz = a.homeZ + Math.sin(ang * 1.15) * a.wanderRadius;
    const dx = tx - a.group.position.x;
    const dz = tz - a.group.position.z;
    a.group.position.x = tx;
    a.group.position.z = tz;
    if (dx * dx + dz * dz > 0.0001) {
      a.group.rotation.y = Math.atan2(dx, dz);
    }
    if (a.kind === 'chicken') {
      a.head.rotation.x = Math.max(0, Math.sin(t * 7.5 + a.phase)) * 0.72;
    } else {
      a.head.rotation.x = Math.sin(t * 1.6 + a.phase) * 0.28 + 0.16;
      if (a.tail) a.tail.rotation.z = Math.sin(t * 4.2 + a.phase) * 0.42;
    }
  }

  // Farmers & chatting villagers subtle movement
  for (let i = 0; i < act.people.length; i++) {
    const p = act.people[i];
    if (p.kind === 'farmer') {
      p.armR.rotation.x = Math.sin(t * 3.8 + p.phase) * 0.7 - 0.55;
      p.head.rotation.x = 0.2 + Math.sin(t * 1.9 + p.phase) * 0.15;
    } else if (p.kind === 'chat') {
      p.head.rotation.y = Math.sin(t * 2.1 + p.phase) * 0.28;
      p.armR.rotation.x = Math.sin(t * 3.1 + p.phase) * 0.4 - 0.25;
    } else {
      p.head.rotation.y = Math.sin(t * 1.2 + p.phase) * 0.22;
    }
  }

  // Diesel tube-well pumps spinning + water stream pulse
  for (let i = 0; i < act.pumps.length; i++) {
    const pm = act.pumps[i];
    pm.wheel.rotation.z += dt * 7.5;
    pm.stream.scale.set(0.9 + Math.sin(t * 11 + pm.phase) * 0.15, 1, 0.9 + Math.cos(t * 9 + pm.phase) * 0.15);
  }

  // Chulha cooking fires subtle flicker
  for (let i = 0; i < act.fires.length; i++) {
    const f = act.fires[i];
    f.scale.setScalar(0.85 + Math.sin(t * 10 + i * 2.1) * 0.2);
  }

  // Distance-based visibility culling every 6 frames for Android smoothness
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
