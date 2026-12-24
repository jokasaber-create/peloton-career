import { CareerState, CoachObjective, LiveRiderSimState, RiderRole, StageDefinition, TeamTier } from '../types/game';
import { getStageHazards } from '../data/stages';
import { getRiderById } from '../data/teamsAndRiders';
import { selectStartListEntries } from './pelotonAI';

type ObjectiveRival = Pick<
  LiveRiderSimState,
  'id' | 'name' | 'teamId' | 'teamCode' | 'isPlayer' | 'isTeammate' | 'isStar' | 'ratings'
>;

/** The objectives the rider will race for. Every screen that shows them must get them from here. */
export function planStageObjectives(
  stage: StageDefinition,
  career: Pick<CareerState, 'role' | 'teamId'>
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
  return generateStageObjectives(stage, career.role, career.teamId, rivals);
}

function tierScaleRewards(tier: TeamTier): number {
  if (tier === 'worldtour') return 2.4;
  if (tier === 'proteam') return 1.55;
  return 1.0;
}

/** What a good day looks like at each level: the fields get deeper, so the same ride brings a lower place. */
const TT_TOP: Record<TeamTier, number> = { continental: 8, proteam: 12, worldtour: 15 };
const FINISH_TOP: Record<TeamTier, { free: number; leader: number; leaderAlpine: number }> = {
  continental: { free: 10, leader: 6, leaderAlpine: 10 },
  proteam: { free: 12, leader: 8, leaderAlpine: 10 },
  worldtour: { free: 15, leader: 10, leaderAlpine: 12 },
};
/** From this many cobbled sectors on the stones decide the race, not an intermediate sprint. */
const DECISIVE_PAVE_SECTORS = 3;

export function generateStageObjectives(
  stage: StageDefinition,
  role: RiderRole,
  playerTeamId: string | null,
  availableRivals: ObjectiveRival[]
): CoachObjective[] {
  const mult = tierScaleRewards(stage.tier);
  const objectives: CoachObjective[] = [];

  if (stage.format === 'tt') {
    const targetTop = TT_TOP[stage.tier];
    objectives.push({
      id: `obj-primary-${stage.id}`,
      kind: 'primary',
      type: 'finish_top',
      title: `Finish Top ${targetTop}`,
      description: `Pace evenly and lock into the top ${targetTop} at the timing arch.`,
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
        description: `Out-pace ${rival.name} (${rival.teamCode}) across the time trial.`,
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
    objectives.push({
      id: `obj-bonus-${stage.id}`,
      kind: 'bonus',
      type: 'kom_top',
      title: `Top 5 at ${komLine.label}`,
      description: `Score mountain points by cresting ${komLine.label} in the top 5.`,
      targetValue: 5,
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
      description: 'Stay within 12 m of your team leader past halfway to shield them from wind.',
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
    playerInBreakSec?: number;
    /** The break is back in the bunch, as opposed to close to it. */
    isCaught?: boolean;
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
          ? 'Beaten'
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
      } else if (inBreakSec > 0) {
        next.progress = inBreakSec / BREAK_RIDE_SEC;
        next.currentDisplay = 'In the break';
      } else if (!breakawayContext || !breakawayContext.formed) {
        // No break ever got clear, so there was nothing to bring back
        next.completed = finished;
        next.progress = finished ? 1 : 0;
        next.currentDisplay = finished ? 'No break got away' : 'No break yet';
      } else {
        const bestGap = Math.min(breakawayContext.currentGapSec, breakawayContext.minGapAfterFormedSec);
        if (bestGap <= obj.targetValue) {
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
        next.currentDisplay = cap ? `${Math.round(Math.abs(player.distanceM - cap.distanceM))}m away` : 'Ride steady';
      }
    } else if (obj.type === 'breakaway_time') {
      const t = player.breakawayTimeSec ?? 0;
      next.progress = Math.min(1, t / obj.targetValue);
      next.completed = t >= obj.targetValue;
      next.currentDisplay = `${Math.floor(t)}s / ${obj.targetValue}s`;
    }
    return next;
  });
}
