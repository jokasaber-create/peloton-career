import { CareerState, SeasonGoal, StageDefinition } from '../types/game';
import { getSeasonCalendar } from '../data/seasonCalendar';
import { formatTierTeam } from '../utils/format';
import { bigRaceMult, getNextTierProgress, LEADER_TRUST, placeReputation, SEASON_POINTS_TABLE, trustForRace } from './career';
import { hasOwnJob } from './roles';
import { eventInRace } from './seasonEvents';
import { getSeasonRank, goalValue, isGoalMet, leadGap, sortStandings } from './seasonGoals';

const PLACE_GOALS: Partial<Record<SeasonGoal['kind'], string>> = {
  wins: 'A win',
  podiums: 'A podium',
  top10s: 'A top 10',
};

/**
 * What this race can settle, in one line, or null when nothing special hangs on it.
 * Everything here follows from the rules of the career, assuming the result it names.
 */
export function raceStakes(career: CareerState, stage: Pick<StageDefinition, 'id' | 'tier'>): string | null {
  const calendar = getSeasonCalendar(career.seasonTier, career.calendarVariant);
  if (career.seasonCompleted || calendar[career.calendarIndex]?.id !== stage.id) return null;
  const racesLeft = calendar.length - career.calendarIndex;

  const { nextTier, nextReq } = getNextTierProgress(career);
  const missing = nextReq - career.reputation;
  if (nextTier && missing > 0 && Math.round(placeReputation(stage.tier, 10) * bigRaceMult(career, stage.id)) >= missing) {
    return `A top 10 here opens ${formatTierTeam(nextTier)} contracts for next season.`;
  }

  const bestTrust = trustForRace([{ kind: 'primary', completed: true }], 10);
  // A role that is lent for the day goes back afterwards, whatever the result
  const isRoleLent = Boolean(eventInRace(career, stage.id)?.lentFrom);
  if (career.role !== 'leader' && !isRoleLent && career.managerTrust + bestTrust >= LEADER_TRUST) {
    if (!hasOwnJob(career.role)) return 'A top 10 and the main objective here make you protected leader.';
    if (career.leaderOffer === 'none' && racesLeft > 1) return 'With a top 10 and the main objective here, the team offers you the leader place.';
  }

  const open = career.seasonGoals.filter((g) => !isGoalMet(g, career));
  const deciding = open.find((g) => PLACE_GOALS[g.kind] && g.target - goalValue(g, career) === 1);
  if (deciding) return `${PLACE_GOALS[deciding.kind]} here secures the season goal “${deciding.title}”.`;
  const pressing = open.find((g) => PLACE_GOALS[g.kind] && g.target - goalValue(g, career) === racesLeft);
  if (pressing) return `The season goal “${pressing.title}” needs one in every race from here.`;

  const rankGoal = career.seasonGoals.find((g) => g.kind === 'season_rank');
  if (racesLeft === 1 && rankGoal) {
    const rank = getSeasonRank(career);
    if (rank !== null && rank <= rankGoal.target) return `Last race. You are ${rank === 1 ? 'first' : `number ${rank}`} in the standings, and top ${rankGoal.target} is the goal.`;
    const points = career.seasonStandings.player?.points ?? 0;
    const line = sortStandings(career)[rankGoal.target - 1]?.points;
    if (line !== undefined) return `Last race. You are ${line - points} points behind the top ${rankGoal.target} of the standings.`;
  }
  const lead = leadGap(career);
  if (lead && !lead.isLeading && lead.points > 0 && lead.points <= SEASON_POINTS_TABLE[0]) {
    return `You are ${lead.points} ${lead.points === 1 ? 'point' : 'points'} off the leader’s jersey. A win here is worth ${SEASON_POINTS_TABLE[0]}.`;
  }
  return null;
}
