import { LadderMemory, readLadderMemory } from './qualityLadder';

const KEY = 'peloton-career-gfx-found';

/** The level of quality 'auto' found for this machine. Another graphics card starts afresh. */
export function loadLadderMemory(gpu: string): LadderMemory | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return saved?.gpu === gpu ? readLadderMemory(saved) : null;
  } catch {
    return null;
  }
}

export function saveLadderMemory(gpu: string, memory: LadderMemory): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ gpu, ...memory }));
  } catch {}
}
