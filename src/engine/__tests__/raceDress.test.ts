import { describe, expect, it } from 'vitest';
import { dressOf, flagFor } from '../../renderer/raceDress';
import { STAGES } from '../../data/stages';

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [16, 8, 0].map((s, i) => (((n >> s) & 255) / 255) ** 2.2 * [0.2126, 0.7152, 0.0722][i]).reduce((a, b) => a + b, 0);
};

describe('race dress', () => {
  it('gives the five races of a season five different finishes', () => {
    for (const tier of ['conti', 'pro', 'wt']) {
      const boards = [1, 2, 3, 4, 5].map((n) => dressOf({ id: `${tier}-${n}-any` }).board);
      expect(new Set(boards).size).toBe(5);
    }
  });

  it('is the same every time, and can be read on every board', () => {
    for (const s of STAGES) {
      const d = dressOf(s);
      expect(dressOf(s)).toEqual(d);
      for (const [cloth, ink] of [[d.board, d.boardInk], [d.board2, d.board2Ink]]) {
        const [a, b] = [lum(cloth), lum(ink)].sort((x, y) => y - x);
        expect((a + 0.05) / (b + 0.05), `${s.id} ${cloth} ${ink}`).toBeGreaterThan(3);
      }
    }
  });

  it('puts local flags along the road, and visitors between them', () => {
    expect(flagFor('fjord', 0.1, 0.9, 7)).toBe(1);
    expect(flagFor('riviera', 0.1, 0.9, 7)).toBe(4);
    expect(flagFor('fjord', 0.9, 0.99, 7)).toBe(6);
    expect(flagFor(undefined, 0, 0.5, 7)).toBe(3);
  });
});
