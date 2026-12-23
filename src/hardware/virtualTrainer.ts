const SPRINT_FULL_SEC = 6;
const SPRINT_END_SEC = 18;

/** Share of the sprint watts `sec` after the jump: full for 6 s, 80% at 10 s, 60% at 15 s, then easing out. */
function sprintFade(sec: number): number {
  if (sec <= SPRINT_FULL_SEC) return 1;
  if (sec <= 10) return 1 - 0.05 * (sec - SPRINT_FULL_SEC);
  if (sec <= 15) return 0.8 - 0.04 * (sec - 10);
  return Math.max(0, 0.6 * (1 - (sec - 15) / (SPRINT_END_SEC - 15)));
}

/**
 * Virtual Trainer Simulator for testing and riding without a BLE smart trainer.
 * Supports smooth zone selection, watt stepping, a 6-second sprint that fades like real legs, and steering.
 */
export class VirtualTrainerState {
  targetWatts = 240;
  currentWatts = 240;
  ergFollow = false;
  ergWatts = 200;
  /** Seconds left of the sprint, fade included. */
  sprintTimerSec = 0;
  lateralSteer = 0;
  pointerSteer = 0;
  private keys = new Set<string>();

  private syncLateralSteer() {
    let steer = this.pointerSteer;
    if (steer === 0) {
      if (this.keys.has('a') || this.keys.has('arrowleft')) steer -= 1;
      if (this.keys.has('d') || this.keys.has('arrowright')) steer += 1;
    }
    this.lateralSteer = steer;
  }

  clearInputs() {
    this.keys.clear();
    this.pointerSteer = 0;
    this.lateralSteer = 0;
  }

  onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    this.keys.add(k);
    this.syncLateralSteer();
    if (k === 'arrowup' || k === 'w') {
      this.ergFollow = false;
      this.targetWatts = Math.min(1600, this.targetWatts + 20);
    } else if (k === 'arrowdown' || k === 's') {
      this.ergFollow = false;
      this.targetWatts = Math.max(0, this.targetWatts - 20);
    } else if (k === ' ') {
      // A held key repeats, and must not keep a sprint at full power for ever
      if (!e.repeat) this.triggerSprint();
    }
  };

  onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
    this.syncLateralSteer();
  };

  /** Starts a sprint. A new one can only follow once the current effort has faded out. */
  triggerSprint() {
    if (this.sprintTimerSec <= 0) this.sprintTimerSec = SPRINT_END_SEC;
  }

  setWatts(w: number) {
    this.ergFollow = false;
    this.sprintTimerSec = 0;
    this.targetWatts = Math.max(0, Math.min(1800, Math.round(w)));
  }

  setPointerSteer(dir: number) {
    this.pointerSteer = dir;
    this.syncLateralSteer();
  }

  step(dtSec: number, ftp: number, peak6s: number) {
    this.syncLateralSteer();

    let desired = this.ergFollow ? this.ergWatts : this.targetWatts;
    if (this.sprintTimerSec > 0) {
      this.sprintTimerSec = Math.max(0, this.sprintTimerSec - dtSec);
      desired = Math.max(desired, peak6s * 0.96 * sprintFade(SPRINT_END_SEC - this.sprintTimerSec));
    }
    this.currentWatts += (desired - this.currentWatts) * Math.min(1, dtSec * 6.5);
    return {
      powerW: Math.round(this.currentWatts),
      cadenceRpm:
        this.currentWatts < 15
          ? 0
          : Math.round(78 + Math.min(38, (this.currentWatts / Math.max(1, ftp)) * 22)),
      lateralSteer: this.lateralSteer,
      sprinting: this.sprintTimerSec > 0,
    };
  }
}
