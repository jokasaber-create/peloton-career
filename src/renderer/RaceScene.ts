import * as THREE from 'three';
import {
  CameraMode,
  LiveRiderSimState,
  StageDefinition,
} from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import { CourseSample, CourseSpline } from '../engine/CourseSpline';
import { CyclistRig } from './CyclistRig';
import { getStageWeather } from '../data/weather';
import { getSunOffset } from './atmosphere';
import { Confetti } from './confetti';
import { RaceVehicles } from './raceVehicles';
import { buildRaceWorld, BuiltWorld } from './WorldBuilder';
import { assetManager } from './AssetManager';
import { formatSurname } from '../utils/format';
import { isUnderHud } from '../utils/hudLayout';

export const NAMEPLATE_POOL_SIZE = 6;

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

  /** Slow-motion orbit around the player as they cross the line. */
  private finish: { t: number; won: boolean; confetti: Confetti | null } | null = null;

  // Adaptive quality: sharpness first gives way, then the roadside grass, until the ride is smooth
  private pixelRatio = 1;
  private slowWindows = 0;
  private readonly fixedQuality = new URLSearchParams(window.location.search).get('quality') === 'high';

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    // Capped at 1.5x pixelRatio so 4K/HiDPI screens stay silky smooth
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.25, 950);
    this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
  }

  resize(w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  startFinishMoment(won: boolean) {
    this.finish = { t: 0, won, confetti: null };
  }

  private adaptQuality() {
    if (this.fixedQuality || document.hidden) return;
    this.slowWindows = this.currentFps < 47 ? this.slowWindows + 1 : 0;
    if (this.slowWindows < 5) return;
    this.slowWindows = 0;
    if (this.pixelRatio > 0.75) {
      this.pixelRatio = Math.max(0.75, this.pixelRatio * 0.84);
      this.renderer.setPixelRatio(this.pixelRatio);
    } else {
      this.world?.setLowDetail();
    }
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
    opts: { seasonNumber?: number } = {}
  ) {
    this.vehicles?.dispose();
    this.vehicles = null;
    this.clearRigs();
    if (this.world) {
      this.world.dispose();
      this.world = null;
    }
    this.spline = spline;
    const weather = getStageWeather(stage, opts.seasonNumber);
    this.sunOffset.copy(getSunOffset(weather));
    this.world = await buildRaceWorld(this.renderer, this.scene, stage, spline, onProgress, weather);
    if (stage.format === 'road') this.vehicles = new RaceVehicles(this.scene, spline);

    for (const r of riders) {
      const team = getTeamById(r.teamId);
      const rig = new CyclistRig(
        team.kit,
        r.bibNumber,
        r.jerseyOverride,
        r.bikeColor,
        r.rimDepthMm,
        r.helmetColor,
        r.isPlayer
      );
      this.scene.add(rig.root);
      this.rigs.set(r.id, rig);
    }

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
        this.adaptQuality();
      }
    }
    if (!this.spline) return { crowdIntensity: 0, fps: this.currentFps };

    const a = Math.max(0, Math.min(1, interpAlpha));
    const realDt = Math.max(0, dtSec);
    // Everything but the camera runs in slow motion on the line
    const safeDt = this.finish ? realDt * 0.07 : realDt;
    const player = riders.find((r) => r.isPlayer) ?? riders[0];
    const playerDist = player
      ? (player.prevDistanceM ?? player.distanceM) + (player.distanceM - (player.prevDistanceM ?? player.distanceM)) * a
      : 0;
    const playerLat = player
      ? (player.prevLateralOffsetM ?? player.lateralOffsetM) + (player.lateralOffsetM - (player.prevLateralOffsetM ?? player.lateralOffsetM)) * a
      : 0;

    // Reset top-8 shadow caster candidate slots (zero allocation)
    for (let k = 0; k < 8; k++) {
      this.shadowCandidateRigs[k] = null;
      this.shadowCandidateDists[k] = Infinity;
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
      if (!r.isPlayer && this.cameraMode === 'chase' && !this.finish && rDist < playerDist - 3.0) {
        rig.root.visible = false;
        continue;
      }
      rig.root.visible = true;
      const rLat = (r.prevLateralOffsetM ?? r.lateralOffsetM) + (r.lateralOffsetM - (r.prevLateralOffsetM ?? r.lateralOffsetM)) * a;
      const prevC = r.prevCrankAngleRad ?? r.crankAngleRad;
      let deltaC = (r.crankAngleRad - prevC + Math.PI * 2) % (Math.PI * 2);
      if (deltaC > Math.PI) deltaC -= Math.PI * 2;
      const rCrank = prevC + deltaC * a;

      const s = this.spline.sampleAtDistanceInto(rDist, this.sampleScratch);

      rig.root.position.copy(s.position).addScaledVector(s.right, rLat);
      rig.root.rotation.set(Math.atan(s.grade), s.headingRad, 0, 'YXZ');
      // Skip 2-bone IK pose updates when non-player rider is behind camera or very far away
      if (r.isPlayer || (rDist >= playerDist - 12 && Math.abs(rDist - playerDist) <= 48)) {
        rig.updatePose(rCrank, r.speedMs, r.effortState, safeDt);
      }

      if (r.isPlayer) {
        rig.setCastShadow(true);
        rig.setDetailLevel(true);
      } else {
        const distToPlayer = Math.hypot(rDist - playerDist, rLat - playerLat);
        rig.setDetailLevel(distToPlayer <= 28);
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

    // Apply shadow toggling strictly to changed rigs (player + at most 8 nearest riders)
    for (let k = 0; k < 8; k++) {
      const prevRig = this.prevShadowRigs[k];
      if (!prevRig) continue;
      let stillActive = false;
      for (let j = 0; j < 8; j++) {
        if (this.shadowCandidateRigs[j] === prevRig) {
          stillActive = true;
          break;
        }
      }
      if (!stillActive) prevRig.setCastShadow(false);
    }
    for (let k = 0; k < 8; k++) {
      const cand = this.shadowCandidateRigs[k];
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
        // Snap directional shadow target to texel grid (60m frustum / 1024px) to prevent edge shimmer
        const texelStep = 60 / 1024;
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
        this.prevCameraMode = this.cameraMode;
      }

      const cobbleShake =
        player.surface === 'cobbles' && player.speedMs > 5
          ? Math.sin(this.elapsed * 42) * 0.04
          : 0;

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
          this.modeOffset.y += 3.5 + cobbleShake;
          this.modeLookOffset.copy(this.smoothTangent).multiplyScalar(16);
          this.modeLookOffset.y -= 0.25;
        } else if (this.cameraMode === 'peloton') {
          this.modeOffset
            .copy(this.smoothTangent)
            .multiplyScalar(-3.7)
            .addScaledVector(this.smoothRight, 0.8);
          this.modeOffset.y += 1.9 + cobbleShake;
          this.modeLookOffset.copy(this.smoothTangent).multiplyScalar(14);
          this.modeLookOffset.y += 1.25;
        } else if (this.cameraMode === 'moto') {
          this.modeOffset
            .copy(this.smoothTangent)
            .multiplyScalar(5.2)
            .addScaledVector(this.smoothRight, 4.2);
          this.modeOffset.y += 1.85 + cobbleShake;
          this.modeLookOffset.set(0, 1.15, 0);
        } else {
          this.modeOffset.copy(this.smoothTangent).multiplyScalar(-0.15);
          this.modeOffset.y += 1.48 + cobbleShake * 1.4;
          this.modeLookOffset.copy(this.smoothTangent).multiplyScalar(25);
          this.modeLookOffset.y += 1.15;
        }

        if (this.modeBlend < 1) {
          const switchS = 1 - Math.exp(-9.0 * safeDt);
          this.prevModeOffset.lerp(this.modeOffset, switchS);
          this.prevModeLookOffset.lerp(this.modeLookOffset, switchS);
          if (
            this.prevModeOffset.distanceToSquared(this.modeOffset) < 0.0004 &&
            this.prevModeLookOffset.distanceToSquared(this.modeLookOffset) < 0.0004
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

      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);

      const targetFov = this.cameraMode === 'fpv' ? 68 : 54 + Math.min(12, player.speedMs * 0.55);
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        const fovS = 1 - Math.exp(-5 * safeDt);
        this.camera.fov += (targetFov - this.camera.fov) * fovS;
        this.camera.updateProjectionMatrix();
      }

      // Update pooled nameplate DOM elements directly (0 React state calls per frame!)
      if (nameplateEls && nameplateEls.length > 0) {
        let used = 0;
        if (this.cameraMode !== 'fpv') {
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
            if (!r.isStar && !r.isTeammate && r.position > 6 && distDiff > 14) continue;
            // Tier 0: stars & teammates ahead (then behind); Tier 1: pack riders ahead (then behind)
            const tierBias = r.isStar || r.isTeammate ? 0 : 1000;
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
              el.dataset.tone = r.isTeammate ? 'mate' : r.isStar ? 'star' : 'pack';
              const lastName = formatSurname(r.name);
              const nextTxt = `${r.teamCode} ${lastName} ${distDiff >= 0 ? '+' : ''}${Math.round(distDiff)}m`;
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
      if (f.won) {
        playerRig.celebrating = true;
        playerRig.updatePose(player.crankAngleRad, 0, 'seated', realDt);
        if (!f.confetti) f.confetti = new Confetti(this.scene, playerRig.root.position);
        f.confetti.update(f.t);
      }
      const k = Math.min(1, f.t / 4.5);
      const ease = k * k * (3 - 2 * k);
      const ang = 0.75 - ease * 1.15;
      const rad = 4.9 - ease * 1.2;
      const at = playerRig.root.position;
      this.camera.position
        .copy(at)
        .addScaledVector(this.smoothTangent, Math.cos(ang) * rad)
        .addScaledVector(this.smoothRight, Math.sin(ang) * rad);
      this.camera.position.y += 1.05 + ease * 0.35;
      this.camLook.copy(at);
      this.camLook.y += f.won ? 1.35 : 1.1;
      this.camera.lookAt(this.camLook);
    }

    this.vehicles?.update(leaderDist, playerDist, this.elapsed, safeDt);
    this.world?.updateWeather(this.camera, this.elapsed);
    this.renderer.render(this.scene, this.camera);
    return { crowdIntensity, fps: this.currentFps };
  }

  private clearRigs() {
    this.finish?.confetti?.dispose();
    this.finish = null;
    for (const rig of this.rigs.values()) {
      rig.disposeMutableMaterials();
      this.scene.remove(rig.root);
    }
    this.rigs.clear();
    for (let k = 0; k < 8; k++) {
      this.prevShadowRigs[k] = null;
      this.shadowCandidateRigs[k] = null;
    }
  }

  dispose() {
    this.vehicles?.dispose();
    this.vehicles = null;
    this.clearRigs();
    this.world?.dispose();
    this.renderer.dispose();
  }
}

/**
 * Interactive 3D Bike Turntable Controller for the Garage view.
 */
export class GarageTurntableController {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private rig: CyclistRig | null = null;
  private raf = 0;
  private angle = 0.65;
  private dragging = false;
  private lastX = 0;
  private key: THREE.DirectionalLight;
  private ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** Seconds left of the show for a new part, and where the camera looks meanwhile. */
  private showLeft = 0;
  private showAtY = 0.76;
  private lookY = 0.76;
  private zoom = 1;

  constructor(
    canvas: HTMLCanvasElement,
    primaryColor: string,
    secondaryColor: string,
    accentColor: string,
    frameColor: string,
    rimDepthMm: number,
    helmetColor: string
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.setSize(canvas.clientWidth || 520, canvas.clientHeight || 380, false);

    this.camera = new THREE.PerspectiveCamera(
      27,
      (canvas.clientWidth || 520) / (canvas.clientHeight || 380),
      0.1,
      50
    );
    this.camera.position.set(3.2, 1.55, 3.05);
    this.camera.lookAt(0, 0.76, 0);

    const hemi = new THREE.HemisphereLight('#f8fafc', '#1e293b', 0.9);
    const key = new THREE.DirectionalLight('#fffbeb', 2.4);
    key.position.set(3, 5, 4);
    key.castShadow = true;
    const rim = new THREE.DirectionalLight('#38bdf8', 1.4);
    rim.position.set(-4, 2, -3);
    this.scene.add(hemi, key, rim);
    this.key = key;

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.42, 1.5, 0.14, 48),
      new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.35, metalness: 0.55 })
    );
    plinth.position.y = -0.07;
    plinth.receiveShadow = true;
    this.scene.add(plinth);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.42, 0.015, 8, 64),
      new THREE.MeshBasicMaterial({ color: '#facc15' })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.005;
    this.scene.add(ring);
    this.ring = ring;

    this.rig = new CyclistRig(
      { primary: primaryColor, secondary: secondaryColor, accent: accentColor, shorts: '#0f172a', helmet: helmetColor, bike: frameColor },
      1,
      'none',
      frameColor,
      rimDepthMm,
      helmetColor,
      false,
      true
    );
    this.rig.setCastShadow(true);
    this.scene.add(this.rig.root);

    assetManager.loadHdri(this.renderer, 'assets/hdri/alps_field_1k.hdr').then((h) => {
      this.scene.environment = h.envMap;
    });

    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
    });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointermove', this.onMove);

    let last = performance.now();
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.showLeft = Math.max(0, this.showLeft - dt);
      const show = Math.min(1, this.showLeft / 0.9);
      if (!this.dragging) this.angle += dt * (0.42 + show * show * 7);
      const ease = Math.min(1, dt * 5);
      this.lookY += ((this.showLeft > 0.5 ? this.showAtY : 0.76) - this.lookY) * ease;
      this.zoom += ((this.showLeft > 0.5 ? 1.5 : 1) - this.zoom) * ease;
      if (Math.abs(this.zoom - this.camera.zoom) > 0.0005) {
        this.camera.zoom = this.zoom;
        this.camera.updateProjectionMatrix();
      }
      this.camera.lookAt(0, this.lookY, 0);
      this.key.intensity = 2.4 + show * 3.2;
      this.ring.scale.setScalar(1 + show * 0.05);
      if (this.rig) {
        this.rig.root.rotation.y = this.angle;
        this.rig.updatePose(now * 0.005, 8, 'seated', dt);
      }
      this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private onUp = () => {
    this.dragging = false;
  };
  private onMove = (e: PointerEvent) => {
    if (!this.dragging) return;
    this.angle += (e.clientX - this.lastX) * 0.012;
    this.lastX = e.clientX;
  };

  /** Spins the bike and brings the camera in on the part that was just fitted. */
  showOff(part: 'frame' | 'wheels' | 'helmet' | 'drivetrain') {
    this.showLeft = 1.9;
    this.showAtY = part === 'helmet' ? 1.4 : part === 'frame' ? 0.7 : 0.42;
  }

  updateVisuals(frameColor: string, rimDepthMm: number, helmetColor: string) {
    this.rig?.applyEquipmentVisuals(frameColor, rimDepthMm, helmetColor);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointermove', this.onMove);
    this.rig?.disposeMutableMaterials();
    this.renderer.dispose();
  }
}
