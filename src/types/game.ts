import type { PunchState } from '../engine/playerPunch';
import type { SeasonRaces } from '../engine/seasonRaces';
import type { RouteBest } from '../engine/routeBest';
import type { RiderLook } from '../data/riderLook';
import type { FanGearId, RiderStyle } from '../data/style';

export type TeamTier = 'continental' | 'proteam' | 'worldtour';

export type RiderRole = 'leader' | 'domestique' | 'sprinter' | 'climber' | 'puncheur' | 'tt_specialist' | 'free_role' | 'breakaway';

export type SurfaceType = 'asphalt' | 'cobbles';

export type StageBiome = 'coastal' | 'hills' | 'boulevard' | 'alpine';

/** How the country round the road looks, where that is not the usual look of its biome. The racing goes by the biome alone. */
export type StageLandscape = 'tuscany' | 'riviera' | 'fjord' | 'sierra' | 'autumn' | 'basque' | 'provence' | 'dolomites' | 'highlands' | 'flanders' | 'pyrenees';
/** Country a stretch of road can be given, whatever the random plan says. */
export type SceneryStretch = 'open' | 'avenue' | 'wood' | 'hedges' | 'village' | 'town' | 'lake';
export type SceneryLandmark =
  | 'chapel' | 'lighthouse' | 'gate' | 'bellTower' | 'waterTower' | 'waterfall' | 'harbour' | 'cross'
  | 'windmill' | 'chateau' | 'ironTower' | 'dome' | 'fort' | 'rocks' | 'pitHead' | 'brewery' | 'stones' | 'abbey' | 'hut' | 'shrine'
  | 'canal' | 'lock' | 'liftBridge' | 'dyke' | 'cableCar' | 'roadNames'
  | 'viaduct' | 'observatory'
  | 'castle' | 'rockGallery'
  | 'flandersChapel' | 'passMonument';

/** What stands at a named place, in kilometres of the full-length course. A landmark stands at `fromKm`. */
export type SceneryPart =
  | { kind: SceneryStretch; fromKm: number; toKm: number; side?: 1 | -1 }
  | { kind: SceneryLandmark; fromKm: number; side?: 1 | -1 };

export type DistanceScale = 'short' | 'long';

export type CameraMode = 'chase' | 'peloton' | 'heli' | 'moto' | 'fpv';

export type TeamOrder = 'sit_in' | 'chase' | 'leadout' | 'attack';

export type ScreenView =
  | 'hub'
  | 'calibration'
  | 'contracts'
  | 'briefing'
  | 'race'
  | 'postrace'
  | 'garage';

export interface RiderCalibration {
  power20m: number; // W
  power6s: number;  // W
  weightKg: number; // kg
  ftp: number;      // Math.round(power20m * 0.95)
  wPrimeMax: number; // J
  maxHr: number;    // bpm
  calibratedAt: string;
  /** The sprint was read off real sprints, so a new FTP leaves it alone. */
  sprintLearned?: boolean;
}

export type AbilityKey =
  | 'sprintExplosiveness'
  | 'enduranceTank'
  | 'climbingEfficiency'
  | 'pelotonDrafting'
  | 'aeroDescending';

export type RiderAbilities = Record<AbilityKey, number>; // 1..8

export type EquipmentSlot = 'frame' | 'wheels' | 'helmet' | 'drivetrain';

export interface EquipmentItem {
  id: string;
  slot: EquipmentSlot;
  name: string;
  brand: string;
  tier: 1 | 2 | 3 | 4 | 5;
  price: number;
  weightKg: number;
  cdaDelta: number; // negative = faster (more aero)
  crr: number;      // only relevant for wheels/drivetrain; otherwise 0
  rimDepthMm?: number; // visual 3D wheels
  colorHex?: string;   // visual 3D frame/helmet finish
  style?: 'allround' | 'aero' | 'climbing' | 'tt';
  description: string;
}

export interface EquippedLoadout {
  frame: string;
  wheels: string;
  helmet: string;
  drivetrain: string;
}

/** How the three colours are laid out on the jersey. */
export type JerseyDesign = 'panel' | 'hoops' | 'sash' | 'fade' | 'sides' | 'chevron' | 'shards' | 'quarters';

export interface TeamKit {
  primary: string;
  secondary: string;
  accent: string;
  shorts: string;
  helmet: string;
  bike: string;
  design: JerseyDesign;
}

export interface Team {
  id: string;
  name: string;
  shortName: string;
  code: string;
  country: string;
  tier: TeamTier;
  bikeBrand: string;
  kit: TeamKit;
  minReputation: number;
  baseSalary: number;
  prestige: number; // 1..100
}

export interface RiderRatings {
  flat: number;     // 50..85
  mountain: number; // 50..85
  hills: number;    // 50..85
  sprint: number;   // 50..85
  accel: number;    // 50..85
  tt: number;       // 50..85
  cobbles: number;  // 50..85
  stamina: number;  // 50..85
  recovery: number; // 50..85
}

export interface ProRider {
  id: string;
  name: string;
  teamId: string;
  nationality: string;
  age: number;
  weightKg: number;
  role: RiderRole;
  ratings: RiderRatings;
  isStar?: boolean;
}

export interface CourseWaypoint {
  distKm: number;
  x: number;
  y: number; // elevation in meters
  z: number;
  surface: SurfaceType;
  landmark?: string;
}

export interface SprintOrKomLine {
  id: string;
  type: 'sprint' | 'kom' | 'split' | 'flamme';
  label: string;
  distKm: number;
  points: number[];
}

/** A stretch of road in kilometres of the full-length course, before the distance setting. */
export interface RoadSector {
  label: string;
  fromKm: number;
  toKm: number;
}

/** Real-world anchor used to project stage coordinates into GPS lat/lng for .FIT / Strava export. */
export interface StageGeoAnchor {
  lat: number;
  lng: number;
  bearingDeg: number; // clockwise from North
}

export interface StageDefinition {
  id: string;
  name: string;
  subtitle: string;
  region: string;
  biome: StageBiome;
  landscape?: StageLandscape;
  scenery?: SceneryPart[]; // the country at named places; the rest of the road is planned at random
  hdri: string;
  tier: TeamTier;
  format: 'road' | 'tt';
  baseDistanceKm: number;
  elevationGainM: number;
  estMinutesStandard: string;
  estMinutesExtended: string;
  windSpeedMs: number;
  windDirectionDeg: number; // relative to start heading
  waypoints: CourseWaypoint[];
  lines: SprintOrKomLine[];
  description: string;
  isTourStage?: boolean;
  tourStageNumber?: number;
  crosswindSectors?: RoadSector[]; // open stretches where the side wind tears the bunch apart
  preBreakaway?: boolean; // forces an opening break on or off; unset leaves it to the race seed
  profile?: 'rolling' | 'late_climb'; // rolling: made for a break; late_climb: the last climb comes well before a flat finish
  roughWord?: string; // what the rough sectors are, where they are not cobbles. They ride the same
  featuredRivals: string[]; // rider IDs
  geo?: StageGeoAnchor;
}

export interface CoachObjective {
  id: string;
  kind: 'primary' | 'bonus';
  type:
    | 'finish_top'
    | 'beat_rival'
    | 'kom_top'
    | 'sprint_top'
    | 'breakaway_time'
    | 'chase_breakaway'
    | 'protect_captain'
    | 'pull_front'
    | 'team_top'
    | 'finish_gap'
    | 'best_teammate'
    | 'join_attack'
    | 'place_at'
    | 'save_legs'
    | 'avg_watt_ratio'
    | 'tt_target';
  title: string;
  description: string;
  targetValue: number;
  /** Seconds of the work the player has to do himself for it to count. */
  workSec?: number;
  /** Judged once, when this share of the race is done. */
  atPct?: number;
  /** It has been judged, for better or worse. */
  isSettled?: boolean;
  rivalId?: string;
  rivalName?: string;
  rewardSp: number;
  rewardCash: number;
  rewardRep: number;
  progress: number; // 0..1
  completed: boolean;
  currentDisplay?: string;
}

export interface CalendarRaceResult {
  eventId: string;
  position: number;
  completedAt: string;
  objectivesCompleted: string[];
  teamBest?: number; // best finishing position of anyone on the player's team, the player included
}

export interface ContractOffer {
  id: string;
  teamId: string;
  role: RiderRole;
  winBonusPct: number;
  salaryPerRace: number;
  racesPerSeason: number;
  minReputation: number;
  summary: string;
  negotiated: boolean;
  negotiatedBonus?: boolean;
  negotiatedRole?: boolean;
  acceptedCounter?: boolean;
  baseSalaryPerRace?: number;
  /** The team has its own captain and only wants a helper, however good the rider is. */
  hasCaptain?: boolean;
  roleFeeMult?: number; // share of the team's normal fee that goes with the role
  bonusRaisePct?: number; // what asking for better pay added to the win bonus
  agreedRoles?: { role: RiderRole; feeMult: number; winBonusPct: number }[]; // roles the team has said yes to
  hasBudgetFee?: boolean; // the fee already holds what a big budget adds
  signedRole?: RiderRole; // the role agreed at signing, to return to if the leader place is lost
  withdrawn?: boolean; // true if the team pulled its offer during aggressive pay negotiation
}

export interface WorkoutInterval {
  id: string;
  label: string;
  durationSec: number;
  targetFtpPct: number; // e.g., 0.55..1.65
  targetFtpPctEnd?: number; // optional ramp target at end of block
  targetCadence: number;
  cue: string;
  mode?: 'erg' | 'free'; // 'free' uses slope resistance for short sprints on smart trainers
  round?: number; // which repeat of the work a block belongs to
}

export interface WorkoutDefinition {
  id: string;
  name: string;
  subtitle: string;
  category: 'sprint' | 'vo2' | 'threshold' | 'tt' | 'recovery';
  targetSkill: AbilityKey;
  skillXp: number;
  estMinutes: number;
  description: string;
  intervals: WorkoutInterval[];
  rehearsalStageId?: string; // a rehearsal is ridden on the road of this race
  freeRide?: boolean; // unlimited between races, does not consume trainingDaysLeft
  freeRideChallenge?: { kind: 'distance_km' | 'elevation_m' | 'steady_min'; target: number; label: string };
  /** A route from the map: ridden on its own course, with skill points for the first finish of a season. */
  route?: { id: string; points: number };
}

export interface RaceResultEntry {
  riderId: string;
  name: string;
  teamId: string;
  teamCode: string;
  nationality: string;
  position: number;
  timeSec: number;
  gapSec: number;
  avgWatts: number;
  sprintPoints: number;
  komPoints: number;
  isPlayer: boolean;
  isTeammate: boolean;
}

export interface TourStandingEntry {
  riderId: string;
  name: string;
  teamId: string;
  teamCode: string;
  isPlayer: boolean;
  gcTimeSec: number;
  sprintPoints: number;
  komPoints: number;
  stagesDone: number;
}

export interface MiniTourState {
  active: boolean;
  name: string;
  stageIds: string[];
  currentStageIdx: number;
  standings: Record<string, TourStandingEntry>;
}

export interface RaceResultRecord {
  id: string;
  date: string;
  stageId: string;
  stageName: string;
  tier: TeamTier;
  distanceScale: DistanceScale;
  position: number;
  totalRiders: number;
  timeSec: number;
  gapSec: number;
  avgWatts: number;
  maxWatts: number;
  earnedSp: number;
  earnedCash: number;
  earnedRep: number;
  objectivesCompleted: string[];
  jerseyEarned?: 'yellow' | 'green' | 'polka';
  objSp?: number;
  objCash?: number;
  objRep?: number;
  trustDelta?: number;
  seasonPointsEarned?: number;
  fitnessDelta?: number;
  promotedToLeader?: boolean;
  isBigRace?: boolean;
  previousBest?: number; // set when this was the best result yet in this race
  frontKm?: number; // ridden clear in front of the bunch
  challengeSteps?: { id: ChallengeId; level: number }[]; // levels reached in this race
  challengeMoves?: { id: ChallengeId; from: number; to: number }[];
  /** Finishes for the bike that this race's trophies gave. */
  newPaints?: string[];
  newTrophies?: { id: TrophyId; grade: TrophyGrade; from?: TrophyGrade }[];
  protege?: { name: string; position: number; isBest: boolean };
  crew?: MateReport[]; // what the taught helpers did
  turningPoint?: { title: string; choice: string; done: boolean; text: string; cash: number; rep: number; sp: number; trust: number };
  leaderOffered?: boolean; // the team asked, the rider decides
  avgSpeedKmh?: number;
  workKj?: number;
  avgDraftPct?: number;
  seasonNumber?: number;
  teamBest?: number;
  best6sW?: number;  // best 6 s average of the ride, when the race measures it
  best20mW?: number; // best 20 min average of the ride, when the race measures it
  newBests?: NewPersonalBest[];
  newAchievements?: string[];
  newRank?: number; // reached in this race, counted from 1
  newLegacy?: string[]; // long goals reached in this race
  winWay?: WinWay;
  rivalMeeting?: RivalMeeting;
  duel?: { isWon: boolean; rep: number; sp: number };
  project?: { title: string; text: string; isDone: boolean; cash: number; sp: number; rep: number }; // it brought the two-season aim further
  defence?: 'race' | 'tour'; // the title the player defended with this result
  seasonLead?: 'taken' | 'kept' | 'lost'; // the leader's jersey, when the player had it or has it now
}

export type PersonalBestKey = 'peakW' | 'best6sW' | 'best20mW' | 'avg5W' | 'avg20W' | 'avg40W';

export interface PersonalBest {
  value: number; // W
  date: string;
  label: string; // where it was set
}

export interface NewPersonalBest {
  key: PersonalBestKey;
  value: number;
  previous: number;
}

export interface RivalMeeting {
  riderId: string;
  name: string;
  stageName: string;
  playerPosition: number;
  rivalPosition: number;
}

export interface RivalState {
  riderId: string;
  name: string;
  teamId: string;
  sinceSeason: number;
  wins: number;   // times the player finished ahead
  losses: number;
  lastMeeting: RivalMeeting | null;
  /** The team he has moved to since the player met him. */
  transfer?: { riderId: string; teamId: string; replacesId: string };
  /** The one race of the season the two of them settle it in. */
  duel?: { seasonNumber: number; eventId: string; isWon?: boolean };
}

/** How a road race was won: up the finishing climb, in a big sprint, or ahead of the bunch. */
export type WinWay = 'climb' | 'bunch' | 'break';

/** Progress on one long goal. `best` never falls, so a goal is not lost when old results leave the list. */
export interface LegacyMark {
  best: number;
  season?: number; // set when it was reached and paid
  steps?: string[]; // the steps done so far, for a goal whose steps can be lost again
}

export type SeasonEventId =
  | 'bigger_team' | 'captain_out' | 'give_lead' | 'sponsor_break' | 'national_camp' | 'pay_swap'
  | 'young_gun' | 'rival_prize' | 'farewell' | 'bike_test' | 'home_town' | 'one_day' | 'early_deal' | 'teammate_job' | 'junior_cup' | 'keep_jersey';

/** The turning point of a season: what was asked, what the rider chose and what came of it. */
export interface SeasonEventState {
  id: SeasonEventId;
  seasonNumber: number;
  title: string;
  choice: 0 | 1 | null; // null when he never answered
  label: string;
  task: string;
  raceId: string | null; // where it is settled
  teamId?: string;
  fee: number;
  rankTarget?: number;
  /** The job he has when he is not lent another one for the race. */
  lentFrom?: RiderRole;
  outcome: { done: boolean; text: string } | null;
}

export type SeasonGoalKind =
  | 'top10s'
  | 'podiums'
  | 'wins'
  | 'season_rank'
  | 'team_podiums'
  | 'coach_orders'
  | 'fitness';

export interface SeasonGoal {
  id: string;
  kind: SeasonGoalKind;
  title: string;
  description: string;
  target: number;
  rewardSp: number;
  rewardCash: number;
  rewardRep: number;
  /** Added during the season. Meeting it pays, missing it is not held against the rider. */
  isExtra?: boolean;
}

export type ProjectId = 'classic' | 'tour_stage' | 'courses' | 'home_roads' | 'rival' | 'young_rider' | 'helper' | 'team_rise';

/** What the player and a manager set out to do in two seasons together. */
export interface Project {
  id: ProjectId;
  teamId: string;
  tier: TeamTier;
  fromSeason: number;
  /** The place that counts, and how often it is needed. For the team it is the place in the team standings. */
  place: number;
  count: number;
  /** The rival or the young rider it is about. */
  who?: { id: string; name: string };
  /** Where the team stood when it began. */
  fromRank?: number;
  /** The rider's own kind of road. */
  isFlat?: boolean;
  /** What has counted so far: races by name, or kinds of course. */
  hits: string[];
  state: 'open' | 'done' | 'missed' | 'left';
  endSeason?: number;
}

export interface SeasonHistoryEntry {
  seasonNumber: number;
  year: number;
  tier: TeamTier;
  teamId: string;
  role: RiderRole;
  rank: number | null; // null when no season points were scored
  points: number;
  races: number;
  wins: number;
  podiums: number;
  top10s: number;
  goalsMet: number;
  goalsTotal: number;
  reputation: number;
  reputationGained: number;
}

export type NewsKind = 'race' | 'team' | 'rival' | 'transfer' | 'milestone' | 'preview';

export interface NewsItem {
  id: string;
  seasonNumber: number;
  day: number;
  kind: NewsKind;
  headline: string;
  body?: string;
  tpl?: string; // which text it is
}

/** Counters over the whole career. `history` and `workoutLogs` are capped, these are not. */
export type ChallengeId =
  | 'wins' | 'front' | 'podiums' | 'top10s' | 'jobs' | 'sprint' | 'kom' | 'climb' | 'distance' | 'rival' | 'workouts';

export interface CareerTotals {
  races: number;
  workouts: number;
  objectives: number;
  workKj: number;
  tours: number;
  terrainTop10s: string[]; // kinds of course with a top 10
  raceKm: number;
  frontKm: number; // ridden clear in front of the bunch
  climbM: number;
  sprintPoints: number;
  komPoints: number;
  rivalWins: number;
}

export interface TeamTableRow {
  teamCode: string;
  points: number;
  own: number; // the part of them that the player scored
}

export interface SeasonStandingEntry {
  riderId: string;
  name: string;
  teamCode: string;
  points: number;
  wins: number;
  isPlayer?: boolean;
}

export interface WorkoutLogRecord {
  id: string;
  date: string;
  workoutId: string;
  workoutName: string;
  targetSkill: AbilityKey;
  avgWatts: number;
  compliancePct: number;
  skillXpGained: number;
  durationSec: number;
  cashEarned?: number;
  distanceKm?: number;
  elevationGainM?: number;
  freeRide?: boolean;
}

/** What the player has done in one race over the years. */
export interface RaceRecord {
  starts: number;
  wins: number;
  best: number;
  bestYear: number; // the latest year with that place
  lastWinner: string | null; // null when it is not known
  lastYear: number;
  /** The last edition in more detail. Missing in records from before it was kept. */
  last?: LastEdition;
  /** Years in which the player won it as defending champion. */
  defended?: number[];
}

export interface LastEdition {
  winnerId: string;
  runnerUp: string | null;
  gapSec: number;
  way?: WinWay;
  place: number; // of the player
}

/** What kind of day a race turns into. */
export type PlotKind = 'classic' | 'early_break' | 'nervous' | 'big_break' | 'controlled' | 'nobody_chases' | 'late_raid' | 'war'
  | 'strong_counter' | 'last_climb_pace' | 'hard_middle' | 'marked_break' | 'late_burst';

/** What to do on a day without riding. */
export type OffDayKind = 'recon' | 'team' | 'sponsor';

/** What kind of rider the player has chosen to be. */
export type RiderTypeId = 'sprinter' | 'climber' | 'puncheur' | 'rouleur';

export interface Specialty {
  type: RiderTypeId;
  signature: number; // 1..3
  changedFor: number | null; // the season before which the type was last changed; one change per winter
}

export type TrophyId = 'cobbles' | 'dyke' | 'fens' | 'wall' | 'tour';
export type TrophyGrade = 'bronze' | 'silver' | 'gold';

/** Finished Tours, by place in the overall standings. */
export interface TourRecord {
  starts: number;
  best: number;
  bestYear: number;
  /** Who won the last one. He starts the next with number 1. */
  champion?: { riderId: string; name: string; year: number };
  defended?: number[];
}

export type CampKind = 'form' | 'skills' | 'team';

/** The one thing the player is saving for. */
export interface SavingTarget {
  kind: 'part' | 'paint' | 'teammate' | 'club' | 'fan';
  id: string;
}

/** What the rider has put his name to. Nothing here has to be paid for twice. */
export interface ClubState {
  youth: {
    stage: number; // 0 is none, 4 is all there is
    lessons: number;
    rider: string | null; // the best of them, by the name the player gave
    graduates: string[]; // those who went on to ride with him, newest last
    results: { seasonNumber: number; place: number }[]; // newest first
  };
  houses: string[];
  bikeHex: string | null; // his own finish; null until bought
  fanDays: number;
  lastFanDay: number | null; // season
}

/** What a teammate can be taught to do for the player. */
export type HelperJob = 'leadout' | 'climbs' | 'flat' | 'captain';

export interface CrewMate {
  riderId: string;
  name: string;
  job: HelperJob;
  level: number; // 1..4
  paid: number; // skill points put into him
  races: number; // ridden together since he has the job
  wins: number; // the player's wins with him in the team
}

/** The teammates the player has taught a job, one man for each. */
export interface CrewState {
  mates: CrewMate[];
  follower: string | null; // came along from another team
  comesAlong: string | null; // picked to come along to the next team
}

/** What a helper did in one race, in one line. */
export interface MateReport {
  riderId: string;
  name: string;
  job: HelperJob;
  hasWorked: boolean;
  text: string;
}

/** A taught helper during a race: what he can do, and what he has done so far. */
export interface MateLive {
  job: HelperJob;
  level: number;
  chaseSec: number;
  paceSec: number;
  broughtBack: number;
  /** The best of the times he moved the player up, as places in the line. */
  upFrom: number;
  upTo: number;
  trainSec: number;
  swungOffAtM: number | null;
}

/** The young teammate the player brings up. */
export interface Protege {
  id: string;
  name?: string; // only for one from his own youth team
  level: number; // 1..5
  races: number; // ridden together
  best: number | null;
}

export interface CareerState {
  version: number;
  riderName: string;
  nationality: string;
  age: number;
  seasonDay: number;
  seasonNumber: number;
  seasonTier: TeamTier;
  calendarIndex: number;
  trainingDaysLeft: number;
  freeRideSpThisBlock?: number;
  freeRideSegmentPrs?: Record<string, number>;
  /** The last season each route on the map was ridden to the end. */
  routesRidden?: Record<string, number>;
  /** The best ride over each route, per length. */
  routeBests?: Record<string, RouteBest>;
  calendarResults: Record<string, CalendarRaceResult>;
  seasonCompleted: boolean;
  calibrated: boolean;
  calibration: RiderCalibration;
  teamId: string | null;
  contract: ContractOffer | null;
  role: RiderRole;
  reputation: number;     // 0..1000+
  skillPoints: number;    // SP currency
  cash: number;           // €
  fitness: number;        // 0..100, shown as Form
  calendarVariant: number; // decides which edition of the calendar this season uses; goes up by one every season
  seasonRaces?: SeasonRaces; // this season's calendar, fixed when the contract is signed
  calendarEditions: number; // how many editions there were when calendarVariant was last read; older saves have none
  raceRecords: Record<string, RaceRecord>; // by race name
  tourRecord: TourRecord | null; // null before the first finished Tour, and never guessed for old saves
  savingFor: SavingTarget | null;
  offerTalks?: Record<string, ContractOffer>; // offers the rider has negotiated on and not signed, by offer id
  protege: Protege | null;
  crew: CrewState;
  titleHolder: { riderId: string; tier: TeamTier; seasonNumber: number } | null; // who won last season, and where
  camp: { seasonNumber: number; kind: CampKind; second?: CampKind } | null; // the last winter camp, and the one after it
  bigRaceId: string | null; // the race picked for an extra day and better pay
  demandLevel: number; // 0..3, how much more than usual the team asks for
  recon: { eventId: string; plot: PlotKind } | null; // the kind of day found by driving the course
  daysOff: { eventId: string; used: OffDayKind[] } | null; // days off the bike before the next race
  managerTrust: number;   // 0..100
  seasonStandings: Record<string, SeasonStandingEntry>;
  seasonPlaces: Record<string, Record<string, number>>; // this season's finishing places, by rider and then by event
  abilities: RiderAbilities;
  specialty: Specialty | null; // null until chosen
  skillXp: Record<AbilityKey, number>; // 0..100 bonus XP towards free level or SP bonus
  ownedEquipment: string[];
  equipped: EquippedLoadout;
  climbingPreset: EquippedLoadout;
  aeroPreset: EquippedLoadout;
  activePreset: 'aero' | 'climbing';
  trainerDifficulty: number; // 0..100%
  distanceScale: DistanceScale;
  miniTour: MiniTourState | null;
  history: RaceResultRecord[];
  workoutLogs: WorkoutLogRecord[];
  wins: number;
  podiums: number;
  top10s: number;
  challenges: Partial<Record<ChallengeId, number>>; // levels reached and paid
  look: RiderLook;
  style: RiderStyle;
  ownedStyle: string[]; // slot:id
  fanGear: FanGearId[];
  framePaint: string | null;
  ownedPaints: string[];
  leaderOffer: 'none' | 'open' | 'declined'; // a leader place offered during the season
  seasonGoals: SeasonGoal[];
  seasonStartReputation: number;
  seasonHistory: SeasonHistoryEntry[]; // newest first
  personalBests: Partial<Record<PersonalBestKey, PersonalBest>>;
  achievements: Record<string, { seasonNumber: number }>;
  totals: CareerTotals;
  rival: RivalState | null;
  project?: Project | null; // the two-season aim with the manager, or the last one until the next is picked
  teamTable?: TeamTableRow[]; // the team standings of last season
  pastEvents?: SeasonEventId[]; // turning points already met, oldest first
  seasonEvent: SeasonEventState | null; // this season's turning point, or last season's until the next one
  news: NewsItem[]; // newest first
  newsUsed?: { seasonNumber: number; ids: string[] }; // texts already read this season
  club: ClubState;
  rankTold: number; // the highest rank he has been told about
  legacy: Record<string, LegacyMark>; // by long goal
  winWays: WinWay[]; // each way of winning once
  title: string | null; // the long goal whose title he wears
  seenTips: string[];
}

/** What happened to the player in a road race or time trial, in numbers. Collected live, told after the race. */
export interface RaceStory {
  /** Best 6 s average, W. */
  peak6sW: number;
  /** Best 20 min average, W; the average of the whole race when it was shorter than that. */
  best20mW: number;
  /** Seconds `best20mW` really covers (1200, or the race time). */
  best20mSec: number;
  /** Where the player opened the final sprint; null if there never was one. */
  sprintOpenedAtM: number | null;
  sprintOpenedFromPlace: number | null;
  /** Place with 1 km to go; null if the race was shorter. */
  placeAt1km: number | null;
  /** Places won (+) or lost (-) from there to the line. */
  placesGainedLastKm: number;
  timeInBreakSec: number;
  /** Full turns the player took on the front of a break. */
  breakTurnsTaken: number;
  /** Moves by others the player went along with, and moves the player started. */
  attacksFollowed: number;
  attacksLaunched: number;
  /** Every order given over the team radio, in the order it was given. */
  teamOrders: Array<{ order: TeamOrder; atKm: number }>;
  /** Where the player last left the main group behind for good, and where contact with it was lost. Metres from the start. */
  soloFromM?: number | null;
  contactLostAtM?: number | null;
  /** Time checks passed, time trials only. */
  timeChecks: Array<{ label: string; place: number; gapSec: number }>;
  // How the race was ridden. Missing in rides from before this was logged.
  /** Seconds in the bunch on roads where shelter counts, and the part of them well sheltered. */
  bunchSec?: number;
  shelteredSec?: number;
  /** The part of them spent far back in the bunch. */
  backSec?: number;
  isFlatFinish?: boolean;
  placeAt300m?: number | null;
  /** Where the GO came for the final sprint, metres to the line; null if it never did. */
  goAtM?: number | null;
  /** Best 6 s average on the run-in to the line, W. */
  sprintPeak6sW?: number;
  hasReachedBreak?: boolean;
  /** Where the player's last attack or bridge happened, metres from the start. */
  lastMoveAtM?: number | null;
  /** Time trial: share of the ride spent on the target power, 0-100. */
  onTargetPct?: number | null;
  sectors?: Array<{ sector: number; place: number; gapSec: number }>;
  moments?: Array<{ atM: number; text: string; weight: number }>;
}

export interface LiveRiderSimState {
  id: string;
  name: string;
  teamId: string;
  teamCode: string;
  isPlayer: boolean;
  isTeammate: boolean;
  isStar: boolean;
  bibNumber: number;
  /** The number on his back, when it is not `bibNumber`: 1 belongs to the defending champion. */
  raceNumber?: number;
  jerseyOverride: 'none' | 'yellow' | 'green' | 'polka' | 'leader';
  role: RiderRole;
  ratings: RiderRatings;
  weightKg: number;
  distanceM: number;
  prevDistanceM: number;
  lateralOffsetM: number; // -3.6..+3.6
  prevLateralOffsetM: number;
  /** Sideways speed of an AI rider, positive to the right. */
  lateralSpeedMs?: number;
  /** Pick-up of speed an AI rider misses because of the wheel in front of him, smoothed. */
  heldBackMs2?: number;
  /** Lane he has picked to get round somebody, and until when he sticks to it. */
  wayRoundM?: number;
  wayRoundUntilSec?: number;
  targetLateralM: number;
  speedMs: number;
  powerW: number;
  cadenceRpm: number;
  hrBpm: number;
  /** Player only: the change of pace he is in the middle of. */
  punch?: PunchState;
  wPrimeJ: number;
  wPrimeMaxJ: number;
  staminaPct: number; // 0..100 aerobic durability reserve
  powerCapped?: boolean; // true when W' is empty and applied watts are capped
  draftFactor: number; // 0..0.54
  draftWattsSaved: number;
  gradePct: number;
  surface: SurfaceType;
  effortState: 'seated' | 'standing' | 'sprint' | 'tuck';
  groupLabel: 'Breakaway' | 'Chase' | 'Peloton' | 'Dropped' | 'Solo';
  finished: boolean;
  finishTimeSec: number;
  sprintPoints: number;
  komPoints: number;
  crankAngleRad: number;
  prevCrankAngleRad: number;
  position: number;
  gapToLeaderSec: number;
  bikeColor: string;
  rimDepthMm: number;
  helmetColor: string;
  aiIntent?: 'cruise' | 'break' | 'chase' | 'leadout' | 'sprint' | 'attack' | 'protect' | 'recover';
  aiScale?: number;
  aiFatigue?: number;
  isBreakawayRider?: boolean;
  staminaCapPct?: number; // most the long reserve can still recover to today
  isSpent?: boolean; // too empty to work for the team until he has recovered a bit
  sprintLaunchSec?: number; // race time when the current sprint was opened
  leadoutPeelSide?: -1 | 1; // set once a lead-out man has done his pull: the road edge he drifts to
  leadoutLegs?: number; // 0..1, how much a lead-out man had left when the final run-in began
  isChasePulling?: boolean; // currently one of the 2 teammates on the front in "2 Chase"
  mate?: MateLive; // set for a teammate who has been taught a job
  isHelpingPlayer?: boolean; // dropped back to pace the player up to the bunch
  breakawayDistM?: number; // player only: metres ridden clear in front of the bunch
  breakawayTimeSec?: number; // player only: time spent clear in front of the bunch
  frontTimeSec?: number; // player only: time spent on the front of the bunch
  splitsSec?: Record<string, number>;
  linePlace?: number; // place in the unbroken line of riders he is in, from 1
  /** Time trial: starts fast (1), evenly (0) or carefully (-1). */
  ttPacing?: -1 | 0 | 1;
  ttPacePct?: number; // share of FTP an AI rider holds all through a time trial
}

export interface BleFrameLog {
  timestamp: string;
  dir: 'RX' | 'TX' | 'SYS';
  service: string;
  hex: string;
  summary: string;
}

