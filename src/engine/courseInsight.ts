import { AbilityKey, CareerState, CoachObjective, EquippedLoadout, StageDefinition, SurfaceType } from '../types/game';
import { getDistanceScaleFactor, getStageHazards, STAGES } from '../data/stages';
import { CourseSpline } from './CourseSpline';
import { airDensityAtAltitude, DRIVETRAIN_EFFICIENCY, GRAVITY } from './physics';
import { abilitySteps, AbilityMultipliers, applyEffectivePower, computeAbilityMultipliers, computeEquipmentStats } from './physiology';
import { Climb, findClimbs, PaceTarget, planClimb, planTimeTrial } from './pacing';
import { isBunchSprintStage } from './sprintCoach';

export interface CoursePoint {
  distM: number;
  elevM: number;
  gradePct: number;
  surface: SurfaceType;
}

export interface Course {
  points: CoursePoint[];
  totalM: number;
  finalKmGradePct: number;
  /** Rise over the whole course, for pacing a time trial. */
  avgGradePct: number;
  climbs: Climb[];
  cobbles: CourseStretch[];
  /** Exposed sectors where the side wind splits the bunch. The race uses the same ones. */
  crosswind: CourseStretch[];
}

export interface CourseStretch {
  startM: number;
  endM: number;
}

const POINTS = 120;
const STRETCH_STEP_M = 25;
/** Sheltered or smooth gaps shorter than this do not end a stretch. */
const STRETCH_BRIDGE_M = 60;

function findStretches(totalM: number, isIn: (distM: number) => boolean): CourseStretch[] {
  const out: CourseStretch[] = [];
  for (let d = 0; d <= totalM; d += STRETCH_STEP_M) {
    if (!isIn(d)) continue;
    const last = out[out.length - 1];
    if (last && d - last.endM <= STRETCH_BRIDGE_M) last.endM = Math.min(totalM, d + STRETCH_STEP_M);
    else out.push({ startM: d, endM: Math.min(totalM, d + STRETCH_STEP_M) });
  }
  return out;
}

export function getCourse(stage: StageDefinition, scaleFactor: number): Course {
  const spline = new CourseSpline(stage, scaleFactor);
  const totalM = spline.totalLengthM;
  const runInM = Math.min(1000, totalM);
  const rise = spline.sampleAtDistance(totalM).position.y - spline.sampleAtDistance(totalM - runInM).position.y;
  const kmToM = totalM / stage.baseDistanceKm;
  const overall = spline.sampleAtDistance(totalM).position.y - spline.sampleAtDistance(0).position.y;
  return {
    points: spline.sampleElevationProfile(POINTS),
    totalM,
    finalKmGradePct: (rise / runInM) * 100,
    avgGradePct: (overall / totalM) * 100,
    climbs: findClimbs(spline),
    cobbles: findStretches(totalM, (d) => spline.sampleAtDistance(d).surface === 'cobbles'),
    crosswind: getStageHazards(stage).crosswind.map((c) => ({ startM: c.fromKm * kmToM, endM: Math.min(totalM, c.toKm * kmToM) })),
  };
}

export type RaceKind = 'tt' | 'bunch_sprint' | 'summit' | 'hills' | 'crosswind' | 'pave' | 'white_road' | 'rolling' | 'late_climb' | 'flat';

/** One or two sectors are a feature of a race, this many are what it is about. */
const PAVE_SECTORS = 3;

export function getRaceKind(stage: StageDefinition, course: Pick<Course, 'totalM' | 'finalKmGradePct' | 'cobbles' | 'crosswind'>): RaceKind {
  if (stage.format === 'tt') return 'tt';
  if (stage.biome === 'alpine') return 'summit';
  if (course.crosswind.length > 0) return 'crosswind';
  if (course.cobbles.length >= PAVE_SECTORS) return stage.roughWord ? 'white_road' : 'pave';
  if (stage.profile) return stage.profile;
  if (stage.biome === 'hills') return 'hills';
  return isBunchSprintStage(stage, course.finalKmGradePct) ? 'bunch_sprint' : 'flat';
}

export const RACE_KIND_TEXT: Record<RaceKind, { label: string; summary: string }> = {
  tt: { label: 'Time trial', summary: 'Alone against the clock. No draft, so steady power wins.' },
  bunch_sprint: { label: 'Bunch sprint', summary: 'Most of the field arrives together. Save energy, then sprint.' },
  summit: { label: 'Summit finish', summary: 'The last climb decides it. Ride your own pace, not the leader’s.' },
  hills: { label: 'Hilly race', summary: 'Short steep climbs thin out the field, and the finish is uphill.' },
  crosswind: { label: 'Crosswind race', summary: 'Wind from the side splits the field. Only the first group finds shelter, so ride near the front.' },
  pave: { label: 'Cobbled race', summary: 'Rough sectors stretch the field until it breaks. Be near the front before each one.' },
  white_road: { label: 'White road race', summary: 'Loose white sectors stretch the field until it breaks. Be near the front before each one.' },
  rolling: { label: 'Breakaway day', summary: 'Up and down all day. The bunch finds no rhythm, so the right break can stay away.' },
  late_climb: { label: 'Late climb, flat finish', summary: 'The last climb splits the field well before the line. Those who hang on sprint for it.' },
  flat: { label: 'Flat race', summary: 'Fast and open. The draft is worth more than extra watts.' },
};

export type MainJob = Pick<CoachObjective, 'type' | 'targetValue'>;

/** Jobs that put the rider in front of the bunch, where advice about saving energy in it makes no sense. */
const isUpTheRoad = (job?: MainJob) => job?.type === 'breakaway_time' || job?.type === 'join_attack';

/** From this share of the course on, a climb still weighs on the legs in the sprint. */
const LATE_CLIMB_FROM = 0.7;

/** The climb that thins out a sprinters' race shortly before the finish, if the course has one. */
export function lateClimbOf(kind: RaceKind, course: Pick<Course, 'climbs' | 'totalM'>): Climb | null {
  const last = course.climbs[course.climbs.length - 1];
  return kind === 'bunch_sprint' && last && !last.isToFinish && last.endM > course.totalM * LATE_CLIMB_FROM ? last : null;
}

/** What kind of day it is, and never the opposite of what the coach asks for. */
export function raceSummary(kind: RaceKind, job?: MainJob, course?: Pick<Course, 'climbs' | 'totalM'>): string {
  if ((kind === 'bunch_sprint' || kind === 'flat') && isUpTheRoad(job)) return 'The sprinters want it together at the finish. Your job is to be up the road before that.';
  if (course && lateClimbOf(kind, course)) return 'A climb close to the end tires the sprinters. Those who get over it in front sprint for the win.';
  return RACE_KIND_TEXT[kind].summary;
}

interface SpeedInput {
  watts: number;
  gradePct: number;
  massKg: number;
  cda: number;
  crr: number;
  altitudeM?: number;
  cobbles?: boolean;
}

/** Speed at which the road eats exactly these watts. Same forces as the race, without wind and corners. */
export function steadySpeedMs(input: SpeedInput): number {
  const rho = airDensityAtAltitude(input.altitudeM ?? 0);
  const angle = Math.atan(input.gradePct / 100);
  const crr = input.crr + (input.cobbles ? 0.0042 : 0);
  const road = input.massKg * GRAVITY * (Math.sin(angle) + Math.cos(angle) * crr);
  const need = (v: number) => (road + 0.5 * rho * input.cda * v * v) * v;
  const have = Math.max(0, input.watts) * DRIVETRAIN_EFFICIENCY;
  let lo = 1.4;
  let hi = 22; // riders ease off on fast descents
  if (need(hi) <= have) return hi;
  if (need(lo) >= have) return lo;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (need(mid) > have) hi = mid;
    else lo = mid;
  }
  return lo;
}

interface RideSetup {
  weightKg: number;
  equipped: EquippedLoadout;
  mults: AbilityMultipliers;
}

function cdaOf(setup: RideSetup, tt: boolean): { cda: number; crr: number; massKg: number } {
  const eq = computeEquipmentStats(setup.equipped);
  return {
    cda: Math.max(0.18, ((tt ? 0.245 : 0.295) + eq.totalCdaDelta) * setup.mults.cdaMult),
    crr: eq.crr,
    massKg: setup.weightKg + eq.bikeWeightKg,
  };
}

/** Seconds over the whole course. `draft` is how much of the wind the bunch takes on flat road. */
export function rideCourseSec(
  course: Course,
  setup: RideSetup,
  ride: { flatWatts: number; climbWatts: number; draft: number; tt: boolean; ftp: number; fitness: number }
): number {
  const { cda, crr, massKg } = cdaOf(setup, ride.tt);
  let sec = 0;
  for (let i = 1; i < course.points.length; i++) {
    const a = course.points[i - 1];
    const b = course.points[i];
    const len = b.distM - a.distM;
    const gradePct = ((b.elevM - a.elevM) / Math.max(1, len)) * 100;
    const climbing = gradePct >= 3;
    const raw = climbing ? ride.climbWatts : gradePct < -2 ? ride.flatWatts * 0.7 : ride.flatWatts;
    const watts = applyEffectivePower(raw, ride.ftp, gradePct, setup.mults, ride.fitness);
    const v = steadySpeedMs({
      watts,
      gradePct,
      massKg,
      cda: cda * (1 - (climbing ? ride.draft * 0.3 : ride.draft)),
      crr,
      altitudeM: a.elevM,
      cobbles: a.surface === 'cobbles',
    });
    sec += len / v;
  }
  return sec;
}

type RiderState = Pick<CareerState, 'calibration' | 'abilities' | 'fitness'>;

/** Range of minutes to expect: the quick end with the front of the race, the slow end on a hard day. */
export function estimateMinutes(
  stage: StageDefinition,
  scale: CareerState['distanceScale'],
  career: RiderState & Pick<CareerState, 'equipped'>
): { low: number; high: number } {
  const course = getCourse(stage, getDistanceScaleFactor(scale));
  const { ftp, weightKg } = career.calibration;
  const tt = stage.format === 'tt';
  const sec = rideCourseSec(
    course,
    { weightKg, equipped: career.equipped, mults: computeAbilityMultipliers(career.abilities) },
    {
      flatWatts: ftp * (tt ? 1 : 0.82),
      climbWatts: ftp * (tt ? 1.02 : 1),
      draft: tt ? 0 : 0.3,
      tt,
      ftp,
      fitness: career.fitness,
    }
  );
  return { low: Math.max(1, Math.round((sec * 0.93) / 60)), high: Math.ceil((sec * 1.1) / 60) };
}

/** What a race length means in minutes for this rider: ordinary road races, and the longest mountain day apart from them. */
export function raceLengthText(scale: CareerState['distanceScale'], career: RiderState & Pick<CareerState, 'equipped'>): string {
  let low = Infinity;
  let high = 0;
  let mountain = 0;
  for (const stage of STAGES) {
    if (stage.format === 'tt') continue;
    const est = estimateMinutes(stage, scale, career);
    if (stage.biome === 'alpine') mountain = Math.max(mountain, est.high);
    else {
      low = Math.min(low, est.low);
      high = Math.max(high, est.high);
    }
  }
  return `${low}–${high} min, mountains up to ${mountain}`;
}

/** Which saved setup is faster over this course at the same effort, and by how much. */
export function compareSetups(
  stage: StageDefinition,
  scaleFactor: number,
  career: RiderState & Pick<CareerState, 'aeroPreset' | 'climbingPreset'>
): { faster: 'aero' | 'climbing' | 'same'; seconds: number } {
  const course = getCourse(stage, scaleFactor);
  const { ftp, weightKg } = career.calibration;
  const tt = stage.format === 'tt';
  const mults = computeAbilityMultipliers(career.abilities);
  const time = (equipped: EquippedLoadout) =>
    rideCourseSec(course, { weightKg, equipped, mults }, {
      flatWatts: ftp * (tt ? 1 : 0.82),
      climbWatts: ftp,
      draft: tt ? 0 : 0.3,
      tt,
      ftp,
      fitness: career.fitness,
    });
  const diff = time(career.climbingPreset) - time(career.aeroPreset);
  if (Math.abs(diff) < 0.5) return { faster: 'same', seconds: 0 };
  return { faster: diff > 0 ? 'aero' : 'climbing', seconds: Math.round(Math.abs(diff)) };
}

export interface ReferenceTimes {
  flatSec: number;  // 10 km flat, alone at FTP
  climbSec: number; // 5 km at 8%, alone at FTP
}

export const REFERENCE_TEXT = 'Riding alone at your FTP. In the bunch, aero gains are smaller.';

/** Two fixed rides that turn kilos and drag into seconds. */
export function referenceTimes(
  calibration: CareerState['calibration'],
  equipped: EquippedLoadout,
  abilities: CareerState['abilities']
): ReferenceTimes {
  const mults = computeAbilityMultipliers(abilities);
  const { cda, crr, massKg } = cdaOf({ weightKg: calibration.weightKg, equipped, mults }, false);
  const watts = (gradePct: number) => applyEffectivePower(calibration.ftp, calibration.ftp, gradePct, mults);
  return {
    flatSec: 10000 / steadySpeedMs({ watts: watts(0), gradePct: 0, massKg, cda, crr }),
    climbSec: 5000 / steadySpeedMs({ watts: watts(8), gradePct: 8, massKg, cda, crr }),
  };
}

/** What a skill level does for this rider, in watts they will recognise. */
export function skillEffectText(key: AbilityKey, level: number, ftp: number): string {
  const steps = abilitySteps(level);
  const pct = (perLevel: number) => `${(Math.round(steps * perLevel * 10) / 10).toFixed(1).replace('.0', '')}%`;
  switch (key) {
    case 'sprintExplosiveness':
      return steps === 0 ? 'No bonus yet' : `Above ${Math.round(ftp * 1.35)} W, your power counts ${pct(3.5)} more`;
    case 'enduranceTank':
      return steps === 0
        ? 'No bonus yet'
        : `From ${Math.round(ftp * 0.85)} to ${Math.round(ftp * 1.18)} W, your power counts ${pct(1.8)} more, and your reserve is ${pct(8)} bigger`;
    case 'climbingEfficiency':
      return steps === 0 ? 'No bonus yet' : `On climbs of 4% or steeper, your power counts ${pct(2.5)} more`;
    case 'pelotonDrafting':
      return steps === 0 ? 'No bonus yet' : `Close behind a wheel, you are spared up to ${pct(3.5)} more of the wind`;
    case 'aeroDescending':
      return steps === 0 ? 'No bonus yet' : `Your body meets ${pct(2.2)} less air resistance`;
  }
}

export interface PlanStep {
  when: string;
  what: string;
}

/** The rider's numbers the pacing plan is made from, bike included. */
export interface PlanRider {
  ftp: number;
  weightKg: number;
  bikeKg: number;
}

export function planRider(career: Pick<CareerState, 'calibration' | 'equipped'>): PlanRider {
  const { ftp, weightKg } = career.calibration;
  return { ftp, weightKg, bikeKg: computeEquipmentStats(career.equipped).bikeWeightKg };
}

const watts = (t: PaceTarget) => `${t.lowW} to ${t.highW} W`;

/** Name of the mountain line that belongs to a climb. */
function climbName(stage: StageDefinition, climb: Climb, scale: number): string | null {
  const line = stage.lines.find((l) => {
    const m = l.distKm * scale * 1000;
    return l.type === 'kom' && m > climb.startM && m <= climb.endM + 150;
  });
  return line?.label ?? null;
}

/**
 * Three or four things to remember on the bike. Every power target comes from the same pacing plan the race display
 * follows. `sprintGoM` is where the sprint coach will call the sprint.
 */
export function racePlan(stage: StageDefinition, course: Course, rider: PlanRider, sprintGoM: number | null, job?: MainJob): PlanStep[] {
  if (isUpTheRoad(job)) return awayPlan(stage, course, rider, job!);
  const plan = coursePlan(stage, course, rider, sprintGoM);
  if (job?.type !== 'pull_front') return plan;
  const turn: PlanStep = { when: 'Your turn on the front', what: `Do your ${job.targetValue} s at the head of the bunch early, while the road is easy. Then go back into the shelter.` };
  return [turn, ...plan.slice(plan.length > 3 ? 1 : 0)];
}

/** The plan for a day in front: when to go, how to stay there, and what to do once it is over. */
function awayPlan(stage: StageDefinition, course: Course, rider: PlanRider, job: MainJob): PlanStep[] {
  const last = [...course.climbs].sort((a, b) => b.endM - b.startM - (a.endM - a.startM))[0];
  const t = last && getRaceKind(stage, course) === 'summit' ? planClimb(last, rider.ftp, rider.weightKg, rider.bikeKg) : null;
  return [
    { when: 'From the start', what: 'Stay in the first 10 riders and be ready to go with a move.' },
    { when: 'When someone attacks', what: 'Follow at once, or go yourself. Three or four riders together have the best chance. You can also send a teammate with Attack (R) and go with them.' },
    {
      when: 'In front',
      what: job.type === 'breakaway_time' ? `Take short turns and keep the gap. The job is done after ${job.targetValue} s in front, and it does not have to be in one go.` : 'Take short turns. The job is done as soon as you are clear of the bunch.',
    },
    { when: 'After that', what: t ? `Go back to the shelter. On the last climb, ride ${watts(t)}.` : 'If they catch you, go back to the shelter and save your legs for the finish.' },
  ];
}

function coursePlan(stage: StageDefinition, course: Course, rider: PlanRider, sprintGoM: number | null): PlanStep[] {
  const km = (m: number) => `km ${(m / 1000).toFixed(1)}`;
  const scale = course.totalM / 1000 / stage.baseDistanceKm;
  const target = (c: Climb) => planClimb(c, rider.ftp, rider.weightKg, rider.bikeKg);
  const sprint: PlanStep = {
    when: sprintGoM ? `About ${sprintGoM} m to go` : 'Final metres',
    what: 'Sprint, and keep pushing to the line.',
  };
  switch (getRaceKind(stage, course)) {
    case 'tt': {
      const t = planTimeTrial(course.totalM, course.avgGradePct, rider.ftp, rider.weightKg, rider.bikeKg);
      return [
        { when: 'The start', what: `Hold back. Go no higher than ${t.highW} W while everyone feels strong.` },
        { when: 'Main part', what: `Settle at ${watts(t)} on the flat. A little more uphill, a little less downhill.` },
        { when: 'Last 400 metres', what: 'Give everything that is left.' },
      ];
    }
    case 'summit': {
      const climb = [...course.climbs].sort((a, b) => b.endM - b.startM - (a.endM - a.startM))[0];
      if (!climb) break;
      return [
        course.climbs.length > 1
          ? { when: `Before ${km(climb.startM)}`, what: `Get over the first pass in a group, at ${watts(target(course.climbs[0]))}. Then eat and rest in the valley.` }
          : { when: `Start to ${km(climb.startM)}`, what: 'Sit in the bunch and drink. Nothing is won here.' },
        { when: `${course.climbs.length > 1 ? 'The last climb' : 'The climb'}, from ${km(climb.startM)}`, what: `Ride your own pace, ${watts(target(climb))}. Let faster riders go.` },
        { when: 'Last kilometre', what: 'It flattens a little. Pass anyone who went too hard.' },
      ];
    }
    case 'hills': {
      const { climbs } = course;
      if (climbs.length < 2) break;
      const [first] = climbs;
      const last = climbs[climbs.length - 1];
      const middle = climbs.slice(0, -1).map(target);
      const name = climbName(stage, first, scale);
      return [
        { when: name ? `Before ${name}` : 'Before the first climb', what: `Move into the first 10 riders by ${km(first.startM)}. Gaps open behind.` },
        {
          when: middle.length === 1 ? 'On the first climb' : 'On the climbs',
          what: `Ride ${
            middle.length === 2 && watts(middle[0]) !== watts(middle[1])
              ? `${watts(middle[0])} on the first, ${watts(middle[1])} on the second`
              : `${Math.min(...middle.map((t) => t.lowW))} to ${Math.max(...middle.map((t) => t.highW))} W`
          }. Recover on the way down.`,
        },
        {
          when: `Final climb, from ${km(last.startM)}`,
          what: last.isToFinish ? `It goes to the line. Hold ${watts(target(last))}, then sprint.` : `Hold ${watts(target(last))}.`,
        },
      ];
    }
    case 'rolling':
      return [
        { when: 'First third', what: 'Attacks go one after the other. Follow one with three or four riders in it, or send a teammate with Attack (R).' },
        { when: 'In the break', what: 'Take your turns so the others keep riding. If you only sit on, they will attack you.' },
        { when: 'In the bunch', what: 'If your team has nobody up front, call Chase (W) before the gap grows too big. Then sprint.' },
      ];
    case 'late_climb': {
      const last = course.climbs[course.climbs.length - 1];
      if (!last) break;
      return [
        { when: `Before ${km(last.startM)}`, what: 'Move into the first 10 riders. The last climb starts here.' },
        { when: 'On the climb', what: `Hold ${watts(target(last))}. Reach the top with a group, not alone.` },
        {
          when: `The last ${((course.totalM - last.endM) / 1000).toFixed(1)} km`,
          what: 'Stay in the group and share the work until the final kilometre. Then sprint.',
        },
      ];
    }
    case 'crosswind': {
      const [first] = course.crosswind;
      return [
        {
          when: first.startM < 300 ? 'From the start' : `Before ${km(first.startM)}`,
          what: 'Move into the first 15 riders. Further back there is no shelter from the wind.',
        },
        { when: course.crosswind.length > 1 ? `In the ${course.crosswind.length} crosswind sectors` : 'In the crosswind sector', what: 'Stay tight on a wheel. If a gap opens in front of you, close it at once.' },
        { when: sprint.when, what: 'The riders left in front sprint for it. Go, and keep pushing to the line.' },
      ];
    }
    case 'pave':
    case 'white_road': {
      const { cobbles } = course;
      const last = cobbles[cobbles.length - 1];
      return [
        { when: `Before ${km(cobbles[0].startM)}`, what: `Move into the first 10 riders. The first of ${cobbles.length} ${stage.roughWord ?? 'cobbled'} sectors starts here.` },
        { when: stage.roughWord ? `On the ${stage.roughWord}` : 'On the stones', what: 'The pace goes up and it rolls slower, so push on. Take shelter again after each sector.' },
        { when: `Last sector, ${km(last.startM)} to ${km(last.endM)}`, what: `Be near the front. From there it is ${((course.totalM - last.endM) / 1000).toFixed(1)} km to the line${course.finalKmGradePct > 3 ? ', and the road goes up' : ''}.` },
      ];
    }
  }
  const late = lateClimbOf(getRaceKind(stage, course), course);
  if (late)
    return [
      { when: 'From the start', what: `Stay close behind a wheel and save your legs${course.climbs.length > 1 ? ', also on the first climbs' : ''}.` },
      { when: `Before ${km(late.startM)}`, what: 'Move into the first 10 riders. The last climb starts here.' },
      { when: 'On the climb', what: `Hold ${watts(target(late))}. Then it is ${((course.totalM - late.endM) / 1000).toFixed(1)} km to the line, so stay with a group.` },
      sprint,
    ];
  return [
    { when: 'From the start', what: 'Stay close behind a wheel. It should feel easy.' },
    { when: '1.5 km to go', what: 'Move up into the first 8 riders. Press E (Move up, or Leadout near the finish) for a fast wheel.' },
    { when: 'Last kilometre', what: 'Hold the wheel in front and save your legs.' },
    sprint,
  ];
}
