import * as THREE from 'three';

const W = 64;
const H = 32;
/** three.js spreads a photographed sun out and loses some of it; with this ceiling a lean road is as bright as a full one. */
const SUN_CEILING = 35000;

/** One small linear picture of the sky, whatever it was painted on. */
function shrink(sky: THREE.Texture): Float32Array {
  const out = new Float32Array(W * H * 3);
  const { width, height, data } = sky.image as { width: number; height: number; data?: ArrayLike<number> };
  if (data) {
    // Photo skies: half floats, RGBA. Every pixel counts: the sun is only a few of them
    const n = new Float32Array(W * H);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const at = Math.floor((y / height) * H) * W + Math.floor((x / width) * W);
        const from = (y * width + x) * 4;
        n[at]++;
        for (let c = 0; c < 3; c++) out[at * 3 + c] += Math.min(SUN_CEILING, sky.type === THREE.HalfFloatType ? THREE.DataUtils.fromHalfFloat(data[from + c]) : data[from + c]);
      }
    }
    for (let i = 0; i < out.length; i++) out[i] /= Math.max(1, n[Math.floor(i / 3)]);
    return out;
  }
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sky.image as CanvasImageSource, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;
  const col = new THREE.Color();
  for (let i = 0; i < W * H; i++) col.setRGB(px[i * 4] / 255, px[i * 4 + 1] / 255, px[i * 4 + 2] / 255, THREE.SRGBColorSpace).toArray(out, i * 3);
  return out;
}

/** The light of a panorama boiled down to nine colours. `pixels` is linear RGB, top row first. */
export function skyHarmonics(pixels: Float32Array, w = W, h = H): THREE.SphericalHarmonics3 {
  const sh = new THREE.SphericalHarmonics3();
  const dir = new THREE.Vector3();
  const basis: number[] = new Array(9).fill(0);
  for (let y = 0; y < h; y++) {
    const up = (0.5 - (y + 0.5) / h) * Math.PI;
    const area = Math.cos(up) * (Math.PI / h) * ((2 * Math.PI) / w);
    for (let x = 0; x < w; x++) {
      const around = ((x + 0.5) / w - 0.5) * 2 * Math.PI;
      dir.set(Math.cos(up) * Math.cos(around), Math.sin(up), Math.cos(up) * Math.sin(around));
      THREE.SphericalHarmonics3.getBasisAt(dir, basis);
      const at = (y * w + x) * 3;
      for (let k = 0; k < 9; k++) {
        sh.coefficients[k].x += pixels[at] * basis[k] * area;
        sh.coefficients[k].y += pixels[at + 1] * basis[k] * area;
        sh.coefficients[k].z += pixels[at + 2] * basis[k] * area;
      }
    }
  }
  return sh;
}

export const createSkyProbe = (sky: THREE.Texture) => new THREE.LightProbe(skyHarmonics(shrink(sky)));
