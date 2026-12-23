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

export class BleTrainerManager {
  powerW = 0;
  cadenceRpm = 0;
  hrBpm = 0;
  connectedTrainerName: string | null = null;
  connectedHrName: string | null = null;
  hasControlPoint = false;
  logs: BleFrameLog[] = [];

  private trainerDevice: BleDevice | null = null;
  private hrDevice: BleDevice | null = null;
  private controlPoint: BleRemoteCharacteristic | null = null;
  private lastCrank?: { revs: number; time: number };
  private lastControlTxMs = 0;
  private onUpdate?: () => void;

  setListener(cb: () => void) {
    this.onUpdate = cb;
  }

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  private pushLog(dir: BleFrameLog['dir'], service: string, hex: string, summary: string) {
    const timestamp = new Date().toLocaleTimeString('en-GB', { hour12: false });
    this.logs.unshift({ timestamp, dir, service, hex, summary });
    if (this.logs.length > 50) this.logs.length = 50;
    this.onUpdate?.();
  }

  async connectSmartTrainer(): Promise<string> {
    if (!this.isSupported()) {
      throw new Error('Web Bluetooth is not supported in this browser. Use Chrome, Edge, or Brave on HTTPS/localhost.');
    }
    const nav = navigator as unknown as {
      bluetooth: {
        requestDevice: (opts: unknown) => Promise<BleDevice>;
      };
    };

    const device = await nav.bluetooth.requestDevice({
      filters: [{ services: [BLE_UUIDS.FTMS_SERVICE] }, { services: [BLE_UUIDS.CPS_SERVICE] }],
      optionalServices: [BLE_UUIDS.FTMS_SERVICE, BLE_UUIDS.CPS_SERVICE, BLE_UUIDS.HRS_SERVICE],
    });

    this.trainerDevice = device;
    device.addEventListener('gattserverdisconnected', () => {
      this.pushLog('SYS', 'BLE', '-', `${device.name ?? 'Trainer'} disconnected`);
      this.connectedTrainerName = null;
      this.controlPoint = null;
      this.hasControlPoint = false;
      this.onUpdate?.();
    });

    const server = await device.gatt!.connect();
    this.connectedTrainerName = device.name ?? 'Smart Trainer';
    this.pushLog('SYS', 'BLE', '-', `Connected to ${this.connectedTrainerName}`);

    // Prefer FTMS
    try {
      const ftms = await server.getPrimaryService(BLE_UUIDS.FTMS_SERVICE);
      const dataChar = await ftms.getCharacteristic(BLE_UUIDS.FTMS_INDOOR_BIKE_DATA);
      await dataChar.startNotifications();
      dataChar.addEventListener('characteristicvaluechanged', (ev: Event) => {
        const val = (ev.target as unknown as BleRemoteCharacteristic).value;
        if (!val) return;
        const parsed = parseFtmsIndoorBikeData(val);
        if (parsed.powerW !== undefined) this.powerW = parsed.powerW;
        if (parsed.cadenceRpm !== undefined) this.cadenceRpm = Math.round(parsed.cadenceRpm);
        if (parsed.hrBpm !== undefined && parsed.hrBpm > 0) this.hrBpm = parsed.hrBpm;
        this.pushLog('RX', 'FTMS 2AD2', toHex(val), `P=${parsed.powerW ?? '-'}W C=${parsed.cadenceRpm ?? '-'}rpm`);
      });

      try {
        const cp = await ftms.getCharacteristic(BLE_UUIDS.FTMS_CONTROL_POINT);
        this.controlPoint = cp;
        this.hasControlPoint = true;
        await this.writeControl(encodeFtmsRequestControl(), 'Request Control');
        await this.writeControl(encodeFtmsStart(), 'Start/Resume');
      } catch {
        this.pushLog('SYS', 'FTMS 2AD9', '-', 'No control point; read-only mode');
      }
      return this.connectedTrainerName;
    } catch {
      this.pushLog('SYS', 'FTMS', '-', 'FTMS not found, trying Cycling Power Service');
    }

    // Fallback: Cycling Power Service (0x1818)
    const cps = await server.getPrimaryService(BLE_UUIDS.CPS_SERVICE);
    const meas = await cps.getCharacteristic(BLE_UUIDS.CPS_MEASUREMENT);
    await meas.startNotifications();
    meas.addEventListener('characteristicvaluechanged', (ev: Event) => {
      const val = (ev.target as unknown as BleRemoteCharacteristic).value;
      if (!val) return;
      const parsed = parseCyclingPowerMeasurement(val, this.lastCrank);
      this.powerW = parsed.powerW;
      if (parsed.cadenceRpm !== undefined) this.cadenceRpm = parsed.cadenceRpm;
      this.lastCrank = parsed.crank;
      this.pushLog('RX', 'CPS 2A63', toHex(val), `P=${parsed.powerW}W C=${parsed.cadenceRpm ?? '-'}rpm`);
    });
    return this.connectedTrainerName;
  }

  async connectHeartRate(): Promise<string> {
    if (!this.isSupported()) {
      throw new Error('Web Bluetooth is not supported in this browser.');
    }
    const nav = navigator as unknown as {
      bluetooth: {
        requestDevice: (opts: unknown) => Promise<BleDevice>;
      };
    };
    const device = await nav.bluetooth.requestDevice({
      filters: [{ services: [BLE_UUIDS.HRS_SERVICE] }],
      optionalServices: [BLE_UUIDS.HRS_SERVICE],
    });
    this.hrDevice = device;
    const server = await device.gatt!.connect();
    const svc = await server.getPrimaryService(BLE_UUIDS.HRS_SERVICE);
    const ch = await svc.getCharacteristic(BLE_UUIDS.HRS_MEASUREMENT);
    await ch.startNotifications();
    ch.addEventListener('characteristicvaluechanged', (ev: Event) => {
      const val = (ev.target as unknown as BleRemoteCharacteristic).value;
      if (!val) return;
      const bpm = parseHeartRateMeasurement(val);
      this.hrBpm = bpm;
      this.pushLog('RX', 'HRS 2A37', toHex(val), `HR=${bpm} bpm`);
    });
    this.connectedHrName = device.name ?? 'HR Monitor';
    this.pushLog('SYS', 'HRS', '-', `Connected to ${this.connectedHrName}`);
    return this.connectedHrName;
  }

  async sendSimGrade(gradePct: number, windSpeedMs: number, trainerDifficultyPct: number): Promise<void> {
    if (!this.controlPoint) return;
    const now = performance.now();
    if (now - this.lastControlTxMs < 480) return; // throttle ~2 Hz
    this.lastControlTxMs = now;
    const scaledGrade = gradePct * Math.max(0, Math.min(1, trainerDifficultyPct / 100));
    const frame = encodeFtmsSimParameters(scaledGrade, windSpeedMs * 0.5);
    await this.writeControl(frame, `SIM grade=${scaledGrade.toFixed(1)}%`);
  }

  async sendErgTarget(targetWatts: number): Promise<void> {
    if (!this.controlPoint) return;
    const now = performance.now();
    if (now - this.lastControlTxMs < 550) return;
    this.lastControlTxMs = now;
    const frame = encodeFtmsTargetPower(targetWatts);
    await this.writeControl(frame, `ERG ${Math.round(targetWatts)}W`);
  }

  private async writeControl(payload: Uint8Array, summary: string): Promise<void> {
    if (!this.controlPoint) return;
    try {
      await this.controlPoint.writeValue(payload as unknown as BufferSource);
      this.pushLog('TX', 'FTMS 2AD9', toHex(payload), summary);
    } catch (err) {
      this.pushLog('SYS', 'FTMS 2AD9', '-', `Write error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  disconnectAll(): void {
    this.trainerDevice?.gatt?.disconnect();
    this.hrDevice?.gatt?.disconnect();
    this.connectedTrainerName = null;
    this.connectedHrName = null;
    this.controlPoint = null;
    this.hasControlPoint = false;
    this.onUpdate?.();
  }
}

export const bleTrainer = new BleTrainerManager();
