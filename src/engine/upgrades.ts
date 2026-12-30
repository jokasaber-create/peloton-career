import { AbilityKey, CareerState, EquipmentItem, SavingTarget } from '../types/game';
import { ABILITY_META, AbilityMeta, EQUIPMENT_CATALOG, ALL_PAINTS, FRAME_PAINTS } from '../data/equipmentAndSkills';
import { signatureCost, skillCap, typeDef } from './riderType';
import { firstName, nextProtegeStep, talentOf } from './protege';
import { referenceTimes } from './courseInsight';
import { partPrice } from './teamPerks';
import { clubItem, HOUSES, clubItems, OWN_PAINT, readClub } from './club';
import { FAN_GEAR } from '../data/style';
import { countFans } from './fans';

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
  return EQUIPMENT_CATALOG.filter((i) => !career.ownedEquipment.includes(i.id) && career.cash >= partPrice(career, i) && saved(gains[i.id]) > 1).sort(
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

export interface SpendPlan {
  flatSec: number;
  climbSec: number;
  parts: number;
  skills: number;
}

/** What the unspent money and skill points would be worth on the two reference rides. Buys nothing. */
export function spendPlan(career: CareerState): SpendPlan {
  let c = career;
  let parts = 0;
  let skills = 0;
  for (let part = bestPart(c); part; part = bestPart(c)) {
    c = { ...c, cash: c.cash - partPrice(c, part), ownedEquipment: [...c.ownedEquipment, part.id], equipped: { ...c.equipped, [part.slot]: part.id } };
    parts++;
  }
  for (let next = nextSkill(c); next && next.cost <= c.skillPoints; next = nextSkill(c)) {
    c = { ...c, skillPoints: c.skillPoints - next.cost, abilities: { ...c.abilities, [next.meta.key]: next.level } };
    skills++;
  }
  if (parts + skills === 0) return { flatSec: 0, climbSec: 0, parts, skills };
  const now = referenceTimes(career.calibration, career.equipped, career.abilities);
  const then = referenceTimes(c.calibration, c.equipped, c.abilities);
  return { flatSec: now.flatSec - then.flatSec, climbSec: now.climbSec - then.climbSec, parts, skills };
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
export function frameColor(career: Pick<CareerState, 'framePaint' | 'club'>, standardHex: string): string {
  if (career.framePaint === OWN_PAINT) return career.club.bikeHex ?? standardHex;
  return ALL_PAINTS.find((p) => p.id === career.framePaint)?.hex ?? standardHex;
}

export function buyPaint(career: CareerState, id: string | null): CareerState {
  if (id === null) return { ...career, framePaint: null };
  if (career.ownedPaints.includes(id)) return { ...career, framePaint: id };
  const paint = FRAME_PAINTS.find((p) => p.id === id);
  if (!paint) return career;
  if (career.cash < paint.price) return career;
  return { ...career, cash: career.cash - paint.price, ownedPaints: [...career.ownedPaints, id], framePaint: id, savingFor: career.savingFor?.id === id ? null : career.savingFor };
}

export interface Dream {
  target: SavingTarget;
  name: string;
  price: number;
}

/** Signs and shirts are cheap, but the youth team comes before them. */
const FAN_GEAR_WAITS = 4000;
/** One house after another is no story, so each one owned puts the next further back. */
const NEXT_HOUSE_WAITS = 7000;

/** With the bike finished: things with his name on them, small steps and big ones in turn. Fan gear only once there are fans to use it. */
export function nextDream(career: CareerState): Dream | undefined {
  const isHouse = (id: string) => HOUSES.some((h) => h.id === id);
  const club = clubItems(career).map(({ id, name, price }) => ({ target: { kind: 'club' as const, id }, name, price, at: price + (isHouse(id) ? career.club.houses.length * NEXT_HOUSE_WAITS : 0) }));
  const fans = countFans(career);
  const gear = FAN_GEAR.filter((g) => !career.fanGear.includes(g.id) && fans >= g.fans).map((g) => ({ target: { kind: 'fan' as const, id: g.id }, name: g.name, price: g.price, at: g.price + FAN_GEAR_WAITS }));
  const [first] = [...club, ...gear].sort((a, b) => a.at - b.at);
  return first && { target: first.target, name: first.name, price: first.price };
}

/** What the money is being saved for: the player's own pick, or what makes the bike faster next. */
export function moneyTarget(career: CareerState): { name: string; price: number; isPicked: boolean; isDream?: boolean } | undefined {
  const s = career.savingFor;
  const step = nextProtegeStep(career);
  const picked =
    s?.kind === 'teammate'
      ? step && { name: `${firstName(talentOf(career.protege!).name)}, level ${step.level}`, price: step.price }
      : s && s.kind === 'paint' && FRAME_PAINTS.find((x) => x.id === s.id);
  if (picked) return { name: picked.name, price: picked.price, isPicked: true };
  const own = s?.kind === 'club' ? clubItem(career, s.id) : s?.kind === 'fan' ? FAN_GEAR.find((g) => g.id === s.id) : undefined;
  if (own) return { name: own.name, price: own.price, isPicked: true };
  const pickedPart = s?.kind === 'part' ? EQUIPMENT_CATALOG.find((x) => x.id === s.id) : undefined;
  const part = pickedPart ?? nextPart(career);
  if (part) return { name: part.name, price: partPrice(career, part), isPicked: Boolean(pickedPart) };
  // With nothing left that makes the bike faster, the money can go to something with his name on it
  const next = nextDream(career);
  return next && { name: next.name, price: next.price, isPicked: false, isDream: true };
}

export type SpendHint =
  | { kind: 'buy'; target: SavingTarget; name: string; price: number }
  | { kind: 'plan'; plan: SpendPlan }
  | null;

/** What to say about unspent money. A rider who is saving hears nothing until he can pay for what he picked. */
export function spendHint(career: CareerState): SpendHint {
  const goal = career.savingFor ? moneyTarget(career) : undefined;
  if (career.savingFor && goal?.isPicked) {
    const isWaiting = career.savingFor.kind === 'teammate' && nextProtegeStep(career)!.races > career.protege!.races;
    return career.cash >= goal.price && !isWaiting ? { kind: 'buy', target: career.savingFor, name: goal.name, price: goal.price } : null;
  }
  const plan = spendPlan(career);
  if (plan.flatSec + plan.climbSec >= 5) return { kind: 'plan', plan };
  const next = nextPart(career) ? undefined : nextDream(career);
  return next && career.cash >= next.price ? { kind: 'buy', ...next } : null;
}

/** Picks the one thing to save for. Picking it again lets go of it. */
export function saveFor(career: CareerState, target: SavingTarget): CareerState {
  return { ...career, savingFor: career.savingFor?.id === target.id ? null : target };
}

/** Reads the target from a save, unless it is gone or already bought. */
export function readSavingFor(saved: Partial<CareerState>): SavingTarget | null {
  const s = saved.savingFor;
  if (!s) return null;
  if (s.kind === 'club') return clubItem({ club: readClub(saved.club) }, s.id) ? { kind: 'club', id: s.id } : null;
  if (s.kind === 'fan') return FAN_GEAR.some((g) => g.id === s.id) && !saved.fanGear?.some((id) => id === s.id) ? { kind: 'fan', id: s.id } : null;
  if (s.kind === 'teammate') return saved.protege ? { kind: 'teammate', id: 'protege' } : null;
  const [list, owned] = s.kind === 'part' ? [EQUIPMENT_CATALOG, saved.ownedEquipment] : [FRAME_PAINTS, saved.ownedPaints];
  return list.some((x) => x.id === s.id) && !owned?.includes(s.id) ? { kind: s.kind === 'part' ? 'part' : 'paint', id: s.id } : null;
}

/** Owned parts that are on neither setup and slower than the current one on both rides. */
export function olderParts(career: CareerState, gains = partGains(career)): string[] {
  return EQUIPMENT_CATALOG.filter(
    (i) =>
      career.ownedEquipment.includes(i.id) &&
      career.aeroPreset[i.slot] !== i.id && career.climbingPreset[i.slot] !== i.id && career.equipped[i.slot] !== i.id &&
      gains[i.id].flat > 0 && gains[i.id].climb > 0
  ).map((i) => i.id);
}
