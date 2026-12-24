import { PlotKind, StageDefinition } from '../types/game';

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
}

const WEIGHTS: Record<'flat' | 'hills' | 'summit', Record<PlotKind, number>> = {
  flat: { classic: 3, early_break: 1.5, nervous: 1.5, big_break: 1.2, controlled: 1.8, nobody_chases: 1.2, late_raid: 1.8, war: 0 },
  hills: { classic: 2.5, early_break: 1.2, nervous: 1.5, big_break: 1.6, controlled: 0.8, nobody_chases: 1.2, late_raid: 1.8, war: 1.8 },
  summit: { classic: 2.5, early_break: 1.5, nervous: 1, big_break: 1.5, controlled: 1.6, nobody_chases: 0.6, late_raid: 0.8, war: 2 },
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
};

export function drawPlotKind(stage: StageDefinition, rng: () => number): PlotKind {
  const weights = WEIGHTS[groundOfStage(stage)];
  const kinds = Object.keys(weights) as PlotKind[];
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
  };
  switch (kind) {
    case 'early_break': return { ...base, settleAt: span(0.03, 0.08), breakMin: 2, breakMax: 4, leash: span(1, 1.4), hunt: span(-0.05, 0) };
    case 'nervous': return { ...base, settleAt: span(0.36, 0.56), breakMin: 2, breakMax: 5, leash: span(0.6, 0.9), pause: 0.55 };
    case 'big_break': return { ...base, breakMin: 6, breakMax: 9, leash: span(1.1, 1.5), hunt: span(-0.05, 0), chaseWill: span(-0.6, 0.5) };
    case 'controlled': return { ...base, breakMin: 1, breakMax: 3, hunt: 0.01, leash: span(0.5, 0.75), chaseWill: span(0.5, 1), lateAt: [], pause: 1.5, groupUntil: span(0.8, 0.94), climbFire: span(0.5, 0.9) };
    case 'nobody_chases': return { ...base, hunt: span(-0.14, -0.08), leash: span(1.4, 2), chaseWill: span(-1, -0.65) };
    case 'late_raid': return { ...base, lateAt: [span(0.55, 0.66), span(0.7, 0.78), span(0.82, 0.88)], chaseWill: span(-0.5, 0.3) };
    case 'war': return { ...base, pause: 0.7, climbFire: span(1.5, 2), groupUntil: span(0.45, 0.65), lateAt: [span(0.55, 0.75)] };
    default: return base;
  }
}

/** Good and bad days: a bell curve, a little narrower for the stars, who are paid for being steady. */
export function dayForm(rng: () => number, isStar: boolean): number {
  const bell = (rng() + rng() + rng() + rng() - 2) / 0.577; // about -3..3
  return 1 + bell * (isStar ? 0.017 : 0.024);
}
