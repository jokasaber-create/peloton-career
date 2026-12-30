import { CoachObjective, LiveRiderSimState, RiderRole, StageDefinition, TeamTier } from '../types/game';
import { DISTANCE_SCALE_META, getDistanceScaleFactor, getStageHazards } from '../data/stages';
import { getRiderById } from '../data/teamsAndRiders';
import { selectStartListEntries } from './startList';
import { komTarget, planVariedObjectives, TaskCareer, TT_TOP } from './raceTasks';

type ObjectiveRival = Pick<
  LiveRiderSimState,
  'id' | 'name' | 'teamId' | 'teamCode' | 'isPlayer' | 'isTeammate' | 'isStar' | 'ratings'
>;

/** The objectives the rider will race for. Every screen that shows them must get them from here. */
export function planStageObjectives(
  stage: StageDefinition,
  career: TaskCareer
): CoachObjective[] {
  const rivals = selectStartListEntries(stage, career.teamId).map(({ team, rider, isTeammate }) => ({
    id: rider.id,
    name: rider.name,
    teamId: team.id,
    teamCode: team.code,
    isPlayer: false,
    isTeammate,
    isStar: Boolean(rider.isStar),
    ratings: rider.ratings,
  }));
  const factor = getDistanceScaleFactor(career.distanceScale ?? 'long');
  // Inside a season the coach varies the jobs from race to race; without one there is only the standard plan
  if (career.seasonNumber !== undefined) return planVariedObjectives(stage, career, rivals, factor);
  return generateStageObjectives(stage, career.role, career.teamId, rivals, factor);
}

function tierScaleRewards(tier: TeamTier): number {
  if (tier === 'worldtour') return 2.4;
  if (tier === 'proteam') return 1.55;
  return 1.0;
}

/** What a good day looks like at each level: the fields get deeper, so the same ride brings a lower place. */
const FINISH_TOP: Record<TeamTier, { free: number; leader: number; leaderAlpine: number }> = {
  continental: { free: 10, leader: 6, leaderAlpine: 10 },
  proteam: { free: 12, leader: 8, leaderAlpine: 10 },
  worldtour: { free: 15, leader: 10, leaderAlpine: 12 },
};
/** From this many cobbled sectors on the stones decide the race, not an intermediate sprint. */
const DECISIVE_PAVE_SECTORS = 3;

/** Roughly how fast the bunch rides, to turn a course length into a share of the race in seconds. */
const BUNCH_SPEED_MS = 11;
/** Riding this much of a race on the front, or in front of the bunch, is a job done. Faster bunches leave less room there. */
const PULL_SHARE: Record<TeamTier, number> = { continental: 0.14, proteam: 0.12, worldtour: 0.07 };
const AWAY_SHARE = 0.12;
const shareSec = (totalM: number, share: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(((totalM / BUNCH_SPEED_MS) * share) / 10) * 10));

type Task = Pick<CoachObjective, 'type' | 'title' | 'description' | 'targetValue' | 'currentDisplay'> &
  Partial<Pick<CoachObjective, 'rivalId' | 'rivalName'>>;

/** What the coach asks of a rider with a specialist job, or null when the job has no say in this race. */
function jobObjectives(
  stage: StageDefinition,
  role: RiderRole,
  startList: ObjectiveRival[],
  distanceFactor: number
): CoachObjective[] | null {
  if (stage.format === 'tt') return null;
  if (role !== 'domestique' && role !== 'sprinter' && role !== 'climber' && role !== 'breakaway') return null;

  const totalM = stage.baseDistanceKm * 1000 * distanceFactor;
  const tops = FINISH_TOP[stage.tier];
  const kom = stage.lines.find((l) => l.type === 'kom');
  const sprint = stage.lines.find((l) => l.type === 'sprint');
  const mates = startList.filter((r) => r.isTeammate);
  const isSummit = stage.biome === 'alpine';
  // The captain of the day is the teammate this course suits best
  const terrain = isSummit ? 'mountain' : stage.biome === 'hills' ? 'hills' : 'flat';
  const captain = mates.reduce<ObjectiveRival | undefined>((best, r) => (!best || r.ratings[terrain] > best.ratings[terrain] ? r : best), undefined);
  const isHilly = isSummit || stage.biome === 'hills' || stage.profile !== undefined;

  const finish = (n: number, description: string): Task => ({
    type: 'finish_top', title: `Finish Top ${n}`, description, targetValue: n, currentDisplay: `Target Top ${n}`,
  });
  const sprintTop = (n: number): Task | null =>
    sprint
      ? { type: 'sprint_top', title: `Top ${n} at ${sprint.label}`, description: `Move up in time and cross ${sprint.label} in the first ${n}.`, targetValue: n, currentDisplay: `Target Top ${n}` }
      : null;
  const komTop = (n: number): Task | null =>
    kom
      ? { type: 'kom_top', title: `Top ${n} at ${kom.label}`, description: `Be among the first ${n} over ${kom.label}.`, targetValue: n, currentDisplay: 'Upcoming' }
      : null;
  const stay = (pct: number): Task | null =>
    captain
      ? {
          type: 'protect_captain', title: `Stay with ${captain.name}`,
          description: `Be within 18 m of your captain with ${pct}% of the race done, or at any point after that.`,
          targetValue: pct, rivalId: captain.id, rivalName: captain.name, currentDisplay: 'Stay close',
        }
      : null;
  const pull = (): Task => {
    const sec = shareSec(totalM, PULL_SHARE[stage.tier], 20, 180);
    return { type: 'pull_front', title: `Pull on the front for ${sec} s`, description: `Take the wind at the head of the bunch for ${sec} seconds in all. It does not have to be in one go.`, targetValue: sec, currentDisplay: `0 of ${sec} s` };
  };
  const away = (): Task => {
    const sec = shareSec(totalM, AWAY_SHARE, 30, 180);
    return { type: 'breakaway_time', title: `Ride ${sec} s in front of the bunch`, description: `Go with an attack or make your own, and stay clear of the bunch for ${sec} seconds in all.`, targetValue: sec, currentDisplay: `0 of ${sec} s` };
  };
  const chase = (): Task => ({
    type: 'chase_breakaway', title: 'Catch the break or ride in it',
    description: 'Once a break is let go, help bring it back under 10 seconds, or ride in it yourself for a minute.',
    targetValue: 10, currentDisplay: 'Waiting for break',
  });
  const teamTop = (n: number): Task => ({
    type: 'team_top', title: `Get a teammate in the Top ${n}`, description: `Any of your teammates finishing in the first ${n} counts.`, targetValue: n, currentDisplay: `Target Top ${n}`,
  });

  let main: Task;
  let extra: Task;
  if (role === 'domestique') {
    main = isSummit ? stay(50) ?? pull() : stage.profile === 'rolling' ? chase() : stage.biome === 'hills' ? stay(75) ?? pull() : pull();
    extra = teamTop(isHilly && stage.tier === 'continental' ? tops.free : tops.leader);
  } else if (role === 'sprinter') {
    if (isSummit) {
      main = sprintTop(8) ?? stay(40) ?? pull();
      extra = main.type === 'sprint_top' ? stay(40) ?? pull() : pull();
    } else if (isHilly) {
      main = sprintTop(6) ?? finish(tops.free, `Get over the climbs with the group and use your sprint for a place in the first ${tops.free}.`);
      extra = main.type === 'sprint_top' ? finish(tops.free, `Get over the climbs with the group and use your sprint at the end.`) : pull();
    } else {
      main = finish(tops.leader, `This is your kind of finish. Save your legs in the draft and sprint into the first ${tops.leader}.`);
      extra = sprintTop(6) ?? pull();
    }
  } else if (role === 'climber') {
    if (isSummit) {
      main = finish(tops.leaderAlpine, `This is your day. Ride your own pace on the last climb and finish in the first ${tops.leaderAlpine}.`);
      extra = komTop(komTarget(stage, true, distanceFactor)) ?? stay(50) ?? pull();
    } else if (isHilly) {
      main = komTop(komTarget(stage, true, distanceFactor)) ?? finish(tops.free, `Use the climbs to stay with the best and finish in the first ${tops.free}.`);
      extra = main.type === 'kom_top' ? finish(tops.free, 'Use the climbs to stay with the best to the finish.') : stay(75) ?? pull();
    } else {
      main = stay(75) ?? pull();
      extra = pull();
    }
  } else {
    main = away();
    extra = (isHilly ? komTop(komTarget(stage, true, distanceFactor)) : sprintTop(5)) ?? sprintTop(5) ?? finish(tops.free, 'If the break stays away, finish it off.');
  }

  // Keep captain/result races clearly separated from helper pulling jobs.
  if (
    (main.type === 'finish_top' || main.type === 'sprint_top' || main.type === 'kom_top') &&
    extra.type === 'pull_front'
  ) {
    extra = stay(60) ?? chase();
  }

  const mult = tierScaleRewards(stage.tier);
  const reward = (sp: number, cash: number, rep: number) => ({
    rewardSp: Math.round(sp * mult), rewardCash: Math.round(cash * mult), rewardRep: Math.round(rep * mult), progress: 0, completed: false,
  });
  return [
    { id: `obj-primary-${stage.id}`, kind: 'primary', ...main, ...reward(12, 520, 34) },
    { id: `obj-bonus-${stage.id}`, kind: 'bonus', ...extra, ...reward(9, 340, 22) },
  ];
}

export function generateStageObjectives(
  stage: StageDefinition,
  role: RiderRole,
  playerTeamId: string | null,
  availableRivals: ObjectiveRival[],
  distanceFactor = DISTANCE_SCALE_META.long.factor
): CoachObjective[] {
  const job = jobObjectives(stage, role, availableRivals, distanceFactor);
  if (job) return job;
  const mult = tierScaleRewards(stage.tier);
  const objectives: CoachObjective[] = [];

  if (stage.format === 'tt') {
    const targetTop = TT_TOP[stage.tier];
    objectives.push({
      id: `obj-primary-${stage.id}`,
      kind: 'primary',
      type: 'finish_top',
      title: `Finish Top ${targetTop}`,
      description: `Ride an even pace. Your time has to be among the ${targetTop} best.`,
      targetValue: targetTop,
      rewardSp: Math.round(11 * mult),
      rewardCash: Math.round(480 * mult),
      rewardRep: Math.round(30 * mult),
      progress: 0,
      completed: false,
      currentDisplay: `Target Top ${targetTop}`,
    });
    // Strongest featured time trialist on the start list
    const opponents = availableRivals.filter((r) => !r.isPlayer && r.teamId !== playerTeamId);
    const featured = opponents.filter((r) => stage.featuredRivals.includes(r.id));
    const rival = [...(featured.length > 0 ? featured : opponents)].sort((a, b) => b.ratings.tt - a.ratings.tt)[0];
    if (rival) {
      objectives.push({
        id: `obj-bonus-${stage.id}`,
        kind: 'bonus',
        type: 'beat_rival',
        title: `Beat ${rival.name}`,
        description: `Set a better time than ${rival.name} (${rival.teamCode}).`,
        targetValue: 1,
        rivalId: rival.id,
        rivalName: rival.name,
        rewardSp: Math.round(8 * mult),
        rewardCash: Math.round(340 * mult),
        rewardRep: Math.round(22 * mult),
        progress: 0,
        completed: false,
        currentDisplay: 'Upcoming',
      });
    }
    return objectives;
  }

  // Primary Objective per stage profile
  const komLine = stage.lines.find((l) => l.type === 'kom');
  const sprintLine = stage.lines.find((l) => l.type === 'sprint');

  const hazards = getStageHazards(stage);
  const isSelective = hazards.hasCrosswind || hazards.pave.length >= DECISIVE_PAVE_SECTORS;
  const isRolling = stage.profile === 'rolling';
  const sprintTarget = role === 'leader' ? 6 : 10;
  const pushChaseBonus = () => {
    objectives.push({
      id: `obj-bonus-${stage.id}`,
      kind: 'bonus',
      type: 'chase_breakaway',
      title: 'Catch the break or ride in it',
      description: 'Once a break is let go, help bring it back under 10 seconds, or ride in it yourself for a minute.',
      targetValue: 10,
      rewardSp: Math.round(9 * mult),
      rewardCash: Math.round(360 * mult),
      rewardRep: Math.round(24 * mult),
      progress: 0,
      completed: false,
      currentDisplay: 'Waiting for break',
    });
  };

  if (sprintLine && stage.biome !== 'alpine' && !isSelective && !isRolling) {
    objectives.push({
      id: `obj-primary-${stage.id}`,
      kind: 'primary',
      type: 'sprint_top',
      title: `Top ${sprintTarget} in the Sprint`,
      description: `Hold your position in the draft and finish Top ${sprintTarget} at ${sprintLine.label}.`,
      targetValue: sprintTarget,
      rewardSp: Math.round(12 * mult),
      rewardCash: Math.round(520 * mult),
      rewardRep: Math.round(34 * mult),
      progress: 0,
      completed: false,
      currentDisplay: `Target Top ${sprintTarget}`,
    });
    pushChaseBonus();
    return objectives;
  }

  // Hill / Alpine / Road finish Primary
  const tops = FINISH_TOP[stage.tier];
  const primaryTop = role !== 'leader' ? tops.free : stage.biome === 'alpine' ? tops.leaderAlpine : tops.leader;

  objectives.push({
    id: `obj-primary-${stage.id}`,
    kind: 'primary',
    type: 'finish_top',
    title: `Finish Top ${primaryTop}`,
    description:
      isSelective
        ? `Be in the front group when the race splits, and finish in the Top ${primaryTop}.`
        : isRolling
        ? `Go with the right move or save yourself for the finish, and make the Top ${primaryTop}.`
        : primaryTop <= 6
        ? `Team orders: deliver a sharp Top ${primaryTop} finish on ${stage.name}.`
        : `Stay sheltered in the peloton draft and fight into the Top ${primaryTop}.`,
    targetValue: primaryTop,
    rewardSp: Math.round(12 * mult),
    rewardCash: Math.round(520 * mult),
    rewardRep: Math.round(34 * mult),
    progress: 0,
    completed: false,
    currentDisplay: `Target Top ${primaryTop}`,
  });

  if (isRolling) {
    pushChaseBonus();
  } else if (isSelective && sprintLine) {
    objectives.push({
      id: `obj-bonus-${stage.id}`,
      kind: 'bonus',
      type: 'sprint_top',
      title: `Top ${sprintTarget} at ${sprintLine.label}`,
      description: `Ride near the front and cross ${sprintLine.label} in the Top ${sprintTarget}.`,
      targetValue: sprintTarget,
      rewardSp: Math.round(9 * mult),
      rewardCash: Math.round(340 * mult),
      rewardRep: Math.round(22 * mult),
      progress: 0,
      completed: false,
      currentDisplay: `Target Top ${sprintTarget}`,
    });
  } else if (komLine) {
    const komTop = komTarget(stage, role === 'leader', distanceFactor);
    objectives.push({
      id: `obj-bonus-${stage.id}`,
      kind: 'bonus',
      type: 'kom_top',
      title: `Top ${komTop} at ${komLine.label}`,
      description: `Be among the first ${komTop} over ${komLine.label}.`,
      targetValue: komTop,
      rewardSp: Math.round(9 * mult),
      rewardCash: Math.round(340 * mult),
      rewardRep: Math.round(22 * mult),
      progress: 0,
      completed: false,
      currentDisplay: 'Upcoming',
    });
  } else {
    const captain =
      availableRivals.find((r) => r.isTeammate && r.isStar) ??
      availableRivals.find((r) => r.isTeammate);
    const info = captain ? getRiderById(captain.id) : undefined;
    objectives.push({
      id: `obj-bonus-${stage.id}`,
      kind: 'bonus',
      type: 'protect_captain',
      title: info ? `Protect ${info.name}` : 'Protect Team Leader',
      description: 'Stay within 18 m of your team leader past halfway to shield them from wind.',
      targetValue: 50,
      rivalId: captain?.id,
      rivalName: info?.name,
      rewardSp: Math.round(8 * mult),
      rewardCash: Math.round(310 * mult),
      rewardRep: Math.round(20 * mult),
      progress: 0,
      completed: false,
      currentDisplay: 'Stay close',
    });
  }

  return objectives;
}

/** Riding in the break this long does the same job for the team as bringing it back. */
const BREAK_RIDE_SEC = 60;

export function evaluateObjectives(
  objectives: CoachObjective[],
  player: LiveRiderSimState,
  allRiders: LiveRiderSimState[],
  finished: boolean,
  komBestRank: number | null,
  sprintBestRank: number | null,
  breakawayContext?: {
    formed: boolean;
    currentGapSec: number;
    minGapAfterFormedSec: number;
    /** The bunch has let them go and the coach has said so, even if the gap is still small */
    isAnnounced?: boolean;
    /** The rider was told of a break today, however small its lead stayed. */
    hasBeenTold?: boolean;
    playerInBreakSec?: number;
    /** The break is back in the bunch, as opposed to close to it. */
    isCaught?: boolean;
    /** Attacks the player has been part of, his own and others'. */
    movesJoined?: number;
    /** Seconds the player has pulled on the front while a break was away. */
    chaseWorkSec?: number;
    /** The player's average so far, in % of FTP. */
    avgPowerPct?: number;
    /** Metres behind the bunch, negative in front of it. */
    behindBunchM?: number;
  },
  progressPct = 0
): CoachObjective[] {
  return objectives.map((obj) => {
    const next = { ...obj };
    if (obj.type === 'finish_top') {
      next.progress = player.position <= obj.targetValue ? 1 : Math.max(0, 1 - (player.position - obj.targetValue) / 25);
      next.completed = finished && player.position <= obj.targetValue;
      next.currentDisplay = `P${player.position} / Top ${obj.targetValue}`;
    } else if (obj.type === 'beat_rival') {
      const rival = allRiders.find((r) => r.id === obj.rivalId);
      if (rival) {
        // Everyone who has finished sits at the same distance, so go by the classification from there
        const ahead = rival.finished ? player.position < rival.position : player.distanceM >= rival.distanceM;
        next.progress = ahead ? 1 : Math.max(0, 1 - (rival.distanceM - player.distanceM) / 400);
        next.completed = finished && player.position < rival.position;
        next.currentDisplay = ahead
          ? 'Ahead'
          : finished
          ? 'Finished ahead of you'
          : `${Math.round(rival.distanceM - player.distanceM)}m behind`;
      }
    } else if (obj.type === 'kom_top') {
      if (komBestRank !== null) {
        next.completed = komBestRank <= obj.targetValue;
        next.progress = next.completed ? 1 : 0.35;
        next.currentDisplay = `Crossed P${komBestRank}`;
      } else {
        next.currentDisplay = 'Upcoming';
      }
    } else if (obj.type === 'sprint_top') {
      if (sprintBestRank !== null) {
        next.completed = sprintBestRank <= obj.targetValue;
        next.progress = next.completed ? 1 : 0.35;
        next.currentDisplay = `Crossed P${sprintBestRank}`;
      } else {
        next.currentDisplay = `Now P${player.position}`;
      }
    } else if (obj.type === 'chase_breakaway') {
      const inBreakSec = breakawayContext?.playerInBreakSec ?? 0;
      if (obj.completed) {
        // Done is done, whatever the gap does afterwards
        if (breakawayContext?.isCaught && inBreakSec === 0) next.currentDisplay = 'Caught!';
      } else if (inBreakSec >= BREAK_RIDE_SEC) {
        next.completed = true;
        next.progress = 1;
        next.currentDisplay = 'In the break!';
      } else if (inBreakSec > 0 && !breakawayContext?.isCaught) {
        next.progress = inBreakSec / BREAK_RIDE_SEC;
        next.currentDisplay = 'In the break';
      } else if (!breakawayContext || !(breakawayContext.formed || (breakawayContext.hasBeenTold && obj.workSec))) {
        // No break ever got clear, so there was nothing to bring back
        next.completed = finished;
        next.progress = finished ? 1 : 0;
        next.currentDisplay = finished
          ? 'No break got away'
          : breakawayContext?.isAnnounced
          ? `Break has ${Math.max(1, Math.round(breakawayContext.currentGapSec))} s`
          : 'No break yet';
      } else {
        const bestGap = Math.min(breakawayContext.currentGapSec, breakawayContext.minGapAfterFormedSec);
        // The team may help, but somebody else's work is not the player's job done
        const work = breakawayContext.chaseWorkSec ?? Infinity;
        const owedSec = Math.max(0, (obj.workSec ?? 0) - work);
        if (bestGap <= obj.targetValue && owedSec > 0) {
          next.progress = Math.min(0.9, work / (obj.workSec ?? 1));
          next.currentDisplay = breakawayContext.isCaught ? `Caught, you pulled ${Math.floor(work)}/${obj.workSec} s` : `You pulled ${Math.floor(work)}/${obj.workSec} s`;
        } else if (bestGap <= obj.targetValue) {
          next.completed = true;
          next.progress = 1;
          next.currentDisplay = breakawayContext.isCaught ? 'Caught!' : `Under ${obj.targetValue}s`;
        } else {
          next.progress = Math.max(0.1, Math.min(0.95, 1 - (bestGap - obj.targetValue) / 22));
          next.currentDisplay = `Gap ${Math.round(breakawayContext.currentGapSec)}s → <${obj.targetValue}s`;
        }
      }
    } else if (obj.type === 'protect_captain') {
      const cap = allRiders.find((r) => r.id === obj.rivalId);
      if (cap && Math.abs(player.distanceM - cap.distanceM) <= 18) {
        next.progress = Math.min(1, progressPct / obj.targetValue);
        if (progressPct >= obj.targetValue) next.completed = true;
        next.currentDisplay = next.completed ? 'Done!' : `Shielding (${Math.round(Math.min(100, progressPct))}%)`;
      } else if (!next.completed) {
        next.currentDisplay = cap ? `${Math.round(Math.abs(player.distanceM - cap.distanceM))} m ${cap.distanceM > player.distanceM ? 'ahead' : 'behind'}` : 'Ride steady';
      }
    } else if (obj.type === 'breakaway_time') {
      const t = player.breakawayTimeSec ?? 0;
      next.progress = Math.min(1, t / obj.targetValue);
      next.completed = t >= obj.targetValue;
      const behindM = breakawayContext?.behindBunchM;
      if (next.completed) {
        next.currentDisplay = `${obj.targetValue} of ${obj.targetValue} s`;
      } else if (behindM !== undefined && behindM <= -14) {
        next.currentDisplay = `${Math.floor(t)} of ${obj.targetValue} s · Clear`;
      } else if (behindM !== undefined && behindM < 0) {
        const needM = Math.max(1, Math.ceil(14 + behindM));
        next.currentDisplay = `${Math.floor(t)} of ${obj.targetValue} s (+${needM} m to clear)`;
      } else {
        next.currentDisplay = `${Math.floor(t)} of ${obj.targetValue} s`;
      }
    } else if (obj.type === 'pull_front') {
      const t = player.frontTimeSec ?? 0;
      next.progress = Math.min(1, t / obj.targetValue);
      next.completed = t >= obj.targetValue;
      next.currentDisplay = `${Math.floor(Math.min(t, obj.targetValue))} of ${obj.targetValue} s`;
    } else if (obj.type === 'team_top') {
      let best = Infinity;
      for (const r of allRiders) if (r.isTeammate && r.position < best) best = r.position;
      if (best < Infinity) {
        next.progress = best <= obj.targetValue ? 1 : Math.max(0, 1 - (best - obj.targetValue) / 25);
        next.completed = finished && best <= obj.targetValue;
        next.currentDisplay = `Best P${best}`;
      }
    } else if (obj.type === 'finish_gap') {
      const gap = Math.max(0, player.gapToLeaderSec);
      next.progress = gap <= obj.targetValue ? 1 : Math.max(0, 1 - (gap - obj.targetValue) / 60);
      next.completed = finished && gap <= obj.targetValue;
      next.currentDisplay = `${Math.round(gap)} s / ${obj.targetValue} s`;
    } else if (obj.type === 'best_teammate') {
      let best = Infinity;
      for (const r of allRiders) if (r.isTeammate && r.position < best) best = r.position;
      const isBest = player.position < best;
      next.progress = isBest ? 1 : Math.max(0, 1 - (player.position - best) / 25);
      next.completed = finished && isBest;
      next.currentDisplay = isBest ? 'You are' : `Best is P${best}`;
    } else if (obj.type === 'join_attack') {
      const joined = Math.max(breakawayContext?.movesJoined ?? 0, (breakawayContext?.playerInBreakSec ?? 0) > 5 ? 1 : 0);
      next.completed = obj.completed || joined >= obj.targetValue;
      next.progress = next.completed ? 1 : 0;
      next.currentDisplay = next.completed ? 'Done!' : 'Not yet';
    } else if (obj.type === 'place_at') {
      if (!obj.isSettled) {
        const isIn = player.position <= obj.targetValue;
        next.progress = isIn ? 1 : Math.max(0, 1 - (player.position - obj.targetValue) / 25);
        next.currentDisplay = `Now P${player.position}`;
        if (progressPct >= (obj.atPct ?? 80)) {
          next.isSettled = true;
          next.completed = isIn;
          next.currentDisplay = isIn ? `Done, P${player.position}` : `Missed, P${player.position}`;
        }
      }
    } else if (obj.type === 'save_legs') {
      if (!obj.isSettled) {
        const avg = Math.round(breakawayContext?.avgPowerPct ?? 0);
        const isIn = avg <= obj.targetValue && (breakawayContext?.behindBunchM ?? 0) < 60;
        next.progress = isIn ? Math.min(1, progressPct / (obj.atPct ?? 40)) : 0.3;
        next.currentDisplay = `${avg}% / ${obj.targetValue}%`;
        if (progressPct >= (obj.atPct ?? 40)) {
          next.isSettled = true;
          next.completed = isIn;
          next.currentDisplay = isIn ? `Done, ${avg}%` : `Missed, ${avg}%`;
        }
      }
    }
    return next;
  });
}
