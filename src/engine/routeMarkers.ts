import type { CourseSpline } from './CourseSpline';
import { SprintOrKomLine, StageDefinition } from '../types/game';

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

export interface SectorSignSpec {
  number: number;
  title: string;
  distM: number;
  lengthM: number;
  stars: number;
  isGravel: boolean;
}

export interface FeedZoneSpec {
  distM: number;
  lengthM: number;
}

export interface ClimbMarkerSpec {
  kind: 'km_post' | 'summit';
  distM: number;
  title: string;
  elevM: number;
  gradePct: number;
  kmToSummit?: number;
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

/**
 * Scans a course spline for cobbled/white-gravel sectors and returns entry signboards
 * with 1-5 star difficulty ratings based on length and steepest grade.
 */
export function planSectorSigns(spline: CourseSpline, isGravel: boolean): SectorSignSpec[] {
  const total = spline.totalLengthM;
  if (!Number.isFinite(total) || total < 200) return [];
  const out: SectorSignSpec[] = [];
  let inSector = false;
  let startM = 0;
  let maxGradePct = 0;
  const step = 25;

  for (let d = 0; d <= total; d += step) {
    const s = spline.sampleAtDistance(Math.min(d, total));
    const isRough = s.surface === 'cobbles';
    if (isRough && !inSector) {
      inSector = true;
      startM = d;
      maxGradePct = Math.max(0, s.gradePct);
    } else if (isRough && inSector) {
      if (s.gradePct > maxGradePct) maxGradePct = s.gradePct;
    } else if (!isRough && inSector) {
      const lengthM = d - startM;
      if (lengthM >= 40 && startM >= 60 && startM <= total - 60) {
        const stars = Math.max(1, Math.min(5, Math.round(lengthM / 180) + (maxGradePct >= 5 ? 1 : 0)));
        out.push({
          number: 0,
          title: isGravel ? 'WHITE ROAD' : 'PAVÉ SECTOR',
          distM: Math.max(40, startM - 25),
          lengthM: Math.round(lengthM),
          stars,
          isGravel,
        });
      }
      inSector = false;
    }
  }
  if (inSector) {
    const lengthM = total - startM;
    if (lengthM >= 40 && startM >= 60 && startM <= total - 60) {
      const stars = Math.max(1, Math.min(5, Math.round(lengthM / 180) + (maxGradePct >= 5 ? 1 : 0)));
      out.push({
        number: 0,
        title: isGravel ? 'WHITE ROAD' : 'PAVÉ SECTOR',
        distM: Math.max(40, startM - 25),
        lengthM: Math.round(lengthM),
        stars,
        isGravel,
      });
    }
  }
  // Counted down to the finish, like the sectors in the names of the road
  out.forEach((s, i) => (s.number = out.length - i));
  return out;
}

/** Places one classic mid-stage musette feed zone on road races >= 2.2 km. */
export function planFeedZone(totalLengthM: number, isRoadRace: boolean, isFreeRide: boolean): FeedZoneSpec | null {
  if (!isRoadRace || isFreeRide || !Number.isFinite(totalLengthM) || totalLengthM < 2200) return null;
  return { distM: Math.round(totalLengthM * 0.46), lengthM: 48 };
}

/**
 * Plans Grand Tour yellow-topped climb km-to-summit gradient posts (3/2/1 km)
 * and summit altitude boards for KOM crests and sustained uphill finishes.
 */
export function planClimbMarkers(stage: StageDefinition, spline: CourseSpline): ClimbMarkerSpec[] {
  const total = spline.totalLengthM;
  if (!Number.isFinite(total) || total < 600) return [];
  const scale = Math.max(0.01, spline.scaleFactor);

  const avgGradePct = (fromM: number, toM: number): number => {
    const d0 = Math.max(0, Math.min(total, fromM));
    const d1 = Math.max(0, Math.min(total, toM));
    if (d1 - d0 < 1) return 0;
    const y0 = spline.sampleAtDistance(d0).position.y;
    const y1 = spline.sampleAtDistance(d1).position.y;
    return ((y1 - y0) / (d1 - d0)) * 100;
  };
  const realElevM = (distM: number): number => {
    const d = Math.max(0, Math.min(total, distM));
    return Math.round(spline.sampleAtDistance(d).position.y / scale);
  };

  const crests: Array<{ distM: number; title: string }> = [];
  for (const line of stage.lines) {
    if (line.type !== 'kom') continue;
    const crestM = line.distKm * 1000 * scale;
    if (crestM >= 180 && crestM <= total - 80) {
      crests.push({ distM: crestM, title: line.label });
    }
  }
  const finishM = total - 20;
  const finishNearKom = crests.some((c) => Math.abs(c.distM - total) <= 350);
  const finishLastKm = avgGradePct(Math.max(0, total - 1000), total);
  if (!finishNearKom && (stage.biome === 'alpine' || finishLastKm >= 3.2)) {
    crests.push({ distM: finishM, title: stage.name });
  }
  crests.sort((a, b) => a.distM - b.distM);

  const out: ClimbMarkerSpec[] = [];
  const isClear = (distM: number): boolean => out.every((m) => Math.abs(m.distM - distM) >= 240);

  for (const crest of crests) {
    const summitDistM = Math.max(120, Math.round(crest.distM - 18));
    const crestGrade = Math.max(
      avgGradePct(Math.max(0, crest.distM - 500), crest.distM),
      avgGradePct(Math.max(0, crest.distM - 2000), crest.distM)
    );
    out.push({
      kind: 'summit',
      distM: summitDistM,
      title: crest.title,
      elevM: realElevM(crest.distM),
      gradePct: Math.max(0, Number(crestGrade.toFixed(1))),
    });
    for (const km of [3, 2, 1]) {
      const postDistM = Math.round(crest.distM - km * 1000);
      if (postDistM < 140 || postDistM > total - 160) continue;
      const segGrade = avgGradePct(postDistM, Math.min(crest.distM, postDistM + 1000));
      if (segGrade < 3.5 || !isClear(postDistM)) continue;
      out.push({
        kind: 'km_post',
        distM: postDistM,
        title: crest.title,
        elevM: realElevM(postDistM),
        gradePct: Number(segGrade.toFixed(1)),
        kmToSummit: km,
      });
    }
  }

  out.sort((a, b) => a.distM - b.distM);
  return out;
}
