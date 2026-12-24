import { LiveRiderSimState } from '../types/game';
import { formatOrdinal, formatSurname } from '../utils/format';
import type { Situation } from './raceHud';

export const TT_SECTORS = 6;
/** No sector toast this close to an official time check, which has a message of its own. */
const CHECK_CLEAR_M = 300;
/** A rival still on his way through a sector is judged on his speed so far once this long has passed. */
const SETTLE_SEC = 5;
/** The names in the pill stay at least this long. */
const NAME_HOLD_SEC = 5;
/** A place counts once it has held this long, and is told at most this often. */
const PLACE_HOLD_SEC = 5;
const PLACE_CALL_SEC = 45;
/** The order means nothing in the first seconds. */
export const TT_ORDER_FROM_SEC = 20;

export interface SectorResult {
  /** 1 to 6. */
  sector: number;
  /** Place on time over this sector alone. */
  place: number;
  /** Seconds to the fastest rival over this sector; negative when the player was faster than all of them. */
  gapSec: number;
  /** An official check is so near that the result is only kept for afterwards. */
  isQuiet: boolean;
}

export interface PlaceNews {
  place: number;
  isUp: boolean;
}

/**
 * The duel inside a time trial: sector times for the whole field, the rivals just ahead and behind on the clock, and
 * places won and lost. `tick` runs with the physics and allocates nothing; everything else runs with the HUD.
 */
export class TtDuel {
  private readonly sectorM: number;
  /** When each rider passed the end of each sector; column 0 is the start. NaN until then. */
  private readonly passed: Float64Array;
  private readonly nextEnd: Uint8Array;
  private readonly playerIdx: number;
  private told = 0;
  private nowSec = 0;
  private ahead: LiveRiderSimState | null = null;
  private behind: LiveRiderSimState | null = null;
  private namedSec = -Infinity;
  private toldPlace = 0;
  private heldPlace = 0;
  private heldSec = 0;
  private callSec = -Infinity;

  constructor(private readonly riders: LiveRiderSimState[], totalM: number, private readonly checksM: readonly number[]) {
    this.sectorM = totalM / TT_SECTORS;
    this.passed = new Float64Array(riders.length * (TT_SECTORS + 1)).fill(NaN);
    for (let i = 0; i < riders.length; i++) this.passed[i * (TT_SECTORS + 1)] = 0;
    this.nextEnd = new Uint8Array(riders.length).fill(1);
    this.playerIdx = riders.findIndex((r) => r.isPlayer);
  }

  tick(nowSec: number) {
    this.nowSec = nowSec;
    for (let i = 0; i < this.riders.length; i++) {
      const k = this.nextEnd[i];
      if (k > TT_SECTORS) continue;
      const r = this.riders[i];
      // The last sector ends at the line, where the distance stops
      if (k === TT_SECTORS ? !r.finished : r.distanceM < k * this.sectorM) continue;
      this.passed[i * (TT_SECTORS + 1) + k] = r.finished ? r.finishTimeSec : nowSec - (r.distanceM - k * this.sectorM) / Math.max(1, r.speedMs);
      this.nextEnd[i] = k + 1;
    }
  }

  /** Time over sector k, or what it will be at the speed so far. */
  private sectorSec(i: number, k: number): number {
    const row = i * (TT_SECTORS + 1);
    const from = this.passed[row + k - 1];
    const to = this.passed[row + k];
    if (!Number.isNaN(to)) return to - from;
    if (Number.isNaN(from)) return Infinity; // not even in it yet, so far behind
    const share = (this.riders[i].distanceM - (k - 1) * this.sectorM) / this.sectorM;
    return share > 0.05 ? (this.nowSec - from) / share : Infinity;
  }

  private readSector(k: number): SectorResult {
    const mine = this.sectorSec(this.playerIdx, k);
    let best = Infinity;
    let place = 1;
    for (let i = 0; i < this.riders.length; i++) {
      if (i === this.playerIdx) continue;
      const t = this.sectorSec(i, k);
      if (t < best) best = t;
      if (t < mine) place++;
    }
    const endM = k * this.sectorM;
    return {
      sector: k,
      place,
      gapSec: Math.round((mine - best) * 10) / 10,
      isQuiet: k === TT_SECTORS || this.checksM.some((m) => Math.abs(m - endM) < CHECK_CLEAR_M),
    };
  }

  /** The next finished sector whose order is settled, once each. */
  takeSector(): SectorResult | null {
    const k = this.told + 1;
    if (k >= this.nextEnd[this.playerIdx]) return null;
    const row = this.playerIdx * (TT_SECTORS + 1);
    const mine = this.sectorSec(this.playerIdx, k);
    if (this.nowSec - this.passed[row + k] < SETTLE_SEC && !this.riders[this.playerIdx].finished) {
      for (let i = 0; i < this.riders.length; i++) {
        const from = this.passed[i * (TT_SECTORS + 1) + k - 1];
        // Still out there with a chance to be faster
        if (this.nextEnd[i] <= k && (Number.isNaN(from) || this.nowSec - from < mine)) return null;
      }
    }
    this.told = k;
    return this.readSector(k);
  }

  /** "P6", "2.4s to Bjerg · 0.8s ahead of Skov". */
  pill(player: LiveRiderSimState): Situation {
    let ahead: LiveRiderSimState | null = null;
    let behind: LiveRiderSimState | null = null;
    for (let i = 0; i < this.riders.length; i++) {
      const r = this.riders[i];
      if (r.position === player.position - 1) ahead = r;
      else if (r.position === player.position + 1) behind = r;
    }
    if ((ahead !== this.ahead || behind !== this.behind) && this.nowSec - this.namedSec >= NAME_HOLD_SEC) {
      this.ahead = ahead;
      this.behind = behind;
      this.namedSec = this.nowSec;
    }
    // The names stay a while, so the words follow the gap: a man just passed is behind, whatever he was before
    const parts = [this.ahead, this.behind].filter((r): r is LiveRiderSimState => r !== null).map((r) => {
      const gap = player.gapToLeaderSec - r.gapToLeaderSec;
      if (Math.abs(gap) < 0.05) return `level with ${formatSurname(r.name)}`;
      return r.position < player.position ? `${Math.max(0, gap).toFixed(1)}s to ${formatSurname(r.name)}` : `${Math.max(0, -gap).toFixed(1)}s ahead of ${formatSurname(r.name)}`;
    });
    return { lead: `P${player.position}`, detail: parts.join(' · '), tone: player.position === 1 ? 'good' : 'neutral' };
  }

  /** A place won or lost that has held for a while. */
  takePlaceNews(place: number): PlaceNews | null {
    if (place !== this.heldPlace) {
      this.heldPlace = place;
      this.heldSec = this.nowSec;
    }
    if (this.nowSec - this.heldSec < PLACE_HOLD_SEC) return null;
    if (this.toldPlace === 0) this.toldPlace = place;
    if (place === this.toldPlace || this.nowSec - this.callSec < PLACE_CALL_SEC) return null;
    const news = { place, isUp: place < this.toldPlace };
    this.toldPlace = place;
    this.callSec = this.nowSec;
    return news;
  }
}

export function sectorText(s: SectorResult): string {
  return s.place === 1
    ? `SECTOR ${s.sector}: FASTEST · by ${Math.max(0, -s.gapSec).toFixed(1)}s`
    : `SECTOR ${s.sector}: ${formatOrdinal(s.place)} fastest · +${Math.max(0, s.gapSec).toFixed(1)}s`;
}
