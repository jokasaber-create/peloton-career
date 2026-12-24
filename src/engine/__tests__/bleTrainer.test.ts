import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BleTrainerManager, BLE_UUIDS, parseFtmsControlResponse, trainerGrade } from '../../hardware/bleTrainer';

const dv = (...b: number[]) => new DataView(new Uint8Array(b).buffer);

/** A trainer that behaves like the picky ones: it refuses commands until its answers are listened to. */
function fakeTrainer() {
  const log: string[] = [];
  let busy = false;
  let failConnects = 0;
  const make = (uuid: number) => {
    const cbs: Array<(ev: Event) => void> = [];
    let notifying = false;
    const ch = {
      value: undefined as DataView | undefined,
      addEventListener: (_: string, cb: (ev: Event) => void) => void cbs.push(cb),
      startNotifications: async () => {
        notifying = true;
        log.push(`listen ${uuid.toString(16)}`);
        return ch;
      },
      writeValue: async (data: BufferSource) => {
        if (!notifying) throw new Error('not configured');
        if (busy) throw new Error('GATT operation already in progress');
        busy = true;
        await new Promise((r) => setTimeout(r, 20));
        busy = false;
        const b = new Uint8Array(data as ArrayBuffer);
        const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
        log.push(b[0] === 0x11 ? `grade ${view.getInt16(3, true) / 100}` : b[0] === 0x05 ? `erg ${view.getInt16(1, true)}` : `op ${b[0]}`);
      },
      emit: (d: DataView) => {
        ch.value = d;
        for (const cb of cbs) cb({ target: ch } as unknown as Event);
      },
    };
    return ch;
  };
  const chars: Record<number, ReturnType<typeof make>> = {};
  let onDrop = () => {};
  const device = {
    name: 'Test Trainer',
    addEventListener: (_: string, cb: () => void) => {
      onDrop = cb;
    },
    gatt: {
      connected: false,
      connect: async () => {
        if (failConnects > 0) {
          failConnects--;
          throw new Error('out of range');
        }
        for (const u of [BLE_UUIDS.FTMS_INDOOR_BIKE_DATA, BLE_UUIDS.FTMS_CONTROL_POINT]) chars[u] = make(u);
        return { getPrimaryService: async () => ({ getCharacteristic: async (u: number) => chars[u] }) };
      },
      disconnect: () => onDrop(),
    },
  };
  // Speed absent (bit 0), cadence (bit 2), power (bit 6), optional HR (bit 9)
  const ride = (watts: number, rpm: number, hr?: number) => {
    const flagsLo = 0x45;
    const flagsHi = hr !== undefined ? 0x02 : 0x00;
    const bytes = [flagsLo, flagsHi, (rpm * 2) & 255, (rpm * 2) >> 8, watts & 255, watts >> 8];
    if (hr !== undefined) bytes.push(hr & 255);
    chars[BLE_UUIDS.FTMS_INDOOR_BIKE_DATA].emit(dv(...bytes));
  };
  return { device, log, ride, drop: (fails = 0) => { failConnects = fails; onDrop(); }, chars };
}

describe('smart trainer connection', () => {
  let m: BleTrainerManager;
  let t: ReturnType<typeof fakeTrainer>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
    t = fakeTrainer();
    vi.stubGlobal('navigator', { bluetooth: { requestDevice: async () => t.device } });
    m = new BleTrainerManager();
    const p = m.connectSmartTrainer();
    await vi.advanceTimersByTimeAsync(200);
    await p;
  });
  afterEach(() => {
    m.disconnectAll();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('listens for answers before it sends commands', () => {
    expect(m.link).toBe('connected');
    expect(m.hasControlPoint).toBe(true);
    expect(t.log.indexOf('listen 2ad9')).toBeLessThan(t.log.indexOf('op 0'));
    expect(t.log).toContain('op 7');
  });

  it('drops to zero watts when the trainer goes quiet', async () => {
    t.ride(240, 90);
    expect(m.powerW).toBe(240);
    expect(m.cadenceRpm).toBe(90);
    await vi.advanceTimersByTimeAsync(3100);
    expect(m.powerW).toBe(0);
    expect(m.cadenceRpm).toBe(0);
  });

  it('calls a lost trainer back by itself and gives no watts meanwhile', async () => {
    t.ride(300, 95);
    t.drop(2);
    expect(m.link).toBe('reconnecting');
    expect(m.powerW).toBe(0);
    expect(m.connectedTrainerName).toBe('Test Trainer');
    await vi.advanceTimersByTimeAsync(6000);
    expect(m.link).toBe('connected');
    t.ride(210, 88);
    expect(m.powerW).toBe(210);
  });

  it('swells into a climb, repeats itself rarely and never overlaps commands', async () => {
    t.log.length = 0;
    for (let i = 0; i < 12; i++) {
      m.sendSimGrade(4, 50);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(t.log).toEqual(['grade 0.8', 'grade 1.6', 'grade 2']);
    expect(m.logs.some((l) => l.summary.startsWith('Command lost'))).toBe(false);
  });

  it('eases a held target when the legs bog down', async () => {
    t.ride(180, 85);
    m.sendErgTarget(250);
    await vi.advanceTimersByTimeAsync(600);
    t.ride(180, 42);
    m.sendErgTarget(250);
    await vi.advanceTimersByTimeAsync(600);
    expect(t.log.slice(-2)).toEqual(['erg 250', 'erg 163']);
  });

  it('asks for control again when another app took it', async () => {
    t.log.length = 0;
    t.chars[BLE_UUIDS.FTMS_CONTROL_POINT].emit(dv(0x80, 0x11, 0x05));
    await vi.advanceTimersByTimeAsync(100);
    expect(t.log).toEqual(['op 0']);
  });

  it('expires trainer-relayed heart rate when silent and clears it on disconnect', async () => {
    t.ride(200, 85, 152);
    expect(m.hrBpm).toBe(152);
    await vi.advanceTimersByTimeAsync(6100);
    expect(m.hrBpm).toBe(0);

    t.ride(210, 86, 164);
    expect(m.hrBpm).toBe(164);
    t.drop(1);
    expect(m.hrBpm).toBe(0);
  });

  it('does not chase a trainer the rider disconnected', async () => {
    m.disconnectAll();
    await vi.advanceTimersByTimeAsync(30000);
    expect(m.link).toBe('none');
    expect(m.connectedTrainerName).toBeNull();
  });
});

it('reads control answers and halves descents', () => {
  expect(parseFtmsControlResponse(dv(0x80, 0x11, 0x01))).toEqual({ opcode: 0x11, ok: true, lostControl: false });
  expect(parseFtmsControlResponse(dv(0x01, 0x11, 0x01))).toBeNull();
  expect(trainerGrade(8, 50)).toBe(4);
  expect(trainerGrade(-8, 50)).toBe(-2);
});
