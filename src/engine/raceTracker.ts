import { RaceStory, TeamOrder } from '../types/game';

const PEAK_TICKS = 360; // 6 s at 60 Hz
const LONG_SEC = 1200;
const SPRINT_ZONE_M = 700;
/** This far off the nearest rider counts as alone in front, and this close as caught again. */
const SOLO_CLEAR_M = 20;
const SOLO_CAUGHT_M = 8;
const SPRINT_ON_FTP = 1.8;
const SPRINT_OFF_FTP = 1.2;

/** Collects the player's race while it happens. Everything is preallocated, so ticking it is free of garbage. */
export class RaceStoryRecorder {
  private readonly peakBuf = new Float32Array(PEAK_TICKS);
  private peakIdx = 0;
  private peakCount = 0;
  private peakSum = 0;
  private peak6s = 0;
  private readonly secBuf = new Float32Array(LONG_SEC);
  private secCount = 0;
  private secSum = 0;
  private bestLong = 0;
  private binSum = 0;
  private binSec = 0;
  private totalSum = 0;
  private totalSec = 0;
  private offSec = 0;
  private sprintAtM: number | null = null;
  private sprintPlace: number | null = null;
  private placeAt1km: number | null = null;
  private inBreakSec = 0;
  private contactLostAtM: number | null = null;
  private soloFromM: number | null = null;
  private readonly orders: RaceStory['teamOrders'] = [];
  readonly timeChecks: RaceStory['timeChecks'] = [];

  constructor(private readonly ftp: number, private readonly totalM: number) {}

  tick(powerW: number, distanceM: number, place: number, isInBreak: boolean, dtSec: number) {
    if (this.peakCount === PEAK_TICKS) this.peakSum -= this.peakBuf[this.peakIdx];
    else this.peakCount++;
    this.peakBuf[this.peakIdx] = powerW;
    this.peakSum += powerW;
    this.peakIdx = (this.peakIdx + 1) % PEAK_TICKS;
    if (this.peakCount === PEAK_TICKS) this.peak6s = Math.max(this.peak6s, this.peakSum / PEAK_TICKS);

    this.totalSum += powerW * dtSec;
    this.totalSec += dtSec;
    this.binSum += powerW * dtSec;
    this.binSec += dtSec;
    if (this.binSec >= 0.9999) {
      const mean = this.binSum / this.binSec;
      const k = this.secCount % LONG_SEC;
      if (this.secCount >= LONG_SEC) this.secSum -= this.secBuf[k];
      this.secBuf[k] = mean;
      this.secSum += mean;
      this.secCount++;
      if (this.secCount >= LONG_SEC) this.bestLong = Math.max(this.bestLong, this.secSum / LONG_SEC);
      this.binSum = 0;
      this.binSec = 0;
    }

    if (isInBreak) this.inBreakSec += dtSec;
    const leftM = this.totalM - distanceM;
    if (this.placeAt1km === null && leftM <= 1000 && this.totalM > 1000) this.placeAt1km = place;
    if (leftM < SPRINT_ZONE_M) {
      if (powerW >= this.ftp * SPRINT_ON_FTP) {
        this.offSec = 0;
        if (this.sprintAtM === null) {
          this.sprintAtM = Math.round(leftM);
          this.sprintPlace = place;
        }
      } else if (powerW < this.ftp * SPRINT_OFF_FTP && this.sprintAtM !== null && leftM > 250) {
        // That was only a surge, the real sprint is still to come
        this.offSec += dtSec;
        if (this.offSec > 3) this.sprintAtM = this.sprintPlace = null;
      }
    }
  }

  /**
   * Company on the road. `isBehindBunch`: the player has lost the main group. `leadM`: metres to the next rider
   * behind when the player leads the race, null otherwise. Both start over on contact, so the last loss counts.
   */
  company(distanceM: number, isBehindBunch: boolean, leadM: number | null) {
    if (!isBehindBunch) this.contactLostAtM = null;
    else if (this.contactLostAtM === null) this.contactLostAtM = Math.round(distanceM);
    if (leadM === null || leadM < SOLO_CAUGHT_M) this.soloFromM = null;
    else if (this.soloFromM === null && leadM >= SOLO_CLEAR_M) this.soloFromM = Math.round(distanceM);
  }

  order(order: TeamOrder, distanceM: number) {
    this.orders.push({ order, atKm: Math.round(distanceM / 100) / 10 });
  }

  finish(place: number, moves: { followed: number; launched: number; turns: number }): RaceStory {
    const isLong = this.secCount >= LONG_SEC;
    return {
      peak6sW: Math.round(this.peak6s),
      best20mW: Math.round(isLong ? this.bestLong : this.totalSum / Math.max(1e-6, this.totalSec)),
      best20mSec: isLong ? LONG_SEC : Math.round(this.totalSec),
      sprintOpenedAtM: this.sprintAtM,
      sprintOpenedFromPlace: this.sprintPlace,
      placeAt1km: this.placeAt1km,
      placesGainedLastKm: this.placeAt1km === null ? 0 : this.placeAt1km - place,
      timeInBreakSec: Math.round(this.inBreakSec),
      breakTurnsTaken: moves.turns,
      attacksFollowed: moves.followed,
      attacksLaunched: moves.launched,
      teamOrders: this.orders,
      contactLostAtM: this.contactLostAtM,
      soloFromM: place === 1 ? this.soloFromM : null,
      timeChecks: this.timeChecks,
    };
  }
}
