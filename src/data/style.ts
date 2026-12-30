import { ChallengeId } from '../types/game';

/** What the player has bought to look good. Nothing here makes anyone faster. */
export interface RiderStyle {
  helmet: 'plain' | 'stripe' | 'split' | 'dots' | 'checker' | 'gold';
  finish: 'gloss' | 'matte' | 'flake' | 'chameleon';
  pattern: 'bands' | 'fade' | 'splash' | 'marble';
  wheels: 'black' | 'tan' | 'letters' | 'colour';
  chain: 'steel' | 'gold' | 'oil';
  socks: 'plain' | 'hoops' | 'dots' | 'argyle';
  frames: 'black' | 'white' | 'gold';
  victory: 'arms' | 'fist' | 'wide' | 'point' | 'shush' | 'bow' | 'flex' | 'salute';
}

export type StyleSlot = keyof RiderStyle;

export const DEFAULT_STYLE: RiderStyle = {
  helmet: 'plain', finish: 'gloss', pattern: 'bands', wheels: 'black', chain: 'steel', socks: 'plain', frames: 'black', victory: 'arms',
};

export interface StyleItem {
  slot: StyleSlot;
  id: string;
  name: string;
  price: number;
  flavor?: string;
  /** Not for sale before this challenge level is done. */
  needs?: { challenge: ChallengeId; level: number };
}

const item = (slot: StyleSlot, id: string, name: string, price: number, challenge?: ChallengeId, level = 1, flavor?: string): StyleItem => ({
  slot, id, name, price, ...(flavor ? { flavor } : {}), ...(challenge ? { needs: { challenge, level } } : {}),
});

export const STYLE_ITEMS: StyleItem[] = [
  item('helmet', 'plain', 'One colour', 0),
  item('helmet', 'stripe', 'Racing stripe', 350),
  item('helmet', 'split', 'Two-tone', 700),
  item('helmet', 'dots', 'Mountain dots', 900, 'kom', 1),
  item('helmet', 'checker', 'Chequered', 1800, 'sprint', 2),
  item('helmet', 'gold', 'Gold', 9000, 'wins', 2),
  item('finish', 'gloss', 'Gloss', 0),
  item('finish', 'matte', 'Matt', 500),
  item('finish', 'flake', 'Metal flake', 1600),
  item('finish', 'chameleon', 'Chameleon', 7500, 'front', 2),
  item('pattern', 'bands', 'Two bands', 0),
  item('pattern', 'fade', 'Fade', 900),
  item('pattern', 'splash', 'Paint splash', 1800),
  item('pattern', 'marble', 'Marble', 4500, 'podiums', 2),
  item('wheels', 'black', 'All black', 0),
  item('wheels', 'tan', 'Tan tyres', 400),
  item('wheels', 'letters', 'White lettering', 900),
  item('wheels', 'colour', 'Coloured rims', 2500, 'distance', 2),
  item('chain', 'steel', 'Steel', 0),
  item('chain', 'gold', 'Gold', 2200),
  item('chain', 'oil', 'Oil slick', 5000, 'jobs', 2),
  item('socks', 'plain', 'Plain', 0),
  item('socks', 'hoops', 'Hoops', 150),
  item('socks', 'dots', 'Dots', 250),
  item('socks', 'argyle', 'Argyle', 450),
  item('frames', 'black', 'Black', 0),
  item('frames', 'white', 'White', 200),
  item('frames', 'gold', 'Gold', 1500, 'top10s', 1),
  item('victory', 'arms', 'Hands High', 0, undefined, 1, 'Classic two-arm victory salute.'),
  item('victory', 'fist', 'One-Arm Fist Pump', 500, undefined, 1, 'Punch the air while keeping one hand on the bars.'),
  item('victory', 'wide', 'Aero Plane', 800, undefined, 1, 'Spread both arms wide and soar over the line.'),
  item('victory', 'point', 'Point to the Sky', 1100, undefined, 1, 'Double skyward salute for the cameras.'),
  item('victory', 'shush', 'Calm Down / Shush', 1400, undefined, 1, 'Quiet the crowd with an icy gesture.'),
  item('victory', 'bow', 'The Aero Bow', 1800, undefined, 1, 'Sweep your arms out and bow to the fans.'),
  item('victory', 'flex', 'Double Biceps Flex', 2400, 'wins', 1, 'Unmistakable strongman flex at the line.'),
  item('victory', 'salute', 'Champion’s Salute', 3200, 'podiums', 1, 'Crisp brow salute while sweeping the left arm wide.'),
];

export const STYLE_SLOTS: { slot: StyleSlot; label: string; group: 'rider' | 'bike' }[] = [
  { slot: 'helmet', label: 'Helmet', group: 'rider' },
  { slot: 'frames', label: 'Glasses frame', group: 'rider' },
  { slot: 'socks', label: 'Socks', group: 'rider' },
  { slot: 'victory', label: 'Celebrations', group: 'rider' },
  { slot: 'finish', label: 'Frame finish', group: 'bike' },
  { slot: 'pattern', label: 'Frame pattern', group: 'bike' },
  { slot: 'wheels', label: 'Wheels', group: 'bike' },
  { slot: 'chain', label: 'Chain', group: 'bike' },
];

export type FanGearId = 'signs' | 'shirts' | 'road' | 'flags' | 'smoke' | 'stand';

export interface FanGear {
  id: FanGearId;
  name: string;
  text: string;
  price: number;
  /** The fan club has to be this big before anyone would use it. */
  fans: number;
}

export const FAN_GEAR: FanGear[] = [
  { id: 'signs', name: 'Cardboard and markers', text: 'Signs with your name along the course.', price: 500, fans: 0 },
  { id: 'shirts', name: 'Fan shirts', text: 'Your fans wear your team’s colours.', price: 1500, fans: 1500 },
  { id: 'road', name: 'Road paint', text: 'Your name on the climbs and before the finish.', price: 3000, fans: 4000 },
  { id: 'flags', name: 'Flags', text: 'Big flags with your name wave at the finish.', price: 5000, fans: 8000 },
  { id: 'smoke', name: 'Coloured smoke', text: 'Smoke in your team’s colour on the last stretch.', price: 9000, fans: 14000 },
  { id: 'stand', name: 'Your own grandstand', text: 'A stand near every finish, in your team’s colours and full of your fans, with your name on the roof.', price: 30000, fans: 25000 },
];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Keeps what exists and is owned. */
export function readStyle(saved: unknown, owned: string[]): RiderStyle {
  const out: Record<string, string> = { ...DEFAULT_STYLE };
  if (isObject(saved))
    for (const i of STYLE_ITEMS) if (saved[i.slot] === i.id && (i.price === 0 || owned.includes(`${i.slot}:${i.id}`))) out[i.slot] = i.id;
  return out as unknown as RiderStyle;
}

/** A little of it is seen on other riders too. */
export function styleForRider(seed: number, teamId: string): RiderStyle {
  let team = 7;
  for (let i = 0; i < teamId.length; i++) team = Math.imul(team ^ teamId.charCodeAt(i), 16777619) >>> 0;
  const n = Math.imul(seed + 5, 2654435761) >>> 0;
  return {
    ...DEFAULT_STYLE,
    // One team rides one bike and one helmet
    helmet: (['plain', 'stripe', 'split'] as const)[(team >>> 3) % 3],
    wheels: (['black', 'tan', 'letters', 'black'] as const)[(team >>> 6) % 4],
    pattern: (['bands', 'fade', 'splash'] as const)[(team >>> 9) % 3],
    finish: (['gloss', 'matte', 'flake', 'gloss'] as const)[(team >>> 12) % 4],
    socks: n % 6 === 0 ? 'hoops' : 'plain',
    frames: n % 4 === 0 ? 'white' : 'black',
  };
}
