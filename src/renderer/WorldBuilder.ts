import * as THREE from 'three';
import { StageDefinition } from '../types/game';
import { CourseSpline } from '../engine/CourseSpline';
import { assetManager, LoadedModelAsset } from './AssetManager';

export interface BuiltWorld {
  root: THREE.Group;
  sunLight: THREE.DirectionalLight;
  spectatorAnimators: Array<(t: number) => void>;
  crowdLineDists: number[];
  dispose: () => void;
}

const ROAD_HALF_WIDTH = 4.6;

function createRoadLineTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 512);
  // Crisp white edge lines
  ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  ctx.fillRect(10, 0, 7, 512);
  ctx.fillRect(239, 0, 7, 512);
  // Dashed center line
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
  // Chequered accents on edges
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
  ctx.save();
  ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
  ctx.font = '900 94px "Barlow Condensed", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 128);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function hashSeed(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Instantiates a list of world transforms from a loaded CC0 GLB/GLTF template using InstancedMesh.
 */
function scatterInstancedAsset(
  asset: LoadedModelAsset | undefined,
  transforms: THREE.Matrix4[],
  parent: THREE.Group,
  castShadow = true,
  tintPalette?: string[]
) {
  if (!asset || transforms.length === 0) return;

  const baseShift = new THREE.Matrix4().makeTranslation(0, asset.baseOffsetY, 0);
  const combined = new THREE.Matrix4();
  const color = new THREE.Color();

  for (const part of asset.parts) {
    const inst = new THREE.InstancedMesh(part.geometry, part.material, transforms.length);
    inst.castShadow = castShadow;
    inst.receiveShadow = true;

    for (let i = 0; i < transforms.length; i++) {
      combined.copy(transforms[i]).multiply(baseShift).multiply(part.localMatrix);
      inst.setMatrixAt(i, combined);
      if (tintPalette && tintPalette.length > 0) {
        color.set(tintPalette[i % tintPalette.length]);
        inst.setColorAt(i, color);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    parent.add(inst);
  }
}

function createArchGantry(
  label: string,
  sublabel: string,
  bgColor: string,
  fgColor: string,
  pos: THREE.Vector3,
  headingRad: number,
  isFinish = false
): THREE.Group {
  const g = new THREE.Group();
  g.position.copy(pos);
  g.rotation.y = headingRad;

  const span = ROAD_HALF_WIDTH * 2 + 1.2;
  const height = isFinish ? 6.2 : 5.4;

  const pillarMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.4,
    metalness: 0.7,
  });
  const pillarGeo = new THREE.BoxGeometry(0.45, height, 0.45);
  const leftP = new THREE.Mesh(pillarGeo, pillarMat);
  leftP.position.set(-span / 2, height / 2, 0);
  leftP.castShadow = true;
  const rightP = new THREE.Mesh(pillarGeo, pillarMat);
  rightP.position.set(span / 2, height / 2, 0);
  rightP.castShadow = true;
  g.add(leftP, rightP);

  const bannerTex = createBannerTexture(label, sublabel, bgColor, fgColor);
  const bannerMat = new THREE.MeshStandardMaterial({
    map: bannerTex,
    roughness: 0.55,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(span + 0.5, 1.35, 0.55), bannerMat);
  banner.position.set(0, height - 0.55, 0);
  banner.castShadow = true;
  g.add(banner);

  // Paint line across road
  const stripMat = new THREE.MeshBasicMaterial({
    color: isFinish ? '#f8fafc' : fgColor,
    transparent: true,
    opacity: 0.85,
  });
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 2, isFinish ? 0.9 : 0.45), stripMat);
  strip.rotation.x = -Math.PI / 2;
  strip.position.y = 0.04;
  g.add(strip);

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

  onProgress?.(10, 'Loading HDRI sky & atmosphere...');
  const hdri = await assetManager.loadHdri(renderer, stage.hdri);
  scene.environment = hdri.envMap;
  scene.background = hdri.rawBg;
  scene.backgroundBlurriness = stage.biome === 'alpine' ? 0.01 : 0.02;

  // Atmospheric distance fog tuned per biome
  const fogConfig = {
    coastal: { color: '#cfe4f7', density: 0.00055 },
    hills: { color: '#cbe0cb', density: 0.00072 },
    boulevard: { color: '#f0cbb0', density: 0.00075 },
    alpine: { color: '#d7e6f5', density: 0.00048 },
  }[stage.biome];
  scene.fog = new THREE.FogExp2(fogConfig.color, fogConfig.density);

  // Crisp hemisphere fill + dynamic player-tracking sun directional light
  const hemi = new THREE.HemisphereLight(
    stage.biome === 'boulevard' ? '#fed7aa' : '#e0f2fe',
    stage.biome === 'alpine' ? '#475569' : '#365314',
    stage.biome === 'boulevard' ? 0.72 : 0.65
  );
  root.add(hemi);

  const sunLight = new THREE.DirectionalLight(
    stage.biome === 'boulevard' ? '#ffedd5' : '#fffbeb',
    stage.biome === 'boulevard' ? 2.1 : 2.5
  );
  sunLight.position.set(120, 180, 90);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 380;
  sunLight.shadow.camera.left = -70;
  sunLight.shadow.camera.right = 70;
  sunLight.shadow.camera.top = 70;
  sunLight.shadow.camera.bottom = -70;
  sunLight.shadow.bias = -0.0006;
  root.add(sunLight);
  root.add(sunLight.target);

  onProgress?.(28, 'Loading PBR asphalt, cobbles & terrain textures...');
  const [asphaltTex, cobbleTex, grassTex, cliffTex] = await Promise.all([
    assetManager.loadPbrSet('asphalt', 1, 1, maxAniso),
    assetManager.loadPbrSet('cobble', 1, 1, maxAniso),
    assetManager.loadPbrSet('grass', 1, 1, maxAniso),
    assetManager.loadPbrSet('cliff', 1, 1, maxAniso),
  ]);

  // --- 1. CONTINUOUS ROAD RIBBON + TERRAIN MESH ---
  const segLenM = Math.max(10, spline.totalLengthM / 460);
  const segs = Math.min(620, Math.max(220, Math.floor(spline.totalLengthM / segLenM)));

  const roadPositions: number[] = [];
  const roadNormals: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  const lineUvs: number[] = [];
  const cobblePositions: number[] = [];
  const cobbleNormals: number[] = [];
  const cobbleUvs: number[] = [];
  const cobbleIndices: number[] = [];

  // Terrain cross-section offsets from road centerline (meters)
  const crossOffsets = [-165, -75, -28, -9, -ROAD_HALF_WIDTH - 0.15, ROAD_HALF_WIDTH + 0.15, 9, 28, 75, 165];
  const terrainCols = crossOffsets.length;
  const terrainPos: number[] = [];
  const terrainUvs: number[] = [];
  const terrainColors: number[] = [];
  const terrainIdx: number[] = [];

  const cGrass = new THREE.Color(stage.biome === 'boulevard' ? '#587846' : stage.biome === 'coastal' ? '#7a9555' : '#4a7038');
  const cRock = new THREE.Color('#6b7280');
  const cSnow = new THREE.Color('#eef2ff');
  const cSand = new THREE.Color('#d6c699');
  const cTmp = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const d = (i / segs) * spline.totalLengthM;
    const s = spline.sampleAtDistance(d);
    const vUv = d / 10;

    // Road left/right vertices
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

    // Separate overlay ribbon for cobbled sectors (slightly elevated to avoid z-fighting)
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

    // Terrain vertices sculpting
    for (let c = 0; c < terrainCols; c++) {
      const lat = crossOffsets[c];
      const absLat = Math.abs(lat);
      const tp = s.position.clone().addScaledVector(s.right, lat);

      let elevDelta = -0.14;
      const n1 = Math.sin(d * 0.0085 + lat * 0.025) * 0.5 + 0.5;
      const n2 = Math.cos(d * 0.021 - lat * 0.04);

      if (absLat > 6) {
        if (stage.biome === 'alpine') {
          // Dramatic valley drop on one side & soaring Alpine cliff rising on the other!
          if (lat < 0) {
            elevDelta = absLat * 0.42 + n1 * absLat * 0.22 + (absLat > 70 ? 22 : 0);
          } else {
            elevDelta = -Math.min(34, absLat * 0.26) + (absLat > 80 ? n1 * 48 : n2 * 4);
          }
        } else if (stage.biome === 'coastal') {
          if (lat > 20) {
            // North Sea shore dropping smoothly to water
            elevDelta = -Math.min(s.position.y + 3, (lat - 12) * 0.22);
          } else {
            elevDelta = (absLat - 6) * 0.08 + n1 * 6.5;
          }
        } else if (stage.biome === 'hills') {
          elevDelta = (absLat - 6) * 0.17 + n1 * 18 + n2 * 4;
        } else {
          // Boulevard gentle parklands
          elevDelta = (absLat - 6) * 0.03 + n1 * 4;
        }
      }

      tp.y += elevDelta;
      terrainPos.push(tp.x, tp.y, tp.z);
      terrainUvs.push((lat + 165) / 28, d / 28);

      // Biome vertex coloring blending grass, coastal sand, rock & alpine snow
      cTmp.copy(cGrass);
      if (stage.biome === 'coastal' && lat > 12) {
        cTmp.lerp(cSand, Math.min(1, (lat - 12) / 30));
      } else if (stage.biome === 'alpine') {
        const altNorm = (tp.y - 720 * spline.scaleFactor) / Math.max(1, 1180 * spline.scaleFactor);
        if (altNorm > 0.42 || absLat > 40) {
          cTmp.lerp(cRock, Math.min(1, Math.max(0, (absLat - 22) / 60)));
        }
        if (altNorm > 0.72 || tp.y > 1680 * spline.scaleFactor) {
          cTmp.lerp(cSnow, Math.min(1, Math.max(0, (altNorm - 0.65) * 3.0)));
        }
      } else {
        cTmp.offsetHSL(0, (n2 * 0.03), (n1 - 0.5) * 0.08);
      }
      terrainColors.push(cTmp.r, cTmp.g, cTmp.b);
    }

    if (i < segs) {
      for (let c = 0; c < terrainCols - 1; c++) {
        // Leave road gap transparent since road ribbon sits directly inside [-ROAD_HALF_WIDTH, +ROAD_HALF_WIDTH]
        if (crossOffsets[c] < 0 && crossOffsets[c + 1] > 0) continue;
        const a = i * terrainCols + c;
        const b = a + 1;
        const d0 = a + terrainCols;
        const d1 = d0 + 1;
        terrainIdx.push(a, b, d0, b, d1, d0);
      }
    }
  }

  // Build Road Mesh
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNormals, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);

  const roadMat = new THREE.MeshStandardMaterial({
    color: '#9ca3af',
    map: asphaltTex.map,
    normalMap: asphaltTex.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: asphaltTex.roughnessMap,
    roughness: 0.88,
    metalness: 0.04,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  root.add(roadMesh);

  // Crisp lane markings ribbon
  const lineGeo = roadGeo.clone();
  lineGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lineUvs, 2));
  const lineMat = new THREE.MeshBasicMaterial({
    map: createRoadLineTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const lineMesh = new THREE.Mesh(lineGeo, lineMat);
  lineMesh.position.y = 0.02;
  root.add(lineMesh);

  // Cobblestone overlay mesh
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
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: cobbleTex.roughnessMap,
      roughness: 0.92,
      metalness: 0.02,
    });
    const cobMesh = new THREE.Mesh(cobGeo, cobMat);
    cobMesh.receiveShadow = true;
    root.add(cobMesh);
  }

  // Terrain Mesh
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
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: useCliff ? cliffTex.roughnessMap : grassTex.roughnessMap,
    roughness: 0.94,
    metalness: 0.02,
  });
  const terrMesh = new THREE.Mesh(terrGeo, terrMat);
  terrMesh.receiveShadow = true;
  root.add(terrMesh);

  // Coastal North Sea sparkling water plane
  if (stage.biome === 'coastal') {
    const seaGeo = new THREE.PlaneGeometry(spline.totalLengthM * 2.5, spline.totalLengthM * 2.5);
    const seaMat = new THREE.MeshStandardMaterial({
      color: '#0e7490',
      roughness: 0.16,
      metalness: 0.35,
      envMapIntensity: 1.4,
    });
    const sea = new THREE.Mesh(seaGeo, seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, -1.8, -spline.totalLengthM * 0.45);
    root.add(sea);
  }

  // Distant mountain silhouette ring for Alpine depth
  if (stage.biome === 'alpine') {
    const peakMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.88,
      metalness: 0.05,
    });
    const mid = spline.sampleAtDistance(spline.totalLengthM * 0.55).position;
    for (let k = 0; k < 22; k++) {
      const ang = (k / 22) * Math.PI * 2;
      const rad = 1100 + hashSeed(k * 9) * 1400;
      const h = 420 + hashSeed(k * 3.7) * 580;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(280 + hashSeed(k * 5) * 240, h, 7), peakMat);
      cone.position.set(mid.x + Math.cos(ang) * rad, mid.y - 120 + h * 0.35, mid.z + Math.sin(ang) * rad);
      cone.rotation.y = ang;
      root.add(cone);
    }
  }

  // --- 2. LOAD & SCATTER VERIFIED CC0 GLB/GLTF MODELS ---
  onProgress?.(55, 'Loading CC0 3D trees, villages, buildings & boulders...');
  const modelSpecs = [
    { key: 'pine1', url: 'assets/models/PineTree_1.glb' },
    { key: 'pine2', url: 'assets/models/PineTree_2.glb' },
    { key: 'pineSnow', url: 'assets/models/PineTree_Snow_1.glb' },
    { key: 'oak1', url: 'assets/models/CommonTree_1.glb' },
    { key: 'oak2', url: 'assets/models/CommonTree_2.glb' },
    { key: 'birch1', url: 'assets/models/BirchTree_1.glb' },
    { key: 'bush', url: 'assets/models/Bush_1.glb' },
    { key: 'house1', url: 'assets/models/House_1.glb' },
    { key: 'house2', url: 'assets/models/House_2.glb' },
    { key: 'house3', url: 'assets/models/House_3.glb' },
    { key: 'inn', url: 'assets/models/Inn.glb' },
    { key: 'bell', url: 'assets/models/Bell_Tower.glb' },
    { key: 'bldg1', url: 'assets/models/Building1_Large.glb' },
    { key: 'bldg2', url: 'assets/models/Building2_Large.glb' },
    { key: 'bldg3', url: 'assets/models/Building3_Big.glb' },
    { key: 'lamp1', url: 'assets/models/Streetlight_Single.glb' },
    { key: 'fence', url: 'assets/models/Fence.glb' },
    { key: 'boulder', url: 'assets/models/boulder_01/boulder_01_1k.gltf' },
  ];

  // Pick only relevant models per biome to keep startup super snappy
  const neededKeys = new Set<string>(['bush', 'lamp1', 'fence']);
  if (stage.biome === 'alpine') {
    ['pine1', 'pine2', 'pineSnow', 'house1', 'house2', 'inn', 'boulder'].forEach((k) => neededKeys.add(k));
  } else if (stage.biome === 'boulevard') {
    ['oak1', 'oak2', 'birch1', 'bldg1', 'bldg2', 'bldg3', 'house3'].forEach((k) => neededKeys.add(k));
  } else if (stage.biome === 'hills') {
    ['oak1', 'oak2', 'pine1', 'birch1', 'house1', 'house2', 'inn', 'bell'].forEach((k) => neededKeys.add(k));
  } else {
    ['pine1', 'birch1', 'house1', 'house3', 'boulder'].forEach((k) => neededKeys.add(k));
  }

  const assets = await assetManager.preloadBiomeModels(
    modelSpecs.filter((m) => neededKeys.has(m.key)),
    (loaded, total, label) => {
      onProgress?.(55 + Math.round((loaded / total) * 35), `Streaming ${label}...`);
    }
  );

  // Collect instance transforms along the spline
  const buckets: Record<string, THREE.Matrix4[]> = {};
  const addInstance = (key: string, x: number, y: number, z: number, yaw: number, scale: number) => {
    if (!buckets[key]) buckets[key] = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(scale, scale, scale));
    buckets[key].push(m);
  };

  const propStepM = Math.max(18, spline.totalLengthM / 180);
  let seedIdx = 1;
  for (let d = 15; d < spline.totalLengthM - 15; d += propStepM) {
    const s = spline.sampleAtDistance(d);
    const prog = d / spline.totalLengthM;
    const isFinishZone = prog > 0.88;
    const isBoulevardCity = stage.biome === 'boulevard' && prog > 0.72;

    for (const side of [-1, 1]) {
      seedIdx++;
      const r1 = hashSeed(seedIdx);
      const r2 = hashSeed(seedIdx + 100);
      const r3 = hashSeed(seedIdx + 200);

      // Streetlights in boulevard or finish straight
      if (isBoulevardCity || isFinishZone) {
        const lampPos = s.position.clone().addScaledVector(s.right, side * (ROAD_HALF_WIDTH + 1.35));
        addInstance('lamp1', lampPos.x, lampPos.y, lampPos.z, s.headingRad + (side > 0 ? Math.PI : 0), 1.3);
      }

      // Buildings / Houses / Chalets
      if (isBoulevardCity) {
        const bp = s.position.clone().addScaledVector(s.right, side * (16 + r1 * 4));
        const bKey = r2 < 0.34 ? 'bldg1' : r2 < 0.67 ? 'bldg2' : 'bldg3';
        addInstance(bKey, bp.x, bp.y + 0.1, bp.z, s.headingRad + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 1.9 + r3 * 0.6);
        continue;
      }

      if ((stage.biome === 'hills' || stage.biome === 'alpine' || stage.biome === 'coastal') && r1 > 0.78) {
        const hp = s.position.clone().addScaledVector(s.right, side * (14 + r2 * 12));
        const hKey = stage.biome === 'hills' && r3 > 0.88 ? 'bell' : r3 > 0.6 ? 'inn' : r2 > 0.5 ? 'house1' : 'house2';
        if (assets.has(hKey)) {
          addInstance(hKey, hp.x, hp.y + (side < 0 && stage.biome === 'alpine' ? 3.5 : 0.0), hp.z, s.headingRad + r3 * 0.5, 1.35 + r2 * 0.35);
        }
      }

      // Boulders on Alpine climbs & Coastal dunes
      if ((stage.biome === 'alpine' || stage.biome === 'coastal') && r2 > 0.72) {
        const lat = side * (9 + r3 * 16);
        const bp = s.position.clone().addScaledVector(s.right, lat);
        const yAdj = stage.biome === 'alpine' ? (lat < 0 ? 1.8 : -2.2) : 0.1;
        addInstance('boulder', bp.x, bp.y + yAdj, bp.z, r1 * Math.PI * 2, 1.2 + r3 * 2.2);
      }

      // Trees & bushes (dense lush roadside corridors)
      if (!(stage.biome === 'coastal' && side > 0)) {
        const treeCount = stage.biome === 'coastal' ? 1 : 3;
        for (let k = 0; k < treeCount; k++) {
          const lat = side * (9.5 + k * 9 + hashSeed(seedIdx * 13 + k) * 14);
          const tp = s.position.clone().addScaledVector(s.right, lat);
          let elevOff = -0.35;
          if (stage.biome === 'alpine') {
            elevOff = lat < 0 ? Math.abs(lat) * 0.34 - 0.8 : -Math.min(26, lat * 0.28) - 1.0;
          } else if (stage.biome === 'hills') {
            elevOff = Math.abs(lat) * 0.12 - 0.4;
          }
          const tRand = hashSeed(seedIdx * 31 + k);
          let tKey = 'oak1';
          if (stage.biome === 'alpine') {
            tKey = prog > 0.78 ? 'pineSnow' : tRand > 0.5 ? 'pine1' : 'pine2';
          } else if (stage.biome === 'hills') {
            tKey = tRand > 0.65 ? 'pine1' : tRand > 0.35 ? 'oak1' : 'birch1';
          } else if (stage.biome === 'boulevard') {
            tKey = tRand > 0.5 ? 'oak1' : 'oak2';
          } else {
            tKey = tRand > 0.5 ? 'pine1' : 'birch1';
          }
          addInstance(tKey, tp.x, tp.y + elevOff, tp.z, tRand * Math.PI * 2, 1.45 + hashSeed(seedIdx + k * 7) * 1.15);
        }
      }

      // Shrubs right near road verge
      if (r3 > 0.38) {
        const sp = s.position.clone().addScaledVector(s.right, side * (ROAD_HALF_WIDTH + 2.2 + r1 * 2.5));
        addInstance('bush', sp.x, sp.y - 0.05, sp.z, r2 * Math.PI * 2, 1.2 + r3 * 0.8);
      }
    }
  }

  const makeFallbackTree = (isPine: boolean): LoadedModelAsset => {
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 2.2, 6);
    trunkGeo.translate(0, 0.9, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.92 });
    if (isPine) {
      const c1 = new THREE.ConeGeometry(1.75, 2.6, 8);
      c1.translate(0, 2.4, 0);
      const c2 = new THREE.ConeGeometry(1.35, 2.4, 8);
      c2.translate(0, 3.8, 0);
      const c3 = new THREE.ConeGeometry(0.9, 2.0, 8);
      c3.translate(0, 5.1, 0);
      const m1 = new THREE.MeshStandardMaterial({ color: '#1b4332', roughness: 0.88 });
      const m2 = new THREE.MeshStandardMaterial({ color: '#24523d', roughness: 0.86 });
      const m3 = new THREE.MeshStandardMaterial({ color: '#2d6a4f', roughness: 0.84 });
      return {
        key: 'fb-pine',
        baseOffsetY: 0,
        size: new THREE.Vector3(3.5, 6.2, 3.5),
        parts: [
          { geometry: trunkGeo, material: trunkMat, localMatrix: new THREE.Matrix4() },
          { geometry: c1, material: m1, localMatrix: new THREE.Matrix4() },
          { geometry: c2, material: m2, localMatrix: new THREE.Matrix4() },
          { geometry: c3, material: m3, localMatrix: new THREE.Matrix4() },
        ],
      };
    }
    const crownGeo = new THREE.DodecahedronGeometry(1.9, 1);
    crownGeo.translate(0, 3.6, 0);
    const crownMat = new THREE.MeshStandardMaterial({ color: '#3d6e35', roughness: 0.85 });
    return {
      key: 'fb-oak',
      baseOffsetY: 0,
      size: new THREE.Vector3(3.5, 5.5, 3.5),
      parts: [
        { geometry: trunkGeo, material: trunkMat, localMatrix: new THREE.Matrix4() },
        { geometry: crownGeo, material: crownMat, localMatrix: new THREE.Matrix4() },
      ],
    };
  };

  const fallbackPine = makeFallbackTree(true);
  const fallbackOak = makeFallbackTree(false);

  for (const [k, list] of Object.entries(buckets)) {
    const loaded = assets.get(k);
    if (loaded) {
      scatterInstancedAsset(loaded, list, root, k !== 'bush');
    } else if (k.startsWith('pine')) {
      scatterInstancedAsset(fallbackPine, list, root, true);
    } else if (k.startsWith('oak') || k.startsWith('birch')) {
      scatterInstancedAsset(fallbackOak, list, root, true);
    }
  }

  // --- 3. ARCHES, CHALK DECALS, BARRIERS & SPECTATORS ---
  const startSample = spline.sampleAtDistance(4);
  root.add(
    createArchGantry(
      stage.name,
      stage.format === 'tt' ? 'INDIVIDUAL TIME TRIAL' : `STAGE START · ${stage.region}`,
      '#0f172a',
      '#facc15',
      startSample.position,
      startSample.headingRad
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
    root.add(createArchGantry(line.label, sub, bg, '#f8fafc', ls.position, ls.headingRad));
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
      true
    )
  );

  // Alpine chalk decals painted right on the tarmac!
  if (stage.biome === 'alpine') {
    const chalkTexts = [
      'ALLEZ!',
      'TURN 12',
      'TURN 10',
      'TURN 8',
      'DUTCH CORNER',
      'TURN 6',
      'TURN 4',
      'ALLEZ VINGEGAARD',
      'ALLEZ POGAČAR',
      'TURN 2',
      "ALPE D'HUEZ",
    ];
    for (let k = 0; k < chalkTexts.length; k++) {
      const d = spline.totalLengthM * (0.24 + (k / chalkTexts.length) * 0.68);
      const cs = spline.sampleAtDistance(d);
      const decalMat = new THREE.MeshBasicMaterial({
        map: createRoadChalkTexture(chalkTexts[k]),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.8), decalMat);
      decal.rotation.x = -Math.PI / 2;
      decal.rotation.z = -cs.headingRad;
      decal.position.copy(cs.position).add(new THREE.Vector3(0, 0.04, 0));
      root.add(decal);
    }
  }

  // Cheering roadside spectators & safety barriers near final 1.2 km and KOM/Sprint zones
  const spectatorGeo = new THREE.CapsuleGeometry(0.18, 0.92, 4, 8);
  const spectatorHeadGeo = new THREE.SphereGeometry(0.16, 7, 7);
  const crowdColors = ['#facc15', '#ef4444', '#3b82f6', '#10b981', '#f97316', '#f8fafc', '#ec4899'];
  const bodyMatrices: THREE.Matrix4[] = [];
  const headMatrices: THREE.Matrix4[] = [];
  const crowdOffsets: number[] = [];

  for (let d = Math.max(0, spline.totalLengthM - 850); d < spline.totalLengthM; d += 7) {
    const cs = spline.sampleAtDistance(d);
    for (const side of [-1, 1]) {
      const bp = cs.position.clone().addScaledVector(cs.right, side * (ROAD_HALF_WIDTH + 0.95));
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, cs.headingRad, 0));
      m.compose(new THREE.Vector3(bp.x, bp.y + 0.68, bp.z), q, new THREE.Vector3(1, 1, 1));
      bodyMatrices.push(m);
      const mh = new THREE.Matrix4();
      mh.compose(new THREE.Vector3(bp.x, bp.y + 1.38, bp.z), q, new THREE.Vector3(1, 1, 1));
      headMatrices.push(mh);
      crowdOffsets.push(hashSeed(d + side) * Math.PI * 2);
    }
  }

  // Add barriers along final 280m
  const barrierMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.4, metalness: 0.5 });
  const barrierGeo = new THREE.BoxGeometry(0.12, 1.05, 5.5);
  for (let d = Math.max(0, spline.totalLengthM - 280); d < spline.totalLengthM; d += 5.8) {
    const cs = spline.sampleAtDistance(d);
    for (const side of [-1, 1]) {
      const bp = cs.position.clone().addScaledVector(cs.right, side * (ROAD_HALF_WIDTH + 0.28));
      const bar = new THREE.Mesh(barrierGeo, barrierMat);
      bar.position.set(bp.x, bp.y + 0.52, bp.z);
      bar.rotation.y = cs.headingRad;
      bar.castShadow = true;
      root.add(bar);
    }
  }

  const spectatorAnimators: Array<(t: number) => void> = [];
  if (bodyMatrices.length > 0) {
    const bodyInst = new THREE.InstancedMesh(
      spectatorGeo,
      new THREE.MeshStandardMaterial({ roughness: 0.8 }),
      bodyMatrices.length
    );
    const headInst = new THREE.InstancedMesh(
      spectatorHeadGeo,
      new THREE.MeshStandardMaterial({ color: '#e6b89c', roughness: 0.7 }),
      headMatrices.length
    );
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
    root.add(bodyInst, headInst);

    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const tmpMat = new THREE.Matrix4();
    spectatorAnimators.push((t: number) => {
      for (let i = 0; i < bodyMatrices.length; i += 2) {
        bodyMatrices[i].decompose(tmpPos, tmpQuat, tmpScale);
        tmpPos.y += Math.max(0, Math.sin(t * 7 + crowdOffsets[i])) * 0.14;
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        bodyInst.setMatrixAt(i, tmpMat);
      }
      bodyInst.instanceMatrix.needsUpdate = true;
    });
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
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          // Dispose geometries/materials created locally (skip shared cache ones)
          if (m.geometry && !(m as THREE.InstancedMesh).isInstancedMesh) {
            m.geometry.dispose();
          }
        }
      });
    },
  };
}
