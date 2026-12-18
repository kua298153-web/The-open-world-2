import RAPIER from '@dimforge/rapier3d-compat';
import { sampleHydrologyAt } from './hydrology';
import { sampleGroundHeight, sampleTerrainSlope, WORLD_RADIUS } from './terrain';
import { MaterialKind, MaterialPhysicsSpec, Vec3, WorldItem, WorldState } from './types';

export const GRAVITY_MS2 = -9.81;

export const MATERIAL_SPECS: Record<MaterialKind, MaterialPhysicsSpec> = {
  flint_nodule: {
    kind: 'flint_nodule',
    label: 'Flint Nodule',
    massKg: 1.1,
    hardness: 0.85,
    brittleness: 0.82,
    flammability: 0,
    ignitionTempC: 9999,
    nutrition: 0,
    hydration: 0,
    toxicity: 0,
    cuttingEfficiency: 0.12,
    radius: 0.22,
  },
  granite_cobble: {
    kind: 'granite_cobble',
    label: 'Granite Cobble',
    massKg: 2.2,
    hardness: 0.92,
    brittleness: 0.25,
    flammability: 0,
    ignitionTempC: 9999,
    nutrition: 0,
    hydration: 0,
    toxicity: 0,
    cuttingEfficiency: 0.05,
    radius: 0.28,
  },
  sandstone: {
    kind: 'sandstone',
    label: 'Sandstone',
    massKg: 1.6,
    hardness: 0.35,
    brittleness: 0.45,
    flammability: 0,
    ignitionTempC: 9999,
    nutrition: 0,
    hydration: 0,
    toxicity: 0,
    cuttingEfficiency: 0.04,
    radius: 0.25,
  },
  sharp_flake: {
    kind: 'sharp_flake',
    label: 'Fractured Sharp Flake',
    massKg: 0.32,
    hardness: 0.88,
    brittleness: 0.35,
    flammability: 0,
    ignitionTempC: 9999,
    nutrition: 0,
    hydration: 0,
    toxicity: 0,
    cuttingEfficiency: 0.88,
    radius: 0.14,
  },
  dry_stick: {
    kind: 'dry_stick',
    label: 'Wood Branch Stick',
    massKg: 0.65,
    hardness: 0.42,
    brittleness: 0.28,
    flammability: 0.72,
    ignitionTempC: 240,
    nutrition: 0,
    hydration: 0,
    toxicity: 0,
    cuttingEfficiency: 0.08,
    radius: 0.18,
  },
  dry_tinder: {
    kind: 'dry_tinder',
    label: 'Fibrous Grass Tinder',
    massKg: 0.15,
    hardness: 0.05,
    brittleness: 0.1,
    flammability: 0.98,
    ignitionTempC: 175,
    nutrition: 0,
    hydration: 0,
    toxicity: 0,
    cuttingEfficiency: 0,
    radius: 0.16,
  },
  wood_log: {
    kind: 'wood_log',
    label: 'Fallen Timber Log',
    massKg: 5.5,
    hardness: 0.55,
    brittleness: 0.15,
    flammability: 0.55,
    ignitionTempC: 280,
    nutrition: 0,
    hydration: 0,
    toxicity: 0,
    cuttingEfficiency: 0,
    radius: 0.36,
  },
  berry_cluster: {
    kind: 'berry_cluster',
    label: 'Wild Berries',
    massKg: 0.18,
    hardness: 0.05,
    brittleness: 0.05,
    flammability: 0.05,
    ignitionTempC: 400,
    nutrition: 0.36,
    hydration: 0.22,
    toxicity: 0,
    cuttingEfficiency: 0,
    radius: 0.14,
  },
  edible_root: {
    kind: 'edible_root',
    label: 'Wild Tuber Root',
    massKg: 0.35,
    hardness: 0.18,
    brittleness: 0.1,
    flammability: 0.08,
    ignitionTempC: 380,
    nutrition: 0.45,
    hydration: 0.12,
    toxicity: 0,
    cuttingEfficiency: 0,
    radius: 0.16,
  },
  toxic_mushroom: {
    kind: 'toxic_mushroom',
    label: 'Pale Woodland Fungus',
    massKg: 0.12,
    hardness: 0.06,
    brittleness: 0.2,
    flammability: 0.05,
    ignitionTempC: 400,
    nutrition: 0.06,
    hydration: 0.05,
    toxicity: 0.68,
    cuttingEfficiency: 0,
    radius: 0.13,
  },
  bone_shard: {
    kind: 'bone_shard',
    label: 'Animal Bone Shard',
    massKg: 0.42,
    hardness: 0.68,
    brittleness: 0.35,
    flammability: 0.05,
    ignitionTempC: 550,
    nutrition: 0,
    hydration: 0,
    toxicity: 0,
    cuttingEfficiency: 0.45,
    radius: 0.16,
  },
  raw_meat: {
    kind: 'raw_meat',
    label: 'Fresh Carcass Meat',
    massKg: 1.2,
    hardness: 0.12,
    brittleness: 0.05,
    flammability: 0.1,
    ignitionTempC: 450,
    nutrition: 0.72,
    hydration: 0.18,
    toxicity: 0.08,
    cuttingEfficiency: 0,
    radius: 0.22,
  },
};

export interface FractureResult {
  fractured: boolean;
  producedKind: MaterialKind | null;
  impactEnergyJ: number;
}

export function evaluateCollisionFracture(
  striker: MaterialKind,
  anvil: MaterialKind,
  strikeVelocityMs: number,
  randomRoll: number,
): FractureResult {
  const sSpec = MATERIAL_SPECS[striker];
  const aSpec = MATERIAL_SPECS[anvil];
  const reducedMass = (sSpec.massKg * aSpec.massKg) / (sSpec.massKg + aSpec.massKg);
  const impactEnergyJ = 0.5 * reducedMass * strikeVelocityMs * strikeVelocityMs;

  const hardnessRatio = aSpec.hardness / Math.max(0.2, sSpec.hardness);
  const fractureThresholdJ = (1.15 - sSpec.brittleness) * 14.0;

  if (impactEnergyJ >= fractureThresholdJ && hardnessRatio >= 0.85) {
    if (sSpec.brittleness >= 0.7 && sSpec.hardness >= 0.75) {
      const p = Math.min(0.9, 0.35 + (impactEnergyJ - fractureThresholdJ) * 0.04);
      if (randomRoll < p) {
        return { fractured: true, producedKind: 'sharp_flake', impactEnergyJ };
      }
    }
    return { fractured: true, producedKind: null, impactEnergyJ };
  }

  return { fractured: false, producedKind: null, impactEnergyJ };
}

/**
 * Physical friction heating of wood on fibrous tinder.
 * Accounts for direct fuel wetness (soaked tinder boils moisture first before igniting) and rain cooling.
 */
export function evaluateFrictionHeating(
  currentTempC: number,
  ambientTempC: number,
  rainIntensity: number,
  normalForceN: number,
  rubSpeedMs: number,
  dt: number,
  fuelWetness = 0,
): number {
  const effectiveMoisture = Math.min(1, Math.max(fuelWetness, rainIntensity * 0.85));
  const frictionCoeff = Math.max(0.06, 0.56 - effectiveMoisture * 0.44);
  const powerWatts = frictionCoeff * normalForceN * rubSpeedMs;
  const heatCapacity = 28.0 + effectiveMoisture * 38.0; // wet fiber absorbs latent heat
  const coolingRate = (0.14 + effectiveMoisture * 0.95) * (currentTempC - ambientTempC);
  const deltaT = ((powerWatts * 0.42) / heatCapacity - coolingRate) * dt;
  const ceiling = effectiveMoisture > 0.35 ? 102 : 420;
  return Math.max(ambientTempC, Math.min(ceiling, currentTempC + deltaT));
}

export function evaluateCarcassButchering(
  toolKind: MaterialKind | null,
  strength: number,
  dt: number,
): number {
  const cutEff = toolKind ? MATERIAL_SPECS[toolKind].cuttingEfficiency : 0.06;
  return (0.04 + cutEff * 0.42) * (0.65 + strength * 0.55) * dt;
}

export interface KinematicBodyRef {
  id: string;
  position: Vec3;
  velocity: Vec3;
  heading: number;
  bodyScale?: number;
}

/**
 * Single authoritative kinematic capsule locomotion & collision resolver for humans and land animals.
 * - Prevents clipping through tree trunks, boulders, cave walls, and steep riverbed drops
 * - Resolves agent-agent capsule separation
 * - Scales actual velocity by terrain slope & hydrology mudFactor
 */
export function stepKinematicAgent(
  agent: KinematicBodyRef,
  target: Vec3,
  desiredSpeedMs: number,
  dt: number,
  state: WorldState,
  agentRadius = 0.34,
  allowShallowWater = true,
): number {
  const { env, hydrology, obstacles } = state;
  const dx = target.x - agent.position.x;
  const dz = target.z - agent.position.z;
  const dist = Math.hypot(dx, dz);

  if (dist < 0.14) {
    agent.velocity.x = 0;
    agent.velocity.z = 0;
    return 0;
  }

  let nx = dx / dist;
  let nz = dz / dist;

  // Hydrological mud & slope traction penalty
  const hydro = sampleHydrologyAt(hydrology, agent.position.x, agent.position.z);
  const slope = sampleTerrainSlope(agent.position.x, agent.position.z, env.seed);
  const mudMult = Math.max(0.55, 1 - hydro.mudFactor * 0.38);
  const slopeMult = Math.max(0.52, 1 - Math.max(0, slope - 0.18) * 0.65);
  const actualSpeed = desiredSpeedMs * mudMult * slopeMult;
  const stepDist = Math.min(dist, actualSpeed * dt);

  let nextX = agent.position.x + nx * stepDist;
  let nextZ = agent.position.z + nz * stepDist;

  // 1. Resolve capsule collisions against static obstacles (trees, boulders, cave walls)
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const ox = nextX - obs.position.x;
    const oz = nextZ - obs.position.z;
    const minDist = agentRadius + obs.radius;
    const d2 = ox * ox + oz * oz;
    if (d2 < minDist * minDist) {
      const d = Math.max(0.001, Math.sqrt(d2));
      const push = minDist - d;
      nextX += (ox / d) * push;
      nextZ += (oz / d) * push;
    }
  }

  // 2. Soft capsule separation against nearby humans & larger animals
  for (let i = 0; i < state.humans.length; i++) {
    const other = state.humans[i];
    if (!other.alive || other.id === agent.id) continue;
    const ox = nextX - other.position.x;
    const oz = nextZ - other.position.z;
    const otherR = 0.24 + 0.1 * other.bodyScale;
    const minDist = agentRadius + otherR;
    const d2 = ox * ox + oz * oz;
    if (d2 > 0.0001 && d2 < minDist * minDist) {
      const d = Math.sqrt(d2);
      const push = (minDist - d) * 0.5;
      nextX += (ox / d) * push;
      nextZ += (oz / d) * push;
    }
  }

  // 3. Prevent walking into deep unfordable river channel unless shallow edge
  const nextGroundY = sampleGroundHeight(nextX, nextZ, env.seed);
  const deepLimit = allowShallowWater ? env.waterLevelY - 0.16 : env.waterLevelY + 0.02;
  if (nextGroundY < deepLimit) {
    // Keep at shoreline bank rather than submerging
    const curGroundY = sampleGroundHeight(agent.position.x, agent.position.z, env.seed);
    if (curGroundY >= deepLimit) {
      nextX = agent.position.x;
      nextZ = agent.position.z;
    }
  }

  // 4. World basin perimeter clamp
  const r = Math.hypot(nextX, nextZ);
  if (r > WORLD_RADIUS - 3) {
    const scale = (WORLD_RADIUS - 3) / r;
    nextX *= scale;
    nextZ *= scale;
  }

  const movedX = nextX - agent.position.x;
  const movedZ = nextZ - agent.position.z;
  const movedDist = Math.hypot(movedX, movedZ);

  if (movedDist > 0.001) {
    nx = movedX / movedDist;
    nz = movedZ / movedDist;
    agent.heading = Math.atan2(nx, nz);
    agent.velocity.x = movedX / Math.max(0.001, dt);
    agent.velocity.z = movedZ / Math.max(0.001, dt);
  } else {
    agent.velocity.x = 0;
    agent.velocity.z = 0;
  }

  agent.position.x = nextX;
  agent.position.z = nextZ;
  agent.position.y = Math.max(env.waterLevelY - 0.14, sampleGroundHeight(nextX, nextZ, env.seed));

  return dist;
}

export class RapierPhysicsBridge {
  private world: RAPIER.World | null = null;
  private itemBodies = new Map<string, RAPIER.RigidBody>();
  private initialized = false;
  private initializing = false;

  async init(groundSampler: (x: number, z: number) => number, worldRadius: number): Promise<boolean> {
    if (this.initialized) return true;
    if (this.initializing) return false;
    this.initializing = true;
    try {
      await RAPIER.init();
      this.world = new RAPIER.World({ x: 0.0, y: GRAVITY_MS2, z: 0.0 });

      const nrows = 64;
      const ncols = 64;
      const heights = new Float32Array((nrows + 1) * (ncols + 1));
      const size = worldRadius * 2;
      for (let r = 0; r <= nrows; r++) {
        for (let c = 0; c <= ncols; c++) {
          const x = -worldRadius + (c / ncols) * size;
          const z = -worldRadius + (r / nrows) * size;
          heights[r * (ncols + 1) + c] = groundSampler(x, z);
        }
      }
      const hfDesc = RAPIER.ColliderDesc.heightfield(nrows, ncols, heights, {
        x: size,
        y: 1.0,
        z: size,
      });
      this.world.createCollider(hfDesc);
      this.initialized = true;
      return true;
    } catch {
      this.world = null;
      this.initialized = false;
      return false;
    } finally {
      this.initializing = false;
    }
  }

  isReady(): boolean {
    return this.initialized && this.world !== null;
  }

  syncItemBody(item: WorldItem, groundY: number): void {
    if (!this.world) return;
    let body = this.itemBodies.get(item.id);
    if (item.carriedById) {
      if (body) {
        this.world.removeRigidBody(body);
        this.itemBodies.delete(item.id);
      }
      return;
    }

    const spec = MATERIAL_SPECS[item.kind];
    if (!body) {
      const desc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(item.position.x, Math.max(item.position.y, groundY + spec.radius), item.position.z)
        .setLinearDamping(0.85)
        .setAngularDamping(0.85);
      body = this.world.createRigidBody(desc);
      const col = RAPIER.ColliderDesc.ball(spec.radius)
        .setMass(spec.massKg)
        .setFriction(0.78)
        .setRestitution(0.16);
      this.world.createCollider(col, body);
      this.itemBodies.set(item.id, body);
    }
  }

  removeItemBody(itemId: string): void {
    if (!this.world) return;
    const body = this.itemBodies.get(itemId);
    if (body) {
      this.world.removeRigidBody(body);
      this.itemBodies.delete(itemId);
    }
  }

  applyImpulse(itemId: string, impulse: Vec3): void {
    const body = this.itemBodies.get(itemId);
    if (body) {
      body.applyImpulse(impulse, true);
    }
  }

  step(
    dt: number,
    items: WorldItem[],
    groundSampler: (x: number, z: number) => number,
    worldRadius: number,
  ): void {
    if (this.world) {
      for (const item of items) {
        if (!item.carriedById) {
          const gy = groundSampler(item.position.x, item.position.z);
          this.syncItemBody(item, gy);
        } else {
          this.removeItemBody(item.id);
        }
      }

      this.world.timestep = Math.min(0.05, Math.max(0.005, dt));
      this.world.step();

      for (const item of items) {
        if (item.carriedById) continue;
        const body = this.itemBodies.get(item.id);
        if (!body) continue;
        const t = body.translation();
        const lv = body.linvel();
        const spec = MATERIAL_SPECS[item.kind];
        const minY = groundSampler(t.x, t.z) + spec.radius;
        if (t.y < minY) {
          body.setTranslation({ x: t.x, y: minY, z: t.z }, true);
        }
        const dist = Math.hypot(t.x, t.z);
        if (dist > worldRadius - 2) {
          const scale = (worldRadius - 2) / dist;
          body.setTranslation({ x: t.x * scale, y: Math.max(t.y, minY), z: t.z * scale }, true);
        }
        const nt = body.translation();
        item.position.x = nt.x;
        item.position.y = nt.y;
        item.position.z = nt.z;
        item.velocity.x = lv.x;
        item.velocity.y = lv.y;
        item.velocity.z = lv.z;
      }
    } else {
      for (const item of items) {
        if (item.carriedById) continue;
        const spec = MATERIAL_SPECS[item.kind];
        item.velocity.y += GRAVITY_MS2 * dt;
        item.position.x += item.velocity.x * dt;
        item.position.y += item.velocity.y * dt;
        item.position.z += item.velocity.z * dt;
        const minY = groundSampler(item.position.x, item.position.z) + spec.radius;
        if (item.position.y <= minY) {
          item.position.y = minY;
          item.velocity.y = 0;
          item.velocity.x *= Math.max(0, 1 - 6 * dt);
          item.velocity.z *= Math.max(0, 1 - 6 * dt);
        }
      }
    }
  }

  dispose(): void {
    if (this.world) {
      this.world.free();
      this.world = null;
    }
    this.itemBodies.clear();
    this.initialized = false;
  }
}
