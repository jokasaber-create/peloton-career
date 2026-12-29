export const SEGMENT_BONUS_CASH = 60;
export const SEGMENT_PR_BONUS_CASH = 40;
export const SEGMENT_SESSION_CASH_CAP = 300;
const PR_DISPLAY_SEC = 8;

export interface FreeRideSegmentDef {
  id: string;
  stageId: string;
  name: string;
  kind: 'sprint' | 'kom';
  startFrac: number;
  endFrac: number;
}

export interface ResolvedFreeRideSegment extends FreeRideSegmentDef {
  startM: number;
  endM: number;
  lengthM: number;
}

export interface FreeRideSegmentHud {
  id: string;
  name: string;
  kind: 'sprint' | 'kom';
  state: 'active' | 'done';
  elapsedSec: number;
  distLeftM: number;
  avgWatts: number;
  prSec: number | null;
  deltaSec: number | null;
  isNewPr: boolean;
  bonusCash: number;
}

export interface FreeRideSegmentCompletion {
  segmentId: string;
  name: string;
  kind: 'sprint' | 'kom';
  timeSec: number;
  avgWatts: number;
  prSec: number | null;
  isNewPr: boolean;
  bonusCash: number;
}

/**
 * As shares of the full course: a Free Ride is always ridden at full length, so one best time per segment is enough.
 * A segment that moves to another piece of road gets a new id, because the old best time means nothing there.
 * The ride goes round 250 m before the end and comes back in at 350 m, so every segment has to lie between the two.
 */
export const FREE_RIDE_SEGMENTS: FreeRideSegmentDef[] = [
  {
    id: 'coastal-town-sprint',
    stageId: 'nordic-coastal-classic',
    name: 'Town-Sign Sprint',
    kind: 'sprint',
    startFrac: 0.24,
    endFrac: 0.38,
  },
  {
    id: 'coastal-dunes-flyer',
    stageId: 'nordic-coastal-classic',
    name: 'Dunes Road Sprint',
    kind: 'sprint',
    startFrac: 0.62,
    endFrac: 0.76,
  },
  {
    id: 'vejle-wall-kom',
    stageId: 'ardennes-vejle-hills',
    name: 'Forest Wall KOM',
    kind: 'kom',
    startFrac: 0.45,
    endFrac: 0.59,
  },
  {
    id: 'vejle-valley-sprint',
    stageId: 'ardennes-vejle-hills',
    name: 'Vejle Town-Sign Sprint',
    kind: 'sprint',
    startFrac: 0.76,
    endFrac: 0.84,
  },
  {
    id: 'alpe-dutch-corner-kom',
    stageId: 'tdf-alpe-dhuez',
    name: 'Dutch Corner KOM',
    kind: 'kom',
    startFrac: 0.25,
    endFrac: 0.53,
  },
  {
    id: 'alpe-summit-kom',
    stageId: 'tdf-alpe-dhuez',
    name: 'Alpe Summit KOM',
    kind: 'kom',
    startFrac: 0.65,
    endFrac: 0.90,
  },
  {
    id: 'boulevard-champions-sprint',
    stageId: 'tdf-boulevard-sprint',
    name: 'Avenue Sprint',
    kind: 'sprint',
    startFrac: 0.30,
    endFrac: 0.44,
  },
  {
    id: 'boulevard-arch-sprint',
    stageId: 'tdf-boulevard-sprint',
    name: 'Grand Arch Sprint',
    kind: 'sprint',
    startFrac: 0.66,
    endFrac: 0.80,
  },
  {
    id: 'mur-cherave-kom',
    stageId: 'mur-classic',
    name: 'Côte de Cherave KOM',
    kind: 'kom',
    startFrac: 0.7,
    endFrac: 0.77,
  },
  {
    id: 'pave-arenberg-sprint',
    stageId: 'pave-classic',
    name: 'Forest Cobbles Sprint',
    kind: 'sprint',
    startFrac: 0.56,
    endFrac: 0.72,
  },
  {
    id: 'siena-chapel-kom',
    stageId: 'white-roads',
    name: 'Chapel Ridge KOM',
    kind: 'kom',
    startFrac: 0.485,
    endFrac: 0.54,
  },
  {
    id: 'como-chapel-kom',
    stageId: 'autumn-lakes',
    name: 'Lake Como KOM',
    kind: 'kom',
    startFrac: 0.6,
    endFrac: 0.72,
  },
  {
    id: 'sierra-ridge-kom',
    stageId: 'sierra-summit',
    name: 'Sierra Ridge KOM',
    kind: 'kom',
    startFrac: 0.48,
    endFrac: 0.78,
  },
  {
    id: 'sunflower-sign-sprint',
    stageId: 'sunflower-sprint',
    name: 'Sunflower Sign Sprint',
    kind: 'sprint',
    startFrac: 0.58,
    endFrac: 0.76,
  },
  {
    id: 'provence-viaduct-sprint',
    stageId: 'provence-lavender',
    name: 'Viaduct Sprint',
    kind: 'sprint',
    startFrac: 0.40,
    endFrac: 0.56,
  },
  {
    id: 'ventoux-scree-kom',
    stageId: 'ventoux-giant',
    name: 'White Scree KOM',
    kind: 'kom',
    startFrac: 0.67,
    endFrac: 0.95,
  },
  {
    id: 'dolomites-upper-kom',
    stageId: 'dolomites-pass',
    name: 'Dolomite Spires KOM',
    kind: 'kom',
    startFrac: 0.52,
    endFrac: 0.88,
  },
  {
    id: 'highland-etive-kom',
    stageId: 'highland-lochs',
    name: 'Glen Etive KOM',
    kind: 'kom',
    startFrac: 0.215,
    endFrac: 0.33,
  },
  {
    id: 'flanders-paterberg-kom',
    stageId: 'flanders-bergs',
    name: 'Paterberg KOM',
    kind: 'kom',
    startFrac: 0.505,
    endFrac: 0.557,
  },
  {
    id: 'pyrenees-tourmalet-kom',
    stageId: 'pyrenees-tourmalet',
    name: 'Col du Tourmalet KOM',
    kind: 'kom',
    startFrac: 0.58,
    endFrac: 0.94,
  },
];

export function getSegmentsForCourse(stageId: string): FreeRideSegmentDef[] {
  return FREE_RIDE_SEGMENTS.filter((s) => s.stageId === stageId);
}

export function resolveCourseSegments(stageId: string, totalLengthM: number): ResolvedFreeRideSegment[] {
  if (!Number.isFinite(totalLengthM) || totalLengthM <= 200) return [];
  const defs = getSegmentsForCourse(stageId);
  return defs.map((d) => {
    const startM = Math.round(totalLengthM * d.startFrac);
    const endM = Math.round(totalLengthM * d.endFrac);
    return {
      ...d,
      startM,
      endM,
      lengthM: Math.max(50, endM - startM),
    };
  });
}

/**
 * Tracks live Free Ride Town-Sign Sprints and KOM segments with zero per-frame allocation
 * on steady ticks. Only allocates a completion object on the exact frame a segment finishes.
 */
export class FreeRideSegmentTracker {
  readonly segments: ResolvedFreeRideSegment[];
  private prs: Record<string, number>;
  private activeIdx = -1;
  private activeElapsedSec = 0;
  private activeWattSum = 0;
  private activeSamples = 0;
  private activeDistM = 0;
  private lastDistM: number | null = null;
  private sessionBonusCash = 0;
  private completions: FreeRideSegmentCompletion[] = [];
  private recentHud: FreeRideSegmentHud | null = null;
  private recentTimerSec = 0;

  constructor(stageId: string, totalLengthM: number, initialPrs?: Record<string, number>) {
    this.segments = resolveCourseSegments(stageId, totalLengthM);
    this.prs = initialPrs ? { ...initialPrs } : {};
  }

  onWrap(): void {
    this.activeIdx = -1;
    this.activeElapsedSec = 0;
    this.activeWattSum = 0;
    this.activeSamples = 0;
    this.lastDistM = null;
  }

  step(distanceM: number, watts: number, dtSec: number): FreeRideSegmentCompletion | null {
    const dt = Math.max(0, dtSec);
    if (this.recentTimerSec > 0) {
      this.recentTimerSec = Math.max(0, this.recentTimerSec - dt);
      if (this.recentTimerSec === 0) this.recentHud = null;
    }

    if (this.segments.length === 0) {
      this.lastDistM = distanceM;
      return null;
    }

    const prev = this.lastDistM;
    this.lastDistM = distanceM;
    this.activeDistM = distanceM;

    if (this.activeIdx < 0) {
      if (prev !== null && distanceM >= prev) {
        for (let i = 0; i < this.segments.length; i++) {
          const seg = this.segments[i];
          if (prev < seg.startM && distanceM >= seg.startM) {
            this.activeIdx = i;
            this.activeElapsedSec = dt;
            this.activeWattSum = Math.max(0, watts);
            this.activeSamples = 1;
            this.recentHud = null;
            this.recentTimerSec = 0;
            break;
          }
        }
      }
      return null;
    }

    const seg = this.segments[this.activeIdx];
    this.activeElapsedSec += dt;
    this.activeWattSum += Math.max(0, watts);
    this.activeSamples += 1;

    if (distanceM < seg.endM) return null;

    const timeSec = Number(this.activeElapsedSec.toFixed(1));
    const avgWatts = this.activeSamples > 0 ? Math.round(this.activeWattSum / this.activeSamples) : 0;
    const prevPr = typeof this.prs[seg.id] === 'number' && Number.isFinite(this.prs[seg.id]) ? this.prs[seg.id] : null;
    const isNewPr = prevPr === null || timeSec < prevPr - 0.05;
    if (isNewPr) this.prs[seg.id] = timeSec;

    const rawBonus = SEGMENT_BONUS_CASH + (isNewPr ? SEGMENT_PR_BONUS_CASH : 0);
    const room = Math.max(0, SEGMENT_SESSION_CASH_CAP - this.sessionBonusCash);
    const bonusCash = Math.min(rawBonus, room);
    this.sessionBonusCash += bonusCash;

    const deltaSec = prevPr !== null ? Number((timeSec - prevPr).toFixed(1)) : null;

    this.activeIdx = -1;
    this.activeElapsedSec = 0;
    this.activeWattSum = 0;
    this.activeSamples = 0;

    this.recentHud = {
      id: seg.id,
      name: seg.name,
      kind: seg.kind,
      state: 'done',
      elapsedSec: timeSec,
      distLeftM: 0,
      avgWatts,
      prSec: this.prs[seg.id] ?? timeSec,
      deltaSec,
      isNewPr,
      bonusCash,
    };
    this.recentTimerSec = PR_DISPLAY_SEC;

    const completion: FreeRideSegmentCompletion = {
      segmentId: seg.id,
      name: seg.name,
      kind: seg.kind,
      timeSec,
      avgWatts,
      prSec: prevPr,
      isNewPr,
      bonusCash,
    };
    this.completions.push(completion);
    return completion;
  }

  getHudSnapshot(): FreeRideSegmentHud | null {
    if (this.activeIdx >= 0) {
      const seg = this.segments[this.activeIdx];
      const pr = typeof this.prs[seg.id] === 'number' && Number.isFinite(this.prs[seg.id]) ? this.prs[seg.id] : null;
      const riddenM = Math.max(0, this.activeDistM - seg.startM);
      const progressFrac = Math.min(1, riddenM / Math.max(1, seg.lengthM));
      const deltaSec = pr !== null && progressFrac >= 0.08 ? Number((this.activeElapsedSec - pr * progressFrac).toFixed(1)) : null;
      return {
        id: seg.id,
        name: seg.name,
        kind: seg.kind,
        state: 'active',
        elapsedSec: this.activeElapsedSec,
        distLeftM: Math.max(0, Math.round(seg.endM - this.activeDistM)),
        avgWatts: this.activeSamples > 0 ? Math.round(this.activeWattSum / this.activeSamples) : 0,
        prSec: pr,
        deltaSec,
        isNewPr: false,
        bonusCash: 0,
      };
    }
    return this.recentHud;
  }

  getNextSegment(distanceM: number): { name: string; kind: 'sprint' | 'kom'; distToStartM: number } | null {
    if (this.activeIdx >= 0) return null;
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      if (seg.startM > distanceM) {
        return { name: seg.name, kind: seg.kind, distToStartM: Math.round(seg.startM - distanceM) };
      }
    }
    return null;
  }

  getActiveSegmentId(): string | null {
    return this.activeIdx >= 0 ? this.segments[this.activeIdx].id : null;
  }

  getSessionBonusCash(): number {
    return this.sessionBonusCash;
  }

  getSessionCompletions(): FreeRideSegmentCompletion[] {
    return [...this.completions];
  }

  getUpdatedPrs(): Record<string, number> {
    return { ...this.prs };
  }
}
