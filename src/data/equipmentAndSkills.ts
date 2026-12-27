import { AbilityKey, EquipmentItem, EquipmentSlot } from '../types/game';

export const EQUIPMENT_CATALOG: EquipmentItem[] = [
  // FRAMES
  {
    id: 'frame-alu-starter',
    slot: 'frame',
    name: 'Allez Sprint Alloy',
    brand: 'Team Issue',
    tier: 1,
    price: 0,
    weightKg: 8.4,
    cdaDelta: 0.0,
    crr: 0,
    colorHex: '#64748b',
    style: 'allround',
    description: 'Stiff neo-pro aluminum training frame. Reliable, slightly heavy on steep ramps.',
  },
  {
    id: 'frame-carbon-allround',
    slot: 'frame',
    name: 'Tarmac SL7 Comp',
    brand: 'Specialized',
    tier: 2,
    price: 1800,
    weightKg: 7.7,
    cdaDelta: -0.009,
    crr: 0,
    colorHex: '#1e293b',
    style: 'allround',
    description: 'Balanced pro carbon chassis cutting 700 g and smoothing crosswinds.',
  },
  {
    id: 'frame-aero-pro',
    slot: 'frame',
    name: 'Cervélo S5 Aero',
    brand: 'Cervélo',
    tier: 3,
    price: 5200,
    weightKg: 7.35,
    cdaDelta: -0.022,
    crr: 0,
    colorHex: '#facc15',
    style: 'aero',
    description: 'Bayonet fork aero weapon built for flat classics, TTs, and boulevard sprints.',
  },
  {
    id: 'frame-climb-wt',
    slot: 'frame',
    name: 'Colnago V4Rs WorldTour',
    brand: 'Colnago',
    tier: 4,
    price: 11500,
    weightKg: 6.8,
    cdaDelta: -0.017,
    crr: 0,
    colorHex: '#f8fafc',
    style: 'climbing',
    description: 'UCI minimum-weight climber frame raced on Alpe d’Huez. Razor acceleration.',
  },
  {
    id: 'frame-proto',
    slot: 'frame',
    name: 'Prototype Frame',
    brand: 'Team workshop',
    tier: 5,
    price: 24000,
    weightKg: 6.75,
    cdaDelta: -0.027,
    crr: 0,
    colorHex: '#22d3c5',
    style: 'allround',
    description: 'Built for one rider by the team’s own workshop. As light as the climbers’ frame and faster than the aero one.',
  },

  // WHEELS
  {
    id: 'wheels-alloy-25',
    slot: 'wheels',
    name: 'DT Swiss P1800 Alloy',
    brand: 'DT Swiss',
    tier: 1,
    price: 0,
    weightKg: 0.45,
    cdaDelta: 0.0,
    crr: 0.0038,
    rimDepthMm: 24,
    style: 'allround',
    description: 'Durable box-section training rims with solid 28mm road clinchers.',
  },
  {
    id: 'wheels-carbon-45',
    slot: 'wheels',
    name: 'Reserve 42/49 Carbon',
    brand: 'Reserve',
    tier: 2,
    price: 1500,
    weightKg: 0.12,
    cdaDelta: -0.008,
    crr: 0.0033,
    rimDepthMm: 45,
    style: 'allround',
    description: 'Responsive mid-depth carbon wheels for rolling hills and windy breakaways.',
  },
  {
    id: 'wheels-climb-32',
    slot: 'wheels',
    name: 'Lightweight Obermayer',
    brand: 'Lightweight',
    tier: 3,
    price: 4400,
    weightKg: -0.42,
    cdaDelta: -0.006,
    crr: 0.0027,
    rimDepthMm: 34,
    style: 'climbing',
    description: 'Featherweight full-carbon climbing wheelset built for high-mountain attacks.',
  },
  {
    id: 'wheels-aero-65',
    slot: 'wheels',
    name: 'ENVE SES 6.7 Aero',
    brand: 'ENVE',
    tier: 4,
    price: 9000,
    weightKg: 0.05,
    cdaDelta: -0.018,
    crr: 0.0027,
    rimDepthMm: 65,
    style: 'aero',
    description: 'Deep 65 mm WorldTour aero rims paired with cotton tubeless race tires.',
  },
  {
    id: 'wheels-proto',
    slot: 'wheels',
    name: 'Prototype Wheels',
    brand: 'Team workshop',
    tier: 5,
    price: 20000,
    weightKg: -0.4,
    cdaDelta: -0.022,
    crr: 0.0025,
    rimDepthMm: 60,
    style: 'allround',
    description: 'Deep rims at the weight of climbing wheels. There are only a few pairs.',
  },

  // HELMETS
  {
    id: 'helmet-standard',
    slot: 'helmet',
    name: 'Vent Classic Helmet',
    brand: 'Lazer',
    tier: 1,
    price: 0,
    weightKg: 0.08,
    cdaDelta: 0.0,
    crr: 0,
    colorHex: '#94a3b8',
    style: 'allround',
    description: 'Standard vented road lid with solid cooling.',
  },
  {
    id: 'helmet-race',
    slot: 'helmet',
    name: 'S-Works Prevail 3',
    brand: 'Specialized',
    tier: 2,
    price: 900,
    weightKg: -0.14,
    cdaDelta: -0.005,
    crr: 0,
    colorHex: '#e2e8f0',
    style: 'climbing',
    description: 'Ultra-light pro climbing helmet with crisp race profile.',
  },
  {
    id: 'helmet-aero',
    slot: 'helmet',
    name: 'Evade III Aero',
    brand: 'Specialized',
    tier: 3,
    price: 2600,
    weightKg: 0.02,
    cdaDelta: -0.012,
    crr: 0,
    colorHex: '#10b981',
    style: 'aero',
    description: 'Closed-shell aero road helmet saving ~8 W at peloton speed.',
  },
  {
    id: 'helmet-tt-pro',
    slot: 'helmet',
    name: 'MET Drone Wide Body TT',
    brand: 'MET',
    tier: 4,
    price: 6200,
    weightKg: 0.06,
    cdaDelta: -0.02,
    crr: 0,
    colorHex: '#facc15',
    style: 'tt',
    description: 'Wind-tunnel optimized aero helmet used in Tour de France finales.',
  },
  {
    id: 'helmet-proto',
    slot: 'helmet',
    name: 'Prototype Helmet',
    brand: 'Team workshop',
    tier: 5,
    price: 14000,
    weightKg: -0.1,
    cdaDelta: -0.024,
    crr: 0,
    colorHex: '#22d3c5',
    style: 'allround',
    description: 'Shaped around a scan of your head and your position on the bike.',
  },

  // DRIVETRAIN & TIRES
  {
    id: 'drive-mech',
    slot: 'drivetrain',
    name: '105 Mechanical 12s',
    brand: 'Shimano',
    tier: 1,
    price: 0,
    weightKg: 0.25,
    cdaDelta: 0.0,
    crr: 0.0002,
    style: 'allround',
    description: 'Stock lube and 12-speed mechanical shifting.',
  },
  {
    id: 'drive-ultegra',
    slot: 'drivetrain',
    name: 'Ultegra Di2 Waxed',
    brand: 'Shimano',
    tier: 2,
    price: 1200,
    weightKg: 0.08,
    cdaDelta: -0.002,
    crr: 0.0,
    style: 'allround',
    description: 'Crisp electronic shifting with hot-waxed chain treatment.',
  },
  {
    id: 'drive-dura-ace',
    slot: 'drivetrain',
    name: 'Dura-Ace Di2 Ceramic',
    brand: 'Shimano',
    tier: 3,
    price: 3600,
    weightKg: -0.08,
    cdaDelta: -0.004,
    crr: -0.0002,
    style: 'allround',
    description: 'Ceramic bottom bracket and oversized pulley cage reducing drivetrain loss.',
  },
  {
    id: 'drive-wt-ospx',
    slot: 'drivetrain',
    name: 'WorldTour Race Spec Di2',
    brand: 'Shimano / CeramicSpeed',
    tier: 4,
    price: 7800,
    weightKg: -0.18,
    cdaDelta: -0.006,
    crr: -0.0004,
    style: 'allround',
    description: 'Tour de France marginal-gains drivetrain paired with GP5000 TT TR tires.',
  },
  {
    id: 'drive-proto',
    slot: 'drivetrain',
    name: 'Prototype Drivetrain',
    brand: 'Team workshop',
    tier: 5,
    price: 18000,
    weightKg: -0.25,
    cdaDelta: -0.009,
    crr: -0.0006,
    style: 'allround',
    description: 'Hand-picked bearings, a polished chain and tyres made for race day only.',
  },
];

/** Levels past this one add half as much each. */
export const FULL_STEP_ABILITY = 5;
export const MAX_ABILITY = 8;

export interface FramePaint {
  id: string;
  name: string;
  hex: string;
  price: number;
}

/** Looks only: a paint job makes nobody faster. */
export const FRAME_PAINTS: FramePaint[] = [
  { id: 'signal-red', name: 'Signal red', hex: '#d62828', price: 400 },
  { id: 'fjord-blue', name: 'Fjord blue', hex: '#1d6fd1', price: 400 },
  { id: 'moss', name: 'Moss green', hex: '#2f7d4f', price: 600 },
  { id: 'violet', name: 'Violet', hex: '#7a3fd0', price: 900 },
  { id: 'tangerine', name: 'Tangerine', hex: '#ff7a1a', price: 900 },
  { id: 'pearl', name: 'Pearl white', hex: '#fbf7ee', price: 1800 },
  { id: 'midnight', name: 'Midnight black', hex: '#0b0d12', price: 2500 },
  { id: 'rose', name: 'Rose', hex: '#ff6fa8', price: 4000 },
  { id: 'copper', name: 'Copper', hex: '#b8642e', price: 8000 },
  { id: 'gold', name: 'Champion’s gold', hex: '#e2ad2b', price: 20000 },
];

/** Never for sale: the first comes with a trophy from each of the Big Five, the second when all five are gold. */
export const BIG_FIVE_PAINT: FramePaint = { id: 'big-five', name: 'Big Five', hex: '#0e8f8a', price: 0 };
export const LEGEND_PAINT: FramePaint = { id: 'legend', name: 'Legend', hex: '#f6df9c', price: 0 };
/** These come with long goals on the Legacy page. */
export const LEGACY_PAINTS: FramePaint[] = [
  { id: 'three-ways', name: 'Sunset', hex: '#e4572e', price: 0 },
  { id: 'leader-violet', name: 'Leader’s violet', hex: '#5b21b6', price: 0 },
  { id: 'champion-ice', name: 'Champion’s ice', hex: '#a9d6e5', price: 0 },
];
/** Finishes that can only be won. */
export const PRIZE_PAINTS: FramePaint[] = [BIG_FIVE_PAINT, LEGEND_PAINT, ...LEGACY_PAINTS];
export const ALL_PAINTS: FramePaint[] = [...FRAME_PAINTS, ...PRIZE_PAINTS];

export const EQUIPMENT_SLOTS: { slot: EquipmentSlot; label: string }[] = [
  { slot: 'frame', label: 'Frameset' },
  { slot: 'wheels', label: 'Wheelset' },
  { slot: 'helmet', label: 'Helmet' },
  { slot: 'drivetrain', label: 'Drivetrain & Tires' },
];

export interface AbilityMeta {
  key: AbilityKey;
  name: string;
  shortName: string;
  description: string;
  perLevelBonus: string;
  accentColor: string;
  costs: [number, number, number, number, number, number, number]; // SP for each level from 1->2 to 7->8
}

export const ABILITY_META: AbilityMeta[] = [
  {
    key: 'sprintExplosiveness',
    name: 'Sprint Explosiveness',
    shortName: 'Sprint',
    description: 'Boosts peak power transfer when riding above 135% FTP in launches and final sprints.',
    perLevelBonus: '+3.5% Sprint Power per lvl',
    accentColor: '#10b981',
    costs: [10, 20, 40, 70, 90, 120, 160],
  },
  {
    key: 'enduranceTank',
    name: 'Threshold & Tempo Efficiency',
    shortName: 'Threshold',
    description: 'Improves sustained pedaling efficiency during tempo, threshold pulls, breakaways, and time trials (85–118% FTP).',
    perLevelBonus: '+1.8% Threshold Power per lvl',
    accentColor: '#3b82f6',
    costs: [10, 20, 40, 70, 90, 120, 160],
  },
  {
    key: 'climbingEfficiency',
    name: 'Climbing Efficiency',
    shortName: 'Climbing',
    description: 'Improves mechanical climbing efficiency on sustained gradients of 4% or steeper.',
    perLevelBonus: '+2.5% Climb Power per lvl',
    accentColor: '#ef4444',
    costs: [12, 24, 46, 78, 100, 130, 170],
  },
  {
    key: 'pelotonDrafting',
    name: 'Peloton Positioning',
    shortName: 'Drafting',
    description: 'Reads wheels and crosswind echelons better for stronger slipstream protection.',
    perLevelBonus: '+3.5% Draft Savings per lvl',
    accentColor: '#facc15',
    costs: [8, 18, 36, 60, 80, 110, 150],
  },
  {
    key: 'aeroDescending',
    name: 'Aero & Descending',
    shortName: 'Aero',
    description: 'Tighter riding posture and faster corner lines reducing CdA on flats and descents.',
    perLevelBonus: '-2.2% Rider CdA per lvl',
    accentColor: '#a855f7',
    costs: [8, 18, 36, 60, 80, 110, 150],
  },
];

export function getEquipmentById(id: string): EquipmentItem {
  return EQUIPMENT_CATALOG.find((e) => e.id === id) ?? EQUIPMENT_CATALOG[0];
}
