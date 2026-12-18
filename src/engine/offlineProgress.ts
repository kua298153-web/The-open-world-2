// Pure offline/background catch-up calculations and formatting for Primordial Valley.
// Browsers stop JS execution when a tab or app is fully closed, so we record the wall-clock
// departure timestamp and deterministically advance elapsed time on reopen or tab return.

export const AUTOSAVE_SLOT_ID = '__autosave__';
export const DEFAULT_MAX_CATCHUP_SIM_SEC = 3600; // 60 minutes of sim-time (15 full 240s valley days per return)
export const MIN_CATCHUP_SIM_SEC = 1.5;

export interface OfflineCatchupResult {
  elapsedRealSec: number;
  simSecToRun: number;
  capped: boolean;
}

export function computeOfflineCatchup(params: {
  savedAtMs: number;
  nowMs: number;
  speed: number;
  paused: boolean;
  maxSimSec?: number;
}): OfflineCatchupResult {
  const { savedAtMs, nowMs, speed, paused } = params;
  const maxSimSec = Math.max(0, params.maxSimSec ?? DEFAULT_MAX_CATCHUP_SIM_SEC);

  if (paused || !Number.isFinite(savedAtMs) || !Number.isFinite(nowMs) || speed <= 0) {
    return { elapsedRealSec: 0, simSecToRun: 0, capped: false };
  }

  const elapsedRealSec = Math.max(0, (nowMs - savedAtMs) / 1000);
  if (elapsedRealSec < 1) {
    return { elapsedRealSec, simSecToRun: 0, capped: false };
  }

  const rawSimSec = elapsedRealSec * Math.min(64, Math.max(0.1, speed));
  const capped = rawSimSec > maxSimSec;
  const simSecToRun = capped ? maxSimSec : rawSimSec;

  return {
    elapsedRealSec,
    simSecToRun: simSecToRun >= MIN_CATCHUP_SIM_SEC ? simSecToRun : 0,
    capped,
  };
}

export function formatDurationShort(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const remS = s % 60;
  if (m < 60) return remS > 0 ? `${m}m ${remS}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return remM > 0 ? `${h}h ${remM}m` : `${h}h`;
}
