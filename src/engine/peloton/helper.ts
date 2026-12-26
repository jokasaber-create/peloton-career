/** The mate who paces the player back: how hard he picks up speed. */
export const HELPER_PUSH_MS2 = 0.5;
/** His hardest pull with empty and with fresh legs, as a share of his FTP, which follows the player's. In between his energy decides, and the pull is paid from it. */
export const HELPER_EMPTY_PCT = 0.95;
export const HELPER_FRESH_PCT = 1.5;
/** How gently he matches speed, so the player rolls onto the wheel instead of past it. */
const HELPER_MATCH_MS2 = 0.13;
export const HELPER_BRAKE_MS2 = 0.8;
/** Riding this far ahead of the player keeps him in the best shelter. */
const HELPER_LEAD_M = 3;

/**
 * Speed for the helper `leadM` ahead of the player. Far ahead he rolls slowly; the closer the player comes, the nearer
 * his speed is to the player's, so that both ride equally fast when the wheel is there to take.
 */
export function helperSpeedMs(leadM: number, playerMs: number, bunchMs: number): number {
  const slackM = leadM - HELPER_LEAD_M;
  if (slackM > 1.5) return Math.max(playerMs * 0.7, playerMs - Math.min(4, Math.sqrt(2 * HELPER_MATCH_MS2 * (slackM - 1.5))));
  // On the wheel: go a little faster than the player as long as he stays there, more when he comes past
  const pullMs = playerMs - slackM * 0.35;
  return Math.max(playerMs - 0.7, Math.min(pullMs, Math.max(playerMs + 1.6, bunchMs)));
}
