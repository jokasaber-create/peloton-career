import { StageDefinition, TeamTier } from '../types/game';
import { getStageById } from './stages';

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
  dailyObjectiveTheme: 'sprint_chase' | 'kom_finish' | 'tt_rival' | 'sprint_finale' | 'mountain_gc';
  objectivePreview: string;
  description: string;
  featuredRivals: string[];
  preBreakaway?: boolean;
  isTourStage?: boolean;
  tourStageNumber?: number;
}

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
      preBreakaway: true,
      dailyObjectiveTheme: 'sprint_chase',
      objectivePreview: 'Top 10 in Harbor Sprint · Bring breakaway under 10s',
      description:
        'Flat Danish coastal opener against Scandinavian, Dutch, Belgian, German, and French Continental squads. Sit inside the draft, reel in the early breakaway, and launch on the promenade.',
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
      preBreakaway: false,
      dailyObjectiveTheme: 'kom_finish',
      objectivePreview: 'Finish Top 10 · Top 5 at Côte de Kiddesvej',
      description:
        'Rolling forest climbs through European villages where young development teams battle aggressively from the gun.',
      featuredRivals: ['ldd-1', 'vld-2', 'gfc-1', 'cop-2', 'rnb-1', 'acr-2'],
    },
    {
      id: 'conti-3-kattegat-tt',
      dateLabel: 'Apr 5',
      categoryLabel: 'UCI 1.2',
      name: 'Kattegat Chrono (Conti TT)',
      region: 'Kattegat Coast, Denmark',
      tier: 'continental',
      baseStageId: 'coastal-chrono-tt',
      format: 'tt',
      preBreakaway: false,
      dailyObjectiveTheme: 'tt_rival',
      objectivePreview: 'Finish Top 8 · Beat Continental TT Leader',
      description:
        'Individual time trial strictly against Continental specialists — pure aero pacing against Martin Toft Madsen, Lucas Toftemark, and Ole Theiler.',
      featuredRivals: ['bpc-1', 'acr-1', 'rnb-2', 'vld-3', 'ldd-2', 'cop-3'],
    },
    {
      id: 'conti-4-escaut',
      dateLabel: 'Apr 19',
      categoryLabel: 'UCI 1.1',
      name: "GP de l'Escaut Continental",
      region: 'Flanders / Northern France',
      tier: 'continental',
      baseStageId: 'tdf-boulevard-sprint',
      format: 'road',
      preBreakaway: true,
      dailyObjectiveTheme: 'sprint_finale',
      objectivePreview: 'Top 10 in the Sprint · Bring breakaway under 10s',
      description:
        'Fast flat boulevard sprint with cobblestone finale against the strongest Continental development leadout trains in Europe.',
      featuredRivals: ['tcq-2', 'gfc-2', 'vld-4', 'ldd-3', 'rnb-4', 'acr-3'],
    },
    {
      id: 'conti-5-isere',
      dateLabel: 'May 3',
      categoryLabel: 'UCI 1.1',
      name: "Tour de l'Isère Mountain Classic",
      region: 'French Alps',
      tier: 'continental',
      baseStageId: 'tdf-alpe-dhuez',
      format: 'road',
      preBreakaway: false,
      distanceKmOverride: 16.0,
      dailyObjectiveTheme: 'mountain_gc',
      objectivePreview: 'Finish Top 10 · Top 5 at Dutch Corner KOM',
      description:
        'Season 1 finale! Prove you belong in the ProTeam ranks by battling top European Continental climbers up the iconic Alpine switchbacks.',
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
      baseStageId: 'nordic-coastal-classic',
      format: 'road',
      preBreakaway: true,
      dailyObjectiveTheme: 'sprint_chase',
      objectivePreview: 'Top 10 in Harbor Sprint · Bring breakaway under 10s',
      description: 'Step up to UCI ProSeries speed against Tudor, Pinarello-Q36.5, Unibet Rose Rockets, TotalEnergies, and Cofidis.',
      featuredRivals: ['urr-1', 'urr-2', 'tud-4', 'ten-1', 'cof-3', 'tfb-1'],
    },
    {
      id: 'pro-2-fleche',
      dateLabel: 'Jun 2',
      categoryLabel: 'UCI 1.Pro',
      name: 'Ardennes Classic Pro',
      region: 'Liège, Belgium',
      tier: 'proteam',
      baseStageId: 'ardennes-vejle-hills',
      format: 'road',
      preBreakaway: false,
      dailyObjectiveTheme: 'kom_finish',
      objectivePreview: 'Finish Top 8 · Top 5 at Côte de Kiddesvej',
      description: 'Puncheur showdown against Julian Alaphilippe, Marc Hirschi, Tom Pidcock, and Alex Aranburu.',
      featuredRivals: ['tud-1', 'tud-2', 'q36-1', 'cof-1', 'ten-1', 'urr-2'],
    },
    {
      id: 'pro-3-chrono',
      dateLabel: 'Jun 14',
      categoryLabel: 'UCI 1.Pro',
      name: 'Chrono de Bretagne Pro',
      region: 'Brittany, France',
      tier: 'proteam',
      baseStageId: 'coastal-chrono-tt',
      format: 'tt',
      preBreakaway: false,
      dailyObjectiveTheme: 'tt_rival',
      objectivePreview: 'Finish Top 8 · Beat Niklas Larsen',
      description: 'High-speed coastal time trial against seasoned ProTeam engines.',
      featuredRivals: ['urr-1', 'q36-1', 'tud-2', 'cof-5', 'ten-2'],
    },
    {
      id: 'pro-4-tours',
      dateLabel: 'Jun 28',
      categoryLabel: 'UCI 1.Pro',
      name: 'Grand Boulevard Pro Classic',
      region: 'Tours, France',
      tier: 'proteam',
      baseStageId: 'tdf-boulevard-sprint',
      format: 'road',
      preBreakaway: true,
      dailyObjectiveTheme: 'sprint_finale',
      objectivePreview: 'Top 10 in the Sprint · Bring breakaway under 10s',
      description: 'Fast boulevard sprint showdown against Arvid de Kleijn, Bryan Coquard, and Lukas Kubis.',
      featuredRivals: ['tud-4', 'cof-3', 'urr-2', 'q36-3', 'ten-3', 'tfb-1'],
    },
    {
      id: 'pro-5-alpes-pro',
      dateLabel: 'Jul 12',
      categoryLabel: 'UCI 2.Pro',
      name: 'Alpe d’Huez Pro Challenge',
      region: 'French Alps',
      tier: 'proteam',
      baseStageId: 'tdf-alpe-dhuez',
      format: 'road',
      preBreakaway: false,
      dailyObjectiveTheme: 'mountain_gc',
      objectivePreview: 'Finish Top 8 · Top 5 at Dutch Corner KOM',
      description: 'Earning strong points here unlocks WorldTour contract offers for the Tour de France.',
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
      baseStageId: 'nordic-coastal-classic',
      format: 'road',
      preBreakaway: true,
      dailyObjectiveTheme: 'sprint_chase',
      objectivePreview: 'Top 10 in Sprint · Bring breakaway under 10s',
      description: 'Cobbled coastal showdown against Mads Pedersen, Mathieu van der Poel, and Wout van Aert.',
      featuredRivals: ['ltk-1', 'apt-1', 'vis-2', 'uxm-1', 'soq-1', 'uae-5'],
    },
    {
      id: 'wt-2-liege',
      dateLabel: 'Jun 28',
      categoryLabel: 'UCI 1.UWT',
      name: 'Ardennes WorldTour Monument',
      region: 'Liège, Belgium',
      tier: 'worldtour',
      baseStageId: 'ardennes-vejle-hills',
      format: 'road',
      preBreakaway: false,
      dailyObjectiveTheme: 'kom_finish',
      objectivePreview: 'Finish Top 10 · Top 5 at Côte de Kiddesvej',
      description: 'Punchy monument terrain against Tadej Pogačar, Remco Evenepoel, and Mattias Skjelmose.',
      featuredRivals: ['uae-1', 'rbh-1', 'ltk-3', 'apt-1', 'vis-3', 'igd-3'],
    },
    {
      id: 'wt-3-tdf-1',
      dateLabel: 'Jul 18',
      categoryLabel: 'Tour de France',
      name: 'Stage 1: Chrono de la Côte (TT)',
      region: 'Atlantic Coast',
      tier: 'worldtour',
      baseStageId: 'coastal-chrono-tt',
      format: 'tt',
      preBreakaway: false,
      dailyObjectiveTheme: 'tt_rival',
      objectivePreview: 'Finish Top 12 · Beat Remco Evenepoel',
      description: 'Opening Tour de France time trial against Ganna, Evenepoel, Tarling, Vingegaard, and Pogačar.',
      featuredRivals: ['ltk-4', 'rbh-1', 'igd-4', 'uae-1', 'vis-1'],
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
      preBreakaway: true,
      dailyObjectiveTheme: 'sprint_finale',
      objectivePreview: 'Top 10 in the Sprint · Bring breakaway under 10s',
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
      preBreakaway: false,
      dailyObjectiveTheme: 'mountain_gc',
      objectivePreview: 'Finish Top 12 · Top 5 at Dutch Corner KOM',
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
  if (ev.distanceKmOverride !== undefined) {
    const scaleRatio = baseDistanceKm / Math.max(1, base.baseDistanceKm);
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
    description: ev.description,
    featuredRivals: ev.featuredRivals,
    isTourStage: ev.isTourStage,
    tourStageNumber: ev.tourStageNumber,
  };
}

export function getSeasonCalendar(tier: TeamTier): CalendarEvent[] {
  return SEASON_CALENDARS[tier];
}
