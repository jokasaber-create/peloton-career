import { BreakCue } from './raceDirector';
import { PlayerGroups } from './groups';
import { LiveRiderSimState } from '../types/game';
import { SPRINT_CUE_TEXT, SprintCue } from './sprintCoach';

/** From here on the race is about groups, not about "the breakaway". */
export const FINALE_GROUPS_M = 2000;

export type SituationTone = 'neutral' | 'good' | 'warn';

export interface Situation {
  lead: string;
  detail: string;
  tone: SituationTone;
}

const riders = (n: number) => (n === 1 ? '1 rider' : `${n} riders`);
const sec = (s: number) => `${Math.max(1, Math.round(s))}s`;

/** Who is in front and where that leaves the player, in the last two kilometres. */
export function describeFinale(g: PlayerGroups): Situation | null {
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
  const ahead = isFront ? 'You are in the front group' : g.aheadSec === null ? `P${g.place}` : `${riders(g.aheadSize)} ${sec(g.aheadSec)} ahead`;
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
}): RoadSpot {
  const clearM = i.playerM - i.bunchFrontM;
  if (clearM > BUNCH_CLEAR_M) {
    const bunchSec = clearM / Math.max(4, i.speedMs);
    if (i.breakM === null || i.breakM <= i.playerM) return { kind: 'clear', bunchSec };
    const toBreakM = i.breakM - i.playerM;
    return { kind: 'between', toBreakM, bunchSec, isBridgeOn: toBreakM <= BRIDGE_REACH_M || toBreakM < clearM };
  }
  return { kind: i.playerM < i.bunchMiddleM - DROPPED_M && i.groupHeadM < i.bunchMiddleM ? 'dropped' : 'bunch' };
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
}

export interface NextActionInput {
  sprintCue: SprintCue | null;
  breakCue: BreakCue | null;
  breakTurnSec: number;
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
  openMove: OpenMove | null;
  groupAheadSec: number | null;
  groupAheadSize: number;
  canCallHelp: boolean;
  /** Metres to the next crosswind sector; null when none is near. */
  crosswindInM: number | null;
  /** Place in the line the player is riding in. */
  linePlace: number;
  leftM: number;
  /** The player is riding hard enough to mean it. */
  isSurging: boolean;
  helperName: string | null;
  isInGutter: boolean;
}

export function createNextActionInput(): NextActionInput {
  return {
    sprintCue: null, breakCue: null, breakTurnSec: 0, pullLowW: 0, pullHighW: 0, breakAttackerName: null, breakAttackerM: 0,
    sitLowW: 0, sitHighW: 0, easeW: 0, toWheelM: Infinity, soloW: null, spot: { kind: 'bunch' }, openMove: null,
    groupAheadSec: null, groupAheadSize: 0, canCallHelp: false, crosswindInM: null, linePlace: 1, leftM: Infinity,
    isSurging: false, helperName: null, isInGutter: false,
  };
}

const metres = (m: number) => `${Math.max(1, Math.round(m))} m`;
const watts = (w: { lowW: number; highW: number }) => `${w.lowW}–${w.highW} W`;
const joined = (...parts: Array<string | null>) => parts.filter(Boolean).join(' · ');
/** Room for every rider in the first echelon who is no further back than this. */
const ECHELON_SAFE_PLACE = 12;

/** The one thing to do now, or nothing. */
export function pickNextAction(i: NextActionInput): NextAction | null {
  if (i.sprintCue === 'go') return { text: SPRINT_CUE_TEXT.go, detail: '', tone: 'go', isUrgent: true };
  if (i.sprintCue === 'keep_pushing' || i.sprintCue === 'to_the_line') {
    return { text: SPRINT_CUE_TEXT[i.sprintCue], detail: '', tone: 'go', isUrgent: false };
  }
  if (i.breakCue === 'follow' && i.breakAttackerName) {
    return { text: `FOLLOW ${i.breakAttackerName.toUpperCase()}`, detail: metres(i.breakAttackerM), tone: 'push', isUrgent: true };
  }
  if (i.sprintCue) {
    return { text: SPRINT_CUE_TEXT[i.sprintCue], detail: '', tone: i.sprintCue === 'move_up' ? 'push' : 'calm', isUrgent: false };
  }
  const turnSec = Math.max(1, Math.round(i.breakTurnSec));
  switch (i.breakCue) {
    case 'pull':
      return { text: 'YOUR TURN · PULL', detail: `${i.pullLowW}–${i.pullHighW} W · ${turnSec}s`, tone: 'work', isUrgent: true };
    case 'swing_off':
      return { text: 'SWING OFF', detail: `ease to ${i.easeW} W`, tone: 'calm', isUrgent: false };
    case 'next':
      return { text: 'YOUR TURN NEXT', detail: `in ${turnSec}s`, tone: 'work', isUrgent: false };
    case 'sit_on':
      return {
        text: 'SIT ON',
        detail: joined(watts({ lowW: i.sitLowW, highW: i.sitHighW }), i.breakTurnSec > 0 ? `your turn in ${turnSec}s` : null),
        tone: 'calm',
        isUrgent: false,
      };
    case 'finale':
      return { text: 'WATCH FOR ATTACKS', detail: 'save your legs', tone: 'calm', isUrgent: false };
    case 'close':
      return { text: 'CLOSE THE GAP', detail: metres(i.toWheelM), tone: 'push', isUrgent: true };
    case 'solo':
      return ridePace(i, null);
  }
  if (i.helperName) {
    return { text: 'TAKE THE WHEEL', detail: `${i.helperName} brings you back`, tone: 'push', isUrgent: false };
  }
  if (i.crosswindInM !== null && i.spot.kind === 'bunch') {
    const isSafe = i.linePlace <= ECHELON_SAFE_PLACE;
    return {
      text: `CROSSWIND · ${Math.max(10, Math.round(i.crosswindInM / 10) * 10)} m`,
      detail: isSafe ? 'well placed' : 'move up now',
      tone: isSafe ? 'calm' : 'push',
      isUrgent: false,
    };
  }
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
        : { text: 'SIT UP', detail: `bunch ${sec(i.spot.bunchSec)} back`, tone: 'calm', isUrgent: false };
    case 'clear':
      return ridePace(i, `bunch ${sec(i.spot.bunchSec)} back`);
    case 'dropped': {
      const next = i.groupAheadSec === null ? null : `${riders(i.groupAheadSize)} ${sec(i.groupAheadSec)} ahead`;
      if (i.canCallHelp && i.leftM > 1500) return { text: 'PRESS 1 FOR HELP', detail: next ?? '', tone: 'warn', isUrgent: false };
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
  return { text: 'RIDE YOUR PACE', detail: joined(i.soloW ? watts(i.soloW) : null, extra), tone: 'calm', isUrgent: false };
}
