import { describe, expect, it } from 'vitest';
import { ABILITY_META, EQUIPMENT_CATALOG, FRAME_PAINTS, MAX_ABILITY } from '../../data/equipmentAndSkills';
import { careerStorage } from '../../storage/careerStorage';
import { AbilityKey, CareerState } from '../../types/game';
import { createInitialCareer, purchaseEquipment, upgradeAbility } from '../career';
import { CHALLENGES, payChallenges, viewChallenge } from '../challenges';
import { referenceTimes } from '../courseInsight';
import { computeAbilityMultipliers } from '../physiology';
import { buyPaint, frameColor, xpForNextLevel } from '../upgrades';

const base = (over: Partial<CareerState> = {}): CareerState => ({ ...createInitialCareer('Test Rider', 'DEN'), ...over });

describe('challenges', () => {
  it('pays each level once, and several at a time when a race passes them', () => {
    const c = base({ wins: 5 });
    const paid = payChallenges(c);
    expect(paid.steps).toEqual([{ id: 'wins', level: 1 }, { id: 'wins', level: 2 }]);
    expect(paid.career.skillPoints).toBe(c.skillPoints + 3 + 5);
    expect(payChallenges(paid.career).career).toBe(paid.career);
  });

  it('asks for more at every level and says how far there is', () => {
    for (const d of CHALLENGES) expect([...d.levels].sort((a, b) => a - b)).toEqual(d.levels);
    const front = CHALLENGES.find((d) => d.id === 'front')!;
    expect(viewChallenge(front, 25)).toMatchObject({ level: 2, target: 40, pct: 62.5 });
    expect(viewChallenge(front, 120)).toMatchObject({ level: 4, target: null, pct: 100 });
  });

  it('loads a career saved before there were challenges', () => {
    const old = JSON.parse(careerStorage.exportJson(base())).career;
    for (const k of ['challenges', 'framePaint', 'ownedPaints']) delete old[k];
    old.totals = { races: 3, workouts: 2, objectives: 1, workKj: 900, tours: 0, terrainTop10s: [] };
    const c = careerStorage.importJson(JSON.stringify(old));
    expect(c.challenges).toEqual({});
    expect(c.totals.frontKm).toBe(0);
    for (const d of CHALLENGES) expect(Number.isFinite(d.value(c))).toBe(true);
  });
});

describe('upgrades', () => {
  it('makes the rider better with every level, in smaller steps at the top', () => {
    const at = (l: number) => {
      const c = base();
      return referenceTimes(c.calibration, c.equipped, Object.fromEntries(ABILITY_META.map((m) => [m.key, l])) as Record<AbilityKey, number>).climbSec;
    };
    for (let l = 1; l < MAX_ABILITY; l++) expect(at(l + 1)).toBeLessThan(at(l));
    const climb = (l: number) => computeAbilityMultipliers({ ...base().abilities, climbingEfficiency: l }).climbPowerMult;
    expect(climb(5)).toBeCloseTo(1.1);
    expect(climb(8)).toBeCloseTo(1.1375);
    const full = base({ skillPoints: 999, abilities: { ...base().abilities, climbingEfficiency: MAX_ABILITY } });
    expect(upgradeAbility(full, 'climbingEfficiency')).toBe(full);
    expect(xpForNextLevel(7)).toBeGreaterThan(xpForNextLevel(1));
  });

  it('keeps prototypes the fastest thing in the shop', () => {
    const c = base({ cash: 1e6 });
    const time = (id: string) => {
      const t = referenceTimes(c.calibration, purchaseEquipment(c, id).equipped, c.abilities);
      return t.flatSec + t.climbSec;
    };
    for (const p of EQUIPMENT_CATALOG.filter((e) => e.tier === 5))
      for (const other of EQUIPMENT_CATALOG.filter((e) => e.slot === p.slot && e.tier < 5)) expect(time(p.id)).toBeLessThan(time(other.id));
  });

  it('sells a paint once and gives the standard finish back for nothing', () => {
    const red = FRAME_PAINTS[0];
    const poor = base({ cash: 10 });
    expect(buyPaint(poor, red.id)).toBe(poor);
    const painted = buyPaint(base({ cash: 1000 }), red.id);
    expect([painted.cash, frameColor(painted, '#000')]).toEqual([1000 - red.price, red.hex]);
    const again = buyPaint(buyPaint(painted, null), red.id);
    expect(again.cash).toBe(painted.cash);
  });
});
