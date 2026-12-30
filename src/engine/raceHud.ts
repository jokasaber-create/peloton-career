import { BreakCue, MOVE_ATTACK, RaceDirector } from './raceDirector';
import { PlayerGroups } from './groups';
import { LiveRiderSimState } from '../types/game';
import { possessive, SPRINT_CUE_TEXT, SprintCue, wheelDetail } from './sprintCoach';

/** From here on the race is about groups, not about "the breakaway". */
export const FINALE_GROUPS_M = 2000;

export type SituationTone = 'neutral' | 'good' | 'warn';

export interface Situation {
  lead: string;
  detail: string;
  tone: SituationTone;
}

const riders = (n: number) => (n === 1 ? '1 rider' : `${n} riders`);
const metres = (m: number) => `${Math.max(1, Math.round(m))} m`;
const sec = (s: number) => `${Math.max(1, Math.round(s))}s`;

/** A hole this big to the next rider means he is losing the group rather than riding in it. */
const LOSING_WHEEL_M = 6;
/** This far behind the first man the front group is a line, and the place in it matters more than being there. */
const OFF_THE_FRONT_M = 20;
/** This close to the line nobody is told to wait behind a wheel. */
export const LAST_METRES_M = 200;

/** Who is in front and where that leaves the player, in the last two kilometres. */
export function describeFinale(g: PlayerGroups, leftM = Infinity): Situation | null {
  if (g.groupNumber === 0) return null;
  if (g.finishedCount > 0) {
    // The winner is home, so what is left is a place and the company to fight for it
    const behind = g.behindSec === null ? '' : ` · next ${sec(g.behindSec)} back`;
    return { lead: `RIDING FOR P${g.place}`, detail: `${g.groupSize === 1 ? 'on your own' : `group of ${g.groupSize}`}${behind}`, tone: 'neutral' };
  }
  if (g.groupNumber === 1) {
    if (g.groupSize === 1) {
      return {
        lead: 'YOU ARE ALONE IN FRONT',
        detail: g.behindSec === null ? '' : `${sec(g.behindSec)} ahead of ${riders(g.behindSize)}`,
        tone: 'good',
      };
    }
    if (leftM < LAST_METRES_M || g.toHeadM > OFF_THE_FRONT_M) {
      return { lead: `FRONT GROUP (${g.groupSize})`, detail: g.toHeadM < 1 ? 'you lead it' : `you are P${g.place}, ${metres(g.toHeadM)} from the front`, tone: 'neutral' };
    }
    // Still counted with the group, but the wheel in front is going
    if (g.wheelGapM > LOSING_WHEEL_M) return { lead: `FRONT GROUP (${g.groupSize})`, detail: 'hold the wheel', tone: 'neutral' };
    return {
      lead: `FRONT GROUP (${g.groupSize}) · YOU ARE IN IT`,
      detail: g.behindSec === null || g.groupSize > 20 ? '' : `next group ${sec(g.behindSec)} back`,
      tone: 'good',
    };
  }
  return {
    lead: g.frontSize === 1 ? '1 RIDER IN FRONT' : `FRONT GROUP (${g.frontSize})`,
    detail: `you are ${sec(g.toFrontSec)} back`,
    tone: 'warn',
  };
}

/** The gaps that matter on a climb, where the bunch falls apart into small groups. */
export function describeClimb(g: PlayerGroups): Situation | null {
  if (g.groupNumber === 0 || g.groupCount < 2) return null;
  const isFront = g.aheadSec === null && g.finishedCount === 0;
  const ahead = isFront ? (g.toHeadM > OFF_THE_FRONT_M ? `Front group, ${metres(g.toHeadM)} to the first rider` : 'You are in the front group') : g.aheadSec === null ? `P${g.place}` : `${riders(g.aheadSize)} ${sec(g.aheadSec)} ahead`;
  const behind = g.behindSec === null ? 'nobody behind' : `${riders(g.behindSize)} ${sec(g.behindSec)} behind`;
  return { lead: `YOUR GROUP (${g.groupSize})`, detail: `${ahead} · ${behind}`, tone: isFront ? 'good' : 'neutral' };
}

/** For a rider who has lost the bunch: the group that can still be reached. */
export function describeDropped(g: PlayerGroups): Situation | null {
  if (g.groupNumber === 0 || g.aheadSec === null) return null;
  return {
    lead: g.groupSize === 1 ? 'DROPPED · ON YOUR OWN' : `DROPPED · GROUP OF ${g.groupSize}`,
    detail: `next: ${riders(g.aheadSize)} ${sec(g.aheadSec)} ahead`,
    tone: 'warn',
  };
}

const BUNCH_CLEAR_M = 20;
const DROPPED_M = 42;
/** A break this close is worth the effort, whatever is behind. */
const BRIDGE_REACH_M = 120;
/** Once on the way, the break is only given up when it is this far, or the bunch this close. */
const BRIDGE_LOST_M = 260;
const BRIDGE_LOST_CLEAR_M = 6;

export type RoadSpot =
  | { kind: 'bunch' }
  /** Between the bunch and the break. */
  | { kind: 'between'; toBreakM: number; bunchSec: number; isBridgeOn: boolean }
  /** Clear of the bunch with nobody ahead. */
  | { kind: 'clear'; bunchSec: number }
  | { kind: 'dropped' };

/** Where the player rides when not in the break. Distances in metres along the road. */
export function locateRider(i: {
  playerM: number;
  speedMs: number;
  bunchFrontM: number;
  bunchMiddleM: number;
  /** First rider of the player's own unbroken line. While that line reaches the bunch nobody in it is dropped. */
  groupHeadM: number;
  /** Nearest rider of a break or attack ahead, null when there is none. */
  breakM: number | null;
  /** On the way across already: that goes on until the break is reached, or clearly gone, or the bunch is back. */
  isBridging?: boolean;
}): RoadSpot {
  const clearM = i.playerM - i.bunchFrontM;
  if (clearM > (i.isBridging ? BRIDGE_LOST_CLEAR_M : BUNCH_CLEAR_M)) {
    const bunchSec = clearM / Math.max(4, i.speedMs);
    if (i.breakM === null || i.breakM <= i.playerM) return { kind: 'clear', bunchSec };
    const toBreakM = i.breakM - i.playerM;
    return { kind: 'between', toBreakM, bunchSec, isBridgeOn: toBreakM <= (i.isBridging ? BRIDGE_LOST_M : BRIDGE_REACH_M) || toBreakM < clearM };
  }
  return { kind: i.playerM < i.bunchMiddleM - DROPPED_M && i.groupHeadM < i.bunchMiddleM ? 'dropped' : 'bunch' };
}

/** The player rides after somebody up the road and is not with them yet. */
export function isBridgingToBreak(d: RaceDirector): boolean {
  return d.isPlayerBridging && !d.playerInBreak;
}

/** Riders the player can be riding towards. Company on the way across to a break is not among them. */
function isTarget(d: RaceDirector, r: LiveRiderSimState, i: number): boolean {
  if (r.finished || r.isPlayer) return false;
  return r.isBreakawayRider || (d.move[i] === MOVE_ATTACK && !(isBridgingToBreak(d) && d.phase === 'settled'));
}

function nearestTargetM(d: RaceDirector, riders: LiveRiderSimState[], playerM: number): number | null {
  let best: number | null = null;
  for (let i = 0; i < riders.length; i++) {
    if (!isTarget(d, riders[i], i) || riders[i].distanceM <= playerM) continue;
    if (best === null || riders[i].distanceM < best) best = riders[i].distanceM;
  }
  return best;
}

/** Whether the player rides neither in the break nor in an attack, so that the place on the road decides the cue. */
export function isLooseOnRoad(d: RaceDirector, riders: LiveRiderSimState[], player: LiveRiderSimState): boolean {
  if (d.playerInBreak) return false;
  if (!isBridgingToBreak(d)) return !d.playerInMove;
  const targetM = nearestTargetM(d, riders, player.distanceM);
  if (targetM === null || targetM - player.distanceM < JOIN_FROM_M) return false;
  if (d.phase === 'settled') return true; // the race itself says when a break has been reached
  // An attack is joined on its last wheel
  for (let i = 0; i < riders.length; i++) if (isTarget(d, riders[i], i) && riders[i].distanceM < player.distanceM) return false;
  return true;
}

export function spotPlayer(
  d: RaceDirector,
  riders: LiveRiderSimState[],
  player: LiveRiderSimState,
  groupHeadM: number,
  bunchMiddleM: number,
  wasOnBridge: boolean
): RoadSpot {
  if (d.bunchFrontM <= 0) return { kind: 'bunch' }; // the flag has just dropped and nobody has looked for the front yet
  return locateRider({
    playerM: player.distanceM,
    speedMs: player.speedMs,
    bunchFrontM: d.bunchFrontM,
    bunchMiddleM,
    groupHeadM,
    breakM: nearestTargetM(d, riders, player.distanceM),
    isBridging: wasOnBridge || isBridgingToBreak(d),
  });
}

/** An attack is worth following from here to here: closer you are in it already, further it is gone. */
const JOIN_FROM_M = 6;
const JOIN_TO_M = 70;

export interface OpenMove {
  /** Metres to its last man. */
  aheadM: number;
  /** One of our own is in it, so there is nothing to follow. */
  hasMate: boolean;
}

/** The attack ahead that asks for a decision, if there is one. `isMoving(i)` tells who is attacking. */
export function findOpenMove(
  field: ReadonlyArray<Pick<LiveRiderSimState, 'distanceM' | 'isTeammate'>>,
  playerM: number,
  isMoving: (i: number) => boolean
): OpenMove | null {
  let aheadM = Infinity;
  let hasMate = false;
  for (let i = 0; i < field.length; i++) {
    if (!isMoving(i)) continue;
    const d = field[i].distanceM - playerM;
    if (d <= 0) continue;
    if (d < aheadM) aheadM = d;
    if (field[i].isTeammate) hasMate = true;
  }
  return aheadM >= JOIN_FROM_M && aheadM <= JOIN_TO_M ? { aheadM, hasMate } : null;
}

export type ActionTone = 'go' | 'push' | 'work' | 'warn' | 'calm';

export interface NextAction {
  text: string;
  detail: string;
  tone: ActionTone;
  /** Shown at full size; the rest is one step smaller. */
  isUrgent: boolean;
  /** Shown at once although it is not urgent. */
  isInstant?: boolean;
  /** Names a power of its own. */
  hasWatts?: boolean;
  /** Only makes sense in the bunch, so it goes at once when the player loses it. */
  isBunchCue?: boolean;
}

/** A mate further ahead than this is waiting, his wheel cannot be taken yet. */
const HELPER_WAITS_M = 10;
const HELPER_BEHIND_M = -3;

export interface NextActionInput {
  sprintCue: SprintCue | null;
  breakCue: BreakCue | null;
  breakTurnSec: number;
  /** A power target for the climb is on screen, so no cue may name another one. */
  isPaced: boolean;
  /** Watts the pace on the front of the break asks of the player. */
  pullLowW: number;
  pullHighW: number;
  breakAttackerName: string | null;
  breakAttackerM: number;
  /** Easy watts in the wheels of the break and just after a turn. */
  sitLowW: number;
  sitHighW: number;
  easeW: number;
  /** Metres to the nearest break companion ahead. */
  toWheelM: number;
  /** What the player can hold alone to the line; null where the climb target already says it. */
  soloW: { lowW: number; highW: number } | null;
  spot: RoadSpot;
  /** The line above names the gaps already, so no second number is needed. */
  isGapShown: boolean;
  openMove: OpenMove | null;
  groupAheadSec: number | null;
  groupAheadSize: number;
  canCallHelp: boolean;
  /** Metres to the next crosswind sector; null when none is near. */
  crosswindInM: number | null;
  /** Metres to the next cobbled sector of a race built around them; null when none is near. */
  cobblesInM: number | null;
  isOnCobbles: boolean;
  /** What the rough road is called on this course. */
  roughWord?: string;
  /** Metres to the nearest rider ahead; Infinity when the road is empty. */
  gapAheadM: number;
  /** Place in the line the player is riding in. */
  linePlace: number;
  leftM: number;
  /** The player is riding hard enough to mean it. */
  isSurging: boolean;
  helperName: string | null;
  /** How far up the road he is. */
  helperAheadM: number;
  /** The mate who brings the player up to the front of the bunch. */
  escort: { name: string; aheadM: number; sideM: number } | null;
  /** One of them could come if the player asked. */
  canBringUp: boolean;
  isInGutter: boolean;
  /** Seconds from the second echelon, which he rides in, to the first. Null anywhere else. */
  secondEchelonSec: number | null;
  /** The wheel to follow into a bunch sprint. */
  wheel: { name: string; aheadM: number; sideM: number; isOn: boolean } | null;
  /** The sprint cue is about a line on the way, not the finish. */
  isForPoints: boolean;
}

export function createNextActionInput(): NextActionInput {
  return {
    sprintCue: null, breakCue: null, breakTurnSec: 0, isPaced: false, pullLowW: 0, pullHighW: 0, breakAttackerName: null, breakAttackerM: 0,
    sitLowW: 0, sitHighW: 0, easeW: 0, toWheelM: Infinity, soloW: null, spot: { kind: 'bunch' }, isGapShown: false, openMove: null,
    groupAheadSec: null, groupAheadSize: 0, canCallHelp: false, crosswindInM: null, cobblesInM: null, isOnCobbles: false, gapAheadM: Infinity, linePlace: 1, leftM: Infinity,
    isSurging: false, helperName: null, helperAheadM: 0, escort: null, canBringUp: false, isInGutter: false, secondEchelonSec: null, wheel: null, isForPoints: false,
  };
}

const watts = (w: { lowW: number; highW: number }) => `${w.lowW}–${w.highW} W`;
const joined = (...parts: Array<string | null>) => parts.filter(Boolean).join(' · ');
/** Room for every rider in the first echelon who is no further back than this. */
const ECHELON_SAFE_PLACE = 12;
/** Closer than this he has the wheel of the man who brings him up. */
const ESCORT_ON_M = 6;
/** Behind this place the holes open in front of you on the stones. */
const COBBLES_SAFE_PLACE = 10;
/** A gap on the stones: worth a cue from the first length on, too late for one after the second. */
const COBBLES_GAP_FROM_M = 4;
const COBBLES_GAP_TO_M = 40;

/** The one thing to do now, or nothing. */
export function pickNextAction(i: NextActionInput): NextAction | null {
  // Kilometres from the finish a bare GO reads as the end of the race
  const forWhat = i.isForPoints ? 'for sprint points' : '';
  if (i.sprintCue === 'go') return { text: SPRINT_CUE_TEXT.go, detail: forWhat, tone: 'go', isUrgent: true };
  if (i.sprintCue === 'keep_pushing' || i.sprintCue === 'to_the_line') {
    return { text: SPRINT_CUE_TEXT[i.sprintCue], detail: '', tone: 'go', isUrgent: false, isInstant: true };
  }
  if (i.breakCue === 'follow' && i.breakAttackerName) {
    return { text: `FOLLOW ${i.breakAttackerName.toUpperCase()}`, detail: metres(i.breakAttackerM), tone: 'push', isUrgent: true };
  }
  if (i.sprintCue === 'get_ready') return { text: SPRINT_CUE_TEXT.get_ready, detail: forWhat, tone: 'push', isUrgent: true };
  if (i.wheel && i.sprintCue !== 'wind_up') {
    const whose = `${possessive(i.wheel.name).toUpperCase()} WHEEL`;
    return i.wheel.isOn
      ? { text: `ON ${whose}`, detail: '', tone: 'calm', isUrgent: false, isBunchCue: true }
      : { text: `TAKE ${whose}`, detail: wheelDetail(i.wheel.aheadM, i.wheel.sideM), tone: 'push', isUrgent: false, isBunchCue: true };
  }
  if (i.sprintCue === 'wind_up') return { text: SPRINT_CUE_TEXT.wind_up, detail: '', tone: 'push', isUrgent: true };
  if (i.sprintCue) {
    return { text: SPRINT_CUE_TEXT[i.sprintCue], detail: forWhat, tone: i.sprintCue === 'move_up' ? 'push' : 'calm', isUrgent: false, isBunchCue: true };
  }
  const turnSec = Math.max(1, Math.round(i.breakTurnSec));
  switch (i.breakCue) {
    case 'pull':
      return {
        text: 'YOUR TURN · PULL',
        detail: joined(i.isPaced ? null : watts({ lowW: i.pullLowW, highW: i.pullHighW }), `${turnSec}s`),
        tone: 'work',
        isUrgent: true,
        hasWatts: !i.isPaced,
      };
    case 'swing_off':
      return { text: 'SWING OFF', detail: i.isPaced ? '' : `ease to ${i.easeW} W`, tone: 'calm', isUrgent: false, hasWatts: !i.isPaced };
    case 'next':
      return { text: 'YOUR TURN NEXT', detail: `in ${turnSec}s`, tone: 'work', isUrgent: false };
    case 'sit_on':
      // Easy watts in the wheels and a target for the climb say opposite things, and the climb decides
      if (i.isPaced) return null;
      return {
        text: 'SIT ON',
        detail: joined(watts({ lowW: i.sitLowW, highW: i.sitHighW }), i.breakTurnSec > 0 ? `your turn in ${turnSec}s` : null),
        tone: 'calm',
        isUrgent: false,
        hasWatts: true,
      };
    case 'finale':
      return { text: 'WATCH FOR ATTACKS', detail: 'save your legs', tone: 'calm', isUrgent: false };
    case 'close':
      return { text: 'CLOSE THE GAP', detail: metres(i.toWheelM), tone: 'push', isUrgent: true };
    case 'solo':
      return ridePace(i, null);
  }
  // A helper who is still behind has no wheel to give yet
  if (i.helperName && i.helperAheadM > HELPER_BEHIND_M) {
    if (i.helperAheadM > HELPER_WAITS_M) return { text: 'RIDE UP TO YOUR HELPER', detail: `${i.helperName} waits, ${metres(i.helperAheadM)}`, tone: 'push', isUrgent: false };
    return { text: 'TAKE THE WHEEL', detail: `${i.helperName} brings you back`, tone: 'push', isUrgent: false };
  }
  if (i.escort) {
    const { name, aheadM, sideM } = i.escort;
    const whose = `${possessive(name).toUpperCase()} WHEEL`;
    if (aheadM > 0.5 && aheadM < ESCORT_ON_M && Math.abs(sideM) < 1.2) return { text: `ON ${whose}`, detail: '', tone: 'calm', isUrgent: false, isInstant: true };
    return { text: `TAKE ${whose}`, detail: aheadM > 0.5 ? `${metres(aheadM)} ahead` : 'he is coming past you', tone: 'push', isUrgent: false, isInstant: true };
  }
  if (i.crosswindInM !== null && i.spot.kind === 'bunch') {
    const isSafe = i.linePlace <= ECHELON_SAFE_PLACE;
    return {
      text: `CROSSWIND · ${Math.max(10, Math.round(i.crosswindInM / 10) * 10)} m`,
      detail: isSafe ? 'well placed' : `move up now${i.canBringUp ? ' · E for help' : ''}`,
      tone: isSafe ? 'calm' : 'push',
      isUrgent: false,
      isInstant: true,
      isBunchCue: true,
    };
  }
  if (i.spot.kind === 'bunch' && i.isOnCobbles && i.gapAheadM > COBBLES_GAP_FROM_M && i.gapAheadM < COBBLES_GAP_TO_M) {
    return { text: 'HOLD THE WHEEL', detail: metres(i.gapAheadM), tone: 'push', isUrgent: true };
  }
  if (i.spot.kind === 'bunch' && i.cobblesInM !== null) {
    const isSafe = i.linePlace <= COBBLES_SAFE_PLACE;
    return {
      text: `${(i.roughWord ?? 'cobbles').toUpperCase()} · ${Math.max(10, Math.round(i.cobblesInM / 10) * 10)} m`,
      detail: isSafe ? 'well placed' : `move up${i.canBringUp ? ' · E for help' : ''}`,
      tone: isSafe ? 'calm' : 'push',
      isUrgent: false,
      isInstant: true,
      isBunchCue: true,
    };
  }
  if (i.secondEchelonSec !== null) return { text: 'SHARE THE WORK', detail: `second group, ${sec(i.secondEchelonSec)} back`, tone: 'work', isUrgent: false };
  if (i.isInGutter) return { text: 'MOVE UP', detail: 'no shelter this far back', tone: 'warn', isUrgent: true };
  if (i.openMove) {
    if (i.openMove.hasMate) return { text: 'LET HIM GO · SIT ON', detail: '', tone: 'calm', isUrgent: false };
    const m = metres(i.openMove.aheadM);
    return i.isSurging
      ? { text: 'CLOSE THE GAP', detail: m, tone: 'push', isUrgent: true }
      : { text: 'GO WITH IT?', detail: `attack ${m} ahead`, tone: 'calm', isUrgent: false };
  }
  switch (i.spot.kind) {
    case 'between':
      return i.spot.isBridgeOn
        ? { text: 'BRIDGE', detail: metres(i.spot.toBreakM), tone: 'push', isUrgent: true }
        : { text: 'SIT UP', detail: i.isGapShown ? '' : `bunch ${sec(i.spot.bunchSec)} back`, tone: 'calm', isUrgent: false };
    case 'clear':
      return ridePace(i, i.isGapShown ? null : `bunch ${sec(i.spot.bunchSec)} back`);
    case 'dropped': {
      const next = i.groupAheadSec === null ? null : `${riders(i.groupAheadSize)} ${sec(i.groupAheadSec)} ahead`;
      if (i.canCallHelp && i.leftM > 1500) return { text: 'PRESS Q FOR HELP', detail: next ?? '', tone: 'warn', isUrgent: false };
      if (i.groupAheadSec !== null && i.groupAheadSec <= CATCHABLE_SEC) {
        return { text: i.groupAheadSize === 1 ? 'CATCH THE RIDER' : 'CATCH THE GROUP', detail: next ?? '', tone: 'push', isUrgent: false };
      }
      // The line above already names the next group
      return ridePace(i, i.soloW ? null : next);
    }
  }
  return null;
}

/** A group this close can still be reached with one good effort. */
const CATCHABLE_SEC = 15;

function ridePace(i: NextActionInput, extra: string | null): NextAction {
  const solo = i.isPaced ? null : i.soloW;
  return { text: 'RIDE YOUR PACE', detail: joined(solo ? watts(solo) : null, extra), tone: 'calm', isUrgent: false, hasWatts: solo !== null };
}
