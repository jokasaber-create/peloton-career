import { describe, expect, it } from 'vitest';
import { FirstLessons, LessonInput, lessonsDue, lessonTip } from '../firstLessons';
import { MessageQueue } from '../messageQueue';

const rookie = { totals: { races: 0 }, seenTips: [] as string[] };
const calm: LessonInput = {
  nowSec: 0, leftM: 5000, isInBunch: true, isUrgent: false, draft: 0.18, draftSavedW: 10, place: 8, gradePct: 0, breakGapSec: null, hasMateInBreak: false, isSprintFinish: true,
};

/** What is said between two moments, with one look a second. */
function ride(lessons: FirstLessons, from: number, to: number, change: Partial<LessonInput>): string[] {
  const said: string[] = [];
  for (let t = from; t <= to; t++) {
    const l = lessons.update({ ...calm, ...change, nowSec: t });
    if (l) said.push(l.id);
  }
  return said;
}

describe('lessons in the first races', () => {
  it('come at the moment they are about, and only once', () => {
    const lessons = new FirstLessons(lessonsDue(rookie));
    expect(ride(lessons, 0, 40, {})).toEqual([]);
    expect(ride(lessons, 41, 80, { draft: 0 })).toEqual(['wind']);
    expect(ride(lessons, 81, 200, { draft: 0 })).toEqual([]);
    expect(ride(lessons, 201, 260, { draft: 0.4, draftSavedW: 62 })).toEqual(['shelter']);
    expect(ride(lessons, 261, 300, { leftM: 1500 })).toEqual(['sprint']);
  });

  it('never come on top of each other', () => {
    const lessons = new FirstLessons(lessonsDue(rookie));
    const all = { draft: 0.4, draftSavedW: 60, place: 25, breakGapSec: 20 };
    const times: number[] = [];
    for (let t = 0; t < 200; t++) if (lessons.update({ ...calm, ...all, nowSec: t })) times.push(t);
    expect(times).toHaveLength(3);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(25);
  });

  it('wait while something urgent is on, and leave a dropped rider alone', () => {
    const lessons = new FirstLessons(lessonsDue(rookie));
    expect(ride(lessons, 0, 60, { draft: 0, isUrgent: true })).toEqual([]);
    expect(ride(lessons, 61, 120, { draft: 0, isInBunch: false })).toEqual([]);
  });

  it('do not ask for a chase behind a teammate', () => {
    const text = (hasMateInBreak: boolean) => {
      const lessons = new FirstLessons(new Set(['break']));
      for (let t = 0; t < 60; t++) {
        const l = lessons.update({ ...calm, breakGapSec: 20, hasMateInBreak, nowSec: t });
        if (l) return l.screen;
      }
      return '';
    };
    expect(text(false)).toMatch(/Chase/);
    expect(text(true)).toMatch(/your team/);
    expect(text(true)).not.toMatch(/Chase/);
  });

  it('say nothing about a sprint where the race does not end in one', () => {
    expect(ride(new FirstLessons(lessonsDue(rookie)), 0, 60, { leftM: 1500, isSprintFinish: false })).toEqual([]);
  });

  it('are kept for the next race when they had no occasion, and gone for a rider who knows the game', () => {
    const second = lessonsDue({ totals: { races: 1 }, seenTips: ['radio', lessonTip('wind'), lessonTip('sprint')] });
    expect([...second]).toEqual(['shelter', 'place', 'break', 'climb']);
    expect(lessonsDue({ totals: { races: 1 }, seenTips: ['radio'] }).size).toBe(0);
    expect(lessonsDue({ totals: { races: 3 }, seenTips: [lessonTip('wind')] }).size).toBe(0);
  });
});

it('a message can stay long enough to be read', () => {
  const queue = new MessageQueue();
  queue.push('two sentences', 'radio', 0, 2, 10, 8);
  expect(queue.update(0)?.text).toBe('two sentences');
  expect(queue.update(7)?.text).toBe('two sentences');
  expect(queue.update(8.1)).toBeNull();
});
