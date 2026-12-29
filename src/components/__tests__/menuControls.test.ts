import { describe, expect, it } from 'vitest';
import { nearestPin } from '../RouteMapModal';
import { wrapTab } from '../ui';

describe('menu controls', () => {
  it('keeps Tab inside a dialog, both ways round', () => {
    const stops = ['close', 'filter', 'ride'];
    expect(wrapTab(stops, 'ride', false)).toBe('close');
    expect(wrapTab(stops, 'close', true)).toBe('ride');
    expect(wrapTab(stops, 'filter', false)).toBeNull();
    expect(wrapTab(stops, 'filter', true)).toBeNull();
    expect(wrapTab(stops, null, true)).toBe('ride');
    expect(wrapTab([], null, false)).toBeNull();
  });

  it('picks the closest of two overlapping pins, and none far from all', () => {
    const pins = [{ id: 'mur', x: 100, y: 100 }, { id: 'pave', x: 116, y: 100 }];
    expect(nearestPin(pins, { x: 106, y: 100 }, 40)).toBe('mur');
    expect(nearestPin(pins, { x: 110, y: 100 }, 40)).toBe('pave');
    expect(nearestPin(pins, { x: 300, y: 100 }, 40)).toBeNull();
  });
});
