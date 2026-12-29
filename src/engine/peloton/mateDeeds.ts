import { LiveRiderSimState, MateReport } from '../../types/game';
import { formatOrdinal, formatSeconds } from '../../utils/format';
import { LEADOUT_TRAIN_REACH_M } from './leadout';
import { Tick } from './tick';
import { JOB_ORDER } from './mateJobs';

/** Behind this much shelter he is not the one who works. */
const IN_THE_WIND_DRAFT = 0.3;
/** Shorter than this is no story. */
const MIN_WORK_SEC = 5;
const PACING_REACH_M = 12;

/** Keeps the books of the taught helpers, so that what is told after the race is what happened. */
export function noteDeeds(t: Tick): void {
  const { riders, playerRef, teamOrder, totalDist, dtSec, pelotonDist } = t;
  if (playerRef === null || t.isTT) return;
  for (let i = 0; i < riders.length; i++) {
    const { mate } = riders[i];
    if (mate === undefined || riders[i].finished) continue;
    const r = riders[i];
    const aheadM = r.distanceM - playerRef.distanceM;
    if (r.isHelpingPlayer) {
      if (aheadM > 0 && aheadM < PACING_REACH_M) mate.paceSec += dtSec;
    } else if (r.isChasePulling && r.aiIntent === 'chase') {
      // On his way to the front he does not pull yet
      if (r.distanceM > pelotonDist) mate.chaseSec += dtSec;
    } else if (teamOrder === 'leadout' && mate.swungOffAtM === null && !playerRef.finished) {
      if (r.leadoutPeelSide !== undefined) {
        if (mate.trainSec > 0) mate.swungOffAtM = Math.round(totalDist - r.distanceM);
      } else if (aheadM > 0 && aheadM < LEADOUT_TRAIN_REACH_M && r.draftFactor < IN_THE_WIND_DRAFT) mate.trainSec += dtSec;
    }
  }
}

export function noteMovedUp(r: LiveRiderSimState, from: number, to: number): void {
  if (r.mate && from - to > r.mate.upFrom - r.mate.upTo) {
    r.mate.upFrom = from;
    r.mate.upTo = to;
  }
}

/** One line on each of them, on the work that took the most out of him. */
export function mateReports(riders: readonly LiveRiderSimState[]): MateReport[] {
  return riders.flatMap((r) => {
    if (!r.mate) return [];
    const m = r.mate;
    const work: [number, string][] = [
      [m.paceSec, `Paced you for ${formatSeconds(Math.round(m.paceSec))}${m.broughtBack > 0 ? ' and got you back to the bunch' : ', but not all the way back to the bunch'}.`],
      [m.chaseSec, `Pulled for ${formatSeconds(Math.round(m.chaseSec))} on the front in your chase.`],
      [m.trainSec, `Rode in the wind for you for ${formatSeconds(Math.round(m.trainSec))} in the lead-out${m.swungOffAtM !== null ? `, and swung off with ${m.swungOffAtM} m to go` : ''}.`],
    ];
    const [sec, text] = work.sort((a, b) => b[0] - a[0])[0];
    const upText = m.upFrom > m.upTo ? `Took you from ${formatOrdinal(m.upFrom)} to ${formatOrdinal(m.upTo)} place in the bunch.` : null;
    const hasWorked = sec >= MIN_WORK_SEC || upText !== null;
    const line = upText && (m.job === 'captain' || sec < MIN_WORK_SEC) ? upText : text;
    return [{ riderId: r.id, name: r.name, job: m.job, hasWorked, text: hasWorked ? line : 'Had no work to do for you today.' }];
  }).sort((a, b) => JOB_ORDER.indexOf(a.job) - JOB_ORDER.indexOf(b.job));
}
