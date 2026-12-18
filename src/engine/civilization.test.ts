import test from 'node:test';
import assert from 'node:assert/strict';
import { KNOWLEDGE_DOMAINS, KNOWLEDGE_ENTRIES, KNOWLEDGE_MAP } from './knowledgeDb';
import {
  CAUSAL_WORLD_RULES,
  canBoilWater,
  canFirePottery,
  canGrowCrops,
  canIgniteFire,
  canRunWaterwheel,
  canSmeltMetal,
} from './causalRules';
import { TECH_NODES } from './techGraph';
import { ACTION_FRAMEWORK } from './actions';
import { RealitySimulation } from './simulation';

test('Knowledge DB has >= 150 structured entries across 20 unique domains', () => {
  assert.equal(KNOWLEDGE_DOMAINS.length, 20);
  assert.ok(KNOWLEDGE_ENTRIES.length >= 150, `Expected >= 150 entries, got ${KNOWLEDGE_ENTRIES.length}`);
  const domainIds = new Set(KNOWLEDGE_ENTRIES.map((e) => e.domainId));
  assert.equal(domainIds.size, 20);

  const ids = new Set<string>();
  for (const e of KNOWLEDGE_ENTRIES) {
    assert.ok(!ids.has(e.id), `Duplicate knowledge ID: ${e.id}`);
    ids.add(e.id);
    assert.ok(e.statement.length > 15);
    assert.ok(e.demonstration.length > 10);
    assert.ok(e.expectedResult.length > 5);
  }
  for (const e of KNOWLEDGE_ENTRIES) {
    for (const pre of e.prerequisites) {
      assert.ok(KNOWLEDGE_MAP.has(pre), `Entry ${e.id} references missing prereq ${pre}`);
    }
  }
});

test('Tech graph references valid knowledge IDs and supports non-linear paths', () => {
  assert.ok(TECH_NODES.length >= 20);
  for (const t of TECH_NODES) {
    assert.ok(t.knowledgePaths.length >= 1);
    for (const path of t.knowledgePaths) {
      for (const kid of path) {
        assert.ok(KNOWLEDGE_MAP.has(kid), `Tech ${t.id} references missing knowledge ${kid}`);
      }
    }
  }
  const hasMultiPath = TECH_NODES.some((t) => t.knowledgePaths.length > 1);
  assert.ok(hasMultiPath, 'Expected non-linear alternative discovery paths');
});

test('Causal rules and action framework enforce real physical gates', () => {
  assert.ok(CAUSAL_WORLD_RULES.length >= 25);
  assert.ok(ACTION_FRAMEWORK.length >= 15);

  const sim = new RealitySimulation(42071);
  const rainyCtx = {
    env: { ...sim.state.env, rainIntensity: 0.8, ambientTempC: 2, season: 'Winter' as const, waterFrozen: true, riverFlowMs: 0.2 },
    fires: [],
    localWetness: 0.9,
    hasShelter: false,
    mudFactor: 0.7,
    soilMoisture: 0.1,
    soilNutrients: 0.15,
    waterContamination: 0.4,
    hasArchiveStone: false,
  };
  assert.equal(canIgniteFire(rainyCtx, 0.8).ok, false);
  assert.equal(canBoilWater(rainyCtx, false, false).ok, false);
  assert.equal(canGrowCrops(rainyCtx).ok, false);
  assert.equal(canFirePottery(rainyCtx, false, false).ok, false);
  assert.equal(canSmeltMetal(rainyCtx, false, false, false).ok, false);
  assert.equal(canRunWaterwheel(rainyCtx).ok, false);

  const dryCtx = {
    ...rainyCtx,
    env: { ...sim.state.env, rainIntensity: 0.0, ambientTempC: 20, season: 'Spring' as const, waterFrozen: false, riverFlowMs: 0.9 },
    hasShelter: true,
    soilMoisture: 0.55,
    soilNutrients: 0.65,
  };
  assert.equal(canIgniteFire(dryCtx, 0.1).ok, true);
  assert.equal(canBoilWater(dryCtx, true, true).ok, true);
  assert.equal(canGrowCrops(dryCtx).ok, true);
  assert.equal(canFirePottery(dryCtx, true, true).ok, true);
  assert.equal(canSmeltMetal(dryCtx, true, true, true).ok, true);
  assert.equal(canRunWaterwheel(dryCtx).ok, true);
});

test('The Visitor starts with modern knowledge, low local language, and teaches locals over time', () => {
  const sim = new RealitySimulation(42071);
  const civ = sim.state.civilization!;
  assert.ok(civ);

  const visitor = sim.state.humans.find((h) => h.isVisitor);
  assert.ok(visitor, 'The Visitor must exist in initial population');
  const vp = civ.profiles[visitor.id];
  assert.equal(vp.originEra, '2026_modern');
  assert.equal(Object.keys(vp.epistemic).length, KNOWLEDGE_ENTRIES.length);
  assert.ok(vp.skills.language < 0.25, 'Visitor should start with low comprehension of local valley language');

  // Step simulation forward ~60 sim seconds
  for (let i = 0; i < 600; i++) {
    sim.step(0.1);
  }

  assert.ok(civ.teachingLedger.length > 0, 'Teaching ledger should record real proximity-based lessons');
  const teachingIds = civ.teachingLedger.map((t) => t.id);
  assert.equal(new Set(teachingIds).size, teachingIds.length, 'Teaching ledger IDs must be strictly unique');
  const socialIds = civ.socialEvents.map((e) => e.id);
  assert.equal(new Set(socialIds).size, socialIds.length, 'Social event IDs must be strictly unique');

  const avgLang = civ.languageConcepts.reduce((acc, c) => acc + c.sharedStrength, 0) / civ.languageConcepts.length;
  assert.ok(avgLang > 0.05, 'Shared vocabulary comprehension should improve through interactions');

  // Snapshot round-trip preserves full civilization state and sequence counter
  const snap = sim.exportSnapshot();
  const sim2 = new RealitySimulation(999);
  sim2.loadSnapshot(snap);
  assert.equal(sim2.state.civilization!.visitorId, civ.visitorId);
  assert.equal(sim2.state.civilization!.teachingLedger.length, civ.teachingLedger.length);
  assert.equal(sim2.state.civilization!.nextEventSeq, civ.nextEventSeq);

  // Verify stepping past the 120-entry cap never produces duplicate IDs
  const simCap = new RealitySimulation(42071);
  const capCiv = simCap.state.civilization!;
  capCiv.teachingLedger = Array.from({ length: 120 }, (_, i) => ({
    id: `legacy_${i}`,
    simSeconds: 100,
    day: 1,
    teacherId: 't',
    teacherName: 'T',
    studentId: 's',
    studentName: 'S',
    knowledgeId: 'BIO-01',
    knowledgeTitle: 'Test',
    method: 'gesture' as const,
    timeSpentSec: 6,
    studentUnderstanding: 0.5,
    reproduced: false,
  }));
  for (let i = 0; i < 60; i++) {
    simCap.step(0.1);
  }
  const postCapIds = capCiv.teachingLedger.map((t) => t.id);
  assert.equal(new Set(postCapIds).size, postCapIds.length, 'Post-cap teaching ledger IDs must remain strictly unique');
});

test('Maya spawns as a 2026 female visitor with 5 modern tools and migrates safely into legacy saves', () => {
  const sim = new RealitySimulation(42071);
  const maya = sim.state.humans.find((h) => h.id === 'human_visitor_female_2026');
  assert.ok(maya, 'Maya should exist in initial population');
  assert.equal(maya.sex, 'female');
  assert.equal(maya.isVisitor, true);
  assert.equal(maya.modernTools?.length, 5, 'Maya should carry exactly 5 modern 2026 tools');
  assert.equal(sim.state.civilization!.profiles[maya.id].originEra, '2026_modern');

  // Tool effect: first-aid kit gradually lowers infection severity
  maya.condition.infectionSeverity = 0.5;
  sim.step(0.1);
  sim.step(0.1);
  sim.step(0.1);
  // Step enough for civilization tick (every ~1.5s)
  for (let i = 0; i < 20; i++) sim.step(0.1);
  assert.ok(maya.condition.infectionSeverity < 0.5, 'First-aid kit should reduce infection severity');

  // Simulate a legacy snapshot without Maya in humans or genealogy
  const snapObj = JSON.parse(sim.exportSnapshot());
  snapObj.state.humans = snapObj.state.humans.filter((h: any) => h.id !== 'human_visitor_female_2026');
  snapObj.state.genealogy = snapObj.state.genealogy.filter((g: any) => g.id !== 'human_visitor_female_2026');
  delete snapObj.state.civilization.profiles['human_visitor_female_2026'];

  const restored = new RealitySimulation(999);
  restored.loadSnapshot(JSON.stringify(snapObj));
  const migratedMaya = restored.state.humans.find((h) => h.id === 'human_visitor_female_2026');
  assert.ok(migratedMaya, 'Maya should be auto-introduced into legacy saved snapshots');
  assert.equal(migratedMaya.modernTools?.length, 5);

  // If she dies and is already in genealogy, she must NOT respawn on reload
  migratedMaya.alive = false;
  migratedMaya.deathSimSeconds = restored.state.env.simSeconds;
  const deadSnap = restored.exportSnapshot();
  const afterDeath = new RealitySimulation(999);
  afterDeath.loadSnapshot(deadSnap);
  assert.equal(afterDeath.state.humans.filter((h) => h.id === 'human_visitor_female_2026').length, 1);
  assert.equal(afterDeath.state.humans.find((h) => h.id === 'human_visitor_female_2026')!.alive, false);
});

test('Expanded 19-human band (including Atlas) carries 5 distinct modern tools each, talks naturally, and inspects premature deaths', () => {
  const sim = new RealitySimulation(42071);
  assert.equal(sim.state.humans.length, 19, 'Band should start with 19 humans (8 orig early + 2 orig 2026 + 5 new early + 3 new 2026 + Atlas)');
  const visitors = sim.state.humans.filter((h) => h.isVisitor);
  const early = sim.state.humans.filter((h) => !h.isVisitor);
  assert.equal(visitors.length, 6, 'Should have 6 modern/architect humans (The Visitor, Maya, Ethan, Noah, Elena, Atlas)');
  assert.equal(early.length, 13, 'Should have 13 early humans (8 original + 5 new)');

  // Verify the 5 new early humans are 3 female + 2 male
  const newEarly = sim.state.humans.filter((h) => h.id.startsWith('early_ext_'));
  assert.equal(newEarly.filter((h) => h.sex === 'female').length, 3);
  assert.equal(newEarly.filter((h) => h.sex === 'male').length, 2);

  // Verify the 3 new modern humans are 2 male + 1 female
  const newModern = sim.state.humans.filter((h) => h.id.startsWith('modern_ext_'));
  assert.equal(newModern.filter((h) => h.sex === 'male').length, 2);
  assert.equal(newModern.filter((h) => h.sex === 'female').length, 1);

  // Every single human carries 5 genuinely different modern tools
  for (const h of sim.state.humans) {
    assert.equal(h.modernTools?.length, 5, `${h.id} must carry 5 modern tools`);
    const cats = new Set(h.modernTools!.map((t) => t.category));
    assert.equal(cats.size, 5, `${h.id} must have 5 different tool categories`);
  }

  // Trigger a premature death (dehydration) and run simulation ticks so band inspects & warns everyone
  const victim = early[0];
  victim.alive = false;
  victim.causeOfDeath = 'dehydration';
  victim.deathSimSeconds = sim.state.env.simSeconds;

  for (let i = 0; i < 60; i++) {
    sim.step(0.1);
  }

  const civ = sim.state.civilization!;
  assert.ok((civ.deathInspections?.length ?? 0) >= 1, 'Band must inspect premature death');
  const rec = civ.deathInspections![0];
  assert.equal(rec.deceasedId, victim.id);
  assert.equal(rec.causeLabel, 'Dehydration');
  assert.ok(rec.howToAvoid.toLowerCase().includes('water'), 'Warning must explain how to avoid dehydration');

  const convos = civ.conversations ?? [];
  assert.ok(convos.some((c) => c.topic === 'warning'), 'Warning must be announced in conversation log');
  assert.ok(convos.length >= 2, 'Natural conversations should also be recorded');
  const convoIds = convos.map((c) => c.id);
  assert.equal(new Set(convoIds).size, convoIds.length, 'Conversation IDs must be strictly unique');
});

test('Atlas (Architect) joins with 5 builder tools, builds Sanctuary Camp once, and never respawns after death', () => {
  const sim = new RealitySimulation(42071);
  const atlas = sim.state.humans.find((h) => h.id === 'human_architect_atlas');
  assert.ok(atlas, 'Atlas should spawn on new worlds');
  assert.equal(atlas.displayName, 'Atlas');
  assert.equal(atlas.modernTools?.length, 5);
  assert.equal(sim.state.civilization!.profiles['human_architect_atlas'].role, 'archivist');

  const kinds = new Set(sim.state.civilization!.structures.map((s) => s.kind));
  for (const required of ['hearth_pit', 'windbreak_shelter', 'well_rim', 'garden_plot', 'archive_stone'] as const) {
    assert.ok(kinds.has(required), `Sanctuary Camp should include ${required}`);
  }
  assert.ok(sim.state.fires.length >= 1, 'Sanctuary hearth fire should be lit');
  assert.ok(
    sim.state.civilization!.conversations?.some((c) => c.speakerId === 'human_architect_atlas'),
    'Atlas should greet the valley in live conversations',
  );

  // Reloading must NOT duplicate structures or Atlas
  const snap = sim.exportSnapshot();
  const reloaded = new RealitySimulation(999);
  reloaded.loadSnapshot(snap);
  assert.equal(reloaded.state.humans.filter((h) => h.id === 'human_architect_atlas').length, 1);
  assert.equal(
    reloaded.state.civilization!.structures.length,
    sim.state.civilization!.structures.length,
  );

  // If Atlas dies and is in genealogy, reloading must NOT respawn Atlas
  const atlasReloaded = reloaded.state.humans.find((h) => h.id === 'human_architect_atlas')!;
  atlasReloaded.alive = false;
  atlasReloaded.deathSimSeconds = reloaded.state.env.simSeconds;
  const deadSnap = reloaded.exportSnapshot();
  const afterDeath = new RealitySimulation(999);
  afterDeath.loadSnapshot(deadSnap);
  assert.equal(afterDeath.state.humans.find((h) => h.id === 'human_architect_atlas')!.alive, false);
});
