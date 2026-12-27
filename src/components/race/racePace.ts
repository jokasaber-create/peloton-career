import { buildClimbHud, sampleClimbProfile } from '../../engine/climbProfile';
import { CourseSpline } from '../../engine/CourseSpline';
import { PaceState, paceState, PaceTarget, planCoursePacing, terrainShiftPct } from '../../engine/pacing';
import { LiveRiderSimState, StageDefinition } from '../../types/game';
import { PaceHud } from './hudState';

/** Target power and how the legs compare, on climbs and all through a time trial. Without a plan there is never a target. */
export function createPaceReader(
  pacing: ReturnType<typeof planCoursePacing> | null,
  isTT: boolean,
  totalLengthM: number,
  spline?: CourseSpline,
  stage?: Pick<StageDefinition, 'lines'>
) {
  const climbs = pacing?.climbs ?? [];
  const climbProfiles = spline && stage ? climbs.map((c) => sampleClimbProfile(spline, c.climb, stage, 18)) : [];
  const elevScratch = spline ? spline.sampleAtDistance(0) : null;
  let pacedClimb = -1;
  let paceTarget: PaceTarget | null = pacing && isTT ? pacing.key : null;
  let lastPace: PaceState | null = null;

  return (player: LiveRiderSimState, power3sW: number): PaceHud | null => {
    const d = player.distanceM;
    if (!isTT) {
      let idx = -1;
      for (let i = 0; i < climbs.length; i++) if (d >= climbs[i].climb.startM && d < climbs[i].climb.endM) idx = i;
      if (idx !== pacedClimb) {
        pacedClimb = idx;
        lastPace = null;
        paceTarget = idx < 0 ? null : climbs[idx].target;
      }
    }
    // The last metres are a sprint, whatever the plan said
    if (!paceTarget || totalLengthM - d < 400) return null;
    const shift = isTT ? terrainShiftPct(player.gradePct) : 0;
    lastPace = paceState(power3sW, paceTarget, shift, lastPace);
    const lowW = Math.round((paceTarget.lowW * (1 + shift)) / 5) * 5;
    const highW = Math.round((paceTarget.highW * (1 + shift)) / 5) * 5;
    const climb = climbs[pacedClimb]?.climb;
    const climbHud =
      !isTT && pacedClimb >= 0 && spline && elevScratch && climbProfiles[pacedClimb]
        ? buildClimbHud(climbProfiles[pacedClimb], d, spline.sampleAtDistanceInto(d, elevScratch).position.y, player.gradePct)
        : undefined;
    return {
      title: isTT ? 'TARGET' : `CLIMB ${((climb.endM - d) / 1000).toFixed(1)} km · ${climb.avgGradePct.toFixed(1)}%`,
      lowW,
      highW,
      state: lastPace,
      needle: Math.max(0.01, Math.min(0.99, 0.5 + ((power3sW - (lowW + highW) / 2) / Math.max(1, highW - lowW)) * 0.2)),
      climb: climbHud,
    };
  };
}
