import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE, FAN_GEAR, STYLE_ITEMS, STYLE_SLOTS } from '../../data/style';
import { PEOPLE_MESHES } from '../../renderer/peopleMeshes';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState } from '../../types/game';
import { createInitialCareer } from '../career';
import { CHALLENGES } from '../challenges';
import { buyFanGear, countFans, fanSupport, newInShop, wearStyle } from '../fans';

const base = (over: Partial<CareerState> = {}): CareerState => ({ ...createInitialCareer('Jonas Holm', 'DEN'), ...over });

describe('style shop', () => {
  it('sells once, wears for nothing afterwards and refuses what is too dear', () => {
    const poor = base({ cash: 10 });
    expect(wearStyle(poor, 'helmet', 'stripe')).toBe(poor);
    const c = wearStyle(base({ cash: 1000 }), 'helmet', 'stripe');
    expect([c.cash, c.style.helmet]).toEqual([650, 'stripe']);
    const back = wearStyle(wearStyle(c, 'helmet', 'plain'), 'helmet', 'stripe');
    expect([back.cash, back.style.helmet]).toEqual([650, 'stripe']);
  });

  it('keeps some things for riders who have earned them, and says when they are for sale', () => {
    const rich = base({ cash: 1e6 });
    expect(wearStyle(rich, 'helmet', 'gold')).toBe(rich);
    expect(wearStyle({ ...rich, challenges: { wins: 2 } }, 'helmet', 'gold').style.helmet).toBe('gold');
    expect(newInShop([{ id: 'wins', level: 2 }]).map((i) => i.id)).toEqual(['gold']);
    for (const i of STYLE_ITEMS) if (i.needs) expect(CHALLENGES.some((d) => d.id === i.needs!.challenge)).toBe(true);
    for (const { slot } of STYLE_SLOTS) expect(STYLE_ITEMS.find((i) => i.slot === slot)!.price).toBe(0);
  });

  it('loads older careers in the standard style and does not hand out what was never bought', () => {
    const old = JSON.parse(careerStorage.exportJson(base())).career;
    delete old.style;
    delete old.fanGear;
    expect(careerStorage.importJson(JSON.stringify(old)).style).toEqual(DEFAULT_STYLE);
    old.style = { ...DEFAULT_STYLE, helmet: 'gold', chain: 'gold' };
    old.ownedStyle = ['chain:gold'];
    expect(careerStorage.importJson(JSON.stringify(old)).style).toEqual({ ...DEFAULT_STYLE, chain: 'gold' });
  });
});

describe('fan club', () => {
  it('grows with the career and opens the gear step by step', () => {
    const c = base({ cash: 1e6 });
    expect(countFans({ ...c, reputation: 140, wins: 1, podiums: 3 })).toBeGreaterThan(countFans(c) + 1500);
    expect(buyFanGear(c, 'smoke')).toBe(c);
    const signs = buyFanGear(c, 'signs');
    expect(signs.fanGear).toEqual(['signs']);
    expect(buyFanGear(signs, 'signs')).toBe(signs);
    expect(FAN_GEAR.map((g) => g.fans)).toEqual([...FAN_GEAR.map((g) => g.fans)].sort((a, b) => a - b));
    expect(fanSupport(signs)).toMatchObject({ name: 'HOLM', gear: ['signs'] });
    expect(fanSupport({ ...c, reputation: 3900 }).share).toBeLessThanOrEqual(0.4);
    // Only a legend has more of the crowd to himself
    expect(fanSupport({ ...c, reputation: 99999 }).share).toBeLessThanOrEqual(0.5);
  });

  it('has an index that fits the model files, the close ones in a file of their own', () => {
    for (const [name, level] of Object.entries(PEOPLE_MESHES)) {
      const size = readFileSync(`public/assets/models/people${name === 'close' ? '-close' : ''}.bin`).byteLength;
      const end = Math.max(...Object.values(level).map((m) => m.arm + m.n));
      expect(end).toBeLessThanOrEqual(size);
      if (name !== 'near') expect(size - end).toBeLessThan(4);
    }
  });
});
