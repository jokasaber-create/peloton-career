import { JerseyDesign, TeamKit } from '../types/game';

/** Designs whose hem is in the second colour; on the others the first colour goes all the way down. */
export const HEM_IS_LOWER: ReadonlySet<JerseyDesign> = new Set<JerseyDesign>(['panel', 'fade', 'shards']);

const SLEEVES: Record<JerseyDesign, 'primary' | 'secondary' | 'accent'> = {
  panel: 'primary', hoops: 'secondary', sash: 'primary', fade: 'primary', sides: 'secondary', chevron: 'accent', shards: 'primary', quarters: 'secondary',
};
export const sleeveColor = (kit: TeamKit): string => kit[SLEEVES[kit.design]];

/**
 * Paints the second and third colour on a jersey that already has its first one. The square is W wide, its middle is the
 * middle of the back and both edges meet at the zip. The name stands around y = 178, so that strip stays in one colour.
 */
export function drawDesign(ctx: CanvasRenderingContext2D, design: JerseyDesign, W: number, lower: string, trim: string) {
  const shape = (points: readonly (readonly [number, number])[], fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  };
  switch (design) {
    case 'panel': {
      // Rises towards the flanks, with a slim line of the third colour along it
      const panel = (yMid: number, ySide: number, fill: string) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(0, yMid + 14);
        ctx.bezierCurveTo(W * 0.12, yMid + 14, W * 0.17, ySide, W * 0.25, ySide);
        ctx.bezierCurveTo(W * 0.35, ySide, W * 0.38, yMid, W * 0.5, yMid);
        ctx.bezierCurveTo(W * 0.62, yMid, W * 0.65, ySide, W * 0.75, ySide);
        ctx.bezierCurveTo(W * 0.83, ySide, W * 0.88, yMid + 14, W, yMid + 14);
        ctx.lineTo(W, W);
        ctx.lineTo(0, W);
        ctx.closePath();
        ctx.fill();
      };
      panel(322, 250, trim);
      panel(331, 259, lower);
      return;
    }
    case 'hoops':
      ctx.fillStyle = lower;
      for (const [y, h] of [[214, 62], [296, 34], [348, 18]]) ctx.fillRect(0, y, W, h);
      ctx.fillStyle = trim;
      ctx.fillRect(0, 282, W, 7);
      return;
    case 'sash':
      // Over one shoulder at the back and on down the same side in front
      for (const shift of [-W, 0, W]) {
        shape([[shift + 96, W], [shift + 236, W], [shift + 452, 210], [shift + 312, 210]], lower);
        shape([[shift + 250, W], [shift + 272, W], [shift + 488, 210], [shift + 466, 210]], trim);
      }
      return;
    case 'fade': {
      const g = ctx.createLinearGradient(0, 210, 0, 470);
      g.addColorStop(0, `${lower}00`);
      g.addColorStop(1, lower);
      ctx.fillStyle = g;
      ctx.fillRect(0, 210, W, W - 210);
      ctx.fillStyle = trim;
      for (let row = 0; row < 9; row++) {
        for (let x = (row % 2) * 8; x < W; x += 16) {
          ctx.beginPath();
          ctx.arc(x, 226 + row * 15, 0.8 + (4.6 * (8 - Math.abs(row - 4) * 2)) / 8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }
    case 'sides':
      for (const x of [128, 384]) {
        shape([[x - 62, W], [x - 30, 200], [x - 22, 0], [x + 22, 0], [x + 30, 200], [x + 62, W]], trim);
        shape([[x - 52, W], [x - 22, 200], [x - 14, 0], [x + 14, 0], [x + 22, 200], [x + 52, W]], lower);
      }
      return;
    case 'chevron':
      for (const mid of [0, W / 2, W]) {
        for (let k = 0; k < 3; k++) {
          const y = 214 + k * 56;
          shape([[mid - 128, y], [mid, y + 72], [mid + 128, y], [mid + 128, y + 26], [mid, y + 98], [mid - 128, y + 26]], k === 1 ? trim : lower);
        }
      }
      return;
    case 'shards': {
      ctx.fillStyle = lower;
      ctx.fillRect(0, 400, W, W - 400);
      for (let k = 0; k < 16; k++) {
        const x = k * 32;
        const tip = 222 + ((k * 73) % 130);
        shape([[x - 26, 402], [x + ((k * 29) % 34) - 6, tip], [x + 34, 402]], k % 5 === 2 ? trim : lower);
      }
      return;
    }
    case 'quarters':
      ctx.fillStyle = lower;
      ctx.fillRect(W / 2, 214, W / 2, W - 214);
      ctx.fillStyle = trim;
      ctx.fillRect(0, 210, W, 8);
      ctx.fillRect(W / 2 - 4, 214, 8, W - 214);
      return;
  }
}
