/** Below this many HUD pixels the centre column no longer fits between the side panels. */
const NARROW_HUD_PX = 1180;
/** And below this height a narrow screen has no room for the nearby riders list above the dock. */
const SHORT_HUD_PX = 700;
/** A phone held upright, and one on its side. index.css has the same limits as the `phone:` variant. */
const PHONE_UPRIGHT_BELOW_PX = 640;
const PHONE_SIDE_MAX_PX = 480;

export type PhoneHold = 'upright' | 'side';

/**
 * Where the chase camera keeps the player on a phone, as shares of the screen, with room for a sway.
 * No panel may reach into it: upright they stay above and below, on its side they stay left and right.
 */
export const PLAYER_ZONE: Record<PhoneHold, { left: number; top: number; right: number; bottom: number }> = {
  upright: { left: 0.33, top: 0.55, right: 0.58, bottom: 0.77 },
  side: { left: 0.45, top: 0.54, right: 0.54, bottom: 0.83 },
};

/** With the browser's own bars on the screen an upright phone is this low, and the rest has to go above the player. */
export const SHORT_UPRIGHT_HIDDEN = '[@media(max-height:760px)]:max-sm:hidden';

/** The dock is 96% wide, so it starts this share of the screen in. */
const DOCK_LEFT = 0.02;
/** With the phone on its side the lines over the road stand to the right of the player. */
export const ROAD_LINES_STYLE = { paddingLeft: `${Math.round((PLAYER_ZONE.side.right - DOCK_LEFT) * 100)}vw` };

/** The lines over the road, the most useful first. */
const PHONE_LINES = ['action', 'message', 'pace', 'countdown', 'situation', 'bridge', 'break'] as const;
export type PhoneLine = (typeof PHONE_LINES)[number];
const MAX_PHONE_LINES = 2;

/** A phone has room for two lines before they cover the player, so the least useful wait their turn. */
export function pickPhoneLines(wanted: Record<PhoneLine, boolean>): ReadonlySet<PhoneLine> {
  return new Set(PHONE_LINES.filter((line) => wanted[line]).slice(0, MAX_PHONE_LINES));
}

/**
 * The race HUD is read from a bike about 1.5 m away, so it grows with the screen:
 * 1x up to 1280 px wide, 1.35x at 1920x1080 and on from there, as long as the height allows it.
 */
export function getHudLayout(widthPx: number, heightPx: number): {
  scale: number;
  narrow: boolean;
  short: boolean;
  phone: PhoneHold | null;
} {
  const byWidth = 1 + ((widthPx - 1280) / 640) * 0.35;
  const scale = Math.max(1, Math.min(byWidth, heightPx / 720, 2));
  const narrow = widthPx / scale < NARROW_HUD_PX;
  return {
    scale: Math.round(scale * 100) / 100,
    narrow,
    short: heightPx / scale < SHORT_HUD_PX,
    phone: widthPx < PHONE_UPRIGHT_BELOW_PX ? 'upright' : narrow && heightPx <= PHONE_SIDE_MAX_PX ? 'side' : null,
  };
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
