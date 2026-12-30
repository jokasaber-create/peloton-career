export function formatTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

/** A sprint is counted in tenths, a climb in minutes: 24.3 s, 06:44. */
export const formatSegmentTime = (sec: number): string => (sec < 59.95 ? `${sec.toFixed(1)} s` : formatTime(sec));

export function formatGap(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s === 0) return 'S.T.';
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m > 0) return `+${m}:${String(r).padStart(2, '0')}`;
  return `+${r}s`;
}

/**
 * The gap between two finish times as every screen shows it: the difference of the whole seconds,
 * so times and gaps always add up.
 */
export function wholeGapSec(timeSec: number, aheadTimeSec: number): number {
  return Math.round(timeSec) - Math.round(aheadTimeSec);
}

/** On a real finish line this is where the camera decides. */
const PHOTO_FINISH_SEC = 0.05;

/**
 * The gap under the place on the line, to the winner or, for the winner, to the second. In whole seconds it is
 * the same number as in the results; only a win by less than a second gets a decimal.
 */
export function formatFinishMargin(position: number, playerSec: number, otherSec: number | undefined): string | null {
  if (otherSec === undefined) return null;
  if (position > 1) {
    const gap = wholeGapSec(playerSec, otherSec);
    return gap > 0 ? formatGap(gap) : 'Same time as the winner';
  }
  const raw = Math.max(0, otherSec - playerSec);
  if (raw < PHOTO_FINISH_SEC) return 'Photo finish';
  if (raw < 0.95) return `Won by ${raw.toFixed(1)} s`;
  return `Won by ${formatSeconds(Math.max(1, wholeGapSec(otherSec, playerSec)))}`;
}

/** A time gap in words: "22 seconds", "1 min 05 s". */
export function formatSeconds(sec: number): string {
  const s = Math.round(sec);
  if (s < 60) return `${s} second${s === 1 ? '' : 's'}`;
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

export function formatKm(meters: number): string {
  return (meters / 1000).toFixed(1);
}

export function formatRole(role: string): string {
  if (role === 'breakaway') return 'Breakaway Rider';
  if (role === 'tt_specialist') return 'TT Specialist';
  return role
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function formatTierLabel(tier: 'continental' | 'proteam' | 'worldtour'): string {
  if (tier === 'worldtour') return 'UCI WorldTour';
  if (tier === 'proteam') return 'UCI ProTeam';
  return 'UCI Continental';
}

/** "Continental team", "ProTeam" or "WorldTour team", with an s when there are more. */
export function formatTierTeam(tier: 'continental' | 'proteam' | 'worldtour', plural = false): string {
  const name = tier === 'worldtour' ? 'WorldTour team' : tier === 'proteam' ? 'ProTeam' : 'Continental team';
  return plural ? `${name}s` : name;
}

export type PowerZoneCode = 'Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5' | 'Z6';

export function getPowerZone(
  watts: number,
  ftp: number
): { zone: PowerZoneCode; label: string; colorClass: string; badgeClass: string; hexColor: string } {
  const pct = watts / Math.max(1, ftp);
  if (pct < 0.55) {
    return {
      zone: 'Z1',
      label: 'Recovery',
      colorClass: 'text-slate-300',
      badgeClass: 'bg-slate-600/90 text-slate-100',
      hexColor: '#94a3b8',
    };
  }
  if (pct < 0.75) {
    return {
      zone: 'Z2',
      label: 'Endurance',
      colorClass: 'text-sky-400',
      badgeClass: 'bg-sky-500/90 text-slate-950',
      hexColor: '#38bdf8',
    };
  }
  if (pct < 0.9) {
    return {
      zone: 'Z3',
      label: 'Tempo',
      colorClass: 'text-emerald-400',
      badgeClass: 'bg-emerald-500/90 text-slate-950',
      hexColor: '#34d399',
    };
  }
  if (pct < 1.05) {
    return {
      zone: 'Z4',
      label: 'Threshold',
      colorClass: 'text-yellow-400',
      badgeClass: 'bg-yellow-400 text-slate-950',
      hexColor: '#facc15',
    };
  }
  if (pct < 1.2) {
    return {
      zone: 'Z5',
      label: 'VO2 Max',
      colorClass: 'text-orange-400',
      badgeClass: 'bg-orange-500 text-slate-950',
      hexColor: '#fb923c',
    };
  }
  return {
    zone: 'Z6',
    label: 'Anaerobic',
    colorClass: 'text-rose-400',
    badgeClass: 'bg-rose-500 text-white',
    hexColor: '#f43f5e',
  };
}

export function formatWindKmh(windSpeedMs: number): string {
  return `${Math.round(Math.max(0, windSpeedMs) * 3.6)} km/h`;
}

export function formatHrDisplay(hrBpm: number, isWaiting: boolean): string {
  return isWaiting || !Number.isFinite(hrBpm) || hrBpm <= 0 ? '–' : String(Math.round(hrBpm));
}

export function computeLiveNp(fourthPowerSum: number, windowCount: number): number | null {
  if (windowCount <= 0 || !Number.isFinite(fourthPowerSum) || fourthPowerSum < 0) return null;
  return Math.round(Math.pow(fourthPowerSum / windowCount, 0.25));
}

export function formatClockGap(sec: number, prefix: '+' | '-' = '+'): string {
  const s = Math.max(0, Math.round(sec));
  if (s === 0) return 'S.T.';
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${prefix}${m}:${String(r).padStart(2, '0')}`;
}

const SURNAME_PREFIXES = new Set([
  'van',
  'der',
  'den',
  'de',
  'la',
  'le',
  'von',
  'da',
  'del',
]);

/** A line may begin with a surname like “van Aert”. */
export const startLine = (text: string): string => text.replace(/^./, (l) => l.toUpperCase());

export function formatSurname(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return fullName.trim();
  let startIdx = parts.length - 1;
  while (startIdx > 1 && SURNAME_PREFIXES.has(parts[startIdx - 1].toLowerCase())) {
    startIdx--;
  }
  return parts.slice(startIdx).join(' ');
}

export function formatOrdinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

export const sentenceCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "A, B and C". */
export const listNames = (names: string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] ?? '');
