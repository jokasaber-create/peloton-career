/**
 * Pure finish-line camera orbit math shared by RaceScene and unit tests:
 * - celebrate=true: closer front-facing 3/4 sweep (0.58 -> -0.58 rad, 3.75 -> 3.05 m) to showcase purchased celebrations.
 * - celebrate=false: wider classic finish sweep.
 */
export function computeFinishCameraOrbit(
  tSec: number,
  celebrate: boolean
): { angRad: number; radM: number; upM: number; lookUpM: number } {
  const k = Math.max(0, Math.min(1, tSec / 4.5));
  const ease = k * k * (3 - 2 * k);
  if (celebrate) {
    return {
      angRad: 0.58 - ease * 1.16,
      radM: 3.75 - ease * 0.7,
      upM: 1.12 + ease * 0.24,
      lookUpM: 1.28,
    };
  }
  return {
    angRad: 0.75 - ease * 1.15,
    radM: 4.9 - ease * 1.2,
    upM: 1.05 + ease * 0.35,
    lookUpM: 1.15,
  };
}

/** The barriers stand 5 m from the middle of the road, with the crowd right behind them. */
const CAMERA_SIDE_MAX_M = 4.2;

/** Where the camera stands, seen from the rider: on the road also when he finishes close to the barriers, and at the same distance from him. */
export function finishCameraOffset(orbit: { angRad: number; radM: number }, riderLateralM: number): { forwardM: number; rightM: number } {
  const wanted = Math.sin(orbit.angRad) * orbit.radM;
  const rightM = Math.max(-CAMERA_SIDE_MAX_M - riderLateralM, Math.min(CAMERA_SIDE_MAX_M - riderLateralM, wanted));
  return { forwardM: Math.sqrt(Math.max(1, orbit.radM ** 2 - rightM ** 2)), rightM };
}

export interface FinishView {
  /** Added to the orbit: further round, and higher. */
  turnRad: number;
  liftM: number;
}

/** A rider near the player, seen from him. */
export interface FinishNeighbour {
  forwardM: number;
  rightM: number;
}

const RIDER_TOP_M = 1.6;
const RIDER_HALF_WIDTH_M = 0.32;
const RIDER_HALF_LENGTH_M = 0.8;
/** Everything further round than this is a view from the side, where the finish is out of the picture. */
const MAX_VIEW_RAD = 1.15;
const TURNS_RAD = [0, 0.18, -0.18, 0.36, -0.36, 0.54, -0.54, 0.75, -0.75, 1, -1, 1.3, -1.3];
const LIFTS_M = [0, 0.5, 1, 1.5];

/** How much of the picture of the player the others take, from 0 for a free view to 1 and more behind a back. */
export function coveredShare(eye: { forwardM: number; rightM: number; upM: number }, neighbours: readonly FinishNeighbour[]): number {
  const d = Math.max(0.5, Math.hypot(eye.forwardM, eye.rightM));
  const ux = -eye.forwardM / d;
  const uz = -eye.rightM / d;
  // A bike is long: seen from the side it takes more of the picture than from the front
  const halfWidth = RIDER_HALF_WIDTH_M + (RIDER_HALF_LENGTH_M - RIDER_HALF_WIDTH_M) * Math.abs(uz);
  let covered = 0;
  for (let i = 0; i < neighbours.length; i++) {
    const x = neighbours[i].forwardM - eye.forwardM;
    const z = neighbours[i].rightM - eye.rightM;
    const depth = x * ux + z * uz;
    if (depth > d - 0.4 || depth < -0.6) continue;
    const near = Math.max(0.35, depth);
    // Over his head there is nothing in the way
    const sightM = eye.upM + (0.75 - eye.upM) * (near / d);
    const under = Math.max(0, Math.min(1, (RIDER_TOP_M + 0.15 - sightM) / 0.7));
    const off = Math.abs(x * uz - z * ux) / near;
    const gap = off - halfWidth / near - 0.4 / d;
    covered += under * Math.max(0, Math.min(1.5, 0.15 - gap * 2.5));
    // A back right in front of the lens fills the picture, also beside the player
    if (depth < 2 && off - halfWidth / near < 0.75) covered += 0.35 * under * (1 - Math.max(0, depth) / 2);
  }
  return covered;
}

/** The smallest step aside or up that shows the player free of the riders around him. */
export function clearFinishView(orbit: { angRad: number; radM: number; upM: number }, riderLateralM: number, neighbours: readonly FinishNeighbour[], now: FinishView): FinishView {
  let best: FinishView = { turnRad: 0, liftM: 0 };
  let bestCost = Infinity;
  for (const turnRad of TURNS_RAD) {
    const angRad = orbit.angRad + turnRad;
    if (turnRad !== 0 && Math.abs(angRad) > MAX_VIEW_RAD) continue;
    const at = finishCameraOffset({ angRad, radM: orbit.radM }, riderLateralM);
    for (const liftM of LIFTS_M) {
      const covered = coveredShare({ ...at, upM: orbit.upM + liftM }, neighbours);
      // Staying where it is counts for something, so the camera does not wander between two equal places
      const cost = covered * 3 + Math.abs(turnRad) * 0.25 + liftM * 0.3 + Math.abs(turnRad - now.turnRad) * 0.15 + Math.abs(liftM - now.liftM) * 0.15;
      if (cost < bestCost) {
        bestCost = cost;
        best = { turnRad, liftM };
      }
    }
  }
  return best;
}
