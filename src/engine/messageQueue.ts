export type MessageTone = 'radio' | 'race' | 'alert' | 'good';

export interface RaceMessage {
  text: string;
  tone: MessageTone;
  /** Higher goes first and may cut a lower one short. */
  priority: number;
  /** Not worth showing any more after this many seconds in the queue. */
  shelfSec: number;
  /** On screen for this long. Left out for the usual time. */
  showSec?: number;
}

const SHOW_SEC = 3.6;
const MIN_SHOW_SEC = 1.8;
const MAX_WAITING = 4;

/** One message on screen at a time; the others wait their turn instead of wiping it out. */
export class MessageQueue {
  private readonly waiting: Array<RaceMessage & { addedSec: number }> = [];
  private current: RaceMessage | null = null;
  private sinceSec = 0;

  push(text: string, tone: MessageTone, nowSec: number, priority = 1, shelfSec = 8, showSec?: number) {
    if (this.current?.text === text || this.waiting.some((m) => m.text === text)) return;
    this.waiting.push({ text, tone, priority, shelfSec, showSec, addedSec: nowSec });
    this.waiting.sort((a, b) => b.priority - a.priority || a.addedSec - b.addedSec);
    if (this.waiting.length > MAX_WAITING) this.waiting.length = MAX_WAITING;
  }

  /** The message to show now. Returns the same object until it changes. */
  update(nowSec: number): RaceMessage | null {
    for (let i = this.waiting.length - 1; i >= 0; i--) {
      if (nowSec - this.waiting[i].addedSec > this.waiting[i].shelfSec) this.waiting.splice(i, 1);
    }
    const next = this.waiting[0];
    if (this.current) {
      const shownSec = nowSec - this.sinceSec;
      const { showSec = SHOW_SEC } = this.current;
      const isDone = shownSec >= showSec || (next && (shownSec >= Math.min(MIN_SHOW_SEC * (showSec / SHOW_SEC), showSec) || next.priority > this.current.priority));
      if (!isDone) return this.current;
      this.current = null;
    }
    if (next) {
      this.waiting.shift();
      this.current = next;
      this.sinceSec = nowSec;
    }
    return this.current;
  }
}
