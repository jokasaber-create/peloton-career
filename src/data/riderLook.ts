/** How the player's rider looks. Purely visual. */
export interface RiderLook {
  skin: string;
  build: number; // -1 slight .. 1 powerful
  hair: 'short' | 'buzz' | 'shaved' | 'long' | 'ponytail';
  hairColor: string;
  beard: 'none' | 'stubble' | 'moustache' | 'full';
  eyes: string;
  glasses: 'none' | 'dark' | 'mirror' | 'clear';
  lensColor: string;
  gloves: 'none' | 'short' | 'full';
  gloveColor: string;
  sockHeight: 'low' | 'mid' | 'high';
  sockColor: string;
  shoeColor: string;
  tapeColor: string;
}

export const SKIN_TONES = ['#f0c4a4', '#e3ad88', '#cf9269', '#b27748', '#8a5633', '#5f3a24', '#3f271a'];
export const HAIR_COLORS = ['#1a1512', '#3b2718', '#6b4426', '#a8743b', '#d9b26a', '#a5451f', '#8d8d8d', '#e8e4da'];
export const EYE_COLORS = ['#4a2f1b', '#6d5a2a', '#4d7247', '#3f73a6', '#77858c'];
export const GEAR_COLORS = ['#f5f6f4', '#14161a', '#ffd21a', '#d62828', '#1d6fd1', '#2f9d63', '#ff7a1a', '#ff6fa8', '#7a3fd0'];
export const LENS_COLORS = ['#ff6a2b', '#2f8cff', '#37c98b', '#c04bff', '#ffc53d'];

export const DEFAULT_LOOK: RiderLook = {
  skin: SKIN_TONES[1],
  build: 0,
  hair: 'short',
  hairColor: HAIR_COLORS[1],
  beard: 'none',
  eyes: EYE_COLORS[3],
  glasses: 'mirror',
  lensColor: LENS_COLORS[0],
  gloves: 'short',
  gloveColor: GEAR_COLORS[1],
  sockHeight: 'high',
  sockColor: GEAR_COLORS[0],
  shoeColor: GEAR_COLORS[0],
  tapeColor: GEAR_COLORS[1],
};

const OPTIONS: Partial<Record<keyof RiderLook, readonly string[]>> = {
  hair: ['short', 'buzz', 'shaved', 'long', 'ponytail'],
  beard: ['none', 'stubble', 'moustache', 'full'],
  glasses: ['none', 'dark', 'mirror', 'clear'],
  gloves: ['none', 'short', 'full'],
  sockHeight: ['low', 'mid', 'high'],
};

/** Keeps what is usable in a stored look and fills in the rest. */
export function readLook(saved: unknown): RiderLook {
  const out: RiderLook = { ...DEFAULT_LOOK };
  if (typeof saved !== 'object' || saved === null) return out;
  const from = saved as Record<string, unknown>;
  const to = out as unknown as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_LOOK) as (keyof RiderLook)[]) {
    const v = from[key];
    if (key === 'build') {
      if (typeof v === 'number' && Number.isFinite(v)) out.build = Math.max(-1, Math.min(1, v));
    } else if (typeof v === 'string' && (OPTIONS[key]?.includes(v) ?? /^#[0-9a-f]{6}$/i.test(v))) {
      to[key] = v;
    }
  }
  return out;
}

const pick = <T,>(list: readonly T[], seed: number): T => list[((seed % list.length) + list.length) % list.length];

/** Everyone else in the bunch: varied, but the same rider looks the same every time. */
export function lookForRider(seed: number): RiderLook {
  const n = Math.imul(seed + 17, 2654435761) >>> 0;
  return {
    skin: pick([SKIN_TONES[0], SKIN_TONES[1], SKIN_TONES[1], SKIN_TONES[2], SKIN_TONES[0], SKIN_TONES[4], SKIN_TONES[2]], n),
    build: ((n >>> 3) % 9) / 6 - 0.8,
    hair: pick(['short', 'buzz', 'short', 'long', 'short'] as const, n >>> 5),
    hairColor: pick(HAIR_COLORS.slice(0, 6), n >>> 7),
    beard: pick(['none', 'stubble', 'none', 'none', 'full', 'stubble', 'none', 'moustache'] as const, n >>> 9),
    eyes: pick(EYE_COLORS, n >>> 11),
    glasses: pick(['mirror', 'dark', 'mirror', 'mirror', 'clear'] as const, n >>> 13),
    lensColor: pick(LENS_COLORS, n >>> 15),
    gloves: pick(['short', 'none', 'full', 'short'] as const, n >>> 17),
    gloveColor: pick([GEAR_COLORS[1], GEAR_COLORS[0], GEAR_COLORS[1]], n >>> 19),
    sockHeight: pick(['high', 'high', 'mid'] as const, n >>> 21),
    sockColor: pick([GEAR_COLORS[0], GEAR_COLORS[0], GEAR_COLORS[1]], n >>> 22),
    shoeColor: pick([GEAR_COLORS[0], GEAR_COLORS[1], GEAR_COLORS[0]], n >>> 24),
    tapeColor: pick([GEAR_COLORS[1], GEAR_COLORS[1], GEAR_COLORS[1], GEAR_COLORS[0]], n >>> 26),
  };
}
