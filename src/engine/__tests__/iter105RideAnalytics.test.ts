import { describe, expect, it } from 'vitest';
import { ActivityChartPoint } from '../activityRecorder';
import { chartIndexForKey, findNearestChartIndex, peakPowers, peakPowersFromChart } from '../rideAnalytics';

function makeSeries(count: number, stepSec: number, wattsFn: (tSec: number, i: number) => number): ActivityChartPoint[] {
  return Array.from({ length: count }, (_, i) => ({
    tSec: i * stepSec,
    distM: i * stepSec * 10,
    watts: wattsFn(i * stepSec, i),
    altM: 50 + i * 0.2,
  }));
}

describe('Iteration 105 — Ride analytics helpers', () => {
  it('takes the best 5 s, 1 min and 5 min from the full recording, also after hours', () => {
    const none = { peak5sW: null, peak1mW: null, peak5mW: null };
    expect(peakPowers([])).toEqual(none);
    expect(peakPowers([300, 300, 300])).toEqual(none);
    expect(peakPowers(new Uint16Array(600))).toEqual(none); // a dead power meter is no effort

    const ride = new Uint16Array(3 * 3600).fill(200);
    ride.fill(700, 100, 105);
    ride[500] = 1100; // one second is not five
    ride.fill(420, 4000, 4060);
    ride.fill(330, 8000, 8300);
    expect(peakPowers(ride)).toEqual({ peak5sW: 700, peak1mW: 420, peak5mW: 330 });
  });

  it('leaves out efforts that the graph of an old ride is too coarse for', () => {
    const fine = makeSeries(400, 1, (t) => (t >= 50 && t < 350 ? 330 : 200));
    expect(peakPowersFromChart(fine)).toEqual({ peak5sW: 330, peak1mW: 330, peak5mW: 330 });

    const coarse = makeSeries(40, 10, (t) => (t === 100 ? 580 : 220));
    expect(peakPowersFromChart(coarse)).toEqual({ peak5sW: null, peak1mW: 280, peak5mW: 232 });

    const threeHours = makeSeries(180, 60, () => 230);
    expect(peakPowersFromChart(threeHours)).toEqual({ peak5sW: null, peak1mW: null, peak5mW: 230 });
  });

  it('moves the marker with the keys and stops at both ends', () => {
    expect(chartIndexForKey('ArrowRight', null, 180)).toBe(0);
    expect(chartIndexForKey('ArrowLeft', null, 180)).toBe(179);
    expect(chartIndexForKey('ArrowRight', 179, 180)).toBe(179);
    expect(chartIndexForKey('PageDown', 4, 180)).toBe(0);
    expect(chartIndexForKey('End', 4, 180)).toBe(179);
    expect(chartIndexForKey('Escape', 4, 180)).toBeNull();
    expect(chartIndexForKey('Home', 4, 0)).toBeNull();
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
