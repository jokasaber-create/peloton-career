import { CareerState, LegacyMark, Protege, RaceResultEntry, RaceResultRecord, StageDefinition, WinWay } from '../types/game';
import { LEGACY_PAINTS } from '../data/equipmentAndSkills';
import { TRAINING_ROUTES } from '../data/trainingRoutes';
import { getCourse } from './courseInsight';
import { addNews } from './news';
import { MAX_PROTEGE } from './protege';
import { terrainOf } from './raceCatalog';

/** Arriving this close to the winner is arriving with him. */
const SAME_GROUP_SEC = 3;
/** From this many riders on it was a sprint of the bunch. */
const BUNCH_SIZE = 9;
const UPHILL_PCT = 2.5;

/** Which kind of win this was. */
export function wayOfWinning(stage: StageDefinition, results: Pick<RaceResultEntry, 'timeSec'>[]): WinWay | undefined {
  if (stage.format === 'tt') return undefined;
  const course = getCourse(stage, 1);
  if (course.finalKmGradePct >= UPHILL_PCT || course.climbs.some((c) => c.isToFinish)) return 'climb';
  const best = Math.min(...results.map((r) => r.timeSec));
  return results.filter((r) => r.timeSec - best <= SAME_GROUP_SEC).length >= BUNCH_SIZE ? 'bunch' : 'break';
}

/** The same for wins in older saves, where only the place, the course and the road in front are known. */
export function winWaysOf(history: RaceResultRecord[]): WinWay[] {
  const ways = history
    .filter((h) => h.position === 1)
    .flatMap((h): WinWay[] => {
      const land = terrainOf(h.stageName);
      if (!land) return [];
      if (land === 'alpine' || land === 'hills') return ['climb'];
      return [(h.frontKm ?? 0) >= 1 ? 'break' : 'bunch'];
    });
  return [...new Set(ways)];
}

export interface LegacyGoal {
  id: string;
  title: string;
  task: string;
  target: number;
  /** Stands under the rider's name when he picks it. */
  name: string;
  sp?: number;
  paint?: string;
  /** The steps by name, when they are not just a count. */
  steps?: (c: CareerState) => { label: string; done: boolean }[];
  /** The steps are read from something that can change, so each one done is written down. */
  keepsSteps?: boolean;
  value: (c: CareerState) => number;
}

const LANDS = [['coastal', 'On the coast'], ['hills', 'In the hills'], ['boulevard', 'On the boulevards'], ['alpine', 'In the high mountains']] as const;
const WAYS: [WinWay, string][] = [['break', 'Ahead of the bunch'], ['bunch', 'In a bunch sprint'], ['climb', 'On a climb']];

const landsWon = (c: CareerState) => new Set(Object.entries(c.raceRecords).filter(([, r]) => r.wins > 0).map(([name]) => terrainOf(name)));

/** Teams he has won for, this season's included. */
function teamsWonFor(c: CareerState): number {
  const teams = c.seasonHistory.filter((s) => s.wins > 0).map((s) => s.teamId);
  if (c.teamId && Object.values(c.calendarResults).some((r) => r.position === 1)) teams.push(c.teamId);
  return new Set(teams).size;
}

function longestStay(c: CareerState): number {
  let best = 0;
  let run = 0;
  c.seasonHistory.forEach((s, i) => {
    run = i > 0 && c.seasonHistory[i - 1].teamId === s.teamId ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

/** Races of one WorldTour season after which he wore the leader's jersey. */
function jerseyRaces(c: CareerState): number {
  const perSeason = new Map<number, number>();
  for (const h of c.history) if (h.tier === 'worldtour' && (h.seasonLead === 'taken' || h.seasonLead === 'kept')) perSeason.set(h.seasonNumber ?? 1, (perSeason.get(h.seasonNumber ?? 1) ?? 0) + 1);
  return Math.max(0, ...perSeason.values());
}

const STEPS_OF_MENTOR: [string, (p: Protege) => boolean][] = [
  ['A top 10 for him', (p) => p.best !== null && p.best <= 10],
  ['A podium', (p) => p.best !== null && p.best <= 3],
  ['Level 5', (p) => p.level >= MAX_PROTEGE],
  ['A win', (p) => p.best === 1],
];
const OLD_MENTOR_ORDER = ['Level 5', 'A top 10 for him', 'A podium'];
const mentorSteps = (c: CareerState) => STEPS_OF_MENTOR.map(([label, isDone]) => ({ label, done: c.protege !== null && isDone(c.protege) }));

/** Goals for a whole career. Each is read from the career itself, so it can be shown and paid at any time. */
export const LEGACY_GOALS: LegacyGoal[] = [
  { id: 'lands', title: 'Everywhere', task: 'Win on every kind of terrain.', target: 4, name: 'The All-Rounder', sp: 40, value: (c) => LANDS.filter(([l]) => landsWon(c).has(l)).length, steps: (c) => LANDS.map(([l, label]) => ({ label, done: landsWon(c).has(l) })) },
  { id: 'ways', title: 'Every way there is', task: 'Win from a break, in a bunch sprint and on a climb.', target: 3, name: 'The Complete Rider', paint: 'three-ways', value: (c) => c.winWays.length, steps: (c) => WAYS.map(([w, label]) => ({ label, done: c.winWays.includes(w) })) },
  { id: 'again', title: 'My race', task: 'Win the same race twice. Races take turns on the calendar, so it can be years before you get back to one.', target: 2, name: 'The Race Master', sp: 40, value: (c) => Math.max(0, ...Object.values(c.raceRecords).map((r) => r.wins)) },
  { id: 'teams', title: 'Good in any colours', task: 'Win a race for three different teams.', target: 3, name: 'The Traveller', sp: 40, value: teamsWonFor },
  { id: 'loyal', title: 'One team', task: 'Finish six seasons in a row with the same team.', target: 6, name: 'The Loyal One', sp: 60, value: longestStay },
  { id: 'mentor', title: 'Pass it on', task: 'Bring a young rider all the way: to level 5 and to a win.', target: 4, name: 'The Mentor', sp: 50, value: (c) => mentorSteps(c).filter((s) => s.done).length, steps: mentorSteps, keepsSteps: true },
  { id: 'jersey', title: 'From first to last', task: 'Hold the leader’s jersey after every race of a WorldTour season.', target: 5, name: 'The Patron', paint: 'leader-violet', value: jerseyRaces },
  { id: 'champion', title: 'Five crowns', task: 'Win the season standings five times.', target: 5, name: 'The Champion', paint: 'champion-ice', value: (c) => c.seasonHistory.filter((s) => s.rank === 1).length },
  { id: 'rival', title: 'The better of two', task: 'Finish in front of one and the same rival 10 times.', target: 10, name: 'The Duellist', sp: 40, value: (c) => c.rival?.wins ?? 0 },
  { id: 'bigday', title: 'On the day', task: 'Reach the podium in five of your big races.', target: 5, name: 'The Big-Day Rider', sp: 50, value: (c) => c.history.filter((h) => h.isBigRace && h.position <= 3).length },
  { id: 'word', title: 'As agreed', task: 'Meet every team goal in five seasons.', target: 5, name: 'The Reliable One', sp: 60, value: (c) => c.seasonHistory.filter((s) => s.goalsTotal > 0 && s.goalsMet >= s.goalsTotal).length },
  { id: 'roads', title: 'All roads', task: 'Ride every route on the map in one season.', target: TRAINING_ROUTES.length, name: 'The Explorer', sp: 30, value: (c) => Object.values(c.routesRidden ?? {}).filter((s) => s === c.seasonNumber).length },
];

export interface LegacyView {
  goal: LegacyGoal;
  value: number;
  /** The season it was reached in. */
  season: number | null;
  steps: { label: string; done: boolean }[] | null;
}

/** Labels of the steps done, now or earlier, for a goal that writes them down. */
function stepsDone(goal: LegacyGoal, career: CareerState): string[] | undefined {
  if (!goal.keepsSteps || !goal.steps) return undefined;
  const mark = career.legacy[goal.id];
  const steps = goal.steps(career);
  const now = steps.filter((s) => s.done).length;
  // An older save has only a count. More than the rider of today explains is from one before him, and that one reached level 5 before he left.
  const kept = mark?.steps ?? (mark && mark.best > now ? OLD_MENTOR_ORDER.slice(0, mark.best) : []);
  return steps.filter((s) => s.done || kept.includes(s.label)).map((s) => s.label);
}

export function legacyViews(career: CareerState): LegacyView[] {
  return LEGACY_GOALS.map((goal) => {
    const mark = career.legacy[goal.id];
    const isDone = mark?.season !== undefined;
    const kept = stepsDone(goal, career);
    return {
      goal,
      value: isDone ? goal.target : kept ? kept.length : Math.min(goal.target, Math.max(mark?.best ?? 0, goal.value(career))),
      season: mark?.season ?? null,
      // What was reached stays reached, also when the young rider has moved on
      steps: goal.steps?.(career).map((s) => ({ ...s, done: s.done || isDone || Boolean(kept?.includes(s.label)) })) ?? null,
    };
  });
}

/** What is closest to being reached, for a rider at the start who has no use for the whole list. */
export function nearestGoals(views: LegacyView[], count: number): LegacyView[] {
  const share = (v: LegacyView) => v.value / v.goal.target;
  const near = views.filter((v) => v.season === null).sort((a, b) => share(b) - share(a)).slice(0, count);
  return views.filter((v) => v.season !== null || near.includes(v));
}

export const paintOf = (goal: LegacyGoal) => LEGACY_PAINTS.find((p) => p.id === goal.paint);

export const legacyRewardText = (goal: LegacyGoal) => (goal.paint ? `the ${paintOf(goal)!.name} frame paint` : `${goal.sp} skill points`);

/** Pays every long goal reached since last time. Returns the same career when nothing moved. */
export function payLegacy(career: CareerState): { career: CareerState; reached: string[] } {
  const legacy = { ...career.legacy };
  const reached: LegacyGoal[] = [];
  let hasMoved = false;
  for (const goal of LEGACY_GOALS) {
    const mark = legacy[goal.id];
    if (mark?.season !== undefined) continue;
    const steps = stepsDone(goal, career);
    const value = steps ? steps.length : goal.value(career);
    if (value <= (mark?.best ?? 0) && (steps?.length ?? 0) === (mark?.steps?.length ?? 0)) continue;
    hasMoved = true;
    const isDone = value >= goal.target;
    legacy[goal.id] = isDone ? { best: goal.target, season: career.seasonNumber } : { best: value, ...(steps && { steps }) };
    if (isDone) reached.push(goal);
  }
  if (!hasMoved) return { career, reached: [] };
  const paints = reached.flatMap((g) => (g.paint && !career.ownedPaints.includes(g.paint) ? [g.paint] : []));
  const paid: CareerState = {
    ...career,
    legacy,
    skillPoints: career.skillPoints + reached.reduce((s, g) => s + (g.sp ?? 0), 0),
    ownedPaints: [...career.ownedPaints, ...paints],
    title: career.title ?? reached[0]?.id ?? null,
  };
  return {
    reached: reached.map((g) => g.id),
    career: addNews(paid, reached.map((g) => ({ kind: 'milestone', headline: `Legacy: they call you ${g.name}`, body: `${g.task} Done, and worth ${legacyRewardText(g)}.` }))),
  };
}

/** The title under his name, or null. */
export const titleOf = (career: Pick<CareerState, 'title'>): string | null => LEGACY_GOALS.find((g) => g.id === career.title)?.name ?? null;

/** Wears a title he has earned. Picking the one he wears takes it off. */
export function wearTitle(career: CareerState, id: string): CareerState {
  if (career.legacy[id]?.season === undefined) return career;
  return { ...career, title: career.title === id ? null : id };
}

export function readLegacy(v: unknown): Record<string, LegacyMark> {
  const saved = typeof v === 'object' && v !== null ? (v as Record<string, LegacyMark | undefined>) : {};
  return Object.fromEntries(
    LEGACY_GOALS.flatMap((g) => {
      const m = saved[g.id];
      if (!m || typeof m.best !== 'number') return [];
      return [[g.id, { best: m.best, ...(typeof m.season === 'number' && { season: m.season }), ...(Array.isArray(m.steps) && { steps: m.steps }) }]];
    })
  );
}
