import { sampleHydrologyAt, stepWeatherAndHydrology, worldToHydroIndex } from './hydrology';
import { SeededRNG } from './prng';
import {
  BASE_WATER_LEVEL_Y,
  computeCaveShelterAt,
  computeSeason,
  DAY_DURATION_SECONDS,
  DAYS_PER_SEASON,
  findNearestWaterPoint,
  isWaterAt,
  sampleGroundHeight,
  WATER_LEVEL_Y,
  WORLD_RADIUS,
} from './terrain';
import {
  CarcassStage,
  ChronicleEvent,
  EnvironmentState,
  FloraEntity,
  FloraKind,
  HearthFire,
  MaterialKind,
  Vec3,
  WorldItem,
  WorldState,
} from './types';

export {
  BASE_WATER_LEVEL_Y,
  computeCaveShelterAt,
  computeSeason,
  DAY_DURATION_SECONDS,
  DAYS_PER_SEASON,
  findNearestWaterPoint,
  isWaterAt,
  sampleGroundHeight,
  WATER_LEVEL_Y,
  WORLD_RADIUS,
};

export function generateInitialFloraAndItems(seed: number): {
  flora: FloraEntity[];
  items: WorldItem[];
} {
  const rng = new SeededRNG(seed + 101);
  const flora: FloraEntity[] = [];
  const items: WorldItem[] = [];

  let floraIdx = 0;
  let itemIdx = 0;

  const placeOnLand = (minR: number, maxR: number): Vec3 | null => {
    for (let attempt = 0; attempt < 25; attempt++) {
      const angle = rng.range(0, Math.PI * 2);
      const r = rng.range(minR, maxR);
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const y = sampleGroundHeight(x, z, seed);
      if (y > WATER_LEVEL_Y + 0.22 && y < 6.5) {
        return { x, y, z };
      }
    }
    return null;
  };

  // 1. Forest trees
  for (let i = 0; i < 68; i++) {
    const pos = placeOnLand(9, 54);
    if (!pos) continue;
    const isHigh = pos.y > 2.2;
    const kind: FloraKind = isHigh || rng.next() < 0.42 ? 'pine_tree' : 'oak_tree';
    flora.push({
      id: `flora_${floraIdx++}`,
      kind,
      position: pos,
      scale: rng.range(0.82, 1.32),
      biomass: 1,
      moisture: 0.72,
      fruitCount: 0,
      maxFruit: 0,
      growthRate: 0.012,
      regrowTimer: 0,
      ageSeconds: rng.range(600, 4200),
      seedTimer: rng.range(0, 140),
      dead: false,
      decayTimer: 0,
    });
  }

  // 2. Berry bushes (edible fruit)
  for (let i = 0; i < 34; i++) {
    const pos = placeOnLand(4, 44);
    if (!pos) continue;
    const maxFruit = rng.int(5, 7);
    flora.push({
      id: `flora_${floraIdx++}`,
      kind: 'berry_bush',
      position: pos,
      scale: rng.range(0.85, 1.2),
      biomass: 1,
      moisture: 0.7,
      fruitCount: maxFruit,
      maxFruit,
      growthRate: 0.035,
      regrowTimer: 0,
      ageSeconds: rng.range(100, 1200),
      seedTimer: rng.range(0, 120),
      dead: false,
      decayTimer: 0,
    });
  }

  // 3. Nightshade / toxic mushroom patches
  for (let i = 0; i < 12; i++) {
    const pos = placeOnLand(6, 42);
    if (!pos) continue;
    flora.push({
      id: `flora_${floraIdx++}`,
      kind: 'nightshade_patch',
      position: pos,
      scale: rng.range(0.8, 1.15),
      biomass: 1,
      moisture: 0.68,
      fruitCount: rng.int(2, 4),
      maxFruit: 4,
      growthRate: 0.022,
      regrowTimer: 0,
      ageSeconds: rng.range(40, 500),
      seedTimer: rng.range(0, 120),
      dead: false,
      decayTimer: 0,
    });
  }

  // 4. Edible root clumps & tall grass patches
  for (let i = 0; i < 40; i++) {
    const pos = placeOnLand(4, 44);
    if (!pos) continue;
    flora.push({
      id: `flora_${floraIdx++}`,
      kind: i % 2 === 0 ? 'root_clump' : 'tall_grass',
      position: pos,
      scale: rng.range(0.85, 1.25),
      biomass: 1,
      moisture: 0.65,
      fruitCount: i % 2 === 0 ? 4 : 0,
      maxFruit: i % 2 === 0 ? 4 : 0,
      growthRate: 0.032,
      regrowTimer: 0,
      ageSeconds: rng.range(40, 600),
      seedTimer: rng.range(0, 100),
      dead: false,
      decayTimer: 0,
    });
  }

  // 5. Raw stones, sticks, tinder, fallen logs, fallen berries & fungi
  const spawnItem = (kind: MaterialKind, pos: Vec3) => {
    items.push({
      id: `item_${itemIdx++}`,
      kind,
      position: { x: pos.x, y: pos.y + 0.18, z: pos.z },
      velocity: { x: 0, y: 0, z: 0 },
      temperatureC: 16,
      wetness: 0.05,
      condition: 1,
      carriedById: null,
      ageSeconds: 0,
    });
  };

  for (let i = 0; i < 18; i++) {
    const pos = placeOnLand(3, 38);
    if (pos) spawnItem('flint_nodule', pos);
  }
  for (let i = 0; i < 16; i++) {
    const pos = placeOnLand(3, 40);
    if (pos) spawnItem('granite_cobble', pos);
  }
  for (let i = 0; i < 10; i++) {
    const pos = placeOnLand(4, 38);
    if (pos) spawnItem('sandstone', pos);
  }
  for (let i = 0; i < 22; i++) {
    const pos = placeOnLand(3, 36);
    if (pos) spawnItem('dry_stick', pos);
  }
  for (let i = 0; i < 16; i++) {
    const pos = placeOnLand(3, 34);
    if (pos) spawnItem('dry_tinder', pos);
  }
  for (let i = 0; i < 8; i++) {
    const pos = placeOnLand(6, 40);
    if (pos) spawnItem('wood_log', pos);
  }
  for (let i = 0; i < 8; i++) {
    const pos = placeOnLand(3, 24);
    if (pos) spawnItem('berry_cluster', pos);
  }
  for (let i = 0; i < 6; i++) {
    const pos = placeOnLand(5, 26);
    if (pos) spawnItem('toxic_mushroom', pos);
  }

  return { flora, items };
}

export function updateEnvironment(env: EnvironmentState, dt: number, rng: SeededRNG): void {
  // Backwards-compatible minimal helper if called directly without WorldState
  env.simSeconds += dt;
  const totalDays = env.simSeconds / DAY_DURATION_SECONDS + 0.35;
  env.day = Math.floor(totalDays) + 1;
  env.year = Math.floor((env.day - 1) / 16) + 1;
  env.timeOfDay = totalDays - Math.floor(totalDays);
  env.season = computeSeason(env.day);
  const sunAngle = (env.timeOfDay - 0.25) * Math.PI * 2;
  env.solarIntensity = Math.max(0, Math.sin(sunAngle));
  if (rng.next() < dt * 0.015) {
    env.weather = rng.next() < 0.65 ? 'Clear' : 'Rain';
  }
}

function carcassStageFromProgress(p: number): CarcassStage {
  if (p < 0.16) return 'fresh';
  if (p < 0.38) return 'cooling';
  if (p < 0.62) return 'bloated';
  if (p < 0.85) return 'decayed';
  return 'bones';
}

/**
 * Causally couples:
 * - Soil moisture, nutrients, seasons, and light -> Flora growth, fruit ripening, drought wilt, seed dispersal, tree death
 * - Rain & cave shelter -> Item wetness -> Fuel burning & friction ignition
 * - Carcass cooling, decomposition, insect scavenging, nutrient return to soil, water contamination, and bone remains
 */
export function stepFloraFiresAndCarcasses(
  state: WorldState,
  dt: number,
  rng: SeededRNG,
  emitEvent: (ev: Omit<ChronicleEvent, 'id'>) => void,
): void {
  const { env, flora, items, fires, carcasses, hydrology } = state;

  const seasonGrowthMult =
    env.season === 'Spring' ? 1.3 : env.season === 'Summer' ? 1.05 : env.season === 'Autumn' ? 0.55 : 0.15;
  const tempFactor = Math.max(0.1, Math.min(1.2, (env.ambientTempC + 2) / 22));
  const lightFactor = 0.35 + env.solarIntensity * 0.85;

  // 1. Flora physiology, growth, moisture response, fruiting, mortality & seed dispersal
  for (let i = flora.length - 1; i >= 0; i--) {
    const f = flora[i];
    f.ageSeconds += dt;
    const hydro = sampleHydrologyAt(hydrology, f.position.x, f.position.z);

    if (f.dead) {
      f.decayTimer += dt;
      // Dead wood/plant matter returns nutrients to local soil cell
      const cellIdx = worldToHydroIndex(f.position.x, f.position.z);
      hydrology.soilNutrients[cellIdx] = Math.min(1, hydrology.soilNutrients[cellIdx] + dt * 0.0012);
      if (f.decayTimer > DAY_DURATION_SECONDS * 2.0) {
        flora.splice(i, 1);
      }
      continue;
    }

    // Plant tissue moisture equilibrates with soil moisture + rain minus evaporation
    const targetTissueMoist = Math.min(1, hydro.soilMoisture * 0.85 + env.rainIntensity * 0.25);
    f.moisture += (targetTissueMoist - f.moisture) * Math.min(1, dt * 0.08);

    const waterFactor = f.moisture < 0.2 ? 0.15 : 0.4 + f.moisture * 0.85;
    const nutrientFactor = 0.5 + hydro.soilNutrients * 0.7;

    if (f.moisture < 0.16 && env.weather === 'Drought') {
      // Drought stress wilts soft vegetation first
      const wiltRate = f.kind === 'oak_tree' || f.kind === 'pine_tree' ? 0.0012 : 0.0045;
      f.biomass = Math.max(0.05, f.biomass - dt * wiltRate);
    } else if (f.biomass < 1) {
      f.biomass = Math.min(1, f.biomass + f.growthRate * seasonGrowthMult * waterFactor * nutrientFactor * tempFactor * dt);
    }

    // Fruiting / tuber production responds causally to moisture, season & solar energy
    if (f.maxFruit > 0 && f.fruitCount < f.maxFruit && f.biomass > 0.5 && f.moisture > 0.24) {
      const tuberSeasonFloor = f.kind === 'root_clump' ? Math.max(0.35, seasonGrowthMult) : seasonGrowthMult;
      f.regrowTimer += dt * tuberSeasonFloor * waterFactor * lightFactor * nutrientFactor;
      if (f.regrowTimer >= 16) {
        f.regrowTimer = 0;
        f.fruitCount++;
      }
    } else if (env.season === 'Winter' && f.kind === 'berry_bush' && f.fruitCount > 1 && rng.next() < dt * 0.008) {
      f.fruitCount--;
    }

    // Natural tree/shrub senescence or severe stress mortality
    const maxFloraAge = f.kind === 'oak_tree' || f.kind === 'pine_tree' ? 14000 : 5200;
    if ((f.ageSeconds > maxFloraAge && rng.next() < dt * 0.0004) || (f.biomass <= 0.06 && f.moisture < 0.14 && rng.next() < dt * 0.003)) {
      f.dead = true;
      f.decayTimer = 0;
      if (f.kind === 'oak_tree' || f.kind === 'pine_tree') {
        items.push({
          id: `item_log_${Math.floor(env.simSeconds * 10)}_${items.length}`,
          kind: 'wood_log',
          position: { x: f.position.x + 0.5, y: f.position.y + 0.3, z: f.position.z },
          velocity: { x: 0, y: 0, z: 0 },
          temperatureC: env.ambientTempC,
          wetness: env.rainIntensity * 0.5,
          condition: 1,
          carriedById: null,
          ageSeconds: 0,
        });
      }
      continue;
    }

    // Seed dispersal onto nearby moist fertile ground when healthy and not crowded
    f.seedTimer += dt * seasonGrowthMult * waterFactor;
    if (f.seedTimer >= 210 && flora.length < 185 && f.biomass > 0.8) {
      f.seedTimer = 0;
      if (f.kind !== 'oak_tree' && f.kind !== 'pine_tree' && rng.next() < 0.55) {
        const ang = rng.range(0, Math.PI * 2);
        const d = rng.range(2.2, 6.5);
        const sx = f.position.x + Math.cos(ang) * d;
        const sz = f.position.z + Math.sin(ang) * d;
        const sy = sampleGroundHeight(sx, sz, env.seed);
        const sHydro = sampleHydrologyAt(hydrology, sx, sz);
        if (sy > env.waterLevelY + 0.25 && sy < 6.0 && sHydro.soilMoisture > 0.34) {
          flora.push({
            id: `flora_seed_${Math.floor(env.simSeconds * 10)}_${flora.length}`,
            kind: f.kind,
            position: { x: sx, y: sy, z: sz },
            scale: rng.range(0.7, 1.0),
            biomass: 0.28,
            moisture: sHydro.soilMoisture,
            fruitCount: 0,
            maxFruit: f.maxFruit,
            growthRate: f.growthRate,
            regrowTimer: 0,
            ageSeconds: 0,
            seedTimer: 0,
            dead: false,
            decayTimer: 0,
          });
        }
      }
    }

    // Natural shedding: trees drop branches/sticks, dry tall grass sheds tinder
    if (items.length < 190 && rng.next() < dt * 0.0022 * (env.windSpeedMs * 0.3 + 0.5)) {
      if (f.kind === 'oak_tree' || f.kind === 'pine_tree') {
        const angle = rng.range(0, Math.PI * 2);
        const x = f.position.x + Math.cos(angle) * 2.1;
        const z = f.position.z + Math.sin(angle) * 2.1;
        const y = sampleGroundHeight(x, z, env.seed);
        if (y > env.waterLevelY + 0.1) {
          items.push({
            id: `item_${Math.floor(env.simSeconds * 100)}_${items.length}_${Math.floor(rng.next() * 999)}`,
            kind: 'dry_stick',
            position: { x, y: y + 0.2, z },
            velocity: { x: 0, y: 0, z: 0 },
            temperatureC: env.ambientTempC,
            wetness: env.rainIntensity * 0.6,
            condition: 1,
            carriedById: null,
            ageSeconds: 0,
          });
        }
      } else if (f.kind === 'tall_grass' && env.rainIntensity < 0.2 && f.moisture < 0.65) {
        const x = f.position.x + rng.range(-1, 1);
        const z = f.position.z + rng.range(-1, 1);
        const y = sampleGroundHeight(x, z, env.seed);
        if (y > env.waterLevelY + 0.1) {
          items.push({
            id: `item_${Math.floor(env.simSeconds * 100)}_${items.length}_${Math.floor(rng.next() * 999)}`,
            kind: 'dry_tinder',
            position: { x, y: y + 0.15, z },
            velocity: { x: 0, y: 0, z: 0 },
            temperatureC: env.ambientTempC,
            wetness: 0.05,
            condition: 1,
            carriedById: null,
            ageSeconds: 0,
          });
        }
      }
    }
  }

  // 2. Items: temperature equilibration, rain/puddle wetting, drying & spoilage
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    it.ageSeconds += dt;
    const shelter = computeCaveShelterAt(it.position);
    const hydro = sampleHydrologyAt(hydrology, it.position.x, it.position.z);
    const canopyBlock = hydro.canopyCover * 0.45;
    const wettingRate =
      (env.rainIntensity * (1 - shelter) * (1 - canopyBlock) * 0.14) +
      (hydro.surfaceWaterMm > 1.2 && !it.carriedById ? 0.08 : 0);
    const dryingRate = (0.015 + env.solarIntensity * 0.045 + env.windSpeedMs * 0.008) * (1 - env.rainIntensity);
    it.wetness = Math.max(0, Math.min(1, it.wetness + (wettingRate - dryingRate) * dt));
    it.temperatureC += (env.ambientTempC - it.temperatureC) * Math.min(1, dt * (0.1 + env.rainIntensity * 0.5));

    if ((it.kind === 'raw_meat' || it.kind === 'berry_cluster') && !it.carriedById && it.ageSeconds > DAY_DURATION_SECONDS * 2.5) {
      items.splice(i, 1);
    }
  }

  // 3. Carcass lifecycle: cooling, decomposition, insect attraction, soil nutrients, bone remains
  for (let i = carcasses.length - 1; i >= 0; i--) {
    const c = carcasses[i];
    c.ageSeconds += dt;
    c.tempC += (env.ambientTempC - c.tempC) * Math.min(1, dt * 0.035);
    const warmthBoost = Math.max(0.25, (env.ambientTempC + 5) / 22);
    const moistureBoost = 0.7 + env.humidity * 0.5;
    const decompRate = 0.0014 * warmthBoost * moistureBoost;
    c.decomposition = Math.min(1, c.decomposition + decompRate * dt);
    c.stage = carcassStageFromProgress(c.decomposition);

    if (c.stage === 'bloated' || c.stage === 'decayed') {
      c.insectActivity = Math.min(1, c.insectActivity + dt * 0.03 * warmthBoost);
    } else {
      c.insectActivity = Math.max(0, c.insectActivity - dt * 0.02);
    }

    // Consume/rot soft tissue gradually if not eaten
    if (c.stage === 'decayed' || c.stage === 'bones') {
      c.remainingMeatKg = Math.max(0, c.remainingMeatKg - dt * 0.04);
    }

    // Return organic nutrients into local hydrology cell; contaminate adjacent water if rotting
    const cellIdx = worldToHydroIndex(c.position.x, c.position.z);
    const nutrientAdd = decompRate * dt * 0.35;
    hydrology.soilNutrients[cellIdx] = Math.min(1, hydrology.soilNutrients[cellIdx] + nutrientAdd);
    c.nutrientsReturned += nutrientAdd;
    if (c.stage === 'bloated' || c.stage === 'decayed') {
      const groundY = sampleGroundHeight(c.position.x, c.position.z, env.seed);
      if (groundY < env.waterLevelY + 1.2 || hydrology.surfaceWater[cellIdx] > 0.5) {
        hydrology.waterContamination[cellIdx] = Math.min(1, hydrology.waterContamination[cellIdx] + dt * 0.008);
      }
    }

    if (c.decomposition >= 0.99) {
      if (c.species !== 'bird' && c.species !== 'rabbit' && items.length < 210) {
        items.push({
          id: `item_bone_${Math.floor(env.simSeconds * 10)}_${items.length}`,
          kind: 'bone_shard',
          position: { x: c.position.x + rng.range(-0.3, 0.3), y: c.position.y + 0.16, z: c.position.z + rng.range(-0.3, 0.3) },
          velocity: { x: 0, y: 0, z: 0 },
          temperatureC: env.ambientTempC,
          wetness: env.rainIntensity * 0.5,
          condition: 1,
          carriedById: null,
          ageSeconds: 0,
        });
      }
      carcasses.splice(i, 1);
    }
  }

  // 4. Fires: fuel combustion, shelter protection, rain quenching, wet fuel penalty
  for (let i = fires.length - 1; i >= 0; i--) {
    const fire = fires[i];
    const shelter = computeCaveShelterAt(fire.position);
    const exposedRain = env.rainIntensity * (1 - shelter);
    const burnRate = 1 + exposedRain * 3.8 + env.windSpeedMs * (1 - shelter * 0.8) * 0.08;
    fire.fuelSeconds -= dt * burnRate;
    fire.intensity = Math.max(0.08, Math.min(1, fire.fuelSeconds / fire.maxFuelSeconds));
    fire.temperatureC = 220 + fire.intensity * 480 - exposedRain * 160;

    for (let j = items.length - 1; j >= 0; j--) {
      const it = items[j];
      if (it.carriedById) continue;
      if (it.kind === 'dry_stick' || it.kind === 'wood_log' || it.kind === 'dry_tinder') {
        const d = Math.hypot(it.position.x - fire.position.x, it.position.z - fire.position.z);
        if (d < 1.15 && it.wetness < 0.72) {
          const fuelGain = (it.kind === 'wood_log' ? 95 : 42) * (1 - it.wetness * 0.55);
          fire.fuelSeconds = Math.min(fire.maxFuelSeconds, fire.fuelSeconds + fuelGain);
          items.splice(j, 1);
        }
      }
    }

    if (fire.fuelSeconds <= 0) {
      fires.splice(i, 1);
      emitEvent({
        simSeconds: env.simSeconds,
        day: env.day,
        type: 'ecology',
        subjectId: fire.id,
        description: exposedRain > 0.35 ? 'Rain quenched an exposed hearth fire.' : 'A hearth fire burned down to cold ash.',
        position: fire.position,
      });
    }
  }

  // Natural lightning ignition during dry-to-storm edge only when dry fuel exists
  if (env.weather === 'Storm' && fires.length < 3 && rng.next() < dt * 0.0025) {
    const candidate = flora.find((f) => !f.dead && (f.kind === 'pine_tree' || f.kind === 'tall_grass') && f.moisture < 0.55);
    if (candidate) {
      const fire: HearthFire = {
        id: `fire_${Math.floor(env.simSeconds * 10)}_${fires.length}`,
        position: { ...candidate.position },
        fuelSeconds: 55,
        maxFuelSeconds: 180,
        intensity: 0.45,
        temperatureC: 360,
        createdAtSimSeconds: env.simSeconds,
        creatorId: null,
      };
      fires.push(fire);
      emitEvent({
        simSeconds: env.simSeconds,
        day: env.day,
        type: 'ecology',
        subjectId: fire.id,
        description: 'A storm lightning strike ignited dry brush on a hillside.',
        position: fire.position,
      });
    }
  }
}

export function computeRadiantTempAt(pos: Vec3, env: EnvironmentState, fires: HearthFire[]): number {
  let temp = env.ambientTempC + computeCaveShelterAt(pos) * 3.2;
  for (const f of fires) {
    const d2 =
      (pos.x - f.position.x) * (pos.x - f.position.x) +
      (pos.z - f.position.z) * (pos.z - f.position.z) +
      0.8;
    if (d2 < 64) {
      temp += (f.intensity * 62) / d2;
    }
  }
  return temp;
}
