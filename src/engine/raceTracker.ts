import { RaceStory, TeamOrder } from '../types/game';

const PEAK_TICKS = 360; // 6 s at 60 Hz
const LONG_SEC = 1200;
const SPRINT_ZONE_M = 700;
/** This far off the nearest rider counts as alone in front, and this close as caught again. */
const SOLO_CLEAR_M = 20;
const SOLO_CAUGHT_M = 8;
const SPRINT_ON_FTP = 1.8;
const SPRINT_OFF_FTP = 1.2;
const MAX_MOMENTS = 24;
/** The opening metres of a time trial are spent getting up to speed. */
const ON_TARGET_FROM_SEC = 20;
/** Shelter at the start and in the fight for the sprint says little about how the bunch was used. */
const SHELTER_FROM_SEC = 30;
const GOOD_DRAFT = 0.25;
/** Behind this place in the bunch every change of pace is felt. */
const BACK_FROM_PLACE = 20;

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
  private bunchSec = 0;
  private shelteredSec = 0;
  private backSec = 0;
  private placeAt300m: number | null = null;
  private goAtM: number | null = null;
  private sprintPeak6s = 0;
  private hasReachedBreak = false;
  private lastMoveAtM: number | null = null;
  private pacedSec = 0;
  private onTargetSec = 0;
  private readonly sectors: NonNullable<RaceStory['sectors']> = [];
  private readonly moments: NonNullable<RaceStory['moments']> = [];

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
    if (this.placeAt300m === null && leftM <= 300) this.placeAt300m = place;
    if (leftM < SPRINT_ZONE_M) {
      if (this.peakCount === PEAK_TICKS) this.sprintPeak6s = Math.max(this.sprintPeak6s, this.peakSum / PEAK_TICKS);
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

  /** Time in the bunch, away from climbs and the finale. Called with the HUD. */
  shelter(draft: number, dtSec: number, place = 1) {
    if (this.totalSec < SHELTER_FROM_SEC) return;
    this.bunchSec += dtSec;
    if (draft >= GOOD_DRAFT) this.shelteredSec += dtSec;
    if (place > BACK_FROM_PLACE) this.backSec += dtSec;
  }

  /** Time with a power target on screen in a time trial. */
  target(isOnTarget: boolean, dtSec: number) {
    if (this.totalSec < ON_TARGET_FROM_SEC) return;
    this.pacedSec += dtSec;
    if (isOnTarget) this.onTargetSec += dtSec;
  }

  sector(sector: number, place: number, gapSec: number) {
    this.sectors.push({ sector, place, gapSec });
  }

  /** The GO of the final sprint, metres from the line. Only the first one counts. */
  go(leftM: number) {
    this.goAtM ??= Math.round(leftM);
  }

  /** The player went up the road: on an attack of his own, or after somebody else's. */
  move(distanceM: number, isBreak = false) {
    this.lastMoveAtM = Math.round(distanceM);
    if (isBreak) this.hasReachedBreak = true;
  }

  /** Something worth reading back afterwards. The heavier ones stay when there are too many. */
  moment(distanceM: number, text: string, weight = 1) {
    if (this.moments.length < MAX_MOMENTS) this.moments.push({ atM: Math.round(distanceM), text, weight });
  }

  order(order: TeamOrder, distanceM: number) {
    this.orders.push({ order, atKm: Math.round(distanceM / 100) / 10 });
  }

  finish(place: number, moves: { followed: number; launched: number; turns: number }, isFlatFinish = false): RaceStory {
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
      bunchSec: Math.round(this.bunchSec),
      shelteredSec: Math.round(this.shelteredSec),
      backSec: Math.round(this.backSec),
      isFlatFinish,
      placeAt300m: this.placeAt300m,
      goAtM: this.goAtM,
      sprintPeak6sW: Math.round(this.sprintPeak6s),
      hasReachedBreak: this.hasReachedBreak,
      lastMoveAtM: this.lastMoveAtM,
      onTargetPct: this.pacedSec > 0 ? Math.round((this.onTargetSec / this.pacedSec) * 100) : null,
      sectors: this.sectors,
      moments: this.moments,
    };
  }
}
