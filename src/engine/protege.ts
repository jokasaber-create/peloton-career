import { CareerState, ProRider, Protege } from '../types/game';

export const MAX_PROTEGE = 5;

/** What each level asks for and gives. Level 1 comes with the pick. */
export const PROTEGE_STEPS: { level: number; price: number; races: number; text: string }[] = [
  { level: 2, price: 1000, races: 3, text: '15% more reserve for hard pulls and sprints' },
  { level: 3, price: 2500, races: 8, text: 'Joins your chase as an extra man' },
  { level: 4, price: 5000, races: 15, text: '30% more reserve instead of 15%' },
  { level: 5, price: 9000, races: 25, text: 'A strong rider in his own right. When you sit in, he races for a result' },
];
const TOP_RATING_BONUS = 8;

/** Invented riders. They exist only in this game. */
export const TALENTS: { id: string; name: string; nationality: string; age: number; text: string }[] = [
  { id: 'talent-emil', name: 'Emil Ravnholt', nationality: 'DEN', age: 19, text: 'Grew up riding into the wind on the west coast.' },
  { id: 'talent-joris', name: 'Joris Kestelaar', nationality: 'NED', age: 20, text: 'Comes from track racing and is calm in a crowded bunch.' },
  { id: 'talent-luca', name: 'Luca Brunavelli', nationality: 'ITA', age: 19, text: 'Learned to ride on the hills behind his village.' },
];

/** The one who comes from the player's own youth team. He has the name the player gave him. */
export const YOUTH_TALENT = 'talent-youth';

export const talentOf = (p: Pick<Protege, 'id' | 'name'>): (typeof TALENTS)[number] =>
  TALENTS.find((t) => t.id === p.id) ?? { id: YOUTH_TALENT, name: p.name ?? 'Young rider', nationality: 'DEN', age: 19, text: 'Comes from your own youth team.' };
export const firstName = (name: string) => name.split(' ')[0];

type Owner = Pick<CareerState, 'protege' | 'seasonNumber' | 'miniTour'>;

/** From season 2. Not in the middle of the Tour, where a new man would have missed a stage. */
export const canPickProtege = (c: Owner) => !c.protege && c.seasonNumber >= 2 && !c.miniTour?.active;

export function pickProtege(career: CareerState, id: string): CareerState {
  if (!canPickProtege(career) || !TALENTS.some((t) => t.id === id)) return career;
  return { ...career, protege: { id, level: 1, races: 0, best: null } };
}

export const nextProtegeStep = (c: Pick<CareerState, 'protege'>) => (c.protege ? PROTEGE_STEPS.find((s) => s.level === c.protege!.level + 1) : undefined);

export function raiseProtege(career: CareerState): CareerState {
  const step = nextProtegeStep(career);
  if (!step || career.cash < step.price || career.protege!.races < step.races) return career;
  return {
    ...career,
    cash: career.cash - step.price,
    protege: { ...career.protege!, level: step.level },
    savingFor: career.savingFor?.kind === 'teammate' ? null : career.savingFor,
  };
}

/** He takes the place and the ratings of the man he replaces, so the team is as strong as before. */
export function asRider(p: Protege, replaced: ProRider): ProRider {
  const t = talentOf(p);
  const ratings = { ...replaced.ratings };
  if (p.level >= MAX_PROTEGE) for (const k of Object.keys(ratings) as (keyof typeof ratings)[]) ratings[k] += TOP_RATING_BONUS;
  return { ...replaced, id: t.id, name: t.name, nationality: t.nationality, age: t.age, isStar: false, ratings };
}

export const protegeReserve = (p: Protege) => (p.level >= 4 ? 1.3 : p.level >= 2 ? 1.15 : 1);
export const joinsChase = (p: Protege | null) => p !== null && p.level >= 3;

/** One more race together. */
export function rideTogether(p: Protege, position: number): { protege: Protege; isBest: boolean } {
  const isBest = p.best !== null && position < p.best;
  return { protege: { ...p, races: p.races + 1, best: Math.min(position, p.best ?? position) }, isBest };
}

export function readProtege(v: unknown): Protege | null {
  const p = v as Protege | undefined;
  if (!p || !(TALENTS.some((t) => t.id === p.id) || (p.id === YOUTH_TALENT && typeof p.name === 'string'))) return null;
  return { id: p.id, ...(p.id === YOUTH_TALENT ? { name: p.name } : {}), level: Math.max(1, Math.min(MAX_PROTEGE, Math.round(Number(p.level)) || 1)), races: Math.max(0, Number(p.races) || 0), best: typeof p.best === 'number' ? p.best : null };
}
