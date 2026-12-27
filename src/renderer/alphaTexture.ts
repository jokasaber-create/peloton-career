import * as THREE from 'three';

/** Cut-out texture from a canvas. `under` is laid below the transparent pixels, so edges never turn black. */
export function alphaTexture(g: CanvasRenderingContext2D, size: number, under: [number, number, number]): THREE.DataTexture {
  const src = g.getImageData(0, 0, size, size).data;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const from = ((size - 1 - y) * size + x) * 4;
      const to = (y * size + x) * 4;
      const solid = src[from + 3] > 30;
      for (let c = 0; c < 3; c++) data[to + c] = solid ? src[from + c] : under[c];
      data[to + 3] = src[from + 3];
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
