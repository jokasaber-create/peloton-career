/** Speaks the coach's lines with the voice that is built into the device. Silent where there is no English voice. */
const KEY = 'peloton-coach-voice';
/** Best first: the ones that sound like a person. */
const PREFERRED = [/natural/i, /ryan|thomas|william|guy/i, /google uk english male/i, /daniel|arthur|oliver|james/i, /google uk/i, /google us/i];
const LOW_PRIORITY_SPACING_MS = 9000;
const SHELF_MS = 5000;
const ANNOUNCER_SHELF_MS = 3000;

export function isCoachVoiceOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export function setCoachVoiceOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    // Not remembered then
  }
}

export function pickVoice<T extends { name: string; lang: string }>(voices: readonly T[]): T | null {
  const score = (v: T) => {
    const rank = PREFERRED.findIndex((re) => re.test(v.name));
    return (rank < 0 ? 0 : (PREFERRED.length - rank) * 10) + (/^en[-_]GB/i.test(v.lang) ? 6 : /^en[-_](US|AU|IE)/i.test(v.lang) ? 3 : 0);
  };
  return voices.filter((v) => /^en/i.test(v.lang)).reduce<T | null>((best, v) => (!best || score(v) > score(best) ? v : best), null);
}

/** Voices that sound like a person too, for the speaker at the finish: devices also carry joke voices. */
const ALSO_GOOD = /female|samantha|karen|moira|tessa|zira|hazel|susan|aria|jenny|sonia|libby/i;

/** A second voice for the finish speaker, or null when the coach has the only good one. */
export function pickSecondVoice<T extends { name: string; lang: string }>(voices: readonly T[], coach: T): T | null {
  return pickVoice(voices.filter((v) => v.name !== coach.name && (ALSO_GOOD.test(v.name) || PREFERRED.some((re) => re.test(v.name)))));
}

interface Line {
  text: string;
  priority: number;
  atMs: number;
  isAnnouncer?: boolean;
}

export class CoachSpeaker {
  enabled = isCoachVoiceOn();
  muted = false;
  private readonly synth: SpeechSynthesis | null = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
  private speaking: Line | null = null;
  private waiting: Line | null = null;
  private readonly announcements: Line[] = [];
  // Kept, or some browsers drop the utterance before it has ended
  private utterance: SpeechSynthesisUtterance | null = null;
  private lastEndMs = -Infinity;
  private watchdog = 0;
  private readonly recent: string[] = [];

  constructor(private readonly onTalk: (isTalking: boolean) => void) {
    this.synth?.getVoices(); // starts loading them where they come late
  }

  /** Priority 1 is small talk, 3 a race event, 5 now or never. `canRepeat` is for lines that are news every time, such as the next block. */
  say(text: string | null, priority = 2, canRepeat = false) {
    if (!text || !this.synth || !this.enabled || this.muted) return;
    const now = performance.now();
    if (!canRepeat && priority < 4 && this.recent.includes(text)) return;
    const line = { text, priority, atMs: now };
    if (this.speaking) {
      if (priority >= 4 && priority > this.speaking.priority) {
        this.stop();
        this.start(line);
      } else if (!this.waiting || priority >= this.waiting.priority || now - this.waiting.atMs > SHELF_MS) {
        this.waiting = line;
      }
      return;
    }
    if (priority < 3 && now - this.lastEndMs < LOW_PRIORITY_SPACING_MS) return;
    this.start(line);
  }

  /** The speaker at the finish. The coach goes first; a line that comes too late is left out. */
  announce(text: string) {
    if (!this.synth || !this.enabled || this.muted) return;
    const line = { text, priority: 2, atMs: performance.now(), isAnnouncer: true };
    if (this.speaking) this.announcements.push(line);
    else this.start(line);
  }

  private nextLine(now: number): Line | null {
    const coach = this.waiting;
    this.waiting = null;
    if (coach && now - coach.atMs < SHELF_MS) return coach;
    let line = this.announcements.shift();
    while (line && now - line.atMs > ANNOUNCER_SHELF_MS) line = this.announcements.shift();
    return line ?? null;
  }

  stop() {
    window.clearTimeout(this.watchdog);
    this.announcements.length = 0;
    this.waiting = null;
    this.utterance = null;
    if (this.speaking) {
      this.speaking = null;
      this.onTalk(false);
    }
    this.synth?.cancel();
  }

  private start(line: Line) {
    const voices = this.synth!.getVoices();
    const coach = pickVoice(voices);
    if (!coach) return;
    const second = line.isAnnouncer ? pickSecondVoice(voices, coach) : null;
    const voice = second ?? coach;
    const u = new SpeechSynthesisUtterance(line.text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = line.isAnnouncer ? 1 : line.priority >= 4 ? 1.2 : 1.08;
    u.pitch = line.isAnnouncer ? (second ? 1 : 0.8) : line.priority >= 4 ? 1.05 : 0.95;
    u.volume = line.isAnnouncer ? 0.7 : 1;
    const done = () => {
      if (this.utterance !== u) return;
      window.clearTimeout(this.watchdog);
      this.utterance = null;
      this.speaking = null;
      const now = performance.now();
      if (!line.isAnnouncer) this.lastEndMs = now;
      const next = this.nextLine(now);
      if (next) this.start(next);
      else this.onTalk(false);
    };
    u.onend = done;
    u.onerror = done;
    this.speaking = line;
    this.utterance = u;
    if (!line.isAnnouncer) this.recent.push(line.text);
    if (this.recent.length > 6) this.recent.shift();
    this.onTalk(true);
    this.synth!.speak(u);
    this.watchdog = window.setTimeout(done, 4000 + line.text.length * 110);
  }
}
