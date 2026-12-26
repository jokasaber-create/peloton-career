import { StageDefinition, TeamTier } from '../types/game';
import { getStageById, getStageHazards, StageHazards } from './stages';

export interface CalendarEvent {
  id: string;
  dateLabel: string;
  categoryLabel: string;
  name: string;
  region: string;
  tier: TeamTier;
  baseStageId: string;
  format: 'road' | 'tt';
  distanceKmOverride?: number;
  dailyObjectiveTheme: 'sprint_chase' | 'kom_finish' | 'sprint_finale' | 'mountain_gc';
  description: string;
  featuredRivals: string[];
  preBreakaway?: boolean;
  isTourStage?: boolean;
  tourStageNumber?: number;
}

/** Road races only: time trials are ridden in Quick Race. Ids are kept in the saves, so `pro-3-chrono` keeps its old one. */
export const SEASON_CALENDARS: Record<TeamTier, CalendarEvent[]> = {
  continental: [
    {
      id: 'conti-1-skagen',
      dateLabel: 'Mar 8',
      categoryLabel: 'UCI 1.2',
      name: 'Skagen Coastal GP',
      region: 'North Jutland, Denmark',
      tier: 'continental',
      baseStageId: 'nordic-coastal-classic',
      format: 'road',
      dailyObjectiveTheme: 'sprint_chase',
      description:
        'Flat Danish coastal opener against Scandinavian, Dutch, Belgian, German, and French Continental squads. Sit inside the draft, reel in the breakaway, and launch on the promenade.',
      featuredRivals: ['tcq-1', 'cop-1', 'rnb-1', 'gfc-1', 'vld-1', 'bpc-1'],
    },
    {
      id: 'conti-2-ardennes',
      dateLabel: 'Mar 22',
      categoryLabel: 'UCI 1.2',
      name: 'Circuit des Ardennes Belges',
      region: 'Wallonia, Belgium',
      tier: 'continental',
      baseStageId: 'ardennes-vejle-hills',
      format: 'road',
      dailyObjectiveTheme: 'kom_finish',
      description:
        'Rolling forest climbs through European villages where young development teams battle aggressively from the gun.',
      featuredRivals: ['ldd-1', 'vld-2', 'gfc-1', 'cop-2', 'rnb-1', 'acr-2'],
    },
    {
      id: 'conti-3-kattegat-wind',
      dateLabel: 'Apr 5',
      categoryLabel: 'UCI 1.2',
      name: 'Kattegat Crosswind Classic',
      region: 'Kattegat Coast, Denmark',
      tier: 'continental',
      baseStageId: 'polder-crosswind',
      format: 'road',
      dailyObjectiveTheme: 'sprint_chase',
      description:
        'Exposed Danish coastal dykes where crosswinds split the Continental bunch. Surf wheels near the front, survive the echelons, and contest the sprint.',
      featuredRivals: ['bpc-1', 'acr-1', 'rnb-2', 'vld-3', 'ldd-2', 'cop-3'],
    },
    {
      id: 'conti-4-escaut',
      dateLabel: 'Apr 19',
      categoryLabel: 'UCI 1.1',
      name: "GP de l'Escaut Continental",
      region: 'Flanders / Northern France',
      tier: 'continental',
      baseStageId: 'canal-cobbles',
      format: 'road',
      dailyObjectiveTheme: 'sprint_finale',
      description:
        'Flat roads along the Scheldt canals, then three narrow cobbled sectors in the finale. Hold your place on the stones, and sprint against whoever is left of the best Continental leadout trains.',
      featuredRivals: ['tcq-2', 'gfc-2', 'vld-4', 'ldd-3', 'rnb-4', 'acr-3'],
    },
    {
      id: 'conti-5-isere',
      dateLabel: 'May 3',
      categoryLabel: 'UCI 1.1',
      name: "GP des Hautes Fagnes",
      region: 'Ardennes, Belgium',
      tier: 'continental',
      baseStageId: 'high-fens',
      format: 'road',
      dailyObjectiveTheme: 'kom_finish',
      description:
        'The season finale for Continental squads: one steady climb over the high plateau before a fast, rolling run-in to the line. A fair test before the ProTeam mountains.',
      featuredRivals: ['vld-2', 'gfc-1', 'rnb-1', 'cop-1', 'bpc-4', 'ldd-4'],
    },
  ],

  proteam: [
    {
      id: 'pro-1-nordic',
      dateLabel: 'May 18',
      categoryLabel: 'UCI 2.Pro',
      name: 'Tour of Denmark — Stage 1',
      region: 'Denmark',
      tier: 'proteam',
      baseStageId: 'polder-crosswind',
      format: 'road',
      dailyObjectiveTheme: 'sprint_chase',
      description: 'Step up to UCI ProSeries speed on windswept dyke roads. Hold a place in the first echelon against Tudor, Pinarello-Q36.5, Unibet Rose Rockets, TotalEnergies, and Cofidis.',
      featuredRivals: ['urr-1', 'urr-2', 'tud-4', 'ten-1', 'cof-3', 'tfb-1'],
    },
    {
      id: 'pro-2-fleche',
      dateLabel: 'Jun 2',
      categoryLabel: 'UCI 1.Pro',
      name: 'Ardennes Classic Pro',
      region: 'Liège, Belgium',
      tier: 'proteam',
      baseStageId: 'mur-classic',
      format: 'road',
      dailyObjectiveTheme: 'kom_finish',
      description:
        'Puncheur showdown on the Mur against Julian Alaphilippe, Marc Hirschi, Tom Pidcock, and Alex Aranburu. The finish is at the top of the wall.',
      featuredRivals: ['tud-1', 'tud-2', 'q36-1', 'cof-1', 'ten-1', 'urr-2'],
    },
    {
      id: 'pro-3-chrono',
      dateLabel: 'Jun 14',
      categoryLabel: 'UCI 1.Pro',
      name: 'Skagen Pro Classic',
      region: 'North Jutland, Denmark',
      tier: 'proteam',
      baseStageId: 'nordic-coastal-classic',
      format: 'road',
      dailyObjectiveTheme: 'sprint_chase',
      description:
        'Fast coast roads and a flat run to the harbour. The sprinters’ teams want it together, so choose your moment to go or sit in for the last 200 metres.',
      featuredRivals: ['cof-3', 'tud-4', 'urr-2', 'q36-3', 'ten-3', 'tfb-1'],
    },
    {
      id: 'pro-4-tours',
      dateLabel: 'Jun 28',
      categoryLabel: 'UCI 1.Pro',
      name: 'Grand Boulevard Pro Classic',
      region: 'Tours, France',
      tier: 'proteam',
      baseStageId: 'vineyard-rolling',
      format: 'road',
      dailyObjectiveTheme: 'sprint_finale',
      description:
        'Vineyard hills made for a break, then one wide boulevard. Arvid de Kleijn, Bryan Coquard, and Lukas Kubis want a sprint, if their teams can bring the attackers back.',
      featuredRivals: ['tud-4', 'cof-3', 'urr-2', 'q36-3', 'ten-3', 'tfb-1'],
    },
    {
      id: 'pro-5-alpes-pro',
      dateLabel: 'Jul 12',
      categoryLabel: 'UCI 2.Pro',
      name: 'Grand Prix des Ardennes Pro',
      region: 'Vejle / Liège',
      tier: 'proteam',
      baseStageId: 'ardennes-vejle-hills',
      format: 'road',
      dailyObjectiveTheme: 'mountain_gc',
      description: 'Steep rolling forest climbs and a tough summit kick. Strong points here unlock WorldTour contracts — and the real Alpe d’Huez.',
      featuredRivals: ['q36-1', 'tud-3', 'cof-2', 'ten-2', 'tud-2', 'tfb-2'],
    },
  ],

  worldtour: [
    {
      id: 'wt-1-classic',
      dateLabel: 'Jun 15',
      categoryLabel: 'UCI 1.UWT',
      name: 'North Sea WorldTour Classic',
      region: 'Denmark / North Sea',
      tier: 'worldtour',
      baseStageId: 'pave-classic',
      format: 'road',
      dailyObjectiveTheme: 'sprint_chase',
      description: 'Five cobbled sectors against Mads Pedersen, Mathieu van der Poel, and Wout van Aert.',
      featuredRivals: ['ltk-1', 'apt-1', 'vis-2', 'uxm-1', 'soq-1', 'uae-5'],
    },
    {
      id: 'wt-2-liege',
      dateLabel: 'Jun 28',
      categoryLabel: 'UCI 1.UWT',
      name: 'Ardennes WorldTour Monument',
      region: 'Liège, Belgium',
      tier: 'worldtour',
      baseStageId: 'high-fens',
      format: 'road',
      dailyObjectiveTheme: 'kom_finish',
      description:
        'A long climb splits the race well before the finish, and the river road decides who comes back. Against Tadej Pogačar, Remco Evenepoel, and Mattias Skjelmose.',
      featuredRivals: ['uae-1', 'rbh-1', 'ltk-3', 'apt-1', 'vis-3', 'igd-3'],
    },
    {
      id: 'wt-3-tdf-1',
      dateLabel: 'Jul 18',
      categoryLabel: 'Tour de France',
      name: 'Stage 1: Vineyard Roads',
      region: 'Loire Valley, France',
      tier: 'worldtour',
      baseStageId: 'vineyard-rolling',
      format: 'road',
      dailyObjectiveTheme: 'sprint_finale',
      description:
        'The Tour de France opens between the vines. Small hills late in the stage tempt the attackers, and the first yellow jersey waits at the line.',
      featuredRivals: ['ltk-1', 'apt-1', 'vis-2', 'ltk-2', 'apt-2', 'uae-1'],
      isTourStage: true,
      tourStageNumber: 1,
    },
    {
      id: 'wt-4-tdf-2',
      dateLabel: 'Jul 19',
      categoryLabel: 'Tour de France',
      name: 'Stage 2: Grand Boulevard Sprint',
      region: 'Île-de-France',
      tier: 'worldtour',
      baseStageId: 'tdf-boulevard-sprint',
      format: 'road',
      dailyObjectiveTheme: 'sprint_finale',
      description: 'Blistering WorldTour sprint battle onto the cobbled Parisian boulevard.',
      featuredRivals: ['ltk-2', 'apt-2', 'soq-1', 'ltk-1', 'apt-1', 'vis-2'],
      isTourStage: true,
      tourStageNumber: 2,
    },
    {
      id: 'wt-5-tdf-3',
      dateLabel: 'Jul 20',
      categoryLabel: 'Tour de France',
      name: "Stage 3: Queen Stage Alpe d'Huez",
      region: 'French Alps',
      tier: 'worldtour',
      baseStageId: 'tdf-alpe-dhuez',
      format: 'road',
      dailyObjectiveTheme: 'mountain_gc',
      description: 'The ultimate test of cycling against Pogačar, Vingegaard, and Evenepoel on Alpe d’Huez.',
      featuredRivals: ['uae-1', 'vis-1', 'rbh-1', 'uae-2', 'rbh-3', 'igd-3'],
      isTourStage: true,
      tourStageNumber: 3,
    },
  ],
};

/**
 * Resolves a CalendarEvent into a full StageDefinition with the event's exact tier, name, and rivals.
 */
export function buildStageFromCalendarEvent(ev: CalendarEvent): StageDefinition {
  const base = getStageById(ev.baseStageId);
  const baseDistanceKm = ev.distanceKmOverride ?? base.baseDistanceKm;
  let lines = base.lines;
  let crosswindSectors = base.crosswindSectors;
  if (ev.distanceKmOverride !== undefined) {
    const scaleRatio = baseDistanceKm / Math.max(1, base.baseDistanceKm);
    crosswindSectors = crosswindSectors?.map((c) => ({ ...c, fromKm: c.fromKm * scaleRatio, toKm: c.toKm * scaleRatio }));
    lines = base.lines
      .filter((line) => line.type !== 'flamme')
      .map((line) => ({
        ...line,
        distKm: Math.round(line.distKm * scaleRatio * 10) / 10,
      }))
      .filter((line) => line.distKm < baseDistanceKm - 0.1);
    if (baseDistanceKm > 2) {
      lines.push({
        id: 'flamme',
        type: 'flamme',
        label: 'Flamme Rouge',
        distKm: baseDistanceKm - 1.0,
        points: [],
      });
    }
    lines.sort((a, b) => a.distKm - b.distKm);
  }
  return {
    ...base,
    id: ev.id,
    name: ev.name,
    subtitle: `${ev.dateLabel} · ${ev.categoryLabel} · ${ev.region}`,
    region: ev.region,
    tier: ev.tier,
    format: ev.format,
    preBreakaway: ev.preBreakaway ?? base.preBreakaway,
    baseDistanceKm,
    lines,
    crosswindSectors,
    description: ev.description,
    featuredRivals: ev.featuredRivals,
    isTourStage: ev.isTourStage,
    tourStageNumber: ev.tourStageNumber,
  };
}

/** Every other season these races take place on another course. Ids stay, so results and the Tour keep working. */
const ODD_SEASONS: Record<string, Pick<CalendarEvent, 'name' | 'region' | 'baseStageId' | 'description'>> = {
  'conti-1-skagen': {
    name: 'West Coast GP', region: 'West Jutland, Denmark', baseStageId: 'polder-crosswind',
    description: 'The season opens on exposed dyke roads. Hold a place near the front when the wind comes from the side.',
  },
  // The side wind already opens this season, so the third race goes over the stones instead
  'conti-3-kattegat-wind': {
    name: 'Canal Stones GP', region: 'Scheldt Valley, Belgium', baseStageId: 'canal-cobbles',
    description: 'Flat roads along the canal, then narrow cobbled sectors late in the race. Be near the front before the stones, and sprint against whoever is left.',
  },
  'conti-4-escaut': {
    name: 'Vineyard GP', region: 'Loire Valley, France', baseStageId: 'vineyard-rolling',
    description: 'Small hills between the vines, made for a break. The sprinters need their teams to bring it back.',
  },
  'pro-1-nordic': {
    name: 'Cobbled Classic Pro', region: 'Flanders / Northern France', baseStageId: 'pave-classic',
    description: 'Five cobbled sectors to open the ProTeam season. Be near the front before each one.',
  },
  'pro-4-tours': {
    name: 'Canal Classic Pro', region: 'Scheldt Valley', baseStageId: 'canal-cobbles',
    description: 'Flat roads along the canals, then narrow cobbled sectors late in the race and a sprint for those who are left.',
  },
  'wt-1-classic': {
    name: 'North Sea Dyke Race', region: 'Denmark / North Sea', baseStageId: 'polder-crosswind',
    description: 'Open dyke roads and side wind against Mads Pedersen, Mathieu van der Poel, and Wout van Aert. Miss the first echelon and the race is gone.',
  },
  'wt-2-liege': {
    name: 'Ardennes Wall Classic', region: 'Huy, Belgium', baseStageId: 'mur-classic',
    description: 'Valley roads, two climbs and a finish at the top of the wall. Against Tadej Pogačar, Remco Evenepoel, and Mattias Skjelmose.',
  },
  'pro-3-chrono': {
    name: 'Vineyard Pro Race', region: 'Loire Valley, France', baseStageId: 'vineyard-rolling',
    description: 'Small hills between the vines, made for a break. The sprinters need their teams to bring it back.',
  },
  'wt-3-tdf-1': {
    name: 'Stage 1: Harbour Sprint', region: 'North Jutland, Denmark', baseStageId: 'nordic-coastal-classic',
    description: 'The Tour de France starts on the Danish coast. Flat roads, sea wind and a sprint for the first yellow jersey.',
  },
  'wt-4-tdf-2': {
    name: 'Stage 2: Vineyard Roads', region: 'Loire Valley, France', baseStageId: 'vineyard-rolling',
    description: 'Small hills give a break a chance before the finish. The sprinters need their teams all day.',
  },
};

const ODD_CALENDARS = Object.fromEntries(
  Object.entries(SEASON_CALENDARS).map(([tier, events]) => [tier, events.map((ev) => ({ ...ev, ...ODD_SEASONS[ev.id] }))])
) as Record<TeamTier, CalendarEvent[]>;

export function getSeasonCalendar(tier: TeamTier, variant = 0): CalendarEvent[] {
  return (variant % 2 === 1 ? ODD_CALENDARS : SEASON_CALENDARS)[tier];
}

/** Crosswind and pavé on a calendar event: `getEventHazards(event).hasCrosswind`, with the sectors themselves. */
export function getEventHazards(ev: CalendarEvent): StageHazards {
  return getStageHazards(buildStageFromCalendarEvent(ev));
}
