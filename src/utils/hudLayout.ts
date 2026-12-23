/** Below this many HUD pixels the centre column no longer fits between the side panels. */
const NARROW_HUD_PX = 1180;
/** And below this height a narrow screen has no room for the nearby riders list above the dock. */
const SHORT_HUD_PX = 700;

/**
 * The race HUD is read from a bike about 1.5 m away, so it grows with the screen:
 * 1x up to 1280 px wide, 1.35x at 1920x1080 and on from there, as long as the height allows it.
 */
export function getHudLayout(widthPx: number, heightPx: number): {
  scale: number;
  narrow: boolean;
  short: boolean;
} {
  const byWidth = 1 + ((widthPx - 1280) / 640) * 0.35;
  const scale = Math.max(1, Math.min(byWidth, heightPx / 720, 2));
  return { scale: Math.round(scale * 100) / 100, narrow: widthPx / scale < NARROW_HUD_PX, short: heightPx / scale < SHORT_HUD_PX };
}

/** Whether a nameplate standing on (x, y) would touch a HUD panel. `panels` holds left, top, right, bottom per panel. */
export function isUnderHud(x: number, y: number, scale: number, panels: Float32Array): boolean {
  const halfW = 66 * scale;
  const height = 24 * scale;
  for (let i = 0; i < panels.length; i += 4) {
    if (x + halfW > panels[i] && x - halfW < panels[i + 2] && y > panels[i + 1] && y - height < panels[i + 3]) {
      return true;
    }
  }
  return false;
}
