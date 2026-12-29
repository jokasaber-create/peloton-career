import {
  CareerState,
  CoachObjective,
  RaceResultEntry,
  RaceResultRecord,
  SeasonGoal,
  SeasonHistoryEntry,
  StageDefinition,
  TeamTier,
} from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import { getSeasonCalendar } from '../data/seasonCalendar';
import { getDistanceScaleFactor, getStageById } from '../data/stages';
import { formatSurname, formatTierTeam } from '../utils/format';
import { getNextSeasonTier } from './career';
import { challengeMoves, challengePay, ChallengeStep, getChallenge, payChallenges } from './challenges';
import { addNews, raceNews } from './news';
import { SEASON_CLOSED } from './newsText';
import { defendingChampion, editionOf } from './champion';
import { courseKind, EMPTY_TOTALS, unlockAchievements, updatePersonalBests } from './palmares';
import { duelPay, isDuelRace, rivalForSeason, updateRival } from './rival';
import { besideProject, closeProject, isProjectOpen } from './project';
import { afterRace } from './crew';
import { rideTogether } from './protege';
import { LEGACY_GOALS, payLegacy, readLegacy, winWaysOf, wayOfWinning } from './legacy';
import { fileTour, newTrophies, trophyPaints } from './trophies';
import { fileRace, recordsFromHistory } from './raceMemory';
import { rankLevel, RANKS } from './standing';
import { generateSeasonGoals, getSeasonRank, isGoalMet, MAX_DEMAND } from './seasonGoals';
import { raceOf } from './seasonRaces';

export function withAchievements(career: CareerState): { career: CareerState; ids: string[]; steps: ChallengeStep[]; legacy: string[]; rank?: number } {
  const paid = payChallenges(career);
  const { career: marked, unlocked } = unlockAchievements(paid.career);
  const { career: paidGoals, reached } = payLegacy(marked);
  const level = rankLevel(paidGoals);
  const rank = level > paidGoals.rankTold ? RANKS[level - 1] : null;
  const next = rank ? { ...paidGoals, rankTold: level } : paidGoals;
  return {
    steps: paid.steps,
    legacy: reached,
    rank: rank ? level : undefined,
    career: addNews(next, [
      ...paid.steps.map(({ id, level }) => {
        const def = getChallenge(id);
        const pay = challengePay(def, level);
        return {
          kind: 'milestone' as const,
          headline: `${def.title}, level ${level}: ${def.task(def.levels[level - 1]).toLowerCase()}`,
          body: `Worth ${pay.sp > 0 ? `${pay.sp} skill points` : `€${pay.cash.toLocaleString('en-US')}`}.`,
        };
      }),
      ...unlocked.map((a) => ({ kind: 'milestone' as const, headline: `Milestone: ${a.title}`, body: a.description })),
      ...(rank ? [{ kind: 'milestone' as const, headline: `The bunch sees ${formatSurname(career.riderName)} as ${rank.as} now`, body: rank.gives }] : []),
    ]),
    ids: unlocked.map((a) => a.id),
  };
}

/** Everything a race adds on top of rewards and standings: totals, bests, rival, milestones and news. */
export function applyRaceDepth(
  before: CareerState,
  after: CareerState,
  stage: StageDefinition,
  results: RaceResultEntry[],
  objectives: CoachObjective[],
  record: RaceResultRecord
): { career: CareerState; record: RaceResultRecord } {
  const { bests, beaten } = updatePersonalBests(before.personalBests, record);
  const { rival, meeting } = updateRival(after, results, stage.name, stage.id);
  const duel = meeting && isDuelRace(before, stage.id) && meeting.riderId === before.rival?.riderId ? { isWon: meeting.playerPosition < meeting.rivalPosition } : undefined;
  const duelGain = duel?.isWon ? duelPay(stage.tier) : { rep: 0, sp: 0 };
  const kind = courseKind(stage);
  const terrain = before.totals.terrainTop10s;
  const tourFinished = Boolean(before.miniTour?.active && after.miniTour && !after.miniTour.active);

  const scale = getDistanceScaleFactor(before.distanceScale);
  const player = results.find((r) => r.isPlayer);

  const mate = before.protege && results.find((r) => r.riderId === before.protege!.id);
  const together = mate ? rideTogether(before.protege!, mate.position) : null;

  const year = 2025 + before.seasonNumber;
  const way = wayOfWinning(stage, results);
  const isRaceDefended = record.position === 1 && !stage.isTourStage && defendingChampion(before, stage)?.riderId === 'player';
  const tourRecord = tourFinished ? fileTour(before.tourRecord, after.miniTour, year) : before.tourRecord;
  const isTourDefended = tourFinished && Boolean(tourRecord?.defended?.includes(year));

  let next: CareerState = {
    ...after,
    reputation: after.reputation + duelGain.rep,
    skillPoints: after.skillPoints + duelGain.sp,
    protege: together?.protege ?? after.protege,
    personalBests: bests,
    raceRecords: fileRace(before.raceRecords, stage.name, record.position, year, results.find((r) => r.position === 1)?.name ?? null, editionOf(results, way), isRaceDefended),
    tourRecord,
    rival,
    totals: {
      races: before.totals.races + 1,
      workouts: before.totals.workouts,
      objectives: before.totals.objectives + objectives.filter((o) => o.completed).length,
      workKj: before.totals.workKj + (record.workKj ?? 0),
      tours: before.totals.tours + (tourFinished ? 1 : 0),
      raceKm: before.totals.raceKm + stage.baseDistanceKm * scale,
      frontKm: before.totals.frontKm + (record.frontKm ?? 0),
      climbM: before.totals.climbM + stage.elevationGainM * scale,
      sprintPoints: before.totals.sprintPoints + (player?.sprintPoints ?? 0),
      komPoints: before.totals.komPoints + (player?.komPoints ?? 0),
      rivalWins: before.totals.rivalWins + (meeting && meeting.playerPosition < meeting.rivalPosition ? 1 : 0),
      terrainTop10s: record.position <= 10 && !terrain.includes(kind) ? [...terrain, kind] : terrain,
    },
  };
  next = afterRace(next, results, record);
  const paintsBefore = next.ownedPaints.length;
  next = trophyPaints(next);
  const newPaints = next.ownedPaints.slice(paintsBefore);
  const trophies = newTrophies(before, next);
  const oldBest = before.raceRecords[stage.name]?.best;
  const winWay = record.position === 1 ? way : undefined;
  if (winWay && !next.winWays.includes(winWay)) next = { ...next, winWays: [...next.winWays, winWay] };
  const withRival: RaceResultRecord = { ...record, winWay, defence: isTourDefended ? 'tour' : isRaceDefended ? 'race' : undefined, previousBest: oldBest && record.position < oldBest ? oldBest : undefined, newBests: beaten, rivalMeeting: meeting, duel: duel && { ...duel, ...duelGain }, newTrophies: trophies, newPaints: newPaints.length > 0 ? newPaints : undefined, protege: mate && together ? { name: mate.name, position: mate.position, isBest: together.isBest } : undefined };
  const unlocked = withAchievements(next);
  const fullRecord: RaceResultRecord = { ...withRival, newAchievements: unlocked.ids, newLegacy: unlocked.legacy, newRank: unlocked.rank, challengeSteps: unlocked.steps, challengeMoves: challengeMoves(before, unlocked.career) };
  next = addNews(unlocked.career, raceNews(before, after.rival === rival ? after : { ...after, rival }, stage, results, fullRecord));
  return {
    record: fullRecord,
    career: { ...next, history: [fullRecord, ...next.history.slice(1)] },
  };
}

/** Every regular goal met raises the bar, fewer than half met lowers it. */
function nextDemandLevel(level: number, met: boolean[]): number {
  if (met.length === 0) return level;
  const done = met.filter(Boolean).length;
  const step = done === met.length ? 1 : done < met.length / 2 ? -1 : 0;
  return Math.max(0, Math.min(MAX_DEMAND, level + step));
}

export interface SeasonReview {
  entry: SeasonHistoryEntry;
  goals: { goal: SeasonGoal; met: boolean }[];
  rewardSp: number;
  rewardCash: number;
  rewardRep: number;
  trustDelta: number;
  nextTier: TeamTier;
  promoted: boolean;
  /** What the team will ask of him next year at the same level of racing. */
  nextDemand: number;
}

/** The season as it stands. Goal rewards are paid when the next season starts, so this can be shown any time. */
export function buildSeasonReview(career: CareerState): SeasonReview {
  const goals = career.seasonGoals.map((goal) => ({ goal, met: isGoalMet(goal, career) }));
  const met = goals.filter((g) => g.met);
  const judged = goals.filter((g) => g.met || !g.goal.isExtra);
  const sum = (f: (g: SeasonGoal) => number) => met.reduce((s, g) => s + f(g.goal), 0);
  const rewardRep = sum((g) => g.rewardRep);
  const results = Object.values(career.calendarResults);
  const reputation = career.reputation + rewardRep;
  const nextTier = getNextSeasonTier({ reputation, seasonTier: career.seasonTier });
  return {
    entry: {
      seasonNumber: career.seasonNumber,
      year: 2025 + career.seasonNumber,
      tier: career.seasonTier,
      teamId: getTeamById(career.teamId).id,
      role: career.role,
      rank: getSeasonRank(career),
      points: Object.values(career.seasonStandings).find((s) => s.isPlayer)?.points ?? 0,
      races: results.length,
      wins: results.filter((r) => r.position === 1).length,
      podiums: results.filter((r) => r.position <= 3).length,
      top10s: results.filter((r) => r.position <= 10).length,
      goalsMet: met.length,
      goalsTotal: judged.length,
      reputation,
      reputationGained: Math.max(0, reputation - career.seasonStartReputation),
    },
    goals,
    rewardSp: sum((g) => g.rewardSp),
    rewardCash: sum((g) => g.rewardCash),
    rewardRep,
    trustDelta: judged.length > 0 ? Math.round((met.length / judged.length - 0.5) * 20) : 0,
    nextTier,
    promoted: nextTier !== career.seasonTier,
    nextDemand: nextDemandLevel(career.demandLevel, goals.filter((g) => !g.goal.isExtra).map((g) => g.met)),
  };
}

/** Pays the season goals and files the season in the palmares, and tells which long goals and which rank that brought. */
export function closeSeason(finished: CareerState): { career: CareerState; review: SeasonReview; legacy: string[]; rank?: number } {
  const career = closeProject(finished);
  const review = buildSeasonReview(career);
  const { entry } = review;
  if (entry.races === 0) return { career, review, legacy: [] };
  const paid: CareerState = {
    ...career,
    skillPoints: career.skillPoints + review.rewardSp,
    cash: career.cash + review.rewardCash,
    reputation: career.reputation + review.rewardRep,
    managerTrust: Math.max(0, Math.min(100, career.managerTrust + review.trustDelta)),
    seasonHistory: [entry, ...career.seasonHistory],
  };
  const news = addNews(paid, [
    {
      kind: 'team',
      headline: SEASON_CLOSED[entry.seasonNumber % SEASON_CLOSED.length].text({
        year: entry.year, you: formatSurname(career.riderName), team: getTeamById(entry.teamId).shortName,
        met: entry.goalsTotal > 0 ? `${entry.goalsMet} of ${entry.goalsTotal} team goals met` : `${entry.races} races finished`,
      }),
      body: review.promoted ? `You can sign with a ${formatTierTeam(review.nextTier)} for ${entry.year + 1}.` : undefined,
    },
  ]);
  const { career: closed, legacy, rank } = withAchievements(news);
  return { career: closed, review, legacy, rank };
}

/**
 * How last season's goals change the offers: `payMult` on the race fee, and whether a leader role is on the table.
 * Neutral when there is no season to judge.
 */
export function goalReputation(career: Pick<CareerState, 'seasonHistory' | 'seasonNumber'>): {
  payMult: number;
  provenLeader: boolean;
  text: string | null;
} {
  const last = career.seasonHistory.find((s) => s.seasonNumber === career.seasonNumber - 1);
  if (!last || last.goalsTotal === 0) return { payMult: 1, provenLeader: false, text: null };
  const share = last.goalsMet / last.goalsTotal;
  if (share === 1) return { payMult: 1.15, provenLeader: true, text: 'You met every goal last season: race fees are 15% higher.' };
  if (share >= 0.5) return { payMult: 1.05, provenLeader: false, text: `You met ${last.goalsMet} of ${last.goalsTotal} goals last season: race fees are 5% higher.` };
  if (share > 0) return { payMult: 1, provenLeader: false, text: `You met ${last.goalsMet} of ${last.goalsTotal} goals last season: standard race fees.` };
  return { payMult: 0.92, provenLeader: false, text: 'You met none of the goals last season: race fees are 8% lower.' };
}

export function newSeasonGoals(career: CareerState): SeasonGoal[] {
  const goals = generateSeasonGoals(career, { ...getTeamById(career.teamId), tier: career.seasonTier }, career.role);
  return career.teamId && isProjectOpen(career, career.teamId) ? besideProject(goals) : goals;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Fills the fields added with season goals and palmares. Older saves get them rebuilt from what they do store. */
export function migrateCareerDepth(career: CareerState, saved: Partial<CareerState>): CareerState {
  const { history, workoutLogs } = career;
  const seasonRaces = Object.keys(career.calendarResults).length;

  let personalBests = isObject(saved.personalBests) ? (saved.personalBests as CareerState['personalBests']) : null;
  if (!personalBests) {
    personalBests = {};
    for (const h of [...history].reverse()) personalBests = updatePersonalBests(personalBests, h).bests;
  }

  const terrain = new Set<string>();
  for (const h of history) {
    if (h.position > 10) continue;
    const tier = h.tier ?? 'continental';
    const ev = raceOf(tier, h) ?? getSeasonCalendar(tier, 0).find((e) => e.id === h.stageId);
    terrain.add(courseKind(ev ? { format: ev.format, biome: getStageById(ev.baseStageId).biome } : getStageById(h.stageId)));
  }

  const ridden = history.reduce((s, h) => s + ((h.avgSpeedKmh ?? 0) * h.timeSec) / 3600, 0);
  const next: CareerState = {
    ...career,
    personalBests,
    raceRecords: isObject(saved.raceRecords) ? career.raceRecords : recordsFromHistory(history),
    totals: isObject(saved.totals)
      ? { ...EMPTY_TOTALS, ...saved.totals, raceKm: saved.totals.raceKm ?? ridden }
      : {
          ...EMPTY_TOTALS,
          raceKm: ridden,
          races: history.length,
          workouts: workoutLogs.length,
          objectives: history.reduce((s, h) => s + (h.objectivesCompleted?.length ?? 0), 0),
          workKj: history.reduce((s, h) => s + (h.workKj ?? 0), 0),
          tours: career.miniTour && !career.miniTour.active ? 1 : 0,
          terrainTop10s: [...terrain],
        },
    seasonStartReputation:
      typeof saved.seasonStartReputation === 'number'
        ? saved.seasonStartReputation
        : Math.max(0, career.reputation - history.slice(0, seasonRaces).reduce((s, h) => s + (h.earnedRep ?? 0), 0)),
    seasonHistory: Array.isArray(saved.seasonHistory) ? saved.seasonHistory : [],
    achievements: isObject(saved.achievements) ? (saved.achievements as CareerState['achievements']) : {},
    rival: isObject(saved.rival) ? (saved.rival as unknown as CareerState['rival']) : null,
    news: Array.isArray(saved.news) ? saved.news : [],
    // Someone who has raced before does not need the introduction
    seenTips: Array.isArray(saved.seenTips) ? saved.seenTips : history.length > 0 ? ['condition', 'radio'] : [],
    seasonGoals: Array.isArray(saved.seasonGoals) ? career.seasonGoals : [],
  };
  // A season under way before goals existed gets them now, unless it is already over
  if (!Array.isArray(saved.seasonGoals) && next.contract && !next.seasonCompleted) {
    next.seasonGoals = newSeasonGoals(next);
  }
  // A rider from another level of racing is no rival any more
  next.rival = next.contract ? rivalForSeason(next) : next.rival;
  // Milestones reached before they were counted are marked quietly, without news
  next.rankTold = typeof saved.rankTold === 'number' ? saved.rankTold : rankLevel(next);
  // Long goals count from the records there are, so an old save starts with what it has already done
  next.legacy = readLegacy(saved.legacy);
  next.winWays = Array.isArray(saved.winWays) ? saved.winWays : winWaysOf(history);
  next.title = LEGACY_GOALS.some((g) => g.id === saved.title && next.legacy[g.id]?.season) ? saved.title! : null;
  return payLegacy(unlockAchievements(next).career).career;
}
