import { AbilityKey, CareerState, EquipmentItem } from '../types/game';
import { ABILITY_META, AbilityMeta, EQUIPMENT_CATALOG, FRAME_PAINTS } from '../data/equipmentAndSkills';
import { signatureCost, skillCap, typeDef } from './riderType';
import { referenceTimes } from './courseInsight';

/** Training that earns a free level. The higher the level, the longer it takes. */
const XP_FOR_LEVEL = [100, 120, 160, 220, 280, 340, 400];
export const xpForNextLevel = (level: number) => XP_FOR_LEVEL[Math.min(XP_FOR_LEVEL.length, Math.max(1, level)) - 1];

type Rider = Pick<CareerState, 'calibration' | 'equipped' | 'abilities'>;

export interface PartGain {
  flat: number;
  climb: number;
}

/** Seconds won (negative) or lost on the two reference rides with each part fitted instead of the current one. */
export function partGains(career: Rider): Record<string, PartGain> {
  const now = referenceTimes(career.calibration, career.equipped, career.abilities);
  const out: Record<string, PartGain> = {};
  for (const item of EQUIPMENT_CATALOG) {
    const t = referenceTimes(career.calibration, { ...career.equipped, [item.slot]: item.id }, career.abilities);
    out[item.id] = { flat: t.flatSec - now.flatSec, climb: t.climbSec - now.climbSec };
  }
  return out;
}

const saved = (g: PartGain) => -(g.flat + g.climb);

/** Most seconds for the money among the parts within reach. */
export function bestPart(career: CareerState, gains = partGains(career)): EquipmentItem | undefined {
  return EQUIPMENT_CATALOG.filter((i) => !career.ownedEquipment.includes(i.id) && career.cash >= i.price && saved(gains[i.id]) > 1).sort(
    (a, b) => saved(gains[b.id]) / b.price - saved(gains[a.id]) / a.price
  )[0];
}

/** What the money goes to next: the best buy now, or else the cheapest part that would make the bike faster. */
export function nextPart(career: CareerState): EquipmentItem | undefined {
  const gains = partGains(career);
  return (
    bestPart(career, gains) ??
    EQUIPMENT_CATALOG.filter((i) => !career.ownedEquipment.includes(i.id) && saved(gains[i.id]) > 1).sort((a, b) => a.price - b.price)[0]
  );
}

/** The cheapest skill level still to buy. */
export function nextSkill(career: Pick<CareerState, 'abilities' | 'specialty'>): { meta: AbilityMeta; level: number; cost: number } | undefined {
  return ABILITY_META.filter((m) => career.abilities[m.key] < skillCap(career, m.key))
    .map((meta) => ({ meta, level: career.abilities[meta.key] + 1, cost: meta.costs[career.abilities[meta.key] - 1] }))
    .sort((a, b) => a.cost - b.cost)[0];
}

/** What the points go to next: the cheapest skill level or signature level still to buy. */
export function nextPointsBuy(career: Pick<CareerState, 'abilities' | 'specialty'>): { name: string; level: number; cost: number } | undefined {
  const skill = nextSkill(career);
  const cost = signatureCost(career);
  if (cost !== null && (!skill || cost < skill.cost)) return { name: `${typeDef(career.specialty!.type).name} signature`, level: career.specialty!.signature + 1, cost };
  return skill && { name: skill.meta.shortName, level: skill.level, cost: skill.cost };
}

export function canRaiseSkill(career: Pick<CareerState, 'abilities' | 'skillPoints' | 'specialty'>, key: AbilityKey): boolean {
  const lvl = career.abilities[key];
  return lvl < skillCap(career, key) && career.skillPoints >= ABILITY_META.find((m) => m.key === key)!.costs[lvl - 1];
}

/** Colour of the player's frame: the paint he chose, or the one the frame comes in. */
export function frameColor(career: Pick<CareerState, 'framePaint'>, standardHex: string): string {
  return FRAME_PAINTS.find((p) => p.id === career.framePaint)?.hex ?? standardHex;
}

export function buyPaint(career: CareerState, id: string | null): CareerState {
  if (id === null) return { ...career, framePaint: null };
  const paint = FRAME_PAINTS.find((p) => p.id === id);
  if (!paint) return career;
  if (career.ownedPaints.includes(id)) return { ...career, framePaint: id };
  if (career.cash < paint.price) return career;
  return { ...career, cash: career.cash - paint.price, ownedPaints: [...career.ownedPaints, id], framePaint: id };
}
