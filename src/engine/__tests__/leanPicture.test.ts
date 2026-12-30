import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { setLeanness } from '../../renderer/leanShading';
import { skyHarmonics } from '../../renderer/skyLight';
import { prepareLoops, takeLoop } from '../../renderer/soundShelf';
import { edgeOfLight } from '../../renderer/treeShadowCards';
import { TreeShadows } from '../../renderer/treeShadows';

describe('lean materials', () => {
  it('drop their bumps in the leanest picture and get them back', () => {
    const bumps = new THREE.Texture();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, normalMap: bumps, roughnessMap: bumps });
    setLeanness(mat, 1);
    expect(mat.normalMap).toBe(bumps);
    expect(mat.defines).toHaveProperty('WD_LEAN');
    setLeanness(mat, 2);
    expect(mat.normalMap).toBeNull();
    expect(mat.defines).toMatchObject({ STANDARD: '', WD_LEAN: '', WD_PLAIN: '' });
    setLeanness(mat, 0);
    expect(mat.normalMap).toBe(bumps);
    expect(mat.roughnessMap).toBe(bumps);
    expect(mat.defines).toEqual({ STANDARD: '' });
  });

  it('leave water and wet roads their reflections', () => {
    const water = new THREE.MeshStandardMaterial({ roughness: 0.15 });
    setLeanness(water, 2);
    expect(water.defines).toEqual({ STANDARD: '' });
  });
});

describe('the sky in nine colours', () => {
  it('lights evenly under an even sky, and from above when only the top half shines', () => {
    const [w, h] = [32, 16];
    const even = skyHarmonics(new Float32Array(w * h * 3).fill(1), w, h);
    const up = new THREE.Vector3(0, 1, 0);
    const down = new THREE.Vector3(0, -1, 0);
    expect(even.getIrradianceAt(up, new THREE.Vector3()).x).toBeCloseTo(Math.PI, 1);
    expect(even.getIrradianceAt(down, new THREE.Vector3()).x).toBeCloseTo(Math.PI, 1);
    const top = skyHarmonics(new Float32Array(w * h * 3).map((_, i) => (i < (w * h * 3) / 2 ? 1 : 0)), w, h);
    expect(top.getIrradianceAt(up, new THREE.Vector3()).x).toBeGreaterThan(3);
    expect(top.getIrradianceAt(down, new THREE.Vector3()).x).toBeLessThan(0.2);
  });
});

describe('tree shadows', () => {
  const at = (x: number, distM: number) => ({ distM, matrix: new THREE.Matrix4().makeTranslation(x, 0, -distM) });

  it('hold the trees beside the rider and those whose shadow falls on the road, no others', () => {
    const root = new THREE.Group();
    const shadows = new TreeShadows(root, new THREE.Vector3(55, 85, 35).normalize());
    const tree = new THREE.BoxGeometry(6, 13, 6).translate(0, 6.5, 0);
    shadows.add(tree, new THREE.MeshBasicMaterial(), [at(10, 500), at(10, 20), at(9, 160), at(-9, 515), at(120, 500)]);
    const mesh = root.children[0] as THREE.InstancedMesh;
    const ride = (distM: number) => {
      shadows.moveTo(distM, new THREE.Vector3(0, 0, -distM));
      shadows.update(null);
    };
    ride(500);
    expect(mesh.count).toBe(2);
    ride(20);
    expect(mesh.count).toBe(1);
    ride(300);
    expect(mesh.visible).toBe(false);
  });

  it('leave out a tree whose shadow falls behind the camera, until the camera turns round', () => {
    const root = new THREE.Group();
    const shadows = new TreeShadows(root, new THREE.Vector3(0.6, 0.8, 0).normalize());
    shadows.add(new THREE.BoxGeometry(6, 13, 6).translate(0, 6.5, 0), new THREE.MeshBasicMaterial(), [at(12, 470), at(12, 515)]);
    const mesh = root.children[0] as THREE.InstancedMesh;
    const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.25, 950);
    camera.position.set(0, 3.5, -492);
    camera.lookAt(0, 1, -520);
    shadows.moveTo(500, new THREE.Vector3(0, 0, -500));
    shadows.update(null);
    expect(mesh.count).toBe(2);
    shadows.update(camera);
    expect(mesh.count).toBe(1);
    camera.lookAt(0, 1, -470);
    shadows.update(camera);
    const held = new THREE.Matrix4();
    mesh.getMatrixAt(0, held);
    expect([mesh.count, held.elements[14]]).toEqual([1, -470]);
  });
});

describe('the edge of the light on a crown', () => {
  it('is slanted on a round crown and nearly upright on a poplar', () => {
    const sun = new THREE.Vector3(0.6, 0.8, 0);
    const crown = (wide: number, high: number) => new THREE.Box3(new THREE.Vector3(-wide, 0, -wide), new THREE.Vector3(wide, high * 2, wide));
    const round = edgeOfLight(crown(3, 3), sun);
    expect(round.normal.dot(sun)).toBeCloseTo(1);
    expect(round.distanceToPoint(new THREE.Vector3(0, 3, 0))).toBeCloseTo(0);
    expect(edgeOfLight(crown(1.5, 6), sun).normal.x).toBeGreaterThan(0.99);
  });
});

describe('loops made while the course loads', () => {
  it('are handed over once and then made anew', async () => {
    let made = 0;
    const make = () => new Float32Array([++made]);
    await prepareLoops([['crowd', make]]);
    expect(made).toBe(1);
    expect(takeLoop('crowd', make)[0]).toBe(1);
    expect(takeLoop('crowd', make)[0]).toBe(2);
  });
});
