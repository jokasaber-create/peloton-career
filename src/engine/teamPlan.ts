import type { LiveRiderSimState } from '../types/game';

/**
 * What each team wants today, from the riders it brought: the best finishers' teams keep the race together, the others
 * need a break to win anything. Drawn once per race with some luck in it, so the same field does not repeat itself.
 */
export type TeamWish = 'finish' | 'free' | 'break';

export interface TeamPlan {
  wish: TeamWish;
  /** Rider they work for, as an index into the start list. */
  captain: number;
  /** Counts as this many attacks already made: high means they keep still. */
  attackBias: number;
  /** Weight in the draw for who closes a move down. */
  closeWeight: number;
}

const ATTACK_BIAS: Record<TeamWish, number> = { finish: 2.4, free: 0, break: -0.9 };
const CLOSE_WEIGHT: Record<TeamWish, number> = { finish: 5, free: 1, break: 0.35 };
/** Luck in who feels like the favourite, in rating points. */
const LUCK = 4;
/** The player's team mostly waits for orders. */
const OWN_TEAM_BIAS = 0.8;

export function drawTeamPlans(
  riders: readonly LiveRiderSimState[],
  teamIds: readonly string[],
  playerTeamIdx: number,
  finishSkill: (r: LiveRiderSimState) => number,
  leaderIdx: number,
  rng: () => number
): TeamPlan[] {
  const captain = teamIds.map((id) => {
    let best = -1;
    for (let i = 0; i < riders.length; i++) {
      if (riders[i].teamId === id && !riders[i].isPlayer && (best < 0 || finishSkill(riders[i]) > finishSkill(riders[best]))) best = i;
    }
    return leaderIdx >= 0 && riders[leaderIdx].teamId === id && !riders[leaderIdx].isPlayer ? leaderIdx : best;
  });
  const rivals = teamIds
    .map((_, t) => ({ t, score: captain[t] < 0 ? 0 : finishSkill(riders[captain[t]]) + rng() * LUCK + (captain[t] === leaderIdx ? 100 : 0) }))
    .filter(({ t }) => t !== playerTeamIdx)
    .sort((a, b) => b.score - a.score);
  // Or it has the lead of the tour to look after
  const ownBias = leaderIdx >= 0 && riders[leaderIdx].isPlayer ? ATTACK_BIAS.finish : OWN_TEAM_BIAS;
  const plans: TeamPlan[] = teamIds.map((_, t) => ({ wish: 'free', captain: captain[t], attackBias: ownBias, closeWeight: 0 }));
  const breakFrom = Math.ceil(rivals.length / 2);
  rivals.forEach(({ t }, k) => {
    const wish: TeamWish = k < 2 ? 'finish' : k >= breakFrom ? 'break' : 'free';
    plans[t] = { wish, captain: captain[t], attackBias: ATTACK_BIAS[wish], closeWeight: CLOSE_WEIGHT[wish] };
  });
  return plans;
}
