import { describe, expect, it } from 'vitest';
import { readRivalWatch } from '../../components/race/hudSnapshot';
import { clearFinishView, computeFinishCameraOrbit, coveredShare, finishCameraOffset } from '../finishCamera';
import { LiveRiderSimState } from '../../types/game';

function makeRider(overrides: Partial<LiveRiderSimState>): LiveRiderSimState {
  return {
    id: 'r1',
    name: 'Jonas Vingegaard',
    teamId: 'tvl',
    teamCode: 'TVL',
    isPlayer: false,
    isTeammate: false,
    position: 10,
    distanceM: 5000,
    lateralOffsetM: 0,
    speedMs: 12,
    powerW: 320,
    cadenceRpm: 90,
    hrBpm: 165,
    gradePct: 0,
    surface: 'tarmac',
    effortState: 'seated',
    draftFactor: 0,
    draftWattsSaved: 0,
    staminaPct: 80,
    gapToLeaderSec: 0,
    groupLabel: 'Peloton',
    weightKg: 60,
    crankAngleRad: 0,
    leanAngleRad: 0,
    finished: false,
    ...overrides,
  } as LiveRiderSimState;
}

describe('Iteration 81 — Rival Watch & Finish Celebration Camera', () => {
  const player = makeRider({ id: 'player', name: 'Alex Rider', isPlayer: true, distanceM: 5000, speedMs: 10 });

  it('returns null when no rival ID is set or rider is absent', () => {
    expect(readRivalWatch([player], player, null, null)).toBeNull();
    expect(readRivalWatch([player], player, 'missing', null)).toBeNull();
  });

  it('classifies all 5 live rival watch statuses and gap signs accurately', () => {
    const attacking = makeRider({ id: 'riv', distanceM: 5050, speedMs: 10, groupLabel: 'Breakaway' });
    const wAtk = readRivalWatch([player, attacking], player, 'riv', 'riv');
    expect(wAtk?.status).toBe('ATTACKING');
    expect(wAtk?.gapSec).toBeCloseTo(5, 1);

    const inBreak = makeRider({ id: 'riv', distanceM: 5080, speedMs: 10, groupLabel: 'Breakaway' });
    expect(readRivalWatch([player, inBreak], player, 'riv', null)?.status).toBe('IN BREAK');

    const ahead = makeRider({ id: 'riv', distanceM: 5020, speedMs: 10, groupLabel: 'Peloton' });
    const wAhead = readRivalWatch([player, ahead], player, 'riv', null);
    expect(wAhead?.status).toBe('AHEAD');
    expect(wAhead?.distDeltaM).toBe(20);

    const alongside = makeRider({ id: 'riv', distanceM: 5002, speedMs: 10, groupLabel: 'Peloton' });
    expect(readRivalWatch([player, alongside], player, 'riv', null)?.status).toBe('ALONGSIDE');

    const behind = makeRider({ id: 'riv', distanceM: 4970, speedMs: 10, groupLabel: 'Peloton' });
    const wBehind = readRivalWatch([player, behind], player, 'riv', null);
    expect(wBehind?.status).toBe('BEHIND');
    expect(wBehind?.gapSec).toBeCloseTo(-3, 1);
  });

  it('stays on the road side of the barriers, at the same distance from the rider', () => {
    for (const celebrate of [true, false]) for (const lateral of [-3.2, -1, 0, 2, 3.2]) for (let t = 0; t <= 4.5; t += 0.5) {
      const orbit = computeFinishCameraOrbit(t, celebrate);
      const { forwardM, rightM } = finishCameraOffset(orbit, lateral);
      expect(Math.abs(lateral + rightM)).toBeLessThanOrEqual(4.21);
      expect(Math.hypot(forwardM, rightM)).toBeCloseTo(orbit.radM, 5);
      expect(forwardM).toBeGreaterThan(1);
    }
  });

  it('steps aside or up when others ride between the camera and the player, and stays on the road', () => {
    const packs = [
      [{ forwardM: 2.4, rightM: 0 }],
      [{ forwardM: 2.4, rightM: -0.8 }, { forwardM: 3.5, rightM: 0.7 }, { forwardM: 1, rightM: 1.3 }, { forwardM: 5, rightM: -1.8 }],
      [{ forwardM: 1.8, rightM: -0.9 }, { forwardM: 3.2, rightM: -0.1 }, { forwardM: 0.3, rightM: -1.3 }],
    ];
    for (const celebrate of [true, false]) for (const lateral of [-3, 0, 3]) for (const pack of packs) for (let t = 0; t <= 4.5; t += 0.5) {
      const orbit = computeFinishCameraOrbit(t, celebrate);
      const view = clearFinishView(orbit, lateral, pack, { turnRad: 0, liftM: 0 });
      const at = finishCameraOffset({ angRad: orbit.angRad + view.turnRad, radM: orbit.radM }, lateral);
      expect(coveredShare({ ...at, upM: orbit.upM + view.liftM }, pack)).toBeLessThan(0.5);
      expect(Math.abs(lateral + at.rightM)).toBeLessThanOrEqual(4.21);
      expect(view.liftM).toBeLessThanOrEqual(1.5);
    }
  });

  it('leaves the picture alone when the way is free', () => {
    const orbit = computeFinishCameraOrbit(2, true);
    expect(clearFinishView(orbit, 0, [{ forwardM: -1.4, rightM: 1.5 }], { turnRad: 0, liftM: 0 })).toEqual({ turnRad: 0, liftM: 0 });
  });

  it('frames purchased celebrations closer from the front 3/4 sweep than standard finishes', () => {
    const celebStart = computeFinishCameraOrbit(0, true);
    const celebEnd = computeFinishCameraOrbit(4.5, true);
    const plainStart = computeFinishCameraOrbit(0, false);
    const plainEnd = computeFinishCameraOrbit(4.5, false);

    // Closer radius throughout celebration
    expect(celebStart.radM).toBeLessThan(plainStart.radM);
    expect(celebEnd.radM).toBeLessThan(plainEnd.radM);
    // Symmetric front-facing sweep across rider centerline (0.58 -> -0.58 rad)
    expect(celebStart.angRad).toBeCloseTo(0.58, 2);
    expect(celebEnd.angRad).toBeCloseTo(-0.58, 2);
    expect(celebStart.lookUpM).toBeGreaterThan(plainStart.lookUpM);
  });
});
