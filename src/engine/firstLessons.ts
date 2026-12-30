import { formatOrdinal } from '../utils/format';

/**
 * What a new rider has to know, told in the first races at the moment it matters. One thing at a time, each once in a
 * career. Pure; runs with the HUD.
 */
export type LessonId = 'wind' | 'shelter' | 'place' | 'break' | 'climb' | 'sprint';

export interface Lesson {
  id: LessonId;
  screen: string;
  spoken: string;
}

export interface LessonInput {
  nowSec: number;
  leftM: number;
  /** In the bunch, and not up the road or dropped. */
  isInBunch: boolean;
  /** Something that cannot wait is on the screen. */
  isUrgent: boolean;
  /** Share of the wind the riders in front take away. */
  draft: number;
  draftSavedW: number;
  place: number;
  gradePct: number;
  /** Null while no break has been let go. */
  breakGapSec: number | null;
  /** One of our own is in it, so there is nothing to chase. */
  hasMateInBreak: boolean;
  /** The race ends in a sprint of a whole group. */
  isSprintFinish: boolean;
}

/** The first races of a career in which lessons are still given. */
const LESSON_RACES = 3;
const FIRST_AT_SEC = 12;
const PAUSE_SEC = 25;
const EXPOSED = 0.12;
const SHELTERED = 0.25;
const FAR_BACK = 18;
/** The last lesson is about the sprint, and after it only the sprint itself counts. */
const SPRINT_FROM_M = 1700;
const SPRINT_UNTIL_M = 1050;

const TIP = 'lesson-';
export const lessonTip = (id: LessonId) => `${TIP}${id}`;

/** Lessons a rider has yet to get, none for one who raced before there were any. */
export function lessonsDue(career: { totals: { races: number }; seenTips: readonly string[] }): Set<LessonId> {
  const all: LessonId[] = ['wind', 'shelter', 'place', 'break', 'climb', 'sprint'];
  const isKnown = career.seenTips.includes('radio') && !career.seenTips.some((t) => t.startsWith(TIP));
  return new Set(isKnown || career.totals.races >= LESSON_RACES ? [] : all.filter((id) => !career.seenTips.includes(lessonTip(id))));
}

export class FirstLessons {
  private lastSec = FIRST_AT_SEC - PAUSE_SEC;
  /** Since when each thing has been going on, so that a moment in the wind is no reason to speak. */
  private readonly since = new Map<LessonId, number>();

  constructor(private readonly due: Set<LessonId>) {}

  update(i: LessonInput): Lesson | null {
    if (this.due.size === 0) return null;
    const isRacing = i.isInBunch && i.leftM > SPRINT_FROM_M;
    const isFlat = i.gradePct < 3;
    const hasLasted = (id: LessonId, isOn: boolean, sec: number) => {
      if (!isOn) {
        this.since.delete(id);
        return false;
      }
      if (!this.since.has(id)) this.since.set(id, i.nowSec);
      return this.due.has(id) && i.nowSec - this.since.get(id)! >= sec;
    };
    const ready: Record<LessonId, boolean> = {
      sprint: this.due.has('sprint') && i.isInBunch && i.isSprintFinish && i.leftM <= SPRINT_FROM_M && i.leftM > SPRINT_UNTIL_M,
      climb: hasLasted('climb', isRacing && i.gradePct >= 4, 3),
      wind: hasLasted('wind', isRacing && isFlat && i.draft < EXPOSED && i.place > 1, 5),
      shelter: hasLasted('shelter', isRacing && isFlat && i.draft >= SHELTERED && i.draftSavedW >= 15, 6),
      place: hasLasted('place', isRacing && isFlat && i.place > FAR_BACK, 8),
      break: hasLasted('break', isRacing && i.breakGapSec !== null && i.breakGapSec >= 5, 12),
    };
    if (i.isUrgent || i.nowSec - this.lastSec < PAUSE_SEC) return null;
    const id = (Object.keys(ready) as LessonId[]).find((k) => ready[k]);
    if (!id) return null;
    this.due.delete(id);
    this.lastSec = i.nowSec;
    return { id, ...lessonText(id, i) };
  }
}

function lessonText(id: LessonId, i: LessonInput): { screen: string; spoken: string } {
  const same = (text: string) => ({ screen: text, spoken: text });
  switch (id) {
    case 'wind': return same('You are in the wind. Ease off a little and slip in behind another rider.');
    case 'shelter': {
      const w = Math.round(i.draftSavedW / 5) * 5;
      return {
        screen: `Behind a rider you save ${w} W. Stay close to the wheel in front.`,
        spoken: `Feel that? Behind another rider you save about ${w} watts. Stay close to the wheel in front.`,
      };
    }
    case 'place': return {
      screen: `You are ${formatOrdinal(i.place)}, far back. Use Move up, and a teammate brings you forward.`,
      spoken: 'You are far back in the bunch. Use Move up, and a teammate brings you forward.',
    };
    case 'break': return same(i.hasMateInBreak ? 'Some riders are ahead, and one is from your team. Good for us: sit in and save your legs.' : 'Some riders are ahead. No panic, they get tired. Use Chase only if they stay away.');
    case 'climb': return same('Uphill you ride on your own legs. Find a steady pace and stay with the others.');
    case 'sprint': return same('It ends in a sprint. Stay behind a rider until you see GO. Then give all you have.');
  }
}
