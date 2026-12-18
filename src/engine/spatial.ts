import { SeededRNG } from './prng';
import { CAVE_CENTER, sampleGroundHeight, WATER_LEVEL_Y } from './terrain';
import { FloraEntity, Vec3, WorldObstacle, WorldState } from './types';

export class SpatialHashGrid<T extends { position: Vec3 }> {
  private readonly cellSize: number;
  private buckets = new Map<number, T[]>();

  constructor(cellSize = 8) {
    this.cellSize = cellSize;
  }

  private hashCell(cx: number, cz: number): number {
    return ((cx + 512) << 12) ^ (cz + 512);
  }

  clear(): void {
    this.buckets.clear();
  }

  insert(item: T): void {
    const cx = Math.floor(item.position.x / this.cellSize);
    const cz = Math.floor(item.position.z / this.cellSize);
    const key = this.hashCell(cx, cz);
    let list = this.buckets.get(key);
    if (!list) {
      list = [];
      this.buckets.set(key, list);
    }
    list.push(item);
  }

  rebuild(items: readonly T[]): void {
    this.clear();
    for (let i = 0; i < items.length; i++) {
      this.insert(items[i]);
    }
  }

  queryRadius(x: number, z: number, radius: number): T[] {
    const minCx = Math.floor((x - radius) / this.cellSize);
    const maxCx = Math.floor((x + radius) / this.cellSize);
    const minCz = Math.floor((z - radius) / this.cellSize);
    const maxCz = Math.floor((z + radius) / this.cellSize);
    const r2 = radius * radius;
    const out: T[] = [];

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const list = this.buckets.get(this.hashCell(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          const dx = item.position.x - x;
          const dz = item.position.z - z;
          if (dx * dx + dz * dz <= r2) {
            out.push(item);
          }
        }
      }
    }
    return out;
  }
}

/**
 * Generates authoritative static obstacles synced with rendered trunks, cave pillars, and ridge boulders.
 * Entities collide with these capsules and cannot clip through trees, rocks, or cave walls.
 */
export function generateStaticObstacles(seed: number, flora: FloraEntity[]): WorldObstacle[] {
  const obstacles: WorldObstacle[] = [];
  const rng = new SeededRNG(seed + 707);

  // 1. Tree trunks (matching buildFloraRig dimensions)
  for (const f of flora) {
    if (f.kind === 'oak_tree' || f.kind === 'pine_tree') {
      obstacles.push({
        id: `obs_tree_${f.id}`,
        kind: 'tree_trunk',
        position: { ...f.position },
        radius: (f.kind === 'oak_tree' ? 0.44 : 0.36) * f.scale,
        height: (f.kind === 'oak_tree' ? 4.2 : 4.5) * f.scale,
        blocksSight: true,
        providesShelter: true,
      });
    }
  }

  // 2. Cave outcrop walls & pillars around (-18, -32) rotated +0.45 rad in WorldRenderer
  const cy = sampleGroundHeight(CAVE_CENTER.x, CAVE_CENTER.z, seed) - 0.6;
  const caveRot = 0.45;
  const cosR = Math.cos(caveRot);
  const sinR = Math.sin(caveRot);
  const caveWallLocal = [
    { x: -3.4, z: 0.2, r: 2.35, h: 4.5 }, // left pillar
    { x: 3.3, z: 0.4, r: 2.35, h: 4.5 }, // right pillar
    { x: 0.0, z: -2.9, r: 2.95, h: 5.0 }, // back wall (leaves central alcove at (0, +1.5) open!)
  ];
  caveWallLocal.forEach((cw, idx) => {
    const wx = CAVE_CENTER.x + cw.x * cosR + cw.z * sinR;
    const wz = CAVE_CENTER.z - cw.x * sinR + cw.z * cosR;
    obstacles.push({
      id: `obs_cave_${idx}`,
      kind: 'cave_wall',
      position: { x: wx, y: cy, z: wz },
      radius: cw.r,
      height: cw.h,
      blocksSight: true,
      providesShelter: true,
    });
  });

  // 3. Natural granite rock boulders scattered across ridges & valley edges
  for (let i = 0; i < 18; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const rad = rng.range(10, 50);
    const x = Math.cos(angle) * rad;
    const z = Math.sin(angle) * rad;
    const y = sampleGroundHeight(x, z, seed);
    if (y > WATER_LEVEL_Y + 0.35 && Math.hypot(x - CAVE_CENTER.x, z - CAVE_CENTER.z) > 7) {
      const boulderR = rng.range(0.85, 1.45);
      obstacles.push({
        id: `obs_rock_${i}`,
        kind: 'rock_boulder',
        position: { x, y, z },
        radius: boulderR,
        height: boulderR * 1.65,
        blocksSight: true,
        providesShelter: false,
      });
    }
  }

  return obstacles;
}

export interface LineOfSightResult {
  visible: boolean;
  occludedBy: 'none' | 'range' | 'fov' | 'terrain' | 'obstacle' | 'darkness';
  clarity: number; // 0..1
}

/**
 * Evaluates bounded visual perception:
 * - Effective range drops at night/rain/fog unless firelight illuminates nearby area
 * - Forward + peripheral field-of-view cone
 * - Terrain ridge occlusion raymarch
 * - Static obstacle (tree trunk, boulder, cave wall) occlusion
 */
export function evaluateLineOfSight(
  from: Vec3,
  fromHeading: number,
  to: Vec3,
  maxBaseRange: number,
  fovHalfAngleRad: number,
  state: WorldState,
  requireFov = true,
  eyeHeight = 1.45,
): LineOfSightResult {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const dist = Math.hypot(dx, dz);

  // Light & atmospheric visibility modulation
  const { env, fires } = state;
  let nearFireLight = 0;
  for (const f of fires) {
    const df = Math.hypot(f.position.x - to.x, f.position.z - to.z);
    if (df < 12) nearFireLight = Math.max(nearFireLight, (1 - df / 12) * f.intensity);
  }
  const ambientLight = Math.max(0.24, env.solarIntensity * 0.85 + nearFireLight * 0.75);
  const weatherVisFactor = Math.min(1, env.visibilityMeters / 45);
  const effectiveRange = Math.max(4.5, maxBaseRange * (0.45 + 0.55 * ambientLight) * (0.45 + 0.55 * weatherVisFactor));

  if (dist > effectiveRange) {
    return { visible: false, occludedBy: 'range', clarity: 0 };
  }
  if (dist < 1.0) {
    return { visible: true, occludedBy: 'none', clarity: 1 };
  }

  // Forward field-of-view check (agents use heading = atan2(dx, dz))
  if (requireFov) {
    const angleToTarget = Math.atan2(dx, dz);
    let diff = angleToTarget - fromHeading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > fovHalfAngleRad) {
      return { visible: false, occludedBy: 'fov', clarity: 0 };
    }
  }

  const fromEyeY = from.y + eyeHeight;
  const toEyeY = to.y + Math.min(1.3, eyeHeight * 0.85);
  const steps = Math.max(2, Math.ceil(dist / 3.2));

  // Terrain crest occlusion check
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const px = from.x + dx * t;
    const pz = from.z + dz * t;
    const rayY = fromEyeY + (toEyeY - fromEyeY) * t;
    const groundY = sampleGroundHeight(px, pz, env.seed);
    if (groundY > rayY + 0.18) {
      return { visible: false, occludedBy: 'terrain', clarity: 0 };
    }
  }

  // Static obstacle (boulder / cave wall / dense trunk) segment occlusion
  const segLen2 = dx * dx + dz * dz;
  const distPlusPad = dist + 3.2;
  const distPlusPad2 = distPlusPad * distPlusPad;
  for (let oi = 0; oi < state.obstacles.length; oi++) {
    const obs = state.obstacles[oi];
    if (!obs.blocksSight) continue;
    const odx = obs.position.x - from.x;
    const odz = obs.position.z - from.z;
    const dObsFrom2 = odx * odx + odz * odz;
    if (dObsFrom2 > distPlusPad2) continue;
    const minSkip = obs.radius + 0.5;
    if (dObsFrom2 < minSkip * minSkip) continue;
    const tdx = obs.position.x - to.x;
    const tdz = obs.position.z - to.z;
    if (tdx * tdx + tdz * tdz < minSkip * minSkip) continue;

    const projT = Math.max(0, Math.min(1, (odx * dx + odz * dz) / segLen2));
    const closestX = from.x + dx * projT;
    const closestZ = from.z + dz * projT;
    const cdx = obs.position.x - closestX;
    const cdz = obs.position.z - closestZ;

    // Tree trunks only block narrow angle; rocks & cave walls block solidly
    const blockR = obs.kind === 'tree_trunk' ? obs.radius * 0.85 : obs.radius * 0.95;
    if (cdx * cdx + cdz * cdz < blockR * blockR) {
      const rayY = fromEyeY + (toEyeY - fromEyeY) * projT;
      if (obs.position.y + obs.height >= rayY) {
        return { visible: false, occludedBy: 'obstacle', clarity: 0 };
      }
    }
  }

  const clarity = Math.max(0.15, (1 - dist / (effectiveRange * 1.15)) * ambientLight);
  return { visible: true, occludedBy: 'none', clarity };
}

/**
 * Computes acoustic loudness (0..1) reaching a listener from a source,
 * accounting for inverse distance, terrain crest baffling, solid obstacle attenuation, and rain/wind masking.
 */
export function computeSoundStrength(
  from: Vec3,
  to: Vec3,
  maxHearingRange: number,
  sourceVolume: number,
  state: WorldState,
): number {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const dist = Math.hypot(dx, dz);
  const ambientNoise = state.env.rainIntensity * 0.28 + Math.min(0.25, state.env.windSpeedMs * 0.025);
  const effectiveRange = maxHearingRange * (1 - ambientNoise * 0.6);

  if (dist > effectiveRange) return 0;

  let attenuation = 1.0;
  const steps = Math.max(2, Math.ceil(dist / 3.0));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const px = from.x + dx * t;
    const pz = from.z + dz * t;
    const rayY = from.y + 1.2 + (to.y - from.y) * t;
    if (sampleGroundHeight(px, pz, state.env.seed) > rayY + 0.4) {
      attenuation *= 0.62;
    }
  }

  const segLen2 = Math.max(0.1, dx * dx + dz * dz);
  for (const obs of state.obstacles) {
    if (obs.kind === 'tree_trunk') continue;
    const projT = Math.max(0, Math.min(1, ((obs.position.x - from.x) * dx + (obs.position.z - from.z) * dz) / segLen2));
    if (projT <= 0.05 || projT >= 0.95) continue;
    const cx = from.x + dx * projT;
    const cz = from.z + dz * projT;
    if (Math.hypot(obs.position.x - cx, obs.position.z - cz) < obs.radius) {
      attenuation *= 0.65;
    }
  }

  const distFactor = Math.max(0, 1 - dist / effectiveRange);
  return Math.max(0, Math.min(1, sourceVolume * distFactor * attenuation));
}

/**
 * Wind-advected olfaction/scent strength (0..1) from source to listener.
 * Downwind targets carry scent substantially farther than upwind targets.
 */
export function computeScentStrength(sourcePos: Vec3, listenerPos: Vec3, windAngleRad: number, windSpeedMs: number): number {
  const dx = listenerPos.x - sourcePos.x;
  const dz = listenerPos.z - sourcePos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 1.2) return 0.9;

  const wx = Math.cos(windAngleRad);
  const wz = Math.sin(windAngleRad);
  const dirDot = (dx / dist) * wx + (dz / dist) * wz; // +1 = directly downwind of source
  const windBoost = Math.min(14, windSpeedMs * 1.4);
  const maxScentRange = Math.max(4.5, 9.5 + dirDot * windBoost);
  if (dist > maxScentRange) return 0;

  return Math.max(0, (1 - dist / maxScentRange) * (0.55 + 0.45 * Math.max(0, dirDot)));
}
