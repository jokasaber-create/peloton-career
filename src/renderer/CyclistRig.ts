import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { JerseyDesign, TeamKit } from '../types/game';
import { drawDesign, HEM_IS_LOWER, sleeveColor } from './jerseyDesigns';
import { RiderLook } from '../data/riderLook';
import { DEFAULT_STYLE, RiderStyle } from '../data/style';
import { CRANK, crankGeometry, drivetrainGeometry, lensGeometry, RimKey, WHEEL_R, wheelGeometry } from './cyclistGeometry';
import { DRAW_ORDER } from './drawOrder';
import { DetailLevel, riderParts } from './riderAssets';
import { applyLook, BodyUniforms, createBikeMaterial, createBodyMaterial, createBodyUniforms, createDrivetrainMaterial, createHeadwearMaterial, createWheelMaterial } from './riderMaterials';
import { RIDER_REST } from './riderMeshes';
import { habitsOf, isAeroPosition, isDrinkTime, isInDrops, RiderHabits, seatedLeanRad } from './riderPose';

const jerseyTexCache = new Map<string, THREE.CanvasTexture>();
const sharedMats = new Map<string, THREE.Material>();

/** The season leader's colours. Gold trim is also what a season winner keeps. */
const LEADER_CLOTH = '#6d28d9';
const GOLD = '#e2ad2b';

function createJerseyTexture(
  key: string,
  primary: string,
  secondary: string,
  accent: string,
  bibNumber: number,
  number: number,
  override: Jersey,
  label: string,
  design: JerseyDesign
): THREE.CanvasTexture {
  const fullKey = `${key}:${design}:${label}:${override}:${override === 'none' && number === bibNumber ? bibNumber % 10 : `n${number}`}`;
  const cached = jerseyTexCache.get(fullKey);
  if (cached) return cached;

  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  // Drawn on a 512 grid at twice the resolution. The middle is the middle of the back; the top is the collar
  ctx.scale(2, 2);
  const W = 512;
  const [main, lower, trim] =
    override === 'yellow'
      ? ['#fccb14', '#fccb14', '#16181d']
      : override === 'green'
      ? ['#13964a', '#13964a', '#f4f6f4']
      : override === 'polka'
      ? ['#f7f8f6', '#f7f8f6', '#d3202f']
      : override === 'leader'
      ? [LEADER_CLOTH, LEADER_CLOTH, GOLD]
      : [primary, secondary, accent];
  ctx.fillStyle = main;
  ctx.fillRect(0, 0, W, W);

  if (override === 'polka') {
    ctx.fillStyle = trim;
    for (let row = 0; row < 14; row++) {
      for (let x = (row % 2) * 16; x < W + 16; x += 32) {
        ctx.beginPath();
        ctx.ellipse(x, 8 + row * 38, 9.5, 13, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (override === 'none') {
    drawDesign(ctx, design, W, lower, trim);
  }

  // Team name across the shoulders and the chest, in whatever reads on the cloth
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  };
  const ink = (on: string) => (lum(on) > 135 ? '#11151b' : '#ffffff');
  if (label && override !== 'polka') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ink(main);
    const name = label.toUpperCase();
    ctx.font = '800 40px "Barlow Condensed", "Arial Narrow", Arial';
    ctx.fillText(name, W / 2, 178, 168);
    for (const x of [0, W]) ctx.fillText(name, x, 150, 128);
    ctx.font = '700 22px "Barlow Condensed", "Arial Narrow", Arial';
    ctx.fillStyle = ink(override === 'none' && !HEM_IS_LOWER.has(design) ? main : lower);
    ctx.fillText(name, W / 2, 488, 100);
  }

  // Collar, zip, side seams and rear pockets
  const stitch = (alpha: number, width: number, draw: () => void) => {
    ctx.strokeStyle = `rgba(4,8,20,${alpha})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    draw();
    ctx.stroke();
  };
  stitch(0.55, 2.2, () => {
    for (const x of [0.6, W - 0.6]) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, W);
    }
  });
  stitch(0.3, 1.4, () => {
    for (const x of [124, 388]) {
      ctx.moveTo(x, 130);
      ctx.lineTo(x, W);
    }
  });
  stitch(0.42, 1.8, () => {
    ctx.moveTo(170, 398);
    ctx.quadraticCurveTo(256, 408, 342, 398);
    for (const x of [170, 226, 286, 342]) {
      ctx.moveTo(x, 399);
      ctx.lineTo(x, 476);
    }
  });

  // A gel, a rain cape and a bar look out of the pockets
  if (override === 'none') {
    const things = [trim, '#e8e2d2', lower, '#20242b'];
    for (let k = 0; k < 3; k++) {
      if ((bibNumber * 7 + k * 5) % 3 === 0) continue;
      ctx.fillStyle = things[(bibNumber + k) % things.length];
      ctx.beginPath();
      ctx.roundRect(182 + k * 58, 384 + ((bibNumber + k) % 3) * 3, 26, 22, 5);
      ctx.fill();
    }
  }

  // Race number pinned low on the back
  ctx.save();
  ctx.translate(W / 2, 352);
  ctx.rotate(-0.02);
  ctx.fillStyle = 'rgba(4,8,20,0.25)';
  ctx.fillRect(-35, -34, 73, 72);
  ctx.fillStyle = '#fbfbf8';
  ctx.fillRect(-36, -36, 72, 72);
  ctx.fillStyle = '#14171c';
  ctx.font = '800 60px "Barlow Condensed", "Arial Narrow", Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), 0, 4, 62);
  ctx.fillStyle = '#9aa0a6';
  for (const [x, y] of [[-32, -32], [32, -32], [-32, 32], [32, 32]]) ctx.fillRect(x - 2.5, y - 0.7, 5, 1.4);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  jerseyTexCache.set(fullKey, tex);
  return tex;
}

const nameTexCache = new Map<string, THREE.CanvasTexture>();

/** The team's name as it stands on the down tube: white on clear, tinted by the paint shader. */
function frameName(label: string): THREE.CanvasTexture {
  const cached = nameTexCache.get(label);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = '#fff';
  ctx.font = 'italic 800 60px "Barlow Condensed", "Arial Narrow", Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.toUpperCase(), 256, 35, 490);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  nameTexCache.set(label, tex);
  return tex;
}

const contactShadowGeo = new THREE.PlaneGeometry(1.16, 1.16);
contactShadowGeo.rotateX(-Math.PI / 2);
contactShadowGeo.scale(0.6, 1, 1.45);
const haloGeo = new THREE.RingGeometry(0.48, 0.6, 32);
const BODY_BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.15);

const pickRim = (rimDepthMm: number): RimKey => (rimDepthMm >= 55 ? 'deep' : rimDepthMm >= 38 ? 'mid' : 'shallow');
const bottleColor = (kit: TeamKit) => (kit.primary.toLowerCase() === '#ffffff' ? kit.secondary : kit.primary);

const metalMat = new THREE.MeshStandardMaterial({ roughness: 0.34, metalness: 0.75, vertexColors: true });
const plainChainMat = createDrivetrainMaterial();
const FRAME_HEX = { black: '#0d0e11', white: '#eef0ee', gold: '#f0a93a' } as const;
const HELMET_ART = ['plain', 'stripe', 'split', 'dots', 'checker', 'gold'];
const FINISHES = ['gloss', 'matte', 'flake', 'chameleon'];
const PATTERNS = ['bands', 'fade', 'splash', 'marble'];
const WHEELS = ['black', 'tan', 'letters', 'colour'];
const CHAINS = ['steel', 'gold', 'oil'];
const SOCKS = ['plain', 'hoops', 'dots', 'argyle'];

/** Where the hands go when he wins, from the shoulder: out, up, forward. Then elbow pole, lean & head motion. */
interface VictoryPose {
  toR: [number, number, number];
  toL?: [number, number, number];
  poleR: [number, number, number];
  poleL?: [number, number, number];
  rightOnly?: boolean;
  lean: number;
  headPitch?: number;
  headYaw?: number;
  pumpFreq?: number;
  pumpAmp?: number;
}

const VICTORY: Record<RiderStyle['victory'], VictoryPose> = {
  arms: { toR: [0.23, 0.42, -0.12], poleR: [1.05, -0.6, 0.2], lean: 0.22 },
  wide: { toR: [0.54, 0.14, -0.05], poleR: [0.3, -1, 0.2], lean: 0.18, headPitch: 0.18 },
  fist: { toR: [0.06, 0.5, -0.2], poleR: [1, -0.3, 0.1], rightOnly: true, lean: 0.55, pumpFreq: 10, pumpAmp: 0.045 },
  point: { toR: [-0.1, 0.56, -0.1], poleR: [1, -0.2, 0], lean: 0.16, headPitch: 0.24 },
  shush: {
    toR: [-0.09, 0.06, -0.21],
    toL: [0.36, -0.16, -0.12],
    poleR: [0.95, -0.35, -0.2],
    poleL: [0.7, -0.8, 0.1],
    lean: 0.3,
    headPitch: -0.04,
    headYaw: 0.22,
    pumpFreq: 5,
    pumpAmp: 0.015,
  },
  bow: {
    toR: [0.46, -0.05, -0.08],
    poleR: [0.65, -0.85, 0.2],
    lean: 0.88,
    headPitch: -0.34,
    pumpFreq: 3.2,
    pumpAmp: 0.03,
  },
  flex: {
    toR: [0.22, 0.28, -0.12],
    poleR: [1.15, 0.05, 0.08],
    lean: 0.2,
    headPitch: 0.12,
    pumpFreq: 6,
    pumpAmp: 0.02,
  },
  salute: {
    toR: [-0.07, 0.29, -0.17],
    toL: [0.48, 0.08, -0.05],
    poleR: [1.05, -0.1, 0.05],
    poleL: [0.45, -0.9, 0.2],
    lean: 0.18,
    headPitch: 0.1,
    headYaw: -0.12,
    pumpFreq: 2.5,
    pumpAmp: 0.006,
  },
};

function styleLens(mat: THREE.MeshStandardMaterial, look: RiderLook) {
  mat.color.set(look.glasses === 'mirror' ? look.lensColor : look.glasses === 'clear' ? '#dfe8ea' : '#0a0b0e');
  mat.metalness = look.glasses === 'mirror' ? 0.95 : 0.1;
  mat.roughness = 0.07;
  mat.transparent = look.glasses !== 'mirror';
  mat.opacity = look.glasses === 'clear' ? 0.22 : look.glasses === 'dark' ? 0.93 : 1;
  mat.depthWrite = look.glasses !== 'clear';
  mat.needsUpdate = true;
}

function createLensMaterial(look: RiderLook): THREE.MeshStandardMaterial {
  // In two passes three.js would look its shader up again twice a frame, for every rider
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, forceSinglePass: true, envMapIntensity: 1.4 });
  styleLens(mat, look);
  return mat;
}

/** Soft-edged blob: opaque under the wheels, gone at the rim. */
function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.62)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const contactShadowMat = new THREE.MeshBasicMaterial({
  color: '#020617',
  map: createContactShadowTexture(),
  transparent: true,
  opacity: 0.6,
  depthWrite: false,
});


const { hip, knee, ankle, shoulder, elbow, wrist, head, lean: REST_LEAN } = RIDER_REST;
const vec = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);
const mirrored = (a: readonly number[]) => new THREE.Vector3(-a[0], a[1], a[2]);

const len = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const THIGH = len(hip, knee);
const SHIN = len(knee, ankle);
const UPPER_ARM = len(shoulder, elbow);
const FOREARM = len(elbow, wrist);

/** Points on the spine in the rest pose. */
const HIPS = new THREE.Vector3(0, hip[1], hip[2]);
const WAIST = new THREE.Vector3(0, hip[1] + 0.13 * Math.cos(REST_LEAN), hip[2] - 0.13 * Math.sin(REST_LEAN));
const NECK = new THREE.Vector3(0, hip[1] + 0.47 * Math.cos(REST_LEAN) + 0.02 * Math.sin(REST_LEAN), hip[2] - 0.47 * Math.sin(REST_LEAN) + 0.02 * Math.cos(REST_LEAN));
const HEAD = vec(head);
/** From the pedal axle to the ankle with a level foot. */
const FOOT = new THREE.Vector3(0, ankle[1] - CRANK.y, ankle[2] - CRANK.z);
const CRANK_LEN = 0.17;
/** The wrist on the brake hoods, and further down in the drops. */
const ON_HOODS = vec(wrist);
const IN_DROPS = new THREE.Vector3(0.204, 0.806, -0.478);

/** Time trial: hands together on the extensions, forearms on the pads. */
const ON_EXTENSIONS = new THREE.Vector3(0.05, 1.03, -0.7);
const tube = (r: number, a: [number, number, number], b: [number, number, number]) => {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), dir = to.clone().sub(from);
  const g = new THREE.CylinderGeometry(r, r, dir.length(), 8);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
};
const ttBarsGeo = mergeGeometries([-1, 1].flatMap((s) => [
  tube(0.011, [s * 0.075, 0.95, -0.36], [s * 0.06, 0.97, -0.66]),
  tube(0.011, [s * 0.06, 0.97, -0.66], [s * 0.05, 1.03, -0.74]),
  tube(0.012, [s * 0.075, 0.9, -0.45], [s * 0.075, 0.95, -0.42]),
  new THREE.BoxGeometry(0.085, 0.02, 0.11).translate(s * 0.1, 0.965, -0.39),
]))!;
const ttDiscGeo = mergeGeometries([-1, 1].map((s) => new THREE.CircleGeometry(0.315, 40).rotateY((s * Math.PI) / 2).translate(s * 0.014, 0, 0)))!;
const ttTailGeo = new THREE.LatheGeometry(
  [[0.088, -0.12], [0.08, -0.05], [0.062, 0.03], [0.036, 0.09], [0.014, 0.117], [0, 0.12]].map(([r, y]) => new THREE.Vector2(r, y)),
  14
).rotateX(Math.PI / 2).scale(0.95, 1.05, 1);
// Kind -1: painted shell all over, nowhere foam
ttTailGeo.setAttribute('aOpen', new THREE.BufferAttribute(new Float32Array(ttTailGeo.attributes.position.count).fill(1), 1));
ttTailGeo.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(ttTailGeo.attributes.position.count).fill(-1), 1));
const ttBlackMat = new THREE.MeshStandardMaterial({ color: '#14161a', roughness: 0.38, metalness: 0.2 });

/** A bottle on its way to the mouth, standing on its own middle. */
const bottleGeo = mergeGeometries(
  ([[0.036, 0.036, 0.15, 0, 0.85], [0.022, 0.036, 0.025, 0.0875, 0.85], [0.012, 0.014, 0.03, 0.115, 0.03]] as const).map(([top, foot, high, y, shade]) => {
    const g = new THREE.CylinderGeometry(top, foot, high, 10).translate(0, y, 0);
    return g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(shade), 3));
  })
)!;
const bottleMat = new THREE.MeshStandardMaterial({ roughness: 0.45, vertexColors: true });
/** From the wrist to the middle of the bottle he holds. */
const IN_HAND = new THREE.Vector3(0.035, 0.015, -0.085);
/** From the middle of the head to the wrist of a man who drinks. */
const AT_MOUTH = new THREE.Vector3(0.08, -0.095, -0.115);

const X_AXIS = new THREE.Vector3(1, 0, 0);
const bX = new THREE.Vector3();
const bY = new THREE.Vector3();
const bZ = new THREE.Vector3();
const basis = new THREE.Matrix4();

/** Puts a bone at `a`, pointing at `b`, with `side` as close to its X axis as it gets. */
function aim(bone: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, side: THREE.Vector3) {
  bY.subVectors(b, a).normalize();
  bZ.crossVectors(side, bY).normalize();
  bX.crossVectors(bY, bZ);
  bone.position.copy(a);
  bone.quaternion.setFromRotationMatrix(basis.makeBasis(bX, bY, bZ));
}

/** Middle joint of a two-bone limb that reaches from `a` to `b` and bends towards `pole`. */
function bend(out: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, la: number, lb: number, pole: THREE.Vector3) {
  bY.subVectors(b, a);
  const d = Math.max(0.05, Math.min(la + lb - 0.0005, bY.length()));
  bY.normalize();
  const x = (la * la + d * d - lb * lb) / (2 * d);
  bZ.copy(pole).addScaledVector(bY, -pole.dot(bY)).normalize();
  return out.copy(a).addScaledVector(bY, x).addScaledVector(bZ, Math.sqrt(Math.max(0, la * la - x * x)));
}

const BONES = ['hips', 'chest', 'neck', 'head', 'armR', 'armL', 'foreR', 'foreL', 'handR', 'handL', 'thighR', 'thighL', 'shinR', 'shinL', 'footR', 'footL'] as const;
type BoneName = (typeof BONES)[number];

type Jersey = 'none' | 'yellow' | 'green' | 'polka' | 'leader';

export interface RigOptions {
  kit: TeamKit;
  bibNumber: number;
  /** What is printed on the back, when it is another number. */
  raceNumber?: number;
  jersey?: Jersey;
  bikeColor: string;
  rimDepthMm: number;
  helmetColor: string;
  look: RiderLook;
  style?: RiderStyle;
  /** Gold sleeve ends and collar, for a rider who has won a season. */
  cuffs?: boolean;
  /** Printed on the jersey. */
  label?: string;
  isPlayer?: boolean;
  isTimeTrial?: boolean;
  /** Owns its materials, so colours can change while it is on screen. */
  isShowpiece?: boolean;
}

const HAIR_PART = { short: null, long: 'hairLong', ponytail: 'hairTail', buzz: null, shaved: null } as const;

/**
 * Road bike and rider. The body is one sculpted skin over sixteen bones, driven by the pedals, the bars and the
 * lean of the back. Three levels of detail, contact shadows and no garbage per frame.
 */
export class CyclistRig {
  readonly root = new THREE.Group();
  readonly bikePivot = new THREE.Group();
  private frontWheel = new THREE.Group();
  private rearWheel = new THREE.Group();
  private crankPivot = new THREE.Group();
  private bodyPivot = new THREE.Group();
  private bones = {} as Record<BoneName, THREE.Bone>;
  private body: THREE.SkinnedMesh;
  private bodyUniforms: BodyUniforms;
  private bikeMat: ReturnType<typeof createBikeMaterial>;
  private helmetMat: ReturnType<typeof createHeadwearMaterial>;
  private wheelMat: ReturnType<typeof createWheelMaterial>;
  private chainMat: ReturnType<typeof createDrivetrainMaterial>;
  private glassesMat: THREE.MeshStandardMaterial;
  private hairMat: THREE.MeshStandardMaterial;
  private lensMat: THREE.MeshStandardMaterial;
  private bike: THREE.Mesh;
  private helmet: THREE.Mesh;
  private hair: THREE.Mesh;
  private crown: THREE.Mesh;
  private glasses: THREE.Mesh;
  private lens: THREE.Mesh;
  private crank: THREE.Mesh;
  private drivetrain: THREE.Mesh;
  private rims: THREE.Mesh[] = [];
  private spokes: THREE.Mesh[] = [];
  private shadowMeshes: THREE.Mesh[] = [];
  private ownedMaterials: THREE.Material[] = [];
  private rimKey: RimKey;
  private look: RiderLook;
  private style: RiderStyle;
  private hasHelmet = true;
  private firstPerson = false;
  private isCastingShadow = false;
  private level: DetailLevel = 'near';

  private wheelAngle = 0;
  /** Metres rolled beyond the simulated position: riders coasting on after the line. */
  coastM = 0;
  /** Sideways speed as drawn, for steering and leaning into it. */
  sideMs = 0;
  lastLatM: number | null = null;
  /** Hands off the bars, arms in the air. */
  celebrating = false;
  /** Target corner/lateral lean applied to the bike pivot so the contact shadow stays flat on the road. */
  targetBankRad = 0;
  /** Lunge the front wheel forward in a close sprint finish. */
  isThrowing = false;

  /** Hands back on the bars at once, for a replay that starts before the line. */
  lowerArms() {
    this.celebrating = false;
    this.armsUp = 0;
    this.isThrowing = false;
    this.throwBlend = 0;
  }
  /** Over the line: sits up and lets the legs hang still. */
  isOver = false;
  isTired = false;
  gradePct = 0;
  speedMs = 0;
  /** Seconds since his attack began, 0 when he is not attacking. */
  attackSec = 0;
  private bankRad = 0;
  private rockRad = 0;
  private throwBlend = 0;
  private tired = 0;
  private lastCrankRad = 0;
  private ttParts: THREE.Mesh[] = [];
  private armsUp = 0;
  private inDrops = 0;
  private isTimeTrial = false;
  private aero = 0;
  private lean = REST_LEAN;
  private lifeSec = 0;
  private lifePhase = 0;
  private readonly seed: number;
  private readonly habits: RiderHabits;
  private readonly bottle: THREE.Mesh | null = null;
  private drinking = 0;
  private lastSimCrankRad: number | null = null;
  private crankLeadRad = 0;
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private c = new THREE.Vector3();
  private pole = new THREE.Vector3();
  private side = new THREE.Vector3();
  private raised = new THREE.Vector3();
  private turned = new THREE.Quaternion();
  /** Undoes the way the forearms lie in the rest pose. */
  private foreRestR = new THREE.Quaternion();
  private foreRestL = new THREE.Quaternion();

  constructor({ kit, bibNumber, raceNumber = bibNumber, jersey = 'none', bikeColor, rimDepthMm, helmetColor, look, style = DEFAULT_STYLE, cuffs = false, label = '', isPlayer = false, isTimeTrial = false, isShowpiece = false }: RigOptions) {
    const parts = riderParts().near;
    this.isTimeTrial = isTimeTrial;
    this.look = look;
    this.style = style;
    this.root.add(this.bikePivot);
    this.lifePhase = bibNumber * 1.93;
    this.seed = bibNumber;
    // The player is shown as he rides; habits belong to the others
    this.habits = isPlayer || isShowpiece ? { cadence: 1, leanRad: 0, likesDrops: false, opensJersey: false, drinksWith: 1 } : habitsOf(bibNumber);
    // Small climbers and tall rouleurs, each on a bike that fits
    if (!isPlayer && !isShowpiece) this.root.scale.setScalar(0.965 + ((bibNumber * 37) % 11) * 0.0075);

    const cShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    cShadow.position.set(0, 0.025, 0.02);
    this.root.add(cShadow);

    const special = isPlayer || isShowpiece;
    const helmetHex = jersey === 'yellow' ? '#facc15' : jersey === 'green' ? '#16a34a' : jersey === 'polka' ? '#ffffff' : jersey === 'leader' ? LEADER_CLOTH : helmetColor;
    const shared = <T extends THREE.Material>(key: string, make: () => T): T => {
      if (special) {
        const mat = make();
        this.ownedMaterials.push(mat);
        return mat;
      }
      let mat = sharedMats.get(key) as T | undefined;
      if (!mat) sharedMats.set(key, (mat = make()));
      return mat;
    };

    // Bike
    this.bikeMat = shared(`bike-${label}-${bikeColor}-${kit.accent}-${look.tapeColor}-${style.finish}-${style.pattern}`, () => createBikeMaterial(bikeColor, kit.accent, look.tapeColor, bottleColor(kit), special, frameName(label)));
    this.bike = new THREE.Mesh(parts.bike, this.bikeMat);
    this.chainMat = special ? shared('chain', createDrivetrainMaterial) : plainChainMat;
    this.wheelMat = shared(`wheel-${style.wheels}-${kit.accent}`, () => createWheelMaterial(kit.accent));
    this.drivetrain = new THREE.Mesh(drivetrainGeometry, this.chainMat);
    this.bikePivot.add(this.bike, this.drivetrain);
    this.rimKey = pickRim(rimDepthMm);
    this.frontWheel.position.set(0, WHEEL_R, -0.5);
    this.rearWheel.position.set(0, WHEEL_R, 0.5);
    for (const wheel of [this.frontWheel, this.rearWheel]) {
      const geo = wheelGeometry(this.rimKey, 'near', wheel === this.rearWheel);
      const rim = new THREE.Mesh(geo.rim, this.wheelMat);
      const spokes = new THREE.Mesh(geo.spokes, metalMat);
      wheel.add(rim, spokes);
      this.rims.push(rim);
      this.spokes.push(spokes);
      this.bikePivot.add(wheel);
    }
    this.crankPivot.position.copy(CRANK);
    this.crank = new THREE.Mesh(crankGeometry.near, metalMat);
    this.crankPivot.add(this.crank);
    this.bikePivot.add(this.crankPivot, this.bodyPivot);

    // Rider: bones in the rest pose first, then the skin is bound to them
    const bones = BONES.map((name) => (this.bones[name] = new THREE.Bone()));
    this.bodyPivot.add(...bones);
    this.poseRest();
    const jerseyTex = createJerseyTexture(`${kit.primary}-${kit.secondary}-${kit.accent}`, kit.primary, kit.secondary, kit.accent, bibNumber, raceNumber, jersey, label, kit.design);
    const shorts = jersey === 'yellow' ? '#15171c' : kit.shorts;
    const isGold = jersey === 'leader' || (cuffs && jersey === 'none');
    this.bodyUniforms = createBodyUniforms(jerseyTex, shorts, isGold ? GOLD : jersey === 'none' ? kit.accent : jersey === 'yellow' ? '#16181d' : '#f4f6f4', look);
    this.bodyUniforms.uPanel.value.set(jersey === 'none' ? (kit.secondary === kit.shorts ? kit.primary : kit.secondary) : shorts);
    this.bodyUniforms.uSleeve.value.set(jersey === 'none' ? sleeveColor(kit) : '#ffffff');
    this.bodyUniforms.uSleeveAmt.value = jersey === 'none' ? 1 : 0;
    const bodyMat = createBodyMaterial(this.bodyUniforms);
    this.ownedMaterials.push(bodyMat);
    this.body = new THREE.SkinnedMesh(parts.body, bodyMat);
    this.bodyPivot.add(this.body);
    const inverses = bones.map((b) => {
      b.updateMatrix();
      return b.matrix.clone().invert();
    });
    this.body.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
    this.body.boundingSphere = BODY_BOUNDS;

    this.helmetMat = shared(`helmet-${helmetHex}-${kit.accent}-${style.helmet}`, () => createHeadwearMaterial(helmetHex, 'helmet', kit.accent));
    this.hairMat = shared(`hair-${look.hairColor}`, () => createHeadwearMaterial(look.hairColor, 'hair'));
    this.glassesMat = shared(`frames-${style.frames}`, () => new THREE.MeshStandardMaterial({ roughness: 0.35 }));
    this.lensMat = shared(`lens-${look.glasses}-${look.lensColor}`, () => createLensMaterial(look));
    this.helmet = new THREE.Mesh(parts.helmet, this.helmetMat);
    this.helmet.rotation.x = -0.1;
    this.hair = new THREE.Mesh(parts.hairLong, this.hairMat);
    this.crown = new THREE.Mesh(parts.hairShort, this.hairMat);
    this.glasses = new THREE.Mesh(parts.glasses, this.glassesMat);
    this.lens = new THREE.Mesh(lensGeometry, this.lensMat);
    this.bones.head.add(this.helmet, this.hair, this.crown, this.glasses, this.lens);

    if (!special && !isTimeTrial) {
      this.bottle = new THREE.Mesh(bottleGeo, bottleMat);
      this.bottle.visible = false;
      this.bodyPivot.add(this.bottle);
    }
    this.shadowMeshes = [this.bike, this.body, this.helmet, this.crank, ...this.rims];
    if (isTimeTrial) {
      const bars = new THREE.Mesh(ttBarsGeo, ttBlackMat);
      const disc = new THREE.Mesh(ttDiscGeo, ttBlackMat);
      this.bikePivot.add(bars);
      this.rearWheel.add(disc);
      const tail = new THREE.Mesh(ttTailGeo, this.helmetMat);
      tail.position.set(0, 0.035, 0.17);
      tail.rotation.x = 0.12;
      this.helmet.add(tail);
      this.ttParts.push(bars, disc, tail);
    }
    for (const m of [this.bike, this.body, this.helmet, this.hair, this.crown, this.glasses, this.crank, this.drivetrain, ...this.rims, ...this.spokes]) m.renderOrder = DRAW_ORDER.rider;
    this.setCastShadow(isPlayer);
    this.setStyle(style);
    this.showHeadwear();

    if (isPlayer) {
      const markerMat = new THREE.MeshBasicMaterial({ color: '#facc15', side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false, forceSinglePass: true });
      const marker = new THREE.Mesh(haloGeo, markerMat);
      marker.rotation.x = -Math.PI / 2;
      marker.position.y = 0.032;
      this.root.add(marker);
      this.ownedMaterials.push(markerMat);
    }

    this.updatePose(0, 0, 'seated', 0.016);
  }

  /** The print of his jersey, which three.js cannot find by itself. */
  get jerseyTexture(): THREE.Texture {
    return this.bodyUniforms.uJersey.value;
  }

  setCastShadow(enabled: boolean) {
    if (this.isCastingShadow === enabled) return;
    this.isCastingShadow = enabled;
    for (let i = 0; i < this.shadowMeshes.length; i++) this.shadowMeshes[i].castShadow = enabled;
  }

  setDetailLevel(level: DetailLevel) {
    if (this.level === level) return;
    this.level = level;
    const parts = riderParts()[level];
    this.body.geometry = parts.body;
    this.bike.geometry = parts.bike;
    this.helmet.geometry = parts.helmet;
    this.glasses.geometry = parts.glasses;
    this.crank.geometry = crankGeometry[level];
    this.drivetrain.visible = level !== 'far';
    this.crank.visible = level !== 'far';
    for (let i = 0; i < this.ttParts.length; i++) this.ttParts[i].visible = level !== 'far';
    this.showHeadwear();
    this.applyWheelGeometry();
  }

  /** Takes the head away for the camera that sits where it was. */
  setFirstPerson(on: boolean) {
    if (this.firstPerson === on) return;
    this.firstPerson = on;
    this.bodyUniforms.uNoHead.value = on ? 1 : 0;
    this.bones.head.visible = !on;
  }

  private showHeadwear() {
    const isFar = this.level === 'far';
    const name = HAIR_PART[this.look.hair];
    this.hair.visible = name !== null && !isFar;
    this.crown.visible = !this.hasHelmet && this.look.hair !== 'buzz' && this.look.hair !== 'shaved';
    if (name) this.hair.geometry = riderParts()[this.level][name];
    this.helmet.visible = this.hasHelmet;
    this.glasses.visible = this.look.glasses !== 'none' && !isFar;
    this.lens.visible = this.look.glasses !== 'none';
  }

  /** Only for a rig with its own materials. */
  setLook(look: RiderLook, hasHelmet = true) {
    this.look = look;
    this.hasHelmet = hasHelmet;
    applyLook(this.bodyUniforms, look);
    this.bikeMat.bike.uTape.value.set(look.tapeColor);
    this.hairMat.color.set(look.hairColor);
    styleLens(this.lensMat, look);
    this.showHeadwear();
  }

  /** Only for a rig with its own materials, apart from the first time. */
  setStyle(style: RiderStyle) {
    this.style = style;
    this.bikeMat.bike.uFinish.value = FINISHES.indexOf(style.finish);
    this.bikeMat.bike.uPattern.value = PATTERNS.indexOf(style.pattern);
    this.helmetMat.art.uArt.value = HELMET_ART.indexOf(style.helmet);
    this.wheelMat.wheel.uWheel.value = WHEELS.indexOf(style.wheels);
    this.chainMat.chain.value = CHAINS.indexOf(style.chain);
    this.bodyUniforms.uSockArt.value = SOCKS.indexOf(style.socks);
    this.glassesMat.color.set(FRAME_HEX[style.frames]);
    this.glassesMat.metalness = style.frames === 'gold' ? 1 : 0;
    this.glassesMat.roughness = style.frames === 'gold' ? 0.22 : 0.35;
  }

  applyEquipmentVisuals(frameColor: string, rimDepthMm: number, helmetColor: string) {
    this.bikeMat.color.set(frameColor);
    this.helmetMat.color.set(helmetColor);
    this.rimKey = pickRim(rimDepthMm);
    this.applyWheelGeometry();
  }

  private applyWheelGeometry() {
    for (let i = 0; i < this.rims.length; i++) {
      const geo = wheelGeometry(this.rimKey, this.level, i === 1);
      this.rims[i].geometry = geo.rim;
      this.spokes[i].geometry = geo.spokes;
    }
  }

  dispose() {
    for (let i = 0; i < this.ownedMaterials.length; i++) this.ownedMaterials[i].dispose();
    this.ownedMaterials.length = 0;
    this.body.skeleton.dispose();
  }

  /** The pose the skin was sculpted in. */
  private poseRest() {
    const b = this.bones;
    b.hips.position.copy(HIPS);
    b.chest.position.copy(WAIST);
    b.neck.position.copy(NECK);
    b.head.position.copy(HEAD);
    for (const s of [1, -1] as const) {
      const at = s === 1 ? vec : mirrored;
      const [R, sh, el, wr] = [s === 1 ? 'R' : 'L', at(shoulder), at(elbow), at(wrist)] as const;
      this.aimArm(b[`arm${R}`], b[`fore${R}`], sh, el, wr);
      b[`hand${R}`].position.copy(wr);
      aim(b[`thigh${R}`], at(hip), at(knee), X_AXIS);
      aim(b[`shin${R}`], at(knee), at(ankle), X_AXIS);
      b[`foot${R}`].position.copy(at(ankle));
    }
    this.foreRestR.copy(b.foreR.quaternion).invert();
    this.foreRestL.copy(b.foreL.quaternion).invert();
  }

  private aimArm(upper: THREE.Bone, fore: THREE.Bone, sh: THREE.Vector3, el: THREE.Vector3, wr: THREE.Vector3) {
    // The elbow is a hinge: both bones share the axis it turns about
    bX.subVectors(el, sh);
    bZ.subVectors(wr, el);
    this.side.crossVectors(bX, bZ).normalize();
    aim(upper, sh, el, this.side);
    aim(fore, el, wr, this.side);
  }

  /** The pedals as drawn: the race knows one cadence for a given effort, riders have their own. */
  ownCrankRad(simRad: number): number {
    if (this.lastSimCrankRad !== null) {
      const d = simRad - this.lastSimCrankRad;
      this.crankLeadRad += Math.atan2(Math.sin(d), Math.cos(d)) * (this.habits.cadence - 1);
    }
    this.lastSimCrankRad = simRad;
    return simRad + this.crankLeadRad;
  }

  updatePose(crankAngleRad: number, speedMs: number, effort: 'seated' | 'standing' | 'sprint' | 'tuck', dtSec: number, rollDtSec = dtSec) {
    this.wheelAngle -= (speedMs / WHEEL_R) * rollDtSec;
    this.frontWheel.rotation.x = this.wheelAngle;
    this.rearWheel.rotation.x = this.wheelAngle;
    if (this.isOver) {
      crankAngleRad = this.lastCrankRad;
      effort = 'seated';
    } else this.lastCrankRad = crankAngleRad;
    this.crankPivot.rotation.x = -crankAngleRad;

    const isUp = effort === 'standing' || effort === 'sprint';
    const isTuck = effort === 'tuck';
    const turn = Math.sin(crankAngleRad);
    const rockAmp = effort === 'sprint' ? 0.15 : effort === 'standing' ? 0.11 : 0.008;
    // The hand pulls the bike away from the foot that pushes
    const rockTarget = -turn * rockAmp;
    this.bankRad += (this.targetBankRad - this.bankRad) * Math.min(1, dtSec * 8);
    this.rockRad += (rockTarget - this.rockRad) * Math.min(1, dtSec * 14);
    this.bikePivot.rotation.z = this.bankRad + this.rockRad;
    this.throwBlend += ((this.isThrowing && !this.isOver && !this.celebrating ? 1 : 0) - this.throwBlend) * Math.min(1, dtSec * 12);
    this.bikePivot.position.z = -0.10 * this.throwBlend;

    const ease = Math.min(1, dtSec * 7);
    this.lifeSec += dtSec;
    const breath = Math.sin(this.lifeSec * 2.3 + this.lifePhase);
    // Down on the extensions, except uphill out of the saddle, in a sprint and when he sits up
    const isAero = !this.isOver && !this.celebrating && isAeroPosition(this.isTimeTrial, effort, speedMs, this.gradePct);
    this.aero += ((isAero ? 1 : 0) - this.aero) * Math.min(1, dtSec * 3);
    const v = VICTORY[this.style.victory];
    const leanTo = this.throwBlend > 0.15 ? 1.24 : isAero ? 1.27 : this.celebrating ? v.lean : this.isOver ? 0.6 : isTuck ? 1.2 : effort === 'sprint' ? 1.13 : effort === 'standing' ? 0.84 + this.habits.leanRad * 0.5 : REST_LEAN + seatedLeanRad(this.habits, speedMs, this.gradePct);
    this.lean += (leanTo - this.lean) * ease;
    const off = this.bodyPivot.position;
    off.y += ((isUp ? 0.085 : 0) + turn * turn * (isUp ? 0.012 : 0) - off.y) * ease;
    off.z += ((isUp ? -0.12 : isTuck ? 0.03 : 0) + 0.09 * this.throwBlend - off.z) * ease;
    // The bike swings under him; he himself stays over the road
    const upright = -this.rockRad * 0.8;
    off.x = HIPS.y * this.rockRad * 0.8;
    const isLow = isTuck || effort === 'sprint' || (effort === 'seated' && !this.isOver && isInDrops(this.habits, speedMs, this.gradePct));
    this.inDrops += ((isLow ? 1 : 0) - this.inDrops) * ease;
    const isDrinking = this.bottle !== null && effort === 'seated' && !this.isOver && !this.celebrating && speedMs > 6 && Math.abs(this.gradePct) < 4 && isDrinkTime(this.seed, this.lifeSec);
    this.drinking += ((isDrinking ? 1 : 0) - this.drinking) * Math.min(1, dtSec * 3.2);
    const openTo = this.habits.opensJersey && this.gradePct > 4.5 ? 1 : 0;
    this.bodyUniforms.uZip.value += (openTo - this.bodyUniforms.uZip.value) * Math.min(1, dtSec * (openTo ? 0.4 : 0.1));
    this.armsUp += ((this.celebrating ? 1 : 0) - this.armsUp) * Math.min(1, dtSec * 5);

    const b = this.bones;
    const more = this.lean - REST_LEAN + breath * 0.006;
    // The pelvis tips a little, the back does the rest; hips and shoulders roll against each other
    this.tired += ((this.isTired && !this.isOver ? 1 : 0) - this.tired) * Math.min(1, dtSec);
    const roll = turn * (isUp ? 0.05 : 0.018);
    b.hips.rotation.set(-more * 0.5, turn * 0.02, roll + upright);
    this.a.subVectors(WAIST, HIPS).applyQuaternion(b.hips.quaternion);
    b.chest.position.copy(HIPS).add(this.a);
    b.chest.rotation.set(-more, -turn * (isUp ? 0.05 : 0.015), -roll * 0.6 * (1 + this.tired) + upright);
    this.a.subVectors(NECK, WAIST).applyQuaternion(b.chest.quaternion);
    b.neck.position.copy(b.chest.position).add(this.a);
    b.neck.rotation.set(-more * 0.45, 0, upright);
    this.a.subVectors(HEAD, NECK).applyQuaternion(b.neck.quaternion);
    b.head.position.copy(b.neck.position).add(this.a);
    // Small habits: a glance to the side now and then, eyes on the road otherwise
    const glance = Math.sin(this.lifeSec * 0.31 + this.lifePhase) * Math.sin(this.lifeSec * 0.83 + this.lifePhase * 2.7);
    const headPitch = v.headPitch ?? 0.12;
    const headYaw = v.headYaw ?? 0;
    b.head.rotation.set(
      Math.sin(this.lifeSec * 0.5 + this.lifePhase) * 0.035 - (effort === 'sprint' ? 0.16 : 0.03) - this.tired * 0.15 + this.armsUp * headPitch + this.drinking * 0.2,
      effort === 'sprint' ? 0 : Math.sign(glance) * Math.max(0, Math.abs(glance) - 0.55) * 1.4 * (1 - Math.max(this.armsUp, this.drinking)) + this.armsUp * headYaw,
      turn * (isUp ? 0.05 : 0.014) + upright
    );

    this.poseLeg(1, crankAngleRad + Math.PI);
    this.poseLeg(-1, crankAngleRad);
    this.poseArm(1);
    this.poseArm(-1);
    this.poseBottle();
  }

  private poseLeg(s: 1 | -1, angle: number) {
    const b = this.bones;
    const off = this.bodyPivot.position;
    const [thigh, shin, foot] = s === 1 ? [b.thighR, b.shinR, b.footR] : [b.thighL, b.shinL, b.footL];
    const from = this.a.set(s * hip[0], hip[1], hip[2]).sub(HIPS).applyQuaternion(b.hips.quaternion).add(HIPS);
    // Heel drops on the way down and lifts on the way back
    const heel = 0.17 - Math.sin(angle) * 0.17 - Math.cos(angle) * 0.04;
    const pedalY = CRANK.y + Math.cos(angle) * CRANK_LEN - off.y;
    const pedalZ = CRANK.z - Math.sin(angle) * CRANK_LEN - off.z;
    const c = Math.cos(heel);
    const sn = Math.sin(heel);
    const to = this.b.set(s * ankle[0] - off.x, pedalY + FOOT.y * c + FOOT.z * sn, pedalZ + FOOT.z * c - FOOT.y * sn);
    // Never let the foot leave the leg
    const reach = THIGH + SHIN - 0.002;
    const d = from.distanceTo(to);
    if (d > reach) from.lerp(to, 1 - reach / d);
    const mid = bend(this.c, from, to, THIGH, SHIN, this.pole.set(s * 0.03, 0.2, -1));
    aim(thigh, from, mid, X_AXIS);
    aim(shin, mid, to, X_AXIS);
    foot.position.copy(to);
    foot.rotation.x = -heel;
  }

  private poseArm(s: 1 | -1) {
    const b = this.bones;
    const off = this.bodyPivot.position;
    const [upper, fore, hand] = s === 1 ? [b.armR, b.foreR, b.handR] : [b.armL, b.foreL, b.handL];
    const from = this.a.set(s * shoulder[0], shoulder[1], shoulder[2]).sub(WAIST).applyQuaternion(b.chest.quaternion).add(b.chest.position);
    const to = this.b.copy(ON_HOODS).lerp(IN_DROPS, this.inDrops).sub(off);
    to.x = s * ON_HOODS.x - off.x;
    if (this.aero > 0.001) to.lerp(this.raised.set(s * ON_EXTENSIONS.x - off.x, ON_EXTENSIONS.y - off.y, ON_EXTENSIONS.z - off.z), this.aero);
    const v = VICTORY[this.style.victory];
    const up = v.rightOnly && s === -1 ? 0 : this.armsUp;
    const vTo = s === -1 && v.toL ? v.toL : v.toR;
    const vPole = s === -1 && v.poleL ? v.poleL : v.poleR;
    const pumpFreq = v.pumpFreq ?? 7;
    const pumpAmp = v.pumpAmp ?? 0.025;
    // A small pump, so nobody freezes on the line
    if (up > 0.001) to.lerp(this.raised.set(from.x + s * vTo[0], from.y + vTo[1] + Math.sin(this.lifeSec * pumpFreq) * pumpAmp, from.z + vTo[2]), up);
    const drink = s === this.habits.drinksWith ? this.drinking : 0;
    if (drink > 0.01) to.lerp(this.raised.set(b.head.position.x + s * AT_MOUTH.x, b.head.position.y + AT_MOUTH.y, b.head.position.z + AT_MOUTH.z), drink * drink * (3 - 2 * drink));
    const reach = UPPER_ARM + FOREARM - 0.004;
    const d = from.distanceTo(to);
    if (d > reach) {
      // On the bars the shoulder gives, in the air the hand does
      if (up > 0.5) to.sub(from).multiplyScalar(reach / d).add(from);
      else from.lerp(to, 1 - reach / d);
    }
    const mid = bend(this.c, from, to, UPPER_ARM, FOREARM, this.pole.set(s * ((0.55 - 0.45 * this.aero) + (vPole[0] - 0.55) * up), -0.6 + (vPole[1] + 0.6) * up, 0.5 + (vPole[2] - 0.5) * up));
    this.aimArm(upper, fore, from, mid, to);
    hand.position.copy(to);
    hand.rotation.set(-0.42 * this.inDrops + drink * 0.5, drink * s * 0.5, -drink * s * 0.5);
    // Off the bars the wrist is straight: the hand goes where the forearm goes, or the cuff would be wrung
    if (up > 0.001) hand.quaternion.slerp(this.turned.copy(fore.quaternion).multiply(s === 1 ? this.foreRestR : this.foreRestL), up);
  }

  private poseBottle() {
    const { bottle } = this;
    if (!bottle) return;
    bottle.visible = this.drinking > 0.12 && this.level !== 'far';
    if (!bottle.visible) return;
    const s = this.habits.drinksWith;
    const hand = s === 1 ? this.bones.handR : this.bones.handL;
    bottle.position.set(hand.position.x - s * IN_HAND.x, hand.position.y + IN_HAND.y, hand.position.z + IN_HAND.z);
    bottle.scale.setScalar(Math.min(1, this.drinking * 2.5));
    // Upside down and tipped towards the mouth once it is there
    bottle.rotation.set(this.drinking * 2.0, 0, s * 0.35 * this.drinking);
  }
}
