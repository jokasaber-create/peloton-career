import { CourseWaypoint, StageDefinition, SurfaceType } from '../types/game';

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

export const STAGES: StageDefinition[] = [
  {
    id: 'nordic-coastal-classic',
    name: 'Nordic Coastal Classic',
    subtitle: 'Crosswinds, Dunes & Two Cobble Sectors',
    region: 'North Jutland, Denmark',
    biome: 'coastal',
    hdri: 'assets/hdri/coastal_sky_1k.hdr',
    tier: 'continental',
    format: 'road',
    preBreakaway: true,
    baseDistanceKm: 21.0,
    elevationGainM: 94,
    estMinutesStandard: '27–33 min',
    estMinutesExtended: '38–46 min',
    windSpeedMs: 2.2,
    windDirectionDeg: 78,
    waypoints: nordicWaypoints,
    lines: [
      { id: 'sp-1', type: 'sprint', label: 'Harbor Sprint', distKm: 12.2, points: [20, 15, 11, 8, 6, 4] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 20.0, points: [] },
    ],
    description:
      'Open coastal tarmac exposed to brisk North Sea crosswinds. Survive the two cobbled sectors, protect your wheels in the echelons, and launch on the flat promenade finish.',
    featuredRivals: ['tcq-1', 'bpc-1', 'acr-1', 'vld-1', 'cop-1', 'rnb-1'],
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
    preBreakaway: false,
    baseDistanceKm: 19.0,
    elevationGainM: 528,
    estMinutesStandard: '29–37 min',
    estMinutesExtended: '40–52 min',
    windSpeedMs: 1.8,
    windDirectionDeg: 95,
    waypoints: hillsWaypoints,
    lines: [
      { id: 'kom-1', type: 'kom', label: 'Côte de Kiddesvej', distKm: 4.1, points: [10, 7, 5, 3, 2, 1] },
      { id: 'kom-2', type: 'kom', label: 'Mur des Ardennes', distKm: 11.2, points: [15, 10, 7, 5, 3, 1] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 18.2, points: [] },
    ],
    description:
      'Classic puncher terrain weaving through timbered valleys and half-timbered European villages. Three double-digit climbs shatter the peloton before a brutal uphill finish.',
    featuredRivals: ['tud-1', 'tud-2', 'q36-1', 'cof-1', 'ten-1', 'urr-2'],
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
    preBreakaway: false,
    baseDistanceKm: 14.0,
    elevationGainM: 68,
    estMinutesStandard: '20–24 min',
    estMinutesExtended: '28–34 min',
    windSpeedMs: 2.0,
    windDirectionDeg: 85,
    waypoints: chronoWaypoints,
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
    preBreakaway: true,
    baseDistanceKm: 26.0,
    elevationGainM: 145,
    estMinutesStandard: '34–42 min',
    estMinutesExtended: '45–56 min',
    windSpeedMs: 1.6,
    windDirectionDeg: 105,
    waypoints: boulevardWaypoints,
    lines: [
      { id: 'sp-1', type: 'sprint', label: 'Versailles Sprint', distKm: 14.2, points: [25, 20, 16, 13, 10, 8] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 25.0, points: [] },
    ],
    description:
      'Blistering WorldTour pace surging from golden farmland onto a wide, cobbled sunset boulevard. Fight Alpecin, Lidl-Trek, and Soudal leadout trains in the final 3 km.',
    isTourStage: true,
    tourStageNumber: 2,
    featuredRivals: ['ltk-2', 'apt-2', 'soq-1', 'ltk-1', 'apt-1', 'vis-2'],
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
    preBreakaway: false,
    baseDistanceKm: 19.5,
    elevationGainM: 1190,
    estMinutesStandard: '42–55 min',
    estMinutesExtended: '52–62 min',
    windSpeedMs: 1.2,
    windDirectionDeg: 95,
    waypoints: alpeWaypoints,
    lines: [
      { id: 'kom-1', type: 'kom', label: 'Turn 7 — Dutch Corner', distKm: 10.3, points: [15, 12, 9, 7, 5, 3] },
      { id: 'flamme', type: 'flamme', label: 'Flamme Rouge', distKm: 18.5, points: [] },
    ],
    description:
      'The myth of cycling. Twelve numbered alpine switchbacks rising past pine forests, chalk-painted hairpins, roaring crowds, and jagged snow-dusted peaks against Pogačar, Vingegaard, and Evenepoel.',
    isTourStage: true,
    tourStageNumber: 3,
    featuredRivals: ['uae-1', 'vis-1', 'rbh-1', 'uae-2', 'rbh-3', 'igd-3'],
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

export function getDistanceScaleFactor(scale: 'standard' | 'extended' | 'quick'): number {
  if (scale === 'extended') return 1.32;
  if (scale === 'quick') return 0.25;
  return 1.0;
}
