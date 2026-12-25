import { describe, expect, it } from 'vitest';
import { FREE_RIDE_CATALOG } from '../../data/workouts';
import { CareerState } from '../../types/game';
import { ActivityRecorder } from '../activityRecorder';
import { applyFreeRideCompletion, createInitialCareer, freeRideLive, isRoadbookTourDue, roadbookTip, startNextSeason } from '../career';
import { longRaceEase } from '../pelotonAI';

const ride = (id: string) => FREE_RIDE_CATALOG.find((w) => w.id === id)!;

describe('a Free Ride while it is ridden', () => {
  it('shows exactly the money that finishing now pays', () => {
    const career = createInitialCareer();
    for (const w of FREE_RIDE_CATALOG)
      for (const [km, m, sec] of [[0.4, 3, 60], [3.21, 41.6, 400], [10, 149.6, 1300], [42.7, 612.2, 5400]]) {
        const live = freeRideLive(career, w, km, m, sec);
        const done = applyFreeRideCompletion(career, w, 180, sec, km, Math.round(m));
        expect(live.cash).toBe(done.rewards.cash);
        expect(live.challenge?.isHit ?? done.rewards.challengeHit).toBe(done.rewards.challengeHit);
      }
  });

  it('never shows a challenge as reached before it is', () => {
    const career = createInitialCareer();
    const before = freeRideLive(career, ride('free-ride-coffee-10k'), 9.99, 20, 1200).challenge!;
    expect(before).toMatchObject({ isHit: false, progressText: '9.9 / 10.0 km', pct: 99 });
    const after = freeRideLive(career, ride('free-ride-coffee-10k'), 12.3, 20, 1500).challenge!;
    expect(after).toMatchObject({ isHit: true, progressText: '10.0 / 10.0 km', pct: 100 });
    expect(freeRideLive(career, ride('free-ride-open'), 5, 20, 900).challenge).toBeNull();
  });

  it('reads the same distance and climbing as the finished activity', () => {
    const rec = new ActivityRecorder();
    for (let i = 0; i < 1200; i++) rec.tick(200, 90, 0, 9, 0, i * 0.05, -i * 0.9, 5, 0.1, 1_000_000 + i * 100, 0);
    const [km, up] = [rec.liveDistanceM, rec.liveAscentM];
    const done = rec.finish();
    expect(km).toBeCloseTo(1080, 0);
    expect(done.distanceM).toBe(km);
    expect(done.ascentM).toBe(up);
  });
});

describe('the bunch in a long race', () => {
  it('rides easier early on, and just as hard in the last fifth', () => {
    expect(longRaceEase(20000, 0.3, 0.89, 0)).toBeCloseTo(0.06);
    expect(longRaceEase(20000, 0.72, 0.89, 0)).toBeLessThan(0.04);
    expect(longRaceEase(20000, 0.8, 0.89, 0)).toBe(0);
  });

  it('gives nothing away on Quick, on a climb or when the race is on', () => {
    expect(longRaceEase(6000, 0.3, 0.89, 0)).toBe(0);
    expect(longRaceEase(20000, 0.3, 0.89, 5)).toBe(0);
    expect(longRaceEase(20000, 0.3, 1.05, 0)).toBe(0);
  });
});

describe('the roadbook tour', () => {
  const signed = (c: CareerState): CareerState => ({ ...c, contract: c.contract ?? ({ teamId: c.teamId } as CareerState['contract']) });

  it('opens once a season, before the first race', () => {
    const fresh = signed(createInitialCareer());
    expect(isRoadbookTourDue({ ...fresh, contract: null })).toBe(false);
    expect(isRoadbookTourDue(fresh)).toBe(true);
    const seen = { ...fresh, seenTips: [roadbookTip(fresh)] };
    expect(isRoadbookTourDue(seen)).toBe(false);
    expect(isRoadbookTourDue({ ...fresh, calendarIndex: 2 })).toBe(false);
    expect(isRoadbookTourDue(signed(startNextSeason({ ...seen, seasonCompleted: true })))).toBe(true);
  });
});
