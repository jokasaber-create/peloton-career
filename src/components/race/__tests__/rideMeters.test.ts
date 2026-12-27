import { describe, expect, it } from 'vitest';
import { computeLiveNp } from '../../../utils/format';
import { RideMeters } from '../rideMeters';

const DT = 1 / 60;

/** The sums the race screen used before they moved here, over plain lists. */
function byHand(watts: number[]) {
  const buf = new Float32Array(watts);
  let sum = 0;
  watts.forEach((w, i) => {
    if (i >= 180) sum -= buf[i - 180];
    sum += w;
  });
  const seconds: number[] = [];
  let sec = 0;
  let bin = 0;
  for (const w of watts) {
    sec += DT;
    bin += w * DT;
    if (sec >= 0.9999) {
      seconds.push(Math.round(bin / sec));
      sec = 0;
      bin = 0;
    }
  }
  let fourth = 0;
  let windows = 0;
  for (let i = 29; i < seconds.length; i++) {
    const avg = seconds.slice(i - 29, i + 1).reduce((a, b) => a + b, 0) / 30;
    fourth += avg * avg * avg * avg;
    windows++;
  }
  return { avg3s: Math.round(sum / Math.min(180, watts.length)), trace: seconds.slice(-60), np: computeLiveNp(fourth, windows) };
}

const ride = (sec: number) => Array.from({ length: sec * 60 }, (_, i) => 250 + 120 * Math.sin(i / 700) + ((i * 37) % 23) / 3);

describe('ride meters', () => {
  it.each([1, 2, 3, 29, 30, 59, 60, 61, 400])('gives the old numbers after %i s', (sec) => {
    const watts = ride(sec);
    const meters = new RideMeters();
    for (const w of watts) {
      meters.tickRaw(w, DT);
      meters.applied.push(w);
    }
    const old = byHand(watts);
    expect(meters.raw.read(0)).toBe(old.avg3s);
    expect(meters.applied.read(0)).toBe(old.avg3s);
    expect(meters.trace()).toEqual(old.trace);
    expect(meters.liveNpW()).toBe(old.np);
  });

  it('falls back before the first sample and keeps the same trace until a new second', () => {
    const meters = new RideMeters();
    expect(meters.raw.read(123)).toBe(123);
    expect(meters.liveNpW()).toBeNull();
    for (let i = 0; i < 60; i++) meters.tickRaw(200, DT);
    const first = meters.trace();
    meters.tickRaw(200, DT);
    expect(meters.trace()).toBe(first);
    for (let i = 0; i < 60; i++) meters.tickRaw(200, DT);
    expect(meters.trace()).not.toBe(first);
  });
});
