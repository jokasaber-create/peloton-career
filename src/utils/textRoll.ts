/** Luck that is the same every time it is asked for: a number drawn from a text. */

function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return Math.imul(h ^ (h >>> 15), 2246822507);
}

/** From 0 to just under 1, in thousandths. */
export const textRoll = (text: string): number => ((hashOf(text) >>> 8) % 1000) / 1000;

/** The same in fine steps, mixed once more. Not the same number as `textRoll`: what careers have drawn with either has to stay. */
export function fineTextRoll(text: string): number {
  let h = hashOf(text);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
