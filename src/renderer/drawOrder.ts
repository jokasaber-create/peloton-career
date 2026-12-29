/**
 * What is drawn first hides what comes after, and a hidden pixel costs nothing. So solid things go from the nearest to
 * the farthest: the picture is the same, but the ground is no longer painted under every tree and rider.
 */
export const DRAW_ORDER = { rider: -1, roadside: 0, road: 1, ground: 2, water: 3, horizon: 4 } as const;
