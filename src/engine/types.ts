export type Season = 'Spring' | 'Summer' | 'Autumn' | 'Winter';

export type WeatherType =
  | 'Clear'
  | 'Overcast'
  | 'Drizzle'
  | 'Rain'
  | 'HeavyRain'
  | 'Storm'
  | 'Drought';

export type MaterialKind =
  | 'flint_nodule'
  | 'granite_cobble'
  | 'sandstone'
  | 'sharp_flake'
  | 'dry_stick'
  | 'dry_tinder'
  | 'wood_log'
  | 'berry_cluster'
  | 'edible_root'
  | 'toxic_mushroom'
  | 'bone_shard'
  | 'raw_meat';

export interface MaterialPhysicsSpec {
  kind: MaterialKind;
  label: string;
  massKg: number;
  hardness: number; // 0..1
  brittleness: number; // 0..1 (fracture likelihood under high impulse)
  flammability: number; // 0..1
  ignitionTempC: number;
  nutrition: number; // 0..1 caloric value
  hydration: number; // 0..1
  toxicity: number; // 0..1
  cuttingEfficiency: number; // 0..1
  radius: number; // meters
}

export interface Vec3 {
  x: number; // East (+) / West (-) in meters
  y: number; // Elevation (+) in meters (gravity = -9.81 m/s^2)
  z: number; // South (+) / North (-) in meters
}

export interface WorldItem {
  id: string;
  kind: MaterialKind;
  position: Vec3;
  velocity: Vec3;
  temperatureC: number;
  wetness: number; // 0..1 (affects ignition & friction)
  condition: number; // 0..1
  carriedById: string | null;
  ageSeconds: number;
}

export type FloraKind =
  | 'oak_tree'
  | 'pine_tree'
  | 'berry_bush'
  | 'nightshade_patch'
  | 'root_clump'
  | 'tall_grass';

export interface FloraEntity {
  id: string;
  kind: FloraKind;
  position: Vec3;
  scale: number;
  biomass: number; // 0..1
  moisture: number; // 0..1 plant tissue hydration
  fruitCount: number;
  maxFruit: number;
  growthRate: number;
  regrowTimer: number;
  ageSeconds: number;
  seedTimer: number;
  dead: boolean;
  decayTimer: number;
}

export type ObstacleKind = 'tree_trunk' | 'rock_boulder' | 'cave_wall';

export interface WorldObstacle {
  id: string;
  kind: ObstacleKind;
  position: Vec3;
  radius: number; // meters (2D footprint capsule)
  height: number; // meters (for line-of-sight occlusion)
  blocksSight: boolean;
  providesShelter: boolean;
}

export interface HearthFire {
  id: string;
  position: Vec3;
  fuelSeconds: number;
  maxFuelSeconds: number;
  intensity: number; // 0..1
  temperatureC: number;
  createdAtSimSeconds: number;
  creatorId: string | null;
}

export type CarcassStage = 'fresh' | 'cooling' | 'bloated' | 'decayed' | 'bones';

export interface CarcassEntity {
  id: string;
  sourceId: string;
  species: AnimalSpecies | 'human';
  position: Vec3;
  massKg: number;
  remainingMeatKg: number;
  tempC: number;
  decomposition: number; // 0..1
  stage: CarcassStage;
  insectActivity: number; // 0..1
  ageSeconds: number;
  nutrientsReturned: number;
}

export type AnimalSpecies = 'deer' | 'rabbit' | 'wolf' | 'bird';

export type AnimalDiet = 'herbivore' | 'carnivore' | 'insectivore';

export type AnimalLifeStage = 'juvenile' | 'adult' | 'elderly';

export type AnimalBehavior =
  | 'grazing'
  | 'drinking'
  | 'roaming'
  | 'fleeing'
  | 'freezing'
  | 'hiding'
  | 'stalking'
  | 'chasing'
  | 'hunting'
  | 'consuming'
  | 'resting'
  | 'perching'
  | 'caring_young';

export type HuntStage =
  | 'none'
  | 'detect'
  | 'stalk'
  | 'chase'
  | 'attack'
  | 'consume'
  | 'disengage';

export interface AnimalAgent {
  id: string;
  species: AnimalSpecies;
  diet: AnimalDiet;
  sex: 'female' | 'male';
  lifeStage: AnimalLifeStage;
  position: Vec3;
  velocity: Vec3;
  heading: number;
  bodyScale: number;
  health: number; // 0..1
  hunger: number; // 0..1 (1 = starving)
  thirst: number; // 0..1 (1 = dehydrated)
  energy: number; // 0..1
  fear: number; // 0..1
  injuryLevel: number; // 0..1
  bleedingRate: number; // health/s loss
  diseaseLoad: number; // 0..1
  ageSeconds: number;
  maxAgeSeconds: number;
  reproCooldown: number;
  gestationTimer: number;
  pregnant: boolean;
  motherId: string | null;
  behavior: AnimalBehavior;
  huntStage: HuntStage;
  targetPos: Vec3 | null;
  targetEntityId: string | null;
  territoryCenter: Vec3;
  alive: boolean;
  causeOfDeath: MortalityCause | null;
}

export type HumanLifeStage =
  | 'newborn'
  | 'infant'
  | 'child'
  | 'juvenile'
  | 'adolescent'
  | 'adult'
  | 'older_adult'
  | 'elderly';

export type HumanSex = 'female' | 'male';

export type HumanActionType =
  | 'wandering'
  | 'foraging'
  | 'approaching'
  | 'drinking'
  | 'eating'
  | 'nursing_infant'
  | 'seeking_care'
  | 'picking_up'
  | 'striking_stones'
  | 'rubbing_sticks'
  | 'butchering'
  | 'seeking_shelter'
  | 'warming_at_fire'
  | 'resting'
  | 'sleeping'
  | 'fleeing'
  | 'freezing'
  | 'hiding'
  | 'defending'
  | 'observing_peer'
  | 'vocalizing';

export type FearResponseType =
  | 'none'
  | 'startle'
  | 'freeze'
  | 'flee'
  | 'hide'
  | 'defend'
  | 'alarm_call';

/**
 * Separate biological heritable genome (distinct from learned cultural memory).
 */
export interface HumanGenome {
  curiosity: number; // 0.2..1.0
  learningPlasticity: number; // 0.3..1.0
  sensoryAcuity: number; // 0.6..1.35 multiplier
  strength: number; // 0.45..1.0
  metabolicEfficiency: number; // 0.8..1.25 (lower = slower burn)
  coldTolerance: number; // 0.2..1.0
  immuneResilience: number; // 0.2..1.0
  fearSensitivity: number; // 0.2..1.0
  sociability: number; // 0.2..1.0
  longevityFactor: number; // 0.85..1.2
}

export interface BiologicalDrives {
  health: number; // 0..1
  energyCalories: number; // 0..1 (short-term fuel reserve)
  hunger: number; // 0..1 (0 = full, 1 = starving)
  thirst: number; // 0..1 (0 = hydrated, 1 = dehydrated)
  fatigue: number; // 0..1 (muscular exhaustion)
  sleepPressure: number; // 0..1 (circadian / adenosine need)
  warmth: number; // 0..1 (0.5 = comfortable, <0.25 = cold, >0.85 = hot)
  pain: number; // 0..1
  fear: number; // 0..1
  stress: number; // 0..1
  curiosity: number; // 0..1
  loneliness: number; // 0..1
  attachment: number; // 0..1
  trust: number; // 0..1
  grief: number; // 0..1
  comfort: number; // 0..1
  aggression: number; // 0..1
}

export interface InjuryRecord {
  id: string;
  kind: 'bite_wound' | 'laceration' | 'bruise' | 'sprain' | 'childbirth_trauma';
  severity: number; // 0..1
  bleedingRate: number; // per second
  infectionRisk: number; // 0..1
  infected: boolean;
  createdSimSeconds: number;
}

export interface HealthCondition {
  injuries: InjuryRecord[];
  infectionSeverity: number; // 0..1 (sepsis/fever)
  illnessSeverity: number; // 0..1 (food/water toxin/pathogen)
  parasiteLoad: number; // 0..1
  wetness: number; // 0..1 (rain/river soaking)
  nutritionBalance: number; // 0..1 (protein/micronutrient adequacy)
  movementImpairment: number; // 0..1 (0 = unimpaired, 0.7 = limping)
}

export type DiscoveryTargetKey =
  | `eat:${MaterialKind}`
  | `drink:water`
  | `strike:${MaterialKind}+${MaterialKind}`
  | `rub:dry_stick+dry_tinder`
  | `use_sharp:sharp_flake`
  | `butcher:carcass`
  | `shelter:cave_or_canopy`
  | `approach:hearth_fire`
  | `avoid:wolf`;

export type KnowledgeProvenance =
  | 'direct_trial'
  | 'observation'
  | 'teaching'
  | 'communication';

export interface LearnedAffordance {
  key: DiscoveryTargetKey;
  label: string;
  valence: number; // -1 (harmful) to +1 (beneficial)
  confidence: number; // 0..1
  uncertainty: number; // 0..1
  trials: number;
  lastReinforcedSimSec: number;
  provenance: KnowledgeProvenance;
  originAgentId: string;
}

export interface EpisodicMemory {
  id: string;
  simSeconds: number;
  summary: string;
  category: 'nutrition' | 'toxicity' | 'physics' | 'thermal' | 'hazard' | 'social' | 'water' | 'shelter';
  valence: number; // -1..+1
  strength: number; // 0..1 (decays over time)
  uncertainty: number; // 0..1 (grows over time, may distort recollection)
  location: Vec3;
  subjectId?: string;
}

export interface WorkingMemoryItem {
  entityId: string;
  kind: 'predator' | 'human' | 'fire' | 'water' | 'food' | 'item' | 'carcass' | 'shelter';
  position: Vec3;
  lastSeenSimSec: number;
  salience: number; // 0..1
  sensoryChannel: 'vision' | 'hearing' | 'smell' | 'touch' | 'social_alarm';
}

export type ReferentCategory =
  | 'edible_food'
  | 'toxic_hazard'
  | 'water_source'
  | 'sharp_tool'
  | 'warmth_fire'
  | 'predator_danger'
  | 'shelter_cover'
  | 'care_need';

export interface ProtoSignalEntry {
  signalId: number; // 0..11 acoustic primitive
  gestureId: number; // 0..5 physical gesture primitive
  phoneticHint: string;
  referent: ReferentCategory;
  associationStrength: number; // 0..1
  exposures: number;
  provenance: KnowledgeProvenance;
}

export type MortalityCause =
  | 'starvation'
  | 'dehydration'
  | 'hypothermia'
  | 'predation'
  | 'injury'
  | 'infection'
  | 'disease'
  | 'childbirth'
  | 'accident'
  | 'old_age';

export interface HumanAgent {
  id: string;
  observerTag: string;
  sex: HumanSex;
  generation: number;
  parentIds: [string, string] | null;
  offspringIds: string[];
  skinTone: string;
  hairTone: string;
  position: Vec3;
  velocity: Vec3;
  heading: number;
  ageSeconds: number;
  bioAgeYears: number;
  maxLifespanYears: number;
  lifeStage: HumanLifeStage;
  bodyScale: number; // 0.34 (newborn) .. 1.0 (adult)
  alive: boolean;
  causeOfDeath: MortalityCause | null;
  deathSimSeconds: number | null;
  genes: HumanGenome;
  drives: BiologicalDrives;
  condition: HealthCondition;
  bodyTempC: number;
  pregnant: boolean;
  gestationProgress: number; // 0..1
  gestationFatherId: string | null;
  reproCooldownSec: number;
  caregiverId: string | null;
  carriedItemId: string | null;
  currentAction: HumanActionType;
  fearResponse: FearResponseType;
  actionTimer: number;
  actionTargetPos: Vec3 | null;
  actionTargetId: string | null;
  lastVocalization: {
    signalId: number;
    gestureId: number;
    phoneticHint: string;
    referent: ReferentCategory;
    simSeconds: number;
  } | null;
  workingMemory: WorkingMemoryItem[];
  memories: EpisodicMemory[];
  affordances: Record<string, LearnedAffordance>;
  protoSignals: ProtoSignalEntry[];
  perceivedEntityIds: string[];
  discoveriesMade: number;
  socialBonds: Record<string, number>; // peerId -> familiarity/trust 0..1
  gaitPhase: number;
  inShelter: boolean;
  isVisitor?: boolean;
  displayName?: string;
  modernTools?: ModernTool[];
}

export interface ModernTool {
  id: string;
  name: string;
  category: 'utility' | 'fire' | 'water' | 'light' | 'medical';
  condition: number; // 0..1 remaining durability/supplies
  effect: string;
}

export interface HydrologyGrid {
  resolution: number; // N x N cells
  halfExtent: number; // meters from origin (covers -64..+64)
  cellSize: number; // meters
  groundHeights: Float32Array;
  groundSlopes: Float32Array;
  canopyCover: Float32Array;
  canopyWetness: Float32Array; // mm intercepted water
  soilMoisture: Float32Array; // 0..1 volumetric saturation proxy
  soilNutrients: Float32Array; // 0..1 fertility
  surfaceWater: Float32Array; // mm transient puddles / runoff depth
  mudFactor: Float32Array; // 0..1 traction penalty
  waterContamination: Float32Array; // 0..1 pathogen/rot risk
  lastRunoffTotalMm: number;
  lastEvapTotalMm: number;
  lastThroughfallTotalMm: number;
}

export interface GenealogyEntry {
  id: string;
  observerTag: string;
  species: 'human';
  sex: HumanSex;
  generation: number;
  parentIds: [string, string] | null;
  birthSimSeconds: number;
  deathSimSeconds: number | null;
  deathBioAgeYears: number | null;
  causeOfDeath: MortalityCause | null;
  genes: HumanGenome;
}

export interface MortalityRecord {
  id: string;
  entityId: string;
  species: 'human' | AnimalSpecies;
  cause: MortalityCause;
  simSeconds: number;
  day: number;
  ageYearsOrDays: number;
  position: Vec3;
  parentIds: [string, string] | null;
}

export interface ChronicleEvent {
  id: string;
  simSeconds: number;
  day: number;
  type: 'discovery' | 'accident' | 'communication' | 'ecology' | 'mortality' | 'knowledge_lost' | 'birth';
  subjectId: string;
  description: string;
  position: Vec3;
}

export interface TelemetrySample {
  simSeconds: number;
  day: number;
  humansAlive: number;
  childrenAlive: number;
  elderlyAlive: number;
  herbivoresAlive: number;
  predatorsAlive: number;
  activeFires: number;
  activeCarcasses: number;
  totalKnownAffordances: number;
  sharedSignalsCount: number;
  ambientTempC: number;
  soilMoisturePct: number;
  waterLevelY: number;
  floraBiomassPct: number;
}

export interface EnvironmentState {
  seed: number;
  simSeconds: number;
  day: number;
  year: number;
  timeOfDay: number; // 0..1 (0.25 = sunrise, 0.5 = noon, 0.75 = sunset)
  season: Season;
  weather: WeatherType;
  precipitationMmHr: number; // physical mm/hr
  rainIntensity: number; // 0..1 normalized
  humidity: number; // 0..1
  cloudCover: number; // 0..1
  visibilityMeters: number; // meters
  windSpeedMs: number;
  windAngleRad: number;
  ambientTempC: number;
  solarIntensity: number; // 0..1
  waterLevelY: number; // dynamic river/pond surface elevation (m)
  riverFlowMs: number; // dynamic flow speed (m/s)
  waterFrozen: boolean;
}

export interface WorldState {
  schemaVersion: number;
  env: EnvironmentState;
  humans: HumanAgent[];
  animals: AnimalAgent[];
  flora: FloraEntity[];
  obstacles: WorldObstacle[];
  items: WorldItem[];
  carcasses: CarcassEntity[];
  fires: HearthFire[];
  hydrology: HydrologyGrid;
  genealogy: GenealogyEntry[];
  mortalityLedger: MortalityRecord[];
  chronicle: ChronicleEvent[];
  telemetryHistory: TelemetrySample[];
  everDiscoveredKeys: string[];
  lostKnowledgeKeys: string[];
  civilization?: import('./civilization').CivilizationState;
}
