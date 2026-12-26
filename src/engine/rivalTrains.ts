import { LiveRiderSimState } from '../types/game';
import { riderEnergyPct } from './teamEnergy';

/**
 * Lead-out trains of the rival teams on a flat finish: two or three teams bring their men to the front, one shared
 * line each, strongest engine first and the sprinter last. All arrays are made once, before the race.
 */
export interface RivalTrain {
  sprinter: number;
  /** Helpers still in the line, front man first, as indexes into the start list. Only `size` of them count. */
  men: Int16Array;
  size: number;
  /** Metres to go when this team begins. */
  startM: number;
  /** The last man leaves the sprinter here. */
  releaseM: number;
  lane: number;
}

export interface RivalTrains {
  isPicked: boolean;
  count: number;
  trains: RivalTrain[];
  /** Train each rider belongs to, -1 for none, and his place in it, 0 for the front man. */
  trainOf: Int8Array;
  placeOf: Int8Array;
  hasTold: boolean;
}

const MAX_TRAINS = 3;
const MAX_MEN = 3;
const PICK_AT_M = 2250;
const RELEASED_BY_M = 200;
const REACH_M = 55;
const LOST_M = 65;
const MIN_ENERGY = 35;
const MIN_SPRINT = 68;
const LANE_M = 1.8;
/** The player's own train keeps this much road to itself. */
const PLAYER_LANE_M = 1.3;
/** With this much of the short reserve left the front man swings off. */
const EMPTY = 0.15;

export const createRivalTrains = (count: number): RivalTrains => ({
  isPicked: false,
  count: 0,
  trains: Array.from({ length: MAX_TRAINS }, () => ({ sprinter: -1, men: new Int16Array(MAX_MEN), size: 0, startM: 0, releaseM: 0, lane: 0 })),
  trainOf: new Int8Array(count).fill(-1),
  placeOf: new Int8Array(count),
  hasTold: false,
});

function isAble(r: LiveRiderSimState, isMoving: boolean, frontM: number): boolean {
  return (
    !r.isPlayer && !r.isTeammate && !r.finished && !r.isSpent && !r.isBreakawayRider && !isMoving &&
    frontM - r.distanceM < REACH_M && riderEnergyPct(r) > MIN_ENERGY
  );
}

function pick(t: RivalTrains, riders: LiveRiderSimState[], move: Uint8Array, frontM: number, rng: () => number) {
  const want = rng() < 0.6 ? 3 : 2;
  const firstLane = Math.floor(rng() * 3);
  while (t.count < want) {
    let best = -1;
    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      if (r.ratings.sprint < MIN_SPRINT || !isAble(r, move[i] !== 0, frontM)) continue;
      if (best >= 0 && r.ratings.sprint <= riders[best].ratings.sprint) continue;
      let isTaken = false;
      for (let k = 0; k < t.count; k++) if (riders[t.trains[k].sprinter].teamId === r.teamId) isTaken = true;
      let mates = 0;
      for (let j = 0; j < riders.length; j++) if (j !== i && riders[j].teamId === r.teamId && isAble(riders[j], move[j] !== 0, frontM)) mates++;
      if (!isTaken && mates >= 2) best = i;
    }
    if (best < 0) return;
    const train = t.trains[t.count];
    train.sprinter = best;
    train.size = 0;
    train.startM = 1400 + rng() * 800;
    train.releaseM = RELEASED_BY_M + rng() * 50;
    train.lane = ((firstLane + t.count) % 3 - 1) * LANE_M;
    t.trainOf[best] = t.count;
    while (train.size < MAX_MEN) {
      let next = -1;
      for (let j = 0; j < riders.length; j++) {
        if (t.trainOf[j] >= 0 || riders[j].teamId !== riders[best].teamId || !isAble(riders[j], move[j] !== 0, frontM)) continue;
        if (next < 0 || riders[j].ratings.flat * (riders[j].aiScale ?? 1) > riders[next].ratings.flat * (riders[next].aiScale ?? 1)) next = j;
      }
      if (next < 0) break;
      t.trainOf[next] = t.count;
      train.men[train.size++] = next;
    }
    // Whoever is furthest up takes the first pull, so nobody has to come past his own men
    const men = Array.from(train.men).slice(0, train.size).sort((a, b) => riders[b].distanceM - riders[a].distanceM);
    for (let n = 0; n < men.length; n++) train.men[n] = men[n];
    t.count++;
  }
}

/** Picks the trains once, then lets empty men swing off. Call every step on a flat finish; returns the radio line, once. */
export function stepRivalTrains(
  t: RivalTrains,
  riders: LiveRiderSimState[],
  move: Uint8Array,
  toGoM: number,
  frontM: number,
  pelotonDistM: number,
  /** Where the player's own train rides, or null when he has none. */
  playerLaneM: number | null,
  rng: () => number
): string | null {
  if (!t.isPicked) {
    if (toGoM > PICK_AT_M || toGoM < 1000) return null;
    t.isPicked = true;
    pick(t, riders, move, frontM, rng);
  }
  let news: string | null = null;
  for (let k = 0; k < t.count; k++) {
    const train = t.trains[k];
    if (toGoM > train.startM) continue;
    const s = riders[train.sprinter];
    const isLost = s.finished || s.isSpent === true || move[train.sprinter] !== 0 || s.distanceM < frontM - LOST_M;
    let kept = 0;
    for (let n = 0; n < train.size; n++) {
      const i = train.men[n];
      const r = riders[i];
      const isFront = kept === 0;
      const isOut = isLost || r.finished || r.isSpent || move[i] !== 0 || r.isBreakawayRider || Math.abs(r.distanceM - s.distanceM) > LOST_M;
      const isEmpty = isFront && r.wPrimeJ < r.wPrimeMaxJ * EMPTY;
      if (isOut || isEmpty || toGoM < train.releaseM) {
        t.trainOf[i] = -1;
        // He swings off to the nearer edge, away from his sprinter
        if (!isOut) r.leadoutPeelSide = train.lane > 0.5 || (train.lane > -0.5 && k % 2 === 0) ? 1 : -1;
        continue;
      }
      t.placeOf[i] = kept;
      train.men[kept++] = i;
    }
    train.size = kept;
    t.placeOf[train.sprinter] = kept;
    if (kept === 0) t.trainOf[train.sprinter] = -1;
    else if (!t.hasTold) {
      t.hasTold = true;
      const lane = trainLane(train, playerLaneM);
      news = `${s.teamCode} lines up its train ${lane < -0.6 ? 'on the left' : lane > 0.6 ? 'on the right' : 'in the middle'}`;
    }
  }
  // Whoever has done his pull and drifted back rides on with the rest
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (!r.isPlayer && !r.isTeammate && r.leadoutPeelSide !== undefined && r.distanceM < pelotonDistM - 10) r.leadoutPeelSide = undefined;
  }
  return news;
}

/** The line this train rides in; it makes room for the player's own train. */
export function trainLane(train: RivalTrain, playerLaneM: number | null): number {
  if (playerLaneM === null) return train.lane;
  const off = train.lane - playerLaneM;
  if (Math.abs(off) >= PLAYER_LANE_M) return train.lane;
  const side = off === 0 ? (playerLaneM > 0 ? -1 : 1) : Math.sign(off);
  const lane = playerLaneM + side * PLAYER_LANE_M;
  return Math.abs(lane) <= 2.9 ? lane : playerLaneM - side * PLAYER_LANE_M;
}

/** True once this rider's team has begun and he still has a place in the line. */
export function isInTrain(t: RivalTrains, i: number, toGoM: number): boolean {
  const k = t.trainOf[i];
  return k >= 0 && toGoM <= t.trains[k].startM && t.trains[k].size > 0;
}

/** `other` rides in the same train and has his place in front of `i`. Anybody else has to be passed. */
export function isMyWheel(t: RivalTrains, i: number, other: number): boolean {
  return other >= 0 && t.trainOf[i] >= 0 && t.trainOf[other] === t.trainOf[i] && t.placeOf[other] < t.placeOf[i];
}

/** One of the sprinters who got a train today. */
export function hasTrain(t: RivalTrains, i: number): boolean {
  for (let k = 0; k < t.count; k++) if (t.trains[k].sprinter === i) return true;
  return false;
}
