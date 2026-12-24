/** The speaker at the start and finish. Three plain facts, nothing about how anybody felt. */
const LOW = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth'];
const TENS = ['', '', 'twent', 'thirt', 'fort', 'fift', 'sixt', 'sevent', 'eight', 'ninet'];

export function ordinalWord(n: number): string {
  if (n < 20) return LOW[n] ?? '';
  const tens = TENS[Math.floor(n / 10)];
  if (tens === undefined) return `number ${n}`;
  return n % 10 === 0 ? `${tens}ieth` : `${tens}y-${LOW[n % 10]}`;
}

/** "Kattegat Chrono (Conti TT)" and "Stage 1: Hill Time Trial" are for the eye. */
function spokenRace(name: string): string {
  const plain = name.replace(/\s*\([^)]*\)/g, '').trim();
  if (/^stage \d/i.test(plain)) return plain.replace(/^stage (\d+)\s*[:,-]?\s*/i, 'stage $1, ');
  return /^the /i.test(plain) ? plain : `the ${plain}`;
}

export const welcomeLine = (raceName: string, riderCount: number) => `Welcome to ${spokenRace(raceName)}. ${riderCount} riders at the start.`;
export const winnerLine = (name: string, teamName: string | undefined) => (teamName ? `The winner is ${name}, ${teamName}.` : `The winner is ${name}.`);
export const placeLine = (name: string, place: number) => `${name}, ${ordinalWord(place)}.`;
