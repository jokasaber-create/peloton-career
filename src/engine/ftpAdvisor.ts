import { CareerState, RaceResultRecord, RaceStory, RiderCalibration, StageDefinition } from '../types/game';
import { buildCalibrationFromFtp } from './physiology';

export interface FtpAdvice {
  direction: 'up' | 'down';
  currentFtp: number;
  suggestedFtp: number;
  calibration: RiderCalibration;
  headline: string;
  reason: string;
  ctaLabel: string;
}

const isRoughResult = (rec: RaceResultRecord) =>
  rec.totalRiders > 0 && rec.position > Math.ceil(rec.totalRiders * 0.65) && rec.gapSec >= 35;

/**
 * Post-race FTP advisor: suggests raising FTP after a genuine BLE breakthrough,
 * or gently easing FTP after a hard dropped effort or two consecutive rough finishes.
 */
export function adviseFtpAdjustment(params: {
  career: CareerState;
  stage: StageDefinition;
  record: RaceResultRecord;
  ride?: RaceStory;
  isBle: boolean;
  isExhibition: boolean;
}): FtpAdvice | null {
  const { career, stage, record, ride, isBle, isExhibition } = params;
  const currentFtp = career.calibration.ftp;

  // Raise suggestion on real trainer breakthroughs
  if (isBle && ride) {
    let raisedFtp: number | null = null;
    let reason = '';
    if (ride.best20mSec >= 1199 && Math.round(ride.best20mW * 0.95) >= currentFtp + 5) {
      raisedFtp = Math.round(ride.best20mW * 0.95);
      reason = `Your best 20 minutes (${Math.round(ride.best20mW)} W) points to a higher FTP (${currentFtp} → ${raisedFtp} W).`;
    } else if (record.timeSec >= 900 && record.avgWatts >= currentFtp * 1.04) {
      raisedFtp = Math.round(record.avgWatts / 5) * 5;
      reason = `You averaged ${Math.round(record.avgWatts)} W for over 15 minutes, well above your current ${currentFtp} W FTP.`;
    }
    if (raisedFtp !== null && raisedFtp > currentFtp) {
      return {
        direction: 'up',
        currentFtp,
        suggestedFtp: raisedFtp,
        calibration: buildCalibrationFromFtp(raisedFtp, career.calibration.weightKg, career.calibration),
        headline: 'Stronger than your profile suggests',
        reason,
        ctaLabel: `Raise FTP to ${raisedFtp} W`,
      };
    }
  }

  // Lower suggestion after hard dropped road race or two consecutive tough finishes
  if (!isExhibition && stage.format === 'road' && currentFtp > 85) {
    const hardDropped =
      record.gapSec >= 45 &&
      record.position > Math.ceil(record.totalRiders * 0.65) &&
      record.avgWatts >= currentFtp * 0.78;

    const priorRace = career.history.find((r) => r.id !== record.id);
    const twoRoughInRow = isRoughResult(record) && Boolean(priorRace && isRoughResult(priorRace));

    if (hardDropped || twoRoughInRow) {
      const mult = hardDropped ? 0.95 : 0.94;
      const suggestedFtp = Math.max(80, Math.round((currentFtp * mult) / 5) * 5);
      if (suggestedFtp < currentFtp) {
        return {
          direction: 'down',
          currentFtp,
          suggestedFtp,
          calibration: buildCalibrationFromFtp(suggestedFtp, career.calibration.weightKg, career.calibration),
          headline: 'Want to ease your FTP slightly?',
          reason: hardDropped
            ? `You pushed ${Math.round(record.avgWatts)} W and still lost ${Math.round(record.gapSec)}s to the bunch. Lowering FTP from ${currentFtp} to ${suggestedFtp} W will keep races closer and more fun.`
            : `After two tough races in a row, trimming FTP from ${currentFtp} to ${suggestedFtp} W will dial the field closer to your current legs.`,
          ctaLabel: `Lower FTP to ${suggestedFtp} W`,
        };
      }
    }
  }

  return null;
}
