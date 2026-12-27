import type { PlotKind } from './racePlot';

/** How the first minutes go. Drawn for each race, so nobody can set his watch by the first attack. */
export type OpeningKind = 'usual' | 'quiet' | 'from_the_gun' | 'attacks' | 'big_group';

export interface Opening {
  kind: OpeningKind;
  /** First attack, in seconds from the start. */
  firstSec: number;
  /** Riders in it, 0 for the usual one to three. */
  firstSize: number;
  /** Pause between the attacks until a break is gone, against the usual. */
  pause: number;
  /** Latest share of the race at which the break is let go, null when the plot decides. */
  settleBy: number | null;
}

const WEIGHTS: Record<OpeningKind, number> = { usual: 3, quiet: 2.2, from_the_gun: 1.5, attacks: 2, big_group: 1.3 };
/** The kind of day makes some starts likelier than others. */
const LEANS: Partial<Record<PlotKind, Partial<Record<OpeningKind, number>>>> = {
  early_break: { from_the_gun: 4, quiet: 0.3, attacks: 0.3 },
  nervous: { attacks: 3, quiet: 0.4, from_the_gun: 0 },
  controlled: { quiet: 2.5, attacks: 0.4, big_group: 0.5 },
  big_break: { big_group: 2.5 },
  war: { attacks: 2, quiet: 0.5 },
  late_burst: { quiet: 3, from_the_gun: 0.4, attacks: 0.2 },
};

/** `scale` is 1 on a full-length race and falls to 0.5 on a short one, where everything happens sooner. */
export function drawOpening(plot: PlotKind, scale: number, rng: () => number): Opening {
  const lean = LEANS[plot] ?? {};
  const kinds = Object.keys(WEIGHTS) as OpeningKind[];
  const weightOf = (k: OpeningKind) => WEIGHTS[k] * (lean[k] ?? 1);
  let x = rng() * kinds.reduce((sum, k) => sum + weightOf(k), 0);
  const kind = kinds.find((k) => (x -= weightOf(k)) < 0) ?? 'usual';
  const span = (a: number, b: number) => a + rng() * (b - a);
  switch (kind) {
    case 'quiet': return { kind, firstSec: span(70, 170) * scale, firstSize: 0, pause: 1.4, settleBy: null };
    case 'from_the_gun': return { kind, firstSec: span(3, 10), firstSize: 0, pause: 1, settleBy: span(0.03, 0.08) };
    case 'attacks': return { kind, firstSec: span(8, 26), firstSize: 0, pause: 0.4, settleBy: null };
    case 'big_group': return { kind, firstSec: span(16, 80) * scale, firstSize: 5 + Math.floor(rng() * 4), pause: 1, settleBy: null };
    default: return { kind, firstSec: span(14, 70) * scale, firstSize: 0, pause: 1, settleBy: null };
  }
}
