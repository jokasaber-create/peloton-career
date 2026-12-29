import { describe, expect, it } from 'vitest';
import { getDistanceScaleFactor, getStageById } from '../../data/stages';
import { CourseSpline } from '../CourseSpline';
import { planClimbMarkers } from '../routeMarkers';
import { computeSpeedFocus, computeSunGlareFactor } from '../../renderer/postProcess';

describe('Iteration 124 — broadcast lens optics & Grand Tour climb markers', () => {
  it('computes bounded, weather-gated broadcast sun glare intensity', () => {
    expect(computeSunGlareFactor(0.95, 'overcast')).toBe(0);
    expect(computeSunGlareFactor(0.95, 'rain')).toBe(0);
    expect(computeSunGlareFactor(0.95, 'mist')).toBe(0);
    expect(computeSunGlareFactor(0.2, 'sunny')).toBe(0);
    expect(computeSunGlareFactor(0.35, 'golden')).toBe(0);

    const sunnyMid = computeSunGlareFactor(0.65, 'sunny');
    const sunnyHigh = computeSunGlareFactor(0.95, 'sunny');
    const goldenHigh = computeSunGlareFactor(0.95, 'golden');

    expect(sunnyMid).toBeGreaterThan(0);
    expect(sunnyHigh).toBeGreaterThan(sunnyMid);
    expect(goldenHigh).toBeGreaterThan(sunnyHigh);
    expect(goldenHigh).toBeLessThanOrEqual(0.36);
  });

  it('computes smooth peripheral speed focus for descents and sprints and suppresses on cutscenes', () => {
    expect(computeSpeedFocus(10, false, false)).toBe(0);
    expect(computeSpeedFocus(14.5, false, false)).toBe(0);
    expect(computeSpeedFocus(22, true, true)).toBe(0);
    expect(computeSpeedFocus(NaN, true, false)).toBe(0);

    const descent = computeSpeedFocus(20, false, false);
    const sprintFlat = computeSpeedFocus(13, true, false);
    const sprintFast = computeSpeedFocus(22, true, false);

    expect(descent).toBeGreaterThan(0.3);
    expect(descent).toBeLessThanOrEqual(1);
    expect(sprintFlat).toBeGreaterThan(0.4);
    expect(sprintFast).toBe(1);
  });

  it('places summit boards and 3/2/1 km gradient posts on major mountain climbs only', () => {
    const tourmalet = getStageById('pyrenees-tourmalet');
    const tSpline = new CourseSpline(tourmalet, getDistanceScaleFactor('long'));
    const tMarkers = planClimbMarkers(tourmalet, tSpline);
    const tSummits = tMarkers.filter((m) => m.kind === 'summit');
    const tPosts = tMarkers.filter((m) => m.kind === 'km_post');

    expect(tSummits.length).toBeGreaterThanOrEqual(2);
    const topSummit = tSummits[tSummits.length - 1];
    expect(Math.abs(topSummit.elevM - 2115)).toBeLessThan(35);
    expect(tPosts.length).toBeGreaterThanOrEqual(3);
    expect(tPosts.every((p) => p.gradePct >= 3.5 && (p.kmToSummit === 1 || p.kmToSummit === 2 || p.kmToSummit === 3))).toBe(true);
    for (let i = 1; i < tMarkers.length; i++) {
      expect(tMarkers[i].distM).toBeGreaterThanOrEqual(tMarkers[i - 1].distM);
    }

    const alpe = getStageById('tdf-alpe-dhuez');
    const aSpline = new CourseSpline(alpe, getDistanceScaleFactor('long'));
    const aMarkers = planClimbMarkers(alpe, aSpline);
    expect(aMarkers.some((m) => m.kind === 'summit' && Math.abs(m.elevM - 1860) < 35)).toBe(true);
    expect(aMarkers.some((m) => m.kind === 'km_post' && m.gradePct >= 3.5)).toBe(true);

    // Flat crosswind polder stage gets zero climb posts
    const polder = getStageById('polder-crosswind');
    expect(planClimbMarkers(polder, new CourseSpline(polder, getDistanceScaleFactor('long')))).toEqual([]);

    // Cobbled berg stage still gets summit boards for its named KOM crests
    const flanders = getStageById('flanders-bergs');
    const fSummits = planClimbMarkers(flanders, new CourseSpline(flanders, getDistanceScaleFactor('long'))).filter((m) => m.kind === 'summit');
    expect(fSummits.map((s) => s.title)).toContain('Oude Kwaremont');
    expect(fSummits.map((s) => s.title)).toContain('Paterberg');
  });
});
