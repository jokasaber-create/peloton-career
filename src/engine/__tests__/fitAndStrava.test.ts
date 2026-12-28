import { describe, expect, it } from 'vitest';
import { STAGES } from '../../data/stages';
import { buildFitFilename, pickActivitiesToEvict, RecordedActivity } from '../../storage/activityStorage';
import { ActivityRecorder, projectStageCoords } from '../activityRecorder';
import { encodeFitActivity, FIT_EPOCH_UNIX_SEC, fitCrc16 } from '../fitEncoder';
import { shouldAutoSyncActivity } from '../../integrations/strava';

interface ParsedField {
  num: number;
  size: number;
  type: number;
}

interface ParsedDef {
  globalNum: number;
  fields: ParsedField[];
}

interface ParsedMessage {
  globalNum: number;
  fields: Record<number, number | string>;
}

/** Strict binary Garmin .FIT 2.0 parser verifying header, CRCs, definitions, and data messages. */
function parseFit(bytes: Uint8Array): {
  headerSize: number;
  protocolVersion: number;
  profileVersion: number;
  dataSize: number;
  magic: string;
  headerCrcValid: boolean;
  fileCrcValid: boolean;
  messages: ParsedMessage[];
} {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerSize = bytes[0];
  const protocolVersion = bytes[1];
  const profileVersion = dv.getUint16(2, true);
  const dataSize = dv.getUint32(4, true);
  const magic = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  const headerCrcStored = dv.getUint16(12, true);
  const headerCrcCalc = fitCrc16(bytes, 0, 12);
  const fileCrcStored = dv.getUint16(headerSize + dataSize, true);
  const fileCrcCalc = fitCrc16(bytes, 0, headerSize + dataSize);

  const defs = new Map<number, ParsedDef>();
  const messages: ParsedMessage[] = [];
  let pos = headerSize;
  const end = headerSize + dataSize;

  while (pos < end) {
    const header = bytes[pos++];
    const isDef = (header & 0x40) !== 0;
    const localNum = header & 0x0f;
    if (isDef) {
      const reserved = bytes[pos++];
      const arch = bytes[pos++];
      expect(reserved).toBe(0);
      expect(arch).toBe(0);
      const globalNum = dv.getUint16(pos, true);
      pos += 2;
      const numFields = bytes[pos++];
      const fields: ParsedField[] = [];
      for (let i = 0; i < numFields; i++) {
        fields.push({ num: bytes[pos++], size: bytes[pos++], type: bytes[pos++] });
      }
      defs.set(localNum, { globalNum, fields });
    } else {
      const def = defs.get(localNum);
      if (!def) throw new Error(`Missing FIT definition for local message ${localNum}`);
      const fields: Record<number, number | string> = {};
      for (const f of def.fields) {
        if (f.type === 0x00 || f.type === 0x02) {
          fields[f.num] = dv.getUint8(pos);
        } else if (f.type === 0x83) {
          fields[f.num] = dv.getInt16(pos, true);
        } else if (f.type === 0x84) {
          fields[f.num] = dv.getUint16(pos, true);
        } else if (f.type === 0x85) {
          fields[f.num] = dv.getInt32(pos, true);
        } else if (f.type === 0x86 || f.type === 0x8c) {
          fields[f.num] = dv.getUint32(pos, true);
        } else if (f.type === 0x07) {
          let s = '';
          for (let j = 0; j < f.size; j++) {
            const c = bytes[pos + j];
            if (c === 0) break;
            s += String.fromCharCode(c);
          }
          fields[f.num] = s;
        }
        pos += f.size;
      }
      messages.push({ globalNum: def.globalNum, fields });
    }
  }

  expect(pos).toBe(end);
  expect(bytes.length).toBe(end + 2);

  return {
    headerSize,
    protocolVersion,
    profileVersion,
    dataSize,
    magic,
    headerCrcValid: headerCrcStored === headerCrcCalc,
    fileCrcValid: fileCrcStored === fileCrcCalc,
    messages,
  };
}

function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLng = (lng2 - lng1) * toRad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

describe('stage geographic anchors', () => {
  it('gives every stage valid real-world lat/lng coordinates', () => {
    expect(STAGES.length).toBeGreaterThanOrEqual(20);
    for (const stage of STAGES) {
      expect(stage.geo, `${stage.id} missing geo anchor`).toBeDefined();
      expect(stage.geo!.lat).toBeGreaterThanOrEqual(-90);
      expect(stage.geo!.lat).toBeLessThanOrEqual(90);
      expect(stage.geo!.lng).toBeGreaterThanOrEqual(-180);
      expect(stage.geo!.lng).toBeLessThanOrEqual(180);
    }
  });

  it('projects local route meters accurately along the anchor bearing', () => {
    const anchor = { lat: 57.7209, lng: 10.5839, bearingDeg: 90 }; // heading 0 (-Z) -> due East
    const start = projectStageCoords(anchor, 0, 0);
    const east1km = projectStageCoords(anchor, 0, -1000);
    expect(east1km.lat).toBeCloseTo(start.lat, 5);
    expect(east1km.lng).toBeGreaterThan(start.lng);
    expect(Math.abs(haversineM(start.lat, start.lng, east1km.lat, east1km.lng) - 1000)).toBeLessThan(5);
  });
});

describe('ActivityRecorder and Garmin .FIT 2.0 encoder', () => {
  it('records raw 1 Hz telemetry, keeps distance monotonic across road wraps, handles pauses, and encodes valid .FIT', () => {
    const anchor = STAGES[0].geo!;
    const initMs = Date.UTC(2026, 11, 24, 9, 59, 30); // e.g., asset load / clip-in wait 30s before moving
    const startMs = Date.UTC(2026, 11, 24, 10, 0, 0);
    const rec = new ActivityRecorder(anchor, initMs, 250);
    const dt = 1 / 60;
    let nowMs = startMs;

    // 45 seconds of riding, pausing at 20s for 12s, and wrapping z coordinate at 30s (workout loop)
    for (let sec = 0; sec < 45; sec++) {
      if (sec === 20) {
        rec.setPaused(true, nowMs);
        nowMs += 12000;
        rec.setPaused(false, nowMs);
      }
      if (sec === 25) {
        rec.markLap('Interval 1', nowMs, 310);
      }
      if (sec === 30) {
        rec.markWrap();
      }
      const rawWatts = sec < 30 ? 220 : 310;
      const cad = sec >= 40 ? 0 : 90; // Coasting after seeing cadence must record 0, NOT 255
      const hr = sec < 15 ? 0 : 155; // First 15s without HR to verify 0xFF invalid sentinel
      const z = sec < 30 ? -sec * 10 : -(sec - 30) * 10; // simulated loop reset
      const alt = sec < 30 ? 10 + sec * 0.4 : 2 + (sec - 30) * 0.4; // altitude jump on loop reset
      const targetW = sec < 25 ? 220 : 310;
      for (let tick = 0; tick < 60; tick++) {
        rec.tick(rawWatts, cad, hr, 10, sec * 0.5, alt, z, 2.5, dt, nowMs, targetW);
        nowMs += dt * 1000;
      }
    }

    const data = rec.finish(nowMs);
    expect(data.startedAtMs).toBe(startMs);
    expect(data.sampleCount).toBe(45);
    expect(data.movingSec).toBe(45);
    expect(data.elapsedSec).toBeGreaterThanOrEqual(57);
    expect(data.distanceM).toBeCloseTo(450, 0); // monotonic even after z wrapped
    expect(data.normalizedPowerW).not.toBeNull();
    expect(data.normalizedPowerW!).toBeGreaterThan(220);
    expect(data.normalizedPowerW!).toBeLessThanOrEqual(310);
    expect(data.ftpW).toBe(250);
    expect(data.intensityFactor).toBeDefined();
    expect(data.trainingStressScore).toBeDefined();
    expect(data.zoneSeconds.reduce((s, v) => s + v, 0)).toBe(data.sampleCount);
    expect(data.chartSeries.length).toBeGreaterThan(0);
    expect(data.chartSeries.length).toBeLessThanOrEqual(180);
    expect(data.laps.length).toBe(2);
    expect(data.laps[1].targetWatts).toBe(310);

    // Distance series strictly increases and markWrap keeps GPS + altitude continuous (< 30m step)
    for (let i = 1; i < data.sampleCount; i++) {
      expect(data.distanceSeriesM[i]).toBeGreaterThan(data.distanceSeriesM[i - 1]);
      expect(data.timestampsSec[i]).toBeGreaterThan(data.timestampsSec[i - 1]);
      expect(haversineM(data.lat[i - 1], data.lng[i - 1], data.lat[i], data.lng[i])).toBeLessThan(30);
      expect(Math.abs(data.altitudeM[i] - data.altitudeM[i - 1])).toBeLessThan(5);
    }

    // Encode and strictly decode binary .FIT
    const fitBytes = encodeFitActivity(data, { softwareVersion: 123, ftpW: 250 });
    const parsed = parseFit(fitBytes);

    expect(parsed.headerSize).toBe(14);
    expect(parsed.protocolVersion).toBe(0x20);
    expect(parsed.magic).toBe('.FIT');
    expect(parsed.headerCrcValid).toBe(true);
    expect(parsed.fileCrcValid).toBe(true);

    const fileId = parsed.messages.find((m) => m.globalNum === 0);
    expect(fileId?.fields[0]).toBe(4); // activity
    expect(fileId?.fields[8]).toBe('Peloton Career');

    const creator = parsed.messages.find((m) => m.globalNum === 49);
    expect(creator?.fields[0]).toBe(123);

    const events = parsed.messages.filter((m) => m.globalNum === 21);
    expect(events.length).toBe(4); // start, pause stop, resume start, final stop
    expect(events[0].fields[1]).toBe(0); // start
    expect(events[1].fields[1]).toBe(4); // stop_all
    expect(events[2].fields[1]).toBe(0); // start
    expect(events[3].fields[1]).toBe(4); // stop_all

    const records = parsed.messages.filter((m) => m.globalNum === 20);
    expect(records.length).toBe(45);
    expect(records[0].fields[3]).toBe(0xff); // no HR sentinel
    expect(records[0].fields[4]).toBe(90);   // cadence
    expect(records[0].fields[7]).toBe(220);  // raw watts
    expect(records[44].fields[3]).toBe(155); // HR present
    expect(records[44].fields[4]).toBe(0);   // coasting writes 0, not 0xFF
    expect(records[44].fields[7]).toBe(310); // raw watts

    // Check lat/lng semicircles round-trip within 1e-4 deg
    const scale = 180 / 2147483648;
    const decLat = (records[10].fields[0] as number) * scale;
    const decLng = (records[10].fields[1] as number) * scale;
    expect(Math.abs(decLat - data.lat[10])).toBeLessThan(1e-4);
    expect(Math.abs(decLng - data.lng[10])).toBeLessThan(1e-4);

    // Check timestamp epoch offset
    expect((records[0].fields[253] as number) + FIT_EPOCH_UNIX_SEC).toBe(data.timestampsSec[0]);

    const laps = parsed.messages.filter((m) => m.globalNum === 19);
    expect(laps.length).toBe(2);

    const sessions = parsed.messages.filter((m) => m.globalNum === 18);
    expect(sessions.length).toBe(1);
    expect(sessions[0].fields[5]).toBe(2);  // cycling
    expect(sessions[0].fields[6]).toBe(58); // virtual_activity
    expect(sessions[0].fields[34]).toBe(data.normalizedPowerW);
    expect(sessions[0].fields[35]).toBe(Math.round(data.trainingStressScore! * 10));
    expect(sessions[0].fields[36]).toBe(Math.round(data.intensityFactor! * 1000));
    expect(sessions[0].fields[45]).toBe(250); // threshold_power
    expect(sessions[0].fields[48]).toBe(Math.round(data.workKj * 1000));

    const activities = parsed.messages.filter((m) => m.globalNum === 34);
    expect(activities.length).toBe(1);
    expect(activities[0].fields[1]).toBe(1); // num_sessions
  });

  it('writes 0xFF cadence sentinel when no cadence sensor ever reported', () => {
    const rec = new ActivityRecorder(STAGES[0].geo!, Date.UTC(2026, 11, 24, 10, 0, 0));
    for (let i = 0; i < 60 * 3; i++) {
      rec.tick(180, 0, 0, 9, 0, 10, -i * 0.15, 0, 1 / 60, Date.UTC(2026, 11, 24, 10, 0, 0) + i * 16.67);
    }
    const data = rec.finish(Date.UTC(2026, 11, 24, 10, 0, 3));
    const parsed = parseFit(encodeFitActivity(data));
    const records = parsed.messages.filter((m) => m.globalNum === 20);
    expect(records[0].fields[4]).toBe(0xff);
  });

  it('builds descriptive .FIT filenames for workouts, power tests, and races', () => {
    const ts = Date.UTC(2026, 11, 24, 10, 0, 0);
    expect(buildFitFilename({ stageName: 'Vejle Hills', workoutName: 'Over-Unders 3x6', kind: 'workout', startedAtMs: ts })).toBe(
      'peloton-career-2026-12-24-over-unders-3x6.fit'
    );
    expect(buildFitFilename({ stageName: 'Nordic Coast', kind: 'calibration', startedAtMs: ts })).toBe(
      'peloton-career-2026-12-24-power-test.fit'
    );
    expect(buildFitFilename({ stageName: 'Col du Galibier', kind: 'race', startedAtMs: ts })).toBe(
      'peloton-career-2026-12-24-col-du-galibier.fit'
    );
  });
});

describe('Strava auto-sync gating', () => {
  const connected = {
    accessToken: 'tok',
    refreshToken: 'ref',
    autoSyncBle: true,
    autoSyncVirtual: false,
  };

  it('auto-syncs BLE rides >= 60s and blocks simulator rides by default', () => {
    expect(shouldAutoSyncActivity(connected, { source: 'ble', movingSec: 120 })).toBe(true);
    expect(shouldAutoSyncActivity(connected, { source: 'ble', movingSec: 45 })).toBe(false);
    expect(shouldAutoSyncActivity(connected, { source: 'virtual', movingSec: 120 })).toBe(false);
  });

  it('allows simulator auto-sync only when explicitly enabled, and never when disconnected', () => {
    expect(
      shouldAutoSyncActivity({ ...connected, autoSyncVirtual: true }, { source: 'virtual', movingSec: 120 })
    ).toBe(true);
    expect(
      shouldAutoSyncActivity(
        { accessToken: null, refreshToken: null, autoSyncBle: true, autoSyncVirtual: true },
        { source: 'ble', movingSec: 120 }
      )
    ).toBe(false);
  });
});

describe('FIT FTP override and activity eviction policy', () => {
  it('recomputes FIT session IF and TSS consistently when meta.ftpW overrides data.ftpW', () => {
    const startMs = Date.UTC(2026, 11, 24, 12, 0, 0);
    const rec = new ActivityRecorder(STAGES[0].geo!, startMs, 250);
    const dt = 1 / 60;
    let nowMs = startMs;
    for (let sec = 0; sec < 60; sec++) {
      for (let tick = 0; tick < 60; tick++) {
        rec.tick(280, 90, 160, 10, 0, 10, -sec * 10, 0, dt, nowMs);
        nowMs += dt * 1000;
      }
    }
    const data = rec.finish(nowMs);
    expect(data.ftpW).toBe(250);

    const parsed = parseFit(encodeFitActivity(data, { ftpW: 280 }));
    expect(parsed.headerCrcValid).toBe(true);
    expect(parsed.fileCrcValid).toBe(true);
    const session = parsed.messages.find((m) => m.globalNum === 18)!;
    const expectedIf = data.normalizedPowerW! / 280;
    const expectedTss = ((data.movingSec * data.normalizedPowerW! * expectedIf) / (280 * 3600)) * 100;
    expect(session.fields[45]).toBe(280);
    expect(session.fields[36]).toBe(Math.round(expectedIf * 1000));
    expect(session.fields[35]).toBe(Math.round(expectedTss * 10));
  });

  it('evicts oldest Strava-synced activities before unsynced or failed local .FIT files', () => {
    const baseMs = Date.UTC(2026, 11, 1, 8, 0, 0);
    const makeActivity = (id: string, offsetDays: number, stravaStatus: RecordedActivity['stravaStatus']): RecordedActivity => ({
      id,
      kind: 'race',
      title: id,
      description: '',
      stageId: STAGES[0].id,
      stageName: STAGES[0].name,
      startedAtMs: baseMs + offsetDays * 86_400_000,
      elapsedSec: 600,
      movingSec: 600,
      distanceM: 6000,
      elevationGainM: 50,
      avgWatts: 220,
      maxWatts: 500,
      workKj: 132,
      zoneSeconds: [0, 0, 600, 0, 0, 0],
      laps: [],
      chartSeries: [],
      source: 'ble',
      fitBytes: new Uint8Array([1]),
      stravaStatus,
    });

    const list: RecordedActivity[] = [
      makeActivity('old-unsynced', 0, 'unsynced'),
      makeActivity('old-failed', 1, 'failed'),
      makeActivity('old-synced', 2, 'synced'),
      makeActivity('mid-synced', 3, 'synced'),
    ];
    for (let i = 4; i < 32; i++) {
      list.push(makeActivity(`recent-${i}`, i, 'unsynced'));
    }

    const evicted = pickActivitiesToEvict(list, 30);
    expect(evicted.map((a) => a.id)).toEqual(['old-synced', 'mid-synced']);
  });
});
