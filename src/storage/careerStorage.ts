import { CareerState } from '../types/game';
import { readLook } from '../data/riderLook';
import { EDITION_COUNT, migrateCalendarVariant } from '../data/seasonCalendar';
import { raceNameToday } from '../data/retiredRaces';
import { normalizeDistanceScale } from '../data/stages';
import { FAN_GEAR, readStyle } from '../data/style';
import { createInitialCareer, normalizeSeasonContract, withScouting } from '../engine/career';
import { BUDGET_FEE, hasPerk } from '../engine/teamPerks';
import { migrateCareerDepth } from '../engine/careerDepth';
import { readRouteBests } from '../engine/routeBest';
import { readSpecialty } from '../engine/riderType';
import { readClub } from '../engine/club';
import { readProject, readTeamTable } from '../engine/project';
import { renameRecords } from '../engine/raceMemory';
import { restoreSeason } from '../engine/seasonRaces';
import { readCrew } from '../engine/crew';
import { readProtege } from '../engine/protege';
import { readSeasonEvent } from '../engine/seasonEvents';
import { readSavingFor } from '../engine/upgrades';
import { RECON_TEXT } from '../engine/racePlot';

const STORAGE_KEY = 'peloton-career-save-v1';
const DB_NAME = 'peloton_career_idb';
const STORE_NAME = 'saves';
const SAVE_RECORD_KEY = 'active_career';
const BACKUP_RECORD_KEY = 'backup_career';
const RIDE_RECORD_KEY = 'ride_in_progress';
const BACKUP_EVERY_MS = 12 * 3600_000;

export const CAREER_SLOT_IDS = ['slot-1', 'slot-2', 'slot-3', 'slot-4'] as const;
export type CareerSlotId = (typeof CAREER_SLOT_IDS)[number];

export function isValidSlotId(v: unknown): v is CareerSlotId {
  return typeof v === 'string' && (CAREER_SLOT_IDS as readonly string[]).includes(v);
}

export function slotLabel(slotId: CareerSlotId): string {
  const idx = CAREER_SLOT_IDS.indexOf(slotId);
  return `Slot ${idx >= 0 ? idx + 1 : 1}`;
}

export interface CareerSlotSummary {
  slotId: CareerSlotId;
  occupied: boolean;
  savedAtMs: number | null;
  career: CareerState | null;
}

const ACTIVE_SLOT_LS_KEY = 'peloton-career-active-slot-v1';
const MIGRATED_LS_KEY = 'peloton-career-slots-migrated-v1';
const ACTIVE_SLOT_IDB_KEY = 'active_slot_id';
const MIGRATED_IDB_KEY = 'slots_migrated';

const slotLsKey = (slotId: CareerSlotId) => `peloton-career-slot-${slotId}-v1`;
const slotIdbKey = (slotId: CareerSlotId) => `slot:${slotId}`;
const slotBackupIdbKey = (slotId: CareerSlotId) => `backup:${slotId}`;

export interface CareerStorageAdapter {
  load(): Promise<CareerState>;
  save(state: CareerState): Promise<void>;
  reset(): Promise<CareerState>;
  getActiveSlotId(): Promise<CareerSlotId>;
  setActiveSlotId(slotId: CareerSlotId): Promise<void>;
  listSlots(): Promise<CareerSlotSummary[]>;
  loadSlot(slotId: CareerSlotId): Promise<CareerState | null>;
  saveSlot(slotId: CareerSlotId, state: CareerState): Promise<CareerSlotSummary>;
  deleteSlot(slotId: CareerSlotId): Promise<void>;
  exportJson(state: CareerState): string;
  importJson(jsonText: string): CareerState;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readCalendarVariant(saved: Partial<CareerState>): number {
  const variant = Number.isInteger(saved.calendarVariant) ? Math.max(0, saved.calendarVariant!) : 0;
  if (saved.calendarEditions !== undefined) return variant;
  const hasBegun = !!saved.contract || !!saved.calendarIndex || !!saved.seasonCompleted || Object.keys(saved.calendarResults ?? {}).length > 0;
  return migrateCalendarVariant(variant, hasBegun);
}

function mergeWithDefaults(partial: Partial<CareerState>): CareerState {
  const base = createInitialCareer(partial.riderName, partial.nationality);
  // Older saves carry a value that no longer exists
  delete (partial as Record<string, unknown>).freshness;
  const merged = restoreSeason(normalizeSeasonContract({
    ...base,
    ...partial,
    seasonTier: partial.seasonTier ?? 'continental',
    distanceScale: normalizeDistanceScale(partial.distanceScale),
    calendarIndex: typeof partial.calendarIndex === 'number' ? partial.calendarIndex : 0,
    trainingDaysLeft: typeof partial.trainingDaysLeft === 'number' ? partial.trainingDaysLeft : 2,
    freeRideSpThisBlock: typeof partial.freeRideSpThisBlock === 'number' ? Math.max(0, partial.freeRideSpThisBlock) : 0,
    freeRideSegmentPrs: (() => {
      if (!partial.freeRideSegmentPrs || typeof partial.freeRideSegmentPrs !== 'object') return {};
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(partial.freeRideSegmentPrs)) {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v;
      }
      return out;
    })(),
    routeBests: readRouteBests(partial.routeBests),
    routesRidden: Object.fromEntries(Object.entries(partial.routesRidden ?? {}).filter(([, season]) => Number.isInteger(season))),
    calendarResults: partial.calendarResults && typeof partial.calendarResults === 'object' ? partial.calendarResults : {},
    seasonCompleted: Boolean(partial.seasonCompleted),
    fitness: typeof partial.fitness === 'number' ? Math.max(0, Math.min(100, partial.fitness)) : 62,
    calendarVariant: readCalendarVariant(partial),
    calendarEditions: EDITION_COUNT,
    raceRecords: partial.raceRecords && typeof partial.raceRecords === 'object' ? renameRecords(partial.raceRecords) : {},
    tourRecord: partial.tourRecord && typeof partial.tourRecord.best === 'number' ? partial.tourRecord : null,
    protege: readProtege(partial.protege),
    crew: readCrew(partial.crew),
    club: readClub(partial.club),
    titleHolder: partial.titleHolder?.riderId ? partial.titleHolder : null,
    camp: partial.camp && typeof partial.camp.seasonNumber === 'number' ? partial.camp : null,
    savingFor: readSavingFor(partial),
    seasonEvent: readSeasonEvent(partial.seasonEvent),
    project: readProject(partial.project),
    teamTable: readTeamTable(partial.teamTable),
    pastEvents: Array.isArray(partial.pastEvents) ? partial.pastEvents : [],
    bigRaceId: typeof partial.bigRaceId === 'string' ? partial.bigRaceId : null,
    demandLevel: typeof partial.demandLevel === 'number' ? Math.max(0, Math.min(3, partial.demandLevel)) : 0,
    recon: partial.recon?.eventId && partial.recon.plot in RECON_TEXT ? partial.recon : null,
    daysOff: partial.daysOff?.eventId && Array.isArray(partial.daysOff.used) ? partial.daysOff : null,
    seasonGoals: Array.isArray(partial.seasonGoals)
      ? partial.seasonGoals.map((g) => (g.kind === 'fitness' ? { ...g, title: `Reach form ${g.target}` } : g))
      : base.seasonGoals,
    managerTrust: typeof partial.managerTrust === 'number' ? Math.max(0, Math.min(100, partial.managerTrust)) : 55,
    challenges: partial.challenges && typeof partial.challenges === 'object' ? partial.challenges : {},
    specialty: readSpecialty(partial.specialty),
    look: readLook(partial.look),
    style: readStyle(partial.style, Array.isArray(partial.ownedStyle) ? partial.ownedStyle : []),
    ownedStyle: Array.isArray(partial.ownedStyle) ? partial.ownedStyle : [],
    fanGear: Array.isArray(partial.fanGear) ? partial.fanGear.filter((id) => FAN_GEAR.some((g) => g.id === id)) : [],
    framePaint: typeof partial.framePaint === 'string' ? partial.framePaint : null,
    ownedPaints: Array.isArray(partial.ownedPaints) ? partial.ownedPaints : [],
    leaderOffer: partial.leaderOffer === 'open' || partial.leaderOffer === 'declined' ? partial.leaderOffer : 'none',
    seasonStandings:
      partial.seasonStandings && typeof partial.seasonStandings === 'object' ? partial.seasonStandings : {},
    seasonPlaces: partial.seasonPlaces && typeof partial.seasonPlaces === 'object' ? partial.seasonPlaces : {},
    calibration: { ...base.calibration, ...(partial.calibration ?? {}) },
    abilities: { ...base.abilities, ...(partial.abilities ?? {}) },
    skillXp: { ...base.skillXp, ...(partial.skillXp ?? {}) },
    equipped: { ...base.equipped, ...(partial.equipped ?? {}) },
    aeroPreset: { ...base.aeroPreset, ...(partial.aeroPreset ?? {}) },
    climbingPreset: { ...base.climbingPreset, ...(partial.climbingPreset ?? {}) },
    ownedEquipment: Array.isArray(partial.ownedEquipment) ? partial.ownedEquipment : base.ownedEquipment,
    history: Array.isArray(partial.history) ? partial.history.map((h) => ({ ...h, stageName: raceNameToday(h.stageName) })) : [],
    workoutLogs: Array.isArray(partial.workoutLogs) ? partial.workoutLogs : [],
  }));
  // Contracts signed before teams gave anything extra get what the team page now promises
  if (partial.contract && merged.contract && !merged.contract.hasBudgetFee && hasPerk(merged, 'budget')) {
    const { contract } = merged;
    merged.contract = {
      ...contract,
      salaryPerRace: Math.round(contract.salaryPerRace * BUDGET_FEE),
      baseSalaryPerRace: contract.baseSalaryPerRace && Math.round(contract.baseSalaryPerRace * BUDGET_FEE),
      hasBudgetFee: true,
    };
  }
  return migrateCareerDepth(withScouting(merged), partial);
}

type StoredCareer = Partial<CareerState> & { savedAtMs?: number };

/** The newest readable copy along with its timestamp. One damaged copy never takes the career with it. */
function newestReadableWithMeta(
  copies: ReadonlyArray<StoredCareer | null | undefined>
): { career: CareerState; savedAtMs: number | null } | null {
  const byAge = copies
    .filter((c): c is StoredCareer => !!c && typeof c === 'object' && !!c.calibration)
    .sort((a, b) => (b.savedAtMs ?? 0) - (a.savedAtMs ?? 0));
  for (const copy of byAge) {
    try {
      const { savedAtMs, ...career } = copy;
      return {
        career: mergeWithDefaults(career),
        savedAtMs: typeof savedAtMs === 'number' ? savedAtMs : null,
      };
    } catch {
      // Damaged: try the next one
    }
  }
  return null;
}

/** The newest of the copies that can still be read. One damaged copy never takes the career with it. */
export function newestReadable(copies: ReadonlyArray<StoredCareer | null | undefined>): CareerState | null {
  return newestReadableWithMeta(copies)?.career ?? null;
}

async function readRecord<T>(key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Tells whether the record is really stored. */
async function writeRecord(key: string, value: unknown): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      if (value === null) tx.objectStore(STORE_NAME).delete(key);
      else tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/** A ride in progress, kept so that a crash or a closed tab does not cost the rider his kilometres. */
export const ridesInProgress = {
  keep: (ride: unknown) => writeRecord(RIDE_RECORD_KEY, ride),
  clear: () => writeRecord(RIDE_RECORD_KEY, null),
  read: <T>() => readRecord<T>(RIDE_RECORD_KEY),
};

function readLsRaw(key: string): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** False when the browser has no room, or does not let the page store anything. */
function writeLsRaw(key: string, value: string): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function removeLsKey(key: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

function readLsJson<T>(key: string): T | null {
  const raw = readLsRaw(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** The career being ridden as it was stored, unread, for the screen that comes up when the game itself has failed. */
export async function activeSaveText(): Promise<string | null> {
  const slotId = [readLsRaw(ACTIVE_SLOT_LS_KEY), await readRecord<unknown>(ACTIVE_SLOT_IDB_KEY)].find(isValidSlotId) ?? 'slot-1';
  const copies = [await readRecord<StoredCareer>(slotIdbKey(slotId)), readLsJson<StoredCareer>(slotLsKey(slotId))].filter((c) => c !== null);
  const newest = copies.sort((a, b) => (b.savedAtMs ?? 0) - (a.savedAtMs ?? 0))[0];
  return newest ? JSON.stringify(newest) : readLsRaw(STORAGE_KEY);
}

function isRealCareer(career: CareerState): boolean {
  return career.calibrated || Boolean(career.contract) || career.totals.races > 0;
}

export class LocalCareerStorage implements CareerStorageAdapter {
  private migrated = false;

  private async markMigrated(): Promise<void> {
    this.migrated = true;
    writeLsRaw(MIGRATED_LS_KEY, '1');
    await writeRecord(MIGRATED_IDB_KEY, true);
  }

  private async ensureMigrated(): Promise<void> {
    if (this.migrated) return;
    if (readLsRaw(MIGRATED_LS_KEY) === '1' || (await readRecord<boolean>(MIGRATED_IDB_KEY)) === true) {
      await this.markMigrated();
      return;
    }

    // If any slot already holds data, do not overwrite or re-import legacy save.
    for (const slotId of CAREER_SLOT_IDS) {
      if (readLsJson<StoredCareer>(slotLsKey(slotId)) || (await readRecord<StoredCareer>(slotIdbKey(slotId)))) {
        await this.markMigrated();
        return;
      }
    }

    const legacy = newestReadableWithMeta([
      await readRecord<StoredCareer>(SAVE_RECORD_KEY),
      readLsJson<StoredCareer>(STORAGE_KEY),
      await readRecord<StoredCareer>(BACKUP_RECORD_KEY),
    ]);

    if (legacy && isRealCareer(legacy.career)) {
      const savedAtMs = legacy.savedAtMs ?? Date.now();
      const stored: StoredCareer = { ...legacy.career, savedAtMs };
      writeLsRaw(slotLsKey('slot-1'), JSON.stringify(stored));
      await writeRecord(slotIdbKey('slot-1'), stored);
      writeLsRaw(ACTIVE_SLOT_LS_KEY, 'slot-1');
      await writeRecord(ACTIVE_SLOT_IDB_KEY, 'slot-1');
    }

    await this.markMigrated();
  }

  async getActiveSlotId(): Promise<CareerSlotId> {
    await this.ensureMigrated();
    const fromLs = readLsRaw(ACTIVE_SLOT_LS_KEY);
    if (isValidSlotId(fromLs)) return fromLs;
    const fromIdb = await readRecord<unknown>(ACTIVE_SLOT_IDB_KEY);
    if (isValidSlotId(fromIdb)) return fromIdb;
    return 'slot-1';
  }

  async setActiveSlotId(slotId: CareerSlotId): Promise<void> {
    await this.ensureMigrated();
    writeLsRaw(ACTIVE_SLOT_LS_KEY, slotId);
    await writeRecord(ACTIVE_SLOT_IDB_KEY, slotId);
  }

  private async readSlotMeta(slotId: CareerSlotId): Promise<CareerSlotSummary> {
    const [idbSlot, idbBackup] = await Promise.all([
      readRecord<StoredCareer>(slotIdbKey(slotId)),
      readRecord<StoredCareer>(slotBackupIdbKey(slotId)),
    ]);
    const localSlot = readLsJson<StoredCareer>(slotLsKey(slotId));
    const found = newestReadableWithMeta([idbSlot, localSlot, idbBackup]);
    if (!found) {
      return { slotId, occupied: false, savedAtMs: null, career: null };
    }
    return {
      slotId,
      occupied: true,
      savedAtMs: found.savedAtMs,
      career: found.career,
    };
  }

  async listSlots(): Promise<CareerSlotSummary[]> {
    // Ask the browser not to clear the careers when the disk runs full
    if (typeof navigator !== 'undefined') void navigator.storage?.persist?.().catch(() => false);
    await this.ensureMigrated();
    return Promise.all(CAREER_SLOT_IDS.map((slotId) => this.readSlotMeta(slotId)));
  }

  async loadSlot(slotId: CareerSlotId): Promise<CareerState | null> {
    await this.ensureMigrated();
    const meta = await this.readSlotMeta(slotId);
    if (meta.career) {
      const backup = await readRecord<StoredCareer>(slotBackupIdbKey(slotId));
      if (Date.now() - (backup?.savedAtMs ?? 0) > BACKUP_EVERY_MS) {
        void writeRecord(slotBackupIdbKey(slotId), { ...meta.career, savedAtMs: Date.now() });
      }
    }
    return meta.career;
  }

  async saveSlot(slotId: CareerSlotId, state: CareerState): Promise<CareerSlotSummary> {
    const savedAtMs = Date.now();
    const stored: StoredCareer = { ...state, savedAtMs };
    const isInLocal = writeLsRaw(slotLsKey(slotId), JSON.stringify(stored));
    const isInDb = await writeRecord(slotIdbKey(slotId), stored);
    // One of the two is enough. With neither, the player has to know before he closes the tab
    if (!isInLocal && !isInDb) throw new Error('No room to save the career.');
    const backup = await readRecord<StoredCareer>(slotBackupIdbKey(slotId));
    if (savedAtMs - (backup?.savedAtMs ?? 0) > BACKUP_EVERY_MS) {
      void writeRecord(slotBackupIdbKey(slotId), stored);
    }
    writeLsRaw(ACTIVE_SLOT_LS_KEY, slotId);
    await writeRecord(ACTIVE_SLOT_IDB_KEY, slotId);
    await this.markMigrated();
    return { slotId, occupied: true, savedAtMs, career: state };
  }

  async deleteSlot(slotId: CareerSlotId): Promise<void> {
    await this.ensureMigrated();
    removeLsKey(slotLsKey(slotId));
    await writeRecord(slotIdbKey(slotId), null);
    await writeRecord(slotBackupIdbKey(slotId), null);
    await this.markMigrated();

    const currentActive = readLsRaw(ACTIVE_SLOT_LS_KEY) ?? (await readRecord<unknown>(ACTIVE_SLOT_IDB_KEY));
    if (currentActive === slotId) {
      const remaining = await Promise.all(CAREER_SLOT_IDS.map((id) => this.readSlotMeta(id)));
      const nextSlot = remaining.find((s) => s.occupied)?.slotId ?? 'slot-1';
      writeLsRaw(ACTIVE_SLOT_LS_KEY, nextSlot);
      await writeRecord(ACTIVE_SLOT_IDB_KEY, nextSlot);
    }
  }

  async load(): Promise<CareerState> {
    // Ask the browser not to clear the career when the disk runs full
    void navigator.storage?.persist?.().catch(() => false);
    await this.ensureMigrated();
    const active = await this.getActiveSlotId();
    const loaded = await this.loadSlot(active);
    if (loaded) return loaded;
    const all = await Promise.all(CAREER_SLOT_IDS.map((id) => this.readSlotMeta(id)));
    return all.find((s) => s.occupied && s.career)?.career ?? createInitialCareer();
  }

  async save(state: CareerState): Promise<void> {
    const active = await this.getActiveSlotId();
    await this.saveSlot(active, state);
  }

  async reset(): Promise<CareerState> {
    const active = await this.getActiveSlotId();
    await this.deleteSlot(active);
    return createInitialCareer();
  }

  exportJson(state: CareerState): string {
    return JSON.stringify(
      {
        app: 'peloton-career',
        exportedAt: new Date().toISOString(),
        career: state,
      },
      null,
      2
    );
  }

  importJson(jsonText: string): CareerState {
    const parsed = JSON.parse(jsonText);
    const data = parsed?.career ?? parsed;
    if (!data || typeof data !== 'object' || !data.calibration) {
      throw new Error('Invalid Peloton Career save file.');
    }
    return mergeWithDefaults(data as Partial<CareerState>);
  }
}

/**
 * Tells when another tab has saved or cleared a career. Two tabs that each go on from what they read at the start
 * would write over each other's races.
 */
export function onSavedElsewhere(tell: (slotId: CareerSlotId) => void): () => void {
  const hear = (e: StorageEvent) => {
    const slotId = CAREER_SLOT_IDS.find((id) => slotLsKey(id) === e.key);
    if (slotId) tell(slotId);
  };
  window.addEventListener('storage', hear);
  return () => window.removeEventListener('storage', hear);
}

export const careerStorage: CareerStorageAdapter = new LocalCareerStorage();
