/**
 * Rolling estimate of how fast a chase is closing on the group ahead, in seconds per km ridden
 * by the chaser. Least-squares slope over ~20 s of samples so rank swaps and surges don't make it jump.
 */
const WINDOW = 20;
const MIN_SAMPLES = 8;
const SAMPLE_INTERVAL_SEC = 1;
/** A jump this large between samples means the reference rider changed, not that the gap moved. */
const JUMP_RESET_SEC = 4;

export class GapTrend {
  private readonly km = new Float64Array(WINDOW);
  private readonly gap = new Float64Array(WINDOW);
  private count = 0;
  private head = 0;
  private lastSampleSec = -Infinity;
  private lastGapSec = 0;

  reset() {
    this.count = 0;
    this.head = 0;
    this.lastSampleSec = -Infinity;
  }

  sample(elapsedSec: number, chaserDistM: number, gapSec: number) {
    if (elapsedSec - this.lastSampleSec < SAMPLE_INTERVAL_SEC) return;
    if (this.count > 0 && Math.abs(gapSec - this.lastGapSec) > JUMP_RESET_SEC) this.reset();
    this.lastSampleSec = elapsedSec;
    this.lastGapSec = gapSec;
    this.km[this.head] = chaserDistM / 1000;
    this.gap[this.head] = gapSec;
    this.head = (this.head + 1) % WINDOW;
    this.count = Math.min(WINDOW, this.count + 1);
  }

  /** Positive = closing, negative = gap growing, null = not enough data yet. */
  closingSecPerKm(): number | null {
    const n = this.count;
    if (n < MIN_SAMPLES) return null;
    let mx = 0;
    let my = 0;
    for (let i = 0; i < n; i++) {
      mx += this.km[i];
      my += this.gap[i];
    }
    mx /= n;
    my /= n;
    let sxy = 0;
    let sxx = 0;
    for (let i = 0; i < n; i++) {
      const dx = this.km[i] - mx;
      sxy += dx * (this.gap[i] - my);
      sxx += dx * dx;
    }
    return sxx > 1e-6 ? -sxy / sxx : null;
  }
}
