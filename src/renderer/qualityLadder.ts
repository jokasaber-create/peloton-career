/** What the picture costs, step by step. Every step keeps its edges smooth: with the finishing pass off, the canvas does it. */
export interface QualityStep {
  /** Upper limit for the drawing resolution. */
  maxPixelRatio: number;
  hasPostProcess: boolean;
  fullDetailRiders: number;
  shadowRiders: number;
  /** Last resort: no shadows, no picture in picture, less at the roadside. */
  isBare?: boolean;
}

export const QUALITY_STEPS: QualityStep[] = [
  { maxPixelRatio: 1.25, hasPostProcess: true, fullDetailRiders: 3, shadowRiders: 6 },
  { maxPixelRatio: 1.25, hasPostProcess: false, fullDetailRiders: 3, shadowRiders: 6 },
  { maxPixelRatio: 1, hasPostProcess: false, fullDetailRiders: 3, shadowRiders: 6 },
  { maxPixelRatio: 1, hasPostProcess: false, fullDetailRiders: 1, shadowRiders: 4 },
  { maxPixelRatio: 0.85, hasPostProcess: false, fullDetailRiders: 0, shadowRiders: 4 },
  { maxPixelRatio: 0.8, hasPostProcess: false, fullDetailRiders: 0, shadowRiders: 2 },
  { maxPixelRatio: 0.8, hasPostProcess: false, fullDetailRiders: 0, shadowRiders: 0, isBare: true },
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

  reset() {
    this.step = 0;
    this.isSlow = false;
    this.slowWindows = 0;
    this.uselessSteps = 0;
    this.msBeforeStep = 0;
    this.count = 0;
    this.sumMs = 0;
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
    this.count = 0;
    this.sumMs = 0;
    return this.judge(avg, quick, isSteady);
  }

  private at(share: number): number {
    return this.frames[Math.floor((this.count - 1) * share)];
  }

  private judge(avg: number, quick: number, isSteady: boolean): boolean {
    // A faster frame than the screen was thought to manage proves it wrong
    if (isSteady && quick < this.screenMs * 0.92) this.screenMs = Math.max(SMOOTH_MS, quick);
    this.isSlow = avg > this.screenMs * 1.3;
    const isVerySlow = avg > Math.max(28, this.screenMs * 1.4);
    this.slowWindows = avg > this.screenMs * 1.16 ? this.slowWindows + 1 : 0;
    if (this.slowWindows < (isVerySlow ? 2 : 4)) return false;
    this.slowWindows = 0;

    // Cheaper pictures at the very same even pace: something else holds the frames back, so give the quality back
    this.uselessSteps = this.msBeforeStep > 0 && isSteady && avg > this.msBeforeStep * 0.96 ? this.uselessSteps + 1 : 0;
    this.msBeforeStep = avg;
    if (this.uselessSteps >= USELESS_STEPS && avg < SLOWEST_SCREEN_MS) {
      this.screenMs = avg;
      this.step = Math.max(0, this.step - USELESS_STEPS);
      this.uselessSteps = 0;
      this.isSlow = false;
      return true;
    }
    const last = avg > 40 ? BARE : BARE - 1;
    if (this.step >= last) return false;
    this.step++;
    return true;
  }
}
