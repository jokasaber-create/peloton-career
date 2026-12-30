/**
 * Held by the tab that is riding. The browser lets go of it by itself when that tab closes or crashes,
 * so a second tab can tell a ride that was cut short from one that is still on.
 */
const RIDE_LOCK = 'peloton-career-riding';

/** Takes the lock until the returned function is called. */
export function holdRide(): () => void {
  let letGo = () => {};
  const isOver = new Promise<void>((resolve) => { letGo = resolve; });
  void navigator.locks?.request(RIDE_LOCK, { mode: 'shared' }, () => isOver).catch(() => {});
  return letGo;
}

export async function isRidingElsewhere(): Promise<boolean> {
  try {
    const { held } = await navigator.locks.query();
    return Boolean(held?.some((l) => l.name === RIDE_LOCK));
  } catch {
    // An old browser, or a page without https
    return false;
  }
}
