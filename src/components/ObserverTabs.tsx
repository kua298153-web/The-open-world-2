import React, { useMemo, useState } from 'react';
import { ACTION_FRAMEWORK } from '../engine/actions';
import { CAUSAL_WORLD_RULES } from '../engine/causalRules';
import { getCivilizationSummary, MODERN_TECH_GUIDE } from '../engine/civilization';
import { SaveSlotMeta } from '../engine/indexedDb';
import { KNOWLEDGE_DOMAINS, KNOWLEDGE_ENTRIES, KnowledgeDomainId } from '../engine/knowledgeDb';
import { sampleHydrologyAt } from '../engine/hydrology';
import { TECH_NODES } from '../engine/techGraph';
import { WorldState } from '../engine/types';
import { CameraPreset, SelectionTarget } from '../renderer/WorldRenderer';

export type ObserverTabId =
  | 'overview'
  | 'inspector'
  | 'knowledge'
  | 'tech'
  | 'society'
  | 'ecology'
  | 'timeline'
  | 'archive';

export interface SimPerfMetrics {
  requestedSpeed: number;
  actualSpeed: number;
  ticksPerSec: number;
  avgStepMs: number;
  backlogSec: number;
  droppedTimeSec: number;
}

interface ObserverTabsProps {
  tab: ObserverTabId;
  state: WorldState;
  selected: SelectionTarget | null;
  perf: SimPerfMetrics;
  followSelected: boolean;
  saveSlots: SaveSlotMeta[];
  archiveNotice: string | null;
  onSelectEntity: (sel: SelectionTarget) => void;
  onToggleFollow: () => void;
  onCameraPreset: (preset: CameraPreset) => void;
  onSaveSlot: (label: string) => void;
  onLoadSlot: (slotId: string) => void;
  onDeleteSlot: (slotId: string) => void;
  onExportJson: () => void;
  onImportJson: (raw: string) => void;
  onNewSeed: (seed: number) => void;
}

function Meter({ label, value, tone = 'moss' }: { label: string; value: number; tone?: 'moss' | 'ochre' | 'pond' | 'rust' }) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  const color =
    tone === 'ochre' ? 'bg-[#d9a441]' :
    tone === 'pond' ? 'bg-[#5698b5]' :
    tone === 'rust' ? 'bg-[#c2644a]' : 'bg-[#7d9b5a]';
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-[#b5b0a2]">
        <span>{label}</span>
        <span className="tabular-nums text-[#ece7dc]">{pct}%</span>
      </div>
      <div className="h-1.5 w-full rounded bg-white/10 overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function SectionHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="border-b border-white/10 pb-2 mb-3">
      <h3 className="text-sm font-semibold tracking-wide text-[#ece7dc]">{title}</h3>
      {subtitle && <p className="text-xs text-[#9d988b] mt-0.5">{subtitle}</p>}
    </div>
  );
}

function formatSimTime(sec: number): string {
  const day = Math.floor(sec / 240) + 1;
  const year = Math.floor((day - 1) / 16) + 1;
  const dayOfYear = ((day - 1) % 16) + 1;
  return `Y${year} D${dayOfYear}`;
}

export const ObserverTabs: React.FC<ObserverTabsProps> = ({
  tab,
  state,
  selected,
  perf,
  followSelected,
  saveSlots,
  archiveNotice,
  onSelectEntity,
  onToggleFollow,
  onCameraPreset,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onExportJson,
  onImportJson,
  onNewSeed,
}) => {
  const [domainFilter, setDomainFilter] = useState<'all' | KnowledgeDomainId>('all');
  const [knowledgeQuery, setKnowledgeQuery] = useState('');
  const [knowledgeSubTab, setKnowledgeSubTab] = useState<'entries' | 'rules' | 'actions'>('entries');
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [timelineFilter, setTimelineFilter] = useState<string>('all');
  const [societySubTab, setSocietySubTab] = useState<'dialogue' | 'language' | 'teaching' | 'genealogy' | 'customs'>('dialogue');
  const [saveLabel, setSaveLabel] = useState('');
  const [seedInput, setSeedInput] = useState(String(state.env.seed));

  const civ = state.civilization;
  const summary = useMemo(() => getCivilizationSummary(state), [state]);

  const aliveHumans = useMemo(() => state.humans.filter((h) => h.alive), [state.humans]);
  const deerCount = useMemo(() => state.animals.filter((a) => a.alive && a.species === 'deer').length, [state.animals]);
  const rabbitCount = useMemo(() => state.animals.filter((a) => a.alive && a.species === 'rabbit').length, [state.animals]);
  const wolfCount = useMemo(() => state.animals.filter((a) => a.alive && a.species === 'wolf').length, [state.animals]);
  const birdCount = useMemo(() => state.animals.filter((a) => a.alive && a.species === 'bird').length, [state.animals]);

  const filteredKnowledge = useMemo(() => {
    const q = knowledgeQuery.trim().toLowerCase();
    return KNOWLEDGE_ENTRIES.filter((e) => {
      if (domainFilter !== 'all' && e.domainId !== domainFilter) return false;
      if (!q) return true;
      return (
        e.id.toLowerCase().includes(q) ||
        e.title.toLowerCase().includes(q) ||
        e.statement.toLowerCase().includes(q) ||
        e.domain.toLowerCase().includes(q)
      );
    });
  }, [domainFilter, knowledgeQuery]);

  if (tab === 'overview') {
    const hydro = sampleHydrologyAt(state.hydrology, 0, 0);
    return (
      <div className="space-y-5">
        <div>
          <SectionHeading title="Valley Snapshot" subtitle={`Seed ${state.env.seed} · Rule-based autonomous simulation`} />
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            <div className="flex justify-between border-b border-white/5 pb-1"><span className="text-[#9d988b]">People alive</span><span className="tabular-nums text-[#ece7dc]">{aliveHumans.length}</span></div>
            <div className="flex justify-between border-b border-white/5 pb-1"><span className="text-[#9d988b]">The Visitor</span><span className={summary?.visitorAlive ? 'text-[#d9a441]' : 'text-[#c2644a]'}>{summary?.visitorAlive ? 'Alive' : 'Deceased'}</span></div>
            <div className="flex justify-between border-b border-white/5 pb-1"><span className="text-[#9d988b]">Deer / Rabbits</span><span className="tabular-nums text-[#ece7dc]">{deerCount} / {rabbitCount}</span></div>
            <div className="flex justify-between border-b border-white/5 pb-1"><span className="text-[#9d988b]">Wolves / Birds</span><span className="tabular-nums text-[#ece7dc]">{wolfCount} / {birdCount}</span></div>
            <div className="flex justify-between border-b border-white/5 pb-1"><span className="text-[#9d988b]">Techs unlocked</span><span className="tabular-nums text-[#ece7dc]">{summary?.techsUnlocked ?? 0} / {summary?.techsTotal ?? TECH_NODES.length}</span></div>
            <div className="flex justify-between border-b border-white/5 pb-1"><span className="text-[#9d988b]">Archive entries</span><span className="tabular-nums text-[#ece7dc]">{summary?.archivedCount ?? 0}</span></div>
            <div className="flex justify-between border-b border-white/5 pb-1"><span className="text-[#9d988b]">Shared language</span><span className="tabular-nums text-[#ece7dc]">{summary?.avgLanguagePct ?? 0}%</span></div>
            <div className="flex justify-between border-b border-white/5 pb-1"><span className="text-[#9d988b]">Structures built</span><span className="tabular-nums text-[#ece7dc]">{summary?.structuresBuilt ?? 0}</span></div>
            <div className="flex justify-between border-b border-white/5 pb-1"><span className="text-[#9d988b]">Native verified facts</span><span className="tabular-nums text-[#ece7dc]">{summary?.nativeVerifiedKnowledge ?? 0} / 160</span></div>
            <div className="flex justify-between border-b border-white/5 pb-1"><span className="text-[#9d988b]">Teaching events</span><span className="tabular-nums text-[#ece7dc]">{summary?.teachingEventsCount ?? 0}</span></div>
          </div>
        </div>

        <div>
          <SectionHeading title="People in the Valley" subtitle="Select any individual to inspect biology, mind, and knowledge" />
          <div className="space-y-1">
            {aliveHumans.map((h) => {
              const prof = civ?.profiles[h.id];
              const isSel = selected?.type === 'human' && selected.id === h.id;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onSelectEntity({ type: 'human', id: h.id })}
                  className={`w-full text-left px-2.5 py-2 rounded border transition-colors flex items-center justify-between text-xs ${
                    isSel
                      ? 'bg-[#d9a441]/15 border-[#d9a441]/50 text-[#ece7dc]'
                      : 'bg-white/[0.03] border-white/5 text-[#d4cfc3] hover:bg-white/[0.07]'
                  }`}
                >
                  <span className="truncate font-medium">
                    {prof?.displayName ?? h.observerTag}
                    {h.isVisitor ? ' (2026)' : ''}
                  </span>
                  <span className="text-[#9d988b] shrink-0 ml-2 tabular-nums">
                    {prof?.role ?? h.lifeStage} · {h.bioAgeYears.toFixed(0)}y
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <SectionHeading title="Camera Views" />
          <div className="grid grid-cols-2 gap-2">
            {(['overview', 'clearing', 'river', 'ridge'] as CameraPreset[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onCameraPreset(p)}
                className="px-3 py-2 text-xs rounded border border-white/10 bg-white/[0.04] hover:bg-white/[0.1] text-[#ece7dc] capitalize"
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div>
          <SectionHeading title="Simulation Performance" subtitle="Measured honestly vs requested speed multiplier" />
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            <div className="flex justify-between"><span className="text-[#9d988b]">Requested / Actual</span><span className="tabular-nums text-[#ece7dc]">{perf.requestedSpeed}x / {perf.actualSpeed.toFixed(1)}x</span></div>
            <div className="flex justify-between"><span className="text-[#9d988b]">Step time</span><span className="tabular-nums text-[#ece7dc]">{perf.avgStepMs.toFixed(2)} ms</span></div>
            <div className="flex justify-between"><span className="text-[#9d988b]">Ticks / sec</span><span className="tabular-nums text-[#ece7dc]">{perf.ticksPerSec.toFixed(0)}</span></div>
            <div className="flex justify-between"><span className="text-[#9d988b]">Soil moisture</span><span className="tabular-nums text-[#ece7dc]">{Math.round(hydro.soilMoisture * 100)}%</span></div>
            <div className="flex justify-between"><span className="text-[#9d988b]">Time backlog</span><span className="tabular-nums text-[#ece7dc]">{perf.backlogSec.toFixed(2)} s</span></div>
            <div className="flex justify-between"><span className="text-[#9d988b]">Dropped time</span><span className="tabular-nums text-[#ece7dc]">{perf.droppedTimeSec.toFixed(2)} s</span></div>
          </div>
        </div>
      </div>
    );
  }

  if (tab === 'inspector') {
    const human = selected?.type === 'human' ? state.humans.find((h) => h.id === selected.id) : null;
    const animal = selected?.type === 'animal' ? state.animals.find((a) => a.id === selected.id) : null;
    if (!human && !animal) {
      return (
        <div className="space-y-4">
          <SectionHeading title="Entity Inspector" subtitle="Click any human or animal in the 3D valley, or choose below." />
          {civ && (
            <div className="grid grid-cols-1 gap-2">
              {state.humans.some((hm) => hm.id === 'human_architect_atlas' && hm.alive) && (
                <button
                  type="button"
                  onClick={() => onSelectEntity({ type: 'human', id: 'human_architect_atlas' })}
                  className="w-full py-2.5 px-3 rounded border border-amber-300/60 bg-amber-400/18 text-amber-100 text-xs font-medium hover:bg-amber-400/28"
                >
                  Locate & Inspect Atlas (Architect · 5 Tools)
                </button>
              )}
              <button
                type="button"
                onClick={() => onSelectEntity({ type: 'human', id: civ.visitorId })}
                className="w-full py-2.5 px-3 rounded border border-[#d9a441]/50 bg-[#d9a441]/15 text-[#f0dca8] text-xs font-medium hover:bg-[#d9a441]/25"
              >
                Locate & Inspect The Visitor (2026 · Male)
              </button>
              {state.humans.some((hm) => hm.id === 'human_visitor_female_2026' && hm.alive) && (
                <button
                  type="button"
                  onClick={() => onSelectEntity({ type: 'human', id: 'human_visitor_female_2026' })}
                  className="w-full py-2.5 px-3 rounded border border-[#4fd1c5]/50 bg-[#4fd1c5]/12 text-[#b8f0ea] text-xs font-medium hover:bg-[#4fd1c5]/22"
                >
                  Locate & Inspect Maya (2026 · Female · 5 Tools)
                </button>
              )}
            </div>
          )}
          <div className="space-y-1">
            {aliveHumans.slice(0, 40).map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => onSelectEntity({ type: 'human', id: h.id })}
                className="w-full text-left px-2.5 py-2 rounded border border-white/5 bg-white/[0.03] hover:bg-white/[0.08] text-xs flex justify-between"
              >
                <span>
                  {civ?.profiles[h.id]?.displayName ?? h.observerTag}
                  {h.id === 'human_architect_atlas' ? ' (Architect)' : h.isVisitor ? ' (2026)' : ''}
                </span>
                <span className="text-[#9d988b]">{h.currentAction.replace(/_/g, ' ')}</span>
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (animal) {
      return (
        <div className="space-y-4">
          <SectionHeading
            title={`${animal.species.charAt(0).toUpperCase() + animal.species.slice(1)} (${animal.id})`}
            subtitle={`${animal.sex} · ${animal.lifeStage} · ${animal.diet} · ${animal.alive ? 'Alive' : 'Deceased'}`}
          />
          <button
            type="button"
            onClick={onToggleFollow}
            className={`px-3 py-1.5 text-xs rounded border ${followSelected ? 'bg-[#d9a441] text-[#171206] border-[#d9a441]' : 'border-white/15 text-[#ece7dc]'}`}
          >
            {followSelected ? 'Following in 3D' : 'Follow camera'}
          </button>
          <div className="space-y-2.5">
            <Meter label="Health" value={animal.health} tone="moss" />
            <Meter label="Hunger" value={animal.hunger} tone="ochre" />
            <Meter label="Thirst" value={animal.thirst} tone="pond" />
            <Meter label="Fear" value={animal.fear} tone="rust" />
            <Meter label="Energy" value={animal.energy} tone="moss" />
          </div>
          <p className="text-xs text-[#9d988b]">Current behavior: <span className="text-[#ece7dc]">{animal.behavior.replace(/_/g, ' ')}</span></p>
        </div>
      );
    }

    const h = human!;
    const prof = civ?.profiles[h.id];
    const epistemicList = prof ? Object.values(prof.epistemic) : [];
    const verifiedCount = epistemicList.filter((r) => r.kind === 'verified_fact').length;
    const obsCount = epistemicList.filter((r) => r.kind === 'uncertain_observation').length;
    const beliefCount = epistemicList.filter((r) => r.kind === 'belief').length;
    const topKnowledge = epistemicList
      .sort((a, b) => b.understanding - a.understanding)
      .slice(0, 12);

    return (
      <div className="space-y-5">
        <div>
          <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-2 mb-3">
            <div>
              <h3 className="text-base font-semibold text-[#ece7dc]">{prof?.displayName ?? h.observerTag}</h3>
              <p className="text-xs text-[#9d988b]">
                {h.id === 'human_architect_atlas'
                  ? 'Free Resident · Living a mortal life'
                  : h.isVisitor
                    ? 'Time Traveller · 2026 Modern Origin'
                    : `Valley Native · Gen ${h.generation}`}{' '}
                · {h.sex} · {h.bioAgeYears.toFixed(1)}y ({h.lifeStage.replace('_', ' ')})
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleFollow}
              className={`px-2.5 py-1 text-xs rounded border shrink-0 ${followSelected ? 'bg-[#d9a441] text-[#171206] border-[#d9a441]' : 'border-white/15 text-[#ece7dc]'}`}
            >
              {followSelected ? 'Following' : 'Follow'}
            </button>
          </div>
          <p className="text-xs text-[#b5b0a2]">
            Role: <span className="text-[#ece7dc] capitalize">{prof?.role ?? 'generalist'}</span> · Action: <span className="text-[#ece7dc]">{h.currentAction.replace(/_/g, ' ')}</span> · Temp: <span className="tabular-nums text-[#ece7dc]">{h.bodyTempC.toFixed(1)}°C</span>
          </p>
          {h.id === 'human_architect_atlas' ? (
            <p className="text-xs mt-1.5 text-amber-200/90 leading-relaxed">
              Living freely right alongside everyone—walking the river, tending the fire, making real friends, learning through experience, and growing old with the band.
            </p>
          ) : (
            h.isVisitor && (
              <p className={`text-xs mt-1.5 ${h.sex === 'female' ? 'text-[#6fe0d5]' : 'text-[#d9a441]'}`}>
                {h.modernTools && h.modernTools.length > 0
                  ? `Arrived from 2026 carrying ${h.modernTools.length} modern field tools. Mortal and bridges the language barrier through gestures and demonstration.`
                  : 'Carries modern 2026 scientific memory, zero modern equipment or electricity. Mortal and must bridge the language barrier through gestures and demonstration.'}
              </p>
            )
          )}
        </div>

        {h.id === 'human_architect_atlas' && (
          <div className="space-y-2.5">
            <SectionHeading
              title="Life Journal"
              subtitle={`${h.offspringIds.length} children · ${Object.values(h.socialBonds).filter((b) => b >= 0.15).length} close friends`}
            />
            <div className="space-y-2">
              {h.memories.slice(0, 5).map((m) => (
                <div key={m.id} className="border-l-2 border-amber-300/60 pl-2.5 py-0.5 text-xs">
                  <p className="text-[#ece7dc] leading-snug">{m.summary}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {h.modernTools && h.modernTools.length > 0 && (
          <div className="space-y-2.5">
            <SectionHeading
              title={`2026 Modern Field Tools (${h.modernTools.length})`}
              subtitle="Practical gear carried from the modern era"
            />
            <div className="space-y-2.5">
              {h.modernTools.map((tool) => (
                <div key={tool.id} className="border-b border-white/10 pb-2 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#ece7dc]">{tool.name}</span>
                    <span className="text-[11px] uppercase tracking-wide text-[#6fe0d5] shrink-0">
                      {tool.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#b5b0a2] leading-snug">{tool.effect}</p>
                  <Meter label="Condition" value={tool.condition} tone={tool.condition > 0.35 ? 'pond' : 'rust'} />
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-2">
          <SectionHeading title="Biological Drives" />
          <Meter label="Health" value={h.drives.health} tone="moss" />
          <Meter label="Hunger" value={h.drives.hunger} tone="ochre" />
          <Meter label="Thirst" value={h.drives.thirst} tone="pond" />
          <Meter label="Warmth" value={h.drives.warmth} tone="ochre" />
          <Meter label="Fatigue" value={h.drives.fatigue} tone="rust" />
          <Meter label="Curiosity" value={h.drives.curiosity} tone="pond" />
          <Meter label="Fear" value={h.drives.fear} tone="rust" />
          <Meter label="Trust" value={prof?.trustScore ?? h.drives.trust} tone="moss" />
        </div>

        {prof && (
          <>
            <div>
              <SectionHeading title="Personality & Goals" />
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs mb-3">
                <span className="text-[#9d988b]">Openness <span className="text-[#ece7dc] tabular-nums">{Math.round(prof.personality.openness * 100)}%</span></span>
                <span className="text-[#9d988b]">Conscientious <span className="text-[#ece7dc] tabular-nums">{Math.round(prof.personality.conscientiousness * 100)}%</span></span>
                <span className="text-[#9d988b]">Extraversion <span className="text-[#ece7dc] tabular-nums">{Math.round(prof.personality.extraversion * 100)}%</span></span>
                <span className="text-[#9d988b]">Agreeableness <span className="text-[#ece7dc] tabular-nums">{Math.round(prof.personality.agreeableness * 100)}%</span></span>
                <span className="text-[#9d988b]">Caution <span className="text-[#ece7dc] tabular-nums">{Math.round(prof.personality.caution * 100)}%</span></span>
                <span className="text-[#9d988b]">Experiments <span className="text-[#ece7dc] tabular-nums">{prof.successfulExperiments}/{prof.experimentsRun}</span></span>
              </div>
              <ul className="space-y-1 text-xs">
                {prof.goals.map((g) => (
                  <li key={g.id} className="flex justify-between gap-2 border-t border-white/5 pt-1">
                    <span className="text-[#d4cfc3]">{g.label}</span>
                    <span className="text-[#9d988b] tabular-nums shrink-0">{Math.round(g.priority * 100)}%</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <SectionHeading title="Skills & Experience" />
              <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                {Object.entries(prof.skills).map(([k, v]) => (
                  <Meter key={k} label={k.charAt(0).toUpperCase() + k.slice(1)} value={v} tone={v > 0.5 ? 'ochre' : 'moss'} />
                ))}
              </div>
            </div>

            <div>
              <SectionHeading
                title="Epistemic State"
                subtitle={`${verifiedCount} verified facts · ${obsCount} observations · ${beliefCount} beliefs`}
              />
              <p className="text-xs text-[#9d988b] mb-2">
                Taught: <span className="text-[#ece7dc] tabular-nums">{prof.teachingsGiven}</span> · Learned from teachers: <span className="text-[#ece7dc] tabular-nums">{prof.teachingsReceived}</span>
              </p>
              <ul className="space-y-1.5 text-xs">
                {topKnowledge.length === 0 ? (
                  <li className="text-[#9d988b]">No structured knowledge acquired yet.</li>
                ) : (
                  topKnowledge.map((rec) => {
                    const meta = KNOWLEDGE_ENTRIES.find((e) => e.id === rec.knowledgeId);
                    return (
                      <li key={rec.knowledgeId} className="border-t border-white/5 pt-1.5">
                        <div className="flex justify-between gap-2">
                          <span className="text-[#ece7dc] truncate">{meta?.title ?? rec.knowledgeId}</span>
                          <span className="text-[#9d988b] tabular-nums shrink-0">{Math.round(rec.understanding * 100)}%</span>
                        </div>
                        <div className="text-[11px] text-[#9d988b]">
                          {rec.kind.replace('_', ' ')} · via {rec.provenance.replace('_', ' ')} · repros: {rec.reproductions}
                        </div>
                      </li>
                    );
                  })
                )}
              </ul>
            </div>
          </>
        )}

        <div>
          <SectionHeading title="Recent Memories" />
          <ul className="space-y-1.5 text-xs">
            {h.memories.slice(0, 6).map((m) => (
              <li key={m.id} className="border-t border-white/5 pt-1.5 text-[#c7c2b6]">
                <span className="text-[#9d988b] tabular-nums mr-1.5">{formatSimTime(m.simSeconds)}</span>
                {m.summary}
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  if (tab === 'knowledge') {
    const livingProfiles = aliveHumans.map((h) => civ?.profiles[h.id]).filter(Boolean);
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-1 bg-white/[0.04] p-1 rounded">
          {(['entries', 'rules', 'actions'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setKnowledgeSubTab(st)}
              className={`flex-1 py-1.5 text-xs rounded ${knowledgeSubTab === st ? 'bg-[#d9a441] text-[#171206] font-medium' : 'text-[#b5b0a2] hover:text-[#ece7dc]'}`}
            >
              {st === 'entries' ? `Library (${KNOWLEDGE_ENTRIES.length})` : st === 'rules' ? `Rules (${CAUSAL_WORLD_RULES.length})` : `Actions (${ACTION_FRAMEWORK.length})`}
            </button>
          ))}
        </div>

        {knowledgeSubTab === 'rules' && (
          <div className="space-y-2.5">
            <SectionHeading title="Causal World Rules" subtitle="Physical, chemical, biological, and ecological constraints enforced by reality" />
            {CAUSAL_WORLD_RULES.map((r) => (
              <div key={r.id} className="border-b border-white/10 pb-2.5 text-xs space-y-0.5">
                <div className="flex justify-between gap-2">
                  <span className="font-medium text-[#ece7dc]">{r.id} · {r.name}</span>
                  <span className="text-[#9d988b] capitalize">{r.domain}</span>
                </div>
                <p className="text-[#c4bfb3]">{r.premise}</p>
                <p className="text-[#9d988b]">Effect: {r.effect} · Fail: {r.failureMode}</p>
              </div>
            ))}
          </div>
        )}

        {knowledgeSubTab === 'actions' && (
          <div className="space-y-2.5">
            <SectionHeading title="Data-Driven Action Framework" subtitle="GOAP-chainable procedures with physical preconditions and consequences" />
            {ACTION_FRAMEWORK.map((a) => (
              <div key={a.id} className="border-b border-white/10 pb-2.5 text-xs space-y-0.5">
                <div className="flex justify-between gap-2">
                  <span className="font-medium text-[#ece7dc]">{a.name}</span>
                  <span className="text-[#9d988b] capitalize">{a.category}</span>
                </div>
                <p className="text-[#9d988b]">Steps: {a.executionSteps.join(' → ')}</p>
                <p className="text-[#9d988b]">Trains: <span className="text-[#d9a441]">{a.skillTrained}</span> · Cost: {Math.round(a.energyCost * 100)}% energy · Duration: {a.durationSec}s</p>
              </div>
            ))}
          </div>
        )}

        {knowledgeSubTab === 'entries' && (
          <div className="space-y-3">
            <div className="space-y-2">
              <input
                type="search"
                value={knowledgeQuery}
                onChange={(e) => setKnowledgeQuery(e.target.value)}
                placeholder="Search 160 scientific entries..."
                className="w-full px-3 py-1.5 text-xs rounded bg-white/[0.06] border border-white/15 text-[#ece7dc] placeholder:text-[#868174]"
              />
              <select
                aria-label="Filter knowledge domain"
                value={domainFilter}
                onChange={(e) => setDomainFilter(e.target.value as 'all' | KnowledgeDomainId)}
                className="w-full px-3 py-1.5 text-xs rounded bg-[#151c22] border border-white/15 text-[#ece7dc]"
              >
                <option value="all">All 20 Domains ({KNOWLEDGE_ENTRIES.length} entries)</option>
                {KNOWLEDGE_DOMAINS.map((d) => (
                  <option key={d.id} value={d.id}>{d.index}. {d.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              {filteredKnowledge.map((entry) => {
                const isArchived = civ?.archivedKnowledgeIds.includes(entry.id) ?? false;
                const nativeKnowers = livingProfiles.filter(
                  (p) => p && !p.isVisitor && (p.epistemic[entry.id]?.understanding ?? 0) >= 0.45,
                ).length;
                const isOpen = expandedEntryId === entry.id;
                return (
                  <div key={entry.id} className="border-b border-white/10 pb-2">
                    <button
                      type="button"
                      onClick={() => setExpandedEntryId(isOpen ? null : entry.id)}
                      className="w-full text-left text-xs py-1 flex items-start justify-between gap-2"
                    >
                      <div>
                        <span className="text-[#d9a441] tabular-nums mr-1.5">{entry.id}</span>
                        <span className="text-[#ece7dc] font-medium">{entry.title}</span>
                        <div className="text-[11px] text-[#9d988b]">
                          {entry.domain} · Diff {entry.difficulty}/5
                          {isArchived ? ' · Archived' : ''}
                          {entry.modernOnlyContext ? ' · Infra-gated' : ''}
                        </div>
                      </div>
                      <span className="text-[11px] text-[#b5b0a2] shrink-0 tabular-nums">{nativeKnowers} native</span>
                    </button>
                    {isOpen && (
                      <div className="mt-1.5 text-xs text-[#c7c2b6] space-y-1 pl-1">
                        <p>{entry.statement}</p>
                        <p className="text-[#9d988b]">Procedure: {entry.demonstration}</p>
                        <p className="text-[#9d988b]">Expected: {entry.expectedResult}</p>
                        <p className="text-[#9d988b]">Materials: {entry.requiredMaterials.join(', ') || 'None'} · Hazards: {entry.hazards.join(', ') || 'None'}</p>
                        <p className="text-[#9d988b]">Reliability: {entry.reliability.replace('_', ' ')} · Origin: {entry.origin.replace('_', ' ')}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (tab === 'tech') {
    const unlockedCount = TECH_NODES.filter((t) => civ?.techProgress[t.id]?.status === 'unlocked').length;
    return (
      <div className="space-y-4">
        <SectionHeading
          title="Technological Knowledge Graph"
          subtitle={`${unlockedCount}/${TECH_NODES.length} realized physically · Non-linear paths gated by materials & skills`}
        />
        {civ?.structures.some((s) => s.kind === 'solar_fabricator') && (
          <div className="px-3 py-2.5 rounded border border-cyan-400/40 bg-cyan-500/10 text-xs space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-cyan-200">Solar Omni-Fabricator Active</span>
              <span className="text-[10px] uppercase tracking-wider text-cyan-300">Accelerator</span>
            </div>
            <p className="text-[11px] text-cyan-100/80 leading-snug">
              Peak learning &amp; experimentation, 42m multi-student teaching from future visitors, heightened overseeing acuity, rapid environmental adaptation, and automatic permanent archiving.
            </p>
          </div>
        )}
        {civ && (
          <div className="grid grid-cols-3 gap-1.5 text-[11px] border-b border-white/10 pb-3">
            {Object.entries(civ.valleyMaterials).slice(0, 9).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-1 text-[#9d988b]">
                <span className="truncate">{k.replace('_', ' ')}</span>
                <span className="tabular-nums text-[#ece7dc]">{v}</span>
              </div>
            ))}
          </div>
        )}
        <div className="space-y-2.5">
          {TECH_NODES.map((tech) => {
            const prog = civ?.techProgress[tech.id];
            const status = prog?.status ?? 'locked';
            const statusLabel =
              status === 'unlocked' ? 'Unlocked' :
              status === 'practicing' ? 'Experimenting' :
              status === 'possible' ? 'Ready / Blocked' : 'Locked';
            const pct = prog ? Math.min(1, prog.practiceCount / Math.max(1, prog.requiredPractice)) : 0;
            return (
              <div key={tech.id} className="border-b border-white/10 pb-2.5 text-xs space-y-1">
                <div className="flex justify-between gap-2">
                  <span className="font-medium text-[#ece7dc]">T{tech.tier} · {tech.name}</span>
                  <span className={status === 'unlocked' ? 'text-[#7d9b5a]' : status === 'practicing' ? 'text-[#d9a441]' : 'text-[#9d988b]'}>
                    {statusLabel}
                  </span>
                </div>
                <p className="text-[#b5b0a2]">{tech.description}</p>
                {status !== 'unlocked' && prog && (
                  <p className="text-[11px] text-[#9d988b]">{prog.blockerReason}</p>
                )}
                {status === 'practicing' && (
                  <Meter label="Practice & reproduction" value={pct} tone="ochre" />
                )}
                {status === 'unlocked' && (
                  <p className="text-[11px] text-[#7d9b5a]">{tech.physicalBonus}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (tab === 'society') {
    const convos = civ?.conversations ?? [];
    const inspections = civ?.deathInspections ?? [];
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-0.5 bg-white/[0.04] p-1 rounded overflow-x-auto">
          {(['dialogue', 'language', 'teaching', 'genealogy', 'customs'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setSocietySubTab(st)}
              className={`flex-1 px-1.5 py-1.5 text-[10.5px] rounded capitalize whitespace-nowrap ${
                societySubTab === st ? 'bg-[#d9a441] text-[#171206] font-medium' : 'text-[#b5b0a2] hover:text-[#ece7dc]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        {societySubTab === 'dialogue' && civ && (
          <div className="space-y-4">
            <div className="px-3 py-2.5 rounded border border-cyan-400/35 bg-cyan-500/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-cyan-200">Modern Tech Field Guide</span>
                <span className="text-[10px] uppercase tracking-wider text-cyan-300">Taught to All</span>
              </div>
              <div className="space-y-1.5">
                {MODERN_TECH_GUIDE.map((item) => (
                  <div key={item.area} className="text-[11px] leading-snug">
                    <span className="font-medium text-[#ece7dc]">{item.area}:</span>{' '}
                    <span className="text-[#c9d8dc]">{item.howToUse}</span>
                  </div>
                ))}
              </div>
            </div>
            {inspections.length > 0 && (
              <div className="space-y-2">
                <SectionHeading
                  title={`Premature-Death Inspections (${inspections.length})`}
                  subtitle="Causes diagnosed and prevention lessons shared with the band"
                />
                {inspections.slice(0, 10).map((ins, idx) => (
                  <div key={`${ins.id}_${idx}`} className="border-b border-[#c2644a]/35 pb-2.5 text-xs space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="font-medium text-[#e8a391]">
                        {ins.deceasedName} ({ins.bioAgeAtDeath}y) — {ins.causeLabel}
                      </span>
                      <span className="text-[#9d988b] tabular-nums shrink-0">{formatSimTime(ins.inspectedAtSimSec)}</span>
                    </div>
                    <p className="text-[11px] text-[#b5b0a2]">
                      Inspected by <span className="text-[#ece7dc]">{ins.inspectorNames.join(' & ')}</span>: {ins.rootReason}
                    </p>
                    <p className="text-[11px] text-[#7d9b5a]">
                      How to avoid: {ins.howToAvoid}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2.5">
              <SectionHeading
                title="Live Conversations"
                subtitle={`${convos.length} rule-based exchanges between band members`}
              />
              {convos.length === 0 ? (
                <p className="text-xs text-[#9d988b]">Humans begin talking automatically as they meet and cooperate in the valley.</p>
              ) : (
                convos.slice(0, 40).map((c, idx) => (
                  <div
                    key={`${c.id}_${idx}`}
                    className={`border-b pb-2.5 text-xs space-y-1 ${
                      c.topic === 'warning' ? 'border-[#c2644a]/40' : 'border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={c.topic === 'warning' ? 'font-medium text-[#e8a391]' : 'font-medium text-[#ece7dc]'}>
                        {c.speakerName} → {c.listenerName}
                      </span>
                      <span className="text-[11px] text-[#9d988b] tabular-nums shrink-0">
                        {c.topic} · {formatSimTime(c.simSeconds)}
                      </span>
                    </div>
                    <p className="text-[#d4cfc3] leading-snug">&ldquo;{c.line}&rdquo;</p>
                    {c.reply && (
                      <p className="text-[11px] text-[#9d988b] pl-2 border-l border-white/15 leading-snug">
                        {c.listenerName === 'Everyone' ? 'Band' : c.listenerName}: &ldquo;{c.reply}&rdquo;
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {societySubTab === 'language' && civ && (
          <div className="space-y-2.5">
            <SectionHeading title="Shared Valley Lexicon" subtitle="Visitor & natives gradually pair gestures, sounds, and symbols" />
            <div className="space-y-2">
              {civ.languageConcepts.map((c) => (
                <div key={c.id} className="space-y-0.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#ece7dc]">{c.glyph} {c.english} <span className="text-[#9d988b]">"{c.valleySymbol}"</span></span>
                    <span className="tabular-nums text-[#9d988b]">{Math.round(c.sharedStrength * 100)}% ({c.exposures})</span>
                  </div>
                  <div className="h-1 bg-white/10 rounded overflow-hidden">
                    <div className="h-full bg-[#5698b5]" style={{ width: `${Math.round(c.sharedStrength * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {societySubTab === 'teaching' && civ && (
          <div className="space-y-2">
            <SectionHeading title="Teaching & Transmission Log" subtitle={`${civ.teachingLedger.length} recorded teaching interactions`} />
            {civ.teachingLedger.length === 0 ? (
              <p className="text-xs text-[#9d988b]">No teaching events yet. Advance simulation speed to watch The Visitor bridge the language barrier.</p>
            ) : (
              civ.teachingLedger.slice(0, 40).map((t, idx) => (
                <div key={`${t.id}_${idx}`} className="border-b border-white/10 pb-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#ece7dc] font-medium">{t.teacherName} → {t.studentName}</span>
                    <span className="text-[#9d988b] tabular-nums">{formatSimTime(t.simSeconds)}</span>
                  </div>
                  <p className="text-[#c7c2b6]">{t.knowledgeId}: {t.knowledgeTitle}</p>
                  <p className="text-[11px] text-[#9d988b]">
                    Method: {t.method.replace('_', ' ')} · Understanding: {Math.round(t.studentUnderstanding * 100)}% · {t.reproduced ? 'Reproduced' : 'In progress'}
                  </p>
                </div>
              ))
            )}
          </div>
        )}

        {societySubTab === 'genealogy' && (
          <div className="space-y-2">
            <SectionHeading title="Genealogy & Lineage" subtitle={`${state.genealogy.length} total humans recorded`} />
            {state.genealogy.map((g) => {
              const prof = civ?.profiles[g.id];
              return (
                <div key={g.id} className="border-b border-white/10 pb-2 text-xs flex justify-between gap-2">
                  <div>
                    <div className="text-[#ece7dc] font-medium">{prof?.displayName ?? g.observerTag}</div>
                    <div className="text-[11px] text-[#9d988b]">
                      Gen {g.generation} · {g.sex} · Parents: {g.parentIds ? g.parentIds.join(', ') : 'Founders'}
                    </div>
                  </div>
                  <span className={g.deathSimSeconds === null ? 'text-[#7d9b5a]' : 'text-[#c2644a]'}>
                    {g.deathSimSeconds === null ? 'Alive' : g.causeOfDeath?.replace('_', ' ')}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {societySubTab === 'customs' && civ && (
          <div className="space-y-3">
            <SectionHeading title="Cultural Customs & Archive" subtitle={`${civ.customs.length} customs · ${civ.archivedKnowledgeIds.length} archived stone records`} />
            {civ.customs.length === 0 ? (
              <p className="text-xs text-[#9d988b]">Shared cultural norms emerge naturally as humans cooperate and teach.</p>
            ) : (
              civ.customs.map((c) => (
                <div key={c.id} className="border-b border-white/10 pb-2 text-xs">
                  <div className="text-[#d9a441] font-medium">{c.name}</div>
                  <p className="text-[#c7c2b6]">{c.description}</p>
                </div>
              ))
            )}
            <SectionHeading title="Recent Social Events" />
            {civ.socialEvents.slice(0, 20).map((ev, idx) => (
              <div key={`${ev.id}_${idx}`} className="border-b border-white/5 pb-1.5 text-xs text-[#c7c2b6]">
                <span className="text-[#9d988b] tabular-nums mr-1.5">{formatSimTime(ev.simSeconds)}</span>
                {ev.summary}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (tab === 'ecology') {
    const hydro = sampleHydrologyAt(state.hydrology, 0, 0);
    const livingFlora = state.flora.filter((f) => !f.dead).length;
    const avgBiomass = state.flora.length > 0 ? state.flora.reduce((a, f) => a + (f.dead ? 0 : f.biomass), 0) / state.flora.length : 0;
    return (
      <div className="space-y-4">
        <SectionHeading title="Environment & Hydrology" subtitle={`${state.env.season} · ${state.env.weather}`} />
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
          <div className="flex justify-between"><span className="text-[#9d988b]">Ambient temp</span><span className="tabular-nums text-[#ece7dc]">{state.env.ambientTempC.toFixed(1)}°C</span></div>
          <div className="flex justify-between"><span className="text-[#9d988b]">Rainfall</span><span className="tabular-nums text-[#ece7dc]">{state.env.precipitationMmHr.toFixed(1)} mm/h</span></div>
          <div className="flex justify-between"><span className="text-[#9d988b]">Wind speed</span><span className="tabular-nums text-[#ece7dc]">{state.env.windSpeedMs.toFixed(1)} m/s</span></div>
          <div className="flex justify-between"><span className="text-[#9d988b]">River level</span><span className="tabular-nums text-[#ece7dc]">{state.env.waterLevelY.toFixed(2)} m</span></div>
          <div className="flex justify-between"><span className="text-[#9d988b]">River flow</span><span className="tabular-nums text-[#ece7dc]">{state.env.riverFlowMs.toFixed(2)} m/s</span></div>
          <div className="flex justify-between"><span className="text-[#9d988b]">Water frozen</span><span className="text-[#ece7dc]">{state.env.waterFrozen ? 'Yes' : 'No'}</span></div>
          <div className="flex justify-between"><span className="text-[#9d988b]">Active fires</span><span className="tabular-nums text-[#ece7dc]">{state.fires.length}</span></div>
          <div className="flex justify-between"><span className="text-[#9d988b]">Active flora</span><span className="tabular-nums text-[#ece7dc]">{livingFlora}</span></div>
        </div>
        <div className="space-y-2.5">
          <Meter label="Humidity" value={state.env.humidity} tone="pond" />
          <Meter label="Cloud cover" value={state.env.cloudCover} tone="pond" />
          <Meter label="Soil moisture" value={hydro.soilMoisture} tone="pond" />
          <Meter label="Soil nutrients" value={hydro.soilNutrients} tone="moss" />
          <Meter label="Water contamination" value={hydro.waterContamination} tone="rust" />
          <Meter label="Valley flora biomass" value={avgBiomass} tone="moss" />
        </div>
        <SectionHeading title="Wildlife Population" />
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
          <div className="flex justify-between"><span className="text-[#9d988b]">Deer</span><span className="tabular-nums text-[#ece7dc]">{deerCount}</span></div>
          <div className="flex justify-between"><span className="text-[#9d988b]">Rabbits</span><span className="tabular-nums text-[#ece7dc]">{rabbitCount}</span></div>
          <div className="flex justify-between"><span className="text-[#9d988b]">Wolves</span><span className="tabular-nums text-[#ece7dc]">{wolfCount}</span></div>
          <div className="flex justify-between"><span className="text-[#9d988b]">Birds</span><span className="tabular-nums text-[#ece7dc]">{birdCount}</span></div>
          <div className="flex justify-between"><span className="text-[#9d988b]">Carcasses</span><span className="tabular-nums text-[#ece7dc]">{state.carcasses.length}</span></div>
          <div className="flex justify-between"><span className="text-[#9d988b]">Mortality ledger</span><span className="tabular-nums text-[#ece7dc]">{state.mortalityLedger.length}</span></div>
        </div>
      </div>
    );
  }

  if (tab === 'timeline') {
    const events = state.chronicle.filter((e) => timelineFilter === 'all' || e.type === timelineFilter);
    return (
      <div className="space-y-3">
        <SectionHeading title="Civilization Chronicle" subtitle={`${state.chronicle.length} recorded valley events`} />
        <select
          aria-label="Filter event history"
          value={timelineFilter}
          onChange={(e) => setTimelineFilter(e.target.value)}
          className="w-full px-3 py-1.5 text-xs rounded bg-[#151c22] border border-white/15 text-[#ece7dc]"
        >
          <option value="all">All Event Types</option>
          <option value="discovery">Discoveries & Tech</option>
          <option value="communication">Teaching & Language</option>
          <option value="birth">Births</option>
          <option value="mortality">Mortality</option>
          <option value="knowledge_lost">Knowledge Loss</option>
          <option value="ecology">Ecology</option>
          <option value="accident">Accidents</option>
        </select>
        <div className="space-y-2">
          {events.slice(0, 60).map((ev) => (
            <div key={ev.id} className="border-b border-white/10 pb-2 text-xs">
              <div className="flex justify-between text-[11px] text-[#d9a441] tabular-nums">
                <span>{formatSimTime(ev.simSeconds)}</span>
                <span className="text-[#9d988b] capitalize">{ev.type.replace('_', ' ')}</span>
              </div>
              <p className="text-[#ded9ce] mt-0.5">{ev.description}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // archive tab
  return (
    <div className="space-y-4">
      <SectionHeading title="Save, Load & Export" subtitle="Automatic progress save + manual slots & JSON" />
      <p className="text-[11px] text-[#9d988b] leading-relaxed">
        Progress auto-saves every 5s and on close so reopening never resets your valley. Browsers pause scripts while closed, so elapsed overnight time catches up automatically when you reopen or return to this tab (up to 60m of simulation time / 15 full valley days per return).
      </p>
      {archiveNotice && (
        <div className="text-xs px-3 py-2 rounded bg-[#d9a441]/15 border border-[#d9a441]/40 text-[#f0dca8]">
          {archiveNotice}
        </div>
      )}
      <div className="flex gap-2">
        <input
          type="text"
          value={saveLabel}
          onChange={(e) => setSaveLabel(e.target.value)}
          placeholder="Snapshot label (optional)"
          className="flex-1 px-2.5 py-1.5 text-xs rounded bg-white/[0.06] border border-white/15 text-[#ece7dc]"
        />
        <button
          type="button"
          onClick={() => {
            onSaveSlot(saveLabel.trim() || `Valley Y${state.env.year} D${state.env.day}`);
            setSaveLabel('');
          }}
          className="px-3 py-1.5 text-xs rounded bg-[#d9a441] text-[#171206] font-medium shrink-0"
        >
          Save
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onExportJson}
          className="px-3 py-2 text-xs rounded border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] text-[#ece7dc]"
        >
          Export JSON
        </button>
        <label className="px-3 py-2 text-xs rounded border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] text-[#ece7dc] text-center cursor-pointer">
          Import JSON
          <input
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') onImportJson(reader.result);
              };
              reader.readAsText(file);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      <div>
        <SectionHeading title="Saved Snapshots" subtitle={`${saveSlots.length} stored locally`} />
        {saveSlots.length === 0 ? (
          <p className="text-xs text-[#9d988b]">No local snapshots saved yet.</p>
        ) : (
          <div className="space-y-2">
            {saveSlots.map((slot) => (
              <div key={slot.slotId} className="border-b border-white/10 pb-2 text-xs space-y-1">
                <div className="flex justify-between gap-2">
                  <span className="font-medium text-[#ece7dc] truncate">{slot.label}</span>
                  <span className="text-[#9d988b] tabular-nums shrink-0">{Math.round(slot.sizeBytes / 1024)} KB</span>
                </div>
                <p className="text-[11px] text-[#9d988b]">
                  Seed {slot.seed} · Y{slot.year} D{slot.day} · {slot.humansAlive} alive · {slot.techsUnlocked} techs
                </p>
                <div className="flex gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onLoadSlot(slot.slotId)}
                    className="px-2.5 py-1 text-[11px] rounded bg-white/10 hover:bg-white/20 text-[#ece7dc]"
                  >
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSlot(slot.slotId)}
                    className="px-2.5 py-1 text-[11px] rounded border border-[#c2644a]/40 text-[#e0937e] hover:bg-[#c2644a]/15"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <SectionHeading title="Deterministic New Valley" />
        <div className="flex gap-2">
          <input
            type="number"
            aria-label="World seed"
            value={seedInput}
            onChange={(e) => setSeedInput(e.target.value)}
            className="flex-1 px-2.5 py-1.5 text-xs rounded bg-white/[0.06] border border-white/15 text-[#ece7dc] tabular-nums"
          />
          <button
            type="button"
            onClick={() => {
              const parsed = Math.abs(parseInt(seedInput, 10) || 42071);
              onNewSeed(parsed);
            }}
            className="px-3 py-1.5 text-xs rounded border border-white/20 bg-white/[0.05] hover:bg-white/[0.12] text-[#ece7dc]"
          >
            Load seed
          </button>
        </div>
      </div>
    </div>
  );
};
