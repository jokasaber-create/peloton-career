import { BleFrameLog } from '../types/game';

export const BLE_UUIDS = {
  FTMS_SERVICE: 0x1826,
  FTMS_INDOOR_BIKE_DATA: 0x2ad2,
  FTMS_CONTROL_POINT: 0x2ad9,
  CPS_SERVICE: 0x1818,
  CPS_MEASUREMENT: 0x2a63,
  HRS_SERVICE: 0x180d,
  HRS_MEASUREMENT: 0x2a37,
  WAHOO_BIKE_SERVICE: 'a026ee0d-0a7d-4ab3-97fa-f1500f9feb8b',
  WAHOO_BIKE_GEAR: 'a026e03a-0a7d-4ab3-97fa-f1500f9feb8b',
  WAHOO_BIKE_BUTTONS: 'a026e03c-0a7d-4ab3-97fa-f1500f9feb8b',
  ZWIFT_CTRL_SERVICE: '00000001-19ca-4651-86e5-fa29dcdd09d1',
  ZWIFT_CTRL_ASYNC: '00000002-19ca-4651-86e5-fa29dcdd09d1',
  ZWIFT_CTRL_SYNC_RX: '00000003-19ca-4651-86e5-fa29dcdd09d1',
  ZWIFT_CTRL_SYNC_TX: '00000004-19ca-4651-86e5-fa29dcdd09d1',
};

export type BleBikeAction = 'cycle_order' | 'cycle_order_back' | 'cycle_camera';

export interface BikeGearState {
  front: number;
  frontCount: number;
  rear: number;
  rearCount: number;
}

export const WAHOO_BUTTON_BITS = {
  LEFT_BRAKE: 0x0001,
  LEFT_TOP_FRONT: 0x0002,
  LEFT_TOP_BACK: 0x0004,
  LEFT_SHIFT_BACK: 0x0008,
  LEFT_SHIFT_FRONT: 0x0010,
  LEFT_STEER: 0x0020,
  RIGHT_BRAKE: 0x0040,
  RIGHT_TOP_BACK: 0x0080,
  RIGHT_TOP_FRONT: 0x0100,
  RIGHT_SHIFT_BACK: 0x0200,
  RIGHT_SHIFT_FRONT: 0x0400,
  RIGHT_STEER: 0x0800,
} as const;

export type WahooKickrButton =
  | 'left_steer'
  | 'right_steer'
  | 'left_top_front'
  | 'left_top_back'
  | 'right_top_front'
  | 'right_top_back'
  | 'left_brake'
  | 'right_brake'
  | 'left_shift_up'
  | 'left_shift_down'
  | 'right_shift_up'
  | 'right_shift_down';

const WAHOO_BUTTON_MAP: Readonly<Record<number, WahooKickrButton>> = {
  [WAHOO_BUTTON_BITS.LEFT_BRAKE]: 'left_brake',
  [WAHOO_BUTTON_BITS.LEFT_TOP_FRONT]: 'left_top_front',
  [WAHOO_BUTTON_BITS.LEFT_TOP_BACK]: 'left_top_back',
  [WAHOO_BUTTON_BITS.LEFT_SHIFT_BACK]: 'left_shift_down',
  [WAHOO_BUTTON_BITS.LEFT_SHIFT_FRONT]: 'left_shift_up',
  [WAHOO_BUTTON_BITS.LEFT_STEER]: 'left_steer',
  [WAHOO_BUTTON_BITS.RIGHT_BRAKE]: 'right_brake',
  [WAHOO_BUTTON_BITS.RIGHT_TOP_BACK]: 'right_top_back',
  [WAHOO_BUTTON_BITS.RIGHT_TOP_FRONT]: 'right_top_front',
  [WAHOO_BUTTON_BITS.RIGHT_SHIFT_BACK]: 'right_shift_down',
  [WAHOO_BUTTON_BITS.RIGHT_SHIFT_FRONT]: 'right_shift_up',
  [WAHOO_BUTTON_BITS.RIGHT_STEER]: 'right_steer',
};

const WAHOO_BUTTON_LABEL: Readonly<Record<WahooKickrButton, string>> = {
  left_steer: 'Steer Left',
  right_steer: 'Steer Right',
  left_top_front: 'Left Hood Front',
  left_top_back: 'Left Hood Back',
  right_top_front: 'Right Hood Front',
  right_top_back: 'Right Hood Back',
  left_brake: 'Left Brake',
  right_brake: 'Right Brake',
  left_shift_up: 'Left Shift Up',
  left_shift_down: 'Left Shift Down',
  right_shift_up: 'Right Shift Up',
  right_shift_down: 'Right Shift Down',
};

const ZWIFT_RIDE_ON = new Uint8Array([0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e]);
const ZWIFT_LEFT_BTN_MASK = 0x0001;
const ZWIFT_RIGHT_BTN_MASK = 0x0004;
const ZWIFT_A_BTN_MASK = 0x0010;
const ZWIFT_Y_BTN_MASK = 0x0040;
const ZWIFT_ANALOG_THRESHOLD = 25;

/**
 * Pure parser for Wahoo KICKR BIKE chosen gear notifications (a026e03a-...).
 * Accepts 6-byte update frames (01 00 ...) and 11-byte repeat frames (07 00 ...).
 */
export function parseWahooKickrGear(dv: DataView): BikeGearState | null {
  if (dv.byteLength === 4 && dv.getUint8(0) === 0x02 && dv.getUint8(1) === 0x00 && dv.getUint8(2) === 0x00 && dv.getUint8(3) === 0x00) {
    return null;
  }
  const isUpdate = dv.byteLength === 6 && dv.getUint8(0) === 0x01 && dv.getUint8(1) === 0x00;
  const isRepeat = dv.byteLength === 11 && dv.getUint8(0) === 0x07 && dv.getUint8(1) === 0x00;
  if (!isUpdate && !isRepeat) return null;
  const front = dv.getUint8(2) + 1;
  const rear = dv.getUint8(3) + 1;
  const frontCount = dv.getUint8(4);
  const rearCount = dv.getUint8(5);
  if (front < 1 || frontCount < 1 || front > frontCount || rear < 1 || rearCount < 1 || rear > rearCount) {
    return null;
  }
  return { front, frontCount, rear, rearCount };
}

/**
 * Pure parser for Wahoo KICKR BIKE button events (a026e03c-...).
 * Ignores 14-byte FF 0F cumulative state snapshots and decodes 3-byte button events.
 */
export function parseWahooKickrButtons(dv: DataView): {
  mask: number;
  pressed: boolean;
  seq: number;
  button: WahooKickrButton | null;
} | null {
  if (dv.byteLength === 14 && dv.getUint8(0) === 0xff && dv.getUint8(1) === 0x0f) {
    return null;
  }
  if (dv.byteLength !== 3) return null;
  const mask = dv.getUint16(0, true);
  const state = dv.getUint8(2);
  const pressed = (state & 0x80) !== 0;
  const seq = state & 0x7f;
  const button = WAHOO_BUTTON_MAP[mask] ?? null;
  return { mask, pressed, seq, button };
}

function readVarint(dv: DataView, offset: number, end: number): { value: number; next: number } | null {
  let result = 0;
  let shift = 0;
  let pos = offset;
  while (pos < end) {
    const byte = dv.getUint8(pos++);
    result |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value: result >>> 0, next: pos };
    shift += 7;
    if (shift >= 35) return null;
  }
  return null;
}

function skipWireField(dv: DataView, wireType: number, offset: number, end: number): number | null {
  if (wireType === 0) {
    const v = readVarint(dv, offset, end);
    return v ? v.next : null;
  }
  if (wireType === 1) return offset + 8 <= end ? offset + 8 : null;
  if (wireType === 2) {
    const len = readVarint(dv, offset, end);
    if (!len || len.next + len.value > end) return null;
    return len.next + len.value;
  }
  if (wireType === 5) return offset + 4 <= end ? offset + 4 : null;
  return null;
}

/**
 * Pure parser for Zwift Ride / KICKR BIKE Pro controller notifications (opcode 0x23).
 * Decodes active-low digital steering/action buttons (field 1) and outward analog paddle tilts (field 3).
 */
export function parseZwiftRideButtons(dv: DataView): {
  left: boolean;
  right: boolean;
  orderBtn: boolean;
  cameraBtn: boolean;
} | null {
  if (dv.byteLength < 2 || dv.getUint8(0) !== 0x23) return null;
  let pos = 1;
  const end = dv.byteLength;
  let sawField = false;
  let left = false;
  let right = false;
  let orderBtn = false;
  let cameraBtn = false;

  while (pos < end) {
    const tag = readVarint(dv, pos, end);
    if (!tag) return null;
    pos = tag.next;
    const fieldNum = tag.value >>> 3;
    const wireType = tag.value & 0x07;

    if (fieldNum === 1 && wireType === 0) {
      const bm = readVarint(dv, pos, end);
      if (!bm) return null;
      pos = bm.next;
      sawField = true;
      // Active-low: bit == 0 means button is pressed
      if ((bm.value & ZWIFT_LEFT_BTN_MASK) === 0) left = true;
      if ((bm.value & ZWIFT_RIGHT_BTN_MASK) === 0) right = true;
      if ((bm.value & ZWIFT_A_BTN_MASK) === 0) orderBtn = true;
      if ((bm.value & ZWIFT_Y_BTN_MASK) === 0) cameraBtn = true;
    } else if (fieldNum === 3 && wireType === 2) {
      const len = readVarint(dv, pos, end);
      if (!len || len.next + len.value > end) return null;
      let inner = len.next;
      const innerEnd = len.next + len.value;
      pos = innerEnd;
      sawField = true;
      let location: number | null = null;
      let analogVal: number | null = null;
      while (inner < innerEnd) {
        const iTag = readVarint(dv, inner, innerEnd);
        if (!iTag) return null;
        inner = iTag.next;
        const iField = iTag.value >>> 3;
        const iWire = iTag.value & 0x07;
        if (iField === 1 && iWire === 0) {
          const v = readVarint(dv, inner, innerEnd);
          if (!v) return null;
          inner = v.next;
          location = v.value;
        } else if (iField === 2 && iWire === 0) {
          const v = readVarint(dv, inner, innerEnd);
          if (!v) return null;
          inner = v.next;
          // Zigzag sint32 decode
          analogVal = (v.value >>> 1) ^ -(v.value & 1);
        } else {
          const next = skipWireField(dv, iWire, inner, innerEnd);
          if (next === null) return null;
          inner = next;
        }
      }
      if (location === 0 && analogVal !== null && analogVal <= -ZWIFT_ANALOG_THRESHOLD) left = true;
      if (location === 1 && analogVal !== null && analogVal >= ZWIFT_ANALOG_THRESHOLD) right = true;
    } else {
      const next = skipWireField(dv, wireType, pos, end);
      if (next === null) return null;
      pos = next;
    }
  }

  return sawField ? { left, right, orderBtn, cameraBtn } : null;
}

/** Backwards-compatible steering projection for Zwift Ride / KICKR BIKE Pro controller packets. */
export function parseZwiftRideSteering(dv: DataView): { left: boolean; right: boolean } | null {
  const parsed = parseZwiftRideButtons(dv);
  return parsed ? { left: parsed.left, right: parsed.right } : null;
}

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
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
  value?: DataView;
}
interface BleRemoteService {
  getCharacteristic: (uuid: number | string) => Promise<BleRemoteCharacteristic>;
}
interface BleGattServer {
  getPrimaryService: (uuid: number | string) => Promise<BleRemoteService>;
}
interface BleDevice {
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<BleGattServer>;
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
const STEER_STALE_MS = 6000;
const RECONNECT_DELAYS_MS = [500, 1500, 3000, 5000, 8000, 10000, 15000, 20000];
/** Steepest change per message, so the resistance swells into a climb instead of hitting a wall. */
const MAX_GRADE_STEP_PCT = 1.2;
const ERG_EASE_AFTER_MS = 1500;
const SLOW_ERG_SHARE = 0.65;
/** Load left on when the legs have stopped, and the watts below which they have on a trainer without cadence. */
const STOPPED_ERG_W = 90;
const STOPPED_W = 15;
const WRITE_TRIES = 3;

export type TrainerLink = 'none' | 'connected' | 'reconnecting';

export class BleTrainerManager {
  connectedTrainerName: string | null = null;
  connectedHrName: string | null = null;
  hasControlPoint = false;
  hasSteering = false;
  steeringSource: 'wahoo' | 'zwift' | null = null;
  lastButtonLabel: string | null = null;
  lastButtonHex: string | null = null;
  gear: BikeGearState | null = null;
  invertSteering = false;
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
  private steerLeftDown = false;
  private steerRightDown = false;
  private steerAtMs = -Infinity;
  private zwiftOrderDown = false;
  private zwiftCameraDown = false;
  private readonly lastWahooSeq = new Map<number, number>();

  private trainerDevice: BleDevice | null = null;
  private hrDevice: BleDevice | null = null;
  private readonly wired = new WeakSet<object>();
  private controlPoint: BleRemoteCharacteristic | null = null;
  private lastCrank?: { revs: number; time: number };
  private lastControlTxMs = -Infinity;
  private lastSent = '';
  private sentGradePct: number | null = null;
  private lowCadenceSinceMs: number | null = null;
  /** This trainer tells the cadence. Without it only the watts show that the legs have stopped. */
  private hasCadence = false;
  /** Share of the target held while the legs turn too slowly. */
  private ergEase = 1;
  private ergRecoveryStartMs: number | null = null;
  private writing = false;
  private pending: { payload: Uint8Array; summary: string } | null = null;
  private loggingEnabled = false;
  private readonly listeners = new Set<() => void>();
  private readonly linkListeners = new Set<() => void>();
  private readonly steerListeners = new Set<() => void>();
  private readonly actionListeners = new Set<(action: BleBikeAction) => void>();

  constructor() {
    try {
      this.invertSteering = typeof localStorage !== 'undefined' && localStorage.getItem('peloton_ble_invert_steer') === '1';
    } catch {
      this.invertSteering = false;
    }
  }

  /** Swaps left and right BLE steering buttons (persisted in localStorage). */
  setInvertSteering(invert: boolean): void {
    this.invertSteering = invert;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('peloton_ble_invert_steer', invert ? '1' : '0');
      }
    } catch {
      // Ignore storage failures
    }
    this.notifySteering();
  }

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
  /** Current BLE button steering direction: -1 left, +1 right, 0 neutral (auto-releases if stale). */
  get steerInput(): number {
    if (!this.steerLeftDown && !this.steerRightDown) return 0;
    if (performance.now() - this.steerAtMs >= STEER_STALE_MS) return 0;
    const raw = (this.steerRightDown ? 1 : 0) - (this.steerLeftDown ? 1 : 0);
    return raw === 0 ? 0 : this.invertSteering ? -raw : raw;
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

  /** Fires on steering button state, gear, invert toggle, or availability changes. */
  subscribeSteering(cb: () => void): () => void {
    this.steerListeners.add(cb);
    return () => this.steerListeners.delete(cb);
  }

  /** Fires on discrete hood button actions (team radio cycle, camera cycle). */
  subscribeBikeAction(cb: (action: BleBikeAction) => void): () => void {
    this.actionListeners.add(cb);
    return () => this.actionListeners.delete(cb);
  }

  private notify() {
    for (const cb of this.listeners) cb();
  }

  private notifyLink() {
    for (const cb of this.linkListeners) cb();
  }

  private notifySteering() {
    for (const cb of this.steerListeners) cb();
  }

  private emitBikeAction(action: BleBikeAction) {
    for (const cb of this.actionListeners) cb(action);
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
      optionalServices: [
        BLE_UUIDS.FTMS_SERVICE,
        BLE_UUIDS.CPS_SERVICE,
        BLE_UUIDS.HRS_SERVICE,
        BLE_UUIDS.WAHOO_BIKE_SERVICE,
        BLE_UUIDS.ZWIFT_CTRL_SERVICE,
      ],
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
    this.hasSteering = false;
    this.steeringSource = null;
    this.lastButtonLabel = null;
    this.lastButtonHex = null;
    this.gear = null;
    this.steerLeftDown = false;
    this.steerRightDown = false;
    this.steerAtMs = -Infinity;
    this.zwiftOrderDown = false;
    this.zwiftCameraDown = false;
    this.lastWahooSeq.clear();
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
    this.hasCadence = false;
    if (link === 'none') this.connectedTrainerName = null;
    this.notify();
    this.notifyLink();
    this.notifySteering();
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
    await this.openSteering(server);
    if (this.trainerDevice !== device) {
      device.gatt?.disconnect();
      return;
    }
    // Lost while the buttons were being looked up: that drop was ignored, so the caller has to try again
    if (!device.gatt?.connected) throw new Error('Lost during setup');
    this.link = 'connected';
    this.connectedTrainerName = device.name ?? 'Smart Trainer';
    this.notifyLink();
    this.notifySteering();
    this.pushLog('SYS', 'BLE', '-', `Connected to ${this.connectedTrainerName}`);
  }

  private async openSteering(server: BleGattServer): Promise<void> {
    const gotWahoo = await this.openWahooButtons(server);
    if (gotWahoo) return;
    await this.openZwiftController(server);
  }

  private async openWahooButtons(server: BleGattServer): Promise<boolean> {
    try {
      const svc = await server.getPrimaryService(BLE_UUIDS.WAHOO_BIKE_SERVICE);
      const ch = await svc.getCharacteristic(BLE_UUIDS.WAHOO_BIKE_BUTTONS);
      if (!ch) return false;
      this.listen(ch, (dv) => this.onWahooButtons(dv));
      await ch.startNotifications();
      this.hasSteering = true;
      this.steeringSource = 'wahoo';
      this.pushLog('SYS', 'WAHOO', '-', 'Wahoo KICKR BIKE steering buttons ready');
      try {
        const gearCh = await svc.getCharacteristic(BLE_UUIDS.WAHOO_BIKE_GEAR);
        if (gearCh) {
          this.listen(gearCh, (dv) => this.onWahooGear(dv));
          await gearCh.startNotifications();
        }
      } catch {
        // Gear display is optional; steering remains active
      }
      return true;
    } catch {
      return false;
    }
  }

  private async openZwiftController(server: BleGattServer): Promise<boolean> {
    try {
      const svc = await server.getPrimaryService(BLE_UUIDS.ZWIFT_CTRL_SERVICE);
      const asyncCh = await svc.getCharacteristic(BLE_UUIDS.ZWIFT_CTRL_ASYNC);
      const syncRx = await svc.getCharacteristic(BLE_UUIDS.ZWIFT_CTRL_SYNC_RX);
      const syncTx = await svc.getCharacteristic(BLE_UUIDS.ZWIFT_CTRL_SYNC_TX);
      if (!asyncCh || !syncRx || !syncTx) return false;
      this.listen(syncTx, () => {});
      this.listen(asyncCh, (dv) => this.onZwiftController(dv));
      await syncTx.startNotifications();
      await asyncCh.startNotifications();
      const handshake = ZWIFT_RIDE_ON as unknown as BufferSource;
      if (syncRx.writeValueWithoutResponse) {
        await syncRx.writeValueWithoutResponse(handshake);
      } else {
        await syncRx.writeValue(handshake);
      }
      this.hasSteering = true;
      this.steeringSource = 'zwift';
      this.pushLog('SYS', 'CTRL', '-', 'Smart bike steering controller ready');
      return true;
    } catch {
      return false;
    }
  }

  private onWahooGear(dv: DataView) {
    const g = parseWahooKickrGear(dv);
    if (!g) return;
    if (
      this.gear &&
      this.gear.front === g.front &&
      this.gear.frontCount === g.frontCount &&
      this.gear.rear === g.rear &&
      this.gear.rearCount === g.rearCount
    ) {
      return;
    }
    this.gear = g;
    this.notifySteering();
    if (this.loggingEnabled) {
      this.pushLog('RX', 'WAHOO E03A', toHex(dv), `Gear ${g.front}-${g.rear}`);
    }
  }

  private onWahooButtons(dv: DataView) {
    const parsed = parseWahooKickrButtons(dv);
    if (!parsed) return;
    const key = (parsed.mask << 1) | (parsed.pressed ? 1 : 0);
    if (this.lastWahooSeq.get(key) === parsed.seq) return;
    this.lastWahooSeq.set(key, parsed.seq);

    const now = performance.now();
    if (parsed.button === 'left_steer') {
      this.steerLeftDown = parsed.pressed;
      this.steerAtMs = now;
    } else if (parsed.button === 'right_steer') {
      this.steerRightDown = parsed.pressed;
      this.steerAtMs = now;
    }

    const label = parsed.button ? WAHOO_BUTTON_LABEL[parsed.button] : `Button 0x${parsed.mask.toString(16).toUpperCase()}`;
    const hex = this.loggingEnabled || parsed.pressed ? toHex(dv) : '';
    if (parsed.pressed) {
      this.lastButtonLabel = label;
      this.lastButtonHex = hex;
      if (parsed.button === 'right_top_front' || parsed.button === 'left_top_front') this.emitBikeAction('cycle_order');
      else if (parsed.button === 'left_top_back') this.emitBikeAction('cycle_order_back');
      else if (parsed.button === 'right_top_back') this.emitBikeAction('cycle_camera');
    }
    this.notifySteering();

    if (this.loggingEnabled) {
      this.pushLog('RX', 'WAHOO E03C', hex, `${label} ${parsed.pressed ? 'down' : 'up'}`);
    }
  }

  private onZwiftController(dv: DataView) {
    const parsed = parseZwiftRideButtons(dv);
    if (!parsed) return;
    const steerChanged = parsed.left !== this.steerLeftDown || parsed.right !== this.steerRightDown;
    const orderEdge = parsed.orderBtn && !this.zwiftOrderDown;
    const cameraEdge = parsed.cameraBtn && !this.zwiftCameraDown;
    const actionChanged = parsed.orderBtn !== this.zwiftOrderDown || parsed.cameraBtn !== this.zwiftCameraDown;
    if (!steerChanged && !actionChanged) return;

    this.steerLeftDown = parsed.left;
    this.steerRightDown = parsed.right;
    this.zwiftOrderDown = parsed.orderBtn;
    this.zwiftCameraDown = parsed.cameraBtn;
    if (steerChanged) this.steerAtMs = performance.now();

    const anyPressed = parsed.left || parsed.right || parsed.orderBtn || parsed.cameraBtn;
    const hex = this.loggingEnabled || anyPressed ? toHex(dv) : '';
    if (anyPressed) {
      this.lastButtonHex = hex;
      if (orderEdge) this.lastButtonLabel = 'Team Radio (A)';
      else if (cameraEdge) this.lastButtonLabel = 'Camera (Y)';
      else if (parsed.left && !parsed.right) this.lastButtonLabel = 'Steer Left';
      else if (parsed.right && !parsed.left) this.lastButtonLabel = 'Steer Right';
    }
    if (orderEdge) this.emitBikeAction('cycle_order');
    if (cameraEdge) this.emitBikeAction('cycle_camera');
    this.notifySteering();

    if (this.loggingEnabled) {
      const desc = parsed.left && parsed.right ? 'Left + Right' : parsed.left ? 'Steer Left' : parsed.right ? 'Steer Right' : orderEdge ? 'Team Radio' : cameraEdge ? 'Camera' : 'Released';
      this.pushLog('RX', 'CTRL 0002', hex, desc);
    }
  }

  private listen(ch: BleRemoteCharacteristic, onValue: (dv: DataView) => void) {
    if (this.wired.has(ch)) return;
    this.wired.add(ch);
    ch.addEventListener('characteristicvaluechanged', (ev: Event) => {
      const val = (ev.target as unknown as BleRemoteCharacteristic).value;
      if (val) onValue(val);
    });
  }

  private async openFtms(server: BleGattServer): Promise<boolean> {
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
      // It may still hold what it was told before it dropped out, and the ride can be over by now
      this.sendSimGrade(0, 100, { immediate: true });
      this.lastControlTxMs = -Infinity; // the ride may speak at once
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
        this.hasCadence = true;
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
      this.hasCadence = true;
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

  /**
   * Workouts: holds target watts. After 1.5 s below 45 rpm it eases to 65%, and to a light load when the legs stand still,
   * because full watts against a pedal that does not turn cannot be started again. Back above 58 rpm it builds up smoothly.
   */
  sendErgTarget(targetWatts: number): void {
    if (!this.controlPoint) return;
    const now = performance.now();
    if (now - this.lastControlTxMs < 380) return;
    const cad = this.cadenceRpm;
    const hasStopped = this.hasCadence ? cad <= 0 : this.powerW < STOPPED_W;
    const isSlow = hasStopped || (this.hasCadence && cad < 45);
    let mult = 1.0;

    if (isSlow) {
      if (this.lowCadenceSinceMs === null) {
        this.lowCadenceSinceMs = now;
        this.ergEase = 1;
      }
      if (now - this.lowCadenceSinceMs >= ERG_EASE_AFTER_MS) {
        this.ergEase = Math.min(this.ergEase, hasStopped ? STOPPED_ERG_W / Math.max(STOPPED_ERG_W, targetWatts) : 1, SLOW_ERG_SHARE);
        this.ergRecoveryStartMs = null;
      }
      mult = this.ergEase;
    } else if (this.lowCadenceSinceMs !== null && this.ergEase < 1) {
      mult = this.ergEase;
      if (!this.hasCadence || cad >= 58) {
        if (this.ergRecoveryStartMs === null) this.ergRecoveryStartMs = now;
        const frac = Math.min(1, (now - this.ergRecoveryStartMs) / (this.ergEase < SLOW_ERG_SHARE ? 5000 : 2500));
        mult = this.ergEase + (1 - this.ergEase) * frac;
        if (frac >= 1) {
          this.lowCadenceSinceMs = null;
          this.ergRecoveryStartMs = null;
        }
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
    let fails = 0;
    while (this.pending) {
      const next = this.pending;
      this.pending = null;
      try {
        await this.write(next.payload, next.summary);
        fails = 0;
      } catch (err) {
        this.lastSent = ''; // send it again on the next round
        this.pushLog('SYS', 'FTMS 2AD9', '-', `Command lost: ${err instanceof Error ? err.message : String(err)}`);
        // After the ride there is no next round, and the last word is the one that takes the load off
        if (++fails < WRITE_TRIES) {
          await new Promise((r) => setTimeout(r, 250));
          if (this.controlPoint) this.pending ??= next;
        }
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
