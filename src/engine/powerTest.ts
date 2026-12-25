import { RiderCalibration } from '../types/game';
import { buildCalibrationFromFtp } from './physiology';

export interface PowerTestPhase {
  label: string;
  kind: 'easy' | 'sprint' | 'steady';
  durationSec: number;
  targetPct: number;
  cue: string;
}

export const POWER_TEST_PHASES: readonly PowerTestPhase[] = [
  {
    label: 'Easy warm-up',
    kind: 'easy',
    durationSec: 180,
    targetPct: 0.55,
    cue: 'Spin smoothly at an easy conversational pace.',
  },
  {
    label: 'Steady RPE 7 effort',
    kind: 'steady',
    durationSec: 480,
    targetPct: 0.88,
    cue: 'Comfortably hard (7/10 RPE) — steady breathing, short sentences only. Do not go all-out.',
  },
];

export const POWER_TEST_SEC = POWER_TEST_PHASES.reduce((sum, p) => sum + p.durationSec, 0);
export const FULL_BLOCK_SEC = 480;
/** Stopped earlier than 5 minutes, the steady effort is too short to estimate FTP. */
export const ESTIMATE_FROM_SEC = 300;
const COUNTDOWN_SEC = 5;

export interface PowerTestMoment {
  idx: number;
  phase: PowerTestPhase;
  leftSec: number;
  /** 5 to 1 in the last seconds before the steady block, null otherwise. */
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

/**
 * Conservative multiplier from an 8-minute RPE 7/10 steady effort to FTP.
 * Intentionally slightly cautious (1.04 at 8 min, 0.98 at 5 min) so newer riders
 * do not start with an overly punishing race field.
 */
export function rpe7FtpFactor(blockSec: number): number | null {
  if (blockSec < ESTIMATE_FROM_SEC) return null;
  if (blockSec >= FULL_BLOCK_SEC - 0.5) return 1.04;
  return 0.98 + ((1.04 - 0.98) * (blockSec - ESTIMATE_FROM_SEC)) / (FULL_BLOCK_SEC - ESTIMATE_FROM_SEC);
}

/** Alias kept for any callers referencing the previous name. */
export const twentyMinFactor = rpe7FtpFactor;

/** What the calibration ride produces when stopped now. */
export function powerTestResult(
  test: { peak6sW: number; blockSec: number; blockAvgW: number },
  before: Pick<RiderCalibration, 'power20m' | 'power6s' | 'weightKg'>
): PowerTestResult {
  const factor = test.blockAvgW > 0 ? rpe7FtpFactor(test.blockSec) : null;
  if (factor === null) {
    return { calibration: null, twentyMin: 'kept', sprint: 'kept', buttonText: 'End test, nothing new to save' };
  }
  const twentyMin: 'measured' | 'estimated' = test.blockSec >= FULL_BLOCK_SEC - 0.5 ? 'measured' : 'estimated';
  const estFtp = Math.round(test.blockAvgW * factor);
  const calibration = buildCalibrationFromFtp(estFtp, before.weightKg);
  const buttonText =
    twentyMin === 'measured'
      ? `Save conservative FTP ${calibration.ftp} W`
      : `Save estimated FTP ${calibration.ftp} W`;
  return { calibration, twentyMin, sprint: 'kept', buttonText };
}
