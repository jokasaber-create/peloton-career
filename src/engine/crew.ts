import { AbilityKey, CareerState, CrewMate, CrewState, HelperJob, MateReport, ProRider, RaceResultEntry, RaceResultRecord } from '../types/game';
import { ABILITY_META } from '../data/equipmentAndSkills';
import { getRidersByTeam, isOnFirstTeam } from '../data/teamsAndRiders';
import { formatSurname } from '../utils/format';
import { addNews } from './news';
import { NewsDraft } from './newsText';
import { asRider } from './protege';

/**
 * Teammates the player has taught a job. They use up less of themselves when they do it (see `peloton/mateJobs.ts`),
 * so they stay longer; nobody gets stronger legs, and the player none at all.
 */

export const NO_CREW: CrewState = { mates: [], follower: null, comesAlong: null };

/**
 * Own skills come first until there are this many levels in all, four for each of the five. From there the next level
 * of an own skill costs at least what the first level of a helper does, so it is a real choice.
 */
export const CREW_FROM_LEVELS = 20;
export const MAX_MATE_LEVEL = 4;
export const MATE_STEPS: { points: number; cash: number }[] = [
  { points: 60, cash: 2000 },
  { points: 110, cash: 4500 },
  { points: 170, cash: 9000 },
  { points: 240, cash: 18000 },
];
/** The young rider the player brings up learns fast. */
const YOUNG_SHARE = 0.5;
/** What comes back when a helper is lost to a move, or gives his job to another. Money does not. */
export const POINTS_BACK = 0.5;
/** The last level is a big step, so nothing of what is in him is lost when he goes. */
const backShare = (m: CrewMate, share: number) => (m.level >= MAX_MATE_LEVEL ? 1 : share);
/** Riders of a team that start next to the player, the last of them replaced by the young rider. */
const SQUAD = 5;

export const JOBS: { id: HelperJob; name: string; as: string; what: string }[] = [
  { id: 'leadout', name: 'Leadout man', as: 'leadout man', what: 'Pulls for you in the finale, and lasts longer before he swings off. In a chase he is spared while others can pull.' },
  { id: 'climbs', name: 'Climbing helper', as: 'climbing helper', what: 'Drops back when you lose the bunch uphill, and can pace you for longer.' },
  { id: 'flat', name: 'Engine on the flat', as: 'engine on the flat', what: 'First to pull when you call a chase, and brings you back to the bunch on flat roads.' },
  { id: 'captain', name: 'Road captain', as: 'road captain', what: 'Takes you to the front when you call Move up. He is quicker about it, comes from further away and does not give up as soon.' },
];
export const jobDef = (id: HelperJob) => JOBS.find((j) => j.id === id)!;

type Owner = Pick<CareerState, 'crew' | 'teamId' | 'protege'>;

export const ownLevels = (career: Pick<CareerState, 'abilities'>): number =>
  ABILITY_META.reduce((sum, m) => sum + career.abilities[m.key as AbilityKey], 0);

export const isCrewOpen = (career: Pick<CareerState, 'abilities' | 'crew'>): boolean => career.crew.mates.length > 0 || ownLevels(career) >= CREW_FROM_LEVELS;

/** The men who start next to the player, with the young rider in his place. */
export function squadOf(career: Pick<CareerState, 'teamId' | 'protege'>): ProRider[] {
  const squad = career.teamId ? getRidersByTeam(career.teamId).slice(0, SQUAD) : [];
  if (career.protege && squad.length > 0) squad[squad.length - 1] = asRider(career.protege, squad[squad.length - 1]);
  return squad;
}

/** Stars ride for themselves, and a man who is only here because the rival took his place may leave with him. */
export const canTeach = (career: Owner, r: ProRider): boolean => !r.isStar && (r.id === career.protege?.id || r.id === career.crew.follower || isOnFirstTeam(r));

export const mateFor = (career: Pick<CareerState, 'crew'>, job: HelperJob): CrewMate | undefined => career.crew.mates.find((m) => m.job === job);

const SUITED: Record<HelperJob, (r: ProRider) => number> = {
  leadout: (r) => r.ratings.sprint + r.ratings.accel,
  climbs: (r) => r.ratings.mountain + r.ratings.hills,
  flat: (r) => r.ratings.flat + r.ratings.stamina,
  captain: (r) => r.ratings.cobbles + r.ratings.stamina,
};

/** Who could take a job now, the one it suits best first. */
export function candidatesFor(career: Owner, job: HelperJob): ProRider[] {
  return squadOf(career)
    .filter((r) => canTeach(career, r) && !career.crew.mates.some((m) => m.riderId === r.id))
    .sort((a, b) => SUITED[job](b) - SUITED[job](a));
}

const isYoung = (career: Owner, riderId: string) => career.protege?.id === riderId;

export function mateStep(career: Owner, riderId: string, level: number): { points: number; cash: number } | null {
  const step = MATE_STEPS[level];
  return step ? { points: Math.round(step.points * (isYoung(career, riderId) ? YOUNG_SHARE : 1)), cash: step.cash } : null;
}

/** Gives a rider the job, or teaches the one who has it the next level. */
export function teachMate(career: CareerState, job: HelperJob, riderId: string): CareerState {
  const now = mateFor(career, job);
  if (!isCrewOpen(career) || (now && now.riderId !== riderId)) return career;
  const step = mateStep(career, riderId, now?.level ?? 0);
  const rider = squadOf(career).find((r) => r.id === riderId);
  if (!step || !rider || career.skillPoints < step.points || career.cash < step.cash) return career;
  if (!now && !candidatesFor(career, job).some((r) => r.id === riderId)) return career;
  const mate: CrewMate = now
    ? { ...now, level: now.level + 1, paid: now.paid + step.points }
    : { riderId, name: rider.name, job, level: 1, paid: step.points, races: 0, wins: 0 };
  const next: CareerState = {
    ...career,
    skillPoints: career.skillPoints - step.points,
    cash: career.cash - step.cash,
    crew: { ...career.crew, mates: now ? career.crew.mates.map((m) => (m === now ? mate : m)) : [...career.crew.mates, mate] },
  };
  return mate.level === MAX_MATE_LEVEL
    ? addNews(next, [{ kind: 'team', headline: `${mate.name} is now one of the best helpers there is`, body: `He is your ${jobDef(job).as}, and knows what you need before you ask.` }])
    : next;
}

/** The cheapest thing to teach next, for a rider with nothing left to buy for himself. */
export function nextTeaching(career: Owner & Pick<CareerState, 'abilities'>): { name: string; level: number; points: number; cash: number } | undefined {
  if (!isCrewOpen(career)) return undefined;
  return JOBS.flatMap((j) => {
    const mate = mateFor(career, j.id);
    const riderId = mate?.riderId ?? candidatesFor(career, j.id)[0]?.id;
    const step = riderId === undefined ? null : mateStep(career, riderId, mate?.level ?? 0);
    return step ? [{ name: j.name, level: (mate?.level ?? 0) + 1, ...step }] : [];
  }).sort((a, b) => a.points - b.points)[0];
}

export const pointsBack = (mates: CrewMate[], share = POINTS_BACK): number => Math.ceil(mates.reduce((sum, m) => sum + m.paid * backShare(m, share), 0));

/** Takes the job from a rider. `share` of the points in him comes back, or all of them at the top level. */
export function releaseMate(career: CareerState, riderId: string, share = POINTS_BACK): CareerState {
  const mate = career.crew.mates.find((m) => m.riderId === riderId);
  if (!mate) return career;
  return {
    ...career,
    skillPoints: career.skillPoints + pointsBack([mate], share),
    crew: { ...career.crew, mates: career.crew.mates.filter((m) => m !== mate), comesAlong: career.crew.comesAlong === riderId ? null : career.crew.comesAlong },
  };
}

/** The young rider takes the last place in the team. Whoever had it did nothing wrong, so all the points in him come back. */
export function makeRoomForYoung(career: CareerState): CareerState {
  const last = squadOf(career)[SQUAD - 1];
  return last ? releaseMate(career, last.id, 1) : career;
}

export interface CrewMove {
  /** Comes along: the young rider always does, and one more of the player's choice. */
  comes: CrewMate[];
  stays: CrewMate[];
  /** Those the player can choose between. */
  choices: CrewMate[];
  points: number;
}

/** What signing for a team means for the helpers. Null when it changes nothing. */
export function crewMove(career: Owner, teamId: string): CrewMove | null {
  const { mates, comesAlong } = career.crew;
  if (mates.length === 0 || teamId === career.teamId) return null;
  const choices = mates.filter((m) => !isYoung(career, m.riderId)).sort((a, b) => b.level - a.level || b.races - a.races);
  const picked = choices.find((m) => m.riderId === comesAlong) ?? choices[0];
  const comes = mates.filter((m) => m === picked || isYoung(career, m.riderId));
  const stays = mates.filter((m) => !comes.includes(m));
  return { comes, stays, choices, points: pointsBack(stays) };
}

export const chooseFollower = (career: CareerState, riderId: string): CareerState =>
  career.crew.mates.some((m) => m.riderId === riderId) ? { ...career, crew: { ...career.crew, comesAlong: riderId } } : career;

/** Does what `crewMove` promised. Call before the new team is set. */
export function moveCrew(career: CareerState, teamId: string): CareerState {
  const move = crewMove(career, teamId);
  if (!move) return teamId === career.teamId ? career : { ...career, crew: NO_CREW };
  const follower = move.comes.find((m) => !isYoung(career, m.riderId)) ?? null;
  const next: CareerState = { ...career, skillPoints: career.skillPoints + move.points, crew: { mates: move.comes, follower: follower?.riderId ?? null, comesAlong: null } };
  return follower ? addNews(next, [{ kind: 'transfer', headline: `${follower.name} goes with ${formatSurname(career.riderName)} to the new team`, body: `He stays your ${jobDef(follower.job).as}.` }]) : next;
}

/** Races side by side that are worth a line. */
const TOGETHER = [10, 25, 50, 100];

const THANKS: ((you: string, him: string, job: string) => string)[] = [
  (you, him) => `${you} wins, and rides straight to ${him} to thank him`,
  (you, him, job) => `“That one is for ${him}”: ${you} thanks his ${job}`,
  (you, him) => `First over the line is ${you}, first name on his lips is ${him}`,
  (you, him) => `${him} did the work, ${you} finished it off`,
];

/** The one the win is for, null when nobody had to work for it. The list starts with the lead-out man. */
export const manOfTheWin = (record: Pick<RaceResultRecord, 'position' | 'crew'>): MateReport | null =>
  record.position === 1 ? record.crew?.find((d) => d.hasWorked) ?? null : null;

/** After a race: experience for those who were there, and thanks for whoever helped to win it. */
export function afterRace(career: CareerState, results: RaceResultEntry[], record: Pick<RaceResultRecord, 'position' | 'crew'>): CareerState {
  const { mates } = career.crew;
  if (mates.length === 0) return career;
  const isWin = record.position === 1;
  const rode = new Set(results.filter((r) => r.isTeammate).map((r) => r.riderId));
  const next = mates.map((m) => (rode.has(m.riderId) ? { ...m, races: m.races + 1, wins: m.wins + (isWin ? 1 : 0) } : m));
  const news: NewsDraft[] = [];
  const best = manOfTheWin(record);
  if (best) {
    const him = mates.find((m) => m.riderId === best.riderId);
    if (him) news.push({ kind: 'team', headline: THANKS[(him.wins + him.races) % THANKS.length](formatSurname(career.riderName), him.name, jobDef(him.job).as), body: best.text });
  }
  for (const m of next) {
    if (rode.has(m.riderId) && TOGETHER.includes(m.races)) news.push({ kind: 'team', headline: `${m.races} races side by side: ${m.name} and ${formatSurname(career.riderName)}`, body: m.wins > 0 ? `${m.wins} of them won.` : 'The first win together is still to come.' });
  }
  const after = { ...career, crew: { ...career.crew, mates: next } };
  return news.length > 0 ? addNews(after, news) : after;
}

export function readCrew(v: unknown): CrewState {
  const c = (typeof v === 'object' && v !== null ? v : {}) as Partial<CrewState>;
  const whole = (n: unknown) => Math.max(0, Math.round(Number(n)) || 0);
  const seen = new Set<string>();
  const mates = (Array.isArray(c.mates) ? c.mates : []).flatMap((m) => {
    if (!m || typeof m.riderId !== 'string' || typeof m.name !== 'string' || !JOBS.some((j) => j.id === m.job) || seen.has(m.riderId) || seen.has(m.job)) return [];
    seen.add(m.riderId).add(m.job);
    return [{ riderId: m.riderId, name: m.name, job: m.job, level: Math.max(1, Math.min(MAX_MATE_LEVEL, whole(m.level))), paid: whole(m.paid), races: whole(m.races), wins: whole(m.wins) }];
  });
  return { mates, follower: typeof c.follower === 'string' ? c.follower : null, comesAlong: typeof c.comesAlong === 'string' ? c.comesAlong : null };
}

/** What each helper will do in the race to come, as the course and the orders have it. */
export function racePlanFor(career: Pick<CareerState, 'teamId' | 'protege' | 'crew'>, course: { hasClimbs: boolean; isUphillFinish: boolean }): { mate: CrewMate; text: string }[] {
  const starts = new Set(squadOf(career).map((r) => r.id));
  const plan: Record<HelperJob, string> = {
    leadout: course.isUphillFinish ? 'The finish goes uphill, so there is little to lead out. He helps where he can.' : 'Call Leadout (E) near the finish. He is spared until then, and lasts longer in front of you.',
    climbs: course.hasClimbs ? 'If you lose the bunch uphill, stay on Sit In (Q) and he drops back for you.' : 'No real climb today, so he rides in the bunch and helps where he can.',
    flat: 'First to pull when you call Chase (W). On flat roads he also brings you back if you lose the bunch.',
    captain: 'Call Move up (E) before the finale and he takes you to the front.',
  };
  return JOBS.flatMap((j) => {
    const mate = mateFor(career, j.id);
    return mate && starts.has(mate.riderId) ? [{ mate, text: plan[j.id] }] : [];
  });
}
