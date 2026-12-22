#!/usr/bin/env node
/**
 * Lumina: Meadow's Edge — Map Asset glTF Optimization & Validation Pipeline
 * Runs @gltf-transform/cli (dedup, weld, prune, quantize) + server glbInspector validation
 * on all 32 upgraded map assets in public/models/.
 * Uses KHR_mesh_quantization (natively decoded by Three.js GLTFLoader with zero extra WASM decoder).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { inspectGlbBuffer } from '../server/glbInspector.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODELS_DIR = path.join(ROOT, 'public', 'models');

const MAP_ASSET_FILES = [
  'prop_camp_tent.glb',
  'prop_wooden_signpost.glb',
  'prop_snow_pine.glb',
  'prop_ice_crystal.glb',
  'prop_sakura_tree.glb',
  'prop_stone_lantern.glb',
  'prop_giant_glowshroom.glb',
  'prop_spore_pod.glb',
  'prop_maple_tree.glb',
  'prop_fallen_log.glb',
  'prop_bamboo_cluster.glb',
  'prop_bamboo_shrine.glb',
  'prop_cypress_tree.glb',
  'prop_swamp_reed.glb',
  'prop_desert_cactus.glb',
  'prop_sandstone_arch.glb',
  'prop_sunflower_patch.glb',
  'prop_meadow_windmill.glb',
  'prop_palm_tree.glb',
  'prop_driftwood_boat.glb',
  'prop_pine_tree.glb',
  'prop_oak_tree.glb',
  'prop_rock.glb',
  'prop_mushroom_cluster.glb',
  'prop_flower_bush.glb',
  'prop_ruin_arch.glb',
  'stealth_bush.glb',
  'mud_puddle.glb',
  'prop_shrine.glb',
  'wind_shrine.glb',
  'forge_altar.glb',
  'torch.glb',
];

function hasGltfTransform() {
  const localBin = path.join(ROOT, 'node_modules', '.bin', 'gltf-transform');
  return fs.existsSync(localBin);
}

const useCli = hasGltfTransform();
console.log(`=== Map Asset Pipeline (${useCli ? '@gltf-transform/cli + glbInspector' : 'glbInspector validation'}) ===`);

let totalBefore = 0;
let totalAfter = 0;
let failures = 0;

for (const file of MAP_ASSET_FILES) {
  const fullPath = path.join(MODELS_DIR, file);
  if (!fs.existsSync(fullPath)) {
    console.error(`  [MISS] ${file}`);
    failures++;
    continue;
  }
  const beforeSize = fs.statSync(fullPath).size;
  totalBefore += beforeSize;

  if (useCli) {
    const tmpOut = `${fullPath}.opt.glb`;
    try {
      execFileSync(
        'npx',
        [
          '--no-install',
          '@gltf-transform/cli',
          'optimize',
          fullPath,
          tmpOut,
          '--compress',
          'quantize',
          '--simplify',
          'false',
          '--join',
          'false',
        ],
        { stdio: 'ignore' }
      );
      fs.renameSync(tmpOut, fullPath);
    } catch (err) {
      if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
      console.warn(`  [WARN] gltf-transform skipped ${file}: ${err.message}`);
    }
  }

  const buf = fs.readFileSync(fullPath);
  totalAfter += buf.length;
  const meta = inspectGlbBuffer(buf);
  if (!meta.ok || meta.meshCount < 1 || meta.triangleCount < 12) {
    console.error(`  [FAIL] ${file}: invalid GLB metadata`, meta);
    failures++;
    continue;
  }
  const savedPct = beforeSize > 0 ? Math.round(((beforeSize - buf.length) / beforeSize) * 100) : 0;
  console.log(
    `  [PASS] ${file.padEnd(28)} ${(beforeSize / 1024).toFixed(1).padStart(6)}KB -> ${(buf.length / 1024)
      .toFixed(1)
      .padStart(6)}KB (${savedPct >= 0 ? '-' : '+'}${Math.abs(savedPct)}%) | meshes=${meta.meshCount} tris=${meta.triangleCount}`
  );
}

console.log(
  `\nTotal: ${(totalBefore / 1024).toFixed(1)}KB -> ${(totalAfter / 1024).toFixed(1)}KB across ${MAP_ASSET_FILES.length} assets | failures=${failures}`
);
if (failures > 0) process.exit(1);
