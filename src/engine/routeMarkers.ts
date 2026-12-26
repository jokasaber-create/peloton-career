import { SprintOrKomLine } from '../types/game';

export interface DistanceBoardSpec {
  label: string;
  distM: number;
  bgHex: string;
  fgHex: string;
  headerHex: string;
  sub: string;
  isLastKm?: boolean;
}

export interface AsphaltPaintSpec {
  label: string;
  distM: number;
  fgHex: string;
  kind: 'finish' | 'sprint' | 'kom';
}

/**
 * Plans crisp roadside countdown boards approaching the finish line:
 * - 5 KM .. 2 KM: dark slate header, white face, dark ink
 * - 1 KM: Flamme Rouge red header, white face, dark ink (also mounts the red 1 KM arch on road stages)
 * - 500 M: high-visibility yellow board
 * - 200 M: urgent red final-sprint board
 */
export function planDistanceBoards(totalLengthM: number): DistanceBoardSpec[] {
  if (!Number.isFinite(totalLengthM) || totalLengthM <= 0) return [];
  const raw: Array<{ backM: number; label: string; bgHex: string; fgHex: string; headerHex: string; sub: string; isLastKm?: boolean }> = [
    { backM: 5000, label: '5 KM', bgHex: '#f8fafc', fgHex: '#0f172a', headerHex: '#334155', sub: 'TO FINISH' },
    { backM: 4000, label: '4 KM', bgHex: '#f8fafc', fgHex: '#0f172a', headerHex: '#334155', sub: 'TO FINISH' },
    { backM: 3000, label: '3 KM', bgHex: '#f8fafc', fgHex: '#0f172a', headerHex: '#334155', sub: 'TO FINISH' },
    { backM: 2000, label: '2 KM', bgHex: '#f8fafc', fgHex: '#0f172a', headerHex: '#334155', sub: 'TO FINISH' },
    { backM: 1000, label: '1 KM', bgHex: '#f8fafc', fgHex: '#0f172a', headerHex: '#dc2626', sub: 'FLAMME ROUGE', isLastKm: true },
    { backM: 500, label: '500 M', bgHex: '#facc15', fgHex: '#0f172a', headerHex: '#0f172a', sub: 'FINAL 500M' },
    { backM: 200, label: '200 M', bgHex: '#dc2626', fgHex: '#f8fafc', headerHex: '#7f1d1d', sub: 'FINAL SPRINT' },
  ];
  const out: DistanceBoardSpec[] = [];
  for (const r of raw) {
    const distM = totalLengthM - r.backM;
    if (distM < 180) continue;
    out.push({
      label: r.label,
      distM,
      bgHex: r.bgHex,
      fgHex: r.fgHex,
      headerHex: r.headerHex,
      sub: r.sub,
      isLastKm: r.isLastKm,
    });
  }
  return out;
}

/**
 * Plans crisp stencilled asphalt warnings 200m before finish, intermediate sprint, and KOM lines.
 * Sorted ascending by course distance so world construction is deterministic.
 */
export function planAsphaltPaints(
  totalLengthM: number,
  lines: SprintOrKomLine[],
  scaleFactor: number
): AsphaltPaintSpec[] {
  if (!Number.isFinite(totalLengthM) || totalLengthM <= 0) return [];
  const out: AsphaltPaintSpec[] = [];
  const pushIfValid = (spec: AsphaltPaintSpec) => {
    if (spec.distM < 80 || spec.distM > totalLengthM - 40) return;
    out.push(spec);
  };

  for (const line of lines) {
    const lineDistM = line.distKm * 1000 * scaleFactor;
    if (line.type === 'sprint') {
      pushIfValid({ label: 'SPRINT 200M', distM: lineDistM - 200, fgHex: '#4ade80', kind: 'sprint' });
    } else if (line.type === 'kom') {
      pushIfValid({ label: 'KOM 200M', distM: lineDistM - 200, fgHex: '#f87171', kind: 'kom' });
    }
  }

  pushIfValid({ label: 'FINISH 200M', distM: totalLengthM - 200, fgHex: '#facc15', kind: 'finish' });
  out.sort((a, b) => a.distM - b.distM);
  return out;
}

/**
 * Returns scaled world distances (in metres) of KOM summits that sit safely clear of start/finish
 * so roadside flare smoke can fire on mountain crests too.
 */
export function planKomSmokeSpots(
  lines: SprintOrKomLine[],
  scaleFactor: number,
  totalLengthM: number
): number[] {
  if (!Number.isFinite(totalLengthM) || totalLengthM <= 0) return [];
  const out: number[] = [];
  for (const line of lines) {
    if (line.type !== 'kom') continue;
    const d = line.distKm * 1000 * scaleFactor;
    if (d < 260 || d > totalLengthM - 450) continue;
    out.push(d);
  }
  out.sort((a, b) => a - b);
  return out;
}
