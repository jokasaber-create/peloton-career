import type { Leanness } from './leanShading';

/** What the picture costs, step by step. Every step keeps its edges smooth: with the finishing pass off, the canvas does it. */
export interface QualityStep {
  /** Upper limit for the drawing resolution. */
  maxPixelRatio: number;
  hasPostProcess: boolean;
  fullDetailRiders: number;
  shadowRiders: number;
  /** How plain the surfaces are (see leanShading.ts); changed over a few seconds, never in one go. */
  lean: Leanness;
  /** Last resort: no shadows, no picture in picture, less at the roadside. */
  isBare?: boolean;
}

export const QUALITY_STEPS: QualityStep[] = [
  { maxPixelRatio: 1.25, hasPostProcess: true, fullDetailRiders: 3, shadowRiders: 6, lean: 0 },
  { maxPixelRatio: 1.25, hasPostProcess: false, fullDetailRiders: 3, shadowRiders: 6, lean: 0 },
  { maxPixelRatio: 1, hasPostProcess: false, fullDetailRiders: 3, shadowRiders: 6, lean: 0 },
  { maxPixelRatio: 1, hasPostProcess: false, fullDetailRiders: 1, shadowRiders: 4, lean: 1 },
  { maxPixelRatio: 0.85, hasPostProcess: false, fullDetailRiders: 0, shadowRiders: 4, lean: 1 },
  { maxPixelRatio: 0.8, hasPostProcess: false, fullDetailRiders: 0, shadowRiders: 2, lean: 2 },
  { maxPixelRatio: 0.8, hasPostProcess: false, fullDetailRiders: 0, shadowRiders: 0, lean: 2, isBare: true },
];
const BARE = QUALITY_STEPS.length - 1;

const SMOOTH_MS = 1000 / 60;
const WINDOW_MS = 700;
/** The first seconds go to compiling shaders. */
const WARM_UP_MS = 3000;
/** This many cheaper pictures in a row without a faster one: the machine is not what holds the frames back. */
const USELESS_STEPS = 4;
/** A gap this long is a sleeping tab or a hitch, not the speed of the machine. */
const PAUSE_MS = 400;
const MAX_FRAMES = 128;
/** A screen, a browser or a battery saver may hold the picture back this far, not further. */
const SLOWEST_SCREEN_MS = 42;
/** This long without trouble before one better step is tried again; twice as long after every try that failed. */
const TRY_UP_MS = 5 * 60_000;
const MAX_FAILURES = 5;
/** A step taken back within this time was a failed try: some machines only slow down once they are hot. */
const TRIAL_MS = 15 * 60_000;
/** A step is worth remembering once it has run smoothly for this long. */
const PROVEN_MS = 20_000;

/** What is known about this machine from earlier rides. */
export interface LadderMemory {
  step: number;
  failures: number;
  calmMs: number;
}

const isWhole = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;

export function readLadderMemory(saved: unknown): LadderMemory | null {
  const m = saved as Partial<LadderMemory> | null;
  if (typeof m !== 'object' || m === null || !isWhole(m.step, BARE) || !isWhole(m.failures, MAX_FAILURES)) return null;
  return { step: m.step, failures: m.failures, calmMs: typeof m.calmMs === 'number' && m.calmMs >= 0 ? m.calmMs : 0 };
}

/**
 * Decides when the picture has to get cheaper. Frames are held against what this screen can show, not against
 * 60 a second: 50 Hz televisions and pictures held at 30 must not lose quality for nothing.
 */
export class QualityLadder {
  step = 0;
  /** The screen's own time per frame. */
  screenMs = SMOOTH_MS;
  isSlow = false;
  private readonly frames = new Float32Array(MAX_FRAMES);
  private count = 0;
  private sumMs = 0;
  private warmMs = 0;
  private slowWindows = 0;
  private msBeforeStep = 0;
  private uselessSteps = 0;
  /** Time per picture before the first of the useless steps. */
  private streakMs = 0;
  /** Smooth time on this step. */
  private calmMs = 0;
  private failures = 0;
  private trialMs = Infinity;
  /** Even pace, slower than any screen, that no cheaper picture helps: a throttled window. */
  private heldMs = 0;
  /** The step last found to run smoothly. */
  private proven: number | null = null;

  /** Starts where the last ride on this machine ended, or one step better when that has gone well for long enough. */
  reset(from: LadderMemory | null = null) {
    this.step = from?.step ?? 0;
    this.failures = from?.failures ?? 0;
    this.calmMs = from?.calmMs ?? 0;
    this.trialMs = Infinity;
    this.proven = from ? from.step : null;
    this.heldMs = 0;
    if (this.step > 0 && this.isTimeToTry()) this.tryBetter();
    this.isSlow = false;
    this.slowWindows = 0;
    this.uselessSteps = 0;
    this.msBeforeStep = 0;
    this.count = 0;
    this.sumMs = 0;
  }

  /** Null until a step has proved itself. */
  get memory(): LadderMemory | null {
    if (this.proven === null) return null;
    return { step: this.proven, failures: this.failures, calmMs: this.proven === this.step ? Math.round(this.calmMs) : 0 };
  }

  private isTimeToTry(): boolean {
    return this.calmMs >= TRY_UP_MS * 2 ** this.failures;
  }

  private tryBetter() {
    this.step--;
    this.calmMs = 0;
    this.trialMs = 0;
    this.msBeforeStep = 0;
    this.uselessSteps = 0;
  }

  /** One frame while nothing heavy is drawn: shows how fast the screen itself is. Call `endProbe` afterwards. */
  probe(ms: number) {
    if (ms > 0 && ms < PAUSE_MS && this.count < MAX_FRAMES) this.frames[this.count++] = ms;
  }

  endProbe() {
    // Loading only makes frames longer, so the screen shows in the short ones, if they agree
    if (this.count >= 20) {
      this.frames.subarray(0, this.count).sort();
      const quick = this.at(0.1);
      if (quick > SMOOTH_MS && quick < SLOWEST_SCREEN_MS && this.at(0.5) < quick * 1.08) this.screenMs = quick;
    }
    this.count = 0;
  }

  /** Call once per drawn frame with the real time since the last one. True when the step has changed. */
  frame(ms: number): boolean {
    if (!(ms > 0) || ms > PAUSE_MS) return false;
    if (this.warmMs < WARM_UP_MS) {
      this.warmMs += ms;
      return false;
    }
    if (this.count < MAX_FRAMES) this.frames[this.count++] = ms;
    this.sumMs += ms;
    if (this.sumMs < WINDOW_MS) return false;
    this.frames.subarray(0, this.count).sort();
    const avg = this.sumMs / this.count;
    const quick = this.at(0.1);
    const isSteady = this.at(0.8) < quick * 1.12;
    const windowMs = this.sumMs;
    this.count = 0;
    this.sumMs = 0;
    return this.judge(avg, quick, isSteady, windowMs);
  }

  private at(share: number): number {
    return this.frames[Math.floor((this.count - 1) * share)];
  }

  private judge(avg: number, quick: number, isSteady: boolean, windowMs: number): boolean {
    if (this.heldMs > 0) {
      if (isSteady && Math.abs(avg / this.heldMs - 1) < 0.15) return false;
      this.heldMs = 0;
    }
    // A faster frame than the screen was thought to manage proves it wrong
    if (isSteady && quick < this.screenMs * 0.92) this.screenMs = Math.max(SMOOTH_MS, quick);
    this.isSlow = avg > this.screenMs * 1.3;
    const isVerySlow = avg > Math.max(28, this.screenMs * 1.4);
    const isLate = avg > this.screenMs * 1.16;
    this.slowWindows = isLate ? this.slowWindows + 1 : 0;
    if (!isLate) return this.rest(windowMs);
    // Nothing cheaper is left: that is what this machine needs
    if (this.step === BARE) this.proven = BARE;
    if (this.slowWindows < (isVerySlow ? 2 : 4)) return false;
    this.slowWindows = 0;

    // Cheaper pictures at the very same even pace: something else holds the frames back, so give the quality back
    this.uselessSteps = this.msBeforeStep > 0 && isSteady && avg > this.msBeforeStep * 0.96 ? this.uselessSteps + 1 : 0;
    if (this.uselessSteps <= 1) this.streakMs = this.msBeforeStep;
    this.msBeforeStep = avg;
    // Slower than any screen it takes more to believe that the machine is not to blame: no gain at all over the whole way down
    if (this.uselessSteps >= USELESS_STEPS && (avg < SLOWEST_SCREEN_MS || avg > this.streakMs * 0.97)) {
      if (avg < SLOWEST_SCREEN_MS) this.screenMs = avg;
      else this.heldMs = avg;
      this.step = Math.max(0, this.step - USELESS_STEPS);
      this.uselessSteps = 0;
      this.calmMs = 0;
      this.isSlow = false;
      return true;
    }
    const last = avg > 40 ? BARE : BARE - 1;
    if (this.step >= last) return false;
    this.step++;
    this.calmMs = 0;
    if (this.trialMs < TRIAL_MS) this.failures = Math.min(MAX_FAILURES, this.failures + 1);
    this.trialMs = Infinity;
    return true;
  }

  /** A stretch without trouble. After enough of them a better step gets a try. */
  private rest(windowMs: number): boolean {
    this.calmMs += windowMs;
    if (this.calmMs >= PROVEN_MS) this.proven = this.step;
    if (this.trialMs < TRIAL_MS) {
      this.trialMs += windowMs;
      if (this.trialMs >= TRIAL_MS) this.failures = 0;
      return false;
    }
    // The finishing pass and what the bare picture has thrown away only come back with the next race
    if (this.step <= 1 || this.step === BARE || !this.isTimeToTry()) return false;
    this.tryBetter();
    return true;
  }
}
