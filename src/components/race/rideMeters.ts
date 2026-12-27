import { computeLiveNp } from '../../utils/format';

/** Three seconds of the 60 Hz physics. */
const ROLLING_TICKS = 180;
const TRACE_SEC = 60;
const NP_WINDOW_SEC = 30;

/** Rolling 3-second power in a fixed ring buffer, so nothing is allocated while riding. */
export class RollingPower {
  private readonly buf = new Float32Array(ROLLING_TICKS);
  private idx = 0;
  private sum = 0;
  private count = 0;

  push(watts: number) {
    if (this.count < ROLLING_TICKS) this.count++;
    else this.sum -= this.buf[this.idx];
    this.buf[this.idx] = watts;
    this.sum += watts;
    this.idx = (this.idx + 1) % ROLLING_TICKS;
  }

  /** The average in whole watts, or `fallback` before the first sample. */
  read(fallback: number): number {
    return this.count > 0 ? Math.round(this.sum / this.count) : fallback;
  }
}

/** The power numbers of a ride: 3 s averages, a trace of the last minute and normalised power. */
export class RideMeters {
  /** What the trainer says. */
  readonly raw = new RollingPower();
  /** What reaches the road. */
  readonly applied = new RollingPower();
  // One value a second for the last minute
  private readonly traceBuf = new Uint16Array(TRACE_SEC);
  private traceIdx = 0;
  private traceCount = 0;
  private binSec = 0;
  private binSum = 0;
  private snapshot: number[] = [];
  private isSnapshotOld = false;
  // Normalised power: the fourth powers of a rolling 30 s average
  private readonly npBuf = new Float32Array(NP_WINDOW_SEC);
  private npIdx = 0;
  private npCount = 0;
  private npWindowSum = 0;
  private npFourthSum = 0;
  private npWindowCount = 0;

  tickRaw(watts: number, dtSec: number) {
    this.raw.push(watts);
    this.binSec += dtSec;
    this.binSum += watts * dtSec;
    if (this.binSec < 0.9999) return;
    this.addSecond(Math.round(this.binSum / this.binSec));
    this.binSec = 0;
    this.binSum = 0;
  }

  private addSecond(watts: number) {
    this.traceBuf[this.traceIdx] = watts;
    this.traceIdx = (this.traceIdx + 1) % TRACE_SEC;
    if (this.traceCount < TRACE_SEC) this.traceCount++;
    this.isSnapshotOld = true;

    if (this.npCount < NP_WINDOW_SEC) this.npCount++;
    else this.npWindowSum -= this.npBuf[this.npIdx];
    this.npBuf[this.npIdx] = watts;
    this.npWindowSum += watts;
    this.npIdx = (this.npIdx + 1) % NP_WINDOW_SEC;
    if (this.npCount === NP_WINDOW_SEC) {
      const avg = this.npWindowSum / NP_WINDOW_SEC;
      this.npFourthSum += avg * avg * avg * avg;
      this.npWindowCount++;
    }
  }

  /** Oldest second first. The same array until a new second is in. */
  trace(): number[] {
    if (this.isSnapshotOld) {
      this.isSnapshotOld = false;
      const next = new Array<number>(this.traceCount);
      const start = this.traceCount < TRACE_SEC ? 0 : this.traceIdx;
      for (let i = 0; i < this.traceCount; i++) next[i] = this.traceBuf[(start + i) % TRACE_SEC];
      this.snapshot = next;
    }
    return this.snapshot;
  }

  liveNpW(): number | null {
    return computeLiveNp(this.npFourthSum, this.npWindowCount);
  }
}
