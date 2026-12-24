import { BleFrameLog } from '../types/game';

export const BLE_UUIDS = {
  FTMS_SERVICE: 0x1826,
  FTMS_INDOOR_BIKE_DATA: 0x2ad2,
  FTMS_CONTROL_POINT: 0x2ad9,
  CPS_SERVICE: 0x1818,
  CPS_MEASUREMENT: 0x2a63,
  HRS_SERVICE: 0x180d,
  HRS_MEASUREMENT: 0x2a37,
};

export interface ParsedBikeData {
  speedKmh?: number;
  cadenceRpm?: number;
  powerW?: number;
  hrBpm?: number;
}

export function toHex(bytes: Uint8Array | DataView): string {
  const arr = bytes instanceof DataView
    ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    : bytes;
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');
}

/**
 * Pure parser for Bluetooth FTMS Indoor Bike Data characteristic (0x2AD2).
 */
export function parseFtmsIndoorBikeData(dv: DataView): ParsedBikeData {
  const result: ParsedBikeData = {};
  if (dv.byteLength < 2) return result;
  const flags = dv.getUint16(0, true);
  let offset = 2;

  // Bit 0 == 0 means Instantaneous Speed IS present (inverted flag in FTMS spec!)
  if ((flags & (1 << 0)) === 0 && offset + 2 <= dv.byteLength) {
    result.speedKmh = dv.getUint16(offset, true) / 100;
    offset += 2;
  }
  // Bit 1: Average Speed
  if ((flags & (1 << 1)) !== 0) offset += 2;
  // Bit 2: Instantaneous Cadence (uint16, 0.5 rpm resolution)
  if ((flags & (1 << 2)) !== 0 && offset + 2 <= dv.byteLength) {
    result.cadenceRpm = dv.getUint16(offset, true) * 0.5;
    offset += 2;
  }
  // Bit 3: Average Cadence
  if ((flags & (1 << 3)) !== 0) offset += 2;
  // Bit 4: Total Distance (uint24)
  if ((flags & (1 << 4)) !== 0) offset += 3;
  // Bit 5: Resistance Level (sint16)
  if ((flags & (1 << 5)) !== 0) offset += 2;
  // Bit 6: Instantaneous Power (sint16, W)
  if ((flags & (1 << 6)) !== 0 && offset + 2 <= dv.byteLength) {
    result.powerW = Math.max(0, dv.getInt16(offset, true));
    offset += 2;
  }
  // Bit 7: Average Power
  if ((flags & (1 << 7)) !== 0) offset += 2;
  // Bit 8: Expended Energy (uint16 + uint16 + uint8 = 5 bytes)
  if ((flags & (1 << 8)) !== 0) offset += 5;
  // Bit 9: Heart Rate (uint8)
  if ((flags & (1 << 9)) !== 0 && offset + 1 <= dv.byteLength) {
    result.hrBpm = dv.getUint8(offset);
  }
  return result;
}

/**
 * Pure parser for Cycling Power Measurement characteristic (0x2A63).
 */
export function parseCyclingPowerMeasurement(
  dv: DataView,
  prevCrank?: { revs: number; time: number }
): { powerW: number; cadenceRpm?: number; crank?: { revs: number; time: number } } {
  if (dv.byteLength < 4) return { powerW: 0 };
  const flags = dv.getUint16(0, true);
  const powerW = Math.max(0, dv.getInt16(2, true));
  let offset = 4;

  if (flags & (1 << 0)) offset += 1; // Pedal Power Balance
  if (flags & (1 << 2)) offset += 2; // Accumulated Torque
  if (flags & (1 << 4)) offset += 6; // Wheel Revolution Data

  let cadenceRpm: number | undefined;
  let crank = prevCrank;
  if ((flags & (1 << 5)) !== 0 && offset + 4 <= dv.byteLength) {
    const revs = dv.getUint16(offset, true);
    const time = dv.getUint16(offset + 2, true); // 1/1024 s
    if (prevCrank) {
      const dRev = (revs - prevCrank.revs + 65536) % 65536;
      const dTime = (time - prevCrank.time + 65536) % 65536;
      if (dTime > 0 && dRev > 0 && dRev < 20) {
        cadenceRpm = Math.round((dRev / (dTime / 1024)) * 60);
      }
    }
    crank = { revs, time };
  }
  return { powerW, cadenceRpm, crank };
}

/**
 * Pure parser for Heart Rate Measurement characteristic (0x2A37).
 */
export function parseHeartRateMeasurement(dv: DataView): number {
  if (dv.byteLength < 2) return 0;
  const flags = dv.getUint8(0);
  const is16Bit = (flags & 0x01) !== 0;
  if (is16Bit && dv.byteLength >= 3) return dv.getUint16(1, true);
  return dv.getUint8(1);
}

/**
 * Encodes FTMS Control Point opcode 0x11: Set Indoor Bike Simulation Parameters.
 * windSpeedMs: 0.001 m/s (sint16), gradePct: 0.01% (sint16), crr: 0.0001 (uint8), cw: 0.01 kg/m (uint8)
 */
export function encodeFtmsSimParameters(
  gradePct: number,
  windSpeedMs = 0,
  crr = 0.004,
  cw = 0.42
): Uint8Array {
  const buf = new ArrayBuffer(7);
  const dv = new DataView(buf);
  dv.setUint8(0, 0x11);
  dv.setInt16(1, Math.round(Math.max(-32, Math.min(32, windSpeedMs)) * 1000), true);
  dv.setInt16(3, Math.round(Math.max(-20, Math.min(20, gradePct)) * 100), true);
  dv.setUint8(5, Math.max(0, Math.min(255, Math.round(crr * 10000))));
  dv.setUint8(6, Math.max(0, Math.min(255, Math.round(cw * 100))));
  return new Uint8Array(buf);
}

/**
 * Encodes FTMS Control Point opcode 0x05: Set Target Power (ERG mode, watts sint16).
 */
export function encodeFtmsTargetPower(watts: number): Uint8Array {
  const buf = new ArrayBuffer(3);
  const dv = new DataView(buf);
  dv.setUint8(0, 0x05);
  dv.setInt16(1, Math.max(0, Math.min(2000, Math.round(watts))), true);
  return new Uint8Array(buf);
}

export function encodeFtmsRequestControl(): Uint8Array {
  return new Uint8Array([0x00]);
}

export function encodeFtmsStart(): Uint8Array {
  return new Uint8Array([0x07]);
}

// Minimal Web Bluetooth typing shim so TS compiles cleanly everywhere
interface BleRemoteCharacteristic {
  addEventListener: (event: string, cb: (ev: Event) => void) => void;
  startNotifications: () => Promise<BleRemoteCharacteristic>;
  writeValue: (data: BufferSource) => Promise<void>;
  writeValueWithResponse?: (data: BufferSource) => Promise<void>;
  value?: DataView;
}
interface BleRemoteService {
  getCharacteristic: (uuid: number) => Promise<BleRemoteCharacteristic>;
}
interface BleDevice {
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<{ getPrimaryService: (uuid: number) => Promise<BleRemoteService> }>;
    disconnect: () => void;
  };
  addEventListener: (event: string, cb: () => void) => void;
}

/** Reads a control point answer: 0x80, the request it answers, and the result code. */
export function parseFtmsControlResponse(dv: DataView): { opcode: number; ok: boolean; lostControl: boolean } | null {
  if (dv.byteLength < 3 || dv.getUint8(0) !== 0x80) return null;
  const result = dv.getUint8(2);
  return { opcode: dv.getUint8(1), ok: result === 0x01, lostControl: result === 0x05 };
}

/** Grade to send for a road grade: scaled by the rider's setting, with descents halved so the pedals keep some resistance. */
export function trainerGrade(roadGradePct: number, difficultyPct: number): number {
  const g = roadGradePct * Math.max(0, Math.min(1, difficultyPct / 100));
  return g < 0 ? g * 0.5 : g;
}

/** A trainer that says nothing for this long is not being pedalled, or is gone. */
const STALE_POWER_MS = 3000;
const STALE_CADENCE_MS = 2500;
const STALE_HR_MS = 6000;
const RECONNECT_DELAYS_MS = [500, 1500, 3000, 5000, 8000, 10000, 15000, 20000];
/** Steepest change per message, so the resistance swells into a climb instead of hitting a wall. */
const MAX_GRADE_STEP_PCT = 1.2;

export type TrainerLink = 'none' | 'connected' | 'reconnecting';

export class BleTrainerManager {
  connectedTrainerName: string | null = null;
  connectedHrName: string | null = null;
  hasControlPoint = false;
  /** `reconnecting` while a trainer the rider chose has dropped out and is being called back. */
  link: TrainerLink = 'none';
  logs: BleFrameLog[] = [];

  private rawPowerW = 0;
  private rawCadenceRpm = 0;
  private trainerHrBpm = 0;
  private strapHrBpm = 0;
  private powerAtMs = -Infinity;
  private cadenceAtMs = -Infinity;
  private trainerHrAtMs = -Infinity;
  private strapAtMs = -Infinity;

  private trainerDevice: BleDevice | null = null;
  private hrDevice: BleDevice | null = null;
  private readonly wired = new WeakSet<object>();
  private controlPoint: BleRemoteCharacteristic | null = null;
  private lastCrank?: { revs: number; time: number };
  private lastControlTxMs = -Infinity;
  private lastSent = '';
  private sentGradePct: number | null = null;
  private lowCadenceSinceMs: number | null = null;
  private ergRecoveryStartMs: number | null = null;
  private writing = false;
  private pending: { payload: Uint8Array; summary: string } | null = null;
  private loggingEnabled = false;
  private readonly listeners = new Set<() => void>();
  private readonly linkListeners = new Set<() => void>();

  /** Watts right now. Falls to zero when the trainer goes quiet, so nobody rides on an old number. */
  get powerW(): number {
    return performance.now() - this.powerAtMs < STALE_POWER_MS ? this.rawPowerW : 0;
  }
  get cadenceRpm(): number {
    return performance.now() - this.cadenceAtMs < STALE_CADENCE_MS ? this.rawCadenceRpm : 0;
  }
  /** A chest strap beats the trainer's own relay. */
  get hrBpm(): number {
    const now = performance.now();
    if (now - this.strapAtMs < STALE_HR_MS && this.strapHrBpm > 0) return this.strapHrBpm;
    return now - this.trainerHrAtMs < STALE_HR_MS ? this.trainerHrBpm : 0;
  }

  /** Enables high-frequency RX packet hex logging only while the log drawer is open. */
  setLoggingEnabled(enabled: boolean): void {
    this.loggingEnabled = enabled;
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** Fires only on connection link/device name changes (zero per-packet overhead). */
  subscribeLink(cb: () => void): () => void {
    this.linkListeners.add(cb);
    return () => this.linkListeners.delete(cb);
  }

  private notify() {
    for (const cb of this.listeners) cb();
  }

  private notifyLink() {
    for (const cb of this.linkListeners) cb();
  }

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  private pushLog(dir: BleFrameLog['dir'], service: string, hex: string, summary: string) {
    const timestamp = new Date().toLocaleTimeString('en-GB', { hour12: false });
    this.logs.unshift({ timestamp, dir, service, hex, summary });
    if (this.logs.length > 50) this.logs.length = 50;
    this.notify();
  }

  private async request(services: number[]): Promise<BleDevice> {
    if (!this.isSupported()) throw new Error('This browser cannot use Bluetooth. Use Chrome or Edge.');
    const nav = navigator as unknown as { bluetooth: { requestDevice: (opts: unknown) => Promise<BleDevice> } };
    return nav.bluetooth.requestDevice({
      filters: services.map((s) => ({ services: [s] })),
      optionalServices: [BLE_UUIDS.FTMS_SERVICE, BLE_UUIDS.CPS_SERVICE, BLE_UUIDS.HRS_SERVICE],
    });
  }

  async connectSmartTrainer(): Promise<string> {
    const device = await this.request([BLE_UUIDS.FTMS_SERVICE, BLE_UUIDS.CPS_SERVICE]);
    const previous = this.trainerDevice;
    this.trainerDevice = device;
    if (previous && previous !== device) previous.gatt?.disconnect();
    if (!this.wired.has(device)) {
      this.wired.add(device);
      device.addEventListener('gattserverdisconnected', () => this.onTrainerDropped(device));
    }
    try {
      await this.openTrainer(device);
    } catch (err) {
      if (this.trainerDevice === device) this.trainerDevice = null;
      this.dropTrainer('none');
      device.gatt?.disconnect();
      throw err;
    }
    return this.connectedTrainerName ?? 'Smart Trainer';
  }

  private dropTrainer(link: TrainerLink) {
    this.link = link;
    this.controlPoint = null;
    this.hasControlPoint = false;
    this.pending = null;
    this.lastSent = '';
    this.sentGradePct = null;
    this.rawPowerW = 0;
    this.rawCadenceRpm = 0;
    this.lastCrank = undefined;
    this.trainerHrBpm = 0;
    this.trainerHrAtMs = -Infinity;
    this.lowCadenceSinceMs = null;
    this.ergRecoveryStartMs = null;
    if (link === 'none') this.connectedTrainerName = null;
    this.notify();
    this.notifyLink();
  }

  private onTrainerDropped(device: BleDevice) {
    // Ignore devices the rider replaced or disconnected on purpose
    if (this.trainerDevice !== device || this.link !== 'connected') return;
    this.dropTrainer('reconnecting');
    this.pushLog('SYS', 'BLE', '-', `${device.name ?? 'Trainer'} dropped out, calling it back`);
    void this.reconnect(device);
  }

  private async reconnect(device: BleDevice) {
    for (const wait of RECONNECT_DELAYS_MS) {
      await new Promise((r) => setTimeout(r, wait));
      if (this.trainerDevice !== device || this.link !== 'reconnecting') return;
      try {
        await this.openTrainer(device);
        return;
      } catch (err) {
        this.pushLog('SYS', 'BLE', '-', `Still trying: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (this.trainerDevice === device && this.link === 'reconnecting') {
      this.trainerDevice = null;
      this.dropTrainer('none');
      this.pushLog('SYS', 'BLE', '-', 'Gave up. Connect the trainer again');
    }
  }

  private async openTrainer(device: BleDevice): Promise<void> {
    const server = await device.gatt!.connect();
    const isFtms = await this.openFtms(server);
    if (!isFtms) await this.openPowerMeter(server);
    if (this.trainerDevice !== device) {
      device.gatt?.disconnect();
      return;
    }
    this.link = 'connected';
    this.connectedTrainerName = device.name ?? 'Smart Trainer';
    this.notifyLink();
    this.pushLog('SYS', 'BLE', '-', `Connected to ${this.connectedTrainerName}`);
  }

  private listen(ch: BleRemoteCharacteristic, onValue: (dv: DataView) => void) {
    if (this.wired.has(ch)) return;
    this.wired.add(ch);
    ch.addEventListener('characteristicvaluechanged', (ev: Event) => {
      const val = (ev.target as unknown as BleRemoteCharacteristic).value;
      if (val) onValue(val);
    });
  }

  private async openFtms(server: { getPrimaryService: (uuid: number) => Promise<BleRemoteService> }): Promise<boolean> {
    let ftms: BleRemoteService;
    try {
      ftms = await server.getPrimaryService(BLE_UUIDS.FTMS_SERVICE);
      const data = await ftms.getCharacteristic(BLE_UUIDS.FTMS_INDOOR_BIKE_DATA);
      this.listen(data, (dv) => this.onBikeData(dv));
      await data.startNotifications();
    } catch {
      this.pushLog('SYS', 'FTMS', '-', 'No trainer control on this device, reading power only');
      return false;
    }
    try {
      const cp = await ftms.getCharacteristic(BLE_UUIDS.FTMS_CONTROL_POINT);
      // Trainers refuse every command until the app listens for their answers
      this.listen(cp, (dv) => this.onControlAnswer(dv));
      await cp.startNotifications();
      this.controlPoint = cp;
      await this.write(encodeFtmsRequestControl(), 'Request control');
      await this.write(encodeFtmsStart(), 'Start');
      this.hasControlPoint = true;
    } catch (err) {
      this.controlPoint = null;
      this.hasControlPoint = false;
      this.pushLog('SYS', 'FTMS 2AD9', '-', `Resistance control not available: ${err instanceof Error ? err.message : String(err)}`);
    }
    return true;
  }

  private async openPowerMeter(server: { getPrimaryService: (uuid: number) => Promise<BleRemoteService> }) {
    const cps = await server.getPrimaryService(BLE_UUIDS.CPS_SERVICE);
    const meas = await cps.getCharacteristic(BLE_UUIDS.CPS_MEASUREMENT);
    this.listen(meas, (dv) => {
      const parsed = parseCyclingPowerMeasurement(dv, this.lastCrank);
      const now = performance.now();
      this.rawPowerW = parsed.powerW;
      this.powerAtMs = now;
      if (parsed.cadenceRpm !== undefined) {
        this.rawCadenceRpm = parsed.cadenceRpm;
        this.cadenceAtMs = now;
      }
      this.lastCrank = parsed.crank;
      if (this.loggingEnabled) {
        this.pushLog('RX', 'CPS 2A63', toHex(dv), `P=${parsed.powerW}W C=${parsed.cadenceRpm ?? '-'}rpm`);
      }
    });
    await meas.startNotifications();
  }

  private onBikeData(dv: DataView) {
    const parsed = parseFtmsIndoorBikeData(dv);
    const now = performance.now();
    if (parsed.powerW !== undefined) {
      this.rawPowerW = parsed.powerW;
      this.powerAtMs = now;
    }
    if (parsed.cadenceRpm !== undefined) {
      this.rawCadenceRpm = Math.round(parsed.cadenceRpm);
      this.cadenceAtMs = now;
    }
    if (parsed.hrBpm !== undefined && parsed.hrBpm > 0) {
      this.trainerHrBpm = parsed.hrBpm;
      this.trainerHrAtMs = now;
    }
    if (this.loggingEnabled) {
      this.pushLog('RX', 'FTMS 2AD2', toHex(dv), `P=${parsed.powerW ?? '-'}W C=${parsed.cadenceRpm ?? '-'}rpm`);
    }
  }

  private onControlAnswer(dv: DataView) {
    const a = parseFtmsControlResponse(dv);
    if (!a || a.ok) return;
    this.pushLog('RX', 'FTMS 2AD9', toHex(dv), a.lostControl ? 'Another app has control, asking for it back' : `Trainer refused command ${a.opcode}`);
    if (a.lostControl) {
      this.lastSent = '';
      this.queue(encodeFtmsRequestControl(), 'Request control');
    }
  }

  async connectHeartRate(): Promise<string> {
    const device = await this.request([BLE_UUIDS.HRS_SERVICE]);
    const previous = this.hrDevice;
    this.hrDevice = device;
    if (previous && previous !== device) previous.gatt?.disconnect();
    if (!this.wired.has(device)) {
      this.wired.add(device);
      device.addEventListener('gattserverdisconnected', () => void this.reconnectHeartRate(device));
    }
    await this.openHeartRate(device);
    return this.connectedHrName ?? 'HR Monitor';
  }

  private async openHeartRate(device: BleDevice) {
    const server = await device.gatt!.connect();
    const svc = await server.getPrimaryService(BLE_UUIDS.HRS_SERVICE);
    const ch = await svc.getCharacteristic(BLE_UUIDS.HRS_MEASUREMENT);
    this.listen(ch, (dv) => {
      this.strapHrBpm = parseHeartRateMeasurement(dv);
      this.strapAtMs = performance.now();
      if (this.loggingEnabled) {
        this.pushLog('RX', 'HRS 2A37', toHex(dv), `HR=${this.strapHrBpm} bpm`);
      }
    });
    await ch.startNotifications();
    this.connectedHrName = device.name ?? 'HR Monitor';
    this.notifyLink();
    this.pushLog('SYS', 'HRS', '-', `Connected to ${this.connectedHrName}`);
  }

  private async reconnectHeartRate(device: BleDevice) {
    for (const wait of RECONNECT_DELAYS_MS) {
      if (this.hrDevice !== device) return;
      await new Promise((r) => setTimeout(r, wait));
      if (this.hrDevice !== device) return;
      try {
        await this.openHeartRate(device);
        return;
      } catch {
        // Next try
      }
    }
    if (this.hrDevice === device) {
      this.hrDevice = null;
      this.connectedHrName = null;
      this.notify();
    }
  }

  /** Free riding: resistance follows the road grade, cobbles, draft shelter, and apparent headwind. */
  sendSimGrade(
    roadGradePct: number,
    trainerDifficultyPct: number,
    opts?: { crr?: number; draftFactor?: number; headwindMs?: number; immediate?: boolean }
  ): void {
    if (!this.controlPoint) return;
    const now = performance.now();
    if (!opts?.immediate && now - this.lastControlTxMs < 380) return;
    const want = trainerGrade(roadGradePct, trainerDifficultyPct);
    const from = this.sentGradePct ?? 0;
    const grade = opts?.immediate
      ? Math.round(want * 10) / 10
      : Math.round((from + Math.max(-MAX_GRADE_STEP_PCT, Math.min(MAX_GRADE_STEP_PCT, want - from))) * 10) / 10;
    const crr = Math.round(Math.max(0.001, Math.min(0.025, opts?.crr ?? 0.004)) * 10000) / 10000;
    const draft = Math.max(0, Math.min(0.58, opts?.draftFactor ?? 0));
    const cw = Math.round(0.42 * (1 - draft * 0.7) * 100) / 100;
    const diffFrac = Math.max(0, Math.min(1, trainerDifficultyPct / 100));
    const windMs = Math.round(Math.max(-25, Math.min(25, (opts?.headwindMs ?? 0) * diffFrac)) * 10) / 10;
    const key = `sim ${grade}|${crr.toFixed(4)}|${cw.toFixed(2)}|${windMs.toFixed(1)}`;
    // Nothing new: only a reminder now and then, in case a message was lost
    if (!opts?.immediate && key === this.lastSent && now - this.lastControlTxMs < 5000) return;
    this.lastControlTxMs = now;
    this.lastSent = key;
    this.sentGradePct = grade;
    this.queue(encodeFtmsSimParameters(grade, windMs, crr, cw), `Road ${grade.toFixed(1)}%`);
  }

  /** Workouts: holds target watts, easing to 65% only after sustained <45 rpm and ramping smoothly back. */
  sendErgTarget(targetWatts: number): void {
    if (!this.controlPoint) return;
    const now = performance.now();
    if (now - this.lastControlTxMs < 380) return;
    const cad = this.cadenceRpm;
    let mult = 1.0;

    if (cad > 0 && cad < 45) {
      if (this.lowCadenceSinceMs === null) this.lowCadenceSinceMs = now;
      if (now - this.lowCadenceSinceMs >= 1500) {
        mult = 0.65;
        this.ergRecoveryStartMs = null;
      }
    } else if (this.lowCadenceSinceMs !== null && now - this.lowCadenceSinceMs >= 1500) {
      if (cad >= 58) {
        if (this.ergRecoveryStartMs === null) this.ergRecoveryStartMs = now;
        const frac = Math.min(1, (now - this.ergRecoveryStartMs) / 2500);
        mult = 0.65 + 0.35 * frac;
        if (frac >= 1) {
          this.lowCadenceSinceMs = null;
          this.ergRecoveryStartMs = null;
        }
      } else {
        mult = 0.65;
      }
    } else {
      this.lowCadenceSinceMs = null;
      this.ergRecoveryStartMs = null;
    }

    const watts = Math.round(targetWatts * mult);
    const key = `erg ${watts}`;
    if (key === this.lastSent && now - this.lastControlTxMs < 10000) return;
    this.lastControlTxMs = now;
    this.lastSent = key;
    this.sentGradePct = null;
    this.queue(encodeFtmsTargetPower(watts), `Hold ${watts} W`);
  }

  /** One command at a time; if several pile up only the newest matters. */
  private queue(payload: Uint8Array, summary: string) {
    this.pending = { payload, summary };
    if (!this.writing) void this.flush();
  }

  private async flush() {
    this.writing = true;
    while (this.pending) {
      const next = this.pending;
      this.pending = null;
      try {
        await this.write(next.payload, next.summary);
      } catch (err) {
        this.lastSent = ''; // send it again on the next round
        this.pushLog('SYS', 'FTMS 2AD9', '-', `Command lost: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    this.writing = false;
  }

  private async write(payload: Uint8Array, summary: string): Promise<void> {
    const cp = this.controlPoint;
    if (!cp) return;
    const data = payload as unknown as BufferSource;
    await (cp.writeValueWithResponse ? cp.writeValueWithResponse(data) : cp.writeValue(data));
    this.pushLog('TX', 'FTMS 2AD9', toHex(payload), summary);
  }

  disconnectAll(): void {
    const { trainerDevice, hrDevice } = this;
    this.trainerDevice = null;
    this.hrDevice = null;
    this.connectedHrName = null;
    this.strapHrBpm = 0;
    this.trainerHrBpm = 0;
    this.dropTrainer('none');
    trainerDevice?.gatt?.disconnect();
    hrDevice?.gatt?.disconnect();
  }
}

export const bleTrainer = new BleTrainerManager();
