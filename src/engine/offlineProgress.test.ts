import assert from 'node:assert/strict';
import test from 'node:test';
import { computeOfflineCatchup, DEFAULT_MAX_CATCHUP_SIM_SEC, formatDurationShort } from './offlineProgress';

test('computeOfflineCatchup returns zero when paused or elapsed is negligible', () => {
  const now = 1_700_000_000_000;
  const paused = computeOfflineCatchup({
    savedAtMs: now - 120_000,
    nowMs: now,
    speed: 4,
    paused: true,
  });
  assert.equal(paused.simSecToRun, 0);
  assert.equal(paused.capped, false);

  const brief = computeOfflineCatchup({
    savedAtMs: now - 400,
    nowMs: now,
    speed: 1,
    paused: false,
  });
  assert.equal(brief.simSecToRun, 0);

  const backInTime = computeOfflineCatchup({
    savedAtMs: now + 50_000,
    nowMs: now,
    speed: 4,
    paused: false,
  });
  assert.equal(backInTime.elapsedRealSec, 0);
  assert.equal(backInTime.simSecToRun, 0);
});

test('computeOfflineCatchup scales elapsed real time by speed and enforces cap', () => {
  const now = 1_700_000_000_000;
  const normal = computeOfflineCatchup({
    savedAtMs: now - 45_000,
    nowMs: now,
    speed: 2,
    paused: false,
  });
  assert.equal(Math.round(normal.elapsedRealSec), 45);
  assert.equal(Math.round(normal.simSecToRun), 90);
  assert.equal(normal.capped, false);

  const longAway = computeOfflineCatchup({
    savedAtMs: now - 24 * 3600 * 1000,
    nowMs: now,
    speed: 16,
    paused: false,
  });
  assert.equal(longAway.simSecToRun, DEFAULT_MAX_CATCHUP_SIM_SEC);
  assert.equal(longAway.capped, true);
});

test('formatDurationShort formats seconds, minutes, and hours cleanly', () => {
  assert.equal(formatDurationShort(0), '0s');
  assert.equal(formatDurationShort(42.4), '42s');
  assert.equal(formatDurationShort(185), '3m 5s');
  assert.equal(formatDurationShort(120), '2m');
  assert.equal(formatDurationShort(3900), '1h 5m');
});
