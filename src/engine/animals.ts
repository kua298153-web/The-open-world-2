import { sampleHydrologyAt } from './hydrology';
import { killHuman } from './mind';
import { SeededRNG } from './prng';
import { stepKinematicAgent } from './physics';
import {
  computeScentStrength,
  evaluateLineOfSight,
} from './spatial';
import {
  BIO_YEARS_PER_DAY,
  DAY_DURATION_SECONDS,
  findNearestWaterPoint,
  sampleGroundHeight,
  WATER_LEVEL_Y,
  WORLD_RADIUS,
} from './terrain';
import {
  AnimalAgent,
  AnimalLifeStage,
  AnimalSpecies,
  CarcassEntity,
  ChronicleEvent,
  HumanAgent,
  MortalityCause,
  Vec3,
  WorldState,
} from './types';

const ANIMAL_BIO_YEAR_SEC = DAY_DURATION_SECONDS / BIO_YEARS_PER_DAY;

function computeAnimalStage(species: AnimalSpecies, ageSec: number, maxAgeSec: number): {
  lifeStage: AnimalLifeStage;
  bodyScale: number;
} {
  const frac = ageSec / maxAgeSec;
  if (frac < 0.16) return { lifeStage: 'juvenile', bodyScale: species === 'rabbit' ? 0.62 : 0.56 };
  if (frac < 0.78) return { lifeStage: 'adult', bodyScale: 1.0 };
  return { lifeStage: 'elderly', bodyScale: 0.94 };
}

function getSpeciesMaxAge(species: AnimalSpecies, rng: SeededRNG): number {
  const baseYears = species === 'rabbit' ? 9 : species === 'bird' ? 13 : species === 'wolf' ? 16 : 20;
  return baseYears * ANIMAL_BIO_YEAR_SEC * rng.range(0.85, 1.18);
}

export function generateInitialAnimals(seed: number): AnimalAgent[] {
  const rng = new SeededRNG(seed + 303);
  const animals: AnimalAgent[] = [];
  let idx = 0;

  const spawnAnimal = (species: AnimalSpecies, minR: number, maxR: number) => {
    for (let attempt = 0; attempt < 25; attempt++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(minR, maxR);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = sampleGroundHeight(x, z, seed);
      if (y > WATER_LEVEL_Y + 0.25 && y < 6.0) {
        const maxAgeSeconds = getSpeciesMaxAge(species, rng);
        const ageSeconds = maxAgeSeconds * (species === 'wolf' ? rng.range(0.16, 0.36) : rng.range(0.2, 0.52));
        const st = computeAnimalStage(species, ageSeconds, maxAgeSeconds);
        animals.push({
          id: `${species}_${idx++}`,
          species,
          diet: species === 'wolf' ? 'carnivore' : species === 'bird' ? 'insectivore' : 'herbivore',
          sex: idx % 2 === 0 ? 'female' : 'male',
          lifeStage: st.lifeStage,
          position: { x, y, z },
          velocity: { x: 0, y: 0, z: 0 },
          heading: rng.range(0, Math.PI * 2),
          bodyScale: st.bodyScale,
          health: 1,
          hunger: rng.range(0.1, 0.35),
          thirst: rng.range(0.1, 0.3),
          energy: rng.range(0.72, 1.0),
          fear: 0,
          injuryLevel: 0,
          bleedingRate: 0,
          diseaseLoad: 0,
          ageSeconds,
          maxAgeSeconds,
          reproCooldown: rng.range(60, 140),
          gestationTimer: 0,
          pregnant: false,
          motherId: null,
          behavior: species === 'bird' ? 'perching' : 'grazing',
          huntStage: 'none',
          targetPos: null,
          targetEntityId: null,
          territoryCenter: { x, y, z },
          alive: true,
          causeOfDeath: null,
        });
        return;
      }
    }
  };

  for (let i = 0; i < 9; i++) spawnAnimal('deer', 10, 44);
  for (let i = 0; i < 11; i++) spawnAnimal('rabbit', 6, 40);
  for (let i = 0; i < 5; i++) spawnAnimal('wolf', 20, 46);
  for (let i = 0; i < 8; i++) spawnAnimal('bird', 8, 45);

  return animals;
}

export function killAnimal(
  a: AnimalAgent,
  cause: MortalityCause,
  state: WorldState,
  emitEvent: (ev: Omit<ChronicleEvent, 'id'>) => void,
): CarcassEntity {
  a.alive = false;
  a.causeOfDeath = cause;

  const baseMass =
    a.species === 'deer' ? 54 : a.species === 'wolf' ? 34 : a.species === 'rabbit' ? 2.2 : 0.45;
  const massKg = Number((baseMass * a.bodyScale).toFixed(1));
  const carcass: CarcassEntity = {
    id: `carcass_${a.id}_${Math.floor(state.env.simSeconds * 10)}`,
    sourceId: a.id,
    species: a.species,
    position: { ...a.position },
    massKg,
    remainingMeatKg: Number((massKg * 0.55).toFixed(2)),
    tempC: 36.5,
    decomposition: 0,
    stage: 'fresh',
    insectActivity: 0,
    ageSeconds: 0,
    nutrientsReturned: 0,
  };
  state.carcasses.push(carcass);

  state.mortalityLedger.push({
    id: `mort_${a.id}_${Math.floor(state.env.simSeconds)}`,
    entityId: a.id,
    species: a.species,
    cause,
    simSeconds: state.env.simSeconds,
    day: state.env.day,
    ageYearsOrDays: Number((a.ageSeconds / ANIMAL_BIO_YEAR_SEC).toFixed(2)),
    position: { ...a.position },
    parentIds: null,
  });

  emitEvent({
    simSeconds: state.env.simSeconds,
    day: state.env.day,
    type: 'ecology',
    subjectId: a.id,
    description: `A ${a.lifeStage} ${a.species} died of ${cause.replace('_', ' ')}.`,
    position: { ...a.position },
  });

  return carcass;
}

function moveBird(a: AnimalAgent, target: Vec3, speed: number, dt: number, seed: number, floatY: number) {
  const dx = target.x - a.position.x;
  const dz = target.z - a.position.z;
  const dist = Math.hypot(dx, dz);
  if (dist > 0.2) {
    const nx = dx / dist;
    const nz = dz / dist;
    a.heading = Math.atan2(nx, nz);
    const step = Math.min(dist, speed * dt);
    a.position.x = Math.max(-WORLD_RADIUS + 4, Math.min(WORLD_RADIUS - 4, a.position.x + nx * step));
    a.position.z = Math.max(-WORLD_RADIUS + 4, Math.min(WORLD_RADIUS - 4, a.position.z + nz * step));
    a.velocity.x = nx * speed;
    a.velocity.z = nz * speed;
  }
  a.position.y = sampleGroundHeight(a.position.x, a.position.z, seed) + floatY;
}

/**
 * Autonomous ecological food-web update:
 * - Herbivores (deer, rabbits): graze/browse, drink, hide/freeze/flee on sensory evidence, reproduce by food surplus.
 * - Carnivores (wolves): patrol -> detect -> stalk -> chase -> attack -> consume carcass / disengage.
 * - Birds: perch, feed on insects/carcasses, flush on nearby movement.
 */
export function stepAnimals(
  state: WorldState,
  dt: number,
  rng: SeededRNG,
  emitEvent: (ev: Omit<ChronicleEvent, 'id'>) => void,
  nextAnimalSerial: () => number,
): void {
  const { animals, flora, humans, carcasses, fires, env, hydrology } = state;

  for (let i = animals.length - 1; i >= 0; i--) {
    const a = animals[i];
    if (!a.alive) {
      animals.splice(i, 1);
      continue;
    }

    a.ageSeconds += dt;
    const st = computeAnimalStage(a.species, a.ageSeconds, a.maxAgeSeconds);
    a.lifeStage = st.lifeStage;
    a.bodyScale = st.bodyScale;
    a.reproCooldown = Math.max(0, a.reproCooldown - dt);

    // Calibrated physiology
    const hungerRate =
      a.species === 'rabbit' ? 0.0022 : a.species === 'wolf' ? 0.00145 : a.species === 'deer' ? 0.0017 : 0.002;
    const exertion = a.behavior === 'fleeing' || a.behavior === 'chasing' ? 1.5 : 1.0;
    a.hunger = Math.min(1, a.hunger + dt * hungerRate * exertion);
    a.thirst = Math.min(1, a.thirst + dt * 0.002 * exertion);
    a.fear = Math.max(0, a.fear - dt * 0.14);

    // Bleeding, disease & aging senescence
    const senescence = a.ageSeconds > a.maxAgeSeconds ? 0.008 : 0;
    let healthDelta = -a.bleedingRate - a.diseaseLoad * 0.002 - senescence;
    if (a.hunger >= 0.96) healthDelta -= 0.008;
    if (a.thirst >= 0.96) healthDelta -= 0.011;
    if (a.hunger < 0.55 && a.thirst < 0.55 && a.bleedingRate < 0.001 && senescence === 0) {
      healthDelta += 0.003;
    }
    a.bleedingRate = Math.max(0, a.bleedingRate - dt * 0.0003);
    a.injuryLevel = Math.max(0, a.injuryLevel - dt * 0.0004);
    a.health = Math.max(0, Math.min(1, a.health + healthDelta * dt));

    if (a.health <= 0) {
      let cause: MortalityCause = 'injury';
      if (senescence > 0 && a.bleedingRate < 0.001) cause = 'old_age';
      else if (a.thirst >= 0.94) cause = 'dehydration';
      else if (a.hunger >= 0.94) cause = 'starvation';
      else if (a.diseaseLoad > 0.4) cause = 'disease';
      else if (a.bleedingRate > 0.001 || a.injuryLevel > 0.25) cause = 'predation';
      killAnimal(a, cause, state, emitEvent);
      animals.splice(i, 1);
      continue;
    }

    // Animal gestation & live birth (juveniles start small and dependent near mother!)
    if (a.pregnant) {
      a.gestationTimer += dt;
      if (a.gestationTimer >= (a.species === 'rabbit' ? 120 : 185)) {
        a.pregnant = false;
        a.gestationTimer = 0;
        const litterSize = a.species === 'rabbit' || a.species === 'wolf' || a.species === 'bird' ? 2 : 1;
        if (animals.length < 70 && a.hunger < 0.85) {
          for (let k = 0; k < litterSize; k++) {
            const serial = nextAnimalSerial();
            const maxAge = getSpeciesMaxAge(a.species, rng);
            animals.push({
              id: `${a.species}_${serial}`,
              species: a.species,
              diet: a.diet,
              sex: rng.next() < 0.5 ? 'female' : 'male',
              lifeStage: 'juvenile',
              position: { x: a.position.x + rng.range(-0.6, 0.6), y: a.position.y, z: a.position.z + rng.range(-0.6, 0.6) },
              velocity: { x: 0, y: 0, z: 0 },
              heading: rng.range(0, Math.PI * 2),
              bodyScale: a.species === 'rabbit' ? 0.58 : 0.54,
              health: 0.95,
              hunger: 0.25,
              thirst: 0.2,
              energy: 0.85,
              fear: 0,
              injuryLevel: 0,
              bleedingRate: 0,
              diseaseLoad: 0,
              ageSeconds: 0,
              maxAgeSeconds: maxAge,
              reproCooldown: 140,
              gestationTimer: 0,
              pregnant: false,
              motherId: a.id,
              behavior: 'grazing',
              huntStage: 'none',
              targetPos: null,
              targetEntityId: null,
              territoryCenter: { ...a.territoryCenter },
              alive: true,
              causeOfDeath: null,
            });
          }
        }
      }
    }

    // --- 1. BIRDS ---
    if (a.species === 'bird') {
      const threat = humans.find((h) => h.alive && (h.position.x - a.position.x) ** 2 + (h.position.z - a.position.z) ** 2 < 56.25);
      if (threat) {
        a.fear = 0.82;
        a.behavior = 'fleeing';
        const awayX = a.position.x + (a.position.x - threat.position.x) * 2.5;
        const awayZ = a.position.z + (a.position.z - threat.position.z) * 2.5;
        moveBird(a, { x: awayX, y: a.position.y + 4, z: awayZ }, 6.5, dt, env.seed, 3.6);
      } else {
        const insectCarcass = carcasses.find(
          (c) => c.insectActivity > 0.2 && (c.position.x - a.position.x) ** 2 + (c.position.z - a.position.z) ** 2 < 324,
        );
        if (a.thirst > 0.5 && !env.waterFrozen) {
          a.behavior = 'drinking';
          const wp = findNearestWaterPoint(a.position, env.seed, env.waterLevelY);
          moveBird(a, wp, 4.6, dt, env.seed, 0.4);
          if ((wp.x - a.position.x) ** 2 + (wp.z - a.position.z) ** 2 < 9) {
            a.thirst = Math.max(0, a.thirst - dt * 0.6);
          }
        } else if (insectCarcass && a.hunger > 0.35) {
          a.behavior = 'consuming';
          moveBird(a, insectCarcass.position, 4.2, dt, env.seed, 1.1);
          if ((insectCarcass.position.x - a.position.x) ** 2 + (insectCarcass.position.z - a.position.z) ** 2 < 3.24) {
            a.hunger = Math.max(0, a.hunger - dt * 0.35);
          }
        } else if (a.hunger > 0.34) {
          // Birds forage berries, tree seeds, and grass insects (and naturally disperse seeds)
          a.behavior = 'grazing';
          let forageBush = a.targetEntityId ? flora.find((f) => f.id === a.targetEntityId && !f.dead && f.biomass > 0.25) : undefined;
          if (!forageBush || rng.next() < dt * 0.25) {
            let bestD2 = 625;
            for (let fi = 0; fi < flora.length; fi++) {
              const f = flora[fi];
              if (f.dead || f.biomass < 0.25) continue;
              const d2 = (f.position.x - a.position.x) ** 2 + (f.position.z - a.position.z) ** 2;
              if (d2 < bestD2) {
                bestD2 = d2;
                forageBush = f;
              }
            }
            a.targetEntityId = forageBush?.id ?? null;
          }
          if (forageBush) {
            moveBird(a, forageBush.position, 3.8, dt, env.seed, 1.4);
            if ((forageBush.position.x - a.position.x) ** 2 + (forageBush.position.z - a.position.z) ** 2 < 4.5) {
              a.hunger = Math.max(0, a.hunger - dt * 0.32);
            }
          }
        } else {
          a.behavior = 'perching';
          if (!a.targetPos || rng.next() < dt * 0.16) {
            a.targetPos = {
              x: Math.max(-48, Math.min(48, a.position.x + rng.range(-12, 12))),
              y: 3.5,
              z: Math.max(-48, Math.min(48, a.position.z + rng.range(-12, 12))),
            };
          }
          moveBird(a, a.targetPos, 3.1, dt, env.seed, 2.5 + Math.sin(env.simSeconds * 3 + i) * 0.35);
          if (
            a.sex === 'female' &&
            a.lifeStage === 'adult' &&
            !a.pregnant &&
            a.reproCooldown <= 0 &&
            a.hunger < 0.65 &&
            animals.filter((o) => o.species === 'bird' && o.alive).length < 12 &&
            rng.next() < dt * (env.season === 'Spring' || env.season === 'Summer' ? 0.055 : 0.025)
          ) {
            a.pregnant = true;
            a.gestationTimer = 0;
            a.reproCooldown = 125;
          }
        }
      }
      continue;
    }

    // --- 2. HERBIVORES (Deer & Rabbits) ---
    if (a.diet === 'herbivore') {
      const hydro = sampleHydrologyAt(hydrology, a.position.x, a.position.z);
      // Bounded threat perception (squared distance pre-filter + LOS with occlusion + upwind wolf scent!)
      let nearestThreat: Vec3 | null = null;
      let threatDist = 17;
      for (let oi = 0; oi < animals.length; oi++) {
        const other = animals[oi];
        if (!other.alive || other.species !== 'wolf') continue;
        const dx = other.position.x - a.position.x;
        const dz = other.position.z - a.position.z;
        if (dx * dx + dz * dz > 289) continue;
        const sight = evaluateLineOfSight(a.position, a.heading, other.position, 17, Math.PI * 0.78, state, true, 0.8);
        const scent = computeScentStrength(other.position, a.position, env.windAngleRad, env.windSpeedMs);
        if (sight.visible || scent > 0.4) {
          const d = Math.hypot(dx, dz);
          if (d < threatDist) {
            threatDist = d;
            nearestThreat = other.position;
          }
        }
      }
      if (!nearestThreat) {
        for (let hi = 0; hi < humans.length; hi++) {
          const h = humans[hi];
          if (!h.alive) continue;
          const dx = h.position.x - a.position.x;
          const dz = h.position.z - a.position.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < 81 && evaluateLineOfSight(a.position, a.heading, h.position, 9.0, Math.PI * 0.8, state, false, 0.7).visible) {
            threatDist = Math.sqrt(d2);
            nearestThreat = h.position;
          }
        }
      }

      if (nearestThreat) {
        a.fear = Math.min(1, a.fear + 0.5 * dt);
        if (a.species === 'rabbit' && threatDist > 8 && hydro.canopyCover > 0.25 && rng.next() < 0.4) {
          a.behavior = 'hiding';
          a.velocity.x = 0;
          a.velocity.z = 0;
          continue;
        }
        a.behavior = 'fleeing';
        const dx = a.position.x - nearestThreat.x;
        const dz = a.position.z - nearestThreat.z;
        const len = Math.max(0.1, Math.hypot(dx, dz));
        const speed = (a.species === 'deer' ? 5.8 : 4.7) * (1 - a.injuryLevel * 0.5);
        stepKinematicAgent(
          a,
          { x: a.position.x + (dx / len) * 14, y: a.position.y, z: a.position.z + (dz / len) * 14 },
          speed,
          dt,
          state,
          0.32 * a.bodyScale,
        );
        a.energy = Math.max(0.1, a.energy - dt * 0.06);
        continue;
      }

      a.energy = Math.min(1, a.energy + dt * 0.045);

      if (a.lifeStage === 'juvenile' && a.motherId) {
        const mom = animals.find((m) => m.id === a.motherId && m.alive);
        if (mom && (mom.position.x - a.position.x) ** 2 + (mom.position.z - a.position.z) ** 2 > 20.25) {
          a.behavior = 'roaming';
          stepKinematicAgent(a, mom.position, 3.1, dt, state, 0.25);
          continue;
        }
      }

      if (a.thirst > 0.48 && !env.waterFrozen) {
        a.behavior = 'drinking';
        const wp = findNearestWaterPoint(a.position, env.seed, env.waterLevelY);
        const d = stepKinematicAgent(a, wp, 3.2, dt, state, 0.3 * a.bodyScale, true);
        if (d < 2.8 || sampleGroundHeight(a.position.x, a.position.z, env.seed) <= env.waterLevelY + 0.4) {
          a.thirst = Math.max(0, a.thirst - dt * 0.6);
        }
      } else if (a.hunger > 0.38) {
        a.behavior = 'grazing';
        let bestFlora = a.targetEntityId ? flora.find((f) => f.id === a.targetEntityId && !f.dead && f.biomass > 0.28) : undefined;
        if (!bestFlora || rng.next() < dt * 0.3) {
          let bestD2 = 1024;
          for (let fi = 0; fi < flora.length; fi++) {
            const f = flora[fi];
            if (!f.dead && (f.kind === 'berry_bush' || f.kind === 'tall_grass' || f.kind === 'root_clump') && f.biomass > 0.28) {
              const d2 = (f.position.x - a.position.x) ** 2 + (f.position.z - a.position.z) ** 2;
              if (d2 < bestD2) {
                bestD2 = d2;
                bestFlora = f;
              }
            }
          }
          a.targetEntityId = bestFlora?.id ?? null;
        }
        if (bestFlora) {
          const d = stepKinematicAgent(a, bestFlora.position, a.species === 'deer' ? 2.4 : 2.1, dt, state, 0.3 * a.bodyScale);
          if (d < 1.55) {
            bestFlora.biomass = Math.max(0.12, bestFlora.biomass - dt * 0.08);
            if (bestFlora.fruitCount > 0 && rng.next() < dt * 0.16) bestFlora.fruitCount--;
            a.hunger = Math.max(0, a.hunger - dt * 0.26);
          }
        } else {
          if (!a.targetPos || rng.next() < dt * 0.25) {
            a.targetPos = {
              x: Math.max(-46, Math.min(46, a.position.x + rng.range(-12, 12))),
              y: a.position.y,
              z: Math.max(-46, Math.min(46, a.position.z + rng.range(-12, 12))),
            };
          }
          stepKinematicAgent(a, a.targetPos, 1.8, dt, state, 0.3 * a.bodyScale);
        }
      } else {
        a.behavior = 'roaming';
        if (!a.targetPos || rng.next() < dt * 0.18) {
          const herdMate = animals.find((o) => o.id !== a.id && o.alive && o.species === a.species);
          if (herdMate && rng.next() < 0.55) {
            a.targetPos = {
              x: Math.max(-46, Math.min(46, herdMate.position.x + rng.range(-4, 4))),
              y: a.position.y,
              z: Math.max(-46, Math.min(46, herdMate.position.z + rng.range(-4, 4))),
            };
          } else {
            a.targetPos = {
              x: Math.max(-46, Math.min(46, a.position.x + rng.range(-10, 10))),
              y: a.position.y,
              z: Math.max(-46, Math.min(46, a.position.z + rng.range(-10, 10))),
            };
          }
        }
        stepKinematicAgent(a, a.targetPos, 1.65, dt, state, 0.3 * a.bodyScale);

        const speciesCount = animals.filter((o) => o.alive && o.species === a.species).length;
        const speciesLimit = a.species === 'rabbit' ? 20 : 16;
        if (
          a.sex === 'female' &&
          a.lifeStage === 'adult' &&
          !a.pregnant &&
          a.reproCooldown <= 0 &&
          a.hunger < 0.5 &&
          a.thirst < 0.54 &&
          a.health > 0.72 &&
          speciesCount < speciesLimit
        ) {
          const mate = animals.find(
            (o) =>
              o.id !== a.id &&
              o.alive &&
              o.species === a.species &&
              o.sex === 'male' &&
              o.lifeStage === 'adult' &&
              (o.position.x - a.position.x) ** 2 + (o.position.z - a.position.z) ** 2 < 225,
          );
          if (mate) {
            a.pregnant = true;
            a.gestationTimer = 0;
            a.reproCooldown = a.species === 'rabbit' ? 170 : 195;
          }
        }
      }
      continue;
    }

    // --- 3. CARNIVORES (Wolves: Staged Hunt, Human Predation Risk, Carcass Feeding & Reproduction) ---
    if (a.diet === 'carnivore') {
      if (a.thirst > 0.58 && !env.waterFrozen) {
        a.behavior = 'drinking';
        a.huntStage = 'none';
        const wp = findNearestWaterPoint(a.position, env.seed, env.waterLevelY);
        const d = stepKinematicAgent(a, wp, 3.3, dt, state, 0.36 * a.bodyScale, true);
        if (d < 2.8 || sampleGroundHeight(a.position.x, a.position.z, env.seed) <= env.waterLevelY + 0.4) {
          a.thirst = Math.max(0, a.thirst - dt * 0.6);
        }
        continue;
      }

      // First: feed on nearby edible carcasses if hungry!
      if (a.hunger > 0.22) {
        const carcass = carcasses.find(
          (c) =>
            c.remainingMeatKg > 0.25 &&
            c.stage !== 'decayed' &&
            c.stage !== 'bones' &&
            (c.position.x - a.position.x) ** 2 + (c.position.z - a.position.z) ** 2 < 576,
        );
        if (carcass) {
          a.behavior = 'consuming';
          a.huntStage = 'consume';
          const d = stepKinematicAgent(a, carcass.position, 3.8, dt, state, 0.36 * a.bodyScale);
          if (d < 1.55) {
            a.velocity.x = 0;
            a.velocity.z = 0;
            const biteKg = Math.min(carcass.remainingMeatKg, dt * 0.65);
            carcass.remainingMeatKg -= biteKg;
            a.hunger = Math.max(0, a.hunger - biteKg * 0.48);
            a.energy = Math.min(1, a.energy + dt * 0.1);
          }
          continue;
        }
      }

      // Disengage if injured/exhausted or scared off by armed defenders
      if (a.health < 0.35 || a.fear > 0.72 || a.energy < 0.14) {
        a.huntStage = 'disengage';
        a.behavior = 'fleeing';
        a.targetEntityId = null;
        stepKinematicAgent(a, a.territoryCenter, 4.5, dt, state, 0.36 * a.bodyScale);
        a.energy = Math.min(1, a.energy + dt * 0.05);
        continue;
      }

      if (a.hunger > 0.3) {
        // Detect and evaluate plausible prey (rabbits, deer, AND vulnerable humans) via senses
        type PreyCand = { kind: 'animal'; agent: AnimalAgent; score: number } | { kind: 'human'; agent: HumanAgent; score: number };
        let bestPrey: PreyCand | null = null;
        let bestScore = 0;

        for (let oi = 0; oi < animals.length; oi++) {
          const other = animals[oi];
          if (!other.alive || (other.species !== 'rabbit' && other.species !== 'deer')) continue;
          const dx = other.position.x - a.position.x;
          const dz = other.position.z - a.position.z;
          const d2 = dx * dx + dz * dz;
          if (d2 > 900) continue;
          const sight = evaluateLineOfSight(a.position, a.heading, other.position, 28, Math.PI * 0.85, state, false, 0.75);
          const scent = computeScentStrength(other.position, a.position, env.windAngleRad, env.windSpeedMs);
          if (!sight.visible && scent < 0.22) continue;
          const d = Math.sqrt(d2);
          const vuln = (1 - other.health * 0.4) + (other.lifeStage === 'juvenile' ? 0.35 : 0) + (other.species === 'rabbit' ? 0.3 : 0.12);
          const score = vuln * (1 - d / 34);
          if (score > bestScore) {
            bestScore = score;
            bestPrey = { kind: 'animal', agent: other, score };
          }
        }

        // Ecological human predation check: firelight reduces risk probabilistically, NEVER an absolute magic barrier!
        for (let hi = 0; hi < humans.length; hi++) {
          const h = humans[hi];
          if (!h.alive) continue;
          const dx = h.position.x - a.position.x;
          const dz = h.position.z - a.position.z;
          const d2 = dx * dx + dz * dz;
          if (d2 > 625) continue;
          const sight = evaluateLineOfSight(a.position, a.heading, h.position, 25, Math.PI * 0.8, state, false, 0.75);
          const scent = computeScentStrength(h.position, a.position, env.windAngleRad, env.windSpeedMs);
          if (!sight.visible && scent < 0.28) continue;

          const d = Math.sqrt(d2);
          const alliesNear = humans.filter(
            (o) => o.alive && o.id !== h.id && (o.position.x - h.position.x) ** 2 + (o.position.z - h.position.z) ** 2 < 56.25,
          ).length;
          const nearFire = fires.some((f) => (f.position.x - h.position.x) ** 2 + (f.position.z - h.position.z) ** 2 < 30.25);

          // Vulnerable humans: lone, injured, sleeping, or small children; hunger overcomes fire hesitation!
          const vulnBonus =
            (h.lifeStage === 'newborn' || h.lifeStage === 'infant' || h.lifeStage === 'child' ? 0.45 : 0) +
            (h.currentAction === 'sleeping' ? 0.3 : 0) +
            h.condition.movementImpairment * 0.5 +
            (1 - h.drives.health) * 0.35;
          const groupPenalty = alliesNear * 0.24;
          const firePenalty = nearFire ? Math.max(0.08, 0.45 - a.hunger * 0.42) : 0;
          const hungerDrive = Math.max(0, a.hunger - 0.32) * 1.4;
          const score = (0.35 + vulnBonus + hungerDrive - groupPenalty - firePenalty) * (1 - d / 28);
          if (score > bestScore && score > 0.28) {
            bestScore = score;
            bestPrey = { kind: 'human', agent: h, score };
          }
        }

        if (bestPrey) {
          const tPos = bestPrey.agent.position;
          const d = Math.hypot(tPos.x - a.position.x, tPos.z - a.position.z);
          if (d > 10.5) {
            a.huntStage = 'stalk';
            a.behavior = 'stalking';
            stepKinematicAgent(a, tPos, 2.85, dt, state, 0.36 * a.bodyScale);
          } else if (d > 1.75) {
            a.huntStage = 'chase';
            a.behavior = 'chasing';
            const chaseSpeed = 6.35 * (1 - a.injuryLevel * 0.45);
            stepKinematicAgent(a, tPos, chaseSpeed, dt, state, 0.36 * a.bodyScale);
            a.energy = Math.max(0.08, a.energy - dt * 0.05);
          } else {
            a.huntStage = 'attack';
            a.behavior = 'hunting';
            stepKinematicAgent(a, tPos, 4.4, dt, state, 0.36 * a.bodyScale);
            if (bestPrey.kind === 'animal') {
              const victim = bestPrey.agent;
              const biteDmg = (0.42 + (a.lifeStage === 'adult' ? 0.16 : 0)) * dt * 2.4;
              victim.health -= biteDmg;
              victim.injuryLevel = Math.min(1, victim.injuryLevel + biteDmg * 0.8);
              victim.bleedingRate = Math.min(0.05, victim.bleedingRate + 0.008 * dt * 4);
              victim.fear = 1;
              if (victim.health <= 0) {
                killAnimal(victim, 'predation', state, emitEvent);
              }
            } else {
              const victim = bestPrey.agent;
              if (victim.condition.injuries.length < 4 && rng.next() < dt * 2.2) {
                const sev = rng.range(0.18, 0.34);
                victim.condition.injuries.push({
                  id: `inj_${Math.floor(env.simSeconds * 10)}_${victim.condition.injuries.length}`,
                  kind: 'bite_wound',
                  severity: sev,
                  bleedingRate: 0.009 * sev,
                  infectionRisk: 0.45,
                  infected: false,
                  createdSimSeconds: env.simSeconds,
                });
                emitEvent({
                  simSeconds: env.simSeconds,
                  day: env.day,
                  type: 'accident',
                  subjectId: victim.id,
                  description: `${victim.observerTag} suffered a wolf bite wound while ${victim.currentAction.replace('_', ' ')}.`,
                  position: { ...victim.position },
                });
              }
              const directDmg = 0.095 * dt;
              victim.drives.health = Math.max(0, victim.drives.health - directDmg);
              victim.drives.pain = Math.min(1, victim.drives.pain + 0.45 * dt);
              victim.drives.fear = 1;
              if (victim.drives.health <= 0) {
                killHuman(victim, 'predation', state, emitEvent);
                a.hunger = Math.max(0, a.hunger - 0.35);
              }
            }
          }
          continue;
        }
      }

      a.huntStage = 'none';
      a.energy = Math.min(1, a.energy + dt * 0.045);

      // Wolf breeding when well-fed & healthy, plus gentle pack cohesion
      const wolfCount = animals.filter((o) => o.species === 'wolf' && o.alive).length;
      if (
        a.sex === 'female' &&
        a.lifeStage === 'adult' &&
        !a.pregnant &&
        a.reproCooldown <= 0 &&
        a.hunger < 0.55 &&
        a.health > 0.65 &&
        wolfCount < 8
      ) {
        const mate = animals.find(
          (o) =>
            o.id !== a.id &&
            o.alive &&
            o.species === 'wolf' &&
            o.sex === 'male' &&
            (o.position.x - a.position.x) ** 2 + (o.position.z - a.position.z) ** 2 < 484,
        );
        if (mate) {
          a.pregnant = true;
          a.gestationTimer = 0;
          a.reproCooldown = 220;
        }
      }

      a.behavior = 'roaming';
      if (!a.targetPos || rng.next() < dt * 0.16) {
        const packMate = animals.find((o) => o.id !== a.id && o.alive && o.species === 'wolf');
        if (packMate && rng.next() < 0.45) {
          a.targetPos = {
            x: Math.max(-52, Math.min(52, packMate.position.x + rng.range(-8, 8))),
            y: a.position.y,
            z: Math.max(-52, Math.min(52, packMate.position.z + rng.range(-8, 8))),
          };
        } else {
          a.targetPos = {
            x: Math.max(-52, Math.min(52, a.position.x + rng.range(-18, 18))),
            y: a.position.y,
            z: Math.max(-52, Math.min(52, a.position.z + rng.range(-18, 18))),
          };
        }
      }
      stepKinematicAgent(a, a.targetPos, 2.25, dt, state, 0.36 * a.bodyScale);
    }
  }
}
