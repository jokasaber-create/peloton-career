import { describe, expect, it } from 'vitest';
import { DEFAULT_SPRINT_TO_FTP, buildCalibrationFromFtp } from '../physiology';
import { ESTIMATE_FROM_SEC, FULL_BLOCK_SEC, powerTestResult, rpe7FtpFactor } from '../powerTest';
import { adviseFtpAdjustment } from '../ftpAdvisor';
import { createInitialCareer } from '../career';
import { getStageById } from '../../data/stages';
import { buildLeaderboardItems, formatLeaderboardGap } from '../../components/race/RaceRightColumn';
import { NearbyRider } from '../../components/race/hudState';
import { RaceResultRecord } from '../../types/game';

const makeRec = (over: Partial<RaceResultRecord> = {}): RaceResultRecord => ({
  id: 'rec-1',
  date: new Date().toISOString(),
  stageId: 'nordic-coastal-classic',
  stageName: 'Skagen Coastal GP',
  tier: 'continental',
  distanceScale: 'quick',
  position: 15,
  totalRiders: 40,
  timeSec: 1200,
  gapSec: 10,
  avgWatts: 205,
  maxWatts: 540,
  earnedSp: 4,
  earnedCash: 220,
  earnedRep: 8,
  objectivesCompleted: [],
  ...over,
});

describe('Iteration 73: FTP-only setup, 11-min RPE 7 test, FTP advisor & Zwift HUD leaderboard', () => {
  it('derives internal sprint baseline strictly from FTP and preserves exact FTP', () => {
    const cal = buildCalibrationFromFtp(250, 75);
    expect(cal.ftp).toBe(250);
    expect(cal.weightKg).toBe(75);
    expect(cal.power6s).toBe(Math.round(250 * DEFAULT_SPRINT_TO_FTP));
    expect(cal.power20m).toBe(Math.round(250 / 0.95));

    const clamped = buildCalibrationFromFtp(20, 30);
    expect(clamped.ftp).toBe(75);
    expect(clamped.weightKg).toBe(42);
  });

  it('uses conservative multipliers in the 11-min RPE 7 calibration test', () => {
    expect(ESTIMATE_FROM_SEC).toBe(300);
    expect(FULL_BLOCK_SEC).toBe(480);
    expect(rpe7FtpFactor(299)).toBeNull();
    expect(rpe7FtpFactor(300)).toBeCloseTo(0.98, 4);
    expect(rpe7FtpFactor(480)).toBeCloseTo(1.04, 4);

    // Rider with true ~250W FTP holds 88% (220W) comfortably hard for 8 min -> ~229W conservative FTP
    const before = buildCalibrationFromFtp(250, 75);
    const res = powerTestResult({ peak6sW: 0, blockSec: 480, blockAvgW: 220 }, before);
    expect(res.calibration?.ftp).toBe(229);
    expect(res.calibration!.ftp).toBeLessThan(250);
    expect(res.twentyMin).toBe('measured');
    expect(res.buttonText).toBe('Save conservative FTP 229 W');
  });

  it('suggests lowering FTP after hard dropped race or two rough finishes, and raising on BLE PR', () => {
    const stage = getStageById('nordic-coastal-classic');
    const career = { ...createInitialCareer(), calibration: buildCalibrationFromFtp(250, 75) };

    // Normal mid-pack race -> no advice
    expect(
      adviseFtpAdjustment({ career, stage, record: makeRec({ position: 18, gapSec: 12 }), isBle: false, isExhibition: false })
    ).toBeNull();

    // Hard effort and still dropped clearly
    const hardDropped = adviseFtpAdjustment({
      career,
      stage,
      record: makeRec({ position: 34, totalRiders: 40, gapSec: 65, avgWatts: 215 }),
      isBle: true,
      isExhibition: false,
    });
    expect(hardDropped?.direction).toBe('down');
    expect(hardDropped!.suggestedFtp).toBeLessThan(250);
    expect(hardDropped?.ctaLabel).toBe(`Lower FTP to ${hardDropped!.suggestedFtp} W`);

    // Two consecutive rough finishes
    const withPrior = {
      ...career,
      history: [makeRec({ id: 'prev-1', position: 32, totalRiders: 40, gapSec: 42, avgWatts: 170 })],
    };
    const twoRough = adviseFtpAdjustment({
      career: withPrior,
      stage,
      record: makeRec({ id: 'cur-2', position: 31, totalRiders: 40, gapSec: 40, avgWatts: 175 }),
      isBle: false,
      isExhibition: false,
    });
    expect(twoRough?.direction).toBe('down');
    expect(twoRough!.suggestedFtp).toBeLessThan(250);

    // Exhibition never nags to lower FTP
    expect(
      adviseFtpAdjustment({
        career: withPrior,
        stage,
        record: makeRec({ position: 38, totalRiders: 40, gapSec: 90, avgWatts: 220 }),
        isBle: false,
        isExhibition: true,
      })
    ).toBeNull();

    // BLE 20-min PR suggests raising FTP
    const raise = adviseFtpAdjustment({
      career,
      stage,
      record: makeRec({ position: 4, gapSec: 0, avgWatts: 270, timeSec: 1500 }),
      ride: {
        best20mSec: 1200,
        best20mW: 280,
      } as never,
      isBle: true,
      isExhibition: false,
    });
    expect(raise?.direction).toBe('up');
    expect(raise?.suggestedFtp).toBe(266);
  });

  it('formats short leaderboard gaps with decimals and inserts group split dividers up to 10 riders', () => {
    expect(formatLeaderboardGap(0.1, 2)).toBe('S.T.');
    expect(formatLeaderboardGap(1.42, 16)).toBe('+1.4s');
    expect(formatLeaderboardGap(-0.84, -10)).toBe('-0.8s');
    expect(formatLeaderboardGap(12, 140)).toBe('+0:12');

    const riders: NearbyRider[] = [
      { id: 'p1', teamCode: 'CQ', lastName: 'YOU', isPlayer: true, isTeammate: true, isPulling: false, relGapSec: 0, distDeltaM: 0, groupLabel: 'Breakaway', wkg: 4.5, position: 1 },
      { id: 'p2', teamCode: 'TUD', lastName: 'Brenner', isPlayer: false, isTeammate: false, isPulling: false, relGapSec: 0.9, distDeltaM: 10, groupLabel: 'Breakaway', wkg: 4.3, position: 2 },
      { id: 'p3', teamCode: 'COF', lastName: 'Martin', isPlayer: false, isTeammate: false, isPulling: false, relGapSec: 4.2, distDeltaM: 48, groupLabel: 'Peloton', wkg: 3.6, position: 3 },
      { id: 'p4', teamCode: 'Q36', lastName: 'Rossi', isPlayer: false, isTeammate: false, isPulling: false, relGapSec: 4.3, distDeltaM: 49, groupLabel: 'Peloton', wkg: 3.5, position: 4 },
    ];
    const items = buildLeaderboardItems(riders, 10);
    expect(items).toHaveLength(5); // 4 riders + 1 split divider
    expect(items[2]).toMatchObject({ kind: 'split', label: 'PELOTON' });
  });
});
