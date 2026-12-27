import { describe, expect, it } from 'vitest';
import { BIG_FIVE_PAINT, EQUIPMENT_CATALOG, FRAME_PAINTS, LEGEND_PAINT } from '../../data/equipmentAndSkills';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState, RaceResultEntry } from '../../types/game';
import { applyRaceCompletion, createInitialCareer, purchaseEquipment, startMiniTour } from '../career';
import { BIG_FIVE, bigFiveLine, gradeFor, newTrophies, trophyPaints, trophyShelf } from '../trophies';
import { buyPaint, frameColor, moneyTarget, nextPart, olderParts, saveFor } from '../upgrades';

const base = (over: Partial<CareerState> = {}): CareerState => ({ ...createInitialCareer('Test Rider', 'DEN'), ...over });
const record = (best: number, bestYear = 2029) => ({ starts: 1, wins: best === 1 ? 1 : 0, best, bestYear, lastWinner: null, lastYear: bestYear });
const field = (place: number): RaceResultEntry[] =>
  Array.from({ length: 12 }, (_, i) => {
    const isPlayer = i + 1 === place;
    return {
      position: i + 1, riderId: isPlayer ? 'player' : `r${i < place ? i + 1 : i}`, name: isPlayer ? 'You' : `Rider ${i}`, teamId: 'uae', teamCode: 'UAE', isPlayer,
      timeSec: 1000 + i * 10, gapSec: i * 10, avgWatts: 250, sprintPoints: 0, komPoints: 0,
    } as unknown as RaceResultEntry;
  });
const reload = (c: unknown) => careerStorage.importJson(JSON.stringify(c));

describe('Big Five', () => {
  it('names races that are on the calendar', () => {
    for (const d of BIG_FIVE) {
      const evs = [0, 1, 2, 3, 4, 5].map((v) => getSeasonCalendar('worldtour', v).find((e) => e.id === d.event)!);
      expect(evs.every(Boolean)).toBe(true);
      if (d.id !== 'tour') expect(evs.some((e) => e.name === d.name)).toBe(true);
    }
  });

  it('grades the best place', () => {
    expect([1, 2, 3, 4, 10, 11].map(gradeFor)).toEqual(['gold', 'silver', 'silver', 'bronze', 'bronze', null]);
    const c = base({ raceRecords: { [BIG_FIVE[0].name]: record(2), [BIG_FIVE[1].name]: record(14) } });
    expect(trophyShelf(c).map((t) => t.grade)).toEqual(['silver', null, null, null, null]);
    expect(newTrophies(base(), c)).toEqual([{ id: 'cobbles', grade: 'silver', from: undefined }]);
    expect(newTrophies(c, c)).toEqual([]);
  });

  it('knows when a race comes round again', () => {
    const c = base({ seasonTier: 'worldtour', seasonNumber: 5, calendarVariant: 4, calendarIndex: 1 });
    for (const { def, nextYear } of trophyShelf(c)) {
      expect(nextYear).toBeGreaterThanOrEqual(2030);
      const calendar = getSeasonCalendar('worldtour', nextYear! - 2026);
      expect(calendar.some((e) => e.id === def.event && (def.id === 'tour' || e.name === def.name))).toBe(true);
    }
    expect(trophyShelf(base())[0].nextYear).toBeNull();
  });

  it('reads old results but never guesses a Tour', () => {
    const old = JSON.parse(careerStorage.exportJson(base({ raceRecords: { [BIG_FIVE[2].name]: record(1) } }))).career;
    delete old.tourRecord;
    delete old.savingFor;
    old.totals.tours = 3;
    const c = reload(old);
    expect([c.tourRecord, c.savingFor]).toEqual([null, null]);
    expect(trophyShelf(c)[2].grade).toBe('gold');
    expect(bigFiveLine(c, { name: BIG_FIVE[2].name })).toBe('One of the Big Five. Your best: gold.');
    expect(bigFiveLine(c, { name: 'Skagen Coastal GP' })).toBeNull();
  });

  it.each([0, 1])('files the Tour overall after the last stage, calendar %i', (variant) => {
    const tour = getSeasonCalendar('worldtour', variant).filter((e) => e.isTourStage);
    let c = startMiniTour(base({ seasonTier: 'worldtour', seasonNumber: 4, calendarVariant: variant, calendarIndex: 2 }), tour.map((e) => e.id));
    [5, 1, 2].forEach((place, i) => {
      expect(c.tourRecord).toBeNull();
      const done = applyRaceCompletion(c, buildStageFromCalendarEvent(tour[i]), field(place), [], 600);
      c = done.career;
      expect(done.record.newTrophies?.length).toBe(i === 2 ? 1 : 0);
    });
    expect(c.tourRecord).toMatchObject({ starts: 1, bestYear: 2029 });
    expect(trophyShelf(reload(c))[4].grade).toBe(gradeFor(c.tourRecord!.best));
  });

  it('gives the finishes for the whole set, and never sells them', () => {
    const all = (best: number) => base({ cash: 1e6, tourRecord: { starts: 1, best, bestYear: 2030 }, raceRecords: Object.fromEntries(BIG_FIVE.slice(0, 4).map((d) => [d.name, record(best)])) });
    expect(trophyPaints(all(9)).ownedPaints).toEqual([BIG_FIVE_PAINT.id]);
    const legend = trophyPaints(all(1));
    expect(legend.ownedPaints).toEqual([BIG_FIVE_PAINT.id, LEGEND_PAINT.id]);
    expect(frameColor(buyPaint(legend, LEGEND_PAINT.id), '#000')).toBe(LEGEND_PAINT.hex);
    expect(buyPaint(all(9), LEGEND_PAINT.id).ownedPaints).toEqual([]);
  });
});

describe('saving for something', () => {
  it('follows the pick, and lets go once it is bought', () => {
    const c = base({ cash: 20000 });
    expect(moneyTarget(c)!.name).toBe(nextPart(c)!.name);
    const saving = saveFor(c, { kind: 'part', id: 'drive-proto' });
    expect(moneyTarget(saving)).toMatchObject({ price: 18000, isPicked: true });
    expect(reload(saving).savingFor).toEqual({ kind: 'part', id: 'drive-proto' });
    expect(saveFor(saving, { kind: 'part', id: 'drive-proto' }).savingFor).toBeNull();
    expect(purchaseEquipment(saving, 'drive-ultegra').savingFor).not.toBeNull();
    expect(purchaseEquipment(saving, 'drive-proto').savingFor).toBeNull();
    const paint = saveFor(c, { kind: 'paint', id: FRAME_PAINTS[2].id });
    expect(buyPaint(paint, FRAME_PAINTS[2].id).savingFor).toBeNull();
    expect(reload({ ...saving, ownedEquipment: [...saving.ownedEquipment, 'drive-proto'] }).savingFor).toBeNull();
  });

  it('folds only owned parts that are on no setup and slower both ways', () => {
    let c = base({ cash: 1e6 });
    expect(olderParts(c)).toEqual([]);
    for (const p of EQUIPMENT_CATALOG.filter((e) => e.slot === 'drivetrain')) c = purchaseEquipment(c, p.id);
    c = { ...c, aeroPreset: c.equipped, climbingPreset: c.equipped };
    const folded = olderParts(c);
    expect(folded).toContain('drive-ultegra');
    expect(folded).not.toContain(c.equipped.drivetrain);
  });
});

