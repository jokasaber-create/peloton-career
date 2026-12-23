import { BreakCue } from './raceDirector';
import { PlayerGroups } from './groups';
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
  const ahead = g.aheadSec === null ? 'You are in the front group' : `${riders(g.aheadSize)} ${sec(g.aheadSec)} ahead`;
  const behind = g.behindSec === null ? 'nobody behind' : `${riders(g.behindSize)} ${sec(g.behindSec)} behind`;
  return { lead: `YOUR GROUP (${g.groupSize})`, detail: `${ahead} · ${behind}`, tone: g.aheadSec === null ? 'good' : 'neutral' };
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
  /** Metres to a move that can still be joined; null when there is none. */
  joinableMoveM: number | null;
  /** The player is riding hard enough to mean it. */
  isSurging: boolean;
  helperName: string | null;
  isInGutter: boolean;
}

/** The one thing to do now, or nothing. */
export function pickNextAction(i: NextActionInput): NextAction | null {
  if (i.sprintCue === 'go') return { text: SPRINT_CUE_TEXT.go, detail: '', tone: 'go', isUrgent: true };
  if (i.sprintCue === 'keep_pushing' || i.sprintCue === 'to_the_line') {
    return { text: SPRINT_CUE_TEXT[i.sprintCue], detail: '', tone: 'go', isUrgent: false };
  }
  if (i.breakCue === 'follow' && i.breakAttackerName) {
    return { text: `FOLLOW ${i.breakAttackerName.toUpperCase()}`, detail: `${Math.round(i.breakAttackerM)} m`, tone: 'push', isUrgent: true };
  }
  if (i.sprintCue) {
    return { text: SPRINT_CUE_TEXT[i.sprintCue], detail: '', tone: i.sprintCue === 'move_up' ? 'push' : 'calm', isUrgent: false };
  }
  const turnSec = Math.max(1, Math.round(i.breakTurnSec));
  switch (i.breakCue) {
    case 'pull':
      return { text: 'YOUR TURN · PULL', detail: `${i.pullLowW}–${i.pullHighW} W · ${turnSec}s`, tone: 'work', isUrgent: true };
    case 'swing_off':
      return { text: 'SWING OFF', detail: 'good turn', tone: 'calm', isUrgent: false };
    case 'next':
      return { text: 'YOUR TURN NEXT', detail: `in ${turnSec}s`, tone: 'work', isUrgent: false };
    case 'sit_on':
      return { text: 'SIT ON', detail: i.breakTurnSec > 0 ? `your turn in ${turnSec}s` : 'stay on the wheel', tone: 'calm', isUrgent: false };
    case 'finale':
      return { text: 'WATCH FOR ATTACKS', detail: 'save your legs', tone: 'calm', isUrgent: false };
  }
  if (i.helperName) {
    return { text: 'TAKE THE WHEEL', detail: `${i.helperName} brings you back`, tone: 'push', isUrgent: false };
  }
  if (i.joinableMoveM !== null) {
    const detail = `${Math.max(1, Math.round(i.joinableMoveM))} m`;
    return i.isSurging
      ? { text: 'CLOSE THE GAP', detail, tone: 'push', isUrgent: true }
      : { text: 'GO WITH IT?', detail: `attack ${detail} ahead`, tone: 'calm', isUrgent: false };
  }
  if (i.isInGutter) return { text: 'MOVE UP', detail: 'no shelter this far back', tone: 'warn', isUrgent: false };
  return null;
}
