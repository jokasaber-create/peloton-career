import { LiveRiderSimState } from '../../types/game';
import { MOVE_NONE, RaceDirector, say } from '../raceDirector';
import { linePct } from './fieldPower';
import { ECHELON_GAP_M, ECHELON_SIZE, SPLIT_TEMPO } from './roadConditions';

/**
 * The second echelon. Whoever finds no room in the first one hangs in the gutter for a moment, until enough of them
 * commit to a line of their own. They share the wind and ride against the gap: how well depends on who is in it, as
 * a team with several men in front has no reason to work, and on the turns the player takes.
 */
export interface SecondEchelon {
  isOn: boolean;
  isMember: Uint8Array;
  /** First group on the road that is not a break: last man in it. */
  firstTailM: number;
  leadM: number;
  gapSec: number;
  /** Share of the men who want to work, 0-1. */
  will: number;
  /** Fresh turns by the player, which wear off slowly. */
  spirit: number;
  playerTurns: number;
  /** How hard the first echelon rides on once the wind sector is over. */
  frontTempo: number;
  /** The player rode across from the second to the first, and has found room there. */
  isPlayerAcross: boolean;
  inGutterSec: number;
  sinceSec: number;
  /** Man on the front who swings off, -1 for none. */
  easing: number;
  turnEndSec: number;
  pullSec: number;
  wasIn: boolean;
  isGapTold: boolean;
  toldSec: number;
  isBridgeTold: boolean;
  /** Team that drives the first echelon on, -1 for none, and its men there. */
  driver: number;
  driverMen: number;
  isFrontTold: boolean;
}

export const createSecondEchelon = (count: number): SecondEchelon => ({
  isOn: false, isMember: new Uint8Array(count), firstTailM: 0, leadM: 0, gapSec: 0, will: 0, spirit: 0, playerTurns: 0, frontTempo: SPLIT_TEMPO,
  isPlayerAcross: false, inGutterSec: 0, sinceSec: 0, easing: -1, turnEndSec: 0, pullSec: 0, wasIn: false, isGapTold: false, toldSec: -Infinity, isBridgeTold: false,
  driver: -1, driverMen: 0, isFrontTold: false,
});

/** So many have to commit, after this long in the gutter. */
const COMMIT_MEN = 6;
const COMMIT_SEC = 5;
/** Riders this far behind the first of them still get a place, and a man this far off the front has gone. */
const REACH_M = 75;
const GONE_M = 12;
const REACH_SPARE = 4;
const TURN_SEC = 10;
/** The most the front man gives, and the men who close up behind him. */
const PULL_MAX_PCT = 1.1;
const CLOSE_MAX_PCT = 1.12;
const WHEEL_M = 2.1;
/** A team with this many in the first echelon does not help to bring the others back. */
const CONTENT_MEN = 3;
/** With this many it rides on. */
const DRIVE_MEN = 4;
const DRIVE_TEMPO = 0.99;
/** After a stretch that nobody had planned for, so that those behind have a chance to come back. */
const DRIVE_RISING_TEMPO = 0.95;
const TRUCE_TEMPO = 0.86;
/** Metres per second they gain on the first echelon when all of them work, and lose when nobody does. */
const GAIN_MS = 0.75;
const LOSS_MS = -0.45;
/** Out of the wind a line of men who work is a little faster. */
const ROAD_GAIN_MS = 0.25;
const BRIDGE_SEC = 5;
/** Too far back to come together again. */
const LOST_SEC = 30;
/** Room for the player who came across by himself. */
const ACROSS_ROOM = 5;
const PLAYER_PULL_FTP = 0.75;
const PLAYER_TURN_SEC = 7;
/** Pause between two words about it on the radio. */
const WORDS_SEC = 40;
/** In front for this long after the split, he has made it. */
const FRONT_SEC = 10;

export const echelonRoomFor = (e: SecondEchelon | undefined, r: LiveRiderSimState) => (r.isPlayer && e?.isPlayerAcross ? ECHELON_SIZE + ACROSS_ROOM : ECHELON_SIZE);

const isRiding = (d: RaceDirector, riders: LiveRiderSimState[], i: number) => !riders[i].finished && !riders[i].isBreakawayRider && d.move[i] === MOVE_NONE && !(riders[i].isPlayer && d.playerInBreak);

const _teamMen: number[] = [];

/** Who is in the first echelon: from the front of the bunch to the first real hole, or as many as fit. */
function readFirst(d: RaceDirector, riders: LiveRiderSimState[], sorted: LiveRiderSimState[]): number {
  const e = d.second;
  let men = 0;
  let last = 0;
  _teamMen.length = d.teamIds.length;
  _teamMen.fill(0);
  for (let k = 0; k < sorted.length; k++) {
    const r = sorted[k];
    const i = riders.indexOf(r);
    if (!isRiding(d, riders, i)) continue;
    if (e.isMember[i] || men >= ECHELON_SIZE || (men >= 8 && last - r.distanceM > ECHELON_GAP_M)) break;
    men++;
    last = r.distanceM;
    _teamMen[d.teamIds.indexOf(r.teamId)]++;
  }
  e.firstTailM = last;
  return men;
}

function dissolve(e: SecondEchelon) {
  e.isOn = false;
  e.isMember.fill(0);
  e.inGutterSec = 0;
  e.easing = -1;
  e.isGapTold = false;
  e.isBridgeTold = false;
  e.wasIn = false;
}

/** Call once per step on a course with open sectors. `isWindy` says that the side wind blows where the bunch rides now. */
export function stepSecondEchelon(
  d: RaceDirector, riders: LiveRiderSimState[], sorted: LiveRiderSimState[], isWindy: boolean, isFinale: boolean, nowSec: number, dtSec: number, playerFtp: number, isChaseOrdered: boolean
): void {
  const e = d.second;
  if (isFinale) {
    if (e.isOn) dissolve(e);
    return;
  }
  if (!e.isOn && !isWindy) {
    e.inGutterSec = 0;
    e.isPlayerAcross = false;
    return;
  }
  const player = d.playerIdx >= 0 ? riders[d.playerIdx] : null;
  const firstMen = readFirst(d, riders, sorted);
  if (firstMen < 8) return;

  if (!e.isOn) {
    let able = 0;
    let headM = -1;
    for (const r of sorted) {
      const i = riders.indexOf(r);
      if (!isRiding(d, riders, i) || r.distanceM >= e.firstTailM) continue;
      if (headM < 0) headM = r.distanceM;
      if (headM - r.distanceM < REACH_M && !r.isPlayer && !r.isSpent) able++;
    }
    e.inGutterSec = able >= COMMIT_MEN ? e.inGutterSec + dtSec : 0;
    if (e.inGutterSec < COMMIT_SEC) return;
    e.isOn = true;
    e.sinceSec = nowSec;
    e.turnEndSec = nowSec + TURN_SEC;
    e.spirit = 0;
    e.isPlayerAcross = false;
    e.leadM = headM;
    // Who has the numbers in front rides on, otherwise they look at each other as soon as the road is sheltered
    let team = 0;
    for (let t = 1; t < _teamMen.length; t++) if (_teamMen[t] > _teamMen[team]) team = t;
    const isDriven = _teamMen[team] >= DRIVE_MEN;
    e.frontTempo = isDriven ? (d.wind?.kind === 'rise' ? DRIVE_RISING_TEMPO : DRIVE_TEMPO) : TRUCE_TEMPO;
    e.driver = isDriven ? team : -1;
    e.driverMen = _teamMen[team];
    e.isFrontTold = false;
  }

  // Everybody between the first and the last of them belongs to it. A man who jumps off the front has left
  let men = 0;
  let willing = 0;
  let lead = -1;
  let aheadOfLead = -1;
  for (let k = 0; k < sorted.length; k++) {
    const r = sorted[k];
    const i = riders.indexOf(r);
    let isIn = isRiding(d, riders, i) && r.distanceM < e.firstTailM && men < ECHELON_SIZE + REACH_SPARE;
    if (isIn && lead >= 0) isIn = riders[lead].distanceM - r.distanceM < REACH_M;
    else if (isIn && !e.isMember[i]) isIn = r.distanceM <= e.leadM + 1;
    e.isMember[i] = isIn ? 1 : 0;
    if (!isIn) continue;
    men++;
    if (lead < 0) lead = i;
    else if (men === 2 && riders[lead].isPlayer && riders[lead].distanceM - r.distanceM > GONE_M) aheadOfLead = lead;
    if (_teamMen[d.teamIds.indexOf(r.teamId)] < CONTENT_MEN || r.isPlayer || (isChaseOrdered && r.isTeammate)) willing++;
    if (aheadOfLead === lead && men === 2) lead = i;
  }
  if (aheadOfLead >= 0) {
    e.isMember[aheadOfLead] = 0;
    men--;
  }
  if (lead < 0 || men < 4) {
    dissolve(e);
    return;
  }
  e.leadM = riders[lead].distanceM;
  e.gapSec = (e.firstTailM - e.leadM) / Math.max(6, riders[lead].speedMs);
  e.will = willing / men;

  const isPlayerIn = player !== null && e.isMember[d.playerIdx] === 1;
  if (isPlayerIn && player) {
    if (player.distanceM > e.leadM - 1.5 && player.powerW > playerFtp * PLAYER_PULL_FTP) {
      e.pullSec += dtSec;
      if (e.pullSec >= PLAYER_TURN_SEC) {
        e.pullSec = 0;
        e.playerTurns++;
        e.spirit = Math.min(1, e.spirit + 0.5);
        if (nowSec - e.toldSec > WORDS_SEC) {
          e.toldSec = nowSec;
          say(d, nowSec, `Good turn. ${Math.max(1, Math.round(e.gapSec))} s to the first echelon`);
        }
      }
    } else e.pullSec = 0;
    if (!e.isGapTold && nowSec - e.sinceSec > 3 && e.gapSec >= 2) {
      e.isGapTold = true;
      e.toldSec = nowSec;
      say(d, nowSec, `Second echelon, ${Math.round(e.gapSec)} s back. ${e.will > 0.5 ? 'Work with them' : 'Few here want to work, so take your turns'}`, true);
    } else if (!e.isBridgeTold && e.isGapTold && nowSec - e.toldSec > 15 && e.gapSec < BRIDGE_SEC) {
      e.isBridgeTold = true;
      e.toldSec = nowSec;
      say(d, nowSec, `The first echelon is ${Math.max(1, Math.round(e.gapSec))} s ahead. One hard effort takes you across`, true);
    }
  } else if (e.wasIn && player && player.distanceM > e.leadM + GONE_M - 2) e.isPlayerAcross = true;
  if (!isPlayerIn && !e.isFrontTold && nowSec - e.sinceSec > FRONT_SEC && player && player.distanceM >= e.firstTailM - 2 && !d.playerInBreak) {
    e.isFrontTold = true;
    const who = e.driver === d.playerTeamIdx ? `We have ${e.driverMen} men here and drive it on` : `${d.teamCodes[e.driver]} has ${e.driverMen} men here and drives it on`;
    say(d, nowSec, `The bunch has split and you are in front. ${e.driver >= 0 ? who : 'No team has the numbers to drive it'}`, true);
  }
  if (isPlayerIn) e.wasIn = true;
  else if (e.wasIn && e.isPlayerAcross && player && player.distanceM > e.firstTailM - 3) {
    e.wasIn = false;
    say(d, nowSec, 'You are across to the first echelon. Take a wheel and recover', true);
  }
  e.spirit = Math.max(0, e.spirit - dtSec / 60);

  if (nowSec >= e.turnEndSec || (e.easing >= 0 && !e.isMember[e.easing])) {
    e.easing = nowSec >= e.turnEndSec && !riders[lead].isPlayer ? lead : -1;
    e.turnEndSec = nowSec + TURN_SEC;
  }
  if (!isWindy && e.gapSec * riders[lead].speedMs < 9) {
    if (isPlayerIn || (player && player.distanceM > e.leadM)) say(d, nowSec, 'The echelons come back together', true);
    dissolve(e);
  } else if (e.gapSec > LOST_SEC) dissolve(e);
}

/** The gap in seconds while he rides in the second echelon and it is a real gap, otherwise null. */
export function secondEchelonSec(d: RaceDirector): number | null {
  return d.second.isOn && d.second.isGapTold && d.second.isMember[d.playerIdx] === 1 && d.second.gapSec >= 1 ? d.second.gapSec : null;
}

/** What a man of the second echelon gives: his turn in the wind, or what it takes to stay on the wheel. */
export function secondEchelonPct(
  d: RaceDirector, riders: LiveRiderSimState[], i: number, isWindy: boolean, headwindMs: number, grade: number, ftpW: number
): number {
  const e = d.second;
  const r = riders[i];
  let ahead = -1;
  let aheadM = Infinity;
  let behindM = Infinity;
  let menAhead = 0;
  for (let j = 0; j < riders.length; j++) {
    if (j === i || !e.isMember[j]) continue;
    const m = riders[j].distanceM - r.distanceM;
    if (m > 0) menAhead++;
    // A player who lets the wheel go is passed, not waited for
    if (m > 0 && m < aheadM && !(riders[j].isPlayer && riders[j].speedMs < d.bunchSlowMs - 0.7)) {
      aheadM = m;
      ahead = j;
    } else if (m <= 0 && -m < behindM) behindM = -m;
  }
  if (ahead >= 0) {
    const wantMs = riders[ahead].speedMs + Math.max(-1, Math.min(1.5, (aheadM - WHEEL_M) * 0.3));
    return linePct(r, i === e.easing && menAhead < 3 ? wantMs - 0.4 : wantMs, headwindMs, grade, ftpW, CLOSE_MAX_PCT);
  }
  const work = Math.min(1, Math.max(0, (e.will - 0.35) / 0.5) * 0.75 + e.spirit * 0.5);
  let wantMs = d.bunchSlowMs + LOSS_MS + (GAIN_MS - LOSS_MS) * work + (isWindy ? 0 : ROAD_GAIN_MS);
  if (i === e.easing) wantMs -= 0.7;
  // With a hole behind him he waits for the others
  if (behindM < Infinity && behindM > 6) wantMs -= Math.min(1.5, (behindM - 6) * 0.15);
  return linePct(r, wantMs, headwindMs, grade, ftpW, PULL_MAX_PCT);
}
