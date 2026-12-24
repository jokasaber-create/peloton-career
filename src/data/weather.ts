import { StageBiome } from '../types/game';

export type StageWeather = 'sunny' | 'golden' | 'overcast' | 'rain' | 'mist';

export const WEATHER_LABEL: Record<StageWeather, string> = {
  sunny: 'Sunny',
  golden: 'Low evening sun',
  overcast: 'Overcast',
  rain: 'Rain',
  mist: 'Mist on the climb',
};

const BY_BIOME: Record<StageBiome, StageWeather[]> = {
  coastal: ['sunny', 'overcast', 'golden', 'rain'],
  hills: ['overcast', 'sunny', 'rain', 'golden'],
  boulevard: ['golden', 'sunny', 'overcast', 'rain'],
  alpine: ['sunny', 'golden', 'mist', 'rain'],
};

/** Weather for one race. Fixed per stage and season, so the briefing and the race always agree. It changes the look, not the speed. */
export function getStageWeather(stage: { id: string; biome: StageBiome }, seasonNumber = 1): StageWeather {
  let h = seasonNumber * 7 + 3;
  for (let i = 0; i < stage.id.length; i++) h = (h * 31 + stage.id.charCodeAt(i)) >>> 0;
  // First season opens in sunshine
  if (seasonNumber === 1 && stage.id === 'conti-1-skagen') return 'sunny';
  return BY_BIOME[stage.biome][h % 4];
}
