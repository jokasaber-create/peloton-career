import { CareerState, RiderRole, SeasonGoal, SeasonGoalKind, Team, TeamTier } from '../types/game';
import { formatOrdinal } from '../utils/format';

const TIER_REWARD: Record<TeamTier, number> = { continental: 1, proteam: 1.6, worldtour: 2.4 };

/** Place in the season standings, or null before the first points. */
export function getSeasonRank(career: Pick<CareerState, 'seasonStandings'>): number | null {
  const sorted = sortStandings(career);
  const idx = sorted.findIndex((s) => s.isPlayer);
  return idx >= 0 ? idx + 1 : null;
}

export function sortStandings(career: Pick<CareerState, 'seasonStandings'>) {
  return Object.values(career.seasonStandings ?? {}).sort(
    (a, b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name)
  );
}

/** Who wears the season leader's jersey: first in the standings, or the champion before the first points of a new season. */
export function seasonLeaderId(career: Pick<CareerState, 'seasonStandings' | 'titleHolder' | 'seasonNumber' | 'seasonTier'>): string | null {
  const [first] = sortStandings(career);
  if (first) return first.points > 0 ? first.riderId : null;
  const t = career.titleHolder;
  return t && t.seasonNumber === career.seasonNumber - 1 && t.tier === career.seasonTier ? t.riderId : null;
}

/** What the race did to the player's leader's jersey. */
export function seasonLeadChange(before: string | null, after: string | null): 'taken' | 'kept' | 'lost' | undefined {
  if (after === 'player') return before === 'player' ? 'kept' : 'taken';
  return before === 'player' ? 'lost' : undefined;
}

/** Gold cuffs belong to anyone who has won a season. */
export const hasGoldCuffs = (career: Pick<CareerState, 'seasonHistory'>) => career.seasonHistory.some((s) => s.rank === 1);

/** Points from the player up to the leader (negative), or down to the next man when he leads. Null before the first points. */
export function leadGap(career: Pick<CareerState, 'seasonStandings'>): { isLeading: boolean; points: number; other: string | null } | null {
  const [first, second] = sortStandings(career);
  if (!first || first.points <= 0) return null;
  if (first.isPlayer) return { isLeading: true, points: first.points - (second?.points ?? 0), other: second?.name ?? null };
  return { isLeading: false, points: first.points - (career.seasonStandings.player?.points ?? 0), other: first.name };
}

export function goalPay(tier: TeamTier, weight: number): Pick<SeasonGoal, 'rewardSp' | 'rewardCash' | 'rewardRep'> {
  const mult = TIER_REWARD[tier];
  return {
    rewardSp: Math.round(3 * weight * mult),
    rewardCash: Math.round((300 * weight * mult) / 50) * 50,
    rewardRep: Math.round(12 * weight * mult),
  };
}

/** The harder goal that comes with being made leader during the season. Counts from the results so far. */
export function leaderGoal(career: Pick<CareerState, 'seasonNumber' | 'calendarResults'>, tier: TeamTier): SeasonGoal {
  const results = Object.values(career.calendarResults);
  const wins = results.filter((r) => r.position === 1).length;
  const podiums = results.filter((r) => r.position <= 3).length;
  const kind: SeasonGoalKind = podiums > 0 ? 'wins' : 'podiums';
  return {
    id: `goal-s${career.seasonNumber}-leader`,
    kind,
    target: kind === 'wins' ? wins + 1 : 1,
    title: kind === 'podiums' ? 'Reach the podium as leader' : wins > 0 ? 'Win another race as leader' : 'Win a race as leader',
    description: 'Extra goal, set when you became leader. Missing it does not count against you.',
    ...goalPay(tier, 1.5),
    isExtra: true,
  };
}

export const MAX_DEMAND = 3;
const DEMAND_PAY = 0.25;
const RANK_STEPS = [15, 10, 5, 3];

/** How much more than usual this team asks for. A new level of racing starts from nothing. */
export function demandFor(career: Partial<Pick<CareerState, 'demandLevel' | 'seasonHistory'>>, tier: TeamTier): number {
  return career.seasonHistory?.[0]?.tier === tier ? career.demandLevel ?? 0 : 0;
}

/** What the team manager asks for this season, from the level of racing and the job the rider was given. */
export function generateSeasonGoals(
  career: Pick<CareerState, 'seasonNumber' | 'fitness'> & Partial<Pick<CareerState, 'demandLevel' | 'seasonHistory'>>,
  team: Pick<Team, 'tier' | 'shortName'>,
  role: RiderRole
): SeasonGoal[] {
  const { tier } = team;
  const demand = demandFor(career, tier);
  const make = (kind: SeasonGoalKind, target: number, title: string, description: string, weight: number): SeasonGoal => ({
    id: `goal-s${career.seasonNumber}-${kind}`,
    kind,
    target,
    title,
    description,
    ...goalPay(tier, weight * (1 + demand * DEMAND_PAY)),
  });
  const top10s = (usual: number) => {
    const n = Math.max(usual, Math.min(4, usual + demand));
    return make('top10s', n, n === 1 ? 'Finish in the top 10' : `${n} top-10 finishes`, 'Any race on the calendar counts.', 1);
  };
  const win = () => make('wins', 1, 'Win a race', 'Any race on the calendar counts.', 1.5);
  const podium = () =>
    demand >= 2 ? win() : make('podiums', 1, 'Finish on the podium', 'One top-3 finish this season.', 1.5);
  const teamPodiums = () =>
    demand >= 2
      ? make('podiums', 1, 'Finish on the podium', 'One top-3 finish this season.', 1.5)
      : make('team_podiums', 2, `Help ${team.shortName} to 2 podiums`, 'A top-3 finish by you or a teammate counts.', 1);
  const rank = (usual: number) => {
    let n = usual;
    for (let i = 0; i < demand; i++) n = RANK_STEPS.find((s) => s < n) ?? n;
    return make('season_rank', n, `Top ${n} in the season standings`, 'Decided after the last race.', 1.3);
  };

  if (role === 'leader') {
    return tier === 'worldtour'
      ? [top10s(2), podium(), rank(10)]
      : [top10s(4), make('wins', 1, 'Win a race', 'You lead the team, so the team rides for you.', 1.5), rank(tier === 'proteam' ? 6 : 5)];
  }
  const topLevel = tier === 'worldtour';
  const orders = (n: number) => make('coach_orders', n, `Do the job in ${n} races`, 'A race counts when you complete one of the coach’s objectives.', 1);
  switch (role) {
    case 'domestique':
      return [orders(4), teamPodiums(), rank(20)];
    case 'breakaway':
      return [orders(topLevel ? 3 : 4), podium(), rank(15)];
    case 'sprinter':
    case 'climber':
      return [top10s(topLevel ? 2 : 3), podium(), rank(topLevel ? 15 : 12)];
  }
  if (tier === 'worldtour') return [top10s(2), teamPodiums(), rank(15)];
  if (tier === 'proteam') return [top10s(3), teamPodiums(), rank(15)];

  // Out of reach for races alone, within reach for a rider who takes a few Free Rides between them
  const fitnessTarget = Math.round(career.fitness) + 13;
  if (career.seasonNumber === 1 && fitnessTarget <= 90) {
    return [
      top10s(3),
      make('fitness', fitnessTarget, `Reach form ${fitnessTarget}`, 'Races alone will not get you there. Free Rides between them add form too. Judged after the last race.', 0.8),
      rank(10),
    ];
  }
  return [top10s(3), teamPodiums(), rank(10)];
}

type GoalState = Pick<CareerState, 'calendarResults' | 'seasonStandings' | 'fitness'>;

/** Current value of what the goal counts. For the season rank it is the place itself, 0 while unranked. */
export function goalValue(goal: SeasonGoal, career: GoalState): number {
  const results = Object.values(career.calendarResults);
  switch (goal.kind) {
    case 'top10s':
      return results.filter((r) => r.position <= 10).length;
    case 'podiums':
      return results.filter((r) => r.position <= 3).length;
    case 'wins':
      return results.filter((r) => r.position === 1).length;
    case 'team_podiums':
      return results.filter((r) => Math.min(r.position, r.teamBest ?? r.position) <= 3).length;
    case 'coach_orders':
      return results.filter((r) => (r.objectivesCompleted?.length ?? 0) > 0).length;
    case 'fitness':
      return Math.round(career.fitness);
    case 'season_rank':
      return getSeasonRank(career) ?? 0;
  }
}

export function isGoalMet(goal: SeasonGoal, career: GoalState): boolean {
  const value = goalValue(goal, career);
  return goal.kind === 'season_rank' ? value > 0 && value <= goal.target : value >= goal.target;
}

/** A count that has been reached can not be lost again; a rank can. */
export function isGoalSecure(goal: SeasonGoal, career: GoalState): boolean {
  return goal.kind !== 'season_rank' && goal.kind !== 'fitness' && isGoalMet(goal, career);
}

export function goalProgressPct(goal: SeasonGoal, career: GoalState): number {
  const value = goalValue(goal, career);
  if (goal.kind === 'season_rank') return value === 0 ? 0 : Math.min(100, Math.round((goal.target / value) * 100));
  return Math.min(100, Math.round((value / goal.target) * 100));
}

/** Fewer races are left than results are missing. */
export const isGoalOutOfReach = (goal: SeasonGoal, career: GoalState, racesLeft: number): boolean =>
  (goal.kind === 'wins' || goal.kind === 'podiums' || goal.kind === 'top10s') && goal.target - goalValue(goal, career) > racesLeft;

export function goalStatusText(goal: SeasonGoal, career: GoalState): string {
  const value = goalValue(goal, career);
  if (goal.kind === 'season_rank') return value === 0 ? 'No points yet' : `Now ${formatOrdinal(value)}`;
  return value > goal.target ? `${value}, needed ${goal.target}` : `${value} of ${goal.target}`;
}
