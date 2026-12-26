import { CareerState, ChallengeId, RaceResultRecord } from '../types/game';

export interface ChallengeDef {
  id: ChallengeId;
  title: string;
  /** What to do to reach a level, e.g. "Win 5 races". */
  task: (target: number) => string;
  unit: string;
  levels: [number, number, number, number];
  pays: 'sp' | 'cash';
  value: (career: CareerState) => number;
}

/** What each of the four levels is worth, in skill points or in euros. */
export const CHALLENGE_PAY = { sp: [3, 5, 9, 15], cash: [150, 500, 1500, 4000] } as const;

const n = (v: number) => v.toLocaleString('en-US');

/** Long-running tasks that count in the background. Every value is read from the career, so it can be shown any time. */
export const CHALLENGES: ChallengeDef[] = [
  { id: 'wins', title: 'Winner', task: (t) => `Win ${t} races`, unit: 'wins', levels: [2, 5, 15, 40], pays: 'sp', value: (c) => c.wins },
  { id: 'front', title: 'Out in front', task: (t) => `Ride ${t} km ahead of the bunch`, unit: 'km', levels: [2, 10, 40, 100], pays: 'sp', value: (c) => c.totals.frontKm },
  { id: 'podiums', title: 'Podium regular', task: (t) => `Finish in the top 3 in ${t} races`, unit: 'podiums', levels: [3, 10, 25, 60], pays: 'sp', value: (c) => c.podiums },
  { id: 'top10s', title: 'Always there', task: (t) => `Finish in the top 10 in ${t} races`, unit: 'top tens', levels: [5, 20, 50, 100], pays: 'cash', value: (c) => c.top10s },
  { id: 'jobs', title: 'Coach’s orders', task: (t) => `Complete ${t} race objectives`, unit: 'objectives', levels: [5, 20, 50, 120], pays: 'sp', value: (c) => c.totals.objectives },
  { id: 'sprint', title: 'Fast finisher', task: (t) => `Score ${n(t)} sprint points`, unit: 'points', levels: [50, 200, 600, 1500], pays: 'sp', value: (c) => c.totals.sprintPoints },
  { id: 'kom', title: 'King of the climbs', task: (t) => `Score ${t} mountain points`, unit: 'points', levels: [10, 40, 120, 300], pays: 'sp', value: (c) => c.totals.komPoints },
  { id: 'climb', title: 'Everest', task: (t) => `Climb ${n(t)} m in races`, unit: 'm', levels: [500, 2000, 5000, 8848], pays: 'cash', value: (c) => c.totals.climbM },
  { id: 'distance', title: 'Long road', task: (t) => `Race ${n(t)} km`, unit: 'km', levels: [50, 200, 600, 1500], pays: 'cash', value: (c) => c.totals.raceKm },
  { id: 'rival', title: 'Bragging rights', task: (t) => `Beat your rival in ${t} races`, unit: 'duels', levels: [3, 10, 25, 60], pays: 'sp', value: (c) => c.totals.rivalWins },
  { id: 'workouts', title: 'Winter miles', task: (t) => `Finish ${t} Free Rides`, unit: 'rides', levels: [5, 25, 60, 150], pays: 'cash', value: (c) => c.totals.workouts },
];

export const getChallenge = (id: ChallengeId): ChallengeDef => CHALLENGES.find((c) => c.id === id)!;

export function challengePay(def: ChallengeDef, level: number): { sp: number; cash: number } {
  const amount = CHALLENGE_PAY[def.pays][level - 1] ?? 0;
  return def.pays === 'sp' ? { sp: amount, cash: 0 } : { sp: 0, cash: amount };
}

const levelOf = (def: ChallengeDef, value: number) => def.levels.filter((t) => value >= t).length;

export interface ChallengeStep {
  id: ChallengeId;
  level: number;
}

/** Pays every level reached since last time. Returns the same career when there is none. */
export function payChallenges(career: CareerState): { career: CareerState; steps: ChallengeStep[] } {
  const steps: ChallengeStep[] = [];
  const levels = { ...career.challenges };
  let sp = 0;
  let cash = 0;
  for (const def of CHALLENGES) {
    const reached = levelOf(def, def.value(career));
    for (let level = (levels[def.id] ?? 0) + 1; level <= reached; level++) {
      const pay = challengePay(def, level);
      sp += pay.sp;
      cash += pay.cash;
      levels[def.id] = level;
      steps.push({ id: def.id, level });
    }
  }
  if (steps.length === 0) return { career, steps };
  return { career: { ...career, challenges: levels, skillPoints: career.skillPoints + sp, cash: career.cash + cash }, steps };
}

/** The challenges a race moved, with the value before and after. */
export function challengeMoves(before: CareerState, after: CareerState): NonNullable<RaceResultRecord['challengeMoves']> {
  return CHALLENGES.map((def) => ({ id: def.id, from: def.value(before), to: def.value(after) })).filter((m) => m.to > m.from);
}

export interface ChallengeView {
  def: ChallengeDef;
  /** Levels done, 0 to 4. */
  level: number;
  value: number;
  /** What the next level asks for, null when all are done. */
  target: number | null;
  /** Share of the way to the next level's target. */
  pct: number;
}

export function viewChallenge(def: ChallengeDef, value: number): ChallengeView {
  const level = levelOf(def, value);
  const target = def.levels[level] ?? null;
  return { def, level, value, target, pct: target === null ? 100 : (value / target) * 100 };
}

/** Kilometres get a decimal while they are few; everything else is whole. */
export function formatChallengeValue(def: Pick<ChallengeDef, 'unit'>, value: number): string {
  return def.unit === 'km' && value < 100 ? (Math.floor(value * 10) / 10).toString() : n(Math.floor(value));
}
