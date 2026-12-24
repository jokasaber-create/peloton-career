import { CareerState } from '../types/game';
import { readLook } from '../data/riderLook';
import { FAN_GEAR, readStyle } from '../data/style';
import { createInitialCareer, normalizeSeasonContract, withScouting } from '../engine/career';
import { BUDGET_FEE, hasPerk } from '../engine/teamPerks';
import { migrateCareerDepth } from '../engine/careerDepth';
import { readSpecialty } from '../engine/riderType';
import { readProtege } from '../engine/protege';
import { readSavingFor } from '../engine/upgrades';
import { RECON_TEXT } from '../engine/racePlot';

const STORAGE_KEY = 'peloton-career-save-v1';
const DB_NAME = 'peloton_career_idb';
const STORE_NAME = 'saves';
const SAVE_RECORD_KEY = 'active_career';

export interface CareerStorageAdapter {
  load(): Promise<CareerState>;
  save(state: CareerState): Promise<void>;
  reset(): Promise<CareerState>;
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

function mergeWithDefaults(partial: Partial<CareerState>): CareerState {
  const base = createInitialCareer(partial.riderName, partial.nationality);
  // Older saves carry a value that no longer exists
  delete (partial as Record<string, unknown>).freshness;
  const merged = normalizeSeasonContract({
    ...base,
    ...partial,
    seasonTier: partial.seasonTier ?? 'continental',
    calendarIndex: typeof partial.calendarIndex === 'number' ? partial.calendarIndex : 0,
    trainingDaysLeft: typeof partial.trainingDaysLeft === 'number' ? partial.trainingDaysLeft : 2,
    calendarResults: partial.calendarResults && typeof partial.calendarResults === 'object' ? partial.calendarResults : {},
    seasonCompleted: Boolean(partial.seasonCompleted),
    fitness: typeof partial.fitness === 'number' ? Math.max(0, Math.min(100, partial.fitness)) : 62,
    calendarVariant: Number.isInteger(partial.calendarVariant) ? partial.calendarVariant! : 0,
    raceRecords: partial.raceRecords && typeof partial.raceRecords === 'object' ? partial.raceRecords : {},
    tourRecord: partial.tourRecord && typeof partial.tourRecord.best === 'number' ? partial.tourRecord : null,
    protege: readProtege(partial.protege),
    titleHolder: partial.titleHolder?.riderId ? partial.titleHolder : null,
    camp: partial.camp && typeof partial.camp.seasonNumber === 'number' ? partial.camp : null,
    savingFor: readSavingFor(partial),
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
    history: Array.isArray(partial.history) ? partial.history : [],
    workoutLogs: Array.isArray(partial.workoutLogs) ? partial.workoutLogs : [],
  });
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

class LocalCareerStorage implements CareerStorageAdapter {
  async load(): Promise<CareerState> {
    const db = await openDb();
    if (db) {
      const fromIdb = await new Promise<CareerState | null>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const req = tx.objectStore(STORE_NAME).get(SAVE_RECORD_KEY);
          req.onsuccess = () => resolve((req.result as CareerState) ?? null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
      if (fromIdb) return mergeWithDefaults(fromIdb);
    }

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return mergeWithDefaults(JSON.parse(raw) as Partial<CareerState>);
      }
    } catch {
      // ignore storage corruption
    }
    return createInitialCareer();
  }

  async save(state: CareerState): Promise<void> {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota error
    }
    const db = await openDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(state, SAVE_RECORD_KEY);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  }

  async reset(): Promise<CareerState> {
    const fresh = createInitialCareer();
    await this.save(fresh);
    return fresh;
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

export const careerStorage: CareerStorageAdapter = new LocalCareerStorage();
