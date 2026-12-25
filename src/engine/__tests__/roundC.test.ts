import { describe, expect, it } from 'vitest';
import { LiveRiderSimState, RaceStory } from '../../types/game';
import { ttPacingMult } from '../startList';
import { createNextActionInput, pickNextAction } from '../raceHud';
import { createReaderInput, isAttackOutOfReach, RaceReader, ReaderInput } from '../raceReader';
import { buildRideReport } from '../raceStory';
import { coachRead, spokenTtPlace } from '../coachVoice';
import { createWheelState, updateWheel, wheelDetail } from '../sprintCoach';
import { sectorText, TtDuel } from '../ttDuel';

const quiet = (o: Partial<ReaderInput> = {}): ReaderInput => ({
  ...createReaderInput(), leftM: 6000, playerM: 1000, isQuiet: true, hasFollower: true, isInFrontHalf: true, draft: 0.3, draftSavedW: 88, powerW: 260, easeW: 215, place: 14, ...o,
});
/** Runs the reader at 6 Hz and lists what it said and when the cue was up. */
function listen(reader: RaceReader, fromSec: number, toSec: number, at: (t: number) => Partial<ReaderInput>) {
  const lines: Array<{ t: number; text: string }> = [];
  let cueSec = 0;
  let cues = 0;
  let wasOn = false;
  for (let k = 0; fromSec + k / 6 < toSec; k++) {
    const t = fromSec + k / 6;
    const i = quiet({ nowSec: t, ...at(t) });
    const cue = reader.windCue(i);
    if (cue) cueSec += 1 / 6;
    if (cue && !wasOn) cues++;
    wasOn = cue !== null;
    const read = reader.read(i);
    if (read) lines.push({ t, text: coachRead(read).spoken });
  }
  return { lines, cueSec, cues };
}

describe('reading the bunch', () => {
  it('asks the player to let someone through, briefly and at most once a minute', () => {
    const wind = () => ({ draft: 0.03 });
    expect(new RaceReader([]).windCue(quiet({ draft: 0.03 }))).toBeNull();
    const long = listen(new RaceReader([]), 0, 85, wind);
    expect(long.cues).toBe(2);
    expect(long.cueSec / long.cues).toBeLessThan(10.5);
    expect(listen(new RaceReader([]), 0, 20, (t) => ({ draft: t < 8 ? 0.03 : 0.25 })).cueSec).toBeLessThan(2.5);
    for (const off of [{ isWorking: true }, { isQuiet: false }, { leftM: 1400 }, { hasFollower: false }, { powerW: 200 }]) {
      expect(listen(new RaceReader([]), 0, 30, () => ({ ...wind(), ...off })).cues).toBe(0);
    }
  });

  it('says one true thing after 75 quiet seconds, never the same kind twice running', () => {
    const sheltered = listen(new RaceReader([]), 0, 300, () => ({}));
    expect(sheltered.lines).toEqual([{ t: expect.closeTo(75, 0), text: 'Good position. You are saving about 90 watts there.' }]);
    // 14 s in the wind of the last minute is too much for praise
    expect(listen(new RaceReader([]), 0, 90, (t) => ({ draft: t % 60 > 40 ? 0.05 : 0.3 })).lines).toEqual([]);

    const gap = listen(new RaceReader([]), 0, 100, (t) => ({ draft: 0.15, breakGapSec: 24 - t / 7.5 }));
    expect(gap.lines.map((l) => l.text)).toEqual(['The break is losing time. 14 seconds now.']);
    expect(listen(new RaceReader([]), 0, 100, () => ({ draft: 0.15, breakGapSec: 24 })).lines).toEqual([]);

    const reader = new RaceReader([{ kind: 'sprint', label: 'Harbor Sprint', atM: 2200 }]);
    expect(listen(reader, 0, 80, () => ({ draft: 0.15 })).lines[0].text).toBe('Harbor Sprint in 1.2 kilometres. Be near the front.');
    expect(listen(new RaceReader([]), 0, 100, () => ({ isQuiet: false })).lines).toEqual([]);
  });

  it('starts the silence over at every other message', () => {
    const reader = new RaceReader([]);
    listen(reader, 0, 60, () => ({}));
    reader.noteMessage(60);
    expect(listen(reader, 60, 134, () => ({})).lines).toEqual([]);
    expect(listen(reader, 134, 137, () => ({})).lines).toHaveLength(1);
  });

  it('keeps attacks out of sight from a dropped rider', () => {
    expect([isAttackOutOfReach(true, 1240), isAttackOutOfReach(true, 200), isAttackOutOfReach(false, 1240)]).toEqual([true, false, false]);
  });
});

const rider = (id: string, o: Partial<LiveRiderSimState> = {}) =>
  ({ id, name: `Test ${id}`, isPlayer: id === 'Me', distanceM: 0, lateralOffsetM: 0, speedMs: 12, gapToLeaderSec: 0, position: 1, finished: false, finishTimeSec: 0, ratings: { sprint: 60 }, ...o }) as LiveRiderSimState;

describe('time trial duel', () => {
  it('paces a rival unevenly without giving time away', () => {
    for (const p of [-1, 0, 1] as const) {
      const mean = Array.from({ length: 1000 }, (_, i) => ttPacingMult(p, (i + 0.5) / 1000)).reduce((a, b) => a + b) / 1000;
      expect(mean).toBeCloseTo(1, 6);
      expect(ttPacingMult(p, 0.1)).toBeCloseTo(1 + p * 0.025, 6);
    }
  });

  it('times the sectors of the whole field, also of a slower starter who is still on the road', () => {
    const [me, fast, late] = [rider('Me'), rider('Fast'), rider('Late')];
    const duel = new TtDuel([me, fast, late], 6000, [2100]);
    const got = [];
    for (let k = 1; !me.finished; k++) {
      const t = k / 10;
      const step = (r: LiveRiderSimState, v: number) => {
        r.speedMs = v;
        r.distanceM = Math.min(6000, r.distanceM + v / 10);
        if (r.distanceM >= 6000 && !r.finished) Object.assign(r, { finished: true, finishTimeSec: t });
      };
      step(me, 10);
      step(fast, 10.5);
      step(late, late.distanceM < 1000 ? 9.7 : 10.2); // slow first sector, faster than the player after it
      duel.tick(t);
      for (let s = duel.takeSector(); s; s = duel.takeSector()) got.push(s);
    }
    expect(got.map((s) => [s.sector, s.place])).toEqual([[1, 2], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3]]);
    expect(got[1].gapSec).toBeCloseTo(4.8, 1);
    expect(got.map((s) => s.isQuiet)).toEqual([false, true, false, false, false, true]);
    expect(sectorText(got[2])).toBe('SECTOR 3: 3rd fastest · +4.8s');
  });

  it('names the men around the player and holds the names for five seconds', () => {
    const riders = [rider('Bjerg', { position: 5, gapToLeaderSec: 7.6 }), rider('Me', { position: 6, gapToLeaderSec: 10 }), rider('Skov', { position: 7, gapToLeaderSec: 10.8 })];
    const duel = new TtDuel(riders, 6000, []);
    duel.tick(30);
    expect(duel.pill(riders[1])).toMatchObject({ lead: 'P6', detail: '2.4s to Bjerg · 0.8s ahead of Skov' });
    Object.assign(riders[1], { position: 5, gapToLeaderSec: 7.4 });
    riders[0].position = 6;
    duel.tick(32);
    expect(duel.pill(riders[1]).detail).toBe('0.2s ahead of Bjerg · 3.4s ahead of Skov');
    duel.tick(36);
    expect(duel.pill(riders[1]).detail).toBe('0.2s ahead of Bjerg');
  });

  it('tells a place that holds, at most every 45 s', () => {
    const duel = new TtDuel([rider('Me')], 6000, []);
    const news: string[] = [];
    for (let t = 20; t < 140; t += 0.5) {
      duel.tick(t);
      const n = duel.takePlaceNews(t < 40 ? 6 : t < 43 ? 5 : t < 50 ? 6 : t < 70 ? 5 : 4);
      if (n) news.push(`${t} ${spokenTtPlace(n.place, n.isUp)}`);
    }
    expect(news).toEqual(['55 You are up to fifth. Keep it smooth.', '100 You are up to fourth. Keep it smooth.']);
  });
});

describe('choosing a wheel', () => {
  const field = () => [
    rider('Me', { distanceM: 100 }),
    rider('Andersen', { distanceM: 118, lateralOffsetM: -2, ratings: { sprint: 80 } as never }),
    rider('Near', { distanceM: 106, ratings: { sprint: 90 } as never }),
    rider('Jens', { distanceM: 110, ratings: { sprint: 70 } as never }),
  ];
  const isTrain = (i: number) => i === 1;
  const never = () => false;

  it('prefers the sprinter of a train, keeps him, and changes at most twice', () => {
    const r = field();
    const s = createWheelState();
    expect(updateWheel(s, r, r[0], isTrain, never, true, 0)).toBe(true);
    expect(r[s.target].name).toBe('Test Andersen');
    r[1].distanceM = 128; // out of reach for a first choice, still kept
    expect(updateWheel(s, r, r[0], isTrain, never, true, 1)).toBe(false);
    expect(s.target).toBe(1);
    r[1].distanceM = 131;
    updateWheel(s, r, r[0], isTrain, never, true, 2);
    expect(s.target).toBe(-1);
    updateWheel(s, r, r[0], isTrain, never, true, 9);
    expect(s.target).toBe(2);
    r[2].isSpent = true;
    updateWheel(s, r, r[0], isTrain, never, true, 10);
    updateWheel(s, r, r[0], isTrain, never, true, 17);
    expect(s.target).toBe(3);
    r[3].distanceM = 90;
    for (let t = 18; t < 40; t++) updateWheel(s, r, r[0], () => true, never, true, t);
    expect([s.target, s.picks]).toEqual([-1, 3]);
  });

  it('says whose wheel, where it is and when he is on it, and gives way to GO', () => {
    const r = field();
    const s = createWheelState();
    updateWheel(s, r, r[0], isTrain, never, true, 0);
    const cue = (o = {}) => pickNextAction({ ...createNextActionInput(), sprintCue: 'move_up', wheel: { name: 'Andersen', ...s }, ...o });
    expect(cue()).toMatchObject({ text: 'TAKE ANDERSEN\'S WHEEL', detail: '18 m · left' });
    r[1].distanceM = 103;
    updateWheel(s, r, r[0], isTrain, never, true, 1);
    expect(s.isOn).toBe(false); // right place, wrong line
    r[1].lateralOffsetM = 0.5;
    updateWheel(s, r, r[0], isTrain, never, true, 2);
    expect(cue()).toMatchObject({ text: 'ON ANDERSEN\'S WHEEL', detail: '' });
    expect(cue({ sprintCue: 'go' })?.text).toBe('GO!');
    expect(cue({ wheel: null })?.text).toBe('MOVE UP · BE TOP 8');
    expect(wheelDetail(6, 0.3)).toBe('6 m');
    updateWheel(s, r, r[0], isTrain, never, false, 3);
    expect(s.target).toBe(-1);
  });
});

describe('how you rode', () => {
  const log: RaceStory = {
    peak6sW: 900, best20mW: 200, best20mSec: 600, sprintOpenedAtM: 215, sprintOpenedFromPlace: 5, placeAt1km: 5, placesGainedLastKm: -7, timeInBreakSec: 0,
    breakTurnsTaken: 0, attacksFollowed: 0, attacksLaunched: 0, teamOrders: [], timeChecks: [],
    bunchSec: 400, shelteredSec: 248, isFlatFinish: true, placeAt300m: 8, goAtM: 220, sprintPeak6sW: 850, lastMoveAtM: null, onTargetPct: null, sectors: [], moments: [],
  };
  const flat = { format: 'road', tier: 'continental' } as const;
  const marks = (o: Partial<RaceStory>, stage: { format: 'road' | 'tt'; tier: 'continental' | 'worldtour' } = flat) =>
    Object.fromEntries(buildRideReport(stage, 12, 1000, { ...log, ...o })!.rows.map((r) => [r.title, r.mark]));

  it('leaves results from before this alone', () => {
    const { bunchSec: _b, ...old } = log;
    expect(buildRideReport(flat, 12, 1000, old)).toBeNull();
    expect(buildRideReport(flat, 12, 1000, undefined)).toBeNull();
  });

  it('marks each part on its own threshold', () => {
    const shelter = (sec: number, tier: 'continental' | 'worldtour' = 'continental') => marks({ shelteredSec: sec }, { format: 'road', tier }).Shelter;
    expect([shelter(300), shelter(296), shelter(200), shelter(196)]).toEqual(['Strong', 'Fair', 'Fair', 'Costly']);
    expect([shelter(360, 'worldtour'), shelter(300, 'worldtour'), shelter(296, 'worldtour')]).toEqual(['Strong', 'Fair', 'Costly']);
    expect([8, 9, 15, 16].map((p) => marks({ placeAt300m: p }).Position)).toEqual(['Strong', 'Fair', 'Fair', 'Costly']);
    expect([marks({}), marks({ sprintOpenedAtM: 150 }), marks({ sprintOpenedAtM: 150, sprintPeak6sW: 700 })].map((m) => m.Sprint)).toEqual(['Strong', 'Fair', 'Costly']);
    expect(marks({ lastMoveAtM: 900 }).Moves).toBe('Fair');
    expect(marks({ lastMoveAtM: 900, hasReachedBreak: true }).Moves).toBe('Strong');
    const dropped = marks({ lastMoveAtM: 900, hasReachedBreak: true, contactLostAtM: 1500 });
    expect(dropped.Moves).toBe('Costly');
    expect(dropped).not.toHaveProperty('Position');
    expect(marks({ sprintOpenedAtM: null })).not.toHaveProperty('Sprint');
    expect(marks({ isFlatFinish: false })).not.toHaveProperty('Position');
  });

  it('judges a time trial on its pacing and names the best sector', () => {
    const tt = { format: 'tt', tier: 'continental' } as const;
    expect([75, 74, 50, 49].map((p) => marks({ onTargetPct: p }, tt).Pacing)).toEqual(['Strong', 'Fair', 'Fair', 'Costly']);
    const r = buildRideReport(tt, 6, 1000, { ...log, onTargetPct: 80, sectors: [{ sector: 1, place: 6, gapSec: 1 }, { sector: 3, place: 2, gapSec: 0.4 }] })!;
    expect(r.rows.map((x) => x.text)).toEqual(['On your target power 80% of the time.', 'Sector 3 of 6: 2nd fastest.']);
  });

  it('keeps the six moments that matter, in order', () => {
    const moments = Array.from({ length: 9 }, (_, i) => ({ atM: 1000 * (i + 1), text: `m${i}`, weight: i === 8 ? 5 : i % 3 }));
    const got = buildRideReport(flat, 12, 1000, { ...log, moments })!.moments;
    expect(got).toHaveLength(6);
    expect(got.map((m) => m.text)).toEqual(['m1', 'm2', 'm4', 'm5', 'm8', '5th to 12th']);
    expect(got[got.length - 1]).toEqual({ at: 'Last km', text: '5th to 12th' });
  });
});
