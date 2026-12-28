import { CourseWaypoint, DistanceScale, RoadSector, StageDefinition, StageLandscape, SurfaceType } from '../types/game';

export const LANDSCAPE_LABEL: Record<StageLandscape, string> = {
  tuscany: 'Tuscany',
  riviera: 'Riviera',
  fjord: 'Fjord',
  sierra: 'Sierra',
  autumn: 'Autumn',
  basque: 'Basque',
  provence: 'Provence',
  dolomites: 'Dolomites',
  highlands: 'Highlands',
  flanders: 'Flanders',
  pyrenees: 'Pyrenees',
};

/** Generates a smooth winding horizontal route with exact elevation profile and surface segments. */
function buildRoute(
  points: Array<{
    distKm: number;
    elevM: number;
    turnRad: number;
    surface?: SurfaceType;
    landmark?: string;
  }>
): CourseWaypoint[] {
  const out: CourseWaypoint[] = [];
  let x = 0;
  let z = 0;
  let heading = 0; // 0 => -Z direction

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (i > 0) {
      const segM = (p.distKm - points[i - 1].distKm) * 1000;
      heading += p.turnRad;
      x += Math.sin(heading) * segM;
      z -= Math.cos(heading) * segM;
    }
    out.push({
      distKm: p.distKm,
      x,
      y: p.elevM,
      z,
      surface: p.surface ?? 'asphalt',
      landmark: p.landmark,
    });
  }
  return out;
}

// 1. Nordic Coastal Classic — Continental Flat/Wind/Cobbles
const nordicWaypoints = buildRoute([
  { distKm: 0, elevM: 8, turnRad: 0, landmark: 'Start — Skagen Coast' },
  { distKm: 1.5, elevM: 12, turnRad: 0.08 },
  { distKm: 3.0, elevM: 18, turnRad: -0.14 },
  { distKm: 4.5, elevM: 10, turnRad: 0.16, surface: 'cobbles', landmark: 'Dune Cobbles I' },
  { distKm: 5.8, elevM: 12, turnRad: -0.08, surface: 'asphalt' },
  { distKm: 7.5, elevM: 28, turnRad: 0.22 },
  { distKm: 9.0, elevM: 42, turnRad: -0.18, landmark: 'Coastal Ridge' },
  { distKm: 10.5, elevM: 20, turnRad: -0.12 },
  { distKm: 12.2, elevM: 11, turnRad: 0.16, landmark: 'Harbor Sprint' },
  { distKm: 14.0, elevM: 15, turnRad: 0.24 },
  { distKm: 15.6, elevM: 24, turnRad: -0.22, surface: 'cobbles', landmark: 'North Sea Pavé' },
  { distKm: 17.0, elevM: 19, turnRad: -0.12, surface: 'asphalt' },
  { distKm: 18.8, elevM: 10, turnRad: 0.14 },
  { distKm: 20.0, elevM: 9, turnRad: -0.06, landmark: 'Flamme Rouge' },
  { distKm: 21.0, elevM: 10, turnRad: 0.0, landmark: 'Finish — Promenade' },
]);

// 2. Ardennes & Vejle Hills Circuit — Wooded Puncher
const hillsWaypoints = buildRoute([
  { distKm: 0, elevM: 110, turnRad: 0, landmark: 'Start — Old Market' },
  { distKm: 1.6, elevM: 118, turnRad: 0.16 },
  { distKm: 3.0, elevM: 162, turnRad: -0.28 },
  { distKm: 4.1, elevM: 235, turnRad: 0.34, landmark: 'Côte de Kiddesvej (9.2%)' },
  { distKm: 5.4, elevM: 190, turnRad: -0.22 },
  { distKm: 7.0, elevM: 125, turnRad: -0.18 },
  { distKm: 8.6, elevM: 140, turnRad: 0.26 },
  { distKm: 10.0, elevM: 222, turnRad: -0.32 },
  { distKm: 11.2, elevM: 312, turnRad: 0.28, landmark: 'Mur des Ardennes (10.4%)' },
  { distKm: 12.8, elevM: 238, turnRad: -0.25 },
  { distKm: 14.5, elevM: 158, turnRad: 0.14 },
  { distKm: 16.2, elevM: 172, turnRad: 0.24 },
  { distKm: 17.5, elevM: 256, turnRad: -0.26 },
  { distKm: 18.2, elevM: 318, turnRad: 0.16, landmark: 'Flamme Rouge' },
  { distKm: 19.0, elevM: 378, turnRad: -0.05, landmark: 'Finish — Summit Wall' },
]);

// 3. Coastal Chrono TT — Individual Time Trial
const chronoWaypoints = buildRoute([
  { distKm: 0, elevM: 10, turnRad: 0, landmark: 'Start Ramp' },
  { distKm: 1.8, elevM: 16, turnRad: 0.1 },
  { distKm: 3.6, elevM: 26, turnRad: -0.12 },
  { distKm: 4.8, elevM: 18, turnRad: 0.08, landmark: 'Split 1 — Lighthouse' },
  { distKm: 6.5, elevM: 36, turnRad: 0.22 },
  { distKm: 8.0, elevM: 48, turnRad: -0.18 },
  { distKm: 9.4, elevM: 22, turnRad: -0.1, landmark: 'Split 2 — Headland' },
  { distKm: 11.2, elevM: 14, turnRad: 0.14 },
  { distKm: 12.8, elevM: 12, turnRad: -0.08 },
  { distKm: 14.0, elevM: 14, turnRad: 0.0, landmark: 'Finish — Timing Arch' },
]);

// 4. Grand Boulevard Sprint Stage (TdF Stage 2)
const boulevardWaypoints = buildRoute([
  { distKm: 0, elevM: 82, turnRad: 0, landmark: 'Start — Versailles Road' },
  { distKm: 2.5, elevM: 94, turnRad: 0.12 },
  { distKm: 5.0, elevM: 122, turnRad: -0.16 },
  { distKm: 7.4, elevM: 148, turnRad: 0.2 },
  { distKm: 9.5, elevM: 112, turnRad: -0.14 },
  { distKm: 12.0, elevM: 90, turnRad: 0.12 },
  { distKm: 14.2, elevM: 85, turnRad: -0.08, landmark: 'Intermediate Sprint' },
  { distKm: 16.5, elevM: 98, turnRad: 0.18 },
  { distKm: 19.0, elevM: 116, turnRad: -0.22 },
  { distKm: 21.0, elevM: 86, turnRad: 0.14 },
  { distKm: 22.8, elevM: 76, turnRad: -0.1, surface: 'cobbles', landmark: 'Boulevard Entry' },
  { distKm: 24.4, elevM: 74, turnRad: 0.06, surface: 'cobbles' },
  { distKm: 25.0, elevM: 75, turnRad: -0.02, surface: 'cobbles', landmark: 'Flamme Rouge' },
  { distKm: 26.0, elevM: 76, turnRad: 0.0, surface: 'cobbles', landmark: 'Finish — Grand Boulevard' },
]);

// 5. Tour de France Queen Stage: Alpe d'Huez (TdF Stage 3)
// 12 dramatic switchbacks with genuine 7.5-11.5% gradients after Bourg d'Oisans approach
const alpeWaypoints = buildRoute([
  { distKm: 0, elevM: 720, turnRad: 0, landmark: 'Bourg d’Oisans Valley' },
  { distKm: 2.0, elevM: 736, turnRad: 0.1 },
  { distKm: 3.6, elevM: 768, turnRad: -0.14 },
  { distKm: 4.8, elevM: 845, turnRad: 0.42, landmark: 'Turn 12 — Foot of Climb' },
  { distKm: 5.9, elevM: 942, turnRad: -1.15, landmark: 'Turn 11 — La Garde' },
  { distKm: 7.0, elevM: 1038, turnRad: 1.22, landmark: 'Turn 10 — 9.1%' },
  { distKm: 8.1, elevM: 1136, turnRad: -1.18, landmark: 'Turn 9 — Ribot' },
  { distKm: 9.2, elevM: 1228, turnRad: 1.15, landmark: 'Turn 8 — Alpine Switchback' },
  { distKm: 10.3, elevM: 1320, turnRad: -1.2, landmark: 'Turn 7 — Dutch Corner' },
  { distKm: 11.4, elevM: 1416, turnRad: 1.12, landmark: 'Turn 6 — Huez Village' },
  { distKm: 12.6, elevM: 1514, turnRad: -1.1, landmark: 'Turn 5 — 8.8%' },
  { distKm: 13.8, elevM: 1608, turnRad: 1.16, landmark: 'Turn 4 — High Pines' },
  { distKm: 15.0, elevM: 1696, turnRad: -1.12, landmark: 'Turn 3 — Rock Wall' },
  { distKm: 16.2, elevM: 1775, turnRad: 1.04, landmark: 'Turn 2 — Snowline' },
  { distKm: 17.5, elevM: 1838, turnRad: -0.82, landmark: 'Turn 1 — Resort Gate' },
  { distKm: 18.5, elevM: 1852, turnRad: 0.35, landmark: 'Flamme Rouge' },
  { distKm: 19.5, elevM: 1860, turnRad: -0.1, landmark: 'Finish — Alpe d’Huez (1,860 m)' },
]);

// 6. Polder crosswind stage: long straight dyke roads with the wind from the side almost all day
const polderWaypoints = buildRoute([
  { distKm: 0, elevM: 6, turnRad: 0, landmark: 'Start: Harbour Quay' },
  { distKm: 2.0, elevM: 8, turnRad: 0.05 },
  { distKm: 4.0, elevM: 6, turnRad: -0.04, landmark: 'Dyke Road' },
  { distKm: 6.5, elevM: 7, turnRad: 0.03 },
  { distKm: 9.0, elevM: 10, turnRad: -0.05, landmark: 'Open Polder' },
  { distKm: 11.0, elevM: 6, turnRad: 0.42 },
  { distKm: 12.6, elevM: 8, turnRad: 0.2, landmark: 'Village Shelter' },
  { distKm: 14.2, elevM: 7, turnRad: -0.55 },
  { distKm: 16.5, elevM: 6, turnRad: -0.06, landmark: 'Sea Wall' },
  { distKm: 18.6, elevM: 9, turnRad: 0.05 },
  { distKm: 20.0, elevM: 8, turnRad: 0.04, landmark: 'Flamme Rouge' },
  { distKm: 21.0, elevM: 8, turnRad: 0, landmark: 'Finish: Lighthouse' },
]);

// 7. Pavé classic: five cobbled sectors on rolling farm roads, the last one close to the line
const paveWaypoints = buildRoute([
  { distKm: 0, elevM: 34, turnRad: 0, landmark: 'Start: Town Hall' },
  { distKm: 2.4, elevM: 42, turnRad: 0.12 },
  { distKm: 4.4, elevM: 48, turnRad: -0.16, surface: 'cobbles', landmark: 'Sector 5: Mill Lane' },
  { distKm: 5.4, elevM: 44, turnRad: 0.06 },
  { distKm: 7.6, elevM: 60, turnRad: 0.2, surface: 'cobbles', landmark: 'Sector 4: Long Pavé' },
  { distKm: 9.2, elevM: 72, turnRad: -0.04 },
  { distKm: 11.6, elevM: 50, turnRad: -0.18 },
  { distKm: 12.8, elevM: 46, turnRad: 0.14, surface: 'cobbles', landmark: 'Sector 3: The Trench' },
  { distKm: 14.2, elevM: 52, turnRad: 0.02 },
  { distKm: 16.4, elevM: 66, turnRad: -0.2, surface: 'cobbles', landmark: 'Sector 2: Farm Bend' },
  { distKm: 17.4, elevM: 58, turnRad: 0.1 },
  { distKm: 19.2, elevM: 44, turnRad: 0.14, surface: 'cobbles', landmark: 'Sector 1: Last Stones' },
  { distKm: 20.2, elevM: 40, turnRad: -0.08 },
  { distKm: 21.8, elevM: 37, turnRad: 0.1 },
  { distKm: 23.0, elevM: 36, turnRad: 0, landmark: 'Finish: Velodrome Road' },
]);

// 8. Mur classic: valley roads, then three walls of which the last one is the finish
const murWaypoints = buildRoute([
  { distKm: 0, elevM: 92, turnRad: 0, landmark: 'Start: Citadel Square' },
  { distKm: 2.2, elevM: 98, turnRad: 0.14 },
  { distKm: 4.4, elevM: 126, turnRad: -0.22 },
  { distKm: 6.4, elevM: 104, turnRad: 0.18 },
  { distKm: 8.8, elevM: 98, turnRad: -0.2, landmark: 'River Road' },
  { distKm: 10.6, elevM: 188, turnRad: 0.3, landmark: 'Côte d’Ereffe (5%)' },
  { distKm: 12.4, elevM: 134, turnRad: -0.24 },
  { distKm: 14.0, elevM: 102, turnRad: 0.16 },
  { distKm: 15.4, elevM: 206, turnRad: -0.34, landmark: 'Côte de Cherave (7.5%)' },
  { distKm: 17.0, elevM: 138, turnRad: 0.22 },
  { distKm: 18.6, elevM: 100, turnRad: -0.18, landmark: 'Foot of the Mur' },
  { distKm: 20.0, elevM: 232, turnRad: 0.26, landmark: 'Finish: Top of the Mur' },
]);

// 9. Vineyard road: one small hill after another, no long flat for the chase, and a city avenue at the end
const vineyardWaypoints = buildRoute([
  { distKm: 0, elevM: 54, turnRad: 0, landmark: 'Start: River Bridge' },
  { distKm: 1.8, elevM: 60, turnRad: 0.14 },
  { distKm: 3.2, elevM: 104, turnRad: -0.26, landmark: 'First Vineyard' },
  { distKm: 4.8, elevM: 64, turnRad: 0.22 },
  { distKm: 6.4, elevM: 72, turnRad: -0.18 },
  { distKm: 7.6, elevM: 118, turnRad: 0.3, landmark: 'Windmill Hill' },
  { distKm: 9.4, elevM: 74, turnRad: -0.24 },
  { distKm: 11.0, elevM: 84, turnRad: 0.2 },
  { distKm: 12.2, elevM: 132, turnRad: -0.28, landmark: 'Chapel Hill' },
  { distKm: 13.8, elevM: 90, turnRad: 0.24 },
  { distKm: 15.4, elevM: 80, turnRad: -0.16, landmark: 'Wine Village' },
  { distKm: 16.8, elevM: 130, turnRad: 0.28, landmark: 'Cellar Climb' },
  { distKm: 18.4, elevM: 80, turnRad: -0.22 },
  { distKm: 19.8, elevM: 84, turnRad: 0.18 },
  { distKm: 20.9, elevM: 128, turnRad: -0.24, landmark: 'Last Vineyard' },
  { distKm: 22.6, elevM: 66, turnRad: 0.16 },
  { distKm: 24.0, elevM: 56, turnRad: -0.1 },
  { distKm: 25.5, elevM: 55, turnRad: 0, landmark: 'Finish: Grand Avenue' },
]);

// 10. Canal stage: dead flat along the water, then three narrow cobbled sectors with sharp bends
const canalWaypoints = buildRoute([
  { distKm: 0, elevM: 14, turnRad: 0, landmark: 'Start: Lock Keeper’s House' },
  { distKm: 2.6, elevM: 13, turnRad: 0.05 },
  { distKm: 5.2, elevM: 15, turnRad: -0.06, landmark: 'Canal Road' },
  { distKm: 7.8, elevM: 13, turnRad: 0.06 },
  { distKm: 10.2, elevM: 16, turnRad: 0.24, landmark: 'Lift Bridge' },
  { distKm: 12.6, elevM: 14, turnRad: -0.1, landmark: 'Lock Sprint' },
  { distKm: 15.0, elevM: 13, turnRad: -0.18 },
  { distKm: 17.2, elevM: 15, turnRad: 0.12 },
  { distKm: 18.6, elevM: 18, turnRad: 0.5, surface: 'cobbles', landmark: 'Brewery Lane' },
  { distKm: 19.5, elevM: 20, turnRad: -0.55 },
  { distKm: 21.0, elevM: 17, turnRad: -0.35, surface: 'cobbles', landmark: 'Farm Track' },
  { distKm: 21.9, elevM: 19, turnRad: 0.6 },
  { distKm: 23.2, elevM: 17, turnRad: 0.3, surface: 'cobbles', landmark: 'Old Quay' },
  { distKm: 23.9, elevM: 15, turnRad: -0.45 },
  { distKm: 26.0, elevM: 14, turnRad: 0.08, landmark: 'Finish: Canal Basin' },
]);

// 11. High Fens: one long climb with its top 15 km from the line, then downhill and flat along the river
const fensWaypoints = buildRoute([
  { distKm: 0, elevM: 122, turnRad: 0, landmark: 'Start: Abbey Gate' },
  { distKm: 2.4, elevM: 134, turnRad: 0.14 },
  { distKm: 4.2, elevM: 214, turnRad: -0.28, landmark: 'Quarry Hill (4.5%)' },
  { distKm: 6.0, elevM: 158, turnRad: 0.24 },
  { distKm: 7.8, elevM: 168, turnRad: -0.18, landmark: 'Foot of the Fens' },
  { distKm: 9.2, elevM: 258, turnRad: 0.36 },
  { distKm: 10.6, elevM: 356, turnRad: -0.42 },
  { distKm: 12.0, elevM: 442, turnRad: 0.34, landmark: 'Côte des Hautes Fagnes (6.5%)' },
  { distKm: 14.0, elevM: 372, turnRad: -0.2 },
  { distKm: 16.2, elevM: 268, turnRad: 0.26 },
  { distKm: 18.4, elevM: 176, turnRad: -0.24, landmark: 'End of the Descent' },
  { distKm: 20.6, elevM: 146, turnRad: 0.12 },
  { distKm: 22.8, elevM: 132, turnRad: -0.1, landmark: 'River Meuse' },
  { distKm: 25.0, elevM: 124, turnRad: 0.08 },
  { distKm: 27.0, elevM: 122, turnRad: 0, landmark: 'Finish: Meuse Quay' },
]);

// 12. Hilly chrono: three climbs against the clock, with little flat road to settle on
const hillyChronoWaypoints = buildRoute([
  { distKm: 0, elevM: 72, turnRad: 0, landmark: 'Start Ramp' },
  { distKm: 1.6, elevM: 80, turnRad: 0.12 },
  { distKm: 3.2, elevM: 150, turnRad: -0.24, landmark: 'Moor Climb' },
  { distKm: 4.8, elevM: 100, turnRad: 0.2, landmark: 'Split 1: Mill Bridge' },
  { distKm: 6.2, elevM: 108, turnRad: -0.16 },
  { distKm: 7.8, elevM: 188, turnRad: 0.28, landmark: 'Roc’h Ridge' },
  { distKm: 9.6, elevM: 124, turnRad: -0.22, landmark: 'Split 2: Chapel' },
  { distKm: 11.0, elevM: 116, turnRad: 0.16 },
  { distKm: 12.2, elevM: 168, turnRad: -0.2, landmark: 'Last Rise' },
  { distKm: 13.6, elevM: 126, turnRad: 0.12 },
  { distKm: 15.0, elevM: 122, turnRad: 0, landmark: 'Finish: Timing Arch' },
]);

// 13. White roads: rough farm tracks between hills, and a road up to the town gate at the end
const whiteRoadsWaypoints = buildRoute([
  { distKm: 0, elevM: 210, turnRad: 0, landmark: 'Start: Market Square' },
  { distKm: 1.8, elevM: 218, turnRad: 0.14 },
  { distKm: 3.4, elevM: 262, turnRad: -0.22, landmark: 'Olive Hill' },
  { distKm: 4.6, elevM: 228, turnRad: 0.18, surface: 'cobbles', landmark: 'Sector 4: Cypress Road' },
  { distKm: 5.8, elevM: 240, turnRad: -0.1 },
  { distKm: 7.4, elevM: 318, turnRad: 0.26, landmark: 'Farmhouse Hill' },
  { distKm: 9.0, elevM: 250, turnRad: -0.22 },
  { distKm: 10.4, elevM: 244, turnRad: 0.16, surface: 'cobbles', landmark: 'Sector 3: Clay Hills' },
  { distKm: 11.8, elevM: 268, turnRad: -0.12 },
  { distKm: 13.0, elevM: 330, turnRad: 0.24, landmark: 'Chapel Ridge' },
  { distKm: 14.8, elevM: 262, turnRad: -0.2 },
  { distKm: 16.0, elevM: 256, turnRad: 0.16, surface: 'cobbles', landmark: 'Sector 2: Long White Road' },
  { distKm: 17.4, elevM: 282, turnRad: -0.1 },
  { distKm: 18.8, elevM: 232, turnRad: 0.2 },
  { distKm: 20.0, elevM: 228, turnRad: -0.18, surface: 'cobbles', landmark: 'Sector 1: Last White Road' },
  { distKm: 21.2, elevM: 238, turnRad: 0.08, landmark: 'Foot of the Town' },
  { distKm: 22.6, elevM: 316, turnRad: -0.18 },
  { distKm: 24.0, elevM: 404, turnRad: 0.2, landmark: 'Finish: Town Gate' },
]);

// 14. Riviera: a long flat coast road, two capes, and one last climb before the promenade
const rivieraWaypoints = buildRoute([
  { distKm: 0, elevM: 8, turnRad: 0, landmark: 'Start: Old Port' },
  { distKm: 2.4, elevM: 10, turnRad: 0.08 },
  { distKm: 4.8, elevM: 7, turnRad: -0.12 },
  { distKm: 7.2, elevM: 11, turnRad: 0.1, landmark: 'Casino Sprint' },
  { distKm: 9.4, elevM: 9, turnRad: -0.14 },
  { distKm: 11.0, elevM: 68, turnRad: 0.24, landmark: 'First Cape' },
  { distKm: 12.8, elevM: 14, turnRad: -0.26 },
  { distKm: 14.2, elevM: 10, turnRad: 0.16 },
  { distKm: 15.8, elevM: 74, turnRad: -0.24, landmark: 'Lighthouse Cape' },
  { distKm: 17.4, elevM: 16, turnRad: 0.22 },
  { distKm: 18.6, elevM: 14, turnRad: -0.1 },
  { distKm: 20.2, elevM: 98, turnRad: 0.24, landmark: 'Chapel Climb (5%)' },
  { distKm: 22.0, elevM: 18, turnRad: -0.2 },
  { distKm: 23.6, elevM: 8, turnRad: 0.1 },
  { distKm: 26.0, elevM: 8, turnRad: 0, landmark: 'Finish: Promenade' },
]);

// 15. Fjord road: up and down along the water, with one long open stretch where the wind comes from the side
const fjordWaypoints = buildRoute([
  { distKm: 0, elevM: 8, turnRad: 0, landmark: 'Start: Ferry Quay' },
  { distKm: 1.6, elevM: 12, turnRad: 0.08 },
  { distKm: 2.8, elevM: 54, turnRad: -0.14, landmark: 'Boathouse Hill' },
  { distKm: 4.4, elevM: 12, turnRad: 0.1 },
  { distKm: 5.6, elevM: 56, turnRad: -0.12, landmark: 'Birch Rise' },
  { distKm: 7.2, elevM: 14, turnRad: 0.12 },
  { distKm: 8.4, elevM: 62, turnRad: 0.16, landmark: 'Pine Ridge' },
  { distKm: 10.2, elevM: 14, turnRad: -0.18 },
  { distKm: 11.8, elevM: 18, turnRad: 0.08, landmark: 'Village Pier' },
  { distKm: 13.0, elevM: 60, turnRad: -0.14, landmark: 'Waterfall Hill' },
  { distKm: 14.6, elevM: 12, turnRad: 0.1 },
  { distKm: 15.4, elevM: 10, turnRad: -0.04, landmark: 'Open Water' },
  { distKm: 17.6, elevM: 12, turnRad: 0.04 },
  { distKm: 18.8, elevM: 16, turnRad: -0.18, landmark: 'Fishing Village' },
  { distKm: 20.4, elevM: 14, turnRad: 0.18 },
  { distKm: 22.2, elevM: 10, turnRad: -0.08 },
  { distKm: 24.0, elevM: 8, turnRad: 0, landmark: 'Finish: Harbour' },
]);

// 16. Sierra: a dry valley, then one long climb that is never steep and never lets go
const sierraWaypoints = buildRoute([
  { distKm: 0, elevM: 640, turnRad: 0, landmark: 'Start: Winery Road' },
  { distKm: 2.2, elevM: 652, turnRad: 0.12 },
  { distKm: 4.2, elevM: 640, turnRad: -0.16 },
  { distKm: 6.4, elevM: 668, turnRad: 0.18, landmark: 'Dry Valley' },
  { distKm: 8.0, elevM: 690, turnRad: -0.14, landmark: 'Foot of the Sierra' },
  { distKm: 9.6, elevM: 786, turnRad: 0.42 },
  { distKm: 11.2, elevM: 884, turnRad: -0.5, landmark: 'Shepherd’s Hut' },
  { distKm: 12.8, elevM: 980, turnRad: 0.52 },
  { distKm: 14.4, elevM: 1078, turnRad: -0.5, landmark: 'Red Rocks' },
  { distKm: 16.0, elevM: 1174, turnRad: 0.48 },
  { distKm: 17.6, elevM: 1270, turnRad: -0.5, landmark: 'Last Trees' },
  { distKm: 19.0, elevM: 1350, turnRad: 0.4 },
  { distKm: 20.2, elevM: 1398, turnRad: -0.24 },
  { distKm: 21.0, elevM: 1410, turnRad: 0.08, landmark: 'Finish: Sierra Pass (1,410 m)' },
]);

// 17. Autumn lake: two hills above the water, one climb late in the day, and the shore road home
const autumnWaypoints = buildRoute([
  { distKm: 0, elevM: 205, turnRad: 0, landmark: 'Start: Lake Harbour' },
  { distKm: 2.2, elevM: 210, turnRad: 0.12 },
  { distKm: 4.2, elevM: 214, turnRad: -0.18 },
  { distKm: 5.9, elevM: 292, turnRad: 0.26, landmark: 'Chestnut Hill' },
  { distKm: 7.8, elevM: 222, turnRad: -0.24 },
  { distKm: 9.4, elevM: 218, turnRad: 0.18 },
  { distKm: 11.2, elevM: 316, turnRad: -0.28, landmark: 'Bell Tower Hill (5.5%)' },
  { distKm: 13.2, elevM: 224, turnRad: 0.24 },
  { distKm: 15.0, elevM: 220, turnRad: -0.16, landmark: 'Foot of the Climb' },
  { distKm: 16.5, elevM: 320, turnRad: 0.36 },
  { distKm: 18.0, elevM: 418, turnRad: -0.38, landmark: 'Chapel of the Lake (6.6%)' },
  { distKm: 19.5, elevM: 330, turnRad: 0.26 },
  { distKm: 21.0, elevM: 250, turnRad: -0.22 },
  { distKm: 22.4, elevM: 210, turnRad: 0.14, landmark: 'Shore Road' },
  { distKm: 25.0, elevM: 206, turnRad: 0, landmark: 'Finish: Lake Front' },
]);

// 18. Green hills: five short walls, one after the other, and a last kick up to the village
const basqueWaypoints = buildRoute([
  { distKm: 0, elevM: 60, turnRad: 0, landmark: 'Start: Fishing Harbour' },
  { distKm: 1.6, elevM: 66, turnRad: 0.12 },
  { distKm: 2.8, elevM: 70, turnRad: -0.16 },
  { distKm: 3.8, elevM: 138, turnRad: 0.24, landmark: 'First Wall' },
  { distKm: 5.4, elevM: 72, turnRad: -0.22 },
  { distKm: 6.4, elevM: 76, turnRad: 0.16 },
  { distKm: 7.4, elevM: 146, turnRad: -0.24, landmark: 'Cider House Hill' },
  { distKm: 9.0, elevM: 78, turnRad: 0.22 },
  { distKm: 10.2, elevM: 80, turnRad: -0.16 },
  { distKm: 11.3, elevM: 158, turnRad: 0.26, landmark: 'Forest Wall (7%)' },
  { distKm: 13.0, elevM: 84, turnRad: -0.24 },
  { distKm: 14.0, elevM: 86, turnRad: 0.14 },
  { distKm: 15.0, elevM: 154, turnRad: -0.22, landmark: 'Stone Cross' },
  { distKm: 16.6, elevM: 82, turnRad: 0.22 },
  { distKm: 17.6, elevM: 84, turnRad: -0.14 },
  { distKm: 18.7, elevM: 160, turnRad: 0.24, landmark: 'Oak Wall (7%)' },
  { distKm: 20.2, elevM: 92, turnRad: -0.2, landmark: 'Foot of the Village' },
  { distKm: 21.3, elevM: 142, turnRad: 0.14 },
  { distKm: 22.5, elevM: 206, turnRad: -0.16, landmark: 'Finish: Pelota Court' },
]);

// 19. Sunflower road: wide, fast and nearly flat, all the way to a long avenue of plane trees
const sunflowerWaypoints = buildRoute([
  { distKm: 0, elevM: 148, turnRad: 0, landmark: 'Start: Mill Bridge' },
  { distKm: 2.6, elevM: 154, turnRad: 0.1 },
  { distKm: 5.0, elevM: 172, turnRad: -0.14, landmark: 'Sunflower Fields' },
  { distKm: 7.4, elevM: 150, turnRad: 0.12 },
  { distKm: 9.8, elevM: 146, turnRad: -0.1 },
  { distKm: 12.2, elevM: 164, turnRad: 0.16 },
  { distKm: 14.6, elevM: 146, turnRad: -0.14, landmark: 'Village Sprint' },
  { distKm: 17.0, elevM: 152, turnRad: 0.12 },
  { distKm: 19.2, elevM: 166, turnRad: -0.16, landmark: 'Water Tower' },
  { distKm: 21.4, elevM: 146, turnRad: 0.12 },
  { distKm: 23.6, elevM: 142, turnRad: -0.08, landmark: 'Plane Tree Avenue' },
  { distKm: 26.0, elevM: 142, turnRad: 0, landmark: 'Finish: Market Avenue' },
]);

// 20. Two passes: over the first, down to the valley, and up to the line at the top of the second
const passesWaypoints = buildRoute([
  { distKm: 0, elevM: 820, turnRad: 0, landmark: 'Start: Spa Town' },
  { distKm: 2.0, elevM: 830, turnRad: 0.1 },
  { distKm: 3.6, elevM: 850, turnRad: -0.16, landmark: 'Foot of the First Pass' },
  { distKm: 5.0, elevM: 946, turnRad: 0.4 },
  { distKm: 6.4, elevM: 1042, turnRad: -0.48 },
  { distKm: 7.8, elevM: 1136, turnRad: 0.46 },
  { distKm: 9.0, elevM: 1208, turnRad: -0.36, landmark: 'Shepherds’ Pass (1,208 m)' },
  { distKm: 10.8, elevM: 1096, turnRad: 0.34 },
  { distKm: 12.6, elevM: 984, turnRad: -0.36 },
  { distKm: 14.4, elevM: 900, turnRad: 0.28, landmark: 'Valley Bridge' },
  { distKm: 15.8, elevM: 912, turnRad: -0.16, landmark: 'Foot of the Second Pass' },
  { distKm: 17.2, elevM: 1016, turnRad: 0.42 },
  { distKm: 18.6, elevM: 1122, turnRad: -0.5 },
  { distKm: 20.0, elevM: 1228, turnRad: 0.5, landmark: 'Slate Village' },
  { distKm: 21.4, elevM: 1332, turnRad: -0.5 },
  { distKm: 22.8, elevM: 1430, turnRad: 0.46, landmark: 'Cattle Grid' },
  { distKm: 24.0, elevM: 1494, turnRad: -0.3 },
  { distKm: 25.0, elevM: 1506, turnRad: 0.08, landmark: 'Finish: Eagle Pass (1,506 m)' },
]);

// 21. Provence Lavender Road: rolling plateaus, Roman viaduct, purple lavender fields
const provenceLavenderWaypoints = buildRoute([
  { distKm: 0, elevM: 420, turnRad: 0, landmark: 'Start: Valensole Square' },
  { distKm: 2.0, elevM: 432, turnRad: 0.12 },
  { distKm: 4.0, elevM: 468, turnRad: -0.18, landmark: 'Lavender Plateau' },
  { distKm: 6.0, elevM: 440, turnRad: 0.16 },
  { distKm: 8.0, elevM: 432, turnRad: -0.14 },
  { distKm: 9.8, elevM: 472, turnRad: 0.2 },
  { distKm: 11.4, elevM: 444, turnRad: -0.18, landmark: 'Viaduct Sprint' },
  { distKm: 13.4, elevM: 452, turnRad: 0.14 },
  { distKm: 15.2, elevM: 498, turnRad: -0.22 },
  { distKm: 17.0, elevM: 586, turnRad: 0.24, landmark: 'Côte de Valensole (4.9%)' },
  { distKm: 19.0, elevM: 512, turnRad: -0.2 },
  { distKm: 20.8, elevM: 472, turnRad: 0.14, landmark: 'Chapel Hill' },
  { distKm: 22.4, elevM: 462, turnRad: -0.1, landmark: 'Cypress Avenue' },
  { distKm: 24.0, elevM: 458, turnRad: 0, landmark: 'Finish: Lavender Market' },
]);

// 22. Giant of Provence (Mont Ventoux): forest climb -> Chalet Reynard -> lunar white summit observatory
const ventouxWaypoints = buildRoute([
  { distKm: 0, elevM: 300, turnRad: 0, landmark: 'Start: Bédoin Village' },
  { distKm: 1.8, elevM: 326, turnRad: 0.1 },
  { distKm: 3.6, elevM: 392, turnRad: -0.18, landmark: 'Saint-Estève Bend' },
  { distKm: 5.4, elevM: 498, turnRad: 0.28 },
  { distKm: 7.2, elevM: 618, turnRad: -0.34, landmark: 'Lower Pine Forest' },
  { distKm: 9.0, elevM: 742, turnRad: 0.36 },
  { distKm: 10.8, elevM: 866, turnRad: -0.36 },
  { distKm: 12.6, elevM: 982, turnRad: 0.34 },
  { distKm: 14.4, elevM: 1084, turnRad: -0.3, landmark: 'Chalet Reynard (1,084 m)' },
  { distKm: 16.2, elevM: 1170, turnRad: 0.28, landmark: 'Lunar Scree' },
  { distKm: 18.0, elevM: 1252, turnRad: -0.3 },
  { distKm: 19.8, elevM: 1326, turnRad: 0.24 },
  { distKm: 21.5, elevM: 1380, turnRad: -0.08, landmark: 'Finish: Summit Observatory (1,380 m)' },
]);

// 23. Dolomite Spires Pass: emerald lake approach, rock gallery, cable car, pale limestone towers
const dolomitesWaypoints = buildRoute([
  { distKm: 0, elevM: 1180, turnRad: 0, landmark: 'Start: Lake Valley' },
  { distKm: 2.0, elevM: 1202, turnRad: 0.1 },
  { distKm: 4.0, elevM: 1278, turnRad: -0.18, landmark: 'Alpine Village' },
  { distKm: 6.0, elevM: 1388, turnRad: 0.28 },
  { distKm: 7.8, elevM: 1492, turnRad: -0.34, landmark: 'Larch Woods' },
  { distKm: 9.6, elevM: 1602, turnRad: 0.36 },
  { distKm: 11.4, elevM: 1712, turnRad: -0.32, landmark: 'Gallery Ramp (6.1%)' },
  { distKm: 13.4, elevM: 1824, turnRad: 0.34 },
  { distKm: 15.2, elevM: 1924, turnRad: -0.36, landmark: 'Cable Car Station' },
  { distKm: 17.0, elevM: 2006, turnRad: 0.32 },
  { distKm: 18.8, elevM: 2076, turnRad: -0.28 },
  { distKm: 20.4, elevM: 2118, turnRad: 0.18 },
  { distKm: 22.0, elevM: 2140, turnRad: -0.06, landmark: 'Finish: Dolomite Pass (2,140 m)' },
]);

// 24. Highland Lochs Classic: heather moors, lochside castle ruin, standing stones, rolling glens
const highlandsWaypoints = buildRoute([
  { distKm: 0, elevM: 48, turnRad: 0, landmark: 'Start: Loch Pier' },
  { distKm: 2.0, elevM: 54, turnRad: 0.1 },
  { distKm: 4.0, elevM: 64, turnRad: -0.16, landmark: 'Castle Bay' },
  { distKm: 6.0, elevM: 118, turnRad: 0.2 },
  { distKm: 8.0, elevM: 216, turnRad: -0.24, landmark: 'Glen Etive Rise (4.9%)' },
  { distKm: 10.0, elevM: 162, turnRad: 0.18, landmark: 'Standing Stones' },
  { distKm: 12.0, elevM: 154, turnRad: -0.14 },
  { distKm: 14.0, elevM: 238, turnRad: 0.24, landmark: 'Moorland Pass' },
  { distKm: 16.2, elevM: 140, turnRad: -0.2, landmark: 'Lochside Village Sprint' },
  { distKm: 18.4, elevM: 168, turnRad: 0.18 },
  { distKm: 20.4, elevM: 94, turnRad: -0.16 },
  { distKm: 22.5, elevM: 62, turnRad: 0.1 },
  { distKm: 24.5, elevM: 58, turnRad: 0, landmark: 'Finish: Glen Loch Front' },
]);

// 25. Flanders Bergs: rolling Flemish Ardennes cobbles — Oude Kwaremont, Paterberg, and the Kapelmuur chapel finish
const flandersWaypoints = buildRoute([
  { distKm: 0, elevM: 42, turnRad: 0, surface: 'asphalt', landmark: 'Start: Oudenaarde Square' },
  { distKm: 2.2, elevM: 48, turnRad: 0.12, surface: 'asphalt' },
  { distKm: 4.8, elevM: 46, turnRad: -0.14, surface: 'cobbles', landmark: 'Oude Kwaremont Cobbles' },
  { distKm: 7.4, elevM: 112, turnRad: 0.18, surface: 'asphalt', landmark: 'Oude Kwaremont' },
  { distKm: 9.6, elevM: 64, turnRad: -0.16, surface: 'asphalt' },
  { distKm: 11.4, elevM: 50, turnRad: 0.14, surface: 'cobbles', landmark: 'Paterberg Base' },
  { distKm: 12.8, elevM: 108, turnRad: -0.18, surface: 'asphalt', landmark: 'Paterberg' },
  { distKm: 15.2, elevM: 62, turnRad: 0.16, surface: 'asphalt', landmark: 'Flemish Village' },
  { distKm: 17.6, elevM: 76, turnRad: -0.14, surface: 'asphalt' },
  { distKm: 19.6, elevM: 52, turnRad: 0.12, surface: 'asphalt', landmark: 'Geraardsbergen Approach' },
  { distKm: 20.6, elevM: 60, turnRad: 0.14, surface: 'cobbles', landmark: 'Kapelmuur Cobbles' },
  { distKm: 22.0, elevM: 108, turnRad: -0.12, surface: 'cobbles', landmark: 'Flamme Rouge' },
  { distKm: 23.0, elevM: 138, turnRad: 0, surface: 'cobbles', landmark: 'Finish: Kapelmuur Chapel' },
]);

// 26. Col du Tourmalet: mythic Pyrenean hors-catégorie ascent from Luz-Saint-Sauveur past Barèges and avalanche gallery
const tourmaletWaypoints = buildRoute([
  { distKm: 0, elevM: 710, turnRad: 0, landmark: 'Start: Luz-Saint-Sauveur' },
  { distKm: 2.0, elevM: 760, turnRad: 0.1 },
  { distKm: 4.0, elevM: 880, turnRad: -0.18, landmark: 'Barèges' },
  { distKm: 6.2, elevM: 1030, turnRad: 0.24 },
  { distKm: 8.4, elevM: 1190, turnRad: -0.26, landmark: 'Alpine Woods' },
  { distKm: 10.6, elevM: 1355, turnRad: 0.26 },
  { distKm: 12.6, elevM: 1500, turnRad: -0.24, landmark: 'Avalanche Gallery' },
  { distKm: 14.8, elevM: 1665, turnRad: 0.26, landmark: 'La Mongie Ramp' },
  { distKm: 17.0, elevM: 1825, turnRad: -0.26 },
  { distKm: 19.0, elevM: 1965, turnRad: 0.24 },
  { distKm: 20.5, elevM: 2055, turnRad: -0.14, landmark: 'Flamme Rouge' },
  { distKm: 21.5, elevM: 2115, turnRad: 0, landmark: 'Finish: Col du Tourmalet (2,115 m)' },
]);

export const STAGES: StageDefinition[] = [
  {
    id: 'nordic-coastal-classic',
    name: 'Nordic Coastal Classic',
    subtitle: 'Sea Breeze, Dunes & Two Cobble Sectors',
    region: 'North Jutland, Denmark',
    biome: 'coastal',
    hdri: 'assets/hdri/coastal_sky_1k.hdr',
    tier: 'continental',
    format: 'road',
    baseDistanceKm: 21.0,
    elevationGainM: 57,
    estMinutesStandard: '27–33 min',
    estMinutesExtended: '38–46 min',
    windSpeedMs: 2.2,
    windDirectionDeg: 78,
    waypoints: nordicWaypoints,
    scenery: [
      { kind: 'lighthouse', fromKm: 0.5 },
      { kind: 'harbour', fromKm: 12.2 },
      { kind: 'windmill', fromKm: 16.4 },
    ],
    lines: [
      { id: 'sp-1', type: 'sprint', label: 'Harbor Sprint', distKm: 12.2, points: [20, 15, 11, 8, 6, 4] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 20.0, points: [] },
    ],
    description:
      'Open coastal tarmac with a light North Sea breeze. Sit in the draft, survive the two cobbled sectors, and launch on the flat promenade finish.',
    featuredRivals: ['tcq-1', 'bpc-1', 'acr-1', 'vld-1', 'cop-1', 'rnb-1'],
    geo: { lat: 57.7209, lng: 10.5839, bearingDeg: 35 },
  },
  {
    id: 'ardennes-vejle-hills',
    name: 'Ardennes & Vejle Hills',
    subtitle: 'Steep Forest Walls & Summit Kick',
    region: 'Vejle / Liège',
    biome: 'hills',
    hdri: 'assets/hdri/meadow_2_1k.hdr',
    tier: 'proteam',
    format: 'road',
    baseDistanceKm: 19.0,
    elevationGainM: 539,
    estMinutesStandard: '29–37 min',
    estMinutesExtended: '40–52 min',
    windSpeedMs: 1.8,
    windDirectionDeg: 95,
    waypoints: hillsWaypoints,
    scenery: [
      { kind: 'bellTower', fromKm: 0.4 },
      { kind: 'open', fromKm: 3.6, toKm: 4.4 },
      { kind: 'windmill', fromKm: 4.1 },
      { kind: 'open', fromKm: 10.4, toKm: 11.9 },
      { kind: 'fort', fromKm: 11.2 },
      { kind: 'chapel', fromKm: 15 },
      { kind: 'village', fromKm: 16.2, toKm: 17 },
    ],
    lines: [
      { id: 'kom-1', type: 'kom', label: 'Côte de Kiddesvej', distKm: 4.1, points: [10, 7, 5, 3, 2, 1] },
      { id: 'kom-2', type: 'kom', label: 'Mur des Ardennes', distKm: 11.2, points: [15, 10, 7, 5, 3, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 18.2, points: [] },
    ],
    description:
      'Classic puncher terrain weaving through timbered valleys and half-timbered European villages. Three double-digit climbs shatter the peloton before a brutal uphill finish.',
    featuredRivals: ['tud-1', 'tud-2', 'q36-1', 'cof-1', 'ten-1', 'urr-2'],
    geo: { lat: 55.7093, lng: 9.5357, bearingDeg: 20 },
  },
  {
    id: 'coastal-chrono-tt',
    name: 'Chrono de la Côte (TT)',
    subtitle: 'Tour de France Stage 1 — Individual Time Trial',
    region: 'Atlantic Coast',
    biome: 'coastal',
    hdri: 'assets/hdri/coastal_sky_1k.hdr',
    tier: 'worldtour',
    format: 'tt',
    baseDistanceKm: 14.0,
    elevationGainM: 48,
    estMinutesStandard: '20–24 min',
    estMinutesExtended: '28–34 min',
    windSpeedMs: 2.0,
    windDirectionDeg: 85,
    waypoints: chronoWaypoints,
    scenery: [
      { kind: 'lighthouse', fromKm: 4.8 },
      { kind: 'open', fromKm: 8.9, toKm: 9.9 },
      { kind: 'cross', fromKm: 9.4 },
      { kind: 'harbour', fromKm: 12 },
    ],
    lines: [
      { id: 'split-1', type: 'split', label: 'Check 1 — Lighthouse', distKm: 4.8, points: [] },
      { id: 'split-2', type: 'split', label: 'Check 2 — Headland', distKm: 9.4, points: [] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 13.0, points: [] },
    ],
    description:
      'No slipstream, no hiding. Pure aerodynamic pacing against the clock and WorldTour TT kings Filippo Ganna, Remco Evenepoel, and Joshua Tarling.',
    isTourStage: true,
    tourStageNumber: 1,
    featuredRivals: ['ltk-4', 'rbh-1', 'igd-4', 'uae-1', 'vis-1'],
    geo: { lat: 46.1591, lng: -1.1520, bearingDeg: 315 },
  },
  {
    id: 'tdf-boulevard-sprint',
    name: 'Grand Boulevard Sprint',
    subtitle: 'Tour de France Stage 2 — High-Speed Finale',
    region: 'Île-de-France',
    biome: 'boulevard',
    hdri: 'assets/hdri/dusk_boulevard_1k.hdr',
    tier: 'worldtour',
    format: 'road',
    baseDistanceKm: 26.0,
    elevationGainM: 100,
    estMinutesStandard: '34–42 min',
    estMinutesExtended: '45–56 min',
    windSpeedMs: 1.6,
    windDirectionDeg: 105,
    waypoints: boulevardWaypoints,
    scenery: [
      { kind: 'avenue', fromKm: 0, toKm: 1.4 },
      { kind: 'open', fromKm: 1.4, toKm: 3 },
      { kind: 'chateau', fromKm: 2.4 },
      { kind: 'village', fromKm: 13.7, toKm: 14.6 },
      { kind: 'dome', fromKm: 19.5 },
      { kind: 'ironTower', fromKm: 26 },
    ],
    lines: [
      { id: 'sp-1', type: 'sprint', label: 'Versailles Sprint', distKm: 14.2, points: [25, 20, 16, 13, 10, 8] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 25.0, points: [] },
    ],
    description:
      'Blistering WorldTour pace surging from golden farmland onto a wide, cobbled sunset boulevard. Fight Alpecin, Lidl-Trek, and Soudal leadout trains in the final 3 km.',
    isTourStage: true,
    tourStageNumber: 2,
    featuredRivals: ['ltk-2', 'apt-2', 'soq-1', 'ltk-1', 'apt-1', 'vis-2'],
    geo: { lat: 48.8049, lng: 2.1204, bearingDeg: 70 },
  },
  {
    id: 'tdf-alpe-dhuez',
    name: "Queen Stage: Alpe d'Huez",
    subtitle: 'Tour de France Stage 3 — HC Summit Finish',
    region: 'French Alps',
    biome: 'alpine',
    hdri: 'assets/hdri/alps_field_1k.hdr',
    tier: 'worldtour',
    format: 'road',
    baseDistanceKm: 19.5,
    elevationGainM: 1140,
    estMinutesStandard: '42–55 min',
    estMinutesExtended: '52–62 min',
    windSpeedMs: 1.2,
    windDirectionDeg: 95,
    waypoints: alpeWaypoints,
    scenery: [
      { kind: 'village', fromKm: 0, toKm: 1.2 },
      { kind: 'village', fromKm: 11, toKm: 12 },
      { kind: 'chapel', fromKm: 11.7 },
      { kind: 'rocks', fromKm: 14.6 },
      { kind: 'cableCar', fromKm: 16.9 },
      { kind: 'village', fromKm: 17.4, toKm: 18.2 },
    ],
    lines: [
      { id: 'kom-1', type: 'kom', label: 'Turn 7 — Dutch Corner', distKm: 10.3, points: [15, 12, 9, 7, 5, 3] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 18.5, points: [] },
    ],
    description:
      'The myth of cycling. Twelve numbered alpine switchbacks rising past pine forests, chalk-painted hairpins, roaring crowds, and jagged snow-dusted peaks against Pogačar, Vingegaard, and Evenepoel.',
    isTourStage: true,
    tourStageNumber: 3,
    featuredRivals: ['uae-1', 'vis-1', 'rbh-1', 'uae-2', 'rbh-3', 'igd-3'],
    geo: { lat: 45.0631, lng: 6.0315, bearingDeg: 55 },
  },
  {
    id: 'polder-crosswind',
    name: 'Polder Crosswind Classic',
    subtitle: 'Dyke Roads & Echelons',
    region: 'North Sea Polders',
    biome: 'coastal',
    hdri: 'assets/hdri/coastal_sky_1k.hdr',
    tier: 'proteam',
    format: 'road',
    baseDistanceKm: 21.0,
    elevationGainM: 11,
    estMinutesStandard: '28–34 min',
    estMinutesExtended: '39–47 min',
    windSpeedMs: 8.5,
    windDirectionDeg: 88,
    waypoints: polderWaypoints,
    crosswindSectors: [
      { label: 'Dyke Road', fromKm: 3.2, toKm: 6.6 },
      { label: 'Open Polder', fromKm: 8.6, toKm: 11.4 },
      { label: 'Sea Wall', fromKm: 14.8, toKm: 18.0 },
    ],
    scenery: [
      { kind: 'harbour', fromKm: 0.3 },
      { kind: 'dyke', fromKm: 4 },
      { kind: 'windmill', fromKm: 6.2 },
      { kind: 'windmill', fromKm: 9 },
      { kind: 'village', fromKm: 12.1, toKm: 13.1 },
      { kind: 'dyke', fromKm: 16.5 },
      { kind: 'lighthouse', fromKm: 21 },
    ],
    lines: [
      { id: 'sp-1', type: 'sprint', label: 'Village Sprint', distKm: 12.6, points: [20, 15, 11, 8, 6, 4] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 20.0, points: [] },
    ],
    description:
      'Dead flat and never easy. On three open sectors the wind blows from the side, and only the first sixteen riders find shelter in the echelon. Be near the front before each one, or fight for every wheel.',
    featuredRivals: ['urr-1', 'urr-2', 'tud-4', 'ten-1', 'cof-3', 'tfb-1'],
    geo: { lat: 51.4988, lng: 3.6109, bearingDeg: 15 },
  },
  {
    id: 'pave-classic',
    name: 'Pavé Classic',
    subtitle: 'Five Cobbled Sectors',
    region: 'Flanders / Northern France',
    biome: 'boulevard',
    hdri: 'assets/hdri/dusk_boulevard_1k.hdr',
    tier: 'worldtour',
    format: 'road',
    baseDistanceKm: 23.0,
    elevationGainM: 63,
    estMinutesStandard: '31–38 min',
    estMinutesExtended: '42–51 min',
    windSpeedMs: 2.0,
    windDirectionDeg: 95,
    waypoints: paveWaypoints,
    scenery: [
      { kind: 'bellTower', fromKm: 0.4 },
      { kind: 'open', fromKm: 4, toKm: 4.8 },
      { kind: 'windmill', fromKm: 4.4 },
      { kind: 'chapel', fromKm: 10 },
      { kind: 'open', fromKm: 11.4, toKm: 12.6 },
      { kind: 'pitHead', fromKm: 12.2 },
      { kind: 'wood', fromKm: 12.8, toKm: 14.6 },
    ],
    lines: [
      { id: 'sp-1', type: 'sprint', label: 'Trench Sprint', distKm: 14.2, points: [25, 20, 16, 13, 10, 8] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 22.0, points: [] },
    ],
    description:
      'Five sectors of rough stones on narrow farm roads. The specialists push hardest on the cobbles, and the last sector ends less than three kilometres from the line.',
    featuredRivals: ['ltk-1', 'apt-1', 'vis-2', 'uxm-1', 'soq-1', 'uae-5'],
    geo: { lat: 50.3910, lng: 3.4125, bearingDeg: 350 },
  },
  {
    id: 'mur-classic',
    name: 'Mur Classic',
    subtitle: 'Valley Roads & a Wall to the Line',
    region: 'Huy, Belgium',
    biome: 'hills',
    hdri: 'assets/hdri/meadow_2_1k.hdr',
    tier: 'proteam',
    format: 'road',
    baseDistanceKm: 20.0,
    elevationGainM: 371,
    estMinutesStandard: '33–40 min',
    estMinutesExtended: '44–54 min',
    windSpeedMs: 1.8,
    windDirectionDeg: 95,
    waypoints: murWaypoints,
    scenery: [
      { kind: 'open', fromKm: 0, toKm: 1.7 },
      { kind: 'fort', fromKm: 0.7 },
      { kind: 'lake', fromKm: 6.8, toKm: 9.4 },
      { kind: 'village', fromKm: 17.9, toKm: 18.8 },
      { kind: 'shrine', fromKm: 18.75 },
      { kind: 'shrine', fromKm: 19 },
      { kind: 'shrine', fromKm: 19.25 },
      { kind: 'roadNames', fromKm: 18.95 },
    ],
    lines: [
      { id: 'kom-1', type: 'kom', label: 'Côte d’Ereffe', distKm: 10.6, points: [10, 7, 5, 3, 2, 1] },
      { id: 'kom-2', type: 'kom', label: 'Côte de Cherave', distKm: 15.4, points: [15, 10, 7, 5, 3, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 19.0, points: [] },
    ],
    description:
      'Fast valley roads lead to three short walls. The bunch is still large at the foot of the last one, and a road at nearly ten percent puts everyone in their place.',
    featuredRivals: ['tud-1', 'tud-2', 'q36-1', 'cof-1', 'ten-1', 'urr-2'],
    geo: { lat: 50.5189, lng: 5.2386, bearingDeg: 120 },
  },
  {
    id: 'vineyard-rolling',
    name: 'Vineyard Road',
    subtitle: 'Small Hills Made for a Break',
    region: 'Loire Valley, France',
    biome: 'boulevard',
    hdri: 'assets/hdri/dusk_boulevard_1k.hdr',
    tier: 'proteam',
    format: 'road',
    baseDistanceKm: 25.5,
    elevationGainM: 270,
    estMinutesStandard: '37–44 min',
    estMinutesExtended: '49–58 min',
    windSpeedMs: 1.6,
    windDirectionDeg: 105,
    waypoints: vineyardWaypoints,
    profile: 'rolling',
    scenery: [
      { kind: 'hedges', fromKm: 3, toKm: 4.4 },
      { kind: 'open', fromKm: 7.2, toKm: 8 },
      { kind: 'windmill', fromKm: 7.6 },
      { kind: 'chapel', fromKm: 12.2 },
      { kind: 'village', fromKm: 14.9, toKm: 15.9 },
      { kind: 'hedges', fromKm: 16, toKm: 17.2 },
      { kind: 'chateau', fromKm: 16.4 },
    ],
    lines: [
      { id: 'sp-1', type: 'sprint', label: 'Wine Village Sprint', distKm: 15.4, points: [20, 15, 11, 8, 6, 4] },
      { id: 'kom-1', type: 'kom', label: 'Last Vineyard', distKm: 20.9, points: [10, 7, 5, 3, 2, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 24.5, points: [] },
    ],
    description:
      'Five small hills and hardly a flat kilometre between them, so the sprinters’ teams find it hard to organise a chase. A break has a real chance here, until the wide avenue at the finish.',
    featuredRivals: ['tud-4', 'cof-3', 'urr-2', 'q36-3', 'ten-3', 'tfb-1'],
    geo: { lat: 47.3941, lng: 0.6848, bearingDeg: 80 },
  },
  {
    id: 'canal-cobbles',
    name: 'Canal & Cobbles',
    subtitle: 'Flat Water, Late Stones',
    region: 'Scheldt Valley',
    biome: 'boulevard',
    hdri: 'assets/hdri/dusk_boulevard_1k.hdr',
    tier: 'continental',
    format: 'road',
    baseDistanceKm: 26.0,
    elevationGainM: 14,
    estMinutesStandard: '36–43 min',
    estMinutesExtended: '48–57 min',
    windSpeedMs: 2.0,
    windDirectionDeg: 95,
    waypoints: canalWaypoints,
    scenery: [
      { kind: 'lock', fromKm: 0.5 },
      { kind: 'canal', fromKm: 5.2 },
      { kind: 'liftBridge', fromKm: 10.2 },
      { kind: 'lock', fromKm: 12.6 },
      { kind: 'open', fromKm: 16.6, toKm: 17.68 },
      { kind: 'brewery', fromKm: 17.5 },
    ],
    lines: [
      { id: 'sp-1', type: 'sprint', label: 'Lock Sprint', distKm: 12.6, points: [20, 15, 11, 8, 6, 4] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 25.0, points: [] },
    ],
    description:
      'Flat and quiet along the canal, then three narrow cobbled sectors with sharp bends, one after the other. The last one ends close to the line, so be near the front when the stones begin.',
    featuredRivals: ['tcq-2', 'gfc-2', 'vld-4', 'ldd-3', 'rnb-4', 'acr-3'],
    geo: { lat: 50.8435, lng: 3.6033, bearingDeg: 25 },
  },
  {
    id: 'high-fens',
    name: 'High Fens Classic',
    subtitle: 'A Long Climb, Then a Chase to the River',
    region: 'Liège, Belgium',
    biome: 'hills',
    hdri: 'assets/hdri/meadow_2_1k.hdr',
    tier: 'worldtour',
    format: 'road',
    baseDistanceKm: 27.0,
    elevationGainM: 380,
    estMinutesStandard: '38–46 min',
    estMinutesExtended: '50–61 min',
    windSpeedMs: 1.8,
    windDirectionDeg: 95,
    waypoints: fensWaypoints,
    profile: 'late_climb',
    scenery: [
      { kind: 'open', fromKm: 0.3, toKm: 1.9 },
      { kind: 'abbey', fromKm: 1.2 },
      { kind: 'open', fromKm: 3.2, toKm: 4.7 },
      { kind: 'rocks', fromKm: 4.2 },
      { kind: 'open', fromKm: 11, toKm: 13.4 },
      { kind: 'waterTower', fromKm: 12.3 },
      { kind: 'lake', fromKm: 22.4, toKm: 27 },
    ],
    lines: [
      { id: 'kom-1', type: 'kom', label: 'Côte des Hautes Fagnes', distKm: 12.0, points: [15, 10, 7, 5, 3, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 26.0, points: [] },
    ],
    description:
      'The climb to the High Fens splits the race, but at the top more than half of it is still to come. A fast descent and a flat river road decide whether the climbers stay away or the chasers come back.',
    featuredRivals: ['uae-1', 'rbh-1', 'ltk-3', 'apt-1', 'vis-3', 'igd-3'],
    geo: { lat: 50.5028, lng: 6.0933, bearingDeg: 45 },
  },
  {
    id: 'hilly-chrono',
    name: 'Hilly Chrono (TT)',
    subtitle: 'Three Climbs Against the Clock',
    region: 'Brittany, France',
    biome: 'hills',
    hdri: 'assets/hdri/meadow_2_1k.hdr',
    tier: 'proteam',
    format: 'tt',
    baseDistanceKm: 15.0,
    elevationGainM: 226,
    estMinutesStandard: '23–28 min',
    estMinutesExtended: '30–37 min',
    windSpeedMs: 2.0,
    windDirectionDeg: 85,
    waypoints: hillyChronoWaypoints,
    scenery: [
      { kind: 'open', fromKm: 2.8, toKm: 3.6 },
      { kind: 'stones', fromKm: 3.2 },
      { kind: 'village', fromKm: 4.6, toKm: 5.3 },
      { kind: 'open', fromKm: 7.4, toKm: 8.2 },
      { kind: 'stones', fromKm: 7.8, side: -1 },
      { kind: 'open', fromKm: 9.1, toKm: 9.9 },
      { kind: 'chapel', fromKm: 9.6 },
    ],
    lines: [
      { id: 'split-1', type: 'split', label: 'Check 1: Mill Bridge', distKm: 4.8, points: [] },
      { id: 'split-2', type: 'split', label: 'Check 2: Chapel', distKm: 9.6, points: [] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 14.0, points: [] },
    ],
    description:
      'Up, down and never settled. Press a little on the three climbs, recover on the descents, and keep something for the last rise.',
    featuredRivals: ['urr-1', 'q36-1', 'tud-2', 'cof-5', 'ten-2'],
    geo: { lat: 48.1173, lng: -1.6778, bearingDeg: 290 },
  },
  {
    id: 'white-roads',
    name: 'White Roads Classic',
    subtitle: 'Dust, Cypresses & a Town on a Hill',
    region: 'Siena Hills, Italy',
    biome: 'hills',
    landscape: 'tuscany',
    hdri: 'assets/hdri/meadow_2_1k.hdr',
    tier: 'proteam',
    format: 'road',
    baseDistanceKm: 24.0,
    elevationGainM: 438,
    estMinutesStandard: '38–46 min',
    estMinutesExtended: '50–61 min',
    windSpeedMs: 2.0,
    windDirectionDeg: 95,
    waypoints: whiteRoadsWaypoints,
    roughWord: 'white road',
    scenery: [
      { kind: 'wood', fromKm: 2.4, toKm: 3.6 },
      { kind: 'avenue', fromKm: 4.6, toKm: 5.8 },
      { kind: 'hedges', fromKm: 6.6, toKm: 7.2 },
      { kind: 'open', fromKm: 10.4, toKm: 11.8 },
      { kind: 'chapel', fromKm: 13 },
      { kind: 'town', fromKm: 22.9, toKm: 24 },
      { kind: 'gate', fromKm: 24 },
    ],
    lines: [
      { id: 'kom-1', type: 'kom', label: 'Farmhouse Hill', distKm: 7.4, points: [10, 7, 5, 3, 2, 1] },
      { id: 'kom-2', type: 'kom', label: 'Chapel Ridge', distKm: 13.0, points: [15, 10, 7, 5, 3, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 23.0, points: [] },
    ],
    description:
      'Four sectors of loose white road between hills that never quite end. Be near the front before each one, and keep something for the steep road up to the town gate.',
    featuredRivals: ['q36-1', 'tud-2', 'cof-1', 'ten-1', 'urr-2', 'tud-1'],
    geo: { lat: 43.2433, lng: 11.4320, bearingDeg: 150 },
  },
  {
    id: 'riviera-capes',
    name: 'Riviera Capes',
    subtitle: 'Flat Coast, One Last Climb',
    region: 'Liguria, Italy',
    biome: 'coastal',
    landscape: 'riviera',
    hdri: 'assets/hdri/coastal_sky_1k.hdr',
    tier: 'proteam',
    format: 'road',
    baseDistanceKm: 26.0,
    elevationGainM: 229,
    estMinutesStandard: '36–44 min',
    estMinutesExtended: '48–58 min',
    windSpeedMs: 1.8,
    windDirectionDeg: 85,
    waypoints: rivieraWaypoints,
    scenery: [
      { kind: 'harbour', fromKm: 0.25 },
      { kind: 'village', fromKm: 6.6, toKm: 7.8 },
      { kind: 'lighthouse', fromKm: 15.8 },
      { kind: 'chapel', fromKm: 20.2, side: -1 },
      { kind: 'avenue', fromKm: 23, toKm: 26 },
    ],
    lines: [
      { id: 'sp-1', type: 'sprint', label: 'Casino Sprint', distKm: 7.2, points: [20, 15, 11, 8, 6, 4] },
      { id: 'kom-1', type: 'kom', label: 'Chapel Climb', distKm: 20.2, points: [10, 7, 5, 3, 2, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 25.0, points: [] },
    ],
    description:
      'A long flat road by the sea keeps everyone together. Then come two capes and one last short climb, close enough to the line for an attack and far enough from it for the sprinters to come back.',
    featuredRivals: ['tud-4', 'cof-3', 'urr-2', 'q36-3', 'ten-3', 'tfb-1'],
    geo: { lat: 43.8890, lng: 8.0390, bearingDeg: 60 },
  },
  {
    id: 'fjord-road',
    name: 'Fjord Road',
    subtitle: 'Small Hills & Open Water',
    region: 'Rogaland, Norway',
    biome: 'coastal',
    landscape: 'fjord',
    hdri: 'assets/hdri/coastal_sky_1k.hdr',
    tier: 'proteam',
    format: 'road',
    baseDistanceKm: 24.0,
    elevationGainM: 196,
    estMinutesStandard: '34–40 min',
    estMinutesExtended: '43–52 min',
    windSpeedMs: 7.2,
    windDirectionDeg: 88,
    waypoints: fjordWaypoints,
    profile: 'rolling',
    crosswindSectors: [
      { label: 'Open Water', fromKm: 15.2, toKm: 17.4 },
    ],
    scenery: [
      { kind: 'wood', fromKm: 5, toKm: 5.9 },
      { kind: 'village', fromKm: 11.1, toKm: 12.3 },
      { kind: 'harbour', fromKm: 11.8 },
      { kind: 'waterfall', fromKm: 13 },
      { kind: 'lake', fromKm: 15.1, toKm: 17.5 },
      { kind: 'village', fromKm: 18.3, toKm: 19.2 },
      { kind: 'village', fromKm: 22.9, toKm: 23.4 },
      { kind: 'harbour', fromKm: 24 },
    ],
    lines: [
      { id: 'sp-1', type: 'sprint', label: 'Village Pier', distKm: 11.8, points: [20, 15, 11, 8, 6, 4] },
      { id: 'kom-1', type: 'kom', label: 'Waterfall Hill', distKm: 13.0, points: [10, 7, 5, 3, 2, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 23.0, points: [] },
    ],
    description:
      'Four small hills along the fjord give a break its chance. Then the road runs out over open water with the wind from the side, and the bunch behind may no longer be one.',
    featuredRivals: ['urr-1', 'urr-2', 'tud-4', 'ten-1', 'cof-3', 'tfb-1'],
    geo: { lat: 58.5500, lng: 6.1000, bearingDeg: 20 },
  },
  {
    id: 'sierra-summit',
    name: 'Sierra Summit',
    subtitle: 'One Long Climb in Dry Country',
    region: 'La Rioja, Spain',
    biome: 'alpine',
    landscape: 'sierra',
    hdri: 'assets/hdri/alps_field_1k.hdr',
    tier: 'proteam',
    format: 'road',
    baseDistanceKm: 21.0,
    elevationGainM: 782,
    estMinutesStandard: '48–57 min',
    estMinutesExtended: '63–76 min',
    windSpeedMs: 1.4,
    windDirectionDeg: 95,
    waypoints: sierraWaypoints,
    scenery: [
      { kind: 'village', fromKm: 0, toKm: 0.8 },
      { kind: 'open', fromKm: 10.6, toKm: 12.2 },
      { kind: 'hut', fromKm: 11.2 },
      { kind: 'open', fromKm: 13.4, toKm: 14.9 },
      { kind: 'rocks', fromKm: 14.4 },
    ],
    lines: [
      { id: 'kom-1', type: 'kom', label: 'Red Rocks', distKm: 14.4, points: [15, 12, 9, 7, 5, 3] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 20.0, points: [] },
    ],
    description:
      'Eight quiet kilometres through a dry valley, then the road goes up at six percent and stays there. No steep wall to fear, and nowhere to hide. Whoever holds a steady pace the longest wins.',
    featuredRivals: ['q36-1', 'tud-3', 'cof-2', 'ten-2', 'tud-2', 'tfb-2'],
    geo: { lat: 42.3300, lng: -2.9800, bearingDeg: 190 },
  },
  {
    id: 'autumn-lakes',
    name: 'Autumn Lake Classic',
    subtitle: 'A Late Climb Above the Water',
    region: 'Lake Como, Italy',
    biome: 'hills',
    landscape: 'autumn',
    hdri: 'assets/hdri/meadow_2_1k.hdr',
    tier: 'worldtour',
    format: 'road',
    baseDistanceKm: 25.0,
    elevationGainM: 403,
    estMinutesStandard: '39–46 min',
    estMinutesExtended: '51–61 min',
    windSpeedMs: 1.6,
    windDirectionDeg: 95,
    waypoints: autumnWaypoints,
    profile: 'late_climb',
    scenery: [
      { kind: 'wood', fromKm: 5.2, toKm: 6.3 },
      { kind: 'bellTower', fromKm: 11.2 },
      { kind: 'chapel', fromKm: 18 },
      { kind: 'lake', fromKm: 22.2, toKm: 25 },
    ],
    lines: [
      { id: 'kom-1', type: 'kom', label: 'Bell Tower Hill', distKm: 11.2, points: [10, 7, 5, 3, 2, 1] },
      { id: 'kom-2', type: 'kom', label: 'Chapel of the Lake', distKm: 18.0, points: [15, 10, 7, 5, 3, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 24.0, points: [] },
    ],
    description:
      'Two hills above the lake soften the legs. The third is longer and comes late, and from the chapel at the top it is a fast road down and a flat shore road to the line.',
    featuredRivals: ['uae-1', 'rbh-1', 'ltk-3', 'apt-1', 'vis-3', 'igd-3'],
    geo: { lat: 45.9870, lng: 9.2570, bearingDeg: 200 },
  },
  {
    id: 'green-walls',
    name: 'Green Hills Classic',
    subtitle: 'Five Short Walls & a Village Kick',
    region: 'Basque Country, Spain',
    biome: 'hills',
    landscape: 'basque',
    hdri: 'assets/hdri/meadow_2_1k.hdr',
    tier: 'proteam',
    format: 'road',
    baseDistanceKm: 22.5,
    elevationGainM: 523,
    estMinutesStandard: '38–45 min',
    estMinutesExtended: '50–60 min',
    windSpeedMs: 1.8,
    windDirectionDeg: 95,
    waypoints: basqueWaypoints,
    scenery: [
      { kind: 'village', fromKm: 7, toKm: 7.8 },
      { kind: 'wood', fromKm: 10.6, toKm: 11.6 },
      { kind: 'cross', fromKm: 15 },
      { kind: 'wood', fromKm: 17.9, toKm: 18.9 },
      { kind: 'town', fromKm: 21.3, toKm: 22.5 },
    ],
    lines: [
      { id: 'kom-1', type: 'kom', label: 'First Wall', distKm: 3.8, points: [10, 7, 5, 3, 2, 1] },
      { id: 'kom-2', type: 'kom', label: 'Oak Wall', distKm: 18.7, points: [15, 10, 7, 5, 3, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 21.5, points: [] },
    ],
    description:
      'Short, sharp and never quiet. Five walls of about a kilometre follow each other through green country, and the finish is up in the village. The one who recovers fastest wins, not the one who climbs longest.',
    featuredRivals: ['tud-1', 'tud-2', 'q36-1', 'cof-1', 'ten-1', 'urr-2'],
    geo: { lat: 43.2950, lng: -2.2500, bearingDeg: 160 },
  },
  {
    id: 'sunflower-sprint',
    name: 'Sunflower Road',
    subtitle: 'Fast, Wide & Flat',
    region: 'Lauragais, France',
    biome: 'boulevard',
    landscape: 'tuscany',
    hdri: 'assets/hdri/dusk_boulevard_1k.hdr',
    tier: 'continental',
    format: 'road',
    baseDistanceKm: 26.0,
    elevationGainM: 64,
    estMinutesStandard: '33–40 min',
    estMinutesExtended: '44–53 min',
    windSpeedMs: 1.8,
    windDirectionDeg: 100,
    waypoints: sunflowerWaypoints,
    scenery: [
      { kind: 'hedges', fromKm: 4.3, toKm: 6.6 },
      { kind: 'village', fromKm: 14, toKm: 15 },
      { kind: 'hedges', fromKm: 18, toKm: 20 },
      { kind: 'waterTower', fromKm: 19.2 },
      { kind: 'avenue', fromKm: 23.2, toKm: 26 },
    ],
    lines: [
      { id: 'sp-1', type: 'sprint', label: 'Village Sprint', distKm: 14.6, points: [20, 15, 11, 8, 6, 4] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 25.0, points: [] },
    ],
    description:
      'Wide roads between the sunflowers, hardly a hill and a long straight avenue at the end. The pace is high all day, and the sprinters’ teams do not like surprises.',
    featuredRivals: ['tcq-2', 'gfc-2', 'vld-4', 'ldd-3', 'rnb-4', 'acr-3'],
    geo: { lat: 43.4000, lng: 1.7500, bearingDeg: 110 },
  },
  {
    id: 'two-passes',
    name: 'Queen Stage: Two Passes',
    subtitle: 'Over One Pass, Up Another',
    region: 'Pyrenees, France',
    biome: 'alpine',
    hdri: 'assets/hdri/alps_field_1k.hdr',
    tier: 'worldtour',
    format: 'road',
    baseDistanceKm: 25.0,
    elevationGainM: 1000,
    estMinutesStandard: '58–70 min',
    estMinutesExtended: '77–93 min',
    windSpeedMs: 1.2,
    windDirectionDeg: 95,
    waypoints: passesWaypoints,
    scenery: [
      { kind: 'village', fromKm: 19.5, toKm: 20.4 },
    ],
    lines: [
      { id: 'kom-1', type: 'kom', label: 'Shepherds’ Pass', distKm: 9.0, points: [10, 7, 5, 3, 2, 1] },
      { id: 'kom-2', type: 'kom', label: 'Slate Village', distKm: 20.0, points: [15, 12, 9, 7, 5, 3] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 24.0, points: [] },
    ],
    description:
      'Two real mountains in one day. The first pass takes the sprinters away, the valley gives a moment to eat, and the second goes all the way to the finish at 1,506 metres.',
    featuredRivals: ['uae-1', 'vis-1', 'rbh-1', 'uae-2', 'rbh-3', 'igd-3'],
    geo: { lat: 42.9100, lng: 0.1500, bearingDeg: 165 },
  },
  {
    id: 'provence-lavender',
    name: 'Provence Lavender Road',
    subtitle: 'Purple Plateaus & Roman Stone',
    region: 'Provence, France',
    biome: 'hills',
    landscape: 'provence',
    hdri: 'assets/hdri/meadow_2_1k.hdr',
    tier: 'continental',
    format: 'road',
    baseDistanceKm: 24.0,
    elevationGainM: 233,
    estMinutesStandard: '35–42 min',
    estMinutesExtended: '46–56 min',
    windSpeedMs: 1.9,
    windDirectionDeg: 115,
    waypoints: provenceLavenderWaypoints,
    profile: 'rolling',
    scenery: [
      { kind: 'hedges', fromKm: 2.4, toKm: 5.2 },
      { kind: 'village', fromKm: 7.0, toKm: 7.9 },
      { kind: 'viaduct', fromKm: 11.1 },
      { kind: 'hedges', fromKm: 13.0, toKm: 15.6 },
      { kind: 'chapel', fromKm: 20.6 },
      { kind: 'avenue', fromKm: 21.6, toKm: 24.0 },
    ],
    lines: [
      { id: 'sp-1', type: 'sprint', label: 'Viaduct Sprint', distKm: 11.4, points: [20, 15, 11, 8, 6, 4] },
      { id: 'kom-1', type: 'kom', label: 'Côte de Valensole', distKm: 17.0, points: [10, 7, 5, 3, 2, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 23.0, points: [] },
    ],
    description:
      'Sun-baked plateaus lined with rows of purple lavender and a towering Roman aqueduct. The roads roll constantly, rewarding riders who surf the draft and strike over the top of Côte de Valensole.',
    featuredRivals: ['tcq-1', 'gfc-1', 'vld-2', 'ldd-1', 'rnb-1', 'cop-2'],
    geo: { lat: 43.8400, lng: 6.1200, bearingDeg: 65 },
  },
  {
    id: 'ventoux-giant',
    name: 'Giant of Provence',
    subtitle: 'Forest, Chalet & Lunar Summit',
    region: 'Mont Ventoux, France',
    biome: 'alpine',
    landscape: 'provence',
    hdri: 'assets/hdri/alps_field_1k.hdr',
    tier: 'worldtour',
    format: 'road',
    baseDistanceKm: 21.5,
    elevationGainM: 1080,
    estMinutesStandard: '56–68 min',
    estMinutesExtended: '74–90 min',
    windSpeedMs: 2.2,
    windDirectionDeg: 105,
    waypoints: ventouxWaypoints,
    scenery: [
      { kind: 'village', fromKm: 0.0, toKm: 1.0 },
      { kind: 'wood', fromKm: 2.2, toKm: 12.8 },
      { kind: 'hut', fromKm: 14.3 },
      { kind: 'open', fromKm: 15.0, toKm: 21.5 },
      { kind: 'observatory', fromKm: 21.25 },
    ],
    lines: [
      { id: 'kom-1', type: 'kom', label: 'Chalet Reynard', distKm: 14.4, points: [15, 10, 7, 5, 3, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 20.5, points: [] },
    ],
    description:
      'Long shaded ramps through the pine forest rise to Chalet Reynard, where the trees vanish into blinding white limestone scree beneath the red-and-white summit tower.',
    featuredRivals: ['uae-1', 'vis-1', 'rbh-1', 'uae-2', 'rbh-3', 'igd-3'],
    geo: { lat: 44.1800, lng: 5.1800, bearingDeg: 40 },
  },
  {
    id: 'dolomites-pass',
    name: 'Dolomite Spires Pass',
    subtitle: 'Emerald Lakes, Galleries & Pale Towers',
    region: 'South Tyrol, Italy',
    biome: 'alpine',
    landscape: 'dolomites',
    hdri: 'assets/hdri/alps_field_1k.hdr',
    tier: 'worldtour',
    format: 'road',
    baseDistanceKm: 22.0,
    elevationGainM: 960,
    estMinutesStandard: '55–66 min',
    estMinutesExtended: '72–88 min',
    windSpeedMs: 1.4,
    windDirectionDeg: 95,
    waypoints: dolomitesWaypoints,
    scenery: [
      { kind: 'lake', fromKm: 0.4, toKm: 2.4 },
      { kind: 'village', fromKm: 4.2, toKm: 5.2 },
      { kind: 'wood', fromKm: 6.0, toKm: 9.2 },
      { kind: 'rockGallery', fromKm: 11.2 },
      { kind: 'cableCar', fromKm: 15.6 },
      { kind: 'open', fromKm: 16.5, toKm: 22.0 },
      { kind: 'hut', fromKm: 21.6 },
    ],
    lines: [
      { id: 'kom-1', type: 'kom', label: 'Gallery Ramp', distKm: 11.4, points: [15, 10, 7, 5, 3, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 21.0, points: [] },
    ],
    description:
      'From an emerald alpine lake through golden larches and an avalanche rock gallery beneath jagged rose-white Dolomite spires. The road climbs steadily above two thousand metres.',
    featuredRivals: ['uae-1', 'vis-1', 'rbh-1', 'uae-2', 'rbh-3', 'igd-3'],
    geo: { lat: 46.5000, lng: 12.0500, bearingDeg: 35 },
  },
  {
    id: 'highland-lochs',
    name: 'Highland Lochs Classic',
    subtitle: 'Heather Moors, Misty Glens & Stone',
    region: 'Scottish Highlands, UK',
    biome: 'hills',
    landscape: 'highlands',
    hdri: 'assets/hdri/meadow_2_1k.hdr',
    tier: 'proteam',
    format: 'road',
    baseDistanceKm: 24.5,
    elevationGainM: 288,
    estMinutesStandard: '36–44 min',
    estMinutesExtended: '48–58 min',
    windSpeedMs: 2.4,
    windDirectionDeg: 110,
    waypoints: highlandsWaypoints,
    profile: 'rolling',
    scenery: [
      { kind: 'lake', fromKm: 1.2, toKm: 4.2, side: 1 },
      { kind: 'castle', fromKm: 3.8, side: 1 },
      { kind: 'open', fromKm: 8.5, toKm: 11.2 },
      { kind: 'stones', fromKm: 10.2 },
      { kind: 'village', fromKm: 16.2, toKm: 17.2 },
      { kind: 'lake', fromKm: 20.8, toKm: 24.5, side: 1 },
    ],
    lines: [
      { id: 'kom-1', type: 'kom', label: 'Glen Etive Rise', distKm: 8.0, points: [10, 7, 5, 3, 2, 1] },
      { id: 'sp-1', type: 'sprint', label: 'Lochside Village Sprint', distKm: 16.2, points: [20, 15, 11, 8, 6, 4] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 23.5, points: [] },
    ],
    description:
      'Misty lochs, purple heather moors, and a weathered stone castle ruin along rolling Scottish glens. Wind shifts through the valley while Glen Etive Rise breaks up the peloton.',
    featuredRivals: ['tud-1', 'tud-2', 'q36-1', 'cof-1', 'ten-1', 'urr-2'],
    geo: { lat: 56.6800, lng: -4.9800, bearingDeg: 115 },
  },
  {
    id: 'flanders-bergs',
    name: 'Flanders Bergs Classic',
    subtitle: 'Cobbled Bergs & Kapelmuur Chapel',
    region: 'Flemish Ardennes, Belgium',
    biome: 'hills',
    landscape: 'flanders',
    hdri: 'assets/hdri/meadow_2_1k.hdr',
    tier: 'proteam',
    format: 'road',
    baseDistanceKm: 23.0,
    elevationGainM: 238,
    estMinutesStandard: '34–42 min',
    estMinutesExtended: '45–56 min',
    windSpeedMs: 2.2,
    windDirectionDeg: 85,
    waypoints: flandersWaypoints,
    profile: 'rolling',
    scenery: [
      { kind: 'village', fromKm: 0.4, toKm: 1.6 },
      { kind: 'wood', fromKm: 3.0, toKm: 4.5 },
      { kind: 'roadNames', fromKm: 5.2 },
      { kind: 'brewery', fromKm: 9.8, side: -1 },
      { kind: 'village', fromKm: 14.8, toKm: 15.8 },
      { kind: 'hedges', fromKm: 16.5, toKm: 18.8 },
      { kind: 'village', fromKm: 19.4, toKm: 20.4 },
      { kind: 'flandersChapel', fromKm: 22.4, side: 1 },
    ],
    lines: [
      { id: 'kom-1', type: 'kom', label: 'Oude Kwaremont', distKm: 7.4, points: [10, 7, 5, 3, 2, 1] },
      { id: 'kom-2', type: 'kom', label: 'Paterberg', distKm: 12.8, points: [15, 10, 7, 5, 3, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 22.0, points: [] },
    ],
    description:
      'Brutal Flemish Ardennes cobbles linking Oude Kwaremont, Paterberg, and the uphill stone finish beneath the red-brick pilgrimage chapel of the Kapelmuur.',
    featuredRivals: ['tud-1', 'tud-2', 'q36-1', 'cof-1', 'ten-1', 'urr-2'],
    geo: { lat: 50.7700, lng: 3.8800, bearingDeg: 75 },
  },
  {
    id: 'pyrenees-tourmalet',
    name: 'Col du Tourmalet',
    subtitle: 'High Pyrenees Hors-Catégorie Summit',
    region: 'Hautes-Pyrénées, France',
    biome: 'alpine',
    landscape: 'pyrenees',
    hdri: 'assets/hdri/alps_field_1k.hdr',
    tier: 'worldtour',
    format: 'road',
    baseDistanceKm: 21.5,
    elevationGainM: 1405,
    estMinutesStandard: '62–76 min',
    estMinutesExtended: '80–98 min',
    windSpeedMs: 1.5,
    windDirectionDeg: 240,
    waypoints: tourmaletWaypoints,
    scenery: [
      { kind: 'village', fromKm: 0.4, toKm: 1.6 },
      { kind: 'village', fromKm: 3.6, toKm: 4.8 },
      { kind: 'wood', fromKm: 5.5, toKm: 10.2 },
      { kind: 'waterfall', fromKm: 9.2, side: -1 },
      { kind: 'rockGallery', fromKm: 12.6 },
      { kind: 'open', fromKm: 14.0, toKm: 21.5 },
      { kind: 'passMonument', fromKm: 21.0, side: -1 },
      { kind: 'hut', fromKm: 21.1, side: 1 },
    ],
    lines: [
      { id: 'kom-1', type: 'kom', label: 'La Mongie Ramp', distKm: 14.8, points: [15, 10, 7, 5, 3, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 20.5, points: [] },
    ],
    description:
      'The mythic giant of the Pyrenees. Climb from Luz-Saint-Sauveur past Barèges and the slate rock gallery to the open sky above 2,100 metres beneath the granite pass monument.',
    featuredRivals: ['uae-1', 'vis-1', 'rbh-1', 'uae-2', 'rbh-3', 'igd-3'],
    geo: { lat: 42.9080, lng: 0.1450, bearingDeg: 95 },
  },
];

export const TDF_MINI_TOUR_STAGES = [
  'coastal-chrono-tt',
  'tdf-boulevard-sprint',
  'tdf-alpe-dhuez',
];

export function getStageById(id: string): StageDefinition {
  return STAGES.find((s) => s.id === id) ?? STAGES[0];
}

export const DISTANCE_SCALE_META: Record<DistanceScale, { label: string; rangeLabel: string; factor: number }> = {
  short: { label: 'Short', rangeLabel: 'about 8–15 min', factor: 0.28 },
  long: { label: 'Long', rangeLabel: 'about 17–30 min', factor: 0.56 },
};

export function normalizeDistanceScale(raw: unknown): DistanceScale {
  if (raw === 'short' || raw === 'quick') return 'short';
  return 'long';
}

export function getDistanceScaleFactor(scale: DistanceScale | 'standard' | 'extended' | 'quick'): number {
  if (scale === 'short' || scale === 'quick') return DISTANCE_SCALE_META.short.factor;
  if (scale === 'long') return DISTANCE_SCALE_META.long.factor;
  if (scale === 'extended') return 1.32;
  return 1.0;
}

/** What the rough road of this course is called, on screen and in the coach's words. */
export function roughRoadWord(stage: Pick<StageDefinition, 'roughWord'>): string {
  return stage.roughWord ?? 'cobbles';
}

/** Cobbled stretches, read from the course itself. */
export function getPaveSectors(stage: StageDefinition): RoadSector[] {
  const out: RoadSector[] = [];
  const wps = stage.waypoints;
  for (let i = 0; i < wps.length - 1; i++) {
    if (wps[i].surface !== 'cobbles') continue;
    const last = out[out.length - 1];
    if (last && last.toKm === wps[i].distKm) last.toKm = wps[i + 1].distKm;
    else out.push({ label: wps[i].landmark ?? 'Pavé', fromKm: wps[i].distKm, toKm: wps[i + 1].distKm });
  }
  return out;
}

export interface StageHazards {
  hasCrosswind: boolean;
  hasPave: boolean;
  crosswind: RoadSector[];
  pave: RoadSector[];
}

/** What makes this road special, for the calendar, the briefing and the race alike. */
export function getStageHazards(stage: StageDefinition): StageHazards {
  const crosswind = stage.format === 'tt' ? [] : stage.crosswindSectors ?? [];
  const pave = getPaveSectors(stage);
  return { hasCrosswind: crosswind.length > 0, hasPave: pave.length > 0, crosswind, pave };
}
