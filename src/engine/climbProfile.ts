import type { StageDefinition } from '../types/game';
import type { CourseSpline } from './CourseSpline';
import type { Climb } from './pacing';

export interface ClimbProfileBin {
  gradePct: number;
  elevFrac: number;
}

export interface SampledClimbProfile {
  name: string | null;
  startM: number;
  endM: number;
  lengthM: number;
  gainM: number;
  avgGradePct: number;
  maxGradePct: number;
  startElevM: number;
  endElevM: number;
  bins: ClimbProfileBin[];
}

export interface ClimbHud {
  name: string | null;
  distLeftM: number;
  elevLeftM: number;
  progressPct: number;
  currentGradePct: number;
  avgGradePct: number;
  maxGradePct: number;
  bins: ReadonlyArray<ClimbProfileBin>;
}

/** How far from the top of a climb its KOM line may lie: a line halfway up is not the name of the whole mountain. */
const TOP_SLACK_M = 120;
const TOP_SHARE = 0.15;

/** The name of a climb, when a KOM line waits at the top of it. */
export function matchClimbName(
  stage: Pick<StageDefinition, 'lines'>,
  climb: Pick<Climb, 'startM' | 'endM'>,
  scaleFactor: number
): string | null {
  for (let i = 0; i < stage.lines.length; i++) {
    const ln = stage.lines[i];
    if (ln.type !== 'kom') continue;
    const atM = ln.distKm * 1000 * scaleFactor;
    if (atM > climb.startM && Math.abs(atM - climb.endM) <= Math.max(TOP_SLACK_M, (climb.endM - climb.startM) * TOP_SHARE)) {
      return ln.label;
    }
  }
  return null;
}

/** Pre-samples a climb once before the race loop for zero-GC live TV profile rendering. */
export function sampleClimbProfile(
  spline: Pick<CourseSpline, 'scaleFactor' | 'sampleAtDistance' | 'sampleAtDistanceInto'>,
  climb: Climb,
  stage: Pick<StageDefinition, 'lines'>,
  binCount = 18
): SampledClimbProfile {
  const count = Math.max(4, Math.floor(binCount));
  const lengthM = Math.max(1, climb.endM - climb.startM);
  const scratch = spline.sampleAtDistance(climb.startM);
  const startElevM = scratch.position.y;
  const rawElevs: number[] = [];
  const rawGrades: number[] = [];
  let minElev = startElevM;
  let maxElev = startElevM;
  let maxGradePct = -Infinity;

  for (let i = 0; i < count; i++) {
    const d = climb.startM + ((i + 0.5) / count) * lengthM;
    spline.sampleAtDistanceInto(d, scratch);
    const y = scratch.position.y;
    rawElevs.push(y);
    rawGrades.push(scratch.gradePct);
    if (y < minElev) minElev = y;
    if (y > maxElev) maxElev = y;
    if (scratch.gradePct > maxGradePct) maxGradePct = scratch.gradePct;
  }

  spline.sampleAtDistanceInto(climb.endM, scratch);
  const endElevM = scratch.position.y;
  if (endElevM > maxElev) maxElev = endElevM;
  if (endElevM < minElev) minElev = endElevM;
  const spanElev = Math.max(1, maxElev - minElev);

  const bins: ClimbProfileBin[] = rawElevs.map((elev, i) => ({
    gradePct: rawGrades[i],
    elevFrac: Math.max(0.08, Math.min(1, (elev - minElev) / spanElev)),
  }));

  return {
    name: matchClimbName(stage, climb, spline.scaleFactor),
    startM: climb.startM,
    endM: climb.endM,
    lengthM,
    gainM: Math.max(0, Math.round(endElevM - startElevM)),
    avgGradePct: climb.avgGradePct,
    maxGradePct: Number.isFinite(maxGradePct) ? Math.round(maxGradePct * 10) / 10 : climb.avgGradePct,
    startElevM,
    endElevM,
    bins,
  };
}

/** Builds live HUD state for an active climb from a pre-sampled profile. */
export function buildClimbHud(
  profile: SampledClimbProfile,
  playerDistM: number,
  playerElevM: number,
  currentGradePct: number
): ClimbHud {
  const distLeftM = Math.max(0, Math.round(profile.endM - playerDistM));
  const elevLeftM = Math.max(0, Math.round(profile.endElevM - playerElevM));
  const progressPct = Math.max(0, Math.min(100, ((playerDistM - profile.startM) / Math.max(1, profile.lengthM)) * 100));
  return {
    name: profile.name,
    distLeftM,
    elevLeftM,
    progressPct,
    currentGradePct: Math.round(currentGradePct * 10) / 10,
    avgGradePct: profile.avgGradePct,
    maxGradePct: profile.maxGradePct,
    bins: profile.bins,
  };
}

/** Broadcast finish-line margin string for the live finish ticker strip. */
export function formatFinishMargin(position: number, gapSec: number): string {
  const absGap = Math.max(0, gapSec);
  if (position === 1 && absGap < 0.35) return 'PHOTO FINISH!';
  if (position === 1) {
    return `Won by ${absGap < 10 ? absGap.toFixed(1) : Math.round(absGap)}s`;
  }
  if (absGap < 0.35) return 'Same time';
  const whole = Math.round(absGap);
  if (whole >= 60) {
    const mins = Math.floor(whole / 60);
    const secs = whole % 60;
    return `+${mins}:${String(secs).padStart(2, '0')}`;
  }
  return `+${absGap < 10 ? absGap.toFixed(1) : Math.round(absGap)}s`;
}
