import { createPowerTestMoment, POWER_TEST_PHASES, PowerTestRecorder, powerTestResult, readPowerTest } from '../../engine/powerTest';
import { CareerState } from '../../types/game';
import { HudState } from './hudState';

const hudTestMoment = createPowerTestMoment();

/** The card of the power test: the block going on, the next one and what has been measured. */
export function readPowerTestInfo(powerTest: PowerTestRecorder, calibration: CareerState['calibration'], elapsedSec: number): HudState['calInfo'] {
  const { idx, phase, leftSec, countdown } = readPowerTest(elapsedSec, hudTestMoment);
  const ptRes = powerTestResult(powerTest, calibration);
  return {
    label: phase.label,
    kind: phase.kind,
    cue: phase.cue,
    leftSec,
    phaseIdx: idx,
    phaseCount: POWER_TEST_PHASES.length,
    countdown,
    nextLabel: POWER_TEST_PHASES[idx + 1]?.label ?? '',
    nextSec: POWER_TEST_PHASES[idx + 1]?.durationSec ?? 0,
    peak6s: Math.round(powerTest.peak6sW),
    blockAvgW: Math.round(powerTest.blockAvgW),
    blockSec: powerTest.blockSec,
    targetWatts: Math.round(calibration.ftp * phase.targetPct),
    finishText: elapsedSec >= 45 ? ptRes.buttonText : null,
    canSave: ptRes.calibration !== null,
  };
}
