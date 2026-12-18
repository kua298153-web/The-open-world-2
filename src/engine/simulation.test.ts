import test from 'node:test';
import assert from 'node:assert/strict';
import { emitVocalSignal } from './communication';
import { computeHumanLifeStage, reinforceAffordance } from './mind';
import { evaluateCollisionFracture, evaluateFrictionHeating } from './physics';
import { SeededRNG } from './prng';
import { RealitySimulation } from './simulation';
import { CAVE_CENTER, sampleGroundHeight } from './terrain';

test('1. Natural lifespan: humans progress through all 8 life stages and die of old_age decline', () => {
  const stages = [0.1, 1.0, 4.0, 9.0, 14.0, 25.0, 48.0, 65.0].map((y) => computeHumanLifeStage(y).lifeStage);
  assert.deepEqual(stages, [
    'newborn',
    'infant',
    'child',
    'juvenile',
    'adolescent',
    'adult',
    'older_adult',
    'elderly',
  ]);
  assert.ok(computeHumanLifeStage(0.1).bodyScale < 0.4);
  assert.equal(computeHumanLifeStage(25).bodyScale, 1.0);

  const sim = new RealitySimulation(42071);
  // Keep only h0 alive as well-fed elderly beyond maxLifespanYears near water & food
  const elder = sim.state.humans[0];
  for (let i = 1; i < sim.state.humans.length; i++) sim.state.humans[i].alive = false;
  sim.state.animals.forEach((a) => {
    a.alive = false;
  });
  elder.ageSeconds = (elder.maxLifespanYears + 4) * 192;
  elder.bioAgeYears = elder.maxLifespanYears + 4;
  elder.drives.health = 0.25;
  elder.drives.hunger = 0.1;
  elder.drives.thirst = 0.1;
  elder.bodyTempC = 37.0;

  for (let s = 0; s < 1000 && elder.alive; s++) {
    elder.drives.hunger = 0.1;
    elder.drives.thirst = 0.1;
    elder.bodyTempC = 37.0;
    sim.step(0.1);
  }

  assert.equal(elder.alive, false);
  assert.equal(elder.causeOfDeath, 'old_age');
  assert.ok(sim.state.mortalityLedger.some((m) => m.entityId === elder.id && m.cause === 'old_age'));
  const gen = sim.state.genealogy.find((g) => g.id === elder.id)!;
  assert.equal(gen.causeOfDeath, 'old_age');
});

test('2. Survival needs: hunger, thirst, hypothermia and infected injuries degrade health and cause specific death', () => {
  const sim = new RealitySimulation(42071);
  sim.state.animals.forEach((a) => {
    a.alive = false;
  });
  for (let i = 3; i < sim.state.humans.length; i++) sim.state.humans[i].alive = false;

  const hCold = sim.state.humans[0];
  const hThirst = sim.state.humans[1];
  const hWound = sim.state.humans[2];

  // Clear all humans' food/water sources nearby or constrain state directly to verify physiological decline rates
  hCold.drives.health = 0.22;
  hCold.bodyTempC = 31.0;
  hCold.condition.wetness = 1.0;
  hCold.drives.hunger = 0.2;
  hCold.drives.thirst = 0.2;

  hThirst.drives.health = 0.25;
  hThirst.drives.thirst = 0.98;
  hThirst.drives.hunger = 0.2;
  hThirst.position = { x: -42, y: sampleGroundHeight(-42, -42, 42071), z: -42 };

  hWound.drives.health = 0.22;
  hWound.drives.hunger = 0.2;
  hWound.drives.thirst = 0.2;
  hWound.condition.injuries.push({
    id: 'test_inj',
    kind: 'laceration',
    severity: 0.7,
    bleedingRate: 0.012,
    infectionRisk: 0.8,
    infected: true,
    createdSimSeconds: 0,
  });

  for (let s = 0; s < 500; s++) {
    hCold.bodyTempC = Math.min(hCold.bodyTempC, 31.5);
    hThirst.drives.thirst = Math.max(hThirst.drives.thirst, 0.97);
    sim.step(0.1);
  }

  assert.equal(hCold.alive, false);
  assert.equal(hCold.causeOfDeath, 'hypothermia');
  assert.equal(hThirst.alive, false);
  assert.equal(hThirst.causeOfDeath, 'dehydration');
  assert.equal(hWound.alive, false);
  assert.ok(hWound.causeOfDeath === 'injury' || hWound.causeOfDeath === 'infection');
});

test('3. Predator encounter: fear triggers only when LOS/hearing/scent perceives predator, blocked by cave obstacle', () => {
  const sim = new RealitySimulation(42071);
  const h = sim.state.humans[0];
  for (let i = 1; i < sim.state.humans.length; i++) sim.state.humans[i].alive = false;
  sim.state.animals.forEach((a) => {
    a.alive = false;
  });

  // Back wall of cave is at CAVE_CENTER + (0, -2.9) rotated 0.45 rad. Place human south and wolf far north behind cave wall
  const wolf = sim.state.animals.find((a) => a.species === 'wolf')!;
  wolf.alive = true;
  wolf.health = 1;
  wolf.hunger = 0.1;

  // Put wolf 18m north of human behind the cave wall obstacle, facing human AWAY from wolf and downwind away
  h.position = { x: CAVE_CENTER.x + 1.4, y: sampleGroundHeight(CAVE_CENTER.x + 1.4, CAVE_CENTER.z + 3.2, 42071), z: CAVE_CENTER.z + 3.2 };
  h.heading = 0; // looking south (+Z), away from wolf
  wolf.position = { x: CAVE_CENTER.x - 1.4, y: sampleGroundHeight(CAVE_CENTER.x - 1.4, CAVE_CENTER.z - 8.5, 42071), z: CAVE_CENTER.z - 8.5 };
  sim.state.env.windAngleRad = -Math.PI / 2; // wind blows northward (-Z), away from human

  sim.step(0.1);
  assert.equal(h.perceivedEntityIds.includes(wolf.id), false, 'Occluded wolf behind cave wall must not be detected');
  assert.equal(h.drives.fear, 0, 'Unperceived predator must cause zero fear');
  assert.equal(h.fearResponse, 'none');

  // Now move wolf into clear direct line of sight in flat open terrain
  h.position = { x: 0, y: sampleGroundHeight(0, 0, 42071), z: 0 };
  wolf.position = { x: 0, y: sampleGroundHeight(0, 5.5, 42071), z: 5.5 };
  h.heading = 0; // facing +Z directly toward wolf
  sim.step(0.1);
  assert.equal(h.perceivedEntityIds.includes(wolf.id), true, 'Visible nearby wolf must be perceived');

  for (let i = 0; i < 5; i++) {
    sim.step(0.1);
  }
  assert.ok(h.drives.fear > 0.1, 'Perceived wolf must elevate fear');
  assert.notEqual(h.fearResponse, 'none', 'Fear must alter behavioral response');
});

test('4. Predation: hungry wolf hunts rabbit prey, creates carcass, consumes meat and restores hunger', () => {
  const sim = new RealitySimulation(42071);
  sim.state.humans.forEach((h) => {
    h.alive = false;
  });
  sim.state.animals.forEach((a) => {
    a.alive = false;
  });

  const wolf = sim.state.animals.find((a) => a.species === 'wolf')!;
  const rabbit = sim.state.animals.find((a) => a.species === 'rabbit')!;
  wolf.alive = true;
  wolf.health = 1;
  wolf.energy = 0.95;
  wolf.hunger = 0.86;
  wolf.thirst = 0.1;
  wolf.position = { x: 0, y: sampleGroundHeight(0, 0, 42071), z: 0 };

  rabbit.alive = true;
  rabbit.health = 0.35;
  rabbit.energy = 0.2;
  rabbit.position = { x: 2.2, y: sampleGroundHeight(2.2, 0, 42071), z: 0 };

  const initialCarcasses = sim.state.carcasses.length;
  for (let i = 0; i < 160; i++) {
    sim.step(0.1);
  }

  assert.equal(rabbit.alive, false, 'Hungry wolf must kill nearby vulnerable rabbit');
  assert.equal(rabbit.causeOfDeath, 'predation');
  assert.ok(sim.state.carcasses.length > initialCarcasses, 'Kill must produce a CarcassEntity');
  assert.ok(wolf.hunger < 0.8, 'Wolf consuming carcass must reduce hunger');
});

test('5. Human death: hungry predator kills vulnerable human and death is recorded permanently', () => {
  const sim = new RealitySimulation(42071);
  const victim = sim.state.humans[0];
  const witness = sim.state.humans[1];
  for (let i = 2; i < sim.state.humans.length; i++) sim.state.humans[i].alive = false;
  sim.state.animals.forEach((a) => {
    a.alive = false;
  });

  // Ensure victim is vulnerable (weak) and isolated at center, with bonded witness nearby to verify grief
  victim.position = { x: 0, y: sampleGroundHeight(0, 0, 42071), z: 0 };
  victim.drives.health = 0.12;
  victim.drives.fatigue = 0.85;
  witness.position = { x: 14, y: sampleGroundHeight(14, 0, 42071), z: 0 };
  witness.socialBonds[victim.id] = 0.8;

  const wolf = sim.state.animals.find((a) => a.species === 'wolf')!;
  wolf.alive = true;
  wolf.hunger = 0.92;
  wolf.health = 1;
  wolf.energy = 1;
  wolf.thirst = 0.05;
  wolf.position = { x: 1.5, y: sampleGroundHeight(1.5, 0, 42071), z: 0 };

  for (let i = 0; i < 180 && victim.alive; i++) {
    sim.step(0.1);
  }

  assert.equal(victim.alive, false, 'Hungry wolf should kill vulnerable isolated human');
  assert.equal(victim.causeOfDeath, 'predation');
  assert.ok(sim.state.carcasses.some((c) => c.sourceId === victim.id && c.species === 'human'));
  assert.ok(sim.state.mortalityLedger.some((m) => m.entityId === victim.id && m.cause === 'predation'));
  assert.ok(witness.drives.grief > 0, 'Bonded witness nearby should register grief');
});

test('6. Reproduction: birth produces tabula-rasa dependent newborn whose survival depends on caregiving', () => {
  const sim = new RealitySimulation(42071);
  const mother = sim.state.humans.find((h) => h.sex === 'female')!;
  const father = sim.state.humans.find((h) => h.sex === 'male')!;
  for (const h of sim.state.humans) {
    if (h.id !== mother.id && h.id !== father.id) h.alive = false;
  }
  sim.state.animals.forEach((a) => {
    a.alive = false;
  });

  // Ensure mother carries learned skill that MUST NOT be genetically inherited
  reinforceAffordance(mother, 'eat:berry_cluster', 'Edible Berries', 0.9, sim.state, new SeededRNG(5), () => {});
  mother.pregnant = true;
  mother.gestationProgress = 0.998;
  mother.gestationFatherId = father.id;
  mother.drives.health = 0.95;
  mother.drives.hunger = 0.1;
  mother.drives.thirst = 0.1;

  for (let i = 0; i < 12; i++) {
    sim.step(0.1);
  }

  const newborn = sim.state.humans.find((h) => h.parentIds?.[0] === mother.id);
  assert.ok(newborn, 'Pregnancy completion must birth a live newborn');
  assert.equal(newborn!.lifeStage, 'newborn');
  assert.equal(newborn!.bodyScale, 0.34);
  assert.equal(newborn!.generation, Math.max(mother.generation, father.generation) + 1);
  assert.equal(Object.keys(newborn!.affordances).length, 0, 'Newborn must NOT inherit maternal learned knowledge');
  assert.equal(newborn!.memories.length, 0);
  assert.equal(newborn!.protoSignals.length, 0);

  // Without caregiver nearby, newborn deteriorates and cannot forage alone
  mother.alive = false;
  father.alive = false;
  const initialHunger = newborn!.drives.hunger;
  for (let i = 0; i < 400; i++) {
    sim.step(0.1);
  }
  assert.ok(newborn!.drives.hunger > initialHunger, 'Orphaned newborn cannot forage for itself');
});

test('7. Learning, bounded perception & physical laws: fracture, heat wetting, LOS-gated imitation & signal spread', () => {
  const hit = evaluateCollisionFracture('flint_nodule', 'granite_cobble', 7.5, 0.1);
  assert.equal(hit.fractured, true);
  assert.equal(hit.producedKind, 'sharp_flake');

  const tap = evaluateCollisionFracture('flint_nodule', 'granite_cobble', 1.0, 0.1);
  assert.equal(tap.fractured, false);

  const dryTemp = evaluateFrictionHeating(20, 16, 0, 50, 3.5, 1.0);
  const wetTemp = evaluateFrictionHeating(20, 16, 0.9, 50, 3.5, 1.0);
  assert.ok(dryTemp > wetTemp && dryTemp > 20, 'Wet conditions must suppress frictional heating');

  const sim = new RealitySimulation(42071);
  const rng = new SeededRNG(13);
  const actor = sim.state.humans[0];
  const nearObserver = sim.state.humans[1];
  const occludedPeer = sim.state.humans[2];

  actor.position = { x: 0, y: sampleGroundHeight(0, 0, 42071), z: 0 };
  nearObserver.position = { x: 2.5, y: sampleGroundHeight(2.5, 1, 42071), z: 1 };
  // Place occluded peer behind northern cave ridge
  occludedPeer.position = { x: CAVE_CENTER.x, y: sampleGroundHeight(CAVE_CENTER.x, CAVE_CENTER.z - 8, 42071), z: CAVE_CENTER.z - 8 };

  for (let t = 0; t < 4; t++) {
    reinforceAffordance(actor, 'strike:flint_nodule+granite_cobble', 'Stone Knapping', 0.95, sim.state, rng, () => {});
  }
  assert.equal(actor.affordances['strike:flint_nodule+granite_cobble'].provenance, 'direct_trial');
  assert.ok(
    nearObserver.affordances['strike:flint_nodule+granite_cobble']?.provenance === 'observation' ||
      nearObserver.affordances['strike:flint_nodule+granite_cobble']?.provenance === 'teaching',
  );
  assert.equal(occludedPeer.affordances['strike:flint_nodule+granite_cobble'], undefined);

  emitVocalSignal(actor, 'edible_food', sim.state, rng, () => {});
  assert.equal(nearObserver.protoSignals.length, 1);
  assert.equal(occludedPeer.protoSignals.length, 0);
});

test('8. Knowledge loss: unique skill disappears from the living pool when its sole knower dies', () => {
  const sim = new RealitySimulation(42071);
  const rng = new SeededRNG(7);
  const h0 = sim.state.humans[0];
  const h1 = sim.state.humans[1];

  h0.position = { x: -25, y: sampleGroundHeight(-25, -25, 42071), z: -25 };
  h1.position = { x: 25, y: sampleGroundHeight(25, 25, 42071), z: 25 };

  reinforceAffordance(h0, 'rub:dry_stick+dry_tinder', 'Friction Fire Ignition', 0.95, sim.state, rng, () => {});
  assert.ok(h0.affordances['rub:dry_stick+dry_tinder']);
  assert.equal(h1.affordances['rub:dry_stick+dry_tinder'], undefined);

  // Ensure h0 is truly the sole knower (2026 visitors arrive knowing friction fire).
  for (const h of sim.state.humans) {
    if (h.isVisitor) {
      delete h.affordances['rub:dry_stick+dry_tinder'];
    }
  }

  h0.drives.health = 0.001;
  h0.drives.thirst = 0.99;
  sim.step(0.1);

  assert.equal(h0.alive, false);
  assert.ok(sim.state.lostKnowledgeKeys.includes('rub:dry_stick+dry_tinder'));
});

test('9. Rain & hydrology: storm wets terrain/items, raises soil moisture, creates runoff & raises river level', () => {
  const sim = new RealitySimulation(42071);
  sim.state.humans.forEach((h) => {
    h.alive = false;
  });
  sim.state.animals.forEach((a) => {
    a.alive = false;
  });

  const beforeWaterY = sim.state.env.waterLevelY;
  let beforeSoil = 0;
  for (let i = 0; i < sim.state.hydrology.soilMoisture.length; i++) beforeSoil += sim.state.hydrology.soilMoisture[i];
  const stick = sim.state.items.find((i) => i.kind === 'dry_stick')!;
  stick.wetness = 0;

  // Trigger heavy storm for 60 simulation seconds
  for (let s = 0; s < 120; s++) {
    sim.state.env.weather = 'Storm';
    sim.step(0.5);
  }

  let afterSoil = 0;
  let maxSurfaceMm = 0;
  for (let i = 0; i < sim.state.hydrology.soilMoisture.length; i++) {
    afterSoil += sim.state.hydrology.soilMoisture[i];
    if (sim.state.hydrology.surfaceWater[i] > maxSurfaceMm) maxSurfaceMm = sim.state.hydrology.surfaceWater[i];
  }

  assert.ok(afterSoil > beforeSoil, 'Storm must increase soil moisture across hydrology grid');
  assert.ok(maxSurfaceMm > 0 || sim.state.hydrology.lastRunoffTotalMm > 0, 'Storm must produce surface water / runoff');
  assert.ok(sim.state.env.waterLevelY > beforeWaterY, 'Runoff must elevate river/pond waterLevelY');
  assert.ok(stick.wetness > 0.25, 'Rain must physically soak exposed dry fuels');
});

test('10. Multi-season ecology: plants and wildlife respond across seasons without humans', () => {
  const sim = new RealitySimulation(42071);
  sim.state.humans.forEach((h) => {
    h.alive = false;
  });
  const bush = sim.state.flora.find((f) => f.kind === 'berry_bush')!;
  bush.biomass = 0.45;
  bush.fruitCount = 0;
  const deer = sim.state.animals.find((a) => a.species === 'deer')!;
  const startX = deer.position.x;
  const startZ = deer.position.z;

  // Advance > 4 days (Spring -> Summer transition)
  for (let i = 0; i < 10000; i++) {
    sim.step(0.1);
  }

  assert.equal(sim.state.env.season, 'Summer');
  assert.ok(bush.biomass > 0.45 || bush.fruitCount > 0, 'Flora grows & fruits seasonally without humans');
  assert.ok(Math.hypot(deer.position.x - startX, deer.position.z - startZ) > 1.0, 'Wildlife moves & forages autonomously');
  assert.ok(sim.state.animals.some((a) => a.alive && a.species === 'deer'));
});

test('11. Persistence: exportSnapshot + loadSnapshot restores state and reproduces bit-identical future evolution', () => {
  const simA = new RealitySimulation(42071);
  for (let i = 0; i < 400; i++) simA.step(0.1);

  const snapshotJson = simA.exportSnapshot();
  const simB = new RealitySimulation(99999); // different seed initially
  simB.loadSnapshot(snapshotJson);

  assert.equal(simB.state.env.seed, simA.state.env.seed);
  assert.equal(simB.state.hydrology.soilMoisture.length, simA.state.hydrology.soilMoisture.length);

  for (let i = 0; i < 300; i++) {
    simA.step(0.1);
    simB.step(0.1);
  }

  assert.equal(simA.state.env.simSeconds, simB.state.env.simSeconds);
  assert.equal(simA.state.env.waterLevelY, simB.state.env.waterLevelY);
  assert.deepEqual(
    simA.state.humans.map((h) => ({ id: h.id, pos: h.position, health: h.drives.health, bio: h.bioAgeYears })),
    simB.state.humans.map((h) => ({ id: h.id, pos: h.position, health: h.drives.health, bio: h.bioAgeYears })),
  );
  assert.deepEqual(Array.from(simA.state.hydrology.soilMoisture), Array.from(simB.state.hydrology.soilMoisture));
});

test('12. Determinism & Performance: fixed seed is reproducible and 10-day headless sim stays bounded in step time', () => {
  const sim1 = new RealitySimulation(42071);
  const sim2 = new RealitySimulation(42071);

  assert.deepEqual(
    sim1.state.humans.map((h) => h.genes),
    sim2.state.humans.map((h) => h.genes),
  );

  const t0 = performance.now();
  const steps = 24000; // 10 full 240s days = 2400 sim-seconds
  for (let i = 0; i < steps; i++) {
    sim1.step(0.1);
    if (i < 500) sim2.step(0.1);
  }
  const elapsedMs = performance.now() - t0;
  const msPerStep = elapsedMs / steps;

  assert.ok(sim1.state.env.day >= 11, `Expected day >= 11, got ${sim1.state.env.day}`);
  assert.ok(msPerStep < 5.0, `Expected < 5ms/step, measured ${msPerStep.toFixed(3)}ms/step`);

  // Verify fixed-seed exact reproducibility over first 500 steps
  const simCheck = new RealitySimulation(42071);
  for (let i = 0; i < 500; i++) simCheck.step(0.1);
  assert.deepEqual(
    sim2.state.humans.map((h) => h.position),
    simCheck.state.humans.map((h) => h.position),
  );
  console.log(
    `[Acceptance Benchmark Seed 42071 | 10 Days / 12.5 Bio-Years] elapsed=${elapsedMs.toFixed(0)}ms (${msPerStep.toFixed(3)}ms/step), ` +
      `humansAlive=${sim1.state.humans.filter((h) => h.alive).length}/${sim1.state.humans.length}, ` +
      `wildlifeAlive=${sim1.state.animals.filter((a) => a.alive).length}, ` +
      `discoveries=${sim1.state.everDiscoveredKeys.length}, mortality=${sim1.state.mortalityLedger.length}`,
  );
});
