import { StageDefinition, WorkoutDefinition, WorkoutInterval } from '../types/game';
import type { RaceKind } from '../engine/courseInsight';

/** Linearly interpolates a ramped interval's target %FTP (or returns flat targetFtpPct). */
export function getIntervalTargetFtpPct(iv: WorkoutInterval, fracInBlock: number): number {
  const f = Math.max(0, Math.min(1, fracInBlock));
  if (iv.targetFtpPctEnd === undefined) return iv.targetFtpPct;
  return iv.targetFtpPct + (iv.targetFtpPctEnd - iv.targetFtpPct) * f;
}

export const WORKOUT_CATALOG: WorkoutDefinition[] = [
  {
    id: 'sprint-micro-bursts',
    name: 'Sprint Micro-Bursts',
    subtitle: 'Neuromuscular & Leadout Snap',
    category: 'sprint',
    targetSkill: 'sprintExplosiveness',
    skillXp: 42,
    estMinutes: 17,
    description: 'Explosive 15-second free-ride surges stacked inside Z2 float recoveries to sharpen final-kilometer acceleration.',
    intervals: [
      { id: 'w1', label: 'Easy Warmup', durationSec: 180, targetFtpPct: 0.5, targetFtpPctEnd: 0.62, targetCadence: 88, cue: 'Smooth spin, wake up the legs.' },
      { id: 'w2', label: 'Ramp Build', durationSec: 120, targetFtpPct: 0.7, targetFtpPctEnd: 0.85, targetCadence: 94, cue: 'Build rhythm and breathing.' },
      { id: 'b1', label: 'Sprint Burst 1', durationSec: 15, targetFtpPct: 1.65, targetCadence: 112, cue: 'Out of the saddle! Full snap!', mode: 'free' },
      { id: 'r1', label: 'Float Recovery', durationSec: 105, targetFtpPct: 0.58, targetCadence: 86, cue: 'Shake out shoulders and recover.' },
      { id: 'b2', label: 'Sprint Burst 2', durationSec: 15, targetFtpPct: 1.72, targetCadence: 114, cue: 'Accelerate hard on the drops.', mode: 'free' },
      { id: 'r2', label: 'Float Recovery', durationSec: 105, targetFtpPct: 0.58, targetCadence: 86, cue: 'Breathe deep, stay loose.' },
      { id: 'b3', label: 'Sprint Burst 3', durationSec: 15, targetFtpPct: 1.78, targetCadence: 116, cue: 'Drive through the pedals!', mode: 'free' },
      { id: 'r3', label: 'Float Recovery', durationSec: 105, targetFtpPct: 0.58, targetCadence: 86, cue: 'Two more accelerations left.' },
      { id: 'b4', label: 'Sprint Burst 4', durationSec: 15, targetFtpPct: 1.82, targetCadence: 116, cue: 'Hold aero tuck over the peak.', mode: 'free' },
      { id: 'r4', label: 'Float Recovery', durationSec: 105, targetFtpPct: 0.58, targetCadence: 86, cue: 'Prepare for final launch.' },
      { id: 'b5', label: 'Final Launch', durationSec: 20, targetFtpPct: 1.85, targetCadence: 115, cue: 'Empty the tank for the line!', mode: 'free' },
      { id: 'cd', label: 'Cooldown', durationSec: 240, targetFtpPct: 0.56, targetFtpPctEnd: 0.44, targetCadence: 82, cue: 'Easy spin home.' },
    ],
  },
  {
    id: 'vo2max-4x4',
    name: 'VO2max 4×4 Climber',
    subtitle: 'High-Mountain Ceiling Builder',
    category: 'vo2',
    targetSkill: 'climbingEfficiency',
    skillXp: 48,
    estMinutes: 30,
    description: 'Four classic 4-minute climbing intervals stepping from 110% to 116% FTP modeled on steep alpine selections.',
    intervals: [
      { id: 'w1', label: 'Warmup', durationSec: 240, targetFtpPct: 0.52, targetFtpPctEnd: 0.7, targetCadence: 88, cue: 'Ease into climbing cadence.' },
      { id: 'o1', label: 'Climb Effort 1/4', durationSec: 240, targetFtpPct: 1.1, targetCadence: 82, cue: 'Stay seated and steady.' },
      { id: 'r1', label: 'Valley Recovery', durationSec: 150, targetFtpPct: 0.52, targetCadence: 86, cue: 'Deep controlled exhales.' },
      { id: 'o2', label: 'Climb Effort 2/4', durationSec: 240, targetFtpPct: 1.12, targetCadence: 80, cue: 'Match the mountain train tempo.' },
      { id: 'r2', label: 'Valley Recovery', durationSec: 150, targetFtpPct: 0.52, targetCadence: 86, cue: 'Drink and drop your shoulders.' },
      { id: 'o3', label: 'Climb Effort 3/4', durationSec: 240, targetFtpPct: 1.14, targetCadence: 78, cue: 'Stand briefly if gradient bites.' },
      { id: 'r3', label: 'Valley Recovery', durationSec: 150, targetFtpPct: 0.52, targetCadence: 86, cue: 'One big effort remaining.' },
      { id: 'o4', label: 'Summit Push 4/4', durationSec: 240, targetFtpPct: 1.16, targetCadence: 82, cue: 'Follow the yellow jersey wheel!' },
      { id: 'cd', label: 'Descent Cooldown', durationSec: 180, targetFtpPct: 0.55, targetFtpPctEnd: 0.42, targetCadence: 84, cue: 'Flush the legs.' },
    ],
  },
  {
    id: 'over-unders-3x6',
    name: 'Over-Unders 3×6',
    subtitle: 'Lactate Clearance & Attacks',
    category: 'vo2',
    targetSkill: 'climbingEfficiency',
    skillXp: 47,
    estMinutes: 30,
    description: 'Three 6-minute sets alternating 90 seconds just under FTP with 30-second surges above threshold to simulate surging climbs.',
    intervals: [
      { id: 'w1', label: 'Ramp Warmup', durationSec: 240, targetFtpPct: 0.5, targetFtpPctEnd: 0.72, targetCadence: 90, cue: 'Build smoothly into aerobic rhythm.' },
      { id: 'u1a', label: 'Under 1a', durationSec: 90, targetFtpPct: 0.95, targetCadence: 90, cue: 'Hold strong just below threshold.' },
      { id: 'ov1a', label: 'Over 1a', durationSec: 30, targetFtpPct: 1.08, targetCadence: 96, cue: 'Lift the pace over the rise!' },
      { id: 'u1b', label: 'Under 1b', durationSec: 90, targetFtpPct: 0.95, targetCadence: 90, cue: 'Clear the burn without backing off.' },
      { id: 'ov1b', label: 'Over 1b', durationSec: 30, targetFtpPct: 1.08, targetCadence: 96, cue: 'Match the attack!' },
      { id: 'u1c', label: 'Under 1c', durationSec: 90, targetFtpPct: 0.95, targetCadence: 90, cue: 'Final steady hold of set 1.' },
      { id: 'ov1c', label: 'Over 1c', durationSec: 30, targetFtpPct: 1.08, targetCadence: 96, cue: 'Crest it strong!' },
      { id: 'rec1', label: 'Easy Spin', durationSec: 150, targetFtpPct: 0.52, targetCadence: 86, cue: 'Relax shoulders, breathe deep.' },
      { id: 'u2a', label: 'Under 2a', durationSec: 90, targetFtpPct: 0.95, targetCadence: 90, cue: 'Back on the gas.' },
      { id: 'ov2a', label: 'Over 2a', durationSec: 30, targetFtpPct: 1.08, targetCadence: 96, cue: 'Sharp acceleration.' },
      { id: 'u2b', label: 'Under 2b', durationSec: 90, targetFtpPct: 0.95, targetCadence: 90, cue: 'Keep pedaling smoothly.' },
      { id: 'ov2b', label: 'Over 2b', durationSec: 30, targetFtpPct: 1.08, targetCadence: 96, cue: 'Hold the wheel!' },
      { id: 'u2c', label: 'Under 2c', durationSec: 90, targetFtpPct: 0.95, targetCadence: 90, cue: 'Settle in and absorb.' },
      { id: 'ov2c', label: 'Over 2c', durationSec: 30, targetFtpPct: 1.08, targetCadence: 96, cue: 'Top of set 2!' },
      { id: 'rec2', label: 'Easy Spin', durationSec: 150, targetFtpPct: 0.52, targetCadence: 86, cue: 'One more set to go.' },
      { id: 'u3a', label: 'Under 3a', durationSec: 90, targetFtpPct: 0.95, targetCadence: 90, cue: 'Final set — stay composed.' },
      { id: 'ov3a', label: 'Over 3a', durationSec: 30, targetFtpPct: 1.08, targetCadence: 96, cue: 'Respond to the surge!' },
      { id: 'u3b', label: 'Under 3b', durationSec: 90, targetFtpPct: 0.95, targetCadence: 90, cue: 'Control the effort.' },
      { id: 'ov3b', label: 'Over 3b', durationSec: 30, targetFtpPct: 1.08, targetCadence: 96, cue: 'Dig in!' },
      { id: 'u3c', label: 'Under 3c', durationSec: 90, targetFtpPct: 0.95, targetCadence: 90, cue: 'Almost home.' },
      { id: 'ov3c', label: 'Over 3c', durationSec: 30, targetFtpPct: 1.08, targetCadence: 96, cue: 'Finish over the top!' },
      { id: 'cd', label: 'Cooldown', durationSec: 180, targetFtpPct: 0.55, targetFtpPctEnd: 0.42, targetCadence: 84, cue: 'Flush the legs.' },
    ],
  },
  {
    id: 'threshold-2x10',
    name: 'Threshold 2×10 Blocks',
    subtitle: 'Sustained Peloton Engine',
    category: 'threshold',
    targetSkill: 'enduranceTank',
    skillXp: 46,
    estMinutes: 30,
    description: 'Two crisp 10-minute blocks right at FTP to sharpen sustained tempo efficiency and breakaway speed.',
    intervals: [
      { id: 'w1', label: 'Warmup', durationSec: 240, targetFtpPct: 0.52, targetFtpPctEnd: 0.72, targetCadence: 90, cue: 'Find an even pedal stroke.' },
      { id: 't1', label: 'Threshold Block 1', durationSec: 600, targetFtpPct: 0.98, targetCadence: 92, cue: 'Locked in at race pace.' },
      { id: 'r1', label: 'Active Recovery', durationSec: 180, targetFtpPct: 0.55, targetCadence: 86, cue: 'Reset your heart rate.' },
      { id: 't2', label: 'Threshold Block 2', durationSec: 600, targetFtpPct: 1.0, targetCadence: 90, cue: 'Hold strong aero form.' },
      { id: 'cd', label: 'Cooldown', durationSec: 180, targetFtpPct: 0.56, targetFtpPctEnd: 0.44, targetCadence: 82, cue: 'Great engine work.' },
    ],
  },
  {
    id: 'sweet-spot-2x12',
    name: 'Sweet Spot 2×12',
    subtitle: 'Aerobic Power & Base',
    category: 'threshold',
    targetSkill: 'enduranceTank',
    skillXp: 45,
    estMinutes: 34,
    description: 'Two steady 12-minute sweet-spot efforts at 90–92% FTP that build a strong base.',
    intervals: [
      { id: 'w1', label: 'Ramp Warmup', durationSec: 240, targetFtpPct: 0.5, targetFtpPctEnd: 0.68, targetCadence: 90, cue: 'Open the legs gradually.' },
      { id: 's1', label: 'Sweet Spot 1', durationSec: 720, targetFtpPct: 0.9, targetCadence: 92, cue: 'Firm, rhythmic tempo.' },
      { id: 'r1', label: 'Recovery Spin', durationSec: 180, targetFtpPct: 0.54, targetCadence: 86, cue: 'Sip water and loosen up.' },
      { id: 's2', label: 'Sweet Spot 2', durationSec: 720, targetFtpPct: 0.92, targetCadence: 92, cue: 'Hold steady power to the finish.' },
      { id: 'cd', label: 'Cooldown', durationSec: 180, targetFtpPct: 0.55, targetFtpPctEnd: 0.42, targetCadence: 84, cue: 'Easy spin down.' },
    ],
  },
  {
    id: 'aero-tt-tempo',
    name: 'Aero TT Tempo',
    subtitle: 'Time-Trial Discipline & Tuck',
    category: 'tt',
    targetSkill: 'aeroDescending',
    skillXp: 44,
    estMinutes: 25,
    description: 'Alternating sweet-spot and above-threshold aero holds to train a quiet, fast TT position.',
    intervals: [
      { id: 'w1', label: 'Warmup', durationSec: 180, targetFtpPct: 0.52, targetFtpPctEnd: 0.68, targetCadence: 90, cue: 'Settle onto the hoods.' },
      { id: 'a1', label: 'Aero Tempo 1', durationSec: 300, targetFtpPct: 0.88, targetCadence: 94, cue: 'Narrow elbows, eyes up the road.' },
      { id: 'a2', label: 'Race Pace Surge', durationSec: 120, targetFtpPct: 1.04, targetCadence: 95, cue: 'Hold speed through the false flat.' },
      { id: 'r1', label: 'Recovery Spin', durationSec: 120, targetFtpPct: 0.55, targetCadence: 86, cue: 'Relax the neck and hands.' },
      { id: 'a3', label: 'Aero Tempo 2', durationSec: 300, targetFtpPct: 0.9, targetCadence: 94, cue: 'Zero wasted motion.' },
      { id: 'a4', label: 'Final TT Kick', durationSec: 240, targetFtpPct: 1.06, targetCadence: 96, cue: 'Negative split to the line!' },
      { id: 'cd', label: 'Cooldown', durationSec: 240, targetFtpPct: 0.55, targetFtpPctEnd: 0.42, targetCadence: 84, cue: 'Spin easy.' },
    ],
  },
  {
    id: 'z2-recovery-spin',
    name: 'Easy Ride',
    subtitle: 'Easy Spin & Draft Craft',
    category: 'recovery',
    targetSkill: 'pelotonDrafting',
    skillXp: 30,
    estMinutes: 20,
    description: 'An easy coffee ride that sharpens how you sit on a wheel.',
    intervals: [
      { id: 'z1', label: 'Easy Spin', durationSec: 300, targetFtpPct: 0.48, targetFtpPctEnd: 0.56, targetCadence: 90, cue: 'Keep it conversational.' },
      { id: 'z2', label: 'Steady Zone 2', durationSec: 600, targetFtpPct: 0.64, targetCadence: 92, cue: 'Smooth circles, nice and easy.' },
      { id: 'z3', label: 'Taper Home', durationSec: 300, targetFtpPct: 0.54, targetFtpPctEnd: 0.44, targetCadence: 85, cue: 'Legs ready for race day.' },
    ],
  },
];

export function getWorkoutById(id: string): WorkoutDefinition {
  return WORKOUT_CATALOG.find((w) => w.id === id) ?? WORKOUT_CATALOG[0];
}

/** The catalogue workout that trains what the coming course asks for. A rehearsal trains the same skill and pays the same. */
export function workoutForStage(stage: Pick<StageDefinition, 'format' | 'biome'>): WorkoutDefinition {
  if (stage.format === 'tt') return getWorkoutById('aero-tt-tempo');
  if (stage.biome === 'alpine') return getWorkoutById('vo2max-4x4');
  if (stage.biome === 'hills') return getWorkoutById('threshold-2x10');
  return getWorkoutById('sprint-micro-bursts');
}

export const REHEARSAL_MINUTES = [30, 45, 60] as const;
export type RehearsalMinutes = (typeof REHEARSAL_MINUTES)[number];

const ROUND_SEC = 600;
/** Steady minutes after the warm-up, and rounds of work. */
const REHEARSAL_SHAPE: Record<RehearsalMinutes, { steadySec: number; rounds: number }> = {
  30: { steadySec: 0, rounds: 2 },
  45: { steadySec: 300, rounds: 3 },
  60: { steadySec: 600, rounds: 4 },
};

type Block = Pick<WorkoutInterval, 'label' | 'durationSec' | 'targetFtpPct' | 'targetCadence' | 'cue' | 'mode'>;

const repeat = (times: number, blocks: Block[]): Block[] => Array.from({ length: times }, () => blocks).flat();

const CLIMB: { text: string; work: Block[] } = {
  text: 'The long climb: steady, then steeper, then an attack to answer.',
  work: [
    { label: 'Climb', durationSec: 180, targetFtpPct: 0.92, targetCadence: 82, cue: 'Your own pace. Stay seated.' },
    { label: 'Steeper', durationSec: 120, targetFtpPct: 1, targetCadence: 78, cue: 'It gets steeper. Hold on.' },
    { label: 'Attack', durationSec: 30, targetFtpPct: 1.2, targetCadence: 86, cue: 'Somebody attacks. Go with it.' },
    { label: 'Settle', durationSec: 90, targetFtpPct: 0.95, targetCadence: 82, cue: 'Back to your own pace.' },
  ],
};
const HILLS: { text: string; work: Block[] } = {
  text: 'Short climbs in a row: just under your limit, then over it.',
  work: repeat(3, [
    { label: 'Under', durationSec: 90, targetFtpPct: 0.95, targetCadence: 86, cue: 'Hold it just under your limit.' },
    { label: 'Over', durationSec: 30, targetFtpPct: 1.12, targetCadence: 90, cue: 'Over the top of the climb.' },
  ]),
};
const BUNCH: { text: string; work: Block[] } = {
  text: 'The final of a fast race: sit on the wheel, move up, sprint.',
  work: [
    { label: 'On the wheel', durationSec: 180, targetFtpPct: 0.85, targetCadence: 92, cue: 'Stay close to the wheel in front.' },
    { label: 'Move up', durationSec: 60, targetFtpPct: 1.05, targetCadence: 96, cue: 'The pace goes up before the sprint.' },
    { label: 'Sprint', durationSec: 15, targetFtpPct: 1.7, targetCadence: 112, cue: 'Sprint! The trainer lets you go.', mode: 'free' },
  ],
};
const ROUGH: { text: string; work: Block[] } = {
  text: 'Hard for forty seconds, ease a little, and hard again.',
  work: repeat(4, [
    { label: 'Hard', durationSec: 40, targetFtpPct: 1.15, targetCadence: 86, cue: 'Push on. Do not let a gap open.' },
    { label: 'Ease', durationSec: 50, targetFtpPct: 0.75, targetCadence: 88, cue: 'Back on a wheel. Breathe.' },
  ]),
};
const CLOCK: { text: string; work: Block[] } = {
  text: 'Your race pace against the clock, one long effort at a time.',
  work: [{ label: 'Race pace', durationSec: 360, targetFtpPct: 0.98, targetCadence: 92, cue: 'Even power. Hold your position.' }],
};

const REHEARSAL_WORK: Record<RaceKind, { text: string; work: Block[] }> = {
  summit: CLIMB,
  hills: HILLS,
  late_climb: HILLS,
  bunch_sprint: BUNCH,
  flat: BUNCH,
  crosswind: BUNCH,
  pave: ROUGH,
  white_road: ROUGH,
  rolling: ROUGH,
  tt: CLOCK,
};

/** A workout shaped like the coming race. Every length trains the same skill and pays the same. */
export function rehearsal(stage: StageDefinition, kind: RaceKind, minutes: RehearsalMinutes): WorkoutDefinition {
  const base = workoutForStage(stage);
  const { steadySec, rounds } = REHEARSAL_SHAPE[minutes];
  const { text, work } = REHEARSAL_WORK[kind];
  const workSec = work.reduce((sum, b) => sum + b.durationSec, 0);
  const count = new Map<string, number>();
  const intervals: WorkoutInterval[] = [
    { id: 'warm', label: 'Warm-up', durationSec: 360, targetFtpPct: 0.5, targetFtpPctEnd: 0.72, targetCadence: 90, cue: 'Start easy. It builds by itself.' },
  ];
  if (steadySec > 0) intervals.push({ id: 'steady', label: 'Steady', durationSec: steadySec, targetFtpPct: 0.68, targetCadence: 90, cue: 'Easy kilometres before the race starts.' });
  for (let round = 1; round <= rounds; round++) {
    for (const b of work) {
      const n = (count.get(b.label) ?? 0) + 1;
      count.set(b.label, n);
      intervals.push({ ...b, id: `${b.label.toLowerCase().replace(/ /g, '-')}-${n}`, label: `${b.label} ${n}`, round });
    }
    intervals.push({ id: `easy-${round}`, label: 'Easy', durationSec: ROUND_SEC - workSec, targetFtpPct: 0.55, targetCadence: 86, cue: 'Spin easy. Drink.', round });
  }
  intervals.push({ id: 'cool', label: 'Cool-down', durationSec: 240, targetFtpPct: 0.55, targetFtpPctEnd: 0.42, targetCadence: 84, cue: 'Let the legs come down.' });
  return {
    id: `rehearsal-${stage.id}-${minutes}`,
    name: `Rehearsal: ${stage.name}`,
    subtitle: 'The next race, in training',
    category: base.category,
    targetSkill: base.targetSkill,
    skillXp: base.skillXp,
    estMinutes: minutes,
    description: text,
    intervals,
    rehearsalStageId: stage.id,
  };
}

/** The hard blocks: those the coach announces and the result page lists. */
export function isWorkBlock(iv: Pick<WorkoutInterval, 'mode' | 'targetFtpPct' | 'targetFtpPctEnd'>): boolean {
  return iv.mode === 'free' || (iv.targetFtpPct + (iv.targetFtpPctEnd ?? iv.targetFtpPct)) / 2 >= 0.8;
}

/** The block that opens the last round of work, or the last hard block where there are no rounds. -1 without hard blocks. */
export function lastRoundIdx(intervals: WorkoutInterval[]): number {
  const work = intervals.map((iv, i) => ({ iv, i })).filter(({ iv }) => isWorkBlock(iv));
  if (work.length === 0) return -1;
  const lastRound = work[work.length - 1].iv.round;
  return (lastRound === undefined ? work[work.length - 1] : work.find(({ iv }) => iv.round === lastRound)!).i;
}

/** Unlimited low-pressure free rides and mini-challenges between races (never lock ERG or consume a prep day). */
export const FREE_RIDE_CATALOG: WorkoutDefinition[] = [
  {
    id: 'free-ride-open',
    name: 'Open Free Ride',
    subtitle: 'Ride at your own pace',
    category: 'recovery',
    targetSkill: 'enduranceTank',
    skillXp: 25,
    estMinutes: 20,
    description: 'No ERG targets, no pressure. Spin Z1–Z2 or test your legs and earn € per km and metre climbed.',
    freeRide: true,
    intervals: [
      { id: 'fr-open', label: 'Free Ride', durationSec: 1200, targetFtpPct: 0.62, targetCadence: 88, mode: 'free', cue: 'Ride any power you like. Stop whenever you want.' },
    ],
  },
  {
    id: 'free-ride-coffee-10k',
    name: 'Coffee Spin — 10 km',
    subtitle: 'Distance challenge',
    category: 'recovery',
    targetSkill: 'enduranceTank',
    skillXp: 30,
    estMinutes: 18,
    description: 'Easy coastal roll. Cover 10 km at any effort to earn the bonus payout and skill XP.',
    freeRide: true,
    freeRideChallenge: { kind: 'distance_km', target: 10, label: 'Ride 10 km' },
    intervals: [
      { id: 'fr-10k', label: 'Coffee Spin', durationSec: 1080, targetFtpPct: 0.6, targetCadence: 86, mode: 'free', cue: 'Keep it relaxed and roll through 10 km.' },
    ],
  },
  {
    id: 'free-ride-hill-hunter',
    name: 'Hill Hunter — 150 m Climb',
    subtitle: 'Climbing challenge',
    category: 'vo2',
    targetSkill: 'climbingEfficiency',
    skillXp: 35,
    estMinutes: 20,
    description: 'Free-ride the Ardennes hills at your own tempo and bank 150 m of elevation gain.',
    freeRide: true,
    freeRideChallenge: { kind: 'elevation_m', target: 150, label: 'Climb 150 m' },
    intervals: [
      { id: 'fr-climb', label: 'Hill Hunter', durationSec: 1200, targetFtpPct: 0.72, targetCadence: 82, mode: 'free', cue: 'Find your climbing rhythm. Collect 150 m up.' },
    ],
  },
  {
    id: 'free-ride-town-sprints',
    name: 'Town-Sign Sprints',
    subtitle: '12 min spin + 3 sprints',
    category: 'sprint',
    targetSkill: 'sprintExplosiveness',
    skillXp: 32,
    estMinutes: 12,
    description: 'Easy social pace broken up by three fun optional sprints whenever you feel snappy.',
    freeRide: true,
    freeRideChallenge: { kind: 'steady_min', target: 12, label: '12 min spin with 3 free sprints' },
    intervals: [
      { id: 'fr-s0', label: 'Easy Spin', durationSec: 180, targetFtpPct: 0.58, targetCadence: 88, mode: 'free', cue: 'Warm up easy.' },
      { id: 'fr-sp1', label: 'Town Sign 1', durationSec: 20, targetFtpPct: 1.4, targetCadence: 108, mode: 'free', cue: 'Optional sprint for the sign!' },
      { id: 'fr-s1', label: 'Easy Roll', durationSec: 160, targetFtpPct: 0.58, targetCadence: 86, mode: 'free', cue: 'Recover and chat.' },
      { id: 'fr-sp2', label: 'Town Sign 2', durationSec: 20, targetFtpPct: 1.4, targetCadence: 108, mode: 'free', cue: 'Second sign — snap if you like!' },
      { id: 'fr-s2', label: 'Easy Roll', durationSec: 160, targetFtpPct: 0.58, targetCadence: 86, mode: 'free', cue: 'Breathe easy.' },
      { id: 'fr-sp3', label: 'Town Sign 3', durationSec: 20, targetFtpPct: 1.45, targetCadence: 110, mode: 'free', cue: 'Final town sign!' },
      { id: 'fr-s3', label: 'Cool Roll', durationSec: 160, targetFtpPct: 0.52, targetCadence: 84, mode: 'free', cue: 'Spin home easy.' },
    ],
  },
];
