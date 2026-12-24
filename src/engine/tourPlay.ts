import type { LiveRiderSimState, TourStandingEntry } from '../types/game';
import { formatOrdinal } from '../utils/format';

/** The overall classification as the race starts, by index into the start list. */
export interface TourPlay {
  /** Seconds behind the leader; Infinity for anyone out of it. */
  gapSec: Float64Array;
  /** Place overall, 0 for anyone out of it. */
  place: Int16Array;
  leader: number;
  player: number;
  /** The three men closest to a player who leads. */
  threats: number[];
}

const NEAR_SEC = 60;
/** With small gaps half the field is within a minute, so only these many places around the player count. */
const NEAR_PLACES = 6;
const THREATS = 3;

/** `ranked` is the overall classification, best first. Null before the first stage has been ridden. */
export function createTourPlay(riders: readonly LiveRiderSimState[], ranked: readonly TourStandingEntry[]): TourPlay | null {
  if (ranked.length === 0 || ranked[0].stagesDone === 0) return null;
  const indexOf = new Map(riders.map((r, i) => [r.id, i]));
  const gapSec = new Float64Array(riders.length).fill(Infinity);
  const place = new Int16Array(riders.length);
  ranked.forEach((e, k) => {
    const i = indexOf.get(e.riderId);
    if (i === undefined) return;
    // Rounded like the standings on the screen, so the two never disagree
    gapSec[i] = Math.round(e.gcTimeSec) - Math.round(ranked[0].gcTimeSec);
    place[i] = k + 1;
  });
  const player = riders.findIndex((r) => r.isPlayer);
  const leader = indexOf.get(ranked[0].riderId) ?? -1;
  const threats =
    leader >= 0 && leader === player
      ? riders.map((_, i) => i).filter((i) => i !== player && place[i] > 0 && !riders[i].isTeammate).sort((a, b) => place[a] - place[b]).slice(0, THREATS)
      : [];
  return { gapSec, place, leader, player, threats };
}

/** " He is 8 s ahead of you overall" for a man the player is racing in the tour, otherwise nothing. */
export function overallNote(tour: TourPlay | null, i: number): string {
  if (!tour || tour.player < 0 || i === tour.player || tour.place[i] === 0 || tour.place[tour.player] === 0) return '';
  const sec = tour.gapSec[i] - tour.gapSec[tour.player];
  if (Math.abs(sec) > NEAR_SEC || Math.abs(tour.place[i] - tour.place[tour.player]) > NEAR_PLACES) return '';
  return sec === 0 ? ' He has the same time as you overall' : ` He is ${Math.abs(sec)} s ${sec < 0 ? 'ahead of' : 'behind'} you overall`;
}

/** Said as a later stage starts: where the player stands and who is next. */
export function overallAtStart(tour: TourPlay, riders: readonly LiveRiderSimState[]): string | null {
  const mine = tour.player < 0 ? 0 : tour.place[tour.player];
  if (mine === 0) return null;
  // The nearest man who has come to the start
  let next = -1;
  for (let i = 0; i < riders.length; i++) {
    const p = tour.place[i];
    if (p === 0 || i === tour.player || (mine > 1 && p > mine)) continue;
    if (next < 0 || (mine === 1 ? p < tour.place[next] : p > tour.place[next])) next = i;
  }
  if (next < 0) return mine === 1 ? 'You lead the race overall' : `You are ${formatOrdinal(mine)} overall`;
  const { name } = riders[next];
  const who = name.slice(name.indexOf(' ') + 1);
  const sec = Math.abs(tour.gapSec[next] - tour.gapSec[tour.player]);
  if (mine === 1) return sec === 0 ? `You lead overall, on the same time as ${who}` : `You lead overall. ${who} is next, ${sec} s behind`;
  return `You are ${formatOrdinal(mine)} overall. Next is ${who}, ${sec === 0 ? 'on the same time' : `${sec} s ahead`}`;
}
