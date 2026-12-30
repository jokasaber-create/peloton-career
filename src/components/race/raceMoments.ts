import { PlayerGroups } from '../../engine/groups';
import { RaceDirector } from '../../engine/raceDirector';
import { RaceStoryRecorder } from '../../engine/raceTracker';
import { LiveRiderSimState } from '../../types/game';
import { RaceSession } from './raceSession';

/** The player's own moves, breaks and time off the back, written down for the report after the race. */
export function createMomentReader(session: RaceSession, director: RaceDirector, story: Pick<RaceStoryRecorder, 'move' | 'moment'>, groups: PlayerGroups) {
  let wasInBreak = false;
  let wasLost = false;
  let contactSec = 0;
  let contactM = 0;
  let movesLaunched = 0;
  let movesFollowed = 0;

  return (player: LiveRiderSimState, isInBreakNow: boolean, isDropped: boolean) => {
    if (director.attacksLaunched > movesLaunched) {
      movesLaunched = director.attacksLaunched;
      story.move(player.distanceM);
      story.moment(player.distanceM, 'You attacked', 3);
    }
    if (director.attacksFollowed > movesFollowed) {
      movesFollowed = director.attacksFollowed;
      story.move(player.distanceM);
      story.moment(player.distanceM, 'You went with an attack', 2);
    }
    if (isInBreakNow && !wasInBreak) {
      story.move(player.distanceM, true);
      story.moment(player.distanceM, director.radio.startsWith('You are across') ? 'You bridged to the break' : 'You were in the break', 5);
    } else if (!isInBreakNow && wasInBreak && !player.finished) {
      story.moment(player.distanceM, director.phase === 'settled' ? 'You left the break' : 'The break was caught', 4);
    }
    wasInBreak = isInBreakNow;
    if (isDropped === wasLost) {
      contactSec = session.elapsedSec;
      contactM = player.distanceM;
    } else if (session.elapsedSec - contactSec > 5 && groups.finishedCount === 0) {
      wasLost = isDropped;
      story.moment(contactM, isDropped ? 'You lost the bunch' : 'You got back to the bunch', 4);
    }
  };
}
