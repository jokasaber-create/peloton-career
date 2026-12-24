import { describe, expect, it } from 'vitest';
import { ordinalWord, placeLine, welcomeLine, winnerLine } from '../announcer';
import { pickSecondVoice, pickVoice } from '../../renderer/CoachSpeaker';
import { getStageWeather, WEATHER_LABEL } from '../../data/weather';
import { mistFactor } from '../../renderer/atmosphere';
import { StageBiome } from '../../types/game';

describe('the speaker at the finish', () => {
  it('gives the facts and nothing else', () => {
    expect(welcomeLine('Skagen Coastal GP', 42)).toBe('Welcome to the Skagen Coastal GP. 42 riders at the start.');
    expect(welcomeLine('Kattegat Chrono (Conti TT)', 43)).toBe('Welcome to the Kattegat Chrono. 43 riders at the start.');
    expect(welcomeLine('Stage 1: Hill Time Trial', 40)).toBe('Welcome to stage 1, Hill Time Trial. 40 riders at the start.');
    expect(winnerLine('Felix Holm', 'Coloquick')).toBe('The winner is Felix Holm, Coloquick.');
    expect(placeLine('Jonas Holm', 7)).toBe('Jonas Holm, seventh.');
  });

  it('can say every place in the bunch', () => {
    expect([1, 12, 20, 21, 30, 42, 99].map(ordinalWord)).toEqual(['first', 'twelfth', 'twentieth', 'twenty-first', 'thirtieth', 'forty-second', 'ninety-ninth']);
  });

  it('has another voice than the coach when there is a good one, and never a joke voice', () => {
    const v = (name: string, lang = 'en-US') => ({ name, lang });
    const coach = pickVoice([v('Daniel', 'en-GB'), v('Samantha'), v('Zarvox')])!;
    expect(coach.name).toBe('Daniel');
    expect(pickSecondVoice([v('Daniel', 'en-GB'), v('Zarvox'), v('Samantha')], coach)!.name).toBe('Samantha');
    expect(pickSecondVoice([v('Daniel', 'en-GB'), v('Zarvox')], coach)).toBeNull();
  });
});

describe('weather', () => {
  it('every kind has a label, and the mountains get mist and rain', () => {
    const seen: Record<string, Set<string>> = {};
    for (const biome of ['coastal', 'hills', 'boulevard', 'alpine'] as StageBiome[]) {
      seen[biome] = new Set();
      for (let season = 1; season <= 12; season++) {
        const w = getStageWeather({ id: `x-${biome}`, biome }, season);
        expect(WEATHER_LABEL[w]).toBeTruthy();
        seen[biome].add(w);
      }
    }
    expect([...seen.alpine].sort()).toEqual(['golden', 'mist', 'rain', 'sunny']);
    expect(seen.coastal.has('mist')).toBe(false);
  });

  it('mist is thin in the valley and four times as thick near the top', () => {
    expect(mistFactor(0.3)).toBe(1);
    expect(mistFactor(0.5)).toBe(1);
    expect(mistFactor(0.9)).toBeCloseTo(4);
    expect(mistFactor(1)).toBeCloseTo(4);
  });
});
