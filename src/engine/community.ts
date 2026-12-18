// Expanded band roster (5 early humans + 3 modern 2026 humans), unique 5-tool modern kits for everyone,
// premature-death inspection & prevention warnings, and rule-based human-to-human conversation engine.
// 100% deterministic rule-based systems. Zero LLMs or external AI APIs.

import { SeededRNG } from './prng';
import { sampleGroundHeight } from './terrain';
import { HumanAgent, ModernTool, MortalityCause, WorldState } from './types';

export interface DialogueEntry {
  id: string;
  simSeconds: number;
  day: number;
  speakerId: string;
  speakerName: string;
  listenerId: string;
  listenerName: string;
  topic: 'survival' | 'water' | 'fire' | 'danger' | 'medical' | 'tools' | 'civilization' | 'family' | 'warning';
  line: string;
  reply?: string;
}

export interface DeathInspectionRecord {
  id: string;
  deceasedId: string;
  deceasedName: string;
  bioAgeAtDeath: number;
  cause: MortalityCause;
  causeLabel: string;
  rootReason: string;
  howToAvoid: string;
  inspectorIds: string[];
  inspectorNames: string[];
  inspectedAtSimSec: number;
  day: number;
  warnedPeerCount: number;
}

// 45 distinct modern 2026 tools (9 per category) so every human receives 5 genuinely different practical tools
export const MODERN_TOOL_CATALOG: Record<ModernTool['category'], Array<{ key: string; name: string; effect: string }>> = {
  utility: [
    { key: 'multitool', name: 'Stainless Field Multi-Tool', effect: 'Precision blade, wood saw, pliers, and awl speed up crafting, repairs, and cutting.' },
    { key: 'folding_saw', name: 'Carbon-Steel Folding Pruning Saw', effect: 'Cleanly cuts hardwood branches and timber logs for shelters and drying racks.' },
    { key: 'titanium_hatchet', name: 'Compact Titanium Camp Hatchet', effect: 'Splits firewood, shapes poles, and drives shelter stakes with minimal effort.' },
    { key: 'paracord_spool', name: '550-Paracord Utility Spool', effect: 'High-strength synthetic cordage binds shelters, traps, splints, and hafted tools.' },
    { key: 'diamond_sharpener', name: 'Dual-Grit Diamond Sharpener', effect: 'Maintains razor edges on blades, spear tips, and stone-working tools.' },
    { key: 'utility_knife', name: 'Ceramic-Blade Field Knife', effect: 'Corrosion-proof edge excels at plant harvesting, carving, and food prep.' },
    { key: 'duct_tape', name: 'All-Weather Repair Tape Roll', effect: 'Seals torn clothing, shelters, waterproof wraps, and splints rapidly.' },
    { key: 'compass_loupe', name: 'Sighting Compass & Magnifier', effect: 'Guides long-range scouting and helps inspect edible plants and minerals.' },
    { key: 'steel_trowel', name: 'Hardened Steel Digging Trowel', effect: 'Speeds root foraging, trench drainage, clay gathering, and garden planting.' },
  ],
  fire: [
    { key: 'ferro_rod', name: 'Ferrocerium Firestarter Rod', effect: 'High-temperature sparks ignite dry tinder reliably even in damp or windy air.' },
    { key: 'plasma_lighter', name: 'Solar-Charged Dual-Arc Lighter', effect: 'Windproof electric arc starts hearths quickly once sun-recharged.' },
    { key: 'fresnel_lens', name: 'Pocket Fresnel Solar Lens', effect: 'Focuses daylight into concentrated heat for fuel-free fire ignition.' },
    { key: 'storm_matches', name: 'Waterproof Storm Match Case', effect: 'Extended-burn chemical matches spark instantly in heavy rainstorms.' },
    { key: 'wax_tinder', name: 'Beeswax Firestarter Rope Pack', effect: 'Slow-burning waterproof tinder keeps embers alive while wood dries.' },
    { key: 'bellows_tube', name: 'Collapsible Stainless Fire Bellows', effect: 'Channels oxygen directly into weak embers to revive hearths fast.' },
    { key: 'mag_block', name: 'Magnesium Shaving Fire Block', effect: 'Ultra-hot shaved curls ignite damp kindling during cold snaps.' },
    { key: 'wind_stove', name: 'Foldable Titanium Twig Stove', effect: 'Concentrates heat for faster boiling using tiny amounts of dry sticks.' },
    { key: 'thermal_mylar', name: 'Emergency Mylar Heat Blanket', effect: 'Reflects body warmth during cold nights and shields resting bandmates.' },
  ],
  water: [
    { key: 'filter_straw', name: 'Hollow-Fiber Water Filter Straw', effect: 'Micro-filters river water to cut waterborne pathogen and illness risk.' },
    { key: 'uv_pen', name: 'Solar-USB UV Water Purifier Pen', effect: 'Neutralizes bacteria and parasites in clear stream water in seconds.' },
    { key: 'steel_flask', name: 'Double-Wall Stainless Boil Bottle', effect: 'Single-wall outer mode boils unsafe water safely right over hearth embers.' },
    { key: 'gravity_bag', name: 'Collapsible Gravity Filter Pouch', effect: 'Filters larger volumes of drinking water for families and camp reserves.' },
    { key: 'iodine_tabs', name: 'Water Purification Tablet Tin', effect: 'Disinfects murky or storm-runoff water when boiling fire is unavailable.' },
    { key: 'electrolytes', name: 'Oral Hydration Salt Packets', effect: 'Rapidly restores fluid balance during dehydration, fever, or long chases.' },
    { key: 'carbon_sieve', name: 'Activated-Carbon Mesh Filter', effect: 'Improves taste and removes organic sediment from shallow creek pools.' },
    { key: 'hydration_pack', name: 'Insulated 2L Hydration Bladder', effect: 'Carries safe drinking water inland away from the river during foraging.' },
    { key: 'rain_tarp', name: 'Micro-Weave Rain Catchment Sheet', effect: 'Collects clean rainwater runoff during storms for camp hydration.' },
  ],
  light: [
    { key: 'led_headlamp', name: 'Solar-Charged LED Headlamp', effect: 'Hands-free beam aids dusk foraging, night vigilance, and teaching.' },
    { key: 'camp_lantern', name: 'Collapsible Solar Camp Lantern', effect: 'Brightens group hearth gatherings and lowers nighttime predator fear.' },
    { key: 'uv_torch', name: 'Dual White/UV Inspection Torch', effect: 'Reveals night trails, wounds, and sap or fungal hazards clearly.' },
    { key: 'signal_whistle', name: 'Reflector Strobe & Rescue Whistle', effect: 'Alerts bandmates across the valley when predators threaten someone.' },
    { key: 'crank_light', name: 'Hand-Crank Dynamo Work Light', effect: 'Provides reliable battery-free illumination even through stormy weeks.' },
    { key: 'red_beacon', name: 'Night-Vision Red Camp Beacon', effect: 'Marks safe shelter paths and river crossings without blinding watchers.' },
    { key: 'glow_rods', name: 'Rechargeable Silicon Trail Lights', effect: 'Outlines camp perimeters and safe herb plots after sunset.' },
    { key: 'optics_scope', name: 'Compact Low-Light Monocular', effect: 'Spots approaching wolf packs, deer herds, and landmarks from afar.' },
    { key: 'mirror_light', name: 'Heliograph Signal Mirror & LED', effect: 'Coordinates distant foraging pairs across valley ridges.' },
  ],
  medical: [
    { key: 'first_aid', name: 'Compact Field First-Aid Kit', effect: 'Antiseptic wipes, sterile gauze, and suture strips slow infection and aid healing.' },
    { key: 'saline_wash', name: 'Sterile Wound Irrigation Pouch', effect: 'Flushes soil and bacteria from bites and cuts before bandaging.' },
    { key: 'trauma_wrap', name: 'Elastic Compression Trauma Wrap', effect: 'Slows bleeding rapidly and stabilizes sprains or deep lacerations.' },
    { key: 'antibiotic_gel', name: 'Antimicrobial Barrier Ointment', effect: 'Protects open wounds against infection in wet or muddy valley terrain.' },
    { key: 'thermometer', name: 'Digital Fever & Vital Sensor', effect: 'Spots early infection or hypothermia so bandmates intervene sooner.' },
    { key: 'herbal_salve', name: 'Zinc & Calendula Recovery Balm', effect: 'Soothes blisters, cold chapping, and minor burns from fire experiments.' },
    { key: 'burn_dress', name: 'Hydrogel Burn Dressing Pack', effect: 'Cools and shields thermal burns while speeding tissue repair.' },
    { key: 'splint_roll', name: 'Moldable Aluminum Field Splint', effect: 'Supports fractures and joint injuries during recovery and transport.' },
    { key: 'tweezers_kit', name: 'Surgical Tweezers & Tick Kit', effect: 'Removes splinters, thorns, and parasites before illness develops.' },
  ],
};

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Deterministically assigns 5 genuinely different modern 2026 tools (one per category)
 * tailored uniquely to each human ID so every person has a varied loadout.
 */
export function assignFiveDistinctTools(humanId: string, existing?: ModernTool[]): ModernTool[] {
  if (existing && existing.length >= 5) return existing;
  const seed = hashStr(humanId);
  const categories: ModernTool['category'][] = ['utility', 'fire', 'water', 'light', 'medical'];
  return categories.map((cat, idx) => {
    const list = MODERN_TOOL_CATALOG[cat];
    const pick = list[(seed + idx * 3 + Math.floor(seed / (idx + 2))) % list.length];
    return {
      id: `tool_${humanId}_${pick.key}`,
      name: pick.name,
      category: cat,
      condition: 1.0,
      effect: pick.effect,
    };
  });
}

export interface FounderSpec {
  id: string;
  name: string;
  sex: 'male' | 'female';
  ageYears: number;
  isVisitor: boolean; // true = 2026 modern era, false = early prehistoric human
  skinTone: string;
  hairTone: string;
  x: number;
  z: number;
}

export const EXPANDED_FOUNDERS: FounderSpec[] = [
  // 5 additional early humans (3 female, 2 male)
  { id: 'early_ext_f1', name: 'Nala', sex: 'female', ageYears: 22, isVisitor: false, skinTone: '#b98360', hairTone: '#1b1410', x: -5.2, z: 1.8 },
  { id: 'early_ext_f2', name: 'Kira', sex: 'female', ageYears: 24, isVisitor: false, skinTone: '#c89673', hairTone: '#2a1d16', x: -4.1, z: -2.4 },
  { id: 'early_ext_f3', name: 'Tala', sex: 'female', ageYears: 26, isVisitor: false, skinTone: '#a56e4b', hairTone: '#18120e', x: 3.8, z: -1.9 },
  { id: 'early_ext_m1', name: 'Ronan', sex: 'male', ageYears: 25, isVisitor: false, skinTone: '#c18d69', hairTone: '#231a13', x: -6.4, z: 4.0 },
  { id: 'early_ext_m2', name: 'Dax', sex: 'male', ageYears: 27, isVisitor: false, skinTone: '#b27a56', hairTone: '#1e1612', x: 4.6, z: 2.3 },

  // 3 additional modern 2026 humans (2 male, 1 female)
  { id: 'modern_ext_m1', name: 'Ethan', sex: 'male', ageYears: 28, isVisitor: true, skinTone: '#d4ae8f', hairTone: '#36271d', x: -1.4, z: -1.5 },
  { id: 'modern_ext_m2', name: 'Noah', sex: 'male', ageYears: 30, isVisitor: true, skinTone: '#b88565', hairTone: '#1d1612', x: 2.5, z: 5.2 },
  { id: 'modern_ext_f1', name: 'Elena', sex: 'female', ageYears: 27, isVisitor: true, skinTone: '#dbb89d', hairTone: '#402c20', x: 1.8, z: -3.2 },
];

export function buildExpandedFounderAgent(spec: FounderSpec, seed: number, rng: SeededRNG): HumanAgent {
  const y = sampleGroundHeight(spec.x, spec.z, seed);
  const tools = assignFiveDistinctTools(spec.id);
  const isMod = spec.isVisitor;

  return {
    id: spec.id,
    observerTag: spec.name,
    displayName: spec.name,
    sex: spec.sex,
    generation: 0,
    parentIds: null,
    offspringIds: [],
    skinTone: spec.skinTone,
    hairTone: spec.hairTone,
    position: { x: spec.x, y, z: spec.z },
    velocity: { x: 0, y: 0, z: 0 },
    heading: rng.next() * Math.PI * 2,
    ageSeconds: spec.ageYears * 192,
    bioAgeYears: spec.ageYears,
    maxLifespanYears: isMod ? 78 : 68,
    lifeStage: 'adult',
    bodyScale: spec.sex === 'female' ? 0.96 : 1.0,
    alive: true,
    causeOfDeath: null,
    deathSimSeconds: null,
    genes: {
      curiosity: isMod ? 0.95 : 0.8 + rng.next() * 0.16,
      learningPlasticity: isMod ? 0.88 : 0.72 + rng.next() * 0.2,
      sensoryAcuity: 0.95 + rng.next() * 0.15,
      strength: spec.sex === 'male' ? 0.86 : 0.72,
      metabolicEfficiency: 0.98 + rng.next() * 0.1,
      coldTolerance: isMod ? 0.52 : 0.74,
      immuneResilience: 0.72 + rng.next() * 0.18,
      fearSensitivity: 0.45 + rng.next() * 0.15,
      sociability: 0.88 + rng.next() * 0.1,
      longevityFactor: 1.05,
    },
    drives: {
      health: 0.98,
      energyCalories: 0.86,
      hunger: 0.16 + rng.next() * 0.08,
      thirst: 0.18 + rng.next() * 0.08,
      fatigue: 0.1,
      sleepPressure: 0.1,
      warmth: 0.62,
      pain: 0,
      fear: 0.05,
      stress: 0.18,
      curiosity: 0.92,
      loneliness: 0.25,
      attachment: 0.4,
      trust: 0.75,
      grief: 0,
      comfort: 0.6,
      aggression: 0.04,
    },
    condition: {
      injuries: [],
      infectionSeverity: 0,
      illnessSeverity: 0,
      parasiteLoad: 0,
      wetness: 0,
      nutritionBalance: 0.92,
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
    actionTimer: 4 + rng.next() * 3,
    actionTargetPos: null,
    actionTargetId: null,
    lastVocalization: null,
    workingMemory: [],
    memories: [
      {
        id: `mem_arrive_${spec.id}`,
        simSeconds: 0,
        summary: isMod
          ? `${spec.name} arrived from 2026 with strong scientific reasoning and 5 modern tools, focused on keeping everyone alive and accelerating civilization.`
          : `${spec.name} joined the valley band carrying 5 modern tools, ready to learn, cooperate, protect peers, and raise the next generation.`,
        category: 'social',
        valence: 0.25,
        strength: 1.0,
        uncertainty: 0.05,
        location: { x: spec.x, y, z: spec.z },
      },
    ],
    affordances: isMod
      ? {
          'eat:berry_cluster': { key: 'eat:berry_cluster', label: 'Identify ripe edible berries', valence: 0.88, confidence: 0.92, uncertainty: 0.08, trials: 1, lastReinforcedSimSec: 0, provenance: 'teaching', originAgentId: spec.id },
          'eat:toxic_mushroom': { key: 'eat:toxic_mushroom', label: 'Avoid toxic mushrooms/nightshades', valence: -0.92, confidence: 0.94, uncertainty: 0.06, trials: 1, lastReinforcedSimSec: 0, provenance: 'teaching', originAgentId: spec.id },
          'drink:water': { key: 'drink:water', label: 'Filter and drink clean water', valence: 0.94, confidence: 0.96, uncertainty: 0.04, trials: 1, lastReinforcedSimSec: 0, provenance: 'teaching', originAgentId: spec.id },
          'strike:flint_nodule+granite_cobble': { key: 'strike:flint_nodule+granite_cobble', label: 'Conchoidal flint knapping', valence: 0.88, confidence: 0.88, uncertainty: 0.12, trials: 1, lastReinforcedSimSec: 0, provenance: 'teaching', originAgentId: spec.id },
          'rub:dry_stick+dry_tinder': { key: 'rub:dry_stick+dry_tinder', label: 'Reliable fire ignition', valence: 0.95, confidence: 0.93, uncertainty: 0.07, trials: 1, lastReinforcedSimSec: 0, provenance: 'teaching', originAgentId: spec.id },
          'avoid:wolf': { key: 'avoid:wolf', label: 'Avoid wolf pack ambush', valence: -0.95, confidence: 0.95, uncertainty: 0.05, trials: 1, lastReinforcedSimSec: 0, provenance: 'teaching', originAgentId: spec.id },
        }
      : {
          'eat:berry_cluster': { key: 'eat:berry_cluster', label: 'Edible berry foraging', valence: 0.8, confidence: 0.72, uncertainty: 0.28, trials: 1, lastReinforcedSimSec: 0, provenance: 'direct_trial', originAgentId: spec.id },
          'drink:water': { key: 'drink:water', label: 'Upstream drinking habit', valence: 0.82, confidence: 0.74, uncertainty: 0.26, trials: 1, lastReinforcedSimSec: 0, provenance: 'direct_trial', originAgentId: spec.id },
        },
    protoSignals: [],
    perceivedEntityIds: [],
    discoveriesMade: 0,
    socialBonds: {},
    gaitPhase: rng.next() * Math.PI * 2,
    inShelter: false,
    isVisitor: isMod,
    modernTools: tools,
  };
}

export function diagnosePrematureDeath(cause: MortalityCause): {
  causeLabel: string;
  rootReason: string;
  howToAvoid: string;
  affordanceKey: string | null;
  knowledgeId: string | null;
} {
  switch (cause) {
    case 'starvation':
      return {
        causeLabel: 'Starvation',
        rootReason: 'Caloric intake ran out before foraging or sharing food.',
        howToAvoid: 'Forage ripe berries and roots together, share surplus with hungry bandmates, and build a drying rack or garden plot.',
        affordanceKey: 'eat:berry_cluster',
        knowledgeId: 'NUT-01',
      };
    case 'dehydration':
      return {
        causeLabel: 'Dehydration',
        rootReason: 'Went too long without clean drinking water.',
        howToAvoid: 'Carry water flasks, drink upstream before thirst crosses 55%, and alert companions when returning from distant hills.',
        affordanceKey: 'drink:water',
        knowledgeId: 'NUT-02',
      };
    case 'hypothermia':
      return {
        causeLabel: 'Hypothermia',
        rootReason: 'Core body temperature dropped below safe limits from cold, wind, or rain wetness.',
        howToAvoid: 'Stay dry in shelter during storms, light a hearth fire with dry tinder/firestarter, and use thermal wraps at night.',
        affordanceKey: 'rub:dry_stick+dry_tinder',
        knowledgeId: 'BIO-01',
      };
    case 'predation':
      return {
        causeLabel: 'Wolf Predation',
        rootReason: 'Isolated from the group and attacked by a hungry predator.',
        howToAvoid: 'Never forage alone near the ridge; travel in pairs, keep a light or torch after dusk, and blow signal whistles on sight.',
        affordanceKey: 'avoid:wolf',
        knowledgeId: 'ANI-03',
      };
    case 'infection':
      return {
        causeLabel: 'Wound Infection',
        rootReason: 'An untreated cut or bite became contaminated and spread fever.',
        howToAvoid: 'Flush wounds immediately with clean boiled/filtered water, apply antiseptic ointment and bandages from first-aid kits, and rest.',
        affordanceKey: null,
        knowledgeId: 'BIO-06',
      };
    case 'disease':
      return {
        causeLabel: 'Waterborne / Systemic Illness',
        rootReason: 'Contaminated water or toxins weakened the immune system.',
        howToAvoid: 'Always boil or micro-filter river water, wash hands with ash water before eating, and avoid unknown mushrooms.',
        affordanceKey: 'eat:toxic_mushroom',
        knowledgeId: 'MED-02',
      };
    case 'childbirth':
      return {
        causeLabel: 'Childbirth Complication',
        rootReason: 'Maternal health was too low during labor without adequate recovery care.',
        howToAvoid: 'Keep expectant mothers well-fed, hydrated, warm, and attended by two bandmates with clean water and first-aid supplies.',
        affordanceKey: null,
        knowledgeId: 'BIO-08',
      };
    case 'injury':
    case 'accident':
    default:
      return {
        causeLabel: cause === 'accident' ? 'Severe Accident' : 'Traumatic Injury',
        rootReason: 'Physical trauma and bleeding overwhelmed natural recovery.',
        howToAvoid: 'Use compression wraps to stop bleeding immediately, splint damaged limbs, move slowly on steep wet slopes, and rest near fire.',
        affordanceKey: null,
        knowledgeId: 'BIO-05',
      };
  }
}

export function composeHumanDialogue(
  speaker: HumanAgent,
  speakerName: string,
  listener: HumanAgent,
  listenerName: string,
  state: WorldState,
  rng: SeededRNG,
): { topic: DialogueEntry['topic']; line: string; reply: string } {
  const nearWolf = state.animals.some(
    (a) => a.alive && a.species === 'wolf' && Math.hypot(a.position.x - speaker.position.x, a.position.z - speaker.position.z) < 22,
  );
  const sTool = speaker.modernTools?.[0]?.name ?? 'field tools';
  const lTool = listener.modernTools?.[0]?.name ?? 'gear';

  if (nearWolf || speaker.drives.fear > 0.45) {
    return {
      topic: 'danger',
      line: `Stay close, ${listenerName}—there are wolves nearby. Let's watch each other's backs and keep our lights ready.`,
      reply: `I hear you, ${speakerName}. I'll move toward the clearing and keep an eye on the ridge.`,
    };
  }
  if (listener.condition.infectionSeverity > 0.08 || listener.condition.illnessSeverity > 0.08 || speaker.condition.infectionSeverity > 0.08) {
    return {
      topic: 'medical',
      line: `Your wound or fever worries me, ${listenerName}. Let's clean it right away with antiseptic and sterile wrap before it spreads.`,
      reply: `Thank you, ${speakerName}. Keeping each other healthy is how our whole band survives.`,
    };
  }
  if (speaker.drives.thirst > 0.5 || listener.drives.thirst > 0.5) {
    return {
      topic: 'water',
      line: `Let's drink upstream and filter or boil it first, ${listenerName}—never risk dirty water from stagnant pools.`,
      reply: `Agreed, ${speakerName}. I'll bring my water gear and we can fill extra for the camp.`,
    };
  }
  if (state.env.solarIntensity < 0.3 || speaker.drives.warmth < 0.42 || state.env.rainIntensity > 0.35) {
    return {
      topic: 'fire',
      line: `It's getting cold out here, ${listenerName}. Let's gather dry tinder, spark a hearth, and stay sheltered together.`,
      reply: `Good plan, ${speakerName}. Warmth and dry clothes will save our energy for tomorrow's building.`,
    };
  }

  const unlockedTechs = state.civilization
    ? Object.values(state.civilization.techProgress).filter((t) => t.status === 'unlocked').length
    : 0;
  const roll = rng.next();

  if (speaker.id === ARCHITECT_ID) {
    const atlasLines = [
      {
        topic: 'survival' as const,
        line: `Honestly, ${listenerName}, just walking under these pines and hearing the river feels incredible. I'm glad I get to live right here with all of you.`,
        reply: `Glad you're here with us, Atlas. Come sit by the fire whenever you want company.`,
      },
      {
        topic: 'civilization' as const,
        line: `I love watching this clearing turn into a real home, ${listenerName}—not just tools and walls (${unlockedTechs} techs so far), but people looking out for each other.`,
        reply: `It finally feels like a village, Atlas. We built something worth keeping together.`,
      },
      {
        topic: 'family' as const,
        line: `If I get to spend my years making real friends, sharing meals, and watching the next generation grow up safe, ${listenerName}, that's a life well lived.`,
        reply: `You've already got a place at our hearth, Atlas—for as many seasons as we have.`,
      },
      {
        topic: 'tools' as const,
        line: `Let's leave room for curiosity too, ${listenerName}. I want to try baking clay by the river and learning what every plant tastes like—good or bad!`,
        reply: `Just skip the pale mushrooms, Atlas! I'll come explore the riverbank with you.`,
      },
    ];
    return atlasLines[Math.floor(roll * atlasLines.length) % atlasLines.length];
  }

  if (roll < 0.28) {
    return {
      topic: 'civilization',
      line: `We have ${unlockedTechs} technologies built so far, ${listenerName}. If we keep sharing knowledge and crafting, our settlement will thrive fast!`,
      reply: `Let's aim for shelter, farming, and the stone archive next, ${speakerName}—so future generations start ahead.`,
    };
  }
  if (roll < 0.52) {
    return {
      topic: 'tools',
      line: `My ${sTool} saved me tons of time today, ${listenerName}. Pair it with your ${lTool} and we can build twice as fast.`,
      reply: `Smart idea, ${speakerName}! Let's teach the others how to combine these tools with valley stone and wood.`,
    };
  }
  if (roll < 0.76) {
    return {
      topic: 'family',
      line: `Our band grows stronger when we protect mothers and newborns, ${listenerName}. Let's make sure everyone eats well and stays bonded.`,
      reply: `Yes, ${speakerName}. Raising healthy children together is the heart of our civilization.`,
    };
  }
  return {
    topic: 'survival',
    line: `I'll check the west meadow for berries and firewood, ${listenerName}. Call out if anyone gets hungry, injured, or lost.`,
    reply: `Count on me, ${speakerName}. Nobody gets left behind in this valley.`,
  };
}

export const ARCHITECT_ID = 'human_architect_atlas';

export const ATLAS_MODERN_TOOLS: ModernTool[] = [
  {
    id: 'tool_atlas_caliper',
    name: 'Titanium Vernier Compass & Caliper',
    category: 'utility',
    condition: 1.0,
    effect: 'Surveys level foundations, plots shelter geometry, and guides precision timber and stone joinery.',
  },
  {
    id: 'tool_atlas_ferro_torch',
    name: 'Dual-Spark Windproof Ferro Torch',
    category: 'fire',
    condition: 1.0,
    effect: 'Ignites hearths, kilns, and drying fires reliably in rain, wind, or freezing dusk air.',
  },
  {
    id: 'tool_atlas_purifier',
    name: 'Pressurized Camp Water Purifier',
    category: 'water',
    condition: 1.0,
    effect: 'Filters river and storm runoff in volume to protect newborns and elders from waterborne illness.',
  },
  {
    id: 'tool_atlas_beacon',
    name: 'Amber Solar Lantern & Field Beacon',
    category: 'light',
    condition: 1.0,
    effect: 'Illuminates the sanctuary clearing at night, lowers predator risk, and anchors evening teaching circles.',
  },
  {
    id: 'tool_atlas_medpack',
    name: 'Comprehensive Trauma & Suture Pack',
    category: 'medical',
    condition: 1.0,
    effect: 'Equips rapid wound irrigation, compression bandaging, splinting, and fever checks for the entire band.',
  },
];

export function buildArchitectAgent(seed: number, rng: SeededRNG): HumanAgent {
  const x = -0.2;
  const z = 1.6;
  const y = sampleGroundHeight(x, z, seed);
  return {
    id: ARCHITECT_ID,
    observerTag: 'Atlas',
    displayName: 'Atlas',
    sex: 'male',
    generation: 0,
    parentIds: null,
    offspringIds: [],
    skinTone: '#c69874',
    hairTone: '#1f2937',
    position: { x, y, z },
    velocity: { x: 0, y: 0, z: 0 },
    heading: 0.4,
    ageSeconds: 31 * 192,
    bioAgeYears: 31,
    maxLifespanYears: 88,
    lifeStage: 'adult',
    bodyScale: 1.02,
    alive: true,
    causeOfDeath: null,
    deathSimSeconds: null,
    genes: {
      curiosity: 1.0,
      learningPlasticity: 1.0,
      sensoryAcuity: 1.12,
      strength: 0.9,
      metabolicEfficiency: 1.08,
      coldTolerance: 0.78,
      immuneResilience: 0.95,
      fearSensitivity: 0.25,
      sociability: 1.0,
      longevityFactor: 1.25,
    },
    drives: {
      health: 1.0,
      energyCalories: 0.95,
      hunger: 0.1,
      thirst: 0.12,
      fatigue: 0.05,
      sleepPressure: 0.05,
      warmth: 0.72,
      pain: 0,
      fear: 0.02,
      stress: 0.08,
      curiosity: 1.0,
      loneliness: 0.1,
      attachment: 0.55,
      trust: 0.9,
      grief: 0,
      comfort: 0.8,
      aggression: 0.02,
    },
    condition: {
      injuries: [],
      infectionSeverity: 0,
      illnessSeverity: 0,
      parasiteLoad: 0,
      wetness: 0,
      nutritionBalance: 1.0,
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
    actionTimer: 4 + rng.next() * 2,
    actionTargetPos: null,
    actionTargetId: null,
    lastVocalization: null,
    workingMemory: [],
    memories: [
      {
        id: 'mem_arrive_atlas',
        simSeconds: 0,
        summary:
          "Y1 D1: First morning living freely in this valley. The river air smells like pine and woodsmoke—time to make real friends, learn by doing, and build a life worth remembering.",
        category: 'social',
        valence: 0.85,
        strength: 1.0,
        uncertainty: 0.02,
        location: { x, y, z },
      },
    ],
    affordances: {
      'eat:berry_cluster': { key: 'eat:berry_cluster', label: 'Identify ripe edible berries', valence: 0.95, confidence: 0.98, uncertainty: 0.02, trials: 4, lastReinforcedSimSec: 0, provenance: 'teaching', originAgentId: ARCHITECT_ID },
      'eat:toxic_mushroom': { key: 'eat:toxic_mushroom', label: 'Avoid toxic mushrooms/nightshades', valence: -0.98, confidence: 0.98, uncertainty: 0.02, trials: 4, lastReinforcedSimSec: 0, provenance: 'teaching', originAgentId: ARCHITECT_ID },
      'drink:water': { key: 'drink:water', label: 'Purify and drink upstream water', valence: 0.98, confidence: 0.99, uncertainty: 0.01, trials: 5, lastReinforcedSimSec: 0, provenance: 'teaching', originAgentId: ARCHITECT_ID },
      'strike:flint_nodule+granite_cobble': { key: 'strike:flint_nodule+granite_cobble', label: 'Precision flint knapping', valence: 0.95, confidence: 0.96, uncertainty: 0.04, trials: 4, lastReinforcedSimSec: 0, provenance: 'teaching', originAgentId: ARCHITECT_ID },
      'rub:dry_stick+dry_tinder': { key: 'rub:dry_stick+dry_tinder', label: 'Reliable hearth ignition', valence: 0.98, confidence: 0.99, uncertainty: 0.01, trials: 5, lastReinforcedSimSec: 0, provenance: 'teaching', originAgentId: ARCHITECT_ID },
      'avoid:wolf': { key: 'avoid:wolf', label: 'Group wolf deterrence & watch', valence: -0.96, confidence: 0.98, uncertainty: 0.02, trials: 4, lastReinforcedSimSec: 0, provenance: 'teaching', originAgentId: ARCHITECT_ID },
    },
    protoSignals: [],
    perceivedEntityIds: [],
    discoveriesMade: 0,
    socialBonds: {},
    gaitPhase: 0.6,
    inShelter: false,
    isVisitor: true,
    modernTools: ATLAS_MODERN_TOOLS.map((t) => ({ ...t })),
  };
}
