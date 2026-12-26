/**
 * Rolling estimate of how fast a chase is closing on the group ahead, in seconds per km ridden
 * by the chaser. Least-squares slope over the window so rank swaps and surges don't make it jump.
 */
const MIN_SAMPLES = 8;
const SAMPLE_INTERVAL_SEC = 1;
/** A jump this large between samples means the reference rider changed, not that the gap moved. */
const JUMP_SEC = 4;
/** A break needs a minute behind it before the word trend means anything. */
const BREAK_FROM_SEC = 60;
const BREAK_TREND_SEC = 90;
const BRIDGE_TREND_SEC = 20;

/** Up to here the gap counts as held, and from here on as closing fast, both in s/km. */
const HOLDING_BELOW = 1;
const FAST_ABOVE = 5;
/** The rate has to pass a limit by this much, and the old word has to have stood this long, before the word changes. */
const WORD_MARGIN = 0.8;
const WORD_HOLD_SEC = 20;
/** Both halves of the window have to tell the same story before the rate is worth a number. */
const STEADY_SPREAD = 0.35;
const STEADY_MIN = 1.5;
/** It has to stay that way for a while before the number shows, and once shown it may waver a little more. */
const STEADY_FROM_SEC = 10;
const STEADY_SLACK = 1.6;
/** A gap that explodes or collapses is told in words. */
const MAX_NUMBER = 15;

export type TrendWord = 'Growing' | 'Holding' | 'Closing' | 'Closing fast';

export interface GapTrendLabel {
  word: TrendWord;
  /** s/km, only where the rate is steady. */
  rate: number | null;
}

const wordFor = (rate: number): TrendWord =>
  rate <= -HOLDING_BELOW ? 'Growing' : rate < HOLDING_BELOW ? 'Holding' : rate < FAST_ABOVE ? 'Closing' : 'Closing fast';

export class GapTrend {
  private readonly km: Float64Array;
  private readonly gap: Float64Array;
  private count = 0;
  private head = 0;
  private lastSampleSec = -Infinity;
  private lastGapSec = 0;
  private word: TrendWord | null = null;
  private wordSinceSec = 0;
  private steadySinceSec: number | null = null;

  /** A break is followed over a full window; the player on his way across wants to know sooner. */
  constructor(private readonly windowSec = BRIDGE_TREND_SEC, private readonly minSamples = MIN_SAMPLES) {
    this.km = new Float64Array(windowSec + 1);
    this.gap = new Float64Array(windowSec + 1);
  }

  static forBreak() {
    return new GapTrend(BREAK_TREND_SEC, BREAK_FROM_SEC + 1);
  }

  reset() {
    this.count = 0;
    this.head = 0;
    this.lastSampleSec = -Infinity;
    this.word = null;
    this.steadySinceSec = null;
  }

  sample(elapsedSec: number, chaserDistM: number, gapSec: number) {
    if (elapsedSec - this.lastSampleSec < SAMPLE_INTERVAL_SEC) return;
    const jumpSec = gapSec - this.lastGapSec;
    if (this.count > 0 && Math.abs(jumpSec) > JUMP_SEC) {
      // A long window is worth keeping: the older gaps are moved to the new rider
      if (this.windowSec >= BREAK_TREND_SEC) for (let i = 0; i < this.gap.length; i++) this.gap[i] += jumpSec;
      else this.reset();
    }
    this.lastSampleSec = elapsedSec;
    this.lastGapSec = gapSec;
    this.km[this.head] = chaserDistM / 1000;
    this.gap[this.head] = gapSec;
    this.head = (this.head + 1) % this.km.length;
    this.count = Math.min(this.km.length, this.count + 1);
  }

  /** Positive = closing, negative = gap growing, null = not enough data yet. */
  closingSecPerKm(): number | null {
    return this.count < this.minSamples ? null : this.slope(0, this.count);
  }

  /** The trend in words. Call with the HUD; it keeps a word long enough to be believed. */
  label(nowSec: number): GapTrendLabel | null {
    const rate = this.closingSecPerKm();
    if (rate === null) return null;
    const next = wordFor(rate);
    if (this.word === null || (next !== this.word && nowSec - this.wordSinceSec >= WORD_HOLD_SEC && this.isClearOf(this.word, rate))) {
      this.word = next;
      this.wordSinceSec = nowSec;
    }
    const isShown = this.steadySinceSec !== null && nowSec - this.steadySinceSec >= STEADY_FROM_SEC;
    if (this.word !== next || next === 'Holding' || Math.abs(rate) > MAX_NUMBER || !this.isSteady(rate, isShown ? STEADY_SLACK : 1)) this.steadySinceSec = null;
    else this.steadySinceSec ??= nowSec;
    return { word: this.word, rate: isShown && this.steadySinceSec !== null ? Math.abs(rate) : null };
  }

  private isClearOf(word: TrendWord, rate: number): boolean {
    return wordFor(rate - WORD_MARGIN) !== word && wordFor(rate + WORD_MARGIN) !== word;
  }

  private isSteady(rate: number, slack: number): boolean {
    const half = this.count >> 1;
    const first = this.slope(0, half);
    const second = this.slope(half, this.count);
    return first !== null && second !== null && Math.abs(first - second) <= slack * Math.max(STEADY_MIN, Math.abs(rate) * STEADY_SPREAD);
  }

  /** Least squares over the samples from `from` up to `to`, the oldest one being 0. */
  private slope(from: number, to: number): number | null {
    const size = this.km.length;
    const first = (this.head - this.count + size) % size;
    const n = to - from;
    let mx = 0;
    let my = 0;
    for (let i = from; i < to; i++) {
      mx += this.km[(first + i) % size];
      my += this.gap[(first + i) % size];
    }
    mx /= n;
    my /= n;
    let sxy = 0;
    let sxx = 0;
    for (let i = from; i < to; i++) {
      const dx = this.km[(first + i) % size] - mx;
      sxy += dx * (this.gap[(first + i) % size] - my);
      sxx += dx * dx;
    }
    return sxx > 1e-6 ? -sxy / sxx : null;
  }
}
