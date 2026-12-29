import { LiveRiderSimState } from '../../types/game';
import { MOVE_NONE, RaceDirector, say, surname } from '../raceDirector';
import { energyState, riderEnergyPct } from '../teamEnergy';
import { noteMovedUp } from './mateDeeds';
import { captainExtraReachM, captainExtraSec, firstChoice } from './mateJobs';

/** From here on 3 means the lead-out train. */
export const escortUntilM = (totalDistM: number) => Math.min(3500, totalDistM * 0.35);
const ESCORT_MAX_SEC = 60;
export const ESCORT_PLACE = 6;
export const ESCORT_GAIN_MS = 1.1;
const ESCORT_REACH_M = 60;
export const ESCORT_WHEEL_M = 2.6;
const ESCORT_MIN_RESERVE = 0.35;
/** He gives up with this much of his short reserve left. */
const ESCORT_EMPTY = 0.08;

/** The mate who could bring the player up now, -1 for none: good legs, and near enough to be there soon. */
export function findEscort(d: RaceDirector, riders: LiveRiderSimState[], player: LiveRiderSimState): number {
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (!r.isTeammate || r.isStar || r.finished || r.isBreakawayRider || r.isSpent || r.isHelpingPlayer || r.isChasePulling || d.move[i] !== MOVE_NONE) continue;
    const offM = Math.abs(r.distanceM - player.distanceM);
    if (offM > ESCORT_REACH_M + captainExtraReachM(r) || r.wPrimeJ < r.wPrimeMaxJ * ESCORT_MIN_RESERVE) continue;
    const energy = riderEnergyPct(r);
    if (energyState(energy) === 'TIRED' || energyState(energy) === 'EMPTY') continue;
    const score = energy - offM + firstChoice(r, 'captain') + captainExtraReachM(r);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

/** 3 early in the race. One call is one job: `escortsDone` goes up when it is over, also when nobody could come. */
export function stepEscort(d: RaceDirector, riders: LiveRiderSimState[], player: LiveRiderSimState, isAsked: boolean, isFinale: boolean, nowSec: number) {
  const isNew = isAsked && !d.isEscortAsked;
  d.isEscortAsked = isAsked;
  const isUpThere = (player.linePlace ?? 1) <= ESCORT_PLACE && player.groupLabel !== 'Dropped';
  if (d.escort >= 0) {
    const m = riders[d.escort];
    const isAble = !m.isSpent && !m.finished && !m.isHelpingPlayer && m.wPrimeJ > m.wPrimeMaxJ * ESCORT_EMPTY && d.move[d.escort] === MOVE_NONE;
    if (isAsked && !isUpThere && isAble && nowSec < d.escortUntilSec && player.groupLabel !== 'Dropped') return;
    if (player.groupLabel !== 'Dropped') noteMovedUp(m, d.escortFrom, player.linePlace ?? d.escortFrom);
    d.escort = -1;
    d.escortsDone++;
    const name = surname(m.name);
    if (isAsked) say(d, nowSec, isUpThere ? `You are up there. Good work by ${name}` : `${name} cannot do more for you`, true);
    else if (isFinale) say(d, nowSec, `${name} has done his part. From here 3 is the lead-out`, true);
    return;
  }
  if (!isNew) return;
  const best = isUpThere || player.groupLabel === 'Dropped' ? -1 : findEscort(d, riders, player);
  if (best < 0) {
    d.escortsDone++;
    say(
      d,
      nowSec,
      isUpThere ? 'You are well placed already'
        : player.groupLabel === 'Dropped' ? 'Get back to the bunch first, then a teammate can bring you up'
        : 'Nobody is near enough to bring you up',
      true
    );
    return;
  }
  d.escort = best;
  d.escortUntilSec = nowSec + ESCORT_MAX_SEC + captainExtraSec(riders[best]);
  d.escortFrom = player.linePlace ?? 0;
  d.escortSide = player.lateralOffsetM >= 0 ? 1 : -1;
  say(d, nowSec, `${surname(riders[best].name)}${firstChoice(riders[best], 'captain') > 0 ? ', your road captain,' : ''} brings you up. Take his wheel`, true);
}
