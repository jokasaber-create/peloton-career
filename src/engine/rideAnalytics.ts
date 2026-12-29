import type { ActivityChartPoint } from './activityRecorder';

export interface PeakPowerSummary {
  peak5sW: number | null;
  peak1mW: number | null;
  peak5mW: number | null;
}

/** Best average over any stretch of `windowSec` samples, one sample a second. */
function bestAverageWatts(powerW: ArrayLike<number>, count: number, windowSec: number): number | null {
  if (count < windowSec) return null;
  let sum = 0;
  let best = 0;
  for (let i = 0; i < count; i++) {
    sum += powerW[i];
    if (i >= windowSec) sum -= powerW[i - windowSec];
    if (i >= windowSec - 1 && sum > best) best = sum;
  }
  return best > 0 ? Math.round(best / windowSec) : null; // a ride without watts has no best effort
}

/** Best 5 s, 1 min and 5 min from the full recording, taken when the ride is saved. */
export function peakPowers(powerW: ArrayLike<number>, count = powerW.length): PeakPowerSummary {
  return {
    peak5sW: bestAverageWatts(powerW, count, 5),
    peak1mW: bestAverageWatts(powerW, count, 60),
    peak5mW: bestAverageWatts(powerW, count, 300),
  };
}

/**
 * The same for rides saved before the peaks were kept. All that is left of them is the graph, where each point is
 * the average of several seconds, so an effort shorter than a few points cannot be told and stays out.
 */
export function peakPowersFromChart(series: ReadonlyArray<ActivityChartPoint>): PeakPowerSummary {
  const none: PeakPowerSummary = { peak5sW: null, peak1mW: null, peak5mW: null };
  if (series.length < 2) return none;
  const stepSec = series[1].tSec - series[0].tSec;
  if (stepSec <= 0) return none;
  const watts = series.map((p) => p.watts);
  // The last point often covers only a second or two
  const last = series.length - 1;
  const full = series[last].tSec - series[last - 1].tSec < stepSec ? last : series.length;
  const best = (windowSec: number) =>
    stepSec === 1 || windowSec / stepSec >= 4 ? bestAverageWatts(watts, full, Math.round(windowSec / stepSec)) : null;
  return { peak5sW: best(5), peak1mW: best(60), peak5mW: best(300) };
}

/** Maps a normalized pointer X position in [0, 1] onto the nearest sample index in chartSeries. */
export function findNearestChartIndex(
  chartSeries: ReadonlyArray<ActivityChartPoint>,
  normX: number
): number {
  if (chartSeries.length === 0) return -1;
  if (chartSeries.length === 1) return 0;
  const clamped = Number.isFinite(normX) ? Math.max(0, Math.min(1, normX)) : 0;
  return Math.round(clamped * (chartSeries.length - 1));
}

/** Where a key moves the marker on the ride graph: a step, ten with Page, or an end. Null for any other key. */
export function chartIndexForKey(key: string, idx: number | null, count: number): number | null {
  if (count === 0) return null;
  const at = idx ?? 0;
  const to: Record<string, number> = {
    ArrowRight: idx === null ? 0 : at + 1,
    ArrowLeft: idx === null ? count - 1 : at - 1,
    PageUp: at + 10,
    PageDown: at - 10,
    Home: 0,
    End: count - 1,
  };
  return key in to ? Math.max(0, Math.min(count - 1, to[key])) : null;
}
