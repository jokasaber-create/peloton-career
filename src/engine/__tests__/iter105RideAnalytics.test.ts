import { describe, expect, it } from 'vitest';
import { ActivityChartPoint } from '../activityRecorder';
import { computePeakPowers, findNearestChartIndex } from '../rideAnalytics';

function makeSeries(count: number, stepSec: number, wattsFn: (tSec: number, i: number) => number): ActivityChartPoint[] {
  return Array.from({ length: count }, (_, i) => ({
    tSec: i * stepSec,
    distM: i * stepSec * 10,
    watts: wattsFn(i * stepSec, i),
    altM: 50 + i * 0.2,
  }));
}

describe('Iteration 105 — Ride analytics helpers', () => {
  it('computes peak 5s, 1m, and 5m efforts accurately for 1Hz and coarser series', () => {
    const empty = computePeakPowers([]);
    expect(empty).toEqual({ peak5sW: null, peak1mW: null, peak5mW: null });

    const emptyWithFallback = computePeakPowers([], 640);
    expect(emptyWithFallback).toEqual({ peak5sW: 640, peak1mW: null, peak5mW: null });

    const short = makeSeries(30, 1, (t) => (t >= 10 && t < 16 ? 700 : 200));
    expect(computePeakPowers(short)).toEqual({ peak5sW: 700, peak1mW: null, peak5mW: null });

    const med = makeSeries(120, 1, (t) => (t >= 20 && t < 81 ? 420 : 210));
    const medPeaks = computePeakPowers(med);
    expect(medPeaks.peak5sW).toBe(420);
    expect(medPeaks.peak1mW).toBe(420);
    expect(medPeaks.peak5mW).toBeNull();

    const long = makeSeries(400, 1, (t) => (t >= 50 && t < 351 ? 330 : 200));
    const longPeaks = computePeakPowers(long);
    expect(longPeaks.peak5sW).toBe(330);
    expect(longPeaks.peak1mW).toBe(330);
    expect(longPeaks.peak5mW).toBe(330);

    // Coarse series (10s spacing) still falls back cleanly for 5s peak
    const coarse = makeSeries(40, 10, (t) => (t === 100 ? 580 : 220));
    const coarsePeaks = computePeakPowers(coarse, 610);
    expect(coarsePeaks.peak5sW).toBe(610);
    expect(coarsePeaks.peak1mW).toBeGreaterThan(220);
    expect(coarsePeaks.peak5mW).toBeGreaterThan(220);
  });

  it('finds nearest chart index with clamping and edge handling', () => {
    expect(findNearestChartIndex([], 0.5)).toBe(-1);
    const single = makeSeries(1, 1, () => 200);
    expect(findNearestChartIndex(single, 0.8)).toBe(0);

    const s = makeSeries(11, 5, () => 250);
    expect(findNearestChartIndex(s, -0.5)).toBe(0);
    expect(findNearestChartIndex(s, 0)).toBe(0);
    expect(findNearestChartIndex(s, 0.5)).toBe(5);
    expect(findNearestChartIndex(s, 0.99)).toBe(10);
    expect(findNearestChartIndex(s, 2.0)).toBe(10);
    expect(findNearestChartIndex(s, Number.NaN)).toBe(0);
  });
});
