/**
 * Pure Node.js Stylized Low-Poly (Flat-Shaded) glTF 2.0 (.glb) Generator
 * Builds 6 ultra-lightweight Open World assets into public/models/:
 *   1. teleport_portal.glb       (Ancient Boss Teleport Portal with Portal_Vortex & Portal_Ring)
 *   2. prop_oak_tree.glb         (Ancient Oak Tree, ~5m tall)
 *   3. prop_ruin_arch.glb        (Mossy Ancient Ruin Archway, ~4.2m wide)
 *   4. prop_mushroom_cluster.glb (Glowing Meadow Mushroom Cluster)
 *   5. prop_flower_bush.glb      (Wildflower Shrub Cluster)
 *   6. prop_mountain_ridge.glb   (Perimeter Mountain/Cliff Ridge, ~11m tall)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUT_DIR = path.resolve(__dirname, '..', 'public', 'models');
fs.mkdirSync(OUT_DIR, { recursive: true });

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function hexToLinearRgb(hex) {
  const h = hex.replace('#', '');
  return [
    srgbToLinear(parseInt(h.slice(0, 2), 16) / 255),
    srgbToLinear(parseInt(h.slice(2, 4), 16) / 255),
    srgbToLinear(parseInt(h.slice(4, 6), 16) / 255),
  ];
}

/**
 * Minimal, standards-compliant glTF 2.0 Binary (.glb) writer for flat-shaded meshes.
 * Supports named nodes, multi-materials, emissive, transparency, and exact flat normals.
 */
function exportGlb(filename, meshSpecs) {
  const materials = [];
  const matIndexByKey = new Map();
  const nodes = [];
  const meshes = [];
  const accessors = [];
  const bufferViews = [];
  const binChunks = [];
  let binOffset = 0;

  function pad4(buf) {
    const rem = buf.length % 4;
    if (rem === 0) return buf;
    return Buffer.concat([buf, Buffer.alloc(4 - rem)]);
  }

  function pushBufferView(typedArray, target) {
    const raw = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const padded = pad4(raw);
    const bvIdx = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset: binOffset,
      byteLength: raw.length,
      target,
    });
    binChunks.push(padded);
    binOffset += padded.length;
    return bvIdx;
  }

  function getOrCreateMat(matSpec) {
    const key = JSON.stringify(matSpec);
    if (matIndexByKey.has(key)) return matIndexByKey.get(key);
    const rgb = hexToLinearRgb(matSpec.color);
    const alpha = matSpec.opacity ?? 1.0;
    const gltfMat = {
      name: matSpec.name || `Mat_${materials.length}`,
      pbrMetallicRoughness: {
        baseColorFactor: [rgb[0], rgb[1], rgb[2], alpha],
        metallicFactor: matSpec.metallic ?? 0.0,
        roughnessFactor: matSpec.roughness ?? 0.85,
      },
      doubleSided: Boolean(matSpec.doubleSided),
    };
    if (alpha < 0.999) {
      gltfMat.alphaMode = 'BLEND';
    }
    if (matSpec.emissive) {
      const er = hexToLinearRgb(matSpec.emissive);
      const strength = matSpec.emissiveStrength ?? 1.0;
      gltfMat.emissiveFactor = [
        Math.min(1, er[0] * strength),
        Math.min(1, er[1] * strength),
        Math.min(1, er[2] * strength),
      ];
    }
    const idx = materials.length;
    materials.push(gltfMat);
    matIndexByKey.set(key, idx);
    return idx;
  }

  for (const spec of meshSpecs) {
    let geo = spec.geometry.clone();
    if (spec.matrix) {
      geo.applyMatrix4(spec.matrix);
    }
    // Convert to non-indexed for crisp stylized flat shading
    if (geo.index) {
      const nonIdx = geo.toNonIndexed();
      geo.dispose();
      geo = nonIdx;
    }
    geo.computeVertexNormals();

    const posAttr = geo.attributes.position;
    const normAttr = geo.attributes.normal;
    const posArr = new Float32Array(posAttr.array);
    const normArr = new Float32Array(normAttr.array);

    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < posArr.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = posArr[i + k];
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
    }

    const posBv = pushBufferView(posArr, 34962);
    const normBv = pushBufferView(normArr, 34962);

    const posAcc = accessors.length;
    accessors.push({
      bufferView: posBv,
      componentType: 5126,
      count: posAttr.count,
      type: 'VEC3',
      min,
      max,
    });
    const normAcc = accessors.length;
    accessors.push({
      bufferView: normBv,
      componentType: 5126,
      count: normAttr.count,
      type: 'VEC3',
    });

    const matIdx = getOrCreateMat(spec.material);
    const meshIdx = meshes.length;
    meshes.push({
      name: spec.name || `Mesh_${meshIdx}`,
      primitives: [
        {
          attributes: { POSITION: posAcc, NORMAL: normAcc },
          material: matIdx,
          mode: 4,
        },
      ],
    });

    const node = { name: spec.name || `Node_${meshIdx}`, mesh: meshIdx };
    if (spec.nodePos) node.translation = spec.nodePos;
    nodes.push(node);

    geo.dispose();
  }

  const rootChildren = nodes.map((_, i) => i);
  const rootIdx = nodes.length;
  nodes.push({ name: path.basename(filename, '.glb'), children: rootChildren });

  const jsonObj = {
    asset: { version: '2.0', generator: 'Lumina OpenWorld GLB Builder' },
    scene: 0,
    scenes: [{ nodes: [rootIdx] }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binOffset }],
  };

  const jsonStr = JSON.stringify(jsonObj);
  let jsonBuf = Buffer.from(jsonStr, 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jsonPad > 0) {
    jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  }

  const binBuf = Buffer.concat(binChunks);
  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;

  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuf.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  const finalBuf = Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binBuf]);
  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, finalBuf);
  console.log(`Built ${filename} (${(finalBuf.length / 1024).toFixed(1)} KB, ${meshSpecs.length} parts)`);
}

function mat4(tx = 0, ty = 0, tz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  m.compose(new THREE.Vector3(tx, ty, tz), q, new THREE.Vector3(sx, sy, sz));
  return m;
}

function jitterGeometry(geo, amount, seed = 1) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296 - 0.5;
  };
  const pos = geo.attributes.position;
  // Weld vertices at identical positions so faces stay watertight!
  const offsets = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
    let off = offsets.get(key);
    if (!off) {
      off = [rnd() * amount, rnd() * amount * 0.75, rnd() * amount];
      offsets.set(key, off);
    }
    pos.setXYZ(i, x + off[0], y + off[1], z + off[2]);
  }
  pos.needsUpdate = true;
  return geo;
}

// ============================================================================
// 1. teleport_portal.glb — Ancient Rune Stone Portal + Swirling Vortex Core
// ============================================================================
{
  const stoneDark = { name: 'Mat_Portal_StoneDark', color: '#475569', roughness: 0.9 };
  const stoneLight = { name: 'Mat_Portal_Stone', color: '#64748b', roughness: 0.85 };
  const mossMat = { name: 'Mat_Portal_Moss', color: '#4d7c0f', roughness: 0.92 };
  const runeGold = {
    name: 'Mat_Portal_Rune',
    color: '#38bdf8',
    emissive: '#0ea5e9',
    emissiveStrength: 1.0,
    roughness: 0.25,
  };
  const vortexMat = {
    name: 'Mat_Portal_Vortex',
    color: '#67e8f9',
    emissive: '#38bdf8',
    emissiveStrength: 1.0,
    roughness: 0.15,
    opacity: 0.72,
    doubleSided: true,
  };

  const parts = [
    // Stepped circular stone dais
    { name: 'Portal_BaseOuter', geometry: new THREE.CylinderGeometry(1.75, 1.98, 0.24, 8), matrix: mat4(0, 0.12, 0), material: stoneDark },
    { name: 'Portal_BaseInner', geometry: new THREE.CylinderGeometry(1.38, 1.54, 0.16, 8), matrix: mat4(0, 0.3, 0), material: stoneLight },
    // Left & Right carved pillars
    { name: 'Portal_PillarL', geometry: new THREE.BoxGeometry(0.46, 2.7, 0.48), matrix: mat4(-1.12, 1.68, 0, 0, 0, 0.05), material: stoneLight },
    { name: 'Portal_PillarR', geometry: new THREE.BoxGeometry(0.46, 2.7, 0.48), matrix: mat4(1.12, 1.68, 0, 0, 0, -0.05), material: stoneLight },
    // Arched keystone crown
    { name: 'Portal_ArchL', geometry: new THREE.BoxGeometry(0.95, 0.44, 0.52), matrix: mat4(-0.56, 3.16, 0, 0, 0, 0.34), material: stoneDark },
    { name: 'Portal_ArchR', geometry: new THREE.BoxGeometry(0.95, 0.44, 0.52), matrix: mat4(0.56, 3.16, 0, 0, 0, -0.34), material: stoneDark },
    { name: 'Portal_Keystone', geometry: new THREE.OctahedronGeometry(0.36, 0), matrix: mat4(0, 3.45, 0, 0, 0.4, 0, 1.1, 0.85, 0.9), material: runeGold },
    // Moss accents
    { name: 'Portal_MossL', geometry: jitterGeometry(new THREE.DodecahedronGeometry(0.32, 0), 0.08, 11), matrix: mat4(-1.26, 0.45, 0.2, 0, 0, 0, 1.2, 0.65, 1.0), material: mossMat },
    { name: 'Portal_MossR', geometry: jitterGeometry(new THREE.DodecahedronGeometry(0.28, 0), 0.08, 17), matrix: mat4(1.22, 0.42, -0.18, 0, 0, 0, 1.1, 0.6, 1.0), material: mossMat },
    // Animated Ring & Vortex (centered at y = 1.75 via nodePos so rotation spins cleanly in-place!)
    { name: 'Portal_Ring', geometry: new THREE.TorusGeometry(0.96, 0.075, 6, 14), nodePos: [0, 1.78, 0], material: runeGold },
    { name: 'Portal_Vortex', geometry: new THREE.CircleGeometry(0.9, 14), nodePos: [0, 1.78, 0], material: vortexMat },
  ];
  exportGlb('teleport_portal.glb', parts);
}

// ============================================================================
// 2. prop_oak_tree.glb — Lush Multi-Canopy Ancient Oak Tree (~5.0m tall)
// ============================================================================
{
  const barkMat = { name: 'Mat_Oak_Bark', color: '#6b4423', roughness: 0.92 };
  const leafDark = { name: 'Mat_Oak_LeafDark', color: '#2d6a4f', roughness: 0.86 };
  const leafMid = { name: 'Mat_Oak_LeafMid', color: '#40916c', roughness: 0.84 };
  const leafTop = { name: 'Mat_Oak_LeafTop', color: '#74c69d', roughness: 0.82 };

  const parts = [
    { name: 'Oak_Trunk', geometry: new THREE.CylinderGeometry(0.24, 0.44, 2.35, 7), matrix: mat4(0, 1.15, 0), material: barkMat },
    { name: 'Oak_BranchL', geometry: new THREE.CylinderGeometry(0.11, 0.18, 1.1, 5), matrix: mat4(-0.42, 2.2, 0.15, 0, 0, 0.65), material: barkMat },
    { name: 'Oak_BranchR', geometry: new THREE.CylinderGeometry(0.11, 0.17, 1.05, 5), matrix: mat4(0.4, 2.15, -0.18, 0.25, 0, -0.62), material: barkMat },
    { name: 'Oak_CanopyMain', geometry: jitterGeometry(new THREE.IcosahedronGeometry(1.38, 1), 0.22, 31), matrix: mat4(0, 3.35, 0, 0, 0.2, 0, 1.12, 0.88, 1.08), material: leafMid },
    { name: 'Oak_CanopyL', geometry: jitterGeometry(new THREE.IcosahedronGeometry(0.96, 1), 0.18, 43), matrix: mat4(-1.02, 2.85, 0.35, 0, 0.6, 0, 1.05, 0.82, 0.98), material: leafDark },
    { name: 'Oak_CanopyR', geometry: jitterGeometry(new THREE.IcosahedronGeometry(0.92, 1), 0.16, 59), matrix: mat4(0.96, 2.9, -0.32, 0, 1.2, 0, 1.0, 0.84, 1.05), material: leafDark },
    { name: 'Oak_CanopyTop', geometry: jitterGeometry(new THREE.IcosahedronGeometry(0.84, 1), 0.16, 73), matrix: mat4(0.12, 4.25, 0.1, 0, 0.4, 0, 1.12, 0.74, 1.05), material: leafTop },
  ];
  exportGlb('prop_oak_tree.glb', parts);
}

// ============================================================================
// 3. prop_ruin_arch.glb — Weathered Mossy Ancient Ruin Archway
// ============================================================================
{
  const stoneMain = { name: 'Mat_Ruin_Stone', color: '#78716c', roughness: 0.92 };
  const stoneDark = { name: 'Mat_Ruin_Dark', color: '#57534e', roughness: 0.95 };
  const mossCap = { name: 'Mat_Ruin_Moss', color: '#4d7c0f', roughness: 0.9 };

  const parts = [
    { name: 'Ruin_FootL', geometry: new THREE.BoxGeometry(0.92, 0.42, 0.92), matrix: mat4(-1.65, 0.21, 0), material: stoneDark },
    { name: 'Ruin_FootR', geometry: new THREE.BoxGeometry(0.92, 0.42, 0.92), matrix: mat4(1.65, 0.21, 0), material: stoneDark },
    { name: 'Ruin_ColL', geometry: new THREE.BoxGeometry(0.64, 3.05, 0.64), matrix: mat4(-1.65, 1.9, 0, 0, 0.04, 0.03), material: stoneMain },
    { name: 'Ruin_ColR', geometry: new THREE.BoxGeometry(0.64, 2.85, 0.64), matrix: mat4(1.65, 1.8, 0, 0, -0.05, -0.04), material: stoneMain },
    { name: 'Ruin_Lintel', geometry: new THREE.BoxGeometry(4.35, 0.62, 0.84), matrix: mat4(-0.04, 3.55, 0, 0, 0, -0.03), material: stoneDark },
    { name: 'Ruin_MossTop', geometry: jitterGeometry(new THREE.BoxGeometry(2.1, 0.24, 0.88, 3, 1, 2), 0.1, 89), matrix: mat4(-0.65, 3.92, 0, 0, 0, -0.03), material: mossCap },
    { name: 'Ruin_Rubble', geometry: jitterGeometry(new THREE.DodecahedronGeometry(0.45, 0), 0.12, 97), matrix: mat4(2.25, 0.26, 0.35, 0.3, 0.5, 0.2, 1.2, 0.72, 1.0), material: stoneMain },
  ];
  exportGlb('prop_ruin_arch.glb', parts);
}

// ============================================================================
// 4. prop_mushroom_cluster.glb — Bioluminescent Meadow Mushroom Cluster
// ============================================================================
{
  const stalkMat = { name: 'Mat_Shroom_Stalk', color: '#f5f0e1', roughness: 0.88 };
  const capCyan = {
    name: 'Mat_Shroom_CapCyan',
    color: '#2dd4bf',
    emissive: '#0d9488',
    emissiveStrength: 0.75,
    roughness: 0.45,
  };
  const capAmber = {
    name: 'Mat_Shroom_CapAmber',
    color: '#fbbf24',
    emissive: '#d97706',
    emissiveStrength: 0.7,
    roughness: 0.45,
  };

  const parts = [
    // Tall main mushroom
    { name: 'Shroom_Stalk1', geometry: new THREE.CylinderGeometry(0.08, 0.13, 0.56, 6), matrix: mat4(0, 0.28, 0, 0, 0, 0.08), material: stalkMat },
    { name: 'Shroom_Cap1', geometry: new THREE.ConeGeometry(0.36, 0.28, 7), matrix: mat4(-0.03, 0.62, 0, 0, 0, 0.08), material: capCyan },
    // Medium side mushroom
    { name: 'Shroom_Stalk2', geometry: new THREE.CylinderGeometry(0.06, 0.1, 0.38, 6), matrix: mat4(0.32, 0.19, 0.14, 0.1, 0, -0.18), material: stalkMat },
    { name: 'Shroom_Cap2', geometry: new THREE.ConeGeometry(0.26, 0.22, 7), matrix: mat4(0.35, 0.42, 0.16, 0.1, 0.4, -0.18), material: capAmber },
    // Small sprout mushroom
    { name: 'Shroom_Stalk3', geometry: new THREE.CylinderGeometry(0.045, 0.075, 0.26, 6), matrix: mat4(-0.26, 0.13, 0.18, -0.12, 0, 0.2), material: stalkMat },
    { name: 'Shroom_Cap3', geometry: new THREE.ConeGeometry(0.19, 0.17, 6), matrix: mat4(-0.29, 0.29, 0.2, -0.12, 0.8, 0.2), material: capCyan },
  ];
  exportGlb('prop_mushroom_cluster.glb', parts);
}

// ============================================================================
// 5. prop_flower_bush.glb — Decorative Low-Poly Wildflower Shrub
// ============================================================================
{
  const bushGreen = { name: 'Mat_FlowerBush_Leaf', color: '#3f7d32', roughness: 0.88 };
  const bushLight = { name: 'Mat_FlowerBush_LeafLight', color: '#65a30d', roughness: 0.85 };
  const flowerGold = { name: 'Mat_Flower_Gold', color: '#facc15', emissive: '#ca8a04', emissiveStrength: 0.25, roughness: 0.5 };
  const flowerPink = { name: 'Mat_Flower_Pink', color: '#f472b6', emissive: '#db2777', emissiveStrength: 0.22, roughness: 0.5 };

  const parts = [
    { name: 'Shrub_Core', geometry: jitterGeometry(new THREE.IcosahedronGeometry(0.58, 1), 0.12, 101), matrix: mat4(0, 0.38, 0, 0, 0, 0, 1.25, 0.78, 1.18), material: bushGreen },
    { name: 'Shrub_Side', geometry: jitterGeometry(new THREE.IcosahedronGeometry(0.42, 1), 0.09, 113), matrix: mat4(0.42, 0.28, 0.18, 0, 0.5, 0, 1.1, 0.76, 1.05), material: bushLight },
    { name: 'Flower_1', geometry: new THREE.OctahedronGeometry(0.11, 0), matrix: mat4(-0.22, 0.76, 0.18), material: flowerGold },
    { name: 'Flower_2', geometry: new THREE.OctahedronGeometry(0.1, 0), matrix: mat4(0.2, 0.78, -0.16), material: flowerPink },
    { name: 'Flower_3', geometry: new THREE.OctahedronGeometry(0.09, 0), matrix: mat4(0.52, 0.58, 0.24), material: flowerGold },
    { name: 'Flower_4', geometry: new THREE.OctahedronGeometry(0.09, 0), matrix: mat4(-0.38, 0.56, -0.22), material: flowerPink },
  ];
  exportGlb('prop_flower_bush.glb', parts);
}

// ============================================================================
// 6. prop_mountain_ridge.glb — Stylized Low-Poly Perimeter Mountain / Cliff
// ============================================================================
{
  const rockBase = { name: 'Mat_Mountain_Rock', color: '#4b5563', roughness: 0.94 };
  const rockLight = { name: 'Mat_Mountain_Highlight', color: '#6b7280', roughness: 0.9 };
  const slopeGrass = { name: 'Mat_Mountain_Moss', color: '#3f6212', roughness: 0.92 };

  const parts = [
    // Tall central peak
    { name: 'Peak_Main', geometry: jitterGeometry(new THREE.ConeGeometry(6.8, 12.2, 7, 2), 0.85, 131), matrix: mat4(0, 5.8, 0), material: rockBase },
    // Flanking lower rocky shoulders
    { name: 'Peak_Left', geometry: jitterGeometry(new THREE.ConeGeometry(5.2, 8.6, 6, 2), 0.7, 149), matrix: mat4(-4.9, 4.0, 1.2, 0, 0.7, 0), material: rockLight },
    { name: 'Peak_Right', geometry: jitterGeometry(new THREE.ConeGeometry(4.8, 7.8, 6, 2), 0.65, 163), matrix: mat4(4.8, 3.6, -0.9, 0, 1.3, 0), material: rockBase },
    // Foothill grassy mound wrapping the base smoothly into the meadow floor
    { name: 'Peak_Foothill', geometry: jitterGeometry(new THREE.CylinderGeometry(5.8, 9.2, 2.6, 8), 0.6, 179), matrix: mat4(0, 1.1, 0.5), material: slopeGrass },
  ];
  exportGlb('prop_mountain_ridge.glb', parts);
}
