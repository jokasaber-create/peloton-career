/**
 * Virtual Trainer Simulator for testing and riding without a BLE smart trainer.
 * Supports smooth zone selection, watt stepping, 6-second sprint burst, and steering.
 */
export class VirtualTrainerState {
  targetWatts = 240;
  currentWatts = 240;
  ergFollow = false;
  ergWatts = 200;
  sprintTimerSec = 0;
  lateralSteer = 0;
  pointerSteer = 0;
  private keys = new Set<string>();

  onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    this.keys.add(k);
    if (k === 'arrowup' || k === 'w') {
      this.ergFollow = false;
      this.targetWatts = Math.min(1600, this.targetWatts + 20);
    } else if (k === 'arrowdown' || k === 's') {
      this.ergFollow = false;
      this.targetWatts = Math.max(0, this.targetWatts - 20);
    } else if (k === ' ') {
      this.sprintTimerSec = 6.0;
    }
  };

  onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };

  triggerSprint(durationSec = 6.0) {
    this.sprintTimerSec = durationSec;
  }

  setWatts(w: number) {
    this.ergFollow = false;
    this.targetWatts = Math.max(0, Math.min(1800, Math.round(w)));
  }

  setPointerSteer(dir: number) {
    this.pointerSteer = dir;
    if (dir !== 0) {
      this.lateralSteer = dir;
    } else {
      let steer = 0;
      if (this.keys.has('a') || this.keys.has('arrowleft')) steer -= 1;
      if (this.keys.has('d') || this.keys.has('arrowright')) steer += 1;
      this.lateralSteer = steer;
    }
  }

  step(dtSec: number, ftp: number, peak6s: number) {
    let steer = this.pointerSteer;
    if (steer === 0) {
      if (this.keys.has('a') || this.keys.has('arrowleft')) steer -= 1;
      if (this.keys.has('d') || this.keys.has('arrowright')) steer += 1;
    }
    this.lateralSteer = steer;

    let desired = this.ergFollow ? this.ergWatts : this.targetWatts;
    if (this.sprintTimerSec > 0) {
      this.sprintTimerSec = Math.max(0, this.sprintTimerSec - dtSec);
      desired = Math.max(desired, peak6s * 0.96);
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
