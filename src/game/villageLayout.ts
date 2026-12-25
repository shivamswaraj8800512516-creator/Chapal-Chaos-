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
  kind: 'sarson' | 'gehu' | 'makka' | 'ganna' | 'dhan';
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
  // NW Tola (around Sarson, Gehu & West Jutai)
  { x: -43, z: -52, r: 0.35, c: 0xd97706, v: 0, s: 1.05 },
  { x: -44, z: -84, r: 0.65, c: 0xf59e0b, v: 2, s: 1.12 },
  { x: -124, z: -42, r: 0.25, c: 0xb45309, v: 1, s: 1.04 },
  { x: -116, z: -140, r: -0.2, c: 0xf59e0b, v: 3, s: 1.15 },
  { x: -64, z: -162, r: 0.1, c: 0xd97706, v: 2, s: 1.02 },
  { x: -164, z: -44, r: 0.5, c: 0xb45309, v: 0, s: 1.06 },
  { x: -164, z: -126, r: -0.35, c: 0xd97706, v: 1, s: 1.0 },
  // NE Tola (around Makka, Tractor Jutai & Ganna)
  { x: 34, z: -56, r: -0.4, c: 0xf59e0b, v: 1, s: 1.08 },
  { x: 36, z: -88, r: -0.25, c: 0xd97706, v: 3, s: 1.1 },
  { x: 74, z: -60, r: 0.45, c: 0xb45309, v: 0, s: 1.02 },
  { x: 64, z: -162, r: 0.18, c: 0xd97706, v: 2, s: 1.06 },
  { x: 168, z: -54, r: -0.5, c: 0xf59e0b, v: 1, s: 1.04 },
  { x: 170, z: -108, r: 0.3, c: 0xb45309, v: 3, s: 1.0 },
  // Bazaar & Chaupal Neighbourhood Huts
  { x: -48, z: 4, r: 0.4, c: 0xd97706, v: 2, s: 1.05 },
  { x: -58, z: 28, r: -0.2, c: 0xf59e0b, v: 0, s: 0.98 },
  { x: 46, z: 12, r: -0.5, c: 0xb45309, v: 1, s: 1.05 },
  // SW Tola (around Bagicha & West Road)
  { x: -116, z: 32, r: 0.32, c: 0xf59e0b, v: 3, s: 1.14 },
  { x: -82, z: 34, r: -0.42, c: 0xd97706, v: 1, s: 1.02 },
  { x: -171, z: 76, r: 0.25, c: 0xb45309, v: 2, s: 1.06 },
  { x: -94, z: 158, r: 0.1, c: 0xf59e0b, v: 0, s: 1.08 },
  { x: -42, z: 108, r: 0.4, c: 0xd97706, v: 2, s: 1.0 },
  // SE Tola (around Pakka Talab Lake & Dhan Khet)
  { x: 118, z: 32, r: -0.35, c: 0xd97706, v: 1, s: 1.04 },
  { x: 168, z: 34, r: -0.55, c: 0xf59e0b, v: 3, s: 1.06 },
  { x: 162, z: 92, r: 0.28, c: 0xb45309, v: 0, s: 1.02 },
  { x: 114, z: 119, r: -0.15, c: 0xf59e0b, v: 2, s: 1.08 },
  { x: 24, z: 120, r: 0.3, c: 0xd97706, v: 1, s: 1.02 },
];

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
export function getHarvestToBazaarRoute(kind: 'sarson' | 'gehu' | 'makka' | 'ganna' | 'dhan' | 'bagicha'): Point2D[] {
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
  // Bagicha Fruits (-112, 96) -> Mid South Link -> N-S Spine -> Bagicha Phal Dukaan (-12, 2)
  const g0 = nearestIndex(rG, -72, 86);
  const g1 = nearestIndex(rG, -14, 52);
  const b0 = nearestIndex(rB, -14, 52);
  const b1 = nearestIndex(rB, -26, 12);
  return [
    { x: -92, z: 86 },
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
