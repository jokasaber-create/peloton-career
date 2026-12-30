import { createRivalTrains, RivalTrains } from './rivalTrains';
import { ChaseJudge, drawChaseJudge, stepChaseJudge, stopEasing, weakenChase } from './chaseJudge';
import { ClimbPlay, createClimbPlay } from './climbPlay';
import { drawOpening, Opening } from './opening';
import { createSecondEchelon, SecondEchelon } from './peloton/echelon';
import { createPlayerMark, isMarked, markerNear, PlayerMark, stepPlayerMark } from './playerMark';
import { drawPlot, PlotKind, RacePlot } from './racePlot';
import { LiveRiderSimState, StageDefinition, TeamOrder } from '../types/game';
import { firstChoice, givesMorePct, paceJob } from './peloton/mateJobs';
import { riderEnergyPct } from './teamEnergy';
import { WindDay } from './windDay';
import { drawTeamPlans, TeamPlan } from './teamPlan';
import { overallAtStart, overallNote, TourPlay } from './tourPlay';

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

/** What the break expects of the player right now. */
export type BreakCue = 'sit_on' | 'next' | 'pull' | 'swing_off' | 'follow' | 'finale' | 'close' | 'solo';

export interface SpecialDay {
  isCounterDone: boolean;
  /** The strong group is up the road now. */
  isCounterUp: boolean;
  /** The favourite in a break that nobody may let go, -1 for none. */
  markedMan: number;
  /** When the radio names him. */
  markedTellSec: number;
  /** Riders who lost the bunch in its hard hour, how many, and when the next one goes. */
  isShed: Uint8Array;
  shedCount: number;
  nextShedSec: number;
  isHardHourTold: boolean;
  /** Seconds from the line at which the player opened his last sprint, 0 before it. */
  sprintFromSec: number;
}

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
  /** Bunch speed now, over the last ten seconds or so, and how far the line is stretched by speeding up, 0-1. */
  bunchNowMs: number;
  bunchSlowMs: number;
  elastic: number;
  /** 3 before the finale: the mate who brings the player up the outside, -1 for none, and the side he takes. */
  escort: number;
  escortSide: -1 | 1;
  escortUntilSec: number;
  /** His place in the line when the job began. */
  escortFrom: number;
  isEscortAsked: boolean;
  escortsDone: number;
  /** Riders in the break, the player included: the one number every screen shows. */
  frontCount: number;
  /** First rider of the bunch on the road. */
  bunchFrontM: number;
  /** Lost behind the bunch while the team has another order, so nobody comes back unasked. */
  canCallHelp: boolean;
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

  /** Rider whose turn it is on the front of the break the player is in, -1 when the player is not there. */
  breakLead: number;
  breakLeadUntilSec: number;
  lastPullSec: Float32Array;
  playerCue: BreakCue | null;
  /** Metres to the nearest break rider ahead of the player, Infinity for none. */
  companionAheadM: number;
  /** The player went to the front without being asked, so the word is to come off it again. */
  isOwnPull: boolean;
  /** Seconds until the player's turn on the front, or left of it while it is on. */
  playerTurnSec: number;
  /** How well the others work with the player, 0-1. Turns taken raise it, turns skipped lower it. */
  cooperation: number;
  playerPullSec: number;
  playerTurnFromSec: number;
  playerTurns: number;
  playerSkips: number;
  /** Pace on the front of the break as a share of FTP, set by the simulation. */
  breakPacePct: number;
  /** A companion trying to get away from the break, -1 for none. */
  breakAttacker: number;
  breakAttackUntilSec: number;
  breakAttackSec: number;
  nextBreakAttackSec: number;
  finaleAttacksLeft: number;
  /** The current move was started by the player. */
  isPlayerMove: boolean;
  /** That move goes after riders who are up the road already, so it is a bridge and not an attack. */
  isPlayerBridging: boolean;
  /** Intermediate sprints, in metres from the start. */
  sprintsM: number[];
  /** The break has been clear of the bunch long enough to be told about; screens call it a break only from here. */
  isBreakAnnounced: boolean;
  /** The same for the player's place in it. */
  isPlayerBreakAnnounced: boolean;
  /** Last time the riders in front, and the player, were still with the bunch. */
  frontContactSec: number;
  playerContactSec: number;
  playerClearSec: number;
  attacksFollowed: number;
  attacksLaunched: number;
  hasFollowedMove: boolean;
  /** 4 Attack: the mate sent up the road, -1 for none. `ordersDone` goes up when his attack is over. */
  orderedMate: number;
  ordersDone: number;
  lastOrder: TeamOrder;
  /** Mate who has dropped back for the player, -1 for none. */
  helper: number;
  /** Seconds he has paced the player, and how many mates have done it. */
  playerLostSec: number;
  nextHelpSec: number;
  /** Hard seconds each team has worked on the front of the bunch. They cost its sprinter his helpers. */
  teamWorkSec: Float32Array;
  /** The same for the whole bunch: a day of chasing takes the edge off every rival sprint. */
  hardChaseSec: number;
  /** Seconds the player's own team has towed the bunch, a free ride for every rival. */
  ownChaseSec: number;

  /** Climbs of the course and the share of FTP each allows over its length. */
  readonly climbPlay: ClimbPlay;
  /** The kind of day it is. */
  plot: RacePlot;
  /** How the first minutes go. */
  opening: Opening;
  /** Wind that turns during the race, null on most days. Its `stage` carries the wind of now, for the scene too. */
  wind: WindDay | null;
  lateAttacksDone: number;
  /** What is special about this kind of day. Kept apart, as an object this size gets slow with more fields. */
  readonly day: SpecialDay;
  /** The mates sent to chase when the player asked for it. */
  chaseCrew: number[];
  /** More men than usual for 2 Chase. */
  extraChasers: number;
  /** Front man of the player's lead-out train. */
  trainLead: number;
  /** Rival teams that line up for the sprint. */
  readonly rivalTrains: RivalTrains;
  readonly climbs: Array<{ startM: number; endM: number; effort: number; isToFinish: boolean }>;
  /** Riders who missed the first echelon in a side wind and work together. */
  readonly second: SecondEchelon;
  /** AI riders of the break within reach of the player who is in it. */
  breakCompany: number;

  readonly rng: () => number;
  readonly playerIdx: number;
  readonly isFlat: boolean;
  readonly teamIds: string[];
  readonly teamCodes: string[];
  readonly teamAttacks: number[];
  /** What each team is after today, in the order of `teamIds`. */
  plans: TeamPlan[];
  /** Overall classification of the tour at the start, null outside one. */
  tour: TourPlay | null;
  isOverallTold: boolean;
  /** The player's rival, -1 when he does not race today. */
  rivalIdx: number;
  /** He means to sit on the player's wheel on the run-in to a flat finish. */
  rivalWantsWheel: boolean;
  isRivalWheelTold: boolean;
  /** He hangs on to a player who jumps until this second. */
  rivalFollowUntilSec: number;
  /** The man who does it: the rival, or one who has been told to mark the player. */
  followerIdx: number;
  /** What the others have seen of the player today. */
  readonly mark: PlayerMark;
  playerJumpSec: number;
  readonly teamInFront: boolean[];
  playerTeamIdx: number;
  settleAt: number;
  controlFrom: number;
  /** How well the chase is judged, -1 (too late) to 1 (ruthless). */
  chaseWill: number;
  /** The eye of the bunch for the catch on a flat road. */
  judge: ChaseJudge;
  lateAttackAt: number;
  nextAttackSec: number;
  /** When the player was last in a break that is over for him. */
  leftBreakSec: number;
  /** The gap late in the race has been judged. */
  isLateGapTold: boolean;
  moveActive: boolean;
  moveSticks: boolean;
  moveStartSec: number;
  moveEndSec: number;
  chaseTeamIdx: number;
  controlTeamIdx: number;
  /** Team whose riders pull right now. */
  workTeamIdx: number;
  isControlling: boolean;
  announcedAcceleration: boolean;
  /** Seconds into the current move when another team jumps after it, Infinity for never. */
  jumpAcrossSec: number;
  /** Attacks and chases last shorter on a short course. */
  readonly moveScale: number;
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
/** Small hills all day make a chase hard to organise, so it starts later and rides less well together. */
const ROLLING_CHASE_LOSS = 0.7;
/** The young teams of the first level judge a chase less well when the race is long. */
const YOUNG_TEAMS_CHASE_LOSS = 0.03;
const PULL_TURN_SEC = 14;
/** Rating points of chance in who takes charge behind a break, or the best sprinter's team would do it every time. */
const CONTROL_WHIM = 14;
const CONTROL_WHIM_HILLS = 3;
/** How long an attack is left alone before a team takes it on. */
const CHASE_REACT_SEC = 11;
/** The last kilometre belongs to the sprint trains. */
/** Where the gap of a break is judged: this far out, or this share of a short race. */
const LATE_GAP_FROM_M = 5000;
const LATE_GAP_SHARE = 0.5;
/** With more than this for every kilometre left, the break is about as likely to win as to be caught. */
const STAY_AWAY_SEC_PER_KM = 3.4;
/** A gap judged closer to the line has to be this much bigger for every kilometre, as the finale takes a fixed bite out of it. */
const STAY_AWAY_LATE_SEC = 0.9;
/** From this share of it on, nobody can tell. */
const CLOSE_CATCH_SHARE = 0.75;
/** Hardest tempo of a team that closes an attack down. */
const CLOSE_DOWN_MAX = 1.15;
/** After the break of the player is caught, nobody attacks for this long. */
const CAUGHT_REST_SEC = 25;
const NO_ATTACKS_M = 1000;
const BUNCH_MS = 10.8;
/** The rival answers an attack of the player from this close, with this much of his short reserve left, this often. */
const RIVAL_REACH_M = 20;
const RIVAL_MIN_RESERVE = 0.4;
const RIVAL_FOLLOWS = 0.6;
const MARKER_FOLLOWS = 0.8;
/** Added to the bunch tempo behind a move by a marked man. */
const MARKED_TEMPO = 0.03;
const RIVAL_WHEEL_SHARE = 0.5;
/** A jump is over this share of FTP for this long. Then he has so many seconds to see whether the player gets clear, and holds on for so many more. */
const JUMP_OVER_FTP = 1.6;
const JUMP_SEEN_SEC = 1;
const RIVAL_TRIES_SEC = 14;
const RIVAL_HOLDS_SEC = 40;
/** The player has to be this near the front of the bunch, or it is a fight for position. */
const JUMP_FRONT_M = 6;
const OVERALL_TOLD_SEC = 7;
const SPRINT_BEFORE_M = 350;
const SPRINT_AFTER_M = 150;
const RADIO_SPACING_SEC = 5;

/** The player has attacked: this far clear, above this share of FTP, for this long. */
const PLAYER_ATTACK_M = 16;
const PLAYER_ATTACK_FTP = 1.12;
const PLAYER_ATTACK_SEC = 3;
/** Riders this far ahead of the player are up the road. */
const BRIDGE_FROM_M = 6;
/** A break is news once it has been this far clear of the first rider of the bunch for this long. */
const NEWS_CLEAR_M = 10;
const NEWS_CLEAR_SEC = 5;
/** With less than this to go there is no time left to let a break go and bring it back. */
const LATE_BREAK_M = 3500;
/** By now only a rider or two dangling between the groups can still blur the picture. */
const NEWS_LATEST_SEC = 25;
/** A move the player is part of is let go once it has this lead and age. */
const PLAYER_MOVE_CLEAR_M = 38;
const PLAYER_MOVE_SEC = 20;
const PLAYER_MOVE_MAX_SEC = 80;
/** Turns on the front of a break with the player in it, and how long the player has to come through. */
/** Turns are only shared with someone this close. */
const COMPANION_M = 15;
/** From this far behind the wheel, closing up comes before anything else. */
const OFF_THE_WHEEL_M = 8;
/** Nobody talks about turns any more this close to the line. */
const NO_TURNS_M = 1000;
const BREAK_TURN_SEC = 14;
const PLAYER_TURN_SEC = 18;
const PLAYER_TURN_GRACE_SEC = 14;
/** Nobody complains yet about a player who is clearly on the way to the front. */
const PLAYER_COMING_FTP = 0.85;
const PLAYER_COMING_MAX_SEC = 28;
const NEXT_CUE_SEC = 8;
const SHORT_RACE_CHASE = 0.02;
/** Bunch tempo behind a break with the player in it, with company and alone, and the share of the usual leash for one alone. */
const HUNT_BREAK_LATE = 1.26;
/** Several teams share that work, so tired legs in one of them slow it down no further than this. */
const HUNT_MIN_LEGS = 0.9;
/** The bunch starts to ride down a break with the player in it from this share of the race. */
const HUNT_FROM = 0.5;
/** From here the bunch rides flat out for the catch, later on days when nobody takes charge. */
const HUNT_CLOSE_FROM = 0.57;
const HUNT_CLOSE_DELAY = 0.24;
const HUNT_CLOSE = 1.355;
const HUNT_SOLO = 1.17;
const HUNT_SOLO_LATE = 1.34;
const SOLO_LEASH = 0.5;
const PLAYER_LEASH = 0.62;
const CLIMB_NO_TURNS_PCT = 4.5;
/** Below this the others stop working with the player and try to ride away instead. */
const FED_UP_BELOW = 0.3;
const FINALE_ATTACKS_FROM_M = 2400;
const FINALE_ATTACKS_TO_M = 1000;
/** Lost this far behind the middle of the bunch the player gets help, until this close again. */
const HELP_FROM_M = 45;
/** Going down, speed stretches a gap: only this many seconds behind the bunch counts as having lost it. */
const DESCENT_LOST_SEC = 4.5;
const HELP_TO_M = 14;
const HELP_REACH_M = 260;

export function attachRaceDirector(
  riders: LiveRiderSimState[],
  stage: StageDefinition,
  hasOpeningBreak: boolean,
  rng: () => number,
  totalDistM = 20000,
  forcedPlot?: PlotKind,
  tour: TourPlay | null = null,
  rivalId?: string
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
    frontCount: breakRiders.length,
    bunchFrontM: 0,
    bunchNowMs: -1,
    bunchSlowMs: -1,
    elastic: 0,
    escort: -1,
    escortSide: 1,
    escortUntilSec: 0,
    escortFrom: 0,
    isEscortAsked: false,
    escortsDone: 0,
    canCallHelp: false,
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
    breakLead: -1,
    breakLeadUntilSec: 0,
    lastPullSec: new Float32Array(riders.length),
    playerCue: null,
    companionAheadM: Infinity,
    isOwnPull: false,
    playerTurnSec: 0,
    cooperation: 0.6,
    playerPullSec: 0,
    playerTurnFromSec: 0,
    playerTurns: 0,
    playerSkips: 0,
    breakPacePct: 1,
    breakAttacker: -1,
    breakAttackUntilSec: 0,
    breakAttackSec: 0,
    nextBreakAttackSec: 0,
    finaleAttacksLeft: 2,
    isPlayerMove: false,
    isPlayerBridging: false,
    sprintsM: [],
    isBreakAnnounced: hasOpeningBreak,
    isPlayerBreakAnnounced: false,
    frontContactSec: -Infinity,
    playerContactSec: -Infinity,
    playerClearSec: 0,
    attacksFollowed: 0,
    attacksLaunched: 0,
    hasFollowedMove: false,
    orderedMate: -1,
    ordersDone: 0,
    lastOrder: 'sit_in',
    helper: -1,
    playerLostSec: 0,
    nextHelpSec: 0,
    teamWorkSec: new Float32Array(teamIds.length),
    hardChaseSec: 0,
    ownChaseSec: 0,
    climbs: [],
    climbPlay: createClimbPlay(0, riders.length),
    plot: null as unknown as RacePlot,
    opening: null as unknown as Opening,
    wind: null,
    lateAttacksDone: 0,
    day: { isCounterDone: false, isCounterUp: false, markedMan: -1, markedTellSec: Infinity, isShed: new Uint8Array(riders.length), shedCount: 0, nextShedSec: 0, isHardHourTold: false, sprintFromSec: 0 },
    chaseCrew: [],
    extraChasers: 0,
    trainLead: -1,
    rivalTrains: createRivalTrains(riders.length),
    second: createSecondEchelon(riders.length),
    breakCompany: 0,
    playerIdx: riders.findIndex((r) => r.isPlayer),
    rng,
    isFlat,
    teamIds,
    teamCodes,
    teamAttacks: teamIds.map(() => 0),
    plans: [],
    tour,
    isOverallTold: false,
    rivalIdx: rivalId ? riders.findIndex((r) => r.id === rivalId && !r.isTeammate) : -1,
    rivalWantsWheel: false,
    isRivalWheelTold: false,
    rivalFollowUntilSec: -Infinity,
    followerIdx: -1,
    mark: createPlayerMark(),
    playerJumpSec: 0,
    teamInFront: teamIds.map((id) => breakRiders.some((r) => r.teamId === id)),
    playerTeamIdx: player ? teamIds.indexOf(player.teamId) : -1,
    settleAt: 0.15 + rng() * 0.06,
    controlFrom: 0.36 + rng() * 0.12,
    chaseWill: Math.max(-1, rng() * 2 - 1 - (stage.profile === 'rolling' ? ROLLING_CHASE_LOSS : 0)),
    judge: null as unknown as ChaseJudge,
    lateAttackAt: rng() < 0.75 ? 0.6 + rng() * 0.22 : 2,
    nextAttackSec: 14 + rng() * 10,
    leftBreakSec: -Infinity,
    isLateGapTold: false,
    moveActive: false,
    moveSticks: false,
    moveStartSec: 0,
    moveEndSec: 0,
    chaseTeamIdx: -1,
    controlTeamIdx: -1,
    workTeamIdx: -1,
    isControlling: false,
    announcedAcceleration: false,
    jumpAcrossSec: Infinity,
    moveScale: Math.max(0.5, Math.min(1, totalDistM / 15000)),
    pullTurnEndSec: 0,
    lastRadioSec: -Infinity,
  };
  const isRolling = stage.profile === 'rolling';
  const courseKm = stage.waypoints[stage.waypoints.length - 1].distKm;
  for (const l of stage.lines) if (l.type === 'sprint') d.sprintsM.push((l.distKm / courseKm) * totalDistM);
  d.plot = drawPlot(stage, rng, forcedPlot);
  d.settleAt = d.plot.settleAt;
  if (d.plot.chaseWill !== null) d.chaseWill = Math.max(-1, d.plot.chaseWill - (isRolling ? ROLLING_CHASE_LOSS * 0.5 : 0));
  d.lateAttackAt = d.plot.lateAt[0] ?? 2;
  d.climbPlay.seed = Math.floor(rng() * 1e9);
  d.climbPlay.fire = d.plot.climbFire;
  d.climbPlay.isPacedToTheTop = d.plot.isPacedToTheTop;
  const isAlpine = stage.biome === 'alpine';
  // Drawn apart from the rest of the day
  d.plans = drawTeamPlans(riders, teamIds, d.playerTeamIdx, (r) => (isFlat ? r.ratings.sprint : isAlpine ? r.ratings.mountain : (r.ratings.mountain + r.ratings.hills) / 2), tour?.leader ?? -1, rng);
  if (hasOpeningBreak) d.controlTeamIdx = pickControlTeam(d, riders);
  d.climbPlay.tour = tour;
  d.climbPlay.rivalIdx = d.rivalIdx;
  d.rivalWantsWheel = d.rivalIdx >= 0 && rng() < RIVAL_WHEEL_SHARE;
  d.judge = drawChaseJudge(d.chaseWill, d.plot.hunt - (stage.tier === 'continental' ? YOUNG_TEAMS_CHASE_LOSS * Math.max(0, Math.min(1, (totalDistM - 8000) / 5000)) : 0), totalDistM, rng);
  d.opening = drawOpening(d.plot.kind, d.moveScale, rng);
  d.nextAttackSec = d.opening.firstSec;
  if (d.opening.settleBy !== null) d.settleAt = Math.min(d.settleAt, d.opening.settleBy);
  _directors.set(riders, d);
  return d;
}

/** The course with the wind of now. */
export function stageNow(riders: LiveRiderSimState[], stage: StageDefinition): StageDefinition {
  return getRaceDirector(riders)?.wind?.stage ?? stage;
}

export function say(d: RaceDirector, nowSec: number, message: string, important = false) {
  if (!important && nowSec - d.lastRadioSec < RADIO_SPACING_SEC) return;
  d.radio = message;
  d.radioSeq++;
  d.lastRadioSec = nowSec;
}

/** An attack told from where the player rides: `aheadM` is the attacker's lead over the player. */
export function attackText(who: string, aheadM: number): string {
  if (aheadM < -8) return `${who} attacks from behind you!`;
  if (aheadM > 80) return `${who} attacks, ${Math.round(aheadM / 10) * 10} m up the road!`;
  return `${who} attacks!`;
}

export function surname(name: string): string {
  const cut = name.indexOf(' ');
  return cut < 0 ? name : name.slice(cut + 1);
}

/** "Milan (LTK)", or "Your rival Milan (LTK)" for the one man the player looks out for, and our own by what they are. */
function nameOf(d: RaceDirector, riders: LiveRiderSimState[], i: number): string {
  return `${i === d.rivalIdx ? 'Your rival ' : riders[i].isTeammate ? 'Your teammate ' : ''}${surname(riders[i].name)} (${riders[i].teamCode})`;
}

/** " for Milan" when the whole bunch knows who they ride for. */
function workingFor(d: RaceDirector, riders: LiveRiderSimState[], team: number): string {
  const { wish, captain } = d.plans[team];
  return wish === 'finish' && captain >= 0 ? ` for ${surname(riders[captain].name)}` : '';
}

/** Who has most to lose: the best sprinter's team on the flat, the best climber's or favourite's in the hills. */
function pickControlTeam(d: RaceDirector, riders: LiveRiderSimState[], canUseOwn = true): number {
  // A player in the overall lead has his own team to defend it
  if (canUseOwn && d.tour && d.tour.leader === d.playerIdx && !d.teamInFront[d.playerTeamIdx]) return d.playerTeamIdx;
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
    score += d.rng() * (d.isFlat ? CONTROL_WHIM : CONTROL_WHIM_HILLS) + (d.plans[t].wish === 'finish' ? 5 : 0) + (d.tour && d.tour.leader >= 0 && riders[d.tour.leader].teamId === d.teamIds[t] ? 6 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

function canAttack(d: RaceDirector, r: LiveRiderSimState, i: number, pelotonDistM: number, order: TeamOrder, isFavouriteFree = false): boolean {
  if (r.isPlayer || r.finished || r.isBreakawayRider || d.move[i] !== MOVE_NONE || d.day.isShed[i]) return false;
  if (r.role === 'sprinter' || (!isFavouriteFree && (r.isStar || r.role === 'leader'))) return false;
  if (i === d.helper || (r.isTeammate && order !== 'sit_in')) return false;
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
    const score = d.teamAttacks[t] + d.plans[t].attackBias + d.rng() * 1.2;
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

function sendUp(d: RaceDirector, riders: LiveRiderSimState[], idx: number, nowSec: number, place: number) {
  d.move[idx] = MOVE_ATTACK;
  d.moveSinceSec[idx] = nowSec + place * (0.6 + d.rng() * 0.9);
  d.teamAttacks[d.teamIds.indexOf(riders[idx].teamId)]++;
  d.attackingTeams.add(riders[idx].teamId);
}

/** One of the best men for this course who is near the front, of a team without a man in the move. */
function pickFavourite(d: RaceDirector, riders: LiveRiderSimState[], pelotonDistM: number, order: TeamOrder): number {
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (r.isTeammate || !canAttack(d, r, i, pelotonDistM, order, true)) continue;
    let isTaken = false;
    for (let j = 0; j < riders.length && !isTaken; j++) isTaken = d.move[j] === MOVE_ATTACK && riders[j].teamId === r.teamId;
    if (isTaken) continue;
    const score = (d.isFlat ? r.ratings.flat : (r.ratings.mountain + r.ratings.hills) / 2) + (r.isStar || r.role === 'leader' ? 4 : 0) + d.rng() * 6;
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
  isCounter: boolean,
  favourites = 0
) {
  let count = 0;
  let first = -1;
  let teams = 0;
  // Someone must be left behind with a reason to chase
  const maxTeams = Math.max(1, d.teamIds.length - (d.plot.breakMax > 6 ? 2 : 3));
  for (let k = 0; k < favourites; k++) {
    const idx = pickFavourite(d, riders, pelotonDistM, order);
    if (idx < 0) break;
    sendUp(d, riders, idx, nowSec, count);
    if (d.plot.isMarked) d.day.markedMan = idx;
    if (first < 0) first = idx;
    teams++;
    count++;
  }
  for (let k = count; k < size; k++) {
    let team = teams < maxTeams ? pickAttackingTeam(d, riders, pelotonDistM, order) : -1;
    if (team >= 0) teams++;
    else if (first >= 0 && sticks) team = d.teamIds.indexOf(riders[first].teamId);
    if (team < 0) break;
    const idx = pickAttacker(d, riders, team, pelotonDistM, order);
    if (idx < 0) continue;
    sendUp(d, riders, idx, nowSec, count);
    if (first < 0) first = idx;
    count++;
  }
  d.nextAttackSec = nowSec + 5;
  if (first < 0) return;
  d.attackCount++;
  d.moveActive = true;
  d.isPlayerMove = false;
  d.isPlayerBridging = false;
  d.hasFollowedMove = false;
  d.moveSticks = sticks;
  d.moveStartSec = nowSec;
  d.moveEndSec = nowSec + (d.phase === 'settled' ? 60 : (125 + d.rng() * 30) * d.moveScale);
  d.chaseTeamIdx = -1;
  d.jumpAcrossSec = !sticks && d.phase !== 'settled' && d.rng() < 0.5 ? (9 + d.rng() * 12) * d.moveScale : Infinity;
  const a = riders[first];
  const who = nameOf(d, riders, first);
  const player = riders[d.playerIdx];
  const aheadM = player ? a.distanceM - player.distanceM : 0;
  const isAround = Math.abs(aheadM) < 80;
  say(
    d,
    nowSec,
    favourites > 1
      ? `${who} goes, and ${count - 1} strong riders go with him!`
      : d.playerInBreak
      ? `${who} tries to come across to you`
      : d.phase === 'settled'
      ? `${who} tries to bridge across!`
      : count > 1 && isAround
      ? `${who} attacks with ${count - 1} more on the wheel!${overallNote(d.tour, first)}`
      : isCounter && isAround
      ? `Counter-attack by ${who.replace('Your', 'your')}!`
      : attackText(who, aheadM) + overallNote(d.tour, first)
  );
}

function endMove(d: RaceDirector) {
  for (let i = 0; i < d.move.length; i++) if (d.move[i] === MOVE_ATTACK) d.move[i] = MOVE_SIT_UP;
  d.moveActive = false;
  d.isPlayerMove = false;
  d.isPlayerBridging = false;
  d.chaseTeamIdx = -1;
}

/** One or two from another team go after a move that has a gap, instead of leaving it to the bunch. */
function jumpAcross(d: RaceDirector, riders: LiveRiderSimState[], nowSec: number, pelotonDistM: number, order: TeamOrder) {
  const team = pickAttackingTeam(d, riders, pelotonDistM, order);
  if (team < 0) return;
  let first = -1;
  let count = 0;
  for (let k = 0; k < (d.rng() < 0.4 ? 2 : 1); k++) {
    const idx = pickAttacker(d, riders, team, pelotonDistM, order);
    if (idx < 0) break;
    d.move[idx] = MOVE_ATTACK;
    d.moveSinceSec[idx] = nowSec + count * 0.8;
    d.attackingTeams.add(d.teamIds[team]);
    if (first < 0) first = idx;
    count++;
  }
  if (first < 0) return;
  d.teamAttacks[team]++;
  d.attackCount++;
  d.moveEndSec = Math.max(d.moveEndSec, nowSec + 35 * d.moveScale);
  const player = riders[d.playerIdx];
  const who = nameOf(d, riders, first);
  say(d, nowSec, player && riders[first].distanceM - player.distanceM < -8 ? `${who} comes past and jumps after them!` : `${who} jumps after them!`, true);
}

/** Riders of a break or an attack ahead of the player, so that riding clear means going after them. */
function isBridge(d: RaceDirector, riders: LiveRiderSimState[], player: LiveRiderSimState): boolean {
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (r.finished || (!r.isBreakawayRider && d.move[i] !== MOVE_ATTACK)) continue;
    if (r.distanceM > player.distanceM + BRIDGE_FROM_M) return true;
  }
  return false;
}

/** The player jumps: his rival does not let him go, whatever his place in his team, nor does a man who was told to mark him. Decided once per jump, while the wheel is still near. */
function answerJump(d: RaceDirector, riders: LiveRiderSimState[], player: LiveRiderSimState, nowSec: number, dtSec: number, playerFtp: number, canAttackNow: boolean) {
  if (player.powerW < playerFtp * JUMP_OVER_FTP) {
    d.playerJumpSec = 0;
    return;
  }
  const before = d.playerJumpSec;
  d.playerJumpSec += dtSec;
  if (before >= JUMP_SEEN_SEC || d.playerJumpSec < JUMP_SEEN_SEC || !canAttackNow) return;
  const marker = markerNear(d, riders, player);
  d.followerIdx = marker >= 0 ? marker : d.rivalIdx;
  if (d.followerIdx < 0) return;
  const r = riders[d.followerIdx];
  if (r.finished || r.isSpent || r.isBreakawayRider || d.move[d.followerIdx] !== MOVE_NONE) return;
  if (Math.abs(r.distanceM - player.distanceM) > RIVAL_REACH_M || r.wPrimeJ < r.wPrimeMaxJ * RIVAL_MIN_RESERVE) return;
  if (d.rng() < (marker >= 0 ? MARKER_FOLLOWS : RIVAL_FOLLOWS)) d.rivalFollowUntilSec = nowSec + RIVAL_TRIES_SEC;
}

/** Around an intermediate sprint he rides for the line. If he keeps going after it, it is an attack. */
export function isAtSprint(d: Pick<RaceDirector, 'sprintsM'>, distanceM: number): boolean {
  for (let i = 0; i < d.sprintsM.length; i++) if (distanceM > d.sprintsM[i] - SPRINT_BEFORE_M && distanceM < d.sprintsM[i] + SPRINT_AFTER_M) return true;
  return false;
}

/** The player rides clear: whoever is close enough and has the legs goes along. */
function startPlayerMove(d: RaceDirector, riders: LiveRiderSimState[], player: LiveRiderSimState, nowSec: number) {
  const isBridging = isBridge(d, riders, player);
  const isOwnMove = !d.moveActive;
  const isRivalGoing = nowSec < d.rivalFollowUntilSec && player.distanceM - riders[d.followerIdx].distanceM < RIVAL_REACH_M;
  if (isRivalGoing) {
    // He is on the wheel already, so he needs no jump of his own
    d.move[d.followerIdx] = MOVE_ATTACK;
    d.moveSinceSec[d.followerIdx] = nowSec - RIVAL_HOLDS_SEC;
    d.attackingTeams.add(riders[d.followerIdx].teamId);
    d.rivalFollowUntilSec = nowSec + RIVAL_HOLDS_SEC;
  }
  if (isOwnMove) {
    const size = 1 + Math.floor(d.rng() * 3);
    let with_ = '';
    let count = 0;
    for (let k = 0; k < size; k++) {
      let best = -1;
      let bestScore = -Infinity;
      for (let i = 0; i < riders.length; i++) {
        const r = riders[i];
        if (r.isTeammate || !canAttack(d, r, i, player.distanceM - 30, 'attack')) continue;
        if (d.isControlling && d.teamIds[d.controlTeamIdx] === r.teamId) continue;
        const score = (d.isFlat ? r.ratings.flat : r.ratings.hills) * 0.5 + (r.distanceM - player.distanceM) * 0.6 + d.rng() * 8;
        if (score > bestScore) {
          bestScore = score;
          best = i;
        }
      }
      if (best < 0) break;
      d.move[best] = MOVE_ATTACK;
      d.moveSinceSec[best] = nowSec + count * 0.7;
      d.attackingTeams.add(riders[best].teamId);
      count++;
      with_ = count > 1 ? `${count} riders come` : `${surname(riders[best].name)} (${riders[best].teamCode}) comes`;
    }
    d.moveActive = true;
    d.moveStartSec = nowSec;
    d.moveSticks = false;
    d.chaseTeamIdx = -1;
    if (!isBridging) {
      d.attackCount++;
      say(d, nowSec, count > 0 ? `You attack! ${with_} with you` : 'You attack, and nobody follows!', true);
    }
  }
  if (isRivalGoing) say(d, nowSec, `${isBridging || !isOwnMove ? '' : 'You attack! '}${surname(riders[d.followerIdx].name)} is on your wheel`, true);
  d.isPlayerMove = true;
  d.isPlayerBridging = isBridging;
  // Going after somebody else's attack counts as following it, once the player is there
  if (isOwnMove || !isBridging) d.hasFollowedMove = true;
  d.moveEndSec = nowSec + PLAYER_MOVE_MAX_SEC;
  if (!isBridging) d.attacksLaunched++;
}

/** 4 Attack: the mate with the best mix of legs and skill for this road goes up it. */
function sendMate(d: RaceDirector, riders: LiveRiderSimState[], nowSec: number, pelotonDistM: number, toGoM: number) {
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (!r.isTeammate || r.isStar || r.finished || r.isBreakawayRider || r.isSpent || i === d.helper) continue;
    if (d.move[i] === MOVE_SIT_UP || Math.abs(r.distanceM - pelotonDistM) > 40) continue;
    const energy = riderEnergyPct(r);
    if (energy < 40 || r.wPrimeJ < r.wPrimeMaxJ * 0.4) continue;
    const score = energy * 0.5 + (d.isFlat ? r.ratings.flat : r.ratings.hills) - (r.role === 'sprinter' ? 8 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  if (best < 0 || toGoM < NO_ATTACKS_M + 200 || d.playerInBreak) {
    d.ordersDone++;
    say(
      d,
      nowSec,
      d.playerInBreak
        ? 'You are in front, we only sit on'
        : best < 0
        ? 'Nobody has the legs to attack right now'
        : 'Too close to the line to attack',
      true
    );
    return;
  }
  const isJoining = d.moveActive;
  d.move[best] = MOVE_ATTACK;
  d.moveSinceSec[best] = nowSec;
  d.orderedMate = best;
  if (!isJoining) {
    d.moveActive = true;
    d.isPlayerMove = false;
    d.isPlayerBridging = false;
    d.hasFollowedMove = false;
    d.moveSticks = false;
    d.moveStartSec = nowSec;
    d.chaseTeamIdx = -1;
    d.attackCount++;
  }
  d.moveEndSec = Math.max(d.moveEndSec, nowSec + (d.phase === 'settled' ? 95 : 45));
  d.attackingTeams.add(riders[best].teamId);
  say(
    d,
    nowSec,
    d.phase === 'settled'
      ? `${surname(riders[best].name)} goes across to the break for us`
      : `${surname(riders[best].name)} attacks for us! Sit on and let the others chase`,
    true
  );
}

function enterBreak(d: RaceDirector, nowSec: number) {
  d.playerInBreak = true;
  d.teamInFront[d.playerTeamIdx] = true;
  d.isPlayerBreakAnnounced = false;
  d.lastPullSec[d.playerIdx] = nowSec; // new in the line: the others take their turns first
  d.breakLead = -1;
  d.playerPullSec = 0;
  d.mark.fedUpAttacks = 0;
  d.mark.isStrike = false;
  d.nextBreakAttackSec = nowSec + 40;
}

/** Turns, trust and attacks inside a break with the player in it. */
function runPlayerBreak(
  d: RaceDirector,
  riders: LiveRiderSimState[],
  player: LiveRiderSimState,
  nowSec: number,
  dtSec: number,
  playerFtp: number,
  toGoM: number,
  totalDistM: number,
  frontM: number
) {
  const p = d.playerIdx;
  d.breakCompany = 0;
  const finaleFromM = Math.min(FINALE_ATTACKS_FROM_M, totalDistM * 0.32);
  let company = 0;
  let hasMate = false;
  let near = 0;
  d.companionAheadM = Infinity;
  for (let i = 0; i < riders.length; i++) {
    if (!riders[i].isBreakawayRider || riders[i].finished) continue;
    company++;
    const ahead = riders[i].distanceM - player.distanceM;
    if (Math.abs(ahead) <= COMPANION_M) near++;
    if (ahead > 0 && ahead < d.companionAheadM) d.companionAheadM = ahead;
    if (Math.abs(riders[i].distanceM - player.distanceM) < 40) d.breakCompany++;
    if (riders[i].isTeammate) hasMate = true;
  }
  if (company === 0) {
    d.breakLead = p;
    d.playerCue = 'solo';
    d.playerTurnSec = 0;
    return;
  }
  /** Close enough to share the work; otherwise the others ride their own rotation. */
  const isWith = near > 0;

  // Attacks among the companions: to get rid of a passenger, and to win when the line is near
  if (d.breakAttacker >= 0 && (nowSec > d.breakAttackUntilSec || !riders[d.breakAttacker].isBreakawayRider)) {
    d.breakAttacker = -1;
    d.nextBreakAttackSec = nowSec + (toGoM < finaleFromM ? 14 : 90);
    if (d.mark.fedUpAttacks >= 2 && !d.mark.isStrike && toGoM > finaleFromM) {
      d.mark.isStrike = true;
      say(d, nowSec, 'They stop working because you only sit on. Take a turn or the bunch comes back', true);
    }
    d.breakLead = -1;
  }
  const isFinale = toGoM < finaleFromM && toGoM > FINALE_ATTACKS_TO_M && d.finaleAttacksLeft > 0;
  const isFedUp = d.cooperation < FED_UP_BELOW && !hasMate && toGoM > finaleFromM;
  if (d.breakAttacker < 0 && isWith && nowSec > d.nextBreakAttackSec && (isFinale || isFedUp)) {
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      if (!r.isBreakawayRider || r.isTeammate || r.finished || r.wPrimeJ < r.wPrimeMaxJ * 0.2) continue;
      if (Math.abs(r.distanceM - player.distanceM) > COMPANION_M * 2) continue;
      // The slower his sprint, the more he needs to arrive alone
      const score = riderEnergyPct(r) * 0.3 - r.ratings.sprint * 0.5 + d.rng() * 15;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best >= 0) {
      d.breakAttacker = best;
      d.breakAttackSec = isFinale ? 24 : 15;
      d.breakAttackUntilSec = nowSec + d.breakAttackSec;
      if (isFinale) d.finaleAttacksLeft--;
      else {
        d.cooperation = FED_UP_BELOW + 0.1;
        d.mark.fedUpAttacks++;
      }
      say(
        d,
        nowSec,
        isFinale
          ? attackText(`${surname(riders[best].name)} (${riders[best].teamCode})`, riders[best].distanceM - player.distanceM)
          : `${surname(riders[best].name)} is fed up with you sitting on and attacks!`,
        true
      );
    } else {
      d.nextBreakAttackSec = nowSec + 10;
    }
  }

  const isPlayerInFront = player.distanceM > frontM - 0.8;
  const isPulling = isPlayerInFront && player.powerW > playerFtp * 0.75;
  if (d.breakAttacker >= 0) {
    d.breakLead = d.breakAttacker;
    const toAttackerM = riders[d.breakAttacker].distanceM - player.distanceM;
    d.playerCue = Math.abs(toAttackerM) > 60 ? (toAttackerM < 0 ? 'solo' : 'close') : toAttackerM > 4 ? 'follow' : isWith ? 'sit_on' : 'solo';
    d.playerTurnSec = 0;
    d.playerPullSec = 0;
    return;
  }

  const isClimb = player.gradePct > CLIMB_NO_TURNS_PCT;
  if (isClimb) {
    // Nobody sits in the wheels here, so there are no turns to take or to miss
    d.playerCue = null;
    d.breakLeadUntilSec += dtSec;
    if (d.breakLead === p) d.breakLead = -1;
  }
  const hasTurns = !isClimb && isWith && toGoM > NO_TURNS_M;
  if (!hasTurns) {
    // Alone, off the back or nearly there: no turns to take, none to miss, and the others first on return.
    // A pull so hard that it opened a gap was a turn all the same
    if (d.breakLead === p) {
      if (d.playerPullSec >= FULL_PULL_SEC) countPlayerTurn(d);
      d.breakLead = -1;
    }
    d.playerPullSec = 0;
    if (!isWith) d.lastPullSec[p] = nowSec;
  }

  // Coming through on your own counts as a turn just as well
  if (hasTurns && d.breakLead !== p && isPulling) {
    d.playerPullSec += dtSec;
    if (d.playerPullSec > 3) {
      d.breakLead = p;
      d.isOwnPull = true;
      d.breakLeadUntilSec = nowSec + PLAYER_TURN_SEC - 3;
    }
  } else if (d.breakLead !== p) {
    d.playerPullSec = 0;
  }

  if (d.breakLead === p) {
    if (isPulling) {
      if (d.playerPullSec === 0) d.breakLeadUntilSec = nowSec + PLAYER_TURN_SEC;
      d.playerPullSec += dtSec;
    } else if (d.playerPullSec === 0 && player.powerW > playerFtp * PLAYER_COMING_FTP) {
      d.breakLeadUntilSec = Math.max(d.breakLeadUntilSec, Math.min(nowSec + 3, d.playerTurnFromSec + PLAYER_COMING_MAX_SEC));
    }
    if (nowSec >= d.breakLeadUntilSec) {
      if (d.playerPullSec >= FULL_PULL_SEC) {
        if (d.mark.isStrike) say(d, nowSec, 'Good turn. They work with you again', true);
        countPlayerTurn(d);
      } else {
        d.playerSkips++;
        if (!hasMate) d.cooperation = Math.max(0, d.cooperation - 0.2);
        say(d, nowSec, hasMate ? 'Our man takes your turn' : 'They want you to take your turn');
      }
      d.lastPullSec[p] = nowSec;
      d.breakLead = -1;
    }
  } else if (d.breakLead >= 0) {
    if (nowSec >= d.breakLeadUntilSec || !riders[d.breakLead].isBreakawayRider) {
      d.lastPullSec[d.breakLead] = nowSec;
      d.breakLead = -1;
    }
  }

  if (d.breakLead < 0) {
    // Whoever has waited longest. A mate in front pulls for two, and empty riders sit on
    let next = -1;
    let oldest = Infinity;
    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      if (i === p ? !hasTurns : !r.isBreakawayRider || r.finished) continue;
      if (i !== p && r.isSpent && company > 1) continue;
      const since = d.lastPullSec[i] - (r.isTeammate ? BREAK_TURN_SEC : 0);
      if (since < oldest) {
        oldest = since;
        next = i;
      }
    }
    d.breakLead = next;
    d.playerPullSec = 0;
    d.isOwnPull = false;
    d.playerTurnFromSec = nowSec;
    d.breakLeadUntilSec = nowSec + (next === p ? PLAYER_TURN_GRACE_SEC : BREAK_TURN_SEC);
  }

  if (!isWith) {
    d.playerTurnSec = 0;
    d.playerCue = d.companionAheadM < Infinity ? 'close' : 'solo';
  } else if (toGoM <= NO_TURNS_M || isClimb) {
    d.playerTurnSec = 0;
    d.playerCue = null;
  } else if (d.breakLead === p) {
    d.playerTurnSec = Math.max(0, d.breakLeadUntilSec - nowSec);
    d.playerCue = d.isOwnPull || (d.playerPullSec > 7 && d.playerTurnSec < 3) ? 'swing_off' : 'pull';
  } else {
    let before = 0;
    for (let i = 0; i < riders.length; i++) {
      if (i !== d.breakLead && riders[i].isBreakawayRider && !riders[i].isSpent && d.lastPullSec[i] < d.lastPullSec[p]) before++;
    }
    d.playerTurnSec = Math.max(0, d.breakLeadUntilSec - nowSec) + before * BREAK_TURN_SEC;
    d.playerCue =
      d.playerPullSec > 1.5
        ? 'swing_off'
        : d.companionAheadM > OFF_THE_WHEEL_M && d.companionAheadM <= COMPANION_M && !isPlayerInFront
        ? 'close'
        : toGoM < finaleFromM
        ? 'finale'
        : d.playerTurnSec < NEXT_CUE_SEC
        ? 'next'
        : 'sit_on';
  }
}

/** From here on a pull counts as a whole turn. */
const FULL_PULL_SEC = 7;

function countPlayerTurn(d: RaceDirector) {
  d.playerTurns++;
  d.mark.fedUpAttacks = 0;
  d.mark.isStrike = false;
  d.cooperation = Math.min(1, d.cooperation + 0.15);
}

/** Metres behind the bunch that count as having lost it: `flatM`, or on a descent more, as the same seconds are longer there. */
export function offBackLimitM(flatM: number, gradePct: number, bunchMs: number): number {
  return gradePct < -2 ? Math.max(flatM, DESCENT_LOST_SEC * bunchMs) : flatM;
}

/** Energy a mate needs before he drops back for the player, and what he keeps for himself. */
const HELPER_STARTS_PCT = 45;
const HELPER_KEEPS_PCT = 35;

/** A mate drops back for a player who has lost the bunch, and paces them back up to it. */
function runHelper(
  d: RaceDirector,
  riders: LiveRiderSimState[],
  nowSec: number,
  dtSec: number,
  playerAheadM: number,
  toGoM: number,
  pelotonDistM: number,
  order: TeamOrder,
  lostFromM: number
) {
  if (d.helper >= 0) {
    d.canCallHelp = false;
    const h = riders[d.helper];
    const isBack = playerAheadM > -HELP_TO_M;
    // He pulls for as long as his energy allows, and keeps the last of it to reach the finish himself
    const isDone = h.isSpent || riderEnergyPct(h) < HELPER_KEEPS_PCT - givesMorePct(h, paceJob(h.gradePct));
    if (isBack || isDone || h.finished || playerAheadM < -HELP_REACH_M * 1.6 || (order !== 'sit_in' && order !== 'attack')) {
      h.isHelpingPlayer = false;
      if (isBack && h.mate) h.mate.broughtBack++;
      d.helper = -1;
      d.playerLostSec = 0;
      d.nextHelpSec = nowSec + (isBack ? 45 : 90);
      if (toGoM > 1000) say(d, nowSec, isBack ? `You are back in the bunch. Good work by ${surname(h.name)}` : `${surname(h.name)} cannot do more for you`);
    }
    return;
  }
  // In the second echelon he has company enough
  const isOut = d.second.isMember[d.playerIdx] !== 1 && playerAheadM < -lostFromM && playerAheadM > -HELP_REACH_M && toGoM > 1500;
  if (isOut && order !== 'sit_in' && !d.canCallHelp) say(d, nowSec, 'You are losing the bunch. Press Q and one of us drops back for you', true);
  d.canCallHelp = isOut && order !== 'sit_in';
  const isLost = isOut && order === 'sit_in';
  d.playerLostSec = isLost ? d.playerLostSec + dtSec : 0;
  if (d.playerLostSec < 3 || nowSec < d.nextHelpSec) return;
  const job = paceJob(riders[d.playerIdx].gradePct);
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (!r.isTeammate || r.isStar || r.finished || r.isBreakawayRider || r.isSpent || d.move[i] !== MOVE_NONE) continue;
    if (r.distanceM > pelotonDistM + 40) continue;
    const energy = riderEnergyPct(r);
    const score = energy + firstChoice(r, job);
    if (energy > HELPER_STARTS_PCT - givesMorePct(r, job) && score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  if (best < 0) return;
  d.helper = best;
  riders[best].isHelpingPlayer = true;
  say(d, nowSec, `${surname(riders[best].name)} drops back for you. Take the wheel!`, true);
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
  const isPlayerIn = d.playerInMove;
  endMove(d);
  if (size === 0 && !isPlayerIn) return false;
  if (isPlayerIn) {
    enterBreak(d, nowSec);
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
  if (d.day.markedMan >= 0 && !riders[d.day.markedMan].isBreakawayRider) d.day.markedMan = -1;
  return true;
}

/**
 * Tells about the break, never before it is real: the riders in it, and the player when named, must have been clear
 * of the bunch for some seconds. Only words and flags for the screen, the race itself does not look at them.
 */
function tellBreakNews(
  d: RaceDirector,
  riders: LiveRiderSimState[],
  nowSec: number,
  pelotonDistM: number,
  bunchFrontM: number,
  isPlayerClear: boolean,
  toGoM: number
) {
  const isSettled = d.phase === 'settled';
  let rear = Infinity;
  let front = -Infinity;
  let size = 0;
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (isSettled ? !r.isBreakawayRider : d.move[i] !== MOVE_ATTACK || r.distanceM < pelotonDistM + 20) continue;
    size++;
    if (r.distanceM < rear) rear = r.distanceM;
    if (r.distanceM > front) front = r.distanceM;
  }
  if (size === 0 || rear < bunchFrontM + NEWS_CLEAR_M) d.frontContactSec = nowSec;
  if (!isPlayerClear) d.playerContactSec = nowSec;
  if (!isSettled) {
    d.isBreakAnnounced = false;
    d.isPlayerBreakAnnounced = false;
    return;
  }
  if (!d.playerInBreak) d.isPlayerBreakAnnounced = false;
  const isPlayerReal = d.playerInBreak && nowSec - d.playerContactSec >= NEWS_CLEAR_SEC;
  if (d.isBreakAnnounced) {
    if (isPlayerReal && !d.isPlayerBreakAnnounced) {
      d.isPlayerBreakAnnounced = true;
      say(d, nowSec, 'You are across! Our team stops chasing. Share the work', true);
    }
    return;
  }
  if (d.playerInBreak && !isPlayerReal) return;
  const isGroupReal =
    nowSec - d.frontContactSec >= NEWS_CLEAR_SEC || (nowSec > d.settledSec + NEWS_LATEST_SEC && front > bunchFrontM + NEWS_CLEAR_M);
  if (size > 0 ? !isGroupReal : !isPlayerReal) return;
  d.isBreakAnnounced = true;
  d.isPlayerBreakAnnounced = isPlayerReal;
  if (isPlayerReal) size++;
  let teams = 0;
  for (let t = 0; t < d.teamInFront.length; t++) if (d.teamInFront[t]) teams++;
  say(
    d,
    nowSec,
    isPlayerReal && size === 1
      ? 'You are alone in front! Our team sits on, now it is a time trial'
      : `BREAK ESTABLISHED: ${size} ${size === 1 ? 'rider' : 'riders'}, ${Math.min(teams, size)} ${Math.min(teams, size) === 1 ? 'team' : 'teams'}${
          isPlayerReal ? '. You are in it, our team stops chasing' : d.teamInFront[d.playerTeamIdx] ? '. We have a man in front' : ''
        }${!isPlayerReal && toGoM < LATE_BREAK_M ? `. ${(toGoM / 1000).toFixed(1)} km to go` : ''}`,
    true
  );
  if (d.day.markedMan >= 0 && riders[d.day.markedMan].isBreakawayRider && !d.playerInBreak) d.day.markedTellSec = nowSec + 7;
}

/** Behind a break that worries everyone the teams take turns: whoever has the best legs goes next. */
function freshestTeam(d: RaceDirector, riders: LiveRiderSimState[], fallback: number, pelotonDistM: number): number {
  let best = fallback;
  let bestEnergy = 0;
  for (let t = 0; t < d.teamIds.length; t++) {
    if (t === d.playerTeamIdx || d.teamInFront[t]) continue;
    pickPullers(d, riders, t, pelotonDistM);
    if (d.pullerB < 0) continue;
    const energy = riderEnergyPct(riders[d.pullerA]) + riderEnergyPct(riders[d.pullerB]);
    if (energy > bestEnergy) {
      bestEnergy = energy;
      best = t;
    }
  }
  return best;
}

/** With less than this in the legs of the men who pull, others are asked to come through. */
const TIRING_PCT = 62;

function isTiring(d: RaceDirector, riders: LiveRiderSimState[], team: number): boolean {
  return d.workTeamIdx !== team || d.pullerA < 0 || riderEnergyPct(riders[d.pullerA]) < TIRING_PCT;
}

/** So many lose the bunch in its hard hour, at most one in this many seconds. */
const SHED_MEN = 12;
const SHED_EVERY_SEC = 5;

/** The weakest at the very back let go one by one. Never a man the player has in front of him, so his own wheel stays. */
function runHardHour(d: RaceDirector, riders: LiveRiderSimState[], player: LiveRiderSimState | null, nowSec: number, progress: number) {
  const { hardFrom, hardTo } = d.plot;
  if (progress < hardFrom || progress > hardTo + 0.05 || d.playerInBreak) return;
  if (!d.day.isHardHourTold) {
    d.day.isHardHourTold = true;
    say(d, nowSec, 'The big teams make it hard now. Stay out of the last places', true);
  }
  if (progress < hardFrom + 0.05 || nowSec < d.day.nextShedSec || d.day.shedCount >= SHED_MEN) return;
  d.day.nextShedSec = nowSec + SHED_EVERY_SEC;
  let worst = -1;
  let worstScore = Infinity;
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (r.isPlayer || r.isTeammate || r.isStar || r.role === 'sprinter' || r.role === 'leader' || r.finished || r.isBreakawayRider || d.day.isShed[i] || d.move[i] !== MOVE_NONE) continue;
    if ((player && r.distanceM > player.distanceM - 3) || r.distanceM > d.bunchFrontM - 12) continue;
    const score = r.ratings.stamina + r.ratings.flat * 0.5 + (r.distanceM - d.bunchFrontM + 60) * 0.5;
    if (score < worstScore) {
      worstScore = score;
      worst = i;
    }
  }
  if (worst < 0) return;
  d.day.isShed[worst] = 1;
  if (++d.day.shedCount === 6) say(d, nowSec, 'Riders are losing the wheels at the back. This will be a smaller bunch', true);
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

/** Seconds for every kilometre left with which a break wins about as often as not. */
export const stayAwaySecPerKm = (toGoM: number): number => STAY_AWAY_SEC_PER_KM + STAY_AWAY_LATE_SEC * Math.max(0, (LATE_GAP_FROM_M - toGoM) / 1000);

/** Gap the teams in control are willing to give, falling towards the finish. */
export function allowedGapSec(d: RaceDirector, progress: number, totalDistM: number): number {
  const maxGap = Math.min(130, (17 + 0.024 * (totalDistM / BUNCH_MS)) * (d.plot?.leash ?? 1));
  // A badly judged chase starts late, and then the break can hold on
  // A stranger in the break is taken seriously a little sooner
  const chaseFrom = (d.playerInBreak ? 0.48 : 0.56) + 0.22 * Math.max(0, -d.chaseWill);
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
  order: TeamOrder,
  playerFtp = Infinity,
  dtSec = 1 / 60,
  bunchMs = 0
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
  let strays = 0; // riders of the bunch around the player or ahead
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
    } else if (!r.isPlayer && d.move[i] === MOVE_NONE && !(i === d.followerIdx && nowSec < d.rivalFollowUntilSec)) {
      // The rival on the wheel of a player who jumps is not the bunch
      if (r.distanceM > bunchFront) bunchFront = r.distanceM;
      if (player && r.distanceM > player.distanceM - 14) strays++;
    }
  }
  const aiFront = breakFront;
  if (d.playerInBreak && player) breakFront = Math.max(breakFront, player.distanceM);
  if (d.phase === 'settled' && inBreak > 0 && bunchFront > breakFront + 4) {
    // On a climb the best riders come past long before the middle of the field does
    for (let i = 0; i < riders.length; i++) riders[i].isBreakawayRider = false;
    inBreak = 0;
  }
  d.moveSize = moving;
  if (d.isPlayerMove && player) front = Math.max(front, player.distanceM);
  d.moveFrontM = front;
  d.playerInMove =
    d.moveActive &&
    order !== 'leadout' &&
    player !== null &&
    (moving > 0 || d.isPlayerMove) &&
    playerAheadM > (d.isPlayerMove ? 12 : 22) &&
    player.distanceM > front - (d.isPlayerMove ? 32 : 24);
  if (d.playerInMove && !d.hasFollowedMove) {
    d.hasFollowedMove = true;
    d.attacksFollowed++;
  }
  d.bunchFrontM = bunchFront;
  const wasInBreak = d.playerInBreak;
  d.playerInBreak =
    d.phase === 'settled' &&
    // A gap made by his own lead-out train is a sprint being opened, not a break
    (wasInBreak || order !== 'leadout') &&
    player !== null &&
    // Alone in front after the others were dropped is still a break
    (inBreak > 0 ? player.distanceM > breakRear - (wasInBreak ? 40 : 14) : wasInBreak) &&
    playerAheadM > (wasInBreak ? 22 : 36) &&
    strays <= (wasInBreak ? 4 : 2);
  if (d.playerInBreak && !wasInBreak) enterBreak(d, nowSec);
  // Our men do not ride behind the player or one of their own
  if (d.controlTeamIdx >= 0 && d.controlTeamIdx === d.playerTeamIdx && (d.teamInFront[d.playerTeamIdx] || order === 'attack')) {
    d.controlTeamIdx = pickControlTeam(d, riders, false);
    d.isControlling = false;
  }
  if (d.tour && !d.isOverallTold && nowSec > OVERALL_TOLD_SEC) {
    d.isOverallTold = true;
    const text = overallAtStart(d.tour, riders);
    if (text !== null) say(d, nowSec, text, true);
  }
  if (wasInBreak && !d.playerInBreak) d.leftBreakSec = nowSec;
  if (d.playerInBreak && player) {
    runPlayerBreak(d, riders, player, nowSec, dtSec, playerFtp, totalDistM - player.distanceM, totalDistM, aiFront);
  } else {
    d.breakLead = -1;
    d.breakAttacker = -1;
    d.playerCue = null;
    d.companionAheadM = Infinity;
  }

  d.frontCount = inBreak + (d.playerInBreak ? 1 : 0);

  // Attacks by the player and orders to the team
  if (player && !player.finished) stepPlayerMark(d, riders, player, nowSec, dtSec, toGoM);
  if (player && (d.rivalIdx >= 0 || isMarked(d.mark))) {
    const canAttackNow = !d.playerInBreak && !d.isPlayerMove && order !== 'leadout' && toGoM > NO_ATTACKS_M + 200 && nowSec > 8 && player.distanceM > bunchFront - JUMP_FRONT_M;
    answerJump(d, riders, player, nowSec, dtSec, playerFtp, canAttackNow);
  }
  if (
    player &&
    !d.playerInBreak &&
    !d.isPlayerMove &&
    !d.playerInMove &&
    // Behind his own train he is being brought to the sprint, not attacking
    order !== 'leadout' &&
    !isAtSprint(d, player.distanceM) &&
    toGoM > NO_ATTACKS_M + 200 &&
    nowSec > 8 &&
    playerAheadM > PLAYER_ATTACK_M &&
    player.powerW > playerFtp * PLAYER_ATTACK_FTP &&
    player.distanceM > bunchFront + 3
  ) {
    d.playerClearSec += dtSec;
    if (d.playerClearSec > PLAYER_ATTACK_SEC) {
      d.playerClearSec = 0;
      startPlayerMove(d, riders, player, nowSec);
    }
  } else {
    d.playerClearSec = 0;
  }
  if (order !== d.lastOrder) {
    d.lastOrder = order;
    if (order === 'attack') sendMate(d, riders, nowSec, pelotonDistM, toGoM);
  }
  if (d.orderedMate >= 0 && d.move[d.orderedMate] !== MOVE_ATTACK && !riders[d.orderedMate].isBreakawayRider) {
    if (toGoM > 300) say(d, nowSec, `${surname(riders[d.orderedMate].name)} is brought back`);
    d.orderedMate = -1;
    d.ordersDone++;
  }
  runHelper(d, riders, nowSec, dtSec, playerAheadM, toGoM, pelotonDistM, order, offBackLimitM(HELP_FROM_M, player?.gradePct ?? 0, bunchMs));

  d.playerTeamInFront = d.playerInBreak;
  for (let i = 0; i < riders.length && !d.playerTeamInFront; i++) {
    if (riders[i].isTeammate && riders[i].isBreakawayRider) d.playerTeamInFront = true;
  }

  const { counterAt } = d.plot;
  if (counterAt !== null && !d.day.isCounterDone && !d.moveActive && progress > counterAt && toGoM > NO_ATTACKS_M + 500 && !d.playerInBreak) {
    d.day.isCounterDone = true;
    launchMove(d, riders, nowSec, pelotonDistM, order, 4 + Math.floor(d.rng() * 4), true, true, 2 + Math.floor(d.rng() * 2));
    d.day.isCounterUp = d.moveActive;
    if (d.day.isCounterUp) weakenChase(d.judge);
  }
  // Behind our own chase everybody is towed along
  if (order !== 'chase') runHardHour(d, riders, player, nowSec, progress);

  d.tempo = null;
  d.isChasing = false;
  let workTeam = -1;

  if (d.phase === 'settled') {
    if (inBreak === 0 && !d.playerInBreak) {
      d.phase = 'regrouped';
      d.day.isCounterUp = false;
      d.isControlling = false;
      d.teamInFront.fill(false);
      d.nextAttackSec = nowSec + 8 + d.rng() * 25;
      // He was in it until just now: a moment to find a wheel before the next attack goes
      if (nowSec - d.leftBreakSec < CAUGHT_REST_SEC) d.nextAttackSec = Math.max(d.nextAttackSec, nowSec + CAUGHT_REST_SEC);
      if (progress < 0.45 && nowSec > d.settledSec + 25) {
        // Caught early: the fight for the break starts over
        d.phase = 'attacks';
        d.settleAt = progress + 0.1;
      }
      if (toGoM > 300 && d.isBreakAnnounced) say(d, nowSec, `The break is caught with ${(toGoM / 1000).toFixed(1)} km to go`, true);
    } else {
      if (!d.isLateGapTold && !d.playerInBreak && toGoM < Math.min(LATE_GAP_FROM_M, totalDistM * LATE_GAP_SHARE)) {
        d.isLateGapTold = true;
        const chance = breakGapSec / ((toGoM / 1000) * stayAwaySecPerKm(toGoM));
        if (d.isBreakAnnounced && chance > CLOSE_CATCH_SHARE)
          say(d, nowSec, `${(toGoM / 1000).toFixed(1)} km to go and the break has ${Math.round(breakGapSec)} s. ${chance > 1 ? 'It could stay away' : 'It will be close'}`, true);
      }
      const isSolo = d.playerInBreak && d.breakCompany === 0;
      const allowed = allowedGapSec(d, progress, totalDistM) * (isSolo ? SOLO_LEASH : d.playerInBreak ? PLAYER_LEASH : 1);
      // On the flat the catch is worked out from the line, with the player in front the bunch has its own ways
      const catchTempo = d.isFlat && !d.playerInBreak ? stepChaseJudge(d.judge, breakFront - pelotonDistM, toGoM, d.bunchSlowMs, dtSec) : null;
      const isMateGoing = d.orderedMate >= 0 && d.move[d.orderedMate] === MOVE_ATTACK;
      if (!d.isControlling && d.controlTeamIdx >= 0 && (isMateGoing || catchTempo !== null || progress > d.controlFrom || breakGapSec > allowed)) {
        d.isControlling = true;
        d.pullTurnEndSec = 0;
        say(d, nowSec, d.controlTeamIdx === d.playerTeamIdx ? 'Our team controls the pace to defend your lead' : `${d.teamCodes[d.controlTeamIdx]} controls the pace${workingFor(d, riders, d.controlTeamIdx)}`);
      }
      if (d.isControlling) {
        workTeam = d.controlTeamIdx;
        const isLate = catchTempo !== null || progress > (d.playerInBreak ? HUNT_FROM : 0.6);
        // The bunch fears a strong rider alone most, and it knows how to deal with one
        const cap = !d.playerInBreak
          ? isLate ? 1.03 + d.chaseWill * 0.045 + d.plot.hunt : 0.98
          : isSolo
          ? (isLate ? HUNT_SOLO_LATE : HUNT_SOLO) + d.chaseWill * 0.05
          : isLate ? HUNT_BREAK_LATE + d.chaseWill * 0.06 : 0.98;
        const gain = isLate ? (d.playerInBreak ? 0.035 : 0.022) : isSolo ? 0.025 : 0.012;
        d.tempo = Math.max(0.87, Math.min(cap, 0.92 + (breakGapSec - allowed) * gain));
        if (d.isFlat && !d.playerInBreak) d.tempo = catchTempo ?? Math.min(d.tempo, 0.96);
        if (d.playerInBreak && progress > HUNT_CLOSE_FROM + HUNT_CLOSE_DELAY * Math.max(0, -d.chaseWill)) {
          // No more playing with the gap: a well organised bunch now rides until the catch
          d.tempo = Math.max(d.tempo, HUNT_CLOSE + d.chaseWill * 0.05);
        }
        if (isMateGoing) d.tempo = Math.max(d.tempo, 0.99);
        // On a short course the break has little time to be tired out, so it takes a harder chase
        if (d.playerInBreak && isLate) d.tempo += SHORT_RACE_CHASE * Math.max(0, Math.min(1, 1.6 - totalDistM / 7000));
        d.isChasing = (isLate || isMateGoing) && d.tempo > 0.98;
        if (d.isChasing && !d.announcedAcceleration) {
          d.announcedAcceleration = true;
          say(d, nowSec, d.controlTeamIdx === d.playerTeamIdx ? 'Our team drives the chase!' : `${d.teamCodes[d.controlTeamIdx]} drives the chase!`);
        }
      } else {
        // Everyone who matters is satisfied, so the bunch takes a breather
        d.tempo = nowSec < d.settledSec + 45 ? 0.86 : 0.89;
      }
      if (nowSec > d.day.markedTellSec) {
        d.day.markedTellSec = Infinity;
        if (riders[d.day.markedMan].isBreakawayRider) say(d, nowSec, `${nameOf(d, riders, d.day.markedMan)} is in the break. The other teams will not give it much room`, true);
      }
      if (d.moveActive && d.moveSticks && nowSec - d.moveStartSec > 16 && d.moveFrontM > pelotonDistM + CLEAR_M + 15) {
        // Strong men between the bunch and the break: from now on they belong to the front of the race
        let joined = 0;
        for (let i = 0; i < riders.length; i++) {
          if (d.move[i] !== MOVE_ATTACK || riders[i].distanceM < pelotonDistM + 20) continue;
          riders[i].isBreakawayRider = true;
          d.move[i] = MOVE_NONE;
          d.teamInFront[d.teamIds.indexOf(riders[i].teamId)] = true;
          joined++;
        }
        endMove(d);
        if (joined > 1) say(d, nowSec, `${joined} strong riders are clear and chase the break`, true);
      }
      if (!d.moveActive && progress > d.lateAttackAt && toGoM > NO_ATTACKS_M + 300) {
        d.lateAttackAt = d.plot.lateAt[++d.lateAttacksDone] ?? 2;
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
      } else if (d.moveActive && (nowSec > d.moveEndSec || (d.isPlayerMove && playerAheadM < 6))) {
        endMove(d);
      }
    }
  } else {
    stopEasing(d.judge, dtSec);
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
        if (ageSec > d.jumpAcrossSec && clearM > 25 && !d.isPlayerMove) {
          d.jumpAcrossSec = Infinity;
          jumpAcross(d, riders, nowSec, pelotonDistM, order);
        }
        // The bunch looks round for a moment, then a team without a man in the move closes it down
        if (d.chaseTeamIdx < 0 && ageSec > CHASE_REACT_SEC) {
          // The teams with a man for the finish do most of the closing down, the others look at them
          let pick = -1;
          let sum = 0;
          for (let t = 0; t < d.teamIds.length; t++) {
            let represented = t === d.playerTeamIdx;
            for (let i = 0; i < riders.length && !represented; i++) {
              represented = d.move[i] === MOVE_ATTACK && riders[i].teamId === d.teamIds[t];
            }
            if (represented) continue;
            const weight = d.plans[t].closeWeight;
            sum += weight;
            if (d.rng() * sum < weight) pick = t;
          }
          if (pick >= 0) {
            d.chaseTeamIdx = pick;
            d.pullTurnEndSec = 0;
            say(d, nowSec, `${d.teamCodes[pick]} closes it down${workingFor(d, riders, pick)}`, true);
          }
        }
        workTeam = d.chaseTeamIdx;
        d.isChasing = workTeam >= 0;
        d.tempo = d.isChasing ? Math.min(CLOSE_DOWN_MAX, 1.09 + (Math.max(0, ageSec - CHASE_REACT_SEC) * 0.0028) / d.moveScale) : 0.95;
        // With the player in it everyone looks at someone else, a little less so once the finish is near
        if (d.playerInMove && ageSec > 5) d.tempo = Math.min(d.tempo, (isOpening ? 0.97 : 1.01) + (d.isPlayerMove && isMarked(d.mark) ? MARKED_TEMPO : 0));
        const isMateMove = d.orderedMate >= 0 && d.move[d.orderedMate] === MOVE_ATTACK;
        const isLetGo =
          d.playerInMove
            ? clearM > PLAYER_MOVE_CLEAR_M && ageSec > PLAYER_MOVE_SEC
            : isMateMove && clearM > CLEAR_M && ageSec > 26;
        if (isLetGo && toGoM > NO_ATTACKS_M + 300) establishBreak(d, riders, nowSec, pelotonDistM, progress);
        else if (d.isPlayerMove ? playerAheadM < 6 || nowSec > d.moveEndSec || toGoM < NO_ATTACKS_M : nowSec > d.moveEndSec || (ageSec > 20 && clearM < CAUGHT_M) || toGoM < NO_ATTACKS_M) {
          endMove(d);
          const pause = (isOpening ? (8 + d.rng() * 14) * d.opening.pause : 20 + d.rng() * 40) * d.plot.pause;
          // The moment it comes back together is when the next one goes
          d.nextAttackSec = nowSec + (d.rng() < 0.45 ? 1.5 : pause);
        }
      }
    } else if (nowSec >= d.nextAttackSec && toGoM > NO_ATTACKS_M + 300 && (isOpening || progress < 0.9)) {
      const isCounter = d.attackCount > 0 && nowSec - d.moveEndSec < 6;
      if (stickTime) {
        const { breakMin, breakMax } = d.plot;
        const size = breakMin + Math.round(((d.rng() + d.rng()) / 2) * (breakMax - breakMin));
        launchMove(d, riders, nowSec, pelotonDistM, order, size, true, isCounter, d.plot.isMarked && d.day.markedMan < 0 ? 1 : 0);
      } else {
        const x = d.rng();
        const size = isOpening && d.attackCount === 0 && d.opening.firstSize > 0 ? d.opening.firstSize : x < 0.5 ? 1 : x < 0.8 ? 2 : 3;
        launchMove(d, riders, nowSec, pelotonDistM, order, size, false, isCounter);
      }
    } else if (isOpening) {
      d.tempo = 0.94;
    }
  }

  if (workTeam < 0) {
    d.pullerA = d.pullerB = -1;
    d.chasingTeamCode = undefined;
  } else {
    if (d.isChasing) {
      d.teamWorkSec[d.workTeamIdx >= 0 ? d.workTeamIdx : workTeam] += dtSec;
      d.hardChaseSec += dtSec;
    }
    if (nowSec >= d.pullTurnEndSec) {
      // A hard chase is too much for one team, whoever has the best legs comes to help
      if (d.isChasing && (d.playerInBreak || (d.isFlat && d.phase === 'settled' && isTiring(d, riders, workTeam)))) workTeam = freshestTeam(d, riders, workTeam, pelotonDistM);
      d.workTeamIdx = workTeam;
      pickPullers(d, riders, workTeam, pelotonDistM);
      d.pullTurnEndSec = nowSec + PULL_TURN_SEC;
    }
    d.chasingTeamCode = d.pullerA >= 0 ? d.teamCodes[d.workTeamIdx] : undefined;
    // Spent workers cannot hold the pace they want to set
    if (d.tempo !== null && d.tempo > 0.93) {
      const own = d.pullerA >= 0 ? Math.min(1, riderEnergyPct(riders[d.pullerA]) / 60) : 0;
      const legs = d.playerInBreak ? Math.max(HUNT_MIN_LEGS, own) : own;
      d.tempo = 0.93 + (d.tempo - 0.93) * legs;
    }
  }
  tellBreakNews(d, riders, nowSec, pelotonDistM, bunchFront, playerAheadM > 22 && strays <= 2, toGoM);
}
