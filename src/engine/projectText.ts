import { Project } from '../types/game';
import { Text } from './newsText';

/** The words around the two-season aim. The manager has no name here and is not quoted. */
export interface ProjectScene {
  title: string;
  team: string;
  /** The last year of the two. */
  year: number;
  /** The race that counted last. */
  last: string;
  left: number;
  hits: number;
  /** Judged on the team standings, at the end. */
  isTeam: boolean;
  isOnTrack: boolean;
  isFirstYear: boolean;
  races: number;
  isOver: boolean;
  season: number;
}

export const PROJECT_SIGNED: Text<ProjectScene>[] = [
  { id: 'two', text: (s) => `Two seasons, one aim with ${s.team}: ${lower(s.title)}` },
  { id: 'wall', text: (s) => `On the wall of the ${s.team} bus: ${lower(s.title)}` },
  { id: 'plan', text: (s) => `${s.team} plan as far as ${s.year}: ${lower(s.title)}` },
];

export const PROJECT_HIT: Text<ProjectScene>[] = [
  { id: 'one', when: (s) => s.left === 1, text: () => 'One more, and the two-season aim is reached' },
  { id: 'first', when: (s) => s.hits === 1, text: () => 'The first step towards the two-season aim' },
  { id: 'step', text: () => 'Another step towards the two-season aim' },
  { id: 'mark', text: (s) => `${s.team} put another mark on the wall` },
  { id: 'closer', text: (s) => `Closer to the aim for ${s.year}` },
];

export const PROJECT_DONE: Text<ProjectScene>[] = [
  { id: 'early', when: (s) => s.isFirstYear, text: () => 'Two-season aim reached, with a year to spare' },
  { id: 'done', text: () => 'Two-season aim reached' },
  { id: 'word', text: (s) => `What you set out to do with ${s.team} is done` },
  { id: 'both', text: (s) => `You and ${s.team} got what you came for` },
];

export const PROJECT_MISSED: Text<ProjectScene>[] = [
  { id: 'close', when: (s) => !s.isTeam && s.left === 1, text: () => 'One short of the two-season aim' },
  { id: 'miss', text: () => 'The two-season aim was not reached' },
  { id: 'time', text: () => 'Two seasons were not enough this time' },
];

export const PROJECT_LEFT: Text<ProjectScene>[] = [
  { id: 'left', text: (s) => `Your aim with ${s.team} ends as you move on` },
  { id: 'half', text: (s) => `Half way with ${s.team}, and on to a new team` },
];

/** "Win a big classic" in the middle of a sentence. */
const lower = (title: string) => title[0].toLowerCase() + title.slice(1);

/** One step every season and race, so the same words do not come twice in a row. */
const turn = (s: ProjectScene, texts: string[]) => texts[(s.season + s.races) % texts.length];

/** What the manager has to say about it, in a line. */
export function sceneNote(state: Project['state'], s: ProjectScene): string {
  if (state === 'done') return turn(s, ['The manager keeps the race number from that day in the office.', 'The manager shook your hand in front of the whole team.', 'The manager says this is what the two years were for.']);
  if (state === 'missed') return s.hits > 0 && s.left === 1
    ? turn(s, ['One was missing. The manager would set the same aim again.', 'It was close, and the manager thanked you for both years.'])
    : turn(s, ['The manager thinks the aim was right, and nobody is blamed.', 'It did not work out. The manager is glad you went for it.']);
  if (state === 'left') return 'You moved on before it was decided.';
  if (s.isTeam) {
    if (s.races === 0) return turn(s, ['The manager says every point counts, also those of your teammates.', 'The manager has hung up the team standings in the bus.']);
    if (s.isOnTrack) return s.isFirstYear ? turn(s, ['High enough already. The manager wants it at the end of next season.', 'The manager likes the look of the standings, but counts next year.']) : turn(s, ['High enough as it stands. The manager wants to keep it there.', 'The manager checks the standings after every race now.']);
    return s.isFirstYear ? turn(s, ['The manager looks at the points of the whole team, and sees time enough.', 'There is a year and more to climb, says the manager.']) : turn(s, ['The manager counts the points that are missing.', 'Your points and those of your teammates count the same, the manager reminds you.']);
  }
  if (s.left === 1 && s.hits > 0) return turn(s, ['One more is enough. The manager talks about little else.', 'The manager has the photographer ready.', 'One to go. The manager plans the team around it.']);
  if (s.hits > 0) return s.isFirstYear ? turn(s, ['A good start, the manager says.', 'The manager is happy with the way this goes.', 'The manager has crossed one off the list.']) : turn(s, ['The manager believes in it.', 'It is within reach, the manager says.', 'The manager has not forgotten it for a day.']);
  if (s.isOver) return s.isFirstYear ? 'Nothing yet. The manager says next year is the one to look at.' : 'It is decided when the season closes.';
  if (s.isFirstYear) return s.races === 0 ? turn(s, ['The manager says there is no hurry. Two seasons is a long time.', 'The manager has marked the days that suit you.', 'The manager wants you to think of this one on the hard days.']) : turn(s, ['No hurry yet, the manager says.', 'The manager would rather have you ready than early.', 'Not yet, but the manager has seen good signs.']);
  return s.races === 0 ? turn(s, ['This is the year for it, the manager says.', 'The manager opened the season meeting with it.']) : turn(s, ['The manager still believes in it.', 'Time is getting short, but the manager stays calm.', 'The manager says one good day is all it takes.']);
}
