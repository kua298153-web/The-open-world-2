import { fbm2D } from './prng';
import { Season, Vec3 } from './types';

/**
 * Canonical Simulation Units & Coordinate System:
 * - Axes: +X East, +Y Up (gravity = -9.81 m/s^2), +Z South
 * - Units: metres (m), kilograms (kg), seconds (s), degrees Celsius (°C)
 * - Time Scale:
 *   DAY_DURATION_SECONDS = 240s per solar day (1 sim-second = 6 solar minutes, 10s = 1 solar hour)
 *   DAYS_PER_SEASON = 4 days (16 days = 1 full 4-season cycle = 3,840 sim-seconds)
 *   BIO_YEARS_PER_DAY = 1.25 biological years per solar day (1 bio-year = 192 sim-seconds)
 */
export const WORLD_RADIUS = 72; // 144m walkable valley diameter + perimeter ridge
export const BASE_WATER_LEVEL_Y = -0.35;
export const WATER_LEVEL_Y = BASE_WATER_LEVEL_Y;
export const DAY_DURATION_SECONDS = 240;
export const DAYS_PER_SEASON = 4;
export const BIO_YEARS_PER_DAY = 1.25;
export const CAVE_CENTER = { x: -18, z: -32 } as const;
export const CAVE_ALCOVE = { x: -18, z: -30.5 } as const;

export function sampleGroundHeight(x: number, z: number, seed: number): number {
  const n1 = fbm2D(x * 0.025 + 10, z * 0.025 + 10, seed, 4);
  const n2 = fbm2D(x * 0.08 - 5, z * 0.08 + 7, seed + 17, 3);

  // Base undulating hills
  let h = (n1 - 0.45) * 7.5 + (n2 - 0.5) * 1.4;

  // Gentle central valley flattening around clearing (-10..10)
  const centerDist = Math.hypot(x, z);
  const valleyMask = Math.exp(-(centerDist * centerDist) / (34 * 34));
  h = h * (1 - valleyMask * 0.55) + 0.65 * valleyMask;

  // Winding river channel carving through the valley toward the pond
  const riverCenterX = Math.sin(z * 0.065) * 11 + 14;
  const distToRiver = Math.abs(x - riverCenterX);
  const riverCarve = Math.exp(-(distToRiver * distToRiver) / (4.8 * 4.8));
  h -= riverCarve * 1.85;

  // Freshwater pond basin around (15, 14)
  const pondDist = Math.hypot(x - 15, z - 14);
  const pondCarve = Math.exp(-(pondDist * pondDist) / (10.5 * 10.5));
  h -= pondCarve * 2.1;

  // Northern rocky ridge & cave hill around (-18, -32)
  const ridgeDist = Math.hypot((x - CAVE_CENTER.x) * 0.85, z - CAVE_CENTER.z);
  const ridgeLift = Math.exp(-(ridgeDist * ridgeDist) / (18 * 18)) * 7.8;
  h += ridgeLift;

  // Natural perimeter hills starting beyond radius 54
  if (centerDist > 54) {
    const rim = (centerDist - 54) / 22;
    h += rim * rim * 12.5;
  }

  return h;
}

export function sampleTerrainSlope(x: number, z: number, seed: number): number {
  const eps = 1.0;
  const hx = sampleGroundHeight(x + eps, z, seed) - sampleGroundHeight(x - eps, z, seed);
  const hz = sampleGroundHeight(x, z + eps, seed) - sampleGroundHeight(x, z - eps, seed);
  return Math.hypot(hx / (2 * eps), hz / (2 * eps));
}

export function isWaterAt(x: number, z: number, seed: number, waterLevelY = BASE_WATER_LEVEL_Y): boolean {
  return sampleGroundHeight(x, z, seed) < waterLevelY + 0.04;
}

export function computeCaveShelterAt(pos: Vec3): number {
  // Inside/beneath cave overhang near (-18, -32) opening southward toward (-18, -28.5)
  const d = Math.hypot(pos.x - CAVE_ALCOVE.x, pos.z - CAVE_ALCOVE.z);
  if (d < 2.6) return 0.92;
  if (d < 4.5) return 0.55;
  return 0;
}

export function computeSeason(day: number): Season {
  const idx = Math.floor(((day - 1) / DAYS_PER_SEASON) % 4);
  if (idx === 0) return 'Spring';
  if (idx === 1) return 'Summer';
  if (idx === 2) return 'Autumn';
  return 'Winter';
}

export function findNearestWaterPoint(from: Vec3, seed: number, waterLevelY = BASE_WATER_LEVEL_Y): Vec3 {
  let bestPos: Vec3 = { x: 11.5, y: waterLevelY + 0.05, z: 14 };
  let bestDist = Infinity;
  for (let z = -46; z <= 46; z += 4) {
    const rx = Math.sin(z * 0.065) * 11 + 14;
    // Check both west and east shoreline banks across dynamic water levels
    for (const bankOffset of [-3.2, -2.2, -1.3, 1.3, 2.2, 3.2, 0]) {
      const bx = rx + bankOffset;
      const gy = sampleGroundHeight(bx, z, seed);
      if (gy >= waterLevelY - 0.12 && gy <= waterLevelY + 0.38) {
        const d = Math.hypot(bx - from.x, z - from.z);
        if (d < bestDist) {
          bestDist = d;
          bestPos = { x: bx, y: gy, z };
        }
      }
    }
  }
  return bestPos;
}
