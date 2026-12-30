import * as THREE from 'three';
import type { FanSupport } from '../engine/fans';
import { buildCrowd, loadCrowdModel } from './crowd';
import { addFanStand } from './fanStand';
import { StageBiome, StageDefinition } from '../types/game';
import { CourseSpline } from '../engine/CourseSpline';
import { assetManager, LoadedModelAsset } from './AssetManager';
import { assetUrl } from '../utils/assetUrl';
import { StageWeather } from '../data/weather';
import { applyWeather, getSunOffset, RIDGE_CLEARING, Weather } from './atmosphere';
import { placesOf, planLandscape, stretchAt, withPlaces } from '../engine/landscape';
import { planAsphaltPaints, planClimbMarkers, planDistanceBoards, planFeedZone, planKomSmokeSpots, planSectorSigns } from '../engine/routeMarkers';
import { resolveCourseSegments } from '../engine/freeRideSegments';
import type { Leanness } from './leanShading';
import { createSkyProbe } from './skyLight';
import { addTrees, FULL_DETAIL_M } from './trees';
import { DRAW_ORDER } from './drawOrder';
import { addHouses } from './houses';
import { Ambience, planAmbience } from './ambience';
import { addLandmarks, takenBy } from './landmarks';
import { addLandscapeExtras, SEA_Y } from './landscapeExtras';
import { landLookOf } from './landscapeLooks';
import { dressOf } from './raceDress';
import { createGravelMaterial } from './gravel';
import { addLakes, createSeaMaterial, isOnLake, Lake, planLakes, sinkLakes, namedLakes } from './lakes';
import {
  addBarriers,
  crowdInZones,
  addFarmLife,
  addFinishVillage,
  addHorizon,
  addRoadFurniture,
  addSkyBirds,
  addVerge,
  barriersFromM,
  createGantry,
  createTerrainMaterial,
  CrowdZone,
  DetailContext,
  groundColumns,
  NOISE_GLSL,
  showSmall,
} from './worldDetails';
import { addBendChevrons, addClimbMarkers, addFeedZone, addRaceBunting, addSectorSigns, createLampAsset } from './roadSigns';

export interface BuiltWorld {
  root: THREE.Group;
  sunLight: THREE.DirectionalLight;
  spectatorAnimators: Array<(t: number, playerDistM: number) => void>;
  crowdLineDists: number[];
  /** To be called once the camera is in place, before the picture is drawn. */
  aimShadows: (camera: THREE.PerspectiveCamera | null) => void;
  /** What the country sounds like along the course. */
  ambience: Ambience;
  /** Falling rain and the like; call once per frame with the active camera. */
  updateWeather: Weather['update'];
  /** Adjusts directional sun shadow map resolution cleanly. */
  setShadowMapSize: (size: 1024 | 1536) => void;
  /** Trees and fine parts to go with lean materials (see leanShading.ts). */
  setLeanness: (lean: Leanness) => void;
  /** The light of the sky that lean materials are lit by. */
  setSkyProbe: (on: boolean) => void;
  /** Drops roadside decoration on slow graphics hardware. */
  setLowDetail: () => void;
  dispose: () => void;
}

const ROAD_HALF_WIDTH = 4.6;
const SHALLOWS_TINT: Record<StageWeather, string> = { sunny: '#ffffff', golden: '#c9a58c', overcast: '#a9b2b8', rain: '#8b959d', mist: '#a9b2b8' };

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Pure shared terrain elevation offset relative to road centerline.
 * Used by BOTH the terrain mesh vertices AND every scattered 3D model so nothing floats or creates trench walls.
 */
export function computeTerrainOffsetY(
  biome: StageBiome,
  lat: number,
  distM: number,
  roadElevM: number
): number {
  const absLat = Math.abs(lat);
  if (absLat <= ROAD_HALF_WIDTH + 0.2) return -0.10;

  // Flat natural roadside verge from edge to 13.5m so horizon stays wide open!
  if (absLat <= 13.5) {
    const vergeT = (absLat - (ROAD_HALF_WIDTH + 0.2)) / (13.5 - (ROAD_HALF_WIDTH + 0.2));
    return -0.10 - vergeT * 0.16;
  }

  const slopeT = smoothstep(13.5, 110, absLat);
  const n1 = Math.sin(distM * 0.0065 + lat * 0.018) * 0.5 + 0.5;
  const n2 = Math.cos(distM * 0.014 - lat * 0.025);

  if (biome === 'coastal') {
    if (lat > 0) {
      // Gentle sandy slope down to the North Sea on the right
      const targetSeaDrop = -Math.max(roadElevM + 1.8, 3.2);
      return -0.26 + targetSeaDrop * smoothstep(13.5, 42, absLat);
    }
    // Wide open gently rolling Danish farmland/dunes far to the left
    return -0.26 + slopeT * (4.5 + n1 * 7.5 + n2 * 1.4);
  }

  if (biome === 'boulevard') {
    return -0.26 + slopeT * (2.5 + n1 * 3.0);
  }

  if (biome === 'hills') {
    return -0.26 + slopeT * (14 + n1 * 18 + n2 * 3.5);
  }

  // Alpine: sweeping panoramic valley drop on the right, steady mountain slope on the left
  if (lat > 0) {
    const drop = -smoothstep(13.5, 120, absLat) * 44;
    const farRise = absLat > 120 ? smoothstep(120, 180, absLat) * (18 + n1 * 30) : 0;
    return -0.26 + drop + farRise;
  }
  return -0.26 + smoothstep(13.5, 165, absLat) * (58 + n1 * 28);
}

function createRoadLineTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 512);
  ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  ctx.fillRect(10, 0, 7, 512);
  ctx.fillRect(239, 0, 7, 512);
  ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
  for (let y = 0; y < 512; y += 128) {
    ctx.fillRect(125, y + 12, 6, 62);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBannerTexture(label: string, sublabel: string, bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 192);
  ctx.fillStyle = fg;
  ctx.fillRect(0, 0, 1024, 14);
  ctx.fillRect(0, 178, 1024, 14);
  ctx.fillStyle = fg;
  ctx.font = 'bold 80px "Barlow Condensed", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.toUpperCase(), 512, 82, 980);
  ctx.font = '600 32px Arial, sans-serif';
  ctx.globalAlpha = 0.88;
  ctx.fillText(sublabel.toUpperCase(), 512, 144);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRoadChalkTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 256);
  ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
  ctx.font = '900 94px "Barlow Condensed", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 128, 490);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createKmBoardTexture(
  label: string,
  bgHex = '#f8fafc',
  fgHex = '#0f172a',
  headerHex = '#dc2626',
  sub = 'TO FINISH'
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = headerHex;
  ctx.fillRect(0, 0, 256, 30);
  ctx.strokeStyle = headerHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 150);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 19px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(sub, 128, 16);
  ctx.fillStyle = fgHex;
  ctx.font = '900 70px "Barlow Condensed", Arial, sans-serif';
  ctx.fillText(label, 128, 98);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAsphaltPaintTexture(label: string, fgHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 192);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(15,23,42,0.28)';
  ctx.fillRect(28, 22, 456, 12);
  ctx.fillRect(28, 158, 456, 12);
  ctx.fillStyle = fgHex;
  ctx.globalAlpha = 0.88;
  ctx.fillRect(28, 24, 456, 8);
  ctx.fillRect(28, 160, 456, 8);
  ctx.font = '900 74px "Barlow Condensed", Arial, sans-serif';
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(15,23,42,0.35)';
  ctx.strokeText(label, 256, 98, 460);
  ctx.fillText(label, 256, 98, 460);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Sand, foam and shallow water; with `shallows` (r, g, b) the shallows reach far out and carry no wide foam. */
function createShorelineEdgeTexture(shallows?: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  if (shallows) {
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.1, `rgba(${shallows}, 0.95)`);
    grad.addColorStop(0.45, `rgba(${shallows}, 0.75)`);
    grad.addColorStop(1, `rgba(${shallows}, 0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);
  } else {
    grad.addColorStop(0.0, 'rgba(216, 198, 152, 0.0)');
    grad.addColorStop(0.22, 'rgba(216, 198, 152, 0.42)');
    grad.addColorStop(0.45, 'rgba(224, 242, 254, 0.58)');
    grad.addColorStop(0.68, 'rgba(56, 189, 248, 0.42)');
    grad.addColorStop(1.0, 'rgba(2, 132, 199, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);
    // Subtle foam streaks
    ctx.fillStyle = 'rgba(248, 250, 252, 0.45)';
    for (let y = 0; y < 128; y += 16) {
      const fx = 104 + Math.sin((y / 128) * Math.PI * 4) * 14;
      ctx.fillRect(fx, y, 8, 10);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function hashSeed(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

interface PropInstanceTransform {
  distM: number;
  matrix: THREE.Matrix4;
}

const PROP_CHUNK_SIZE_M = 200;
/** Window frames and the like: a part this fine is smaller than a pixel this far off. */
const FINE_TRIANGLES = 5000;
const FINE_M = 320;

/**
 * Instantiates transforms from a loaded CC0 GLB/GLTF template using 400 m road-chunked InstancedMesh buckets.
 * Normalizes every model's scale factor against its real bounding height so sizes always match cyclists.
 */
function scatterInstancedAsset(
  asset: LoadedModelAsset | undefined,
  transforms: PropInstanceTransform[],
  parent: THREE.Group,
  desiredBaseHeightM: number,
  castShadow = false
): THREE.InstancedMesh[] {
  const fine: THREE.InstancedMesh[] = [];
  if (!asset || transforms.length === 0) return fine;
  const normScale = desiredBaseHeightM / Math.max(0.2, asset.size.y);
  const baseShift = new THREE.Matrix4().makeTranslation(0, asset.baseOffsetY * normScale, 0);
  const scaleMat = new THREE.Matrix4().makeScale(normScale, normScale, normScale);
  const combined = new THREE.Matrix4();

  const chunks = new Map<number, THREE.Matrix4[]>();
  for (let i = 0; i < transforms.length; i++) {
    const entry = transforms[i];
    const chunkId = Math.floor(entry.distM / PROP_CHUNK_SIZE_M);
    let bucket = chunks.get(chunkId);
    if (!bucket) {
      bucket = [];
      chunks.set(chunkId, bucket);
    }
    bucket.push(entry.matrix);
  }

  for (const [chunkId, chunkMatrices] of chunks) {
    for (const part of asset.parts) {
      const inst = new THREE.InstancedMesh(part.geometry, part.material, chunkMatrices.length);
      inst.castShadow = castShadow;
      inst.receiveShadow = true;
      inst.frustumCulled = true;

      for (let i = 0; i < chunkMatrices.length; i++) {
        combined.copy(chunkMatrices[i]).multiply(baseShift).multiply(scaleMat).multiply(part.localMatrix);
        inst.setMatrixAt(i, combined);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      parent.add(inst);
      inst.userData.midM = (chunkId + 0.5) * PROP_CHUNK_SIZE_M;
      if ((part.geometry.index?.count ?? 0) / 3 > FINE_TRIANGLES) fine.push(inst);
    }
  }
  return fine;
}

async function createProceduralBoulderAsset(maxAniso: number): Promise<LoadedModelAsset> {
  const rockGeo = new THREE.IcosahedronGeometry(1.1, 1);
  const posAttr = rockGeo.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i);
    // Quantize position so shared non-indexed vertices displace identically without seams
    const qx = Math.round(v.x * 100);
    const qy = Math.round(v.y * 100);
    const qz = Math.round(v.z * 100);
    const n = hashSeed(qx * 73.1 + qy * 151.7 + qz * 283.3);
    const scale = 0.78 + n * 0.42;
    v.multiplyScalar(scale);
    v.y *= 0.72;
    posAttr.setXYZ(i, v.x, v.y, v.z);
  }
  rockGeo.computeVertexNormals();
  rockGeo.computeBoundingBox();

  const bbox = rockGeo.boundingBox ?? new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
  const size = new THREE.Vector3();
  bbox.getSize(size);

  let rockMat: THREE.MeshStandardMaterial;
  try {
    const loader = new THREE.TextureLoader();
    const [map, normalMap] = await Promise.all([
      loader.loadAsync(assetUrl('assets/models/boulder_01/textures/boulder_01_diff_1k.jpg')),
      loader.loadAsync(assetUrl('assets/models/boulder_01/textures/boulder_01_nor_gl_1k.jpg')),
    ]);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = Math.min(4, maxAniso);
    normalMap.colorSpace = THREE.NoColorSpace;
    normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
    rockMat = new THREE.MeshStandardMaterial({
      map,
      normalMap,
      roughness: 0.92,
      metalness: 0.04,
      envMapIntensity: 0.45,
    });
  } catch {
    rockMat = new THREE.MeshStandardMaterial({
      color: '#78716c',
      roughness: 0.94,
      metalness: 0.04,
      envMapIntensity: 0.45,
    });
  }

  return {
    key: 'boulder',
    baseOffsetY: -bbox.min.y,
    size,
    parts: [{ geometry: rockGeo, material: rockMat, localMatrix: new THREE.Matrix4() }],
  };
}

/** The red inflatable arch over the road where the last kilometre begins. */
function createLastKmArch(position: THREE.Vector3, headingRad: number, track: { geos: Set<THREE.BufferGeometry>; mats: Set<THREE.Material>; texs: Set<THREE.Texture> }): THREE.Group {
  const g = new THREE.Group();
  g.position.copy(position);
  g.rotation.y = headingRad;
  const half = ROAD_HALF_WIDTH + 1.7;
  const path = new THREE.CatmullRomCurve3(
    [[-half - 0.25, -0.4], [-half, 3.2], [-half * 0.78, 5.6], [-half * 0.35, 6.7], [half * 0.35, 6.7], [half * 0.78, 5.6], [half, 3.2], [half + 0.25, -0.4]].map(([x, y]) => new THREE.Vector3(x, y, 0))
  );
  const tube = new THREE.TubeGeometry(path, 40, 0.72, 14);
  const red = new THREE.MeshStandardMaterial({ color: '#d4202c', roughness: 0.42, envMapIntensity: 1.1 });
  const arch = new THREE.Mesh(tube, red);
  arch.castShadow = true;
  const tex = createBannerTexture('FLAMME ROUGE', '1 KM TO GO', '#d4202c', '#ffffff');
  const face = new THREE.PlaneGeometry(6.6, 1.15);
  const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
  const front = new THREE.Mesh(face, faceMat);
  front.position.set(0, 6.7, 0.76);
  const back = new THREE.Mesh(face, faceMat);
  back.position.set(0, 6.7, -0.76);
  back.rotation.y = Math.PI;
  g.add(arch, front, back);
  track.geos.add(tube).add(face);
  track.mats.add(red).add(faceMat);
  track.texs.add(tex);
  return g;
}

function createFinishLineTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 128);
  const cols = 16;
  const cellW = 512 / cols;
  const cellH = 44;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#0f172a' : '#f8fafc';
      ctx.fillRect(col * cellW, 20 + row * cellH, cellW, cellH);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createArchGantry(
  label: string,
  sublabel: string,
  bgColor: string,
  fgColor: string,
  pos: THREE.Vector3,
  headingRad: number,
  isFinish = false,
  track?: {
    geos: Set<THREE.BufferGeometry>;
    mats: Set<THREE.Material>;
    texs: Set<THREE.Texture>;
  }
): THREE.Group {
  const g = new THREE.Group();
  g.position.copy(pos);
  g.rotation.y = headingRad;

  if (track) {
    g.add(
      createGantry({
        banner: createBannerTexture(label, sublabel, bgColor, fgColor),
        roadHalfWidth: ROAD_HALF_WIDTH,
        isFinish,
        color: bgColor,
        track,
      })
    );
  }

  const finishTex = isFinish ? createFinishLineTexture() : null;
  const stripMat = finishTex
    ? new THREE.MeshBasicMaterial({ map: finishTex })
    : new THREE.MeshBasicMaterial({
        color: fgColor,
        transparent: true,
        opacity: 0.85,
      });
  const stripGeo = new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 2, isFinish ? 1.15 : 0.45);
  const strip = new THREE.Mesh(stripGeo, stripMat);
  strip.rotation.x = -Math.PI / 2;
  strip.position.y = 0.04;
  g.add(strip);

  if (track) {
    track.geos.add(stripGeo);
    track.mats.add(stripMat);
    if (finishTex) track.texs.add(finishTex);
  }

  return g;
}

const NO_FANS: FanSupport = { name: '', share: 0, shirt: '#ffffff', accent: '#000000', gear: [] };

export async function buildRaceWorld(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  stage: StageDefinition,
  spline: CourseSpline,
  onProgress?: (pct: number, label: string) => void,
  weather: StageWeather = 'sunny',
  fan: FanSupport = NO_FANS,
  isFreeRide = false
): Promise<BuiltWorld> {
  const root = new THREE.Group();
  const land = landLookOf(stage);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const track = {
    geos: new Set<THREE.BufferGeometry>(),
    mats: new Set<THREE.Material>(),
    texs: new Set<THREE.Texture>(),
  };

  // Everything that comes over the network is asked for at once, and only what this course shows
  const hasCobbles = stage.waypoints.some((w) => w.surface === 'cobbles');
  const surfaces = Promise.all([
    assetManager.loadPbrSet('asphalt', 1, 1, maxAniso),
    hasCobbles ? assetManager.loadPbrSet('cobble', 1, 1, maxAniso) : null,
    assetManager.loadPbrSet('grass', 1, 1, maxAniso),
    assetManager.loadColorMap('cliff', maxAniso),
  ]);
  void loadCrowdModel();

  onProgress?.(10, 'Loading HDRI sky & atmosphere...');
  const hdri = await assetManager.loadHdri(renderer, stage.hdri);
  scene.environment = hdri.envMap;
  scene.background = hdri.rawBg;
  scene.backgroundBlurriness = 0;

  const fogConfig = land?.fog ?? {
    coastal: { color: '#cfe4f7', density: 0.00132 },
    hills: { color: '#cce0cb', density: 0.00152 },
    boulevard: { color: '#f0cbb0', density: 0.00148 },
    alpine: { color: '#d7e6f5', density: 0.00126 },
  }[stage.biome];
  scene.fog = new THREE.FogExp2(fogConfig.color, fogConfig.density);

  const hemi = new THREE.HemisphereLight(
    stage.biome === 'boulevard' ? '#fed7aa' : '#e0f2fe',
    stage.biome === 'alpine' ? '#475569' : '#3f6212',
    stage.biome === 'boulevard' ? 0.78 : 0.7
  );
  root.add(hemi);

  const sunLight = new THREE.DirectionalLight(
    stage.biome === 'boulevard' ? '#ffedd5' : '#fffbeb',
    stage.biome === 'boulevard' ? 2.1 : 2.4
  );
  sunLight.position.set(80, 130, 50);
  sunLight.castShadow = true;
  // The bunch ahead keeps its shadows to 30 m; 'high' draws them sharper
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.camera.left = -30;
  sunLight.shadow.camera.right = 30;
  sunLight.shadow.camera.top = 30;
  sunLight.shadow.camera.bottom = -30;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.02;
  root.add(sunLight);
  root.add(sunLight.target);

  onProgress?.(28, 'Loading PBR asphalt, cobbles & terrain textures...');
  const [asphaltTex, cobbleTex, grassTex, cliffTex] = await surfaces;

  // Road and ground carry on past the finish so riders can roll out
  // A landscape keeps its own villages to the end instead of the big city
  const cityFromM = stage.biome === 'boulevard' && !land ? spline.totalLengthM * 0.68 : Infinity;
  const groundLengthM = spline.totalLengthM + 170;
  const segs = Math.min(1500, Math.max(180, Math.floor(groundLengthM / 10)));

  const roadPositions: number[] = [];
  const roadNormals: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];
  const lineUvs: number[] = [];
  const lineIndices: number[] = [];
  const roughHalfM = ROAD_HALF_WIDTH + (land?.hasGravel ? 0.12 : -0.15);
  const cobblePositions: number[] = [];
  const cobbleNormals: number[] = [];
  const cobbleUvs: number[] = [];
  const cobbleIndices: number[] = [];

  // Smooth open cross-section with flat natural roadside verge before rolling out
  const crossOffsets = groundColumns(ROAD_HALF_WIDTH);
  const terrainCols = crossOffsets.length;

  // On the inside of a bend the ground may only reach the centre of the curve, or it folds over itself
  const reachStepM = 12;
  const reachN = Math.ceil(groundLengthM / reachStepM) + 1;
  const reachBySide = [new Float32Array(reachN).fill(180), new Float32Array(reachN).fill(180)];
  for (let i = 0; i < reachN; i++) {
    const d = i * reachStepM;
    const h0 = spline.sampleAtDistance(Math.max(0, d - 15)).headingRad;
    const h1 = spline.sampleAtDistance(Math.min(spline.totalLengthM, d + 15)).headingRad;
    const turn = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)); // positive = left
    if (Math.abs(turn) < 0.02) continue;
    const lim = Math.max(15, Math.min(180, (30 / Math.abs(turn)) * 0.92));
    const arr = reachBySide[turn > 0 ? 0 : 1];
    for (let k = -4; k <= 4; k++) {
      const n = i + k;
      if (n >= 0 && n < reachN) arr[n] = Math.min(arr[n], lim + Math.abs(k) * 7);
    }
  }
  const reach = (distM: number, side: number): number => {
    const x = Math.max(0, Math.min(reachN - 1.001, distM / reachStepM));
    const i = Math.floor(x);
    const arr = reachBySide[side < 0 ? 0 : 1];
    return arr[i] + (arr[i + 1] - arr[i]) * (x - i);
  };
  const places = placesOf(stage.scenery, spline.scaleFactor, spline.totalLengthM);
  const plan = withPlaces(planLandscape(stage.biome, spline.totalLengthM, stage.id.split('').reduce((a, c) => a + c.charCodeAt(0), 0), stage.landscape, land?.crop), places.stretches);
  const lakes = namedLakes(spline, places.lakes, reach, stage.biome === 'coastal' ? SEA_Y : undefined);
  if (land?.hasLakes) {
    const isTaken = takenBy(places.landmarks);
    // No lake where a named place stands: it would end up on the bed
    const isFree = (l: Lake) => ![0, 0.25, 0.5, 0.75, 1].some((k) => isTaken?.(l.fromM + (l.toM - l.fromM) * k, l.side * 20));
    lakes.push(...planLakes(spline, plan, reach).filter((l) => isFree(l) && !lakes.some((n) => l.fromM < n.toM + 200 && l.toM > n.fromM - 200)));
  }
  const groundY = (lat: number, distM: number, elev: number) => {
    const y = computeTerrainOffsetY(stage.biome, lat, distM, elev);
    return lakes.length > 0 ? sinkLakes(lakes, y, lat, distM, elev) : y;
  };
  const terrainPos: number[] = [];
  const terrainUvs: number[] = [];
  const terrainColors: number[] = [];
  const terrainIdx: number[] = [];

  const cGrass = new THREE.Color(
    land?.ground.grass ?? { boulevard: '#9dba66', coastal: '#b3ba7c', hills: '#93b35c', alpine: '#94b266' }[stage.biome]
  );
  const cSand = new THREE.Color(land?.ground.shore ?? '#d8c698');
  const cTmp = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const d = (i / segs) * groundLengthM;
    const s = spline.sampleAtDistance(d);
    const vUv = d / 10;

    const pL = s.position.clone().addScaledVector(s.right, -ROAD_HALF_WIDTH);
    const pR = s.position.clone().addScaledVector(s.right, ROAD_HALF_WIDTH);
    roadPositions.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
    roadNormals.push(s.normal.x, s.normal.y, s.normal.z, s.normal.x, s.normal.y, s.normal.z);
    roadUvs.push(0, vUv, 1.5, vUv);
    lineUvs.push(0, d / 14, 1, d / 14);

    if (i < segs) {
      const a = i * 2;
      roadIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      // Nobody paints lines on gravel, and those under cobbles would flicker through the stones
      if (s.surface !== 'cobbles') lineIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }

    if (s.surface === 'cobbles' && i < segs) {
      const sNext = spline.sampleAtDistance(((i + 1) / segs) * groundLengthM);
      const b = cobblePositions.length / 3;
      const cL0 = s.position.clone().addScaledVector(s.right, -roughHalfM);
      const cR0 = s.position.clone().addScaledVector(s.right, roughHalfM);
      const cL1 = sNext.position.clone().addScaledVector(sNext.right, -roughHalfM);
      const cR1 = sNext.position.clone().addScaledVector(sNext.right, roughHalfM);
      cobblePositions.push(
        cL0.x, cL0.y + 0.025, cL0.z,
        cR0.x, cR0.y + 0.025, cR0.z,
        cL1.x, cL1.y + 0.025, cL1.z,
        cR1.x, cR1.y + 0.025, cR1.z
      );
      cobbleNormals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      cobbleUvs.push(0, vUv * 2, 3, vUv * 2, 0, (vUv + 1) * 2, 3, (vUv + 1) * 2);
      cobbleIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }

    for (let c = 0; c < terrainCols; c++) {
      const lat = Math.sign(crossOffsets[c]) * Math.min(Math.abs(crossOffsets[c]), reach(d, crossOffsets[c]));
      const tp = s.position.clone().addScaledVector(s.right, lat);
      tp.y += groundY(lat, d, s.position.y);

      terrainPos.push(tp.x, tp.y, tp.z);
      terrainUvs.push((lat + 180) / 30, d / 30);

      const n1 = Math.sin(d * 0.0085 + lat * 0.025) * 0.5 + 0.5;
      cTmp.copy(cGrass);

      if (stage.biome === 'coastal' && lat > 10) {
        cTmp.lerp(cSand, smoothstep(10, 26, lat));
      } else {
        cTmp.offsetHSL(0, 0.02, (n1 - 0.5) * 0.06);
      }
      terrainColors.push(cTmp.r, cTmp.g, cTmp.b);
    }

    if (i < segs) {
      for (let c = 0; c < terrainCols - 1; c++) {
        if (crossOffsets[c] < 0 && crossOffsets[c + 1] > 0) continue;
        const a = i * terrainCols + c;
        const b = a + 1;
        const d0 = a + terrainCols;
        const d1 = d0 + 1;
        terrainIdx.push(a, b, d0, b, d1, d0);
      }
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNormals, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);

  const roadMat = new THREE.MeshStandardMaterial({
    color: '#9ca3af',
    map: asphaltTex.map,
    normalMap: asphaltTex.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: asphaltTex.roughnessMap,
    roughness: 0.88,
    metalness: 0.04,
  });
  roadMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float wdUNorm = clamp(vMapUv.x / 1.5, 0.0, 1.0);
        float wdTrackL = exp(-pow((wdUNorm - 0.25) / 0.11, 2.0));
        float wdTrackR = exp(-pow((wdUNorm - 0.75) / 0.11, 2.0));
        float wdTrackC = exp(-pow((wdUNorm - 0.50) / 0.10, 2.0)) * 0.45;
        float wdWear = clamp(wdTrackL + wdTrackR + wdTrackC, 0.0, 1.0);
        #ifdef WD_PLAIN
        float wdPatina = 0.99;
        #else
        float wdMacro = wdNoise(vec2(wdUNorm * 3.5, vMapUv.y * 0.28));
        float wdGrain = wdNoise(vec2(wdUNorm * 14.0, vMapUv.y * 2.2));
        float wdPatina = 0.90 + wdMacro * 0.11 + wdGrain * 0.07;
        #endif
        diffuseColor.rgb *= wdPatina * mix(1.0, 0.92, wdWear);
        float wdEdge = 1.0 - smoothstep(0.0, 0.07, min(wdUNorm, 1.0 - wdUNorm));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.1, 1.04, 0.92), wdEdge * 0.35);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float wdUNormR = clamp(vMapUv.x / 1.5, 0.0, 1.0);
        float wdWearR = clamp(exp(-pow((wdUNormR - 0.25) / 0.11, 2.0)) + exp(-pow((wdUNormR - 0.75) / 0.11, 2.0)), 0.0, 1.0);
        roughnessFactor = max(0.08, roughnessFactor - wdWearR * 0.05);
        if (roughnessFactor < 0.55) {
          float wdPuddle = wdNoise(vec2(wdUNormR * 5.0, vMapUv.y * 0.45));
          roughnessFactor *= mix(0.64, 1.0, smoothstep(0.32, 0.65, wdPuddle));
        }
        #ifdef WD_WET
        // Water stands in the worn tracks and in hollows, a film covers the rest
        float wdPool = smoothstep(0.5, 0.72, wdNoise(vec2(wdUNormR * 6.0, vMapUv.y * 0.9)) * 0.75 + wdWearR * 0.22 + wdNoise(vec2(wdUNormR * 17.0, vMapUv.y * 3.1)) * 0.2);
        roughnessFactor = mix(0.3, 0.07, wdPool);
        #endif`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        #ifdef WD_WET
        normal = normalize(mix(normal, nonPerturbedNormal, wdPool));
        #endif`
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        #ifdef WD_WET
        material.diffuseColor *= 1.0 - wdPool * 0.45;
        material.specularColor = vec3(mix(0.08, 0.2, wdPool));
        #endif`
      );
  };
  roadMat.customProgramCacheKey = () => 'road-asphalt-v2';
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.renderOrder = DRAW_ORDER.road;
  root.add(roadMesh);

  const roadLineTex = createRoadLineTexture();
  const lineGeo = roadGeo.clone();
  lineGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lineUvs, 2));
  lineGeo.setIndex(lineIndices);
  const lineMat = new THREE.MeshBasicMaterial({
    map: roadLineTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const lineMesh = new THREE.Mesh(lineGeo, lineMat);
  lineMesh.position.y = 0.02;
  root.add(lineMesh);
  track.geos.add(roadGeo).add(lineGeo);
  track.mats.add(roadMat).add(lineMat);
  const roadMats = [roadMat];
  track.texs.add(roadLineTex);

  if (cobbleTex && cobblePositions.length > 0) {
    const cobGeo = new THREE.BufferGeometry();
    cobGeo.setAttribute('position', new THREE.Float32BufferAttribute(cobblePositions, 3));
    cobGeo.setAttribute('normal', new THREE.Float32BufferAttribute(cobbleNormals, 3));
    cobGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cobbleUvs, 2));
    cobGeo.setIndex(cobbleIndices);
    const cobMat = land?.hasGravel
      ? createGravelMaterial(asphaltTex.normalMap, weather === 'rain')
      : new THREE.MeshStandardMaterial({
          color: '#d4d4d8',
          map: cobbleTex.map,
          normalMap: cobbleTex.normalMap,
          normalScale: new THREE.Vector2(1.3, 1.3),
          roughnessMap: cobbleTex.roughnessMap,
          roughness: 0.92,
          metalness: 0.02,
        });
    const cobMesh = new THREE.Mesh(cobGeo, cobMat);
    cobMesh.receiveShadow = true;
    cobMesh.renderOrder = DRAW_ORDER.road;
    root.add(cobMesh);
    track.geos.add(cobGeo);
    track.mats.add(cobMat);
    // Gravel soaks up the rain; it never shines like stones do
    if (!land?.hasGravel) roadMats.push(cobMat);
  }

  const terrGeo = new THREE.BufferGeometry();
  terrGeo.setAttribute('position', new THREE.Float32BufferAttribute(terrainPos, 3));
  terrGeo.setAttribute('uv', new THREE.Float32BufferAttribute(terrainUvs, 2));
  terrGeo.setAttribute('color', new THREE.Float32BufferAttribute(terrainColors, 3));
  terrGeo.setIndex(terrainIdx);
  terrGeo.computeVertexNormals();

  let snowFromM = 1450 * spline.scaleFactor;
  if (land) {
    const heights = Array.from({ length: 60 }, (_, i) => spline.sampleAtDistance((i / 59) * spline.totalLengthM).position.y);
    const lowest = Math.min(...heights);
    snowFromM = land.ground.top ? lowest + (Math.max(...heights) - lowest) * land.ground.top.fromShare : 1e6;
  }
  const time = { value: 0 };
  let highestGroundM = -Infinity;
  for (let i = 1; i < terrainPos.length; i += 3) highestGroundM = Math.max(highestGroundM, terrainPos[i]);
  const terrMat = createTerrainMaterial(stage.biome, grassTex, cliffTex, snowFromM, cityFromM, land, time, highestGroundM);
  const terrMesh = new THREE.Mesh(terrGeo, terrMat);
  terrMesh.receiveShadow = true;
  terrMesh.renderOrder = DRAW_ORDER.ground;
  root.add(terrMesh);
  track.geos.add(terrGeo);
  track.mats.add(terrMat);

  const spectatorAnimators: Array<(t: number, playerDistM: number) => void> = [];

  // Sparkling coastal sea plane with procedural GPU wave ripples, Fresnel reflection & soft shoreline edge
  if (stage.biome === 'coastal') {
    const water = land?.water;
    const seaGeo = new THREE.PlaneGeometry(spline.totalLengthM * 2.5, spline.totalLengthM * 2.5);
    const seaMat = createSeaMaterial(time, water?.sea, water?.ripple);
    const sea = new THREE.Mesh(seaGeo, seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.renderOrder = DRAW_ORDER.water;
    sea.position.set(200, -1.6, -spline.totalLengthM * 0.45);
    root.add(sea);
    track.geos.add(seaGeo);
    track.mats.add(seaMat);

    // Translucent shoreline foam / shallow sand overlap strip hugging right coastal bank
    const shoreSegs = Math.min(260, Math.max(80, Math.floor(spline.totalLengthM / 28)));
    const shorePos: number[] = [];
    const shoreUvs: number[] = [];
    const shoreIdx: number[] = [];
    for (let i = 0; i <= shoreSegs; i++) {
      const d = (i / shoreSegs) * groundLengthM;
      const ss = spline.sampleAtDistance(d);
      const inner = ss.position.clone().addScaledVector(ss.right, 24);
      const outer = ss.position.clone().addScaledVector(ss.right, water?.shallowsToM ?? 52);
      shorePos.push(inner.x, -1.42, inner.z, outer.x, -1.48, outer.z);
      shoreUvs.push(0, d / 40, 1, d / 40);
      if (i < shoreSegs) {
        const a = i * 2;
        shoreIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const shoreGeo = new THREE.BufferGeometry();
    shoreGeo.setAttribute('position', new THREE.Float32BufferAttribute(shorePos, 3));
    shoreGeo.setAttribute('uv', new THREE.Float32BufferAttribute(shoreUvs, 2));
    shoreGeo.setIndex(shoreIdx);
    shoreGeo.computeVertexNormals();
    const shoreTex = createShorelineEdgeTexture(water?.shallows);
    const shoreMat = new THREE.MeshBasicMaterial({
      map: shoreTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      // Not lit by the sun, so the hour and the weather have to be told
      color: SHALLOWS_TINT[weather],
    });
    const shoreMesh = new THREE.Mesh(shoreGeo, shoreMat);
    root.add(shoreMesh);
    track.geos.add(shoreGeo);
    track.mats.add(shoreMat);
    track.texs.add(shoreTex);

    spectatorAnimators.push((t: number, _playerDistM: number) => {
      shoreTex.offset.y = -(t * 0.03) % 1;
    });
  }

  const detail: DetailContext = {
    root,
    spline,
    biome: stage.biome,
    land,
    track,
    roadHalfWidth: ROAD_HALF_WIDTH,
    offsetY: groundY,
    time,
    reach,
    isWater: lakes.length > 0 ? (distM, lat) => isOnLake(lakes, distM, lat) : undefined,
    isTaken: takenBy(places.landmarks),
    cityFromM,
    sunDir: getSunOffset(weather).normalize(),
    dress: dressOf(stage),
    ridgeClearing: RIDGE_CLEARING[weather],
    small: [],
    fullTreesM: { value: FULL_DETAIL_M },
  };
  const followHorizon = addHorizon(detail);
  spectatorAnimators.push((t, playerDistM) => {
    time.value = t;
    followHorizon(playerDistM);
  });
  const updateVerge = addVerge(detail);
  spectatorAnimators.push((_t, playerDistM) => updateVerge(playerDistM));
  addRoadFurniture(detail);
  addBendChevrons(detail);
  addSectorSigns(detail, planSectorSigns(spline, Boolean(land?.hasGravel)));
  addFeedZone(detail, planFeedZone(spline.totalLengthM, stage.format === 'road', isFreeRide));
  addClimbMarkers(detail, planClimbMarkers(stage, spline));
  addFarmLife(detail, plan);
  addSkyBirds(detail);
  const updateTrees = addTrees(detail, plan);
  spectatorAnimators.push((_t, playerDistM) => updateTrees(playerDistM));
  const updateHouses = addHouses(detail, plan, places.towns);
  spectatorAnimators.push((_t, playerDistM) => updateHouses(playerDistM));
  addLandmarks(detail, places.landmarks);
  addLandscapeExtras(detail, plan);
  addLakes(root, spline, lakes, track, time, land?.water?.ripple);

  // --- 2. LOAD & SCATTER CC0 GLB/GLTF MODELS ON EXACT TERRAIN HEIGHT ---
  onProgress?.(55, 'Loading 3D trees, villages & buildings...');
  const modelSpecs = [
    { key: 'bldg2', url: 'assets/models/Building2_Large.glb', baseH: 14.5 },
    { key: 'bldg3', url: 'assets/models/Building3_Big.glb', baseH: 18.0 },
    { key: 'fence', url: 'assets/models/Fence.glb', baseH: 1.3 },
  ];

  const neededKeys = new Set<string>(['fence', ...(stage.biome === 'boulevard' && !land ? ['bldg2', 'bldg3'] : [])]);
  const [assets, proceduralBoulder] = await Promise.all([
    assetManager.preloadBiomeModels(
      modelSpecs.filter((m) => neededKeys.has(m.key)),
      (loaded, total, label) => {
        onProgress?.(55 + Math.round((loaded / total) * 35), `Streaming ${label}...`);
      }
    ),
    stage.biome === 'alpine' || stage.biome === 'coastal'
      ? createProceduralBoulderAsset(maxAniso)
      : Promise.resolve(null),
  ]);
  assets.set('lamp1', createLampAsset(track));
  if (proceduralBoulder) {
    if (land?.boulder) (proceduralBoulder.parts[0].material as THREE.MeshStandardMaterial).color.setRGB(...land.boulder);
    assets.set('boulder', proceduralBoulder);
  }

  const buckets: Record<string, PropInstanceTransform[]> = {};
  const BOULDER_BASE_H = 2.6;
  const addInstance = (key: string, lat: number, d: number, s: { position: THREE.Vector3; right: THREE.Vector3 }, yaw: number, scaleMult: number) => {
    if (Math.abs(lat) > reach(d, lat) - 1) return;
    if (!buckets[key]) buckets[key] = [];
    const wx = s.position.x + s.right.x * lat;
    const wz = s.position.z + s.right.z * lat;
    const sinkM = key === 'boulder' ? 0.38 * BOULDER_BASE_H * scaleMult : 0.14;
    const wy = s.position.y + groundY(lat, d, s.position.y) - sinkM;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    m.compose(new THREE.Vector3(wx, wy, wz), q, new THREE.Vector3(scaleMult, scaleMult, scaleMult));
    buckets[key].push({ distM: d, matrix: m });
  };

  const propStepM = Math.max(16, Math.min(28, spline.totalLengthM / 280));
  const windmillRotors: THREE.Group[] = [];
  // Shared 3-blade turbine geometries & single tower/rotor materials across all coastal turbines
  const turbineTowerGeo = new THREE.CylinderGeometry(0.42, 0.96, 32, 10);
  const turbineNacelleGeo = new THREE.BoxGeometry(1.5, 1.4, 3.8);
  const turbineHubGeo = new THREE.ConeGeometry(0.68, 1.6, 10);
  turbineHubGeo.rotateX(-Math.PI / 2);
  const turbineBladeGeo = new THREE.CylinderGeometry(0.11, 0.42, 12.0, 6);
  turbineBladeGeo.scale(1.0, 1.0, 0.35);
  turbineBladeGeo.translate(0, 6.0, 0);
  const turbineTowerMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.48, metalness: 0.08 });
  const turbineRotorMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4, metalness: 0.06 });
  if (stage.biome === 'coastal') {
    track.geos.add(turbineTowerGeo).add(turbineNacelleGeo).add(turbineHubGeo).add(turbineBladeGeo);
    track.mats.add(turbineTowerMat).add(turbineRotorMat);
  }

  let seedIdx = 1;
  for (let d = 15; d < spline.totalLengthM - 15; d += propStepM) {
    const s = spline.sampleAtDistance(d);
    const prog = d / spline.totalLengthM;
    const isFinishZone = prog > 0.88;
    const isVillage = d > spline.totalLengthM - 240;
    const isBoulevardCity = d > cityFromM;

    for (const side of [-1, 1]) {
      seedIdx++;
      const r1 = hashSeed(seedIdx);
      const r2 = hashSeed(seedIdx + 100);
      const r3 = hashSeed(seedIdx + 200);

      // Streetlights in boulevard or finish straight
      if (isBoulevardCity || isFinishZone) {
        addInstance('lamp1', side * (ROAD_HALF_WIDTH + (isVillage ? 4.2 : 1.6)), d, s, s.headingRad + (side > 0 ? Math.PI / 2 : -Math.PI / 2), 1.0);
      }

      if (isVillage && !isBoulevardCity) continue;

      // Buildings / Houses / Chalets seated flush on terrain
      if (isBoulevardCity) {
        if (detail.isTaken?.(d, side * 24)) continue;
        const bKey = r2 < 0.5 ? 'bldg2' : 'bldg3';
        addInstance(bKey, side * ((isVillage ? 27 : 17) + r1 * 5), d, s, s.headingRad + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 0.9 + r3 * 0.3);
        continue;
      }

      const here = stretchAt(plan, d);

      // Occasional wooden roadside fence on coastal farmland / hills
      if (here.kind === 'open' && r2 > 0.4 && r2 < 0.8 && !(stage.biome === 'alpine') && !(land?.hasSeaWall && side > 0)) {
        addInstance('fence', side * (ROAD_HALF_WIDTH + 3.2), d, s, s.headingRad + Math.PI / 2, 1.0);
      }

      // Boulders on Alpine climbs & Coastal beach
      if ((stage.biome === 'alpine' || stage.biome === 'coastal') && r2 > 0.72) {
        addInstance('boulder', side * (10 + r3 * 16), d, s, r1 * Math.PI * 2, 0.75 + r3 * 0.85);
      }

      // Coastal 3-blade wind turbines inland (shared tower/rotor materials, oriented into breeze!)
      if (stage.biome === 'coastal' && !land && side < 0 && seedIdx % 28 === 0) {
        const lat = -78 - r2 * 30;
        const wx = s.position.x + s.right.x * lat;
        const wz = s.position.z + s.right.z * lat;
        const wy = s.position.y + groundY(lat, d, s.position.y) - 0.4;

        const turbineGroup = new THREE.Group();
        turbineGroup.position.set(wx, wy, wz);
        turbineGroup.rotation.y = s.headingRad + Math.PI * 0.36;

        const tower = new THREE.Mesh(turbineTowerGeo, turbineTowerMat);
        tower.position.y = 16;
        const nacelle = new THREE.Mesh(turbineNacelleGeo, turbineTowerMat);
        nacelle.position.set(0, 32, 0.25);

        const rotor = new THREE.Group();
        rotor.position.set(0, 32, -1.85);
        const hub = new THREE.Mesh(turbineHubGeo, turbineRotorMat);
        hub.position.z = -0.5;
        rotor.add(hub);
        for (let b = 0; b < 3; b++) {
          const bladePivot = new THREE.Group();
          bladePivot.rotation.z = (b * Math.PI * 2) / 3;
          const blade = new THREE.Mesh(turbineBladeGeo, turbineRotorMat);
          bladePivot.add(blade);
          rotor.add(bladePivot);
        }

        turbineGroup.add(tower, nacelle, rotor);
        windmillRotors.push(rotor);
        root.add(turbineGroup);
      }
    }
  }

  if (windmillRotors.length > 0) {
    spectatorAnimators.push((t: number, _playerDistM: number) => {
      for (let i = 0; i < windmillRotors.length; i++) {
        windmillRotors[i].rotation.z = -(t * 0.85 + i * 0.9);
      }
    });
  }

  const fineParts: THREE.InstancedMesh[] = [];
  let hasFineAfar = true;
  for (const [k, list] of Object.entries(buckets)) {
    const spec = modelSpecs.find((m) => m.key === k);
    const baseH = k === 'boulder' ? BOULDER_BASE_H : k === 'lamp1' ? 6.4 : spec?.baseH ?? 5.0;
    const loaded = assets.get(k);
    if (loaded) {
      fineParts.push(...scatterInstancedAsset(loaded, list, root, baseH, false));
    }
  }
  if (fineParts.length > 0) {
    spectatorAnimators.push((_t, playerDistM) => {
      for (const p of fineParts) p.visible = hasFineAfar || Math.abs(p.userData.midM - playerDistM) < FINE_M;
    });
  }

  // --- 3. ARCHES, KM MARKER BOARDS, CHALK DECALS, BARRIERS & SPECTATORS ---
  const startSample = spline.sampleAtDistance(4);
  root.add(
    createArchGantry(
      stage.name,
      stage.format === 'tt' ? 'INDIVIDUAL TIME TRIAL' : `STAGE START · ${stage.region}`,
      '#0f172a',
      '#facc15',
      startSample.position,
      startSample.headingRad,
      false,
      track
    )
  );

  const crowdLineDists: number[] = [0, spline.totalLengthM];
  for (const line of stage.lines) {
    // Scaled with the course, it would not stand at the last kilometre: the red arch does
    if (line.type === 'flamme') continue;
    const ld = line.distKm * 1000 * spline.scaleFactor;
    crowdLineDists.push(ld);
    const ls = spline.sampleAtDistance(ld);
    const isKom = line.type === 'kom';
    const bg = isKom ? '#dc2626' : line.type === 'split' ? '#0284c7' : '#16a34a';
    const sub = isKom ? 'KING OF THE MOUNTAINS' : line.type === 'split' ? 'INTERMEDIATE SPLIT' : 'INTERMEDIATE SPRINT';
    root.add(createArchGantry(line.label, sub, bg, '#f8fafc', ls.position, ls.headingRad, false, track));
  }

  // Crisp roadside distance-to-go marker boards (5 KM..1 KM, yellow 500 M, red 200 M)
  const kmPostGeo = new THREE.CylinderGeometry(0.055, 0.055, 2.35, 6);
  const kmSignGeo = new THREE.BoxGeometry(1.55, 0.96, 0.08);
  const kmPostMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.6 });
  const boards = planDistanceBoards(spline.totalLengthM);
  let anyKmBoard = false;
  for (const board of boards) {
    anyKmBoard = true;
    const ms = spline.sampleAtDistance(board.distM);
    const side = stage.biome === 'coastal' ? -1 : 1;
    const lat = side * (ROAD_HALF_WIDTH + 2.35);
    const terrY = groundY(lat, board.distM, ms.position.y);
    const boardGroup = new THREE.Group();
    boardGroup.position.copy(ms.position).addScaledVector(ms.right, lat);
    boardGroup.position.y = ms.position.y + terrY - 0.1;
    boardGroup.rotation.y = ms.headingRad;

    const pL = new THREE.Mesh(kmPostGeo, kmPostMat);
    pL.position.set(-0.56, 1.15, -0.09);
    const pR = new THREE.Mesh(kmPostGeo, kmPostMat);
    pR.position.set(0.56, 1.15, -0.09);
    const kmTex = createKmBoardTexture(board.label, board.bgHex, board.fgHex, board.headerHex, board.sub);
    const kmFaceMat = new THREE.MeshStandardMaterial({ map: kmTex, roughness: 0.45, metalness: 0.05 });
    const sign = new THREE.Mesh(kmSignGeo, kmFaceMat);
    sign.position.set(0, 2.22, 0);
    boardGroup.add(pL, pR, sign);
    root.add(boardGroup);
    track.mats.add(kmFaceMat);
    track.texs.add(kmTex);
    if (board.isLastKm && stage.format === 'road') {
      crowdLineDists.push(board.distM);
      root.add(createLastKmArch(ms.position, ms.headingRad, track));
    }
  }
  if (anyKmBoard) {
    track.geos.add(kmPostGeo).add(kmSignGeo);
    track.mats.add(kmPostMat);
  } else {
    kmPostGeo.dispose();
    kmSignGeo.dispose();
    kmPostMat.dispose();
  }

  // Painted asphalt warnings 200m ahead of FINISH, SPRINT, and KOM lines
  const asphaltPaints = planAsphaltPaints(spline.totalLengthM, stage.lines, spline.scaleFactor);
  if (asphaltPaints.length > 0) {
    const paintGeo = new THREE.PlaneGeometry(6.2, 2.35);
    track.geos.add(paintGeo);
    for (const p of asphaltPaints) {
      const ps = spline.sampleAtDistance(p.distM);
      const paintTex = createAsphaltPaintTexture(p.label, p.fgHex);
      const paintMat = new THREE.MeshBasicMaterial({
        map: paintTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      });
      const decal = new THREE.Mesh(paintGeo, paintMat);
      decal.rotation.set(-Math.PI / 2 + Math.atan(ps.grade), ps.headingRad, 0, 'YXZ');
      decal.position.copy(ps.position);
      decal.position.y += 0.048;
      root.add(decal);
      track.mats.add(paintMat);
      track.texs.add(paintTex);
    }
  }

  // Roadside 3D Town-Sign Sprint & KOM start/finish signposts during Free Ride
  if (isFreeRide) {
    const freeRideSegs = resolveCourseSegments(stage.id, spline.totalLengthM);
    if (freeRideSegs.length > 0) {
      const segPostGeo = new THREE.CylinderGeometry(0.055, 0.055, 2.55, 6);
      const segSignGeo = new THREE.BoxGeometry(2.1, 1.05, 0.09);
      const segPostMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.65 });
      track.geos.add(segPostGeo).add(segSignGeo);
      track.mats.add(segPostMat);
      const side = stage.biome === 'coastal' ? -1 : 1;
      const lat = side * (ROAD_HALF_WIDTH + 2.45);
      for (const seg of freeRideSegs) {
        const isKom = seg.kind === 'kom';
        const markers: Array<{ distM: number; label: string; bg: string; fg: string; hdr: string; sub: string }> = [
          {
            distM: seg.startM,
            label: isKom ? 'KOM' : 'SPRINT',
            bg: '#f8fafc',
            fg: '#0f172a',
            hdr: isKom ? '#dc2626' : '#16a34a',
            sub: `START · ${seg.name.toUpperCase()}`,
          },
          {
            distM: seg.endM,
            label: 'FINISH',
            bg: '#facc15',
            fg: '#0f172a',
            hdr: isKom ? '#dc2626' : '#16a34a',
            sub: seg.name.toUpperCase(),
          },
        ];
        for (const m of markers) {
          const ms = spline.sampleAtDistance(m.distM);
          const terrY = groundY(lat, m.distM, ms.position.y);
          const grp = new THREE.Group();
          grp.position.copy(ms.position).addScaledVector(ms.right, lat);
          grp.position.y = ms.position.y + terrY - 0.1;
          grp.rotation.y = ms.headingRad;
          const pL = new THREE.Mesh(segPostGeo, segPostMat);
          pL.position.set(-0.78, 1.25, -0.09);
          const pR = new THREE.Mesh(segPostGeo, segPostMat);
          pR.position.set(0.78, 1.25, -0.09);
          const tex = createKmBoardTexture(m.label, m.bg, m.fg, m.hdr, m.sub);
          const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.08 });
          const board = new THREE.Mesh(segSignGeo, mat);
          board.position.set(0, 2.38, 0);
          grp.add(pL, pR, board);
          root.add(grp);
          track.mats.add(mat);
          track.texs.add(tex);
        }
      }
    }
  }

  const finSample = spline.sampleAtDistance(spline.totalLengthM - 1);
  root.add(
    createArchGantry(
      'FINISH',
      stage.isTourStage ? "TOUR DE FRANCE · ARRIVÉE" : stage.name,
      '#facc15',
      '#0f172a',
      finSample.position,
      finSample.headingRad,
      true,
      track
    )
  );

  // The fan club has been out with brushes
  if (fan.gear.includes('road')) {
    const spots = [spline.totalLengthM - 240, spline.totalLengthM - 130];
    for (const line of stage.lines) {
      if (line.type !== 'kom') continue;
      const at = line.distKm * 1000 * spline.scaleFactor;
      spots.push(at - 150, at - 70);
    }
    const geo = new THREE.PlaneGeometry(5.6, 2.8);
    const tex = createRoadChalkTexture(fan.name);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    for (const d of spots) {
      if (d < 30) continue;
      const at = spline.sampleAtDistance(d);
      const decal = new THREE.Mesh(geo, mat);
      decal.rotation.set(-Math.PI / 2 + Math.atan(at.grade), at.headingRad, 0, 'YXZ');
      decal.position.copy(at.position);
      decal.position.y += 0.045;
      root.add(decal);
    }
    track.geos.add(geo);
    track.mats.add(mat);
    track.texs.add(tex);
  }

  // Names painted on a famous wall, one after the other
  const painted = places.landmarks.filter((l) => l.kind === 'roadNames');
  if (painted.length > 0) {
    const geo = new THREE.PlaneGeometry(5.4, 2.6);
    track.geos.add(geo);
    const texts = [stage.region.split(',')[0].toUpperCase(), 'ALLEZ', 'COURAGE'];
    const mats = texts.map((text) => {
      const map = createRoadChalkTexture(text);
      track.texs.add(map);
      return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    });
    mats.forEach((m) => track.mats.add(m));
    for (const l of painted) {
      [0, 1, 0, 2, 0].forEach((m, i) => {
        const at = spline.sampleAtDistance(l.atM + i * 13);
        const decal = new THREE.Mesh(geo, mats[m]);
        decal.rotation.set(-Math.PI / 2 + Math.atan(at.grade), at.headingRad, 0, 'YXZ');
        decal.position.copy(at.position);
        decal.position.y += 0.045;
        root.add(decal);
      });
    }
  }

  if (stage.biome === 'alpine') {
    const chalkTexts = land?.roadCalls ?? [
      'ALLEZ!', 'TURN 12', 'TURN 10', 'TURN 8', 'DUTCH CORNER',
      'TURN 6', 'TURN 4', 'ALLEZ VINGEGAARD', 'ALLEZ POGAČAR', 'TURN 2', "ALPE D'HUEZ",
    ];
    const chalkGeo = new THREE.PlaneGeometry(5.6, 2.8);
    track.geos.add(chalkGeo);
    for (let k = 0; k < chalkTexts.length; k++) {
      const d = spline.totalLengthM * (0.24 + (k / chalkTexts.length) * 0.68);
      const cs = spline.sampleAtDistance(d);
      const chalkTex = createRoadChalkTexture(chalkTexts[k]);
      const decalMat = new THREE.MeshBasicMaterial({
        map: chalkTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const decal = new THREE.Mesh(chalkGeo, decalMat);
      // Match road grade pitch so chalk sits flush on steep 8-12% alpine ramps
      decal.rotation.set(-Math.PI / 2 + Math.atan(cs.grade), cs.headingRad, 0, 'YXZ');
      decal.position.copy(cs.position).add(new THREE.Vector3(0, 0.045, 0));
      root.add(decal);
      track.mats.add(decalMat);
      track.texs.add(chalkTex);
    }
  }

  // Spectators: packed behind the finish barriers, thick on the climbs, scattered groups elsewhere
  const L = spline.totalLengthM;
  const barrierFromM = barriersFromM(L);
  const zones: CrowdZone[] = [
    { fromM: 2, toM: 46, density: 0.7, lat: 6.6, rows: 1 },
    { fromM: barrierFromM, toM: L - 62, density: 1.15, lat: 5.7, rows: 2 },
    { fromM: L - 62, toM: L - 1, density: 1.3, lat: 5.7, rows: 3 },
    { fromM: L + 2, toM: L + 42, density: 1.1, lat: 5.7, rows: 2 },
    { fromM: L - 900, toM: barrierFromM, density: 0.35, lat: 6.1 },
  ];
  if (cityFromM < L) zones.push({ fromM: cityFromM + 10, toM: Math.min(L - 900, barrierFromM), density: 0.3, lat: 6.0 });
  for (const line of stage.lines) {
    if (line.type === 'flamme') continue;
    const ld = line.distKm * 1000 * spline.scaleFactor;
    const isKom = line.type === 'kom';
    zones.push({ fromM: ld - (isKom ? 220 : 110), toM: ld + 45, density: isKom ? 0.75 : 0.55, lat: 5.75, rows: isKom ? 2 : 1 });
  }
  for (let d = 260, k = 1; d < L - 1000; d += 330, k++) {
    const len = 6 + hashSeed(k * 4.1) * 16;
    const at = d + hashSeed(k) * 160;
    zones.push({ fromM: at, toM: at + len, density: 0.5, lat: 6.2 });
  }
  addBarriers(detail, barrierFromM, L + 45, stage.name);
  const people = [...crowdInZones(detail, zones), ...addFinishVillage(detail), ...(fan.gear.includes('stand') ? addFanStand(detail, fan) : [])];
  const komDists = planKomSmokeSpots(stage.lines, spline.scaleFactor, L);
  addRaceBunting(detail, komDists);
  spectatorAnimators.push((_t, playerDistM) => showSmall(detail.small!, playerDistM));
  const moveCrowd = buildCrowd(detail, await loadCrowdModel(), people, fan, komDists);
  spectatorAnimators.push((_t, playerDistM) => moveCrowd(playerDistM));

  const atmosphere = applyWeather(weather, stage.biome, { scene, sun: sunLight, hemi, roadMats }, land);

  let skyProbe: THREE.LightProbe | null = null;

  scene.add(root);
  // A thousand groups of trees, houses and people never move: their place need not be worked out again every frame
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if ((obj as THREE.InstancedMesh).isInstancedMesh) obj.matrixAutoUpdate = false;
  });
  onProgress?.(100, 'Course ready');

  return {
    root,
    sunLight,
    spectatorAnimators,
    crowdLineDists,
    aimShadows: (camera) => detail.aimShadows?.(camera),
    ambience: planAmbience(stage, spline, plan, places),
    updateWeather: atmosphere.update,
    setShadowMapSize: (size: 1024 | 1536) => {
      if (sunLight.shadow.mapSize.x === size) return;
      sunLight.shadow.mapSize.set(size, size);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    },
    setLeanness: (lean: Leanness) => {
      hasFineAfar = lean === 0;
      detail.fullTreesM!.value = [FULL_DETAIL_M, 300, 230][lean];
    },
    setSkyProbe: (on: boolean) => {
      if (on && !skyProbe && scene.environment) {
        skyProbe = createSkyProbe(scene.environment === hdri.envMap ? hdri.rawBg : scene.environment);
        root.add(skyProbe);
      }
      if (skyProbe) skyProbe.visible = on;
    },
    setLowDetail: () => {
      atmosphere.setLowDetail();
      root.traverse((obj) => {
        if (!obj.userData.decoration) return;
        obj.visible = false;
        obj.userData.isDropped = true;
      });
    },
    dispose: () => {
      atmosphere.dispose();
      // With it goes the shadow map
      sunLight.dispose();
      scene.remove(root);
      // Release every InstancedMesh GPU instance buffer
      root.traverse((obj) => {
        if ((obj as THREE.InstancedMesh).isInstancedMesh) {
          (obj as THREE.InstancedMesh).dispose();
        }
      });
      if (proceduralBoulder) {
        for (const p of proceduralBoulder.parts) {
          track.geos.add(p.geometry);
          const mat = p.material as THREE.MeshStandardMaterial;
          if (mat.map) track.texs.add(mat.map);
          if (mat.normalMap) track.texs.add(mat.normalMap);
          track.mats.add(mat);
        }
      }
      for (const tex of track.texs) tex.dispose();
      for (const mat of track.mats) mat.dispose();
      for (const geo of track.geos) geo.dispose();
      if (stage.biome !== 'coastal') {
        turbineTowerGeo.dispose();
        turbineNacelleGeo.dispose();
        turbineHubGeo.dispose();
        turbineBladeGeo.dispose();
        turbineTowerMat.dispose();
        turbineRotorMat.dispose();
      }
    },
  };
}
