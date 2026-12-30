import { Dispatch, RefObject, SetStateAction } from 'react';
import { ergResumeFactor } from '../../engine/blockLog';
import { CourseSpline } from '../../engine/CourseSpline';
import { PowerTestPhase } from '../../engine/powerTest';
import { StartBoxState } from '../../engine/startBox';
import { BleTrainerManager } from '../../hardware/bleTrainer';
import { LiveRiderSimState, StageDefinition } from '../../types/game';
import { RaceSession } from './raceSession';

/** Why the ride stands still although nobody paused it. */
export type TrainerHold = 'pedal' | 'lost' | null;

interface TrainerControlDeps {
  session: RaceSession;
  trainer: Pick<BleTrainerManager, 'link' | 'powerW' | 'hasControlPoint' | 'sendSimGrade' | 'sendErgTarget'>;
  mode: 'race' | 'workout' | 'calibration';
  isFreeRide: boolean;
  startBox: Pick<StartBoxState, 'active'>;
  spline: CourseSpline;
  /** Its wind can turn on the way, so it is read each time. */
  windStage: StageDefinition;
  crr: number;
  useVirtualRef: RefObject<boolean>;
  pausedRef: RefObject<boolean>;
  ergFollowRef: RefObject<boolean>;
  trainerDifficultyRef: RefObject<number>;
  holdRef: RefObject<TrainerHold>;
  setHold: Dispatch<SetStateAction<TrainerHold>>;
}

/** A harder target is reached over a few seconds, not in one jerk on the pedals. */
const ERG_RISE_W_PER_SEC = 60;

/** What a real trainer is told: nothing heavy while the ride stands still, else the road or the target watts. */
export function createTrainerControl({ session, trainer, mode, isFreeRide, startBox, spline, windStage, crr, useVirtualRef, pausedRef, ergFollowRef, trainerDifficultyRef, holdRef, setHold }: TrainerControlDeps) {
  let hasPedalled = false;
  let hasReleased = false;
  /** Watts the trainer holds now; null when the last command was a slope. */
  let heldW: number | null = null;
  let heldAtSec = 0;
  const roadScratch = spline.sampleAtDistance(0);

  const sendErg = (targetW: number) => {
    const { elapsedSec, lastRawWatts } = session;
    const from = heldW ?? (lastRawWatts > 0 ? lastRawWatts : targetW);
    const riseSec = heldW === null ? 0 : Math.max(0, elapsedSec - heldAtSec);
    heldW = Math.min(targetW, from + ERG_RISE_W_PER_SEC * riseSec);
    heldAtSec = elapsedSec;
    trainer.sendErgTarget(Math.round(heldW * ergResumeFactor(elapsedSec - session.ergResumeSec)));
  };

  /** Every frame. A real rider needs a moment to clip in, and must never be moved by watts nobody pushes. */
  const hold = (hasEnded: boolean) => {
    // The results come a few seconds after the line, and nobody should climb or hold watts until then
    if (hasEnded && !hasReleased) {
      hasReleased = true;
      trainer.sendSimGrade(0, 100, { immediate: true });
    }
    if (!useVirtualRef.current && !hasEnded) {
      if (trainer.powerW >= 25) hasPedalled = true;
      const next: TrainerHold =
        trainer.link !== 'connected'
          ? 'lost'
          : !startBox.active && !hasPedalled && trainer.powerW < 25
          ? 'pedal'
          : null;
      if (next === null && !startBox.active) hasPedalled = true;
      if (next !== holdRef.current) {
        holdRef.current = next;
        setHold(next);
      }
      if (next !== null || pausedRef.current) {
        if (
          (mode === 'workout' && ergFollowRef.current && session.lastActiveIvMode !== 'free' && session.lastTargetErgWatts > 0) ||
          (mode === 'calibration' && !session.lastSelfPaced && session.lastTargetErgWatts > 0)
        ) {
          trainer.sendErgTarget(Math.min(90, session.lastTargetErgWatts));
        } else {
          trainer.sendSimGrade(0, 100);
        }
      }
    } else if (holdRef.current !== null) {
      holdRef.current = null;
      setHold(null);
    }
  };

  /** Every physics step. `selfPacedKind` is the block of the power test that the rider paces alone, else null. */
  const load = (player: LiveRiderSimState, targetErgWatts: number, activeIvMode: 'erg' | 'free', selfPacedKind: PowerTestPhase['kind'] | null) => {
    if (!useVirtualRef.current && trainer.hasControlPoint) {
      if (mode === 'race' || isFreeRide) {
        spline.sampleAtDistanceInto(player.distanceM, roadScratch);
        const windRad = (windStage.windDirectionDeg * Math.PI) / 180;
        const headwindMs = windStage.windSpeedMs * Math.cos(roadScratch.headingRad - windRad);
        trainer.sendSimGrade(player.gradePct, trainerDifficultyRef.current, {
          crr: player.surface === 'cobbles' ? 0.0115 : crr,
          draftFactor: player.draftFactor,
          headwindMs,
          immediate: session.justResumedBle,
        });
        session.justResumedBle = false;
      } else if (mode === 'workout') {
        const isErg = activeIvMode !== 'free' && ergFollowRef.current && targetErgWatts > 0;
        if (!isErg) heldW = null;
        if (activeIvMode === 'free') {
          trainer.sendSimGrade(2.5, 100, { immediate: session.justResumedBle });
        } else if (isErg) {
          sendErg(targetErgWatts);
        } else {
          trainer.sendSimGrade(0.8, 100, { immediate: session.justResumedBle });
        }
        session.justResumedBle = false;
      } else if (selfPacedKind) {
        trainer.sendSimGrade(selfPacedKind === 'sprint' ? 2.5 : 1.5, 100, {
          immediate: session.justResumedBle,
        });
        session.justResumedBle = false;
      } else if (targetErgWatts > 0) {
        sendErg(targetErgWatts);
      }
    }
  };

  return { hold, load };
}
