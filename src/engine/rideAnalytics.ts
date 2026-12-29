import { ActivityChartPoint } from './activityRecorder';

export interface PeakPowerSummary {
  peak5sW: number | null;
  peak1mW: number | null;
  peak5mW: number | null;
}

function rollingPeakWatts(
  chartSeries: ReadonlyArray<ActivityChartPoint>,
  windowSec: number,
  minSpanSec: number
): number | null {
  if (chartSeries.length < 2) return null;
  const firstT = chartSeries[0].tSec;
  const lastT = chartSeries[chartSeries.length - 1].tSec;
  if (lastT - firstT < minSpanSec) return null;

  let best = -1;
  let j = 0;
  let sum = 0;

  for (let i = 0; i < chartSeries.length; i++) {
    if (j < i) {
      j = i;
      sum = 0;
    }
    while (j < chartSeries.length && (j === i || chartSeries[j - 1].tSec - chartSeries[i].tSec < windowSec)) {
      sum += chartSeries[j].watts;
      j++;
    }
    const lastIncluded = j - 1;
    if (lastIncluded > i && chartSeries[lastIncluded].tSec - chartSeries[i].tSec >= minSpanSec) {
      const avg = sum / (j - i);
      if (avg > best) best = avg;
    }
    sum -= chartSeries[i].watts;
  }

  return best >= 0 ? Math.round(best) : null;
}

/** Best average over a number of samples, one a second. */
function bestAverage(powerW: ArrayLike<number>, samples: number): number | null {
  if (powerW.length < samples) return null;
  let sum = 0;
  let best = 0;
  for (let i = 0; i < powerW.length; i++) {
    sum += powerW[i] - (i >= samples ? powerW[i - samples] : 0);
    if (i >= samples - 1 && sum > best) best = sum;
  }
  return Math.round(best / samples);
}

/** Best 5 s, 1 min and 5 min average power of a whole recording, second by second. */
export function peakPowersOf(powerW: ArrayLike<number>): PeakPowerSummary {
  return { peak5sW: bestAverage(powerW, 5), peak1mW: bestAverage(powerW, 60), peak5mW: bestAverage(powerW, 300) };
}

/**
 * The same from the chart, for rides stored without their peaks. A chart has 180 points at most, one for every 10 s of
 * half an hour, so there the 5 s value is only the highest power seen.
 */
export function computePeakPowers(
  chartSeries: ReadonlyArray<ActivityChartPoint>,
  fallbackMaxWatts?: number
): PeakPowerSummary {
  if (chartSeries.length === 0) {
    return {
      peak5sW: fallbackMaxWatts && fallbackMaxWatts > 0 ? Math.round(fallbackMaxWatts) : null,
      peak1mW: null,
      peak5mW: null,
    };
  }

  let minStep = Infinity;
  for (let i = 1; i < chartSeries.length; i++) {
    const dt = chartSeries[i].tSec - chartSeries[i - 1].tSec;
    if (dt > 0 && dt < minStep) minStep = dt;
  }

  let peak5sW = rollingPeakWatts(chartSeries, 5, 5);
  if (peak5sW === null && chartSeries.length >= 2) {
    const span = chartSeries[chartSeries.length - 1].tSec - chartSeries[0].tSec;
    if (span >= 5 && minStep > 5) {
      let maxPt = 0;
      for (let i = 0; i < chartSeries.length; i++) {
        if (chartSeries[i].watts > maxPt) maxPt = chartSeries[i].watts;
      }
      peak5sW = Math.round(maxPt);
    }
  }
  if (peak5sW === null && fallbackMaxWatts && fallbackMaxWatts > 0) {
    peak5sW = Math.round(fallbackMaxWatts);
  } else if (peak5sW !== null && fallbackMaxWatts && fallbackMaxWatts > 0 && minStep > 5) {
    peak5sW = Math.max(peak5sW, Math.round(fallbackMaxWatts));
  }

  const peak1mW = rollingPeakWatts(chartSeries, 60, 55);
  const peak5mW = rollingPeakWatts(chartSeries, 300, 290);

  return { peak5sW, peak1mW, peak5mW };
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
