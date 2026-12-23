import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { assetUrl } from '../utils/assetUrl';

export interface PbrTextureSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

export interface InstancedMeshTemplate {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  localMatrix: THREE.Matrix4;
}

export interface LoadedModelAsset {
  key: string;
  parts: InstancedMeshTemplate[];
  size: THREE.Vector3;
  baseOffsetY: number;
}

class AssetManagerImpl {
  private rgbeLoader = new RGBELoader();
  private texLoader = new THREE.TextureLoader();
  private gltfLoader = new GLTFLoader();

  private hdriCache = new Map<string, { envMap: THREE.Texture; rawBg: THREE.Texture }>();
  private pbrCache = new Map<string, PbrTextureSet>();
  private modelCache = new Map<string, LoadedModelAsset>();
  private pmrem?: THREE.PMREMGenerator;

  private ensurePmrem(renderer: THREE.WebGLRenderer) {
    if (!this.pmrem) {
      this.pmrem = new THREE.PMREMGenerator(renderer);
      this.pmrem.compileEquirectangularShader();
    }
    return this.pmrem;
  }

  async loadHdri(renderer: THREE.WebGLRenderer, url: string): Promise<{ envMap: THREE.Texture; rawBg: THREE.Texture }> {
    const resolvedUrl = assetUrl(url);
    const cached = this.hdriCache.get(resolvedUrl);
    if (cached) return cached;

    try {
      const tex = await this.rgbeLoader.loadAsync(resolvedUrl);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = this.ensurePmrem(renderer);
      const envRT = pmrem.fromEquirectangular(tex);
      const entry = { envMap: envRT.texture, rawBg: tex };
      this.hdriCache.set(resolvedUrl, entry);
      return entry;
    } catch (err) {
      console.warn('HDRI load fallback for', url, err);
      // Graceful procedural sky gradient texture fallback
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 128;
      const ctx = canvas.getContext('2d')!;
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, '#1d4ed8');
      g.addColorStop(0.55, '#93c5fd');
      g.addColorStop(1, '#dbeafe');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 128);
      const fallback = new THREE.CanvasTexture(canvas);
      fallback.mapping = THREE.EquirectangularReflectionMapping;
      fallback.colorSpace = THREE.SRGBColorSpace;
      const entry = { envMap: fallback, rawBg: fallback };
      this.hdriCache.set(resolvedUrl, entry);
      return entry;
    }
  }

  private createProceduralPbrFallback(name: 'asphalt' | 'cobble' | 'grass' | 'cliff'): PbrTextureSet {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    if (name === 'asphalt') {
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 6500; i++) {
        const v = 38 + Math.floor(Math.random() * 44);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
        ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
      }
    } else if (name === 'cobble') {
      ctx.fillStyle = '#475569';
      ctx.fillRect(0, 0, 512, 512);
      for (let y = 0; y < 512; y += 32) {
        const off = ((y / 32) % 2) * 24;
        for (let x = -24; x < 540; x += 48) {
          const v = 105 + Math.floor(Math.random() * 40);
          ctx.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
          ctx.fillRect(x + off + 2, y + 2, 44, 28);
        }
      }
    } else if (name === 'grass') {
      ctx.fillStyle = '#4a6b36';
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 5000; i++) {
        const g = 88 + Math.floor(Math.random() * 50);
        ctx.fillStyle = `rgb(${Math.floor(g * 0.65)},${g},${Math.floor(g * 0.42)})`;
        ctx.fillRect(Math.random() * 512, Math.random() * 512, 4, 4);
      }
    } else {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 5000; i++) {
        const v = 80 + Math.floor(Math.random() * 68);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
        ctx.fillRect(Math.random() * 512, Math.random() * 512, 5, 3);
      }
    }
    const diff = new THREE.CanvasTexture(c);
    diff.wrapS = diff.wrapT = THREE.RepeatWrapping;
    diff.colorSpace = THREE.SRGBColorSpace;

    const flatNorm = document.createElement('canvas');
    flatNorm.width = 4;
    flatNorm.height = 4;
    const nctx = flatNorm.getContext('2d')!;
    nctx.fillStyle = 'rgb(128,128,255)';
    nctx.fillRect(0, 0, 4, 4);
    const nor = new THREE.CanvasTexture(flatNorm);
    nor.wrapS = nor.wrapT = THREE.RepeatWrapping;

    const roughC = document.createElement('canvas');
    roughC.width = 4;
    roughC.height = 4;
    const rctx = roughC.getContext('2d')!;
    rctx.fillStyle = 'rgb(220,220,220)';
    rctx.fillRect(0, 0, 4, 4);
    const rough = new THREE.CanvasTexture(roughC);
    rough.wrapS = rough.wrapT = THREE.RepeatWrapping;

    return { map: diff, normalMap: nor, roughnessMap: rough };
  }

  async loadPbrSet(
    name: 'asphalt' | 'cobble' | 'grass' | 'cliff',
    repeatX = 1,
    repeatY = 1,
    maxAniso = 8
  ): Promise<PbrTextureSet> {
    const key = `${name}:${repeatX}:${repeatY}`;
    const cached = this.pbrCache.get(key);
    if (cached) return cached;

    const base = assetUrl(`assets/textures/${name}`);
    const configure = (tex: THREE.Texture, isColor: boolean) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.anisotropy = Math.min(8, maxAniso);
      tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.needsUpdate = true;
      return tex;
    };

    try {
      const [map, normalMap, roughnessMap] = await Promise.all([
        this.texLoader.loadAsync(`${base}_diff.jpg`),
        this.texLoader.loadAsync(`${base}_nor.jpg`),
        this.texLoader.loadAsync(`${base}_rough.jpg`),
      ]);
      const set: PbrTextureSet = {
        map: configure(map, true),
        normalMap: configure(normalMap, false),
        roughnessMap: configure(roughnessMap, false),
      };
      this.pbrCache.set(key, set);
      return set;
    } catch (err) {
      console.warn('PBR texture fallback for', name, err);
      const fallback = this.createProceduralPbrFallback(name);
      this.pbrCache.set(key, fallback);
      return fallback;
    }
  }

  async loadModelTemplate(key: string, url: string): Promise<LoadedModelAsset | null> {
    const cached = this.modelCache.get(key);
    if (cached) return cached;

    try {
      const resolvedUrl = assetUrl(url);
      const gltf = await Promise.race([
        this.gltfLoader.loadAsync(resolvedUrl),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 6000)),
      ]);
      const root = gltf.scene;
      root.updateMatrixWorld(true);

      const bbox = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      bbox.getSize(size);
      const baseOffsetY = -bbox.min.y;

      const parts: InstancedMeshTemplate[] = [];
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (!mesh.geometry) return;
          const geom = mesh.geometry.clone();
          const mat = Array.isArray(mesh.material)
            ? (mesh.material[0] as THREE.Material).clone()
            : (mesh.material as THREE.Material).clone();
          // Ensure clean lighting & shadows on Quaternius / Poly Haven materials
          if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const sm = mat as THREE.MeshStandardMaterial;
            sm.envMapIntensity = 0.75;
            if (sm.name?.toLowerCase().includes('leaf') || sm.name?.toLowerCase().includes('foliage')) {
              sm.roughness = 0.82;
            }
          }
          parts.push({
            geometry: geom,
            material: mat,
            localMatrix: mesh.matrixWorld.clone(),
          });
        }
      });

      if (parts.length === 0) return null;
      const asset: LoadedModelAsset = { key, parts, size, baseOffsetY };
      this.modelCache.set(key, asset);
      return asset;
    } catch (err) {
      console.warn('Model load failed:', key, url, err);
      return null;
    }
  }

  async preloadBiomeModels(
    models: Array<{ key: string; url: string }>,
    onProgress?: (loaded: number, total: number, label: string) => void
  ): Promise<Map<string, LoadedModelAsset>> {
    const out = new Map<string, LoadedModelAsset>();
    let done = 0;
    const total = models.length;
    await Promise.all(
      models.map(async (m) => {
        const res = await this.loadModelTemplate(m.key, m.url);
        if (res) out.set(m.key, res);
        done++;
        onProgress?.(done, total, m.key);
      })
    );
    return out;
  }
}

export const assetManager = new AssetManagerImpl();
