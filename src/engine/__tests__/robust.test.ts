import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { activeSaveText, LocalCareerStorage, newestReadable } from '../../storage/careerStorage';
import { createInitialCareer } from '../career';
import { ActivityRecorder, DEFAULT_GEO_ANCHOR } from '../activityRecorder';

const saved = (riderName: string, savedAtMs?: number) => ({ ...createInitialCareer(riderName, 'DEN'), savedAtMs });

function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    removeItem: (key: string) => {
      data.delete(key);
    },
    setItem: (key: string, value: string) => {
      data.set(key, String(value));
    },
  };
}

describe('the career survives', () => {
  it('takes the newest copy, whichever place it was kept in', () => {
    expect(newestReadable([saved('Old', 10), saved('New', 20)])!.riderName).toBe('New');
    expect(newestReadable([saved('New', 20), saved('Old', 10)])!.riderName).toBe('New');
    // Saves from before the time was noted still load
    expect(newestReadable([saved('Older version'), null])!.riderName).toBe('Older version');
  });

  it('skips a damaged copy instead of starting over', () => {
    const damaged = { ...saved('Damaged', 99), get seasonGoals(): never { throw new Error('broken'); } };
    expect(newestReadable([damaged, saved('Whole', 1)])!.riderName).toBe('Whole');
    expect(newestReadable([null, undefined])).toBeNull();
  });
});

describe('career save slots', () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', originalDescriptor);
    } else {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
  });

  it('migrates a calibrated legacy single save into slot-1 and sets it active', async () => {
    const legacy = { ...createInitialCareer('Legacy Hero', 'DEN'), calibrated: true, savedAtMs: 123456 };
    globalThis.localStorage.setItem('peloton-career-save-v1', JSON.stringify(legacy));

    const storage = new LocalCareerStorage();
    const slots = await storage.listSlots();
    expect(slots).toHaveLength(4);
    expect(slots[0].occupied).toBe(true);
    expect(slots[0].career?.riderName).toBe('Legacy Hero');
    expect(slots[0].savedAtMs).toBe(123456);
    expect(slots[1].occupied).toBe(false);
    expect(await storage.getActiveSlotId()).toBe('slot-1');
  });

  it('gives the crash screen the career that is being ridden, not the one from before the slots', async () => {
    globalThis.localStorage.setItem('peloton-career-save-v1', JSON.stringify(saved('Before Slots', 5)));
    const storage = new LocalCareerStorage();
    await storage.saveSlot('slot-2', createInitialCareer('Now Riding', 'DEN'));
    expect(storage.importJson((await activeSaveText())!).riderName).toBe('Now Riding');
    globalThis.localStorage.clear();
    expect(await activeSaveText()).toBeNull();
  });

  it('does not migrate an uncalibrated empty legacy career into slot-1', async () => {
    const emptyLegacy = { ...createInitialCareer('Ghost', 'DEN'), calibrated: false };
    globalThis.localStorage.setItem('peloton-career-save-v1', JSON.stringify(emptyLegacy));

    const storage = new LocalCareerStorage();
    const slots = await storage.listSlots();
    expect(slots.every((s) => !s.occupied)).toBe(true);
  });

  it('never resurrects a deleted migrated legacy save on reload', async () => {
    const legacy = { ...createInitialCareer('Migrated One', 'DEN'), calibrated: true };
    globalThis.localStorage.setItem('peloton-career-save-v1', JSON.stringify(legacy));

    const first = new LocalCareerStorage();
    expect((await first.listSlots())[0].occupied).toBe(true);
    await first.deleteSlot('slot-1');

    const second = new LocalCareerStorage();
    const slotsAfterReload = await second.listSlots();
    expect(slotsAfterReload[0].occupied).toBe(false);
  });

  it('stores, loads, and deletes multiple riders independently', async () => {
    const storage = new LocalCareerStorage();
    const r1 = { ...createInitialCareer('Rider One', 'DEN'), calibrated: true };
    const r2 = { ...createInitialCareer('Rider Two', 'BEL'), calibrated: true };
    const r3 = { ...createInitialCareer('Rider Three', 'FRA'), calibrated: true };

    await storage.saveSlot('slot-1', r1);
    await storage.saveSlot('slot-2', r2);
    await storage.saveSlot('slot-3', r3);

    await storage.setActiveSlotId('slot-2');
    await storage.deleteSlot('slot-2');

    const slots = await storage.listSlots();
    expect(slots[0].career?.riderName).toBe('Rider One');
    expect(slots[1].occupied).toBe(false);
    expect(slots[2].career?.riderName).toBe('Rider Three');
    expect(slots[3].occupied).toBe(false);
    expect(await storage.getActiveSlotId()).toBe('slot-1');
  });

  it('says so when there is no room to save at all', async () => {
    const storage = new LocalCareerStorage();
    const { setItem } = globalThis.localStorage;
    globalThis.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
    await expect(storage.saveSlot('slot-1', createInitialCareer('No Room', 'DEN'))).rejects.toThrow(/room/);
    globalThis.localStorage.setItem = setItem;
    await expect(storage.saveSlot('slot-1', createInitialCareer('Room', 'DEN'))).resolves.toMatchObject({ occupied: true });
  });

  it('persists active slot selection and serves it from load()', async () => {
    const storage = new LocalCareerStorage();
    await storage.saveSlot('slot-1', { ...createInitialCareer('Alpha', 'DEN'), calibrated: true });
    await storage.saveSlot('slot-3', { ...createInitialCareer('Gamma', 'NED'), calibrated: true });
    await storage.setActiveSlotId('slot-3');

    const reloaded = new LocalCareerStorage();
    expect(await reloaded.getActiveSlotId()).toBe('slot-3');
    expect((await reloaded.load()).riderName).toBe('Gamma');
  });
});

describe('a ride in progress', () => {
  it('can be copied halfway without ending the recording', () => {
    const start = 1_700_000_000_000;
    const rec = new ActivityRecorder(DEFAULT_GEO_ANCHOR, start, 300);
    const ride = (from: number, to: number) => {
      for (let i = from; i < to; i++) rec.tick(250, 90, 140, 10, i * 10, 0, 0, 0, 1, start + i * 1000, 0);
    };
    ride(0, 120);
    const half = rec.snapshot(start + 120_000);
    ride(120, 240);
    const whole = rec.finish(start + 240_000);
    expect(half.sampleCount).toBeGreaterThan(100);
    expect(half.timerEvents[half.timerEvents.length - 1].type).toBe('stop');
    expect(whole.distanceM).toBeGreaterThan(half.distanceM * 1.9);
    expect(whole.timerEvents.filter((e) => e.type === 'stop')).toHaveLength(1);
  });
});
