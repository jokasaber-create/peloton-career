/** Speaks the coach's lines with the voice that is built into the device. Silent where there is no English voice. */
const KEY = 'peloton-coach-voice';
/** Best first: the ones that sound like a person. */
const PREFERRED = [/natural/i, /ryan|thomas|william|guy/i, /google uk english male/i, /daniel|arthur|oliver|james/i, /google uk/i, /google us/i];
const LOW_PRIORITY_SPACING_MS = 9000;
const SHELF_MS = 5000;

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

interface Line {
  text: string;
  priority: number;
  atMs: number;
}

export class CoachSpeaker {
  enabled = isCoachVoiceOn();
  muted = false;
  private readonly synth: SpeechSynthesis | null = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
  private speaking: Line | null = null;
  private waiting: Line | null = null;
  // Kept, or some browsers drop the utterance before it has ended
  private utterance: SpeechSynthesisUtterance | null = null;
  private lastEndMs = -Infinity;
  private watchdog = 0;
  private readonly recent: string[] = [];

  constructor(private readonly onTalk: (isTalking: boolean) => void) {
    this.synth?.getVoices(); // starts loading them where they come late
  }

  /** Priority 1 is small talk, 3 a race event, 5 now or never. */
  say(text: string | null, priority = 2) {
    if (!text || !this.synth || !this.enabled || this.muted) return;
    const now = performance.now();
    if (this.recent.includes(text) && priority < 4) return;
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

  stop() {
    window.clearTimeout(this.watchdog);
    this.waiting = null;
    this.utterance = null;
    if (this.speaking) {
      this.speaking = null;
      this.onTalk(false);
    }
    this.synth?.cancel();
  }

  private start(line: Line) {
    const voice = pickVoice(this.synth!.getVoices());
    if (!voice) return;
    const u = new SpeechSynthesisUtterance(line.text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = line.priority >= 4 ? 1.2 : 1.08;
    u.pitch = line.priority >= 4 ? 1.05 : 0.95;
    u.volume = 1;
    const done = () => {
      if (this.utterance !== u) return;
      window.clearTimeout(this.watchdog);
      this.utterance = null;
      this.speaking = null;
      this.lastEndMs = performance.now();
      const next = this.waiting;
      this.waiting = null;
      if (next && this.lastEndMs - next.atMs < SHELF_MS) this.start(next);
      else this.onTalk(false);
    };
    u.onend = done;
    u.onerror = done;
    this.speaking = line;
    this.utterance = u;
    this.recent.push(line.text);
    if (this.recent.length > 6) this.recent.shift();
    this.onTalk(true);
    this.synth!.speak(u);
    this.watchdog = window.setTimeout(done, 4000 + line.text.length * 110);
  }
}
