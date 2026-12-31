import * as THREE from 'three';

export const VILLAGE_MAP_BOUND = 185;

export interface Point2D {
  x: number;
  z: number;
}

export interface CropFieldSpec {
  id: string;
  name: string;
  hindiName: string;
  kind: 'sarson' | 'gehu' | 'makka' | 'ganna' | 'dhan' | 'kela';
  x: number;
  z: number;
  w: number;
  d: number;
  icon: string;
  desc: string;
  stallX: number;
  stallZ: number;
  stallLabel: string;
}

export interface PlowedFieldSpec {
  id: string;
  name: string;
  hindiName: string;
  plower: 'bullock' | 'tractor';
  x: number;
  z: number;
  w: number;
  d: number;
  desc: string;
}

export const VILLAGE_BAZAAR = {
  x: 0,
  z: -8,
  w: 44,
  d: 34,
};

export const VILLAGE_BAGICHA = {
  x: -112,
  z: 96,
  w: 52,
  d: 46,
};

export const VILLAGE_LAKE = {
  x: 118,
  z: 62,
  rx: 20,
  rz: 14,
};

export const VILLAGE_CROP_FIELDS: CropFieldSpec[] = [
  {
    id: 'sarson_nw',
    name: 'Sarson Khet',
    hindiName: 'सरसों खेत',
    kind: 'sarson',
    x: -124,
    z: -82,
    w: 36,
    d: 30,
    icon: '🌼',
    desc: 'Peela sarson khet — kisan bazaar le ja rahe!',
    stallX: -12,
    stallZ: -16,
    stallLabel: 'Sarson Mandi',
  },
  {
    id: 'gehu_nw',
    name: 'Gehu Khet',
    hindiName: 'गेहूं खेत',
    kind: 'gehu',
    x: -64,
    z: -116,
    w: 36,
    d: 28,
    icon: '🌾',
    desc: 'Sunehra gehu & bijuka!',
    stallX: -4,
    stallZ: -18,
    stallLabel: 'Gehu Bori',
  },
  {
    id: 'makka_ne',
    name: 'Makka Khet',
    hindiName: 'मक्का खेत',
    kind: 'makka',
    x: 64,
    z: -114,
    w: 36,
    d: 28,
    icon: '🌽',
    desc: 'Taaza bhutta makka khet!',
    stallX: 6,
    stallZ: -18,
    stallLabel: 'Bhutta Dukaan',
  },
  {
    id: 'ganna_ne',
    name: 'Ganna Khet',
    hindiName: 'गन्ना खेत',
    kind: 'ganna',
    x: 128,
    z: -54,
    w: 32,
    d: 36,
    icon: '🎋',
    desc: 'Ooncha hara ganna — seedha bazaar mandi!',
    stallX: 14,
    stallZ: -14,
    stallLabel: 'Ganna & Gud',
  },
  {
    id: 'dhan_se',
    name: 'Dhan Khet',
    hindiName: 'धान खेत',
    kind: 'dhan',
    x: 62,
    z: 118,
    w: 40,
    d: 28,
    icon: '🌱',
    desc: 'Paani bhara dhan ka khet!',
    stallX: 14,
    stallZ: 2,
    stallLabel: 'Dhan Bhandar',
  },
  {
    id: 'kela_bagan',
    name: 'Kela Khet',
    hindiName: 'केला बागान',
    kind: 'kela',
    x: 42,
    z: 62,
    w: 30,
    d: 24,
    icon: '🍌',
    desc: 'Hara-bhara kela ka khet aur taaze guchhe!',
    stallX: -12,
    stallZ: 2,
    stallLabel: 'Kela & Phal',
  },
];

export const VILLAGE_PLOWED_FIELDS: PlowedFieldSpec[] = [
  {
    id: 'jutai_west',
    name: 'Bail Hal Khet',
    hindiName: 'बैल हल जुताई',
    plower: 'bullock',
    x: -68,
    z: -56,
    w: 34,
    d: 26,
    desc: 'Khali khet jahan bail-hal se jutai chal rahi hai!',
  },
  {
    id: 'jutai_east',
    name: 'Tractor Hal Khet',
    hindiName: 'ट्रैक्टर जुताई',
    plower: 'tractor',
    x: 122,
    z: -114,
    w: 36,
    d: 26,
    desc: 'Khali khet jahan tractor hal chal raha hai!',
  },
];

// Organic control points for meandering "tedhi-medhi" kachhi sadak splines
const ROAD_CONTROLS: Array<{ id: string; width: number; pts: Point2D[] }> = [
  {
    // A: West-to-East winding main village road passing South Bazaar edge
    id: 'west_east_main',
    width: 9.8,
    pts: [
      { x: -164, z: 18 },
      { x: -138, z: 4 },
      { x: -108, z: -24 },
      { x: -72, z: -28 },
      { x: -38, z: -12 },
      { x: -16, z: 12 },
      { x: 16, z: 10 },
      { x: 46, z: -14 },
      { x: 78, z: -24 },
      { x: 106, z: 12 },
      { x: 142, z: 6 },
      { x: 168, z: -14 },
    ],
  },
  {
    // B: North-to-South winding spine skirting West Bazaar & Bargad Chaupal
    id: 'north_south_main',
    width: 9.6,
    pts: [
      { x: -10, z: -166 },
      { x: 10, z: -136 },
      { x: -12, z: -102 },
      { x: -28, z: -68 },
      { x: -30, z: -30 },
      { x: -26, z: 12 },
      { x: -14, z: 52 },
      { x: 8, z: 88 },
      { x: -10, z: 128 },
      { x: 8, z: 166 },
    ],
  },
  {
    // C: Bazaar North Bypass curving between Northern Huts & Bazaar
    id: 'bazaar_north_arc',
    width: 8.4,
    pts: [
      { x: -30, z: -30 },
      { x: -4, z: -36 },
      { x: 26, z: -30 },
      { x: 46, z: -14 },
    ],
  },
  {
    // D: NW Sarson + Gehu + Plowed Khet winding perimeter loop
    id: 'nw_fields_loop',
    width: 8.2,
    pts: [
      { x: -108, z: -24 },
      { x: -98, z: -56 },
      { x: -148, z: -64 },
      { x: -152, z: -108 },
      { x: -104, z: -116 },
      { x: -88, z: -144 },
      { x: -38, z: -146 },
      { x: 10, z: -136 },
    ],
  },
  {
    // E: NE Makka + Tractor Plowed Khet + Ganna winding loop
    id: 'ne_fields_loop',
    width: 8.2,
    pts: [
      { x: 10, z: -136 },
      { x: 52, z: -146 },
      { x: 102, z: -138 },
      { x: 152, z: -132 },
      { x: 156, z: -84 },
      { x: 102, z: -76 },
      { x: 96, z: -38 },
      { x: 78, z: -24 },
    ],
  },
  {
    // F: South Outer Bagicha + Dhan + Pakka Talab meandering loop
    id: 'south_outer_loop',
    width: 8.4,
    pts: [
      { x: -138, z: 4 },
      { x: -158, z: 48 },
      { x: -156, z: 108 },
      { x: -120, z: 142 },
      { x: -64, z: 140 },
      { x: -10, z: 128 },
      { x: 42, z: 150 },
      { x: 100, z: 144 },
      { x: 142, z: 108 },
      { x: 158, z: 62 },
      { x: 142, z: 6 },
    ],
  },
  {
    // G: Mid-South Connector linking Bagicha Gate, Handpump, Bail-Gadi & Pakka Talab Ghat
    id: 'mid_south_link',
    width: 7.8,
    pts: [
      { x: -72, z: 86 },
      { x: -48, z: 54 },
      { x: -14, z: 52 },
      { x: 24, z: 32 },
      { x: 64, z: 34 },
      { x: 84, z: 58 },
      { x: 92, z: 94 },
      { x: 8, z: 88 },
    ],
  },
];

export interface VillageHutSpec {
  x: number;
  z: number;
  r: number;
  c: number;
  v: number;
  s: number;
}

export const VILLAGE_HUTS: VillageHutSpec[] = [
  // NW Tola (around Sarson, Gehu & West Jutai) — every doorway facing directly toward the road!
  { x: -40, z: -52, r: 1.54, c: 0xd97706, v: 0, s: 1.05 },
  { x: -35, z: -80, r: 1.18, c: 0xf59e0b, v: 2, s: 1.12 },
  { x: -124, z: -49, r: -3.13, c: 0xb45309, v: 1, s: 1.04 },
  { x: -105, z: -136, r: 1.24, c: 0xf59e0b, v: 3, s: 1.15 },
  { x: -64, z: -158, r: -0.04, c: 0xd97706, v: 2, s: 1.02 },
  { x: -154, z: -55, r: 2.41, c: 0xb45309, v: 0, s: 1.06 },
  { x: -157, z: -118, r: 0.72, c: 0xd97706, v: 1, s: 1.0 },
  // NE Tola (around Makka, Tractor Jutai & Ganna)
  { x: 28, z: -40, r: -0.36, c: 0xf59e0b, v: 1, s: 1.08 },
  { x: 8, z: -111, r: -2.26, c: 0xd97706, v: 3, s: 1.1 },
  { x: 88, z: -60, r: 1.58, c: 0xb45309, v: 0, s: 1.02 },
  { x: 63, z: -156, r: -0.08, c: 0xd97706, v: 2, s: 1.06 },
  { x: 158, z: -72, r: -2.62, c: 0xf59e0b, v: 1, s: 1.04 },
  { x: 170, z: -108, r: -1.48, c: 0xb45309, v: 3, s: 1.0 },
  // Bazaar & Chaupal Neighbourhood Huts
  { x: -42, z: -2, r: 2.36, c: 0xd97706, v: 2, s: 1.05 },
  { x: -51, z: 44, r: 0.37, c: 0xf59e0b, v: 0, s: 0.98 },
  { x: 46, z: 20, r: -0.03, c: 0xb45309, v: 1, s: 1.05 },
  // SW Tola (around Bagicha & West Road)
  { x: -135, z: 21, r: -2.07, c: 0xf59e0b, v: 3, s: 1.14 },
  { x: -62, z: 53, r: 0.81, c: 0xd97706, v: 1, s: 1.02 },
  { x: -171, z: 76, r: 1.57, c: 0xb45309, v: 2, s: 1.06 },
  { x: -94, z: 155, r: -3.06, c: 0xf59e0b, v: 0, s: 1.08 },
  { x: -38, z: 122, r: 0.3, c: 0xd97706, v: 2, s: 1.0 },
  // SE Tola (around Pakka Talab Lake & Dhan Khet)
  { x: 102, z: 21, r: 2.66, c: 0xd97706, v: 1, s: 1.04 },
  { x: 163, z: 36, r: -1.25, c: 0xf59e0b, v: 3, s: 1.06 },
  { x: 162, z: 92, r: -1.95, c: 0xb45309, v: 0, s: 1.02 },
  { x: 116, z: 121, r: 0.73, c: 0xf59e0b, v: 2, s: 1.08 },
  { x: 19, z: 129, r: -0.52, c: 0xd97706, v: 1, s: 1.02 },
];

export interface VillageCanalSpec {
  id: string;
  source: 'talab' | 'tubewell';
  a: Point2D;
  b: Point2D;
  width: number;
  targetFieldId: string;
  inletSide: 'north' | 'south' | 'east' | 'west';
  /** Normalized arc angle [0..2PI) in Pakka Talab embankment (LatheGeometry coordinates) if source === 'talab' */
  talabPhi?: number;
  /** World-space point along Talab crest where sluice headgate masonry sits */
  sluicePos?: Point2D;
}

/**
 * Connected Gaon Irrigation Network:
 * - Every canal starts physically inside Pakka Talab water (through a carved embankment sluice headgate)
 *   or directly at a gushing Diesel Tube-Well Haudi spillway.
 * - Every canal ends physically inside an open Naka notch in its target crop field bund!
 */
export const VILLAGE_CANALS: VillageCanalSpec[] = [
  {
    // 1. Pakka Talab North Sluice -> Ganna Khet (Sugarcane) south open Naka
    id: 'talab_to_ganna',
    source: 'talab',
    a: { x: 118.0, z: 50.6 },
    b: { x: 127.0, z: -37.6 },
    width: 2.6,
    targetFieldId: 'ganna_ne',
    inletSide: 'south',
    talabPhi: 3.128,
    sluicePos: { x: 118.26, z: 48.0 },
  },
  {
    // 2. Pakka Talab SW Sluice (south of Ghat) -> Dhan Khet (Flooded Rice Paddy) north open Naka
    id: 'talab_to_dhan',
    source: 'talab',
    a: { x: 106.2, z: 70.6 },
    b: { x: 74.5, z: 105.8 },
    width: 2.8,
    targetFieldId: 'dhan_se',
    inletSide: 'north',
    talabPhi: 5.555,
    sluicePos: { x: 103.2, z: 73.95 },
  },
  {
    // 3. Pakka Talab NW Sluice (north of Ghat) -> Kela Khet (Banana Bagan) east open Naka
    id: 'talab_to_kela',
    source: 'talab',
    a: { x: 107.2, z: 52.0 },
    b: { x: 55.2, z: 53.5 },
    width: 2.5,
    targetFieldId: 'kela_bagan',
    inletSide: 'east',
    talabPhi: 3.998,
    sluicePos: { x: 103.4, z: 52.1 },
  },
  {
    // 4. NW Diesel Tube-Well Haudi -> Gehu Khet (Wheat) south open Naka
    id: 'tubewell_to_gehu',
    source: 'tubewell',
    a: { x: -100.5, z: -81.5 },
    b: { x: -74.0, z: -103.8 },
    width: 2.3,
    targetFieldId: 'gehu_nw',
    inletSide: 'south',
  },
  {
    // 5. NE Diesel Tube-Well Haudi -> Extra Gehu Patch east open Naka
    id: 'tubewell_to_gehu_east',
    source: 'tubewell',
    a: { x: 41.2, z: -114.2 },
    b: { x: 17.2, z: -84.8 },
    width: 2.2,
    targetFieldId: 'extra_gehu_ne',
    inletSide: 'east',
  },
];

export interface CropFieldInletNotch {
  side: 'north' | 'south' | 'east' | 'west';
  /** Offset along the border relative to field center (X for north/south, Z for east/west) */
  offset: number;
  width: number;
}

export function getCropFieldInlets(fieldId: string): CropFieldInletNotch[] {
  const cf = VILLAGE_CROP_FIELDS.find((f) => f.id === fieldId);
  const cx = cf ? cf.x : fieldId === 'extra_gehu_ne' ? 8 : 0;
  const cz = cf ? cf.z : fieldId === 'extra_gehu_ne' ? -84 : 0;
  const inlets: CropFieldInletNotch[] = [];
  for (const canal of VILLAGE_CANALS) {
    if (canal.targetFieldId !== fieldId) continue;
    const offset = canal.inletSide === 'north' || canal.inletSide === 'south' ? canal.b.x - cx : canal.b.z - cz;
    inlets.push({
      side: canal.inletSide,
      offset,
      width: canal.width + 0.6,
    });
  }
  return inlets;
}

export function distanceToNearestIrrigationCanal(x: number, z: number): number {
  let minD = Infinity;
  for (const ch of VILLAGE_CANALS) {
    const ax = ch.a.x;
    const az = ch.a.z;
    const bx = ch.b.x;
    const bz = ch.b.z;
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq));
    const px = ax + dx * t;
    const pz = az + dz * t;
    const d = Math.hypot(x - px, z - pz) - ch.width * 0.5;
    if (d < minD) minD = d;
  }
  return minD;
}

export function isNearIrrigationCanal(x: number, z: number, margin: number = 2.6): boolean {
  return distanceToNearestIrrigationCanal(x, z) < margin;
}

export interface VillageWaterSample {
  inWater: boolean;
  surfaceY: number;
  kind: 'talab' | 'canal' | 'paddy' | 'naka' | 'tubewell' | 'rain';
  flowX: number;
  flowZ: number;
}

/**
 * Samples whether a world coordinate (x, z) in Gaon / Rainy map lies over water
 * (Pakka Talab, flowing Nahar canal, flooded Dhan Khet, Tube-Well Haudi, Crop Naka inlet, or monsoon sheet),
 * returning exact water elevation and downstream stream velocity vector.
 */
export function sampleVillageWaterAt(x: number, z: number, isRainy: boolean): VillageWaterSample | null {
  // 1. Pakka Talab (Village Lake)
  const lnx = (x - VILLAGE_LAKE.x) / 18.25;
  const lnz = (z - VILLAGE_LAKE.z) / 13.25;
  if (lnx * lnx + lnz * lnz <= 1.0) {
    return {
      inWater: true,
      surfaceY: isRainy ? 0.34 : 0.30,
      kind: 'talab',
      flowX: 0,
      flowZ: 0,
    };
  }

  if (!isRainy) {
    // 2. Flowing Sloped Irrigation Canals (Nahar: exact match to createIrrigationChannel geometry)
    for (let i = 0; i < VILLAGE_CANALS.length; i++) {
      const ch = VILLAGE_CANALS[i];
      const dx = ch.b.x - ch.a.x;
      const dz = ch.b.z - ch.a.z;
      const lenSq = dx * dx + dz * dz || 1;
      const t = ((x - ch.a.x) * dx + (z - ch.a.z) * dz) / lenSq;
      if (t < 0 || t > 1) continue;
      const px = ch.a.x + dx * t;
      const pz = ch.a.z + dz * t;
      const perp = Math.hypot(x - px, z - pz);
      if (perp <= ch.width * 0.56) {
        const len = Math.sqrt(lenSq);
        const flatDist = ch.source === 'talab' ? Math.min(1, 3.2 / len) : 0.06;
        const slopeT = t <= flatDist ? 0 : (t - flatDist) / Math.max(0.01, 1 - flatDist);
        const startY = ch.source === 'talab' ? 0.30 : 0.28;
        const endY = ch.targetFieldId === 'dhan_se' ? 0.215 : 0.175;
        const surfaceY = startY + (endY - startY) * (slopeT * slopeT * (3 - 2 * slopeT));
        return {
          inWater: true,
          surfaceY,
          kind: 'canal',
          flowX: (dx / len) * 2.8,
          flowZ: (dz / len) * 2.8,
        };
      }
    }

    // 3. Diesel Tube-Well Haudi Cisterns
    if (Math.hypot(x - (-101.2), z - (-83.2)) < 2.4 || Math.hypot(x - 42.0, z - (-116.0)) < 2.4) {
      return {
        inWater: true,
        surfaceY: 0.28,
        kind: 'tubewell',
        flowX: 0.4,
        flowZ: -0.4,
      };
    }

    // 4. Flooded Dhan Khet (Rice Paddy: x=62, z=118, w=40, d=28)
    if (x >= 42.5 && x <= 81.5 && z >= 104.5 && z <= 131.5) {
      return {
        inWater: true,
        surfaceY: 0.215,
        kind: 'paddy',
        flowX: -0.42,
        flowZ: 0.35,
      };
    }

    // 5. Flooded Crop Field Naka Inlet Pools right where Nahars spill into Ganna / Kela / Gehu
    for (let i = 0; i < VILLAGE_CANALS.length; i++) {
      const ch = VILLAGE_CANALS[i];
      if (ch.targetFieldId === 'dhan_se') continue;
      const dx = ch.b.x - ch.a.x;
      const dz = ch.b.z - ch.a.z;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len;
      const uz = dz / len;
      // Naka pool center sits ~2.5m inside the field mouth past ch.b
      const poolX = ch.b.x + ux * 2.4;
      const poolZ = ch.b.z + uz * 2.4;
      if (Math.hypot(x - poolX, z - poolZ) < 4.2) {
        return {
          inWater: true,
          surfaceY: 0.175,
          kind: 'naka',
          flowX: ux * 1.4,
          flowZ: uz * 1.4,
        };
      }
    }
    return null;
  }

  // Rainy Monsoon Map: shimmering flooded ground sheet + shallow puddles everywhere
  return {
    inWater: true,
    surfaceY: 0.08,
    kind: 'rain',
    flowX: 0.35,
    flowZ: 0.22,
  };
}


export function getCanalRoadBridgeCrossings(): Array<{
  canalId: string;
  x: number;
  z: number;
  roadAngle: number;
  roadWidth: number;
  canalWidth: number;
}> {
  const roads = getVillageRoadPolylines();
  const crossings: Array<{
    canalId: string;
    x: number;
    z: number;
    roadAngle: number;
    roadWidth: number;
    canalAngle: number;
    canalWidth: number;
  }> = [];

  for (const ch of VILLAGE_CANALS) {
    const x1 = ch.a.x;
    const z1 = ch.a.z;
    const x2 = ch.b.x;
    const z2 = ch.b.z;
    const dxC = x2 - x1;
    const dzC = z2 - z1;
    const cAngle = Math.atan2(dxC, dzC);

    for (const r of roads) {
      const pts = r.points;
      for (let i = 0; i < pts.length - 1; i++) {
        const x3 = pts[i].x;
        const z3 = pts[i].z;
        const x4 = pts[i + 1].x;
        const z4 = pts[i + 1].z;
        const dxR = x4 - x3;
        const dzR = z4 - z3;
        const denom = dxC * dzR - dzC * dxR;
        if (Math.abs(denom) < 1e-5) continue;
        const t = ((x3 - x1) * dzR - (z3 - z1) * dxR) / denom;
        const u = ((x3 - x1) * dzC - (z3 - z1) * dxC) / denom;
        if (t > 0.06 && t < 0.94 && u >= 0 && u <= 1) {
          const ix = x1 + t * dxC;
          const iz = z1 + t * dzC;
          // Avoid duplicate crossings within 6m on the same canal
          if (crossings.some((c) => c.canalId === ch.id && Math.hypot(c.x - ix, c.z - iz) < 6.0)) continue;
          crossings.push({
            canalId: ch.id,
            x: ix,
            z: iz,
            roadAngle: Math.atan2(dxR, dzR),
            roadWidth: r.width,
            canalAngle: cAngle,
            canalWidth: ch.width,
          });
        }
      }
    }
  }
  return crossings.map(({ canalId, x, z, roadAngle, roadWidth, canalWidth }) => ({
    canalId,
    x,
    z,
    roadAngle,
    roadWidth,
    canalWidth,
  }));
}

export interface SampledRoadPolyline {
  id: string;
  width: number;
  points: Point2D[];
}

let _cachedPolylines: SampledRoadPolyline[] | null = null;

export function getVillageRoadPolylines(): SampledRoadPolyline[] {
  if (_cachedPolylines) return _cachedPolylines;
  _cachedPolylines = ROAD_CONTROLS.map((road) => {
    const curve = new THREE.CatmullRomCurve3(
      road.pts.map((p) => new THREE.Vector3(p.x, 0, p.z)),
      false,
      'centripetal',
      0.5
    );
    const segs = Math.max(18, Math.round(curve.getLength() / 4.2));
    const sampled = curve.getPoints(segs).map((v) => ({ x: v.x, z: v.z }));
    return {
      id: road.id,
      width: road.width,
      points: sampled,
    };
  });
  return _cachedPolylines;
}

function sampleSegment(pts: Point2D[], startIdx: number, endIdx: number): Point2D[] {
  if (startIdx <= endIdx) return pts.slice(startIdx, endIdx + 1);
  return pts.slice(endIdx, startIdx + 1).reverse();
}

function nearestIndex(pts: Point2D[], tx: number, tz: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - tx, pts[i].z - tz);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

export function getVillageVehicleTrafficLoops(): Array<Point2D[]> {
  const roads = getVillageRoadPolylines();
  const byId = Object.fromEntries(roads.map((r) => [r.id, r.points])) as Record<string, Point2D[]>;
  const rA = byId['west_east_main'];
  const rB = byId['north_south_main'];
  const rC = byId['bazaar_north_arc'];
  const rD = byId['nw_fields_loop'];
  const rE = byId['ne_fields_loop'];
  const rF = byId['south_outer_loop'];
  const rG = byId['mid_south_link'];

  // Loop 1: NW Sarson + Gehu + Plowed Khet + Bazaar Circuit
  const aW = nearestIndex(rA, -108, -24);
  const aE = nearestIndex(rA, -16, 12);
  const bN = nearestIndex(rB, 10, -136);
  const bS = nearestIndex(rB, -26, 12);
  const loopNW = [
    ...rD,
    ...sampleSegment(rB, bN, bS).slice(1),
    ...sampleSegment(rA, aE, aW).slice(1),
  ];

  // Loop 2: NE Makka + Tractor Plowed Khet + Ganna + Bazaar North Circuit
  const aMandir = nearestIndex(rA, 46, -14);
  const aGanna = nearestIndex(rA, 78, -24);
  const bBazN = nearestIndex(rB, -30, -30);
  const loopNE = [
    ...rE,
    ...sampleSegment(rA, aGanna, aMandir).slice(1),
    ...rC.slice().reverse().slice(1),
    ...sampleSegment(rB, bBazN, bN).slice(1),
  ];

  // Loop 3: Outer Bagicha + Dhan + Pakka Talab + Main Road Yatra Loop
  const fWest = nearestIndex(rF, -138, 4);
  const fTal = nearestIndex(rF, 142, 6);
  const aEast = nearestIndex(rA, 142, 6);
  const loopSouth = [
    ...sampleSegment(rF, fWest, fTal),
    ...sampleSegment(rA, aEast, nearestIndex(rA, -138, 4)).slice(1),
  ];

  // Loop 4: Mid-South Ghat & Bazaar inner loop
  const gStart = nearestIndex(rG, -14, 52);
  const gEnd = nearestIndex(rG, 8, 88);
  const bMidS = nearestIndex(rB, -14, 52);
  const bMidDhan = nearestIndex(rB, 8, 88);
  const loopInnerSouth = [
    ...sampleSegment(rG, gStart, gEnd),
    ...sampleSegment(rB, bMidDhan, bMidS).slice(1),
  ];

  return [loopNW, loopNE, loopSouth, loopInnerSouth];
}

// Curated field-to-Bazaar walking routes along the actual winding Kachhi roads!
export function getHarvestToBazaarRoute(kind: 'sarson' | 'gehu' | 'makka' | 'ganna' | 'dhan' | 'kela' | 'bagicha'): Point2D[] {
  const roads = getVillageRoadPolylines();
  const byId = Object.fromEntries(roads.map((r) => [r.id, r.points])) as Record<string, Point2D[]>;
  const rA = byId['west_east_main'];
  const rB = byId['north_south_main'];
  const rC = byId['bazaar_north_arc'];
  const rD = byId['nw_fields_loop'];
  const rE = byId['ne_fields_loop'];
  const rG = byId['mid_south_link'];

  if (kind === 'sarson') {
    // Sarson Khet (-124,-82) -> NW road -> Main W-E road -> Sarson Mandi (-12, -16)
    const d1 = nearestIndex(rD, -104, -66);
    const d0 = nearestIndex(rD, -108, -24);
    const a0 = nearestIndex(rA, -108, -24);
    const aBaz = nearestIndex(rA, -14, 10);
    return [
      { x: -116, z: -76 },
      ...sampleSegment(rD, d1, d0),
      ...sampleSegment(rA, a0, aBaz).slice(1),
      { x: -12, z: -15 },
    ];
  }
  if (kind === 'gehu') {
    // Gehu Khet (-64,-116) -> North-South road southwards -> Gehu Mandi (-4, -18)
    const b0 = nearestIndex(rB, -12, -102);
    const b1 = nearestIndex(rB, -30, -30);
    return [
      { x: -56, z: -110 },
      ...sampleSegment(rB, b0, b1),
      { x: -18, z: -26 },
      { x: -4, z: -17 },
    ];
  }
  if (kind === 'makka') {
    // Makka Khet (64,-114) -> NE loop -> Bazaar North Arc -> Bhutta Dukaan (6, -18)
    const e0 = nearestIndex(rE, 102, -76);
    const e1 = nearestIndex(rE, 78, -24);
    const a0 = nearestIndex(rA, 78, -24);
    const a1 = nearestIndex(rA, 46, -14);
    return [
      { x: 64, z: -104 },
      ...sampleSegment(rE, e0, e1),
      ...sampleSegment(rA, a0, a1).slice(1),
      ...rC.slice().reverse().slice(1),
      { x: 6, z: -17 },
    ];
  }
  if (kind === 'ganna') {
    // Ganna Khet (128,-54) -> Main E-W road Westward -> Ganna Stall (14, -14)
    const a0 = nearestIndex(rA, 106, 12);
    const a1 = nearestIndex(rA, 16, 10);
    return [
      { x: 118, z: -46 },
      ...sampleSegment(rA, a0, a1),
      { x: 14, z: -13 },
    ];
  }
  if (kind === 'dhan') {
    // Dhan Khet (62, 118) -> N-S Spine Northwards -> Dhan Bhandar (14, 2)
    const b0 = nearestIndex(rB, 8, 88);
    const b1 = nearestIndex(rB, -26, 12);
    return [
      { x: 46, z: 112 },
      ...sampleSegment(rB, b0, b1),
      { x: -10, z: 6 },
      { x: 14, z: 1 },
    ];
  }
  if (kind === 'kela') {
    // Kela Khet (42, 62) -> Mid South Link -> N-S Spine -> Kela & Phal Stall (-12, 2)
    const g0 = nearestIndex(rG, 24, 32);
    const g1 = nearestIndex(rG, -14, 52);
    const b0 = nearestIndex(rB, -14, 52);
    const b1 = nearestIndex(rB, -26, 12);
    return [
      { x: 40, z: 54 },
      ...sampleSegment(rG, g0, g1),
      ...sampleSegment(rB, b0, b1).slice(1),
      { x: -12, z: 1 },
    ];
  }
  // Bagicha Fruits (-112, 96) -> Mid South Link -> N-S Spine -> Bagicha Phal Dukaan (-12, 2)
  const g0 = nearestIndex(rG, -72, 86);
  const g1 = nearestIndex(rG, -14, 52);
  const b0 = nearestIndex(rB, -14, 52);
  const b1 = nearestIndex(rB, -26, 12);
  return [
    { x: -92, z: 96 },
    { x: -82, z: 96 },
    ...sampleSegment(rG, g0, g1),
    ...sampleSegment(rB, b0, b1).slice(1),
    { x: -12, z: 1 },
  ];
}

// Compute distance from point (x, z) to nearest road centerline (useful for clean house/obstacle placement)
export function distanceToNearestVillageRoad(x: number, z: number): number {
  const roads = getVillageRoadPolylines();
  let minD = Infinity;
  for (const r of roads) {
    const pts = r.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i].x;
      const az = pts[i].z;
      const bx = pts[i + 1].x;
      const bz = pts[i + 1].z;
      const dx = bx - ax;
      const dz = bz - az;
      const lenSq = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq));
      const px = ax + dx * t;
      const pz = az + dz * t;
      const d = Math.hypot(x - px, z - pz) - r.width * 0.5;
      if (d < minD) minD = d;
    }
  }
  return minD;
}

export function findNearestPointOnVillageRoad(x: number, z: number): Point2D {
  const roads = getVillageRoadPolylines();
  let minD = Infinity;
  let best: Point2D = { x, z };
  for (const r of roads) {
    const pts = r.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i].x;
      const az = pts[i].z;
      const bx = pts[i + 1].x;
      const bz = pts[i + 1].z;
      const dx = bx - ax;
      const dz = bz - az;
      const lenSq = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq));
      const px = ax + dx * t;
      const pz = az + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < minD) {
        minD = d;
        best = { x: px, z: pz };
      }
    }
  }
  return best;
}
