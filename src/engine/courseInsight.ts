import { AbilityKey, CareerState, EquippedLoadout, StageDefinition, SurfaceType } from '../types/game';
import { getDistanceScaleFactor } from '../data/stages';
import { CourseSpline } from './CourseSpline';
import { airDensityAtAltitude, DRIVETRAIN_EFFICIENCY, GRAVITY } from './physics';
import { AbilityMultipliers, applyEffectivePower, computeAbilityMultipliers, computeEquipmentStats } from './physiology';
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
}

const POINTS = 120;

export function getCourse(stage: StageDefinition, scaleFactor: number): Course {
  const spline = new CourseSpline(stage, scaleFactor);
  const totalM = spline.totalLengthM;
  const runInM = Math.min(1000, totalM);
  const rise = spline.sampleAtDistance(totalM).position.y - spline.sampleAtDistance(totalM - runInM).position.y;
  return { points: spline.sampleElevationProfile(POINTS), totalM, finalKmGradePct: (rise / runInM) * 100 };
}

export type RaceKind = 'tt' | 'bunch_sprint' | 'summit' | 'hills' | 'flat';

export function getRaceKind(stage: StageDefinition, finalKmGradePct: number): RaceKind {
  if (stage.format === 'tt') return 'tt';
  if (stage.biome === 'alpine') return 'summit';
  if (stage.biome === 'hills') return 'hills';
  return isBunchSprintStage(stage, finalKmGradePct) ? 'bunch_sprint' : 'flat';
}

export const RACE_KIND_TEXT: Record<RaceKind, { label: string; summary: string }> = {
  tt: { label: 'Time trial', summary: 'Alone against the clock. No draft, so steady power wins.' },
  bunch_sprint: { label: 'Bunch sprint', summary: 'Most of the field arrives together. Save energy, then sprint.' },
  summit: { label: 'Summit finish', summary: 'One long climb decides it. Ride your own pace, not the leader’s.' },
  hills: { label: 'Hilly race', summary: 'Short steep climbs thin out the field, and the finish is uphill.' },
  flat: { label: 'Flat race', summary: 'Fast and open. The draft is worth more than extra watts.' },
};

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
  ride: { flatWatts: number; climbWatts: number; draft: number; tt: boolean; ftp: number; freshness: number; fitness: number }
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
    const watts = applyEffectivePower(raw, ride.ftp, gradePct, setup.mults, ride.freshness, ride.fitness);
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

type RiderState = Pick<CareerState, 'calibration' | 'abilities' | 'freshness' | 'fitness'>;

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
      freshness: career.freshness,
      fitness: career.fitness,
    }
  );
  return { low: Math.max(1, Math.round((sec * 0.93) / 60)), high: Math.ceil((sec * 1.1) / 60) };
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
      freshness: career.freshness,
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
  const watts = (gradePct: number) => applyEffectivePower(calibration.ftp, calibration.ftp, gradePct, mults, 80, 80);
  return {
    flatSec: 10000 / steadySpeedMs({ watts: watts(0), gradePct: 0, massKg, cda, crr }),
    climbSec: 5000 / steadySpeedMs({ watts: watts(8), gradePct: 8, massKg, cda, crr }),
  };
}

/** What a skill level does for this rider, in watts they will recognise. */
export function skillEffectText(key: AbilityKey, level: number, ftp: number): string {
  const steps = level - 1;
  const pct = (perLevel: number) => `${(steps * perLevel).toFixed(1).replace('.0', '')}%`;
  switch (key) {
    case 'sprintExplosiveness':
      return steps === 0 ? 'No bonus yet' : `Above ${Math.round(ftp * 1.35)} W, your power counts ${pct(3.5)} more`;
    case 'enduranceTank':
      return steps === 0
        ? 'No bonus yet'
        : `From ${Math.round(ftp * 0.85)} to ${Math.round(ftp * 1.18)} W, your power counts ${pct(1.8)} more`;
    case 'climbingEfficiency':
      return steps === 0 ? 'No bonus yet' : `On climbs of 4% or steeper, your power counts ${pct(2.5)} more`;
    case 'pelotonDrafting':
      return steps === 0 ? 'No bonus yet' : `Close behind a wheel, you are spared ${pct(3.5)} more of the wind`;
    case 'aeroDescending':
      return steps === 0 ? 'No bonus yet' : `Your body meets ${pct(2.2)} less air resistance`;
  }
}

export interface PlanStep {
  when: string;
  what: string;
}

/** Where the long climb of a summit finish begins: from here on it stays steep for at least a kilometre. */
function footOfClimbM(course: Course): number {
  const { points } = course;
  for (let i = 0; i < points.length - 10; i++) {
    const rise = points[i + 10].elevM - points[i].elevM;
    if (rise / (points[i + 10].distM - points[i].distM) >= 0.05) return points[i].distM;
  }
  return course.totalM * 0.3;
}

/** Three things to remember on the bike. `sprintGoM` is where the sprint coach will call the sprint. */
export function racePlan(stage: StageDefinition, course: Course, ftp: number, sprintGoM: number | null): PlanStep[] {
  const km = (m: number) => `km ${(m / 1000).toFixed(1)}`;
  const scale = course.totalM / 1000 / stage.baseDistanceKm;
  switch (getRaceKind(stage, course.finalKmGradePct)) {
    case 'tt':
      return [
        { when: 'First 2 minutes', what: `Hold back. Stay near ${Math.round(ftp * 0.95)} W while everyone feels strong.` },
        { when: 'Main part', what: `Settle at about ${ftp} W. A little more uphill, a little less downhill.` },
        { when: 'Last kilometre', what: 'Give everything that is left.' },
      ];
    case 'summit': {
      const foot = footOfClimbM(course);
      return [
        { when: `Start to ${km(foot)}`, what: 'Sit in the bunch and drink. Nothing is won here.' },
        { when: `The climb, from ${km(foot)}`, what: `Ride your own pace, about ${ftp} W. Let faster riders go.` },
        { when: 'Last kilometre', what: 'It flattens a little. Pass anyone who went too hard.' },
      ];
    }
    case 'hills': {
      const climbs = stage.lines.filter((l) => l.type === 'kom');
      const first = climbs[0];
      return [
        {
          when: first ? `Before ${first.label}` : 'Before the first climb',
          what: `Move into the first 10 riders${first ? ` by ${km(first.distKm * scale * 1000)}` : ''}. Gaps open behind.`,
        },
        { when: 'On the climbs', what: `Up to ${Math.round(ftp * 1.1)} W is fine for a few minutes. Recover on the way down.` },
        { when: 'Final climb', what: 'The finish is uphill. Start your effort late.' },
      ];
    }
    default:
      return [
        { when: '1.5 km to go', what: 'Move up into the first 8 riders. Call Leadout (key 3) for a fast wheel.' },
        { when: 'Last kilometre', what: 'Hold the wheel in front and save your legs.' },
        { when: sprintGoM ? `About ${sprintGoM} m to go` : 'Final metres', what: 'Sprint, and keep pushing to the line.' },
      ];
  }
}
