import fs from 'node:fs/promises';
import path from 'node:path';

const OUT = path.resolve(process.cwd(), 'public/assets');

const DOWNLOADS = [
  // Poly Haven CC0 1K HDRIs
  {
    dest: 'hdri/alps_field_1k.hdr',
    url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/alps_field_1k.hdr',
    source: 'Poly Haven (CC0 1.0) — alps_field',
  },
  {
    dest: 'hdri/coastal_sky_1k.hdr',
    url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr',
    source: 'Poly Haven (CC0 1.0) — kloofendal_48d_partly_cloudy_puresky',
  },
  {
    dest: 'hdri/meadow_2_1k.hdr',
    url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/meadow_2_1k.hdr',
    source: 'Poly Haven (CC0 1.0) — meadow_2',
  },
  {
    dest: 'hdri/dusk_boulevard_1k.hdr',
    url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/qwantani_dusk_2_puresky_1k.hdr',
    source: 'Poly Haven (CC0 1.0) — qwantani_dusk_2_puresky',
  },

  // Poly Haven CC0 1K Seamless PBR Textures
  ...['asphalt', 'cobble', 'grass', 'cliff'].flatMap((name) => {
    const idMap = {
      asphalt: 'asphalt_02',
      cobble: 'cobblestone_pavement',
      grass: 'aerial_grass_rock',
      cliff: 'cliff_side',
    };
    const id = idMap[name];
    return [
      {
        dest: `textures/${name}_diff.jpg`,
        url: `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${id}/${id}_diff_1k.jpg`,
        source: `Poly Haven (CC0 1.0) — ${id} Diffuse`,
      },
      {
        dest: `textures/${name}_nor.jpg`,
        url: `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${id}/${id}_nor_gl_1k.jpg`,
        source: `Poly Haven (CC0 1.0) — ${id} Normal`,
      },
      {
        dest: `textures/${name}_rough.jpg`,
        url: `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${id}/${id}_rough_1k.jpg`,
        source: `Poly Haven (CC0 1.0) — ${id} Roughness`,
      },
    ];
  }),

  // Quaternius CC0 GLB Models (mirrored from trebeljahr/quaternius-showcase, verified CC0-1.0)
  ...[
    ['nature_pack', 'PineTree_1.glb'],
    ['nature_pack', 'PineTree_2.glb'],
    ['nature_pack', 'PineTree_Snow_1.glb'],
    ['nature_pack', 'CommonTree_1.glb'],
    ['nature_pack', 'CommonTree_2.glb'],
    ['nature_pack', 'BirchTree_1.glb'],
    ['nature_pack', 'BirchTree_2.glb'],
    ['nature_pack', 'Bush_1.glb'],
    ['medieval_village_pack', 'House_1.glb'],
    ['medieval_village_pack', 'House_2.glb'],
    ['medieval_village_pack', 'House_3.glb'],
    ['medieval_village_pack', 'Inn.glb'],
    ['medieval_village_pack', 'Bell_Tower.glb'],
    ['medieval_village_pack', 'Fence.glb'],
    ['buildings_pack_2', 'Building1_Large.glb'],
    ['buildings_pack_2', 'Building2_Large.glb'],
    ['buildings_pack_2', 'Building3_Big.glb'],
    ['street_pack', 'Streetlight_Single.glb'],
    ['street_pack', 'Streetlight_Double.glb'],
  ].map(([pack, file]) => ({
    dest: `models/${file}`,
    url: `https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/${pack}/${file}`,
    source: `Quaternius (CC0 1.0) — ${pack}/${file}`,
  })),
];

async function downloadFile(url, destPath) {
  const fullPath = path.join(OUT, destPath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  const res = await fetch(url, { headers: { 'User-Agent': 'PelotonCareerAssetFetcher/1.0' } });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 100) {
    throw new Error(`Suspiciously small file (${buf.length} bytes) for ${url}`);
  }
  await fs.writeFile(fullPath, buf);
  return buf.length;
}

async function fetchPolyHavenBoulder() {
  const metaRes = await fetch('https://api.polyhaven.com/files/boulder_01', {
    headers: { 'User-Agent': 'PelotonCareerAssetFetcher/1.0' },
  });
  if (!metaRes.ok) throw new Error(`Poly Haven boulder_01 API HTTP ${metaRes.status}`);
  const meta = await metaRes.json();
  const gltfInfo = meta?.gltf?.['1k']?.gltf;
  if (!gltfInfo?.url) throw new Error('Missing gltf 1k entry for boulder_01');

  const records = [];
  const mainBytes = await downloadFile(gltfInfo.url, 'models/boulder_01/boulder_01_1k.gltf');
  records.push({ dest: 'models/boulder_01/boulder_01_1k.gltf', bytes: mainBytes, source: 'Poly Haven (CC0 1.0) — boulder_01' });

  for (const [relPath, inc] of Object.entries(gltfInfo.include || {})) {
    const b = await downloadFile(inc.url, `models/boulder_01/${relPath}`);
    records.push({ dest: `models/boulder_01/${relPath}`, bytes: b, source: `Poly Haven (CC0 1.0) — boulder_01/${relPath}` });
  }
  return records;
}

async function main() {
  console.log('Fetching CC0 3D assets into', OUT);
  const credits = [];
  let totalBytes = 0;

  // Fetch in bounded parallel batches
  const concurrency = 6;
  for (let i = 0; i < DOWNLOADS.length; i += concurrency) {
    const batch = DOWNLOADS.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map(async (item) => {
        const bytes = await downloadFile(item.url, item.dest);
        console.log(`  OK  ${item.dest} (${(bytes / 1024).toFixed(1)} KB)`);
        return { dest: item.dest, bytes, source: item.source, url: item.url, license: 'CC0-1.0' };
      })
    );
    for (const r of results) {
      totalBytes += r.bytes;
      credits.push(r);
    }
  }

  const boulderRecords = await fetchPolyHavenBoulder();
  for (const r of boulderRecords) {
    console.log(`  OK  ${r.dest} (${(r.bytes / 1024).toFixed(1)} KB)`);
    totalBytes += r.bytes;
    credits.push({ ...r, license: 'CC0-1.0' });
  }

  await fs.writeFile(
    path.join(OUT, 'CREDITS.json'),
    JSON.stringify({ license: 'CC0-1.0', totalBytes, assets: credits }, null, 2)
  );
  console.log(`Done! Downloaded ${credits.length} CC0 assets totaling ${(totalBytes / 1024 / 1024).toFixed(2)} MB.`);
}

main().catch((err) => {
  console.error('Asset fetch failed:', err);
  process.exit(1);
});
