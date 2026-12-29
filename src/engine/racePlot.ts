import { PlotKind, StageDefinition, TeamTier } from '../types/game';

export type { PlotKind };

/**
 * What kind of day it is. Nobody is told, unless the team drove the course first: the plot only shifts how willing
 * the teams are, and the riders, the road and the player do the rest.
 */

export interface RacePlot {
  kind: PlotKind;
  /** Share of the race at which the bunch lets a break go. */
  settleAt: number;
  /** Riders in the move that is let go. */
  breakMin: number;
  breakMax: number;
  /** Gap the bunch gives, against the usual. */
  leash: number;
  /** -1 nobody wants to work, 1 everybody does. Null leaves it to chance. */
  chaseWill: number | null;
  /** Added to the pace of the chase behind a break the player is not in. */
  hunt: number;
  /** Shares of the race at which somebody tries late. */
  lateAt: number[];
  /** Pause between the attacks, against the usual. */
  pause: number;
  /** Eagerness of the climbers' teams, against the usual. */
  climbFire: number;
  /** The best climbers stay together until this share of the race. */
  groupUntil: number;
  /** Share of the race at which a strong group with favourites goes, null for a day without. */
  counterAt: number | null;
  /** One team rides the last climb so hard that nobody can attack. */
  isPacedToTheTop: boolean;
  /** Part of the race that is ridden hard, and in which the weakest at the back lose the bunch. */
  hardFrom: number;
  hardTo: number;
  /** A favourite is in the break, so nobody may let it go far. */
  isMarked: boolean;
  /** The race sleeps until this share of it, and then nobody sits still. 0 for a normal day. */
  wakeAt: number;
}

const WEIGHTS: Record<'flat' | 'hills' | 'summit', Record<PlotKind, number>> = {
  flat: { classic: 3, early_break: 1.5, nervous: 1.5, big_break: 1.2, controlled: 1.8, nobody_chases: 1.2, late_raid: 1.8, war: 0, strong_counter: 1.2, last_climb_pace: 0, hard_middle: 1, marked_break: 1, late_burst: 1.3 },
  hills: { classic: 2.5, early_break: 1.2, nervous: 1.5, big_break: 1.6, controlled: 0.8, nobody_chases: 1.2, late_raid: 1.8, war: 1.8, strong_counter: 1.4, last_climb_pace: 1.1, hard_middle: 1, marked_break: 1, late_burst: 0.9 },
  summit: { classic: 2.5, early_break: 1.5, nervous: 1, big_break: 1.5, controlled: 1.6, nobody_chases: 0.6, late_raid: 0.8, war: 2, strong_counter: 0.8, last_climb_pace: 1.6, hard_middle: 0.7, marked_break: 1, late_burst: 0.6 },
};
/** Stronger teams can carry out a plan, on the first level a race drifts along more often. */
const LEVEL_LEANS: Record<TeamTier, Partial<Record<PlotKind, number>>> = {
  continental: { last_climb_pace: 0.7, hard_middle: 0.8, late_burst: 1.3 },
  proteam: {},
  worldtour: { last_climb_pace: 1.3, hard_middle: 1.3, late_burst: 0.8, strong_counter: 1.2 },
};

export function groundOfStage(stage: StageDefinition): 'flat' | 'hills' | 'summit' {
  if (stage.biome === 'alpine') return 'summit';
  return stage.biome === 'hills' || stage.profile !== undefined ? 'hills' : 'flat';
}

/** The day in one plain sentence, for a rider who has seen the course. */
export const RECON_TEXT: Record<PlotKind, string> = {
  classic: 'Expect a small break and a steady chase behind it.',
  early_break: 'Expect a break in the first kilometres.',
  nervous: 'Expect a nervous bunch and many attacks.',
  big_break: 'Expect a big group to get away.',
  controlled: 'Expect a controlled race where no break gets far.',
  nobody_chases: 'Expect teams that do not want to chase, so a break can win.',
  late_raid: 'Expect attacks late in the race.',
  war: 'Expect hard attacks on the climbs.',
  strong_counter: 'Expect favourites to attack together late in the race.',
  last_climb_pace: 'Expect one team to set a very hard pace on the last climb.',
  hard_middle: 'Expect a hard middle part and a smaller bunch after it.',
  marked_break: 'Expect a favourite in the break and a bunch that keeps it close.',
  late_burst: 'Expect a slow start and a very fast last third.',
};

/** Whether a day like this can happen on this course at all. */
export const isPlotFor = (stage: StageDefinition, kind: PlotKind): boolean => (WEIGHTS[groundOfStage(stage)][kind] ?? 0) > 0;

export function drawPlotKind(stage: StageDefinition, rng: () => number): PlotKind {
  const lean = LEVEL_LEANS[stage.tier];
  const weights = { ...WEIGHTS[groundOfStage(stage)] };
  const kinds = Object.keys(weights) as PlotKind[];
  for (const k of kinds) weights[k] *= lean[k] ?? 1;
  let x = rng() * kinds.reduce((s, k) => s + weights[k], 0);
  for (const k of kinds) {
    x -= weights[k];
    if (x < 0) return k;
  }
  return 'classic';
}

export function drawPlot(stage: StageDefinition, rng: () => number, forced?: PlotKind): RacePlot {
  const drawn = drawPlotKind(stage, rng);
  const kind = forced ?? drawn;
  const span = (a: number, b: number) => a + rng() * (b - a);
  const base: RacePlot = {
    kind, settleAt: span(0.13, 0.23), breakMin: 2, breakMax: 6, leash: span(0.85, 1.15), chaseWill: null, hunt: span(-0.035, 0.005),
    lateAt: rng() < 0.7 ? [span(0.6, 0.85)] : [], pause: 1, climbFire: span(0.8, 1.2), groupUntil: span(0.62, 0.86),
    counterAt: null, isPacedToTheTop: false, hardFrom: Infinity, hardTo: Infinity, isMarked: false, wakeAt: 0,
  };
  switch (kind) {
    case 'early_break': return { ...base, settleAt: span(0.03, 0.08), breakMin: 2, breakMax: 4, leash: span(1, 1.4), hunt: span(-0.05, 0) };
    case 'nervous': return { ...base, settleAt: span(0.36, 0.56), breakMin: 2, breakMax: 5, leash: span(0.6, 0.9), pause: 0.55 };
    case 'big_break': return { ...base, breakMin: 6, breakMax: 9, leash: span(1.1, 1.5), hunt: span(-0.05, 0), chaseWill: span(-0.6, 0.5) };
    case 'controlled': return { ...base, breakMin: 1, breakMax: 3, hunt: 0.01, leash: span(0.5, 0.75), chaseWill: span(0.5, 1), lateAt: [], pause: 1.5, groupUntil: span(0.8, 0.94), climbFire: span(0.5, 0.9) };
    case 'nobody_chases': return { ...base, hunt: span(-0.14, -0.08), leash: span(1.4, 2), chaseWill: span(-1, -0.65) };
    case 'late_raid': return { ...base, lateAt: [span(0.55, 0.66), span(0.7, 0.78), span(0.82, 0.88)], chaseWill: span(-0.5, 0.3) };
    case 'war': return { ...base, pause: 0.7, climbFire: span(1.5, 2), groupUntil: span(0.45, 0.65), lateAt: [span(0.55, 0.75)] };
    case 'strong_counter': return { ...base, lateAt: [], counterAt: span(0.56, 0.72), groupUntil: span(0.5, 0.65), chaseWill: span(-0.3, 0.6) };
    case 'last_climb_pace': return { ...base, lateAt: [], isPacedToTheTop: true, climbFire: span(0.6, 0.79), groupUntil: span(0.7, 0.85), chaseWill: span(0.2, 0.8) };
    case 'hard_middle': { const from = span(0.34, 0.42); return { ...base, breakMax: 4, leash: span(0.7, 1), hardFrom: from, hardTo: from + span(0.16, 0.24) }; }
    case 'marked_break': return { ...base, breakMin: 3, breakMax: 5, leash: span(0.4, 0.6), chaseWill: span(0.3, 0.9), hunt: span(-0.01, 0.01), isMarked: true };
    case 'late_burst': { const at = span(0.6, 0.68); return { ...base, breakMin: 2, breakMax: 3, leash: span(0.9, 1.3), chaseWill: span(0.1, 0.7), lateAt: [at + 0.02, at + 0.08, at + 0.14, at + 0.2], pause: 0.35, wakeAt: at }; }
    default: return base;
  }
}

/** Good and bad days: a bell curve, a little narrower for the stars, who are paid for being steady. */
export function dayForm(rng: () => number, isStar: boolean): number {
  const bell = (rng() + rng() + rng() + rng() - 2) / 0.577; // about -3..3
  return 1 + bell * (isStar ? 0.017 : 0.024);
}
