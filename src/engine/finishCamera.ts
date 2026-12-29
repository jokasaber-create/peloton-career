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
