import { CoachObjective } from '../types/game';
import type { SprintCue } from './sprintCoach';

/** What the coach says in the ear piece. Short, spoken English; numbers and codes are turned into words. */

const at = <T,>(list: readonly T[], roll: number): T => list[Math.min(list.length - 1, Math.floor(roll * list.length))];

export type TeamNames = (code: string) => string | undefined;

/** Turns a radio text on the screen into something a person would say. Null when it is not worth interrupting for. */
export function spokenRadio(text: string, teamName: TeamNames, roll = 0): string | null {
  const team = (code: string) => teamName(code) ?? 'another team';
  let m: RegExpMatchArray | null;
  if ((m = text.match(/^(Counter-attack by )?(.+?) \((\w+)\)(?: attacks)?(?: on the climb)?(?: with (\d+) more on the wheel)?!$/))) {
    const [, counter, who, code, more] = m;
    const extra = more ? (more === '1' ? ', and one more goes with him' : `, and ${more} more go with him`) : '';
    if (counter) return at([`Counter attack! ${who}, ${team(code)}${extra}.`, `There goes the next one. ${who}${extra}.`], roll);
    return at([`Attack! ${who} from ${team(code)}${extra}.`, `Watch out, ${who} is going${extra}.`, `${team(code)} are attacking. It is ${who}${extra}.`], roll);
  }
  if ((m = text.match(/^(.+?) attacks from behind you!$/))) return `Attack from behind! ${m[1]} is coming past you.`;
  if ((m = text.match(/^(.+?) attacks, (\d+) m up the road!$/))) return `${m[1]} attacks up the road, ${m[2]} metres ahead.`;
  if ((m = text.match(/^(.+?) attacks!$/))) return at([`Attack! ${m[1]} goes.`, `${m[1]} is attacking. Stay awake.`], roll);
  if ((m = text.match(/^(.+?) \((\w+)\) (?:comes past and )?jumps after them!$/))) return `${m[1]} from ${team(m[2])} jumps after them.`;
  if ((m = text.match(/^(\w+) goes to the front to close it down$/)))
    return at([`${team(m[1])} are chasing. Let them do the work.`, `${team(m[1])} go to the front. Stay on the wheels.`], roll);
  if ((m = text.match(/^(\w+) drives the chase!$/))) return `${team(m[1])} are driving the chase now. The pace goes up.`;
  if ((m = text.match(/^(\w+) sets a hard pace for (.+?) on the climb$/))) return `${team(m[1])} are making it hard for ${m[2]}. Stay near the front.`;
  if (/^\w+ controls the pace$/.test(text)) return null;
  if ((m = text.match(/^You attack! (.+)$/))) return at(['Good attack! You have company. Work together.', 'You are clear, and you are not alone. Keep the speed up.'], roll);
  if (text.startsWith('You attack, and nobody')) return 'You are on your own. Commit to it, or sit up.';
  if (text.startsWith('BREAK ESTABLISHED'))
    return text.includes('You are in it') ? 'You are in the break! We stop chasing. Take your turns and save something for the finish.'
      : text.includes('We have a man') ? 'The break is gone, and we have a man in it. We can sit back.'
      : 'The break is gone. Stay calm, there is time to bring it back.';
  if (text.startsWith('You are across')) return 'You made it across! Now share the work.';
  if (text.startsWith('The break is caught')) return at(['The break is caught. It is all together again.', 'We have them back. Be ready for the next attack.'], roll);
  if (text.startsWith('You are losing the bunch')) return 'You are losing the wheels. Dig in! Or call a teammate back.';
  if ((m = text.match(/^(.+?) drops back for you/))) return `${m[1]} is waiting for you. Ride your own tempo and take his wheel.`;
  if (text.startsWith('You are back in the bunch')) return 'You are back. Well done. Now hide and recover.';
  if (text.startsWith('They want you to take')) return 'They want you to pull through.';
  if ((m = text.match(/^Crosswind on the (.+?)\./))) return 'Crosswind coming up. Move to the front now, before it splits.';
  if (text.startsWith('This is the moment for the train')) return 'This is the moment. Send the train to the front!';
  if (text.startsWith('Your turn')) return 'Now! Go, go, go!';
  if (/joins the break$/.test(text)) return null;
  if (text.length > 90) return null;
  return text.replace(/\((\w+)\)/g, '').replace(/\bPress \d[^.]*\.?/g, '').replace(/·/g, ',').replace(/\s+/g, ' ').trim();
}

const BRIEF: Partial<Record<CoachObjective['type'], (o: CoachObjective) => string>> = {
  finish_top: (o) => `I want you in the first ${o.targetValue} at the finish`,
  finish_gap: () => 'do not lose any time to the winner',
  sprint_top: (o) => `go for the sprint, the first ${o.targetValue} is fine`,
  kom_top: (o) => `be in the first ${o.targetValue} over the climb`,
  beat_rival: (o) => `finish ahead of ${o.rivalName}`,
  best_teammate: () => 'be our best man today',
  protect_captain: (o) => `stay close to ${o.rivalName}`,
  pull_front: () => 'we need you to pull on the front',
  breakaway_time: () => 'get up the road and stay there',
  join_attack: () => 'get into one of the attacks',
  chase_breakaway: () => 'be in the break, or help us catch it',
  team_top: () => 'help one of the boys to a good result',
  place_at: () => 'be in position well before the finish',
  save_legs: () => 'keep the power low in the first part',
};

/** The last words before the flag drops. */
export function spokenBriefing(objectives: CoachObjective[], firstName: string, roll = 0): string {
  const parts = objectives.map((o) => BRIEF[o.type]?.(o)).filter((x) => x !== undefined) as string[];
  const hello = at([`Okay ${firstName}, radio check.`, `Good luck today, ${firstName}.`, `Right ${firstName}, here we go.`], roll);
  if (parts.length === 0) return `${hello} Ride your own race.`;
  const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);
  return `${hello} ${cap(parts[0]!)}.${parts[1] ? ` And if you can, ${parts[1]}.` : ''}`;
}

/** Past the middle of the race the coach reminds the rider of a job he can still do. */
export function spokenReminder(o: CoachObjective): string | null {
  if (o.completed || o.isSettled) return null;
  const left = Math.max(0, Math.round((o.targetValue * (1 - o.progress)) / 5) * 5);
  if (o.type === 'pull_front') return left > 0 ? `We still need ${left} seconds from you on the front.` : null;
  if (o.type === 'breakaway_time') return o.progress > 0 ? `Good work so far. Try to get clear once more.` : 'Remember, I want you up the road today. Look for the right moment.';
  if (o.type === 'join_attack') return 'Stay near the front, so you can go with the next attack.';
  if (o.type === 'protect_captain' && /ahead|behind/.test(o.currentDisplay ?? '')) return `Where are you? Find ${o.rivalName ?? 'the captain'} and stay close.`;
  if (o.type === 'place_at') return 'Start moving up. I want you near the front soon.';
  return null;
}

export function spokenSprintCue(cue: SprintCue, isFinish: boolean, roll = 0): string | null {
  switch (cue) {
    case 'move_up': return isFinish ? at(['Get ready for the sprint. Move up now!', 'Move up, move up! You are too far back.'], roll) : 'Intermediate sprint coming. Move up.';
    case 'find_wheel': return 'Find a good wheel.';
    case 'hold_wheel': return at(['Good position. Hold that wheel, and wait for it.', 'Stay on the wheel. Not yet.'], roll);
    case 'go': return at(['Go! Go! Go!', 'Now! Sprint! Sprint!'], roll);
    default: return null;
  }
}

export function spokenDistance(km: number, isFlatFinish: boolean): string {
  if (km === 1) return 'Last kilometre! Everything you have.';
  return isFlatFinish ? `${km === 3 ? 'Three' : km} kilometres to go. Get ready for the sprint, and stay out of the wind.` : `${km === 3 ? 'Three' : km} kilometres to go. Stay with the best.`;
}

export function spokenClimb(lengthM: number, gradePct: number): string {
  const len = lengthM >= 950 ? `${(Math.round(lengthM / 500) / 2).toString().replace('.', ' point ')} kilometres` : `${Math.round(lengthM / 100) * 100} metres`;
  return `Climb coming up. ${len.replace(/^1 kilometres/, 'One kilometre')} at ${Math.round(gradePct)} percent. Find your rhythm and do not start too hard.`;
}
