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
import { attachTreeWindShader, FruitTreeKind, getLeafBoughPBR, getSmoothBarkPBR } from './proceduralModels';
import {
  BirdSpecies,
  buildRealisticBird,
  buildRealisticBuffalo,
  buildRealisticCow,
  buildRealisticGoat,
  buildRealisticPeacock,
  buildRealisticSheep,
} from './realisticAnimals';
import {
  distanceToNearestVillageRoad,
  getCanalRoadBridgeCrossings,
  isNearIrrigationCanal,
  VILLAGE_BAGICHA,
  VILLAGE_BAZAAR,
  VILLAGE_CANALS,
  VILLAGE_CROP_FIELDS,
  VILLAGE_HUTS,
  VILLAGE_LAKE,
  VILLAGE_PLOWED_FIELDS,
  VillageCanalSpec,
} from './villageLayout';

export interface AnimatedVillageAnimal {
  group: THREE.Group;
  head: THREE.Group;
  tail?: THREE.Object3D;
  fan?: THREE.Group;
  kind: 'buffalo' | 'cow' | 'goat' | 'sheep' | 'peacock' | 'chicken' | 'bird';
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
  splashRing: THREE.Mesh;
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
  addFruitTree?: (kind: FruitTreeKind, x: number, z: number, scale: number, heightScale?: number) => void;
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

  // Irrigation canals & banks
  if (isNearIrrigationCanal(x, z, pad)) return false;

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
function createIrrigationChannel(ch: VillageCanalSpec): THREE.Group {
  const g = new THREE.Group();
  const dx = ch.b.x - ch.a.x;
  const dz = ch.b.z - ch.a.z;
  const len = Math.hypot(dx, dz) || 1;
  const midX = (ch.a.x + ch.b.x) * 0.5;
  const midZ = (ch.a.z + ch.b.z) * 0.5;
  const angle = Math.atan2(dx, dz); // Local +Z runs from pA (-len/2) -> pB (+len/2)
  const width = ch.width;

  // Trim earthen outer banks away from Lake interior (so nothing blocks the sluice gate!) and crop interior
  const startBankTrim = ch.source === 'talab' ? 4.8 : 0.8;
  const endBankTrim = 2.0;
  const bankLen = Math.max(2.0, len - startBankTrim - endBankTrim);
  const bankCenterZ = -len * 0.5 + startBankTrim + bankLen * 0.5;

  // Recessed dark silt canal bed running continuously from source to field inlet
  const bedLen = Math.max(2.0, len - 1.2);
  const bedCenterZ = -len * 0.5 + 0.4 + bedLen * 0.5;
  const bed = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.16, 0.06, bedLen),
    new THREE.MeshStandardMaterial({ color: 0x15272b, roughness: 0.92 })
  );
  bed.position.set(0, 0.03, bedCenterZ);
  bed.receiveShadow = true;
  g.add(bed);

  // Tapered Left & Right clay embankments + inner wet stone/mossy lining flanking the canal outside Lake/Field
  const bankW = 0.62;
  const mossyCurbMat = new THREE.MeshStandardMaterial({ color: 0x4d6b38, roughness: 0.9 });
  [-1, 1].forEach((side) => {
    const bank = new THREE.Mesh(new THREE.BoxGeometry(bankW, 0.28, bankLen), _vm.clay);
    bank.position.set(side * (width * 0.5 + bankW * 0.46), 0.14, bankCenterZ);
    bank.receiveShadow = true;
    bank.castShadow = true;
    g.add(bank);

    const lining = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, bankLen), mossyCurbMat);
    lining.position.set(side * (width * 0.5 + 0.06), 0.13, bankCenterZ);
    lining.receiveShadow = true;
    g.add(lining);
  });

  // Custom sloped canal water ribbon with UV.y strictly 0.0 at source (pA) -> 1.0 at field (pB)
  // so animated current streaks ALWAYS flow cleanly from Talab / Haudi -> Nahar -> Khet!
  const startY = ch.source === 'talab' ? 0.30 : 0.28;
  const endY = ch.targetFieldId === 'dhan_se' ? 0.215 : 0.175;
  const cols = 4;
  const segs = 28;
  const hw = (width + 0.06) * 0.5;
  const pos: number[] = [];
  const nrm: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];

  for (let iz = 0; iz <= segs; iz++) {
    const v = iz / segs;
    const z = -len * 0.5 + v * len;
    // Stay level with lake surface at intake, then descend smoothly down to crop field level
    const flatDist = ch.source === 'talab' ? Math.min(1, 3.2 / len) : 0.06;
    const slopeT = v <= flatDist ? 0 : (v - flatDist) / Math.max(0.01, 1 - flatDist);
    const y = startY + (endY - startY) * (slopeT * slopeT * (3 - 2 * slopeT));
    for (let ix = 0; ix <= cols; ix++) {
      const u = ix / cols;
      const x = -hw + u * (hw * 2);
      pos.push(x, y, z);
      nrm.push(0, 1, 0);
      uvs.push(u, v);
    }
  }
  for (let iz = 0; iz < segs; iz++) {
    for (let ix = 0; ix < cols; ix++) {
      const a = iz * (cols + 1) + ix;
      const b = a + 1;
      const c = a + (cols + 1);
      const d = c + 1;
      // Front face +Y normal when viewed from above (-Z -> +Z)
      idx.push(a, c, b, b, c, d);
    }
  }

  const waterGeo = new THREE.BufferGeometry();
  waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  waterGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  waterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  waterGeo.setIndex(idx);

  const water = new THREE.Mesh(
    waterGeo,
    new THREE.MeshStandardMaterial({ color: 0x168aad, roughness: 0.12, metalness: 0.26 })
  );
  water.userData.isWaterSurface = true;
  water.userData.waterStyle = 'canal';
  g.add(water);

  g.position.set(midX, 0, midZ);
  g.rotation.y = angle;
  return g;
}

function createSmallWoodenBridge(roadWidth: number = 6.2, canalWidth: number = 2.6): THREE.Group {
  const g = new THREE.Group();
  const deckW = Math.max(4.6, Math.min(7.4, roadWidth * 0.72));
  const span = canalWidth + 3.0;
  const brickMat = new THREE.MeshStandardMaterial({ color: 0xa14d33, roughness: 0.88 });
  const mortarMat = new THREE.MeshStandardMaterial({ color: 0xc2b29b, roughness: 0.86 });

  // Masonry culvert bridge deck arching cleanly above flowing canal water
  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.22, span), _vm.wood);
  deck.position.y = 0.42;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // Brick/stone wing abutments on both banks supporting the bridge clear of water
  [-1, 1].forEach((sz) => {
    const abut = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.4, 0.44, 0.9), brickMat);
    abut.position.set(0, 0.22, sz * (span * 0.5 - 0.35));
    abut.castShadow = true;
    abut.receiveShadow = true;
    g.add(abut);

    // Gentle sandy-brick approach ramp meeting kachhi road at both ends
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.3, 0.16, 1.45), _vm.woodLight);
    ramp.position.set(0, 0.24, sz * (span * 0.5 + 0.55));
    ramp.rotation.x = sz * 0.22;
    ramp.receiveShadow = true;
    g.add(ramp);
  });

  // Twin low Pulia roadside parapets + timber guardrails
  [-deckW * 0.46, deckW * 0.46].forEach((px) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.46, span + 0.2), brickMat);
    wall.position.set(px, 0.68, 0);
    wall.castShadow = true;
    g.add(wall);

    const coping = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, span + 0.28), mortarMat);
    coping.position.set(px, 0.94, 0);
    g.add(coping);
  });
  return g;
}

function createDieselWaterPump(): { group: THREE.Group; handle: WaterPumpHandle } {
  const g = new THREE.Group();
  const pad = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.22, 2.3), _vm.stone);
  pad.position.y = 0.11;
  pad.receiveShadow = true;
  g.add(pad);

  const engine = new THREE.Mesh(
    new THREE.BoxGeometry(1.12, 0.82, 0.78),
    new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.52, metalness: 0.38 })
  );
  engine.position.set(-0.42, 0.63, 0);
  engine.castShadow = true;
  g.add(engine);

  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 14), _vm.darkSkin);
  wheel.rotation.x = Math.PI / 2;
  wheel.position.set(-0.42, 0.65, 0.46);
  g.add(wheel);

  // Delivery steel pipe + downward spout elbow into the brick Haudi
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.38, 10), _vm.metal);
  pipe.rotation.z = Math.PI / 2;
  pipe.position.set(0.56, 0.96, 0);
  pipe.castShadow = true;
  g.add(pipe);

  const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.26, 10), _vm.metal);
  elbow.position.set(1.22, 0.88, 0);
  elbow.rotation.z = -0.35;
  g.add(elbow);

  // Open 4-wall hollow brick & cement Haudi cistern brimming with tubewell water!
  const cx = 1.48;
  const cz = 0;
  const hw = 1.52;
  const hd = 1.44;
  const wallH = 0.48;
  const wallT = 0.16;
  const addHaudiWall = (w: number, d: number, ox: number, oz: number, h: number = wallH) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), _vm.terracotta);
    m.position.set(cx + ox, 0.22 + h * 0.5, cz + oz);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  };
  addHaudiWall(hw, wallT, 0, -hd * 0.5 + wallT * 0.5); // Back wall
  addHaudiWall(hw * 0.32, wallT, -hw * 0.34, hd * 0.5 - wallT * 0.5); // Front left (leaving spillway notch)
  addHaudiWall(hw * 0.32, wallT, hw * 0.34, hd * 0.5 - wallT * 0.5); // Front right
  addHaudiWall(wallT, hd, -hw * 0.5 + wallT * 0.5, 0); // Left wall
  addHaudiWall(wallT, hd, hw * 0.5 - wallT * 0.5, 0); // Right wall

  // Wet dark cistern floor below water
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(hw - wallT * 1.8, hd - wallT * 1.8),
    new THREE.MeshStandardMaterial({ color: 0x163840, roughness: 0.45 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, 0.23, cz);
  g.add(floor);

  // Brim-full turbulent tubewell water surface inside Haudi
  const tWater = new THREE.Mesh(
    new THREE.PlaneGeometry(hw - wallT * 1.7, hd - wallT * 1.7, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.1, transparent: true, opacity: 0.92 })
  );
  tWater.rotation.x = -Math.PI / 2;
  tWater.position.set(cx, 0.58, cz);
  tWater.userData.isWaterSurface = true;
  tWater.userData.waterStyle = 'tubewell';
  g.add(tWater);

  // Overflow spillway water sheet running out the front notch toward fields
  const spillWater = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 2.1, 4, 10),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.12, transparent: true, opacity: 0.88 })
  );
  spillWater.rotation.x = -Math.PI / 2;
  spillWater.position.set(cx, 0.235, hd * 0.5 + 0.95);
  spillWater.userData.isWaterSurface = true;
  spillWater.userData.waterStyle = 'canal';
  g.add(spillWater);

  // Parabolic gushing water arc pouring out of pipe mouth into Haudi water
  const streamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.26, 0.8, 0),
    new THREE.Vector3(1.42, 0.72, 0),
    new THREE.Vector3(1.52, 0.55, 0),
  ]);
  const stream = new THREE.Mesh(
    new THREE.TubeGeometry(streamCurve, 12, 0.088, 10, false),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.86 })
  );
  stream.userData.isWaterJet = true;
  g.add(stream);

  // Animated splash foam ring where the jet hits the water surface
  const splashRing = new THREE.Mesh(
    new THREE.RingGeometry(0.14, 0.26, 18),
    new THREE.MeshBasicMaterial({ color: 0xf0f9ff, transparent: true, opacity: 0.76, side: THREE.DoubleSide, depthWrite: false })
  );
  splashRing.rotation.x = -Math.PI / 2;
  splashRing.position.set(1.52, 0.6, 0);
  g.add(splashRing);

  return { group: g, handle: { stream, splashRing, wheel, phase: Math.random() * Math.PI * 2 } };
}

// ---------------------------------------------------------------------------
// 4. Village Animals (Buffaloes, Cows, Goats, Chickens)
// ---------------------------------------------------------------------------
function createVillageQuadruped(kind: 'buffalo' | 'cow' | 'goat' | 'sheep'): {
  group: THREE.Group;
  head: THREE.Group;
  tail: THREE.Object3D;
} {
  if (kind === 'buffalo') return buildRealisticBuffalo();
  if (kind === 'cow') return buildRealisticCow();
  if (kind === 'sheep') return buildRealisticSheep();
  return buildRealisticGoat();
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

  // B. Flow-Connected Irrigation Canals (Talab/Tube-Well -> Nahar -> Crop Field) + Road Pulia Bridges
  VILLAGE_CANALS.forEach((ch) => {
    scene.add(createIrrigationChannel(ch));
  });

  // Automatically place sturdy Brick-and-Timber Pulia Bridges wherever any Village Road crosses a Canal!
  getCanalRoadBridgeCrossings().forEach((cr) => {
    const br = createSmallWoodenBridge(cr.roadWidth, cr.canalWidth);
    br.position.set(cr.x, 0, cr.z);
    br.rotation.y = cr.roadAngle;
    scene.add(br);
  });

  // Diesel Tube-Well Water Pumps: align each Haudi spillway directly into its feeder canal intake!
  const alignPumpToTarget = (ax: number, az: number, bx: number, bz: number) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len;
    const uz = dz / len;
    const rot = Math.atan2(ux, uz);
    const localHx = 1.48;
    const localHz = 0.72;
    const worldOx = localHx * Math.cos(rot) + localHz * Math.sin(rot);
    const worldOz = -localHx * Math.sin(rot) + localHz * Math.cos(rot);
    return { x: ax - worldOx, z: az - worldOz, rot };
  };

  const pumpSpots: Array<{ x: number; z: number; rot: number }> = [
    ...VILLAGE_CANALS.filter((c) => c.source === 'tubewell').map((c) =>
      alignPumpToTarget(c.a.x, c.a.z, c.b.x, c.b.z)
    ),
    { x: 37.8, z: 118, rot: Math.PI / 2 }, // West Haudi feeding flooded Dhan Khet edge
  ];
  pumpSpots.forEach((ps) => {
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
    if (distanceToNearestVillageRoad(cx, cz) < 1.8 || isNearIrrigationCanal(cx, cz, 2.4)) return;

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
    if (cf.kind === 'ganna') return;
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
    const cleanPosts = fencePosts.filter((fp) => !isNearIrrigationCanal(fp.x, fp.z, 1.8));
    if (cleanPosts.length > 0) {
      const dummy = new THREE.Object3D();
      const postInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.09, 1.15, 5), _vm.wood, cleanPosts.length);
      const railInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.6, 0.1, 0.08), _vm.woodLight, cleanPosts.length);
      cleanPosts.forEach((fp, i) => {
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
  }

  // G. Instanced Tall Bamboo Clusters (Baans) near sugarcane, pond & edges
  // Both culm and alpha-tested leafy sprays share ground-origin transforms & identical wind sway
  // profiles so shoots never slide off the poles during gusts.
  const bambooClusters = [
    { x: 146, z: -48 }, { x: 144, z: -64 }, { x: 142, z: 74 }, { x: 102, z: 82 },
    { x: -138, z: 122 }, { x: -144, z: -28 }, { x: 32, z: 132 }, { x: -48, z: -132 },
  ];
  const stalksPer = mult >= 0.7 ? 10 : 6;
  const totalStalks = bambooClusters.length * stalksPer;
  const bambooBarkPBR = getSmoothBarkPBR();
  const bambooBoughPBR = getLeafBoughPBR();
  const bambooCulmMat = attachTreeWindShader(
    new THREE.MeshStandardMaterial({
      color: 0x678f3c,
      map: bambooBarkPBR.map,
      normalMap: bambooBarkPBR.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: bambooBarkPBR.roughnessMap,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.16,
    }),
    { macroAmp: 0.34, flutterAmp: 0.02, swayStartY: 0.25, swayScaleY: 8.2 }
  );
  const bambooLeafMat = attachTreeWindShader(
    new THREE.MeshStandardMaterial({
      color: 0x5c8938,
      map: bambooBoughPBR.map,
      normalMap: bambooBoughPBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: bambooBoughPBR.roughnessMap,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.15,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
    }),
    { macroAmp: 0.34, flutterAmp: 0.12, swayStartY: 0.25, swayScaleY: 8.2 }
  );

  // Ground-origin tapered bamboo culm (base embedded -0.18 below ground)
  const stalkGeo = new THREE.CylinderGeometry(0.055, 0.115, 8.38, 6, 4);
  stalkGeo.translate(0, 4.01, 0);

  // Build ground-origin multi-spray crossed alpha-cutout bamboo foliage anchored along upper culm nodes
  const leafPos: number[] = [];
  const leafNrm: number[] = [];
  const leafUv: number[] = [];
  const leafIdx: number[] = [];
  const spraySpecs = [
    { y: 5.55, yaw: 0.15, pitch: 0.42, w: 1.55, l: 1.75 },
    { y: 5.95, yaw: 2.25, pitch: 0.38, w: 1.5, l: 1.7 },
    { y: 6.45, yaw: 4.18, pitch: 0.34, w: 1.65, l: 1.85 },
    { y: 7.05, yaw: 1.05, pitch: 0.28, w: 1.7, l: 1.9 },
    { y: 7.55, yaw: 3.35, pitch: 0.24, w: 1.55, l: 1.75 },
    { y: 8.05, yaw: 5.1, pitch: 0.12, w: 1.4, l: 1.65 },
  ];
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _v = new THREE.Vector3();
  const _n = new THREE.Vector3();
  let vBase = 0;
  for (const sp of spraySpecs) {
    // Pair each bough card with a subtle cross-tilt card for full 3D silhouette from all angles
    for (let cross = 0; cross < 2; cross++) {
      _e.set(sp.pitch, sp.yaw + (cross === 1 ? Math.PI * 0.52 : 0), cross === 1 ? 0.35 : -0.18, 'YXZ');
      _q.setFromEuler(_e);
      _m.makeRotationFromQuaternion(_q);
      const hw = sp.w * 0.5;
      const segL = sp.l;
      const localVerts: Array<[number, number, number, number, number]> = [
        [-hw, 0, -0.05, 0, 0],
        [hw, 0, -0.05, 1, 0],
        [-hw, 0.22, segL * 0.55, 0, 0.55],
        [hw, 0.22, segL * 0.55, 1, 0.55],
        [-hw * 0.85, -0.18, segL, 0, 1],
        [hw * 0.85, -0.18, segL, 1, 1],
      ];
      _n.set(0, 1, 0.15).normalize().applyQuaternion(_q);
      for (const [lx, ly, lz, u, v] of localVerts) {
        _v.set(lx, ly, lz).applyMatrix4(_m);
        leafPos.push(_v.x, sp.y + _v.y, _v.z);
        leafNrm.push(_n.x, _n.y, _n.z);
        leafUv.push(u, v);
      }
      leafIdx.push(vBase, vBase + 1, vBase + 2, vBase + 1, vBase + 3, vBase + 2);
      leafIdx.push(vBase + 2, vBase + 3, vBase + 4, vBase + 3, vBase + 5, vBase + 4);
      vBase += 6;
    }
  }
  const bambooLeafGeo = new THREE.BufferGeometry();
  bambooLeafGeo.setAttribute('position', new THREE.Float32BufferAttribute(leafPos, 3));
  bambooLeafGeo.setAttribute('normal', new THREE.Float32BufferAttribute(leafNrm, 3));
  bambooLeafGeo.setAttribute('uv', new THREE.Float32BufferAttribute(leafUv, 2));
  bambooLeafGeo.setIndex(leafIdx);

  const stalkInst = new THREE.InstancedMesh(stalkGeo, bambooCulmMat, totalStalks);
  const leafInst = new THREE.InstancedMesh(bambooLeafGeo, bambooLeafMat, totalStalks);
  stalkInst.castShadow = true;
  leafInst.castShadow = true;
  stalkInst.receiveShadow = true;
  leafInst.receiveShadow = true;
  const dObj = new THREE.Object3D();
  let sIdx = 0;
  bambooClusters.forEach((bc, bi) => {
    for (let k = 0; k < stalksPer; k++) {
      const a = (k / stalksPer) * Math.PI * 2 + bi;
      const r = 0.55 + (k % 3) * 0.85;
      const hSc = 0.78 + ((bi + k) % 4) * 0.14;
      dObj.position.set(bc.x + Math.cos(a) * r, 0, bc.z + Math.sin(a) * r);
      dObj.rotation.set(Math.sin(a) * 0.08, a, Math.cos(a) * 0.08);
      dObj.scale.set(1, hSc, 1);
      dObj.updateMatrix();
      stalkInst.setMatrixAt(sIdx, dObj.matrix);
      leafInst.setMatrixAt(sIdx, dObj.matrix);
      sIdx++;
    }
  });
  stalkInst.instanceMatrix.needsUpdate = true;
  leafInst.instanceMatrix.needsUpdate = true;
  scene.add(stalkInst, leafInst);

  // H. Extra Varied Meadow & Roadside Shade Trees across open meadows
  const meadowTrees: Array<{ x: number; z: number; t: FruitTreeKind | 'banyan'; s: number; hy: number }> = [
    { x: -16, z: -56, t: 'aam', s: 1.12, hy: 1.05 },
    { x: 46, z: -72, t: 'peepal', s: 1.12, hy: 1.02 },
    { x: -78, z: 62, t: 'nariyal', s: 1.05, hy: 1.12 },
    { x: 66, z: 64, t: 'amrood', s: 0.96, hy: 0.95 },
    { x: 18, z: 66, t: 'neem', s: 1.05, hy: 1.02 },
    { x: -24, z: -124, t: 'ashoka', s: 1.12, hy: 1.1 },
    { x: 148, z: -12, t: 'nariyal', s: 1.16, hy: 1.08 },
    { x: -148, z: 48, t: 'kela', s: 1.12, hy: 1.06 },
  ];
  meadowTrees.forEach((tr) => {
    if (!isOpenVillageMeadow(tr.x, tr.z, 2.5)) return;
    if (tr.t === 'banyan') cb.addBanyanTree(tr.x, tr.z, tr.s);
    else if (cb.addFruitTree) cb.addFruitTree(tr.t, tr.x, tr.z, tr.s, tr.hy);
    else cb.addMangoTree(tr.x, tr.z, tr.s);
  });

  // I. Animals: Buffaloes, Cows, Goats & Chickens with Natural Animations (all clear of canals & banks)!
  const buffaloSpots = [
    { x: 138, z: 54 }, { x: 112, z: 80 }, { x: 54, z: 100 }, { x: -46, z: -96 },
    { x: 114, z: -26 }, { x: -116, z: 22 },
  ].filter((sp) => !isNearIrrigationCanal(sp.x, sp.z, 3.6));
  buffaloSpots.forEach((sp, i) => {
    if (mult < 0.5 && i % 2 === 1) return;
    const b = createVillageQuadruped('buffalo');
    b.group.position.set(sp.x, 0, sp.z);
    scene.add(b.group);
    act.animals.push({
      group: b.group, head: b.head, tail: b.tail, kind: 'buffalo',
      homeX: sp.x, homeZ: sp.z, phase: i * 1.3, wanderRadius: 2.2, speed: 0.45,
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

  // Fluffy grazing Sheep (Bhed) herds in open village meadows
  const sheepSpots = [
    { x: -64, z: 24 }, { x: -60, z: 28 }, { x: 64, z: -26 }, { x: 69, z: -22 }, { x: -24, z: 108 },
  ];
  sheepSpots.forEach((sp, i) => {
    const sh = createVillageQuadruped('sheep');
    sh.group.position.set(sp.x, 0, sp.z);
    scene.add(sh.group);
    act.animals.push({
      group: sh.group, head: sh.head, tail: sh.tail, kind: 'sheep',
      homeX: sp.x, homeZ: sp.z, phase: i * 1.45, wanderRadius: 2.6, speed: 0.62,
    });
  });

  // Magnificent Peacocks (Mor) strutting & shimmering tail fan near Bagicha, Mandir & Talab!
  const peacockSpots = [
    { x: VILLAGE_BAGICHA.x + 12, z: VILLAGE_BAGICHA.z + 16 },
    { x: 47, z: -32 },
    { x: VILLAGE_LAKE.x - 12, z: VILLAGE_LAKE.z + 18 },
    { x: -26, z: 18 },
  ];
  peacockSpots.forEach((sp, i) => {
    const pc = buildRealisticPeacock();
    pc.group.position.set(sp.x, 0, sp.z);
    scene.add(pc.group);
    act.animals.push({
      group: pc.group, head: pc.head, fan: pc.fan, kind: 'peacock',
      homeX: sp.x, homeZ: sp.z, phase: i * 2.05, wanderRadius: 2.1, speed: 0.55,
    });
  });

  // Grounded & foraging Pigeon, Crow, Sparrow & Parrot flocks near Bazaar, Chaupal & Gardens
  const birdSpots: Array<{ x: number; z: number; sp: BirdSpecies }> = [
    { x: -30, z: 14, sp: 'pigeon' },
    { x: -27, z: 16, sp: 'pigeon' },
    { x: 50, z: -28, sp: 'crow' },
    { x: 100, z: 46, sp: 'crow' },
    { x: -38, z: 22, sp: 'sparrow' },
    { x: 44, z: 16, sp: 'sparrow' },
    { x: VILLAGE_BAGICHA.x + 8, z: VILLAGE_BAGICHA.z + 14, sp: 'parrot' },
    { x: -52, z: -48, sp: 'parrot' },
  ];
  birdSpots.forEach((bs, i) => {
    const bird = buildRealisticBird(bs.sp, false);
    const sc = bs.sp === 'parrot' ? 0.96 : bs.sp === 'crow' ? 0.88 : bs.sp === 'pigeon' ? 0.82 : 0.68;
    bird.scale.setScalar(sc);
    bird.position.set(bs.x, 0.24, bs.z);
    scene.add(bird);
    act.animals.push({
      group: bird, head: bird, kind: 'bird',
      homeX: bs.x, homeZ: bs.z, phase: i * 1.5, wanderRadius: 1.5, speed: 1.15,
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

  // K. Direction Signboards, Instanced Electricity Poles & Warm Village Streetlights (kept clear of canals)
  [
    { x: -18, z: 22, rot: 0.3, t: 'GAON BAZAAR', s: 'Taaza Fasal & Chai' },
    { x: 96, z: 66.5, rot: -1.1, t: 'PAKKA TALAB', s: 'Ghat & Nahar' },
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
  ].filter(([px, pz]) => !isNearIrrigationCanal(px, pz, 3.0));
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
    } else if (a.kind === 'bird') {
      a.group.position.y = 0.24 + Math.abs(Math.sin(t * 6.5 + a.phase)) * 0.14;
      a.group.rotation.x = Math.max(0, Math.sin(t * 5.8 + a.phase)) * 0.26;
    } else if (a.kind === 'peacock') {
      a.head.rotation.y = Math.sin(t * 1.8 + a.phase) * 0.28;
      if (a.fan) {
        a.fan.rotation.z = Math.sin(t * 2.4 + a.phase) * 0.08;
        a.fan.rotation.x = Math.sin(t * 1.6 + a.phase) * 0.09 - 0.05;
      }
    } else {
      a.head.rotation.x = Math.sin(t * 1.6 + a.phase) * 0.24 + 0.14;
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

  // Diesel tube-well pumps spinning + pulsing gushing jet + expanding splash ring
  for (let i = 0; i < act.pumps.length; i++) {
    const pm = act.pumps[i];
    pm.wheel.rotation.z += dt * 8.2;
    const pulse = 0.94 + Math.sin(t * 13 + pm.phase) * 0.1;
    pm.stream.scale.set(pulse, 1, 0.92 + Math.cos(t * 11 + pm.phase) * 0.12);
    const ringCycle = (t * 1.35 + pm.phase) % 1;
    pm.splashRing.scale.setScalar(0.65 + ringCycle * 1.45);
    if (pm.splashRing.material instanceof THREE.Material) {
      pm.splashRing.material.opacity = (1 - ringCycle) * 0.72;
    }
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
