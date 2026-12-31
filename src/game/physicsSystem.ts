/**
 * Universal Spatial Physics & Collision System for Chappal Chaos 3D
 * - Collision layers & bitmasks (Player, NPC, Vehicle, Solid World, Foliage/Pole, Air Hazard)
 * - Shapes: Cylinder, Oriented Box (OBB in XZ), and Capsule (for vehicles & actors)
 * - Fast 2D Spatial Hash Grid (O(1) local queries, Android-optimized, zero-GC per frame)
 * - Swept / Continuous Collision Detection (CCD) to eliminate fast-movement tunneling
 * - Smooth sliding depenetration & NPC obstacle-avoidance tangent steering
 */

export const LAYER_NONE = 0;
export const LAYER_SOLID_WORLD = 1 << 0; // Buildings, huts, walls, temples, stalls, rides, wells
export const LAYER_FOLIAGE_POLE = 1 << 1; // Trees, lampposts, transformer poles, traffic signals
export const LAYER_HAZARD_AIR = 1 << 2; // Clouds, flying birds
export const LAYER_PLAYER = 1 << 3;
export const LAYER_NPC = 1 << 4;
export const LAYER_VEHICLE = 1 << 5;
export const LAYER_PROJECTILE = 1 << 6;
export const LAYER_WATER_EDGE = 1 << 7; // Lake/pond banks (blocks NPCs & vehicles, player flies over)

export const MASK_PLAYER_SOLID = LAYER_SOLID_WORLD | LAYER_FOLIAGE_POLE | LAYER_HAZARD_AIR;
export const MASK_NPC_SOLID = LAYER_SOLID_WORLD | LAYER_FOLIAGE_POLE | LAYER_WATER_EDGE;
export const MASK_VEHICLE_SOLID = LAYER_SOLID_WORLD | LAYER_FOLIAGE_POLE | LAYER_WATER_EDGE;
export const MASK_PROJECTILE_SOLID = LAYER_SOLID_WORLD | LAYER_FOLIAGE_POLE;

export type ColliderShape = 'cylinder' | 'box' | 'capsule';

export interface SpatialCollider {
  id: string;
  kind: 'tree' | 'house' | 'wall' | 'pole' | 'stall' | 'ride' | 'water' | 'cloud' | 'bird';
  shape: ColliderShape;
  layer: number;
  x: number;
  y: number;
  z: number;
  /** Bounding radius in XZ (also exact radius for cylinder / capsule half-width) */
  radiusXZ: number;
  /** Oriented box half-width (local X) for shape='box' */
  halfW: number;
  /** Oriented box half-depth (local Z) for shape='box', or half-length for shape='capsule' */
  halfD: number;
  /** Y-axis rotation in radians for shape='box' or 'capsule' */
  rotY: number;
  cosR: number;
  sinR: number;
  minY: number;
  maxY: number;
  isDynamic?: boolean;
  // Dynamic motion fields (for clouds/birds)
  vx?: number;
  vz?: number;
  baseY?: number;
  phase?: number;
  /** Optional reference to visual mesh group (kept untyped so module works headless in tests too!) */
  mesh?: any;
}

export interface CollisionContact {
  hit: boolean;
  collider: SpatialCollider | null;
  /** Unit normal pointing away from collider toward actor */
  nx: number;
  nz: number;
  /** Positive overlap penetration depth */
  depth: number;
  /** Fraction [0..1] along swept segment where first hit occurred */
  toi: number;
}

export const CELL_SIZE = 12;

export class SpatialCollisionWorld {
  private staticGrid: Map<number, SpatialCollider[]> = new Map();
  public staticColliders: SpatialCollider[] = [];
  public dynamicColliders: SpatialCollider[] = [];
  private seenStamp: Map<SpatialCollider, number> = new Map();
  private queryCounter = 1;
  private scratchList: SpatialCollider[] = [];

  public clear(): void {
    this.staticGrid.clear();
    this.staticColliders = [];
    this.dynamicColliders = [];
    this.seenStamp.clear();
    this.queryCounter = 1;
  }

  private hashCell(gx: number, gz: number): number {
    return ((gx + 512) << 11) | (gz + 512);
  }

  public addCollider(col: Omit<SpatialCollider, 'cosR' | 'sinR'> & { cosR?: number; sinR?: number }): SpatialCollider {
    const full: SpatialCollider = {
      ...col,
      cosR: col.cosR ?? Math.cos(col.rotY),
      sinR: col.sinR ?? Math.sin(col.rotY),
    };
    if (full.isDynamic) {
      this.dynamicColliders.push(full);
      return full;
    }

    this.staticColliders.push(full);
    const extent = full.shape === 'box'
      ? Math.hypot(full.halfW, full.halfD)
      : full.shape === 'capsule'
        ? full.halfD + full.radiusXZ
        : full.radiusXZ;
    const minGx = Math.floor((full.x - extent) / CELL_SIZE);
    const maxGx = Math.floor((full.x + extent) / CELL_SIZE);
    const minGz = Math.floor((full.z - extent) / CELL_SIZE);
    const maxGz = Math.floor((full.z + extent) / CELL_SIZE);
    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gz = minGz; gz <= maxGz; gz++) {
        const key = this.hashCell(gx, gz);
        let bucket = this.staticGrid.get(key);
        if (!bucket) {
          bucket = [];
          this.staticGrid.set(key, bucket);
        }
        bucket.push(full);
      }
    }
    return full;
  }

  /** Fast zero-allocation broadphase query around a bounding box in XZ */
  public queryRegion(
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
    layerMask: number,
    includeDynamic: boolean
  ): SpatialCollider[] {
    const out = this.scratchList;
    out.length = 0;
    const stamp = ++this.queryCounter;

    const minGx = Math.floor(minX / CELL_SIZE);
    const maxGx = Math.floor(maxX / CELL_SIZE);
    const minGz = Math.floor(minZ / CELL_SIZE);
    const maxGz = Math.floor(maxZ / CELL_SIZE);

    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gz = minGz; gz <= maxGz; gz++) {
        const bucket = this.staticGrid.get(this.hashCell(gx, gz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const c = bucket[i];
          if ((c.layer & layerMask) === 0) continue;
          if (this.seenStamp.get(c) === stamp) continue;
          this.seenStamp.set(c, stamp);
          out.push(c);
        }
      }
    }

    if (includeDynamic && (layerMask & LAYER_HAZARD_AIR) !== 0) {
      for (let i = 0; i < this.dynamicColliders.length; i++) {
        const c = this.dynamicColliders[i];
        if ((c.layer & layerMask) === 0) continue;
        if (
          c.x + c.radiusXZ >= minX &&
          c.x - c.radiusXZ <= maxX &&
          c.z + c.radiusXZ >= minZ &&
          c.z - c.radiusXZ <= maxZ
        ) {
          out.push(c);
        }
      }
    }

    return out;
  }

  /** Exact overlap test between a vertical circle/capsule actor and a single collider */
  public testCircleAgainstCollider(
    px: number,
    py: number,
    pz: number,
    actorRadius: number,
    actorHalfHeight: number,
    col: SpatialCollider,
    out: CollisionContact
  ): boolean {
    if (py + actorHalfHeight < col.minY || py - actorHalfHeight > col.maxY) {
      out.hit = false;
      return false;
    }

    if (col.shape === 'box') {
      // Transform point into oriented box local coordinates (Three.js rotation.y convention)
      const dx = px - col.x;
      const dz = pz - col.z;
      const localX = dx * col.cosR - dz * col.sinR;
      const localZ = dx * col.sinR + dz * col.cosR;

      const clampedX = Math.max(-col.halfW, Math.min(col.halfW, localX));
      const clampedZ = Math.max(-col.halfD, Math.min(col.halfD, localZ));

      const diffX = localX - clampedX;
      const diffZ = localZ - clampedZ;
      const distSq = diffX * diffX + diffZ * diffZ;

      if (distSq >= actorRadius * actorRadius) {
        out.hit = false;
        return false;
      }

      let lnx = 0;
      let lnz = 0;
      let depth = 0;
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        lnx = diffX / dist;
        lnz = diffZ / dist;
        depth = actorRadius - dist;
      } else {
        // Center is inside the box: push out along nearest face!
        const penX = col.halfW - Math.abs(localX);
        const penZ = col.halfD - Math.abs(localZ);
        if (penX < penZ) {
          lnx = localX >= 0 ? 1 : -1;
          depth = penX + actorRadius;
        } else {
          lnz = localZ >= 0 ? 1 : -1;
          depth = penZ + actorRadius;
        }
      }

      // Rotate normal back into world XZ space
      out.nx = lnx * col.cosR + lnz * col.sinR;
      out.nz = -lnx * col.sinR + lnz * col.cosR;
      out.depth = depth;
      out.collider = col;
      out.hit = true;
      out.toi = 0;
      return true;
    }

    if (col.shape === 'capsule') {
      // Capsule segment oriented along local Z (forward axis: sinR, cosR)
      const ax = col.x - col.sinR * col.halfD;
      const az = col.z - col.cosR * col.halfD;
      const abx = col.sinR * col.halfD * 2;
      const abz = col.cosR * col.halfD * 2;
      const abLenSq = abx * abx + abz * abz || 1;
      const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / abLenSq));
      const cx = ax + abx * t;
      const cz = az + abz * t;
      const dx = px - cx;
      const dz = pz - cz;
      const sumR = col.radiusXZ + actorRadius;
      const distSq = dx * dx + dz * dz;
      if (distSq >= sumR * sumR) {
        out.hit = false;
        return false;
      }
      const dist = Math.sqrt(distSq);
      if (dist > 1e-5) {
        out.nx = dx / dist;
        out.nz = dz / dist;
      } else {
        out.nx = col.cosR;
        out.nz = -col.sinR;
      }
      out.depth = sumR - dist;
      out.collider = col;
      out.hit = true;
      out.toi = 0;
      return true;
    }

    // Default: vertical cylinder
    const dx = px - col.x;
    const dz = pz - col.z;
    const sumR = col.radiusXZ + actorRadius;
    const distSq = dx * dx + dz * dz;
    if (distSq >= sumR * sumR) {
      out.hit = false;
      return false;
    }
    const dist = Math.sqrt(distSq);
    if (dist > 1e-5) {
      out.nx = dx / dist;
      out.nz = dz / dist;
    } else {
      out.nx = 1;
      out.nz = 0;
    }
    out.depth = sumR - dist;
    out.collider = col;
    out.hit = true;
    out.toi = 0;
    return true;
  }

  /**
   * Continuous / Swept Collision Detection (substepped sweep along movement segment).
   * Prevents tunneling when moving quickly (boosting player, tumbling fall, fast vehicles/projectiles).
   */
  public resolveSweptMove(
    startX: number,
    startZ: number,
    endX: number,
    endZ: number,
    py: number,
    actorRadius: number,
    actorHalfHeight: number,
    layerMask: number,
    includeDynamic: boolean,
    outPos: { x: number; z: number }
  ): CollisionContact {
    const contact: CollisionContact = { hit: false, collider: null, nx: 0, nz: 0, depth: 0, toi: 1 };
    const tmp: CollisionContact = { hit: false, collider: null, nx: 0, nz: 0, depth: 0, toi: 1 };

    const moveDx = endX - startX;
    const moveDz = endZ - startZ;
    const moveDist = Math.hypot(moveDx, moveDz);
    const stepSize = Math.max(0.25, actorRadius * 0.45);
    const steps = Math.max(1, Math.min(48, Math.ceil(moveDist / stepSize)));

    const pad = actorRadius + 1.0;
    const minX = Math.min(startX, endX) - pad;
    const maxX = Math.max(startX, endX) + pad;
    const minZ = Math.min(startZ, endZ) - pad;
    const maxZ = Math.max(startZ, endZ) + pad;
    const candidates = this.queryRegion(minX, minZ, maxX, maxZ, layerMask, includeDynamic);

    let cx = startX;
    let cz = startZ;

    if (candidates.length === 0) {
      outPos.x = endX;
      outPos.z = endZ;
      return contact;
    }

    let sx = moveDx / steps;
    let sz = moveDz / steps;

    for (let s = 1; s <= steps; s++) {
      cx += sx;
      cz += sz;

      // Resolve up to 2 iterations per substep so corner wedge contacts settle cleanly
      for (let iter = 0; iter < 2; iter++) {
        let anyOverlap = false;
        for (let i = 0; i < candidates.length; i++) {
          const col = candidates[i];
          if (this.testCircleAgainstCollider(cx, py, cz, actorRadius, actorHalfHeight, col, tmp)) {
            anyOverlap = true;
            cx += tmp.nx * (tmp.depth + 0.005);
            cz += tmp.nz * (tmp.depth + 0.005);
            // Strip inward step displacement so subsequent substeps slide along the near face!
            const stepDot = sx * tmp.nx + sz * tmp.nz;
            if (stepDot < 0) {
              sx -= stepDot * tmp.nx;
              sz -= stepDot * tmp.nz;
            }
            if (!contact.hit || tmp.depth > contact.depth) {
              contact.hit = true;
              contact.collider = tmp.collider;
              contact.nx = tmp.nx;
              contact.nz = tmp.nz;
              contact.depth = Math.max(contact.depth, tmp.depth);
              contact.toi = Math.min(contact.toi, s / steps);
            }
          }
        }
        if (!anyOverlap) break;
      }
    }

    outPos.x = cx;
    outPos.z = cz;
    return contact;
  }

  /** Fast swept ray/segment hit check for fast projectiles (prevents tunneling through walls/buildings) */
  public sweepSegmentHit(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    radius: number,
    layerMask: number
  ): SpatialCollider | null {
    const pad = radius + 0.5;
    const candidates = this.queryRegion(
      Math.min(x0, x1) - pad,
      Math.min(z0, z1) - pad,
      Math.max(x0, x1) + pad,
      Math.max(z0, z1) + pad,
      layerMask,
      false
    );
    if (candidates.length === 0) return null;

    const dist = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
    const steps = Math.max(1, Math.min(10, Math.ceil(dist / Math.max(0.5, radius + 0.4))));
    const tmp: CollisionContact = { hit: false, collider: null, nx: 0, nz: 0, depth: 0, toi: 1 };

    for (let s = 1; s <= steps; s++) {
      const f = s / steps;
      const px = x0 + (x1 - x0) * f;
      const py = y0 + (y1 - y0) * f;
      const pz = z0 + (z1 - z0) * f;
      for (let i = 0; i < candidates.length; i++) {
        if (this.testCircleAgainstCollider(px, py, pz, radius, radius, candidates[i], tmp)) {
          return candidates[i];
        }
      }
    }
    return null;
  }

  /** Check if a point is clear of solid obstacles (useful for spawning / scattering entities safely) */
  public findSafePosition(
    x: number,
    z: number,
    actorRadius: number,
    layerMask: number,
    mapBound: number,
    out: { x: number; z: number }
  ): void {
    out.x = Math.max(-mapBound, Math.min(mapBound, x));
    out.z = Math.max(-mapBound, Math.min(mapBound, z));
    const tmp: CollisionContact = { hit: false, collider: null, nx: 0, nz: 0, depth: 0, toi: 1 };

    for (let iter = 0; iter < 4; iter++) {
      const candidates = this.queryRegion(
        out.x - actorRadius - 1,
        out.z - actorRadius - 1,
        out.x + actorRadius + 1,
        out.z + actorRadius + 1,
        layerMask,
        false
      );
      let moved = false;
      for (let i = 0; i < candidates.length; i++) {
        if (this.testCircleAgainstCollider(out.x, 1.0, out.z, actorRadius, 0.9, candidates[i], tmp)) {
          out.x += tmp.nx * (tmp.depth + 0.15);
          out.z += tmp.nz * (tmp.depth + 0.15);
          moved = true;
        }
      }
      out.x = Math.max(-mapBound, Math.min(mapBound, out.x));
      out.z = Math.max(-mapBound, Math.min(mapBound, out.z));
      if (!moved) break;
    }
  }
}

/** Get realistic capsule/radius collider profile for each vehicle type */
export function getVehicleColliderSpec(type: string): { radius: number; halfLen: number; height: number } {
  switch (type) {
    case 'bus':
      return { radius: 1.55, halfLen: 3.4, height: 3.2 };
    case 'truck':
      return { radius: 1.6, halfLen: 3.2, height: 3.3 };
    case 'tractor':
      return { radius: 1.35, halfLen: 2.3, height: 2.6 };
    case 'bailgadi':
      return { radius: 1.25, halfLen: 2.1, height: 2.2 };
    case 'tanga':
      return { radius: 1.15, halfLen: 1.9, height: 2.3 };
    case 'car':
      return { radius: 1.18, halfLen: 1.85, height: 1.8 };
    case 'auto':
      return { radius: 1.02, halfLen: 1.25, height: 2.0 };
    case 'bike':
      return { radius: 0.62, halfLen: 1.0, height: 1.5 };
    case 'cycle':
      return { radius: 0.55, halfLen: 0.85, height: 1.4 };
    default:
      return { radius: 0.62, halfLen: 0.35, height: 1.9 };
  }
}

/** Test capsule-style moving vehicle vs circular actor (NPC or Player) in XZ */
export function testVehicleVsActor(
  vx: number,
  vz: number,
  vRotY: number,
  vRadius: number,
  vHalfLen: number,
  ax: number,
  az: number,
  aRadius: number,
  out: { hit: boolean; nx: number; nz: number; depth: number }
): boolean {
  const sinR = Math.sin(vRotY);
  const cosR = Math.cos(vRotY);
  const p0x = vx - sinR * vHalfLen;
  const p0z = vz - cosR * vHalfLen;
  const dx = sinR * vHalfLen * 2;
  const dz = cosR * vHalfLen * 2;
  const lenSq = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((ax - p0x) * dx + (az - p0z) * dz) / lenSq));
  const cx = p0x + dx * t;
  const cz = p0z + dz * t;
  const rx = ax - cx;
  const rz = az - cz;
  const sumR = vRadius + aRadius;
  const dSq = rx * rx + rz * rz;
  if (dSq >= sumR * sumR) {
    out.hit = false;
    return false;
  }
  const d = Math.sqrt(dSq);
  if (d > 1e-4) {
    out.nx = rx / d;
    out.nz = rz / d;
  } else {
    // Push sideways away from vehicle lane
    out.nx = cosR;
    out.nz = -sinR;
  }
  out.depth = sumR - d;
  out.hit = true;
  return true;
}

/** Funny non-graphic slapstick crowd reaction dialogues when the flying player falls! */
export const FALL_REACTION_DIALOGUES = [
  'Arre hero gira re!',
  'Camera lagao bhai!',
  'Moye moye ho gaya!',
  'Zameen kaisi lagi?',
  'Chappal baad mein pehle hasso!',
  'Utho ustaad!',
  'Kya landing thi bhai!',
  'Arre bhai bhai bhai!',
  'Pakad lo bhaag na jaaye!',
  'Bajaao dhol, hero aaya!',
];

export type SlapstickReactionKind = 'laugh' | 'point' | 'bounce' | 'bonk' | 'wave';

export interface RandomSpawnOptions {
  mapBound: number;
  blueCenterX: number;
  blueCenterZ: number;
  blueRadius: number;
  spawnY?: number;
  edgeMargin?: number;
  clearanceRadius?: number;
  prevX?: number;
  prevZ?: number;
  minPrevDist?: number;
  rng?: () => number;
}

export interface RandomSpawnResult {
  x: number;
  z: number;
  yaw: number;
}

/**
 * Picks an unpredictable, obstacle-free player spawn strictly inside both the map
 * bounds and the active Blue Zone. Works headless in tests with no DOM/Three deps.
 */
export function pickSafeRandomPlayerSpawn(
  world: SpatialCollisionWorld,
  opts: RandomSpawnOptions
): RandomSpawnResult {
  const rand = opts.rng ?? Math.random;
  const spawnY = opts.spawnY ?? 8.5;
  const edgeMargin = opts.edgeMargin ?? 24;
  const clearanceRadius = opts.clearanceRadius ?? 4.6;
  const maxBox = Math.max(16, opts.mapBound - edgeMargin);
  const maxBlueR = Math.max(16, Math.min(maxBox, opts.blueRadius * 0.72));
  const minPrevDist = opts.minPrevDist ?? Math.min(54, maxBlueR * 0.58);
  const hasPrev = typeof opts.prevX === 'number' && typeof opts.prevZ === 'number';
  const hitOut: CollisionContact = { hit: false, nx: 0, nz: 0, depth: 0, toi: 1, collider: null };

  let bestX = opts.blueCenterX;
  let bestZ = opts.blueCenterZ;
  let bestClearance = -1;

  for (let attempt = 0; attempt < 90; attempt++) {
    const strictPhase = attempt < 60;
    const angle = rand() * Math.PI * 2;
    // Uniform-area polar distribution so outer neighborhoods & corners spawn as often as center
    const r = Math.sqrt(0.06 + rand() * 0.94) * maxBlueR;
    const x = Math.max(-maxBox, Math.min(maxBox, opts.blueCenterX + Math.cos(angle) * r));
    const z = Math.max(-maxBox, Math.min(maxBox, opts.blueCenterZ + Math.sin(angle) * r));

    // Keep strictly inside the Blue Zone safe margin
    if (Math.hypot(x - opts.blueCenterX, z - opts.blueCenterZ) > opts.blueRadius * 0.76) {
      continue;
    }

    // Avoid spawning close to the previous match's location so spawns feel unpredictable
    if (hasPrev) {
      const reqDist = strictPhase ? minPrevDist : minPrevDist * 0.45;
      if (Math.hypot(x - (opts.prevX as number), z - (opts.prevZ as number)) < reqDist) {
        continue;
      }
    }

    const mask = strictPhase ? MASK_PLAYER_SOLID | LAYER_WATER_EDGE : MASK_PLAYER_SOLID;
    const rad = strictPhase ? clearanceRadius : Math.max(2.6, clearanceRadius * 0.65);
    const candidates = world.queryRegion(x - rad - 2, z - rad - 2, x + rad + 2, z + rad + 2, mask, false);

    let blocked = false;
    let minClear = 999;
    for (let i = 0; i < candidates.length; i++) {
      const col = candidates[i];
      if (world.testCircleAgainstCollider(x, spawnY, z, rad, 1.5, col, hitOut)) {
        blocked = true;
        minClear = Math.min(minClear, -hitOut.depth);
        break;
      }
      // Also avoid spawning directly over tall trees/buildings at mid-canopy height
      if (strictPhase && world.testCircleAgainstCollider(x, 4.4, z, rad * 0.65, 1.0, col, hitOut)) {
        blocked = true;
        minClear = Math.min(minClear, -hitOut.depth);
        break;
      }
      const dist = Math.hypot(x - col.x, z - col.z) - col.radiusXZ;
      if (dist < minClear) minClear = dist;
    }

    if (minClear > bestClearance) {
      bestClearance = minClear;
      bestX = x;
      bestZ = z;
    }

    if (!blocked) {
      return {
        x,
        z,
        yaw: pickSpawnYaw(x, z, maxBox, rand),
      };
    }
  }

  return {
    x: bestX,
    z: bestZ,
    yaw: pickSpawnYaw(bestX, bestZ, maxBox, rand),
  };
}

function pickSpawnYaw(x: number, z: number, maxBox: number, rand: () => number): number {
  const distNorm = Math.hypot(x, z) / Math.max(1, maxBox);
  if (distNorm > 0.62) {
    // Facing generally inward from outer spawn points gives an exciting scenic opening view
    const inwardYaw = Math.atan2(x, z);
    return inwardYaw + (rand() - 0.5) * Math.PI * 0.9;
  }
  return rand() * Math.PI * 2;
}

