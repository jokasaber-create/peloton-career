import { describe, expect, it } from 'vitest';
import { planAsphaltPaints, planDistanceBoards, planKomSmokeSpots } from '../routeMarkers';
import { SprintOrKomLine } from '../../types/game';

const SAMPLE_LINES: SprintOrKomLine[] = [
  { id: 'sp1', type: 'sprint', label: 'SPRINT', distKm: 1.5, points: [5, 3, 1] },
  { id: 'kom1', type: 'kom', label: 'KOM CAT 2', distKm: 3.0, points: [5, 3, 1] },
  { id: 'fl', type: 'flamme', label: '1 KM', distKm: 5.0, points: [] },
  { id: 'split', type: 'split', label: 'SPLIT', distKm: 2.2, points: [] },
];

describe('Iteration 79 — routeMarkers', () => {
  it('plans 5km..1km plus yellow 500M and red 200M finish boards in order', () => {
    const boards = planDistanceBoards(6000);
    expect(boards.map((b) => b.label)).toEqual(['5 KM', '4 KM', '3 KM', '2 KM', '1 KM', '500 M', '200 M']);

    const b1k = boards.find((b) => b.label === '1 KM')!;
    const b500 = boards.find((b) => b.label === '500 M')!;
    const b200 = boards.find((b) => b.label === '200 M')!;

    expect(b1k.isLastKm).toBe(true);
    expect(b1k.distM).toBe(5000);
    expect(b500.bgHex).toBe('#facc15');
    expect(b500.fgHex).toBe('#0f172a');
    expect(b500.distM).toBe(5500);
    expect(b200.bgHex).toBe('#dc2626');
    expect(b200.fgHex).toBe('#f8fafc');
    expect(b200.distM).toBe(5800);
  });

  it('skips boards too close to the start line on short stages', () => {
    const boards = planDistanceBoards(800);
    expect(boards.map((b) => b.label)).toEqual(['500 M', '200 M']);
  });

  it('plans stencilled asphalt 200M markings for sprint, KOM, and finish sorted by distance', () => {
    const paints = planAsphaltPaints(6000, SAMPLE_LINES, 1.0);
    expect(paints).toEqual([
      { label: 'SPRINT 200M', distM: 1300, fgHex: '#4ade80', kind: 'sprint' },
      { label: 'KOM 200M', distM: 2800, fgHex: '#f87171', kind: 'kom' },
      { label: 'FINISH 200M', distM: 5800, fgHex: '#facc15', kind: 'finish' },
    ]);
  });

  it('filters out KOM smoke spots outside safe course margins', () => {
    const lines: SprintOrKomLine[] = [
      { id: 'early', type: 'kom', label: 'EARLY', distKm: 0.1, points: [3] },
      { id: 'mid', type: 'kom', label: 'MID', distKm: 2.5, points: [5] },
      { id: 'late', type: 'kom', label: 'LATE', distKm: 5.8, points: [5] },
    ];
    expect(planKomSmokeSpots(lines, 1.0, 6000)).toEqual([2500]);
  });
});
