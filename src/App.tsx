/**
 * Primordial Valley — Prehistoric Civilization Simulator
 * Rule-based autonomous intelligence, 160 structured scientific knowledge entries,
 * causal world rules, non-linear tech graph, The Visitor (2026), and IndexedDB persistence.
 * Zero LLMs. Zero external AI APIs. Zero cloud dependencies.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Database,
  GitBranch,
  Leaf,
  Pause,
  Play,
  Users,
  X,
} from 'lucide-react';
import { ObserverTabId, ObserverTabs, SimPerfMetrics } from './components/ObserverTabs';
import {
  deleteSlot,
  listSlots,
  loadLatestAutosave,
  loadSlot,
  saveAutosave,
  saveAutosaveSyncBackup,
  saveSlot,
  SaveSlotMeta,
  triggerJsonDownload,
} from './engine/indexedDb';
import { computeOfflineCatchup, formatDurationShort } from './engine/offlineProgress';
import { RealitySimulation } from './engine/simulation';
import { WorldState } from './engine/types';
import { CameraPreset, SelectionTarget, WorldRenderer } from './renderer/WorldRenderer';

const FIXED_DT = 0.1;
const SPEEDS = [1, 4, 16, 64] as const;

const DOCK_TABS: Array<{ id: ObserverTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Valley', icon: Compass },
  { id: 'inspector', label: 'Inspect', icon: Activity },
  { id: 'knowledge', label: 'Knowledge', icon: BookOpen },
  { id: 'tech', label: 'Tech', icon: GitBranch },
  { id: 'society', label: 'Society', icon: Users },
  { id: 'ecology', label: 'Ecology', icon: Leaf },
  { id: 'timeline', label: 'Timeline', icon: Clock },
  { id: 'archive', label: 'Archive', icon: Database },
];

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<RealitySimulation | null>(null);
  const rendererRef = useRef<WorldRenderer | null>(null);

  const pausedRef = useRef(false);
  const speedRef = useRef<number>(1);
  const followRef = useRef(false);
  const selectedRef = useRef<SelectionTarget | null>(null);
  const hydratedRef = useRef(false);
  const catchingUpRef = useRef(false);

  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [followSelected, setFollowSelected] = useState(false);
  const [selected, setSelected] = useState<SelectionTarget | null>(null);
  const [activeTab, setActiveTab] = useState<ObserverTabId | null>(null);
  const [dockVisible, setDockVisible] = useState(true);
  const [snapshotVersion, setSnapshotVersion] = useState(0);
  const [saveSlots, setSaveSlots] = useState<SaveSlotMeta[]>([]);
  const [archiveNotice, setArchiveNotice] = useState<string | null>(null);
  const [catchupNotice, setCatchupNotice] = useState<string | null>(null);
  const [perf, setPerf] = useState<SimPerfMetrics>({
    requestedSpeed: 1,
    actualSpeed: 1,
    ticksPerSec: 10,
    avgStepMs: 0.8,
    backlogSec: 0,
    droppedTimeSec: 0,
  });

  const buildMeta = useCallback((sim: RealitySimulation) => {
    const civ = sim.state.civilization;
    const nowMs = Date.now();
    return {
      savedAtIso: new Date(nowMs).toISOString(),
      savedAtMs: nowMs,
      speed: speedRef.current,
      paused: pausedRef.current,
      seed: sim.state.env.seed,
      day: sim.state.env.day,
      year: sim.state.env.year,
      humansAlive: sim.state.humans.filter((h) => h.alive).length,
      visitorAlive: Boolean(sim.state.humans.find((h) => h.id === civ?.visitorId)?.alive),
      techsUnlocked: civ ? Object.values(civ.techProgress).filter((t) => t.status === 'unlocked').length : 0,
      archivedKnowledge: civ?.archivedKnowledgeIds.length ?? 0,
    };
  }, []);

  const persistAutosave = useCallback(async (syncOnly = false) => {
    const sim = simRef.current;
    if (!sim || !hydratedRef.current) return;
    const payload = sim.exportSnapshot();
    const meta = buildMeta(sim);
    if (syncOnly) {
      saveAutosaveSyncBackup(meta, payload);
    } else {
      await saveAutosave(meta, payload);
    }
  }, [buildMeta]);

  const refreshSlots = useCallback(async () => {
    const slots = await listSlots();
    setSaveSlots(slots);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hasExplicitSeed = params.has('seed');
    const initialSeed = Math.abs(parseInt(params.get('seed') ?? '42071', 10) || 42071);

    const sim = new RealitySimulation(initialSeed);
    simRef.current = sim;
    void sim.initPhysics();
    void refreshSlots();

    const host = canvasHostRef.current;
    if (!host) return;

    const renderer = new WorldRenderer(host, (sel) => {
      selectedRef.current = sel;
      setSelected(sel);
      if (sel) {
        setActiveTab('inspector');
      }
    });
    rendererRef.current = renderer;
    renderer.syncAndRender(sim.state, 0.016);

    let frameId = 0;
    let catchupTimerId = 0;
    let noticeClearTimerId = 0;
    let disposed = false;
    let lastNow = performance.now();
    let hiddenAtMs: number | null = null;
    let accSec = 0;
    let uiAccSec = 0;
    let perfWindowSec = 0;
    let perfTicks = 0;
    let perfStepMsSum = 0;
    let droppedTimeSec = 0;

    function runCatchup(simSecToRun: number, capped: boolean, reason: string) {
      if (disposed || simSecToRun <= 0) return;
      if (catchupTimerId) {
        window.clearTimeout(catchupTimerId);
        catchupTimerId = 0;
      }
      if (noticeClearTimerId) {
        window.clearTimeout(noticeClearTimerId);
        noticeClearTimerId = 0;
      }
      const totalTicks = Math.max(1, Math.round(simSecToRun / FIXED_DT));
      let doneTicks = 0;
      let lastUiUpdateMs = performance.now();
      catchingUpRef.current = true;
      setCatchupNotice(`${reason}… 0%`);

      const runChunk = () => {
        if (disposed) return;
        const start = performance.now();
        while (doneTicks < totalTicks && performance.now() - start < 20) {
          sim.step(FIXED_DT);
          doneTicks++;
        }
        const nowMs = performance.now();
        if (doneTicks < totalTicks) {
          if (nowMs - lastUiUpdateMs >= 200) {
            lastUiUpdateMs = nowMs;
            const pct = Math.min(99, Math.round((doneTicks / totalTicks) * 100));
            setCatchupNotice(`${reason}… ${pct}%`);
            setSnapshotVersion((v) => (v + 1) % 100000);
          }
          catchupTimerId = window.setTimeout(runChunk, 0);
        } else {
          catchupTimerId = 0;
          catchingUpRef.current = false;
          lastNow = performance.now();
          accSec = 0;
          setSnapshotVersion((v) => (v + 1) % 100000);
          void persistAutosave(false);
          const durText = formatDurationShort(simSecToRun);
          setCatchupNotice(
            capped
              ? `Caught up ${durText} (max offline cap)`
              : `Caught up ${durText} while away`,
          );
          noticeClearTimerId = window.setTimeout(() => {
            if (!disposed) setCatchupNotice(null);
          }, 6000);
        }
      };

      catchupTimerId = window.setTimeout(runChunk, 0);
    }

    // Automatically restore latest autosave (unless user opened an explicit ?seed= URL)
    if (hasExplicitSeed) {
      hydratedRef.current = true;
      void persistAutosave(false);
    } else {
      void loadLatestAutosave().then((rec) => {
        if (disposed) return;
        if (rec) {
          try {
            sim.loadSnapshot(rec.payload);
            void sim.initPhysics();
            speedRef.current = rec.speed;
            pausedRef.current = rec.paused;
            setSpeed(rec.speed);
            setPaused(rec.paused);
            renderer.syncAndRender(sim.state, 0.016);
            setSnapshotVersion((v) => (v + 1) % 100000);

            const catchup = computeOfflineCatchup({
              savedAtMs: rec.savedAtMs,
              nowMs: Date.now(),
              speed: rec.speed,
              paused: rec.paused,
            });
            hydratedRef.current = true;
            if (catchup.simSecToRun > 0) {
              runCatchup(catchup.simSecToRun, catchup.capped, 'Advancing offline valley time');
            } else {
              void persistAutosave(false);
            }
          } catch {
            hydratedRef.current = true;
          }
        } else {
          hydratedRef.current = true;
          void persistAutosave(false);
        }
      });
    }

    // Periodic autosave while open
    const autosaveIntervalId = window.setInterval(() => {
      if (!disposed && hydratedRef.current && !document.hidden) {
        void persistAutosave(false);
      }
    }, 5000);

    const onVisibilityChange = () => {
      if (disposed || !hydratedRef.current) return;
      if (document.hidden) {
        hiddenAtMs = Date.now();
        void persistAutosave(false);
      } else if (hiddenAtMs !== null) {
        const awayFrom = hiddenAtMs;
        hiddenAtMs = null;
        lastNow = performance.now();
        const catchup = computeOfflineCatchup({
          savedAtMs: awayFrom,
          nowMs: Date.now(),
          speed: speedRef.current,
          paused: pausedRef.current,
        });
        if (catchup.simSecToRun > 0 && !catchingUpRef.current) {
          runCatchup(catchup.simSecToRun, catchup.capped, 'Catching up background time');
        }
      }
    };

    const onPageExit = () => {
      if (hydratedRef.current) {
        void persistAutosave(true);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageExit);
    window.addEventListener('beforeunload', onPageExit);

    function afterDraw(cb: () => void) {
      const gl = renderer.getDomElement().getContext('webgl2');
      if (!gl) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const wallDt = Math.min(0.1, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      if (!pausedRef.current && hydratedRef.current && !catchingUpRef.current) {
        accSec += wallDt * speedRef.current;
        const maxBudgetMs = renderer.isSoftwareGl ? 24 : 12;
        const stepStart = performance.now();
        let stepsThisFrame = 0;
        const maxSteps = renderer.isSoftwareGl ? 25 : 80;
        while (accSec >= FIXED_DT && stepsThisFrame < maxSteps) {
          const t0 = performance.now();
          sim.step(FIXED_DT);
          perfStepMsSum += performance.now() - t0;
          perfTicks++;
          accSec -= FIXED_DT;
          stepsThisFrame++;
          if (performance.now() - stepStart > maxBudgetMs) break;
        }
        // Only trim excessive runaway backlog (> 10 sim-sec) and honestly report it
        if (accSec > 10) {
          droppedTimeSec += accSec - 10;
          accSec = 10;
        }
      }

      renderer.syncAndRender(sim.state, wallDt);

      perfWindowSec += wallDt;
      uiAccSec += wallDt;
      if (uiAccSec >= 0.25) {
        uiAccSec = 0;
        if (perfWindowSec >= 0.25) {
          const ticksPerSec = perfTicks / perfWindowSec;
          const actualSpeed = pausedRef.current ? 0 : ticksPerSec * FIXED_DT;
          const avgStepMs = perfTicks > 0 ? perfStepMsSum / perfTicks : 0;
          setPerf({
            requestedSpeed: speedRef.current,
            actualSpeed,
            ticksPerSec,
            avgStepMs,
            backlogSec: accSec,
            droppedTimeSec,
          });
          perfWindowSec = 0;
          perfTicks = 0;
          perfStepMsSum = 0;
        }
        setSnapshotVersion((v) => (v + 1) % 100000);
      }

      if (renderer.isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (renderer.isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        pausedRef.current = !pausedRef.current;
        setPaused(pausedRef.current);
        void persistAutosave(false);
      } else if (e.key === 'h' || e.key === 'H') {
        setDockVisible((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      if (catchupTimerId) clearTimeout(catchupTimerId);
      if (noticeClearTimerId) clearTimeout(noticeClearTimerId);
      window.clearInterval(autosaveIntervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageExit);
      window.removeEventListener('beforeunload', onPageExit);
      window.removeEventListener('keydown', onKeyDown);
      if (hydratedRef.current) {
        void persistAutosave(true);
      }
      renderer.dispose();
      rendererRef.current = null;
      sim.physics.dispose();
    };
  }, [persistAutosave, refreshSlots]);

  const handleTogglePause = () => {
    pausedRef.current = !pausedRef.current;
    setPaused(pausedRef.current);
    void persistAutosave(false);
  };

  const handleSetSpeed = (next: number) => {
    speedRef.current = next;
    setSpeed(next);
    void persistAutosave(false);
  };

  const handleSelectEntity = useCallback((sel: SelectionTarget) => {
    selectedRef.current = sel;
    setSelected(sel);
    rendererRef.current?.setSelected(sel);
    if (followRef.current) {
      rendererRef.current?.setFollow(sel);
    }
    setActiveTab('inspector');
  }, []);

  const handleToggleFollow = useCallback(() => {
    const next = !followRef.current;
    followRef.current = next;
    setFollowSelected(next);
    rendererRef.current?.setFollow(next ? selectedRef.current : null);
  }, []);

  const handleCameraPreset = useCallback((preset: CameraPreset) => {
    followRef.current = false;
    setFollowSelected(false);
    rendererRef.current?.setCameraPreset(preset);
  }, []);

  const handleSaveSlot = useCallback(async (label: string) => {
    const sim = simRef.current;
    if (!sim) return;
    const payload = sim.exportSnapshot();
    const civ = sim.state.civilization;
    const ok = await saveSlot(
      {
        slotId: `pv_${Date.now()}`,
        label,
        savedAtIso: new Date().toISOString(),
        seed: sim.state.env.seed,
        day: sim.state.env.day,
        year: sim.state.env.year,
        humansAlive: sim.state.humans.filter((h) => h.alive).length,
        visitorAlive: Boolean(sim.state.humans.find((h) => h.id === civ?.visitorId)?.alive),
        techsUnlocked: civ ? Object.values(civ.techProgress).filter((t) => t.status === 'unlocked').length : 0,
        archivedKnowledge: civ?.archivedKnowledgeIds.length ?? 0,
      },
      payload,
    );
    setArchiveNotice(ok ? `Saved "${label}" to local storage.` : 'Failed to save snapshot.');
    void refreshSlots();
  }, [refreshSlots]);

  const handleLoadSlot = useCallback(async (slotId: string) => {
    const sim = simRef.current;
    if (!sim) return;
    const rec = await loadSlot(slotId);
    if (!rec) {
      setArchiveNotice('Snapshot could not be found.');
      return;
    }
    try {
      sim.loadSnapshot(rec.payload);
      void sim.initPhysics();
      selectedRef.current = null;
      setSelected(null);
      setSnapshotVersion((v) => v + 1);
      setArchiveNotice(`Restored "${rec.meta.label}".`);
      void persistAutosave(false);
    } catch {
      setArchiveNotice('Snapshot file is corrupted or incompatible.');
    }
  }, [persistAutosave]);

  const handleDeleteSlot = useCallback(async (slotId: string) => {
    await deleteSlot(slotId);
    setArchiveNotice('Snapshot removed.');
    void refreshSlots();
  }, [refreshSlots]);

  const handleExportJson = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    const json = sim.exportSnapshot();
    triggerJsonDownload(`primordial-valley-seed-${sim.state.env.seed}-y${sim.state.env.year}-d${sim.state.env.day}.json`, json);
    setArchiveNotice('Exported portable JSON snapshot.');
  }, []);

  const handleImportJson = useCallback((raw: string) => {
    const sim = simRef.current;
    if (!sim) return;
    try {
      sim.loadSnapshot(raw);
      void sim.initPhysics();
      selectedRef.current = null;
      setSelected(null);
      setSnapshotVersion((v) => v + 1);
      setArchiveNotice('Imported world snapshot successfully.');
      void persistAutosave(false);
    } catch {
      setArchiveNotice('Invalid JSON world snapshot.');
    }
  }, [persistAutosave]);

  const handleNewSeed = useCallback((seed: number) => {
    const sim = simRef.current;
    if (!sim) return;
    sim.reset(seed);
    void sim.initPhysics();
    selectedRef.current = null;
    setSelected(null);
    followRef.current = false;
    setFollowSelected(false);
    rendererRef.current?.setFollow(null);
    setSnapshotVersion((v) => v + 1);
    setArchiveNotice(`Generated valley from seed #${seed}.`);
    void persistAutosave(false);
  }, [persistAutosave]);

  const state: WorldState | null = simRef.current?.state ?? null;
  void snapshotVersion; // triggers live telemetry sync

  const aliveHumans = state ? state.humans.filter((h) => h.alive).length : 0;
  const hrs = state ? Math.floor(state.env.timeOfDay * 24) : 7;
  const mins = state ? Math.floor((state.env.timeOfDay * 24 - hrs) * 60) : 0;
  const techsUnlocked = state?.civilization
    ? Object.values(state.civilization.techProgress).filter((t) => t.status === 'unlocked').length
    : 0;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0e1419] text-[#ece7dc] select-none font-sans">
      {/* Isolated WebGL mount container */}
      <div
        ref={canvasHostRef}
        data-testid="valley-canvas"
        aria-label="3D view of Primordial Valley"
        className="absolute inset-0 h-full w-full"
      />

      {/* Minimal Top Bar */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-gradient-to-b from-[#0b1015]/90 via-[#0b1015]/55 to-transparent">
        <div className="pointer-events-auto flex flex-col sm:flex-row sm:items-center sm:gap-4 min-w-0">
          <h1 className="text-base sm:text-xl font-semibold tracking-tight text-[#ece7dc] whitespace-nowrap leading-tight">
            Primordial Valley
          </h1>
          {state && (
            <div className="flex items-center gap-2 sm:gap-3 text-[11px] sm:text-xs text-[#b5b0a2] tabular-nums whitespace-nowrap">
              <span className="text-[#ece7dc]">
                Y{state.env.year} D{state.env.day} · {String(hrs).padStart(2, '0')}:{String(mins).padStart(2, '0')}
              </span>
              <span aria-hidden="true">·</span>
              <span>{state.env.season}</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden sm:inline">{state.env.weather}</span>
              <span aria-hidden="true">·</span>
              <span>{aliveHumans} alive</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden sm:inline">{techsUnlocked} techs</span>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleTogglePause}
            aria-pressed={paused}
            aria-label={paused ? 'Resume simulation' : 'Pause simulation'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs border transition-colors whitespace-nowrap ${
              paused
                ? 'bg-[#d9a441] text-[#171206] border-[#d9a441] font-medium'
                : 'bg-[#10171d]/90 text-[#ece7dc] border-white/15 hover:border-white/30'
            }`}
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{paused ? 'Resume' : 'Pause'}</span>
          </button>

          <div className="flex items-center bg-[#10171d]/90 border border-white/15 rounded p-0.5">
            {SPEEDS.map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => handleSetSpeed(sp)}
                aria-label={`Set speed ${sp}x`}
                className={`px-2 py-1 text-xs rounded tabular-nums whitespace-nowrap transition-colors ${
                  speed === sp
                    ? 'bg-[#d9a441] text-[#171206] font-medium'
                    : 'text-[#b5b0a2] hover:text-[#ece7dc]'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>

          <span className="hidden md:inline-block text-[11px] tabular-nums text-[#9d988b] ml-1.5 whitespace-nowrap">
            Actual {perf.actualSpeed.toFixed(1)}x
          </span>
        </div>
      </header>

      {/* Transient Offline Catch-Up Notice */}
      {catchupNotice && (
        <div
          role="status"
          className="fixed left-4 top-16 z-30 flex items-center gap-2 rounded border border-[#d9a441]/40 bg-[#0e1419]/92 px-3 py-1.5 text-xs text-[#e5be6a]"
        >
          <span>{catchupNotice}</span>
          <button
            type="button"
            aria-label="Dismiss offline progress notice"
            onClick={() => setCatchupNotice(null)}
            className="text-[#9d988b] hover:text-[#ece7dc]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Expandable Observer Side Drawer (desktop right / mobile bottom sheet) */}
      {activeTab && state && (
        <aside
          aria-label="Observer panel"
          className="fixed z-30 right-3 top-16 bottom-24 w-[370px] max-w-[calc(100vw-24px)] max-sm:left-3 max-sm:top-auto max-sm:bottom-24 max-sm:w-auto max-sm:h-[44vh] bg-[#0e1419]/94 border border-white/15 rounded-lg flex flex-col overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10">
            <span className="text-xs font-semibold tracking-wide text-[#d9a441] uppercase">
              {DOCK_TABS.find((t) => t.id === activeTab)?.label}
            </span>
            <div className="flex items-center gap-2">
              {state.civilization && (
                <button
                  type="button"
                  onClick={() => handleSelectEntity({ type: 'human', id: state.civilization!.visitorId })}
                  className="text-[11px] text-[#d9a441] hover:underline whitespace-nowrap"
                >
                  Find Visitor
                </button>
              )}
              <button
                type="button"
                aria-label="Close observer panel"
                onClick={() => setActiveTab(null)}
                className="p-1 rounded text-[#9d988b] hover:text-[#ece7dc] hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3">
            <ObserverTabs
              tab={activeTab}
              state={state}
              selected={selected}
              perf={perf}
              followSelected={followSelected}
              saveSlots={saveSlots}
              archiveNotice={archiveNotice}
              onSelectEntity={handleSelectEntity}
              onToggleFollow={handleToggleFollow}
              onCameraPreset={handleCameraPreset}
              onSaveSlot={handleSaveSlot}
              onLoadSlot={handleLoadSlot}
              onDeleteSlot={handleDeleteSlot}
              onExportJson={handleExportJson}
              onImportJson={handleImportJson}
              onNewSeed={handleNewSeed}
            />
          </div>
        </aside>
      )}

      {/* Collapsible Unified Bottom Dock */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center max-w-[96vw]">
        <button
          type="button"
          onClick={() => setDockVisible((v) => !v)}
          aria-expanded={dockVisible}
          aria-label={dockVisible ? 'Hide controls dock' : 'Show controls dock'}
          className="mb-1 inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-[#0e1419]/88 border border-white/10 text-[11px] text-[#b5b0a2] hover:text-[#ece7dc]"
        >
          {dockVisible ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          <span>{dockVisible ? 'Hide Dock' : 'Show Dock'}</span>
        </button>

        {dockVisible && (
          <nav
            aria-label="Observer tools"
            className="flex items-center gap-1 bg-[#0e1419]/92 border border-white/15 rounded-lg p-1 overflow-x-auto max-w-[96vw]"
          >
            {DOCK_TABS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(active ? null : id)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#d9a441] text-[#171206] font-medium'
                      : 'text-[#c9c4b8] hover:bg-white/[0.08] hover:text-[#ece7dc]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );
}
