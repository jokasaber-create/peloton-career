import type { NextAction } from './raceHud';

/**
 * Reads the quiet part of a race for the player: asks for the wind to be shared when he has been out in it, and now and
 * then has the coach tell one thing that is true at that moment. Pure; runs with the HUD at about 6 Hz.
 */
export interface ReaderInput {
  nowSec: number;
  leftM: number;
  playerM: number;
  /** In the bunch, off the climbs, out of the crosswind and with no other cue on screen. */
  isQuiet: boolean;
  /** Someone sits close behind, so there is a man to let through, and the player is in the front half of the bunch. */
  hasFollower: boolean;
  isInFrontHalf: boolean;
  /** The team works for the player's order, or the coach has asked for a pull: then the wind is where he should be. */
  isWorking: boolean;
  draft: number;
  draftSavedW: number;
  powerW: number;
  easeW: number;
  gradePct: number;
  place: number;
  /** How far the line is stretched where the player rides, 0-1. */
  stretch: number;
  /** Null while no break has been let go. */
  breakGapSec: number | null;
}

export const createReaderInput = (): ReaderInput => ({
  nowSec: 0, leftM: Infinity, playerM: 0, isQuiet: false, hasFollower: false, isInFrontHalf: false, isWorking: false,
  draft: 0, draftSavedW: 0, powerW: 0, easeW: 0, gradePct: 0, place: 1, stretch: 0, breakGapSec: null,
});

export interface RoadFeature {
  kind: 'climb' | 'sprint' | 'cobbles';
  label: string;
  atM: number;
}

export type CoachRead =
  | { kind: 'gap'; isClosing: boolean; gapSec: number }
  | { kind: 'stretch'; isAgain: boolean }
  | { kind: 'shelter'; savedW: number; isWellPlaced: boolean }
  | { kind: 'feature'; feature: RoadFeature; inM: number; isNearFront: boolean };

const WIND_DRAFT = 0.1;
const WIND_AFTER_SEC = 6;
const WIND_DONE_DRAFT = 0.2;
const WIND_CUE_SEC = 10;
const WIND_AGAIN_SEC = 60;
const FINALE_M = 1500;

const SILENCE_SEC = 75;
const SLOT_SEC = 5;
const SLOTS = 12;
const GAP_CHANGE_SEC = 5;
/** With less than this left the catch itself is the news. */
const GAP_MIN_SEC = 4;
const GOOD_DRAFT = 0.25;
const GOOD_SHARE = 0.8;
const MIN_SAVED_W = 30;
const FEATURE_FROM_M = 1500;
/** Closer than this other messages take over. */
const FEATURE_TO_M = 400;
/** The sprint coach speaks up at 600 m, so say it well before that or not at all. */
const SPRINT_TO_M = 800;
const NEAR_FRONT_PLACE = 10;
/** The line at the back has to have been stretched for this long within the last minute, and there must be time to move up. */
const STRETCH_FELT = 0.3;
const STRETCH_SEC = 5;
const STRETCH_FROM_PLACE = 20;
const STRETCH_MIN_LEFT_M = 3000;
const MAX_STRETCH_LINES = 2;

export class RaceReader {
  private windSinceSec: number | null = null;
  private cueSinceSec: number | null = null;
  private cueEndedSec = -Infinity;
  private lastSec: number | null = null;
  private slot = 0;
  private slotSec = 0;
  private slotCount = 0;
  private readonly goodSec = new Float32Array(SLOTS);
  private readonly savedWs = new Float32Array(SLOTS);
  private readonly gaps = new Float32Array(SLOTS);
  private readonly stretchSec = new Float32Array(SLOTS);
  private stretchLines = 0;
  private gapCount = 0;
  private quietFromSec = 0;
  private lastKind: CoachRead['kind'] | null = null;

  constructor(private readonly features: readonly RoadFeature[]) {}

  /** Any message, spoken or shown, starts the silence over. */
  noteMessage(nowSec: number) {
    this.quietFromSec = nowSec;
  }

  /** Something was said less than this many seconds ago. */
  isJustSaid(nowSec: number, sec: number): boolean {
    return nowSec - this.quietFromSec < sec;
  }

  /** The cue to give the front to somebody else, or null. Call every time, also when something else is on screen. */
  windCue(i: ReaderInput): NextAction | null {
    const isOpen = i.isQuiet && !i.isWorking && i.leftM > FINALE_M;
    if (this.cueSinceSec !== null) {
      if (isOpen && i.draft < WIND_DONE_DRAFT && i.nowSec - this.cueSinceSec < WIND_CUE_SEC) return wind(i.easeW);
      this.cueSinceSec = null;
      this.cueEndedSec = i.nowSec;
      this.windSinceSec = null;
      return null;
    }
    // Rolling downhill or riding easily already there is nothing to ease off
    if (!isOpen || i.draft >= WIND_DRAFT || !i.hasFollower || !i.isInFrontHalf || i.powerW <= i.easeW || i.gradePct < -2) {
      this.windSinceSec = null;
      return null;
    }
    this.windSinceSec ??= i.nowSec;
    if (i.nowSec - this.windSinceSec < WIND_AFTER_SEC || i.nowSec - this.cueEndedSec < WIND_AGAIN_SEC) return null;
    this.cueSinceSec = i.nowSec;
    return wind(i.easeW);
  }

  /** One true thing to say after a long silence, or null. */
  read(i: ReaderInput): CoachRead | null {
    this.log(i);
    if (!i.isQuiet || this.cueSinceSec !== null || i.leftM <= FINALE_M || i.nowSec - this.quietFromSec < SILENCE_SEC) return null;
    const said = this.pick(i);
    if (said) {
      this.lastKind = said.kind;
      this.quietFromSec = i.nowSec;
    }
    return said;
  }

  private log(i: ReaderInput) {
    const dt = this.lastSec === null ? 0 : Math.max(0, Math.min(1, i.nowSec - this.lastSec));
    this.lastSec = i.nowSec;
    if (i.breakGapSec === null) this.gapCount = 0;
    this.slotSec += dt;
    if (i.draft >= GOOD_DRAFT) this.goodSec[this.slot] += dt;
    this.savedWs[this.slot] += i.draftSavedW * dt;
    if (i.stretch >= STRETCH_FELT) this.stretchSec[this.slot] += dt;
    if (this.slotSec < SLOT_SEC) return;
    this.gaps[this.slot] = i.breakGapSec ?? 0;
    if (i.breakGapSec !== null) this.gapCount++;
    this.slot = (this.slot + 1) % SLOTS;
    this.slotCount++;
    this.slotSec = 0;
    this.goodSec[this.slot] = this.savedWs[this.slot] = this.stretchSec[this.slot] = 0;
  }

  private pick(i: ReaderInput): CoachRead | null {
    if (this.lastKind !== 'gap' && i.breakGapSec !== null && i.breakGapSec >= GAP_MIN_SEC && this.gapCount >= SLOTS) {
      const change = i.breakGapSec - this.gaps[this.slot]; // the oldest one kept, a minute ago
      if (Math.abs(change) >= GAP_CHANGE_SEC) return { kind: 'gap', isClosing: change < 0, gapSec: Math.round(i.breakGapSec) };
    }
    if (this.stretchLines < MAX_STRETCH_LINES && i.place > STRETCH_FROM_PLACE && i.leftM > STRETCH_MIN_LEFT_M) {
      let felt = 0;
      for (let k = 0; k < SLOTS; k++) felt += this.stretchSec[k];
      if (felt >= STRETCH_SEC) return { kind: 'stretch', isAgain: this.stretchLines++ > 0 };
    }
    if (this.lastKind !== 'shelter' && !i.isWorking && this.slotCount >= SLOTS && i.draft >= GOOD_DRAFT) {
      let good = 0;
      let saved = 0;
      for (let k = 0; k < SLOTS; k++) {
        good += this.goodSec[k];
        saved += this.savedWs[k];
      }
      const sec = (SLOTS - 1) * SLOT_SEC + this.slotSec;
      const savedW = Math.round(saved / sec / 10) * 10;
      if (good / sec >= GOOD_SHARE && savedW >= MIN_SAVED_W) return { kind: 'shelter', savedW, isWellPlaced: i.isInFrontHalf };
    }
    if (this.lastKind !== 'feature') {
      let next: RoadFeature | null = null;
      for (const f of this.features) {
        const inM = f.atM - i.playerM;
        if (inM >= (f.kind === 'sprint' ? SPRINT_TO_M : FEATURE_TO_M) && inM <= FEATURE_FROM_M && (!next || f.atM < next.atM)) next = f;
      }
      if (next) return { kind: 'feature', feature: next, inM: next.atM - i.playerM, isNearFront: i.place <= NEAR_FRONT_PLACE };
    }
    return null;
  }
}

const wind = (easeW: number): NextAction => ({ text: 'LET SOMEONE THROUGH', detail: `ease to ${easeW} W`, tone: 'calm', isUrgent: false, hasWatts: true });

/** An attack so far up the road is no news to a rider who has lost the bunch. */
export const isAttackOutOfReach = (isDropped: boolean, aheadM: number) => isDropped && aheadM > 300;
