export function formatTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function formatGap(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s === 0) return 'S.T.';
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m > 0) return `+${m}:${String(r).padStart(2, '0')}`;
  return `+${r}s`;
}

export function formatKm(meters: number): string {
  return (meters / 1000).toFixed(1);
}

export function formatRole(role: string): string {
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
