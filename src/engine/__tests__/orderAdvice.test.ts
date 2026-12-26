import { describe, expect, it } from 'vitest';
import { adviseChase, adviseLeadout, adviseMoveUp, OrderAdviceInput, OrderAdvisor, playerSprintRating } from '../orderAdvice';

type Rider = OrderAdviceInput['riders'][number];
const rider = (name: string, o: Partial<Rider> & { sprint?: number } = {}): Rider => ({
  name, isPlayer: false, isTeammate: false, isStar: false, isSpent: false, finished: false, isBreakawayRider: false,
  distanceM: 5000, groupLabel: 'Peloton', staminaPct: 95, wPrimeJ: 20000, wPrimeMaxJ: 20000,
  ratings: { flat: 70, mountain: 70, hills: 70, sprint: o.sprint ?? 65, accel: 70, tt: 70, cobbles: 70, stamina: 70, recovery: 70 } as Rider['ratings'],
  ...o,
});
const mate = (name: string, o: Parameters<typeof rider>[1] = {}) => rider(name, { isTeammate: true, ...o });
const objective = (type: string) => ({ type, completed: false }) as OrderAdviceInput['objectives'][number];

const YOU = rider('Test Rider', { isPlayer: true });
const CREW = [mate('Marco Haller'), mate('Fabian Lienhard')];
const COQUARD = rider('Bryan Coquard', { sprint: 82 });
const AWAY = rider('Jonas Abrahamsen', { isBreakawayRider: true, distanceM: 5300 });

const input = (o: Partial<OrderAdviceInput> = {}): OrderAdviceInput => ({
  nowSec: 200, order: 'sit_in', role: 'free_role', tier: 'proteam', objectives: [], riders: [YOU, ...CREW, AWAY], playerM: 5000, leftM: 6000,
  isInBunch: true, isQuiet: true, isUrgent: false, breakGapSec: 22, closingSecPerKm: 0, isSprintFinish: true, sprintMult: 1, linePlace: 5, place: null, escortName: null,
  ...o,
});

describe('advice on Chase', () => {
  it('names the sprinter a catch would bring back', () => {
    expect(adviseChase(input({ riders: [YOU, ...CREW, AWAY, COQUARD] }))?.screen).toBe('Chase: catch likely, but Coquard is faster than you');
  });

  it('names the men it costs when nobody in the bunch is faster', () => {
    expect(adviseChase(input())?.screen).toBe('Chase: catch likely, and it costs Haller and Lienhard');
  });

  it('judges the catch by the gap, the road left and the legs of the team', () => {
    expect(adviseChase(input({ breakGapSec: 40 }))?.verdict).toContain('close');
    expect(adviseChase(input({ breakGapSec: 60 }))?.verdict).toBe('unlikely');
    const tired = [mate('Marco Haller', { staminaPct: 25 }), mate('Fabian Lienhard', { staminaPct: 25 })];
    expect(adviseChase(input({ riders: [YOU, ...tired, AWAY] }))?.verdict).toBe('unlikely');
    expect(adviseChase(input({ riders: [YOU, mate('Marco Haller', { isSpent: true }), AWAY] }))?.verdict).toBe('no legs');
  });

  it('lets a teammate in front go', () => {
    const riders = [YOU, ...CREW, mate('Matteo Trentin', { isBreakawayRider: true })];
    expect(adviseChase(input({ riders }))?.screen).toBe('Let it go: Trentin is in front');
    expect(adviseChase(input({ riders, objectives: [objective('chase_breakaway')] }))).toBeNull();
  });

  it('is silent while there is nothing to decide', () => {
    expect(adviseChase(input({ breakGapSec: null }))).toBeNull();
    expect(adviseChase(input({ closingSecPerKm: null }))).toBeNull();
    expect(adviseChase(input({ closingSecPerKm: 6 }))).toBeNull();
    expect(adviseChase(input({ breakGapSec: 5 }))).toBeNull();
    expect(adviseChase(input({ order: 'chase' }))).toBeNull();
    expect(adviseChase(input({ isInBunch: false }))).toBeNull();
    expect(adviseChase(input({ leftM: 1500 }))).toBeNull();
  });

  it('never argues with a job up the road, and helpers think of their captain', () => {
    expect(adviseChase(input({ role: 'breakaway' }))).toBeNull();
    expect(adviseChase(input({ objectives: [objective('join_attack')] }))).toBeNull();
    const riders = [YOU, ...CREW, AWAY, COQUARD, mate('Arvid de Kleijn', { isStar: true, sprint: 78 })];
    expect(adviseChase(input({ role: 'domestique', riders }))?.screen).toContain('Coquard is faster than de Kleijn');
    expect(adviseChase(input({ role: 'domestique' }))?.screen).toContain('it costs');
  });

  it('counts sprint skills', () => {
    expect(playerSprintRating('proteam', 1.1)).toBeGreaterThan(playerSprintRating('proteam', 1) + 4);
  });
});

describe('advice on Leadout and Move up', () => {
  it('counts the fresh men close by', () => {
    expect(adviseLeadout(input({ leftM: 1800 }))?.screen).toBe('Leadout: now is the time, Haller and Lienhard are close');
    expect(adviseLeadout(input({ leftM: 1800, riders: [YOU, CREW[0], mate('Far Away', { distanceM: 4800 })] }))?.verdict).toBe('thin');
    expect(adviseLeadout(input({ leftM: 1800, riders: [YOU, mate('Marco Haller', { wPrimeJ: 3000 })] }))?.verdict).toBe('none');
    expect(adviseLeadout(input({ leftM: 1800, role: 'domestique' }))).toBeNull();
    expect(adviseLeadout(input({ leftM: 1800, isSprintFinish: false }))).toBeNull();
  });

  it('offers help only to a rider who is too far back in time', () => {
    const far = { linePlace: 28, escortName: 'Haller', place: { kind: 'crosswind' as const, inM: 700 } };
    expect(adviseMoveUp(input(far))?.screen).toBe('Move up: crosswind in 700 m, Haller can take you');
    expect(adviseMoveUp(input({ ...far, linePlace: 8 }))).toBeNull();
    expect(adviseMoveUp(input({ ...far, escortName: null }))).toBeNull();
    expect(adviseMoveUp(input({ ...far, place: { kind: 'crosswind', inM: 300 } }))).toBeNull();
    expect(adviseMoveUp(input({ ...far, role: 'domestique', place: { kind: 'climb', inM: 600 } }))).toBeNull();
  });
});

describe('when the advice is given', () => {
  it('waits for a quiet moment, says it once, and only speaks again when the picture has changed', () => {
    const a = new OrderAdvisor();
    expect(a.update(input({ isQuiet: false }))).toBeNull();
    expect(a.update(input({ nowSec: 10 }))).toBeNull();
    expect(a.update(input({ nowSec: 201 }))?.verdict).toContain('likely');
    for (let s = 202; s < 500; s++) expect(a.update(input({ nowSec: s }))).toBeNull();
    expect(a.update(input({ nowSec: 500, breakGapSec: 60 }))?.verdict).toBe('unlikely');
    expect(a.update(input({ nowSec: 540 }))).toBeNull();
    expect(a.update(input({ nowSec: 580 }))?.verdict).toContain('likely');
  });

  it('gives the lead-out its moment, but never over an urgent cue', () => {
    const a = new OrderAdvisor();
    expect(a.update(input({ leftM: 1850, isUrgent: true }))).toBeNull();
    expect(a.update(input({ leftM: 1800, isQuiet: false }))?.kind).toBe('leadout');
    expect(a.update(input({ nowSec: 240, leftM: 1400 }))).toBeNull();
  });

  it('keeps every line short and free of dashes', () => {
    const lines = [
      adviseChase(input()), adviseChase(input({ breakGapSec: 60 })), adviseLeadout(input({ leftM: 1800 })), adviseLeadout(input({ leftM: 1800, riders: [YOU, CREW[0]] })),
    ];
    for (const l of lines) {
      expect(l!.screen.length).toBeLessThanOrEqual(75);
      expect(l!.screen + l!.spoken).not.toMatch(/[—–]/);
    }
  });
});
