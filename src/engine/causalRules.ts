// Causal World Rules Engine — 28 structured causal rules distinct from knowledge entries & agent beliefs.
// All discoveries, actions, and technologies are gated against actual physical world conditions.

import { EnvironmentState, HearthFire } from './types';

export interface CausalWorldRule {
  id: string;
  domain: 'physics' | 'thermodynamics' | 'chemistry' | 'biology' | 'ecology' | 'sanitation' | 'agriculture' | 'materials';
  name: string;
  premise: string;
  effect: string;
  conditions: string[];
  failureMode: string;
  thresholdNote: string;
}

export const CAUSAL_WORLD_RULES: CausalWorldRule[] = [
  { id: 'CR-01', domain: 'thermodynamics', name: 'Wet Fuel Ignition Barrier', premise: 'Moisture absorbs latent heat of vaporization before wood reaches ~300 C ignition.', effect: 'Friction or spark fire-starting fails when wetness exceeds threshold.', conditions: ['rainIntensity < 0.35 OR inside shelter', 'tinder wetness < 0.35'], failureMode: 'Heat dissipates as steam; no glowing ember forms.', thresholdNote: 'Wetness > 0.35 blocks ignition.' },
  { id: 'CR-02', domain: 'thermodynamics', name: 'Oxygen-Starved Extinction', premise: 'Combustion ceases without continuous oxygen intake across fuel base.', effect: 'Rainwater flooding or soil smothering extinguishes hearths.', conditions: ['Unobstructed draft', 'Not submerged'], failureMode: 'Flame collapses to cold charred wood.', thresholdNote: 'Oxygen factor < 0.2 snuffs fire.' },
  { id: 'CR-03', domain: 'thermodynamics', name: 'Thermal Banking Persistence', premise: 'Ash insulation slows oxidation, keeping dense hardwood coals alive overnight.', effect: 'Hearths with charcoal/oak logs retain embers longer.', conditions: ['Hardwood fuel present', 'Ash layer undisturbed'], failureMode: 'Wind scatters ash and accelerates burnout.', thresholdNote: 'Extends burn duration ~2.4x.' },
  { id: 'CR-04', domain: 'physics', name: 'Conchoidal Stone Cleavage', premise: 'Acute angled percussion on cryptocrystalline flint sheds sharp flakes.', effect: 'Produces cutting tool only from high-fracture flint/obsidian.', conditions: ['flint core present', 'hard hammer stone', 'strike impulse > 1.0'], failureMode: 'Soft sandstone crumbles into grit instead of blades.', thresholdNote: 'Fracture brittleness > 0.72 required.' },
  { id: 'CR-05', domain: 'physics', name: 'Lever Force Multiplication', premise: 'Mechanical advantage scales with ratio of effort arm to load arm.', effect: 'Heavy logs/boulders can be positioned with fewer adults.', conditions: ['Rigid seasoned lever pole', 'Stable stone fulcrum'], failureMode: 'Rotten or thin stick snaps under bending load.', thresholdNote: 'Effective strength boost ~2.2x.' },
  { id: 'CR-06', domain: 'physics', name: 'Wheel Rolling Resistance Reduction', premise: 'Low rolling friction + greased wood axle multiplies hauling efficiency.', effect: 'Increases material transport capacity on flat packed paths.', conditions: ['Hard dry soil', 'Symmetrical wheel discs', 'Rendered fat grease'], failureMode: 'Deep mud immobilizes solid wheels.', thresholdNote: 'Mud factor > 0.55 stalls cart.' },
  { id: 'CR-07', domain: 'biology', name: 'Evaporative Hypothermia Acceleration', premise: 'Liquid water strips body heat ~25x faster than still dry air.', effect: 'Rain-soaked humans lose core warmth far faster in wind.', conditions: ['Exposed to rain or river', 'Ambient temp < 14 C'], failureMode: 'Unchecked drop below 35 C causes hypothermia death.', thresholdNote: 'Wetness > 0.4 doubles heat loss.' },
  { id: 'CR-08', domain: 'biology', name: 'Shelter Thermal Envelope', premise: 'Windbreak walls and pitched roofs trap body heat and shed precipitation.', effect: 'Reduces windchill and keeps occupants dry during storms.', conditions: ['Valid cave overhang or constructed shelter', 'Roof pitch intact'], failureMode: 'Open clearing exposes occupants to full wind.', thresholdNote: 'Cave/hut yields 0.55..0.92 shelter factor.' },
  { id: 'CR-09', domain: 'sanitation', name: 'Boiling Water Sterilization', premise: 'Rolling boil denatures vegetative bacteria, protozoa, and viral proteins.', effect: 'Prevents waterborne illness from contaminated river pools.', conditions: ['Active hearth fire', 'Heat-safe vessel or heated dry granite'], failureMode: 'Warming water below boil leaves pathogens viable.', thresholdNote: 'Waterborne risk reduced ~92%.' },
  { id: 'CR-10', domain: 'sanitation', name: 'Carcass Downstream Contamination', premise: 'Decomposing tissue leaches pathogens downhill into surface water.', effect: 'Raises local water contamination grid cell near rotting carcasses.', conditions: ['Carcass within 8m of river/pond', 'Stage >= bloated'], failureMode: 'Drinking contaminated water triggers illness.', thresholdNote: 'Contamination > 0.35 raises sickness chance.' },
  { id: 'CR-11', domain: 'sanitation', name: 'Wound Sepsis Progression', premise: 'Untreated cuts exposed to dirt or animal bites risk bacterial proliferation.', effect: 'Infected injuries raise fever, pain, and mortality risk.', conditions: ['Open laceration or bite wound', 'Unwashed skin'], failureMode: 'Fever progresses without clean water irrigation.', thresholdNote: 'Clean boiled wash cuts sepsis odds ~60%.' },
  { id: 'CR-12', domain: 'biology', name: 'Thermal Cooking Nutrient Gain', premise: 'Heat breaks tough connective proteins and starch granules.', effect: 'Cooked meat and roots yield higher caloric value and lower parasite load.', conditions: ['Active hearth fire', 'Raw meat or tuber'], failureMode: 'Consuming raw spoiled meat triggers food illness.', thresholdNote: 'Net energy gain ~1.45x vs raw.' },
  { id: 'CR-13', domain: 'chemistry', name: 'Dehydration & Salt Preservation', premise: 'Low water activity arrests microbial reproduction.', effect: 'Dried or smoked meat keeps safely across winter seasons.', conditions: ['Drying rack', 'Low ambient humidity OR hardwood smoke'], failureMode: 'Damp humid air causes mold spoilage.', thresholdNote: 'Extends ration shelf life ~6x.' },
  { id: 'CR-14', domain: 'chemistry', name: 'Clay Ceramic Vitrification', premise: 'Firing tempered clay above 800 C fuses silicate structure irreversibly.', effect: 'Yields waterproof boiling pots immune to rain softening.', conditions: ['Tempered dried clay', 'Drafted kiln fire', 'Hardwood/charcoal fuel'], failureMode: 'Damp greenware shatters explosively from trapped steam.', thresholdNote: 'Requires enclosed kiln heat >= 800 C.' },
  { id: 'CR-15', domain: 'chemistry', name: 'Wood-Ash Saponification', premise: 'Leached potassium carbonate reacts with animal fat to yield soap.', effect: 'Provides soap that boosts household sanitation and wound hygiene.', conditions: ['Hardwood ash', 'Animal fat', 'Clay pot', 'Fire'], failureMode: 'Unbalanced excess lye burns skin.', thresholdNote: 'Requires chemistry + pottery mastery.' },
  { id: 'CR-16', domain: 'chemistry', name: 'Charcoal High-Heat Reduction', premise: 'Pyrolyzed wood burns hotter with less ash/smoke than raw logs.', effect: 'Unlocks kiln/furnace temperatures needed for metal smelting.', conditions: ['Sealed turf mound', 'Hardwood logs', 'Low oxygen'], failureMode: 'Open air burns timber completely to ash.', thresholdNote: 'Furnace peak temp > 1100 C with bellows.' },
  { id: 'CR-17', domain: 'materials', name: 'Bronze Alloy Work Hardening', premise: '10% tin alloyed into molten copper forms a markedly harder edge.', effect: 'Outperforms pure copper and chipped stone for axes and plows.', conditions: ['Charcoal kiln', 'Forced-air bellows', 'Copper & tin ore', 'Clay crucible'], failureMode: 'Wet molds erupt violently with steam.', thresholdNote: 'Constrained by real valley ore availability.' },
  { id: 'CR-18', domain: 'agriculture', name: 'Soil Moisture Germination Gate', premise: 'Dormant seeds sprout only when moistened within viable temperature.', effect: 'Irrigated garden beds produce reliable seasonal grain harvests.', conditions: ['Soil moisture > 0.28', 'Ambient temp > 6 C', 'Sunlight exposure'], failureMode: 'Freezing frost or drought kills young shoots.', thresholdNote: 'Winter frost halts crop growth.' },
  { id: 'CR-19', domain: 'agriculture', name: 'Compost & Legume Nutrient Cycle', premise: 'Organic humus and nitrogen-fixing plants replenish depleted soil.', effect: 'Sustains high crop yields across consecutive years.', conditions: ['Organic scraps or ash', 'Rotational planting'], failureMode: 'Unfertilized monoculture steadily degrades fertility.', thresholdNote: 'Maintains soilNutrients >= 0.55.' },
  { id: 'CR-20', domain: 'ecology', name: 'Canopy Rain Interception', premise: 'Dense foliage intercepts falling droplets, slowing runoff and mud.', effect: 'Forest trails stay firmer and dryer during light showers.', conditions: ['Tree canopy cover > 0.35'], failureMode: 'Cleared slopes quickly form slippery mud.', thresholdNote: 'Reduces direct ground rain by ~40%.' },
  { id: 'CR-21', domain: 'ecology', name: 'Downwind Scent Propagation', premise: 'Air currents transport volatile odor molecules downwind.', effect: 'Wolves and deer detect humans farther downwind than upwind.', conditions: ['Wind speed > 0.4 m/s'], failureMode: 'Standing upwind alerts predators/prey prematurely.', thresholdNote: 'Scales sharply with wind alignment.' },
  { id: 'CR-22', domain: 'ecology', name: 'Trophic Carrying Capacity', premise: 'Predator populations lag behind herbivore biomass availability.', effect: 'Rabbit/deer crashes increase wolf predation pressure on humans.', conditions: ['Herbivore count drops sharply'], failureMode: 'Overhunting starves local ecosystem balance.', thresholdNote: 'Wolf raid urge spikes when prey < 6.' },
  { id: 'CR-23', domain: 'biology', name: 'Species Identification Prerequisite', premise: 'Morphological features distinguish edible from alkaloid-toxic flora.', effect: 'Reduces accidental poisoning during foraging.', conditions: ['BOT-01 known or direct prior trial'], failureMode: 'Relying on berry color alone risks nightshade poisoning.', thresholdNote: 'Required for safe species-specific rules.' },
  { id: 'CR-24', domain: 'biology', name: 'Circadian Fatigue & Error Rate', premise: 'High fatigue and sleep deprivation impair motor coordination.', effect: 'Increases crafting failure odds and slows travel speed.', conditions: ['Fatigue > 0.72 or SleepPressure > 0.8'], failureMode: 'Knapping or fire-making wastes energy without success.', thresholdNote: 'Error rate doubles above fatigue 0.75.' },
  { id: 'CR-25', domain: 'biology', name: 'Caregiving Infant Dependency', premise: 'Newborns and infants lack thermoregulation and foraging ability.', effect: 'Survival strictly requires adult feeding and warmth proximity.', conditions: ['Caregiver alive within 6m'], failureMode: 'Abandoned infants succumb to cold/dehydration rapidly.', thresholdNote: 'Zero inherited cultural knowledge at birth.' },
  { id: 'CR-26', domain: 'materials', name: 'Carved Archive Persistence', premise: 'Incised granite/baked clay endures far beyond a human lifespan.', effect: 'Prevents valley knowledge extinction when original knower dies.', conditions: ['Archive stone structure built', 'Shared pictogram knowledge'], failureMode: 'Unrecorded oral skills vanish if sole knower dies.', thresholdNote: 'Permanent survival of recorded facts.' },
  { id: 'CR-27', domain: 'physics', name: 'Waterwheel River Torque', premise: 'Fast flowing stream converts kinetic head into continuous shaft power.', effect: 'Multiplies milling and crafting productivity along riverbank.', conditions: ['riverFlowMs > 0.7', 'Not frozen', 'Seasoned timber + axle'], failureMode: 'Winter freeze or drought halts mechanical wheel.', thresholdNote: 'Frozen water locks paddles.' },
  { id: 'CR-28', domain: 'sanitation', name: 'Social Learning Line-of-Sight Gate', premise: 'Imitation and demonstration require unobstructed sight and proximity.', effect: 'No global telepathic knowledge sync; humans learn via real contact.', conditions: ['LOS unobstructed', 'Distance <= observation radius', 'Language/gesture bridge'], failureMode: 'Separated humans diverge in skills and beliefs.', thresholdNote: 'Requires shared attention + practice.' },
];

export interface PhysicalCheckContext {
  env: EnvironmentState;
  fires: HearthFire[];
  localWetness: number;
  hasShelter: boolean;
  mudFactor: number;
  soilMoisture: number;
  soilNutrients: number;
  waterContamination: number;
  hasArchiveStone: boolean;
}

export function canIgniteFire(ctx: PhysicalCheckContext, tinderWetness: number): { ok: boolean; reason: string } {
  if (ctx.env.rainIntensity > 0.45 && !ctx.hasShelter) {
    return { ok: false, reason: 'Heavy rain blocks ignition outside shelter (CR-01).' };
  }
  if (tinderWetness > 0.4) {
    return { ok: false, reason: 'Tinder moisture exceeds ignition threshold (CR-01).' };
  }
  return { ok: true, reason: 'Dry tinder and viable oxygen airflow permit ignition.' };
}

export function canBoilWater(ctx: PhysicalCheckContext, hasVessel: boolean, nearFire: boolean): { ok: boolean; reason: string } {
  if (!nearFire) return { ok: false, reason: 'No active hearth fire nearby for heat input (CR-09).' };
  if (!hasVessel) return { ok: false, reason: 'Requires clay pot or dry granite stones for stone-boiling (CR-09).' };
  return { ok: true, reason: 'Active heat and vessel permit rolling boil sterilization.' };
}

export function canGrowCrops(ctx: PhysicalCheckContext): { ok: boolean; reason: string } {
  if (ctx.env.ambientTempC < 5 || ctx.env.season === 'Winter') {
    return { ok: false, reason: 'Low temperature/frost halts germination (CR-18).' };
  }
  if (ctx.soilMoisture < 0.24) {
    return { ok: false, reason: 'Soil moisture below germination threshold; irrigate plot (CR-18).' };
  }
  if (ctx.soilNutrients < 0.22) {
    return { ok: false, reason: 'Soil nutrients depleted; compost or rotate legumes (CR-19).' };
  }
  return { ok: true, reason: 'Warm moist fertile soil supports active crop growth.' };
}

export function canFirePottery(ctx: PhysicalCheckContext, hasKiln: boolean, hasHardwood: boolean): { ok: boolean; reason: string } {
  if (!hasKiln) return { ok: false, reason: 'Requires enclosed kiln pit for 800 C draft (CR-14).' };
  if (!hasHardwood) return { ok: false, reason: 'Requires dry hardwood or charcoal fuel (CR-14).' };
  if (ctx.env.rainIntensity > 0.55) return { ok: false, reason: 'Storm prevents sustaining high kiln temperature.' };
  return { ok: true, reason: 'Kiln and dry fuel can vitrify tempered clay vessels.' };
}

export function canSmeltMetal(
  ctx: PhysicalCheckContext,
  hasCharcoal: boolean,
  hasKiln: boolean,
  hasOre: boolean,
): { ok: boolean; reason: string } {
  if (!hasOre) return { ok: false, reason: 'Physical metal ore not yet prospected/gathered in valley.' };
  if (!hasCharcoal) return { ok: false, reason: 'Raw wood cannot reach reduction temp; requires charcoal (CR-16).' };
  if (!hasKiln) return { ok: false, reason: 'Requires drafted furnace kiln with clay tuyere.' };
  if (ctx.env.rainIntensity > 0.45) return { ok: false, reason: 'Storm cools furnace draft.' };
  return { ok: true, reason: 'Charcoal + ore + high-draft furnace enable reduction.' };
}

export function canRunWaterwheel(ctx: PhysicalCheckContext): { ok: boolean; reason: string } {
  if (ctx.env.waterFrozen) return { ok: false, reason: 'Frozen river locks waterwheel paddles (CR-27).' };
  if (ctx.env.riverFlowMs < 0.55) return { ok: false, reason: 'Stream flow velocity too low for reliable torque.' };
  return { ok: true, reason: 'Flowing stream provides steady kinetic energy.' };
}
