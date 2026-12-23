import { CoachObjective, LiveRiderSimState, RiderRole, StageDefinition, TeamTier } from '../types/game';
import { getRiderById } from '../data/teamsAndRiders';

function tierScaleRewards(tier: TeamTier): number {
  if (tier === 'worldtour') return 2.4;
  if (tier === 'proteam') return 1.55;
  return 1.0;
}

export function generateStageObjectives(
  stage: StageDefinition,
  role: RiderRole,
  playerTeamId: string | null,
  availableRivals: LiveRiderSimState[]
): CoachObjective[] {
  const mult = tierScaleRewards(stage.tier);
  const objectives: CoachObjective[] = [];

  if (stage.format === 'tt') {
    const targetTop = stage.tier === 'worldtour' ? 12 : stage.tier === 'proteam' ? 8 : 5;
    objectives.push({
      id: `obj-primary-${stage.id}`,
      kind: 'primary',
      type: 'finish_top',
      title: `Finish Top ${targetTop}`,
      description: `Pace evenly and lock into the top ${targetTop} at the timing arch.`,
      targetValue: targetTop,
      rewardSp: Math.round(10 * mult),
      rewardCash: Math.round(450 * mult),
      rewardRep: Math.round(28 * mult),
      progress: 0,
      completed: false,
    });
    const rival = availableRivals.find((r) => !r.isPlayer && r.isStar) ?? availableRivals.find((r) => !r.isPlayer);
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
        rewardCash: Math.round(350 * mult),
        rewardRep: Math.round(20 * mult),
        progress: 0,
        completed: false,
      });
    }
    return objectives;
  }

  // Road race Primary Objective
  const primaryTop =
    stage.biome === 'alpine'
      ? stage.tier === 'worldtour' ? 12 : 8
      : stage.tier === 'worldtour'
      ? 10
      : stage.tier === 'proteam'
      ? 8
      : role === 'leader' ? 5 : 10;

  objectives.push({
    id: `obj-primary-${stage.id}`,
    kind: 'primary',
    type: 'finish_top',
    title: `Finish Top ${primaryTop}`,
    description:
      primaryTop <= 5
        ? `Team orders: deliver a sharp Top ${primaryTop} result on ${stage.name}.`
        : `Stay near the front and fight into the Top ${primaryTop} against a tough ${stage.tier} field.`,
    targetValue: primaryTop,
    rewardSp: Math.round(12 * mult),
    rewardCash: Math.round(520 * mult),
    rewardRep: Math.round(34 * mult),
    progress: 0,
    completed: false,
  });

  // Bonus Objective tailored to stage profile
  const komLine = stage.lines.find((l) => l.type === 'kom');
  const sprintLine = stage.lines.find((l) => l.type === 'sprint');

  if (komLine) {
    objectives.push({
      id: `obj-bonus-${stage.id}`,
      kind: 'bonus',
      type: 'kom_top',
      title: `Top 5 at ${komLine.label}`,
      description: `Score mountain points by cresting ${komLine.label} in the top 5.`,
      targetValue: 5,
      rewardSp: Math.round(8 * mult),
      rewardCash: Math.round(320 * mult),
      rewardRep: Math.round(22 * mult),
      progress: 0,
      completed: false,
    });
  } else if (sprintLine) {
    objectives.push({
      id: `obj-bonus-${stage.id}`,
      kind: 'bonus',
      type: 'sprint_top',
      title: `Top 5 at ${sprintLine.label}`,
      description: `Contest the intermediate sprint points line and cross in the top 5.`,
      targetValue: 5,
      rewardSp: Math.round(8 * mult),
      rewardCash: Math.round(320 * mult),
      rewardRep: Math.round(22 * mult),
      progress: 0,
      completed: false,
    });
  } else {
    const rival =
      availableRivals.find((r) => !r.isPlayer && r.teamId !== playerTeamId && r.isStar) ??
      availableRivals.find((r) => !r.isPlayer && r.teamId !== playerTeamId);
    const info = rival ? getRiderById(rival.id) : undefined;
    objectives.push({
      id: `obj-bonus-${stage.id}`,
      kind: 'bonus',
      type: 'breakaway_time',
      title: 'Hold Breakaway 90s',
      description: info
        ? `Put ${info.name}'s team under pressure by riding off the front for 90 seconds.`
        : 'Spend 90 seconds clear ahead of the main peloton to showcase the jersey.',
      targetValue: 90,
      rewardSp: Math.round(7 * mult),
      rewardCash: Math.round(300 * mult),
      rewardRep: Math.round(18 * mult),
      progress: 0,
      completed: false,
    });
  }

  return objectives;
}

export function evaluateObjectives(
  objectives: CoachObjective[],
  player: LiveRiderSimState,
  allRiders: LiveRiderSimState[],
  finished: boolean,
  komBestRank: number | null,
  sprintBestRank: number | null
): CoachObjective[] {
  return objectives.map((obj) => {
    const next = { ...obj };
    if (obj.type === 'finish_top') {
      next.progress = Math.max(0, Math.min(1, 1 - (player.position - obj.targetValue) / 25));
      if (player.position <= obj.targetValue) next.progress = 1;
      next.completed = finished && player.position <= obj.targetValue;
      next.currentDisplay = `P${player.position} / Top ${obj.targetValue}`;
    } else if (obj.type === 'beat_rival') {
      const rival = allRiders.find((r) => r.id === obj.rivalId);
      if (rival) {
        const ahead = player.distanceM >= rival.distanceM;
        next.progress = ahead ? 1 : Math.max(0, 1 - (rival.distanceM - player.distanceM) / 400);
        next.completed = finished && player.position < rival.position;
        next.currentDisplay = ahead ? 'Ahead' : `${Math.round(rival.distanceM - player.distanceM)} m behind`;
      }
    } else if (obj.type === 'kom_top') {
      if (komBestRank !== null) {
        next.completed = komBestRank <= obj.targetValue;
        next.progress = next.completed ? 1 : 0.3;
        next.currentDisplay = `Crossed P${komBestRank}`;
      } else {
        next.currentDisplay = 'Upcoming';
      }
    } else if (obj.type === 'sprint_top') {
      if (sprintBestRank !== null) {
        next.completed = sprintBestRank <= obj.targetValue;
        next.progress = next.completed ? 1 : 0.3;
        next.currentDisplay = `Crossed P${sprintBestRank}`;
      } else {
        next.currentDisplay = 'Upcoming';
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
