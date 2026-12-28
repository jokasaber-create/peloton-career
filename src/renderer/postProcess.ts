import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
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

/**
 * Single-pass broadcast camera grade applied in sRGB space after OutputPass:
 * subtle filmic S-curve contrast, luminance-preserving saturation, split-tone
 * warmth, and a soft radial lens vignette.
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

/**
 * Adaptive WebGL2 MSAA EffectComposer pipeline:
 * RenderPass -> subtle high-threshold UnrealBloomPass -> OutputPass -> CinematicGradePass.
 */
export class PostProcessPipeline {
  private readonly composer: EffectComposer;
  private readonly renderTarget: THREE.WebGLRenderTarget;
  private readonly bloomPass: UnrealBloomPass;
  private readonly outputPass: OutputPass;
  private readonly gradePass: ShaderPass;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    pixelRatio: number
  ) {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const samples = renderer.capabilities.isWebGL2 ? 4 : 0;

    this.renderTarget = new THREE.WebGLRenderTarget(Math.floor(safeW * pixelRatio), Math.floor(safeH * pixelRatio), {
      type: THREE.HalfFloatType,
      samples,
    });

    this.composer = new EffectComposer(renderer, this.renderTarget);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(safeW, safeH);

    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    const initial = getPostProcessConfig('sunny');
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(safeW * pixelRatio, safeH * pixelRatio),
      initial.bloomStrength,
      initial.bloomRadius,
      initial.bloomThreshold
    );
    this.composer.addPass(this.bloomPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.gradePass = new ShaderPass(CINEMATIC_GRADE_SHADER);
    this.composer.addPass(this.gradePass);
    this.setWeather('sunny');
  }

  setWeather(weather: StageWeather): void {
    const cfg = getPostProcessConfig(weather);
    this.bloomPass.strength = cfg.bloomStrength;
    this.bloomPass.threshold = cfg.bloomThreshold;
    this.bloomPass.radius = cfg.bloomRadius;
    this.gradePass.uniforms.uContrast.value = cfg.contrast;
    this.gradePass.uniforms.uSaturation.value = cfg.saturation;
    this.gradePass.uniforms.uVignette.value = cfg.vignette;
    this.gradePass.uniforms.uWarmth.value = cfg.warmth;
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    if (width <= 0 || height <= 0) return;
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(Math.max(1, width * pixelRatio), Math.max(1, height * pixelRatio));
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.gradePass.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
  }
}
