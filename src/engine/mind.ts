import { emitVocalSignal, transferObservation } from './communication';
import { sampleHydrologyAt } from './hydrology';
import {
  evaluateCarcassButchering,
  evaluateCollisionFracture,
  evaluateFrictionHeating,
  MATERIAL_SPECS,
  stepKinematicAgent,
} from './physics';
import { SeededRNG } from './prng';
import {
  computeScentStrength,
  computeSoundStrength,
  evaluateLineOfSight,
} from './spatial';
import {
  BIO_YEARS_PER_DAY,
  CAVE_ALCOVE,
  computeCaveShelterAt,
  DAY_DURATION_SECONDS,
  sampleGroundHeight,
  WORLD_RADIUS,
} from './terrain';
import {
  ChronicleEvent,
  DiscoveryTargetKey,
  FearResponseType,
  HumanActionType,
  HumanAgent,
  HumanGenome,
  HumanLifeStage,
  MaterialKind,
  MortalityCause,
  Vec3,
  WorldItem,
  WorldState,
} from './types';
import { computeRadiantTempAt } from './world';

const SKIN_TONES = ['#8d5524', '#c68642', '#a86b3e', '#6f4222', '#d2996c', '#b47a4c'] as const;
const HAIR_TONES = ['#1c1917', '#292524', '#44403c', '#3b2416', '#18181b'] as const;

export const BIO_YEAR_SECONDS = DAY_DURATION_SECONDS / BIO_YEARS_PER_DAY; // 192s per biological year

export function computeHumanLifeStage(bioAgeYears: number): {
  lifeStage: HumanLifeStage;
  bodyScale: number;
  maxSpeedMs: number;
  canForage: boolean;
  canCraft: boolean;
  fertile: boolean;
} {
  if (bioAgeYears < 0.4) {
    return { lifeStage: 'newborn', bodyScale: 0.34, maxSpeedMs: 0.25, canForage: false, canCraft: false, fertile: false };
  }
  if (bioAgeYears < 2.0) {
    return { lifeStage: 'infant', bodyScale: 0.48, maxSpeedMs: 0.85, canForage: false, canCraft: false, fertile: false };
  }
  if (bioAgeYears < 7.0) {
    return { lifeStage: 'child', bodyScale: 0.66, maxSpeedMs: 1.75, canForage: true, canCraft: false, fertile: false };
  }
  if (bioAgeYears < 12.0) {
    return { lifeStage: 'juvenile', bodyScale: 0.8, maxSpeedMs: 2.25, canForage: true, canCraft: true, fertile: false };
  }
  if (bioAgeYears < 17.0) {
    return { lifeStage: 'adolescent', bodyScale: 0.92, maxSpeedMs: 2.55, canForage: true, canCraft: true, fertile: false };
  }
  if (bioAgeYears < 42.0) {
    return { lifeStage: 'adult', bodyScale: 1.0, maxSpeedMs: 2.7, canForage: true, canCraft: true, fertile: true };
  }
  if (bioAgeYears < 58.0) {
    return { lifeStage: 'older_adult', bodyScale: 0.98, maxSpeedMs: 2.3, canForage: true, canCraft: true, fertile: false };
  }
  return { lifeStage: 'elderly', bodyScale: 0.93, maxSpeedMs: 1.75, canForage: true, canCraft: true, fertile: false };
}

export function createRandomGenome(rng: SeededRNG): HumanGenome {
  return {
    curiosity: Number(rng.range(0.32, 0.95).toFixed(3)),
    learningPlasticity: Number(rng.range(0.38, 0.96).toFixed(3)),
    sensoryAcuity: Number(rng.range(0.82, 1.25).toFixed(3)),
    strength: Number(rng.range(0.52, 0.96).toFixed(3)),
    metabolicEfficiency: Number(rng.range(0.86, 1.16).toFixed(3)),
    coldTolerance: Number(rng.range(0.28, 0.92).toFixed(3)),
    immuneResilience: Number(rng.range(0.32, 0.94).toFixed(3)),
    fearSensitivity: Number(rng.range(0.25, 0.92).toFixed(3)),
    sociability: Number(rng.range(0.28, 0.94).toFixed(3)),
    longevityFactor: Number(rng.range(0.86, 1.16).toFixed(3)),
  };
}

export function recombineGenomes(a: HumanGenome, b: HumanGenome, rng: SeededRNG): HumanGenome {
  const inherit = (va: number, vb: number, min: number, max: number) => {
    const mendel = rng.next() < 0.5 ? va * 0.65 + vb * 0.35 : va * 0.35 + vb * 0.65;
    const mutation = (rng.next() + rng.next() - 1) * 0.08;
    return Number(Math.max(min, Math.min(max, mendel + mutation)).toFixed(3));
  };
  return {
    curiosity: inherit(a.curiosity, b.curiosity, 0.2, 1.0),
    learningPlasticity: inherit(a.learningPlasticity, b.learningPlasticity, 0.25, 1.0),
    sensoryAcuity: inherit(a.sensoryAcuity, b.sensoryAcuity, 0.65, 1.35),
    strength: inherit(a.strength, b.strength, 0.4, 1.0),
    metabolicEfficiency: inherit(a.metabolicEfficiency, b.metabolicEfficiency, 0.8, 1.25),
    coldTolerance: inherit(a.coldTolerance, b.coldTolerance, 0.2, 1.0),
    immuneResilience: inherit(a.immuneResilience, b.immuneResilience, 0.2, 1.0),
    fearSensitivity: inherit(a.fearSensitivity, b.fearSensitivity, 0.2, 1.0),
    sociability: inherit(a.sociability, b.sociability, 0.2, 1.0),
    longevityFactor: inherit(a.longevityFactor, b.longevityFactor, 0.82, 1.22),
  };
}

export function createNewbornHuman(
  serial: number,
  mother: HumanAgent,
  father: HumanAgent | null,
  seed: number,
  simSeconds: number,
  rng: SeededRNG,
): HumanAgent {
  const fatherGenes = father ? father.genes : mother.genes;
  const genes = recombineGenomes(mother.genes, fatherGenes, rng);
  const sex = rng.next() < 0.5 ? 'female' : 'male';
  const y = Math.max(-0.2, sampleGroundHeight(mother.position.x, mother.position.z, seed));
  return {
    id: `human_${serial}`,
    observerTag: `H-${String(serial).padStart(2, '0')}`,
    sex,
    generation: Math.max(mother.generation, father?.generation ?? mother.generation) + 1,
    parentIds: [mother.id, father?.id ?? mother.id],
    offspringIds: [],
    skinTone: rng.next() < 0.5 ? mother.skinTone : (father?.skinTone ?? mother.skinTone),
    hairTone: rng.next() < 0.5 ? mother.hairTone : (father?.hairTone ?? mother.hairTone),
    position: {
      x: mother.position.x + rng.range(-0.4, 0.4),
      y,
      z: mother.position.z + rng.range(-0.4, 0.4),
    },
    velocity: { x: 0, y: 0, z: 0 },
    heading: rng.range(0, Math.PI * 2),
    ageSeconds: 0,
    bioAgeYears: 0,
    maxLifespanYears: Number((62 * genes.longevityFactor).toFixed(1)),
    lifeStage: 'newborn',
    bodyScale: 0.34,
    alive: true,
    causeOfDeath: null,
    deathSimSeconds: null,
    genes,
    drives: {
      health: 0.94,
      energyCalories: 0.82,
      hunger: 0.25,
      thirst: 0.2,
      fatigue: 0.15,
      sleepPressure: 0.35,
      warmth: 0.55,
      pain: 0.05,
      fear: 0,
      stress: 0.08,
      curiosity: genes.curiosity * 0.7,
      loneliness: 0,
      attachment: 0.85,
      trust: 0.7,
      grief: 0,
      comfort: 0.6,
      aggression: 0.05,
    },
    condition: {
      injuries: [],
      infectionSeverity: 0,
      illnessSeverity: 0,
      parasiteLoad: 0,
      wetness: 0.1,
      nutritionBalance: 0.85,
      movementImpairment: 0,
    },
    bodyTempC: 36.8,
    pregnant: false,
    gestationProgress: 0,
    gestationFatherId: null,
    reproCooldownSec: 0,
    caregiverId: mother.id,
    carriedItemId: null,
    currentAction: 'seeking_care',
    fearResponse: 'none',
    actionTimer: 0,
    actionTargetPos: null,
    actionTargetId: null,
    lastVocalization: null,
    workingMemory: [],
    memories: [], // Strictly ZERO inherited cultural memory!
    affordances: {}, // Strictly ZERO inherited tools or survival skills!
    protoSignals: [], // Strictly ZERO inherited language!
    perceivedEntityIds: [],
    discoveriesMade: 0,
    socialBonds: {
      [mother.id]: 0.9,
      ...(father ? { [father.id]: 0.6 } : {}),
    },
    gaitPhase: 0,
    inShelter: false,
  };
}

/**
 * Spawns initial tabula-rasa humans near the forest clearing & river edge.
 * Zero cultural knowledge, zero vocabulary, varied ages (young adult .. mid-adult) and balanced sexes.
 */
export function generateInitialHumans(seed: number, count = 8): HumanAgent[] {
  const rng = new SeededRNG(seed + 505);
  const humans: HumanAgent[] = [];

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const radius = rng.range(4.5, 13.5);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = Math.max(-0.15, sampleGroundHeight(x, z, seed));
    const bioAgeYears = Number(rng.range(18.0, 34.0).toFixed(1));
    const ageSeconds = bioAgeYears * BIO_YEAR_SECONDS;
    const genes = createRandomGenome(rng);
    const stage = computeHumanLifeStage(bioAgeYears);

    humans.push({
      id: `human_${i + 1}`,
      observerTag: `H-${String(i + 1).padStart(2, '0')}`,
      sex: i % 2 === 0 ? 'female' : 'male',
      generation: 1,
      parentIds: null,
      offspringIds: [],
      skinTone: SKIN_TONES[i % SKIN_TONES.length],
      hairTone: HAIR_TONES[i % HAIR_TONES.length],
      position: { x, y, z },
      velocity: { x: 0, y: 0, z: 0 },
      heading: rng.range(0, Math.PI * 2),
      ageSeconds,
      bioAgeYears,
      maxLifespanYears: Number((62 * genes.longevityFactor).toFixed(1)),
      lifeStage: stage.lifeStage,
      bodyScale: stage.bodyScale,
      alive: true,
      causeOfDeath: null,
      deathSimSeconds: null,
      genes,
      drives: {
        health: 1,
        energyCalories: rng.range(0.7, 0.92),
        hunger: rng.range(0.18, 0.38),
        thirst: rng.range(0.14, 0.34),
        fatigue: rng.range(0.05, 0.2),
        sleepPressure: rng.range(0.1, 0.35),
        warmth: 0.54,
        pain: 0,
        fear: 0,
        stress: rng.range(0.02, 0.12),
        curiosity: rng.range(0.35, 0.88),
        loneliness: rng.range(0.1, 0.3),
        attachment: 0.35,
        trust: 0.45,
        grief: 0,
        comfort: 0.62,
        aggression: rng.range(0.08, 0.32),
      },
      condition: {
        injuries: [],
        infectionSeverity: 0,
        illnessSeverity: 0,
        parasiteLoad: 0,
        wetness: 0,
        nutritionBalance: 0.85,
        movementImpairment: 0,
      },
      bodyTempC: 37.0,
      pregnant: false,
      gestationProgress: 0,
      gestationFatherId: null,
      reproCooldownSec: rng.range(30, 120),
      caregiverId: null,
      carriedItemId: null,
      currentAction: 'wandering',
      fearResponse: 'none',
      actionTimer: 0,
      actionTargetPos: null,
      actionTargetId: null,
      lastVocalization: null,
      workingMemory: [],
      memories: [],
      affordances: {},
      protoSignals: [],
      perceivedEntityIds: [],
      discoveriesMade: 0,
      socialBonds: {},
      gaitPhase: rng.range(0, Math.PI * 2),
      inShelter: false,
    });
  }

  return humans;
}

function recordMemory(
  h: HumanAgent,
  simSeconds: number,
  summary: string,
  category: 'nutrition' | 'toxicity' | 'physics' | 'thermal' | 'hazard' | 'social' | 'water' | 'shelter',
  valence: number,
  loc?: Vec3,
  subjectId?: string,
) {
  h.memories.unshift({
    id: `mem_${Math.floor(simSeconds * 100)}_${h.memories.length}`,
    simSeconds,
    summary,
    category,
    valence,
    strength: 1.0,
    uncertainty: 0.08,
    location: loc ? { ...loc } : { ...h.position },
    subjectId,
  });
  if (h.memories.length > 32) h.memories.pop();
}

export function reinforceAffordance(
  h: HumanAgent,
  key: DiscoveryTargetKey,
  label: string,
  outcomeValence: number,
  state: WorldState,
  rng: SeededRNG,
  emitEvent: (ev: Omit<ChronicleEvent, 'id'>) => void,
) {
  const existing = h.affordances[key];
  const plasticity = h.lifeStage === 'child' || h.lifeStage === 'juvenile' ? 1.2 : 1.0;
  const lr = 0.32 * h.genes.learningPlasticity * plasticity;
  let isNewDiscovery = false;

  if (!existing) {
    isNewDiscovery = true;
    h.affordances[key] = {
      key,
      label,
      valence: outcomeValence,
      confidence: Math.min(0.85, 0.3 + Math.abs(outcomeValence) * 0.25 * h.genes.learningPlasticity),
      uncertainty: 0.28,
      trials: 1,
      lastReinforcedSimSec: state.env.simSeconds,
      provenance: 'direct_trial',
      originAgentId: h.id,
    };
    h.discoveriesMade++;
    if (!state.everDiscoveredKeys.includes(key)) {
      state.everDiscoveredKeys.push(key);
    }
  } else {
    existing.valence = existing.valence * (1 - lr) + outcomeValence * lr;
    existing.confidence = Math.min(1, existing.confidence + 0.16 * h.genes.learningPlasticity);
    existing.uncertainty = Math.max(0.04, existing.uncertainty - 0.1);
    existing.trials++;
    existing.lastReinforcedSimSec = state.env.simSeconds;
  }

  const aff = h.affordances[key];
  if (isNewDiscovery) {
    emitEvent({
      simSeconds: state.env.simSeconds,
      day: state.env.day,
      type: outcomeValence < -0.2 ? 'accident' : 'discovery',
      subjectId: h.id,
      description: `${h.observerTag} discovered ${label} via direct trial (${outcomeValence >= 0 ? 'beneficial' : 'aversive'} result).`,
      position: { ...h.position },
    });
  }

  transferObservation(h, aff, state, rng, emitEvent);
  return aff;
}

export function auditKnowledgeLoss(
  deceased: HumanAgent,
  state: WorldState,
  emitEvent: (ev: Omit<ChronicleEvent, 'id'>) => void,
) {
  for (const key of Object.keys(deceased.affordances)) {
    const aff = deceased.affordances[key];
    if (aff.confidence < 0.28) continue;
    const someoneElseKnows = state.humans.some(
      (other) => other.alive && other.id !== deceased.id && other.affordances[key] && other.affordances[key].confidence >= 0.22,
    );
    if (!someoneElseKnows && !state.lostKnowledgeKeys.includes(key)) {
      state.lostKnowledgeKeys.push(key);
      emitEvent({
        simSeconds: state.env.simSeconds,
        day: state.env.day,
        type: 'knowledge_lost',
        subjectId: deceased.id,
        description: `Knowledge lost: "${aff.label}" vanished when sole knower ${deceased.observerTag} died.`,
        position: { ...deceased.position },
      });
    }
  }
}

export function killHuman(
  h: HumanAgent,
  cause: MortalityCause,
  state: WorldState,
  emitEvent: (ev: Omit<ChronicleEvent, 'id'>) => void,
) {
  if (!h.alive) return;
  h.alive = false;
  h.causeOfDeath = cause;
  h.deathSimSeconds = state.env.simSeconds;

  if (h.carriedItemId) {
    const dropped = state.items.find((i) => i.id === h.carriedItemId);
    if (dropped) dropped.carriedById = null;
    h.carriedItemId = null;
  }

  // Update genealogy & permanent mortality ledger
  const genEntry = state.genealogy.find((g) => g.id === h.id);
  if (genEntry) {
    genEntry.deathSimSeconds = state.env.simSeconds;
    genEntry.deathBioAgeYears = Number(h.bioAgeYears.toFixed(2));
    genEntry.causeOfDeath = cause;
  }
  state.mortalityLedger.push({
    id: `mort_${h.id}_${Math.floor(state.env.simSeconds)}`,
    entityId: h.id,
    species: 'human',
    cause,
    simSeconds: state.env.simSeconds,
    day: state.env.day,
    ageYearsOrDays: Number(h.bioAgeYears.toFixed(2)),
    position: { ...h.position },
    parentIds: h.parentIds,
  });

  // Create decomposing human carcass (nutrients & scavengers)
  state.carcasses.push({
    id: `carcass_${h.id}`,
    sourceId: h.id,
    species: 'human',
    position: { ...h.position },
    massKg: Math.round(58 * h.bodyScale),
    remainingMeatKg: Number((18 * h.bodyScale).toFixed(1)),
    tempC: h.bodyTempC,
    decomposition: 0,
    stage: 'fresh',
    insectActivity: 0,
    ageSeconds: 0,
    nutrientsReturned: 0,
  });

  // Trigger grief & stress in bonded survivors who perceive or later learn of loss
  for (const peer of state.humans) {
    if (!peer.alive || peer.id === h.id) continue;
    const bond = peer.socialBonds[h.id] ?? 0;
    const dist = Math.hypot(peer.position.x - h.position.x, peer.position.z - h.position.z);
    if (bond > 0.25 && dist < 24) {
      peer.drives.grief = Math.min(1, peer.drives.grief + bond * 0.65);
      peer.drives.stress = Math.min(1, peer.drives.stress + bond * 0.45);
      if (peer.caregiverId === h.id) peer.caregiverId = null;
    }
  }

  emitEvent({
    simSeconds: state.env.simSeconds,
    day: state.env.day,
    type: 'mortality',
    subjectId: h.id,
    description: `${h.observerTag} (${h.lifeStage}, ${h.bioAgeYears.toFixed(1)}y) died of ${cause.replace('_', ' ')}.`,
    position: { ...h.position },
  });
  auditKnowledgeLoss(h, state, emitEvent);
}

function syncCarriedItemPosition(h: HumanAgent, items: WorldItem[]) {
  if (!h.carriedItemId) return;
  const item = items.find((i) => i.id === h.carriedItemId);
  if (!item) {
    h.carriedItemId = null;
    return;
  }
  item.position.x = h.position.x + Math.sin(h.heading) * 0.32 * h.bodyScale;
  item.position.y = h.position.y + 0.88 * h.bodyScale;
  item.position.z = h.position.z + Math.cos(h.heading) * 0.32 * h.bodyScale;
}

export function stepHumans(
  state: WorldState,
  dt: number,
  rng: SeededRNG,
  emitEvent: (ev: Omit<ChronicleEvent, 'id'>) => void,
): void {
  const { humans, animals, flora, items, fires, carcasses, env, hydrology } = state;

  for (const h of humans) {
    if (!h.alive) continue;

    // 1. Aging & life stage transition
    h.ageSeconds += dt;
    h.bioAgeYears = h.ageSeconds / BIO_YEAR_SECONDS;
    const stageInfo = computeHumanLifeStage(h.bioAgeYears);
    h.lifeStage = stageInfo.lifeStage;
    h.bodyScale = stageInfo.bodyScale;
    h.reproCooldownSec = Math.max(0, h.reproCooldownSec - dt);

    // 2. Physiology, nutrition, sleep, injuries, infection & senescence
    const hydro = sampleHydrologyAt(hydrology, h.position.x, h.position.z);
    const caveShelter = computeCaveShelterAt(h.position);
    const shelterCover = Math.min(1, caveShelter + hydro.canopyCover * 0.45);
    h.inShelter = caveShelter > 0.45;

    const activityBurn =
      h.currentAction === 'fleeing' || h.currentAction === 'defending'
        ? 1.55
        : h.currentAction === 'sleeping' || h.currentAction === 'resting'
          ? 0.55
          : 1.0;
    const pregnantBurn = h.pregnant ? 1.25 : 1.0;
    const ageMetab = h.lifeStage === 'newborn' || h.lifeStage === 'infant' ? 1.15 : h.lifeStage === 'elderly' ? 0.85 : 1.0;

    // Calibrated so starvation ~4.5 sim-days, dehydration ~2.3 sim-days
    h.drives.hunger = Math.min(1, h.drives.hunger + dt * 0.00165 * h.genes.metabolicEfficiency * activityBurn * pregnantBurn * ageMetab);
    h.drives.thirst = Math.min(1, h.drives.thirst + dt * 0.00215 * h.genes.metabolicEfficiency * activityBurn);
    h.drives.energyCalories = Math.max(0, Math.min(1, 1 - h.drives.hunger * 0.78 - h.condition.illnessSeverity * 0.2));

    // Circadian sleep pressure & muscular fatigue
    const nightSleepPush = env.solarIntensity < 0.12 ? 1.45 : 0.85;
    if (h.currentAction === 'sleeping') {
      h.drives.sleepPressure = Math.max(0, h.drives.sleepPressure - dt * 0.015);
      h.drives.fatigue = Math.max(0, h.drives.fatigue - dt * 0.025);
    } else if (h.currentAction === 'resting') {
      h.drives.sleepPressure = Math.min(1, h.drives.sleepPressure + dt * 0.0012 * nightSleepPush);
      h.drives.fatigue = Math.max(0, h.drives.fatigue - dt * 0.018);
    } else {
      h.drives.sleepPressure = Math.min(1, h.drives.sleepPressure + dt * 0.0028 * nightSleepPush);
      const mudFatigue = 1 + hydro.mudFactor * 0.45;
      const moveIntensity = Math.hypot(h.velocity.x, h.velocity.z) > 0.3 ? 1.25 : 0.55;
      h.drives.fatigue = Math.min(1, h.drives.fatigue + dt * 0.002 * moveIntensity * mudFatigue);
    }

    // Wetness & thermal balance
    const rainSoak = env.rainIntensity * (1 - shelterCover) * 0.08;
    const nearFire = fires.some((f) => Math.hypot(f.position.x - h.position.x, f.position.z - h.position.z) < 4.5);
    const dryRate = (0.012 + (nearFire ? 0.08 : 0) + env.solarIntensity * 0.03 + env.windSpeedMs * 0.006) * (1 - env.rainIntensity * (1 - shelterCover));
    h.condition.wetness = Math.max(0, Math.min(1, h.condition.wetness + (rainSoak - dryRate) * dt));

    const localTempC = computeRadiantTempAt(h.position, env, fires);
    const wetChill = h.condition.wetness * (8.5 + env.windSpeedMs * 0.65);
    const windChill = env.windSpeedMs * 0.35 * (1 - shelterCover);
    const metabolicWarmth = (1 - h.drives.hunger * 0.7) * (1 - h.drives.fatigue * 0.35) * (5.8 + h.genes.coldTolerance * 5.2);
    const effectiveTempC = localTempC + metabolicWarmth - wetChill - windChill;
    const ageThermalVuln = h.lifeStage === 'newborn' || h.lifeStage === 'elderly' ? 1.45 : 1.0;
    const tempDelta = effectiveTempC < 14 ? (effectiveTempC - 14) * 0.0065 * ageThermalVuln : (effectiveTempC - 26) * 0.002;
    const feverOffset = h.condition.infectionSeverity * 2.2 + h.condition.illnessSeverity * 1.4;
    const homeo = (37.0 + feverOffset - h.bodyTempC) * 0.055;
    h.bodyTempC = Math.max(30.5, Math.min(41.2, h.bodyTempC + (tempDelta + homeo) * dt));
    h.drives.warmth = Math.max(0, Math.min(1, (localTempC - wetChill - windChill + 6) / 42));

    // Injuries, bleeding & wound infection
    let totalBleed = 0;
    let totalImpair = 0;
    for (let j = h.condition.injuries.length - 1; j >= 0; j--) {
      const inj = h.condition.injuries[j];
      totalBleed += inj.bleedingRate;
      totalImpair += inj.severity * 0.5;
      // Rest & high immune resilience heal wounds; wetness & dirt raise infection risk
      const healFactor = (h.currentAction === 'sleeping' || h.currentAction === 'resting' ? 1.8 : 0.7) * h.genes.immuneResilience;
      inj.bleedingRate = Math.max(0, inj.bleedingRate - dt * 0.00025 * healFactor);
      inj.severity = Math.max(0, inj.severity - dt * 0.0004 * healFactor);
      if (!inj.infected && inj.infectionRisk > 0.15 && h.condition.illnessSeverity < 0.8 && rng.next() < dt * 0.0015 * inj.infectionRisk * (1.2 - h.genes.immuneResilience)) {
        inj.infected = true;
      }
      if (inj.infected) {
        h.condition.infectionSeverity = Math.min(1, h.condition.infectionSeverity + dt * 0.0012 * (1.25 - h.genes.immuneResilience));
      }
      if (inj.severity <= 0.02) {
        h.condition.injuries.splice(j, 1);
      }
    }
    if (h.condition.injuries.length === 0) {
      h.condition.infectionSeverity = Math.max(0, h.condition.infectionSeverity - dt * 0.0015 * h.genes.immuneResilience);
    }
    h.condition.illnessSeverity = Math.max(0, h.condition.illnessSeverity - dt * 0.0012 * h.genes.immuneResilience);
    h.condition.movementImpairment = Math.min(0.75, totalImpair + h.condition.illnessSeverity * 0.35 + h.drives.fatigue * 0.2);

    // Emotion decay & social loneliness
    h.drives.pain = Math.min(1, Math.max(0, totalImpair * 0.7 + h.drives.pain - dt * 0.018));
    h.drives.fear = Math.max(0, h.drives.fear - dt * 0.055);
    h.drives.stress = Math.max(0, h.drives.stress - dt * 0.018 + h.drives.fear * 0.04 * dt);
    h.drives.grief = Math.max(0, h.drives.grief - dt * 0.0025);
    h.drives.curiosity = Math.min(1, h.drives.curiosity + dt * 0.007 * h.genes.curiosity);
    h.drives.comfort = Math.max(0, Math.min(1, 1 - h.drives.pain * 0.5 - h.drives.hunger * 0.3 - (h.condition.wetness * 0.4) - h.drives.fear * 0.5));

    // Senescence & natural health loss
    const senescence = h.bioAgeYears > h.maxLifespanYears ? Math.min(1, (h.bioAgeYears - h.maxLifespanYears) / 8 + 0.12) : 0;
    let healthDelta = -totalBleed - h.condition.infectionSeverity * 0.0026 - h.condition.illnessSeverity * 0.0018 - senescence * 0.0065;
    if (h.drives.hunger > 0.94) healthDelta -= 0.0075;
    if (h.drives.thirst > 0.94) healthDelta -= 0.011;
    if (h.bodyTempC < 33.4) healthDelta -= 0.008;
    if (h.drives.hunger < 0.65 && h.drives.thirst < 0.65 && h.bodyTempC >= 35.2 && totalBleed < 0.0005 && senescence === 0 && h.condition.infectionSeverity < 0.2) {
      healthDelta += 0.0032 * h.genes.immuneResilience * (h.currentAction === 'sleeping' ? 1.5 : 1.0);
    }
    h.drives.health = Math.max(0, Math.min(1, h.drives.health + healthDelta * dt));

    // Check death with explicit non-arbitrary cause
    if (h.drives.health <= 0) {
      let cause: MortalityCause = 'injury';
      if (senescence > 0 && h.drives.hunger < 0.85 && h.drives.thirst < 0.85 && totalBleed < 0.002) cause = 'old_age';
      else if (h.drives.thirst >= 0.92) cause = 'dehydration';
      else if (h.bodyTempC < 33.6) cause = 'hypothermia';
      else if (h.drives.hunger >= 0.92) cause = 'starvation';
      else if (h.condition.infectionSeverity >= 0.35) cause = 'infection';
      else if (h.condition.illnessSeverity >= 0.35) cause = 'disease';
      else if (h.condition.injuries.some((inj) => inj.kind === 'bite_wound')) cause = 'predation';
      else if (h.condition.injuries.some((inj) => inj.kind === 'childbirth_trauma')) cause = 'childbirth';
      killHuman(h, cause, state, emitEvent);
      continue;
    }

    // 3. Memory decay, working memory expiry & knowledge forgetting (spatial landmarks last longer than ephemeral crumbs)
    for (let m = h.memories.length - 1; m >= 0; m--) {
      const decay = h.memories[m].category === 'water' || h.memories[m].category === 'shelter' ? 0.00018 : 0.00075;
      h.memories[m].strength -= dt * decay;
      h.memories[m].uncertainty = Math.min(1, h.memories[m].uncertainty + dt * decay * 0.75);
      if (h.memories[m].strength <= 0.04) h.memories.splice(m, 1);
    }
    for (let w = h.workingMemory.length - 1; w >= 0; w--) {
      if (env.simSeconds - h.workingMemory[w].lastSeenSimSec > 18) {
        h.workingMemory.splice(w, 1);
      }
    }
    for (const key of Object.keys(h.affordances)) {
      const aff = h.affordances[key];
      const idleSec = env.simSeconds - aff.lastReinforcedSimSec;
      if (idleSec > 240 && aff.confidence < 0.72) {
        aff.confidence -= dt * 0.0014;
        if (aff.confidence <= 0.05) delete h.affordances[key];
      }
    }

    // 4. BOUNDED SENSORY PERCEPTION (FOV + light + terrain/obstacle occlusion + hearing + wind smell)
    const baseVisionR = 16 * h.genes.sensoryAcuity;
    const eyeH = Math.max(0.45, 1.48 * h.bodyScale);
    const fovHalf = Math.PI * 0.65; // ~234 deg total active scan w/ head movement
    const perceivedIds: string[] = [];

    const visibleWolves: typeof animals = [];
    let smelledWolf: typeof animals[number] | null = null;
    for (const a of animals) {
      if (!a.alive) continue;
      if (a.species === 'wolf') {
        const sight = evaluateLineOfSight(h.position, h.heading, a.position, baseVisionR, fovHalf, state, true, eyeH);
        const sound = computeSoundStrength(a.position, h.position, 14 * h.genes.sensoryAcuity, a.huntStage === 'chase' || a.huntStage === 'attack' ? 0.9 : 0.45, state);
        const scent = computeScentStrength(a.position, h.position, env.windAngleRad, env.windSpeedMs);
        if (sight.visible) {
          visibleWolves.push(a);
          perceivedIds.push(a.id);
          h.workingMemory.unshift({
            entityId: a.id,
            kind: 'predator',
            position: { ...a.position },
            lastSeenSimSec: env.simSeconds,
            salience: Math.min(1, sight.clarity + 0.25),
            sensoryChannel: 'vision',
          });
        } else if (sound > 0.28) {
          perceivedIds.push(a.id);
          h.workingMemory.unshift({
            entityId: a.id,
            kind: 'predator',
            position: { ...a.position },
            lastSeenSimSec: env.simSeconds,
            salience: sound,
            sensoryChannel: 'hearing',
          });
        } else if (scent > 0.35 && !smelledWolf) {
          smelledWolf = a;
        }
      }
    }
    if (h.workingMemory.length > 12) h.workingMemory.length = 12;

    const maxPeerR2 = (baseVisionR * 1.3) ** 2;
    const visiblePeers: HumanAgent[] = [];
    for (const peer of humans) {
      if (!peer.alive || peer.id === h.id) continue;
      const pdx = peer.position.x - h.position.x;
      const pdz = peer.position.z - h.position.z;
      if (pdx * pdx + pdz * pdz > maxPeerR2) continue;
      const sight = evaluateLineOfSight(h.position, h.heading, peer.position, baseVisionR, fovHalf, state, false, eyeH);
      if (sight.visible) {
        visiblePeers.push(peer);
        perceivedIds.push(peer.id);
      }
    }
    h.drives.loneliness = Math.min(
      1,
      Math.max(0, h.drives.loneliness + (visiblePeers.length === 0 ? 0.0025 : -0.008 * visiblePeers.length) * dt),
    );

    const visR2 = baseVisionR * baseVisionR;
    const nearbyItemCandidates: WorldItem[] = [];
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      if (it.carriedById) continue;
      const idx = it.position.x - h.position.x;
      const idz = it.position.z - h.position.z;
      if (idx * idx + idz * idz <= visR2) {
        nearbyItemCandidates.push(it);
        if (nearbyItemCandidates.length >= 14) break;
      }
    }
    const nearbyItems = nearbyItemCandidates.filter(
      (it) => evaluateLineOfSight(h.position, h.heading, it.position, baseVisionR, Math.PI * 0.9, state, false, eyeH).visible,
    );
    const nearbyFlora = flora.filter((f) => {
      if (f.dead) return false;
      const fdx = f.position.x - h.position.x;
      const fdz = f.position.z - h.position.z;
      return fdx * fdx + fdz * fdz <= visR2;
    });
    const nearbyFires = fires.filter((f) => {
      const sight = evaluateLineOfSight(h.position, h.heading, f.position, baseVisionR * 1.4, Math.PI, state, false, eyeH);
      return sight.visible;
    });
    const nearbyCarcasses = carcasses.filter(
      (c) => c.remainingMeatKg > 0.2 && Math.hypot(c.position.x - h.position.x, c.position.z - h.position.z) <= baseVisionR,
    );

    for (const it of nearbyItems.slice(0, 5)) perceivedIds.push(it.id);
    for (const f of nearbyFlora.slice(0, 4)) perceivedIds.push(f.id);
    for (const fire of nearbyFires) perceivedIds.push(fire.id);
    h.perceivedEntityIds = perceivedIds;

    // Update caregiver attachment & dependent survival
    if (h.lifeStage === 'newborn' || h.lifeStage === 'infant') {
      const caregiver =
        (h.caregiverId ? humans.find((c) => c.id === h.caregiverId && c.alive) : null) ??
        visiblePeers.find((p) => p.lifeStage === 'adult' || p.lifeStage === 'older_adult');
      if (caregiver) h.caregiverId = caregiver.id;

      h.currentAction = 'seeking_care';
      h.fearResponse = visibleWolves.length > 0 ? 'freeze' : 'none';
      if (caregiver) {
        const d = Math.hypot(caregiver.position.x - h.position.x, caregiver.position.z - h.position.z);
        if (d > 1.2) {
          stepKinematicAgent(h, caregiver.position, stageInfo.maxSpeedMs, dt, state, 0.22);
        } else {
          h.velocity.x = 0;
          h.velocity.z = 0;
          // Warmth shared by close body contact with caregiver
          h.bodyTempC += (36.8 - h.bodyTempC) * Math.min(1, dt * 0.08);
          // Nursing / caregiver feeding when caregiver isn't starving or fleeing
          if ((h.drives.hunger > 0.35 || h.drives.thirst > 0.35) && caregiver.drives.hunger < 0.8 && caregiver.currentAction !== 'fleeing') {
            caregiver.currentAction = 'nursing_infant';
            h.drives.hunger = Math.max(0.08, h.drives.hunger - dt * 0.14);
            h.drives.thirst = Math.max(0.08, h.drives.thirst - dt * 0.16);
            caregiver.drives.hunger = Math.min(1, caregiver.drives.hunger + dt * 0.025);
            h.drives.comfort = Math.min(1, h.drives.comfort + dt * 0.1);
          }
        }
      } else {
        // Abandoned newborn cries for help; high distress!
        h.drives.stress = Math.min(1, h.drives.stress + dt * 0.02);
        if (rng.next() < dt * 0.45) emitVocalSignal(h, 'care_need', state, rng, emitEvent, 0.85);
      }
      continue;
    }

    // 5. MULTI-RESPONSE FEAR & THREAT EVALUATION (only from perceived evidence!)
    const activeThreatMem = h.workingMemory.find((wm) => wm.kind === 'predator');
    const primaryWolf = visibleWolves[0] ?? null;
    const threatPos = primaryWolf?.position ?? activeThreatMem?.position ?? smelledWolf?.position ?? null;
    const hasHardThreatEvidence = primaryWolf !== null || (activeThreatMem !== undefined && activeThreatMem.salience > 0.35);

    if (hasHardThreatEvidence && threatPos) {
      const dist = Math.hypot(threatPos.x - h.position.x, threatPos.z - h.position.z);
      const alliedAdults = visiblePeers.filter((p) => p.lifeStage === 'adult' || p.lifeStage === 'adolescent').length;
      const hasDependentNear = visiblePeers.some(
        (p) => (p.lifeStage === 'newborn' || p.lifeStage === 'infant') && (h.offspringIds.includes(p.id) || h.id === p.caregiverId),
      );
      const carried = h.carriedItemId ? items.find((i) => i.id === h.carriedItemId) : null;
      const hasWeapon = carried && (carried.kind === 'sharp_flake' || carried.kind === 'dry_stick' || carried.kind === 'granite_cobble');
      const threatLoad = Math.max(0, 1 - dist / 16) * (0.65 + h.genes.fearSensitivity * 0.65) - alliedAdults * 0.14;

      h.drives.fear = Math.min(1, h.drives.fear + dt * (0.35 + threatLoad * 0.4));
      h.drives.stress = Math.min(1, h.drives.stress + dt * 0.25);
      recordMemory(h, env.simSeconds, 'Encountered predator threat nearby.', 'hazard', -0.9, threatPos, primaryWolf?.id);
      reinforceAffordance(h, 'avoid:wolf', 'Predator Threat Avoidance', -0.85, state, rng, emitEvent);

      if (rng.next() < dt * 0.65) {
        emitVocalSignal(h, 'predator_danger', state, rng, emitEvent, 1.0);
      }

      // Select distinct behavioral fear response!
      let chosenFear: FearResponseType = 'flee';
      if (hasDependentNear && h.genes.strength + (hasWeapon ? 0.25 : 0) > h.genes.fearSensitivity * 0.85) {
        chosenFear = 'defend';
      } else if (dist > 9 && h.drives.fear > 0.7 && h.genes.fearSensitivity > 0.72 && rng.next() < 0.35) {
        chosenFear = 'freeze';
      } else if (caveShelter > 0.2 || (h.inShelter && dist > 4.5)) {
        chosenFear = 'hide';
      }

      h.fearResponse = chosenFear;
      if (chosenFear === 'freeze' || chosenFear === 'hide') {
        h.currentAction = chosenFear === 'freeze' ? 'freezing' : 'hiding';
        h.velocity.x = 0;
        h.velocity.z = 0;
        syncCarriedItemPosition(h, items);
        continue;
      } else if (chosenFear === 'defend' && primaryWolf) {
        h.currentAction = 'defending';
        h.drives.aggression = Math.min(1, h.drives.aggression + dt * 0.3);
        const dWolf = stepKinematicAgent(h, primaryWolf.position, stageInfo.maxSpeedMs * 1.1, dt, state, 0.35 * h.bodyScale);
        if (dWolf < 1.55) {
          // Brave defense can wound or intimidate wolf!
          const blow = (0.14 + (hasWeapon ? 0.24 : 0)) * h.genes.strength * dt * 2.2;
          primaryWolf.health -= blow;
          primaryWolf.injuryLevel = Math.min(1, primaryWolf.injuryLevel + blow * 0.6);
          primaryWolf.fear = Math.min(1, primaryWolf.fear + 0.45 * dt);
        }
        syncCarriedItemPosition(h, items);
        continue;
      } else {
        h.currentAction = 'fleeing';
        const dx = h.position.x - threatPos.x;
        const dz = h.position.z - threatPos.z;
        // Panic under high stress adds slight poor-decision deviation; steer inward if near steep perimeter rim
        const panicJitter = h.drives.stress > 0.75 ? (rng.next() - 0.5) * 0.65 : 0;
        let fleeAngle = Math.atan2(dx, dz) + panicJitter;
        const radialDist = Math.hypot(h.position.x, h.position.z);
        if (radialDist > 45) {
          const toCenterAngle = Math.atan2(-h.position.x, -h.position.z);
          fleeAngle = toCenterAngle + (rng.next() - 0.5) * 0.9;
        }
        const fleeTarget: Vec3 = {
          x: Math.max(-48, Math.min(48, h.position.x + Math.sin(fleeAngle) * 14)),
          y: h.position.y,
          z: Math.max(-48, Math.min(48, h.position.z + Math.cos(fleeAngle) * 14)),
        };
        const fleeSpeed = stageInfo.maxSpeedMs * 1.52 * (1 - h.condition.movementImpairment * 0.6);
        stepKinematicAgent(h, fleeTarget, fleeSpeed, dt, state, 0.35 * h.bodyScale);
        h.gaitPhase += dt * fleeSpeed * 3.1;
        syncCarriedItemPosition(h, items);
        continue;
      }
    } else if (smelledWolf) {
      // Faint wind-carried predator scent raises vigilance/fear cautiously without knowing exact visual position
      h.drives.fear = Math.min(0.45, h.drives.fear + dt * 0.08);
      h.drives.stress = Math.min(0.5, h.drives.stress + dt * 0.06);
      h.fearResponse = 'startle';
    } else {
      h.fearResponse = 'none';
    }

    // 6. UTILITY-BASED ACTION EVALUATION (No rigid fixed script; driven by needs, emotions, perception & memories!)
    const carried = h.carriedItemId ? items.find((i) => i.id === h.carriedItemId) : null;
    const isNight = env.solarIntensity < 0.14;
    const badWeather = env.rainIntensity > 0.35 || env.windSpeedMs > 6.5;

    // Candidate water points: perceived river/pond OR puddle OR recalled water memory (scanned when thirsty)
    let perceivedWater: Vec3 | null = null;
    let waterContam = 0;
    if (!env.waterFrozen && h.drives.thirst > 0.25) {
      const waterSightR = baseVisionR * 1.45;
      let bestWD = Infinity;
      for (let ang = 0; ang < Math.PI * 2; ang += Math.PI / 4) {
        for (let d = 2; d <= waterSightR; d += 3.5) {
          const tx = h.position.x + Math.cos(ang) * d;
          const tz = h.position.z + Math.sin(ang) * d;
          const gy = sampleGroundHeight(tx, tz, env.seed);
          const thydro = sampleHydrologyAt(hydrology, tx, tz);
          if (gy < env.waterLevelY + 0.1 || thydro.surfaceWaterMm >= 2.2) {
            if (d < bestWD) {
              bestWD = d;
              perceivedWater = { x: tx, y: Math.max(gy, env.waterLevelY), z: tz };
              waterContam = thydro.waterContamination;
            }
          }
        }
      }
    }
    const rememberedWater = h.memories.find((m) => m.category === 'water' && m.strength > 0.12);

    // Score available actions via expected utility
    const scores: Partial<Record<HumanActionType, number>> = {
      sleeping: h.drives.sleepPressure * (isNight ? 1.35 : 0.72) + (h.condition.injuries.length > 0 ? 0.2 : 0),
      resting: h.drives.fatigue * 0.95 + h.condition.movementImpairment * 0.5,
      seeking_shelter:
        (badWeather && !h.inShelter ? (env.rainIntensity * 0.85 + (1 - h.drives.warmth) * 0.55) : 0) +
        (h.affordances['shelter:cave_or_canopy']?.confidence ?? 0) * (badWeather ? 0.25 : 0),
      warming_at_fire:
        nearbyFires.length > 0
          ? Math.max(0, 0.55 - h.drives.warmth) * 1.9 + h.condition.wetness * 0.55
          : 0,
      drinking:
        h.drives.thirst * (h.drives.thirst > 0.75 ? 1.55 : 1.32) * (perceivedWater ? 1.15 : rememberedWater ? 0.95 : 0.65),
      eating:
        carried && (carried.kind === 'berry_cluster' || carried.kind === 'edible_root' || carried.kind === 'raw_meat' || carried.kind === 'toxic_mushroom')
          ? h.drives.hunger * 1.55 + 0.12
          : 0,
      foraging: h.drives.hunger * (h.drives.hunger > 0.7 ? 1.42 : 1.18),
      nursing_infant:
        visiblePeers.some((p) => (p.lifeStage === 'newborn' || p.lifeStage === 'infant') && (p.drives.hunger > 0.5 || p.bodyTempC < 35.8))
          ? 0.95
          : 0,
      butchering:
        stageInfo.canCraft &&
        nearbyCarcasses.length > 0 &&
        h.drives.hunger < 0.85 &&
        !nearbyItems.some((it) => it.kind === 'raw_meat') &&
        (h.drives.hunger > 0.35 || h.drives.curiosity > 0.5)
          ? 0.42 + (carried?.kind === 'sharp_flake' || carried?.kind === 'bone_shard' ? 0.28 : 0.04) + h.drives.hunger * 0.32
          : 0,
      striking_stones:
        stageInfo.canCraft &&
        h.drives.hunger < 0.72 &&
        h.drives.thirst < 0.72 &&
        carried &&
        (carried.kind === 'flint_nodule' || carried.kind === 'granite_cobble' || carried.kind === 'sandstone') &&
        nearbyItems.some((it) => it.id !== carried.id && (it.kind === 'granite_cobble' || it.kind === 'flint_nodule'))
          ? h.drives.curiosity * 0.72 * (1 - h.drives.hunger * 0.4)
          : 0,
      rubbing_sticks:
        stageInfo.canCraft &&
        h.drives.hunger < 0.78 &&
        h.drives.thirst < 0.78 &&
        carried?.kind === 'dry_stick' &&
        nearbyItems.some((it) => it.kind === 'dry_tinder')
          ? (h.drives.curiosity * 0.68 + Math.max(0, 0.5 - h.drives.warmth) * 0.65) * (1 - env.rainIntensity * 0.5)
          : 0,
      picking_up:
        stageInfo.canCraft && !carried && nearbyItems.length > 0 && h.drives.hunger < 0.72 && h.drives.thirst < 0.72
          ? h.drives.curiosity * 0.62
          : 0,
      wandering: 0.25 + h.drives.curiosity * 0.22 + h.drives.loneliness * 0.35,
    };

    // Hysteresis bonus for continuing sleep until rested
    if (h.currentAction === 'sleeping' && h.drives.sleepPressure > 0.18) {
      scores.sleeping = (scores.sleeping ?? 0) + 0.35;
    }

    // Pick top valid utility action (with tiny individual jitter so behavior isn't robotic)
    let chosenAction: HumanActionType = 'wandering';
    let bestScore = -1;
    for (const [act, rawScore] of Object.entries(scores) as [HumanActionType, number][]) {
      const score = rawScore + (rng.next() - 0.5) * 0.04;
      if (score > bestScore) {
        bestScore = score;
        chosenAction = act;
      }
    }

    const walkSpeed = stageInfo.maxSpeedMs * (1 - h.condition.movementImpairment * 0.55);

    if (chosenAction === 'sleeping' || chosenAction === 'resting') {
      h.currentAction = chosenAction;
      h.velocity.x = 0;
      h.velocity.z = 0;
      syncCarriedItemPosition(h, items);
      continue;
    }

    if (chosenAction === 'seeking_shelter') {
      h.currentAction = 'seeking_shelter';
      // Seek nearest dense tree canopy or remembered shelter or northern cave alcove if known/perceived
      const knownShelter = h.memories.find((m) => m.category === 'shelter');
      const nearbyTree = nearbyFlora.find((f) => f.kind === 'oak_tree' || f.kind === 'pine_tree');
      const shelterTarget =
        Math.hypot(h.position.x - CAVE_ALCOVE.x, h.position.z - CAVE_ALCOVE.z) < 28 || knownShelter
          ? (knownShelter?.location ?? { x: CAVE_ALCOVE.x, y: sampleGroundHeight(CAVE_ALCOVE.x, CAVE_ALCOVE.z, env.seed), z: CAVE_ALCOVE.z })
          : nearbyTree?.position;
      if (shelterTarget) {
        const d = stepKinematicAgent(h, shelterTarget, walkSpeed, dt, state, 0.34 * h.bodyScale);
        h.gaitPhase += dt * walkSpeed * 3;
        if (d < 2.2) {
          h.velocity.x = 0;
          h.velocity.z = 0;
          if (env.rainIntensity > 0.25) {
            const aff = reinforceAffordance(h, 'shelter:cave_or_canopy', 'Overhead Shelter Protection', 0.72, state, rng, emitEvent);
            if (aff.trials === 1) {
              recordMemory(h, env.simSeconds, 'Found dry cover out of cold wind and rain.', 'shelter', 0.8);
              emitVocalSignal(h, 'shelter_cover', state, rng, emitEvent);
            }
          }
        }
        syncCarriedItemPosition(h, items);
        continue;
      }
    }

    if (chosenAction === 'warming_at_fire' && nearbyFires.length > 0) {
      h.currentAction = 'warming_at_fire';
      const fire = nearbyFires[0];
      const d = stepKinematicAgent(h, fire.position, walkSpeed, dt, state, 0.34 * h.bodyScale);
      h.gaitPhase += dt * walkSpeed * 3;
      if (d < 2.2) {
        h.velocity.x = 0;
        h.velocity.z = 0;
        const aff = reinforceAffordance(h, 'approach:hearth_fire', 'Radiant Hearth Warmth', 0.78, state, rng, emitEvent);
        if (aff.trials === 1) {
          recordMemory(h, env.simSeconds, 'Felt comforting warmth beside glowing embers.', 'thermal', 0.82);
          emitVocalSignal(h, 'warmth_fire', state, rng, emitEvent);
        }
      }
      syncCarriedItemPosition(h, items);
      continue;
    }

    if (chosenAction === 'drinking') {
      h.currentAction = 'drinking';
      const waterDest = perceivedWater ?? rememberedWater?.location;
      if (waterDest) {
        const d = stepKinematicAgent(h, waterDest, walkSpeed * 1.05, dt, state, 0.34 * h.bodyScale, true);
        h.gaitPhase += dt * walkSpeed * 3;
        if (
          d < 2.6 ||
          sampleGroundHeight(h.position.x, h.position.z, env.seed) <= env.waterLevelY + 0.38 ||
          hydro.surfaceWaterMm >= 1.8
        ) {
          h.drives.thirst = Math.max(0, h.drives.thirst - dt * 0.55);
          if (waterContam > 0.28 && rng.next() < dt * waterContam * 0.65 * (1.2 - h.genes.immuneResilience)) {
            h.condition.illnessSeverity = Math.min(1, h.condition.illnessSeverity + 0.22);
            recordMemory(h, env.simSeconds, 'Foul-tasting stagnant water caused stomach sickness.', 'water', -0.5, waterDest);
          } else {
            recordMemory(h, env.simSeconds, 'Cool surface water relieved thirst.', 'water', 0.85, waterDest);
            const aff = reinforceAffordance(h, 'drink:water', 'Surface Water Hydration', 0.85, state, rng, emitEvent);
            if (aff.trials === 1) emitVocalSignal(h, 'water_source', state, rng, emitEvent);
          }
        } else if (Math.hypot(h.velocity.x, h.velocity.z) < 0.08) {
          // If blocked from a stale water point, forget it and explore for an accessible bank
          h.actionTargetPos = null;
        }
        syncCarriedItemPosition(h, items);
        continue;
      } else {
        // Explore within valley basin (<46m) favoring lower ground to find river/pond or puddles
        const stalled = Math.hypot(h.velocity.x, h.velocity.z) < 0.08;
        if (
          !h.actionTargetPos ||
          Math.hypot(h.actionTargetPos.x - h.position.x, h.actionTargetPos.z - h.position.z) < 2.2 ||
          (stalled && rng.next() < dt * 0.8)
        ) {
          let bestExplore: Vec3 | null = null;
          let lowestH = Infinity;
          for (let ang = 0; ang < Math.PI * 2; ang += Math.PI / 4) {
            const sx = h.position.x + Math.cos(ang) * 20;
            const sz = h.position.z + Math.sin(ang) * 20;
            if (Math.hypot(sx, sz) > 46) continue;
            const sy = sampleGroundHeight(sx, sz, env.seed);
            if (sy < lowestH) {
              lowestH = sy;
              bestExplore = { x: sx, y: sy, z: sz };
            }
          }
          h.actionTargetPos = bestExplore ?? {
            x: rng.range(-32, 32),
            y: h.position.y,
            z: rng.range(-32, 32),
          };
        }
        stepKinematicAgent(h, h.actionTargetPos, walkSpeed * 1.08, dt, state, 0.34 * h.bodyScale, true);
        h.gaitPhase += dt * walkSpeed * 3;
        syncCarriedItemPosition(h, items);
        continue;
      }
    }

    if (chosenAction === 'eating' && carried) {
      const eatKey: DiscoveryTargetKey = `eat:${carried.kind}`;
      const known = h.affordances[eatKey];
      if (!known || known.valence > -0.25 || h.drives.hunger > 0.88) {
        h.currentAction = 'eating';
        const spec = MATERIAL_SPECS[carried.kind];
        const netValence = spec.nutrition - spec.toxicity * 1.4;
        h.drives.hunger = Math.max(0, h.drives.hunger - spec.nutrition);
        h.drives.thirst = Math.max(0, h.drives.thirst - spec.hydration);
        h.condition.nutritionBalance = Math.min(1, h.condition.nutritionBalance + spec.nutrition * 0.25);
        if (spec.toxicity > 0.2) {
          h.drives.pain = Math.min(1, h.drives.pain + spec.toxicity * 0.65);
          h.condition.illnessSeverity = Math.min(1, h.condition.illnessSeverity + spec.toxicity * 0.32);
          recordMemory(h, env.simSeconds, `Ingesting ${spec.label} caused nausea and fever.`, 'toxicity', -0.85);
          emitVocalSignal(h, 'toxic_hazard', state, rng, emitEvent);
        } else {
          recordMemory(h, env.simSeconds, `Eating ${spec.label} restored strength.`, 'nutrition', 0.78);
          emitVocalSignal(h, 'edible_food', state, rng, emitEvent);
        }
        reinforceAffordance(h, eatKey, `Consume ${spec.label}`, netValence, state, rng, emitEvent);
        const idx = items.indexOf(carried);
        if (idx >= 0) items.splice(idx, 1);
        h.carriedItemId = null;
        continue;
      }
    }

    if (chosenAction === 'foraging') {
      const bush = nearbyFlora.find((f) => {
        if ((f.kind !== 'berry_bush' && f.kind !== 'root_clump' && f.kind !== 'nightshade_patch') || f.fruitCount <= 0) return false;
        const mKey = f.kind === 'nightshade_patch' ? 'eat:toxic_mushroom' : f.kind === 'root_clump' ? 'eat:edible_root' : 'eat:berry_cluster';
        const known = h.affordances[mKey];
        return !known || known.valence > -0.22 || h.drives.hunger > 0.88;
      });
      if (bush) {
        h.currentAction = 'foraging';
        const d = stepKinematicAgent(h, bush.position, walkSpeed, dt, state, 0.34 * h.bodyScale);
        h.gaitPhase += dt * walkSpeed * 3;
        if (d < 1.65) {
          bush.fruitCount--;
          const producedKind: MaterialKind =
            bush.kind === 'nightshade_patch' ? 'toxic_mushroom' : bush.kind === 'root_clump' ? 'edible_root' : 'berry_cluster';
          const spec = MATERIAL_SPECS[producedKind];
          const netValence = spec.nutrition - spec.toxicity * 1.4;
          h.drives.hunger = Math.max(0, h.drives.hunger - spec.nutrition);
          h.drives.thirst = Math.max(0, h.drives.thirst - spec.hydration);
          if (spec.toxicity > 0.2) {
            h.drives.pain = Math.min(1, h.drives.pain + spec.toxicity * 0.65);
            h.condition.illnessSeverity = Math.min(1, h.condition.illnessSeverity + spec.toxicity * 0.32);
            recordMemory(h, env.simSeconds, `Tasting ${spec.label} triggered bitter sickness.`, 'toxicity', -0.85, bush.position);
            emitVocalSignal(h, 'toxic_hazard', state, rng, emitEvent);
          } else {
            recordMemory(h, env.simSeconds, `Foraged ${spec.label} at bush.`, 'nutrition', 0.78, bush.position);
            emitVocalSignal(h, 'edible_food', state, rng, emitEvent);
          }
          reinforceAffordance(h, `eat:${producedKind}`, `Consume ${spec.label}`, netValence, state, rng, emitEvent);
        }
        syncCarriedItemPosition(h, items);
        continue;
      }
      const groundFood = nearbyItems.find((it) => it.kind === 'berry_cluster' || it.kind === 'edible_root' || it.kind === 'raw_meat');
      if (groundFood) {
        h.currentAction = 'foraging';
        const d = stepKinematicAgent(h, groundFood.position, walkSpeed, dt, state, 0.34 * h.bodyScale);
        h.gaitPhase += dt * walkSpeed * 3;
        if (d < 1.35) {
          if (carried) carried.carriedById = null;
          groundFood.carriedById = h.id;
          h.carriedItemId = groundFood.id;
        }
        syncCarriedItemPosition(h, items);
        continue;
      }
      // No ripe flora in current 16m sight: prune stale local nutrition memories and actively search fresh ground
      for (let m = h.memories.length - 1; m >= 0; m--) {
        const mem = h.memories[m];
        if (mem.category === 'nutrition' && Math.hypot(mem.location.x - h.position.x, mem.location.z - h.position.z) < 16) {
          h.memories.splice(m, 1);
        }
      }
      if (!h.actionTargetPos || Math.hypot(h.actionTargetPos.x - h.position.x, h.actionTargetPos.z - h.position.z) < 2.0 || (Math.hypot(h.velocity.x, h.velocity.z) < 0.08 && rng.next() < dt * 0.8)) {
        const towardBasin = Math.hypot(h.position.x, h.position.z) > 36 ? Math.atan2(-h.position.z, -h.position.x) + rng.range(-0.9, 0.9) : rng.range(0, Math.PI * 2);
        h.actionTargetPos = {
          x: Math.max(-42, Math.min(42, h.position.x + Math.cos(towardBasin) * 22)),
          y: h.position.y,
          z: Math.max(-42, Math.min(42, h.position.z + Math.sin(towardBasin) * 22)),
        };
      }
      stepKinematicAgent(h, h.actionTargetPos, walkSpeed, dt, state, 0.34 * h.bodyScale);
      h.gaitPhase += dt * walkSpeed * 3;
      syncCarriedItemPosition(h, items);
      continue;
    }

    if (chosenAction === 'butchering' && nearbyCarcasses.length > 0) {
      const targetCarcass = nearbyCarcasses[0];
      h.currentAction = 'butchering';
      const d = stepKinematicAgent(h, targetCarcass.position, walkSpeed, dt, state, 0.34 * h.bodyScale);
      h.gaitPhase += dt * walkSpeed * 3;
      if (d < 1.65) {
        const harvestedKg = Math.min(targetCarcass.remainingMeatKg, evaluateCarcassButchering(carried?.kind ?? null, h.genes.strength, dt));
        targetCarcass.remainingMeatKg -= harvestedKg;
        h.actionTimer += harvestedKg;
        if (h.actionTimer >= 0.45 && items.length < 220) {
          h.actionTimer = 0;
          const cutMeat: WorldItem = {
            id: `item_cutmeat_${Math.floor(env.simSeconds * 10)}_${items.length}`,
            kind: 'raw_meat',
            position: { x: targetCarcass.position.x + 0.3, y: targetCarcass.position.y + 0.2, z: targetCarcass.position.z },
            velocity: { x: 0, y: 0, z: 0 },
            temperatureC: targetCarcass.tempC,
            wetness: env.rainIntensity * 0.4,
            condition: 1,
            carriedById: null,
            ageSeconds: 0,
          };
          items.push(cutMeat);
          if (h.drives.hunger > 0.45 && (!carried || carried.kind !== 'sharp_flake')) {
            if (carried) carried.carriedById = null;
            cutMeat.carriedById = h.id;
            h.carriedItemId = cutMeat.id;
          }
          if (carried && (carried.kind === 'sharp_flake' || carried.kind === 'bone_shard')) {
            reinforceAffordance(h, 'butcher:carcass', 'Sharp-Edge Carcass Butchering', 0.85, state, rng, emitEvent);
          }
        }
      }
      syncCarriedItemPosition(h, items);
      continue;
    }

    if (chosenAction === 'striking_stones' && carried) {
      const anvil = nearbyItems.find(
        (it) => it.id !== carried.id && (it.kind === 'granite_cobble' || it.kind === 'flint_nodule' || it.kind === 'sandstone'),
      );
      if (anvil) {
        h.currentAction = 'striking_stones';
        const d = stepKinematicAgent(h, anvil.position, walkSpeed * 0.9, dt, state, 0.34 * h.bodyScale);
        h.gaitPhase += dt * walkSpeed * 2.7;
        if (d < 1.45) {
          h.actionTimer += dt;
          if (h.actionTimer >= 1.4) {
            h.actionTimer = 0;
            const strikeSpeed = 4.2 + h.genes.strength * 4.0 + rng.range(0, 1.5);
            const res = evaluateCollisionFracture(carried.kind, anvil.kind, strikeSpeed, rng.next());
            const key: DiscoveryTargetKey = `strike:${carried.kind}+${anvil.kind}`;
            if (res.fractured && res.producedKind === 'sharp_flake') {
              const flake: WorldItem = {
                id: `item_flake_${Math.floor(env.simSeconds * 10)}_${items.length}`,
                kind: 'sharp_flake',
                position: { x: anvil.position.x + rng.range(-0.3, 0.3), y: anvil.position.y + 0.18, z: anvil.position.z + rng.range(-0.3, 0.3) },
                velocity: { x: rng.range(-0.8, 0.8), y: 1.4, z: rng.range(-0.8, 0.8) },
                temperatureC: env.ambientTempC,
                wetness: 0.05,
                condition: 1,
                carriedById: null,
                ageSeconds: 0,
              };
              items.push(flake);
              carried.carriedById = null;
              flake.carriedById = h.id;
              h.carriedItemId = flake.id;
              h.drives.curiosity = Math.max(0.05, h.drives.curiosity - 0.35);
              recordMemory(h, env.simSeconds, `Struck ${MATERIAL_SPECS[carried.kind].label} on ${MATERIAL_SPECS[anvil.kind].label}; created razor flake.`, 'physics', 0.9);
              reinforceAffordance(h, key, 'Stone Percussion Fracture', 0.88, state, rng, emitEvent);
              reinforceAffordance(h, 'use_sharp:sharp_flake', 'Sharp Edge Cutting Tool', 0.82, state, rng, emitEvent);
              emitVocalSignal(h, 'sharp_tool', state, rng, emitEvent);
            } else {
              reinforceAffordance(h, key, `Strike ${MATERIAL_SPECS[carried.kind].label}`, -0.08, state, rng, emitEvent);
              carried.carriedById = null;
              h.carriedItemId = null;
            }
          }
        }
        syncCarriedItemPosition(h, items);
        continue;
      }
    }

    if (chosenAction === 'rubbing_sticks' && carried?.kind === 'dry_stick') {
      const tinder = nearbyItems.find((it) => it.kind === 'dry_tinder');
      if (tinder) {
        h.currentAction = 'rubbing_sticks';
        const d = stepKinematicAgent(h, tinder.position, walkSpeed * 0.9, dt, state, 0.34 * h.bodyScale);
        h.gaitPhase += dt * walkSpeed * 2.7;
        if (d < 1.45) {
          tinder.temperatureC = evaluateFrictionHeating(
            tinder.temperatureC,
            env.ambientTempC,
            env.rainIntensity * (h.inShelter ? 0.1 : 1.0),
            26 + h.genes.strength * 35,
            2.6 + h.genes.strength * 1.4,
            dt,
            Math.max(carried.wetness * 0.5, tinder.wetness),
          );
          h.drives.fatigue = Math.min(1, h.drives.fatigue + dt * 0.02);
          if (tinder.temperatureC >= MATERIAL_SPECS.dry_tinder.ignitionTempC) {
            fires.push({
              id: `fire_${Math.floor(env.simSeconds * 10)}_${fires.length}`,
              position: { x: tinder.position.x, y: sampleGroundHeight(tinder.position.x, tinder.position.z, env.seed), z: tinder.position.z },
              fuelSeconds: 125,
              maxFuelSeconds: 220,
              intensity: 0.72,
              temperatureC: 460,
              createdAtSimSeconds: env.simSeconds,
              creatorId: h.id,
            });
            const tidx = items.indexOf(tinder);
            if (tidx >= 0) items.splice(tidx, 1);
            recordMemory(h, env.simSeconds, 'Sustained dry wood-on-tinder friction produced sparks and fire.', 'thermal', 0.95);
            reinforceAffordance(h, 'rub:dry_stick+dry_tinder', 'Friction Fire Ignition', 0.95, state, rng, emitEvent);
            emitVocalSignal(h, 'warmth_fire', state, rng, emitEvent);
          } else if (tinder.temperatureC > 72 && rng.next() < dt * 0.25) {
            reinforceAffordance(h, 'rub:dry_stick+dry_tinder', 'Friction Heat Generation', 0.35, state, rng, emitEvent);
          }
        }
        syncCarriedItemPosition(h, items);
        continue;
      }
    }

    if (chosenAction === 'picking_up' && !carried) {
      const candidate = nearbyItems.find(
        (it) =>
          it.kind === 'flint_nodule' ||
          it.kind === 'granite_cobble' ||
          it.kind === 'dry_stick' ||
          it.kind === 'dry_tinder' ||
          it.kind === 'sharp_flake',
      );
      if (candidate) {
        h.currentAction = 'picking_up';
        const d = stepKinematicAgent(h, candidate.position, walkSpeed, dt, state, 0.34 * h.bodyScale);
        h.gaitPhase += dt * walkSpeed * 3;
        if (d < 1.25) {
          candidate.carriedById = h.id;
          h.carriedItemId = candidate.id;
          h.drives.curiosity = Math.max(0.1, h.drives.curiosity - 0.12);
        }
        syncCarriedItemPosition(h, items);
        continue;
      }
    }

    // Default exploratory wandering (guided toward hungry/memory leads or social attachment, never teleporting)
    h.currentAction = 'wandering';
    if (!h.actionTargetPos || Math.hypot(h.actionTargetPos.x - h.position.x, h.actionTargetPos.z - h.position.z) < 1.8 || rng.next() < dt * 0.12) {
      let wx = h.position.x + rng.range(-18, 18);
      let wz = h.position.z + rng.range(-18, 18);

      const recalledFood = h.drives.hunger > 0.5 ? h.memories.find((m) => m.category === 'nutrition' && m.strength > 0.2) : null;
      if (recalledFood && rng.next() < 0.65) {
        wx = recalledFood.location.x + rng.range(-2, 2);
        wz = recalledFood.location.z + rng.range(-2, 2);
      } else if (rng.next() < h.genes.sociability * 0.45) {
        const peer = humans.find((o) => o.alive && o.id !== h.id);
        if (peer) {
          wx = peer.position.x + rng.range(-6, 6);
          wz = peer.position.z + rng.range(-6, 6);
        }
      }

      const wy = sampleGroundHeight(wx, wz, env.seed);
      if (wy > env.waterLevelY + 0.12) {
        h.actionTargetPos = { x: Math.max(-54, Math.min(54, wx)), y: wy, z: Math.max(-54, Math.min(54, wz)) };
      }
    }
    if (h.actionTargetPos) {
      stepKinematicAgent(h, h.actionTargetPos, walkSpeed * 0.78, dt, state, 0.34 * h.bodyScale);
      h.gaitPhase += dt * walkSpeed * 2.4;
    }
    syncCarriedItemPosition(h, items);
  }
}
