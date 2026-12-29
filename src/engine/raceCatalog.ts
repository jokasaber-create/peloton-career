import { StageDefinition, TeamTier } from '../types/game';
import { getSeasonCalendar } from '../data/seasonCalendar';
import { getStageById } from '../data/stages';

/** More seasons than it takes for the calendar to come round, however many editions it has. */
export const EDITIONS = 12;

/** Races that have left the calendar. They still count for whoever won them. */
const RETIRED: [string, StageDefinition['biome']][] = [['Vineyard Pro Race', 'boulevard'], ['Canal Classic Pro', 'boulevard']];

let landOf: Map<string, StageDefinition['biome']> | null = null;

/** The kind of land a race is ridden in, by its name on any edition of any calendar. */
export function terrainOf(raceName: string): StageDefinition['biome'] | null {
  if (!landOf) {
    landOf = new Map(RETIRED);
    for (const tier of ['continental', 'proteam', 'worldtour'] as TeamTier[])
      for (let v = 0; v < EDITIONS; v++) for (const ev of getSeasonCalendar(tier, v)) landOf.set(ev.name, getStageById(ev.baseStageId).biome);
  }
  return landOf.get(raceName) ?? null;
}
