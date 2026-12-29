import type { StageDefinition, StageLandscape } from '../types/game';

/** The colours and the lay-out one race dresses its finish in, so that five races a season do not look alike. */
export interface RaceDress {
  /** Boards along the finish: the race's name on one colour, the game's on the other, each in the ink that reads on it. */
  board: string;
  boardInk: string;
  board2: string;
  board2Ink: string;
  /** Roofs and edges of the marquees. */
  tentTop: string;
  tentEdge: string;
  canopy: string;
  bunting: string[];
  /** 0 to 2: which side the marquees, the stands and the coaches keep to. */
  layout: number;
  /** Moves the choice of houses on. */
  seed: number;
}

/** Name board, its ink, second board, its ink, marquee, its edge */
const COLOURS: Array<[string, string, string, string, string, string]> = [
  ['#0f172a', '#facc15', '#facc15', '#0f172a', '#f8fafc', '#facc15'],
  ['#b3132b', '#ffffff', '#f7f4ec', '#b3132b', '#f7f4ec', '#b3132b'],
  ['#0b5d3b', '#f3e9c9', '#f3e9c9', '#0b5d3b', '#f3e9c9', '#0b5d3b'],
  ['#0a4a8f', '#ffffff', '#e9f2fb', '#0a4a8f', '#e9f2fb', '#1d74c9'],
  ['#e2571e', '#ffffff', '#1c2430', '#ffb38a', '#fff3ea', '#e2571e'],
  ['#5b2a86', '#ffffff', '#f2d64b', '#3c1a5c', '#f6f0fb', '#5b2a86'],
  ['#f1efe8', '#17202c', '#17202c', '#f1efe8', '#17202c', '#d9b24a'],
  ['#0e7c86', '#ffffff', '#ffffff', '#0e7c86', '#eefafa', '#f08a5d'],
  ['#d6336c', '#ffffff', '#ffe3ec', '#a61e4d', '#fff0f5', '#d6336c'],
  ['#7a1f1f', '#f0d9a8', '#f0d9a8', '#7a1f1f', '#f0d9a8', '#7a1f1f'],
  ['#2b2f36', '#7fd1ff', '#7fd1ff', '#18222c', '#dff3ff', '#2b2f36'],
  ['#c98a12', '#1b1408', '#26354a', '#ffd98a', '#fff6df', '#26354a'],
];
const TIERS = ['conti', 'pro', 'wt'];

function hash(id: string): number {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0;
  return h;
}

export function dressOf(stage: Pick<StageDefinition, 'id'>): RaceDress {
  const h = hash(stage.id);
  // Races of one season stand next to each other in the list, so no two of them share their colours
  const inSeason = /^([a-z]+)-(\d+)-/.exec(stage.id);
  const tier = inSeason ? TIERS.indexOf(inSeason[1]) : -1;
  const n = inSeason && tier >= 0 ? tier * 4 + Number(inSeason[2]) - 1 : h;
  const [board, boardInk, board2, board2Ink, tentTop, tentEdge] = COLOURS[n % COLOURS.length];
  return {
    board,
    boardInk,
    board2,
    board2Ink,
    tentTop,
    tentEdge,
    canopy: n % 3 === 0 ? tentTop : n % 3 === 1 ? tentEdge : board,
    bunting: [tentEdge, '#f8fafc', board, board2, n % 2 ? '#facc15' : '#ef4444'],
    layout: n % 3,
    seed: h % 7,
  };
}

/** Flags at home in a country, by their place in the crowd's flag picture: dk, no, be, fr, it, nl, de. */
const HOME_FLAGS: Partial<Record<StageLandscape, number[]>> = {
  tuscany: [4],
  dolomites: [4],
  riviera: [3, 4],
  provence: [3],
  pyrenees: [3],
  fjord: [1],
  flanders: [2],
};

/** Every second flag is a local one; visitors bring the rest. */
export function flagFor(landscape: StageLandscape | undefined, luckHome: number, luck: number, count: number): number {
  const home = landscape && HOME_FLAGS[landscape];
  if (home && luckHome < 0.6) return home[Math.floor(luck * home.length)];
  return Math.floor(luck * count);
}
