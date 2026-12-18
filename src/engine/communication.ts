import { SeededRNG } from './prng';
import { computeSoundStrength, evaluateLineOfSight } from './spatial';
import {
  ChronicleEvent,
  HumanAgent,
  KnowledgeProvenance,
  LearnedAffordance,
  ReferentCategory,
  WorldState,
} from './types';

export const ACOUSTIC_PHONETICS = [
  'kuh',
  'maa',
  'tii',
  'orr',
  'hak',
  'vuu',
  'nna',
  'zho',
  'paa',
  'rii',
  'ghu',
  'saa',
] as const;

export const GESTURE_PRIMITIVES = [
  'point_toward',
  'crouch_signal',
  'palm_ward',
  'beckon',
  'hold_aloft',
  'mimic_strike',
] as const;

export const HEARING_RADIUS = 15.0;
export const OBSERVATION_RADIUS = 11.5;

/**
 * Emits an unscripted vocal + gesture signal triggered by immediate stimuli.
 * Sound propagates according to terrain, obstacle baffling, rain/wind noise, and line-of-sight
 * for shared-attention referent binding.
 */
export function emitVocalSignal(
  speaker: HumanAgent,
  referent: ReferentCategory,
  state: WorldState,
  rng: SeededRNG,
  emitEvent: (ev: Omit<ChronicleEvent, 'id'>) => void,
  volume = 1.0,
): void {
  const existing = speaker.protoSignals
    .filter((s) => s.referent === referent)
    .sort((a, b) => b.associationStrength - a.associationStrength)[0];

  let signalId: number;
  let gestureId: number;
  if (existing && existing.associationStrength > 0.2) {
    signalId = existing.signalId;
    gestureId = existing.gestureId;
    existing.associationStrength = Math.min(1, existing.associationStrength + 0.08);
    existing.exposures++;
  } else {
    signalId = rng.int(0, ACOUSTIC_PHONETICS.length - 1);
    gestureId = rng.int(0, GESTURE_PRIMITIVES.length - 1);
    speaker.protoSignals.push({
      signalId,
      gestureId,
      phoneticHint: ACOUSTIC_PHONETICS[signalId],
      referent,
      associationStrength: 0.28,
      exposures: 1,
      provenance: 'direct_trial',
    });
  }

  const phoneticHint = ACOUSTIC_PHONETICS[signalId];
  speaker.lastVocalization = {
    signalId,
    gestureId,
    phoneticHint,
    referent,
    simSeconds: state.env.simSeconds,
  };

  let sharedCount = 0;
  for (const listener of state.humans) {
    if (!listener.alive || listener.id === speaker.id) continue;

    // 1. Acoustic propagation with obstacle/terrain/wind masking
    const soundHeard = computeSoundStrength(
      speaker.position,
      listener.position,
      HEARING_RADIUS * listener.genes.sensoryAcuity,
      volume,
      state,
    );
    if (soundHeard <= 0.08) continue;

    // Strengthen social attachment/trust and reduce loneliness
    listener.socialBonds[speaker.id] = Math.min(1, (listener.socialBonds[speaker.id] ?? 0) + 0.06 * soundHeard);
    speaker.socialBonds[listener.id] = Math.min(1, (speaker.socialBonds[listener.id] ?? 0) + 0.05 * soundHeard);
    listener.drives.loneliness = Math.max(0, listener.drives.loneliness - 0.12 * soundHeard);
    listener.drives.trust = Math.min(1, listener.drives.trust + 0.04 * soundHeard);

    // 2. Shared-attention binding requires visual sight of the speaker/referent context!
    const sight = evaluateLineOfSight(
      listener.position,
      listener.heading,
      speaker.position,
      OBSERVATION_RADIUS * listener.genes.sensoryAcuity,
      Math.PI * 0.9,
      state,
      false,
      Math.max(0.5, 1.45 * listener.bodyScale),
    );

    if (sight.visible) {
      const match = listener.protoSignals.find((s) => s.signalId === signalId && s.referent === referent);
      const plasticity = listener.lifeStage === 'child' || listener.lifeStage === 'juvenile' ? 1.28 : 1.0;
      const gain = 0.15 * listener.genes.learningPlasticity * plasticity * soundHeard;
      if (match) {
        match.associationStrength = Math.min(1, match.associationStrength + gain);
        match.exposures++;
        if (match.exposures === 3) sharedCount++;
      } else {
        listener.protoSignals.push({
          signalId,
          gestureId,
          phoneticHint,
          referent,
          associationStrength: gain,
          exposures: 1,
          provenance: 'communication',
        });
      }
    }

    // Heard alarm signal triggers fear/vigilance if listener knows the signal OR hears urgent distress loudness
    const alarmAssoc = listener.protoSignals.find(
      (s) => s.signalId === signalId && s.referent === 'predator_danger' && s.associationStrength >= 0.35,
    );
    if (alarmAssoc || (referent === 'predator_danger' && soundHeard > 0.55)) {
      const alarmGain = alarmAssoc ? 0.38 : 0.16;
      listener.drives.fear = Math.min(1, listener.drives.fear + alarmGain * soundHeard);
      listener.drives.stress = Math.min(1, listener.drives.stress + alarmGain * 0.8);
      listener.workingMemory.unshift({
        entityId: speaker.id,
        kind: 'predator',
        position: { ...speaker.position },
        lastSeenSimSec: state.env.simSeconds,
        salience: Math.min(1, 0.55 * soundHeard),
        sensoryChannel: 'social_alarm',
      });
      if (listener.workingMemory.length > 10) listener.workingMemory.pop();
    }
  }

  if (sharedCount > 0) {
    emitEvent({
      simSeconds: state.env.simSeconds,
      day: state.env.day,
      type: 'communication',
      subjectId: speaker.id,
      description: `${speaker.observerTag} and peers reinforced signal "${phoneticHint}" (${GESTURE_PRIMITIVES[gestureId].replace('_', ' ')}) for ${referent.replace('_', ' ')}.`,
      position: { ...speaker.position },
    });
  }
}

/**
 * Observational & caregiver-teaching knowledge transmission.
 * Strictly gated by genuine line-of-sight perception (no wall/mountain X-ray imitation).
 */
export function transferObservation(
  actor: HumanAgent,
  affordance: LearnedAffordance,
  state: WorldState,
  rng: SeededRNG,
  emitEvent: (ev: Omit<ChronicleEvent, 'id'>) => void,
): void {
  if (affordance.confidence < 0.32) return;

  for (const observer of state.humans) {
    if (!observer.alive || observer.id === actor.id) continue;
    if (observer.lifeStage === 'newborn') continue; // Newborns cannot imitate complex manual skills yet

    const los = evaluateLineOfSight(
      observer.position,
      observer.heading,
      actor.position,
      OBSERVATION_RADIUS * observer.genes.sensoryAcuity,
      Math.PI * 0.85,
      state,
      false,
      Math.max(0.5, 1.45 * observer.bodyScale),
    );
    if (!los.visible) continue;

    const bond = observer.socialBonds[actor.id] ?? 0;
    const isDependentOrYouth = observer.lifeStage === 'infant' || observer.lifeStage === 'child' || observer.lifeStage === 'juvenile';
    const isCaregiver = observer.caregiverId === actor.id || actor.offspringIds.includes(observer.id);
    const provenance: KnowledgeProvenance = isCaregiver && bond > 0.35 ? 'teaching' : 'observation';

    const plasticity = isDependentOrYouth ? 1.25 : 1.0;
    const pObserve = Math.min(0.92, (0.28 + observer.genes.learningPlasticity * 0.38 + (provenance === 'teaching' ? 0.22 : 0)) * los.clarity);
    if (rng.next() > pObserve) continue;

    const existing = observer.affordances[affordance.key];
    const fidelity = Math.min(0.82, 0.35 + observer.genes.learningPlasticity * 0.24 * plasticity + (provenance === 'teaching' ? 0.14 : 0));

    if (!existing) {
      observer.affordances[affordance.key] = {
        key: affordance.key,
        label: affordance.label,
        valence: affordance.valence * fidelity,
        confidence: Math.min(0.52, affordance.confidence * fidelity),
        uncertainty: Math.max(0.25, 0.72 - fidelity * 0.4),
        trials: 1,
        lastReinforcedSimSec: state.env.simSeconds,
        provenance,
        originAgentId: actor.id,
      };
      observer.memories.unshift({
        id: `mem_obs_${Math.floor(state.env.simSeconds * 100)}_${observer.memories.length}`,
        simSeconds: state.env.simSeconds,
        summary: `${provenance === 'teaching' ? 'Guided by' : 'Watched'} ${actor.observerTag}: ${affordance.label}.`,
        category: 'social',
        valence: affordance.valence * 0.65,
        strength: 0.7,
        uncertainty: 0.35,
        location: { ...actor.position },
        subjectId: actor.id,
      });
      if (observer.memories.length > 32) observer.memories.pop();

      emitEvent({
        simSeconds: state.env.simSeconds,
        day: state.env.day,
        type: 'communication',
        subjectId: observer.id,
        description: `${observer.observerTag} learned "${affordance.label}" via ${provenance} from ${actor.observerTag}.`,
        position: { ...observer.position },
      });
    } else {
      existing.confidence = Math.min(0.95, existing.confidence + 0.08 * observer.genes.learningPlasticity);
      existing.uncertainty = Math.max(0.05, existing.uncertainty - 0.06);
      existing.lastReinforcedSimSec = state.env.simSeconds;
    }
  }
}
