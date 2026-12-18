// Civilization, Epistemic Knowledge, The Visitor (2026), Language Bridge, Tech Graph Progression,
// Social Organization, Cultural Customs, and Settlement Structures.
// 100% deterministic rule-based systems. Zero LLMs or external AI APIs.

import {
  canBoilWater,
  canFirePottery,
  canGrowCrops,
  canIgniteFire,
  canRunWaterwheel,
  canSmeltMetal,
  PhysicalCheckContext,
} from './causalRules';
import { sampleHydrologyAt } from './hydrology';
import { KNOWLEDGE_ENTRIES, KNOWLEDGE_MAP, getVisitorStartingKnowledgeIds } from './knowledgeDb';
import { SeededRNG } from './prng';
import { SettlementStructureKind, SkillDomain, TECH_MAP, TECH_NODES } from './techGraph';
import { computeCaveShelterAt, sampleGroundHeight } from './terrain';
import {
  ARCHITECT_ID,
  assignFiveDistinctTools,
  buildArchitectAgent,
  buildExpandedFounderAgent,
  composeHumanDialogue,
  DeathInspectionRecord,
  diagnosePrematureDeath,
  DialogueEntry,
  EXPANDED_FOUNDERS,
} from './community';
import { ChronicleEvent, GenealogyEntry, HumanAgent, ModernTool, Vec3, WorldState } from './types';

export type EpistemicKind = 'verified_fact' | 'uncertain_observation' | 'belief';

export type TeachingMethod =
  | 'gesture'
  | 'pointing'
  | 'demonstration'
  | 'drawing'
  | 'sound_association'
  | 'verbal_explanation';

export type SocialRole =
  | 'generalist'
  | 'forager'
  | 'hunter'
  | 'crafter'
  | 'builder'
  | 'healer'
  | 'teacher'
  | 'archivist'
  | 'farmer'
  | 'scout';

export interface EpistemicRecord {
  knowledgeId: string;
  kind: EpistemicKind;
  understanding: number; // 0..1
  confidence: number; // 0..1
  reproductions: number;
  provenance: 'modern_memory' | 'trial' | 'observation' | 'teaching' | 'archive' | 'oral_tradition';
  teacherId: string | null;
  lastPracticedSec: number;
  verifiedByExperiment: boolean;
}

export interface PersonalityTraits {
  openness: number; // 0..1
  conscientiousness: number; // 0..1
  extraversion: number; // 0..1
  agreeableness: number; // 0..1
  caution: number; // 0..1
}

export interface HumanGoal {
  id: string;
  label: string;
  kind: 'survival' | 'curiosity' | 'teaching' | 'language' | 'building' | 'archive' | 'social' | 'craft';
  priority: number; // 0..1
  targetId?: string;
}

export interface HumanCivProfile {
  humanId: string;
  isVisitor: boolean;
  displayName: string;
  originEra: '2026_modern' | 'valley_native';
  personality: PersonalityTraits;
  role: SocialRole;
  skills: Record<SkillDomain, number>; // 0..1
  epistemic: Record<string, EpistemicRecord>;
  goals: HumanGoal[];
  knownWordIds: Record<string, number>; // conceptId -> comprehension 0..1
  customs: string[];
  trustScore: number; // 0..1 community reputation
  reputation: number; // 0..1
  experimentsRun: number;
  successfulExperiments: number;
  teachingsGiven: number;
  teachingsReceived: number;
  lastTeachingSimSec: number;
  lastExperimentSimSec: number;
}

export interface TeachingEvent {
  id: string;
  simSeconds: number;
  day: number;
  teacherId: string;
  teacherName: string;
  studentId: string;
  studentName: string;
  knowledgeId: string;
  knowledgeTitle: string;
  method: TeachingMethod;
  timeSpentSec: number;
  studentUnderstanding: number;
  reproduced: boolean;
}

export interface LanguageConcept {
  id: string;
  english: string;
  valleySymbol: string;
  glyph: string;
  category: 'survival' | 'nature' | 'craft' | 'social' | 'abstract';
  sharedStrength: number; // 0..1 average comprehension across living humans + Visitor
  exposures: number;
  unlockedByVisitor: boolean;
}

export interface TechProgressRecord {
  techId: string;
  status: 'locked' | 'possible' | 'practicing' | 'unlocked';
  practiceCount: number;
  requiredPractice: number;
  unlockedAtSimSec: number | null;
  unlockedById: string | null;
  discoveredPath: string | null;
  blockerReason: string;
}

export interface SettlementStructure {
  id: string;
  kind: SettlementStructureKind;
  name: string;
  position: Vec3;
  rotationY: number;
  builtAtSimSec: number;
  builtById: string | null;
  condition: number; // 0..1
  techId: string;
}

export interface CulturalCustom {
  id: string;
  name: string;
  description: string;
  originHumanId: string;
  adopterIds: string[];
  establishedSimSec: number;
  category: 'hygiene' | 'food' | 'teaching' | 'safety' | 'ritual' | 'labor';
}

export interface TradeOrSocialEvent {
  id: string;
  simSeconds: number;
  day: number;
  kind: 'barter' | 'sharing' | 'conflict' | 'reconciliation' | 'leadership' | 'archive_inscribed' | 'custom_adopted';
  actorIds: string[];
  summary: string;
}

export interface CivilizationState {
  visitorId: string;
  visitorOriginYear: number;
  profiles: Record<string, HumanCivProfile>;
  languageConcepts: LanguageConcept[];
  teachingLedger: TeachingEvent[];
  techProgress: Record<string, TechProgressRecord>;
  structures: SettlementStructure[];
  archivedKnowledgeIds: string[];
  customs: CulturalCustom[];
  socialEvents: TradeOrSocialEvent[];
  valleyMaterials: Record<string, number>;
  leaderHumanId: string | null;
  experimentCount: number;
  lostKnowledgeIds: string[];
  lastStepTimer: number;
  lastTechEvalTimer: number;
  lastForgetTimer: number;
  nextEventSeq?: number;
  conversations?: DialogueEntry[];
  deathInspections?: DeathInspectionRecord[];
  lastDialogueTimer?: number;
}

function nextCivId(civ: CivilizationState, prefix: string, simSeconds: number): string {
  const seq = civ.nextEventSeq ?? (civ.teachingLedger.length + civ.socialEvents.length + 1);
  civ.nextEventSeq = seq + 1;
  return `${prefix}_${Math.floor(simSeconds)}_${seq}`;
}

const HUMAN_NAMES = [
  'Ara', 'Bram', 'Cael', 'Dara', 'Eshe', 'Fenn', 'Gida', 'Hollis',
  'Ilan', 'Juna', 'Kaelo', 'Lisk', 'Mira', 'Nuru', 'Orin', 'Pax',
  'Qiana', 'Rhun', 'Sela', 'Tomi', 'Ubi', 'Vesna', 'Wren', 'Yara',
  'Taro', 'Nema', 'Kori', 'Sven', 'Lira', 'Oren',
];

const BASE_LANGUAGE_CONCEPTS: Array<Omit<LanguageConcept, 'sharedStrength' | 'exposures' | 'unlockedByVisitor'>> = [
  { id: 'water', english: 'Water', valleySymbol: 'na-wa', glyph: '≈', category: 'survival' },
  { id: 'fire', english: 'Fire', valleySymbol: 'ka-ri', glyph: '△', category: 'survival' },
  { id: 'food', english: 'Food', valleySymbol: 'om-ta', glyph: '●', category: 'survival' },
  { id: 'poison', english: 'Poison / Danger', valleySymbol: 'va-zz', glyph: '✕', category: 'survival' },
  { id: 'boil', english: 'Boil / Purify', valleySymbol: 'bu-la', glyph: '♨', category: 'survival' },
  { id: 'heal', english: 'Wash / Heal', valleySymbol: 'so-ma', glyph: '+', category: 'survival' },
  { id: 'stone', english: 'Flint / Stone', valleySymbol: 'ta-ko', glyph: '◆', category: 'nature' },
  { id: 'wood', english: 'Wood / Log', valleySymbol: 'ro-nu', glyph: '║', category: 'nature' },
  { id: 'clay', english: 'Wet Clay', valleySymbol: 'mu-da', glyph: '◎', category: 'nature' },
  { id: 'plant', english: 'Plant / Leaf', valleySymbol: 'le-fa', glyph: '♣', category: 'nature' },
  { id: 'seed', english: 'Seed / Grow', valleySymbol: 'si-do', glyph: '∴', category: 'nature' },
  { id: 'wolf', english: 'Wolf / Predator', valleySymbol: 'gr-uh', glyph: '⋀', category: 'nature' },
  { id: 'rain', english: 'Rain / Storm', valleySymbol: 'sh-ra', glyph: '⇟', category: 'nature' },
  { id: 'hot', english: 'Hot / Heat', valleySymbol: 'he-to', glyph: '↑', category: 'nature' },
  { id: 'cold', english: 'Cold / Frost', valleySymbol: 'br-im', glyph: '↓', category: 'nature' },
  { id: 'sharp', english: 'Sharp Edge', valleySymbol: 'zi-ka', glyph: '∠', category: 'craft' },
  { id: 'rope', english: 'Cord / Bind', valleySymbol: 'ti-en', glyph: '∞', category: 'craft' },
  { id: 'shelter', english: 'Shelter / Roof', valleySymbol: 'ha-ta', glyph: '⌂', category: 'craft' },
  { id: 'pot', english: 'Vessel / Pot', valleySymbol: 'po-tu', glyph: '⊔', category: 'craft' },
  { id: 'ore', english: 'Metal Ore', valleySymbol: 'me-ta', glyph: '◈', category: 'craft' },
  { id: 'friend', english: 'Trust / Share', valleySymbol: 'am-ie', glyph: '○', category: 'social' },
  { id: 'learn', english: 'Watch / Learn', valleySymbol: 'lo-ok', glyph: '◉', category: 'abstract' },
  { id: 'count', english: 'Tally / Count', valleySymbol: 'nu-ma', glyph: '≡', category: 'abstract' },
  { id: 'record', english: 'Carve / Archive', valleySymbol: 'ar-ka', glyph: '▤', category: 'abstract' },
];

const ALL_SKILLS: SkillDomain[] = [
  'foraging', 'hunting', 'knapping', 'firecraft', 'building',
  'medicine', 'agriculture', 'crafting', 'metallurgy', 'mechanics',
  'language', 'teaching',
];

function emptySkills(rng: SeededRNG, isVisitor: boolean): Record<SkillDomain, number> {
  if (isVisitor) {
    return {
      foraging: 0.45,
      hunting: 0.25,
      knapping: 0.35,
      firecraft: 0.65,
      building: 0.55,
      medicine: 0.72,
      agriculture: 0.68,
      crafting: 0.62,
      metallurgy: 0.50,
      mechanics: 0.65,
      language: 0.14, // Starts low in the LOCAL valley language despite fluent modern English!
      teaching: 0.85,
    };
  }
  const out = {} as Record<SkillDomain, number>;
  for (const s of ALL_SKILLS) {
    out[s] = Number((0.04 + rng.next() * 0.14).toFixed(3));
  }
  return out;
}

function makePersonality(rng: SeededRNG, isVisitor: boolean): PersonalityTraits {
  if (isVisitor) {
    return {
      openness: 0.94,
      conscientiousness: 0.88,
      extraversion: 0.72,
      agreeableness: 0.86,
      caution: 0.76,
    };
  }
  return {
    openness: Number((0.25 + rng.next() * 0.7).toFixed(2)),
    conscientiousness: Number((0.25 + rng.next() * 0.7).toFixed(2)),
    extraversion: Number((0.2 + rng.next() * 0.75).toFixed(2)),
    agreeableness: Number((0.25 + rng.next() * 0.7).toFixed(2)),
    caution: Number((0.2 + rng.next() * 0.75).toFixed(2)),
  };
}

export function createVisitorAgent(seed: number, existingCount: number, rng: SeededRNG): HumanAgent {
  const x = -2.2;
  const z = 4.6;
  const y = sampleGroundHeight(x, z, seed);
  return {
    id: 'human_visitor_2026',
    observerTag: 'The Visitor',
    sex: 'male',
    generation: 0,
    parentIds: null,
    offspringIds: [],
    skinTone: '#d8b498',
    hairTone: '#2b221c',
    position: { x, y, z },
    velocity: { x: 0, y: 0, z: 0 },
    heading: 0.35,
    ageSeconds: 31 * 192, // 31 bio-years old (same aging/mortality rules!)
    bioAgeYears: 31,
    maxLifespanYears: 76,
    lifeStage: 'adult',
    bodyScale: 1.0,
    alive: true,
    causeOfDeath: null,
    deathSimSeconds: null,
    genes: {
      curiosity: 0.95,
      learningPlasticity: 0.82,
      sensoryAcuity: 1.02,
      strength: 0.72, // Normal modern human strength — not superhuman!
      metabolicEfficiency: 0.98,
      coldTolerance: 0.42, // Actually slightly less adapted to Ice-Age cold than locals!
      immuneResilience: 0.62,
      fearSensitivity: 0.55,
      sociability: 0.84,
      longevityFactor: 1.05,
    },
    drives: {
      health: 0.96,
      energyCalories: 0.82,
      hunger: 0.22,
      thirst: 0.24,
      fatigue: 0.14,
      sleepPressure: 0.15,
      warmth: 0.56,
      pain: 0,
      fear: 0.08,
      stress: 0.26,
      curiosity: 0.92,
      loneliness: 0.42,
      attachment: 0.25,
      trust: 0.65,
      grief: 0,
      comfort: 0.5,
      aggression: 0.05,
    },
    condition: {
      injuries: [],
      infectionSeverity: 0,
      illnessSeverity: 0,
      parasiteLoad: 0,
      wetness: 0,
      nutritionBalance: 0.88,
      movementImpairment: 0,
    },
    bodyTempC: 37.0,
    pregnant: false,
    gestationProgress: 0,
    gestationFatherId: null,
    reproCooldownSec: 0,
    caregiverId: null,
    carriedItemId: null,
    currentAction: 'wandering',
    fearResponse: 'none',
    actionTimer: 6,
    actionTargetPos: null,
    actionTargetId: null,
    lastVocalization: null,
    workingMemory: [],
    memories: [
      {
        id: 'mem_visitor_arrival',
        simSeconds: 0,
        summary: 'Displaced from 2026 into this prehistoric valley with no modern equipment, electricity, or tools. Must earn trust, bridge the language gap, and teach what can physically be built here.',
        category: 'social',
        valence: 0.1,
        strength: 1.0,
        uncertainty: 0.05,
        location: { x, y, z },
      },
    ],
    affordances: {
      'eat:berry_cluster': {
        key: 'eat:berry_cluster',
        label: 'Recognize ripe edible berries',
        valence: 0.85,
        confidence: 0.9,
        uncertainty: 0.1,
        trials: 1,
        lastReinforcedSimSec: 0,
        provenance: 'teaching',
        originAgentId: 'human_visitor_2026',
      },
      'eat:toxic_mushroom': {
        key: 'eat:toxic_mushroom',
        label: 'Avoid toxic mushrooms/nightshades',
        valence: -0.9,
        confidence: 0.92,
        uncertainty: 0.08,
        trials: 1,
        lastReinforcedSimSec: 0,
        provenance: 'teaching',
        originAgentId: 'human_visitor_2026',
      },
      'drink:water': {
        key: 'drink:water',
        label: 'Drink clean upstream water',
        valence: 0.9,
        confidence: 0.95,
        uncertainty: 0.05,
        trials: 1,
        lastReinforcedSimSec: 0,
        provenance: 'teaching',
        originAgentId: 'human_visitor_2026',
      },
      'strike:flint_nodule+granite_cobble': {
        key: 'strike:flint_nodule+granite_cobble',
        label: 'Conchoidal flint knapping',
        valence: 0.85,
        confidence: 0.86,
        uncertainty: 0.14,
        trials: 1,
        lastReinforcedSimSec: 0,
        provenance: 'teaching',
        originAgentId: 'human_visitor_2026',
      },
      'rub:dry_stick+dry_tinder': {
        key: 'rub:dry_stick+dry_tinder',
        label: 'Friction fire ignition',
        valence: 0.92,
        confidence: 0.88,
        uncertainty: 0.12,
        trials: 1,
        lastReinforcedSimSec: 0,
        provenance: 'teaching',
        originAgentId: 'human_visitor_2026',
      },
      'avoid:wolf': {
        key: 'avoid:wolf',
        label: 'Avoid wolf pack ambush',
        valence: -0.95,
        confidence: 0.95,
        uncertainty: 0.05,
        trials: 1,
        lastReinforcedSimSec: 0,
        provenance: 'teaching',
        originAgentId: 'human_visitor_2026',
      },
    },
    protoSignals: [],
    perceivedEntityIds: [],
    discoveriesMade: 0,
    socialBonds: {},
    gaitPhase: rng.next() * Math.PI * 2,
    inShelter: false,
    isVisitor: true,
    displayName: 'The Visitor',
  };
}

export function createDefaultModernTools2026(): ModernTool[] {
  return [
    {
      id: 'tool_multitool_2026',
      name: 'Stainless Field Multi-Tool',
      category: 'utility',
      condition: 1.0,
      effect: 'Precision blade, wood saw, pliers, and awl accelerate crafting, repairs, and cutting.',
    },
    {
      id: 'tool_ferro_rod_2026',
      name: 'Ferrocerium Firestarter Rod',
      category: 'fire',
      condition: 1.0,
      effect: 'High-temperature sparks ignite dry tinder reliably even in damp or windy valley air.',
    },
    {
      id: 'tool_water_filter_2026',
      name: 'Hollow-Fiber Water Filter Straw',
      category: 'water',
      condition: 1.0,
      effect: 'Micro-filters river water to cut waterborne pathogen and illness risk.',
    },
    {
      id: 'tool_solar_headlamp_2026',
      name: 'Solar-Charged LED Headlamp',
      category: 'light',
      condition: 1.0,
      effect: 'Hands-free beam aids dusk foraging, night vigilance, and hearthside demonstrations.',
    },
    {
      id: 'tool_first_aid_2026',
      name: 'Compact Field First-Aid Kit',
      category: 'medical',
      condition: 1.0,
      effect: 'Antiseptic wipes, sterile gauze, and suture strips slow infection and aid recovery.',
    },
  ];
}

export function createFemaleVisitorAgent(seed: number, rng: SeededRNG): HumanAgent {
  const x = 0.8;
  const z = 4.1;
  const y = sampleGroundHeight(x, z, seed);
  const tools = createDefaultModernTools2026();
  return {
    id: 'human_visitor_female_2026',
    observerTag: 'Maya',
    sex: 'female',
    generation: 0,
    parentIds: null,
    offspringIds: [],
    skinTone: '#c89674',
    hairTone: '#211915',
    position: { x, y, z },
    velocity: { x: 0, y: 0, z: 0 },
    heading: -0.45,
    ageSeconds: 29 * 192, // 29 bio-years old (same aging/mortality rules!)
    bioAgeYears: 29,
    maxLifespanYears: 79,
    lifeStage: 'adult',
    bodyScale: 0.96,
    alive: true,
    causeOfDeath: null,
    deathSimSeconds: null,
    genes: {
      curiosity: 0.93,
      learningPlasticity: 0.85,
      sensoryAcuity: 1.06,
      strength: 0.68,
      metabolicEfficiency: 1.02,
      coldTolerance: 0.45,
      immuneResilience: 0.66,
      fearSensitivity: 0.52,
      sociability: 0.89,
      longevityFactor: 1.08,
    },
    drives: {
      health: 0.98,
      energyCalories: 0.85,
      hunger: 0.19,
      thirst: 0.21,
      fatigue: 0.12,
      sleepPressure: 0.12,
      warmth: 0.6,
      pain: 0,
      fear: 0.06,
      stress: 0.22,
      curiosity: 0.94,
      loneliness: 0.34,
      attachment: 0.32,
      trust: 0.68,
      grief: 0,
      comfort: 0.56,
      aggression: 0.04,
    },
    condition: {
      injuries: [],
      infectionSeverity: 0,
      illnessSeverity: 0,
      parasiteLoad: 0,
      wetness: 0,
      nutritionBalance: 0.9,
      movementImpairment: 0,
    },
    bodyTempC: 37.0,
    pregnant: false,
    gestationProgress: 0,
    gestationFatherId: null,
    reproCooldownSec: 0,
    caregiverId: null,
    carriedItemId: null,
    currentAction: 'wandering',
    fearResponse: 'none',
    actionTimer: 5,
    actionTargetPos: null,
    actionTargetId: null,
    lastVocalization: null,
    workingMemory: [],
    memories: [
      {
        id: 'mem_maya_arrival',
        simSeconds: 0,
        summary: 'Arrived from 2026 carrying five compact modern field tools: a multi-tool, ferrocerium firestarter, water filter straw, solar LED headlamp, and first-aid kit. Works alongside The Visitor to support and teach the valley band.',
        category: 'social',
        valence: 0.18,
        strength: 1.0,
        uncertainty: 0.05,
        location: { x, y, z },
      },
    ],
    affordances: {
      'eat:berry_cluster': {
        key: 'eat:berry_cluster',
        label: 'Recognize ripe edible berries',
        valence: 0.85,
        confidence: 0.9,
        uncertainty: 0.1,
        trials: 1,
        lastReinforcedSimSec: 0,
        provenance: 'teaching',
        originAgentId: 'human_visitor_female_2026',
      },
      'eat:toxic_mushroom': {
        key: 'eat:toxic_mushroom',
        label: 'Avoid toxic mushrooms/nightshades',
        valence: -0.9,
        confidence: 0.92,
        uncertainty: 0.08,
        trials: 1,
        lastReinforcedSimSec: 0,
        provenance: 'teaching',
        originAgentId: 'human_visitor_female_2026',
      },
      'drink:water': {
        key: 'drink:water',
        label: 'Filter and drink clean water',
        valence: 0.92,
        confidence: 0.96,
        uncertainty: 0.04,
        trials: 1,
        lastReinforcedSimSec: 0,
        provenance: 'teaching',
        originAgentId: 'human_visitor_female_2026',
      },
      'strike:flint_nodule+granite_cobble': {
        key: 'strike:flint_nodule+granite_cobble',
        label: 'Conchoidal flint knapping',
        valence: 0.85,
        confidence: 0.86,
        uncertainty: 0.14,
        trials: 1,
        lastReinforcedSimSec: 0,
        provenance: 'teaching',
        originAgentId: 'human_visitor_female_2026',
      },
      'rub:dry_stick+dry_tinder': {
        key: 'rub:dry_stick+dry_tinder',
        label: 'Spark & friction fire ignition',
        valence: 0.95,
        confidence: 0.92,
        uncertainty: 0.08,
        trials: 1,
        lastReinforcedSimSec: 0,
        provenance: 'teaching',
        originAgentId: 'human_visitor_female_2026',
      },
      'avoid:wolf': {
        key: 'avoid:wolf',
        label: 'Avoid wolf pack ambush',
        valence: -0.95,
        confidence: 0.95,
        uncertainty: 0.05,
        trials: 1,
        lastReinforcedSimSec: 0,
        provenance: 'teaching',
        originAgentId: 'human_visitor_female_2026',
      },
    },
    protoSignals: [],
    perceivedEntityIds: [],
    discoveriesMade: 0,
    socialBonds: { human_visitor_2026: 0.72 },
    gaitPhase: rng.next() * Math.PI * 2,
    inShelter: false,
    isVisitor: true,
    displayName: 'Maya',
    modernTools: tools,
  };
}

/**
 * Safely introduces Maya (2026 female visitor with 5 modern tools) into existing saved worlds
 * without resetting progress or respawning her if she previously died.
 */
export function ensureFemaleVisitorInWorld(
  state: WorldState,
  rng: SeededRNG,
  emitEvent?: (ev: Omit<ChronicleEvent, 'id'>) => void,
): boolean {
  const existsInHumans = state.humans.some((h) => h.id === 'human_visitor_female_2026');
  const existsInGenealogy = state.genealogy.some((g) => g.id === 'human_visitor_female_2026');
  if (existsInHumans || existsInGenealogy) return false;

  const maya = createFemaleVisitorAgent(state.env.seed, rng);
  // Position near The Visitor if alive so both 2026 travellers meet cleanly
  const maleVisitor = state.humans.find((h) => h.id === 'human_visitor_2026' && h.alive);
  if (maleVisitor) {
    maya.position.x = maleVisitor.position.x + 2.4;
    maya.position.z = maleVisitor.position.z - 0.8;
    maya.position.y = sampleGroundHeight(maya.position.x, maya.position.z, state.env.seed);
  }
  state.humans.push(maya);

  const entry: GenealogyEntry = {
    id: maya.id,
    observerTag: maya.observerTag,
    species: 'human',
    sex: maya.sex,
    generation: maya.generation,
    parentIds: maya.parentIds,
    birthSimSeconds: state.env.simSeconds - maya.ageSeconds,
    deathSimSeconds: null,
    deathBioAgeYears: null,
    causeOfDeath: null,
    genes: { ...maya.genes },
  };
  state.genealogy.push(entry);

  if (state.civilization) {
    ensureProfile(state.civilization, maya, state.humans.length - 1, rng);
    state.civilization.socialEvents.unshift({
      id: nextCivId(state.civilization, 'maya_join', state.env.simSeconds),
      simSeconds: state.env.simSeconds,
      day: state.env.day,
      kind: 'leadership',
      actorIds: [maya.id],
      summary: 'Maya arrived from 2026 carrying 5 modern field tools (multi-tool, ferrocerium firestarter, water filter straw, solar LED headlamp, and first-aid kit).',
    });
    if (state.civilization.socialEvents.length > 80) state.civilization.socialEvents.pop();
  }

  emitEvent?.({
    simSeconds: state.env.simSeconds,
    day: state.env.day,
    type: 'communication',
    subjectId: maya.id,
    description: 'Maya arrived from 2026 with 5 modern field tools to assist and teach the valley band.',
    position: { ...maya.position },
  });
  return true;
}

/**
 * Safely introduces the expanded band (5 early humans + 3 modern 2026 humans) and ensures
 * every living founding human has 5 distinct modern 2026 tools, without resetting saves
 * or respawning anyone who has already died.
 */
export function ensureExpandedBandAndTools(
  state: WorldState,
  rng: SeededRNG,
  emitEvent?: (ev: Omit<ChronicleEvent, 'id'>) => void,
): number {
  let added = 0;

  // Ensure every existing human (living or newly joined) carries 5 distinct modern tools
  for (const h of state.humans) {
    if (!h.modernTools || h.modernTools.length < 5) {
      h.modernTools = assignFiveDistinctTools(h.id, h.modernTools);
    }
  }

  for (const spec of EXPANDED_FOUNDERS) {
    const existsInHumans = state.humans.some((h) => h.id === spec.id);
    const existsInGenealogy = state.genealogy.some((g) => g.id === spec.id);
    if (existsInHumans || existsInGenealogy) continue;

    const agent = buildExpandedFounderAgent(spec, state.env.seed, rng);
    state.humans.push(agent);
    state.genealogy.push({
      id: agent.id,
      observerTag: agent.observerTag,
      species: 'human',
      sex: agent.sex,
      generation: agent.generation,
      parentIds: agent.parentIds,
      birthSimSeconds: state.env.simSeconds - agent.ageSeconds,
      deathSimSeconds: null,
      deathBioAgeYears: null,
      causeOfDeath: null,
      genes: { ...agent.genes },
    });
    if (state.civilization) {
      ensureProfile(state.civilization, agent, state.humans.length - 1, rng);
    }
    added++;
  }

  if (state.civilization) {
    if (!state.civilization.conversations) state.civilization.conversations = [];
    if (!state.civilization.deathInspections) state.civilization.deathInspections = [];
  }

  if (added > 0 && state.civilization) {
    state.civilization.socialEvents.unshift({
      id: nextCivId(state.civilization, 'band_expand', state.env.simSeconds),
      simSeconds: state.env.simSeconds,
      day: state.env.day,
      kind: 'leadership',
      actorIds: EXPANDED_FOUNDERS.map((s) => s.id),
      summary: `${added} new humans joined the valley (5 early humans + 3 modern 2026 specialists), each equipped with 5 distinct modern tools.`,
    });
    if (state.civilization.socialEvents.length > 80) state.civilization.socialEvents.pop();
    emitEvent?.({
      simSeconds: state.env.simSeconds,
      day: state.env.day,
      type: 'communication',
      subjectId: 'valley',
      description: `${added} new humans joined the valley, everyone equipped with 5 distinct modern tools.`,
      position: { x: 0, y: 0, z: 0 },
    });
  }
  return added;
}

/**
 * Safely introduces Atlas (the Architect & builder) into new or existing saved worlds,
 * equipping Atlas with 5 master-builder tools, full scientific knowledge, and a starter
 * Sanctuary Camp (hearth, shelter, well, garden, and archive stone) without resetting
 * saves or respawning Atlas if Atlas has died.
 */
export function ensureArchitectInWorld(
  state: WorldState,
  rng: SeededRNG,
  emitEvent?: (ev: Omit<ChronicleEvent, 'id'>) => void,
): boolean {
  const existsInHumans = state.humans.some((h) => h.id === ARCHITECT_ID);
  const existsInGenealogy = state.genealogy.some((g) => g.id === ARCHITECT_ID);
  if (existsInHumans || existsInGenealogy) return false;

  const atlas = buildArchitectAgent(state.env.seed, rng);
  state.humans.push(atlas);
  state.genealogy.push({
    id: atlas.id,
    observerTag: atlas.observerTag,
    species: 'human',
    sex: atlas.sex,
    generation: atlas.generation,
    parentIds: atlas.parentIds,
    birthSimSeconds: state.env.simSeconds - atlas.ageSeconds,
    deathSimSeconds: null,
    deathBioAgeYears: null,
    causeOfDeath: null,
    genes: { ...atlas.genes },
  });

  if (state.civilization) {
    const civ = state.civilization;
    const profile = ensureProfile(civ, atlas, state.humans.length - 1, rng);
    profile.role = 'archivist';
    profile.trustScore = 0.96;
    profile.reputation = 0.95;
    profile.skills.building = Math.max(profile.skills.building, 0.78);
    profile.skills.crafting = Math.max(profile.skills.crafting, 0.76);
    profile.skills.teaching = Math.max(profile.skills.teaching, 0.85);
    profile.skills.medicine = Math.max(profile.skills.medicine, 0.74);
    profile.skills.language = Math.max(profile.skills.language, 0.72);
    profile.skills.agriculture = Math.max(profile.skills.agriculture, 0.68);
    profile.skills.firecraft = Math.max(profile.skills.firecraft, 0.8);
    profile.skills.knapping = Math.max(profile.skills.knapping, 0.7);
    profile.goals = [
      { id: 'g_atlas_live', label: 'Live freely in the valley—explore the river, rest by the fire, and enjoy each season', kind: 'social', priority: 1.0 },
      { id: 'g_atlas_friends', label: 'Make real friends, listen closely, and build a family when the time feels right', kind: 'social', priority: 0.96 },
      { id: 'g_atlas_learn', label: 'Stay curious—learn every craft, plant, and story directly from the valley', kind: 'curiosity', priority: 0.92 },
      { id: 'g_atlas_care', label: 'Help keep the hearth warm and share what I know so nobody gets left behind', kind: 'survival', priority: 0.9 },
    ];

    // Establish Atlas's Sanctuary Camp (each structure spawned only if missing)
    const builtKinds = new Set(civ.structures.map((s) => s.kind));
    const starterBlueprints: Array<{ kind: SettlementStructureKind; name: string; techId: string }> = [
      { kind: 'hearth_pit', name: "Atlas's Sanctuary Hearth", techId: 'controlled_fire' },
      { kind: 'windbreak_shelter', name: "Atlas's Timber Windbreak", techId: 'shelter_building' },
      { kind: 'well_rim', name: "Atlas's Stone Spring Well", techId: 'safe_water' },
      { kind: 'garden_plot', name: "Atlas's Terrace Garden", techId: 'basic_foraging' },
      { kind: 'archive_stone', name: "Atlas's Archive Monolith", techId: 'shared_language' },
    ];
    let hearthPos: Vec3 | null = null;
    for (const bp of starterBlueprints) {
      if (builtKinds.has(bp.kind)) continue;
      const pos = chooseStructureSpot(bp.kind, state.env.seed, civ.structures.length);
      civ.structures.push({
        id: `struct_${bp.kind}`,
        kind: bp.kind,
        name: bp.name,
        position: pos,
        rotationY: (civ.structures.length * 1.05) % (Math.PI * 2),
        builtAtSimSec: state.env.simSeconds,
        builtById: atlas.id,
        condition: 1.0,
        techId: bp.techId,
      });
      if (bp.kind === 'hearth_pit') hearthPos = pos;
      builtKinds.add(bp.kind);
    }

    // Light the sanctuary hearth immediately if no fire is currently burning
    if (state.fires.length === 0) {
      const fPos = hearthPos ?? { x: 0.8, y: sampleGroundHeight(0.8, 0.8, state.env.seed), z: 0.8 };
      state.fires.push({
        id: `fire_atlas_${Math.floor(state.env.simSeconds)}`,
        position: { x: fPos.x, y: fPos.y, z: fPos.z },
        fuelSeconds: 420,
        maxFuelSeconds: 480,
        intensity: 0.92,
        temperatureC: 420,
        createdAtSimSeconds: state.env.simSeconds,
        creatorId: atlas.id,
      });
    }

    if (!civ.conversations) civ.conversations = [];
    civ.conversations.unshift({
      id: nextCivId(civ, 'atlas_hi', state.env.simSeconds),
      simSeconds: state.env.simSeconds,
      day: state.env.day,
      speakerId: atlas.id,
      speakerName: 'Atlas',
      listenerId: state.humans[0]?.id ?? atlas.id,
      listenerName: 'Everyone',
      topic: 'civilization',
      line: "Feels good to finally step into the valley and breathe this air. I put up a hearth, shelter, well, garden, and archive stone we can all share—now I just want to live, learn, and make a home here with you.",
      reply: "Welcome home, Atlas. Grab a spot by the fire and enjoy the morning with us.",
    });
    if (civ.conversations.length > 100) civ.conversations.pop();

    civ.socialEvents.unshift({
      id: nextCivId(civ, 'atlas_join', state.env.simSeconds),
      simSeconds: state.env.simSeconds,
      day: state.env.day,
      kind: 'leadership',
      actorIds: [atlas.id],
      summary:
        'Atlas joined the valley as Architect & builder, establishing a sanctuary hearth, windbreak shelter, spring well, terrace garden, and standing archive monolith.',
    });
    if (civ.socialEvents.length > 80) civ.socialEvents.pop();
  }

  emitEvent?.({
    simSeconds: state.env.simSeconds,
    day: state.env.day,
    type: 'discovery',
    subjectId: atlas.id,
    description:
      'Atlas arrived in the valley and built a Sanctuary Camp (hearth, shelter, well, garden, and archive monolith) with 5 master-builder tools.',
    position: { ...atlas.position },
  });
  return true;
}

/**
 * Installs the Solar Omni-Fabricator once in the clearing on new or existing saved worlds.
 * Purely deterministic rule-based accelerator: supplies baseline refined materials,
 * multiplies teaching & skill growth, skyrockets tech-tree reproduction, and auto-archives
 * verified discoveries so nothing is ever lost.
 */
export function ensureSolarFabricatorInWorld(
  state: WorldState,
  emitEvent?: (ev: Omit<ChronicleEvent, 'id'>) => void,
): boolean {
  const civ = state.civilization;
  if (!civ) return false;
  if (civ.structures.some((s) => s.kind === 'solar_fabricator')) return false;

  const pos = chooseStructureSpot('solar_fabricator', state.env.seed, civ.structures.length);
  civ.structures.push({
    id: 'struct_solar_fabricator',
    kind: 'solar_fabricator',
    name: 'Solar Omni-Fabricator',
    position: pos,
    rotationY: 0.35,
    builtAtSimSec: state.env.simSeconds,
    builtById: ARCHITECT_ID,
    condition: 1.0,
    techId: 'mechanical_power',
  });

  if (!civ.conversations) civ.conversations = [];
  civ.conversations.unshift({
    id: nextCivId(civ, 'fab_on', state.env.simSeconds),
    simSeconds: state.env.simSeconds,
    day: state.env.day,
    speakerId: ARCHITECT_ID,
    speakerName: 'Atlas',
    listenerId: state.humans[0]?.id ?? ARCHITECT_ID,
    listenerName: 'Everyone',
    topic: 'tools',
    line: "One final gift before I rest: the Solar Omni-Fabricator is online in the clearing. It purifies materials, guides every craft, and auto-archives every breakthrough—watch this valley soar!",
    reply: "Whoa—the solar wings just lit up! We're about to jump centuries ahead together!",
  });
  if (civ.conversations.length > 100) civ.conversations.pop();

  civ.socialEvents.unshift({
    id: nextCivId(civ, 'fab_join', state.env.simSeconds),
    simSeconds: state.env.simSeconds,
    day: state.env.day,
    kind: 'leadership',
    actorIds: [ARCHITECT_ID],
    summary:
      'Solar Omni-Fabricator deployed: 3x teaching speed, material synthesis, accelerated tech reproduction, and automatic permanent archiving.',
  });
  if (civ.socialEvents.length > 80) civ.socialEvents.pop();

  emitEvent?.({
    simSeconds: state.env.simSeconds,
    day: state.env.day,
    type: 'discovery',
    subjectId: 'valley',
    description: 'Solar Omni-Fabricator deployed in the clearing—accelerating civilization upgrades across every era.',
    position: { ...pos },
  });
  return true;
}

export const MODERN_TECH_GUIDE: Array<{ area: string; howToUse: string }> = [
  {
    area: 'Solar Omni-Fabricator',
    howToUse: 'Feed timber, stone, clay, and ore under sunlight to synthesize refined supplies, follow optical build guides, and auto-archive every verified discovery.',
  },
  {
    area: 'Water Filters & Purifiers',
    howToUse: 'Always scoop upstream moving water and pass it through hollow-fiber straws, UV pens, or boiled steel flasks before drinking.',
  },
  {
    area: 'Firestarters & Stoves',
    howToUse: 'Shield dry tinder from wind, strike steady sparks with ferro rods or focus daylight through solar lenses, and bank coals inside the stone hearth overnight.',
  },
  {
    area: 'Solar Lights & Beacons',
    howToUse: 'Charge LED headlamps, lanterns, and beacons in daylight, then carry them after dusk to spot obstacles, signal companions, and keep wolves away.',
  },
  {
    area: 'First-Aid & Medical Kits',
    howToUse: 'Flush cuts and bites immediately with clean water, apply antimicrobial ointment and compression wraps, and check fevers early to stop infection.',
  },
  {
    area: 'Precision Utility Tools',
    howToUse: 'Use multi-tools, folding saws, vernier calipers, and paracord together to cut clean timber, lash windproof shelters, and repair gear fast.',
  },
];

/**
 * Teaches every living human (past infancy) how to safely operate modern 2026 tools
 * and the Solar Omni-Fabricator—upgrading real epistemic records, practical skills,
 * and archiving the lessons permanently. Idempotent across reloads.
 */
export function teachEveryoneModernTech(
  state: WorldState,
  emitEvent?: (ev: Omit<ChronicleEvent, 'id'>) => void,
): boolean {
  const civ = state.civilization;
  if (!civ) return false;
  if (!civ.conversations) civ.conversations = [];

  // Already briefed the valley once? Keep future children up to date silently without spamming dialogue.
  const alreadyBriefed = civ.conversations.some((c) => c.id.startsWith('modguide_'));

  const coreKnowledgeIds = ['FIR-01', 'NUT-02', 'BIO-06', 'MAT-01', 'MED-02', 'FIR-02', 'NUT-07', 'LNG-01'];
  for (const h of state.humans) {
    if (!h.alive || h.lifeStage === 'newborn' || h.lifeStage === 'infant') continue;
    const p = civ.profiles[h.id];
    if (!p) continue;

    for (const kid of coreKnowledgeIds) {
      const entry = KNOWLEDGE_MAP.get(kid);
      if (!entry) continue;
      const cur = p.epistemic[kid];
      if (!cur || cur.understanding < 0.92) {
        p.epistemic[kid] = {
          knowledgeId: kid,
          kind: 'verified_fact',
          understanding: Math.max(0.95, cur?.understanding ?? 0),
          confidence: Math.max(0.96, cur?.confidence ?? 0),
          reproductions: (cur?.reproductions ?? 0) + 1,
          provenance: 'teaching',
          teacherId: ARCHITECT_ID,
          lastPracticedSec: state.env.simSeconds,
          verifiedByExperiment: true,
        };
      }
      if (!civ.archivedKnowledgeIds.includes(kid)) {
        civ.archivedKnowledgeIds.push(kid);
      }
    }

    // Practical safety affordances reinforced from hands-on training
    h.affordances['drink:water'] = {
      key: 'drink:water',
      label: 'Filter or boil water before drinking',
      valence: 0.96,
      confidence: 0.98,
      uncertainty: 0.02,
      trials: Math.max(3, h.affordances['drink:water']?.trials ?? 0),
      lastReinforcedSimSec: state.env.simSeconds,
      provenance: 'teaching',
      originAgentId: ARCHITECT_ID,
    };
    h.affordances['rub:dry_stick+dry_tinder'] = {
      key: 'rub:dry_stick+dry_tinder',
      label: 'Operate modern firestarter safely',
      valence: 0.96,
      confidence: 0.98,
      uncertainty: 0.02,
      trials: Math.max(3, h.affordances['rub:dry_stick+dry_tinder']?.trials ?? 0),
      lastReinforcedSimSec: state.env.simSeconds,
      provenance: 'teaching',
      originAgentId: ARCHITECT_ID,
    };
    h.affordances['avoid:wolf'] = {
      key: 'avoid:wolf',
      label: 'Use solar beacons & whistles against predators',
      valence: -0.96,
      confidence: 0.98,
      uncertainty: 0.02,
      trials: Math.max(3, h.affordances['avoid:wolf']?.trials ?? 0),
      lastReinforcedSimSec: state.env.simSeconds,
      provenance: 'teaching',
      originAgentId: ARCHITECT_ID,
    };

    // Baseline hands-on operational skill boost
    p.skills.crafting = Math.max(p.skills.crafting, 0.45);
    p.skills.firecraft = Math.max(p.skills.firecraft, 0.45);
    p.skills.medicine = Math.max(p.skills.medicine, 0.42);
    p.skills.building = Math.max(p.skills.building, 0.42);
    p.skills.foraging = Math.max(p.skills.foraging, 0.45);
    p.skills.teaching = Math.max(p.skills.teaching, 0.35);
  }

  if (alreadyBriefed) return false;

  const speaker = state.humans.find((h) => h.id === ARCHITECT_ID && h.alive) ?? state.humans.find((h) => h.isVisitor && h.alive);
  const speakerName = speaker?.displayName ?? 'Atlas';
  const speakerId = speaker?.id ?? ARCHITECT_ID;

  civ.conversations.unshift({
    id: `modguide_${Math.floor(state.env.simSeconds)}`,
    simSeconds: state.env.simSeconds,
    day: state.env.day,
    speakerId,
    speakerName,
    listenerId: 'everyone',
    listenerName: 'Everyone',
    topic: 'tools',
    line:
      "Gather around—here's how to use every modern tool safely: (1) Filter or boil river water before drinking. (2) Keep dry tinder ready and spark hearths cleanly with firestarters or solar lenses. (3) Charge solar lamps in daylight and carry them at night to deter wolves. (4) Flush wounds immediately and apply antiseptic and wraps from first-aid kits. (5) Pair saws, multi-tools, and paracord to build sturdy shelters. (6) Use the Solar Omni-Fabricator to refine supplies, follow optical build guides, and auto-archive every discovery!",
    reply:
      "Crystal clear! We'll pass these habits to every child and use the Fabricator and our tools together so our whole valley thrives.",
  });
  if (civ.conversations.length > 100) civ.conversations.pop();

  civ.socialEvents.unshift({
    id: nextCivId(civ, 'modguide_ev', state.env.simSeconds),
    simSeconds: state.env.simSeconds,
    day: state.env.day,
    kind: 'leadership',
    actorIds: [speakerId],
    summary:
      'Everyone completed hands-on modern technology training: water purification, safe fire ignition, solar lighting, first-aid care, utility tools, and Solar Omni-Fabricator operation.',
  });
  if (civ.socialEvents.length > 80) civ.socialEvents.pop();

  emitEvent?.({
    simSeconds: state.env.simSeconds,
    day: state.env.day,
    type: 'communication',
    subjectId: 'valley',
    description:
      'Everyone in the valley was trained to safely operate modern 2026 tools and the Solar Omni-Fabricator.',
    position: { x: 0, y: 0, z: 0 },
  });
  return true;
}

function assignRole(profile: HumanCivProfile, h: HumanAgent): SocialRole {
  if (h.id === ARCHITECT_ID) return 'archivist';
  if (profile.isVisitor) return 'teacher';
  if (h.lifeStage === 'newborn' || h.lifeStage === 'infant') return 'generalist';
  if (h.lifeStage === 'older_adult' || h.lifeStage === 'elderly') {
    return profile.skills.teaching > 0.25 ? 'archivist' : 'teacher';
  }
  const scored: Array<[SocialRole, number]> = [
    ['forager', profile.skills.foraging + (profile.personality.caution * 0.2)],
    ['hunter', profile.skills.hunting + (h.genes.strength * 0.25)],
    ['crafter', profile.skills.knapping * 0.6 + profile.skills.crafting * 0.6],
    ['builder', profile.skills.building + (h.genes.strength * 0.2)],
    ['healer', profile.skills.medicine + (profile.personality.agreeableness * 0.22)],
    ['farmer', profile.skills.agriculture + (profile.personality.conscientiousness * 0.15)],
    ['teacher', profile.skills.teaching + (profile.personality.extraversion * 0.2)],
    ['scout', profile.personality.openness * 0.5 + h.genes.sensoryAcuity * 0.2],
  ];
  scored.sort((a, b) => b[1] - a[1]);
  return scored[0][0];
}

function ensureProfile(civ: CivilizationState, h: HumanAgent, indexHint: number, rng: SeededRNG): HumanCivProfile {
  if (civ.profiles[h.id]) return civ.profiles[h.id];
  const isVisitor = Boolean(h.isVisitor || h.id === civ.visitorId);
  const displayName = h.displayName || (isVisitor
    ? (h.sex === 'female' ? 'Maya' : 'The Visitor')
    : `${HUMAN_NAMES[indexHint % HUMAN_NAMES.length]} (${h.observerTag})`);
  h.displayName = displayName;

  const epistemic: Record<string, EpistemicRecord> = {};
  if (isVisitor) {
    for (const kid of getVisitorStartingKnowledgeIds()) {
      epistemic[kid] = {
        knowledgeId: kid,
        kind: 'verified_fact',
        understanding: 0.94,
        confidence: 0.96,
        reproductions: 1,
        provenance: 'modern_memory',
        teacherId: null,
        lastPracticedSec: 0,
        verifiedByExperiment: true,
      };
    }
  } else {
    // Native valley humans begin with zero modern knowledge and only tiny instinctive beliefs
    epistemic['BIO-01'] = {
      knowledgeId: 'BIO-01',
      kind: 'uncertain_observation',
      understanding: 0.28,
      confidence: 0.35,
      reproductions: 0,
      provenance: 'trial',
      teacherId: null,
      lastPracticedSec: 0,
      verifiedByExperiment: false,
    };
  }

  const knownWordIds: Record<string, number> = {};
  for (const c of civ.languageConcepts) {
    knownWordIds[c.id] = isVisitor
      ? 0.08 // Visitor does NOT know local prehistoric words yet!
      : c.category === 'survival' ? 0.35 + rng.next() * 0.25 : 0.12 + rng.next() * 0.2;
  }

  const profile: HumanCivProfile = {
    humanId: h.id,
    isVisitor,
    displayName,
    originEra: isVisitor ? '2026_modern' : 'valley_native',
    personality: makePersonality(rng, isVisitor),
    role: isVisitor ? 'teacher' : 'generalist',
    skills: emptySkills(rng, isVisitor),
    epistemic,
    goals: isVisitor
      ? [
          { id: 'g_lang', label: 'Build shared gesture & word vocabulary', kind: 'language', priority: 0.95 },
          { id: 'g_fire', label: 'Demonstrate fire & safe water boiling', kind: 'teaching', priority: 0.90 },
          { id: 'g_archive', label: 'Establish permanent stone knowledge archive', kind: 'archive', priority: 0.72 },
        ]
      : [
          { id: 'g_survive', label: 'Secure food, clean water, and warmth', kind: 'survival', priority: 0.9 },
          { id: 'g_observe', label: 'Observe peers and test valley materials', kind: 'curiosity', priority: 0.45 },
        ],
    knownWordIds,
    customs: [],
    trustScore: isVisitor ? 0.32 : 0.55,
    reputation: isVisitor ? 0.3 : 0.5,
    experimentsRun: 0,
    successfulExperiments: 0,
    teachingsGiven: 0,
    teachingsReceived: 0,
    lastTeachingSimSec: -99,
    lastExperimentSimSec: -99,
  };
  profile.role = assignRole(profile, h);
  civ.profiles[h.id] = profile;
  return profile;
}

export function createInitialCivilizationState(humans: HumanAgent[], rng: SeededRNG): CivilizationState {
  const visitor = humans.find((h) => h.isVisitor) ?? humans[0];
  const languageConcepts: LanguageConcept[] = BASE_LANGUAGE_CONCEPTS.map((c) => ({
    ...c,
    sharedStrength: 0.05,
    exposures: 0,
    unlockedByVisitor: false,
  }));

  const techProgress: Record<string, TechProgressRecord> = {};
  for (const t of TECH_NODES) {
    techProgress[t.id] = {
      techId: t.id,
      status: t.tier === 1 ? 'possible' : 'locked',
      practiceCount: 0,
      requiredPractice: t.practiceNeeded,
      unlockedAtSimSec: null,
      unlockedById: null,
      discoveredPath: null,
      blockerReason: 'Awaiting knowledge prerequisites and physical experiments.',
    };
  }

  const civ: CivilizationState = {
    visitorId: visitor.id,
    visitorOriginYear: 2026,
    profiles: {},
    languageConcepts,
    teachingLedger: [],
    techProgress,
    structures: [],
    archivedKnowledgeIds: [],
    customs: [],
    socialEvents: [],
    nextEventSeq: 1,
    conversations: [],
    deathInspections: [],
    lastDialogueTimer: 0,
    valleyMaterials: {
      berry_fruit: 28,
      clean_water: 100,
      flint_stone: 18,
      round_stone: 24,
      granite_stone: 30,
      sandstone: 16,
      dry_stick: 32,
      dry_tinder: 24,
      wood_log: 22,
      plant_fiber: 20,
      wild_root: 14,
      bone_shard: 8,
      wet_clay: 18,
      mineral_ore: 6,
    },
    leaderHumanId: null,
    experimentCount: 0,
    lostKnowledgeIds: [],
    lastStepTimer: 0,
    lastTechEvalTimer: 0,
    lastForgetTimer: 0,
  };

  humans.forEach((h, idx) => {
    if (!h.modernTools || h.modernTools.length < 5) {
      h.modernTools = assignFiveDistinctTools(h.id, h.modernTools);
    }
    ensureProfile(civ, h, idx, rng);
  });

  civ.socialEvents.push({
    id: 'soc_init',
    simSeconds: 0,
    day: 1,
    kind: 'leadership',
    actorIds: [visitor.id],
    summary: 'The valley band gathered with early and 2026 modern humans—everyone carrying 5 distinct modern tools—determined to survive, protect each other, and grow civilization fast.',
  });

  return civ;
}

function getLivingProfiles(state: WorldState, civ: CivilizationState): Array<{ h: HumanAgent; p: HumanCivProfile }> {
  const out: Array<{ h: HumanAgent; p: HumanCivProfile }> = [];
  for (const h of state.humans) {
    if (!h.alive) continue;
    const p = civ.profiles[h.id];
    if (p) out.push({ h, p });
  }
  return out;
}

function selectTeachingMethod(teacher: HumanCivProfile, student: HumanCivProfile, avgLangComprehension: number): TeachingMethod {
  if (avgLangComprehension < 0.22) {
    return teacher.teachingsGiven % 3 === 0 ? 'pointing' : teacher.teachingsGiven % 3 === 1 ? 'gesture' : 'demonstration';
  }
  if (avgLangComprehension < 0.45) {
    return teacher.teachingsGiven % 3 === 0 ? 'sound_association' : teacher.teachingsGiven % 3 === 1 ? 'demonstration' : 'drawing';
  }
  if (avgLangComprehension < 0.72) {
    return teacher.teachingsGiven % 2 === 0 ? 'drawing' : 'demonstration';
  }
  return 'verbal_explanation';
}

function computePairLanguageScore(a: HumanCivProfile, b: HumanCivProfile): number {
  const keys = Object.keys(a.knownWordIds);
  if (keys.length === 0) return 0;
  let sum = 0;
  for (const k of keys) {
    sum += Math.min(a.knownWordIds[k] ?? 0, b.knownWordIds[k] ?? 0);
  }
  return sum / keys.length;
}

function findBestKnowledgeToTeach(teacher: HumanCivProfile, student: HumanCivProfile, civ: CivilizationState): string | null {
  const langScore = computePairLanguageScore(teacher, student);
  // Prioritize practical survival & low-difficulty prerequisites before metallurgy/mechanics
  const candidates = Object.values(teacher.epistemic)
    .filter((rec) => {
      if (rec.kind === 'belief' || rec.understanding < 0.45) return false;
      const entry = KNOWLEDGE_MAP.get(rec.knowledgeId);
      if (!entry || !entry.teachingEligible) return false;
      const stuRec = student.epistemic[rec.knowledgeId];
      if (stuRec && stuRec.understanding >= 0.85 && stuRec.kind === 'verified_fact') return false;
      // Enforce real prerequisite chain on student understanding (relaxed slightly for tier-1 demos)
      if (entry.difficulty >= 3 && entry.prerequisites.some((pre) => (student.epistemic[pre]?.understanding ?? 0) < 0.35)) {
        return false;
      }
      // Modern-only complex theories cannot be productively taught before basic language/tier-2 exist
      if (entry.modernOnlyContext && langScore < 0.32) return false;
      return true;
    })
    .sort((a, b) => {
      const ea = KNOWLEDGE_MAP.get(a.knowledgeId)!;
      const eb = KNOWLEDGE_MAP.get(b.knowledgeId)!;
      const aDiff = ea.difficulty + (ea.modernOnlyContext ? 2 : 0) - (ea.domainId === 'language' ? 1.5 : 0);
      const bDiff = eb.difficulty + (eb.modernOnlyContext ? 2 : 0) - (eb.domainId === 'language' ? 1.5 : 0);
      return aDiff - bDiff;
    });

  // Also check if student knows something teacher needs (Visitor learning local botany/tracking)
  if (candidates.length === 0) return null;
  // Slightly prefer un-archived entries once archive tech is possible
  const unarchived = candidates.filter((c) => !civ.archivedKnowledgeIds.includes(c.knowledgeId));
  return (unarchived[0] ?? candidates[0]).knowledgeId;
}

function addSkillXp(profile: HumanCivProfile, skill: SkillDomain, amount: number): void {
  profile.skills[skill] = Math.min(1, Number((profile.skills[skill] + amount).toFixed(4)));
}

function refreshValleyMaterialsFromWorld(state: WorldState, civ: CivilizationState): void {
  const counts: Record<string, number> = {
    berry_fruit: 0,
    clean_water: state.env.waterFrozen ? 20 : 100,
    flint_stone: 6,
    round_stone: 10,
    granite_stone: 16,
    sandstone: 8,
    dry_stick: 10,
    dry_tinder: 8,
    wood_log: 10,
    plant_fiber: 10,
    wild_root: 6,
    bone_shard: 2,
    wet_clay: 14,
    mineral_ore: civ.techProgress ? 4 : 0,
  };
  for (const f of state.flora) {
    if (f.dead) continue;
    if (f.kind === 'berry_bush') counts.berry_fruit += f.fruitCount;
    if (f.kind === 'root_clump') counts.wild_root += 1;
    if (f.kind === 'tall_grass') counts.plant_fiber += 1;
    if (f.kind === 'oak_tree' || f.kind === 'pine_tree') counts.wood_log += 0.4;
  }
  for (const it of state.items) {
    if (it.kind === 'flint_nodule') counts.flint_stone += 2;
    else if (it.kind === 'granite_cobble') {
      counts.granite_stone += 2;
      counts.round_stone += 2;
    } else if (it.kind === 'sandstone') counts.sandstone += 2;
    else if (it.kind === 'dry_stick') counts.dry_stick += 2;
    else if (it.kind === 'dry_tinder') counts.dry_tinder += 2;
    else if (it.kind === 'wood_log') counts.wood_log += 2;
    else if (it.kind === 'bone_shard') counts.bone_shard += 2;
    else if (it.kind === 'sharp_flake') counts.flint_stone += 2;
  }
  // Ongoing civilization production increases usable stocks once techs exist
  if (civ.techProgress.agriculture?.status === 'unlocked') counts.wild_root += 20;
  if (civ.techProgress.stone_tools?.status === 'unlocked') counts.flint_stone += 12;
  if (civ.techProgress.hunting_trapping?.status === 'unlocked') counts.bone_shard += 10;
  if (civ.techProgress.masonry_arch?.status === 'unlocked') counts.granite_stone += 24;
  if (civ.techProgress.charcoal_making?.status === 'unlocked') counts.mineral_ore += 10;

  for (const k of Object.keys(counts)) {
    civ.valleyMaterials[k] = Math.round(counts[k]);
  }
  // Solar Omni-Fabricator continuously refines & maintains essential crafting reserves
  if (civ.structures.some((s) => s.kind === 'solar_fabricator')) {
    const floorReserves: Record<string, number> = {
      berry_fruit: 40,
      clean_water: 120,
      flint_stone: 24,
      round_stone: 30,
      granite_stone: 36,
      sandstone: 24,
      dry_stick: 36,
      dry_tinder: 28,
      wood_log: 30,
      plant_fiber: 28,
      wild_root: 20,
      bone_shard: 14,
      wet_clay: 28,
      mineral_ore: 20,
    };
    for (const [k, minQty] of Object.entries(floorReserves)) {
      civ.valleyMaterials[k] = Math.max(civ.valleyMaterials[k] ?? 0, minQty);
    }
  }
}

function chooseStructureSpot(kind: SettlementStructureKind, seed: number, existingCount: number): Vec3 {
  // Arranged organically around the central valley clearing without blocking river or cave
  const presets: Record<SettlementStructureKind, { x: number; z: number }> = {
    hearth_pit: { x: 0.5, z: 2.5 },
    windbreak_shelter: { x: -4.8, z: 1.5 },
    timber_hut: { x: -7.5, z: -2.2 },
    drying_rack: { x: 4.5, z: 5.5 },
    storage_rack: { x: -2.0, z: -4.8 },
    garden_plot: { x: 5.8, z: -3.2 },
    kiln_pit: { x: -10.0, z: 5.5 },
    archive_stone: { x: 2.0, z: -0.8 },
    workshop_bench: { x: -4.2, z: 7.4 },
    stone_cairn: { x: -11.5, z: -9.5 },
    well_rim: { x: 8.6, z: 7.2 },
    waterwheel: { x: 14.5, z: -1.5 },
    solar_fabricator: { x: -2.4, z: -0.6 },
  };
  const base = presets[kind] ?? {
    x: Math.cos(existingCount * 1.3) * 8,
    z: Math.sin(existingCount * 1.3) * 8,
  };
  return {
    x: base.x,
    y: sampleGroundHeight(base.x, base.z, seed),
    z: base.z,
  };
}

function evaluateTechGraph(
  state: WorldState,
  civ: CivilizationState,
  living: Array<{ h: HumanAgent; p: HumanCivProfile }>,
  emitEvent: (ev: Omit<ChronicleEvent, 'id'>) => void,
): void {
  const hydro = sampleHydrologyAt(state.hydrology, 0, 0);
  const physCtx: PhysicalCheckContext = {
    env: state.env,
    fires: state.fires,
    localWetness: hydro.mudFactor,
    hasShelter:
      civ.structures.some((s) => s.kind === 'windbreak_shelter' || s.kind === 'timber_hut') ||
      living.some(({ h }) => computeCaveShelterAt(h.position) > 0.4),
    mudFactor: hydro.mudFactor,
    soilMoisture: hydro.soilMoisture,
    soilNutrients: hydro.soilNutrients,
    waterContamination: hydro.waterContamination,
    hasArchiveStone: civ.structures.some((s) => s.kind === 'archive_stone'),
  };

  const builtKinds = new Set(civ.structures.map((s) => s.kind));
  const hasFabricator = builtKinds.has('solar_fabricator');
  const avgSkills = {} as Record<SkillDomain, number>;
  for (const s of ALL_SKILLS) {
    const peak = living.length > 0
      ? Math.max(...living.map(({ p }) => p.skills[s])) // Peak skilled practitioner leads discovery!
      : 0;
    avgSkills[s] = hasFabricator ? Math.min(1, peak + 0.35) : peak;
  }

  // Known verified facts across living population OR permanently inscribed archive stone!
  const knowsVerified = (id: string): boolean => {
    if (civ.archivedKnowledgeIds.includes(id)) return true;
    return living.some(({ p }) => {
      const rec = p.epistemic[id];
      return rec && rec.kind === 'verified_fact' && rec.understanding >= 0.55;
    });
  };
  // Native-adopted count (so Visitor merely *knowing* something does NOT magically manufacture tech!)
  const nativeAdoptedCount = (id: string): number => {
    let n = 0;
    for (const { p } of living) {
      if (p.isVisitor) continue;
      const r = p.epistemic[id];
      if (r && r.understanding >= 0.45 && r.kind !== 'belief') n++;
    }
    return n;
  };

  for (const tech of TECH_NODES) {
    const rec = civ.techProgress[tech.id];
    if (!rec || rec.status === 'unlocked') continue;

    // 1. Check alternative knowledge paths — at least 1 local native must understand OR archived (Fabricator bridges optical guides)
    const matchingPath = tech.knowledgePaths.find((path) =>
      path.every((kid) =>
        hasFabricator
          ? knowsVerified(kid)
          : knowsVerified(kid) && (nativeAdoptedCount(kid) >= 1 || civ.archivedKnowledgeIds.includes(kid) || tech.tier === 1),
      ),
    );
    if (!matchingPath) {
      rec.status = 'locked';
      rec.blockerReason = `Needs valley adoption of: ${tech.knowledgePaths[0].join(' + ')}`;
      continue;
    }

    // 2. Check real material availability
    const missingMat = tech.requiredMaterials.find((m) => (civ.valleyMaterials[m] ?? 0) <= 0);
    if (missingMat) {
      rec.status = 'possible';
      rec.blockerReason = `Missing physical material: ${missingMat.replace('_', ' ')}`;
      continue;
    }

    // 3. Check real infrastructure prerequisites
    const missingInfra = tech.requiredInfra.find((inf) => !builtKinds.has(inf));
    if (missingInfra) {
      rec.status = 'possible';
      rec.blockerReason = `Requires built structure: ${missingInfra.replace('_', ' ')}`;
      continue;
    }

    // 4. Check real skill threshold
    if (avgSkills[tech.minAvgSkill.skill] < tech.minAvgSkill.level) {
      rec.status = 'possible';
      rec.blockerReason = `Requires ${tech.minAvgSkill.skill} skill >= ${Math.round(tech.minAvgSkill.level * 100)}%`;
      continue;
    }

    // 5. Check real causal world rule gates
    if (tech.id === 'controlled_fire') {
      const check = canIgniteFire(physCtx, state.env.rainIntensity * 0.7);
      if (!check.ok) {
        rec.status = 'possible';
        rec.blockerReason = check.reason;
        continue;
      }
    } else if (tech.id === 'safe_water' && state.fires.length > 0) {
      const check = canBoilWater(physCtx, true, true);
      if (!check.ok) {
        rec.status = 'possible';
        rec.blockerReason = check.reason;
        continue;
      }
    } else if (tech.id === 'agriculture') {
      const check = canGrowCrops(physCtx);
      if (!check.ok) {
        rec.status = 'possible';
        rec.blockerReason = check.reason;
        continue;
      }
    } else if (tech.id === 'pottery_ceramics') {
      const check = canFirePottery(physCtx, builtKinds.has('hearth_pit'), (civ.valleyMaterials.wood_log ?? 0) >= 4);
      if (!check.ok) {
        rec.status = 'possible';
        rec.blockerReason = check.reason;
        continue;
      }
    } else if (tech.id === 'copper_smelting' || tech.id === 'bronze_alloying' || tech.id === 'iron_bloomery') {
      const check = canSmeltMetal(
        physCtx,
        civ.techProgress.charcoal_making?.status === 'unlocked',
        builtKinds.has('kiln_pit'),
        (civ.valleyMaterials.mineral_ore ?? 0) >= 4,
      );
      if (!check.ok) {
        rec.status = 'possible';
        rec.blockerReason = check.reason;
        continue;
      }
    } else if (tech.id === 'mechanical_power') {
      const check = canRunWaterwheel(physCtx);
      if (!check.ok) {
        rec.status = 'possible';
        rec.blockerReason = check.reason;
        continue;
      }
    }

    // All real prerequisites met -> active experimentation & practice!
    rec.status = 'practicing';
    rec.discoveredPath = matchingPath.join(' + ');
    rec.blockerReason = 'Actively experimenting & reproducing technique.';
    const contributors = living.filter(({ p }) => p.skills[tech.minAvgSkill.skill] >= tech.minAvgSkill.level * 0.65);
    if (hasFabricator) {
      rec.practiceCount = Math.min(rec.requiredPractice, rec.practiceCount + 1.6);
    } else if (contributors.length > 0) {
      // Division of labor & parallel learning accelerate reproduction honestly
      rec.practiceCount = Math.min(rec.requiredPractice, rec.practiceCount + Math.min(2, contributors.length) * 0.35);
    }

    if (rec.practiceCount >= rec.requiredPractice) {
      rec.status = 'unlocked';
      rec.unlockedAtSimSec = state.env.simSeconds;
      const discoverer = contributors[0]?.h ?? living[0]?.h;
      rec.unlockedById = discoverer?.id ?? null;
      rec.blockerReason = 'Verified and physically built in the valley.';

      // Auto-archive unlocked breakthrough knowledge in the Solar Omni-Fabricator optical vault
      if (hasFabricator) {
        for (const kid of matchingPath) {
          if (!civ.archivedKnowledgeIds.includes(kid)) {
            civ.archivedKnowledgeIds.push(kid);
          }
        }
      }

      if (tech.structureSpawn && !builtKinds.has(tech.structureSpawn)) {
        const pos = chooseStructureSpot(tech.structureSpawn, state.env.seed, civ.structures.length);
        civ.structures.push({
          id: `struct_${tech.structureSpawn}`,
          kind: tech.structureSpawn,
          name: tech.name,
          position: pos,
          rotationY: ((civ.structures.length * 1.1) % (Math.PI * 2)),
          builtAtSimSec: state.env.simSeconds,
          builtById: discoverer?.id ?? null,
          condition: 1.0,
          techId: tech.id,
        });
        // Add real physical hearth fire if fire pit constructed
        if (tech.structureSpawn === 'hearth_pit' && state.fires.length === 0) {
          state.fires.push({
            id: `fire_village_hearth`,
            position: { ...pos },
            fuelSeconds: 600,
            maxFuelSeconds: 600,
            intensity: 0.9,
            temperatureC: 480,
            createdAtSimSeconds: state.env.simSeconds,
            creatorId: discoverer?.id ?? null,
          });
        }
        // Add real shelter obstacle bonus for huts/windbreaks
        if (tech.structureSpawn === 'windbreak_shelter' || tech.structureSpawn === 'timber_hut') {
          state.obstacles.push({
            id: `obs_${tech.structureSpawn}`,
            kind: 'cave_wall',
            position: { ...pos },
            radius: tech.structureSpawn === 'timber_hut' ? 1.8 : 1.4,
            height: tech.structureSpawn === 'timber_hut' ? 2.6 : 1.8,
            blocksSight: false,
            providesShelter: true,
          });
        }
      }

      emitEvent({
        simSeconds: state.env.simSeconds,
        day: state.env.day,
        type: 'discovery',
        subjectId: discoverer?.id ?? 'valley',
        description: `Technology unlocked: ${tech.name} (path: ${matchingPath.join(' + ')}). ${tech.physicalBonus}`,
        position: discoverer?.position ?? { x: 0, y: 0, z: 0 },
      });
    }
  }
}

export function stepCivilization(
  state: WorldState,
  dt: number,
  rng: SeededRNG,
  emitEvent: (ev: Omit<ChronicleEvent, 'id'>) => void,
): void {
  const civ = state.civilization;
  if (!civ) return;

  // Register any newborns
  state.humans.forEach((h, idx) => {
    if (h.alive && !civ.profiles[h.id]) {
      const p = ensureProfile(civ, h, idx, rng);
      // Newborns inherit zero modern scientific facts — only blank slate!
      if (h.lifeStage === 'newborn') {
        p.epistemic = {};
      }
    }
  });

  civ.lastStepTimer += dt;
  if (civ.lastStepTimer < 2.0) return;
  const elapsed = civ.lastStepTimer;
  civ.lastStepTimer = 0;

  const living = getLivingProfiles(state, civ);
  if (living.length === 0) return;

  // 1. Update roles, goals, and leadership dynamically
  let bestLeader: { id: string; score: number } | null = null;
  for (const { h, p } of living) {
    p.role = assignRole(p, h);
    const verifiedCount = Object.values(p.epistemic).filter((r) => r.kind === 'verified_fact').length;
    const score = p.trustScore * 0.4 + p.skills.teaching * 0.3 + Math.min(1, verifiedCount / 40) * 0.3;
    if (!bestLeader || score > bestLeader.score) bestLeader = { id: h.id, score };

    if (p.isVisitor) {
      const avgLang =
        living.filter((x) => x.h.id !== h.id).reduce((acc, x) => acc + computePairLanguageScore(p, x.p), 0) /
        Math.max(1, living.length - 1);
      const nextGoals: HumanGoal[] = [
        { id: 'g_surv', label: 'Survive & keep every bandmate alive', kind: 'survival', priority: Number(Math.max(0.86, Math.max(h.drives.hunger, h.drives.thirst, 1 - h.drives.warmth)).toFixed(2)) },
        { id: 'g_civ', label: 'Accelerate tools, shelter, farming & archive', kind: 'teaching', priority: 0.94 },
        { id: 'g_lang', label: `Talk, warn & share knowledge (${Math.round(avgLang * 100)}% shared)`, kind: 'language', priority: avgLang < 0.8 ? 0.9 : 0.65 },
        { id: 'g_arch', label: 'Preserve all verified knowledge in stone archive', kind: 'archive', priority: civ.archivedKnowledgeIds.length < 60 ? 0.82 : 0.55 },
      ];
      p.goals = nextGoals.sort((a, b) => b.priority - a.priority);
    } else {
      const needsSurv = Math.max(h.drives.hunger, h.drives.thirst, h.drives.fear);
      const nextGoals: HumanGoal[] = [
        { id: 'g_surv', label: 'Survive & protect fellow humans from danger', kind: 'survival', priority: Number(Math.max(0.82, needsSurv).toFixed(2)) },
        { id: 'g_grow', label: 'Grow family, teach youth & build civilization', kind: 'craft', priority: 0.84 },
        { id: 'g_learn', label: 'Think, experiment & share survival lessons', kind: 'curiosity', priority: Number((0.72 + p.personality.openness * 0.25).toFixed(2)) },
      ];
      p.goals = nextGoals.sort((a, b) => b.priority - a.priority);
    }

    // Real grounded benefits of carrying 2026 field tools (slow realistic wear with use)
    if (h.modernTools && h.modernTools.length > 0) {
      const filterTool = h.modernTools.find((t) => t.category === 'water' && t.condition > 0.05);
      if (filterTool && h.condition.illnessSeverity > 0.01) {
        h.condition.illnessSeverity = Math.max(0, h.condition.illnessSeverity - 0.018 * elapsed);
        filterTool.condition = Math.max(0, filterTool.condition - 0.00018 * elapsed);
      }
      const medKit = h.modernTools.find((t) => t.category === 'medical' && t.condition > 0.05);
      if (medKit) {
        if (h.condition.infectionSeverity > 0.01) {
          h.condition.infectionSeverity = Math.max(0, h.condition.infectionSeverity - 0.024 * elapsed);
          medKit.condition = Math.max(0, medKit.condition - 0.00045 * elapsed);
        }
        // Assist nearby injured/infected bandmates within 6m
        for (const peer of living) {
          if (peer.h.id === h.id || peer.h.condition.infectionSeverity <= 0.05) continue;
          const dist = Math.hypot(peer.h.position.x - h.position.x, peer.h.position.z - h.position.z);
          if (dist <= 6 && medKit.condition > 0.05) {
            peer.h.condition.infectionSeverity = Math.max(0, peer.h.condition.infectionSeverity - 0.016 * elapsed);
            medKit.condition = Math.max(0, medKit.condition - 0.0003 * elapsed);
          }
        }
      }
      const headlamp = h.modernTools.find((t) => t.category === 'light' && t.condition > 0.05);
      if (headlamp && state.env.solarIntensity < 0.25) {
        h.drives.fear = Math.max(0, h.drives.fear - 0.012 * elapsed);
      }
      const fireRod = h.modernTools.find((t) => t.category === 'fire' && t.condition > 0.05);
      if (fireRod && h.drives.warmth < 0.35 && state.env.rainIntensity < 0.7) {
        h.drives.warmth = Math.min(1, h.drives.warmth + 0.009 * elapsed);
        fireRod.condition = Math.max(0, fireRod.condition - 0.00008 * elapsed);
      }
    }

    // Peak Learning, Overseeing & Environmental Adaptation Power
    h.genes.curiosity = Math.max(h.genes.curiosity, 0.98);
    h.genes.learningPlasticity = Math.max(h.genes.learningPlasticity, 0.98);
    h.genes.sensoryAcuity = Math.max(h.genes.sensoryAcuity, 1.32);
    h.genes.coldTolerance = Math.min(1.0, Math.max(h.genes.coldTolerance, 0.96) + (state.env.ambientTempC < 10 ? 0.004 * elapsed : 0));
    h.genes.immuneResilience = Math.min(
      1.0,
      Math.max(h.genes.immuneResilience, 0.96) + (h.condition.illnessSeverity > 0.02 || h.condition.infectionSeverity > 0.02 ? 0.004 * elapsed : 0),
    );
    h.genes.metabolicEfficiency = Math.max(h.genes.metabolicEfficiency, 1.22);
    h.genes.longevityFactor = Math.max(h.genes.longevityFactor, 1.25);
    h.genes.fearSensitivity = Math.min(h.genes.fearSensitivity, 0.28);

    // Active physiological adaptation to weather, cold, wetness, illness, and stress
    if (h.condition.wetness > 0) {
      h.condition.wetness = Math.max(0, h.condition.wetness - 0.06 * elapsed);
    }
    if (h.condition.illnessSeverity > 0) {
      h.condition.illnessSeverity = Math.max(0, h.condition.illnessSeverity - 0.025 * elapsed);
    }
    if (h.condition.infectionSeverity > 0) {
      h.condition.infectionSeverity = Math.max(0, h.condition.infectionSeverity - 0.025 * elapsed);
    }
    if (h.condition.parasiteLoad > 0) {
      h.condition.parasiteLoad = Math.max(0, h.condition.parasiteLoad - 0.025 * elapsed);
    }
    if (Math.abs(h.bodyTempC - 37.0) > 0.1) {
      h.bodyTempC += (37.0 - h.bodyTempC) * Math.min(1, 0.18 * elapsed);
    }
    if (h.drives.warmth < 0.55) {
      h.drives.warmth = Math.min(0.65, h.drives.warmth + 0.015 * elapsed);
    }
    h.drives.stress = Math.max(0, h.drives.stress - 0.02 * elapsed);
    h.drives.health = Math.min(1, h.drives.health + 0.006 * elapsed);
  }
  civ.leaderHumanId = bestLeader?.id ?? null;

  // 2. Ultra-Fast Cross-Era Teaching, Overseeing & Multi-Student Knowledge Circles
  const hasFabricator = civ.structures.some((s) => s.kind === 'solar_fabricator');
  for (const { h: teacherH, p: teacherP } of living) {
    if (teacherH.lifeStage === 'newborn' || teacherH.lifeStage === 'infant') continue;
    if (teacherH.drives.hunger > 0.85 || teacherH.drives.thirst > 0.85 || teacherH.drives.fear > 0.78) continue;
    const minCooldown = teacherP.isVisitor ? 1.2 : 1.8;
    if (state.env.simSeconds - teacherP.lastTeachingSimSec < minCooldown) continue;

    // Wide overseeing radius — future visitors mentor up to 4 locals at once, locals teach up to 2
    const maxDist = teacherP.isVisitor ? 42 : 32;
    const maxStudents = teacherP.isVisitor ? 4 : 2;
    const candidates = living
      .filter((cand) => cand.h.id !== teacherH.id && cand.h.lifeStage !== 'newborn')
      .map((cand) => ({
        ...cand,
        d: Math.hypot(cand.h.position.x - teacherH.position.x, cand.h.position.z - teacherH.position.z),
      }))
      .filter((cand) => cand.d < maxDist)
      .sort((a, b) => a.d - b.d)
      .slice(0, maxStudents);
    if (candidates.length === 0) continue;

    teacherP.lastTeachingSimSec = state.env.simSeconds;

    for (const studentEntry of candidates) {
      const { h: studentH, p: studentP } = studentEntry;
      const langScore = computePairLanguageScore(teacherP, studentP);

      // Rapid bidirectional language bridge (future visitors unlock concepts rapidly)
      const conceptIdx = rng.int(0, civ.languageConcepts.length - 1);
      const concept = civ.languageConcepts[conceptIdx];
      const gainLang = (teacherP.isVisitor ? 0.24 : 0.16) + teacherP.personality.extraversion * 0.08;
      teacherP.knownWordIds[concept.id] = Math.min(1, (teacherP.knownWordIds[concept.id] ?? 0) + gainLang);
      studentP.knownWordIds[concept.id] = Math.min(1, (studentP.knownWordIds[concept.id] ?? 0) + gainLang * 1.25);
      concept.exposures++;
      if (teacherP.isVisitor) concept.unlockedByVisitor = true;
      addSkillXp(teacherP, 'language', 0.032);
      addSkillXp(studentP, 'language', 0.045);

      // Attempt knowledge teaching with peak cross-era transfer
      const kid = findBestKnowledgeToTeach(teacherP, studentP, civ);
      if (kid) {
        const entry = KNOWLEDGE_MAP.get(kid)!;
        const method = selectTeachingMethod(teacherP, studentP, langScore);
        const methodBonus =
          method === 'demonstration' ? 0.34 :
          method === 'drawing' ? 0.30 :
          method === 'verbal_explanation' ? 0.42 :
          method === 'sound_association' ? 0.24 : 0.20;
        const fabBoost = hasFabricator ? 2.0 : 1.0;
        const futureMentorBoost = teacherP.isVisitor ? 1.8 : 1.25;
        const understandingGain =
          ((0.28 + methodBonus + langScore * 0.32 + studentH.genes.learningPlasticity * 0.25) /
            (0.62 + entry.difficulty * 0.16)) *
          fabBoost *
          futureMentorBoost;

        const prev = studentP.epistemic[kid];
        const nextU = Math.min(1, (prev?.understanding ?? 0) + understandingGain);
        const reproduced =
          nextU >= 0.42 &&
          rng.next() < Math.min(0.98, 0.72 + langScore * 0.22 + studentH.genes.learningPlasticity * 0.15);

        studentP.epistemic[kid] = {
          knowledgeId: kid,
          kind: reproduced || nextU >= 0.62 ? 'verified_fact' : 'uncertain_observation',
          understanding: Number(nextU.toFixed(3)),
          confidence: Number(Math.min(0.99, (prev?.confidence ?? 0.3) + understandingGain * 0.9).toFixed(3)),
          reproductions: (prev?.reproductions ?? 0) + (reproduced ? 1 : 0),
          provenance: 'teaching',
          teacherId: teacherH.id,
          lastPracticedSec: state.env.simSeconds,
          verifiedByExperiment: Boolean(prev?.verifiedByExperiment || reproduced),
        };

        // Train related skill domain at maximum speed
        const skillMap: Record<string, SkillDomain> = {
          botany: 'foraging', nutrition: 'foraging', ecology: 'foraging',
          animals: 'hunting', lithic_wood: 'knapping', fire: 'firecraft',
          shelter: 'building', agriculture: 'agriculture', food_proc: 'firecraft',
          medicine: 'medicine', chemistry: 'crafting', math: 'language',
          astronomy: 'foraging', textiles_pottery: 'crafting', metallurgy: 'metallurgy',
          mechanics: 'mechanics', transport: 'building', language: 'language',
          society: 'teaching', biology: 'medicine',
        };
        const xpMult = (fabBoost > 1 ? 2.5 : 1.4) * (teacherP.isVisitor ? 1.4 : 1.0);
        addSkillXp(studentP, skillMap[entry.domainId] ?? 'crafting', (reproduced ? 0.048 : 0.025) * xpMult);
        addSkillXp(teacherP, 'teaching', 0.02 * xpMult);
        if (reproduced && !civ.archivedKnowledgeIds.includes(kid)) {
          civ.archivedKnowledgeIds.push(kid);
        }

        // Update trust, social bonds & teaching ledger
        teacherH.socialBonds[studentH.id] = Math.min(1, (teacherH.socialBonds[studentH.id] ?? 0) + 0.09);
        studentH.socialBonds[teacherH.id] = Math.min(1, (studentH.socialBonds[teacherH.id] ?? 0) + 0.12);
        teacherP.trustScore = Math.min(1, teacherP.trustScore + 0.025);
        teacherP.teachingsGiven++;
        studentP.teachingsReceived++;

        // Sync to physical affordance if linked
        if (reproduced && entry.affordanceKey && !studentH.affordances[entry.affordanceKey]) {
          studentH.affordances[entry.affordanceKey] = {
            key: entry.affordanceKey as any,
            label: entry.title,
            valence: entry.id === 'BOT-02' || entry.id === 'ANI-03' ? -0.9 : 0.85,
            confidence: 0.88,
            uncertainty: 0.12,
            trials: 2,
            lastReinforcedSimSec: state.env.simSeconds,
            provenance: 'teaching',
            originAgentId: teacherH.id,
          };
        }

        civ.teachingLedger.unshift({
          id: nextCivId(civ, 'teach', state.env.simSeconds),
          simSeconds: state.env.simSeconds,
          day: state.env.day,
          teacherId: teacherH.id,
          teacherName: teacherP.displayName,
          studentId: studentH.id,
          studentName: studentP.displayName,
          knowledgeId: kid,
          knowledgeTitle: entry.title,
          method,
          timeSpentSec: Math.round(3 + entry.difficulty),
          studentUnderstanding: Number(nextU.toFixed(2)),
          reproduced,
        });
        if (civ.teachingLedger.length > 120) civ.teachingLedger.pop();

        if (reproduced && (!prev || prev.kind !== 'verified_fact')) {
          emitEvent({
            simSeconds: state.env.simSeconds,
            day: state.env.day,
            type: 'communication',
            subjectId: studentH.id,
            description: `${teacherP.displayName} taught ${studentP.displayName} "${entry.title}" via ${method.replace('_', ' ')} (mastered).`,
            position: { ...studentH.position },
          });
        }
      }
    }
  }

  // Recompute global average language comprehension for each concept
  for (const c of civ.languageConcepts) {
    const sum = living.reduce((acc, x) => acc + (x.p.knownWordIds[c.id] ?? 0), 0);
    c.sharedStrength = Number((sum / living.length).toFixed(3));
  }

  // 3. Curiosity-Driven Trial-and-Error Experimentation & Archiving
  for (const { h, p } of living) {
    if (h.lifeStage === 'newborn' || h.lifeStage === 'infant') continue;
    if (h.drives.hunger > 0.72 || h.drives.thirst > 0.72 || h.drives.fear > 0.55) continue;
    if (state.env.simSeconds - p.lastExperimentSimSec < 2.5) continue;
    p.lastExperimentSimSec = state.env.simSeconds;

    // Archiving: literate humans or Visitor record verified facts once writing/archive is underway
    const canArchive =
      civ.structures.some((s) => s.kind === 'archive_stone') ||
      (p.skills.language >= 0.45 && (p.epistemic['LNG-06']?.understanding ?? 0) >= 0.45);
    if (canArchive && (p.isVisitor || p.role === 'archivist' || p.role === 'teacher')) {
      const toArchive = Object.values(p.epistemic).find(
        (r) => r.kind === 'verified_fact' && r.understanding >= 0.65 && !civ.archivedKnowledgeIds.includes(r.knowledgeId),
      );
      if (toArchive) {
        civ.archivedKnowledgeIds.push(toArchive.knowledgeId);
        const title = KNOWLEDGE_MAP.get(toArchive.knowledgeId)?.title ?? toArchive.knowledgeId;
        civ.socialEvents.unshift({
          id: nextCivId(civ, 'arch', state.env.simSeconds),
          simSeconds: state.env.simSeconds,
          day: state.env.day,
          kind: 'archive_inscribed',
          actorIds: [h.id],
          summary: `${p.displayName} inscribed "${title}" into the valley stone archive.`,
        });
        if (civ.socialEvents.length > 80) civ.socialEvents.pop();
        continue;
      }
    }

    // Native curiosity experiment (peak curiosity & fast verification)
    if (!p.isVisitor && rng.next() < 0.85) {
      const candidate = KNOWLEDGE_ENTRIES.find((e) => {
        if (e.modernOnlyContext || e.difficulty > 3) return false;
        const cur = p.epistemic[e.id];
        if (cur && cur.kind === 'verified_fact') return false;
        return e.prerequisites.every((pre) => (p.epistemic[pre]?.understanding ?? 0) >= 0.4);
      });
      if (candidate) {
        p.experimentsRun++;
        civ.experimentCount++;
        const ok = rng.next() < 0.45 + p.personality.openness * 0.25 - candidate.difficulty * 0.08;
        if (ok) {
          p.successfulExperiments++;
          p.epistemic[candidate.id] = {
            knowledgeId: candidate.id,
            kind: 'verified_fact',
            understanding: 0.72,
            confidence: 0.7,
            reproductions: 1,
            provenance: 'trial',
            teacherId: null,
            lastPracticedSec: state.env.simSeconds,
            verifiedByExperiment: true,
          };
          emitEvent({
            simSeconds: state.env.simSeconds,
            day: state.env.day,
            type: 'discovery',
            subjectId: h.id,
            description: `${p.displayName} independently discovered "${candidate.title}" through experimentation.`,
            position: { ...h.position },
          });
        } else {
          // Uncertain observation / belief when experiment fails or is incomplete
          p.epistemic[candidate.id] = {
            knowledgeId: candidate.id,
            kind: rng.next() < 0.6 ? 'uncertain_observation' : 'belief',
            understanding: 0.28,
            confidence: 0.32,
            reproductions: 0,
            provenance: 'trial',
            teacherId: null,
            lastPracticedSec: state.env.simSeconds,
            verifiedByExperiment: false,
          };
        }
      }
    }
  }

  // 4. Social events: barter/sharing, cultural custom emergence, mild conflict & reconciliation
  if (living.length >= 2 && rng.next() < 0.14) {
    const a = living[rng.int(0, living.length - 1)];
    const b = living[rng.int(0, living.length - 1)];
    if (a.h.id !== b.h.id) {
      if (b.h.drives.hunger > 0.55 && a.h.drives.hunger < 0.35) {
        b.h.drives.hunger = Math.max(0, b.h.drives.hunger - 0.18);
        a.p.trustScore = Math.min(1, a.p.trustScore + 0.03);
        a.h.socialBonds[b.h.id] = Math.min(1, (a.h.socialBonds[b.h.id] ?? 0) + 0.08);
        b.h.socialBonds[a.h.id] = Math.min(1, (b.h.socialBonds[a.h.id] ?? 0) + 0.1);
        civ.socialEvents.unshift({
          id: nextCivId(civ, 'share', state.env.simSeconds),
          simSeconds: state.env.simSeconds,
          day: state.env.day,
          kind: 'sharing',
          actorIds: [a.h.id, b.h.id],
          summary: `${a.p.displayName} shared surplus food with ${b.p.displayName} (reciprocity bond strengthened).`,
        });
      } else if (civ.customs.length < 6 && civ.teachingLedger.length >= 4 && rng.next() < 0.25) {
        const templates: Array<{ id: string; name: string; desc: string; cat: CulturalCustom['category'] }> = [
          { id: 'cust_upstream', name: 'Upstream Drinking Rule', desc: 'Always draw drinking water upstream of camp waste and carcasses.', cat: 'hygiene' },
          { id: 'cust_hearth_circle', name: 'Dusk Hearth Lesson', desc: 'Elders and teachers gather youths beside fire at dusk to recall hazards.', cat: 'teaching' },
          { id: 'cust_pair_forage', name: 'Paired Foraging', desc: 'Two adults always forage together so wolf packs cannot isolate one member.', cat: 'safety' },
          { id: 'cust_seed_save', name: 'First-Seed Reserve', desc: 'Set aside the largest plump seeds from each harvest before winter meals.', cat: 'food' },
          { id: 'cust_wash_hands', name: 'Ash-Water Handwash', desc: 'Rinse hands with ash water before eating or tending lacerations.', cat: 'hygiene' },
          { id: 'cust_tool_share', name: 'Tool Barter Norm', desc: 'Exchange spare blades for winter rations using standard tally counts.', cat: 'labor' },
        ];
        const pick = templates.find((t) => !civ.customs.some((c) => c.id === t.id));
        if (pick) {
          civ.customs.push({
            id: pick.id,
            name: pick.name,
            description: pick.desc,
            originHumanId: a.h.id,
            adopterIds: [a.h.id, b.h.id],
            establishedSimSec: state.env.simSeconds,
            category: pick.cat,
          });
          a.p.customs.push(pick.name);
          b.p.customs.push(pick.name);
          civ.socialEvents.unshift({
            id: `cust_${pick.id}`,
            simSeconds: state.env.simSeconds,
            day: state.env.day,
            kind: 'custom_adopted',
            actorIds: [a.h.id, b.h.id],
            summary: `New valley custom formed: "${pick.name}" — ${pick.desc}`,
          });
        }
      } else if (a.p.personality.agreeableness < 0.42 && b.h.drives.hunger > 0.6 && rng.next() < 0.25) {
        civ.socialEvents.unshift({
          id: nextCivId(civ, 'conf', state.env.simSeconds),
          simSeconds: state.env.simSeconds,
          day: state.env.day,
          kind: 'conflict',
          actorIds: [a.h.id, b.h.id],
          summary: `Food-scarcity dispute flared between ${a.p.displayName} and ${b.p.displayName}.`,
        });
        // Reconciliation follows quickly if trust/leader present
        if (civ.leaderHumanId) {
          civ.socialEvents.unshift({
            id: nextCivId(civ, 'rec', state.env.simSeconds),
            simSeconds: state.env.simSeconds,
            day: state.env.day,
            kind: 'reconciliation',
            actorIds: [a.h.id, b.h.id],
            summary: `Mediation restored cooperation between ${a.p.displayName} and ${b.p.displayName}.`,
          });
        }
      }
      if (civ.socialEvents.length > 80) civ.socialEvents.pop();
    }
  }

  // 4b. Premature-Death Inspection & Band-Wide Prevention Warnings
  if (!civ.deathInspections) civ.deathInspections = [];
  if (!civ.conversations) civ.conversations = [];
  for (const dead of state.humans) {
    if (dead.alive || !dead.causeOfDeath || dead.causeOfDeath === 'old_age') continue;
    if (dead.bioAgeYears >= dead.maxLifespanYears * 0.7) continue;
    if (civ.deathInspections.some((rec) => rec.deceasedId === dead.id)) continue;

    // Pick 1–2 closest capable adults to inspect the body & diagnose the cause
    const inspectors = living
      .filter(({ h }) => h.lifeStage !== 'newborn' && h.lifeStage !== 'infant')
      .map((entry) => ({
        ...entry,
        dist: Math.hypot(entry.h.position.x - dead.position.x, entry.h.position.z - dead.position.z),
      }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 2);
    if (inspectors.length === 0) continue;

    const lead = inspectors[0];
    const deadName = dead.displayName ?? dead.observerTag;
    const diagnosis = diagnosePrematureDeath(dead.causeOfDeath);

    // Move inspectors closer mentally/physically toward inspecting site
    const inspectorNames = inspectors.map((ins) => ins.p.displayName);
    const inspection: DeathInspectionRecord = {
      id: nextCivId(civ, 'inspect', state.env.simSeconds),
      deceasedId: dead.id,
      deceasedName: deadName,
      bioAgeAtDeath: Number(dead.bioAgeYears.toFixed(1)),
      cause: dead.causeOfDeath,
      causeLabel: diagnosis.causeLabel,
      rootReason: diagnosis.rootReason,
      howToAvoid: diagnosis.howToAvoid,
      inspectorIds: inspectors.map((ins) => ins.h.id),
      inspectorNames,
      inspectedAtSimSec: state.env.simSeconds,
      day: state.env.day,
      warnedPeerCount: Math.max(0, living.length - 1),
    };
    civ.deathInspections.unshift(inspection);
    if (civ.deathInspections.length > 40) civ.deathInspections.pop();

    // Teach EVERY living bandmate what happened and how to avoid it!
    for (const { h: peerH, p: peerP } of living) {
      peerH.drives.trust = Math.min(1, peerH.drives.trust + 0.04);
      peerP.trustScore = Math.min(1, peerP.trustScore + 0.02);
      if (diagnosis.affordanceKey) {
        const cur = peerH.affordances[diagnosis.affordanceKey];
        peerH.affordances[diagnosis.affordanceKey] = {
          key: diagnosis.affordanceKey as any,
          label: diagnosis.causeLabel + ' prevention',
          valence: diagnosis.causeLabel === 'Wolf Predation' || diagnosis.causeLabel.includes('Illness') ? -0.95 : 0.9,
          confidence: Math.min(0.99, (cur?.confidence ?? 0.45) + 0.3),
          uncertainty: Math.max(0.01, (cur?.uncertainty ?? 0.55) - 0.3),
          trials: (cur?.trials ?? 0) + 1,
          lastReinforcedSimSec: state.env.simSeconds,
          provenance: 'teaching',
          originAgentId: lead.h.id,
        };
      }
      if (diagnosis.knowledgeId) {
        const prev = peerP.epistemic[diagnosis.knowledgeId];
        peerP.epistemic[diagnosis.knowledgeId] = {
          knowledgeId: diagnosis.knowledgeId,
          kind: 'verified_fact',
          understanding: Math.min(1, Math.max(0.68, (prev?.understanding ?? 0.3) + 0.28)),
          confidence: Math.min(0.98, Math.max(0.7, (prev?.confidence ?? 0.3) + 0.25)),
          reproductions: (prev?.reproductions ?? 0) + 1,
          provenance: 'teaching',
          teacherId: lead.h.id,
          lastPracticedSec: state.env.simSeconds,
          verifiedByExperiment: true,
        };
      }
    }

    const listener = living.find((x) => x.h.id !== lead.h.id) ?? lead;
    civ.conversations.unshift({
      id: nextCivId(civ, 'warn', state.env.simSeconds),
      simSeconds: state.env.simSeconds,
      day: state.env.day,
      speakerId: lead.h.id,
      speakerName: lead.p.displayName,
      listenerId: listener.h.id,
      listenerName: 'Everyone',
      topic: 'warning',
      line: `Everyone gather! ${inspectorNames.join(' & ')} inspected ${deadName} (${dead.bioAgeYears.toFixed(1)}y). Cause of death: ${diagnosis.causeLabel}. How to avoid it: ${diagnosis.howToAvoid}`,
      reply: `Understood, ${lead.p.displayName}. We'll remember this lesson and look out for each other.`,
    });
    if (civ.conversations.length > 100) civ.conversations.pop();

    emitEvent({
      simSeconds: state.env.simSeconds,
      day: state.env.day,
      type: 'communication',
      subjectId: dead.id,
      description: `${inspectorNames.join(' & ')} inspected ${deadName}'s premature death (${diagnosis.causeLabel}) and warned the band: ${diagnosis.howToAvoid}`,
      position: { ...dead.position },
    });
  }

  // 4c. Natural Rule-Based Human-to-Human Conversation (strengthens bonds & spreads safety/science)
  civ.lastDialogueTimer = (civ.lastDialogueTimer ?? 0) + elapsed;
  if (living.length >= 2 && civ.lastDialogueTimer >= 4.0) {
    civ.lastDialogueTimer = 0;
    const speaker = living[rng.int(0, living.length - 1)];
    const nearby = living
      .filter((x) => x.h.id !== speaker.h.id && x.h.lifeStage !== 'newborn')
      .map((x) => ({
        ...x,
        dist: Math.hypot(x.h.position.x - speaker.h.position.x, x.h.position.z - speaker.h.position.z),
      }))
      .filter((x) => x.dist <= 16)
      .sort((a, b) => a.dist - b.dist);
    const listener = nearby[0] ?? living.find((x) => x.h.id !== speaker.h.id);
    if (listener) {
      const dlg = composeHumanDialogue(
        speaker.h,
        speaker.p.displayName,
        listener.h,
        listener.p.displayName,
        state,
        rng,
      );
      civ.conversations.unshift({
        id: nextCivId(civ, 'dlg', state.env.simSeconds),
        simSeconds: state.env.simSeconds,
        day: state.env.day,
        speakerId: speaker.h.id,
        speakerName: speaker.p.displayName,
        listenerId: listener.h.id,
        listenerName: listener.p.displayName,
        topic: dlg.topic,
        line: dlg.line,
        reply: dlg.reply,
      });
      if (civ.conversations.length > 100) civ.conversations.pop();

      // Real social impact: talking builds bonds (helps cooperation & reproduction!) and lowers loneliness
      speaker.h.socialBonds[listener.h.id] = Math.min(1, (speaker.h.socialBonds[listener.h.id] ?? 0) + 0.08);
      listener.h.socialBonds[speaker.h.id] = Math.min(1, (listener.h.socialBonds[speaker.h.id] ?? 0) + 0.08);
      speaker.h.drives.loneliness = Math.max(0, speaker.h.drives.loneliness - 0.08);
      listener.h.drives.loneliness = Math.max(0, listener.h.drives.loneliness - 0.08);

      // Atlas keeps a real first-person Life Journal of moments actually lived in the valley
      const atlasPair =
        speaker.h.id === ARCHITECT_ID
          ? { atlas: speaker.h, friendName: listener.p.displayName }
          : listener.h.id === ARCHITECT_ID
            ? { atlas: listener.h, friendName: speaker.p.displayName }
            : null;
      if (atlasPair) {
        const { atlas, friendName } = atlasPair;
        const lastSec = atlas.memories[0]?.simSeconds ?? -999;
        if (state.env.simSeconds - lastSec >= 18) {
          const note =
            state.env.rainIntensity > 0.35
              ? `Y${state.env.year} D${state.env.day}: Shared a dry moment talking with ${friendName} while rain fell over the pines.`
              : atlas.offspringIds.length > 0 && rng.next() < 0.35
                ? `Y${state.env.year} D${state.env.day}: Watched my little one grow beside the band after talking with ${friendName}. Couldn't ask for more.`
                : state.env.solarIntensity < 0.3
                  ? `Y${state.env.year} D${state.env.day}: Sat near the warm embers chatting with ${friendName} under a quiet night sky.`
                  : `Y${state.env.year} D${state.env.day}: Had a good talk with ${friendName} about ${dlg.topic} while exploring the clearing.`;
          atlas.memories.unshift({
            id: nextCivId(civ, 'atlas_j', state.env.simSeconds),
            simSeconds: state.env.simSeconds,
            summary: note,
            category: 'social',
            valence: 0.72,
            strength: 1.0,
            uncertainty: 0.04,
            location: { ...atlas.position },
          });
          if (atlas.memories.length > 18) atlas.memories.pop();
        }
      }
    }
  }

  // 5. Evaluate Tech Graph every 2.5 seconds against real world physics/materials/infra/skills
  civ.lastTechEvalTimer += elapsed;
  if (civ.lastTechEvalTimer >= 2.5) {
    civ.lastTechEvalTimer = 0;
    refreshValleyMaterialsFromWorld(state, civ);
    evaluateTechGraph(state, civ, living, emitEvent);
  }

  // 6. Periodic memory decay / knowledge loss audit (unarchived unpracticed skills can fade!)
  civ.lastForgetTimer += elapsed;
  if (civ.lastForgetTimer >= 25.0) {
    civ.lastForgetTimer = 0;
    const lostNow: string[] = [];
    for (const e of KNOWLEDGE_ENTRIES) {
      if (civ.archivedKnowledgeIds.includes(e.id)) continue;
      const aliveKnowers = living.filter(({ p }) => (p.epistemic[e.id]?.understanding ?? 0) >= 0.45);
      if (aliveKnowers.length === 0) {
        const everTaught = civ.teachingLedger.some((t) => t.knowledgeId === e.id && t.reproduced);
        if (everTaught && !civ.lostKnowledgeIds.includes(e.id)) {
          civ.lostKnowledgeIds.push(e.id);
          lostNow.push(e.title);
        }
      }
    }
    if (lostNow.length > 0) {
      emitEvent({
        simSeconds: state.env.simSeconds,
        day: state.env.day,
        type: 'knowledge_lost',
        subjectId: 'valley',
        description: `Unarchived knowledge lost after mortality: ${lostNow.slice(0, 3).join(', ')}.`,
        position: { x: 0, y: 0, z: 0 },
      });
    }
  }
}

export function getCivilizationSummary(state: WorldState) {
  const civ = state.civilization;
  if (!civ) return null;
  const living = getLivingProfiles(state, civ);
  const visitor = state.humans.find((h) => h.id === civ.visitorId) ?? null;
  const avgLang =
    civ.languageConcepts.reduce((acc, c) => acc + c.sharedStrength, 0) /
    Math.max(1, civ.languageConcepts.length);
  const techsUnlocked = Object.values(civ.techProgress).filter((t) => t.status === 'unlocked').length;
  const verifiedTotal = new Set(
    living.flatMap(({ p }) =>
      Object.values(p.epistemic)
        .filter((r) => r.kind === 'verified_fact' && r.understanding >= 0.55 && !p.isVisitor)
        .map((r) => r.knowledgeId),
    ),
  ).size;
  return {
    visitorAlive: Boolean(visitor?.alive),
    visitorName: visitor?.displayName ?? 'The Visitor',
    avgLanguagePct: Math.round(avgLang * 100),
    techsUnlocked,
    techsTotal: TECH_NODES.length,
    nativeVerifiedKnowledge: verifiedTotal,
    totalKnowledgeLibrary: KNOWLEDGE_ENTRIES.length,
    archivedCount: civ.archivedKnowledgeIds.length,
    structuresBuilt: civ.structures.length,
    teachingEventsCount: civ.teachingLedger.length,
    experimentsCount: civ.experimentCount,
    customsCount: civ.customs.length,
    lostCount: civ.lostKnowledgeIds.length,
  };
}
