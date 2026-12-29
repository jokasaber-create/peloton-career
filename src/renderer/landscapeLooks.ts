import type { Massif } from './horizonShapes';
import { cropOf, StageCrop } from '../engine/landscape';
import type { StageDefinition, StageLandscape } from '../types/game';
import type { HouseLook } from './houses';
import type { Planting } from './landscapePlanting';

type Rgb = [number, number, number];

export interface ReliefLayer {
  r: number;
  base: number;
  amp: number;
  min: number;
  rough: number;
  low: string;
  high: string;
  rock?: string;
  /** Share of the height from which the top colour lies in patches; above 1 the colours blend instead. */
  snow: number;
  /** Upright towers of this height on top of the ridge. */
  spiresM?: number;
  massif?: Massif;
}

/** The ring of distant country round the rider. */
export interface Relief {
  isCraggy: boolean;
  segments: number;
  rows: number;
  layers: ReliefLayer[];
  /** On a coast the land sinks away on the sea side, unless there is a far shore. */
  hasFarShore?: boolean;
  /** Bare cliffs up to this height above the sea, and a headland running out into it. */
  cliffsM?: number;
  /** Share of the rider's own climbing that the ring follows; below 1 the far country sinks as the road goes up. */
  climbShare?: number;
}

/** How the ground is coloured, in linear light where it goes straight into the shader. */
export interface GroundLook {
  grass: string;
  shore: string;
  /** Five kinds of field; without them the slopes are left wild. */
  crops?: [Rgb, Rgb, Rgb, Rgb, Rgb];
  /** Bare earth or fallen leaves showing through in patches. */
  soil: Rgb;
  soilShare: number;
  /** Gravel at the edge of the asphalt. */
  shoulder: Rgb;
  /** Steepness where rock begins and where it is all rock, and the colour of the stone. */
  rock?: { from: number; to: number; tint: Rgb };
  /** Bare tops above this share of the climb. */
  top?: { fromShare: number; color: Rgb };
}

export interface LandLook {
  key: StageLandscape;
  /** Grown over whole fields along this course. */
  crop?: StageCrop;
  fog: { color: string; density: number };
  /** Sun and sky on a fair day; other weather keeps its own. */
  sun: { color: string; strength: number };
  sky: { zenith: Rgb; mid: Rgb; horizon: Rgb; cloudFrom: number };
  ground: GroundLook;
  relief: Relief;
  planting: Planting;
  houses: HouseLook;
  verge: { grass: string[]; flowers: string[]; hasLeaves?: boolean };
  /** Tint of the boulders */
  boulder?: Rgb;
  livestock: 'cow' | 'sheep';
  water?: { sea: string; ripple: string; shallows: string; shallowsToM: number };
  /** A few still lakes beside the road, where it runs level. */
  hasLakes?: boolean;
  /** Sectors of rough road are white gravel, not stones. */
  hasGravel?: boolean;
  /** A wall towards the sea takes the place of the wooden fences there. */
  hasSeaWall?: boolean;
  roadCalls?: string[];
}

export const LAND_LOOKS: Record<StageLandscape, LandLook> = {
  tuscany: {
    key: 'tuscany',
    fog: { color: '#ecdcc0', density: 0.00118 },
    sun: { color: '#ffe9c2', strength: 1.12 },
    sky: { zenith: [44, 100, 176], mid: [112, 164, 214], horizon: [226, 224, 210], cloudFrom: 0.55 },
    ground: {
      grass: '#cbb267',
      shore: '#d8c698',
      crops: [[0.6, 0.45, 0.17], [0.64, 0.53, 0.28], [0.31, 0.34, 0.12], [0.36, 0.25, 0.16], [0.56, 0.42, 0.14]],
      soil: [0.52, 0.38, 0.17],
      soilShare: 0.5,
      shoulder: [0.36, 0.29, 0.18],
    },
    relief: {
      isCraggy: false,
      segments: 260,
      rows: 9,
      layers: [
        { r: 880, base: -60, amp: 130, min: 92, rough: 0.35, low: '#8b9a86', high: '#a3a894', snow: 2 },
        { r: 690, base: -60, amp: 70, min: 62, rough: 0.25, low: '#a8955a', high: '#c9b06c', snow: 2 },
      ],
    },
    planting: {
      wood: { mix: [['olive', 1]], stepM: 7.5, rows: 6, rowGapM: 7, edgeM: 10.5, size: 1.05, fill: 0.88, isGrove: true },
      avenue: { species: ['cypress'], stepM: 8, latM: 8.2 },
      rows: { species: 'vine', stepM: 2.9, latM: 10, rows: 7, rowGapM: 2.9, size: 1, lone: [['cypress', 2], ['olive', 1]], loneEveryM: 40 },
      village: [['cypress', 3], ['umbrella', 2], ['olive', 1]],
      open: { clump: [['cypress', 5], ['umbrella', 1], ['olive', 2]], everyM: 80, size: 0.95, shrubs: [['scrub', 3], ['bush', 1]], shrubEveryM: 13, shrubChance: 0.3 },
      far: { row: [['cypress', 3], ['olive', 1]], copse: [['cypress', 1], ['olive', 2], ['umbrella', 1]], copseSize: 1.05 },
      seaside: [],
      tints: { vine: ['#ffffff', '#f3f0c8', '#dbe8c0'] },
    },
    houses: { walls: ['#d3ac76', '#c4986a', '#b89272', '#dcbd8c'], roofs: ['#b4633f', '#a8583b', '#bd7450'], trim: '#e3d3b4', shutters: ['#5d6d48', '#6e4b36', '#7c8968'], pitch: 0.34, eaves: 0.45, storeys: [1, 2], isPlain: true },
    verge: { grass: ['#d9c47c', '#c8b666', '#e2d194'], flowers: ['#dc2626', '#dc2626', '#facc15'] },
    livestock: 'sheep',
    hasGravel: true,
  },
  riviera: {
    key: 'riviera',
    fog: { color: '#d8e8f0', density: 0.00092 },
    sun: { color: '#fff4d8', strength: 1.16 },
    sky: { zenith: [28, 92, 184], mid: [92, 160, 224], horizon: [206, 230, 242], cloudFrom: 0.6 },
    ground: {
      grass: '#a2a75e',
      shore: '#e4d9bf',
      crops: [[0.3, 0.33, 0.12], [0.4, 0.36, 0.17], [0.2, 0.28, 0.1], [0.42, 0.33, 0.2], [0.27, 0.31, 0.12]],
      soil: [0.44, 0.36, 0.23],
      soilShare: 0.5,
      shoulder: [0.36, 0.32, 0.24],
      rock: { from: 0.05, to: 0.17, tint: [1.42, 1.32, 1.12] },
    },
    relief: {
      isCraggy: true,
      segments: 300,
      rows: 14,
      cliffsM: 34,
      layers: [
        { r: 880, base: -20, amp: 260, min: 95, rough: 0.6, low: '#6f8456', high: '#ddd4c0', rock: '#a9aa8c', snow: 0.56 },
        { r: 690, base: -14, amp: 105, min: 40, rough: 0.5, low: '#7d8c54', high: '#d8cfb6', rock: '#94a066', snow: 0.62 },
      ],
    },
    planting: {
      wood: { mix: [['umbrella', 5], ['olive', 2]], stepM: 9, rows: 6, rowGapM: 7, edgeM: 11, size: 0.95, fill: 0.72, under: [['oleander', 1]] },
      avenue: { species: ['palm'], stepM: 12, latM: 8.4 },
      rows: { species: 'oleander', stepM: 2.6, latM: 8.9, rows: 1, rowGapM: 0, size: 1, lone: [['palm', 2], ['umbrella', 1]], loneEveryM: 26 },
      village: [['palm', 3], ['umbrella', 2]],
      open: { clump: [['umbrella', 3], ['olive', 3], ['palm', 1]], everyM: 62, size: 0.95, shrubs: [['oleander', 3], ['agave', 2]], shrubEveryM: 11, shrubChance: 0.42 },
      far: { row: [['cypress', 1], ['umbrella', 2], ['olive', 2]], copse: [['umbrella', 2], ['olive', 2]], copseSize: 1 },
      seaside: ['oleander', 'palm', 'agave'],
      tints: { oleander: ['#ffffff', '#ffe3ea', '#f0ffe4'] },
    },
    houses: { walls: ['#d97f64', '#e6b052', '#e0a08a', '#c96a54', '#ecd6b4', '#de8f78'], roofs: ['#bb6a49', '#b0603f', '#c67b57'], trim: '#fbf6ea', shutters: ['#4f8a83', '#5f8fb0', '#6b8f5a'], pitch: 0.28, eaves: 0.4, storeys: [2, 3], isPlain: true },
    verge: { grass: ['#c9c784', '#b3b86f', '#ddd29a'], flowers: ['#e0559a', '#f8fafc', '#a855c7'] },
    boulder: [1.75, 1.8, 1.8],
    hasSeaWall: true,
    livestock: 'sheep',
    water: { sea: '#ffffff', ripple: '#0b5f9e', shallows: '45, 205, 200', shallowsToM: 120 },
  },
  fjord: {
    key: 'fjord',
    fog: { color: '#c4d6e2', density: 0.00068 },
    sun: { color: '#f4f6ff', strength: 1.0 },
    sky: { zenith: [48, 98, 158], mid: [128, 170, 206], horizon: [214, 228, 236], cloudFrom: 0.52 },
    ground: {
      grass: '#8fae66',
      shore: '#8a8c84',
      crops: [[0.27, 0.38, 0.12], [0.33, 0.43, 0.15], [0.21, 0.33, 0.1], [0.24, 0.35, 0.13], [0.38, 0.41, 0.17]],
      soil: [0.25, 0.27, 0.17],
      soilShare: 0.35,
      shoulder: [0.2, 0.205, 0.2],
      rock: { from: 0.09, to: 0.22, tint: [0.78, 0.82, 0.88] },
    },
    relief: {
      isCraggy: true,
      segments: 300,
      rows: 18,
      hasFarShore: true,
      layers: [
        { r: 890, base: -8, amp: 370, min: 165, rough: 0.8, low: '#31493f', high: '#e9f0f6', rock: '#56636f', snow: 0.5 },
        { r: 720, base: -8, amp: 120, min: -30, rough: 0.55, low: '#2f4a35', high: '#5d6d62', rock: '#3f5a42', snow: 0.8 },
      ],
    },
    planting: {
      wood: { mix: [['birch', 5], ['spruce', 4]], stepM: 7.5, rows: 6, rowGapM: 6.4, edgeM: 12, size: 0.92, fill: 0.8, under: [['bush', 1]] },
      avenue: { species: ['birch'], stepM: 10, latM: 9 },
      rows: { species: 'bush', stepM: 1.9, latM: 8.9, rows: 1, rowGapM: 0, size: 0.8, lone: [['birch', 2], ['spruce', 1]], loneEveryM: 28 },
      village: [['birch', 3], ['spruce', 1]],
      open: { clump: [['birch', 3], ['spruce', 2]], everyM: 70, size: 0.9, shrubs: [['bush', 1]], shrubEveryM: 14, shrubChance: 0.24 },
      far: { row: [['spruce', 3], ['birch', 1]], copse: [['spruce', 4], ['birch', 1]], copseSize: 1.05 },
      seaside: ['bush'],
      tints: { spruce: ['#ffffff', '#dbe8ea', '#cfe0d4'], birch: ['#a3bd96', '#b8c99c', '#94b28c'] },
    },
    houses: { walls: ['#97352a', '#f1eee6', '#f4f1ea', '#97352a', '#8e3026', '#d3a04a'], roofs: ['#3d4147', '#4a4d52', '#5a463c'], trim: '#f8f6f0', shutters: ['#f8f6f0', '#2f4a45', '#8e3026'], pitch: 0.72, eaves: 0.35, storeys: [1, 2], hasBoards: true, isPlain: true },
    verge: { grass: ['#93b76a', '#a9c47a', '#7fa659'], flowers: ['#c084fc', '#f8fafc', '#e879c8'] },
    boulder: [0.75, 0.9, 1.1],
    livestock: 'sheep',
    water: { sea: '#7fb0bc', ripple: '#0d4460', shallows: '40, 98, 108', shallowsToM: 60 },
  },
  sierra: {
    key: 'sierra',
    fog: { color: '#e6dccb', density: 0.00086 },
    sun: { color: '#fff3d6', strength: 1.24 },
    sky: { zenith: [30, 86, 172], mid: [104, 158, 210], horizon: [232, 224, 206], cloudFrom: 0.68 },
    ground: {
      grass: '#c4a266',
      shore: '#d8c698',
      soil: [0.45, 0.22, 0.11],
      soilShare: 0.75,
      shoulder: [0.36, 0.26, 0.17],
      rock: { from: 0.16, to: 0.34, tint: [1.2, 0.93, 0.7] },
      top: { fromShare: 0.72, color: [1.05, 0.86, 0.68] },
    },
    relief: {
      isCraggy: true,
      segments: 420,
      rows: 24,
      layers: [
        { r: 880, base: -190, amp: 400, min: 280, rough: 0.9, low: '#a88a68', high: '#d9c8ae', rock: '#b99a7c', snow: 0.72 },
        { r: 660, base: -190, amp: 190, min: 180, rough: 0.6, low: '#9a7a4c', high: '#b8794f', rock: '#a87f52', snow: 0.7 },
      ],
    },
    planting: {
      wood: { mix: [['olive', 1]], stepM: 8.5, rows: 6, rowGapM: 7.6, edgeM: 11, size: 1, fill: 0.8, isGrove: true, under: [['scrub', 1]] },
      avenue: { species: ['cypress'], stepM: 9, latM: 8.4 },
      rows: { species: 'agave', stepM: 2.2, latM: 8.2, rows: 1, rowGapM: 0, size: 1, lone: [['olive', 1]], loneEveryM: 30 },
      village: [['olive', 2], ['palm', 1], ['cypress', 1]],
      open: { clump: [['olive', 3], ['umbrella', 1]], everyM: 70, size: 0.95, shrubs: [['scrub', 4], ['agave', 1]], shrubEveryM: 5, shrubChance: 0.5 },
      far: { row: [], copse: [], copseSize: 1, scatter: { mix: [['scrub', 6], ['olive', 2]], everyM: 6, perStep: 5, chance: 0.62 } },
      seaside: [],
      treelineShare: 0.68,
      tints: { scrub: ['#ffffff', '#e8cfa0', '#d6d9a8', '#f0b98a'] },
    },
    houses: { walls: ['#f8f5ee', '#f3efe5', '#fbf9f4'], roofs: ['#b86e4b', '#aa6244', '#c27d58'], trim: '#e6dfcf', shutters: ['#3f6390', '#5f4838', '#4c6e52'], pitch: 0.26, eaves: 0.28, storeys: [1, 2], isPlain: true },
    verge: { grass: ['#d6bd7c', '#c4a765', '#e0cc94'], flowers: ['#facc15', '#f8fafc', '#facc15'] },
    livestock: 'sheep',
    roadCalls: ['¡VAMOS!', '¡VENGA!', '¡ÁNIMO!', '¡ARRIBA!', '¡DALE!'],
  },
  basque: {
    key: 'basque',
    fog: { color: '#cfdfe0', density: 0.0012 },
    sun: { color: '#fff6e0', strength: 1.04 },
    sky: { zenith: [62, 116, 176], mid: [138, 178, 208], horizon: [218, 230, 230], cloudFrom: 0.46 },
    ground: {
      grass: '#74b546',
      shore: '#d8c698',
      crops: [[0.2, 0.4, 0.08], [0.25, 0.46, 0.1], [0.16, 0.34, 0.07], [0.3, 0.46, 0.13], [0.19, 0.38, 0.09]],
      soil: [0.21, 0.33, 0.09],
      soilShare: 0.4,
      shoulder: [0.24, 0.24, 0.21],
    },
    relief: {
      isCraggy: false,
      segments: 260,
      rows: 9,
      layers: [
        { r: 880, base: -60, amp: 210, min: 96, rough: 0.45, low: '#5d8268', high: '#8ba89a', snow: 2 },
        { r: 690, base: -60, amp: 96, min: 62, rough: 0.35, low: '#3f7236', high: '#6ea04c', snow: 2 },
      ],
    },
    planting: {
      wood: { mix: [['beech', 6], ['pine', 2], ['birch', 1]], stepM: 7.5, rows: 7, rowGapM: 6.4, edgeM: 10.5, size: 1.02, fill: 0.82, under: [['bush', 1]] },
      avenue: { species: ['plane'], stepM: 13, latM: 8.8 },
      rows: { species: 'bush', stepM: 1.7, latM: 8.9, rows: 1, rowGapM: 0, size: 1, lone: [['beech', 1]], loneEveryM: 34 },
      village: [['plane', 2], ['beech', 1]],
      open: { clump: [['beech', 4], ['birch', 1]], everyM: 85, size: 0.92, shrubs: [['bush', 1]], shrubEveryM: 13, shrubChance: 0.22 },
      far: { row: [['beech', 1]], copse: [['pine', 4], ['beech', 2]], copseSize: 1.05 },
      seaside: [],
      tints: { beech: ['#dcebc6', '#c6e0ae', '#aecd98'], bush: ['#d8ecc0', '#bcdca4'], plane: ['#cfe4b6'] },
    },
    houses: { walls: ['#f6f3ea', '#f1ede2', '#faf7f0'], roofs: ['#a9563a', '#b36142', '#9c4d35'], trim: '#a99c86', shutters: ['#8f2a24', '#2c5b40', '#8f2a24'], pitch: 0.42, eaves: 0.75, storeys: [2, 2], isPlain: true, hasTimber: true },
    verge: { grass: ['#86c050', '#9ccd62', '#6fae44'], flowers: ['#f8fafc', '#facc15', '#f8fafc'] },
    livestock: 'sheep',
  },
  autumn: {
    key: 'autumn',
    fog: { color: '#e3d9c8', density: 0.00165 },
    sun: { color: '#ffe2b4', strength: 0.98 },
    sky: { zenith: [92, 126, 164], mid: [160, 182, 200], horizon: [234, 226, 212], cloudFrom: 0.5 },
    ground: {
      grass: '#a3a65c',
      shore: '#d8c698',
      crops: [[0.36, 0.34, 0.14], [0.45, 0.36, 0.17], [0.26, 0.32, 0.11], [0.27, 0.18, 0.12], [0.3, 0.32, 0.13]],
      soil: [0.44, 0.23, 0.08],
      soilShare: 0.8,
      shoulder: [0.25, 0.21, 0.15],
    },
    relief: {
      isCraggy: false,
      segments: 260,
      rows: 9,
      layers: [
        { r: 880, base: -60, amp: 120, min: 84, rough: 0.35, low: '#8c8c86', high: '#a5988a', snow: 2 },
        { r: 690, base: -60, amp: 66, min: 60, rough: 0.25, low: '#8d6c40', high: '#b07f46', snow: 2 },
      ],
    },
    planting: {
      wood: { mix: [['goldBeech', 7], ['goldBirch', 2], ['spruce', 1]], stepM: 7.5, rows: 7, rowGapM: 6.4, edgeM: 10.5, size: 1.02, fill: 0.78, under: [['bush', 1]] },
      avenue: { species: ['goldBeech'], stepM: 13, latM: 8.8 },
      rows: { species: 'bush', stepM: 1.7, latM: 8.9, rows: 1, rowGapM: 0, size: 1, lone: [['goldBeech', 3], ['goldBirch', 1]], loneEveryM: 34 },
      village: [['goldBeech', 1], ['goldBirch', 1]],
      open: { clump: [['goldBeech', 4], ['goldBirch', 2]], everyM: 80, size: 0.92, shrubs: [['bush', 1]], shrubEveryM: 13, shrubChance: 0.26 },
      far: { row: [['goldBeech', 1]], copse: [['goldBeech', 5], ['spruce', 2], ['goldBirch', 1]], copseSize: 1.08 },
      seaside: [],
      tints: { goldBeech: ['#ecdcc8', '#dd9a72', '#dccb8c', '#c47a56', '#bcbc7e'], goldBirch: ['#efe6d0', '#e2d294'], bush: ['#dcc78c', '#f0b47c', '#d4966a'] },
    },
    houses: { walls: ['#9d9486', '#cbbfa8', '#dcd1bb', '#8c8478'], roofs: ['#363c46', '#404650', '#30363f'], trim: '#e6dfd0', shutters: ['#6e2f28', '#3f4f42', '#4b5a68'], pitch: 0.58, eaves: 0.28, storeys: [1, 2] },
    verge: { grass: ['#a7a95c', '#bcae62', '#8f9a52'], flowers: ['#c8702a', '#dc9a34', '#a84e22', '#e0b448'], hasLeaves: true },
    livestock: 'cow',
    hasLakes: true,
  },
  provence: {
    key: 'provence',
    fog: { color: '#eae2d3', density: 0.00095 },
    sun: { color: '#fff1cc', strength: 1.18 },
    sky: { zenith: [26, 84, 178], mid: [92, 154, 218], horizon: [228, 224, 212], cloudFrom: 0.62 },
    ground: {
      grass: '#b9aa68',
      shore: '#dfd3b5',
      crops: [[0.5, 0.45, 0.24], [0.58, 0.47, 0.24], [0.32, 0.36, 0.17], [0.52, 0.44, 0.3], [0.36, 0.35, 0.2]],
      soil: [0.64, 0.58, 0.46],
      soilShare: 0.58,
      shoulder: [0.56, 0.52, 0.44],
      rock: { from: 0.13, to: 0.28, tint: [1.38, 1.35, 1.28] },
      top: { fromShare: 0.66, color: [1.28, 1.26, 1.22] },
    },
    relief: {
      // Low limestone hills, and Mont Ventoux alone above them
      isCraggy: false,
      segments: 420,
      rows: 18,
      climbShare: 0.45,
      layers: [
        { r: 880, base: -80, amp: 70, min: 84, rough: 0.42, low: '#7d8c62', high: '#fffdf6', rock: '#b0aa90', snow: 0.5, massif: { offRad: 0.24, heightM: 190, widthRad: 0.42 } },
        { r: 690, base: -80, amp: 56, min: 78, rough: 0.35, low: '#74854f', high: '#d9d2bc', rock: '#a9a680', snow: 0.9 },
      ],
    },
    planting: {
      wood: { mix: [['pine', 4], ['olive', 3], ['umbrella', 2]], stepM: 8.5, rows: 6, rowGapM: 7, edgeM: 11, size: 1, fill: 0.78, under: [['scrub', 1]] },
      avenue: { species: ['cypress'], stepM: 9, latM: 8.4 },
      rows: { species: 'bush', stepM: 2.2, latM: 8.8, rows: 1, rowGapM: 0, size: 0.9, lone: [['cypress', 2], ['olive', 1]], loneEveryM: 32 },
      village: [['plane', 2], ['cypress', 2], ['olive', 1]],
      open: { clump: [['cypress', 3], ['olive', 3], ['umbrella', 1]], everyM: 72, size: 0.95, shrubs: [['scrub', 4], ['bush', 1]], shrubEveryM: 9, shrubChance: 0.44 },
      far: { row: [['cypress', 2], ['olive', 1]], copse: [['olive', 2], ['pine', 2], ['cypress', 1]], copseSize: 1.02 },
      seaside: [],
      treelineShare: 0.64,
      tints: { scrub: ['#b8ba92', '#cfc6a8', '#9fa67e'], pine: ['#cce0c4', '#b8cfb2'] },
    },
    houses: { walls: ['#dfd1b4', '#d4c19c', '#e6dac2', '#ccb48c'], roofs: ['#b86846', '#c57754', '#a85d3f'], trim: '#eee6d6', shutters: ['#6d82a8', '#687d63', '#8474a1'], pitch: 0.3, eaves: 0.42, storeys: [2, 2], isPlain: true },
    verge: { grass: ['#cbb978', '#b8a866', '#dcd098'], flowers: ['#8b5cf6', '#a855f7', '#facc15', '#dc2626'] },
    livestock: 'sheep',
    roadCalls: ['ALLEZ!', 'VENTOUX!', 'COURAGE!', 'BRAVO!', 'FORZA!'],
  },
  dolomites: {
    key: 'dolomites',
    fog: { color: '#d4e2f0', density: 0.00084 },
    sun: { color: '#fff8ea', strength: 1.15 },
    sky: { zenith: [28, 86, 174], mid: [96, 158, 218], horizon: [216, 232, 244], cloudFrom: 0.56 },
    ground: {
      grass: '#7ba652',
      shore: '#b9b4a8',
      soil: [0.36, 0.34, 0.29],
      soilShare: 0.32,
      shoulder: [0.38, 0.37, 0.35],
      rock: { from: 0.1, to: 0.23, tint: [1.34, 1.24, 1.18] },
      top: { fromShare: 0.78, color: [1.14, 1.12, 1.14] },
    },
    relief: {
      isCraggy: true,
      segments: 720,
      rows: 24,
      layers: [
        { r: 880, base: -150, amp: 90, min: 215, rough: 0.6, low: '#4a6a45', high: '#ffeadd', rock: '#d2b8a7', snow: 0.42, spiresM: 290 },
        { r: 670, base: -140, amp: 95, min: 140, rough: 0.5, low: '#3a5a38', high: '#8a9a78', rock: '#4d6b45', snow: 0.95 },
      ],
    },
    planting: {
      wood: { mix: [['spruce', 5], ['pine', 3], ['goldBirch', 2], ['snowSpruce', 1]], stepM: 7.5, rows: 6, rowGapM: 6.5, edgeM: 10.5, size: 1.02, fill: 0.84, under: [['bush', 1]] },
      avenue: { species: ['goldBirch', 'spruce'], stepM: 11, latM: 8.8 },
      rows: { species: 'bush', stepM: 2.0, latM: 8.9, rows: 1, rowGapM: 0, size: 0.82, lone: [['spruce', 2], ['goldBirch', 1]], loneEveryM: 32 },
      village: [['spruce', 2], ['goldBirch', 2]],
      open: { clump: [['spruce', 3], ['goldBirch', 2], ['pine', 1]], everyM: 68, size: 0.94, shrubs: [['bush', 2], ['scrub', 1]], shrubEveryM: 12, shrubChance: 0.3 },
      far: { row: [['spruce', 2], ['goldBirch', 1]], copse: [['spruce', 4], ['pine', 2], ['goldBirch', 1]], copseSize: 1.08 },
      seaside: [],
      treelineShare: 0.72,
      tints: { spruce: ['#d8ece0', '#c4e0d2', '#eef5ee'], goldBirch: ['#f3e29a', '#e8c468', '#f0d684'] },
    },
    houses: { walls: ['#f6f2e8', '#eee8d8', '#e5dcc8'], roofs: ['#4e3b30', '#5a4335', '#3e332d'], trim: '#6b4a33', shutters: ['#2f5a44', '#8b3228', '#4f6478'], pitch: 0.56, eaves: 0.85, storeys: [2, 2], hasTimber: true, isPlain: true },
    verge: { grass: ['#84ad58', '#98bd68', '#6f9648'], flowers: ['#60a5fa', '#f8fafc', '#facc15'] },
    boulder: [1.32, 1.24, 1.18],
    livestock: 'cow',
    hasLakes: true,
    water: { sea: '#7fc2cc', ripple: '#25707d', shallows: '90, 195, 198', shallowsToM: 55 },
    roadCalls: ['FORZA!', 'DAI DAI!', 'PASSO!', 'BRAVO!', 'AVANTI!'],
  },
  highlands: {
    key: 'highlands',
    fog: { color: '#c4cfd6', density: 0.00112 },
    sun: { color: '#eef2f6', strength: 0.96 },
    sky: { zenith: [64, 96, 138], mid: [132, 158, 180], horizon: [204, 214, 220], cloudFrom: 0.44 },
    ground: {
      grass: '#6e8452',
      shore: '#78766e',
      soil: [0.37, 0.22, 0.34],
      soilShare: 0.62,
      shoulder: [0.24, 0.25, 0.24],
      rock: { from: 0.14, to: 0.29, tint: [0.76, 0.79, 0.84] },
    },
    relief: {
      isCraggy: true,
      segments: 340,
      rows: 18,
      layers: [
        { r: 880, base: -70, amp: 310, min: 145, rough: 0.78, low: '#3f523f', high: '#949ca6', rock: '#525864', snow: 0.72 },
        { r: 680, base: -50, amp: 140, min: 70, rough: 0.56, low: '#495a42', high: '#7e7080', rock: '#575c60', snow: 0.84 },
      ],
    },
    planting: {
      wood: { mix: [['pine', 5], ['birch', 3], ['spruce', 2]], stepM: 8.5, rows: 5, rowGapM: 6.8, edgeM: 12, size: 0.9, fill: 0.7, under: [['scrub', 2]] },
      avenue: { species: ['birch'], stepM: 11, latM: 9.2 },
      rows: { species: 'scrub', stepM: 1.8, latM: 8.8, rows: 1, rowGapM: 0, size: 0.85, lone: [['pine', 2], ['birch', 1]], loneEveryM: 34 },
      village: [['pine', 2], ['birch', 2]],
      open: { clump: [['pine', 3], ['birch', 2]], everyM: 82, size: 0.88, shrubs: [['scrub', 5], ['bush', 1]], shrubEveryM: 6.5, shrubChance: 0.56 },
      far: { row: [['pine', 2], ['birch', 1]], copse: [['pine', 3], ['spruce', 2]], copseSize: 0.98, scatter: { mix: [['scrub', 6], ['pine', 1]], everyM: 7, perStep: 4, chance: 0.55 } },
      seaside: [],
      tints: { scrub: ['#7c4d8e', '#9664a8', '#8c693c', '#5e6d44'], pine: ['#c6d8c4', '#b4ccb6'] },
    },
    houses: { walls: ['#c8c4bc', '#b6b2aa', '#dedbd4', '#9c9890'], roofs: ['#353a42', '#3f454e', '#2d323a'], trim: '#e8e5dc', shutters: ['#2c3f4d', '#5c342e', '#364d3c'], pitch: 0.66, eaves: 0.26, storeys: [1, 2], isPlain: true },
    verge: { grass: ['#7c8a56', '#8d8452', '#64724a'], flowers: ['#9333ea', '#a855f7', '#eab308', '#c084fc'] },
    boulder: [0.68, 0.72, 0.76],
    livestock: 'sheep',
    hasLakes: true,
    water: { sea: '#5a7384', ripple: '#293e4e', shallows: '70, 96, 110', shallowsToM: 50 },
  },
  flanders: {
    key: 'flanders',
    fog: { color: '#d0dce4', density: 0.00126 },
    sun: { color: '#f6f2e8', strength: 1.02 },
    sky: { zenith: [58, 102, 158], mid: [128, 166, 200], horizon: [212, 224, 232], cloudFrom: 0.46 },
    ground: {
      grass: '#699446',
      shore: '#9c927d',
      crops: [[0.34, 0.42, 0.14], [0.46, 0.48, 0.18], [0.24, 0.34, 0.11], [0.38, 0.32, 0.19], [0.54, 0.46, 0.18]],
      soil: [0.34, 0.27, 0.18],
      soilShare: 0.38,
      shoulder: [0.29, 0.27, 0.23],
    },
    relief: {
      isCraggy: false,
      segments: 260,
      rows: 10,
      layers: [
        { r: 880, base: -48, amp: 88, min: 48, rough: 0.28, low: '#4f703a', high: '#7e9468', snow: 2 },
        { r: 690, base: -42, amp: 52, min: 32, rough: 0.22, low: '#456433', high: '#6e8452', snow: 2 },
      ],
    },
    planting: {
      wood: { mix: [['beech', 5], ['birch', 2], ['pine', 1]], stepM: 7.5, rows: 6, rowGapM: 6.4, edgeM: 10.5, size: 1.0, fill: 0.78, under: [['bush', 2]] },
      avenue: { species: ['plane', 'birch'], stepM: 12, latM: 8.6 },
      rows: { species: 'bush', stepM: 1.6, latM: 8.4, rows: 1, rowGapM: 0, size: 0.96, lone: [['beech', 2], ['birch', 1]], loneEveryM: 30 },
      village: [['beech', 1], ['birch', 1]],
      open: { clump: [['beech', 3], ['birch', 2]], everyM: 78, size: 0.94, shrubs: [['bush', 2]], shrubEveryM: 11, shrubChance: 0.3 },
      far: { row: [['beech', 2], ['birch', 1]], copse: [['beech', 4], ['birch', 2]], copseSize: 1.04 },
      seaside: [],
      tints: { beech: ['#d0e6bc', '#b8d8a2', '#a4c88c'], bush: ['#cbe0ae', '#b2cf94'], plane: ['#cce0b2'] },
    },
    houses: { walls: ['#a84f3b', '#b8624a', '#e8e0cf', '#984636'], roofs: ['#393f48', '#8a3e2c', '#4a433d'], trim: '#ede6d6', shutters: ['#2b4b3c', '#7c2b24', '#384654'], pitch: 0.64, eaves: 0.24, storeys: [1, 2] },
    verge: { grass: ['#6f9c46', '#84ae54', '#5c843c'], flowers: ['#f8fafc', '#facc15', '#ef4444'] },
    boulder: [0.58, 0.56, 0.52],
    livestock: 'cow',
    roadCalls: ['HUP!', 'KOMAAN!', 'MUUR!', 'RONDE!', 'ALLEZ!'],
  },
  pyrenees: {
    key: 'pyrenees',
    fog: { color: '#cedce8', density: 0.00088 },
    sun: { color: '#fff4df', strength: 1.12 },
    sky: { zenith: [30, 82, 168], mid: [98, 152, 212], horizon: [212, 226, 240], cloudFrom: 0.52 },
    ground: {
      grass: '#668f4a',
      shore: '#9e9c96',
      soil: [0.34, 0.32, 0.29],
      soilShare: 0.34,
      shoulder: [0.34, 0.35, 0.36],
      rock: { from: 0.11, to: 0.25, tint: [0.84, 0.87, 0.92] },
      top: { fromShare: 0.82, color: [1.04, 1.06, 1.1] },
    },
    relief: {
      isCraggy: true,
      segments: 440,
      rows: 24,
      layers: [
        { r: 880, base: -145, amp: 500, min: 250, rough: 0.92, low: '#3b583a', high: '#dde4ec', rock: '#68717c', snow: 0.54 },
        { r: 675, base: -120, amp: 220, min: 155, rough: 0.68, low: '#355436', high: '#b8c0c8', rock: '#5c646e', snow: 0.72 },
      ],
    },
    planting: {
      wood: { mix: [['spruce', 4], ['pine', 3], ['beech', 2], ['birch', 1]], stepM: 7.5, rows: 6, rowGapM: 6.5, edgeM: 10.5, size: 1.0, fill: 0.82, under: [['bush', 1]] },
      avenue: { species: ['birch', 'beech'], stepM: 12, latM: 8.8 },
      rows: { species: 'bush', stepM: 2.0, latM: 8.8, rows: 1, rowGapM: 0, size: 0.84, lone: [['spruce', 2], ['birch', 1]], loneEveryM: 32 },
      village: [['spruce', 1], ['beech', 2]],
      open: { clump: [['spruce', 2], ['pine', 2], ['birch', 1]], everyM: 72, size: 0.9, shrubs: [['scrub', 3], ['bush', 1]], shrubEveryM: 11, shrubChance: 0.36 },
      far: { row: [['spruce', 2], ['pine', 1]], copse: [['spruce', 4], ['pine', 3], ['beech', 1]], copseSize: 1.06 },
      seaside: [],
      treelineShare: 0.7,
      tints: { spruce: ['#cbe2d4', '#b6d2c2', '#d8e8dc'], pine: ['#c0d8c0', '#b0cab2'] },
    },
    houses: { walls: ['#c8c4bc', '#b6b1a8', '#dcd8cf'], roofs: ['#343b46', '#2b323c', '#404854'], trim: '#e6e2da', shutters: ['#365846', '#7c342b', '#44586c'], pitch: 0.62, eaves: 0.42, storeys: [1, 2], isPlain: true },
    verge: { grass: ['#6f964e', '#84a65a', '#5b7e40'], flowers: ['#facc15', '#f8fafc', '#60a5fa'] },
    boulder: [0.76, 0.79, 0.84],
    livestock: 'sheep',
    hasLakes: true,
    water: { sea: '#5a94a8', ripple: '#2a586d', shallows: '80, 140, 158', shallowsToM: 48 },
    roadCalls: ['ALLEZ!', 'TOURMALET!', 'AUPA!', 'COURAGE!', 'BRAVO!'],
  },
};

/** What a crop changes in the landscape it is grown in. */
const CROP_LOOKS: Record<StageCrop, (land: LandLook) => LandLook> = {
  sunflower: (land) => ({
    ...land,
    crop: 'sunflower',
    ground: { ...land.ground, crops: [[0.66, 0.44, 0.05], [0.62, 0.5, 0.2], [0.29, 0.34, 0.1], [0.36, 0.25, 0.16], [0.6, 0.42, 0.06]] },
    // The rows belong to the flowers; lone trees stand behind them
    planting: { ...land.planting, rows: { ...land.planting.rows, latM: 60, rows: 0 } },
  }),
  lavender: (land) => ({
    ...land,
    crop: 'lavender',
    ground: { ...land.ground, crops: [[0.38, 0.22, 0.58], [0.46, 0.28, 0.64], [0.58, 0.49, 0.28], [0.34, 0.19, 0.52], [0.3, 0.34, 0.16]] },
    planting: { ...land.planting, rows: { ...land.planting.rows, latM: 60, rows: 0 } },
  }),
};

export function landLookOf(stage: Pick<StageDefinition, 'id' | 'landscape'>): LandLook | undefined {
  const land = stage.landscape && LAND_LOOKS[stage.landscape];
  const crop = cropOf(stage.id);
  return land && crop ? CROP_LOOKS[crop](land) : land;
}
