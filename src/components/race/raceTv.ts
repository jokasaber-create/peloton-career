import { Dispatch, SetStateAction } from 'react';
import { CourseSpline } from '../../engine/CourseSpline';
import { PelotonStepMetrics } from '../../engine/pelotonAI';
import { RaceSceneController } from '../../renderer/RaceScene';
import { LiveRiderSimState } from '../../types/game';
import { formatSurname } from '../../utils/format';
import { RaceSession } from './raceSession';

export interface TvShot {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
}

interface TvDeps {
  session: RaceSession;
  scene: Pick<RaceSceneController, 'tv' | 'hasPowerToSpare'>;
  activeRiders: LiveRiderSimState[];
  stepMetrics: PelotonStepMetrics;
  spline: CourseSpline;
  /** Left, centre, right, dock. */
  hudPanelEls: Array<HTMLDivElement | null>;
  setShot: Dispatch<SetStateAction<TvShot | null>>;
}

/** A television picture above the dock on the right, when there is room for it and the action is out of sight. */
export function createRaceTv({ session, scene, activeRiders, stepMetrics, spline, hudPanelEls, setShot }: TvDeps) {
  let tvUntilSec = -1;
  let tvNextSec = 0;
  let tvAttackerId: string | null = null;
  let hasShownWinnerTv = false;
  let hasShownMove = false;
  const end = () => {
    if (!scene.tv) return;
    scene.tv = null;
    setShot(null);
  };
  const show = (riderId: string, title: string, isAtLine: boolean, sec: number) => {
    const right = hudPanelEls[2]?.getBoundingClientRect();
    const dock = hudPanelEls[3]?.getBoundingClientRect();
    if (!right || !dock || !scene.hasPowerToSpare || window.innerWidth < 1000) return;
    const top = right.bottom + 12;
    const h = Math.min(dock.top - 14 - top, right.width * 0.5625);
    if (h < 110) return;
    const w = h * (16 / 9);
    const box = { x: Math.round(right.right - w), y: Math.round(top), w: Math.round(w), h: Math.round(h) };
    scene.tv = { riderId, isAtLine, ...box };
    setShot({ ...box, title });
    tvUntilSec = session.elapsedSec + sec;
    tvNextSec = session.elapsedSec + 45;
  };

  /** Every frame of a road race: takes the picture away when its time is up, and picks the next one. */
  const update = (player: LiveRiderSimState) => {
    if (scene.tv && session.elapsedSec > tvUntilSec) end();
    if (session.lastAttackerId && session.lastAttackerId !== tvAttackerId && session.elapsedSec > tvNextSec) {
      const attacker = activeRiders.find((r) => r.id === session.lastAttackerId);
      const aheadM = attacker ? attacker.distanceM - player.distanceM : 0;
      // Right in front of him he sees it himself: wait until the man has a gap
      if (attacker && aheadM > 40 && aheadM < 1500) {
        tvAttackerId = session.lastAttackerId;
        show(attacker.id, `${formatSurname(attacker.name)} attacks`, false, 6);
      }
    }
    // The break, once for each move that gets away
    if (stepMetrics.breakawayCount === 0) hasShownMove = false;
    else if (!hasShownMove && !stepMetrics.isPlayerInBreak && session.elapsedSec > tvNextSec && stepMetrics.maxBreakDist - player.distanceM > 60) {
      const first = activeRiders.find((r) => !r.isPlayer && r.distanceM >= stepMetrics.maxBreakDist - 0.5);
      if (first) {
        hasShownMove = true;
        const n = stepMetrics.breakawayCount;
        show(first.id, n > 1 ? `${n} riders in front` : `${formatSurname(first.name)} in front`, false, 6);
      }
    }
    if (!hasShownWinnerTv && spline.totalLengthM - player.distanceM > 90) {
      for (let i = 0; i < activeRiders.length; i++) {
        if (spline.totalLengthM - activeRiders[i].distanceM > 70) continue;
        hasShownWinnerTv = true;
        show(activeRiders[i].id, 'At the finish', true, 7);
        break;
      }
    }
  };
  return { end, update };
}
