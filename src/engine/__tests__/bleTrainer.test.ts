import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BleBikeAction,
  BleTrainerManager,
  BLE_UUIDS,
  parseFtmsControlResponse,
  parseWahooKickrButtons,
  parseWahooKickrGear,
  parseZwiftRideButtons,
  parseZwiftRideSteering,
  trainerGrade,
} from '../../hardware/bleTrainer';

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
  let dropsDuringSetup = 0;
  const lose = () => {
    device.gatt.connected = false;
    onDrop();
  };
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
        device.gatt.connected = true;
        return {
          getPrimaryService: async (service: unknown) => {
            // The buttons are looked up last, when power is already flowing
            if (service === BLE_UUIDS.WAHOO_BIKE_SERVICE && dropsDuringSetup > 0) {
              dropsDuringSetup--;
              lose();
            }
            return { getCharacteristic: async (u: number) => chars[u] };
          },
        };
      },
      disconnect: () => lose(),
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
  return { device, log, ride, drop: (fails = 0) => { failConnects = fails; lose(); }, dropInSetup: () => { dropsDuringSetup = 1; }, chars };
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

  it('keeps calling when the trainer drops again while it is being set up', async () => {
    t.dropInSetup();
    t.drop();
    await vi.advanceTimersByTimeAsync(1500);
    expect(m.link).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(8000);
    expect(m.link).toBe('connected');
    t.ride(210, 88);
    expect(m.powerW).toBe(210);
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
    expect(t.log).toEqual(['grade 1.2', 'grade 2', 'grade 2']);
    expect(m.logs.some((l) => l.summary.startsWith('Command lost'))).toBe(false);
  });

  it('eases a held target only after sustained <45 rpm and ramps smoothly back above 58 rpm', async () => {
    t.ride(180, 85);
    m.sendErgTarget(250);
    await vi.advanceTimersByTimeAsync(600);
    // Brief dip < 1.5s should NOT trigger relief
    t.ride(180, 42);
    m.sendErgTarget(250);
    await vi.advanceTimersByTimeAsync(1000);
    t.ride(180, 42);
    m.sendErgTarget(250);
    await vi.advanceTimersByTimeAsync(600);
    // Now sustained >= 1.5s at < 45 rpm triggers 65% relief (163 W)
    t.ride(180, 42);
    m.sendErgTarget(250);
    await vi.advanceTimersByTimeAsync(500);
    expect(t.log.slice(-2)).toEqual(['erg 250', 'erg 163']);

    // Spinning back up >= 58 rpm ramps smoothly back to 250 W over 2.5s
    t.ride(190, 75);
    m.sendErgTarget(250);
    await vi.advanceTimersByTimeAsync(1250);
    t.ride(210, 80);
    m.sendErgTarget(250);
    await vi.advanceTimersByTimeAsync(1350);
    t.ride(240, 85);
    m.sendErgTarget(250);
    await vi.advanceTimersByTimeAsync(300);
    const ergLogs = t.log.filter((l) => l.startsWith('erg ')).map((l) => Number(l.slice(4)));
    expect(ergLogs[ergLogs.length - 1]).toBe(250);
    expect(ergLogs.some((w) => w > 163 && w < 250)).toBe(true);
  });

  it('takes the load off when the legs stand still, and builds up again when they turn', async () => {
    const hold = async (watts: number, rpm: number, ms: number) => {
      for (let at = 0; at < ms; at += 400) {
        t.ride(watts, rpm);
        m.sendErgTarget(400);
        await vi.advanceTimersByTimeAsync(400);
      }
    };
    await hold(400, 90, 800);
    t.log.length = 0;
    await hold(0, 0, 3000);
    expect(t.log).toEqual(['erg 90']);
    t.log.length = 0;
    await hold(150, 75, 6000);
    const watts = t.log.map((l) => Number(l.slice(4)));
    expect(watts[watts.length - 1]).toBe(400);
    watts.forEach((w, i) => expect(w - (watts[i - 1] ?? 90)).toBeLessThanOrEqual(30));
  });

  it('comes back flat after a dropout, also when the ride has ended meanwhile', async () => {
    m.sendErgTarget(380);
    await vi.advanceTimersByTimeAsync(100);
    t.drop(1);
    m.sendSimGrade(0, 100, { immediate: true }); // the ride ends, and nobody hears it
    t.log.length = 0;
    await vi.advanceTimersByTimeAsync(10000);
    expect(m.link).toBe('connected');
    expect(t.log[t.log.length - 1]).toBe('grade 0');
  });

  it('says the last word again when it gets lost', async () => {
    m.sendErgTarget(380);
    await vi.advanceTimersByTimeAsync(100);
    const cp = t.chars[BLE_UUIDS.FTMS_CONTROL_POINT];
    const write = cp.writeValue;
    cp.writeValue = async () => {
      cp.writeValue = write;
      throw new Error('GATT error');
    };
    m.sendSimGrade(0, 100, { immediate: true });
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.log[t.log.length - 1]).toBe('grade 0');
  });

  it('encodes cobbles crr, draft-scaled cw, and wind in FTMS 0x11 packets', async () => {
    const rawWrites: Uint8Array[] = [];
    const origWrite = t.chars[BLE_UUIDS.FTMS_CONTROL_POINT].writeValue;
    t.chars[BLE_UUIDS.FTMS_CONTROL_POINT].writeValue = async (data: BufferSource) => {
      const u8 = new Uint8Array(data as ArrayBuffer);
      rawWrites.push(u8.slice());
      return origWrite(data);
    };
    m.sendSimGrade(3.0, 100, { crr: 0.0082, draftFactor: 0.4, headwindMs: 5.0, immediate: true });
    await vi.advanceTimersByTimeAsync(100);
    expect(rawWrites.length).toBe(1);
    const p = rawWrites[0];
    const view = new DataView(p.buffer, p.byteOffset, p.byteLength);
    expect(p[0]).toBe(0x11);
    expect(view.getInt16(1, true)).toBe(5000); // 5.0 m/s * 1000
    expect(view.getInt16(3, true)).toBe(300);  // 3.0% * 100
    expect(p[5]).toBe(Math.round(0.0082 * 10000)); // 82
    expect(p[6]).toBe(Math.round(0.42 * (1 - 0.4 * 0.7) * 100)); // 30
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

  it('skips RX log formatting while logging is disabled and notifies subscribeLink only on link changes', async () => {
    let linkCalls = 0;
    const unsubLink = m.subscribeLink(() => {
      linkCalls++;
    });

    const beforeLogs = m.logs.length;
    t.ride(240, 90);
    t.ride(245, 91);
    expect(m.logs.length).toBe(beforeLogs);
    expect(linkCalls).toBe(0);

    m.setLoggingEnabled(true);
    t.ride(250, 92);
    expect(m.logs.length).toBeGreaterThan(beforeLogs);
    expect(linkCalls).toBe(0);

    t.drop(0);
    expect(linkCalls).toBeGreaterThanOrEqual(1);
    unsubLink();
  });
});

it('reads control answers and halves descents', () => {
  expect(parseFtmsControlResponse(dv(0x80, 0x11, 0x01))).toEqual({ opcode: 0x11, ok: true, lostControl: false });
  expect(parseFtmsControlResponse(dv(0x01, 0x11, 0x01))).toBeNull();
  expect(trainerGrade(8, 50)).toBe(4);
  expect(trainerGrade(-8, 50)).toBe(-2);
});

describe('Wahoo KICKR BIKE button parsing', () => {
  it('parses left and right steering down/up events', () => {
    expect(parseWahooKickrButtons(dv(0x20, 0x00, 0x81))).toEqual({
      mask: 0x0020,
      pressed: true,
      seq: 1,
      button: 'left_steer',
    });
    expect(parseWahooKickrButtons(dv(0x20, 0x00, 0x01))).toEqual({
      mask: 0x0020,
      pressed: false,
      seq: 1,
      button: 'left_steer',
    });
    expect(parseWahooKickrButtons(dv(0x00, 0x08, 0x82))).toEqual({
      mask: 0x0800,
      pressed: true,
      seq: 2,
      button: 'right_steer',
    });
    expect(parseWahooKickrButtons(dv(0x00, 0x08, 0x02))).toEqual({
      mask: 0x0800,
      pressed: false,
      seq: 2,
      button: 'right_steer',
    });
  });

  it('ignores 14-byte FF 0F state frames and parses non-steering buttons cleanly', () => {
    expect(parseWahooKickrButtons(dv(0xff, 0x0f, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0))).toBeNull();
    expect(parseWahooKickrButtons(dv(0x02, 0x00, 0x81))?.button).toBe('left_top_front');
    expect(parseWahooKickrButtons(dv(0x00, 0x04, 0x81))?.button).toBe('right_shift_up');
    expect(parseWahooKickrButtons(dv(0x01, 0x00, 0x81))?.button).toBe('left_brake');
    expect(parseWahooKickrButtons(dv(0x20, 0x00))).toBeNull();
  });
});

describe('Zwift Ride / KICKR BIKE Pro steering parsing', () => {
  it('decodes active-low digital steering buttons', () => {
    expect(parseZwiftRideSteering(dv(0x23, 0x08, 0x7e))).toEqual({ left: true, right: false });
    expect(parseZwiftRideSteering(dv(0x23, 0x08, 0x7b))).toEqual({ left: false, right: true });
    expect(parseZwiftRideSteering(dv(0x23, 0x08, 0x7a))).toEqual({ left: true, right: true });
    expect(parseZwiftRideSteering(dv(0x23, 0x08, 0x7f))).toEqual({ left: false, right: false });
    expect(parseZwiftRideButtons(dv(0x23, 0x08, 0x6f))).toEqual({ left: false, right: false, orderBtn: true, cameraBtn: false });
    expect(parseZwiftRideButtons(dv(0x23, 0x08, 0x3f))).toEqual({ left: false, right: false, orderBtn: false, cameraBtn: true });
  });

  it('decodes outward analog paddles and respects the 25 deadzone', () => {
    // zigzag(-50) = 99 (0x63), zigzag(50) = 100 (0x64), zigzag(-20) = 39 (0x27)
    expect(parseZwiftRideSteering(dv(0x23, 0x1a, 0x04, 0x08, 0x00, 0x10, 0x63))).toEqual({ left: true, right: false });
    expect(parseZwiftRideSteering(dv(0x23, 0x1a, 0x04, 0x08, 0x01, 0x10, 0x64))).toEqual({ left: false, right: true });
    expect(parseZwiftRideSteering(dv(0x23, 0x1a, 0x04, 0x08, 0x00, 0x10, 0x27))).toEqual({ left: false, right: false });
    expect(parseZwiftRideSteering(dv(0x19, 0x08, 0x55))).toBeNull();
  });
});

describe('Wahoo KICKR BIKE gear parsing', () => {
  it('decodes 6-byte update and 11-byte repeat frames and ignores config/invalid packets', () => {
    // Chainring 2 of 2 (idx 1), cassette 7 of 12 (idx 6)
    expect(parseWahooKickrGear(dv(0x01, 0x00, 0x01, 0x06, 0x02, 0x0c))).toEqual({
      front: 2,
      frontCount: 2,
      rear: 7,
      rearCount: 12,
    });
    expect(parseWahooKickrGear(dv(0x07, 0x00, 0x00, 0x03, 0x02, 0x0c, 0, 0, 0, 0, 0))).toEqual({
      front: 1,
      frontCount: 2,
      rear: 4,
      rearCount: 12,
    });
    expect(parseWahooKickrGear(dv(0x02, 0x00, 0x00, 0x00))).toBeNull();
    expect(parseWahooKickrGear(dv(0x01, 0x00, 0x05, 0x01, 0x02, 0x0c))).toBeNull();
    expect(parseWahooKickrGear(dv(0x01, 0x00, 0x00))).toBeNull();
  });
});

function fakeSmartBike(mode: 'wahoo' | 'zwift') {
  const writes: Uint8Array[] = [];
  const makeChar = () => {
    const cbs: Array<(ev: Event) => void> = [];
    const ch = {
      value: undefined as DataView | undefined,
      addEventListener: (_: string, cb: (ev: Event) => void) => void cbs.push(cb),
      startNotifications: async () => ch,
      writeValue: async (data: BufferSource) => {
        writes.push(new Uint8Array(data as ArrayBuffer).slice());
      },
      writeValueWithoutResponse: async (data: BufferSource) => {
        writes.push(new Uint8Array(data as ArrayBuffer).slice());
      },
      emit: (d: DataView) => {
        ch.value = d;
        for (const cb of cbs) cb({ target: ch } as unknown as Event);
      },
    };
    return ch;
  };
  let chars: Record<string, ReturnType<typeof makeChar>> = {};
  let onDrop = () => {};
  const device = {
    name: mode === 'wahoo' ? 'KICKR BIKE 1234' : 'KICKR BIKE PRO 5678',
    addEventListener: (_: string, cb: () => void) => {
      onDrop = cb;
    },
    gatt: {
      connected: true,
      connect: async () => {
        chars = {
          [String(BLE_UUIDS.FTMS_INDOOR_BIKE_DATA)]: makeChar(),
          [String(BLE_UUIDS.FTMS_CONTROL_POINT)]: makeChar(),
        };
        if (mode === 'wahoo') {
          chars[BLE_UUIDS.WAHOO_BIKE_BUTTONS] = makeChar();
          chars[BLE_UUIDS.WAHOO_BIKE_GEAR] = makeChar();
        } else {
          chars[BLE_UUIDS.ZWIFT_CTRL_ASYNC] = makeChar();
          chars[BLE_UUIDS.ZWIFT_CTRL_SYNC_RX] = makeChar();
          chars[BLE_UUIDS.ZWIFT_CTRL_SYNC_TX] = makeChar();
        }
        return {
          getPrimaryService: async (svcUuid: number | string) => {
            if (svcUuid === BLE_UUIDS.FTMS_SERVICE) {
              return {
                getCharacteristic: async (u: number | string) => {
                  const c = chars[String(u)];
                  if (!c) throw new Error('missing char');
                  return c;
                },
              };
            }
            if (mode === 'wahoo' && svcUuid === BLE_UUIDS.WAHOO_BIKE_SERVICE) {
              return { getCharacteristic: async (u: number | string) => chars[String(u)] };
            }
            if (mode === 'zwift' && svcUuid === BLE_UUIDS.ZWIFT_CTRL_SERVICE) {
              return { getCharacteristic: async (u: number | string) => chars[String(u)] };
            }
            throw new Error(`service ${svcUuid} not found`);
          },
        };
      },
      disconnect: () => onDrop(),
    },
  };
  return { device, writes, getChar: (u: number | string) => chars[String(u)], drop: () => onDrop() };
}

describe('BleTrainerManager Wahoo & Zwift steering integration', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('handles Wahoo KICKR BIKE steering, Swap L/R, hood actions, gear display, diagnostics, stale release, and reconnect', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
    const bike = fakeSmartBike('wahoo');
    vi.stubGlobal('navigator', { bluetooth: { requestDevice: async () => bike.device } });
    const m = new BleTrainerManager();
    let steerEvents = 0;
    const actions: BleBikeAction[] = [];
    m.subscribeSteering(() => steerEvents++);
    m.subscribeBikeAction((a) => actions.push(a));

    await m.connectSmartTrainer();
    expect(m.hasSteering).toBe(true);
    expect(m.steeringSource).toBe('wahoo');
    expect(m.steerInput).toBe(0);
    expect(m.gear).toBeNull();

    const btn = bike.getChar(BLE_UUIDS.WAHOO_BIKE_BUTTONS);
    const gearCh = bike.getChar(BLE_UUIDS.WAHOO_BIKE_GEAR);

    // Gear updates cleanly
    gearCh.emit(dv(0x01, 0x00, 0x01, 0x06, 0x02, 0x0c));
    expect(m.gear).toEqual({ front: 2, frontCount: 2, rear: 7, rearCount: 12 });

    btn.emit(dv(0x20, 0x00, 0x81)); // Left down
    expect(m.steerInput).toBe(-1);
    expect(m.lastButtonLabel).toBe('Steer Left');
    expect(m.lastButtonHex).toBe('20 00 81');

    // Swap L/R inverts direction immediately
    m.setInvertSteering(true);
    expect(m.steerInput).toBe(1);
    m.setInvertSteering(false);
    expect(m.steerInput).toBe(-1);

    // Duplicate packet (same mask, pressed, seq) is ignored
    const eventsBeforeDup = steerEvents;
    btn.emit(dv(0x20, 0x00, 0x81));
    expect(steerEvents).toBe(eventsBeforeDup);

    // Simultaneous left + right cancels to 0
    btn.emit(dv(0x00, 0x08, 0x82)); // Right down
    expect(m.steerInput).toBe(0);

    // Releasing left leaves right held
    btn.emit(dv(0x20, 0x00, 0x01)); // Left up
    expect(m.steerInput).toBe(1);

    // Hood buttons act on press only: left steps through the team orders both ways, right is next order and camera
    btn.emit(dv(0x00, 0x01, 0x83)); // right_top_front down
    btn.emit(dv(0x00, 0x01, 0x03)); // right_top_front up
    btn.emit(dv(0x80, 0x00, 0x84)); // right_top_back down
    btn.emit(dv(0x02, 0x00, 0x85)); // left_top_front down
    btn.emit(dv(0x04, 0x00, 0x86)); // left_top_back down
    expect(actions).toEqual(['cycle_order', 'cycle_camera', 'cycle_order', 'cycle_order_back']);

    // Stale safety auto-releases after 6000 ms if release packet is dropped
    await vi.advanceTimersByTimeAsync(6100);
    expect(m.steerInput).toBe(0);

    // Disconnect clears steering & gear, reconnect restores steering
    bike.drop();
    expect(m.hasSteering).toBe(false);
    expect(m.steeringSource).toBeNull();
    expect(m.gear).toBeNull();
    expect(m.lastButtonHex).toBeNull();
    await vi.advanceTimersByTimeAsync(600);
    expect(m.link).toBe('connected');
    expect(m.hasSteering).toBe(true);
    expect(m.steeringSource).toBe('wahoo');

    m.disconnectAll();
  });

  it('sends RideOn handshake and reads 0x23 steering and edge-triggered A/Y actions on KICKR BIKE Pro', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
    const bike = fakeSmartBike('zwift');
    vi.stubGlobal('navigator', { bluetooth: { requestDevice: async () => bike.device } });
    const m = new BleTrainerManager();
    const actions: BleBikeAction[] = [];
    m.subscribeBikeAction((a) => actions.push(a));

    await m.connectSmartTrainer();
    expect(m.hasSteering).toBe(true);
    expect(m.steeringSource).toBe('zwift');
    // Verify RideOn handshake was written
    expect(bike.writes.some((w) => String.fromCharCode(...w) === 'RideOn')).toBe(true);

    const asyncCh = bike.getChar(BLE_UUIDS.ZWIFT_CTRL_ASYNC);
    asyncCh.emit(dv(0x23, 0x08, 0x7e));
    expect(m.steerInput).toBe(-1);
    asyncCh.emit(dv(0x23, 0x08, 0x7b));
    expect(m.steerInput).toBe(1);
    asyncCh.emit(dv(0x23, 0x08, 0x7f));
    expect(m.steerInput).toBe(0);

    // Hold A (0x6f) repeatedly -> fires once; release; press Y (0x3f) -> fires once
    asyncCh.emit(dv(0x23, 0x08, 0x6f));
    asyncCh.emit(dv(0x23, 0x08, 0x6f));
    asyncCh.emit(dv(0x23, 0x08, 0x7f));
    asyncCh.emit(dv(0x23, 0x08, 0x3f));
    expect(actions).toEqual(['cycle_order', 'cycle_camera']);

    m.disconnectAll();
  });
});
