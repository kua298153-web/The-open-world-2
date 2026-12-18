import { HydrologyGrid, WorldState } from './types';

export const SAVE_SCHEMA_VERSION = 2;
export const LOCAL_STORAGE_SAVE_KEY = 'reality_engine_world_snapshot_v2';

export interface SerializedHydrologyGrid {
  resolution: number;
  halfExtent: number;
  cellSize: number;
  groundHeights: number[];
  groundSlopes: number[];
  canopyCover: number[];
  canopyWetness: number[];
  soilMoisture: number[];
  soilNutrients: number[];
  surfaceWater: number[];
  mudFactor: number[];
  waterContamination: number[];
  lastRunoffTotalMm: number;
  lastEvapTotalMm: number;
  lastThroughfallTotalMm: number;
}

export interface WorldSaveSnapshot {
  schemaVersion: number;
  savedAtIso: string;
  rngState: number;
  eventCounter: number;
  nextHumanSerial: number;
  nextAnimalSerial: number;
  telemetryTimer?: number;
  reproCheckTimer?: number;
  state: Omit<WorldState, 'hydrology'> & { hydrology: SerializedHydrologyGrid };
}

function serializeHydrology(h: HydrologyGrid): SerializedHydrologyGrid {
  return {
    resolution: h.resolution,
    halfExtent: h.halfExtent,
    cellSize: h.cellSize,
    groundHeights: Array.from(h.groundHeights),
    groundSlopes: Array.from(h.groundSlopes),
    canopyCover: Array.from(h.canopyCover),
    canopyWetness: Array.from(h.canopyWetness),
    soilMoisture: Array.from(h.soilMoisture),
    soilNutrients: Array.from(h.soilNutrients),
    surfaceWater: Array.from(h.surfaceWater),
    mudFactor: Array.from(h.mudFactor),
    waterContamination: Array.from(h.waterContamination),
    lastRunoffTotalMm: h.lastRunoffTotalMm,
    lastEvapTotalMm: h.lastEvapTotalMm,
    lastThroughfallTotalMm: h.lastThroughfallTotalMm,
  };
}

function deserializeHydrology(s: SerializedHydrologyGrid): HydrologyGrid {
  return {
    resolution: s.resolution,
    halfExtent: s.halfExtent,
    cellSize: s.cellSize,
    groundHeights: new Float32Array(s.groundHeights ?? []),
    groundSlopes: new Float32Array(s.groundSlopes ?? []),
    canopyCover: new Float32Array(s.canopyCover),
    canopyWetness: new Float32Array(s.canopyWetness),
    soilMoisture: new Float32Array(s.soilMoisture),
    soilNutrients: new Float32Array(s.soilNutrients),
    surfaceWater: new Float32Array(s.surfaceWater),
    mudFactor: new Float32Array(s.mudFactor),
    waterContamination: new Float32Array(s.waterContamination),
    lastRunoffTotalMm: s.lastRunoffTotalMm,
    lastEvapTotalMm: s.lastEvapTotalMm,
    lastThroughfallTotalMm: s.lastThroughfallTotalMm,
  };
}

export function createWorldSnapshot(
  state: WorldState,
  rngState: number,
  eventCounter: number,
  nextHumanSerial: number,
  nextAnimalSerial: number,
  telemetryTimer = 0,
  reproCheckTimer = 0,
): WorldSaveSnapshot {
  const clonedState = structuredClone({
    ...state,
    hydrology: serializeHydrology(state.hydrology),
  });
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAtIso: new Date().toISOString(),
    rngState,
    eventCounter,
    nextHumanSerial,
    nextAnimalSerial,
    telemetryTimer,
    reproCheckTimer,
    state: clonedState,
  };
}

export function serializeWorldSnapshot(
  state: WorldState,
  rngState: number,
  eventCounter: number,
  nextHumanSerial: number,
  nextAnimalSerial: number,
  telemetryTimer = 0,
  reproCheckTimer = 0,
): string {
  return JSON.stringify(
    createWorldSnapshot(
      state,
      rngState,
      eventCounter,
      nextHumanSerial,
      nextAnimalSerial,
      telemetryTimer,
      reproCheckTimer,
    ),
  );
}

export function parseWorldSnapshot(json: string): {
  state: WorldState;
  rngState: number;
  eventCounter: number;
  nextHumanSerial: number;
  nextAnimalSerial: number;
  telemetryTimer: number;
  reproCheckTimer: number;
} {
  const parsed = JSON.parse(json) as WorldSaveSnapshot;
  if (!parsed || parsed.schemaVersion !== SAVE_SCHEMA_VERSION || !parsed.state || !parsed.state.env) {
    throw new Error(`Unsupported or corrupted Reality Engine snapshot (schema v${parsed?.schemaVersion ?? 'unknown'}).`);
  }
  const restoredState: WorldState = {
    ...parsed.state,
    hydrology: deserializeHydrology(parsed.state.hydrology),
  };
  return {
    state: restoredState,
    rngState: parsed.rngState >>> 0,
    eventCounter: parsed.eventCounter ?? 0,
    nextHumanSerial: parsed.nextHumanSerial ?? restoredState.humans.length + 1,
    nextAnimalSerial: parsed.nextAnimalSerial ?? restoredState.animals.length + 1,
    telemetryTimer: parsed.telemetryTimer ?? 0,
    reproCheckTimer: parsed.reproCheckTimer ?? 0,
  };
}

export function saveWorldToLocalStorage(json: string): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(LOCAL_STORAGE_SAVE_KEY, json);
    return true;
  } catch {
    return false;
  }
}

export function loadWorldFromLocalStorage(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(LOCAL_STORAGE_SAVE_KEY);
  } catch {
    return null;
  }
}

export function clearWorldLocalStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(LOCAL_STORAGE_SAVE_KEY);
  } catch {
    // ignore
  }
}
