import { generateInitialAnimals, stepAnimals } from './animals';
import {
  createFemaleVisitorAgent,
  createInitialCivilizationState,
  createVisitorAgent,
  ensureArchitectInWorld,
  ensureExpandedBandAndTools,
  ensureFemaleVisitorInWorld,
  ensureSolarFabricatorInWorld,
  stepCivilization,
  teachEveryoneModernTech,
} from './civilization';
import { assignFiveDistinctTools, buildExpandedFounderAgent, EXPANDED_FOUNDERS } from './community';
import { createInitialHydrologyGrid, sampleHydrologyAt, stepWeatherAndHydrology } from './hydrology';
import { createNewbornHuman, generateInitialHumans, killHuman, stepHumans } from './mind';
import { parseWorldSnapshot, serializeWorldSnapshot } from './persistence';
import { RapierPhysicsBridge } from './physics';
import { SeededRNG } from './prng';
import { generateStaticObstacles } from './spatial';
import {
  computeSeason,
  DAY_DURATION_SECONDS,
  sampleGroundHeight,
  WATER_LEVEL_Y,
  WORLD_RADIUS,
} from './terrain';
import { ChronicleEvent, GenealogyEntry, TelemetrySample, WorldState } from './types';
import { generateInitialFloraAndItems, stepFloraFiresAndCarcasses } from './world';

export class RealitySimulation {
  public state: WorldState;
  public physics: RapierPhysicsBridge;
  private rng: SeededRNG;
  private telemetryTimer = 0;
  private eventCounter = 0;
  private reproCheckTimer = 0;
  private nextHumanSerial = 1;
  private nextAnimalSerial = 100;

  constructor(seed = 42071) {
    this.rng = new SeededRNG(seed);
    this.physics = new RapierPhysicsBridge();
    this.state = this.createInitialState(seed);
  }

  private createInitialState(seed: number): WorldState {
    const { flora, items } = generateInitialFloraAndItems(seed);
    const obstacles = generateStaticObstacles(seed, flora);
    const hydrology = createInitialHydrologyGrid(seed, flora);
    const animals = generateInitialAnimals(seed);
    const humans = generateInitialHumans(seed, 8);
    // Add The Visitor (male), Maya (female, 2026), 5 more early humans (3F/2M), and 3 more 2026 humans (2M/1F)
    const visitor = createVisitorAgent(seed, humans.length, this.rng);
    humans.push(visitor);
    const maya = createFemaleVisitorAgent(seed, this.rng);
    humans.push(maya);
    for (const spec of EXPANDED_FOUNDERS) {
      humans.push(buildExpandedFounderAgent(spec, seed, this.rng));
    }
    // Equip every founding human with 5 distinct modern 2026 tools
    for (const h of humans) {
      h.modernTools = assignFiveDistinctTools(h.id, h.modernTools);
    }
    this.nextHumanSerial = humans.length + 1;
    this.nextAnimalSerial = animals.length + 20;

    const genealogy: GenealogyEntry[] = humans.map((h) => ({
      id: h.id,
      observerTag: h.observerTag,
      species: 'human',
      sex: h.sex,
      generation: h.generation,
      parentIds: h.parentIds,
      birthSimSeconds: -h.ageSeconds,
      deathSimSeconds: null,
      deathBioAgeYears: null,
      causeOfDeath: null,
      genes: { ...h.genes },
    }));

    const state: WorldState = {
      schemaVersion: 2,
      env: {
        seed,
        simSeconds: 0,
        day: 1,
        year: 1,
        timeOfDay: 0.32,
        season: computeSeason(1),
        weather: 'Clear',
        precipitationMmHr: 0,
        rainIntensity: 0,
        humidity: 0.48,
        cloudCover: 0.16,
        visibilityMeters: 80,
        windSpeedMs: 1.8,
        windAngleRad: 0.4,
        ambientTempC: 16.5,
        solarIntensity: 0.65,
        waterLevelY: WATER_LEVEL_Y,
        riverFlowMs: 0.52,
        waterFrozen: false,
      },
      humans,
      animals,
      flora,
      obstacles,
      items,
      carcasses: [],
      fires: [],
      hydrology,
      genealogy,
      mortalityLedger: [],
      chronicle: [
        {
          id: 'ev_init',
          simSeconds: 0,
          day: 1,
          type: 'ecology',
          subjectId: 'world',
          description: `Seed #${seed} initialized: 8 valley humans plus The Visitor (from 2026) placed into an evolving forest biome with zero modern equipment.`,
          position: { x: 0, y: 0, z: 0 },
        },
      ],
      telemetryHistory: [],
      everDiscoveredKeys: [],
      lostKnowledgeKeys: [],
      civilization: createInitialCivilizationState(humans, this.rng),
    };

    ensureArchitectInWorld(state, this.rng, (ev) => {
      state.chronicle.unshift({ ...ev, id: `ev_${++this.eventCounter}` });
    });
    ensureSolarFabricatorInWorld(state, (ev) => {
      state.chronicle.unshift({ ...ev, id: `ev_${++this.eventCounter}` });
    });
    teachEveryoneModernTech(state, (ev) => {
      state.chronicle.unshift({ ...ev, id: `ev_${++this.eventCounter}` });
    });
    this.nextHumanSerial = state.humans.length + 1;
    this.recordTelemetrySample(state);
    return state;
  }

  async initPhysics(): Promise<boolean> {
    return this.physics.init((x, z) => sampleGroundHeight(x, z, this.state.env.seed), WORLD_RADIUS);
  }

  reset(newSeed: number): void {
    this.physics.dispose();
    this.physics = new RapierPhysicsBridge();
    this.rng = new SeededRNG(newSeed);
    this.telemetryTimer = 0;
    this.eventCounter = 0;
    this.reproCheckTimer = 0;
    this.state = this.createInitialState(newSeed);
  }

  exportSnapshot(): string {
    return serializeWorldSnapshot(
      this.state,
      this.rng.getState(),
      this.eventCounter,
      this.nextHumanSerial,
      this.nextAnimalSerial,
      this.telemetryTimer,
      this.reproCheckTimer,
    );
  }

  loadSnapshot(json: string): void {
    const restored = parseWorldSnapshot(json);
    this.physics.dispose();
    this.physics = new RapierPhysicsBridge();
    this.state = restored.state;
    this.rng.setState(restored.rngState);
    this.eventCounter = restored.eventCounter;
    this.nextHumanSerial = restored.nextHumanSerial;
    this.nextAnimalSerial = restored.nextAnimalSerial;
    this.telemetryTimer = restored.telemetryTimer;
    this.reproCheckTimer = restored.reproCheckTimer;
    const migrateRng = new SeededRNG(this.state.env.seed + 2026);
    ensureFemaleVisitorInWorld(this.state, migrateRng, this.emitEvent);
    ensureExpandedBandAndTools(this.state, migrateRng, this.emitEvent);
    ensureArchitectInWorld(this.state, migrateRng, this.emitEvent);
    ensureSolarFabricatorInWorld(this.state, this.emitEvent);
    teachEveryoneModernTech(this.state, this.emitEvent);
  }

  private emitEvent = (ev: Omit<ChronicleEvent, 'id'>): void => {
    this.state.chronicle.unshift({
      ...ev,
      id: `ev_${++this.eventCounter}`,
    });
    if (this.state.chronicle.length > 180) {
      this.state.chronicle.pop();
    }
  };

  private recordTelemetrySample(state: WorldState): void {
    const aliveHumans = state.humans.filter((h) => h.alive);
    const childrenAlive = aliveHumans.filter(
      (h) => h.lifeStage === 'newborn' || h.lifeStage === 'infant' || h.lifeStage === 'child',
    ).length;
    const elderlyAlive = aliveHumans.filter(
      (h) => h.lifeStage === 'older_adult' || h.lifeStage === 'elderly',
    ).length;
    const herbivoresAlive = state.animals.filter((a) => a.alive && a.diet === 'herbivore').length;
    const predatorsAlive = state.animals.filter((a) => a.alive && a.diet === 'carnivore').length;
    const totalKnownAffordances = aliveHumans.reduce((acc, h) => acc + Object.keys(h.affordances).length, 0);
    const sharedSignalsCount = new Set(
      aliveHumans.flatMap((h) =>
        h.protoSignals.filter((p) => p.associationStrength >= 0.35).map((p) => `${p.signalId}:${p.referent}`),
      ),
    ).size;
    const floraAvg =
      state.flora.length > 0
        ? (state.flora.reduce((acc, f) => acc + (f.dead ? 0 : f.biomass), 0) / state.flora.length) * 100
        : 0;
    const centerHydro = sampleHydrologyAt(state.hydrology, 0, 0);

    const sample: TelemetrySample = {
      simSeconds: Math.round(state.env.simSeconds),
      day: state.env.day,
      humansAlive: aliveHumans.length,
      childrenAlive,
      elderlyAlive,
      herbivoresAlive,
      predatorsAlive,
      activeFires: state.fires.length,
      activeCarcasses: state.carcasses.length,
      totalKnownAffordances,
      sharedSignalsCount,
      ambientTempC: state.env.ambientTempC,
      soilMoisturePct: Math.round(centerHydro.soilMoisture * 100),
      waterLevelY: Number(state.env.waterLevelY.toFixed(3)),
      floraBiomassPct: Math.round(floraAvg),
    };
    state.telemetryHistory.push(sample);
    if (state.telemetryHistory.length > 140) {
      state.telemetryHistory.shift();
    }
  }

  /**
   * Two-phase realistic human reproduction:
   * 1. Conception: fertile adult female + bonded adult male in proximity with good health/nutrition
   * 2. Gestation (~1.2 sim-days) & live birth producing a tiny dependent newborn (zero cultural knowledge!)
   */
  private stepHumanReproduction(dt: number): void {
    const alive = this.state.humans.filter((h) => h.alive);

    // Advance active pregnancies toward birth (accelerated for faster civilization growth)
    for (const mother of alive) {
      if (!mother.pregnant) continue;
      mother.gestationProgress += dt / (DAY_DURATION_SECONDS * 0.72);
      if (mother.gestationProgress >= 1.0) {
        mother.pregnant = false;
        mother.gestationProgress = 0;
        mother.reproCooldownSec = DAY_DURATION_SECONDS * 0.85;
        const father = this.state.humans.find((p) => p.id === mother.gestationFatherId) ?? null;
        mother.gestationFatherId = null;

        // Maternal birth fatigue + occasional complication risk when malnourished/unwell
        mother.drives.fatigue = Math.min(1, mother.drives.fatigue + 0.45);
        mother.drives.pain = Math.min(1, mother.drives.pain + 0.35);
        if (mother.drives.health < 0.42 && this.rng.next() < 0.32) {
          mother.condition.injuries.push({
            id: `inj_birth_${Math.floor(this.state.env.simSeconds)}`,
            kind: 'childbirth_trauma',
            severity: 0.38,
            bleedingRate: 0.008,
            infectionRisk: 0.35,
            infected: false,
            createdSimSeconds: this.state.env.simSeconds,
          });
          if (mother.drives.health < 0.2) {
            killHuman(mother, 'childbirth', this.state, this.emitEvent);
          }
        }

        const serial = this.nextHumanSerial++;
        const newborn = createNewbornHuman(
          serial,
          mother,
          father,
          this.state.env.seed,
          this.state.env.simSeconds,
          this.rng,
        );
        mother.offspringIds.push(newborn.id);
        if (father) father.offspringIds.push(newborn.id);
        this.state.humans.push(newborn);
        this.state.genealogy.push({
          id: newborn.id,
          observerTag: newborn.observerTag,
          species: 'human',
          sex: newborn.sex,
          generation: newborn.generation,
          parentIds: newborn.parentIds,
          birthSimSeconds: this.state.env.simSeconds,
          deathSimSeconds: null,
          deathBioAgeYears: null,
          causeOfDeath: null,
          genes: { ...newborn.genes },
        });

        this.emitEvent({
          simSeconds: this.state.env.simSeconds,
          day: this.state.env.day,
          type: 'birth',
          subjectId: newborn.id,
          description: `Dependent newborn ${newborn.observerTag} (gen ${newborn.generation}) born to ${mother.observerTag}${father ? ` & ${father.observerTag}` : ''}.`,
          position: { ...mother.position },
        });
      }
    }

    // Check new conceptions periodically (supports growing band up to 40 humans)
    if (alive.length >= 40 || alive.length < 2) return;
    this.reproCheckTimer += dt;
    if (this.reproCheckTimer < 8) return;
    this.reproCheckTimer = 0;

    for (const fem of alive) {
      if (
        fem.sex !== 'female' ||
        fem.pregnant ||
        fem.lifeStage !== 'adult' ||
        fem.reproCooldownSec > 0 ||
        fem.drives.hunger > 0.68 ||
        fem.drives.thirst > 0.68 ||
        fem.drives.health < 0.65
      ) {
        continue;
      }
      const partner = alive.find(
        (m) =>
          m.id !== fem.id &&
          m.sex === 'male' &&
          (m.lifeStage === 'adult' || m.lifeStage === 'older_adult') &&
          m.drives.health > 0.58 &&
          Math.hypot(m.position.x - fem.position.x, m.position.z - fem.position.z) < 10.0 &&
          (fem.socialBonds[m.id] ?? 0) >= 0.05,
      );
      if (partner && this.rng.next() < 0.42) {
        fem.pregnant = true;
        fem.gestationProgress = 0.01;
        fem.gestationFatherId = partner.id;
        return;
      }
    }
  }

  step(rawDt: number): void {
    const dt = Math.min(0.1, Math.max(0.001, rawDt));

    stepWeatherAndHydrology(this.state, dt, this.rng);
    stepFloraFiresAndCarcasses(this.state, dt, this.rng, this.emitEvent);
    stepAnimals(this.state, dt, this.rng, this.emitEvent, () => this.nextAnimalSerial++);
    stepHumans(this.state, dt, this.rng, this.emitEvent);
    this.stepHumanReproduction(dt);
    stepCivilization(this.state, dt, this.rng, this.emitEvent);

    this.physics.step(
      dt,
      this.state.items,
      (x, z) => sampleGroundHeight(x, z, this.state.env.seed),
      WORLD_RADIUS,
    );

    this.telemetryTimer += dt;
    if (this.telemetryTimer >= 5) {
      this.telemetryTimer = 0;
      this.recordTelemetrySample(this.state);
    }
  }
}
