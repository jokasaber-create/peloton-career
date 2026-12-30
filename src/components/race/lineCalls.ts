import { ActivityRecorder } from '../../engine/activityRecorder';
import { RaceStoryRecorder } from '../../engine/raceTracker';
import { AudioEngine } from '../../renderer/AudioEngine';
import { LiveRiderSimState } from '../../types/game';
import { formatOrdinal, formatSurname } from '../../utils/format';
import { RaceRadio } from './raceRadio';
import { RaceSession } from './raceSession';

interface LineCallDeps {
  session: RaceSession;
  radio: Pick<RaceRadio, 'showToast'>;
  audio: Pick<AudioEngine, 'playBeep'>;
  story: Pick<RaceStoryRecorder, 'moment' | 'timeChecks'>;
  activityRecorder: Pick<ActivityRecorder, 'markLap'>;
}

/** The place or the time at each intermediate line, as riders cross it. */
export function createLineCalls({ session, radio, audio, story, activityRecorder }: LineCallDeps) {
  const { showToast } = radio;
  // Time trials: who set the best time at each check, and the one who took it off or behind the player
  const bestAtCheck = new Map<string, { sec: number; name: string }>();
  const ledAtCheck = new Map<string, { sec: number; label: string }>();

  return (id: string, label: string, type: string, rider: LiveRiderSimState, rank: number) => {
    if (type === 'split') {
      const atSec = rider.splitsSec?.[id] ?? session.elapsedSec;
      const name = `${formatSurname(rider.name)} (${rider.teamCode})`;
      const best = bestAtCheck.get(id);
      if (!best) bestAtCheck.set(id, { sec: atSec, name });
      const led = ledAtCheck.get(id);
      if (rider.isPlayer) {
        activityRecorder.markLap(label, session.simWallMs);
        const gapSec = best ? atSec - best.sec : 0;
        story.timeChecks.push({ label, place: rank, gapSec: Math.round(gapSec * 10) / 10 });
        if (best) showToast(`${label}: P${rank} · +${gapSec.toFixed(1)}s to ${best.name}`, 'race', 3);
        else {
          ledAtCheck.set(id, { sec: atSec, label });
          showToast(`${label}: P1 · BEST TIME`, 'good', 3);
        }
        audio.playBeep(700, 0.18, 0.2);
      } else if (led) {
        ledAtCheck.delete(id);
        showToast(`${led.label}: you lead ${name} by ${(atSec - led.sec).toFixed(1)}s`, 'good', 2);
      }
      return;
    }
    if (!rider.isPlayer) return;
    if (type === 'kom') {
      activityRecorder.markLap(`KOM ${label}`, session.simWallMs);
      session.komBestRank = session.komBestRank === null ? rank : Math.min(session.komBestRank, rank);
      showToast(`Top of ${label}: P${rank}`, 'race', 3);
      story.moment(rider.distanceM, `${formatOrdinal(rank)} over ${label}`, rank <= 6 ? 3 : 1);
      audio.playBeep(920, 0.2, 0.22);
    } else if (type === 'sprint') {
      activityRecorder.markLap(`Sprint ${label}`, session.simWallMs);
      session.sprintBestRank = session.sprintBestRank === null ? rank : Math.min(session.sprintBestRank, rank);
      showToast(`SPRINT ${label}: P${rank}`, 'race', 3);
      story.moment(rider.distanceM, `${formatOrdinal(rank)} at ${label}`, rank <= 6 ? 3 : 1);
      audio.playBeep(880, 0.2, 0.22);
    }
  };
}
