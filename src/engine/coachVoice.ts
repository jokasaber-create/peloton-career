import { CoachObjective, RiderRole } from '../types/game';
import { possessive, type SprintCue } from './sprintCoach';
import type { CoachRead } from './raceReader';
import type { CrackNews } from './crackWatch';

/** What the coach says in the ear piece. Short, spoken English; numbers and codes are turned into words. */

const at = <T,>(list: readonly T[], roll: number): T => list[Math.min(list.length - 1, Math.floor(roll * list.length))];

/** "Jensen (TCR)" is for the eye only. */
const noCode = (name: string) => name.replace(/\s*\(\w+\)/g, '');

export type TeamNames = (code: string) => string | undefined;

const RESULT_OBJECTIVE_TYPES = new Set<CoachObjective['type']>([
  'finish_top',
  'sprint_top',
  'kom_top',
  'beat_rival',
  'finish_gap',
]);

/** True when the rider is protecting legs for a result rather than doing helper pulls on the front. */
export function isResultFocusedRace(objectives: readonly CoachObjective[], role?: RiderRole): boolean {
  if (role === 'leader') return true;
  const primary = objectives.find((o) => o.kind === 'primary') ?? objectives[0];
  return Boolean(primary && RESULT_OBJECTIVE_TYPES.has(primary.type));
}

const seconds = (n: string) => `${n} ${n === '1' ? 'second' : 'seconds'}`;

/** News about the bunch and the break, of no use to a rider who has lost them. */
export const isBunchNews = (text: string) =>
  (/^(BREAK ESTABLISHED|The break is caught)/.test(text) && !text.includes('You are in it')) || /^(Our team|\w+) (closes it down|drives the chase|sets a hard pace|controls|lines up)/.test(text) || /(It could stay away|It will be close)$/.test(text);

/** Turns a radio text on the screen into something a person would say. Null when it is not worth interrupting for. */
export function spokenRadio(text: string, teamName: TeamNames, roll = 0, isBridging = false, wantsAway = false, isResultFocused = false, hasToCatch = false): string | null {
  const team = (code: string) => teamName(code) ?? 'another team';
  let m: RegExpMatchArray | null;
  if ((m = text.match(/^(.+!) He (?:is (\d+) s (ahead of|behind)|has the same time as) you overall$/)))
    return `${spokenRadio(m[1], teamName, roll)} ${m[2] ? `Overall, that is a rider ${seconds(m[2])} ${m[3]} you.` : 'You have the same time overall.'}`;
  if ((m = text.match(/your rival (.+?) \(\w+\)/i))) {
    if (text.includes('jumps after')) return `Your rival ${m[1]} jumps after them.`;
    if (text.includes(' tries to ')) return `Your rival ${m[1]} is trying to get across.`;
    return at([`Your rival attacks! ${m[1]} is going.`, `There goes ${m[1]}, your rival. Do you let that happen?`], roll);
  }
  if ((m = text.match(/your teammate (.+?) \(\w+\)/i))) {
    if (text.includes('jumps after')) return `${m[1]} jumps after them. He is one of ours.`;
    if (text.includes(' tries to ')) return `${m[1]} is trying to get across. He is one of ours.`;
    return at([`${m[1]} is going for us. Let him go, and stay on the wheels.`, `That is our man. ${m[1]} attacks, so the others have to chase.`], roll);
  }
  if ((m = text.match(/^(?:You attack! )?(.+?) is on your wheel$/)))
    return text.startsWith('You attack') ? `You are clear, but ${m[1]} is on your wheel.` : `Careful, ${m[1]} is on your wheel.`;
  if ((m = text.match(/^You are (\d+\w\w) overall(?:\. Next is (.+?), (?:(\d+) s ahead|on the same time))?$/)))
    return `You are ${m[1]} overall.${!m[2] ? '' : m[3] ? ` ${m[2]} is next, ${seconds(m[3])} ahead of you.` : ` ${m[2]} has the same time.`}`;
  if ((m = text.match(/^You lead overall\. (.+?) is next, (\d+) s behind$/))) return `You lead the race overall. ${m[1]} is ${seconds(m[2])} behind. Watch that wheel.`;
  if ((m = text.match(/^(Counter-attack by )?(.+?) \((\w+)\)(?: attacks)?(?: on the climb)?(?: with (\d+) more on the wheel)?!$/))) {
    const [, counter, who, code, more] = m;
    const extra = more ? (more === '1' ? ', and one more goes with him' : `, and ${more} more go with him`) : '';
    if (counter) return at([`Counter attack! ${who}, ${team(code)}${extra}.`, `There goes the next one. ${who}${extra}.`], roll);
    return at([`Attack! ${who} from ${team(code)}${extra}.`, `Watch out, ${who} is going${extra}.`, `${team(code)} are attacking. It is ${who}${extra}.`], roll);
  }
  if ((m = text.match(/^(.+?) attacks from behind you!$/))) return `Attack from behind! ${noCode(m[1])} is coming past you.`;
  if ((m = text.match(/^(.+?) attacks, (\d+) m up the road!$/))) return `${noCode(m[1])} attacks up the road, ${m[2]} metres ahead.`;
  if ((m = text.match(/^(.+?) attacks!$/))) return at([`Attack! ${noCode(m[1])} goes.`, `${noCode(m[1])} is attacking. Stay awake.`], roll);
  if ((m = text.match(/^(.+?) \((\w+)\) (?:comes past and )?jumps after them!$/))) return `${m[1]} from ${team(m[2])} jumps after them.`;
  if ((m = text.match(/^(\w+) closes it down(?: for (.+))?$/)))
    return at([`${team(m[1])} are chasing${m[2] ? ` for ${m[2]}` : ''}. Let them do the work.`, `${team(m[1])} go to the front. Stay on the wheels.`], roll);
  if ((m = text.match(/^(\w+) drives the chase!$/))) return `${team(m[1])} are driving the chase now. The pace goes up.`;
  if ((m = text.match(/^(\w+) sets a hard pace for (.+?) on the climb$/))) return `${team(m[1])} are making it hard for ${m[2]}. Stay near the front.`;
  if ((m = text.match(/^(\w+) lines up its train (.+)$/))) return `${team(m[1])} line up their train ${m[2]}.`;
  if (/^\w+ controls the pace(?: for .+)?$/.test(text)) return null;
  if ((m = text.match(/^You attack! (.+)$/))) return at(['Good attack! You have company. Work together.', 'You are clear, and you are not alone. Keep the speed up.'], roll);
  if (text.startsWith('You attack, and nobody')) return 'You are on your own. Commit to it, or sit up.';
  if (text.startsWith('BREAK ESTABLISHED'))
    return text.includes('You are in it') ? 'You are in the break! We stop chasing. Take your turns and save something for the finish.'
      : isBridging ? 'The break is going, and you are close. Get across now, or sit up.'
      : wantsAway ? at(['The break is gone without you. Be ready for the next move, or make your own.', 'You missed that one. There will be another, so stay near the front.', 'They are away, and you are not in it. Pick your moment and go across.'], roll)
      : text.includes('We have a man') && hasToCatch ? 'We have a man in the break. Go across to him if you can, that is your job done too.'
      : text.includes('We have a man') ? at(['The break is gone, and we have a man in it. We can sit back.', 'We have a man up the road. Let the others do the chasing.', 'Good, one of ours is in the break. No work for us now.'], roll)
      : / km to go$/.test(text) ? at(['They go late, and they have a gap. Stay near the front now.', 'That is a dangerous move, this close to the finish. Be ready at the front.'], roll)
      : hasToCatch ? at(['There goes the break. We want them back today, so call the chase when you are ready.', 'They have a gap. Go across, or call the team to chase.'], roll)
      : at(['The break is gone. Stay calm, there is time to bring it back.', 'That is the break of the day. Let them go and save your legs.', 'They have their gap now. No panic, we sit in and wait.', 'The bunch lets them go. Drink, breathe, and stay out of the wind.'], roll);
  if (text.endsWith('It will be close')) return at(['This catch will be close. Stay near the front.', 'It is on a knife edge. One team has to ride now.'], roll);
  if (text.endsWith('It could stay away')) return at(['The break could stay away today. If we want them back, we have to ride now.', 'I do not like that gap. If nobody chases, they win.', 'They have a real chance in front. Now is the time to chase.'], roll);
  if (text.startsWith('You are across')) return 'You made it across! Now share the work.';
  if ((m = text.match(/^The break is caught with ([\d.]+) km/)) && Number(m[1]) <= 2) return at(['The break is caught. Now it is all about the finish.', 'They are back. It will be decided at the line.', 'Everybody is together, so think of the finish now.'], roll);
  if (text.startsWith('The break is caught')) return at(['The break is caught. It is all together again.', 'We have them back. Be ready for the next attack.', 'That is the break caught. Somebody will try again soon.'], roll);
  if (text.startsWith('You are losing the bunch')) return 'You are losing the wheels. Dig in! Or call a teammate back.';
  if ((m = text.match(/^(.+?) drops back for you/))) return `${m[1]} is waiting for you. Ride your own tempo and take his wheel.`;
  if (text.startsWith('You are back in the bunch')) return 'You are back. Well done. Now hide and recover.';
  if ((m = text.match(/^(.+?) brings you up\. Take his wheel$/))) return `${m[1]} is coming past you. Get on his wheel.`;
  if (text.startsWith('They want you to take')) {
    return isResultFocused
      ? 'They are looking at you in the break, but save your legs if you can.'
      : 'They want you to pull through.';
  }
  if (/^Crosswind on the .+ You are well placed/.test(text)) return at(['Crosswind coming up. You are well placed, so hold that wheel.', 'The wind comes from the side now. Good position, stay there.'], roll);
  if ((m = text.match(/^Crosswind on the (.+?)\./))) return at(['Crosswind coming up. Move to the front now, before it splits.', 'Open road ahead, and the wind is from the side. Get to the front.', 'The wind will split this bunch. Be in the first fifteen.'], roll);
  if (text.startsWith('Your turn')) return 'Now! Go, go, go!';
  if (/joins the break$/.test(text)) return null;
  if (text.length > 90) return null;
  return text.replace(/\((\w+)\)/g, '').replace(/\bPress \d[^.]*\.?/g, '').replace(/·/g, ',').replace(/\s+/g, ' ').trim();
}

const BRIEF: Partial<Record<CoachObjective['type'], (o: CoachObjective) => string>> = {
  finish_top: (o) => `I want you in the first ${o.targetValue} at the finish`,
  finish_gap: (o) => `finish within ${o.targetValue} seconds of the winner`,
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

/** About nine seconds of speech: the coach has to be done when the flag drops. */
const SPOKEN_START_CHARS = 145;

/** The last words before the flag drops. */
export function spokenBriefing(objectives: CoachObjective[], firstName: string, roll = 0, role?: RiderRole): string {
  const resultFocused = isResultFocusedRace(objectives, role);
  const filtered = resultFocused ? objectives.filter((o) => o.type !== 'pull_front') : objectives;
  const parts = filtered.map((o) => BRIEF[o.type]?.(o)).filter((x) => x !== undefined) as string[];
  const hello = at([`Okay ${firstName}, radio check.`, `Good luck today, ${firstName}.`, `Right ${firstName}, here we go.`], roll);
  const leadIntro = role === 'leader' ? ' You are our leader. ' : ' ';
  if (parts.length === 0) return role === 'leader' ? `${hello} You are our leader. Save your legs for the finish.` : `${hello} Ride your own race.`;
  const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);
  const job = `${hello}${leadIntro}${cap(parts[0]!)}.`;
  const extra = parts[1] ? ` And if you can, ${parts[1]}.` : '';
  return job.length + extra.length <= SPOKEN_START_CHARS ? job + extra : job;
}

/** News meant for the player himself, which has to be heard whatever was said just before. */
export const isPersonalNews = (text: string) => /drops back for you|brings you up\. Take|^They want you|is on your wheel$|^Our man takes/.test(text);

/** A line the coach asked him to be placed at has gone by without it, and there is no second chance. */
export const MISSED_LINE = 'That one got away. Forget it, the race goes on.';
export const missedLine = (roll: number): string => at([MISSED_LINE, 'No luck on that line. There is more to race for.', 'Not this time. Head up, and look to the finish.'], roll);

/** The job of the day is done. */
export const spokenJobDone = (roll: number): string =>
  at(['Perfect. That is your job done.', 'Exactly what I asked for. Well done.', 'Job done. Everything from here is a bonus.', 'That is what we came for. Great work.', 'You did that very well. Thank you.'], roll);

/**
 * The lines of every race come round in turn, so that a season does not sound like one race five times. `race` counts
 * the races of the career, `slot` keeps two lines of the same race apart.
 */
export const raceRoll = (race: number, slot = 0): number => (race * 0.382 + slot * 0.29) % 1;

/** Past the middle of the race the coach reminds the rider of a job he can still do. */
export function spokenReminder(o: CoachObjective, allObjectives?: readonly CoachObjective[], role?: RiderRole): string | null {
  if (o.completed || o.isSettled) return null;
  const left = Math.max(0, Math.round((o.targetValue * (1 - o.progress)) / 5) * 5);
  if (o.type === 'pull_front') {
    if (isResultFocusedRace(allObjectives ?? [o], role)) return null;
    return left > 0 ? `We still need ${left} seconds from you on the front.` : null;
  }
  if (o.type === 'breakaway_time') return o.progress > 0 ? `Good work so far. Try to get clear once more.` : 'Remember, I want you up the road today. Look for the right moment.';
  if (o.type === 'join_attack') return 'Stay near the front, so you can go with the next attack.';
  if (o.type === 'protect_captain' && /ahead|behind/.test(o.currentDisplay ?? '')) return `Where are you? Find ${o.rivalName ?? 'the captain'} and stay close.`;
  if (o.type === 'place_at' && o.progress < 1) return 'Start moving up. I want you near the front soon.';
  return null;
}

export function spokenSprintCue(cue: SprintCue, isFinish: boolean, roll = 0, isWellPlaced = true): string | null {
  switch (cue) {
    case 'move_up': return isFinish ? at(['Get ready for the sprint. Move up now!', 'Move up, move up! You are too far back.'], roll) : at(['Intermediate sprint coming. Move up.', 'The sprint line is close. Get to the front.', 'Points ahead. Move up now if you want them.'], roll);
    case 'find_wheel': return at(['Find a good wheel.', 'Get behind somebody fast.', 'Do not ride in the wind. Look for a wheel.'], roll);
    case 'hold_wheel': return !isFinish ? 'Stay on the wheel for the points sprint. Not yet.' : !isWellPlaced ? 'Stay on the wheel. Not yet.' : at(['Good position. Hold that wheel, and wait for it.', 'Stay on the wheel. Not yet.'], roll);
    case 'get_ready': return isFinish ? at(['Get ready.', 'Ready, now.'], roll) : 'Get ready for the points sprint.';
    case 'wind_up': return at(['Build it up now, all the way to the line.', 'No more waiting. Build to the line.'], roll);
    case 'go': return isFinish ? at(['Go! Go! Go!', 'Now! Sprint! Sprint!'], roll) : at(['Go for the points!', 'Now! Sprint for the points!'], roll);
    default: return null;
  }
}

export function spokenDistance(km: number, isFlatFinish: boolean, where: 'bunch' | 'front' | 'dropped' = 'bunch', roll = 0): string {
  if (km === 1) return at(['Last kilometre! Everything you have.', 'One kilometre to go! This is it.', 'Under the red kite. Last kilometre!', 'Last kilometre! Leave nothing in the legs.'], roll);
  if (where !== 'bunch') return `${km === 3 ? 'Three' : km} kilometres to go. ${where === 'front' ? 'You are still in front. Keep it going.' : 'Ride your own pace to the line.'}`;
  const far = `${km === 3 ? 'Three' : km} kilometres to go.`;
  return isFlatFinish
    ? at([`${far} Get ready for the sprint, and stay out of the wind.`, `${far} Hold your place, and keep something for the sprint.`, `${far} It gets nervous now. Stay near the front.`], roll)
    : at([`${far} Stay with the best.`, `${far} Do not let a gap open now.`, `${far} The strong ones will go soon. Be ready.`], roll);
}

export function spokenClimb(lengthM: number, gradePct: number, isLastKm = false, roll = 0): string {
  const len = lengthM >= 950 ? `${(Math.round(lengthM / 500) / 2).toString().replace('.', ' point ')} kilometres` : `${Math.round(lengthM / 100) * 100} metres`;
  if (isLastKm) return `Now the last climb. ${len} at ${Math.round(gradePct)} percent, all the way to the line.`;
  return `Climb coming up. ${len.replace(/^1 kilometres/, 'One kilometre')} at ${Math.round(gradePct)} percent. ${at(['Find your rhythm and do not start too hard.', 'Ride it at your own pace.', 'Start easy, the top is where it counts.', 'Stay seated and keep it smooth.'], roll)}`;
}

const spokenMetres = (m: number): string => {
  if (m < 950) return `${Math.round(m / 100) * 100} metres`;
  const km = Math.round(m / 100) / 10;
  return km === 1 ? 'one kilometre' : `${km} kilometres`;
};

const spokenSeconds = (sec: number): string => {
  const s = Math.max(1, Math.round(sec));
  if (s < 60) return `${s} ${s === 1 ? 'second' : 'seconds'}`;
  const min = Math.floor(s / 60);
  const rest = s % 60;
  return `${min} ${min === 1 ? 'minute' : 'minutes'}${rest > 0 ? ` ${rest}` : ''}`;
};

/** A big name has gone on a climb, or is missing over the top. `screen` is the same thing in few words. */
export function crackLine(n: CrackNews, isSprinter: boolean): { screen: string; spoken: string } {
  if (n.kind === 'over') {
    const who = n.names[0];
    const left = `${n.groupSize} riders left in ${n.isBreakAhead ? 'this group' : 'front'}, and ${who} is not here`;
    return isSprinter
      ? { screen: `${left}. Good for your sprint`, spoken: `${who} is not here. That is good for your sprint.` }
      : { screen: `${left}. Keep the pace up`, spoken: `${who} is not here. If this group works, he does not come back.` };
  }
  if (n.names.length > 1) {
    const text = `${n.isRival ? `${n.names[0]}, your rival,` : n.names[0]} and ${n.names[1]} are dropped`;
    return { screen: `${text}!`, spoken: `${text}.` };
  }
  const text = `${n.isRival ? 'Your rival ' : ''}${n.names[0]} is dropped`;
  return n.isLeader
    ? { screen: `${text}! He leads the race overall`, spoken: `${text}. He leads the race overall.` }
    : { screen: `${text}!`, spoken: `${text}.` };
}

/** What the coach has to say in a quiet part of the race. `screen` is the same thing in few words. */
export function coachRead(r: CoachRead): { screen: string; spoken: string } {
  if (r.kind === 'gap') {
    const left = spokenSeconds(r.gapSec);
    return r.isClosing
      ? { screen: `The break is losing time: ${r.gapSec} s now`, spoken: `The break is losing time. ${left} now.` }
      : { screen: `The break is gaining time: ${r.gapSec} s now`, spoken: `The break is gaining time. ${left} now.` };
  }
  if (r.kind === 'stretch') {
    const text = r.isAgain ? 'The line stretches at the back. Ten places further up is easier.' : 'You pay for every change of pace back here. Move up when it calms down.';
    return { screen: text.slice(0, -1), spoken: text };
  }
  if (r.kind === 'shelter') {
    const where = r.isWellPlaced ? 'Good position' : 'Good shelter';
    return { screen: `${where}. You save about ${r.savedW} W`, spoken: `${where}. You are saving about ${r.savedW} watts there.` };
  }
  const { kind, label } = r.feature;
  const far = spokenMetres(r.inM);
  const what = kind === 'climb' ? 'Climb' : kind === 'cobbles' ? label || 'Cobbles' : label;
  const ask = r.isNearFront ? 'Stay near the front' : 'Be near the front';
  const near = r.inM < 950 ? `${Math.round(r.inM / 100) * 100} m` : `${(r.inM / 1000).toFixed(1)} km`;
  return { screen: `${what} in ${near}. ${ask}`, spoken: `${what} in ${far}. ${ask}.` };
}

const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];

/** A place won or lost on the clock in a time trial. */
export function spokenTtPlace(place: number, isUp: boolean, roll = 0): string {
  const nth = ORDINALS[place] ?? `place ${place}`;
  if (isUp && place === 1) return 'You are in the lead now! Keep it smooth.';
  return isUp
    ? at([`You are up to ${nth}. Keep it smooth.`, `That makes you ${nth} now. Keep this going.`], roll)
    : at([`You are down to ${nth}. Stay on your target.`, `You have slipped to ${nth}. Stay calm and ride your own pace.`], roll);
}

export const spokenWheel = (surname: string): string => `Take ${possessive(surname)} wheel.`;

const NUMBER_WORDS: Record<number, string> = {
  1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'eleven', 12: 'twelve',
  15: 'fifteen', 20: 'twenty', 30: 'thirty', 40: 'forty', 50: 'fifty', 90: 'ninety',
};

/** "ninety seconds", "three minutes". */
export function spokenLength(sec: number): string {
  const s = Math.round(sec);
  if (s >= 120 && s % 60 === 0) return `${NUMBER_WORDS[s / 60] ?? s / 60} minutes`;
  if (s === 60) return 'one minute';
  return `${NUMBER_WORDS[s] ?? s} seconds`;
}

/** Said ten seconds before a hard block. A sprint has no watts to hold. */
export function spokenBlock(sec: number, targetWatts: number | null, isLastRound: boolean): string {
  const what = targetWatts === null ? `sprint for ${spokenLength(sec)}` : `${spokenLength(sec)} at ${targetWatts} watts`;
  return `${isLastRound ? 'Last one. ' : ''}Next: ${what}.`;
}

/** The few things said in the power test, each at its second of the ride. */
export const POWER_TEST_LINES: ReadonlyArray<{ atSec: number; text: string }> = [
  { atSec: 170, text: 'Next: eight minutes, comfortably hard. You set the power.' },
  { atSec: 420, text: 'Halfway. Keep it even.' },
  { atSec: 600, text: 'One minute left. Stay steady, no sprint.' },
];

export const SESSION_DONE = 'Good work. That is the session.';
