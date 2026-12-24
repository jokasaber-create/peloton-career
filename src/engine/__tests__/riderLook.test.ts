import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, lookForRider, readLook } from '../../data/riderLook';
import { careerStorage } from '../../storage/careerStorage';
import { RIDER_MESHES } from '../../renderer/riderMeshes';
import { createInitialCareer } from '../career';

describe('rider look', () => {
  it('keeps good choices, drops bad ones and fills older saves', () => {
    expect(readLook(undefined)).toEqual(DEFAULT_LOOK);
    expect(readLook({ hair: 'ponytail', beard: 'braided', skin: 'red', build: 9, sockColor: '#123456' })).toEqual({
      ...DEFAULT_LOOK, hair: 'ponytail', build: 1, sockColor: '#123456',
    });
    const old = JSON.parse(careerStorage.exportJson(createInitialCareer())).career;
    delete old.look;
    expect(careerStorage.importJson(JSON.stringify(old)).look).toEqual(DEFAULT_LOOK);
  });

  it('gives the bunch different faces that stay the same', () => {
    const looks = Array.from({ length: 40 }, (_, i) => lookForRider(i + 1));
    expect(new Set(looks.map((l) => JSON.stringify(l))).size).toBeGreaterThan(30);
    expect(lookForRider(7)).toEqual(lookForRider(7));
    for (const l of looks) expect(readLook(l)).toEqual(l);
  });

  it('has an index that fits the model file', () => {
    const size = readFileSync('public/assets/models/rider.bin').byteLength;
    for (const level of Object.values(RIDER_MESHES))
      for (const m of Object.values(level)) expect(m.index + m.tris * 6).toBeLessThanOrEqual(size);
    expect(RIDER_MESHES.far.body.tris).toBeLessThan(RIDER_MESHES.mid.body.tris);
  });
});
