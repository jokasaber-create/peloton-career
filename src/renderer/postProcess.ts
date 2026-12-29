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

const WEATHER_POST_CONFIG: Record<StageWeather, PostProcessConfig> = {
  sunny: {
    bloomStrength: 0.18,
    bloomThreshold: 1.02,
    bloomRadius: 0.38,
    contrast: 1.05,
    saturation: 1.07,
    vignette: 0.13,
    warmth: 0.02,
  },
  golden: {
    bloomStrength: 0.24,
    bloomThreshold: 0.94,
    bloomRadius: 0.44,
    contrast: 1.06,
    saturation: 1.1,
    vignette: 0.16,
    warmth: 0.07,
  },
  overcast: {
    bloomStrength: 0.1,
    bloomThreshold: 1.12,
    bloomRadius: 0.3,
    contrast: 1.04,
    saturation: 1.02,
    vignette: 0.12,
    warmth: -0.02,
  },
  rain: {
    bloomStrength: 0.14,
    bloomThreshold: 1.06,
    bloomRadius: 0.34,
    contrast: 1.06,
    saturation: 0.98,
    vignette: 0.16,
    warmth: -0.04,
  },
  mist: {
    bloomStrength: 0.12,
    bloomThreshold: 1.08,
    bloomRadius: 0.36,
    contrast: 1.03,
    saturation: 1.0,
    vignette: 0.13,
    warmth: -0.01,
  },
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
  return smooth * (weather === 'golden' ? 0.36 : 0.22);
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

/**
 * Exported broadcast grade shader definition (used in tests and mirrored inside
 * PostProcessPipeline's single-pass composite shader).
 */
export const CINEMATIC_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uContrast: { value: 1.05 },
    uSaturation: { value: 1.07 },
    uVignette: { value: 0.13 },
    uWarmth: { value: 0.02 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    uniform float uWarmth;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 c = clamp(texel.rgb, 0.0, 1.0);

      // Subtle filmic S-curve + linear pivot around mid-grey
      vec3 scurve = c * c * (3.0 - 2.0 * c);
      c = mix(c, scurve, clamp((uContrast - 1.0) * 2.2, 0.0, 0.45));
      c = clamp((c - 0.5) * uContrast + 0.5, 0.0, 1.0);

      // Luminance-preserving saturation
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = clamp(mix(vec3(lum), c, uSaturation), 0.0, 1.0);

      // Split-tone warmth (slightly warmer highlights, subtly cooler deep shadows)
      float hiMask = smoothstep(0.35, 0.95, lum);
      float loMask = 1.0 - smoothstep(0.0, 0.45, lum);
      c.r += uWarmth * (hiMask * 0.65 - loMask * 0.25);
      c.b -= uWarmth * (hiMask * 0.45 - loMask * 0.35);
      c = clamp(c, 0.0, 1.0);

      // Soft radial broadcast lens vignette
      vec2 centered = (vUv - 0.5) * vec2(1.15, 1.0);
      float dist = length(centered) * 1.4142;
      float vig = 1.0 - smoothstep(0.42, 1.18, dist) * uVignette;
      c *= vig;

      gl_FragColor = vec4(c, texel.a);
    }
  `,
};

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
    float knee = 0.25;
    float soft = clamp(lum - uThreshold + knee, 0.0, 2.0 * knee);
    soft = (soft * soft) / (4.0 * knee + 0.0001);
    float contrib = max(soft, lum - uThreshold) / max(lum, 0.0001);
    // Clamp fireflies so specular glints stay creamy instead of blowing out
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

const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform float uBloomStrength;
  uniform float uExposure;
  uniform float uContrast;
  uniform float uSaturation;
  uniform float uVignette;
  uniform float uWarmth;
  uniform vec2 uSunUv;
  uniform float uSunGlare;
  uniform float uSpeedFocus;
  varying vec2 vUv;

  vec3 RRTAndODTFit(vec3 v) {
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
    return a / b;
  }

  vec3 acesFilmic(vec3 color) {
    const mat3 ACESInputMat = mat3(
      vec3(0.59719, 0.07600, 0.02840),
      vec3(0.35458, 0.90834, 0.13383),
      vec3(0.04823, 0.01566, 0.83777)
    );
    const mat3 ACESOutputMat = mat3(
      vec3( 1.60475, -0.10208, -0.00327),
      vec3(-0.53108,  1.10813, -0.07276),
      vec3(-0.07367, -0.00605,  1.07602)
    );
    color *= uExposure / 0.6;
    color = ACESInputMat * color;
    color = RRTAndODTFit(color);
    color = ACESOutputMat * color;
    return clamp(color, 0.0, 1.0);
  }

  vec3 linearToSRGB(vec3 value) {
    return mix(
      pow(value, vec3(0.41666)) * 1.055 - vec3(0.055),
      value * 12.92,
      vec3(lessThanEqual(value, vec3(0.0031308)))
    );
  }

  void main() {
    vec2 centered = (vUv - 0.5) * vec2(1.15, 1.0);
    float dist = length(centered) * 1.4142;

    vec4 sceneTex = texture2D(tScene, vUv);
    vec3 col = sceneTex.rgb;

    // Guarded peripheral speed blur (0 extra texture fetches when slow or inside central 65% of screen)
    if (uSpeedFocus > 0.05 && dist > 0.65) {
      float edge = smoothstep(0.65, 1.18, dist) * uSpeedFocus;
      vec2 radial = (vUv - 0.5) * (0.011 * edge);
      vec3 blurCol = (texture2D(tScene, vUv - radial).rgb + texture2D(tScene, vUv - radial * 2.0).rgb) * 0.5;
      col = mix(col, blurCol, edge * 0.45);
    }

    if (uBloomStrength > 0.001) {
      col += texture2D(tBloom, vUv).rgb * uBloomStrength;
    }

    // Guarded broadcast sun glare (0 extra ALU when sun is off-angle or weather is closed)
    if (uSunGlare > 0.001) {
      vec2 dv = vUv - uSunUv;
      vec2 dvAspect = vec2(dv.x * 1.6, dv.y);
      float sunD = length(dvAspect);
      float veil = exp(-sunD * 3.8) * 0.24;
      float anamorphic = exp(-abs(dv.y) * 42.0) * exp(-abs(dv.x) * 2.8) * 0.16;
      vec2 ghostUv = vec2(1.0) - uSunUv;
      float ghost = exp(-length((vUv - ghostUv) * vec2(1.6, 1.0)) * 12.0) * 0.08;
      vec3 glareTint = mix(vec3(1.0, 0.94, 0.80), vec3(1.0, 0.78, 0.48), clamp(uWarmth * 12.0, 0.0, 1.0));
      col += glareTint * (veil + anamorphic + ghost) * uSunGlare;
    }

    // Tone-map linear HDR -> sRGB in the same pass as the broadcast grade
    vec3 c = linearToSRGB(acesFilmic(max(col, vec3(0.0))));

    // Subtle filmic S-curve + linear pivot around mid-grey
    vec3 scurve = c * c * (3.0 - 2.0 * c);
    c = mix(c, scurve, clamp((uContrast - 1.0) * 2.2, 0.0, 0.45));
    c = clamp((c - 0.5) * uContrast + 0.5, 0.0, 1.0);

    // Luminance-preserving saturation
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = clamp(mix(vec3(lum), c, uSaturation), 0.0, 1.0);

    // Split-tone warmth (slightly warmer highlights, subtly cooler deep shadows)
    float hiMask = smoothstep(0.35, 0.95, lum);
    float loMask = 1.0 - smoothstep(0.0, 0.45, lum);
    c.r += uWarmth * (hiMask * 0.65 - loMask * 0.25);
    c.b -= uWarmth * (hiMask * 0.45 - loMask * 0.35);
    c = clamp(c, 0.0, 1.0);

    // Soft radial broadcast lens vignette (tightens subtly on fast descents & sprints)
    float vig = 1.0 - smoothstep(0.42, 1.18, dist) * (uVignette + uSpeedFocus * 0.13);
    c *= vig;

    gl_FragColor = vec4(c, 1.0);
  }
`;

function createSceneTarget(w: number, h: number, samples: number): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    samples,
    depthBuffer: true,
    stencilBuffer: false,
    resolveDepthBuffer: false,
    resolveStencilBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
}

function createBloomTarget(w: number, h: number): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    samples: 0,
    depthBuffer: false,
    stencilBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
}

/**
 * Lean zero-GC 4-pass HDR post-processing pipeline with zero jsm/EffectComposer overhead:
 * 1. Render scene -> single HalfFloat target (optional color-only MSAA; depth never resolved)
 * 2. Quarter-res soft-knee bright extract (16x fewer pixels than full-res)
 * 3. Two 5-tap hardware-bilinear separable Gaussian blur passes
 * 4. Single composite pass: bloom + ACESFilmic + sRGB + broadcast grade straight to screen
 */
export class PostProcessPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly isWebGL2: boolean;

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
  private activeSamples = 0;
  private bloomEnabled = true;
  private weatherStrength = 0.18;
  private weatherRadius = 0.38;
  private blurStepX = 1;
  private blurStepY = 1;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    pixelRatio: number,
    msaaSamples: 0 | 2 | 4 = 2
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.isWebGL2 = renderer.capabilities.isWebGL2;

    const rw = Math.max(1, Math.floor(Math.max(1, width) * pixelRatio));
    const rh = Math.max(1, Math.floor(Math.max(1, height) * pixelRatio));
    const bw = Math.max(1, Math.floor(rw / 4));
    const bh = Math.max(1, Math.floor(rh / 4));

    this.activeWidth = rw;
    this.activeHeight = rh;
    this.activeSamples = this.isWebGL2 ? msaaSamples : 0;

    this.sceneRT = createSceneTarget(rw, rh, this.activeSamples);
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
        uExposure: { value: renderer.toneMappingExposure },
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
    this.weatherStrength = cfg.bloomStrength;
    this.weatherRadius = cfg.bloomRadius;
    this.thresholdMat.uniforms.uThreshold.value = cfg.bloomThreshold;
    this.compositeMat.uniforms.uBloomStrength.value = this.bloomEnabled ? cfg.bloomStrength : 0;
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

  setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
    this.compositeMat.uniforms.uBloomStrength.value = enabled ? this.weatherStrength : 0;
  }

  setSamples(samples: 0 | 2 | 4): void {
    const next = this.isWebGL2 ? samples : 0;
    if (next === this.activeSamples) return;
    this.activeSamples = next;
    this.sceneRT.dispose();
    this.sceneRT = createSceneTarget(this.activeWidth, this.activeHeight, next);
    this.thresholdMat.uniforms.tScene.value = this.sceneRT.texture;
    this.compositeMat.uniforms.tScene.value = this.sceneRT.texture;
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
    r.clear();
    r.render(this.scene, this.camera);

    const prevAutoClear = r.autoClear;
    r.autoClear = false;

    if (this.bloomEnabled) {
      // Pass 2: 1/4-res soft-knee bright extract
      this.quadMesh.material = this.thresholdMat;
      r.setRenderTarget(this.bloomRT1);
      r.render(this.quadScene, this.quadCam);

      // Pass 3a: Horizontal 9-tap (5 bilinear fetch) blur
      this.quadMesh.material = this.blurMat;
      this.blurMat.uniforms.tInput.value = this.bloomRT1.texture;
      this.blurMat.uniforms.uDir.value.set(this.blurStepX, 0);
      r.setRenderTarget(this.bloomRT2);
      r.render(this.quadScene, this.quadCam);

      // Pass 3b: Vertical 9-tap (5 bilinear fetch) blur
      this.blurMat.uniforms.tInput.value = this.bloomRT2.texture;
      this.blurMat.uniforms.uDir.value.set(0, this.blurStepY);
      r.setRenderTarget(this.bloomRT1);
      r.render(this.quadScene, this.quadCam);
    }

    // Pass 4: Composite bloom + ACESFilmic + sRGB + grade straight to screen
    this.compositeMat.uniforms.uExposure.value = r.toneMappingExposure;
    this.quadMesh.material = this.compositeMat;
    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCam);

    r.autoClear = prevAutoClear;
  }

  dispose(): void {
    this.sceneRT.dispose();
    this.bloomRT1.dispose();
    this.bloomRT2.dispose();
    this.triGeo.dispose();
    this.thresholdMat.dispose();
    this.blurMat.dispose();
    this.compositeMat.dispose();
  }
}
