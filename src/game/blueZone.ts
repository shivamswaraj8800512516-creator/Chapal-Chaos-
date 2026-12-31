/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface BlueZonePhaseSpec {
  phase: number;
  wait: number;
  shrink: number;
  nextR: number;
  dmg: number;
}

export interface SafeZonePickInput {
  curX: number;
  curZ: number;
  curR: number;
  nextR: number;
  mapBound: number;
  phase: number;
  edgeMargin?: number;
  rng?: () => number;
}

export const BASE_MAP_BOUND = 125;

export function getBlueZonePhaseSpecs(mapBound: number, dailyFactor: number = 1.0): BlueZonePhaseSpec[] {
  const zScale = mapBound / BASE_MAP_BOUND;
  return [
    { phase: 1, wait: Math.round(42 * dailyFactor), shrink: Math.round(45 * dailyFactor), nextR: Math.round(90 * zScale), dmg: 1.4 },
    { phase: 2, wait: Math.round(35 * dailyFactor), shrink: Math.round(42 * dailyFactor), nextR: Math.round(62 * zScale), dmg: 2.4 },
    { phase: 3, wait: Math.round(14 * dailyFactor), shrink: Math.round(22 * dailyFactor), nextR: Math.round(38 * zScale), dmg: 5.0 },
    { phase: 4, wait: Math.round(10 * dailyFactor), shrink: Math.round(18 * dailyFactor), nextR: Math.round(20 * zScale), dmg: 8.5 },
    { phase: 5, wait: Math.round(8 * dailyFactor), shrink: Math.round(14 * dailyFactor), nextR: Math.round(10 * zScale), dmg: 12.5 },
  ];
}

export function getInitialBlueZoneRadius(mapBound: number): number {
  const zScale = mapBound / BASE_MAP_BOUND;
  return Math.round(166 * zScale);
}

/**
 * Picks the next PUBG-style randomized safe zone center:
 * - Strictly stays inside the previous blue circle (dist <= curR - nextR)
 * - Strictly stays inside the playable arena square (|x|, |z| <= mapBound - nextR - edgeMargin)
 * - Uses strong radial & edge shifts so final zones naturally end across outer villages,
 *   corners, lakeshores, markets, or center — never trapped at (0, 0).
 */
export function pickNextSafeZoneCenter(input: SafeZonePickInput): { x: number; z: number } {
  const {
    curX,
    curZ,
    curR,
    nextR,
    mapBound,
    phase,
    edgeMargin = nextR <= 24 ? 8 : 6,
    rng = Math.random,
  } = input;

  const boxLim = Math.max(0, mapBound - nextR - edgeMargin);
  const maxShift = Math.max(0, (curR - nextR) * 0.96);

  if (maxShift <= 0.01) {
    return {
      x: Math.max(-boxLim, Math.min(boxLim, curX)),
      z: Math.max(-boxLim, Math.min(boxLim, curZ)),
    };
  }

  // Phase 1: Pick directly within the playable box bounded by maxShift, biased toward outer sectors
  if (phase <= 1) {
    const reach = Math.min(boxLim, maxShift * 0.92);
    for (let attempt = 0; attempt < 48; attempt++) {
      const ang = rng() * Math.PI * 2;
      const radial = (0.48 + 0.52 * Math.sqrt(rng())) * reach;
      const cx = curX + Math.cos(ang) * radial;
      const cz = curZ + Math.sin(ang) * radial;
      if (Math.abs(cx) <= boxLim && Math.abs(cz) <= boxLim && Math.hypot(cx - curX, cz - curZ) <= maxShift) {
        return { x: cx, z: cz };
      }
    }
    const fallbackAng = rng() * Math.PI * 2;
    return {
      x: Math.max(-boxLim, Math.min(boxLim, curX + Math.cos(fallbackAng) * reach * 0.7)),
      z: Math.max(-boxLim, Math.min(boxLim, curZ + Math.sin(fallbackAng) * reach * 0.7)),
    };
  }

  // Phases 2-5: Generate valid candidates inside intersection of circle & playable arena
  const validCandidates: Array<{ x: number; z: number; centerDist: number }> = [];
  for (let attempt = 0; attempt < 56; attempt++) {
    const ang = rng() * Math.PI * 2;
    // PUBG-like hard-shift distribution: ~72% outer pull, ~28% inner pull
    const isHardShift = rng() < 0.72;
    const t = isHardShift ? 0.52 + 0.48 * Math.sqrt(rng()) : 0.12 + 0.45 * rng();
    const r = maxShift * t;
    const cx = curX + Math.cos(ang) * r;
    const cz = curZ + Math.sin(ang) * r;
    if (Math.abs(cx) <= boxLim && Math.abs(cz) <= boxLim) {
      validCandidates.push({ x: cx, z: cz, centerDist: Math.hypot(cx, cz) });
      if (validCandidates.length >= 6) break;
    }
  }

  if (validCandidates.length > 0) {
    // On ~65% of pulls in phases 2-4, pick the furthest-out or second-furthest valid candidate
    // to create authentic PUBG corner/perimeter endgames while keeping ~35% unpredictable central shifts.
    if (phase <= 4 && validCandidates.length >= 2 && rng() < 0.65) {
      validCandidates.sort((a, b) => b.centerDist - a.centerDist);
      const idx = rng() < 0.7 ? 0 : 1;
      return { x: validCandidates[idx].x, z: validCandidates[idx].z };
    }
    const pick = validCandidates[Math.floor(rng() * validCandidates.length)];
    return { x: pick.x, z: pick.z };
  }

  // Deterministic safe fallback: clamp current center to boxLim, then project along vector toward clamped point
  const targetX = Math.max(-boxLim, Math.min(boxLim, curX));
  const targetZ = Math.max(-boxLim, Math.min(boxLim, curZ));
  const dx = targetX - curX;
  const dz = targetZ - curZ;
  const dist = Math.hypot(dx, dz);
  if (dist <= maxShift) {
    return { x: targetX, z: targetZ };
  }
  const scale = maxShift / Math.max(0.0001, dist);
  return {
    x: Math.max(-boxLim, Math.min(boxLim, curX + dx * scale)),
    z: Math.max(-boxLim, Math.min(boxLim, curZ + dz * scale)),
  };
}
