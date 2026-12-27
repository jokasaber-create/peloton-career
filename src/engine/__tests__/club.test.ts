import { describe, expect, it } from 'vitest';
import { CareerState } from '../../types/game';
import { TRAINING_ROUTES } from '../../data/trainingRoutes';
import { EQUIPMENT_CATALOG } from '../../data/equipmentAndSkills';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { careerStorage } from '../../storage/careerStorage';
import { createInitialCareer, startNextSeason } from '../career';
import { buyClubItem, clubItem, fanDay, giveLesson, holdFanDay, houseOfRoute, HOUSES, isClubOpen, mixColour, nameYouthRider, nextClubItem, turnPro, turnProBlock, YOUTH_NAMES, youthNames, youthPlace } from '../club';
import { countFans } from '../fans';
import { asRider, talentOf } from '../protege';
import { selectStartListEntries } from '../startList';
import { frameColor, moneyTarget, saveFor, spendHint } from '../upgrades';

const base = (p: Partial<CareerState> = {}): CareerState => ({ ...createInitialCareer('Test Rider', 'DEN'), cash: 500000, skillPoints: 5000, ...p });
const reload = (c: unknown) => careerStorage.importJson(JSON.stringify(c));
const buy = (c: CareerState, n: number) => Array.from({ length: n }).reduce<CareerState>((x) => buyClubItem(x, 'youth'), c);

describe('things with his name on them', () => {
  it('sells everything once and then has nothing more to sell', () => {
    let c = base();
    let spent = 0;
    for (let item = nextClubItem(c); item; item = nextClubItem(c)) {
      const after = buyClubItem(c, item.id);
      expect(c.cash - after.cash).toBe(item.price);
      spent += item.price;
      c = after;
    }
    // Enough to save for long after the bike is finished
    expect(spent).toBeGreaterThan(120000);
    expect(buyClubItem(c, 'bike')).toBe(c);
    const poor = base({ cash: 10 });
    expect(buyClubItem(poor, 'youth')).toBe(poor);
    expect(reload(c).club).toEqual(c.club);
  });

  it('brings a young rider from the van to the start list', () => {
    let c = buy(base({ protege: { id: 'talent-emil', level: 5, races: 30, best: 2 } }), 1);
    expect(nameYouthRider(c, YOUTH_NAMES[0])).toBe(c);
    c = buy(c, 1);
    const [name, other] = youthNames(c.club);
    c = nameYouthRider(c, name);
    expect(turnPro(c)).toBe(c);
    c = buy(c, 1);
    expect(turnProBlock({ ...c, protege: { ...c.protege!, level: 4 } })).toContain('Emil');
    c = giveLesson(c);
    c = turnPro(c);
    expect(c.protege).toMatchObject({ name, level: 2, races: 4, best: null });
    expect(youthNames(c.club)).not.toContain(name);
    expect(c.club.youth.rider).toBeNull();
    const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental', 0)[0]);
    expect(selectStartListEntries(stage, 'coloquick', c.protege).some((e) => e.rider.name === name)).toBe(true);
    const loaded = reload(c);
    expect(talentOf(loaded.protege!).name).toBe(name);
    // The next one is another
    expect(nameYouthRider(c, other).club.youth.rider === null || other !== name).toBe(true);
    expect(asRider(c.protege!, selectStartListEntries(stage, 'coloquick')[0].rider).id).toBe('talent-youth');
  });

  it('files the youth team’s year once, and does better with help', () => {
    const c = buy(base({ seasonNumber: 5 }), 1);
    const next = startNextSeason(c);
    expect(next.club.youth.results).toEqual([{ seasonNumber: 5, place: youthPlace(c) }]);
    expect(next.news.some((n) => n.headline.includes('Junior Cup'))).toBe(true);
    const mean = (x: CareerState) => [1, 2, 3, 4, 5, 6].reduce((s, n) => s + youthPlace({ ...x, seasonNumber: n }), 0);
    expect(mean(giveLesson(giveLesson(buy(c, 3))))).toBeLessThan(mean(c));
  });

  it('adds a little form from the houses', () => {
    const c = base({ fitness: 80 });
    expect(startNextSeason(buyClubItem(buyClubItem(c, 'house-alps'), 'house-low')).fitness - startNextSeason(c).fitness).toBe(4);
    for (const h of HOUSES) expect(TRAINING_ROUTES.some((r) => houseOfRoute(r.id)!.id === h.id)).toBe(true);
  });

  it('holds one fan day a season', () => {
    const c = holdFanDay(base());
    expect(countFans(c)).toBeGreaterThan(countFans(base()));
    expect(holdFanDay(c)).toBe(c);
    expect(fanDay({ ...c, seasonNumber: 2 }).isDone).toBe(false);
  });

  it('paints the bike in his own colour', () => {
    const c = mixColour(buyClubItem(base(), 'bike'), '#123456');
    expect(frameColor(c, '#ffffff')).toBe('#123456');
    expect(mixColour(c, 'red')).toBe(c);
    expect(frameColor({ ...c, framePaint: null }, '#ffffff')).toBe('#ffffff');
    expect(mixColour(base(), '#123456').framePaint).toBeNull();
  });

  it('can be saved for, and is suggested once the bike is finished', () => {
    const poor = saveFor(base({ cash: 100 }), { kind: 'club', id: 'youth' });
    expect(moneyTarget(poor)).toMatchObject({ price: 4000, isPicked: true });
    expect(reload(poor).savingFor).toEqual({ kind: 'club', id: 'youth' });
    expect(buyClubItem({ ...poor, cash: 5000 }, 'youth').savingFor).toBeNull();
    const done = base({ skillPoints: 0, ownedEquipment: EQUIPMENT_CATALOG.map((e) => e.id) });
    expect(spendHint(done)).toMatchObject({ kind: 'buy', target: { kind: 'club', id: clubItem(done, 'youth')!.id } });
  });

  it('starts empty in older saves', () => {
    const { club: _, ...old } = base();
    expect(reload(old).club).toEqual(createInitialCareer().club);
    expect(reload({ ...old, club: { houses: ['gone'], youth: { stage: 99 } } }).club).toMatchObject({ houses: [], youth: { stage: 4, lessons: 0 } });
  });

  it('stays out of sight until it can mean something', () => {
    const c = base({ seasonNumber: 1, cash: 600 });
    expect(isClubOpen(c)).toBe(false);
    expect(isClubOpen({ ...c, cash: 4000 })).toBe(true);
    expect(isClubOpen({ ...c, seasonNumber: 2 })).toBe(true);
    expect(isClubOpen({ ...buyClubItem({ ...c, cash: 4000 }, 'youth'), cash: 0 })).toBe(true);
  });

  it('puts the routes in the south near a house in the south', () => {
    for (const id of ['white-roads', 'riviera-capes']) expect(houseOfRoute(id)!.id).toBe('house-italy');
    for (const id of ['two-passes', 'sierra-summit', 'green-walls', 'sunflower-sprint']) expect(houseOfRoute(id)!.id).toBe('house-pyrenees');
  });
});
