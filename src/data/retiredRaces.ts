import { TeamTier } from '../types/game';
import type { CalendarEvent } from './seasonCalendar';

export type RetiredRace = Pick<CalendarEvent, 'id' | 'tier' | 'name' | 'region' | 'baseStageId' | 'format' | 'description'>;

/**
 * Races that have left the calendar, by the id they were ridden under. Older saves still hold their results, and a
 * season under way may need one again. When a race leaves the calendar or takes another name, it belongs here.
 */
export const RETIRED_RACES: RetiredRace[] = [
  {
    id: 'pro-4-tours', tier: 'proteam', name: 'Canal Classic Pro', region: 'Scheldt Valley, Belgium', baseStageId: 'canal-cobbles', format: 'road',
    description: 'Flat roads along the canals, then narrow cobbled sectors late in the race and a sprint for those who are left.',
  },
  {
    id: 'pro-4-tours', tier: 'proteam', name: 'Vineyard Pro Race', region: 'Loire Valley, France', baseStageId: 'vineyard-rolling', format: 'road',
    description: 'Small hills between the vines, made for a break. The sprinters need their teams to bring it back.',
  },
  {
    id: 'pro-3-chrono', tier: 'proteam', name: 'Vineyard Pro Race', region: 'Loire Valley, France', baseStageId: 'vineyard-rolling', format: 'road',
    description: 'Small hills between the vines, made for a break. The sprinters need their teams to bring it back.',
  },
  {
    id: 'pro-3-chrono', tier: 'proteam', name: 'Chrono de la Côte Prologue (TT)', region: 'Atlantic Coast, France', baseStageId: 'coastal-chrono-tt', format: 'tt',
    description: 'A short, flat time trial by the sea.',
  },
  {
    id: 'wt-3-tdf-1', tier: 'worldtour', name: 'Stage 1: Chrono de la Côte (TT)', region: 'Atlantic Coast, France', baseStageId: 'coastal-chrono-tt', format: 'tt',
    description: 'A short, flat time trial by the sea opens the Tour.',
  },
  {
    id: 'wt-3-tdf-1', tier: 'worldtour', name: 'Stage 1: Hill Time Trial', region: 'Brittany, France', baseStageId: 'hilly-chrono', format: 'tt',
    description: 'A short time trial over three climbs opens the Tour.',
  },
];

/** Names that were only respelled. Records and results follow the race to its name of today. */
const RENAMED: Record<string, string> = { 'Tour of Denmark — Stage 1': 'Tour of Denmark, Stage 1' };
export const raceNameToday = (name: string): string => RENAMED[name] ?? name;

export const findRetired = (tier: TeamTier, id: string): RetiredRace[] => RETIRED_RACES.filter((r) => r.tier === tier && r.id === id);

