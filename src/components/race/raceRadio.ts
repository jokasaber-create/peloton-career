import { isBunchNews, isPersonalNews, isResultFocusedRace, spokenRadio } from '../../engine/coachVoice';
import { MessageQueue, MessageTone } from '../../engine/messageQueue';
import { RaceReader } from '../../engine/raceReader';
import { SprintCoachState } from '../../engine/sprintCoach';
import { AudioEngine } from '../../renderer/AudioEngine';
import { CoachSpeaker } from '../../renderer/CoachSpeaker';
import { RiderRole } from '../../types/game';
import { RaceSession } from './raceSession';

interface RadioDeps {
  session: RaceSession;
  reader: Pick<RaceReader, 'noteMessage'>;
  messages: Pick<MessageQueue, 'push'>;
  speaker: Pick<CoachSpeaker, 'say'>;
  audio: Pick<AudioEngine, 'playRadio'>;
  sprintCoach: Pick<SprintCoachState, 'cue'>;
  teamNames: Map<string, string>;
  role: RiderRole | undefined;
}

export type RaceRadio = ReturnType<typeof createRaceRadio>;

/** Everything said to the rider, on screen and in the ear. Each line also tells the reader to keep quiet for a while. */
export function createRaceRadio({ session, reader, messages, speaker, audio, sprintCoach, teamNames, role }: RadioDeps) {
  const say = (text: string | null, priority = 2, canRepeat = false) => {
    if (text) reader.noteMessage(session.elapsedSec);
    speaker.say(text, priority, canRepeat);
  };
  const showToast = (text: string, tone: MessageTone = 'race', priority = 2, shelfSec = 8) => {
    reader.noteMessage(session.elapsedSec);
    messages.push(text, tone, session.elapsedSec, priority, shelfSec);
  };
  /** The coach has asked for an attack or a break, and it is not done yet: then a teammate up the road is no reason to sit on. */
  const wantsAway = () => session.objectives.some((o) => !o.completed && (o.type === 'breakaway_time' || o.type === 'join_attack'));
  const sayRadio = (text: string, kind: 'info' | 'good' | 'alert' = 'info', priority = 1) => {
    reader.noteMessage(session.elapsedSec);
    messages.push(text, 'radio', session.elapsedSec, priority, 7);
    audio.playRadio(kind);
    // The bunch and what it does about the break are no longer his race once he has lost it
    if (session.isPlayerDropped && isBunchNews(text)) return;
    // In the sprint only the sprint counts
    if (priority < 5 && (sprintCoach.cue === 'go' || sprintCoach.cue === 'keep_pushing' || sprintCoach.cue === 'to_the_line')) return;
    say(spokenRadio(text, (code) => teamNames.get(code), Math.random(), session.wasOnBridge, wantsAway(), isResultFocusedRace(session.objectives, role), session.objectives.some((o) => o.type === 'chase_breakaway' && !o.completed)), priority >= 5 ? 5 : kind === 'info' && priority < 3 && !isPersonalNews(text) ? 2 : 3);
  };
  return { say, showToast, sayRadio, wantsAway };
}
