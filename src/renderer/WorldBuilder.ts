import * as THREE from 'three';
import { StageBiome, StageDefinition } from '../types/game';
import { CourseSpline } from '../engine/CourseSpline';
import { assetManager, LoadedModelAsset } from './AssetManager';
import { assetUrl } from '../utils/assetUrl';

export interface BuiltWorld {
  root: THREE.Group;
  sunLight: THREE.DirectionalLight;
  spectatorAnimators: Array<(t: number, playerDistM: number) => void>;
  crowdLineDists: number[];
  dispose: () => void;
}

const ROAD_HALF_WIDTH = 4.6;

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
  ctx.fillText(label.toUpperCase(), 512, 82);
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
  ctx.fillText(text, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createKmBoardTexture(label: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 256, 30);
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 150);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TO FINISH', 128, 16);
  ctx.fillStyle = '#0f172a';
  ctx.font = '900 72px "Barlow Condensed", Arial, sans-serif';
  ctx.fillText(label, 128, 98);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWaveRippleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 0, 256, 256);
  // Subtle organic wave crests and glints (tileable sine bands)
  for (let y = 0; y < 256; y += 8) {
    const alpha = 0.08 + (Math.sin((y / 256) * Math.PI * 8) * 0.5 + 0.5) * 0.09;
    ctx.strokeStyle = `rgba(224, 242, 254, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 8) {
      const wy = y + Math.sin((x / 256) * Math.PI * 4 + y * 0.07) * 3.0;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(12, 74, 110, 0.16)';
  for (let i = 0; i < 18; i++) {
    const rx = ((i * 73) % 256);
    const ry = ((i * 137) % 256);
    ctx.fillRect(rx, ry, 28, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createShorelineEdgeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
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

const PROP_CHUNK_SIZE_M = 400;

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
) {
  if (!asset || transforms.length === 0) return;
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

  for (const chunkMatrices of chunks.values()) {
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
    }
  }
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

  const span = ROAD_HALF_WIDTH * 2 + 1.4;
  const height = isFinish ? 6.2 : 5.4;

  const pillarMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.7 });
  const pillarGeo = new THREE.BoxGeometry(0.45, height, 0.45);
  const leftP = new THREE.Mesh(pillarGeo, pillarMat);
  leftP.position.set(-span / 2, height / 2, 0);
  const rightP = new THREE.Mesh(pillarGeo, pillarMat);
  rightP.position.set(span / 2, height / 2, 0);
  g.add(leftP, rightP);

  const bannerTex = createBannerTexture(label, sublabel, bgColor, fgColor);
  const bannerMat = new THREE.MeshStandardMaterial({
    map: bannerTex,
    roughness: 0.55,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const bannerGeo = new THREE.BoxGeometry(span + 0.5, 1.35, 0.55);
  const banner = new THREE.Mesh(bannerGeo, bannerMat);
  banner.position.set(0, height - 0.55, 0);
  g.add(banner);

  const stripMat = new THREE.MeshBasicMaterial({
    color: isFinish ? '#f8fafc' : fgColor,
    transparent: true,
    opacity: 0.85,
  });
  const stripGeo = new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 2, isFinish ? 0.9 : 0.45);
  const strip = new THREE.Mesh(stripGeo, stripMat);
  strip.rotation.x = -Math.PI / 2;
  strip.position.y = 0.04;
  g.add(strip);

  if (track) {
    track.geos.add(pillarGeo).add(bannerGeo).add(stripGeo);
    track.mats.add(pillarMat).add(bannerMat).add(stripMat);
    track.texs.add(bannerTex);
  }

  return g;
}

export async function buildRaceWorld(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  stage: StageDefinition,
  spline: CourseSpline,
  onProgress?: (pct: number, label: string) => void
): Promise<BuiltWorld> {
  const root = new THREE.Group();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const track = {
    geos: new Set<THREE.BufferGeometry>(),
    mats: new Set<THREE.Material>(),
    texs: new Set<THREE.Texture>(),
  };

  onProgress?.(10, 'Loading HDRI sky & atmosphere...');
  const hdri = await assetManager.loadHdri(renderer, stage.hdri);
  scene.environment = hdri.envMap;
  scene.background = hdri.rawBg;
  scene.backgroundBlurriness = 0;

  const fogConfig = {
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
  // Crisp 1024x1024 shadow map tightly tracking player (4x faster GPU fill!)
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
  const [asphaltTex, cobbleTex, grassTex, cliffTex] = await Promise.all([
    assetManager.loadPbrSet('asphalt', 1, 1, maxAniso),
    assetManager.loadPbrSet('cobble', 1, 1, maxAniso),
    assetManager.loadPbrSet('grass', 1, 1, maxAniso),
    assetManager.loadPbrSet('cliff', 1, 1, maxAniso),
  ]);

  const segLenM = Math.max(12, spline.totalLengthM / 380);
  const segs = Math.min(480, Math.max(180, Math.floor(spline.totalLengthM / segLenM)));

  const roadPositions: number[] = [];
  const roadNormals: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];
  const lineUvs: number[] = [];
  const cobblePositions: number[] = [];
  const cobbleNormals: number[] = [];
  const cobbleUvs: number[] = [];
  const cobbleIndices: number[] = [];

  // Smooth open cross-section with flat natural roadside verge before rolling out
  const crossOffsets = [
    -180, -100, -50, -22, -13.5, -6.4, -ROAD_HALF_WIDTH - 0.15,
    ROAD_HALF_WIDTH + 0.15, 6.4, 13.5, 22, 50, 100, 180,
  ];
  const terrainCols = crossOffsets.length;
  const terrainPos: number[] = [];
  const terrainUvs: number[] = [];
  const terrainColors: number[] = [];
  const terrainIdx: number[] = [];

  const cGrass = new THREE.Color(
    stage.biome === 'boulevard' ? '#587846' : stage.biome === 'coastal' ? '#7a9555' : '#4a7038'
  );
  const cVerge = new THREE.Color('#8e8b76');
  const cRock = new THREE.Color('#6b7280');
  const cSnow = new THREE.Color('#eef2ff');
  const cSand = new THREE.Color('#d8c698');
  const cTmp = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const d = (i / segs) * spline.totalLengthM;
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
    }

    if (s.surface === 'cobbles' && i < segs) {
      const sNext = spline.sampleAtDistance(((i + 1) / segs) * spline.totalLengthM);
      const b = cobblePositions.length / 3;
      const cL0 = s.position.clone().addScaledVector(s.right, -ROAD_HALF_WIDTH + 0.15);
      const cR0 = s.position.clone().addScaledVector(s.right, ROAD_HALF_WIDTH - 0.15);
      const cL1 = sNext.position.clone().addScaledVector(sNext.right, -ROAD_HALF_WIDTH + 0.15);
      const cR1 = sNext.position.clone().addScaledVector(sNext.right, ROAD_HALF_WIDTH - 0.15);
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
      const lat = crossOffsets[c];
      const absLat = Math.abs(lat);
      const tp = s.position.clone().addScaledVector(s.right, lat);
      tp.y += computeTerrainOffsetY(stage.biome, lat, d, s.position.y);

      terrainPos.push(tp.x, tp.y, tp.z);
      terrainUvs.push((lat + 180) / 30, d / 30);

      const n1 = Math.sin(d * 0.0085 + lat * 0.025) * 0.5 + 0.5;
      cTmp.copy(cGrass);

      if (absLat <= 6.6) {
        cTmp.lerp(cVerge, 0.72); // crisp gravel shoulder
      } else if (stage.biome === 'coastal' && lat > 10) {
        cTmp.lerp(cSand, smoothstep(10, 26, lat));
      } else if (stage.biome === 'alpine') {
        const altNorm = (tp.y - 720 * spline.scaleFactor) / Math.max(1, 1180 * spline.scaleFactor);
        if (altNorm > 0.38 || absLat > 42) {
          cTmp.lerp(cRock, Math.min(1, smoothstep(28, 85, absLat)));
        }
        if (altNorm > 0.72 || tp.y > 1680 * spline.scaleFactor) {
          cTmp.lerp(cSnow, Math.min(1, Math.max(0, (altNorm - 0.65) * 3.0)));
        }
      } else {
        cTmp.offsetHSL(0, 0.02, (n1 - 0.5) * 0.07);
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
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  root.add(roadMesh);

  const roadLineTex = createRoadLineTexture();
  const lineGeo = roadGeo.clone();
  lineGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lineUvs, 2));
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
  track.texs.add(roadLineTex);

  if (cobblePositions.length > 0) {
    const cobGeo = new THREE.BufferGeometry();
    cobGeo.setAttribute('position', new THREE.Float32BufferAttribute(cobblePositions, 3));
    cobGeo.setAttribute('normal', new THREE.Float32BufferAttribute(cobbleNormals, 3));
    cobGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cobbleUvs, 2));
    cobGeo.setIndex(cobbleIndices);
    const cobMat = new THREE.MeshStandardMaterial({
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
    root.add(cobMesh);
    track.geos.add(cobGeo);
    track.mats.add(cobMat);
  }

  const terrGeo = new THREE.BufferGeometry();
  terrGeo.setAttribute('position', new THREE.Float32BufferAttribute(terrainPos, 3));
  terrGeo.setAttribute('uv', new THREE.Float32BufferAttribute(terrainUvs, 2));
  terrGeo.setAttribute('color', new THREE.Float32BufferAttribute(terrainColors, 3));
  terrGeo.setIndex(terrainIdx);
  terrGeo.computeVertexNormals();

  const useCliff = stage.biome === 'alpine';
  const terrMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: useCliff ? cliffTex.map : grassTex.map,
    normalMap: useCliff ? cliffTex.normalMap : grassTex.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: useCliff ? cliffTex.roughnessMap : grassTex.roughnessMap,
    roughness: 0.94,
    metalness: 0.02,
  });
  const terrMesh = new THREE.Mesh(terrGeo, terrMat);
  terrMesh.receiveShadow = true;
  root.add(terrMesh);
  track.geos.add(terrGeo);
  track.mats.add(terrMat);

  const spectatorAnimators: Array<(t: number, playerDistM: number) => void> = [];

  // Sparkling North Sea water plane with scrolling ripples & soft shoreline edge for coastal stages
  if (stage.biome === 'coastal') {
    const waveTex = createWaveRippleTexture();
    const seaGeo = new THREE.PlaneGeometry(spline.totalLengthM * 2.5, spline.totalLengthM * 2.5);
    const seaMat = new THREE.MeshStandardMaterial({
      color: '#0ea5e9',
      map: waveTex,
      roughness: 0.22,
      metalness: 0.22,
      envMapIntensity: 1.25,
    });
    const sea = new THREE.Mesh(seaGeo, seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(200, -1.6, -spline.totalLengthM * 0.45);
    root.add(sea);
    track.geos.add(seaGeo);
    track.mats.add(seaMat);
    track.texs.add(waveTex);

    // Translucent shoreline foam / shallow sand overlap strip hugging right coastal bank
    const shoreSegs = Math.min(260, Math.max(80, Math.floor(spline.totalLengthM / 28)));
    const shorePos: number[] = [];
    const shoreUvs: number[] = [];
    const shoreIdx: number[] = [];
    for (let i = 0; i <= shoreSegs; i++) {
      const d = (i / shoreSegs) * spline.totalLengthM;
      const ss = spline.sampleAtDistance(d);
      const inner = ss.position.clone().addScaledVector(ss.right, 24);
      const outer = ss.position.clone().addScaledVector(ss.right, 52);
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
    const shoreTex = createShorelineEdgeTexture();
    const shoreMat = new THREE.MeshBasicMaterial({
      map: shoreTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      side: THREE.DoubleSide,
    });
    const shoreMesh = new THREE.Mesh(shoreGeo, shoreMat);
    root.add(shoreMesh);
    track.geos.add(shoreGeo);
    track.mats.add(shoreMat);
    track.texs.add(shoreTex);

    spectatorAnimators.push((t: number, _playerDistM: number) => {
      waveTex.offset.x = (t * 0.016) % 1;
      waveTex.offset.y = (t * 0.011) % 1;
      shoreTex.offset.y = -(t * 0.03) % 1;
    });
  }

  // Distant mountain ring for Alpine depth
  if (stage.biome === 'alpine') {
    const peakMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.9, metalness: 0.04 });
    track.mats.add(peakMat);
    const mid = spline.sampleAtDistance(spline.totalLengthM * 0.55).position;
    for (let k = 0; k < 20; k++) {
      const ang = (k / 20) * Math.PI * 2;
      const rad = 1100 + hashSeed(k * 9) * 1400;
      const h = 420 + hashSeed(k * 3.7) * 580;
      const coneGeo = new THREE.ConeGeometry(280 + hashSeed(k * 5) * 240, h, 7);
      const cone = new THREE.Mesh(coneGeo, peakMat);
      cone.position.set(mid.x + Math.cos(ang) * rad, mid.y - 140 + h * 0.35, mid.z + Math.sin(ang) * rad);
      cone.rotation.y = ang;
      root.add(cone);
      track.geos.add(coneGeo);
    }
  }

  // --- 2. LOAD & SCATTER CC0 GLB/GLTF MODELS ON EXACT TERRAIN HEIGHT ---
  onProgress?.(55, 'Loading 3D trees, villages & buildings...');
  const modelSpecs = [
    { key: 'pine1', url: 'assets/models/PineTree_1.glb', baseH: 9.5 },
    { key: 'pine2', url: 'assets/models/PineTree_2.glb', baseH: 10.5 },
    { key: 'pineSnow', url: 'assets/models/PineTree_Snow_1.glb', baseH: 9.5 },
    { key: 'oak1', url: 'assets/models/CommonTree_1.glb', baseH: 9.0 },
    { key: 'oak2', url: 'assets/models/CommonTree_2.glb', baseH: 8.5 },
    { key: 'birch1', url: 'assets/models/BirchTree_1.glb', baseH: 8.2 },
    { key: 'bush', url: 'assets/models/Bush_1.glb', baseH: 1.8 },
    { key: 'house1', url: 'assets/models/House_1.glb', baseH: 7.2 },
    { key: 'house2', url: 'assets/models/House_2.glb', baseH: 7.6 },
    { key: 'house3', url: 'assets/models/House_3.glb', baseH: 6.8 },
    { key: 'inn', url: 'assets/models/Inn.glb', baseH: 9.2 },
    { key: 'bell', url: 'assets/models/Bell_Tower.glb', baseH: 15.0 },
    { key: 'bldg2', url: 'assets/models/Building2_Large.glb', baseH: 14.5 },
    { key: 'bldg3', url: 'assets/models/Building3_Big.glb', baseH: 18.0 },
    { key: 'lamp1', url: 'assets/models/Streetlight_Single.glb', baseH: 5.8 },
    { key: 'fence', url: 'assets/models/Fence.glb', baseH: 1.3 },
  ];

  const neededKeys = new Set<string>(['bush', 'lamp1', 'fence']);
  if (stage.biome === 'alpine') {
    ['pine1', 'pine2', 'pineSnow', 'house1', 'house2', 'inn'].forEach((k) => neededKeys.add(k));
  } else if (stage.biome === 'boulevard') {
    ['oak1', 'oak2', 'birch1', 'bldg2', 'bldg3', 'house3'].forEach((k) => neededKeys.add(k));
  } else if (stage.biome === 'hills') {
    ['oak1', 'oak2', 'pine1', 'birch1', 'house1', 'house2', 'inn', 'bell'].forEach((k) => neededKeys.add(k));
  } else {
    ['pine1', 'birch1', 'house1', 'house3'].forEach((k) => neededKeys.add(k));
  }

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
  if (proceduralBoulder) {
    assets.set('boulder', proceduralBoulder);
  }

  const buckets: Record<string, PropInstanceTransform[]> = {};
  const BOULDER_BASE_H = 2.6;
  const addInstance = (key: string, lat: number, d: number, s: { position: THREE.Vector3; right: THREE.Vector3 }, yaw: number, scaleMult: number) => {
    if (!buckets[key]) buckets[key] = [];
    const wx = s.position.x + s.right.x * lat;
    const wz = s.position.z + s.right.z * lat;
    const sinkM = key === 'boulder' ? 0.38 * BOULDER_BASE_H * scaleMult : 0.14;
    const wy = s.position.y + computeTerrainOffsetY(stage.biome, lat, d, s.position.y) - sinkM;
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
    const isBoulevardCity = stage.biome === 'boulevard' && prog > 0.68;

    for (const side of [-1, 1]) {
      seedIdx++;
      const r1 = hashSeed(seedIdx);
      const r2 = hashSeed(seedIdx + 100);
      const r3 = hashSeed(seedIdx + 200);

      // Streetlights in boulevard or finish straight
      if (isBoulevardCity || isFinishZone) {
        addInstance('lamp1', side * (ROAD_HALF_WIDTH + 1.4), d, s, s.headingRad + (side > 0 ? Math.PI : 0), 1.0);
      }

      // Buildings / Houses / Chalets seated flush on terrain
      if (isBoulevardCity) {
        const bKey = r2 < 0.5 ? 'bldg2' : 'bldg3';
        addInstance(bKey, side * (16 + r1 * 5), d, s, s.headingRad + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 0.9 + r3 * 0.3);
        continue;
      }

      if (r1 > 0.82 && !(stage.biome === 'coastal' && side > 0)) {
        const hKey = stage.biome === 'hills' && r3 > 0.88 ? 'bell' : r3 > 0.62 ? 'inn' : r2 > 0.5 ? 'house1' : 'house2';
        if (assets.has(hKey)) {
          addInstance(hKey, side * (17 + r2 * 14), d, s, s.headingRad + (r3 - 0.5) * 0.6, 0.92 + r2 * 0.25);
        }
      }

      // Occasional wooden roadside fence on coastal farmland / hills
      if (r2 > 0.55 && r2 < 0.8 && !(stage.biome === 'alpine')) {
        addInstance('fence', side * (ROAD_HALF_WIDTH + 3.2), d, s, s.headingRad + Math.PI / 2, 1.0);
      }

      // Boulders on Alpine climbs & Coastal beach
      if ((stage.biome === 'alpine' || stage.biome === 'coastal') && r2 > 0.72) {
        addInstance('boulder', side * (10 + r3 * 16), d, s, r1 * Math.PI * 2, 0.75 + r3 * 0.85);
      }

      // Coastal 3-blade wind turbines inland (shared tower/rotor materials, oriented into breeze!)
      if (stage.biome === 'coastal' && side < 0 && seedIdx % 28 === 0) {
        const lat = -78 - r2 * 30;
        const wx = s.position.x + s.right.x * lat;
        const wz = s.position.z + s.right.z * lat;
        const wy = s.position.y + computeTerrainOffsetY(stage.biome, lat, d, s.position.y) - 0.4;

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

      // Trees seated flush on exact terrain offset
      if (!(stage.biome === 'coastal' && side > 0)) {
        const treeCount = stage.biome === 'coastal' ? 2 : 3;
        for (let k = 0; k < treeCount; k++) {
          const lat = side * (10.5 + k * 10 + hashSeed(seedIdx * 13 + k) * 14);
          const tRand = hashSeed(seedIdx * 31 + k);
          let tKey = 'oak1';
          if (stage.biome === 'alpine') {
            tKey = prog > 0.78 ? 'pineSnow' : tRand > 0.5 ? 'pine1' : 'pine2';
          } else if (stage.biome === 'hills') {
            tKey = tRand > 0.65 ? 'pine1' : tRand > 0.35 ? 'oak1' : 'birch1';
          } else if (stage.biome === 'boulevard') {
            tKey = tRand > 0.5 ? 'oak1' : 'oak2';
          } else {
            tKey = tRand > 0.45 ? 'pine1' : 'birch1';
          }
          addInstance(tKey, lat, d, s, tRand * Math.PI * 2, 0.8 + hashSeed(seedIdx + k * 7) * 0.45);
        }
      }

      // Shrubs along road verge
      if (r3 > 0.42 && !(stage.biome === 'coastal' && side > 0 && r1 > 0.5)) {
        addInstance('bush', side * (ROAD_HALF_WIDTH + 2.2 + r1 * 2.5), d, s, r2 * Math.PI * 2, 0.75 + r3 * 0.55);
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

  // Fallback trees if GLB blocked by strict proxy
  const makeFallbackTree = (isPine: boolean): LoadedModelAsset => {
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 2.2, 6);
    trunkGeo.translate(0, 1.1, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.92 });
    if (isPine) {
      const c1 = new THREE.ConeGeometry(1.75, 2.6, 8);
      c1.translate(0, 2.5, 0);
      const c2 = new THREE.ConeGeometry(1.35, 2.4, 8);
      c2.translate(0, 3.9, 0);
      const c3 = new THREE.ConeGeometry(0.9, 2.0, 8);
      c3.translate(0, 5.2, 0);
      return {
        key: 'fb-pine',
        baseOffsetY: 0,
        size: new THREE.Vector3(3.5, 6.2, 3.5),
        parts: [
          { geometry: trunkGeo, material: trunkMat, localMatrix: new THREE.Matrix4() },
          { geometry: c1, material: new THREE.MeshStandardMaterial({ color: '#1b4332', roughness: 0.88 }), localMatrix: new THREE.Matrix4() },
          { geometry: c2, material: new THREE.MeshStandardMaterial({ color: '#24523d', roughness: 0.86 }), localMatrix: new THREE.Matrix4() },
          { geometry: c3, material: new THREE.MeshStandardMaterial({ color: '#2d6a4f', roughness: 0.84 }), localMatrix: new THREE.Matrix4() },
        ],
      };
    }
    const crownGeo = new THREE.DodecahedronGeometry(1.9, 1);
    crownGeo.translate(0, 3.6, 0);
    return {
      key: 'fb-oak',
      baseOffsetY: 0,
      size: new THREE.Vector3(3.5, 5.5, 3.5),
      parts: [
        { geometry: trunkGeo, material: trunkMat, localMatrix: new THREE.Matrix4() },
        { geometry: crownGeo, material: new THREE.MeshStandardMaterial({ color: '#3d6e35', roughness: 0.85 }), localMatrix: new THREE.Matrix4() },
      ],
    };
  };
  const fallbackPine = makeFallbackTree(true);
  const fallbackOak = makeFallbackTree(false);

  for (const [k, list] of Object.entries(buckets)) {
    const spec = modelSpecs.find((m) => m.key === k);
    const baseH = k === 'boulder' ? BOULDER_BASE_H : spec?.baseH ?? 5.0;
    const loaded = assets.get(k);
    if (loaded) {
      scatterInstancedAsset(loaded, list, root, baseH, false);
    } else if (k.startsWith('pine')) {
      scatterInstancedAsset(fallbackPine, list, root, baseH, false);
    } else if (k.startsWith('oak') || k.startsWith('birch')) {
      scatterInstancedAsset(fallbackOak, list, root, baseH, false);
    }
  }
  for (const fb of [fallbackPine, fallbackOak]) {
    for (const part of fb.parts) {
      track.geos.add(part.geometry);
      track.mats.add(part.material);
    }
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
    const ld = line.distKm * 1000 * spline.scaleFactor;
    crowdLineDists.push(ld);
    const ls = spline.sampleAtDistance(ld);
    const isKom = line.type === 'kom';
    const isFlamme = line.type === 'flamme';
    const bg = isKom ? '#dc2626' : isFlamme ? '#b91c1c' : line.type === 'split' ? '#0284c7' : '#16a34a';
    const sub = isKom ? 'KING OF THE MOUNTAINS' : isFlamme ? '1 KM TO GO' : line.type === 'split' ? 'INTERMEDIATE SPLIT' : 'INTERMEDIATE SPRINT';
    root.add(createArchGantry(line.label, sub, bg, '#f8fafc', ls.position, ls.headingRad, false, track));
  }

  // Crisp roadside km-to-go marker boards (5 KM, 4 KM, 3 KM, 2 KM, 1 KM) safely off the verge
  const kmPostGeo = new THREE.CylinderGeometry(0.055, 0.055, 2.35, 6);
  const kmSignGeo = new THREE.BoxGeometry(1.55, 0.96, 0.08);
  const kmPostMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.6 });
  let anyKmBoard = false;
  for (const km of [5, 4, 3, 2, 1]) {
    const distM = spline.totalLengthM - km * 1000;
    if (distM < 180) continue;
    anyKmBoard = true;
    const ms = spline.sampleAtDistance(distM);
    const side = stage.biome === 'coastal' ? -1 : 1;
    const lat = side * (ROAD_HALF_WIDTH + 2.35);
    const terrY = computeTerrainOffsetY(stage.biome, lat, distM, ms.position.y);
    const boardGroup = new THREE.Group();
    boardGroup.position.copy(ms.position).addScaledVector(ms.right, lat);
    boardGroup.position.y = ms.position.y + terrY - 0.1;
    boardGroup.rotation.y = ms.headingRad;

    const pL = new THREE.Mesh(kmPostGeo, kmPostMat);
    pL.position.set(-0.56, 1.15, 0);
    const pR = new THREE.Mesh(kmPostGeo, kmPostMat);
    pR.position.set(0.56, 1.15, 0);
    const kmTex = createKmBoardTexture(`${km} KM`);
    const kmFaceMat = new THREE.MeshStandardMaterial({ map: kmTex, roughness: 0.45, metalness: 0.05 });
    const sign = new THREE.Mesh(kmSignGeo, kmFaceMat);
    sign.position.set(0, 2.22, 0);
    boardGroup.add(pL, pR, sign);
    root.add(boardGroup);
    track.mats.add(kmFaceMat);
    track.texs.add(kmTex);
  }
  if (anyKmBoard) {
    track.geos.add(kmPostGeo).add(kmSignGeo);
    track.mats.add(kmPostMat);
  } else {
    kmPostGeo.dispose();
    kmSignGeo.dispose();
    kmPostMat.dispose();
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

  if (stage.biome === 'alpine') {
    const chalkTexts = [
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
      // Lay flat in road plane first, then yaw around world Y to align with headingRad
      decal.rotation.set(-Math.PI / 2, cs.headingRad, 0, 'YXZ');
      decal.position.copy(cs.position).add(new THREE.Vector3(0, 0.04, 0));
      root.add(decal);
      track.mats.add(decalMat);
      track.texs.add(chalkTex);
    }
  }

  // Cheering roadside spectators & finish barriers
  const spectatorGeo = new THREE.CapsuleGeometry(0.18, 0.92, 4, 7);
  const spectatorHeadGeo = new THREE.SphereGeometry(0.16, 6, 6);
  const crowdColors = ['#facc15', '#ef4444', '#3b82f6', '#10b981', '#f97316', '#f8fafc', '#ec4899'];
  const bodyMatrices: THREE.Matrix4[] = [];
  const headMatrices: THREE.Matrix4[] = [];
  const crowdOffsets: number[] = [];

  for (let d = Math.max(0, spline.totalLengthM - 750); d < spline.totalLengthM; d += 7.5) {
    const cs = spline.sampleAtDistance(d);
    for (const side of [-1, 1]) {
      const lat = side * (ROAD_HALF_WIDTH + 1.0);
      const terrY = computeTerrainOffsetY(stage.biome, lat, d, cs.position.y);
      const bp = cs.position.clone().addScaledVector(cs.right, lat);
      bp.y = cs.position.y + terrY;
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, cs.headingRad, 0));
      m.compose(new THREE.Vector3(bp.x, bp.y + 0.62, bp.z), q, new THREE.Vector3(1, 1, 1));
      bodyMatrices.push(m);
      const mh = new THREE.Matrix4();
      mh.compose(new THREE.Vector3(bp.x, bp.y + 1.34, bp.z), q, new THREE.Vector3(1, 1, 1));
      headMatrices.push(mh);
      crowdOffsets.push(hashSeed(d + side) * Math.PI * 2);
    }
  }

  const barrierMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.4, metalness: 0.5 });
  const barrierGeo = new THREE.BoxGeometry(0.12, 1.05, 5.5);
  const barTransforms: THREE.Matrix4[] = [];
  for (let d = Math.max(0, spline.totalLengthM - 280); d < spline.totalLengthM; d += 5.8) {
    const cs = spline.sampleAtDistance(d);
    for (const side of [-1, 1]) {
      const lat = side * (ROAD_HALF_WIDTH + 0.28);
      const terrY = computeTerrainOffsetY(stage.biome, lat, d, cs.position.y);
      const bp = cs.position.clone().addScaledVector(cs.right, lat);
      bp.y = cs.position.y + terrY;
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, cs.headingRad, 0));
      m.compose(new THREE.Vector3(bp.x, bp.y + 0.52, bp.z), q, new THREE.Vector3(1, 1, 1));
      barTransforms.push(m);
    }
  }
  if (barTransforms.length > 0) {
    const barInst = new THREE.InstancedMesh(barrierGeo, barrierMat, barTransforms.length);
    for (let i = 0; i < barTransforms.length; i++) barInst.setMatrixAt(i, barTransforms[i]);
    barInst.instanceMatrix.needsUpdate = true;
    barInst.computeBoundingSphere();
    root.add(barInst);
    track.geos.add(barrierGeo);
    track.mats.add(barrierMat);
  } else {
    barrierGeo.dispose();
    barrierMat.dispose();
  }

  if (bodyMatrices.length > 0) {
    const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    const headMat = new THREE.MeshStandardMaterial({ color: '#e6b89c', roughness: 0.7 });
    const bodyInst = new THREE.InstancedMesh(spectatorGeo, bodyMat, bodyMatrices.length);
    const headInst = new THREE.InstancedMesh(spectatorHeadGeo, headMat, headMatrices.length);
    const col = new THREE.Color();
    for (let i = 0; i < bodyMatrices.length; i++) {
      bodyInst.setMatrixAt(i, bodyMatrices[i]);
      headInst.setMatrixAt(i, headMatrices[i]);
      col.set(crowdColors[i % crowdColors.length]);
      bodyInst.setColorAt(i, col);
    }
    bodyInst.instanceMatrix.needsUpdate = true;
    headInst.instanceMatrix.needsUpdate = true;
    if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
    bodyInst.computeBoundingSphere();
    headInst.computeBoundingSphere();
    root.add(bodyInst, headInst);
    track.geos.add(spectatorGeo).add(spectatorHeadGeo);
    track.mats.add(bodyMat).add(headMat);

    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const tmpMat = new THREE.Matrix4();
    const crowdGateDistM = spline.totalLengthM - 950;
    spectatorAnimators.push((t: number, playerDistM: number) => {
      if (playerDistM <= crowdGateDistM) return;
      for (let i = 0; i < bodyMatrices.length; i += 2) {
        bodyMatrices[i].decompose(tmpPos, tmpQuat, tmpScale);
        tmpPos.y += Math.max(0, Math.sin(t * 7 + crowdOffsets[i])) * 0.14;
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        bodyInst.setMatrixAt(i, tmpMat);
      }
      bodyInst.instanceMatrix.needsUpdate = true;
    });
  } else {
    spectatorGeo.dispose();
    spectatorHeadGeo.dispose();
  }

  scene.add(root);
  onProgress?.(100, 'Course ready');

  return {
    root,
    sunLight,
    spectatorAnimators,
    crowdLineDists,
    dispose: () => {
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
