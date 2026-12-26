import { TeamOrder } from '../../types/game';

/** Maps left-hand quick keys (1/2/3/4 or Q/W/E/R) to tactical team orders. */
export function resolveTeamOrderKey(key: string): TeamOrder | null {
  switch (key.toLowerCase()) {
    case '1':
    case 'q':
      return 'sit_in';
    case '2':
    case 'w':
      return 'chase';
    case '3':
    case 'e':
      return 'leadout';
    case '4':
    case 'r':
      return 'attack';
    default:
      return null;
  }
}

/** True when a key steers the player laterally left/right on the road. */
export function isSteerKey(key: string): boolean {
  const k = key.toLowerCase();
  return k === 'a' || k === 'd' || k === 'arrowleft' || k === 'arrowright';
}

/** True for keys reserved by team orders or disabled in road races so they don't change virtual watts. */
export function isRoadRaceReservedKey(key: string): boolean {
  const k = key.toLowerCase();
  return k === 'w' || k === 's';
}
