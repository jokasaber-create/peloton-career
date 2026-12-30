import * as THREE from 'three';
import {
  CameraMode,
  LiveRiderSimState,
  StageDefinition,
} from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import { CourseSample, CourseSpline } from '../engine/CourseSpline';
import { CyclistRig } from './CyclistRig';
import { loadRiderAssets } from './riderAssets';
import type { FanSupport } from '../engine/fans';
import { RiderStyle, styleForRider } from '../data/style';
import { DEFAULT_LOOK, lookForRider, RiderLook } from '../data/riderLook';
import { getStageWeather, StageWeather } from '../data/weather';
import { getSunOffset } from './atmosphere';
import { RoadSpray } from './spray';
import { Confetti } from './confetti';
import { chooseEffort, climbCameraLookOffset, computeCameraBankRad, computeRoadVibrationM, shouldBikeThrow, TIRED_STAMINA_PCT } from './riderPose';
import { RaceVehicles } from './raceVehicles';
import { RACE_LOOPS } from './AudioEngine';
import { breather } from './breathe';
import { ambientLoops, surroundings } from './ambience';
import { prepareLoops } from './soundShelf';
import { warmUp } from './warmUp';
import { LAND_LOOKS } from './landscapeLooks';
import { buildRaceWorld, BuiltWorld } from './WorldBuilder';
import { computeSpeedFocus, computeSunGlareFactor, formatGpuRendererLabel, PostProcessPipeline } from './postProcess';
import { QUALITY_STEPS, QualityLadder } from './qualityLadder';
import { Leanness, setLeannessIn } from './leanShading';
import { LeanSwap } from './leanSwap';
import { loadLadderMemory, saveLadderMemory } from './machineMemory';
import { releaseRenderer } from './releaseRenderer';
import { formatSurname } from '../utils/format';
import { isUnderHud } from '../utils/hudLayout';
import { computeStartBoxCameraPose } from '../engine/startBox';
import { clearFinishView, computeFinishCameraOrbit, finishCameraOffset, FinishNeighbour, FinishView } from '../engine/finishCamera';
export { computeFinishCameraOrbit };

export type GraphicsQuality = 'auto' | 'high' | 'balanced' | 'performance';
const GFX_QUALITY_KEY = 'peloton-career-gfx-quality';

export function getGraphicsQuality(): GraphicsQuality {
  try {
    const v = localStorage.getItem(GFX_QUALITY_KEY);
    if (v === 'auto' || v === 'high' || v === 'balanced' || v === 'performance') return v;
  } catch {}
  return 'auto';
}

export function saveGraphicsQuality(q: GraphicsQuality): void {
  try {
    localStorage.setItem(GFX_QUALITY_KEY, q);
  } catch {}
}

export const NAMEPLATE_POOL_SIZE = 6;

const REMEMBER_EVERY_MS = 30_000;
const TAPE_STEP_SEC = 0.05;
const TAPE_FRAMES = 115;
const TAPE_RIDERS = 64;
/** The replay slows down for the last moment before the line, and shows this much after it. */
const REPLAY_SLOW_SEC = 1;
const REPLAY_AFTER_SEC = 0.9;
const REPLAY_SLOW = 0.4;

export interface TvPicture {
  riderId: string;
  isAtLine: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
}

const MAX_SIDE_MS = 1.8;
const MAX_LEAN_RAD = 0.32;
/** Lean for each m/s sideways. */
const SIDE_LEAN_RAD = 0.09;

export class RaceSceneController {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private world: BuiltWorld | null = null;
  private rigs = new Map<string, CyclistRig>();
  private spline: CourseSpline | null = null;
  private camPos = new THREE.Vector3(0, 4, 8);
  private camLook = new THREE.Vector3(0, 1, -10);
  private cameraMode: CameraMode = 'chase';
  private elapsed = 0;

  // Reusable zero-GC scratch objects for 60–144 FPS smoothness
  private sampleScratch: CourseSample = {
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    grade: 0,
    gradePct: 0,
    surface: 'asphalt',
    curvature: 0,
    headingRad: 0,
    distanceM: 0,
  };
  private playerSampleScratch: CourseSample = {
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    grade: 0,
    gradePct: 0,
    surface: 'asphalt',
    curvature: 0,
    headingRad: 0,
    distanceM: 0,
  };
  private pPos = new THREE.Vector3();
  private desiredPos = new THREE.Vector3();
  private desiredLook = new THREE.Vector3();
  private projScratch = new THREE.Vector3();
  private smoothTangent = new THREE.Vector3(0, 0, -1);
  private smoothRight = new THREE.Vector3(1, 0, 0);
  private worldUp = new THREE.Vector3(0, 1, 0);
  private smoothPlayerLat = 0;
  private modeOffset = new THREE.Vector3();
  private modeLookOffset = new THREE.Vector3();
  private prevModeOffset = new THREE.Vector3();
  private prevModeLookOffset = new THREE.Vector3();
  private modeBlend = 1;
  private modeBlendSec = 0;
  private prevCameraMode: CameraMode = 'chase';
  /** Screen boxes of the HUD panels (left, top, right, bottom each) that nameplates stay clear of. */
  readonly hudPanels = new Float32Array(16);
  hudScale = 1;
  private placedPlateX = new Float32Array(NAMEPLATE_POOL_SIZE);
  private placedPlateY = new Float32Array(NAMEPLATE_POOL_SIZE);
  private nameplateOrder = new Int16Array(64);
  private nameplateDist = new Float32Array(64);
  private nameplateScore = new Float32Array(64);

  // Zero-GC top-8 nearest non-player shadow casters
  private prevShadowRigs: Array<CyclistRig | null> = Array(8).fill(null);
  private shadowCandidateRigs: Array<CyclistRig | null> = Array(8).fill(null);
  private shadowCandidateDists = new Float32Array(8);

  // Rolling 500ms FPS counter
  private fpsFrames = 0;
  private fpsAccumSec = 0;
  private currentFps = 60;

  private sunOffset = new THREE.Vector3(55, 85, 35);
  private vehicles: RaceVehicles | null = null;
  private spray: RoadSpray | null = null;
  private lowestM = 0;
  private climbedM = 1;

  /** Slow-motion orbit around the player as they cross the line. */
  /** A small television picture in a corner: who to show, and where it sits on the page in CSS pixels. */
  tv: TvPicture | null = null;
  private readonly tvCamera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 2500);
  private tvDist = -1;
  private tvSample: ReturnType<CourseSpline['sampleAtDistance']> | null = null;

  /** The last seconds before the line, rider by rider, for the replay: distance, place across the road, crank angle, speed. */
  private readonly tape = new Float32Array(TAPE_FRAMES * TAPE_RIDERS * 4);
  private tapeCount = 0;
  private tapeSec = 0;
  private replaySec: number | null = null;

  private finish: { t: number; won: boolean; celebrate: boolean; confetti: Confetti | null; view: FinishView | null; wanted: FinishView; lookAgainAt: number } | null = null;

  /** The first man over the line gets a moment with his arms in the air, when it is not the player. */
  private winnerRig: CyclistRig | null = null;
  private winnerSec = 0;
  private isTimeTrial = false;

  /** Optional IDs used to highlight season rivals and live attackers on nameplates. */
  rivalRiderId: string | null = null;
  activeAttackerId: string | null = null;
  /** 0..1 while the rolling Start Box intro camera sweep is active, null during racing. */
  startBoxProgress: number | null = null;
  /** The man whose wheel the player is asked to take. */
  wheelRiderId: string | null = null;
  private camTuckDrop = 0;
  private camLookCurve = 0;
  private camGradeLook = 0;
  private camBankRad = 0;
  private isGravelStage = false;
  private readonly camUpScratch = new THREE.Vector3(0, 1, 0);
  private currentWeather: StageWeather = 'sunny';
  private readonly sunDirScratch = new THREE.Vector3();
  private readonly camFwdScratch = new THREE.Vector3();
  private smoothSunGlare = 0;
  private smoothSpeedFocus = 0;

  get motoAheadM(): number | null {
    return this.vehicles?.motoAheadM ?? null;
  }

  readonly gpuRendererLabel: string;
  private quality: GraphicsQuality = 'auto';
  private postProcess: PostProcessPipeline | null = null;
  private postProcessEnabled = true;
  private readonly ladder = new QualityLadder();
  private lastFrameAt = 0;
  private isLoaded = false;
  private isDisposed = false;
  /** Rolling, shaking and speed effects are left out for riders who ask their system for less motion. */
  private readonly isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private fullDetailRiders = 3;
  private maxShadowRiders = 6;
  private lean: Leanness = 0;
  private leanSwap: LeanSwap | null = null;
  private rememberedAt = 0;
  private shadowsEnabled = true;
  private tvEnabled = true;
  private pixelRatio = 1;
  private readonly fixedQuality = new URLSearchParams(window.location.search).get('quality') === 'high';

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    // Start balanced at up to 1.25x DPR so HiDPI laptops stay silky smooth while 'high' allows 1.5x
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
    this.renderer.setPixelRatio(this.pixelRatio);
    // Asking after every shader makes the page wait for each of them
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    let rawGpu = '';
    try {
      const gl = this.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      rawGpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '') : '';
    } catch {
      rawGpu = '';
    }
    this.gpuRendererLabel = formatGpuRendererLabel(rawGpu);

    this.camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.25, 950);
    const w = canvas.clientWidth || 1280;
    const h = canvas.clientHeight || 720;
    this.resize(w, h);
    try {
      this.postProcess = new PostProcessPipeline(this.renderer, this.scene, this.camera, w, h, this.pixelRatio);
    } catch {
      this.postProcess = null;
    }
    this.probeScreen();
  }

  /** While the course loads nothing is drawn, so the frames that come show the screen's own pace. */
  private probeScreen() {
    let last = 0;
    const tick = (now: number) => {
      if (this.isLoaded) return;
      if (last > 0 && !document.hidden) this.ladder.probe(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  setQuality(q: GraphicsQuality) {
    this.rememberLevel();
    this.quality = q;
    this.leanSwap = null;
    this.ladder.reset(q === 'auto' ? loadLadderMemory(this.gpuRendererLabel) : null);
    this.shadowsEnabled = q !== 'performance';
    this.tvEnabled = q !== 'performance';
    this.renderer.shadowMap.enabled = this.shadowsEnabled;
    this.renderer.shadowMap.autoUpdate = true;
    this.setReceivesShadows(true);
    let maxRatio: number;
    if (q === 'auto') {
      maxRatio = this.useStep();
      this.lean = QUALITY_STEPS[this.ladder.step].lean;
    } else {
      maxRatio = { high: 1.5, balanced: 1, performance: 0.85 }[q];
      this.postProcessEnabled = q === 'high';
      this.fullDetailRiders = { high: QUALITY_STEPS[0].fullDetailRiders, balanced: 1, performance: 0 }[q];
      this.maxShadowRiders = { high: 8, balanced: 4, performance: 0 }[q];
      this.lean = ({ high: 0, balanced: 1, performance: 2 } as const)[q];
      if (q === 'performance') this.dropDecoration();
    }
    this.world?.setShadowMapSize(q === 'high' ? 1536 : 1024);
    this.applyLeanness();
    if (!this.postProcessEnabled) this.postProcess?.release();
    // Without this the last shadows drawn would stay lying on the road
    if (this.world) this.world.sunLight.castShadow = this.renderer.shadowMap.enabled;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, maxRatio);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.resize(this.renderer.domElement.clientWidth || 1280, this.renderer.domElement.clientHeight || 720);
  }

  private applyLeanness() {
    // On 'auto' the sky's light is there from the start: adding it later would mean new shaders for everything at once
    this.world?.setSkyProbe(this.lean > 0 || this.quality === 'auto');
    this.world?.setLeanness(this.lean);
    setLeannessIn(this.scene, this.lean);
  }

  resize(w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.postProcess?.setSize(w, h, this.pixelRatio);
  }

  startFinishMoment(won: boolean, celebrate = won) {
    this.finish = { t: 0, won, celebrate, confetti: null, view: null, wanted: { turnRad: 0, liftM: 0 }, lookAgainAt: 0 };
  }

  /** Fast enough to draw a second picture. */
  get hasPowerToSpare(): boolean {
    if (!this.tvEnabled) return false;
    return this.fixedQuality || this.quality === 'high' || !this.ladder.isSlow;
  }

  /** Shows the last metres again from the finish line. Returns how long it takes in ms, or 0 when there is too little on tape. */
  startReplay(): number {
    if (this.tapeCount < 60) return 0;
    this.finish?.confetti?.dispose();
    this.finish = null;
    this.replaySec = 0;
    for (const rig of this.rigs.values()) rig.lowerArms();
    return (Math.min(this.tapeCount, TAPE_FRAMES) * TAPE_STEP_SEC - REPLAY_SLOW_SEC + (REPLAY_SLOW_SEC + REPLAY_AFTER_SEC) / REPLAY_SLOW) * 1000;
  }

  /** One value from the tape at the replay's clock; past its end the riders roll on. */
  private onTape(rider: number, what: number, sec: number): number {
    const frames = Math.min(this.tapeCount, TAPE_FRAMES);
    const first = this.tapeCount - frames;
    const at = Math.min(frames - 1.001, sec / TAPE_STEP_SEC);
    const k = Math.floor(at);
    const a = this.tape[(((first + k) % TAPE_FRAMES) * TAPE_RIDERS + rider) * 4 + what];
    const b = this.tape[(((first + k + 1) % TAPE_FRAMES) * TAPE_RIDERS + rider) * 4 + what];
    if (what === 2) return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * (at - k);
    const endSpeed = this.tape[(((first + frames - 1) % TAPE_FRAMES) * TAPE_RIDERS + rider) * 4 + 3];
    const rollOn = what === 0 ? Math.max(0, sec - (frames - 1) * TAPE_STEP_SEC) * endSpeed : 0;
    return a + (b - a) * (at - k) + rollOn;
  }

  private writeTape(rider: number, dist: number, lat: number, crank: number, speed: number) {
    const at = ((this.tapeCount % TAPE_FRAMES) * TAPE_RIDERS + rider) * 4;
    this.tape[at] = dist;
    this.tape[at + 1] = lat;
    this.tape[at + 2] = crank;
    this.tape[at + 3] = speed;
  }

  private renderTv(tv: TvPicture) {
    const rig = this.rigs.get(tv.riderId);
    if (!rig || !this.spline) return;
    // From the motorbike just in front of him, or from the finish line
    const camDist = tv.isAtLine ? this.spline.totalLengthM + 10 : this.tvDist + 7.5;
    this.tvSample ??= this.spline.sampleAtDistance(0);
    const s = this.spline.sampleAtDistanceInto(camDist, this.tvSample);
    this.tvCamera.position.copy(s.position).addScaledVector(s.right, tv.isAtLine ? 3.5 : 2.6);
    this.tvCamera.position.y += 1.6;
    this.projScratch.copy(rig.root.position);
    this.projScratch.y += 1;
    const away = this.tvCamera.position.distanceTo(this.projScratch);
    this.tvCamera.fov = Math.max(8, Math.min(34, (2 * Math.atan(2.6 / away) * 180) / Math.PI));
    this.tvCamera.aspect = tv.w / Math.max(1, tv.h);
    this.tvCamera.updateProjectionMatrix();
    this.tvCamera.lookAt(this.projScratch);
    const canvas = this.renderer.domElement;
    const y = canvas.clientHeight - tv.y - tv.h;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(tv.x, y, tv.w, tv.h);
    this.renderer.setViewport(tv.x, y, tv.w, tv.h);
    this.renderer.render(this.scene, this.tvCamera);
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, canvas.clientWidth, canvas.clientHeight);
    this.renderer.shadowMap.autoUpdate = true;
  }

  /** Within six metres of the player, where every rider shows at least the middle level of detail. */
  /** Steps round the riders who stand between the camera and the player: at once on the cut to the line, then gently. */
  private finishView(f: NonNullable<typeof this.finish>, orbit: { angRad: number; radM: number; upM: number }, at: THREE.Vector3, lateralM: number, dt: number): FinishView {
    if (f.t >= f.lookAgainAt) {
      f.lookAgainAt = f.t + 0.2;
      const neighbours: FinishNeighbour[] = [];
      for (const rig of this.rigs.values()) {
        if (!rig.root.visible) continue;
        this.projScratch.subVectors(rig.root.position, at);
        const forwardM = this.projScratch.dot(this.smoothTangent);
        if (forwardM > -1.5 && forwardM < 7 && this.projScratch.lengthSq() > 0.01) neighbours.push({ forwardM, rightM: this.projScratch.dot(this.smoothRight) });
      }
      f.wanted = clearFinishView(orbit, lateralM, neighbours, f.wanted);
    }
    f.view ??= { ...f.wanted };
    const ease = 1 - Math.exp(-2.2 * dt);
    f.view.turnRad += (f.wanted.turnRad - f.view.turnRad) * ease;
    f.view.liftM += (f.wanted.liftM - f.view.liftM) * ease;
    return f.view;
  }

  private isClose(rig: CyclistRig): boolean {
    return rig.root.position.distanceToSquared(this.pPos) < 36;
  }

  private adaptQuality() {
    const now = performance.now();
    const ms = now - this.lastFrameAt;
    this.lastFrameAt = now;
    if (document.hidden) return;
    if (this.leanSwap) {
      // The ladder waits: what the change itself costs says nothing about the next picture
      if (!this.leanSwap.tick()) return;
      this.leanSwap = null;
      this.world?.setLeanness(this.lean);
      return;
    }
    const isNewStep = this.ladder.frame(ms);
    // Also now and then, for a tab that is simply closed
    if (now - this.rememberedAt > REMEMBER_EVERY_MS) this.rememberLevel();
    if (!isNewStep || this.fixedQuality || this.quality !== 'auto') return;
    const ratio = Math.min(window.devicePixelRatio || 1, this.useStep());
    if (!this.postProcessEnabled) this.postProcess?.release();
    const { lean } = QUALITY_STEPS[this.ladder.step];
    if (lean !== this.lean) {
      this.lean = lean;
      this.leanSwap = new LeanSwap(this.renderer, this.scene, this.camera, lean);
    }
    if (ratio !== this.pixelRatio) {
      this.pixelRatio = ratio;
      this.renderer.setPixelRatio(ratio);
      this.resize(this.renderer.domElement.clientWidth || 1280, this.renderer.domElement.clientHeight || 720);
    }
  }

  /** Takes over the ladder's step, apart from the surfaces. Returns the highest drawing resolution it allows. */
  private useStep(): number {
    const step = QUALITY_STEPS[this.ladder.step];
    this.postProcessEnabled = step.hasPostProcess;
    this.fullDetailRiders = step.fullDetailRiders;
    this.maxShadowRiders = step.shadowRiders;
    if (step.isBare && this.shadowsEnabled) {
      this.shadowsEnabled = false;
      this.tvEnabled = false;
      this.dropDecoration();
      // Switched off for real, every surface would need a new shader in the middle of the race
      this.renderer.shadowMap.autoUpdate = false;
      this.setReceivesShadows(false);
    }
    return step.maxPixelRatio;
  }

  private setReceivesShadows(on: boolean) {
    this.scene.traverse((o) => {
      if (!on && o.receiveShadow) {
        o.receiveShadow = false;
        o.userData.hadShadows = true;
      } else if (on && o.userData.hadShadows) {
        o.receiveShadow = true;
        o.userData.hadShadows = false;
      }
    });
  }

  private dropDecoration() {
    this.world?.setLowDetail();
    this.spray?.setLowDetail();
    for (const rig of this.rigs.values()) rig.setCastShadow(false);
  }

  private rememberLevel() {
    this.rememberedAt = performance.now();
    const { memory } = this.ladder;
    if (this.quality === 'auto' && !this.fixedQuality && memory) saveLadderMemory(this.gpuRendererLabel, memory);
  }

  setCameraMode(mode: CameraMode) {
    this.cameraMode = mode;
  }

  cycleCameraMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'peloton', 'heli', 'moto', 'fpv'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    return this.cameraMode;
  }

  async loadStage(
    stage: StageDefinition,
    spline: CourseSpline,
    riders: LiveRiderSimState[],
    onProgress?: (pct: number, label: string) => void,
    opts: { seasonNumber?: number; look?: RiderLook; style?: RiderStyle; cuffs?: boolean; fan?: FanSupport; weatherOverride?: StageWeather; isFreeRide?: boolean } = {}
  ) {
    this.vehicles?.dispose();
    this.vehicles = null;
    this.spray?.dispose();
    this.spray = null;
    this.clearRigs();
    if (this.world) {
      this.world.dispose();
      this.world = null;
    }
    this.spline = spline;
    const weather = opts.weatherOverride ?? getStageWeather(stage, opts.seasonNumber);
    this.currentWeather = weather;
    this.smoothSunGlare = 0;
    this.smoothSpeedFocus = 0;
    this.sunOffset.copy(getSunOffset(weather));
    this.postProcess?.setWeather(weather);
    // Under way while the world is built; a failure is dealt with where it is waited for
    loadRiderAssets().catch(() => {});
    this.world = await buildRaceWorld(this.renderer, this.scene, stage, spline, onProgress, weather, opts.fan, Boolean(opts.isFreeRide));
    this.world.sunLight.castShadow = this.renderer.shadowMap.enabled;
    this.world.setShadowMapSize(this.quality === 'high' ? 1536 : 1024);
    surroundings.ambience = this.world.ambience;
    this.isTimeTrial = stage.format === 'tt';
    this.isGravelStage = stage.landscape !== undefined && LAND_LOOKS[stage.landscape].hasGravel === true;
    this.camBankRad = 0;
    this.camera.up.set(0, 1, 0);
    const isDusty = weather !== 'rain' && this.isGravelStage;
    if (weather === 'rain' || isDusty) this.spray = new RoadSpray(this.scene, isDusty);
    let highestM = -Infinity;
    this.lowestM = Infinity;
    for (let d = 0; d <= spline.totalLengthM; d += 50) {
      const y = spline.sampleAtDistanceInto(d, this.sampleScratch).position.y;
      highestM = Math.max(highestM, y);
      this.lowestM = Math.min(this.lowestM, y);
    }
    this.climbedM = Math.max(1, highestM - this.lowestM);
    if (stage.format === 'road') this.vehicles = new RaceVehicles(this.scene, spline);

    await loadRiderAssets();
    const pause = breather();
    for (const r of riders) {
      await pause();
      if (this.isDisposed) return;
      const team = getTeamById(r.teamId);
      const rig = new CyclistRig({
        kit: team.kit,
        bibNumber: r.bibNumber,
        raceNumber: r.raceNumber,
        jersey: r.jerseyOverride,
        bikeColor: r.bikeColor,
        rimDepthMm: r.rimDepthMm,
        helmetColor: r.helmetColor,
        look: r.isPlayer ? (opts.look ?? DEFAULT_LOOK) : lookForRider(r.bibNumber),
        style: r.isPlayer ? opts.style : styleForRider(r.bibNumber, r.teamId),
        cuffs: r.isPlayer && opts.cuffs,
        label: team.shortName,
        isPlayer: r.isPlayer,
        isTimeTrial: this.isTimeTrial,
      });
      this.scene.add(rig.root);
      this.rigs.set(r.id, rig);
    }

    if (!this.shadowsEnabled) {
      this.dropDecoration();
      if (this.quality === 'auto') this.setReceivesShadows(false);
    }
    this.applyLeanness();

    const p = riders.find((x) => x.isPlayer) ?? riders[0];
    if (p) {
      const s = spline.sampleAtDistanceInto(p.distanceM, this.playerSampleScratch);
      this.smoothTangent.copy(s.tangent);
      this.smoothRight.copy(s.right);
      this.smoothPlayerLat = p.lateralOffsetM;
      this.prevCameraMode = this.cameraMode;
      this.modeBlend = 1;
      this.pPos.copy(s.position).addScaledVector(s.right, this.smoothPlayerLat);
      this.camPos.copy(this.pPos).addScaledVector(s.tangent, -7.4).addScaledVector(s.right, 0.25);
      this.camPos.y += 3.5;
      this.camLook.copy(this.pPos).addScaledVector(s.tangent, 16);
      this.camLook.y -= 0.25;
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    }
    await prepareLoops([...Object.entries(RACE_LOOPS), ...ambientLoops(this.world.ambience, weather === 'rain')]);
    if (this.isDisposed) return;
    await warmUp(this.renderer, this.scene, this.camera, new Set([...this.rigs.values()].map((r) => r.jerseyTexture)), () => this.isDisposed);
  }

  /**
   * Renders one silky-smooth interpolated frame using pooled DOM refs for nameplates (0 React re-renders per frame!).
   */
  renderFrame(
    riders: LiveRiderSimState[],
    dtSec: number,
    interpAlpha: number,
    nameplateEls?: Array<HTMLDivElement | null>
  ): { crowdIntensity: number; fps: number } {
    this.elapsed += dtSec;
    if (dtSec > 0) {
      this.fpsFrames += 1;
      this.fpsAccumSec += dtSec;
      if (this.fpsAccumSec >= 0.5) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccumSec);
        this.fpsFrames = 0;
        this.fpsAccumSec = 0;
      }
      this.adaptQuality();
    }
    if (!this.isLoaded) {
      this.isLoaded = true;
      this.ladder.endProbe();
    }
    if (!this.spline) return { crowdIntensity: 0, fps: this.currentFps };

    const a = Math.max(0, Math.min(1, interpAlpha));
    const realDt = Math.max(0, dtSec);
    // Everything but the camera runs in slow motion on the line
    const safeDt = this.finish ? realDt * 0.07 : realDt;
    const player = riders.find((r) => r.isPlayer) ?? riders[0];
    if (player) surroundings.distM = player.distanceM;
    if (this.replaySec !== null) {
      const left = Math.min(this.tapeCount, TAPE_FRAMES) * TAPE_STEP_SEC - this.replaySec;
      this.replaySec += realDt * (left < REPLAY_SLOW_SEC ? REPLAY_SLOW : 1);
    }
    const replaySec = this.replaySec;
    const playerIdx = player ? riders.indexOf(player) : 0;
    let isTaping = false;
    if (player && replaySec === null && !this.finish && !this.isTimeTrial && riders.length <= TAPE_RIDERS && this.spline.totalLengthM - player.distanceM < 260) {
      this.tapeSec += realDt;
      if (this.tapeSec >= TAPE_STEP_SEC) {
        this.tapeSec %= TAPE_STEP_SEC;
        isTaping = true;
      }
    }
    const prevTvDist = this.tvDist;
    this.tvDist = -1;
    const playerDist = replaySec !== null ? this.onTape(playerIdx, 0, replaySec) : player
      ? (player.prevDistanceM ?? player.distanceM) + (player.distanceM - (player.prevDistanceM ?? player.distanceM)) * a
      : 0;
    const playerLat = replaySec !== null ? this.onTape(playerIdx, 1, replaySec) : player
      ? (player.prevLateralOffsetM ?? player.lateralOffsetM) + (player.lateralOffsetM - (player.prevLateralOffsetM ?? player.lateralOffsetM)) * a
      : 0;

    // Reset top-8 shadow caster candidate slots (zero allocation)
    for (let k = 0; k < 8; k++) {
      this.shadowCandidateRigs[k] = null;
      this.shadowCandidateDists[k] = Infinity;
    }

    if (this.winnerRig && this.replaySec === null) {
      this.winnerSec += realDt;
      this.winnerRig.celebrating = this.winnerSec < 3;
    }

    let crowdIntensity = 0;
    let leaderDist = 0;

    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      const rig = this.rigs.get(r.id);
      if (!rig) continue;
      if (r.distanceM > leaderDist) leaderDist = r.distanceM;

      let rDist = (r.prevDistanceM ?? r.distanceM) + (r.distanceM - (r.prevDistanceM ?? r.distanceM)) * a;
      if (r.finished || this.finish) {
        rig.coastM = Math.min(120, rig.coastM + r.speedMs * safeDt);
        rDist += rig.coastM;
      }
      if (replaySec !== null) rDist = this.onTape(i, 0, replaySec);
      const isOnTv = this.tv !== null && r.id === this.tv.riderId;
      if (isOnTv) this.tvDist = rDist;
      if (replaySec === null && !r.isPlayer && this.cameraMode === 'chase' && this.modeBlend >= 1 && !this.finish && rDist < playerDist - 9.0) {
        rig.root.visible = false;
        if (isTaping) this.writeTape(i, rDist, r.lateralOffsetM, r.crankAngleRad, r.speedMs);
        continue;
      }
      rig.root.visible = true;
      const rLat = replaySec !== null ? this.onTape(i, 1, replaySec) : (r.prevLateralOffsetM ?? r.lateralOffsetM) + (r.lateralOffsetM - (r.prevLateralOffsetM ?? r.lateralOffsetM)) * a;
      const prevC = r.prevCrankAngleRad ?? r.crankAngleRad;
      let deltaC = (r.crankAngleRad - prevC + Math.PI * 2) % (Math.PI * 2);
      if (deltaC > Math.PI) deltaC -= Math.PI * 2;
      const rCrank = replaySec !== null ? this.onTape(i, 2, replaySec) : rig.ownCrankRad(prevC + deltaC * a);
      if (isTaping) this.writeTape(i, rDist, rLat, rCrank, r.speedMs);

      const s = this.spline.sampleAtDistanceInto(rDist, this.sampleScratch);

      rig.root.position.copy(s.position).addScaledVector(s.right, rLat);
      // A bike goes sideways by steering and leaning, never by sliding
      if (safeDt > 0) {
        const sideMs = rig.lastLatM === null ? 0 : Math.max(-MAX_SIDE_MS, Math.min(MAX_SIDE_MS, (rLat - rig.lastLatM) / safeDt));
        rig.sideMs += (sideMs - rig.sideMs) * Math.min(1, safeDt * 5);
        rig.lastLatM = rLat;
      }
      const steerRad = Math.atan(rig.sideMs / Math.max(4, r.speedMs));
      const curveLean = Math.max(-MAX_LEAN_RAD, Math.min(MAX_LEAN_RAD, (r.speedMs * r.speedMs * s.curvature) / 9.81));
      const leanRad = r.isPlayer && this.cameraMode === 'fpv' ? 0 : curveLean + rig.sideMs * SIDE_LEAN_RAD;
      rig.root.rotation.set(Math.atan(s.grade), s.headingRad - steerRad, 0, 'YXZ');
      rig.targetBankRad = -leanRad;
      rig.isOver = replaySec !== null ? rDist >= this.spline.totalLengthM : r.finished || (this.finish !== null && rDist >= this.spline.totalLengthM);
      if (r.finished && r.position === 1 && !r.isPlayer && !this.winnerRig && !this.finish && !this.isTimeTrial) {
        this.winnerRig = rig;
        this.winnerSec = 0;
      }
      if (replaySec !== null) rig.celebrating = r.position === 1 && rig.isOver;
      rig.gradePct = s.gradePct;
      rig.speedMs = r.speedMs;
      let effort = r.effortState;
      if (!r.isPlayer) {
        const isAttacking = r.aiIntent === 'attack';
        rig.attackSec = isAttacking ? rig.attackSec + safeDt : 0;
        rig.isTired = r.staminaPct < TIRED_STAMINA_PCT;
        effort = chooseEffort(effort, isAttacking, rig.attackSec, s.gradePct, r.bibNumber, this.elapsed);
      }
      const distToLine = this.spline.totalLengthM - rDist;
      if (!this.isTimeTrial && !this.finish && replaySec === null && distToLine > 0 && distToLine <= 8.5 && effort === 'sprint') {
        let isClose = false;
        for (let j = 0; j < riders.length; j++) {
          if (j !== i && Math.abs(riders[j].distanceM - r.distanceM) <= 3.5) {
            isClose = true;
            break;
          }
        }
        rig.isThrowing = shouldBikeThrow(distToLine, effort, rig.celebrating, this.isTimeTrial, isClose);
      } else {
        rig.isThrowing = false;
      }
      // Skip 2-bone IK pose updates when non-player rider is behind camera or very far away
      if (r.isPlayer || isOnTv || (this.tv !== null && prevTvDist >= 0 && Math.abs(rDist - prevTvDist) < 12) || (rDist >= playerDist - (this.finish || replaySec !== null ? 30 : 12) && Math.abs(rDist - playerDist) <= 48)) {
        // Sitting up happens in real time, also while the finish runs in slow motion
        rig.updatePose(rCrank, r.speedMs, effort, rig.isOver ? realDt : safeDt, safeDt);
      }

      if (r.isPlayer) {
        rig.setCastShadow(this.shadowsEnabled);
        rig.setDetailLevel('near');
        rig.setFirstPerson(this.cameraMode === 'fpv' && !this.finish && this.modeBlend > 0.6);
      } else {
        // On the line the camera looks from the front, so the riders nearest to it are the ones to draw in full
        const distToPlayer = this.finish ? rig.root.position.distanceTo(this.camera.position) : Math.hypot(rDist - playerDist, rLat - playerLat);
        // The very nearest get the full model further down
        if (distToPlayer > 6) rig.setDetailLevel(distToPlayer <= 16 || isOnTv || replaySec !== null ? 'mid' : 'far');
        if (distToPlayer <= 14 && distToPlayer < this.shadowCandidateDists[7]) {
          let ins = 7;
          while (ins > 0 && distToPlayer < this.shadowCandidateDists[ins - 1]) {
            this.shadowCandidateDists[ins] = this.shadowCandidateDists[ins - 1];
            this.shadowCandidateRigs[ins] = this.shadowCandidateRigs[ins - 1];
            ins--;
          }
          this.shadowCandidateDists[ins] = distToPlayer;
          this.shadowCandidateRigs[ins] = rig;
        }
      }
    }

    // The spectators beside the finish camera are drawn in full too, so there one rider has to do
    const fullDetailRiders = this.finish ? Math.min(1, this.fullDetailRiders) : this.fullDetailRiders;
    for (let i = 0; i < riders.length; i++) {
      const rig = this.rigs.get(riders[i].id);
      if (!rig || !rig.root.visible || riders[i].isPlayer) continue;
      let rank = 8;
      for (let k = 0; k < 8; k++) if (this.shadowCandidateRigs[k] === rig) rank = k;
      if (rank < fullDetailRiders && this.shadowCandidateDists[rank] <= 6) rig.setDetailLevel('near');
      else if (rank < 8 || this.isClose(rig)) rig.setDetailLevel('mid');
    }

    // Apply shadow toggling strictly to changed rigs (player + at most maxShadowRiders nearest riders)
    const activeShadowLimit = this.shadowsEnabled ? this.maxShadowRiders : 0;
    for (let k = 0; k < 8; k++) {
      const prevRig = this.prevShadowRigs[k];
      if (!prevRig) continue;
      let stillActive = false;
      for (let j = 0; j < activeShadowLimit; j++) {
        if (this.shadowCandidateRigs[j] === prevRig) {
          stillActive = true;
          break;
        }
      }
      if (!stillActive) prevRig.setCastShadow(false);
    }
    for (let k = 0; k < 8; k++) {
      const cand = k < activeShadowLimit ? this.shadowCandidateRigs[k] : null;
      if (cand) cand.setCastShadow(true);
      this.prevShadowRigs[k] = cand;
    }

    if (player) {
      const ps = this.spline.sampleAtDistanceInto(playerDist, this.playerSampleScratch);

      // Frame-rate-independent exponential smoothing ONLY on basis, lateral offset, FOV & mode switch blend
      const basisS = 1 - Math.exp(-7.5 * safeDt);
      this.smoothTangent.lerp(ps.tangent, basisS).normalize();
      this.smoothRight.crossVectors(this.smoothTangent, this.worldUp).normalize();
      if (this.smoothRight.lengthSq() < 0.001) this.smoothRight.copy(ps.right);

      const latS = 1 - Math.exp(-10 * safeDt);
      this.smoothPlayerLat += (playerLat - this.smoothPlayerLat) * latS;
      this.pPos.copy(ps.position).addScaledVector(ps.right, this.smoothPlayerLat);

      if (this.world) {
        // Snap directional shadow target to texel grid dynamically to prevent edge shimmer at any shadow size
        const shCam = this.world.sunLight.shadow.camera;
        const texelStep = (shCam.right - shCam.left) / Math.max(1, this.world.sunLight.shadow.mapSize.x);
        const sx = Math.round(this.pPos.x / texelStep) * texelStep;
        const sy = Math.round(this.pPos.y / texelStep) * texelStep;
        const sz = Math.round(this.pPos.z / texelStep) * texelStep;
        this.world.sunLight.target.position.set(sx, sy, sz);
        this.world.sunLight.position.set(sx, sy, sz).add(this.sunOffset);
        this.world.sunLight.target.updateMatrixWorld();

        for (let i = 0; i < this.world.crowdLineDists.length; i++) {
          const dist = Math.abs(playerDist - this.world.crowdLineDists[i]);
          if (dist < 220) {
            crowdIntensity = Math.max(crowdIntensity, 1 - dist / 220);
          }
        }
        // Animate coastal windmills and finish crowd (crowd uploads gated inside WorldBuilder)
        for (let i = 0; i < this.world.spectatorAnimators.length; i++) {
          this.world.spectatorAnimators[i](this.elapsed, playerDist);
        }
      }

      if (this.prevCameraMode !== this.cameraMode) {
        this.prevModeOffset.subVectors(this.camPos, this.pPos);
        this.prevModeLookOffset.subVectors(this.camLook, this.pPos);
        this.modeBlend = 0;
        this.modeBlendSec = 0;
        this.prevCameraMode = this.cameraMode;
      }

      const cobbleShake = this.isCalm ? 0 : computeRoadVibrationM(player.speedMs, player.surface, this.isGravelStage, this.elapsed);
      const camModS = 1 - Math.exp(-5.0 * safeDt);
      const tuckTarget = player.effortState === 'tuck' ? (this.cameraMode === 'peloton' ? -0.15 : -0.22) : 0;
      this.camTuckDrop += (tuckTarget - this.camTuckDrop) * camModS;
      const lookCurveTarget = Math.max(-1.6, Math.min(1.6, ps.curvature * 140));
      this.camLookCurve += (lookCurveTarget - this.camLookCurve) * camModS;
      this.camGradeLook += (climbCameraLookOffset(ps.gradePct) - this.camGradeLook) * (1 - Math.exp(-3.5 * safeDt));
      const bankTarget =
        this.isCalm || this.finish || this.startBoxProgress !== null || replaySec !== null
          ? 0
          : computeCameraBankRad(player.speedMs, ps.curvature, this.cameraMode);
      this.camBankRad += (bankTarget - this.camBankRad) * camModS;

      if (this.cameraMode === 'heli') {
        this.desiredPos
          .copy(this.pPos)
          .addScaledVector(this.smoothTangent, -24)
          .addScaledVector(this.smoothRight, 26);
        this.desiredPos.y += 24;
        this.desiredLook.copy(this.pPos).addScaledVector(this.smoothTangent, 10);
        const heliS = 1 - Math.exp(-4.5 * safeDt);
        this.camPos.lerp(this.desiredPos, heliS);
        this.camLook.lerp(this.desiredLook, heliS);
      } else {
        // Anchor camera directly to interpolated player position + smoothed spline basis (zero longitudinal lag)
        if (this.cameraMode === 'chase') {
          this.modeOffset
            .copy(this.smoothTangent)
            .multiplyScalar(-7.4)
            .addScaledVector(this.smoothRight, 0.25);
          this.modeOffset.y += 3.5 + cobbleShake + this.camTuckDrop;
          this.modeLookOffset
            .copy(this.smoothTangent)
            .multiplyScalar(16)
            .addScaledVector(this.smoothRight, this.camLookCurve);
          this.modeLookOffset.y += -0.25 + this.camGradeLook;
        } else if (this.cameraMode === 'peloton') {
          this.modeOffset
            .copy(this.smoothTangent)
            .multiplyScalar(-3.7)
            .addScaledVector(this.smoothRight, 0.8);
          this.modeOffset.y += 1.9 + cobbleShake + this.camTuckDrop;
          this.modeLookOffset
            .copy(this.smoothTangent)
            .multiplyScalar(14)
            .addScaledVector(this.smoothRight, this.camLookCurve);
          this.modeLookOffset.y += 1.25 + this.camGradeLook;
        } else if (this.cameraMode === 'moto') {
          this.modeOffset
            .copy(this.smoothTangent)
            .multiplyScalar(5.2)
            .addScaledVector(this.smoothRight, 4.2);
          this.modeOffset.y += 1.85 + cobbleShake;
          this.modeLookOffset.set(0, 1.15, 0);
        } else {
          this.modeOffset.copy(this.smoothTangent).multiplyScalar(-0.15);
          this.modeOffset.y += 1.48 + cobbleShake * 1.4 + this.camTuckDrop;
          this.modeLookOffset
            .copy(this.smoothTangent)
            .multiplyScalar(25)
            .addScaledVector(this.smoothRight, this.camLookCurve);
          this.modeLookOffset.y += 1.15;
        }

        if (this.modeBlend < 1) {
          const switchS = 1 - Math.exp(-9.0 * safeDt);
          this.prevModeOffset.lerp(this.modeOffset, switchS);
          this.prevModeLookOffset.lerp(this.modeLookOffset, switchS);
          // In a bend the target keeps moving, so the change also ends on time
          this.modeBlendSec += safeDt;
          if (
            this.modeBlendSec > 1.2 ||
            (this.prevModeOffset.distanceToSquared(this.modeOffset) < 0.0004 &&
              this.prevModeLookOffset.distanceToSquared(this.modeLookOffset) < 0.0004)
          ) {
            this.modeBlend = 1;
            this.camPos.copy(this.pPos).add(this.modeOffset);
            this.camLook.copy(this.pPos).add(this.modeLookOffset);
          } else {
            this.camPos.copy(this.pPos).add(this.prevModeOffset);
            this.camLook.copy(this.pPos).add(this.prevModeLookOffset);
          }
        } else {
          this.camPos.copy(this.pPos).add(this.modeOffset);
          this.camLook.copy(this.pPos).add(this.modeLookOffset);
        }
      }

      if (this.startBoxProgress !== null && !this.finish && replaySec === null) {
        const sbPose = computeStartBoxCameraPose(this.startBoxProgress);
        this.camPos
          .copy(this.pPos)
          .addScaledVector(this.smoothTangent, sbPose.forwardM)
          .addScaledVector(this.smoothRight, sbPose.rightM);
        this.camPos.y += sbPose.upM;
        this.camLook
          .copy(this.pPos)
          .addScaledVector(this.smoothTangent, sbPose.lookForwardM);
        this.camLook.y += sbPose.lookUpM;
      }

      if (this.finish || this.startBoxProgress !== null || replaySec !== null || Math.abs(this.camBankRad) < 0.0001) {
        this.camera.up.set(0, 1, 0);
      } else {
        this.camUpScratch.copy(this.worldUp).addScaledVector(this.smoothRight, Math.sin(this.camBankRad)).normalize();
        this.camera.up.copy(this.camUpScratch);
      }
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);

      const sprintBoost = player.effortState === 'sprint' && !this.isCalm ? 3.5 : 0;
      const targetFov =
        (this.cameraMode === 'fpv'
          ? 64 + Math.min(12, player.speedMs * 0.45)
          : 54 + Math.min(12, player.speedMs * 0.55)) + sprintBoost;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        const fovS = 1 - Math.exp(-5 * safeDt);
        this.camera.fov += (targetFov - this.camera.fov) * fovS;
        this.camera.updateProjectionMatrix();
      }

      // Update pooled nameplate DOM elements directly (0 React state calls per frame!)
      if (nameplateEls && nameplateEls.length > 0) {
        let used = 0;
        if (this.cameraMode !== 'fpv' && this.startBoxProgress === null) {
          const w = this.renderer.domElement.clientWidth || 1280;
          const h = this.renderer.domElement.clientHeight || 720;

          const minDistDiff = this.cameraMode === 'chase' || this.cameraMode === 'peloton' ? 0.5 : -4;
          if (this.nameplateOrder.length < riders.length) {
            this.nameplateOrder = new Int16Array(riders.length);
            this.nameplateDist = new Float32Array(riders.length);
            this.nameplateScore = new Float32Array(riders.length);
          }

          let candCount = 0;
          for (let i = 0; i < riders.length; i++) {
            const r = riders[i];
            if (r.isPlayer) continue;
            const rDistInterp = (r.prevDistanceM ?? r.distanceM) + (r.distanceM - (r.prevDistanceM ?? r.distanceM)) * a;
            const distDiff = rDistInterp - playerDist;
            if (distDiff < minDistDiff || distDiff > 38) continue;
            const isRival = this.rivalRiderId !== null && r.id === this.rivalRiderId;
            const isAttacker = this.activeAttackerId !== null && r.id === this.activeAttackerId;
            const isWheel = this.wheelRiderId !== null && r.id === this.wheelRiderId;
            if (!isWheel && !r.isStar && !r.isTeammate && !isRival && !isAttacker && r.position > 6 && distDiff > 14) continue;
            // Tier 0: rivals, attackers, stars & teammates ahead (then behind); Tier 1: pack riders ahead (then behind)
            const tierBias = isWheel ? -1000 : r.isStar || r.isTeammate || isRival || isAttacker ? 0 : 1000;
            const dirScore = distDiff >= 0 ? distDiff : 50 + Math.abs(distDiff);
            this.nameplateOrder[candCount] = i;
            this.nameplateDist[candCount] = distDiff;
            this.nameplateScore[candCount] = tierBias + dirScore;
            candCount++;
          }

          // Zero-GC in-place insertion sort on prioritized candidate index array
          for (let p = 1; p < candCount; p++) {
            const ord = this.nameplateOrder[p];
            const dst = this.nameplateDist[p];
            const scr = this.nameplateScore[p];
            let q = p - 1;
            while (q >= 0 && this.nameplateScore[q] > scr) {
              this.nameplateOrder[q + 1] = this.nameplateOrder[q];
              this.nameplateDist[q + 1] = this.nameplateDist[q];
              this.nameplateScore[q + 1] = this.nameplateScore[q];
              q--;
            }
            this.nameplateOrder[q + 1] = ord;
            this.nameplateDist[q + 1] = dst;
            this.nameplateScore[q + 1] = scr;
          }

          for (let c = 0; c < candCount && used < nameplateEls.length; c++) {
            const r = riders[this.nameplateOrder[c]];
            const distDiff = this.nameplateDist[c];
            const rig = this.rigs.get(r.id);
            if (!rig || !rig.root.visible) continue;
            this.projScratch.set(rig.root.position.x, rig.root.position.y + 2.05, rig.root.position.z);
            this.projScratch.project(this.camera);
            if (this.projScratch.z < 0 || this.projScratch.z > 1) continue;
            const sx = (this.projScratch.x * 0.5 + 0.5) * w;
            const sy = (-this.projScratch.y * 0.5 + 0.5) * h;
            if (sx < 40 || sx > w - 40 || sy < 40 || sy > h) continue;
            if (isUnderHud(sx, sy, this.hudScale, this.hudPanels)) continue;

            let overlaps = false;
            for (let p = 0; p < used; p++) {
              if (
                Math.abs(sx - this.placedPlateX[p]) < 132 * this.hudScale &&
                Math.abs(sy - this.placedPlateY[p]) < 30 * this.hudScale
              ) {
                overlaps = true;
                break;
              }
            }
            if (overlaps) continue;
            this.placedPlateX[used] = sx;
            this.placedPlateY[used] = sy;

            const el = nameplateEls[used];
            if (el) {
              el.style.display = 'flex';
              el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
              const isRival = this.rivalRiderId !== null && r.id === this.rivalRiderId;
              const isAttacker = this.activeAttackerId !== null && r.id === this.activeAttackerId;
              const isWheel = this.wheelRiderId !== null && r.id === this.wheelRiderId;
              el.dataset.tone = isWheel ? 'wheel' : isRival ? 'rival' : isAttacker ? 'attack' : r.isTeammate ? 'mate' : r.isStar ? 'star' : 'pack';
              const lastName = formatSurname(r.name);
              const gapTxt = `${distDiff >= 0 ? '+' : ''}${Math.round(distDiff)}m`;
              const roleTag = r.isTeammate
                ? r.aiIntent === 'leadout' && r.leadoutPeelSide === undefined
                  ? ' LEAD'
                  : r.isChasePulling
                  ? ' PULL'
                  : ''
                : '';
              const nextTxt = isRival
                ? `RIVAL ${r.teamCode} ${lastName} ${gapTxt}`
                : isAttacker
                ? `⚡ ${r.teamCode} ${lastName} ${gapTxt}`
                : `${r.teamCode} ${lastName}${roleTag} ${gapTxt}`;
              if (el.textContent !== nextTxt) el.textContent = nextTxt;
            }
            used++;
          }
        }
        for (let k = used; k < nameplateEls.length; k++) {
          const el = nameplateEls[k];
          if (el && el.style.display !== 'none') el.style.display = 'none';
        }
      }
    }

    const playerRig = player ? this.rigs.get(player.id) : undefined;
    if (this.finish && playerRig) {
      const f = this.finish;
      f.t += realDt;
      if (f.celebrate) playerRig.celebrating = true;
      if (f.won) {
        if (!f.confetti) f.confetti = new Confetti(this.scene, playerRig.root.position);
        f.confetti.update(f.t);
      }
      const orbit = computeFinishCameraOrbit(f.t, f.celebrate);
      const at = playerRig.root.position;
      const view = this.finishView(f, orbit, at, player?.lateralOffsetM ?? 0, realDt);
      const offset = finishCameraOffset({ angRad: orbit.angRad + view.turnRad, radM: orbit.radM }, player?.lateralOffsetM ?? 0);
      this.camera.position
        .copy(at)
        .addScaledVector(this.smoothTangent, offset.forwardM)
        .addScaledVector(this.smoothRight, offset.rightM);
      this.camera.position.y += orbit.upM + view.liftM;
      this.camLook.copy(at);
      this.camLook.y += f.won && !f.celebrate ? 1.35 : orbit.lookUpM;
      this.camera.lookAt(this.camLook);
    }

    if (isTaping) this.tapeCount++;
    if (replaySec !== null) {
      // A long lens just past the line, following the rider in
      const s = this.spline.sampleAtDistanceInto(this.spline.totalLengthM + 26, this.sampleScratch);
      this.camera.position.copy(s.position).addScaledVector(s.right, 3.5);
      this.camera.position.y += 1.55;
      this.camLook.copy(this.pPos);
      this.camLook.y += 1.05;
      this.camera.lookAt(this.camLook);
      const away = this.camera.position.distanceTo(this.camLook);
      this.camera.fov = Math.max(4.5, Math.min(48, (2 * Math.atan(3.4 / away) * 180) / Math.PI));
      this.camera.updateProjectionMatrix();
    }

    this.vehicles?.update(leaderDist, playerDist, this.elapsed, safeDt);
    if (this.spray && playerRig) {
      this.spray.begin();
      const isRaised = !this.spray.isDust || player.surface === 'cobbles';
      if (isRaised) this.spray.add(playerRig.root.position, this.smoothTangent, player.speedMs);
      for (let k = 0; k < 7; k++) {
        const near = this.shadowCandidateRigs[k];
        if (near && isRaised) this.spray.add(near.root.position, this.smoothTangent, near.speedMs);
      }
      this.spray.end(this.smoothTangent, safeDt, this.renderer.domElement.height);
    }
    this.world?.updateWeather(this.camera, this.elapsed, (this.pPos.y - this.lowestM) / this.climbedM);
    // The small picture looks from elsewhere, and shares the shadows of the large one
    if (this.shadowsEnabled) this.world?.aimShadows(this.tv ? null : this.camera);
    if (this.postProcessEnabled && this.postProcess) {
      this.camera.updateMatrixWorld();
      this.sunDirScratch.copy(this.sunOffset).normalize();
      this.camera.getWorldDirection(this.camFwdScratch);
      const sunDot = this.camFwdScratch.dot(this.sunDirScratch);
      this.projScratch.copy(this.camera.position).addScaledVector(this.sunDirScratch, 500).project(this.camera);
      const sunU = this.projScratch.x * 0.5 + 0.5;
      const sunV = this.projScratch.y * 0.5 + 0.5;
      const rawGlare = this.projScratch.z <= 1 ? computeSunGlareFactor(sunDot, this.currentWeather) : 0;
      const suppressSpeed = this.isCalm || Boolean(this.finish) || this.startBoxProgress !== null || replaySec !== null || this.cameraMode === 'heli';
      const rawSpeed = player ? computeSpeedFocus(player.speedMs, player.effortState === 'sprint', suppressSpeed) : 0;
      const optS = 1 - Math.exp(-5.0 * realDt);
      this.smoothSunGlare += (rawGlare - this.smoothSunGlare) * optS;
      this.smoothSpeedFocus += (rawSpeed - this.smoothSpeedFocus) * optS;
      this.postProcess.setOptics(sunU, sunV, this.smoothSunGlare, this.smoothSpeedFocus);
      this.postProcess.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    if (this.tvEnabled && this.tv && this.tvDist >= 0) this.renderTv(this.tv);
    return { crowdIntensity, fps: this.currentFps };
  }

  private clearRigs() {
    this.finish?.confetti?.dispose();
    this.finish = null;
    this.winnerRig = null;
    for (const rig of this.rigs.values()) {
      rig.dispose();
      this.scene.remove(rig.root);
    }
    this.rigs.clear();
    for (let k = 0; k < 8; k++) {
      this.prevShadowRigs[k] = null;
      this.shadowCandidateRigs[k] = null;
    }
  }

  dispose() {
    this.rememberLevel();
    this.leanSwap = null;
    this.isLoaded = true;
    this.isDisposed = true;
    // Another scene may have taken over the road by now
    if (surroundings.ambience === this.world?.ambience) surroundings.ambience = null;
    this.vehicles?.dispose();
    this.vehicles = null;
    this.spray?.dispose();
    this.spray = null;
    this.postProcess?.dispose();
    this.postProcess = null;
    this.clearRigs();
    this.world?.dispose();
    releaseRenderer(this.renderer);
  }
}

