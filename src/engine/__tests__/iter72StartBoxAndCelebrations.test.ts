import { describe, expect, it } from 'vitest';
import {
  START_BOX_DURATION_SEC,
  buildStartBoxBriefing,
  createStartBox,
  stepStartBox,
} from '../startBox';
import { DEFAULT_STYLE, STYLE_ITEMS, readStyle } from '../../data/style';
import { getStageById } from '../../data/stages';
import { CoachObjective } from '../../types/game';

describe('Iteration 72: rolling start box briefing & buyable 3D finish celebrations', () => {
  it('initializes start box only when enabled and triggers intro, countdown 3..1, and flag drop once each', () => {
    const disabled = createStartBox(false);
    expect(disabled.active).toBe(false);
    expect(stepStartBox(disabled, 1).flagDropped).toBe(false);

    const sb = createStartBox(true);
    expect(sb.active).toBe(true);
    expect(sb.leftSec).toBe(10); // the owner asked for a short one

    let intros = 0;
    const beeps: number[] = [];
    let dropped = 0;

    for (let i = 0; i < START_BOX_DURATION_SEC * 60 + 10; i++) {
      const r = stepStartBox(sb, 1 / 60);
      if (r.triggerIntro) intros++;
      if (r.countdownBeep !== null) beeps.push(r.countdownBeep);
      if (r.flagDropped) dropped++;
    }

    expect(intros).toBe(1);
    expect(beeps).toEqual([3, 2, 1]);
    expect(dropped).toBe(1);
    expect(sb.active).toBe(false);
    expect(sb.leftSec).toBe(0);
  });

  it('builds stage-aware start box briefings and keeps leader role free of pull_front orders', () => {
    const stage = getStageById('nordic-coastal-classic');
    const objs: CoachObjective[] = [
      {
        id: 'obj-1',
        kind: 'primary',
        type: 'finish_top',
        title: 'Finish Top 10',
        description: 'Stay fresh for the sprint.',
        targetValue: 10,
        rewardSp: 3,
        rewardCash: 250,
        rewardRep: 10,
        progress: 0,
        completed: false,
      },
      {
        id: 'obj-2',
        kind: 'bonus',
        type: 'pull_front',
        title: 'Pull on front',
        description: 'Work on front.',
        targetValue: 30,
        rewardSp: 1,
        rewardCash: 80,
        rewardRep: 4,
        progress: 0,
        completed: false,
      },
    ];

    const brief = buildStartBoxBriefing(stage, objs, 'Jonas', 'leader', 0.1);
    expect(brief.intro).toContain('Jonas');
    expect(brief.intro).not.toContain(stage.name); // it stands on the card
    expect(brief.intro.toLowerCase()).not.toContain('pull on the front');
    expect(brief.bullets.length).toBeGreaterThanOrEqual(2);
    expect(brief.bullets[0]).toContain('Role: Leader');
    expect(brief.bullets.join()).not.toContain('Number 1');
    expect(buildStartBoxBriefing(stage, objs, 'Jonas', 'leader', 0.1, 'tour').bullets).toContain('Number 1: you won the last Tour, so they will watch your attacks');
  });

  it('exposes 8 distinct victory celebrations and enforces ownership in readStyle', () => {
    const celebrations = STYLE_ITEMS.filter((i) => i.slot === 'victory');
    expect(celebrations).toHaveLength(8);
    expect(celebrations.map((c) => c.id)).toEqual(
      expect.arrayContaining(['arms', 'fist', 'wide', 'point', 'shush', 'bow', 'flex', 'salute'])
    );
    for (const c of celebrations) {
      expect(c.flavor?.length ?? 0).toBeGreaterThan(5);
    }

    expect(readStyle({ victory: 'shush' }, []).victory).toBe(DEFAULT_STYLE.victory);
    expect(readStyle({ victory: 'shush' }, ['victory:shush']).victory).toBe('shush');
    expect(readStyle({ victory: 'bow' }, ['victory:bow']).victory).toBe('bow');
    expect(readStyle({ victory: 'salute' }, ['victory:salute']).victory).toBe('salute');
  });
});
