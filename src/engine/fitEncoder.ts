import { RecordedActivityData } from './activityRecorder';

/** Seconds between Unix epoch (1970-01-01) and Garmin FIT epoch (1989-12-31). */
export const FIT_EPOCH_UNIX_SEC = 631065600;

const CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401,
  0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
];

/** Exact Garmin FIT SDK nibble-table CRC-16. */
export function fitCrc16(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0;
  for (let i = start; i < end; i++) {
    const byte = bytes[i];
    let tmp = CRC_TABLE[crc & 0x0f];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[byte & 0x0f];

    tmp = CRC_TABLE[crc & 0x0f];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[(byte >> 4) & 0x0f];
  }
  return crc & 0xffff;
}

const BASE_ENUM = 0x00;
const BASE_UINT8 = 0x02;
const BASE_STRING = 0x07;
const BASE_SINT16 = 0x83;
const BASE_UINT16 = 0x84;
const BASE_SINT32 = 0x85;
const BASE_UINT32 = 0x86;
const BASE_UINT32Z = 0x8c;

const SEMICIRCLE_SCALE = 2147483648 / 180;

const toFitTime = (unixSec: number): number => Math.max(0, Math.round(unixSec) - FIT_EPOCH_UNIX_SEC);
const toSemicircles = (deg: number): number =>
  Math.max(-2147483648, Math.min(2147483647, Math.round(deg * SEMICIRCLE_SCALE)));
const encodeAltitude = (altM: number): number => Math.max(0, Math.round((altM + 500) * 5));
const encodeSpeed = (speedMs: number): number => Math.max(0, Math.round(speedMs * 1000));
const encodeDistance = (distM: number): number => Math.max(0, Math.round(distM * 100));
const encodeGrade = (gradePct: number): number =>
  Math.max(-32768, Math.min(32767, Math.round(gradePct * 100)));

interface FieldDef {
  num: number;
  size: number;
  type: number;
}

class ByteWriter {
  private buf: Uint8Array;
  private dv: DataView;
  pos = 0;

  constructor(initialCap = 8192) {
    this.buf = new Uint8Array(initialCap);
    this.dv = new DataView(this.buf.buffer);
  }

  private ensure(extra: number) {
    if (this.pos + extra <= this.buf.length) return;
    let nextCap = this.buf.length * 2;
    while (nextCap < this.pos + extra) nextCap *= 2;
    const next = new Uint8Array(nextCap);
    next.set(this.buf);
    this.buf = next;
    this.dv = new DataView(this.buf.buffer);
  }

  u8(v: number) {
    this.ensure(1);
    this.buf[this.pos++] = v & 0xff;
  }

  u16(v: number) {
    this.ensure(2);
    this.dv.setUint16(this.pos, v & 0xffff, true);
    this.pos += 2;
  }

  i16(v: number) {
    this.ensure(2);
    this.dv.setInt16(this.pos, Math.max(-32768, Math.min(32767, v | 0)), true);
    this.pos += 2;
  }

  u32(v: number) {
    this.ensure(4);
    this.dv.setUint32(this.pos, v >>> 0, true);
    this.pos += 4;
  }

  i32(v: number) {
    this.ensure(4);
    this.dv.setInt32(this.pos, v | 0, true);
    this.pos += 4;
  }

  str(value: string, fixedLen: number) {
    this.ensure(fixedLen);
    for (let i = 0; i < fixedLen; i++) {
      this.buf[this.pos++] = i < value.length ? value.charCodeAt(i) & 0x7f : 0;
    }
  }

  writeDef(localNum: number, globalNum: number, fields: FieldDef[]) {
    this.u8(0x40 | (localNum & 0x0f));
    this.u8(0); // reserved
    this.u8(0); // little-endian
    this.u16(globalNum);
    this.u8(fields.length);
    for (const f of fields) {
      this.u8(f.num);
      this.u8(f.size);
      this.u8(f.type);
    }
  }

  patchU16(offset: number, v: number) {
    this.dv.setUint16(offset, v & 0xffff, true);
  }

  patchU32(offset: number, v: number) {
    this.dv.setUint32(offset, v >>> 0, true);
  }

  toUint8Array(): Uint8Array {
    return this.buf.slice(0, this.pos);
  }
}

const FILE_ID_FIELDS: FieldDef[] = [
  { num: 0, size: 1, type: BASE_ENUM },     // type = 4 (activity)
  { num: 1, size: 2, type: BASE_UINT16 },   // manufacturer = 255 (development)
  { num: 2, size: 2, type: BASE_UINT16 },   // product = 1
  { num: 3, size: 4, type: BASE_UINT32Z },  // serial_number
  { num: 4, size: 4, type: BASE_UINT32 },   // time_created
  { num: 8, size: 16, type: BASE_STRING },  // product_name
];

const FILE_CREATOR_FIELDS: FieldDef[] = [
  { num: 0, size: 2, type: BASE_UINT16 }, // software_version
];

const EVENT_FIELDS: FieldDef[] = [
  { num: 253, size: 4, type: BASE_UINT32 }, // timestamp
  { num: 0, size: 1, type: BASE_ENUM },     // event (0 = timer)
  { num: 1, size: 1, type: BASE_ENUM },     // event_type (0 = start, 4 = stop_all)
  { num: 4, size: 1, type: BASE_UINT8 },    // event_group
];

const RECORD_FIELDS: FieldDef[] = [
  { num: 253, size: 4, type: BASE_UINT32 }, // timestamp
  { num: 0, size: 4, type: BASE_SINT32 },   // position_lat
  { num: 1, size: 4, type: BASE_SINT32 },   // position_long
  { num: 2, size: 2, type: BASE_UINT16 },   // altitude
  { num: 3, size: 1, type: BASE_UINT8 },    // heart_rate
  { num: 4, size: 1, type: BASE_UINT8 },    // cadence
  { num: 5, size: 4, type: BASE_UINT32 },   // distance
  { num: 6, size: 2, type: BASE_UINT16 },   // speed
  { num: 7, size: 2, type: BASE_UINT16 },   // power
  { num: 9, size: 2, type: BASE_SINT16 },   // grade
  { num: 73, size: 4, type: BASE_UINT32 },  // enhanced_speed
  { num: 78, size: 4, type: BASE_UINT32 },  // enhanced_altitude
];

const LAP_FIELDS: FieldDef[] = [
  { num: 254, size: 2, type: BASE_UINT16 }, // message_index
  { num: 253, size: 4, type: BASE_UINT32 }, // timestamp
  { num: 2, size: 4, type: BASE_UINT32 },   // start_time
  { num: 7, size: 4, type: BASE_UINT32 },   // total_elapsed_time
  { num: 8, size: 4, type: BASE_UINT32 },   // total_timer_time
  { num: 9, size: 4, type: BASE_UINT32 },   // total_distance
  { num: 13, size: 2, type: BASE_UINT16 },  // avg_speed
  { num: 14, size: 2, type: BASE_UINT16 },  // max_speed
  { num: 15, size: 1, type: BASE_UINT8 },   // avg_heart_rate
  { num: 16, size: 1, type: BASE_UINT8 },   // max_heart_rate
  { num: 17, size: 1, type: BASE_UINT8 },   // avg_cadence
  { num: 18, size: 1, type: BASE_UINT8 },   // max_cadence
  { num: 19, size: 2, type: BASE_UINT16 },  // avg_power
  { num: 20, size: 2, type: BASE_UINT16 },  // max_power
  { num: 21, size: 2, type: BASE_UINT16 },  // total_ascent
  { num: 22, size: 2, type: BASE_UINT16 },  // total_descent
  { num: 25, size: 1, type: BASE_ENUM },    // sport (2 = cycling)
  { num: 39, size: 1, type: BASE_ENUM },    // sub_sport (58 = virtual_activity)
  { num: 110, size: 4, type: BASE_UINT32 }, // enhanced_avg_speed
  { num: 111, size: 4, type: BASE_UINT32 }, // enhanced_max_speed
];

const SESSION_FIELDS: FieldDef[] = [
  { num: 254, size: 2, type: BASE_UINT16 }, // message_index
  { num: 253, size: 4, type: BASE_UINT32 }, // timestamp
  { num: 2, size: 4, type: BASE_UINT32 },   // start_time
  { num: 5, size: 1, type: BASE_ENUM },     // sport (2 = cycling)
  { num: 6, size: 1, type: BASE_ENUM },     // sub_sport (58 = virtual_activity)
  { num: 7, size: 4, type: BASE_UINT32 },   // total_elapsed_time
  { num: 8, size: 4, type: BASE_UINT32 },   // total_timer_time
  { num: 9, size: 4, type: BASE_UINT32 },   // total_distance
  { num: 11, size: 2, type: BASE_UINT16 },  // total_calories
  { num: 14, size: 2, type: BASE_UINT16 },  // avg_speed
  { num: 15, size: 2, type: BASE_UINT16 },  // max_speed
  { num: 16, size: 1, type: BASE_UINT8 },   // avg_heart_rate
  { num: 17, size: 1, type: BASE_UINT8 },   // max_heart_rate
  { num: 18, size: 1, type: BASE_UINT8 },   // avg_cadence
  { num: 19, size: 1, type: BASE_UINT8 },   // max_cadence
  { num: 20, size: 2, type: BASE_UINT16 },  // avg_power
  { num: 21, size: 2, type: BASE_UINT16 },  // max_power
  { num: 22, size: 2, type: BASE_UINT16 },  // total_ascent
  { num: 23, size: 2, type: BASE_UINT16 },  // total_descent
  { num: 25, size: 2, type: BASE_UINT16 },  // first_lap_index
  { num: 26, size: 2, type: BASE_UINT16 },  // num_laps
  { num: 34, size: 2, type: BASE_UINT16 },  // normalized_power
  { num: 35, size: 2, type: BASE_UINT16 },  // training_stress_score (scale 10)
  { num: 36, size: 2, type: BASE_UINT16 },  // intensity_factor (scale 1000)
  { num: 45, size: 2, type: BASE_UINT16 },  // threshold_power (W)
  { num: 48, size: 4, type: BASE_UINT32 },  // total_work (Joules)
  { num: 124, size: 4, type: BASE_UINT32 }, // enhanced_avg_speed
  { num: 125, size: 4, type: BASE_UINT32 }, // enhanced_max_speed
];

const ACTIVITY_FIELDS: FieldDef[] = [
  { num: 253, size: 4, type: BASE_UINT32 }, // timestamp
  { num: 0, size: 4, type: BASE_UINT32 },   // total_timer_time
  { num: 1, size: 2, type: BASE_UINT16 },   // num_sessions
  { num: 2, size: 1, type: BASE_ENUM },     // type (0 = manual)
  { num: 3, size: 1, type: BASE_ENUM },     // event (26 = activity)
  { num: 4, size: 1, type: BASE_ENUM },     // event_type (1 = stop)
  { num: 5, size: 4, type: BASE_UINT32 },   // local_timestamp
];

/** Encodes a recorded ride into a binary Garmin .FIT 2.0 virtual cycling activity. */
export function encodeFitActivity(
  data: RecordedActivityData,
  meta: { softwareVersion?: number; ftpW?: number } = {}
): Uint8Array {
  const w = new ByteWriter(Math.max(4096, data.sampleCount * 40 + 1024));

  // 14-byte FIT 2.0 header (dataSize and headerCrc patched at the end)
  w.u8(14);
  w.u8(0x20); // protocol 2.0
  w.u16(2132); // profile 21.32
  w.u32(0); // placeholder for dataSize (offset 4)
  w.str('.FIT', 4);
  w.u16(0); // placeholder for headerCrc (offset 12)

  const startUnixSec = data.sampleCount > 0 ? data.timestampsSec[0] : Math.floor(data.startedAtMs / 1000);
  const endUnixSec =
    data.sampleCount > 0
      ? Math.max(data.timestampsSec[data.sampleCount - 1], Math.floor(data.endedAtMs / 1000))
      : Math.max(startUnixSec, Math.floor(data.endedAtMs / 1000));
  const startFit = toFitTime(startUnixSec);
  const endFit = toFitTime(endUnixSec);

  // Local 0: file_id (global 0)
  w.writeDef(0, 0, FILE_ID_FIELDS);
  w.u8(0);
  w.u8(4); // activity
  w.u16(255); // development manufacturer
  w.u16(1); // product
  w.u32(100001); // serial_number
  w.u32(startFit);
  w.str('Peloton Career', 16);

  // Local 1: file_creator (global 49)
  w.writeDef(1, 49, FILE_CREATOR_FIELDS);
  w.u8(1);
  w.u16(meta.softwareVersion ?? 100);

  // Local 2: event (global 21) & Local 3: record (global 20)
  w.writeDef(2, 21, EVENT_FIELDS);
  w.writeDef(3, 20, RECORD_FIELDS);

  const emitTimerEvent = (unixSec: number, type: 'start' | 'stop') => {
    w.u8(2);
    w.u32(toFitTime(unixSec));
    w.u8(0); // timer
    w.u8(type === 'start' ? 0 : 4); // start / stop_all
    w.u8(0);
  };

  const events = [...data.timerEvents].sort((a, b) => a.timestampSec - b.timestampSec);
  let evIdx = 0;

  if (events.length === 0) {
    emitTimerEvent(startUnixSec, 'start');
  }

  for (let i = 0; i < data.sampleCount; i++) {
    const tsUnix = data.timestampsSec[i];
    while (
      evIdx < events.length &&
      (events[evIdx].type === 'start'
        ? events[evIdx].timestampSec <= tsUnix
        : events[evIdx].timestampSec < tsUnix)
    ) {
      emitTimerEvent(events[evIdx].timestampSec, events[evIdx].type);
      evIdx++;
    }

    const spdRaw = encodeSpeed(data.speedMs[i]);
    const altRaw = encodeAltitude(data.altitudeM[i]);
    const hr = data.hrBpm[i];
    const cad = data.cadenceRpm[i];

    w.u8(3);
    w.u32(toFitTime(tsUnix));
    w.i32(toSemicircles(data.lat[i]));
    w.i32(toSemicircles(data.lng[i]));
    w.u16(Math.min(0xfffe, altRaw));
    w.u8(hr > 0 ? Math.min(254, hr) : 0xff);
    w.u8(cad === 255 ? 0xff : Math.min(250, cad));
    w.u32(encodeDistance(data.distanceSeriesM[i]));
    w.u16(Math.min(0xfffe, spdRaw));
    w.u16(Math.min(0xfffe, data.powerW[i]));
    w.i16(encodeGrade(data.gradePct[i]));
    w.u32(spdRaw);
    w.u32(altRaw);
  }

  while (evIdx < events.length) {
    emitTimerEvent(events[evIdx].timestampSec, events[evIdx].type);
    evIdx++;
  }
  if (events.length === 0) {
    emitTimerEvent(endUnixSec, 'stop');
  }

  // Local 4: lap (global 19)
  const laps =
    data.laps.length > 0
      ? data.laps
      : [
          {
            label: 'Ride',
            startTimestampSec: startUnixSec,
            endTimestampSec: endUnixSec,
            elapsedSec: Math.max(1, data.elapsedSec),
            timerSec: Math.max(1, data.movingSec),
            distanceM: data.distanceM,
            avgSpeedMs: data.avgSpeedMs,
            maxSpeedMs: data.maxSpeedMs,
            avgWatts: data.avgWatts,
            maxWatts: data.maxWatts,
            avgHrBpm: data.avgHrBpm,
            maxHrBpm: data.maxHrBpm,
            avgCadenceRpm: data.avgCadenceRpm,
            maxCadenceRpm: data.maxCadenceRpm,
            ascentM: data.ascentM,
            descentM: data.descentM,
          },
        ];

  w.writeDef(4, 19, LAP_FIELDS);
  for (let i = 0; i < laps.length; i++) {
    const lap = laps[i];
    const lapAvgSpd = encodeSpeed(lap.avgSpeedMs);
    const lapMaxSpd = encodeSpeed(lap.maxSpeedMs);
    w.u8(4);
    w.u16(i);
    w.u32(toFitTime(lap.endTimestampSec));
    w.u32(toFitTime(lap.startTimestampSec));
    w.u32(Math.round(lap.elapsedSec * 1000));
    w.u32(Math.round(lap.timerSec * 1000));
    w.u32(encodeDistance(lap.distanceM));
    w.u16(Math.min(0xfffe, lapAvgSpd));
    w.u16(Math.min(0xfffe, lapMaxSpd));
    w.u8(lap.avgHrBpm > 0 ? Math.min(254, lap.avgHrBpm) : 0xff);
    w.u8(lap.maxHrBpm > 0 ? Math.min(254, lap.maxHrBpm) : 0xff);
    w.u8(lap.avgCadenceRpm > 0 ? Math.min(250, lap.avgCadenceRpm) : 0xff);
    w.u8(lap.maxCadenceRpm > 0 ? Math.min(250, lap.maxCadenceRpm) : 0xff);
    w.u16(Math.min(0xfffe, Math.round(lap.avgWatts)));
    w.u16(Math.min(0xfffe, Math.round(lap.maxWatts)));
    w.u16(Math.min(0xfffe, Math.round(lap.ascentM)));
    w.u16(Math.min(0xfffe, Math.round(lap.descentM)));
    w.u8(2); // cycling
    w.u8(58); // virtual_activity
    w.u32(lapAvgSpd);
    w.u32(lapMaxSpd);
  }

  // Local 5: session (global 18)
  const sessAvgSpd = encodeSpeed(data.avgSpeedMs);
  const sessMaxSpd = encodeSpeed(data.maxSpeedMs);
  const timerMs = Math.round(Math.max(1, data.movingSec) * 1000);
  const elapsedMs = Math.round(Math.max(1, data.elapsedSec) * 1000);

  w.writeDef(5, 18, SESSION_FIELDS);
  w.u8(5);
  w.u16(0);
  w.u32(endFit);
  w.u32(startFit);
  w.u8(2); // cycling
  w.u8(58); // virtual_activity
  w.u32(elapsedMs);
  w.u32(timerMs);
  w.u32(encodeDistance(data.distanceM));
  w.u16(Math.min(0xfffe, Math.round(data.workKj))); // ~1 kcal per kJ at ~24% cycling efficiency
  w.u16(Math.min(0xfffe, sessAvgSpd));
  w.u16(Math.min(0xfffe, sessMaxSpd));
  w.u8(data.avgHrBpm > 0 ? Math.min(254, Math.round(data.avgHrBpm)) : 0xff);
  w.u8(data.maxHrBpm > 0 ? Math.min(254, Math.round(data.maxHrBpm)) : 0xff);
  w.u8(data.avgCadenceRpm > 0 ? Math.min(250, Math.round(data.avgCadenceRpm)) : 0xff);
  w.u8(data.maxCadenceRpm > 0 ? Math.min(250, Math.round(data.maxCadenceRpm)) : 0xff);
  w.u16(Math.min(0xfffe, Math.round(data.avgWatts)));
  w.u16(Math.min(0xfffe, Math.round(data.maxWatts)));
  w.u16(Math.min(0xfffe, Math.round(data.ascentM)));
  w.u16(Math.min(0xfffe, Math.round(data.descentM)));
  w.u16(0); // first_lap_index
  w.u16(laps.length);
  const ftp = meta.ftpW ?? data.ftpW;
  const ftpOverridden = meta.ftpW !== undefined && meta.ftpW > 0 && meta.ftpW !== data.ftpW;
  const np = data.normalizedPowerW;
  const ifVal = !ftpOverridden && data.intensityFactor !== undefined
    ? data.intensityFactor
    : np !== null && ftp && ftp > 0
    ? np / ftp
    : undefined;
  const tssVal = !ftpOverridden && data.trainingStressScore !== undefined
    ? data.trainingStressScore
    : np !== null && ifVal !== undefined && ftp && ftp > 0 && data.movingSec > 0
    ? ((data.movingSec * np * ifVal) / (ftp * 3600)) * 100
    : undefined;
  w.u16(np !== null ? Math.min(0xfffe, Math.round(np)) : 0xffff);
  w.u16(tssVal !== undefined ? Math.min(0xfffe, Math.round(tssVal * 10)) : 0xffff);
  w.u16(ifVal !== undefined ? Math.min(0xfffe, Math.round(ifVal * 1000)) : 0xffff);
  w.u16(ftp && ftp > 0 ? Math.min(0xfffe, Math.round(ftp)) : 0xffff);
  w.u32(Math.round(data.workKj * 1000)); // total_work in Joules
  w.u32(sessAvgSpd);
  w.u32(sessMaxSpd);

  // Local 6: activity (global 34)
  const tzOffsetSec = -new Date(data.endedAtMs).getTimezoneOffset() * 60;
  w.writeDef(6, 34, ACTIVITY_FIELDS);
  w.u8(6);
  w.u32(endFit);
  w.u32(timerMs);
  w.u16(1); // num_sessions
  w.u8(0); // manual
  w.u8(26); // activity
  w.u8(1); // stop
  w.u32(endFit + tzOffsetSec);

  // Patch header dataSize + header CRC, then append file CRC-16
  const dataSize = w.pos - 14;
  w.patchU32(4, dataSize);
  const partial = w.toUint8Array();
  const headerCrc = fitCrc16(partial, 0, 12);
  w.patchU16(12, headerCrc);

  const beforeFileCrc = w.toUint8Array();
  const fileCrc = fitCrc16(beforeFileCrc, 0, beforeFileCrc.length);
  w.u16(fileCrc);

  return w.toUint8Array();
}
