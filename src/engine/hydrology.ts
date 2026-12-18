import { SeededRNG } from './prng';
import {
  BASE_WATER_LEVEL_Y,
  computeSeason,
  DAY_DURATION_SECONDS,
  sampleGroundHeight,
  sampleTerrainSlope,
} from './terrain';
import { FloraEntity, HydrologyGrid, WeatherType, WorldState } from './types';

export const HYDRO_RES = 24;
export const HYDRO_HALF_EXTENT = 64;
export const HYDRO_CELL_SIZE = (HYDRO_HALF_EXTENT * 2) / HYDRO_RES;

function cellCenter(ix: number, iz: number): { x: number; z: number } {
  return {
    x: -HYDRO_HALF_EXTENT + (ix + 0.5) * HYDRO_CELL_SIZE,
    z: -HYDRO_HALF_EXTENT + (iz + 0.5) * HYDRO_CELL_SIZE,
  };
}

export function worldToHydroIndex(x: number, z: number): number {
  const ix = Math.max(0, Math.min(HYDRO_RES - 1, Math.floor((x + HYDRO_HALF_EXTENT) / HYDRO_CELL_SIZE)));
  const iz = Math.max(0, Math.min(HYDRO_RES - 1, Math.floor((z + HYDRO_HALF_EXTENT) / HYDRO_CELL_SIZE)));
  return iz * HYDRO_RES + ix;
}

export function createInitialHydrologyGrid(seed: number, flora: FloraEntity[]): HydrologyGrid {
  const n = HYDRO_RES * HYDRO_RES;
  const groundHeights = new Float32Array(n);
  const groundSlopes = new Float32Array(n);
  const canopyCover = new Float32Array(n);
  const canopyWetness = new Float32Array(n);
  const soilMoisture = new Float32Array(n);
  const soilNutrients = new Float32Array(n);
  const surfaceWater = new Float32Array(n);
  const mudFactor = new Float32Array(n);
  const waterContamination = new Float32Array(n);

  for (const f of flora) {
    const idx = worldToHydroIndex(f.position.x, f.position.z);
    const contrib = f.kind === 'oak_tree' || f.kind === 'pine_tree' ? 0.36 : f.kind === 'berry_bush' ? 0.14 : 0.05;
    canopyCover[idx] = Math.min(0.95, canopyCover[idx] + contrib * f.scale);
  }

  for (let iz = 0; iz < HYDRO_RES; iz++) {
    for (let ix = 0; ix < HYDRO_RES; ix++) {
      const idx = iz * HYDRO_RES + ix;
      const { x, z } = cellCenter(ix, iz);
      const y = sampleGroundHeight(x, z, seed);
      groundHeights[idx] = y;
      groundSlopes[idx] = sampleTerrainSlope(x, z, seed);
      const distFromWater = Math.max(0, y - BASE_WATER_LEVEL_Y);
      soilMoisture[idx] = Math.max(0.24, Math.min(0.95, 0.72 * Math.exp(-distFromWater * 0.42) + 0.25));
      soilNutrients[idx] = Math.max(0.32, Math.min(0.88, 0.45 + canopyCover[idx] * 0.3 + Math.exp(-distFromWater * 0.5) * 0.2));
      mudFactor[idx] = soilMoisture[idx] > 0.65 ? (soilMoisture[idx] - 0.65) * 1.4 : 0;
    }
  }

  return {
    resolution: HYDRO_RES,
    halfExtent: HYDRO_HALF_EXTENT,
    cellSize: HYDRO_CELL_SIZE,
    groundHeights,
    groundSlopes,
    canopyCover,
    canopyWetness,
    soilMoisture,
    soilNutrients,
    surfaceWater,
    mudFactor,
    waterContamination,
    lastRunoffTotalMm: 0,
    lastEvapTotalMm: 0,
    lastThroughfallTotalMm: 0,
  };
}

export interface LocalHydrologySample {
  canopyCover: number;
  soilMoisture: number;
  soilNutrients: number;
  surfaceWaterMm: number;
  mudFactor: number;
  waterContamination: number;
}

export function sampleHydrologyAt(grid: HydrologyGrid, x: number, z: number): LocalHydrologySample {
  const idx = worldToHydroIndex(x, z);
  return {
    canopyCover: grid.canopyCover[idx],
    soilMoisture: grid.soilMoisture[idx],
    soilNutrients: grid.soilNutrients[idx],
    surfaceWaterMm: grid.surfaceWater[idx],
    mudFactor: grid.mudFactor[idx],
    waterContamination: grid.waterContamination[idx],
  };
}

const PRECIP_TARGET_MM_HR: Record<WeatherType, number> = {
  Clear: 0,
  Overcast: 0,
  Drought: 0,
  Drizzle: 2.8,
  Rain: 9.0,
  HeavyRain: 19.5,
  Storm: 32.0,
};

const CLOUD_TARGET: Record<WeatherType, number> = {
  Clear: 0.14,
  Overcast: 0.72,
  Drought: 0.08,
  Drizzle: 0.8,
  Rain: 0.88,
  HeavyRain: 0.96,
  Storm: 1.0,
};

/**
 * Advances local weather regimes continuously and updates the 2D hydrology grid
 * using cached elevation/slope arrays for high-speed deterministic execution.
 */
export function stepWeatherAndHydrology(state: WorldState, dt: number, rng: SeededRNG): void {
  const { env, hydrology, flora } = state;

  const prevBucket = Math.floor(env.simSeconds * 2);
  env.simSeconds += dt;
  const currBucket = Math.floor(env.simSeconds * 2);
  const totalDays = env.simSeconds / DAY_DURATION_SECONDS + 0.35;
  env.day = Math.floor(totalDays) + 1;
  env.year = Math.floor((env.day - 1) / 16) + 1;
  env.timeOfDay = totalDays - Math.floor(totalDays);
  env.season = computeSeason(env.day);

  const sunAngle = (env.timeOfDay - 0.25) * Math.PI * 2;
  const rawSun = Math.max(0, Math.sin(sunAngle));
  const seasonSolarBoost = env.season === 'Summer' ? 1.05 : env.season === 'Winter' ? 0.74 : 0.92;

  if (rng.next() < dt * 0.018) {
    const roll = rng.next();
    if (env.season === 'Summer') {
      if (roll < 0.36) env.weather = 'Clear';
      else if (roll < 0.54) env.weather = 'Drought';
      else if (roll < 0.72) env.weather = 'Overcast';
      else if (roll < 0.84) env.weather = 'Drizzle';
      else if (roll < 0.93) env.weather = 'Rain';
      else env.weather = 'Storm';
    } else if (env.season === 'Spring' || env.season === 'Autumn') {
      if (roll < 0.28) env.weather = 'Clear';
      else if (roll < 0.48) env.weather = 'Overcast';
      else if (roll < 0.68) env.weather = 'Drizzle';
      else if (roll < 0.84) env.weather = 'Rain';
      else if (roll < 0.94) env.weather = 'HeavyRain';
      else env.weather = 'Storm';
    } else {
      if (roll < 0.34) env.weather = 'Clear';
      else if (roll < 0.62) env.weather = 'Overcast';
      else if (roll < 0.78) env.weather = 'Drizzle';
      else if (roll < 0.91) env.weather = 'Rain';
      else env.weather = 'Storm';
    }
  }

  const targetPrecip = PRECIP_TARGET_MM_HR[env.weather];
  env.precipitationMmHr += (targetPrecip - env.precipitationMmHr) * Math.min(1, dt * 0.22);
  env.rainIntensity = Math.min(1, env.precipitationMmHr / 28);

  const targetCloud = CLOUD_TARGET[env.weather];
  env.cloudCover += (targetCloud - env.cloudCover) * Math.min(1, dt * 0.18);
  env.solarIntensity = rawSun * seasonSolarBoost * (1 - env.cloudCover * 0.58);

  const targetHumidity =
    env.weather === 'Drought'
      ? 0.25
      : env.precipitationMmHr > 0.5
        ? Math.min(0.98, 0.72 + env.rainIntensity * 0.26)
        : 0.42 + env.cloudCover * 0.25;
  env.humidity += (targetHumidity - env.humidity) * Math.min(1, dt * 0.15);

  const targetWind =
    env.weather === 'Storm'
      ? 10.5
      : env.weather === 'HeavyRain'
        ? 6.8
        : env.weather === 'Rain'
          ? 4.6
          : env.weather === 'Drizzle'
            ? 2.9
            : env.weather === 'Drought'
              ? 2.2
              : 1.6;
  env.windSpeedMs += (targetWind - env.windSpeedMs) * Math.min(1, dt * 0.24);
  env.windAngleRad += (rng.next() - 0.5) * 0.12 * dt;

  const mistFactor = env.humidity > 0.78 && env.solarIntensity < 0.25 ? 0.35 : 0;
  env.visibilityMeters = Math.max(12, 85 - env.rainIntensity * 48 - mistFactor * 34);

  const seasonBaseTemp =
    env.season === 'Summer' ? 25.0 : env.season === 'Spring' ? 16.5 : env.season === 'Autumn' ? 11.8 : 2.5;
  const diurnalSwing = Math.sin((env.timeOfDay - 0.32) * Math.PI * 2) * 6.4;
  const droughtHeat = env.weather === 'Drought' ? 3.5 : 0;
  const targetTemp = seasonBaseTemp + droughtHeat + diurnalSwing - env.rainIntensity * 4.0 - env.windSpeedMs * 0.2;
  env.ambientTempC = Number((env.ambientTempC + (targetTemp - env.ambientTempC) * Math.min(1, dt * 0.28)).toFixed(2));
  env.waterFrozen = env.ambientTempC <= -6.8 && env.riverFlowMs < 0.72;

  // Step spatial hydrology grid cleanly at deterministic 0.5s intervals (or on single large step)
  if (currBucket === prevBucket && dt < 0.45) return;
  const hDt = Math.max(dt, 0.5);

  if (Math.floor(env.simSeconds) % 6 === 0) {
    hydrology.canopyCover.fill(0);
    for (const f of flora) {
      if (f.dead) continue;
      const idx = worldToHydroIndex(f.position.x, f.position.z);
      const contrib =
        f.kind === 'oak_tree' || f.kind === 'pine_tree'
          ? 0.36 * f.biomass
          : f.kind === 'berry_bush'
            ? 0.14 * f.biomass
            : 0.04 * f.biomass;
      hydrology.canopyCover[idx] = Math.min(0.95, hydrology.canopyCover[idx] + contrib * f.scale);
    }
  }

  const dtHours = hDt * 0.1;
  const rainMm = env.precipitationMmHr * dtHours;
  const evapPotentialMm =
    Math.max(0.02, (env.solarIntensity * 1.4 + env.windSpeedMs * 0.12) * (1 - env.humidity * 0.65)) * dtHours * 2.4;

  let totalThroughfall = 0;
  let totalEvap = 0;
  let totalRunoffToRiver = 0;

  const res = HYDRO_RES;
  for (let iz = 0; iz < res; iz++) {
    for (let ix = 0; ix < res; ix++) {
      const idx = iz * res + ix;
      const gy = hydrology.groundHeights[idx];
      const slope = hydrology.groundSlopes[idx];

      const canopyFrac = hydrology.canopyCover[idx];
      const maxCanopyHold = canopyFrac * 2.8;
      let throughfallMm = rainMm * (1 - canopyFrac * 0.72);
      hydrology.canopyWetness[idx] += rainMm * canopyFrac * 0.72;
      if (hydrology.canopyWetness[idx] > maxCanopyHold) {
        const overflow = hydrology.canopyWetness[idx] - maxCanopyHold;
        hydrology.canopyWetness[idx] = maxCanopyHold;
        throughfallMm += overflow;
      }
      const canopyEvap = Math.min(hydrology.canopyWetness[idx], evapPotentialMm * 0.9);
      hydrology.canopyWetness[idx] -= canopyEvap;
      totalThroughfall += throughfallMm;
      totalEvap += canopyEvap;

      const maxInfilRateMm = Math.max(1.5, 16.0 * (1 - slope * 0.65) * (1 - hydrology.soilMoisture[idx] * 0.55));
      const infiltratedMm = Math.min(throughfallMm + hydrology.surfaceWater[idx] * 0.25, maxInfilRateMm * dtHours + throughfallMm * 0.6);
      const soilCapMm = 45.0;
      hydrology.soilMoisture[idx] = Math.min(1, hydrology.soilMoisture[idx] + infiltratedMm / soilCapMm);

      const excessMm = Math.max(0, throughfallMm - infiltratedMm);
      hydrology.surfaceWater[idx] = Math.min(60, hydrology.surfaceWater[idx] + excessMm);

      const soilEvapMm = Math.min(hydrology.soilMoisture[idx] * soilCapMm, evapPotentialMm * (1 - canopyFrac * 0.5) * 0.55);
      const puddleEvapMm = Math.min(hydrology.surfaceWater[idx], evapPotentialMm * 0.85);
      hydrology.surfaceWater[idx] -= puddleEvapMm;
      hydrology.soilMoisture[idx] = Math.max(0.08, hydrology.soilMoisture[idx] - soilEvapMm / soilCapMm - hDt * 0.00045);
      totalEvap += soilEvapMm + puddleEvapMm;

      if (hydrology.surfaceWater[idx] > 0.35) {
        let bestNeighbor = -1;
        let lowestH = gy;
        if (ix + 1 < res && hydrology.groundHeights[idx + 1] < lowestH) {
          lowestH = hydrology.groundHeights[idx + 1];
          bestNeighbor = idx + 1;
        }
        if (ix - 1 >= 0 && hydrology.groundHeights[idx - 1] < lowestH) {
          lowestH = hydrology.groundHeights[idx - 1];
          bestNeighbor = idx - 1;
        }
        if (iz + 1 < res && hydrology.groundHeights[idx + res] < lowestH) {
          lowestH = hydrology.groundHeights[idx + res];
          bestNeighbor = idx + res;
        }
        if (iz - 1 >= 0 && hydrology.groundHeights[idx - res] < lowestH) {
          lowestH = hydrology.groundHeights[idx - res];
          bestNeighbor = idx - res;
        }
        const flowFrac = Math.min(0.45, (0.08 + slope * 0.35) * hDt * 1.5);
        const runoffMm = hydrology.surfaceWater[idx] * flowFrac;
        hydrology.surfaceWater[idx] -= runoffMm;
        if (bestNeighbor >= 0) {
          hydrology.surfaceWater[bestNeighbor] = Math.min(65, hydrology.surfaceWater[bestNeighbor] + runoffMm * 0.92);
          hydrology.soilNutrients[bestNeighbor] = Math.min(1, hydrology.soilNutrients[bestNeighbor] + runoffMm * 0.0002);
        }
        if (lowestH <= env.waterLevelY + 0.18) {
          totalRunoffToRiver += runoffMm;
        }
      }

      const wetTrigger = hydrology.soilMoisture[idx] * 0.7 + Math.min(0.5, hydrology.surfaceWater[idx] * 0.04);
      const targetMud = Math.max(0, Math.min(1, (wetTrigger - 0.45) * 1.8));
      hydrology.mudFactor[idx] += (targetMud - hydrology.mudFactor[idx]) * Math.min(1, hDt * 0.2);
      hydrology.waterContamination[idx] = Math.max(0, hydrology.waterContamination[idx] - hDt * 0.0008);
    }
  }

  hydrology.lastThroughfallTotalMm = Number((totalThroughfall / (res * res)).toFixed(3));
  hydrology.lastEvapTotalMm = Number((totalEvap / (res * res)).toFixed(3));
  hydrology.lastRunoffTotalMm = Number(totalRunoffToRiver.toFixed(2));

  const netRiverInflow = (totalRunoffToRiver * 0.0009 + rainMm * 0.0025) - (evapPotentialMm * 0.0018 + (env.weather === 'Drought' ? 0.0016 : 0.0005) * hDt);
  env.waterLevelY = Math.max(
    BASE_WATER_LEVEL_Y - 0.24,
    Math.min(BASE_WATER_LEVEL_Y + 0.26, env.waterLevelY + netRiverInflow),
  );
  env.riverFlowMs = Number(
    Math.max(0.18, Math.min(2.4, 0.48 + (env.waterLevelY - BASE_WATER_LEVEL_Y) * 3.2 + totalRunoffToRiver * 0.015)).toFixed(2),
  );
}
