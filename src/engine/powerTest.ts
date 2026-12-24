import { RiderCalibration } from '../types/game';
import { buildCalibration } from './physiology';

export interface PowerTestPhase {
  label: string;
  kind: 'easy' | 'sprint' | 'steady';
  durationSec: number;
  targetPct: number;
  cue: string;
}

export const POWER_TEST_PHASES: readonly PowerTestPhase[] = [
  { label: 'Easy warm-up', kind: 'easy', durationSec: 120, targetPct: 0.58, cue: 'Spin smoothly and warm up your legs.' },
  { label: 'Sprint 1', kind: 'sprint', durationSec: 6, targetPct: 2.6, cue: 'All out! Everything you have for 6 seconds.' },
  { label: 'Recovery', kind: 'easy', durationSec: 90, targetPct: 0.5, cue: 'Spin easily. One more sprint is coming.' },
  { label: 'Sprint 2', kind: 'sprint', durationSec: 6, targetPct: 2.6, cue: 'All out! Beat your first sprint.' },
  { label: 'Recovery', kind: 'easy', durationSec: 120, targetPct: 0.52, cue: 'Deep breaths. The 20 minutes come next.' },
  { label: '20 minutes', kind: 'steady', durationSec: 1200, targetPct: 1.04, cue: 'As hard as you can keep even for the full 20 minutes.' },
];

export const POWER_TEST_SEC = POWER_TEST_PHASES.reduce((sum, p) => sum + p.durationSec, 0);
export const FULL_BLOCK_SEC = 1200;
/** Stopped earlier than this, the long block says nothing about 20 minutes. */
export const ESTIMATE_FROM_SEC = 480;
const ESTIMATE_FACTOR = 0.95;
const COUNTDOWN_SEC = 5;
/** Below this share of the 20 min power a peak was no sprint. */
const SPRINT_MIN_RATIO = 1.4;

export interface PowerTestMoment {
  idx: number;
  phase: PowerTestPhase;
  leftSec: number;
  /** 5 to 1 in the last seconds before a hard block, null otherwise. */
  countdown: number | null;
  /** The rider sets the power here. The trainer lets go with the countdown, or the test would measure its own target. */
  selfPaced: boolean;
}

export function createPowerTestMoment(): PowerTestMoment {
  return { idx: 0, phase: POWER_TEST_PHASES[0], leftSec: 0, countdown: null, selfPaced: false };
}

export function readPowerTest(elapsedSec: number, out: PowerTestMoment): PowerTestMoment {
  let idx = 0;
  let endSec = POWER_TEST_PHASES[0].durationSec;
  while (elapsedSec >= endSec && idx < POWER_TEST_PHASES.length - 1) endSec += POWER_TEST_PHASES[++idx].durationSec;
  out.idx = idx;
  out.phase = POWER_TEST_PHASES[idx];
  out.leftSec = Math.max(0, endSec - elapsedSec);
  const next = POWER_TEST_PHASES[idx + 1];
  out.countdown = next && next.kind !== 'easy' && out.leftSec <= COUNTDOWN_SEC ? Math.max(1, Math.ceil(out.leftSec)) : null;
  out.selfPaced = out.phase.kind !== 'easy' || out.countdown !== null;
  return out;
}

/** What was ridden so far. Everything is preallocated. */
export class PowerTestRecorder {
  private readonly buf = new Float32Array(360); // 6 s at 60 Hz
  private bufIdx = 0;
  private bufCount = 0;
  private bufSum = 0;
  private blockSum = 0;
  peak6sW = 0;
  blockSec = 0;
  hasSprinted = false;

  tick(powerW: number, kind: PowerTestPhase['kind'], dtSec: number) {
    if (this.bufCount === this.buf.length) this.bufSum -= this.buf[this.bufIdx];
    else this.bufCount++;
    this.buf[this.bufIdx] = powerW;
    this.bufSum += powerW;
    this.bufIdx = (this.bufIdx + 1) % this.buf.length;
    if (kind === 'sprint') this.hasSprinted = true;
    // A peak is only a peak over the full six seconds
    if (this.hasSprinted && this.bufCount === this.buf.length) this.peak6sW = Math.max(this.peak6sW, this.bufSum / this.bufCount);
    if (kind === 'steady') {
      this.blockSum += powerW * dtSec;
      this.blockSec += dtSec;
    }
  }

  get blockAvgW(): number {
    return this.blockSec > 0 ? this.blockSum / this.blockSec : 0;
  }
}

export interface PowerTestResult {
  /** What will be stored, null when there is nothing new. */
  calibration: RiderCalibration | null;
  twentyMin: 'measured' | 'estimated' | 'kept';
  sprint: 'measured' | 'kept';
  /** The button that ends the test, word for word what it does. */
  buttonText: string;
}

/** Share of a shorter steady effort that would last 20 minutes; null when it was too short to tell. */
export function twentyMinFactor(blockSec: number): number | null {
  if (blockSec >= FULL_BLOCK_SEC - 0.5) return 1;
  if (blockSec < ESTIMATE_FROM_SEC) return null;
  return ESTIMATE_FACTOR + ((1 - ESTIMATE_FACTOR) * (blockSec - ESTIMATE_FROM_SEC)) / (FULL_BLOCK_SEC - ESTIMATE_FROM_SEC);
}

/** What the test is worth when it ends now. The 20 min power comes from the full block, or from an estimate that says so. */
export function powerTestResult(
  test: { peak6sW: number; blockSec: number; blockAvgW: number },
  before: Pick<RiderCalibration, 'power20m' | 'power6s' | 'weightKg'>
): PowerTestResult {
  const factor = test.blockAvgW > 0 ? twentyMinFactor(test.blockSec) : null;
  const twentyMin = factor === null ? 'kept' : factor === 1 ? 'measured' : 'estimated';
  const power20m = factor === null ? before.power20m : test.blockAvgW * factor;
  const sprint = test.peak6sW >= power20m * SPRINT_MIN_RATIO ? 'measured' : 'kept';
  if (twentyMin === 'kept' && sprint === 'kept') {
    return { calibration: null, twentyMin, sprint, buttonText: 'End test, nothing new to save' };
  }
  const calibration = buildCalibration(power20m, sprint === 'measured' ? test.peak6sW : before.power6s, before.weightKg);
  const long = twentyMin === 'estimated' ? `estimated 20 min power ${calibration.power20m} W` : `20 min power ${calibration.power20m} W`;
  const buttonText =
    twentyMin === 'kept'
      ? `Save sprint ${calibration.power6s} W, keep 20 min power`
      : calibration.power6s === before.power6s
      ? `Save ${long}, keep sprint`
      : `Save sprint ${calibration.power6s} W and ${long}`;
  return { calibration, twentyMin, sprint, buttonText };
}
