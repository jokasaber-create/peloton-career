import { AbilityKey, CareerState, RiderTypeId } from '../types/game';
import { ABILITY_META, MAX_ABILITY } from '../data/equipmentAndSkills';

/** Every rider can take every skill this far. Beyond it, only the two of his type. */
export const OPEN_CAP = 5;
/** All the skill levels one rider can reach: two skills to the top, the others to the open cap. */
export const LEVELS_IN_REACH = 2 * MAX_ABILITY + (ABILITY_META.length - 2) * OPEN_CAP;
export const SIGNATURE_BONUS = [0, 0.02, 0.03, 0.04] as const;
/** Price of each signature level; the first comes with the choice. */
export const SIGNATURE_COST = [0, 0, 150, 300] as const;
export const MAX_SIGNATURE = 3;

export interface RiderTypeDef {
  id: RiderTypeId;
  name: string;
  skills: [AbilityKey, AbilityKey];
  /** Where the signature counts, to follow "your power counts 2% more". */
  where: string;
  text: string;
}

export const RIDER_TYPES: RiderTypeDef[] = [
  { id: 'sprinter', name: 'Sprinter', skills: ['sprintExplosiveness', 'pelotonDrafting'], where: 'in the last 500 m, above 120% of your FTP', text: 'Stay hidden all day, then be the fastest to the line.' },
  { id: 'climber', name: 'Climber', skills: ['climbingEfficiency', 'enduranceTank'], where: 'in the last third of a categorised climb', text: 'Make it hard near the top, where others crack.' },
  { id: 'puncheur', name: 'Puncheur', skills: ['climbingEfficiency', 'sprintExplosiveness'], where: 'on climbs shorter than 2 km', text: 'Short, steep and over before the climbers find their rhythm.' },
  { id: 'rouleur', name: 'Rouleur', skills: ['enduranceTank', 'aeroDescending'], where: 'in a break, alone in front or in a time trial', text: 'Ride away, and keep the speed up in the wind.' },
];

export const typeDef = (id: RiderTypeId) => RIDER_TYPES.find((t) => t.id === id)!;

type Typed = Pick<CareerState, 'specialty'>;

export function skillCap(career: Typed, key: AbilityKey): number {
  return career.specialty && typeDef(career.specialty.type).skills.includes(key) ? MAX_ABILITY : OPEN_CAP;
}

type Calendar = Pick<CareerState, 'seasonNumber' | 'seasonCompleted' | 'calendarIndex' | 'calendarResults'>;

/** The season a winter leads into, or null while races are being ridden. */
function winterBefore(c: Calendar): number | null {
  if (c.seasonCompleted) return c.seasonNumber + 1;
  const isUnderWay = c.calendarIndex > 0 || Object.keys(c.calendarResults).length > 0;
  return isUnderWay || c.seasonNumber < 2 ? null : c.seasonNumber;
}

/** The first choice is open from the winter before season 2, and stays open until it is made. */
export function canChooseType(career: Calendar & Typed): boolean {
  return !career.specialty && (career.seasonNumber >= 2 || career.seasonCompleted);
}

export function canChangeType(career: Calendar & Typed): boolean {
  const winter = winterBefore(career);
  return Boolean(career.specialty) && winter !== null && career.specialty!.changedFor !== winter;
}

/** Points that come back when the rider changes to `type`: levels above the open cap outside it, and paid signature levels. */
export function refundFor(career: Pick<CareerState, 'specialty' | 'abilities'>, type: RiderTypeId): number {
  if (!career.specialty) return 0;
  let points = 0;
  for (const m of ABILITY_META) {
    if (typeDef(type).skills.includes(m.key)) continue;
    for (let l = OPEN_CAP; l < career.abilities[m.key]; l++) points += m.costs[l - 1];
  }
  for (let l = 1; l <= career.specialty.signature; l++) points += SIGNATURE_COST[l];
  return points;
}

export function chooseType(career: CareerState, type: RiderTypeId): CareerState {
  // A first choice takes nothing away, so a rider from before there were types keeps what he has
  if (canChooseType(career)) return { ...career, specialty: { type, signature: 1, changedFor: null } };
  if (!canChangeType(career) || career.specialty!.type === type) return career;
  const abilities = { ...career.abilities };
  for (const m of ABILITY_META) if (!typeDef(type).skills.includes(m.key)) abilities[m.key] = Math.min(OPEN_CAP, abilities[m.key]);
  return {
    ...career,
    abilities,
    skillPoints: career.skillPoints + refundFor(career, type),
    specialty: { type, signature: 1, changedFor: winterBefore(career) },
  };
}

/** Price of the next signature level, or null when there is none to buy. */
export function signatureCost(career: Typed): number | null {
  const s = career.specialty;
  return s && s.signature < MAX_SIGNATURE ? SIGNATURE_COST[s.signature + 1] : null;
}

export function raiseSignature(career: CareerState): CareerState {
  const cost = signatureCost(career);
  if (cost === null || career.skillPoints < cost) return career;
  return { ...career, skillPoints: career.skillPoints - cost, specialty: { ...career.specialty!, signature: career.specialty!.signature + 1 } };
}

/** The skill a workout trains. Once its own is full, the work goes to the lower of the two skills of the type. */
export function trainedSkill(career: Pick<CareerState, 'specialty' | 'abilities'>, target: AbilityKey): AbilityKey {
  if (!career.specialty || career.abilities[target] < skillCap(career, target)) return target;
  const [a, b] = typeDef(career.specialty.type).skills;
  const low = career.abilities[b] < career.abilities[a] ? b : a;
  return career.abilities[low] < MAX_ABILITY ? low : target;
}

/** Reads the field from a save; anything unknown counts as no choice yet. */
export function readSpecialty(v: unknown): CareerState['specialty'] {
  const s = v as CareerState['specialty'] | undefined;
  if (!s || !RIDER_TYPES.some((t) => t.id === s.type)) return null;
  return {
    type: s.type,
    signature: Math.max(1, Math.min(MAX_SIGNATURE, Math.round(Number(s.signature)) || 1)),
    changedFor: typeof s.changedFor === 'number' ? s.changedFor : null,
  };
}
