import { AbilityKey } from '../types/game';

/** A road on the route map: ridden alone, at any pace, from start to finish. */
export interface TrainingRoute {
  /** The course it uses, which is also what the save remembers. */
  id: string;
  name: string;
  place: string;
  lat: number;
  lon: number;
  skill: AbilityKey;
  /** Skill points for the first finish of a season, on the short length. The long one gives one more. */
  points: number;
  text: string;
}

export const TRAINING_ROUTES: TrainingRoute[] = [
  { id: 'nordic-coastal-classic', name: 'Skagen Coast Road', place: 'North Jutland, Denmark', lat: 57.6, lon: 10.4, skill: 'enduranceTank', points: 1, text: 'Flat and easy along the sea. A good first route.' },
  { id: 'ardennes-vejle-hills', name: 'Vejle Hills', place: 'East Jutland, Denmark', lat: 55.71, lon: 9.53, skill: 'climbingEfficiency', points: 2, text: 'Three short, steep climbs, and the last one ends at the finish.' },
  { id: 'polder-crosswind', name: 'Frisian Dykes', place: 'Friesland, Netherlands', lat: 53.1, lon: 5.6, skill: 'pelotonDrafting', points: 1, text: 'Open dyke roads where the wind is never still.' },
  { id: 'canal-cobbles', name: 'Scheldt Canal', place: 'Scheldt Valley, Belgium', lat: 51.15, lon: 4.2, skill: 'enduranceTank', points: 1, text: 'Quiet water, then narrow cobbles on the way home.' },
  { id: 'pave-classic', name: 'Road of Stones', place: 'Northern France', lat: 50.4, lon: 3.1, skill: 'enduranceTank', points: 2, text: 'Five cobbled sectors. Heavy going, also without a bunch around you.' },
  { id: 'mur-classic', name: 'The Wall of Huy', place: 'Huy, Belgium', lat: 50.35, lon: 5.0, skill: 'climbingEfficiency', points: 2, text: 'Valley roads and three climbs. The finish is at the top of the wall.' },
  { id: 'high-fens', name: 'High Fens', place: 'Liège, Belgium', lat: 50.6, lon: 6.15, skill: 'climbingEfficiency', points: 2, text: 'One long, steady climb over the plateau and a fast road down.' },
  { id: 'tdf-boulevard-sprint', name: 'Paris Boulevards', place: 'Île-de-France', lat: 48.86, lon: 2.35, skill: 'sprintExplosiveness', points: 1, text: 'Wide roads into the city, with cobbles before the line.' },
  { id: 'vineyard-rolling', name: 'Vineyard Road', place: 'Loire Valley, France', lat: 47.4, lon: 0.7, skill: 'enduranceTank', points: 2, text: 'Up and down between the vines, never flat for long.' },
  { id: 'hilly-chrono', name: 'Brittany Chapels', place: 'Brittany, France', lat: 48.1, lon: -3.3, skill: 'aeroDescending', points: 2, text: 'Three climbs on a short road. Find a rhythm and keep it.' },
  { id: 'coastal-chrono-tt', name: 'Atlantic Lighthouse', place: 'Atlantic Coast, France', lat: 46.3, lon: -1.2, skill: 'aeroDescending', points: 1, text: 'Short and flat, past the lighthouse and the headland.' },
  { id: 'tdf-alpe-dhuez', name: "Alpe d'Huez", place: 'French Alps', lat: 45.2, lon: 6.1, skill: 'climbingEfficiency', points: 3, text: 'The famous hairpins, at your own pace. The hardest route on the map.' },
  { id: 'fjord-road', name: 'Fjord Road', place: 'Rogaland, Norway', lat: 58.55, lon: 6.1, skill: 'pelotonDrafting', points: 2, text: 'Small hills along the fjord, then wind where the road crosses open water.' },
  { id: 'white-roads', name: 'White Roads', place: 'Siena Hills, Italy', lat: 43.24, lon: 11.43, skill: 'enduranceTank', points: 2, text: 'Loose white sectors between the hills. The last climb goes up to the town gate.' },
  { id: 'riviera-capes', name: 'Riviera Capes', place: 'Liguria, Italy', lat: 43.95, lon: 8.1, skill: 'aeroDescending', points: 1, text: 'Flat by the sea, with two capes and one short climb before the promenade.' },
  { id: 'autumn-lakes', name: 'Autumn Lake', place: 'Lake Como, Italy', lat: 45.99, lon: 9.26, skill: 'climbingEfficiency', points: 2, text: 'Three climbs above the water, the longest one last. Then a fast road home.' },
  { id: 'green-walls', name: 'Green Hills', place: 'Basque Country, Spain', lat: 43.2, lon: -2.25, skill: 'sprintExplosiveness', points: 2, text: 'Five short walls with hardly a flat road between them.' },
  { id: 'sierra-summit', name: 'Sierra Summit', place: 'La Rioja, Spain', lat: 42.33, lon: -2.98, skill: 'climbingEfficiency', points: 3, text: 'One long climb in dry country. Never steep, and never flat.' },
  { id: 'sunflower-sprint', name: 'Sunflower Road', place: 'Lauragais, France', lat: 43.4, lon: 1.75, skill: 'sprintExplosiveness', points: 1, text: 'Wide, fast and nearly flat. A good road to sprint for the signs.' },
  { id: 'two-passes', name: 'Two Passes', place: 'Pyrenees, France', lat: 42.91, lon: 0.15, skill: 'climbingEfficiency', points: 3, text: 'Over one pass and up another. A long day in the mountains, at your own pace.' },
  { id: 'provence-lavender', name: 'Lavender Plateau', place: 'Haute-Provence, France', lat: 43.84, lon: 6.12, skill: 'enduranceTank', points: 2, text: 'Rolling plateaus lined with purple lavender rows and a Roman viaduct.' },
  { id: 'ventoux-giant', name: 'Giant of Provence', place: 'Mont Ventoux, France', lat: 44.18, lon: 5.18, skill: 'climbingEfficiency', points: 3, text: 'Out of the pines past Chalet Reynard onto bare white limestone to the summit tower.' },
  { id: 'dolomites-pass', name: 'Dolomite Spires', place: 'South Tyrol, Italy', lat: 46.5, lon: 12.05, skill: 'climbingEfficiency', points: 3, text: 'Emerald lakes, an alpine rock gallery, and towering pale limestone spires.' },
  { id: 'highland-lochs', name: 'Highland Lochs', place: 'Scottish Highlands, UK', lat: 56.68, lon: -4.98, skill: 'enduranceTank', points: 2, text: 'Heather moors, misty lochs, standing stones, and a weathered castle ruin.' },
  { id: 'flanders-bergs', name: 'Flanders Bergs', place: 'Flemish Ardennes, Belgium', lat: 50.77, lon: 3.88, skill: 'climbingEfficiency', points: 2, text: 'Cobbled climbs through the Flemish Ardennes: Oude Kwaremont, Paterberg, and the chapel ramp of the Kapelmuur.' },
  { id: 'pyrenees-tourmalet', name: 'Col du Tourmalet', place: 'Hautes-Pyrénées, France', lat: 42.908, lon: 0.145, skill: 'climbingEfficiency', points: 3, text: 'The mythic Pyrenean hors-catégorie ascent from Luz-Saint-Sauveur past Barèges and the avalanche gallery to the summit monument.' },
];
