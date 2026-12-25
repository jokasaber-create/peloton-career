import { describe, expect, it } from 'vitest';
import { createInitialCareer } from '../career';
import { EQUIPMENT_CATALOG } from '../../data/equipmentAndSkills';
import { partPrice } from '../teamPerks';
import { getUpgradeIndicators } from '../../components/HeaderBar';

describe('Iteration 74: HeaderBar upgrade indicators', () => {
  it('returns false for both indicators when cash and skill points are zero', () => {
    const career = { ...createInitialCareer(), cash: 0, skillPoints: 0 };
    expect(getUpgradeIndicators(career)).toEqual({ bikeReady: false, skillReady: false });
  });

  it('flags skillReady when skill points suffice for an unlocked skill upgrade', () => {
    const career = { ...createInitialCareer(), cash: 0, skillPoints: 10 };
    expect(getUpgradeIndicators(career)).toEqual({ bikeReady: false, skillReady: true });
  });

  it('flags bikeReady when cash covers an unowned part price', () => {
    const base = createInitialCareer();
    const minPrice = Math.min(
      ...EQUIPMENT_CATALOG.filter((e) => !base.ownedEquipment.includes(e.id)).map((e) => partPrice(base, e))
    );
    const short = { ...base, cash: Math.max(0, minPrice - 1), skillPoints: 0 };
    const afford = { ...base, cash: minPrice, skillPoints: 0 };
    expect(getUpgradeIndicators(short).bikeReady).toBe(false);
    expect(getUpgradeIndicators(afford).bikeReady).toBe(true);
  });
});
