import * as THREE from 'three';
import { TeamKit } from '../types/game';
import { RiderLook } from '../data/riderLook';
import { RiderStyle } from '../data/style';
import { assetManager } from './AssetManager';
import { CyclistRig } from './CyclistRig';
import { loadRiderAssets } from './riderAssets';
import { releaseRenderer } from './releaseRenderer';

export type StudioView = 'all' | 'face' | 'body' | 'legs' | 'bars' | 'frame' | 'wheels' | 'chain' | 'win';

/** Where the camera looks (height, forward) and how close it comes, in metres from the rider. */
const VIEWS: Record<StudioView, { y: number; z: number; dist: number; angle: number | null }> = {
  all: { y: 0.8, z: 0, dist: 4.5, angle: null },
  face: { y: 1.43, z: -0.32, dist: 1.25, angle: -1.95 },
  body: { y: 1.16, z: -0.08, dist: 2.3, angle: 1.05 },
  legs: { y: 0.44, z: 0.08, dist: 2.2, angle: -1.0 },
  bars: { y: 0.93, z: -0.45, dist: 1.5, angle: -1.75 },
  frame: { y: 0.62, z: 0, dist: 3.3, angle: -0.75 },
  win: { y: 1.02, z: 0, dist: 5.4, angle: -2.0 },
  chain: { y: 0.32, z: 0.27, dist: 1.6, angle: -0.8 },
  wheels: { y: 0.42, z: 0, dist: 3.2, angle: -0.85 },
};

export interface StudioOptions {
  kit: TeamKit;
  label: string;
  frameColor: string;
  rimDepthMm: number;
  helmetColor: string;
  look: RiderLook;
  style?: RiderStyle;
  cuffs?: boolean;
  view?: StudioView;
}

/** The rider on a turning floor, for the garage and the rider page. */
export class RiderStudio {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(27, 1, 0.05, 40);
  private rig: CyclistRig | null = null;
  private raf = 0;
  private lastTick = 0;
  private angle = -1.35;
  private turnTo: number | null = null;
  private tilt = 0.17;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private restSec = 0;
  private key: THREE.DirectionalLight;
  private showLeft = 0;
  private view: StudioView;
  private showView: StudioView = 'all';
  private lookAt = new THREE.Vector3(0, 0.8, 0);
  private dist = 4.5;
  private disposed = false;
  private latest: StudioOptions;
  private hasHelmet = true;
  private isCelebrating = false;
  private crank = 0;
  private resize: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, options: StudioOptions) {
    this.latest = options;
    this.view = options.view ?? 'all';
    this.angle = VIEWS[this.view].angle ?? this.angle;
    this.dist = VIEWS[this.view].dist;
    this.lookAt.y = VIEWS[this.view].y;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;

    const key = (this.key = new THREE.DirectionalLight('#fff3e2', 2.2));
    key.position.set(2.6, 4.4, 2.6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = key.shadow.camera.bottom = -1.5;
    key.shadow.camera.right = key.shadow.camera.top = 1.7;
    key.shadow.camera.far = 12;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.012;
    key.shadow.radius = 5;
    const rim = new THREE.DirectionalLight('#bfe3f0', 2.2);
    rim.position.set(-3.5, 2.6, -3);
    this.scene.add(key, rim, new THREE.HemisphereLight('#e9f3f5', '#27424b', 0.35));
    this.scene.environmentIntensity = 0.62;

    const floor = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.34, 0.05, 72), new THREE.MeshStandardMaterial({ color: '#17343e', roughness: 0.82 }));
    floor.position.y = -0.025;
    floor.receiveShadow = true;
    const line = new THREE.Mesh(new THREE.RingGeometry(1.235, 1.25, 96), new THREE.MeshBasicMaterial({ color: '#ffd21a' }));
    line.rotation.x = -Math.PI / 2;
    line.position.y = 0.002;
    this.scene.add(floor, line);

    void assetManager.loadHdri(r, 'assets/hdri/alps_field_1k.hdr').then((h) => {
      if (!this.disposed) this.scene.environment = h.envMap;
    });
    void loadRiderAssets()
      .then(() => this.build())
      .catch((e) => console.warn('Rider model could not be loaded', e));

    canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointermove', this.onMove);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(canvas);
    this.fit();

    document.addEventListener('visibilitychange', this.onVisibility);
    if (!document.hidden) {
      this.lastTick = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number) => {
    if (this.disposed || document.hidden) {
      this.raf = 0;
      return;
    }
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, (now - this.lastTick) / 1000);
    this.lastTick = now;
    this.step(dt);
    this.renderer.render(this.scene, this.camera);
  };

  private onVisibility = () => {
    if (document.hidden) {
      if (this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
      }
    } else if (!this.disposed && !this.raf) {
      this.lastTick = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  };

  private fit() {
    const w = this.canvas.clientWidth || 520;
    const h = this.canvas.clientHeight || 380;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private build() {
    if (this.disposed) return;
    const o = this.latest;
    if (this.rig) {
      this.scene.remove(this.rig.root);
      this.rig.dispose();
    }
    this.rig = new CyclistRig({ kit: o.kit, bibNumber: 1, bikeColor: o.frameColor, rimDepthMm: o.rimDepthMm, helmetColor: o.helmetColor, look: o.look, style: o.style, cuffs: o.cuffs, label: o.label, isShowpiece: true });
    this.rig.setCastShadow(true);
    this.rig.setLook(o.look, this.hasHelmet);
    this.scene.add(this.rig.root);
  }

  private step(dt: number) {
    this.showLeft = Math.max(0, this.showLeft - dt);
    const show = Math.min(1, this.showLeft / 0.9);
    const v = VIEWS[this.showLeft > 0.5 ? this.showView : this.view];
    this.restSec += dt;
    if (!this.dragging) {
      if (this.turnTo !== null) {
        const left = this.turnTo - this.angle;
        this.angle += left * Math.min(1, dt * 5);
        if (Math.abs(left) < 0.004) this.turnTo = null;
      } else if (v.angle === null) this.angle += dt * (0.32 + show * show * 7);
      else if (this.restSec > 0) this.angle += Math.sin(this.restSec * 0.5) * dt * 0.09 + dt * show * show * 7;
    }
    const ease = Math.min(1, dt * 4.5);
    this.dist += (v.dist - this.dist) * ease;
    // The point of interest turns with the rider
    this.lookAt.x += (Math.sin(this.angle) * v.z - this.lookAt.x) * ease;
    this.lookAt.z += (Math.cos(this.angle) * v.z - this.lookAt.z) * ease;
    this.lookAt.y += (v.y - this.lookAt.y) * ease;
    const flat = Math.cos(this.tilt) * this.dist;
    this.camera.position.set(this.lookAt.x + flat * 0.72, this.lookAt.y + Math.sin(this.tilt) * this.dist, this.lookAt.z + flat * 0.69);
    this.camera.lookAt(this.lookAt);
    this.key.intensity = 2.2 + show * 3;
    if (this.rig) {
      this.rig.celebrating = this.isCelebrating;
      this.crank += dt * (this.view === 'all' ? 5 : 2.2);
      this.rig.root.rotation.y = this.angle;
      this.rig.updatePose(this.crank, this.view === 'all' ? 6 : 1.6, 'seated', dt);
    }
  }

  private onDown = (e: PointerEvent) => {
    this.dragging = true;
    this.turnTo = null;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  };
  private onUp = () => {
    this.dragging = false;
  };
  private onMove = (e: PointerEvent) => {
    if (!this.dragging) return;
    this.angle += (e.clientX - this.lastX) * 0.01;
    this.tilt = Math.max(-0.08, Math.min(0.9, this.tilt + (e.clientY - this.lastY) * 0.005));
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  };

  setView(view: StudioView) {
    if (this.view === view) return;
    this.view = view;
    this.restSec = 0;
    const want = VIEWS[view].angle;
    // Turn the short way round
    if (want !== null) this.turnTo = want + Math.round((this.angle - want) / (Math.PI * 2)) * Math.PI * 2;
  }

  /** Spins the bike and brings the camera in on the part that was just fitted. */
  showOff(part: 'frame' | 'wheels' | 'helmet' | 'drivetrain') {
    this.showLeft = 1.9;
    this.showView = part === 'helmet' ? 'body' : part === 'frame' ? 'frame' : 'wheels';
  }

  setLook(look: RiderLook, hasHelmet = true) {
    this.latest = { ...this.latest, look };
    this.hasHelmet = hasHelmet;
    this.rig?.setLook(look, hasHelmet);
  }

  setStyle(style: RiderStyle) {
    this.latest = { ...this.latest, style };
    this.rig?.setStyle(style);
  }

  /** Lets go of the bars the way he would on the line. */
  setCelebrating(on: boolean) {
    this.isCelebrating = on;
  }

  updateVisuals(frameColor: string, rimDepthMm: number, helmetColor: string) {
    this.latest = { ...this.latest, frameColor, rimDepthMm, helmetColor };
    this.rig?.applyEquipmentVisuals(frameColor, rimDepthMm, helmetColor);
  }

  /** Swaps rider, kit, bike, look, and style in-place without recreating the WebGL context or HDRI. */
  setRider(options: StudioOptions) {
    this.latest = { ...options };
    this.hasHelmet = true;
    if (options.view) this.setView(options.view);
    if (this.rig) this.build();
  }

  dispose() {
    this.disposed = true;
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    this.resize.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointermove', this.onMove);
    this.rig?.dispose();
    releaseRenderer(this.renderer);
  }
}
