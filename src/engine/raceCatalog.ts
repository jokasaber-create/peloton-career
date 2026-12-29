import { StageDefinition, TeamTier } from '../types/game';
import { raceNameToday, RETIRED_RACES } from '../data/retiredRaces';
import { getSeasonCalendar } from '../data/seasonCalendar';
import { getStageById } from '../data/stages';

/** More seasons than it takes for the calendar to come round, however many editions it has. */
export const EDITIONS = 12;

let landOf: Map<string, StageDefinition['biome']> | null = null;

/** The kind of land a race is ridden in, by its name on any edition of any calendar. */
export function terrainOf(raceName: string): StageDefinition['biome'] | null {
  if (!landOf) {
    landOf = new Map(RETIRED_RACES.map((r) => [r.name, getStageById(r.baseStageId).biome]));
    for (const tier of ['continental', 'proteam', 'worldtour'] as TeamTier[])
      for (let v = 0; v < EDITIONS; v++) for (const ev of getSeasonCalendar(tier, v)) landOf.set(ev.name, getStageById(ev.baseStageId).biome);
  }
  return landOf.get(raceNameToday(raceName)) ?? null;
}
