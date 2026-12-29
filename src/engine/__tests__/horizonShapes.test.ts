import { describe, expect, it } from 'vitest';
import { massifHeight, spireShare } from '../../renderer/horizonShapes';
import { LAND_LOOKS } from '../../renderer/landscapeLooks';

const ROUND = Array.from({ length: 2000 }, (_, i) => (i / 2000) * Math.PI * 2);

describe('horizon shapes', () => {
  it('has one lone mountain above the low Provence hills', () => {
    const { layers } = LAND_LOOKS.provence.relief;
    const giant = layers.find((l) => l.massif)!;
    expect(layers.filter((l) => l.massif)).toHaveLength(1);
    expect(giant.massif!.heightM).toBeGreaterThan(giant.min + giant.amp);
    const heights = ROUND.map((a) => massifHeight(giant.massif!, a));
    expect(Math.max(...heights)).toBeGreaterThan(giant.massif!.heightM * 0.98);
    // Most of the horizon stays low
    expect(heights.filter((h) => h > 0).length / heights.length).toBeLessThan(0.25);
  });

  it('gives the Dolomites towers in groups, closing without a step round the ring', () => {
    const heights = ROUND.map((a) => spireShare(a, 1.3));
    expect(Math.max(...heights)).toBeGreaterThan(0.85);
    expect(Math.max(...heights)).toBeLessThanOrEqual(1);
    expect(heights.filter((h) => h < 0.1).length).toBeGreaterThan(200);
    expect(spireShare(0, 1.3)).toBeCloseTo(spireShare(Math.PI * 2, 1.3), 6);
  });
});
