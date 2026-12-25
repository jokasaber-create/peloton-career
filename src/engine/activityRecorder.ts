import { StageGeoAnchor } from '../types/game';

export const DEFAULT_GEO_ANCHOR: StageGeoAnchor = {
  lat: 55.7093,
  lng: 9.5357,
  bearingDeg: 0,
};

/**
 * Projects stage-local coordinates (xM = East, zM = -North when heading 0)
 * onto real-world WGS84 latitude/longitude using the stage's geographic anchor.
 */
export function projectStageCoords(
  anchor: StageGeoAnchor,
  xM: number,
  zM: number
): { lat: number; lng: number } {
  const eastM = xM;
  const northM = -zM;
  const bearingRad = (anchor.bearingDeg * Math.PI) / 180;
  const cosB = Math.cos(bearingRad);
  const sinB = Math.sin(bearingRad);
  const dEast = eastM * cosB + northM * sinB;
  const dNorth = -eastM * sinB + northM * cosB;
  const lat = anchor.lat + dNorth / 111320;
  const cosLat = Math.max(0.1, Math.cos((anchor.lat * Math.PI) / 180));
  const lng = anchor.lng + dEast / (111320 * cosLat);
  return { lat, lng };
}

export interface ActivityTimerEvent {
  timestampSec: number; // Unix seconds
  type: 'start' | 'stop';
}

export interface ActivityChartPoint {
  tSec: number;
  distM: number;
  watts: number;
  altM: number;
  hr?: number;
  targetW?: number;
}

export interface ActivityLap {
  label: string;
  startTimestampSec: number;
  endTimestampSec: number;
  elapsedSec: number;
  timerSec: number;
  distanceM: number;
  avgSpeedMs: number;
  maxSpeedMs: number;
  avgWatts: number;
  maxWatts: number;
  targetWatts?: number;
  avgHrBpm: number; // 0 if no HR samples
  maxHrBpm: number;
  avgCadenceRpm: number; // 0 if no cadence samples
  maxCadenceRpm: number;
  ascentM: number;
  descentM: number;
}

export interface RecordedActivityData {
  startedAtMs: number;
  endedAtMs: number;
  elapsedSec: number;
  movingSec: number;
  distanceM: number;
  ascentM: number;
  descentM: number;
  avgWatts: number;
  maxWatts: number;
  normalizedPowerW: number | null;
  ftpW?: number;
  intensityFactor?: number;
  trainingStressScore?: number;
  workKj: number;
  avgSpeedMs: number;
  maxSpeedMs: number;
  avgHrBpm: number;
  maxHrBpm: number;
  avgCadenceRpm: number;
  maxCadenceRpm: number;
  zoneSeconds: [number, number, number, number, number, number];
  chartSeries: ActivityChartPoint[];
  sampleCount: number;
  timestampsSec: Uint32Array;
  lat: Float64Array;
  lng: Float64Array;
  altitudeM: Float32Array;
  distanceSeriesM: Float32Array;
  speedMs: Float32Array;
  powerW: Uint16Array;
  cadenceRpm: Uint8Array;
  hrBpm: Uint8Array;
  gradePct: Float32Array;
  laps: ActivityLap[];
  timerEvents: ActivityTimerEvent[];
}

const INITIAL_CAP = 3600;
const ALT_DEADBAND_M = 0.5;
const MAX_CHART_POINTS = 180;

/**
 * Zero-GC 1 Hz ride recorder backed by growable TypedArrays.
 * Always stores RAW trainer watts (never game-boosted watts) so exported
 * .FIT files and Strava power curves stay honest.
 */
export class ActivityRecorder {
  private cap = INITIAL_CAP;
  private count = 0;

  private timestampsSec = new Uint32Array(INITIAL_CAP);
  private lat = new Float64Array(INITIAL_CAP);
  private lng = new Float64Array(INITIAL_CAP);
  private altitudeM = new Float32Array(INITIAL_CAP);
  private distanceSeriesM = new Float32Array(INITIAL_CAP);
  private speedMs = new Float32Array(INITIAL_CAP);
  private powerW = new Uint16Array(INITIAL_CAP);
  private targetPowerW = new Uint16Array(INITIAL_CAP);
  private cadenceRpm = new Uint8Array(INITIAL_CAP);
  private hrBpm = new Uint8Array(INITIAL_CAP);
  private gradePct = new Float32Array(INITIAL_CAP);

  private readonly anchor: StageGeoAnchor;
  private startedAtMs: number;
  private ftpW?: number;
  private isPaused = false;
  private hasStartedEvent = false;
  private finished = false;

  // Seamless coordinate/elevation offset across looped workout/calibration roads
  private coordOffsetX = 0;
  private coordOffsetZ = 0;
  private altOffsetM = 0;
  private lastRawX: number | null = null;
  private lastRawZ: number | null = null;
  private lastRawAlt: number | null = null;
  private pendingWrap = false;

  // 1-second accumulation bin
  private binSec = 0;
  private binPowerSum = 0;
  private binTargetSum = 0;
  private binCadenceSum = 0;
  private binCadenceSec = 0;
  private binHrSum = 0;
  private binHrSec = 0;
  private binSpeedSum = 0;
  private binAltSum = 0;
  private binGradeSum = 0;
  private binLastX = 0;
  private binLastZ = 0;
  private binLastNowMs = 0;

  // Overall monotonic aggregates
  private cumDistM = 0;
  private totalMovingSec = 0;
  private totalWorkJ = 0;
  private totalPowerSum = 0;
  private maxRawWatts = 0;
  private totalSpeedSum = 0;
  private maxSpeedMs = 0;
  private totalHrSum = 0;
  private totalHrSec = 0;
  private maxHrBpm = 0;
  private totalCadenceSum = 0;
  private totalCadenceSec = 0;
  private maxCadenceRpm = 0;
  private hasCadenceSource = false;
  private ascentM = 0;
  private descentM = 0;
  private refAltM: number | null = null;
  private lastSampleTimestampSec = 0;

  private readonly timerEvents: ActivityTimerEvent[] = [];
  private readonly lapMarks: Array<{
    label: string;
    sampleIdx: number;
    startTimeSec: number;
    endTimeSec: number;
    targetWatts?: number;
  }> = [];
  private currentLapLabel = 'Start';
  private currentLapTargetWatts?: number;
  private currentLapStartIdx = 0;
  private currentLapStartTimeSec: number;

  constructor(
    anchor: StageGeoAnchor = DEFAULT_GEO_ANCHOR,
    startedAtMs: number = Date.now(),
    ftpW?: number
  ) {
    this.anchor = anchor;
    this.startedAtMs = startedAtMs;
    this.ftpW = ftpW && ftpW > 0 ? Math.round(ftpW) : undefined;
    this.currentLapStartTimeSec = Math.floor(startedAtMs / 1000);
    this.lastSampleTimestampSec = this.currentLapStartTimeSec;
  }

  private grow() {
    const nextCap = this.cap * 2;
    const growU32 = (a: Uint32Array) => { const n = new Uint32Array(nextCap); n.set(a); return n; };
    const growF64 = (a: Float64Array) => { const n = new Float64Array(nextCap); n.set(a); return n; };
    const growF32 = (a: Float32Array) => { const n = new Float32Array(nextCap); n.set(a); return n; };
    const growU16 = (a: Uint16Array) => { const n = new Uint16Array(nextCap); n.set(a); return n; };
    const growU8 = (a: Uint8Array) => { const n = new Uint8Array(nextCap); n.set(a); return n; };
    this.timestampsSec = growU32(this.timestampsSec);
    this.lat = growF64(this.lat);
    this.lng = growF64(this.lng);
    this.altitudeM = growF32(this.altitudeM);
    this.distanceSeriesM = growF32(this.distanceSeriesM);
    this.speedMs = growF32(this.speedMs);
    this.powerW = growU16(this.powerW);
    this.targetPowerW = growU16(this.targetPowerW);
    this.cadenceRpm = growU8(this.cadenceRpm);
    this.hrBpm = growU8(this.hrBpm);
    this.gradePct = growF32(this.gradePct);
    this.cap = nextCap;
  }

  /** Metres ridden and climbed so far, the same numbers the finished activity gets. */
  get liveDistanceM(): number {
    return this.cumDistM;
  }

  get liveAscentM(): number {
    return this.ascentM;
  }

  /** Call right before wrapping a looped workout/calibration road so GPS & altitude stay continuous. */
  markWrap(): void {
    this.pendingWrap = true;
  }

  private ensureStartedEvent(nowMs: number) {
    if (this.hasStartedEvent) return;
    this.hasStartedEvent = true;
    this.startedAtMs = nowMs;
    const ts = Math.floor(nowMs / 1000);
    this.currentLapStartTimeSec = ts;
    this.lastSampleTimestampSec = ts;
    this.timerEvents.push({ timestampSec: ts, type: 'start' });
  }

  tick(
    rawWatts: number,
    cadenceRpm: number,
    hrBpm: number,
    speedMs: number,
    xM: number,
    altitudeM: number,
    zM: number,
    gradePct: number,
    dtSec: number,
    nowMs: number,
    targetWatts = 0
  ) {
    if (this.finished || this.isPaused || dtSec <= 0) return;
    this.ensureStartedEvent(nowMs);

    const w = Math.max(0, Math.min(3000, Number.isFinite(rawWatts) ? rawWatts : 0));
    const tw = Math.max(0, Math.min(3000, Number.isFinite(targetWatts) ? targetWatts : 0));
    const cad = cadenceRpm > 0 && Number.isFinite(cadenceRpm) ? Math.min(250, cadenceRpm) : 0;
    const hr = hrBpm > 0 && Number.isFinite(hrBpm) ? Math.min(240, hrBpm) : 0;
    const spd = Math.max(0, Number.isFinite(speedMs) ? speedMs : 0);
    const alt = Number.isFinite(altitudeM) ? altitudeM : 0;
    const grd = Number.isFinite(gradePct) ? Math.max(-35, Math.min(35, gradePct)) : 0;

    // Stitch coordinates & altitude continuously on looped workouts/tests (never emit multi-km GPS jumps)
    const isWrapJump =
      this.pendingWrap ||
      (this.lastRawX !== null && this.lastRawZ !== null && Math.hypot(xM - this.lastRawX, zM - this.lastRawZ) > 250);
    if (isWrapJump) {
      if (this.lastRawX !== null && this.lastRawZ !== null) {
        this.coordOffsetX += this.lastRawX - xM;
        this.coordOffsetZ += this.lastRawZ - zM;
      }
      if (this.lastRawAlt !== null) {
        this.altOffsetM += this.lastRawAlt - alt;
      }
      this.pendingWrap = false;
      this.refAltM = alt + this.altOffsetM;
    }
    this.lastRawX = xM;
    this.lastRawZ = zM;
    this.lastRawAlt = alt;

    const effX = xM + this.coordOffsetX;
    const effZ = zM + this.coordOffsetZ;
    const effAlt = alt + this.altOffsetM;

    this.cumDistM += spd * dtSec;
    this.totalMovingSec += dtSec;
    this.totalWorkJ += w * dtSec;
    this.totalPowerSum += w * dtSec;
    if (w > this.maxRawWatts) this.maxRawWatts = w;
    this.totalSpeedSum += spd * dtSec;
    if (spd > this.maxSpeedMs) this.maxSpeedMs = spd;

    if (hr > 0) {
      this.totalHrSum += hr * dtSec;
      this.totalHrSec += dtSec;
      if (hr > this.maxHrBpm) this.maxHrBpm = hr;
    }
    if (cad > 0) {
      this.hasCadenceSource = true;
      this.totalCadenceSum += cad * dtSec;
      this.totalCadenceSec += dtSec;
      if (cad > this.maxCadenceRpm) this.maxCadenceRpm = cad;
    }

    if (this.refAltM === null) {
      this.refAltM = effAlt;
    } else {
      const deltaAlt = effAlt - this.refAltM;
      if (deltaAlt >= ALT_DEADBAND_M) {
        this.ascentM += deltaAlt;
        this.refAltM = effAlt;
      } else if (deltaAlt <= -ALT_DEADBAND_M) {
        this.descentM += -deltaAlt;
        this.refAltM = effAlt;
      }
    }

    this.binSec += dtSec;
    this.binPowerSum += w * dtSec;
    this.binTargetSum += tw * dtSec;
    if (cad > 0) {
      this.binCadenceSum += cad * dtSec;
      this.binCadenceSec += dtSec;
    }
    if (hr > 0) {
      this.binHrSum += hr * dtSec;
      this.binHrSec += dtSec;
    }
    this.binSpeedSum += spd * dtSec;
    this.binAltSum += effAlt * dtSec;
    this.binGradeSum += grd * dtSec;
    this.binLastX = effX;
    this.binLastZ = effZ;
    this.binLastNowMs = nowMs;

    if (this.binSec >= 0.9999) {
      this.flushBin();
    }
  }

  private flushBin() {
    if (this.binSec <= 0) return;
    if (this.count >= this.cap) this.grow();
    const idx = this.count;
    const rawTs = Math.floor(this.binLastNowMs / 1000);
    const ts = idx > 0 ? Math.max(this.lastSampleTimestampSec + 1, rawTs) : rawTs;
    const coords = projectStageCoords(this.anchor, this.binLastX, this.binLastZ);

    this.timestampsSec[idx] = ts;
    this.lastSampleTimestampSec = ts;
    this.lat[idx] = coords.lat;
    this.lng[idx] = coords.lng;
    this.altitudeM[idx] = this.binAltSum / this.binSec;
    this.distanceSeriesM[idx] = this.cumDistM;
    this.speedMs[idx] = this.binSpeedSum / this.binSec;
    this.powerW[idx] = Math.round(this.binPowerSum / this.binSec);
    this.targetPowerW[idx] = Math.round(this.binTargetSum / this.binSec);
    this.cadenceRpm[idx] =
      this.binCadenceSec > 0
        ? Math.round(this.binCadenceSum / this.binCadenceSec)
        : this.hasCadenceSource
        ? 0
        : 255;
    this.hrBpm[idx] = this.binHrSec > 0 ? Math.round(this.binHrSum / this.binHrSec) : 0;
    this.gradePct[idx] = this.binGradeSum / this.binSec;

    this.count++;
    this.binSec = 0;
    this.binPowerSum = 0;
    this.binTargetSum = 0;
    this.binCadenceSum = 0;
    this.binCadenceSec = 0;
    this.binHrSum = 0;
    this.binHrSec = 0;
    this.binSpeedSum = 0;
    this.binAltSum = 0;
    this.binGradeSum = 0;
  }

  setPaused(paused: boolean, nowMs: number) {
    if (this.finished || paused === this.isPaused) return;
    this.isPaused = paused;
    if (!this.hasStartedEvent) return;
    const ts = Math.max(this.lastSampleTimestampSec, Math.floor(nowMs / 1000));
    this.timerEvents.push({ timestampSec: ts, type: paused ? 'stop' : 'start' });
  }

  markLap(label: string, nowMs: number, targetWatts?: number) {
    if (this.finished) return;
    const nextTarget = targetWatts !== undefined && targetWatts > 0 ? Math.round(targetWatts) : undefined;
    const endIdx = this.count;
    if (endIdx - this.currentLapStartIdx < 3) {
      this.currentLapLabel = label;
      this.currentLapTargetWatts = nextTarget;
      return;
    }
    const endTimeSec = Math.max(this.currentLapStartTimeSec + 1, Math.floor(nowMs / 1000));
    this.lapMarks.push({
      label: this.currentLapLabel,
      sampleIdx: endIdx,
      startTimeSec: this.currentLapStartTimeSec,
      endTimeSec,
      targetWatts: this.currentLapTargetWatts,
    });
    this.currentLapLabel = label;
    this.currentLapTargetWatts = nextTarget;
    this.currentLapStartIdx = endIdx;
    this.currentLapStartTimeSec = endTimeSec;
  }

  private buildLap(
    label: string,
    startIdx: number,
    endIdx: number,
    startTimeSec: number,
    endTimeSec: number,
    targetWatts?: number
  ): ActivityLap {
    const n = Math.max(0, endIdx - startIdx);
    const startDist = startIdx > 0 ? this.distanceSeriesM[startIdx - 1] : 0;
    const endDist = endIdx > 0 ? this.distanceSeriesM[endIdx - 1] : startDist;
    let pSum = 0;
    let pMax = 0;
    let tSum = 0;
    let tCount = 0;
    let sSum = 0;
    let sMax = 0;
    let hrSum = 0;
    let hrCount = 0;
    let hrMax = 0;
    let cadSum = 0;
    let cadCount = 0;
    let cadMax = 0;
    let asc = 0;
    let desc = 0;
    let prevAlt: number | null = startIdx > 0 ? this.altitudeM[startIdx - 1] : null;

    for (let i = startIdx; i < endIdx; i++) {
      const p = this.powerW[i];
      const tw = this.targetPowerW[i];
      const s = this.speedMs[i];
      const hr = this.hrBpm[i];
      const cad = this.cadenceRpm[i];
      const alt = this.altitudeM[i];
      pSum += p;
      if (p > pMax) pMax = p;
      if (tw > 0) {
        tSum += tw;
        tCount++;
      }
      sSum += s;
      if (s > sMax) sMax = s;
      if (hr > 0) {
        hrSum += hr;
        hrCount++;
        if (hr > hrMax) hrMax = hr;
      }
      if (cad !== 255 && cad > 0) {
        cadSum += cad;
        cadCount++;
        if (cad > cadMax) cadMax = cad;
      }
      if (prevAlt === null) {
        prevAlt = alt;
      } else {
        const d = alt - prevAlt;
        if (d >= ALT_DEADBAND_M) {
          asc += d;
          prevAlt = alt;
        } else if (d <= -ALT_DEADBAND_M) {
          desc += -d;
          prevAlt = alt;
        }
      }
    }

    const timerSec = Math.max(1, n);
    const elapsedSec = Math.max(timerSec, endTimeSec - startTimeSec);
    const avgTarget = tCount > 0 ? Math.round(tSum / tCount) : targetWatts;
    return {
      label,
      startTimestampSec: startTimeSec,
      endTimestampSec: Math.max(startTimeSec + timerSec, endTimeSec),
      elapsedSec,
      timerSec,
      distanceM: Math.max(0, endDist - startDist),
      avgSpeedMs: n > 0 ? sSum / n : 0,
      maxSpeedMs: sMax,
      avgWatts: n > 0 ? Math.round(pSum / n) : 0,
      maxWatts: pMax,
      targetWatts: avgTarget && avgTarget > 0 ? avgTarget : undefined,
      avgHrBpm: hrCount > 0 ? Math.round(hrSum / hrCount) : 0,
      maxHrBpm: hrMax,
      avgCadenceRpm: cadCount > 0 ? Math.round(cadSum / cadCount) : 0,
      maxCadenceRpm: cadMax,
      ascentM: asc,
      descentM: desc,
    };
  }

  private computeNormalizedPower(): number | null {
    const WINDOW = 30;
    if (this.count < WINDOW) return null;
    let rollingSum = 0;
    let fourthPowerSum = 0;
    let windows = 0;
    for (let i = 0; i < this.count; i++) {
      rollingSum += this.powerW[i];
      if (i >= WINDOW) rollingSum -= this.powerW[i - WINDOW];
      if (i >= WINDOW - 1) {
        const avg30 = rollingSum / WINDOW;
        fourthPowerSum += avg30 * avg30 * avg30 * avg30;
        windows++;
      }
    }
    if (windows === 0) return null;
    return Math.round(Math.pow(fourthPowerSum / windows, 0.25));
  }

  private computeZoneSeconds(ftpRef: number): [number, number, number, number, number, number] {
    const zones: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];
    const denom = Math.max(1, ftpRef);
    for (let i = 0; i < this.count; i++) {
      const pct = this.powerW[i] / denom;
      if (pct < 0.55) zones[0]++;
      else if (pct < 0.75) zones[1]++;
      else if (pct < 0.9) zones[2]++;
      else if (pct < 1.05) zones[3]++;
      else if (pct < 1.2) zones[4]++;
      else zones[5]++;
    }
    return zones;
  }

  private buildChartSeries(): ActivityChartPoint[] {
    const n = this.count;
    if (n === 0) return [];
    const bucket = Math.max(1, Math.ceil(n / MAX_CHART_POINTS));
    const series: ActivityChartPoint[] = [];
    for (let start = 0; start < n; start += bucket) {
      const end = Math.min(n, start + bucket);
      const len = end - start;
      let pSum = 0;
      let aSum = 0;
      let hrSum = 0;
      let hrCount = 0;
      let tSum = 0;
      let tCount = 0;
      for (let i = start; i < end; i++) {
        pSum += this.powerW[i];
        aSum += this.altitudeM[i];
        if (this.hrBpm[i] > 0) {
          hrSum += this.hrBpm[i];
          hrCount++;
        }
        if (this.targetPowerW[i] > 0) {
          tSum += this.targetPowerW[i];
          tCount++;
        }
      }
      const last = end - 1;
      const point: ActivityChartPoint = {
        tSec: last,
        distM: Math.round(this.distanceSeriesM[last]),
        watts: Math.round(pSum / len),
        altM: Math.round((aSum / len) * 10) / 10,
      };
      if (hrCount > 0) point.hr = Math.round(hrSum / hrCount);
      if (tCount > 0) point.targetW = Math.round(tSum / tCount);
      series.push(point);
    }
    return series;
  }

  finish(nowMs: number = Date.now(), ftpWOverride?: number): RecordedActivityData {
    if (!this.finished) {
      if (this.binSec >= 0.25) {
        this.flushBin();
      }
      this.finished = true;
      const endTs = Math.max(this.lastSampleTimestampSec, Math.floor(nowMs / 1000));
      if (this.hasStartedEvent) {
        const lastEv = this.timerEvents[this.timerEvents.length - 1];
        if (!lastEv || lastEv.type !== 'stop') {
          this.timerEvents.push({ timestampSec: endTs, type: 'stop' });
        }
      }
    }
    return this.summary(nowMs, ftpWOverride);
  }

  /** The ride so far, complete in itself, while the recording goes on. */
  snapshot(nowMs: number = Date.now()): RecordedActivityData {
    const soFar = this.summary(nowMs);
    if (this.hasStartedEvent && soFar.timerEvents[soFar.timerEvents.length - 1]?.type !== 'stop') {
      soFar.timerEvents.push({ timestampSec: Math.max(this.lastSampleTimestampSec, Math.floor(nowMs / 1000)), type: 'stop' });
    }
    return soFar;
  }

  private summary(nowMs: number, ftpWOverride?: number): RecordedActivityData {
    const n = this.count;
    const endedAtMs = Math.max(this.startedAtMs, nowMs);
    const endTimeSec = Math.max(this.lastSampleTimestampSec, Math.floor(endedAtMs / 1000));
    const movingSec = Math.max(0, Math.round(this.totalMovingSec));
    const elapsedSec = Math.max(movingSec, Math.round((endedAtMs - this.startedAtMs) / 1000));
    const ftp = ftpWOverride && ftpWOverride > 0 ? Math.round(ftpWOverride) : this.ftpW;
    const np = this.computeNormalizedPower();
    const intensityFactor =
      np !== null && ftp && ftp > 0 ? Math.round((np / ftp) * 1000) / 1000 : undefined;
    const trainingStressScore =
      np !== null && intensityFactor !== undefined && ftp && ftp > 0 && movingSec > 0
        ? Math.round((((movingSec * np * (np / ftp)) / (ftp * 3600)) * 100) * 10) / 10
        : undefined;

    const laps: ActivityLap[] = [];
    let lapStartIdx = 0;
    for (const mark of this.lapMarks) {
      if (mark.sampleIdx > lapStartIdx) {
        laps.push(
          this.buildLap(
            mark.label,
            lapStartIdx,
            mark.sampleIdx,
            mark.startTimeSec,
            mark.endTimeSec,
            mark.targetWatts
          )
        );
        lapStartIdx = mark.sampleIdx;
      }
    }
    if (n > lapStartIdx) {
      laps.push(
        this.buildLap(
          this.currentLapLabel,
          lapStartIdx,
          n,
          this.currentLapStartTimeSec,
          endTimeSec,
          this.currentLapTargetWatts
        )
      );
    }

    return {
      startedAtMs: this.startedAtMs,
      endedAtMs,
      elapsedSec,
      movingSec,
      distanceM: this.cumDistM,
      ascentM: this.ascentM,
      descentM: this.descentM,
      avgWatts: this.totalMovingSec > 0 ? Math.round(this.totalPowerSum / this.totalMovingSec) : 0,
      maxWatts: Math.round(this.maxRawWatts),
      normalizedPowerW: np,
      ftpW: ftp,
      intensityFactor,
      trainingStressScore,
      workKj: this.totalWorkJ / 1000,
      avgSpeedMs: this.totalMovingSec > 0 ? this.totalSpeedSum / this.totalMovingSec : 0,
      maxSpeedMs: this.maxSpeedMs,
      avgHrBpm: this.totalHrSec > 0 ? Math.round(this.totalHrSum / this.totalHrSec) : 0,
      maxHrBpm: Math.round(this.maxHrBpm),
      avgCadenceRpm: this.totalCadenceSec > 0 ? Math.round(this.totalCadenceSum / this.totalCadenceSec) : 0,
      maxCadenceRpm: Math.round(this.maxCadenceRpm),
      zoneSeconds: this.computeZoneSeconds(ftp ?? 250),
      chartSeries: this.buildChartSeries(),
      sampleCount: n,
      timestampsSec: this.timestampsSec.slice(0, n),
      lat: this.lat.slice(0, n),
      lng: this.lng.slice(0, n),
      altitudeM: this.altitudeM.slice(0, n),
      distanceSeriesM: this.distanceSeriesM.slice(0, n),
      speedMs: this.speedMs.slice(0, n),
      powerW: this.powerW.slice(0, n),
      cadenceRpm: this.cadenceRpm.slice(0, n),
      hrBpm: this.hrBpm.slice(0, n),
      gradePct: this.gradePct.slice(0, n),
      laps,
      timerEvents: [...this.timerEvents],
    };
  }
}
