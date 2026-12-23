import { LiveRiderSimState, StageDefinition, TeamOrder } from '../types/game';
import { riderEnergyPct } from './teamEnergy';

/**
 * Race tactics for one road race: teams attack in turn, a suitable break is let go, teams that missed it
 * take responsibility for the gap, and the chase and the late attacks decide the finale.
 *
 * One director belongs to one start list (see `attachRaceDirector`), so nothing carries over between races.
 * Everything is preallocated; strings and picks are only made when something happens in the race.
 */
export type RacePhase = 'attacks' | 'settled' | 'regrouped';

/** Per-rider part in a move: nothing, riding clear, or sitting up after being brought back. */
export const MOVE_NONE = 0;
export const MOVE_ATTACK = 1;
export const MOVE_SIT_UP = 2;

export interface RaceDirector {
  phase: RacePhase;
  /** Bunch tempo the race situation asks for; null leaves the normal rhythm alone. */
  tempo: number | null;
  /** The bunch is riding hard behind a move, as opposed to controlling it. */
  isChasing: boolean;
  move: Uint8Array;
  moveSinceSec: Float32Array;
  moveFrontM: number;
  moveSize: number;
  /** Riders of the team in charge at the front of the bunch, as indexes into the start list. */
  pullerA: number;
  pullerB: number;
  /** Code of the team doing the work, for the HUD. */
  chasingTeamCode: string | undefined;
  playerInBreak: boolean;
  playerInMove: boolean;
  playerTeamInFront: boolean;
  /** True from the moment a break is let go, also after it has been caught. */
  hadBreak: boolean;
  settledSec: number;
  /** Latest radio message; `radioSeq` goes up with each new one. */
  radio: string;
  radioSeq: number;
  /** Race story in numbers. */
  attackCount: number;
  attackingTeams: Set<string>;
  settledProgress: number;
  breakSize: number;
  breakTeams: number;
  /** 2 Chase: turn whose pullers have been picked, and who they are. */
  mateTurn: number;
  matePullA: number;
  matePullB: number;

  readonly rng: () => number;
  readonly isFlat: boolean;
  readonly teamIds: string[];
  readonly teamCodes: string[];
  readonly teamAttacks: number[];
  readonly teamInFront: boolean[];
  playerTeamIdx: number;
  settleAt: number;
  controlFrom: number;
  /** How well the chase is judged, -1 (too late) to 1 (ruthless). */
  chaseWill: number;
  lateAttackAt: number;
  nextAttackSec: number;
  moveActive: boolean;
  moveSticks: boolean;
  moveStartSec: number;
  moveEndSec: number;
  chaseTeamIdx: number;
  controlTeamIdx: number;
  isControlling: boolean;
  announcedAcceleration: boolean;
  pullTurnEndSec: number;
  lastRadioSec: number;
}

const _directors = new WeakMap<LiveRiderSimState[], RaceDirector>();

export function getRaceDirector(riders: LiveRiderSimState[]): RaceDirector | undefined {
  return _directors.get(riders);
}

/** A rider is clear of the bunch from here, and back in it below the second value. */
const CLEAR_M = 45;
const CAUGHT_M = 10;
const PULL_TURN_SEC = 14;
/** The last kilometre belongs to the sprint trains. */
const NO_ATTACKS_M = 1000;
const BUNCH_MS = 10.8;
const RADIO_SPACING_SEC = 5;

export function attachRaceDirector(
  riders: LiveRiderSimState[],
  stage: StageDefinition,
  hasOpeningBreak: boolean,
  rng: () => number
): RaceDirector {
  const teamIds: string[] = [];
  const teamCodes: string[] = [];
  for (const r of riders) {
    if (teamIds.includes(r.teamId)) continue;
    teamIds.push(r.teamId);
    teamCodes.push(r.teamCode);
  }
  const isFlat = stage.biome === 'coastal' || stage.biome === 'boulevard';
  const player = riders.find((r) => r.isPlayer);
  const breakRiders = riders.filter((r) => r.isBreakawayRider);
  const d: RaceDirector = {
    phase: hasOpeningBreak ? 'settled' : 'attacks',
    tempo: null,
    isChasing: false,
    move: new Uint8Array(riders.length),
    moveSinceSec: new Float32Array(riders.length),
    moveFrontM: 0,
    moveSize: 0,
    pullerA: -1,
    pullerB: -1,
    chasingTeamCode: undefined,
    playerInBreak: false,
    playerInMove: false,
    playerTeamInFront: false,
    hadBreak: hasOpeningBreak,
    settledSec: hasOpeningBreak ? -Infinity : 0,
    radio: '',
    radioSeq: 0,
    attackCount: 0,
    attackingTeams: new Set(),
    settledProgress: 0,
    breakSize: breakRiders.length,
    breakTeams: new Set(breakRiders.map((r) => r.teamId)).size,
    mateTurn: -1,
    matePullA: -1,
    matePullB: -1,
    rng,
    isFlat,
    teamIds,
    teamCodes,
    teamAttacks: teamIds.map(() => 0),
    teamInFront: teamIds.map((id) => breakRiders.some((r) => r.teamId === id)),
    playerTeamIdx: player ? teamIds.indexOf(player.teamId) : -1,
    settleAt: 0.15 + rng() * 0.06,
    controlFrom: 0.36 + rng() * 0.12,
    chaseWill: rng() * 2 - 1,
    lateAttackAt: rng() < 0.75 ? 0.6 + rng() * 0.22 : 2,
    nextAttackSec: 14 + rng() * 10,
    moveActive: false,
    moveSticks: false,
    moveStartSec: 0,
    moveEndSec: 0,
    chaseTeamIdx: -1,
    controlTeamIdx: -1,
    isControlling: false,
    announcedAcceleration: false,
    pullTurnEndSec: 0,
    lastRadioSec: -Infinity,
  };
  if (hasOpeningBreak) d.controlTeamIdx = pickControlTeam(d, riders);
  _directors.set(riders, d);
  return d;
}

function say(d: RaceDirector, nowSec: number, message: string, important = false) {
  if (!important && nowSec - d.lastRadioSec < RADIO_SPACING_SEC) return;
  d.radio = message;
  d.radioSeq++;
  d.lastRadioSec = nowSec;
}

function surname(name: string): string {
  const cut = name.indexOf(' ');
  return cut < 0 ? name : name.slice(cut + 1);
}

/** Who has most to lose: the best sprinter's team on the flat, the best climber's or favourite's in the hills. */
function pickControlTeam(d: RaceDirector, riders: LiveRiderSimState[]): number {
  let best = -1;
  let bestScore = -Infinity;
  for (let t = 0; t < d.teamIds.length; t++) {
    if (t === d.playerTeamIdx || d.teamInFront[t]) continue;
    let score = 0;
    for (const r of riders) {
      if (r.teamId !== d.teamIds[t]) continue;
      const skill = d.isFlat ? r.ratings.sprint : (r.ratings.mountain + r.ratings.hills) / 2 + (r.isStar ? 3 : 0);
      if (skill > score) score = skill;
    }
    score += d.rng() * 3;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

function canAttack(d: RaceDirector, r: LiveRiderSimState, i: number, pelotonDistM: number, order: TeamOrder): boolean {
  if (r.isPlayer || r.finished || r.isStar || r.isBreakawayRider || d.move[i] !== MOVE_NONE) return false;
  if (r.role === 'sprinter' || r.role === 'leader') return false;
  if (r.isTeammate && order !== 'sit_in') return false;
  const offset = r.distanceM - pelotonDistM;
  return offset > -22 && offset < 40 && r.wPrimeJ > r.wPrimeMaxJ * 0.5 && riderEnergyPct(r) > 45;
}

/** The team whose turn it is: fewest attacks so far, nobody in front, not the team already on the attack. */
function pickAttackingTeam(d: RaceDirector, riders: LiveRiderSimState[], pelotonDistM: number, order: TeamOrder): number {
  let best = -1;
  let bestScore = Infinity;
  for (let t = 0; t < d.teamIds.length; t++) {
    if (d.teamInFront[t] || (d.isControlling && t === d.controlTeamIdx)) continue;
    let able = false;
    let moving = false;
    for (let i = 0; i < riders.length; i++) {
      if (riders[i].teamId !== d.teamIds[t]) continue;
      if (d.move[i] === MOVE_ATTACK) moving = true;
      else if (canAttack(d, riders[i], i, pelotonDistM, order)) able = true;
    }
    if (!able || moving) continue;
    const score = d.teamAttacks[t] + d.rng() * 1.2;
    if (score < bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

function pickAttacker(d: RaceDirector, riders: LiveRiderSimState[], team: number, pelotonDistM: number, order: TeamOrder): number {
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (r.teamId !== d.teamIds[team] || !canAttack(d, r, i, pelotonDistM, order)) continue;
    const skill = d.isFlat ? r.ratings.flat : r.ratings.hills;
    const score = skill * 0.4 + riderEnergyPct(r) * 0.25 + (r.distanceM - pelotonDistM) * 0.3 + d.rng() * 12;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

function launchMove(
  d: RaceDirector,
  riders: LiveRiderSimState[],
  nowSec: number,
  pelotonDistM: number,
  order: TeamOrder,
  size: number,
  sticks: boolean,
  isCounter: boolean
) {
  let count = 0;
  let first = -1;
  let teams = 0;
  // Someone must be left behind with a reason to chase
  const maxTeams = Math.max(1, d.teamIds.length - 3);
  for (let k = 0; k < size; k++) {
    let team = teams < maxTeams ? pickAttackingTeam(d, riders, pelotonDistM, order) : -1;
    if (team >= 0) teams++;
    else if (first >= 0 && sticks) team = d.teamIds.indexOf(riders[first].teamId);
    if (team < 0) break;
    const idx = pickAttacker(d, riders, team, pelotonDistM, order);
    if (idx < 0) continue;
    d.move[idx] = MOVE_ATTACK;
    d.moveSinceSec[idx] = nowSec + count * (0.6 + d.rng() * 0.9);
    d.teamAttacks[team]++;
    d.attackingTeams.add(d.teamIds[team]);
    if (first < 0) first = idx;
    count++;
  }
  d.nextAttackSec = nowSec + 5;
  if (first < 0) return;
  d.attackCount++;
  d.moveActive = true;
  d.moveSticks = sticks;
  d.moveStartSec = nowSec;
  d.moveEndSec = nowSec + (d.phase === 'settled' ? 55 : 24 + d.rng() * 14);
  d.chaseTeamIdx = -1;
  const a = riders[first];
  const who = `${surname(a.name)} (${a.teamCode})`;
  say(
    d,
    nowSec,
    d.phase === 'settled'
      ? `${who} tries to bridge across!`
      : count > 1
      ? `${who} attacks with ${count - 1} more on the wheel!`
      : isCounter
      ? `Counter-attack by ${who}!`
      : `${who} attacks!`
  );
}

function endMove(d: RaceDirector) {
  for (let i = 0; i < d.move.length; i++) if (d.move[i] === MOVE_ATTACK) d.move[i] = MOVE_SIT_UP;
  d.moveActive = false;
  d.chaseTeamIdx = -1;
}

/** The bunch lets the riders who are clear go. */
function establishBreak(
  d: RaceDirector,
  riders: LiveRiderSimState[],
  nowSec: number,
  pelotonDistM: number,
  progress: number
): boolean {
  let size = 0;
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (d.move[i] !== MOVE_ATTACK || r.distanceM < pelotonDistM + 20) continue;
    r.isBreakawayRider = true;
    d.move[i] = MOVE_NONE;
    d.teamInFront[d.teamIds.indexOf(r.teamId)] = true;
    size++;
  }
  endMove(d);
  if (size === 0) return false;
  if (d.playerInMove) {
    d.teamInFront[d.playerTeamIdx] = true;
    size++;
  }
  let teams = 0;
  for (let t = 0; t < d.teamInFront.length; t++) if (d.teamInFront[t]) teams++;
  d.phase = 'settled';
  d.hadBreak = true;
  d.settledSec = nowSec;
  d.settledProgress = progress;
  d.breakSize = size;
  d.breakTeams = teams;
  d.controlTeamIdx = pickControlTeam(d, riders);
  d.isControlling = false;
  d.announcedAcceleration = false;
  say(
    d,
    nowSec,
    `BREAK ESTABLISHED: ${size} ${size === 1 ? 'rider' : 'riders'}, ${teams} ${teams === 1 ? 'team' : 'teams'}${
      d.playerInMove ? '. You are in it!' : d.teamInFront[d.playerTeamIdx] ? '. We have a man in front' : ''
    }`,
    true
  );
  return true;
}

/** The two freshest workers of a team take the front of the bunch. */
function pickPullers(d: RaceDirector, riders: LiveRiderSimState[], team: number, pelotonDistM: number) {
  let a = -1;
  let b = -1;
  let ea = 25;
  let eb = 25;
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (r.teamId !== d.teamIds[team] || r.isPlayer || r.finished || r.isStar || r.isBreakawayRider) continue;
    if (d.move[i] !== MOVE_NONE || r.role === 'sprinter' || Math.abs(r.distanceM - pelotonDistM) > 45) continue;
    const e = riderEnergyPct(r);
    if (e > ea) {
      b = a;
      eb = ea;
      a = i;
      ea = e;
    } else if (e > eb) {
      b = i;
      eb = e;
    }
  }
  d.pullerA = a;
  d.pullerB = b;
}

/** Gap the teams in control are willing to give, falling towards the finish. */
export function allowedGapSec(d: RaceDirector, progress: number, totalDistM: number): number {
  const maxGap = Math.min(110, 17 + 0.024 * (totalDistM / BUNCH_MS));
  // A badly judged chase starts late, and then the break can hold on
  const chaseFrom = 0.56 + 0.22 * Math.max(0, -d.chaseWill);
  if (progress <= chaseFrom) return maxGap;
  return Math.max(2, maxGap * (1 - (progress - chaseFrom) / 0.33));
}

export function directRace(
  d: RaceDirector,
  riders: LiveRiderSimState[],
  player: LiveRiderSimState | null,
  nowSec: number,
  pelotonDistM: number,
  totalDistM: number,
  breakGapSec: number,
  order: TeamOrder
) {
  const progress = pelotonDistM / Math.max(1, totalDistM);
  const toGoM = totalDistM - pelotonDistM;
  const playerAheadM = player && !player.finished ? player.distanceM - pelotonDistM : -Infinity;

  // Where the current move is, and whether the player is part of what is up the road
  let front = -Infinity;
  let moving = 0;
  let inBreak = 0;
  let breakRear = Infinity;
  let breakFront = -Infinity;
  let bunchFront = -Infinity;
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    const ahead = r.distanceM - pelotonDistM;
    if (d.move[i] === MOVE_ATTACK) {
      moving++;
      if (r.distanceM > front) front = r.distanceM;
    } else if (d.move[i] === MOVE_SIT_UP && (ahead < 4 || r.finished)) {
      d.move[i] = MOVE_NONE;
    }
    if (r.isBreakawayRider) {
      // A break rider who has finished in front was never caught, so he still counts
      if (d.phase === 'settled' && !r.finished && ahead < CAUGHT_M && nowSec > d.settledSec + 25) {
        r.isBreakawayRider = false; // could not hold the pace in front
      } else {
        inBreak++;
        breakRear = Math.min(breakRear, r.distanceM);
        breakFront = Math.max(breakFront, r.distanceM);
      }
    } else if (!r.isPlayer && d.move[i] === MOVE_NONE && r.distanceM > bunchFront) {
      bunchFront = r.distanceM;
    }
  }
  if (d.phase === 'settled' && inBreak > 0 && bunchFront > breakFront + 4) {
    // On a climb the best riders come past long before the middle of the field does
    for (let i = 0; i < riders.length; i++) riders[i].isBreakawayRider = false;
    inBreak = 0;
  }
  d.moveFrontM = front;
  d.moveSize = moving;
  d.playerInMove = d.moveActive && moving > 0 && playerAheadM > 22 && player !== null && player.distanceM > front - 22;
  const wasInBreak = d.playerInBreak;
  d.playerInBreak =
    d.phase === 'settled' &&
    inBreak > 0 &&
    player !== null &&
    playerAheadM > (wasInBreak ? 25 : 40) &&
    player.distanceM > breakRear - (wasInBreak ? 40 : 14);
  if (d.playerInBreak && !wasInBreak && nowSec > d.settledSec + 3) {
    d.teamInFront[d.playerTeamIdx] = true;
    say(d, nowSec, 'You are across! Share the work and stay away');
  }
  d.playerTeamInFront = d.playerInBreak;
  for (let i = 0; i < riders.length && !d.playerTeamInFront; i++) {
    if (riders[i].isTeammate && riders[i].isBreakawayRider) d.playerTeamInFront = true;
  }

  d.tempo = null;
  d.isChasing = false;
  let workTeam = -1;

  if (d.phase === 'settled') {
    if (inBreak === 0) {
      d.phase = 'regrouped';
      d.isControlling = false;
      d.teamInFront.fill(false);
      d.nextAttackSec = nowSec + 8 + d.rng() * 25;
      if (progress < 0.45 && nowSec > d.settledSec + 25) {
        // Caught early: the fight for the break starts over
        d.phase = 'attacks';
        d.settleAt = progress + 0.1;
      }
      if (toGoM > 300) say(d, nowSec, `The break is caught with ${(toGoM / 1000).toFixed(1)} km to go`, true);
    } else {
      const allowed = allowedGapSec(d, progress, totalDistM);
      if (!d.isControlling && d.controlTeamIdx >= 0 && (progress > d.controlFrom || breakGapSec > allowed)) {
        d.isControlling = true;
        d.pullTurnEndSec = 0;
        say(d, nowSec, `${d.teamCodes[d.controlTeamIdx]} controls the pace`);
      }
      if (d.isControlling) {
        workTeam = d.controlTeamIdx;
        const isLate = progress > 0.6;
        const cap = isLate ? 1.03 + d.chaseWill * 0.045 : 0.98;
        d.tempo = Math.max(0.87, Math.min(cap, 0.92 + (breakGapSec - allowed) * (isLate ? 0.022 : 0.012)));
        d.isChasing = isLate && d.tempo > 0.98;
        if (d.isChasing && !d.announcedAcceleration) {
          d.announcedAcceleration = true;
          say(d, nowSec, `${d.teamCodes[d.controlTeamIdx]} drives the chase!`);
        }
      } else {
        // Everyone who matters is satisfied, so the bunch takes a breather
        d.tempo = nowSec < d.settledSec + 45 ? 0.86 : 0.89;
      }
      if (!d.moveActive && progress > d.lateAttackAt && toGoM > NO_ATTACKS_M + 300) {
        d.lateAttackAt = 2;
        launchMove(d, riders, nowSec, pelotonDistM, order, d.rng() < 0.5 ? 1 : 2, false, true);
      }
      if (d.moveActive && d.moveFrontM > breakFront - 14) {
        // The bridge is made
        for (let i = 0; i < riders.length; i++) {
          if (d.move[i] !== MOVE_ATTACK || riders[i].distanceM < breakRear - 14) continue;
          riders[i].isBreakawayRider = true;
          d.move[i] = MOVE_NONE;
          d.teamInFront[d.teamIds.indexOf(riders[i].teamId)] = true;
          say(d, nowSec, `${surname(riders[i].name)} (${riders[i].teamCode}) joins the break`);
        }
        endMove(d);
      } else if (d.moveActive && nowSec > d.moveEndSec) {
        endMove(d);
      }
    }
  } else {
    const isOpening = d.phase === 'attacks';
    // The move that will be let go needs some 40 seconds to get clear
    const stickTime = isOpening && progress > d.settleAt - (42 * BUNCH_MS) / totalDistM;
    if (d.moveActive) {
      const clearM = front - pelotonDistM;
      const ageSec = nowSec - d.moveStartSec;
      if (d.moveSticks) {
        if (clearM > CLEAR_M + 15 && ageSec > 16) establishBreak(d, riders, nowSec, pelotonDistM, progress);
        else if (ageSec > 60 && !establishBreak(d, riders, nowSec, pelotonDistM, progress)) d.nextAttackSec = nowSec + 2;
        else d.tempo = 0.86;
      } else {
        // Teams without a man in the move close it down
        if (d.chaseTeamIdx < 0 && ageSec > 7) {
          let pick = Math.floor(d.rng() * d.teamIds.length);
          for (let k = 0; k < d.teamIds.length; k++, pick++) {
            const t = pick % d.teamIds.length;
            let represented = t === d.playerTeamIdx;
            for (let i = 0; i < riders.length && !represented; i++) {
              represented = d.move[i] === MOVE_ATTACK && riders[i].teamId === d.teamIds[t];
            }
            if (represented) continue;
            d.chaseTeamIdx = t;
            d.pullTurnEndSec = 0;
            say(d, nowSec, `${d.teamCodes[t]} closes it down`);
            break;
          }
        }
        workTeam = d.chaseTeamIdx;
        d.isChasing = workTeam >= 0;
        d.tempo = d.isChasing ? 1.05 + Math.min(0.07, Math.max(0, clearM) * 0.001) : 0.97;
        const playerForcedIt = isOpening && d.playerInMove && clearM > CLEAR_M && ageSec > 20;
        if (playerForcedIt) establishBreak(d, riders, nowSec, pelotonDistM, progress);
        else if (nowSec > d.moveEndSec || (ageSec > 14 && clearM < CAUGHT_M) || toGoM < NO_ATTACKS_M) {
          endMove(d);
          const pause = isOpening ? 3 + d.rng() * 9 : 20 + d.rng() * 40;
          d.nextAttackSec = nowSec + (d.rng() < 0.35 ? 1.5 : pause);
        }
      }
    } else if (nowSec >= d.nextAttackSec && toGoM > NO_ATTACKS_M + 300 && (isOpening || progress < 0.9)) {
      const isCounter = d.attackCount > 0 && nowSec - d.moveEndSec < 6;
      if (stickTime) {
        const size = 2 + Math.floor((d.rng() + d.rng()) * 2.5);
        launchMove(d, riders, nowSec, pelotonDistM, order, size, true, isCounter);
      } else {
        const x = d.rng();
        launchMove(d, riders, nowSec, pelotonDistM, order, x < 0.5 ? 1 : x < 0.8 ? 2 : 3, false, isCounter);
      }
    } else if (isOpening) {
      d.tempo = 0.94;
    }
  }

  if (workTeam < 0) {
    d.pullerA = d.pullerB = -1;
    d.chasingTeamCode = undefined;
  } else {
    if (nowSec >= d.pullTurnEndSec) {
      pickPullers(d, riders, workTeam, pelotonDistM);
      d.pullTurnEndSec = nowSec + PULL_TURN_SEC;
    }
    d.chasingTeamCode = d.pullerA >= 0 ? d.teamCodes[workTeam] : undefined;
    // Spent workers cannot hold the pace they want to set
    if (d.tempo !== null && d.tempo > 0.93) {
      const legs = d.pullerA >= 0 ? Math.min(1, riderEnergyPct(riders[d.pullerA]) / 60) : 0;
      d.tempo = 0.93 + (d.tempo - 0.93) * legs;
    }
  }
}
