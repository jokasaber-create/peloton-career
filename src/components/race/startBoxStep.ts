import { RefObject } from 'react';
import { CourseSpline } from '../../engine/CourseSpline';
import { GapClock } from '../../engine/gapClock';
import { PelotonStepContext } from '../../engine/pelotonAI';
import { StartBoxBriefing, StartBoxState, START_BOX_ROLLOUT_MS, stepStartBox } from '../../engine/startBox';
import { BleTrainerManager } from '../../hardware/bleTrainer';
import { VirtualTrainerState } from '../../hardware/virtualTrainer';
import { AudioEngine } from '../../renderer/AudioEngine';
import { CareerState, LiveRiderSimState } from '../../types/game';
import { RaceRadio } from './raceRadio';
import { RaceSession } from './raceSession';

interface StartBoxDeps {
  session: RaceSession;
  startBox: StartBoxState;
  brief: StartBoxBriefing;
  radio: Pick<RaceRadio, 'say' | 'showToast'>;
  audio: Pick<AudioEngine, 'playRadio' | 'playCountdownTick' | 'playBeep'>;
  trainer: Pick<BleTrainerManager, 'powerW' | 'cadenceRpm' | 'steerInput' | 'sendSimGrade'>;
  virtual: VirtualTrainerState;
  useVirtualRef: RefObject<boolean>;
  controlsDisabledRef: RefObject<boolean>;
  calibration: CareerState['calibration'];
  spline: CourseSpline;
  activeRiders: LiveRiderSimState[];
  /** Gets the new gap clock at the flag drop. */
  stepContext: PelotonStepContext;
}

/** The rolling start: the field spins along behind the car while the coach talks, until the flag drops. */
export function createStartBoxStep({ session, startBox, brief, radio, audio, trainer, virtual, useVirtualRef, controlsDisabledRef, calibration, spline, activeRiders, stepContext }: StartBoxDeps) {
  const { say, showToast } = radio;
  let lastGradeSec = -1;
  const front = activeRiders.reduce((a, r) => (r.distanceM > a.distanceM ? r : a), activeRiders[0]);
  const raceSpeedMs = front.speedMs;
  return (player: LiveRiderSimState, dtSec: number) => {
    const sb = stepStartBox(startBox, dtSec);
    let rawWatts = 0;
    let cadenceRpm = 0;
    const bleSteer = controlsDisabledRef.current ? 0 : trainer.steerInput;
    let steer = 0;
    if (!useVirtualRef.current) {
      rawWatts = trainer.powerW;
      cadenceRpm = trainer.cadenceRpm;
      steer = bleSteer !== 0 ? bleSteer : virtual.lateralSteer;
      if (Math.floor(startBox.leftSec) !== lastGradeSec) {
        lastGradeSec = Math.floor(startBox.leftSec);
        trainer.sendSimGrade(0, 100);
      }
    } else {
      const vs = virtual.step(dtSec, calibration.ftp, calibration.power6s);
      rawWatts = vs.powerW;
      cadenceRpm = vs.cadenceRpm;
      steer = bleSteer !== 0 ? bleSteer : vs.lateralSteer;
    }
    session.lastRawWatts = rawWatts;
    player.powerW = rawWatts;
    player.cadenceRpm = cadenceRpm;
    const spinRpm = cadenceRpm > 5 ? cadenceRpm : rawWatts > 15 ? Math.min(95, 55 + rawWatts * 0.12) : 0;
    const rollDeltaM = START_BOX_ROLLOUT_MS * dtSec;
    const maxRollDistM = Math.max(0, spline.totalLengthM - 100);
    player.prevDistanceM = player.distanceM;
    player.distanceM = Math.min(maxRollDistM, player.distanceM + rollDeltaM);
    player.speedMs = rawWatts > 15 ? 5.5 : 3.5;
    player.prevCrankAngleRad = player.crankAngleRad;
    player.crankAngleRad = (player.crankAngleRad + ((spinRpm / 60) * Math.PI * 2) * dtSec) % (Math.PI * 2);
    player.prevLateralOffsetM = player.lateralOffsetM;
    player.lateralOffsetM = Math.max(-3.2, Math.min(3.2, player.lateralOffsetM + steer * 1.8 * dtSec));
    const aiCrankStep = ((75 / 60) * Math.PI * 2) * dtSec;
    for (let ri = 0; ri < activeRiders.length; ri++) {
      const ar = activeRiders[ri];
      if (ar.isPlayer) continue;
      ar.prevDistanceM = ar.distanceM;
      ar.distanceM = Math.min(maxRollDistM, ar.distanceM + rollDeltaM);
      ar.speedMs = 5.5;
      ar.prevCrankAngleRad = ar.crankAngleRad;
      ar.crankAngleRad = (ar.crankAngleRad + aiCrankStep) % (Math.PI * 2);
    }
    if (sb.triggerIntro) {
      session.startBoxRadioLine = brief.intro;
      say(brief.intro, 4, true);
      audio.playRadio('info');
    }
    if (sb.countdownBeep !== null) audio.playCountdownTick(false);
    if (sb.flagDropped) {
      session.hasBriefed = true;
      // The field rolled out before the flag, so the passage times start from here. Not at the slow speed of the
      // roll-out: that would nearly double the lead of a break
      session.gapClock = new GapClock(activeRiders, spline.totalLengthM, raceSpeedMs);
      stepContext.gapClock = session.gapClock;
      audio.playCountdownTick(true);
      audio.playBeep(980, 0.35, 0.28);
      say('Flag is down! Racing!', 5, true);
      showToast('THE RACE IS ON', 'good', 2);
    }
  };
}
