import * as THREE from 'three';
import type { StageWeather } from '../data/weather';

export interface PostProcessConfig {
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
  contrast: number;
  saturation: number;
  vignette: number;
  warmth: number;
}

/** A light hand: with the finishing pass switched off on a slow machine the picture must look the same. */
const WEATHER_POST_CONFIG: Record<StageWeather, PostProcessConfig> = {
  sunny: { bloomStrength: 0.12, bloomThreshold: 0.93, bloomRadius: 0.38, contrast: 1.01, saturation: 1.02, vignette: 0.06, warmth: 0.004 },
  golden: { bloomStrength: 0.18, bloomThreshold: 0.88, bloomRadius: 0.44, contrast: 1.01, saturation: 1.02, vignette: 0.07, warmth: 0.015 },
  overcast: { bloomStrength: 0.05, bloomThreshold: 0.95, bloomRadius: 0.3, contrast: 1.01, saturation: 1.01, vignette: 0.06, warmth: 0 },
  rain: { bloomStrength: 0.08, bloomThreshold: 0.92, bloomRadius: 0.34, contrast: 1.01, saturation: 1, vignette: 0.07, warmth: -0.005 },
  mist: { bloomStrength: 0.05, bloomThreshold: 0.95, bloomRadius: 0.36, contrast: 1, saturation: 1, vignette: 0.06, warmth: 0 },
};

/** Pure, Node-safe lookup returning broadcast post-processing tuning for a weather preset. */
export function getPostProcessConfig(weather: StageWeather): PostProcessConfig {
  const c = WEATHER_POST_CONFIG[weather];
  return { ...c };
}

/** Smooth broadcast lens-glare strength when looking toward a sunny or golden-hour sun. */
export function computeSunGlareFactor(sunDot: number, weather: StageWeather): number {
  if ((weather !== 'sunny' && weather !== 'golden') || !Number.isFinite(sunDot) || sunDot <= 0.35) return 0;
  const t = Math.max(0, Math.min(1, (sunDot - 0.35) / 0.61));
  const smooth = t * t * (3 - 2 * t);
  return smooth * (weather === 'golden' ? 0.3 : 0.18);
}

/** Peripheral speed focus intensity for fast descents, leadouts, and all-out sprints. */
export function computeSpeedFocus(speedMs: number, isSprinting: boolean, suppress: boolean): number {
  if (suppress || !Number.isFinite(speedMs)) return 0;
  const speedT = Math.max(0, Math.min(1, (speedMs - 14.5) / 8.0));
  const speedSmooth = speedT * speedT * (3 - 2 * speedT);
  return Math.min(1, speedSmooth * 0.78 + (isSprinting ? 0.52 : 0));
}

/**
 * Extracts a concise, human-readable GPU name (<= 32 chars) from WebGL
 * UNMASKED_RENDERER_WEBGL strings so Optimus/hybrid laptops can verify
 * whether the browser picked the dGPU or iGPU.
 */
export function formatGpuRendererLabel(raw: string): string {
  if (!raw) return '';
  let s = raw.trim();
  if (!s) return '';
  // Strip ANGLE wrapper: "ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Laptop GPU (0x00002D18) Direct3D11..., D3D11)"
  s = s.replace(/^ANGLE\s*\([^,]+,\s*/i, '');
  s = s.replace(/\s*\(0x[0-9a-fA-F]+\).*$/, '');
  s = s.replace(/\s*(Direct3D|OpenGL|Vulkan).*$/i, '');
  s = s.replace(/,\s*D3D\d+\)?$/i, '');
  s = s.replace(/\)\s*$/, '');
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length > 32) {
    s = s.slice(0, 32).trimEnd();
  }
  return s;
}

/** As smooth as the canvas' own antialiasing. */
const SAMPLES = 4;

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const THRESHOLD_FRAG = /* glsl */ `
  uniform sampler2D tScene;
  uniform vec2 uTexelSize;
  uniform float uThreshold;
  varying vec2 vUv;

  void main() {
    vec2 o = uTexelSize * 0.5;
    vec3 c = (
      texture2D(tScene, vUv + vec2(-o.x, -o.y)).rgb +
      texture2D(tScene, vUv + vec2( o.x, -o.y)).rgb +
      texture2D(tScene, vUv + vec2(-o.x,  o.y)).rgb +
      texture2D(tScene, vUv + vec2( o.x,  o.y)).rgb
    ) * 0.25;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float knee = 0.08;
    float soft = clamp(lum - uThreshold + knee, 0.0, 2.0 * knee);
    soft = (soft * soft) / (4.0 * knee + 0.0001);
    float contrib = max(soft, lum - uThreshold) / max(lum, 0.0001);
    gl_FragColor = vec4(c * min(contrib, 1.5), 1.0);
  }
`;

const BLUR_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform vec2 uDir;
  varying vec2 vUv;

  void main() {
    vec3 c = texture2D(tInput, vUv).rgb * 0.22702703;
    vec2 o1 = uDir * 1.38461538;
    vec2 o2 = uDir * 3.23076923;
    c += texture2D(tInput, vUv + o1).rgb * 0.31621622;
    c += texture2D(tInput, vUv - o1).rgb * 0.31621622;
    c += texture2D(tInput, vUv + o2).rgb * 0.07027027;
    c += texture2D(tInput, vUv - o2).rgb * 0.07027027;
    gl_FragColor = vec4(c, 1.0);
  }
`;

export const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform float uBloomStrength;
  uniform float uContrast;
  uniform float uSaturation;
  uniform float uVignette;
  uniform float uWarmth;
  uniform vec2 uSunUv;
  uniform float uSunGlare;
  uniform float uSpeedFocus;
  varying vec2 vUv;

  void main() {
    vec2 centered = (vUv - 0.5) * vec2(1.15, 1.0);
    float dist = length(centered) * 1.4142;
    vec3 c = texture2D(tScene, vUv).rgb;

    // A touch of softness at the very edge at high speed; the riders and the road ahead stay sharp
    if (uSpeedFocus > 0.05 && dist > 0.75) {
      float edge = smoothstep(0.75, 1.2, dist) * uSpeedFocus;
      vec2 radial = (vUv - 0.5) * (0.008 * edge);
      vec3 blurCol = (texture2D(tScene, vUv - radial).rgb + texture2D(tScene, vUv - radial * 2.0).rgb) * 0.5;
      c = mix(c, blurCol, edge * 0.4);
    }

    // Light is laid on as a screen, so nothing burns out
    vec3 glow = texture2D(tBloom, vUv).rgb * uBloomStrength;
    if (uSunGlare > 0.001) {
      // Only in the sky: the riders ahead are never veiled
      float veil = exp(-length((vUv - uSunUv) * vec2(1.6, 1.0)) * 3.8) * 0.3 * smoothstep(0.55, 0.85, vUv.y);
      glow += vec3(1.0, 0.92, 0.76) * veil * uSunGlare;
    }
    c = 1.0 - (1.0 - c) * (1.0 - clamp(glow, 0.0, 1.0));

    c = (c - 0.5) * uContrast + 0.5;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(lum), c, uSaturation);
    c += vec3(uWarmth, 0.0, -uWarmth) * smoothstep(0.35, 0.95, lum);
    c *= 1.0 - smoothstep(0.42, 1.18, dist) * (uVignette + uSpeedFocus * 0.04);
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }
`;

/**
 * Holds the finished picture, tone mapped just as on the canvas itself. So the sky keeps its colours, bright edges
 * stay smooth, every material needs one program only, and the pass can be dropped mid-race without a jump.
 */
export function createSceneTarget(w: number, h: number, samples: number): THREE.WebGLRenderTarget {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    samples,
    depthBuffer: true,
    stencilBuffer: false,
    resolveDepthBuffer: false,
    resolveStencilBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    colorSpace: THREE.SRGBColorSpace,
    // The shaders write sRGB values already
    internalFormat: 'RGBA8',
  });
  // three.js applies tone mapping and output colour only to the canvas and to targets with this mark
  (rt as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
  return rt;
}

function createBloomTarget(w: number, h: number): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(w, h, {
    samples: 0,
    depthBuffer: false,
    stencilBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
}

/** Finishing pass: the scene into an antialiased target, a quarter-size glow, and one pass that puts them together. */
export class PostProcessPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;

  private sceneRT: THREE.WebGLRenderTarget;
  private bloomRT1: THREE.WebGLRenderTarget;
  private bloomRT2: THREE.WebGLRenderTarget;

  private readonly quadScene = new THREE.Scene();
  private readonly quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly triGeo: THREE.BufferGeometry;
  private readonly quadMesh: THREE.Mesh;

  private readonly thresholdMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;

  private activeWidth = 1;
  private activeHeight = 1;
  private weatherRadius = 0.38;
  private blurStepX = 1;
  private blurStepY = 1;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    pixelRatio: number
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    const rw = Math.max(1, Math.floor(Math.max(1, width) * pixelRatio));
    const rh = Math.max(1, Math.floor(Math.max(1, height) * pixelRatio));
    const bw = Math.max(1, Math.floor(rw / 4));
    const bh = Math.max(1, Math.floor(rh / 4));

    this.activeWidth = rw;
    this.activeHeight = rh;

    this.sceneRT = createSceneTarget(rw, rh, SAMPLES);
    this.bloomRT1 = createBloomTarget(bw, bh);
    this.bloomRT2 = createBloomTarget(bw, bh);

    this.triGeo = new THREE.BufferGeometry();
    this.triGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.triGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));

    this.thresholdMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.sceneRT.texture },
        uTexelSize: { value: new THREE.Vector2(1 / rw, 1 / rh) },
        uThreshold: { value: 1.02 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: THRESHOLD_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tInput: { value: this.bloomRT1.texture },
        uDir: { value: new THREE.Vector2(1 / bw, 0) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.sceneRT.texture },
        tBloom: { value: this.bloomRT1.texture },
        uBloomStrength: { value: 0.18 },
        uContrast: { value: 1.05 },
        uSaturation: { value: 1.07 },
        uVignette: { value: 0.13 },
        uWarmth: { value: 0.02 },
        uSunUv: { value: new THREE.Vector2(0.5, 0.8) },
        uSunGlare: { value: 0 },
        uSpeedFocus: { value: 0 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.quadMesh = new THREE.Mesh(this.triGeo, this.compositeMat);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);

    this.updateBlurSteps(bw, bh);
    this.setWeather('sunny');
  }

  private updateBlurSteps(bw: number, bh: number): void {
    const spread = 1.0 + this.weatherRadius * 1.4;
    this.blurStepX = spread / Math.max(1, bw);
    this.blurStepY = spread / Math.max(1, bh);
  }

  setWeather(weather: StageWeather): void {
    const cfg = getPostProcessConfig(weather);
    this.weatherRadius = cfg.bloomRadius;
    this.thresholdMat.uniforms.uThreshold.value = cfg.bloomThreshold;
    this.compositeMat.uniforms.uBloomStrength.value = cfg.bloomStrength;
    this.compositeMat.uniforms.uContrast.value = cfg.contrast;
    this.compositeMat.uniforms.uSaturation.value = cfg.saturation;
    this.compositeMat.uniforms.uVignette.value = cfg.vignette;
    this.compositeMat.uniforms.uWarmth.value = cfg.warmth;
    this.updateBlurSteps(this.bloomRT1.width, this.bloomRT1.height);
  }

  setOptics(sunU: number, sunV: number, sunGlare: number, speedFocus: number): void {
    this.compositeMat.uniforms.uSunUv.value.set(sunU, sunV);
    this.compositeMat.uniforms.uSunGlare.value = sunGlare;
    this.compositeMat.uniforms.uSpeedFocus.value = speedFocus;
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    if (width <= 0 || height <= 0) return;
    const rw = Math.max(1, Math.floor(width * pixelRatio));
    const rh = Math.max(1, Math.floor(height * pixelRatio));
    if (rw === this.activeWidth && rh === this.activeHeight) return;
    this.activeWidth = rw;
    this.activeHeight = rh;
    const bw = Math.max(1, Math.floor(rw / 4));
    const bh = Math.max(1, Math.floor(rh / 4));
    this.sceneRT.setSize(rw, rh);
    this.bloomRT1.setSize(bw, bh);
    this.bloomRT2.setSize(bw, bh);
    this.thresholdMat.uniforms.uTexelSize.value.set(1 / rw, 1 / rh);
    this.updateBlurSteps(bw, bh);
  }

  render(): void {
    const r = this.renderer;
    r.setScissorTest(false);
    r.setRenderTarget(this.sceneRT);
    r.render(this.scene, this.camera);

    const prevAutoClear = r.autoClear;
    r.autoClear = false;

    this.pass(this.thresholdMat, this.bloomRT1);
    this.blurMat.uniforms.tInput.value = this.bloomRT1.texture;
    this.blurMat.uniforms.uDir.value.set(this.blurStepX, 0);
    this.pass(this.blurMat, this.bloomRT2);
    this.blurMat.uniforms.tInput.value = this.bloomRT2.texture;
    this.blurMat.uniforms.uDir.value.set(0, this.blurStepY);
    this.pass(this.blurMat, this.bloomRT1);
    this.pass(this.compositeMat, null);

    r.autoClear = prevAutoClear;
  }

  private pass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quadMesh.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  /** Hands the graphics memory back while the pass is not in use; it returns by itself with the next render. */
  release(): void {
    this.sceneRT.dispose();
    this.bloomRT1.dispose();
    this.bloomRT2.dispose();
  }

  dispose(): void {
    this.release();
    this.triGeo.dispose();
    this.thresholdMat.dispose();
    this.blurMat.dispose();
    this.compositeMat.dispose();
  }
}
