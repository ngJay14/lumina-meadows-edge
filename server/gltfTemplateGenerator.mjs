/**
 * Canonical PropRig .gltf 2.0 Template Generator (Blender-ready, 1 unit = 1m, +Z forward, Y = 0 ground).
 * Generates clean self-contained JSON .gltf files with embedded base64 buffers, named sockets,
 * and working sample AnimationClips so creators can import directly into Blender and export .glb.
 */

import {
  ASSET_AMBIENT_VFX_PRESETS,
  PLAYER_EFFECT_BODY_ANIMS,
  PLAYER_EFFECT_PRESETS,
} from '../shared/mapAssetTypes.mjs';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BLENDER_HERO_TEMPLATE_PATH = path.resolve(
  __dirname,
  '..',
  'public',
  'models',
  'templates',
  'lumina_character_hero_template.gltf'
);
const BLENDER_NPC_TEMPLATE_PATH = path.resolve(
  __dirname,
  '..',
  'public',
  'models',
  'templates',
  'lumina_npc_template.gltf'
);

function packFloat32(arr) {
  const buf = Buffer.alloc(arr.length * 4);
  for (let i = 0; i < arr.length; i++) {
    buf.writeFloatLE(arr[i], i * 4);
  }
  return buf;
}

function packUint16(arr) {
  const buf = Buffer.alloc(arr.length * 2);
  for (let i = 0; i < arr.length; i++) {
    buf.writeUInt16LE(arr[i], i * 2);
  }
  return buf;
}

function pad4(buf) {
  const rem = buf.length % 4;
  if (rem === 0) return buf;
  return Buffer.concat([buf, Buffer.alloc(4 - rem)]);
}

/**
 * Builds an indexed axis-aligned box geometry centered horizontally at (0,0) with bottom at y0 and top at y1.
 */
function buildBoxGeometry(halfW, y0, y1, halfD) {
  const positions = [
    // Front (+Z)
    -halfW, y0, halfD,   halfW, y0, halfD,   halfW, y1, halfD,  -halfW, y1, halfD,
    // Back (-Z)
     halfW, y0, -halfD, -halfW, y0, -halfD, -halfW, y1, -halfD,  halfW, y1, -halfD,
    // Top (+Y)
    -halfW, y1, halfD,   halfW, y1, halfD,   halfW, y1, -halfD, -halfW, y1, -halfD,
    // Bottom (-Y)
    -halfW, y0, -halfD,  halfW, y0, -halfD,  halfW, y0, halfD,  -halfW, y0, halfD,
    // Right (+X)
     halfW, y0, halfD,   halfW, y0, -halfD,  halfW, y1, -halfD,  halfW, y1, halfD,
    // Left (-X)
    -halfW, y0, -halfD, -halfW, y0, halfD,  -halfW, y1, halfD,  -halfW, y1, -halfD,
  ];

  const normals = [
    0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
    0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1,
    0, 1, 0,  0, 1, 0,  0, 1, 0,  0, 1, 0,
    0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0,
    1, 0, 0,  1, 0, 0,  1, 0, 0,  1, 0, 0,
    -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
  ];

  const indices = [];
  for (let f = 0; f < 6; f++) {
    const b = f * 4;
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }

  return {
    positions,
    normals,
    indices,
    minPos: [-halfW, y0, -halfD],
    maxPos: [halfW, y1, halfD],
  };
}

class GltfBuilder {
  constructor() {
    this.chunks = [];
    this.byteOffset = 0;
    this.bufferViews = [];
    this.accessors = [];
  }

  addBufferView(rawBuf, target = undefined) {
    const aligned = pad4(rawBuf);
    const viewIndex = this.bufferViews.length;
    const view = {
      buffer: 0,
      byteOffset: this.byteOffset,
      byteLength: rawBuf.length,
    };
    if (target) view.target = target;
    this.bufferViews.push(view);
    this.chunks.push(aligned);
    this.byteOffset += aligned.length;
    return viewIndex;
  }

  addFloatAccessor(arr, type, min = undefined, max = undefined, target = undefined) {
    const bv = this.addBufferView(packFloat32(arr), target);
    const compPerElem = type === 'SCALAR' ? 1 : type === 'VEC2' ? 2 : type === 'VEC3' ? 3 : 4;
    const acc = {
      bufferView: bv,
      componentType: 5126, // FLOAT
      count: arr.length / compPerElem,
      type,
    };
    if (min) acc.min = min;
    if (max) acc.max = max;
    const idx = this.accessors.length;
    this.accessors.push(acc);
    return idx;
  }

  addIndexAccessor(arr) {
    const bv = this.addBufferView(packUint16(arr), 34963); // ELEMENT_ARRAY_BUFFER
    const idx = this.accessors.length;
    this.accessors.push({
      bufferView: bv,
      componentType: 5123, // UNSIGNED_SHORT
      count: arr.length,
      type: 'SCALAR',
    });
    return idx;
  }

  addMesh(geo, materialIndex, name) {
    const posAcc = this.addFloatAccessor(geo.positions, 'VEC3', geo.minPos, geo.maxPos, 34962);
    const normAcc = this.addFloatAccessor(geo.normals, 'VEC3', undefined, undefined, 34962);
    const uvAcc = geo.uvs ? this.addFloatAccessor(geo.uvs, 'VEC2', undefined, undefined, 34962) : null;
    const idxAcc = this.addIndexAccessor(geo.indices);
    const attributes = { POSITION: posAcc, NORMAL: normAcc };
    if (uvAcc !== null) attributes.TEXCOORD_0 = uvAcc;
    return {
      name,
      primitives: [
        {
          attributes,
          indices: idxAcc,
          material: materialIndex,
        },
      ],
    };
  }

  toBase64Uri() {
    const merged = Buffer.concat(this.chunks);
    return {
      uri: `data:application/octet-stream;base64,${merged.toString('base64')}`,
      byteLength: merged.length,
    };
  }
}


// ---------------------------------------------------------------------------
// Terrain Material templates (GROUND / TRAIL / WATER / BRIDGE / GROUND_COVER)
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** Seamlessly tileable value-noise RGB PNG (size x size) tinted around `rgb` (0..255). */
function buildTileablePng(size, rgb, contrast = 0.18) {
  const lattice = 8;
  const grid = [];
  let seed = 1337;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < lattice * lattice; i++) grid.push(rnd());
  const g = (x, y) => grid[(((y % lattice) + lattice) % lattice) * lattice + (((x % lattice) + lattice) % lattice)];
  const sm = (t) => t * t * (3 - 2 * t);
  const noise = (u, v, freq) => {
    const x = u * lattice * freq;
    const y = v * lattice * freq;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = sm(x - x0);
    const fy = sm(y - y0);
    const top = g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx;
    const bot = g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx;
    return top * (1 - fy) + bot * fy;
  };
  const raw = Buffer.alloc((size * 3 + 1) * size);
  let o = 0;
  for (let y = 0; y < size; y++) {
    raw[o++] = 0;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = noise(u, v, 1) * 0.55 + noise(u, v, 2) * 0.3 + noise(u, v, 4) * 0.15;
      const k = 1 + (n - 0.5) * 2 * contrast;
      raw[o++] = Math.max(0, Math.min(255, Math.round(rgb[0] * k)));
      raw[o++] = Math.max(0, Math.min(255, Math.round(rgb[1] * k)));
      raw[o++] = Math.max(0, Math.min(255, Math.round(rgb[2] * k)));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function buildTileGeometry(half) {
  return {
    positions: [-half, 0, half, half, 0, half, half, 0, -half, -half, 0, -half],
    normals: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    uvs: [0, 1, 1, 1, 1, 0, 0, 0],
    indices: [0, 1, 2, 0, 2, 3],
    minPos: [-half, 0, -half],
    maxPos: [half, 0, half],
  };
}

/** Flat-shaded mesh from triangles [[ax,ay,az,bx,by,bz,cx,cy,cz], ...] */
function buildFlatTriGeometry(tris) {
  const positions = [];
  const normals = [];
  const indices = [];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  tris.forEach((t, i) => {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = t;
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (let k = 0; k < 3; k++) {
      const px = t[k * 3], py = t[k * 3 + 1], pz = t[k * 3 + 2];
      positions.push(px, py, pz);
      normals.push(nx, ny, nz);
      min[0] = Math.min(min[0], px); min[1] = Math.min(min[1], py); min[2] = Math.min(min[2], pz);
      max[0] = Math.max(max[0], px); max[1] = Math.max(max[1], py); max[2] = Math.max(max[2], pz);
    }
    indices.push(i * 3, i * 3 + 1, i * 3 + 2);
  });
  return { positions, normals, indices, minPos: min, maxPos: max };
}

function buildPebbleGeometry(rx, ry, rz) {
  // Low-poly squashed octahedron-ish pebble (8 tris), Y=0 on the ground.
  const top = [0, ry * 2, 0];
  const bot = [0, 0, 0];
  const ring = [
    [rx, ry, 0],
    [0, ry * 1.1, rz],
    [-rx, ry, 0],
    [0, ry * 0.9, -rz],
  ];
  const tris = [];
  for (let i = 0; i < 4; i++) {
    const a = ring[i];
    const c = ring[(i + 1) % 4];
    tris.push([...top, ...c, ...a]);
    tris.push([...bot, ...a, ...c]);
  }
  return buildFlatTriGeometry(tris);
}

function buildGrassTuftGeometry() {
  const tris = [];
  const blade = (angle, w, h) => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const p = (x, y, z) => [x * c - z * s, y, x * s + z * c];
    const a = p(-w / 2, 0, 0);
    const b = p(w / 2, 0, 0);
    const t = p(0, h, 0.06);
    tris.push([...a, ...b, ...t]);
    tris.push([...b, ...a, ...t]);
  };
  blade(0, 0.14, 0.68);
  blade(1.08, 0.13, 0.56);
  blade(2.15, 0.12, 0.62);
  return buildFlatTriGeometry(tris);
}

const TERRAIN_DOC = {
  GROUND: {
    vi: 'Tile phẳng 4x4m, UV 0-1 phải TILEABLE (lặp liền mạch). Giữ tên material "Lumina_Ground". Engine lấy baseColorTexture (hoặc baseColorFactor) làm chi tiết nền; mesh chỉ để xem trước. Xuất .glb (≤5MB, texture 512x512 khuyến nghị).',
    en: 'Flat 4x4m tile, UVs 0-1 must be TILEABLE (seamless). Keep material name "Lumina_Ground". The engine reads baseColorTexture (or baseColorFactor) as ground detail; the mesh is preview-only. Export .glb (<=5MB, 512x512 textures recommended).',
  },
  TRAIL: {
    vi: 'Tile đường mòn 4x4m tileable, material "Lumina_Trail". Engine dùng làm nền đường mòn và feather viền vào nền đất kế bên.',
    en: 'Seamless 4x4m trail tile, material "Lumina_Trail". Used for trails/roads with a feathered edge into the neighbouring ground.',
  },
  WATER: {
    vi: 'Material "Lumina_Water": baseColorFactor = màu nước. Chỉnh thông số trong extras.luminaWater (flowSpeed, waveScale, shimmerStrength, foamWidth, opacity). Không cần animation — engine tự tạo sóng.',
    en: 'Material "Lumina_Water": baseColorFactor = water colour. Tune extras.luminaWater (flowSpeed, waveScale, shimmerStrength, foamWidth, opacity). No animation needed — the engine animates waves procedurally.',
  },
  BANK: {
    vi: 'Tile bờ sông/hồ 4x4m tileable, material "Lumina_Bank". Engine tự làm mờ viền (feather) vào nền đất và trải dọc 2 bên bờ sông hoặc viền hồ.',
    en: 'Seamless 4x4m riverbank/shore tile, material "Lumina_Bank". The engine feathers the edges into neighbouring terrain along rivers and lakes.',
  },
  BRIDGE: {
    vi: 'Cầu chuẩn theo module, trục dọc cầu = +X, 1 unit = 1m, mặt ván cầu Y=0.34 (dày 0.26, tâm Y=0.21), 2 dốc lên xuống Ramp_A/Ramp_B dài 1.8m nối thẳng từ Y=0.34 xuống Y=0. Bắt buộc node "Deck"; tuỳ chọn "Ramp_A/B", "Curb_*", "Rail_*", "Post_*". Khuyến nghị gắn UV + texture ván gỗ/đá tileable. Collider rào chắn do Rapier tự sinh an toàn.',
    en: 'Canonical modular bridge, axis = +X, 1 unit = 1m, deck top Y=0.34, approach ramps Ramp_A/Ramp_B length 1.8m sloping from Y=0.34 down to Y=0. Required node "Deck"; optional "Ramp_A/B", "Curb_*", "Rail_*", "Post_*". Include UVs + tileable plank/stone texture. Guardrail colliders remain engine-generated Rapier boxes.',
  },
  GROUND_COVER: {
    vi: 'Mesh cỏ đung đưa "Grass_*" (cao ~0.6m, gốc Y=0) và đá cuội "Pebble_*" (~0.1-0.3m). Engine rải InstancedMesh theo chunk, 0 collider, tự gắn Vertex Shader gió + rẽ cỏ. Tuỳ chỉnh thông số & animation trong extras.luminaGroundCover (swayPreset: BREEZE/WINDY/WAVE_FIELD/PULSE/NONE, windSpeed, windStrength, gustStrength, windDirectionDeg, playerBendRadius, playerBendStrength, grassScaleMin/Max, grassHeightMult, grassTipColor).',
    en: 'Swaying grass mesh "Grass_*" (~0.6m tall, base at Y=0) and pebbles "Pebble_*" (~0.1-0.3m). Instanced per chunk with 0 colliders and vertex-shader wind/bend animation. Configure parameters in extras.luminaGroundCover.',
  },
};

function generateTerrainTemplate(key) {
  const kind = {
    terrain_ground: 'GROUND',
    terrain_trail: 'TRAIL',
    terrain_water: 'WATER',
    terrain_bank: 'BANK',
    terrain_bridge: 'BRIDGE',
    terrain_ground_cover: 'GROUND_COVER',
  }[key];
  const b = new GltfBuilder();
  const extrasBase = {
    luminaTerrainMaterial: {
      kind,
      name: { vi: 'Vật liệu của tôi', en: 'My Material' },
      tileSizeM: 4,
      doc: TERRAIN_DOC[kind],
    },
  };
  let materials;
  let meshes;
  let nodes;
  let extras = extrasBase;
  let images;
  let textures;
  let samplers;

  if (kind === 'GROUND' || kind === 'TRAIL' || kind === 'BANK') {
    const isTrail = kind === 'TRAIL';
    const isBank = kind === 'BANK';
    const rgb = isBank ? [191, 169, 130] : isTrail ? [194, 158, 110] : [86, 134, 76];
    const png = buildTileablePng(128, rgb, isBank ? 0.24 : 0.22);
    images = [{ uri: `data:image/png;base64,${png.toString('base64')}`, name: 'tile_albedo' }];
    samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
    textures = [{ sampler: 0, source: 0 }];
    materials = [
      {
        name: isBank ? 'Lumina_Bank' : isTrail ? 'Lumina_Trail' : 'Lumina_Ground',
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          baseColorTexture: { index: 0 },
          metallicFactor: 0,
          roughnessFactor: 0.95,
        },
      },
    ];
    meshes = [b.addMesh(buildTileGeometry(2), 0, 'Tile_Mesh')];
    nodes = [
      { name: 'TerrainRoot', children: [1], extras },
      { name: 'Tile', mesh: 0 },
    ];
  } else if (kind === 'WATER') {
    materials = [
      {
        name: 'Lumina_Water',
        alphaMode: 'BLEND',
        pbrMetallicRoughness: { baseColorFactor: [0.17, 0.42, 0.69, 0.85], metallicFactor: 0, roughnessFactor: 0.15 },
      },
    ];
    meshes = [b.addMesh(buildTileGeometry(2), 0, 'Water_Mesh')];
    extras = {
      ...extrasBase,
      luminaWater: { flowSpeed: 0.95, waveScale: 1.15, shimmerStrength: 0.55, foamWidth: 0.12, opacity: 0.85 },
    };
    nodes = [
      { name: 'TerrainRoot', children: [1], extras },
      { name: 'Tile', mesh: 0 },
    ];
  } else if (kind === 'BRIDGE') {
    const plankPng = buildTileablePng(128, [142, 92, 52], 0.24);
    images = [{ uri: `data:image/png;base64,${plankPng.toString('base64')}`, name: 'bridge_deck_albedo' }];
    samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
    textures = [{ sampler: 0, source: 0 }];
    materials = [
      {
        name: 'Mat_Bridge_Deck',
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          baseColorTexture: { index: 0 },
          metallicFactor: 0,
          roughnessFactor: 0.86,
        },
      },
      {
        name: 'Mat_Bridge_Rail',
        pbrMetallicRoughness: { baseColorFactor: [0.38, 0.23, 0.12, 1], metallicFactor: 0, roughnessFactor: 0.88 },
      },
      {
        name: 'Mat_Bridge_Post',
        pbrMetallicRoughness: { baseColorFactor: [0.56, 0.59, 0.63, 1], metallicFactor: 0, roughnessFactor: 0.9 },
      },
    ];
    const addBoxUvs = (geo, uScale = 1, vScale = 1) => ({
      ...geo,
      uvs: [
        0, 0, uScale, 0, uScale, vScale, 0, vScale,
        0, 0, uScale, 0, uScale, vScale, 0, vScale,
        0, 0, uScale, 0, uScale, vScale, 0, vScale,
        0, 0, uScale, 0, uScale, vScale, 0, vScale,
        0, 0, uScale, 0, uScale, vScale, 0, vScale,
        0, 0, uScale, 0, uScale, vScale, 0, vScale,
      ],
    });
    // Wedge ramp: x in [0..rampL], y=0.34 at x=0 sloping linearly to y=0.0 at x=rampL (dir = +1 or -1)
    const buildRampWedge = (dir, rampL, halfW, topY) => {
      const x0 = 0;
      const x1 = dir * rampL;
      const tris = [];
      const quad = (a, b2, c, d) => {
        tris.push([...a, ...b2, ...c], [...a, ...c, ...d]);
      };
      if (dir > 0) {
        // Top sloped surface (+Y normal)
        quad([x0, topY, -halfW], [x0, topY, halfW], [x1, 0, halfW], [x1, 0, -halfW]);
        // Sides
        tris.push([x0, 0, halfW, x1, 0, halfW, x0, topY, halfW]);
        tris.push([x0, 0, -halfW, x0, topY, -halfW, x1, 0, -halfW]);
      } else {
        quad([x1, 0, -halfW], [x1, 0, halfW], [x0, topY, halfW], [x0, topY, -halfW]);
        tris.push([x0, 0, halfW, x0, topY, halfW, x1, 0, halfW]);
        tris.push([x0, 0, -halfW, x1, 0, -halfW, x0, topY, -halfW]);
      }
      const g = buildFlatTriGeometry(tris);
      const uvs = [];
      for (let i = 0; i < g.positions.length; i += 3) {
        uvs.push(g.positions[i] * 0.5, g.positions[i + 2] * 0.5);
      }
      return { ...g, uvs };
    };
    const halfDeck = 6;
    const rampL = 1.8;
    const halfW = 3.2;
    meshes = [
      b.addMesh(addBoxUvs(buildBoxGeometry(halfDeck, 0.08, 0.34, halfW), 4, 2), 0, 'Deck_Mesh'),
      b.addMesh(buildRampWedge(1, rampL, halfW - 0.04, 0.34), 0, 'Ramp_PosX_Mesh'),
      b.addMesh(buildRampWedge(-1, rampL, halfW - 0.04, 0.34), 0, 'Ramp_NegX_Mesh'),
      b.addMesh(addBoxUvs(buildBoxGeometry(halfDeck, 0.34, 0.44, 0.14), 4, 1), 1, 'Curb_Mesh'),
      b.addMesh(addBoxUvs(buildBoxGeometry(halfDeck, 0, 0.14, 0.1), 4, 1), 1, 'Rail_Mesh'),
      b.addMesh(addBoxUvs(buildBoxGeometry(0.18, 0, 1.05, 0.18), 1, 1), 2, 'Post_Mesh'),
    ];
    nodes = [
      { name: 'BridgeRoot', children: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], extras },
      { name: 'Deck', mesh: 0 },
      { name: 'Ramp_A', mesh: 1, translation: [halfDeck, 0, 0] },
      { name: 'Ramp_B', mesh: 2, translation: [-halfDeck, 0, 0] },
      { name: 'Curb_L', mesh: 3, translation: [0, 0, halfW - 0.14] },
      { name: 'Curb_R', mesh: 3, translation: [0, 0, -(halfW - 0.14)] },
      { name: 'Rail_L', mesh: 4, translation: [0, 0.92, halfW - 0.16] },
      { name: 'Rail_R', mesh: 4, translation: [0, 0.92, -(halfW - 0.16)] },
      { name: 'Post_1', mesh: 5, translation: [halfDeck - 0.3, 0.15, halfW - 0.16] },
      { name: 'Post_2', mesh: 5, translation: [halfDeck - 0.3, 0.15, -(halfW - 0.16)] },
      { name: 'Post_3', mesh: 5, translation: [0, 0.15, halfW - 0.16] },
      { name: 'Post_4', mesh: 5, translation: [0, 0.15, -(halfW - 0.16)] },
      { name: 'Post_5', mesh: 5, translation: [-(halfDeck - 0.3), 0.15, halfW - 0.16] },
      { name: 'Post_6', mesh: 5, translation: [-(halfDeck - 0.3), 0.15, -(halfW - 0.16)] },
      { name: 'Bridge_End_A', translation: [-(halfDeck + rampL), 0, 0] },
      { name: 'Bridge_End_B', translation: [halfDeck + rampL, 0, 0] },
    ];
  } else {
    materials = [
      { name: 'Mat_Grass', pbrMetallicRoughness: { baseColorFactor: [0.37, 0.59, 0.3, 1], metallicFactor: 0, roughnessFactor: 0.9 }, doubleSided: true },
      { name: 'Mat_Pebble', pbrMetallicRoughness: { baseColorFactor: [0.54, 0.56, 0.53, 1], metallicFactor: 0, roughnessFactor: 0.92 } },
    ];
    meshes = [
      b.addMesh(buildGrassTuftGeometry(), 0, 'Grass_Tuft_Mesh'),
      b.addMesh(buildPebbleGeometry(0.5, 0.28, 0.4), 1, 'Pebble_A_Mesh'),
      b.addMesh(buildPebbleGeometry(0.36, 0.34, 0.5), 1, 'Pebble_B_Mesh'),
    ];
    extras = {
      ...extrasBase,
      luminaGroundCover: {
        grassDensity: 1.0,
        grassScaleMin: 0.72,
        grassScaleMax: 1.3,
        grassHeightMult: 1.0,
        grassTipColor: '#98db5c',
        swayPreset: 'BREEZE',
        windSpeed: 2.0,
        windStrength: 0.18,
        gustStrength: 0.06,
        windDirectionDeg: 35,
        playerBendRadius: 1.5,
        playerBendStrength: 0.72,
        pebbleDensity: 0.4,
        pebbleScaleMin: 0.08,
        pebbleScaleMax: 0.22,
      },
    };
    nodes = [
      { name: 'CoverRoot', children: [1, 2, 3], extras },
      { name: 'Grass_Tuft_A', mesh: 0 },
      { name: 'Pebble_A', mesh: 1, translation: [1.2, 0, 0] },
      { name: 'Pebble_B', mesh: 2, translation: [2.0, 0, 0] },
    ];
  }

  const bufferInfo = b.toBase64Uri();
  const gltfDoc = {
    asset: {
      version: '2.0',
      generator: 'Lumina TerrainRig Template Generator v1.0',
      copyright: "Lumina: Meadow's Edge (1 unit = 1m, +Y up, Y = 0 ground)",
      extras,
    },
    scene: 0,
    scenes: [{ name: 'Lumina_Terrain_Template', nodes: [0] }],
    nodes,
    meshes,
    materials,
    buffers: [bufferInfo],
    bufferViews: b.bufferViews,
    accessors: b.accessors,
  };
  if (images) {
    gltfDoc.images = images;
    gltfDoc.textures = textures;
    gltfDoc.samplers = samplers;
  }
  return { filename: GLTF_TEMPLATE_PRESETS[key].filename, json: JSON.stringify(gltfDoc, null, 2) };
}

export const GLTF_TEMPLATE_PRESETS = {
  terrain_ground: {
    filename: 'lumina_terrain_ground_template.gltf',
    label: { vi: 'Mẫu Nền Đất (TerrainRig — Ground Tile)', en: 'Ground Material Template (Tileable)' },
    desc: {
      vi: 'Tile 4x4m tileable kèm texture mẫu, material "Lumina_Ground". Thay texture trong Blender rồi xuất .glb.',
      en: 'Tileable 4x4m tile with a sample texture and material "Lumina_Ground". Swap the texture in Blender and export .glb.',
    },
  },
  terrain_trail: {
    filename: 'lumina_terrain_trail_template.gltf',
    label: { vi: 'Mẫu Đường Mòn (TerrainRig — Trail Tile)', en: 'Trail Material Template (Tileable)' },
    desc: {
      vi: 'Tile đường mòn tileable, material "Lumina_Trail".',
      en: 'Tileable trail tile, material "Lumina_Trail".',
    },
  },
  terrain_water: {
    filename: 'lumina_terrain_water_template.gltf',
    label: { vi: 'Mẫu Mặt Nước (TerrainRig — Water)', en: 'Water Material Template' },
    desc: {
      vi: 'Material "Lumina_Water" + extras.luminaWater (flowSpeed, waveScale, shimmerStrength, foamWidth, opacity).',
      en: 'Material "Lumina_Water" + extras.luminaWater (flowSpeed, waveScale, shimmerStrength, foamWidth, opacity).',
    },
  },
  terrain_bank: {
    filename: 'lumina_terrain_bank_template.gltf',
    label: { vi: 'Mẫu Bờ Sông & Hồ (TerrainRig — Bank Tile)', en: 'Riverbank & Shoreline Template (Tileable)' },
    desc: {
      vi: 'Tile 4x4m tileable, material "Lumina_Bank" kèm texture cát/sỏi mẫu. Tự làm mờ viền dọc sông & hồ.',
      en: 'Tileable 4x4m tile, material "Lumina_Bank" with sample shore texture. Auto-feathered along rivers & lakes.',
    },
  },
  terrain_bridge: {
    filename: 'lumina_terrain_bridge_template.gltf',
    label: { vi: 'Mẫu Cầu (TerrainRig — Bridge Module)', en: 'Bridge Module Template' },
    desc: {
      vi: 'Deck, Rail_L/R, Post_1..4, socket Bridge_End_A/B. Trục cầu = +X, 1 unit = 1m.',
      en: 'Deck, Rail_L/R, Post_1..4, Bridge_End_A/B sockets. Bridge axis = +X, 1 unit = 1m.',
    },
  },
  terrain_ground_cover: {
    filename: 'lumina_terrain_ground_cover_template.gltf',
    label: { vi: 'Mẫu Cỏ & Đá Cuội (TerrainRig — Ground Cover)', en: 'Grass & Pebble Ground-Cover Template' },
    desc: {
      vi: 'Grass_Tuft_A, Pebble_A, Pebble_B (low-poly) + extras.luminaGroundCover (mật độ, kích thước).',
      en: 'Grass_Tuft_A, Pebble_A, Pebble_B (low-poly) + extras.luminaGroundCover (density, size).',
    },
  },
  prop_static: {
    filename: 'lumina_prop_static_template.gltf',
    label: { vi: 'Mẫu Vật Thể Tĩnh / Cây Cối (Prop Static)', en: 'Static / Foliage Prop Template' },
    desc: {
      vi: 'Gồm Root, Base_Mesh, Top_Canopy, socket VFX_Origin và 1 clip mẫu "idle". Phù hợp cho cây, đá, bụi rậm, tượng.',
      en: 'Includes Root, Base_Mesh, Top_Canopy, VFX_Origin socket, and sample "idle" clip.',
    },
  },
  prop_interactive: {
    filename: 'lumina_prop_interactive_template.gltf',
    label: { vi: 'Mẫu Vật Thể Tương Tác + Animation (Interactive Prop)', en: 'Interactive Animated Prop Template' },
    desc: {
      vi: 'Gồm Root, Body, Moving_Part, sockets VFX_Origin & Interact_Socket cùng 3 animation mẫu: "idle", "trigger_activate", "harvest_shake".',
      en: 'Includes Root, Body, Moving_Part, VFX_Origin & Interact_Socket, plus 3 sample clips: "idle", "trigger_activate", "harvest_shake".',
    },
  },
  prop_shop_station: {
    filename: 'lumina_prop_shop_station_template.gltf',
    label: { vi: 'Mẫu Trạm Mua Bán / Bàn Rèn (Shop / Forge)', en: 'Shop / Forge Station Template' },
    desc: {
      vi: 'Gồm Root, Base_Stand, Emblem_Float, sockets Interact_Socket & VFX_Origin cùng 2 animation mẫu: "idle", "interact" và metadata VFX.',
      en: 'Includes Root, Base_Stand, Emblem_Float, Interact_Socket & VFX_Origin, 2 sample clips, and VFX metadata.',
    },
  },
  prop_player_vfx: {
    filename: 'lumina_prop_player_vfx_template.gltf',
    label: { vi: 'Mẫu Vật Thể + Hiệu Ứng Tự Thân & Lên Player (VFX Prop)', en: 'Ambient & Player VFX Prop Template' },
    desc: {
      vi: 'Gồm Root, Body, Aura_Emitter, sockets VFX_Origin & PlayerVFX_Socket, 3 clip mẫu và sẵn extras.luminaAssetVfx + extras.luminaPlayerEffect (upload .glb là tự apply ngay!).',
      en: 'Includes Root, Body, Aura_Emitter, VFX_Origin & PlayerVFX_Socket, 3 sample clips, and embedded extras.luminaAssetVfx + extras.luminaPlayerEffect for instant auto-apply on upload.',
    },
  },
  humanoid_player: {
    filename: 'lumina_humanoid_player_template.gltf',
    label: { vi: 'Mẫu Nhân Vật Chuẩn 14 Khớp (Blender HumanoidRig — Idle/Walk/Run/Skill)', en: 'Canonical 14-Joint Blender HumanoidRig Template' },
    desc: {
      vi: 'File mẫu xuất từ Blender với hệ 14 khớp giải phẫu: PlayerRoot → Body → [Chest → (Head, Arm_L → Forearm_L, Arm_R → Forearm_R → Weapon, Cloak, VFX_Origin), Leg_L → Shin_L, Leg_R → Shin_R] kèm 10 clip mượt 30 FPS (tương thích ngược với model 7-node cũ).',
      en: 'Blender-authored 14-joint anatomical rig: PlayerRoot → Body → [Chest → (Head, Arm_L → Forearm_L, Arm_R → Forearm_R → Weapon, Cloak, VFX_Origin), Leg_L → Shin_L, Leg_R → Shin_R] with 10 smooth 30 FPS clips (backward-compatible with legacy 7-node models).',
    },
  },
  character_hero: {
    filename: 'lumina_character_hero_template.gltf',
    label: {
      vi: 'Mẫu Nhân Vật 14 Khớp + 4 Kỹ Năng + Vùng Sát Thương (Blender .glTF)',
      en: 'Blender 14-Joint Character Hero 4-Skill Template (DMG_ZONE_* + extras)',
    },
    desc: {
      vi: 'File mẫu v3 xuất trực tiếp từ Blender: hệ 14 khớp đầy đủ (Body → Chest → Head, Arm_L/R → Forearm_L/R → Weapon, Cloak, Leg_L/R → Shin_L/R, VFX_Origin) + 4 node đánh dấu vùng gây sát thương (DMG_ZONE_Skill1..4) + 10 animation mượt 30 FPS (idle, walk, run, dodge, hurt, death, Skill_1..4) + extras.luminaCharacterSkills. Upload .glb lên /admin là tự nhận diện & apply ngay!',
      en: 'v3 Blender-authored character template: full 14-joint anatomical rig (Body → Chest → Head, Arm_L/R → Forearm_L/R → Weapon, Cloak, Leg_L/R → Shin_L/R, VFX_Origin) + 4 Damage Zone marker nodes (DMG_ZONE_Skill1..4) + 10 smooth 30 FPS clips (idle, walk, run, dodge, hurt, death, Skill_1..4) + extras.luminaCharacterSkills.',
    },
  },
  npc_character: {
    filename: 'lumina_npc_template.gltf',
    label: {
      vi: 'Mẫu NPC Chuẩn 12 Khớp + 6 Animation (Blender .glTF)',
      en: 'Blender 12-Joint NPC Template (idle/walk/talk/greet/trade/work)',
    },
    desc: {
      vi: 'File mẫu NPC xuất từ Blender (1 unit = 1m, +Z forward, Y = 0) với 6 clip NLA (idle, walk, talk, greet, trade, work) sẵn sàng upload vào tab NPC.',
      en: 'Blender-authored NPC template (1 unit = 1m, +Z forward, Y = 0) with 6 NLA clips (idle, walk, talk, greet, trade, work) ready for the NPC library.',
    },
  },
  weapon_melee: {
    filename: 'lumina_weapon_melee_template.gltf',
    label: { vi: 'Mẫu Vũ Khí Cận Chiến (WeaponRig — Kiếm / Đại Kiếm / Thương)', en: 'Melee Weapon Template' },
    desc: {
      vi: 'Gồm WeaponRoot → Grip_Socket → Blade_Mesh + VFX_Origin kèm 3 clip mẫu: idle_drop, equip_swing, skill_active.',
      en: 'Includes WeaponRoot → Grip_Socket → Blade_Mesh + VFX_Origin with 3 sample clips: idle_drop, equip_swing, skill_active.',
    },
  },
  weapon_ranged: {
    filename: 'lumina_weapon_ranged_template.gltf',
    label: { vi: 'Mẫu Vũ Khí Tầm Xa (WeaponRig — Cung / Trượng)', en: 'Ranged Weapon Template' },
    desc: {
      vi: 'Gồm WeaponRoot → Grip_Socket → Bow_Frame + String_Pull + VFX_Origin kèm 3 clip mẫu: idle_drop, bow_draw, bow_release.',
      en: 'Includes WeaponRoot → Grip_Socket → Bow_Frame + String_Pull + VFX_Origin with 3 sample clips: idle_drop, bow_draw, bow_release.',
    },
  },
  item_consumable: {
    filename: 'lumina_item_consumable_template.gltf',
    label: { vi: 'Mẫu Bình Máu / Thể Lực / Đá Mài (ItemRig — Consumable)', en: 'Consumable / Repair Item Template' },
    desc: {
      vi: 'Gồm ItemRoot → Bottle_Body → Liquid_Core + VFX_Origin kèm 2 clip mẫu: idle_drop, use_drink.',
      en: 'Includes ItemRoot → Bottle_Body → Liquid_Core + VFX_Origin with 2 sample clips: idle_drop, use_drink.',
    },
  },
  item_tactical: {
    filename: 'lumina_item_tactical_template.gltf',
    label: { vi: 'Mẫu Đuốc / Bom Khói / Bẫy (ItemRig — Tactical)', en: 'Torch / Tactical Item Template' },
    desc: {
      vi: 'Gồm ItemRoot → Prop_Body + Fuse_Socket + VFX_Origin kèm 2 clip mẫu: idle_drop, throw_activate.',
      en: 'Includes ItemRoot → Prop_Body + Fuse_Socket + VFX_Origin with 2 sample clips: idle_drop, throw_activate.',
    },
  },
  currency_mana_stone: {
    filename: 'lumina_currency_mana_stone_template.gltf',
    label: { vi: 'Mẫu Tiền Tệ, Ma Thạch & Đá Cường Hóa (CrystalRig)', en: 'Currency, Mana Stone & Enhancement Stone Template' },
    desc: {
      vi: 'Gồm CrystalRoot → Crystal_Core → Halo_Ring + VFX_Origin (đặt đáy tại Y=0) kèm 2 clip mẫu: drop_bounce, idle_spin. Dùng cho Tiền tệ, Ma Thạch và Đá Cường Hóa.',
      en: 'Includes CrystalRoot → Crystal_Core → Halo_Ring + VFX_Origin (resting at Y=0) with 2 sample clips: drop_bounce, idle_spin. Used for Currencies, Mana Stones, and Enhancement Stones.',
    },
  },
  creature_melee: {
    filename: 'lumina_creature_melee_template.gltf',
    label: { vi: 'Mẫu Quái Cận Chiến (CreatureRig — Melee)', en: 'Melee Creature Rig Template' },
    desc: {
      vi: 'Gồm CreatureRoot → Body → (Head, Jaw_Socket, VFX_Origin, Head_Top) kèm 3 animation mẫu: "idle", "walk", "attack". Chuẩn 1 unit = 1m, +Z forward, Y = 0.',
      en: 'Includes CreatureRoot → Body → (Head, Jaw_Socket, VFX_Origin, Head_Top) with 3 sample clips: "idle", "walk", "attack".',
    },
  },
  creature_ranged: {
    filename: 'lumina_creature_ranged_template.gltf',
    label: { vi: 'Mẫu Quái Tầm Xa / Bay Lơ Lửng (CreatureRig — Caster)', en: 'Ranged Floating Creature Template' },
    desc: {
      vi: 'Gồm CreatureRoot → Core_Float, Wisp_Rocks, sockets Attack_Origin & VFX_Origin kèm 3 animation mẫu: "idle", "cast", "death".',
      en: 'Includes CreatureRoot → Core_Float, Wisp_Rocks, Attack_Origin & VFX_Origin sockets, plus 3 sample clips: "idle", "cast", "death".',
    },
  },
  creature_amphibious: {
    filename: 'lumina_creature_amphibious_template.gltf',
    label: { vi: 'Mẫu Quái Dưới Nước / Lưỡng Cư (CreatureRig — Swim + Walk)', en: 'Aquatic / Amphibious Creature Rig Template' },
    desc: {
      vi: 'Gồm CreatureRoot → Body → (Head, Tail_Fin, VFX_Origin, Head_Top) kèm 5 animation mẫu: "idle", "walk", "swim", "attack", "death" và extras.luminaCreatureFormat (habitat: LAND / WATER / AMPHIBIOUS).',
      en: 'Includes CreatureRoot → Body → (Head, Tail_Fin, VFX_Origin, Head_Top) with 5 sample clips: "idle", "walk", "swim", "attack", "death" and extras.luminaCreatureFormat.',
    },
  },
  boss_titan: {
    filename: 'lumina_boss_titan_template.gltf',
    label: { vi: 'Mẫu Boss Khổng Lồ (BossRig — Arm_L/R + Core + Skill Nhúng)', en: 'Boss Titan Rig Template (with Embedded Skills)' },
    desc: {
      vi: 'Gồm BossRoot → Body → (Boss_Core, Boss_Arm_L, Boss_Arm_R, VFX_Origin, Head_Top) kèm 6 animation mẫu (idle, walk, Skill_Slam, Skill_Nova, Skill_Sweep, enrage) và sẵn extras.luminaBossSkills (upload .glb là Boss tự có bộ chiêu).',
      en: 'Includes BossRoot → Body → (Boss_Core, Boss_Arm_L, Boss_Arm_R, VFX_Origin, Head_Top) with 6 sample clips (idle, walk, Skill_Slam, Skill_Nova, Skill_Sweep, enrage) and embedded extras.luminaBossSkills.',
    },
  },
  weather_particle: {
    filename: 'lumina_weather_particle_template.gltf',
    label: { vi: 'Mẫu Hạt Thời Tiết 3D (Tuyết / Mưa / Cát / Hoa / Lá)', en: '3D Weather Particle Template' },
    desc: {
      vi: 'Mesh hạt 3D chuẩn tâm (0, 0, 0), kích thước ~0.25m, tối ưu cho GPU InstancedMesh. Mở trong Blender, thay hình khối (bông tuyết, giọt mưa, cánh hoa...) và xuất .glb.',
      en: 'Centered 3D particle mesh (~0.25m) optimized for GPU InstancedMesh. Import into Blender, customize silhouette, and export .glb.',
    },
  },
  weather_footprint: {
    filename: 'lumina_weather_footprint_template.gltf',
    label: { vi: 'Mẫu Dấu Chân Thời Tiết 3D (Tuyết / Cát / Bùn Ướt)', en: '3D Weather Footprint Template' },
    desc: {
      vi: 'Mesh dấu chân phẳng đặt sát mặt đất (Y = 0.015m), mũi bàn chân hướng về +Z. Dùng cho hệ thống dấu chân mờ dần theo thời gian.',
      en: 'Flat ground footprint mesh at Y = 0.015m with toe facing +Z for the fading footprint trail system.',
    },
  },
};

export function generateGltfTemplate(presetKey) {
  const key = presetKey in GLTF_TEMPLATE_PRESETS ? presetKey : 'prop_interactive';
  if (key.startsWith('terrain_')) return generateTerrainTemplate(key);
  const b = new GltfBuilder();

  if (key === 'weather_particle' || key === 'weather_footprint') {
    const isFootprint = key === 'weather_footprint';
    const materials = [
      {
        name: isFootprint ? 'Mat_Weather_Footprint' : 'Mat_Weather_Particle',
        pbrMetallicRoughness: {
          baseColorFactor: isFootprint ? [0.58, 0.70, 0.79, 0.85] : [0.92, 0.97, 1.0, 1.0],
          metallicFactor: 0.0,
          roughnessFactor: isFootprint ? 0.82 : 0.3,
        },
        alphaMode: isFootprint ? 'BLEND' : 'OPAQUE',
        doubleSided: true,
      },
    ];
    const geo = isFootprint
      ? buildBoxGeometry(0.13, 0.004, 0.022, 0.24)
      : buildBoxGeometry(0.12, -0.12, 0.12, 0.03);
    const mesh = b.addMesh(geo, 0, isFootprint ? 'Weather_Footprint_Mesh' : 'Weather_Particle_Mesh');
    const buf = b.toBase64Uri();
    const gltfDoc = {
      asset: {
        version: '2.0',
        generator: 'Lumina Open World glTF 2.0 Weather Template Generator',
        extras: {
          luminaWeatherTemplate: key,
          guide: isFootprint
            ? 'Keep mesh flat near Y=0.01..0.02m, toe facing +Z, <= 300 triangles.'
            : 'Center mesh at (0,0,0), radius ~0.15-0.25m, <= 200 triangles for 60 FPS GPU instancing.',
        },
      },
      scene: 0,
      scenes: [{ name: 'Scene', nodes: [0] }],
      nodes: [{ name: isFootprint ? 'Weather_Footprint' : 'Weather_Particle', mesh: 0 }],
      meshes: [mesh],
      materials,
      buffers: [{ uri: buf.uri, byteLength: buf.byteLength }],
      bufferViews: b.bufferViews,
      accessors: b.accessors,
    };
    return {
      filename: GLTF_TEMPLATE_PRESETS[key].filename,
      json: JSON.stringify(gltfDoc, null, 2),
    };
  }

  if (
    key === 'creature_melee' ||
    key === 'creature_ranged' ||
    key === 'creature_amphibious' ||
    key === 'boss_titan'
  ) {
    const isBoss = key === 'boss_titan';
    const isRanged = key === 'creature_ranged';
    const isAmphibious = key === 'creature_amphibious';
    const scaleF = isBoss ? 2.1 : 1.0;
    const materials = [
      {
        name: isBoss ? 'Mat_Boss_Bark' : isRanged ? 'Mat_Wisp_Stone' : 'Mat_Creature_Body',
        pbrMetallicRoughness: {
          baseColorFactor: isBoss ? [0.28, 0.22, 0.18, 1] : isRanged ? [0.24, 0.34, 0.48, 1] : [0.32, 0.18, 0.44, 1],
          metallicFactor: 0.12,
          roughnessFactor: 0.72,
        },
      },
      {
        name: isBoss ? 'Boss_Core' : isRanged ? 'Wisp_Core' : 'Mat_Creature_Accent',
        pbrMetallicRoughness: {
          baseColorFactor: isBoss ? [0.95, 0.25, 0.25, 1] : isRanged ? [0.22, 0.74, 0.97, 1] : [0.66, 0.33, 0.97, 1],
          metallicFactor: 0.2,
          roughnessFactor: 0.3,
        },
        emissiveFactor: isBoss ? [0.6, 0.12, 0.12] : isRanged ? [0.1, 0.45, 0.7] : [0.25, 0.08, 0.45],
      },
    ];

    const bodyMesh = b.addMesh(buildBoxGeometry(0.42 * scaleF, 0, 0.95 * scaleF, 0.46 * scaleF), 0, 'Body_Mesh');
    const coreMesh = b.addMesh(buildBoxGeometry(0.22 * scaleF, 0, 0.45 * scaleF, 0.22 * scaleF), 1, 'Core_Mesh');
    const armMesh = b.addMesh(buildBoxGeometry(0.18 * scaleF, -0.8 * scaleF, 0.1 * scaleF, 0.18 * scaleF), 0, 'Arm_Mesh');
    const meshes = [bodyMesh, coreMesh, armMesh];

    const bossExtras = isBoss
      ? {
          luminaBossSkillsDoc: {
            vi: "Mỗi phần tử là 1 kỹ năng Boss. Trường bỏ trống sẽ lấy mặc định theo deliveryType. 'clip' phải trùng tên Animation trong file. Xóa toàn bộ luminaBossSkills để engine tự suy ra chiêu từ tên clip có tiền tố Skill_.",
            en: "Each entry is one Boss skill. Omitted fields fall back to deliveryType defaults. 'clip' must match an Animation name in this file. Remove luminaBossSkills entirely to auto-infer skills from Skill_-prefixed clip names.",
            deliveryTypes: [
              'AOE_CIRCLE',
              'PROJECTILE_FAN',
              'PROJECTILE_RING',
              'PARABOLIC_HAZARD',
              'CONE_CLEAVE',
              'DASH_CHARGE',
              'SUMMON_MINIONS',
            ],
            clipNamingExamples: ['Skill_Slam', 'Skill_Nova', 'Skill_CONE_CLEAVE_FrostBreath', 'Skill_Dash'],
          },
          luminaBossSkills: [
            {
              slug: 'titan_slam',
              deliveryType: 'AOE_CIRCLE',
              element: 'NATURE',
              clip: 'Skill_Slam',
              name: { vi: 'Đập Đất Titan', en: 'Titan Slam' },
              description: {
                vi: 'Cảnh báo vòng tròn rồi giáng xuống đất gây sát thương diện rộng.',
                en: 'Telegraphs a ground circle then slams down for heavy AoE damage.',
              },
              targeting: { minRange: 0, maxRange: 8.5, aimMode: 'TARGET_POS' },
              timing: { telegraphSec: 0.9, cooldownSec: 5, recoverySec: 1.0 },
              telegraph: { shape: 'CIRCLE', radius: 4.0, colorHex: '#ef4444', cameraShake: 0.55 },
              payload: { damageMult: 1.2, knockback: 1.6 },
              presentation: { soundKey: 'BOSS_SLAM', vfxColorHex: '#ff595e' },
              phase2Override: { radius: 4.6, damageMult: 1.35, cooldownMult: 0.85 },
              slot: { enabledPhases: [1, 2, 3, 4], weight: 120, priority: 1 },
            },
            {
              slug: 'titan_core_nova',
              deliveryType: 'PROJECTILE_RING',
              element: 'ARCANE',
              clip: 'Skill_Nova',
              name: { vi: 'Vòng Lõi Bùng Nổ', en: 'Core Nova' },
              timing: { telegraphSec: 0.7, cooldownSec: 7 },
              payload: {
                damageMult: 0.85,
                projectileKind: 'BLIGHT_ORB',
                projectileCount: 10,
                projectileSpeed: 10,
              },
              phase2Override: { projectileCount: 14 },
              slot: { enabledPhases: [2, 3, 4], weight: 90, priority: 2 },
            },
            {
              slug: 'titan_arm_sweep',
              deliveryType: 'CONE_CLEAVE',
              clip: 'Skill_Sweep',
              name: { vi: 'Quét Tay Khổng Lồ', en: 'Titan Arm Sweep' },
              targeting: { maxRange: 6.5 },
              telegraph: { shape: 'CONE', radius: 6.0, angleDeg: 100, colorHex: '#38bdf8' },
              payload: { damageMult: 1.0, knockback: 2.2 },
              slot: { weight: 100 },
            },
          ],
        }
      : undefined;

    const creatureFormatExtras = {
      luminaCreatureFormat: {
        version: '2.3',
        units: '1 unit = 1m, +Z forward, Y = 0 ground/waterline',
        axisConvention: 'glTF/Three.js +Z forward (in Blender with export_yup=True, build Head toward -Y and Tail toward +Y)',
        habitats: ['LAND', 'WATER', 'AMPHIBIOUS'],
        recommendedHabitat: isAmphibious ? 'AMPHIBIOUS' : 'LAND',
        clipConventions: {
          idle: 'Required — breathing / standing loop',
          walk: 'Required for LAND & AMPHIBIOUS — ground locomotion loop',
          swim: 'Required for WATER & AMPHIBIOUS — swimming loop played automatically in water',
          attack: 'Combat strike / bite / cast clip',
          hurt: 'Optional — brief flinch on damage',
          death: 'Optional — defeat animation',
        },
      },
    };

    const nodes = isBoss
      ? [
          { name: 'BossRoot', children: [1, 5, 6], extras: { ...creatureFormatExtras, ...bossExtras } },
          { name: 'Body', translation: [0, 0, 0], mesh: 0, children: [2, 3, 4] },
          { name: 'Boss_Core', translation: [0, 1.15, 0.52], mesh: 1 },
          { name: 'Boss_Arm_L', translation: [1.18, 1.85, 0], mesh: 2 },
          { name: 'Boss_Arm_R', translation: [-1.18, 1.85, 0], mesh: 2 },
          { name: 'VFX_Origin', translation: [0, 1.4, 0] },
          { name: 'Head_Top', translation: [0, 4.3, 0] },
        ]
      : isRanged
        ? [
            { name: 'CreatureRoot', children: [1, 3, 4], extras: creatureFormatExtras },
            { name: 'Core_Float', translation: [0, 0.75, 0], mesh: 1, children: [2] },
            { name: 'Wisp_Rocks', translation: [0, 0, 0], mesh: 0 },
            { name: 'Attack_Origin', translation: [0, 1.1, 0.65] },
            { name: 'VFX_Origin', translation: [0, 1.0, 0] },
          ]
        : isAmphibious
          ? [
              { name: 'CreatureRoot', children: [1, 4, 5], extras: creatureFormatExtras },
              { name: 'Body', translation: [0, 0, 0], mesh: 0, children: [2, 3] },
              { name: 'Head', translation: [0, 0.48, 0.58], mesh: 1 },
              { name: 'Tail_Fin', translation: [0, 0.35, -0.62], mesh: 2 },
              { name: 'VFX_Origin', translation: [0, 0.55, 0] },
              { name: 'Head_Top', translation: [0, 1.25, 0] },
            ]
          : [
              { name: 'CreatureRoot', children: [1, 3, 4], extras: creatureFormatExtras },
              { name: 'Body', translation: [0, 0, 0], mesh: 0, children: [2] },
              { name: 'Head', translation: [0, 0.65, 0.42], mesh: 1 },
              { name: 'VFX_Origin', translation: [0, 0.6, 0] },
              { name: 'Head_Top', translation: [0, 1.45, 0] },
            ];

    const anims = [];
    // idle
    const tIdle = b.addFloatAccessor([0, 1.0, 2.0], 'SCALAR', [0], [2.0]);
    const pIdle = b.addFloatAccessor(
      isRanged ? [0, 0.75, 0, 0, 0.98, 0, 0, 0.75, 0] : [0, 0, 0, 0, 0.1 * scaleF, 0, 0, 0, 0],
      'VEC3'
    );
    anims.push({
      name: 'idle',
      samplers: [{ input: tIdle, output: pIdle, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: 1, path: 'translation' } }],
    });

    // walk / cast
    const tWalk = b.addFloatAccessor([0, 0.35, 0.7], 'SCALAR', [0], [0.7]);
    const sWalk = b.addFloatAccessor([1, 1, 1, 1.08, 0.92, 1.08, 1, 1, 1], 'VEC3');
    anims.push({
      name: isRanged ? 'cast' : 'walk',
      samplers: [{ input: tWalk, output: sWalk, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: 1, path: 'scale' } }],
    });

    // attack / Skill_Slam
    const tAtk = b.addFloatAccessor([0, 0.22, 0.45, 0.75], 'SCALAR', [0], [0.75]);
    const qAtk = b.addFloatAccessor(
      [0, 0, 0, 1, -0.32, 0, 0, 0.947, 0.38, 0, 0, 0.925, 0, 0, 0, 1],
      'VEC4'
    );
    anims.push({
      name: isBoss ? 'Skill_Slam' : 'attack',
      samplers: [{ input: tAtk, output: qAtk, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: isBoss ? 3 : 1, path: 'rotation' } }],
    });

    if (isBoss) {
      const tNova = b.addFloatAccessor([0, 0.35, 0.7, 1.05], 'SCALAR', [0], [1.05]);
      const qNova = b.addFloatAccessor(
        [0, 0, 0, 1, 0, 0.707, 0, 0.707, 0, 1, 0, 0, 0, 0, 0, 1],
        'VEC4'
      );
      anims.push({
        name: 'Skill_Nova',
        samplers: [{ input: tNova, output: qNova, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 2, path: 'rotation' } }],
      });

      const tSweep = b.addFloatAccessor([0, 0.3, 0.65, 1.0], 'SCALAR', [0], [1.0]);
      const qSweep = b.addFloatAccessor(
        [0, 0, 0, 1, 0, -0.48, 0, 0.877, 0, 0.56, 0, 0.828, 0, 0, 0, 1],
        'VEC4'
      );
      anims.push({
        name: 'Skill_Sweep',
        samplers: [{ input: tSweep, output: qSweep, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 4, path: 'rotation' } }],
      });

      const tEnr = b.addFloatAccessor([0, 0.4, 0.8], 'SCALAR', [0], [0.8]);
      const sEnr = b.addFloatAccessor([1, 1, 1, 1.15, 1.15, 1.15, 1, 1, 1], 'VEC3');
      anims.push({
        name: 'enrage',
        samplers: [{ input: tEnr, output: sEnr, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 1, path: 'scale' } }],
      });
    } else if (isAmphibious) {
      // swim (side-to-side undulating tail stroke + gentle body yaw)
      const tSwim = b.addFloatAccessor([0, 0.3, 0.6, 0.9, 1.2], 'SCALAR', [0], [1.2]);
      const qTail = b.addFloatAccessor(
        [
          0, 0, 0, 1,
          0, 0.259, 0, 0.966,
          0, 0, 0, 1,
          0, -0.259, 0, 0.966,
          0, 0, 0, 1,
        ],
        'VEC4'
      );
      const qBodySwim = b.addFloatAccessor(
        [
          0, 0, 0, 1,
          0, -0.07, 0, 0.9975,
          0, 0, 0, 1,
          0, 0.07, 0, 0.9975,
          0, 0, 0, 1,
        ],
        'VEC4'
      );
      anims.push({
        name: 'swim',
        samplers: [
          { input: tSwim, output: qTail, interpolation: 'LINEAR' },
          { input: tSwim, output: qBodySwim, interpolation: 'LINEAR' },
        ],
        channels: [
          { sampler: 0, target: { node: 3, path: 'rotation' } },
          { sampler: 1, target: { node: 1, path: 'rotation' } },
        ],
      });

      const tDeath = b.addFloatAccessor([0, 0.6], 'SCALAR', [0], [0.6]);
      const sDeath = b.addFloatAccessor([1, 1, 1, 0.08, 0.08, 0.08], 'VEC3');
      anims.push({
        name: 'death',
        samplers: [{ input: tDeath, output: sDeath, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 1, path: 'scale' } }],
      });
    } else if (isRanged) {
      const tDeath = b.addFloatAccessor([0, 0.6], 'SCALAR', [0], [0.6]);
      const sDeath = b.addFloatAccessor([1, 1, 1, 0.05, 0.05, 0.05], 'VEC3');
      anims.push({
        name: 'death',
        samplers: [{ input: tDeath, output: sDeath, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 1, path: 'scale' } }],
      });
    }

    const bufferInfo = b.toBase64Uri();
    const gltfDoc = {
      asset: {
        version: '2.0',
        generator: 'Lumina Creature & Boss Rig Template Generator v1.0',
        copyright: "Lumina: Meadow's Edge (1 unit = 1m, +Z forward, Y = 0 ground)",
      },
      scene: 0,
      scenes: [{ name: 'Lumina_Creature_Template', nodes: [0] }],
      nodes,
      meshes,
      materials,
      animations: anims,
      buffers: [bufferInfo],
      bufferViews: b.bufferViews,
      accessors: b.accessors,
    };
    return {
      filename: GLTF_TEMPLATE_PRESETS[key].filename,
      json: JSON.stringify(gltfDoc, null, 2),
    };
  }

  if (key === 'npc_character') {
    try {
      if (fs.existsSync(BLENDER_NPC_TEMPLATE_PATH)) {
        return {
          filename: GLTF_TEMPLATE_PRESETS[key].filename,
          json: fs.readFileSync(BLENDER_NPC_TEMPLATE_PATH, 'utf8'),
        };
      }
    } catch {
      // Fall through
    }
  }

  if (key === 'humanoid_player' || key === 'character_hero') {
    // Prefer the canonical Blender-authored 14-joint anatomical .gltf template if present
    try {
      if (fs.existsSync(BLENDER_HERO_TEMPLATE_PATH)) {
        const rawJson = fs.readFileSync(BLENDER_HERO_TEMPLATE_PATH, 'utf8');
        return {
          filename: GLTF_TEMPLATE_PRESETS[key].filename,
          json: rawJson,
        };
      }
    } catch {
      // Fall through to procedural fallback below
    }
    const isHeroTemplate = key === 'character_hero';
    const materials = [
      {
        name: 'Mat_Cloak_Crimson',
        pbrMetallicRoughness: { baseColorFactor: [0.76, 0.16, 0.14, 1], metallicFactor: 0.05, roughnessFactor: 0.72 },
      },
      {
        name: 'Mat_Armor_Leather',
        pbrMetallicRoughness: { baseColorFactor: [0.24, 0.18, 0.15, 1], metallicFactor: 0.1, roughnessFactor: 0.8 },
      },
      {
        name: 'Mat_Sword_Silver',
        pbrMetallicRoughness: { baseColorFactor: [0.85, 0.88, 0.92, 1], metallicFactor: 0.75, roughnessFactor: 0.25 },
      },
    ];
    // Meshes positioned relative to their joint pivots (matching blender_build_player_articulated.py)
    const bodyMesh = b.addMesh(buildBoxGeometry(0.22, 0.0, 0.66, 0.15), 0, 'Body_Mesh');
    const headMesh = b.addMesh(buildBoxGeometry(0.16, 0.0, 0.34, 0.16), 0, 'Head_Mesh');
    const armMesh = b.addMesh(buildBoxGeometry(0.075, -0.48, 0.04, 0.075), 0, 'Arm_Mesh');
    const legMesh = b.addMesh(buildBoxGeometry(0.08, -0.56, 0.02, 0.095), 1, 'Leg_Mesh');
    const swordMesh = b.addMesh(buildBoxGeometry(0.03, -0.05, 0.82, 0.02), 2, 'Weapon_Mesh');
    const meshes = [bodyMesh, headMesh, armMesh, legMesh, swordMesh];

    // Node indices:
    // 0: PlayerRoot -> [1]
    // 1: Body (hip center Y = 0.56) -> [2:Head, 3:Arm_L, 4:Arm_R, 6:Leg_L, 7:Leg_R]
    // 4: Arm_R -> [5:Weapon]
    const heroDamageZoneNodes = isHeroTemplate
      ? [
          {
            name: 'VFX_Origin',
            translation: [0, 0.95, 0],
          },
          {
            name: 'DMG_ZONE_Skill1',
            translation: [0, 0.9, 2.1],
            scale: [2.2, 1.0, 4.4],
            extras: {
              luminaDamageZone: {
                skillSlot: 1,
                shape: 'BOX',
                width: 2.2,
                length: 4.4,
                radius: 2.2,
                offsetX: 0,
                offsetY: 0.9,
                offsetZ: 2.1,
                hitTimeSec: 0.28,
                damageMult: 1.45,
                knockback: 2.5,
                staminaCost: 22,
                cooldownSec: 4.0,
                vfxColorHex: '#38bdf8',
              },
            },
          },
          {
            name: 'DMG_ZONE_Skill2',
            translation: [0, 0.85, 0],
            scale: [3.4, 1.0, 3.4],
            extras: {
              luminaDamageZone: {
                skillSlot: 2,
                shape: 'CIRCLE',
                radius: 3.4,
                offsetX: 0,
                offsetY: 0.85,
                offsetZ: 0,
                hitTimeSec: 0.34,
                damageMult: 1.65,
                knockback: 3.2,
                staminaCost: 28,
                cooldownSec: 6.0,
                vfxColorHex: '#f59e0b',
              },
            },
          },
          {
            name: 'DMG_ZONE_Skill3',
            translation: [0, 0.9, 0.4],
            scale: [5.0, 1.0, 5.0],
            extras: {
              luminaDamageZone: {
                skillSlot: 3,
                shape: 'CONE',
                radius: 5.0,
                angleDeg: 95,
                offsetX: 0,
                offsetY: 0.9,
                offsetZ: 0.4,
                hitTimeSec: 0.36,
                damageMult: 1.75,
                knockback: 3.5,
                staminaCost: 26,
                cooldownSec: 5.5,
                vfxColorHex: '#fbbf24',
              },
            },
          },
          {
            name: 'DMG_ZONE_Skill4',
            translation: [0, 0.3, 1.2],
            scale: [4.2, 1.0, 4.2],
            extras: {
              luminaDamageZone: {
                skillSlot: 4,
                shape: 'RING',
                innerRadius: 0.6,
                radius: 4.2,
                offsetX: 0,
                offsetY: 0.3,
                offsetZ: 1.2,
                hitTimeSec: 0.42,
                damageMult: 2.1,
                knockback: 4.4,
                staminaCost: 34,
                cooldownSec: 9.5,
                vfxColorHex: '#f97316',
              },
            },
          },
        ]
      : [];

    const heroSkillsExtras = isHeroTemplate
      ? {
          luminaCharacterSkillsDoc: {
            vi: 'File mẫu v2 hỗ trợ Kỹ Năng Đa Hiệu Ứng (effects[]). Đặt các node Empty tên DMG_ZONE_Skill1..4 (kèm custom property luminaDamageZone) để đánh dấu vùng trong Blender. 1 skill có thể chứa 1..6 hiệu ứng với effectType: INSTANT_DAMAGE | PERSISTENT_DOT | SLOW_ZONE | STUN_ROOT | HEAL_ZONE | BUFF_ZONE | DEBUFF_VULNERABLE | KNOCKBACK_PULL; targetTeam: ENEMY | ALLY | SELF | ALL; BUFF_ZONE hỗ trợ chọn động buffStats: [SPEED, ATK, DAMAGE_REDUCTION, STAMINA_REGEN] hoặc ALL. Clip Skill_1..4 tự liên kết khi upload lên /admin.',
            en: 'v2 Multi-Effect Character Template (effects[]). Place Empty nodes named DMG_ZONE_Skill1..4 (with custom property luminaDamageZone) in Blender. Each skill supports 1..6 effects with effectType: INSTANT_DAMAGE | PERSISTENT_DOT | SLOW_ZONE | STUN_ROOT | HEAL_ZONE | BUFF_ZONE | DEBUFF_VULNERABLE | KNOCKBACK_PULL; targetTeam: ENEMY | ALLY | SELF | ALL; BUFF_ZONE supports dynamic buffStats: [SPEED, ATK, DAMAGE_REDUCTION, STAMINA_REGEN] or ALL. Clips Skill_1..4 auto-bind on /admin upload.',
            shapes: ['CIRCLE', 'CONE', 'BOX', 'RING', 'PROJECTILE', 'SELF_BUFF'],
            effectTypes: [
              'INSTANT_DAMAGE',
              'PERSISTENT_DOT',
              'SLOW_ZONE',
              'STUN_ROOT',
              'HEAL_ZONE',
              'BUFF_ZONE',
              'DEBUFF_VULNERABLE',
              'KNOCKBACK_PULL',
            ],
            targetTeams: ['ENEMY', 'ALLY', 'SELF', 'ALL'],
            buffStats: ['SPEED', 'ATK', 'DAMAGE_REDUCTION', 'STAMINA_REGEN'],
            vfxStyles: [
              'AUTO',
              'FROST_FIELD',
              'POISON_CLOUD',
              'FLAME_GROUND',
              'HEAL_SANCTUARY',
              'BUFF_BANNER',
              'VORTEX_WELL',
              'SHOCKWAVE',
              'CURSE_SIGIL',
            ],
          },
          luminaCharacterSkills: [
            {
              slot: 1,
              slug: 'hero_skill_1',
              name: { vi: 'Kỹ Năng 1 · Xung Kích Băng', en: 'Skill 1 · Frost Lunge' },
              description: {
                vi: 'Lướt thẳng gây sát thương đường thẳng và làm chậm kẻ địch trúng đòn.',
                en: 'Dash forward dealing line damage and slowing struck enemies.',
              },
              clip: 'Skill_1',
              staminaCost: 22,
              cooldownSec: 4.0,
              castTimeSec: 0.65,
              dashDistance: 4.0,
              vfxColorHex: '#38bdf8',
              effects: [
                {
                  id: 'tpl_s1_dmg',
                  effectType: 'INSTANT_DAMAGE',
                  targetTeam: 'ENEMY',
                  shape: 'BOX',
                  width: 2.2,
                  length: 4.2,
                  radius: 2.2,
                  offsetZ: 2.0,
                  delaySec: 0.25,
                  durationSec: 0,
                  damageMult: 1.45,
                  knockback: 2.4,
                  vfxStyle: 'SHOCKWAVE',
                },
                {
                  id: 'tpl_s1_slow',
                  effectType: 'SLOW_ZONE',
                  targetTeam: 'ENEMY',
                  shape: 'BOX',
                  width: 2.4,
                  length: 4.2,
                  radius: 2.4,
                  offsetZ: 2.0,
                  delaySec: 0.28,
                  durationSec: 0,
                  slowPct: 0.35,
                  statusDurationSec: 2.5,
                  vfxColorHex: '#38bdf8',
                  vfxStyle: 'FROST_FIELD',
                },
              ],
            },
            {
              slot: 2,
              slug: 'hero_skill_2',
              name: { vi: 'Kỹ Năng 2 · Xoay Vòng Phá Giáp', en: 'Skill 2 · Sundering Cyclone' },
              description: {
                vi: 'Tấn công vòng tròn xung quanh và phá giáp khiến kẻ địch chịu thêm 25% sát thương.',
                en: 'Deals circular AoE damage around the caster and applies +25% Vulnerability.',
              },
              clip: 'Skill_2',
              staminaCost: 28,
              cooldownSec: 6.0,
              castTimeSec: 0.75,
              dashDistance: 0,
              vfxColorHex: '#f59e0b',
              effects: [
                {
                  id: 'tpl_s2_dmg',
                  effectType: 'INSTANT_DAMAGE',
                  targetTeam: 'ENEMY',
                  shape: 'CIRCLE',
                  radius: 3.6,
                  delaySec: 0.28,
                  durationSec: 0,
                  damageMult: 1.65,
                  knockback: 3.2,
                  vfxStyle: 'SHOCKWAVE',
                },
                {
                  id: 'tpl_s2_vuln',
                  effectType: 'DEBUFF_VULNERABLE',
                  targetTeam: 'ENEMY',
                  shape: 'CIRCLE',
                  radius: 3.8,
                  delaySec: 0.3,
                  durationSec: 0,
                  vulnerablePct: 0.25,
                  statusDurationSec: 4.0,
                  vfxColorHex: '#ec4899',
                  vfxStyle: 'CURSE_SIGIL',
                },
              ],
            },
            {
              slot: 3,
              slug: 'hero_skill_3',
              name: { vi: 'Kỹ Năng 3 · Vùng Bão Băng Độc', en: 'Skill 3 · Frost Venom Field' },
              description: {
                vi: 'Tạo vùng băng giá 4.5s làm chậm kẻ địch và rút máu từ từ mỗi 0.75s.',
                en: 'Summon a 4.5s frost field that slows enemies and deals DoT every 0.75s.',
              },
              clip: 'Skill_3',
              staminaCost: 26,
              cooldownSec: 6.5,
              castTimeSec: 0.75,
              dashDistance: 0,
              vfxColorHex: '#22d3ee',
              effects: [
                {
                  id: 'tpl_s3_burst',
                  effectType: 'INSTANT_DAMAGE',
                  targetTeam: 'ENEMY',
                  shape: 'CONE',
                  radius: 4.5,
                  angleDeg: 100,
                  offsetZ: 0.4,
                  delaySec: 0.3,
                  durationSec: 0,
                  damageMult: 1.5,
                  knockback: 2.0,
                  vfxStyle: 'SHOCKWAVE',
                },
                {
                  id: 'tpl_s3_field',
                  effectType: 'SLOW_ZONE',
                  targetTeam: 'ENEMY',
                  shape: 'CIRCLE',
                  radius: 4.0,
                  offsetZ: 3.2,
                  delaySec: 0.35,
                  durationSec: 4.5,
                  tickIntervalSec: 0.75,
                  slowPct: 0.45,
                  damageMult: 0.4,
                  statusDurationSec: 1.5,
                  vfxColorHex: '#38bdf8',
                  vfxStyle: 'FROST_FIELD',
                },
              ],
            },
            {
              slot: 4,
              slug: 'hero_skill_4',
              name: { vi: 'Kỹ Năng 4 · Thánh Vực Chiến Kỳ', en: 'Skill 4 · Sanctuary Banner' },
              description: {
                vi: 'Kích nổ sát thương lớn, đồng thời mở vùng hồi máu & tăng tốc + ATK cho bản thân và đồng đội trong 4.5s.',
                en: 'Detonate heavy AoE damage and create a 4.5s Healing + Speed/ATK Buff zone for allies.',
              },
              clip: 'Skill_4',
              staminaCost: 34,
              cooldownSec: 9.5,
              castTimeSec: 0.85,
              dashDistance: 1.2,
              vfxColorHex: '#f97316',
              effects: [
                {
                  id: 'tpl_s4_ring',
                  effectType: 'INSTANT_DAMAGE',
                  targetTeam: 'ENEMY',
                  shape: 'RING',
                  innerRadius: 0.6,
                  radius: 4.4,
                  delaySec: 0.35,
                  durationSec: 0,
                  damageMult: 2.1,
                  knockback: 4.2,
                  vfxColorHex: '#f97316',
                  vfxStyle: 'SHOCKWAVE',
                },
                {
                  id: 'tpl_s4_heal',
                  effectType: 'HEAL_ZONE',
                  targetTeam: 'ALLY',
                  shape: 'CIRCLE',
                  radius: 4.5,
                  delaySec: 0.35,
                  durationSec: 4.5,
                  tickIntervalSec: 0.9,
                  healPct: 0.05,
                  vfxColorHex: '#22c55e',
                  vfxStyle: 'HEAL_SANCTUARY',
                },
                {
                  id: 'tpl_s4_buff',
                  effectType: 'BUFF_ZONE',
                  targetTeam: 'ALLY',
                  shape: 'CIRCLE',
                  radius: 4.5,
                  delaySec: 0.35,
                  durationSec: 4.5,
                  tickIntervalSec: 0.9,
                  buffStats: ['SPEED', 'ATK', 'DAMAGE_REDUCTION'],
                  speedMult: 1.25,
                  atkMult: 1.2,
                  damageReductionPct: 0.2,
                  statusDurationSec: 2.0,
                  vfxColorHex: '#eab308',
                  vfxStyle: 'BUFF_BANNER',
                },
              ],
            },
          ],
        }
      : undefined;

    const nodes = [
      {
        name: 'PlayerRoot',
        children: isHeroTemplate ? [1, 8, 9, 10, 11, 12] : [1],
        ...(heroSkillsExtras ? { extras: heroSkillsExtras } : {}),
      },
      { name: 'Body', translation: [0, 0.56, 0], mesh: 0, children: [2, 3, 4, 6, 7] },
      { name: 'Head', translation: [0, 0.68, 0], mesh: 1 },
      { name: 'Arm_L', translation: [0.275, 0.62, 0], mesh: 2 },
      { name: 'Arm_R', translation: [-0.275, 0.62, 0], mesh: 2, children: [5] },
      { name: 'Weapon', translation: [-0.04, -0.46, 0.02], mesh: 4 },
      { name: 'Leg_L', translation: [0.135, 0, 0], mesh: 3 },
      { name: 'Leg_R', translation: [-0.135, 0, 0], mesh: 3 },
      ...heroDamageZoneNodes,
    ];

    const tIdle = b.addFloatAccessor([0, 1.0, 2.0], 'SCALAR', [0], [2.0]);
    const pIdle = b.addFloatAccessor([0, 0.56, 0, 0, 0.59, 0, 0, 0.56, 0], 'VEC3');
    const tWalk = b.addFloatAccessor([0, 0.25, 0.5, 0.75, 1.0], 'SCALAR', [0], [1.0]);
    const qLegFwd = b.addFloatAccessor(
      [0, 0, 0, 1, 0.34, 0, 0, 0.9404, 0, 0, 0, 1, -0.34, 0, 0, 0.9404, 0, 0, 0, 1],
      'VEC4'
    );
    const qLegBack = b.addFloatAccessor(
      [0, 0, 0, 1, -0.34, 0, 0, 0.9404, 0, 0, 0, 1, 0.34, 0, 0, 0.9404, 0, 0, 0, 1],
      'VEC4'
    );
    // Sprint animation (faster 0.52s stride, larger leg/arm swing + forward torso lean)
    const tSprint = b.addFloatAccessor([0, 0.13, 0.26, 0.39, 0.52], 'SCALAR', [0], [0.52]);
    const qSprintFwd = b.addFloatAccessor(
      [0, 0, 0, 1, 0.56, 0, 0, 0.8285, 0, 0, 0, 1, -0.56, 0, 0, 0.8285, 0, 0, 0, 1],
      'VEC4'
    );
    const qSprintBack = b.addFloatAccessor(
      [0, 0, 0, 1, -0.56, 0, 0, 0.8285, 0, 0, 0, 1, 0.56, 0, 0, 0.8285, 0, 0, 0, 1],
      'VEC4'
    );
    const qSprintLean = b.addFloatAccessor(
      [0.14, 0, 0, 0.9901, 0.17, 0, 0, 0.9854, 0.14, 0, 0, 0.9901, 0.17, 0, 0, 0.9854, 0.14, 0, 0, 0.9901],
      'VEC4'
    );
    const pSprintBob = b.addFloatAccessor(
      [0, 0.54, 0, 0, 0.63, 0, 0, 0.54, 0, 0, 0.63, 0, 0, 0.54, 0],
      'VEC3'
    );
    // Dodge roll animation (0.32s forward tuck roll)
    const tDodge = b.addFloatAccessor([0, 0.16, 0.32], 'SCALAR', [0], [0.32]);
    const qDodge = b.addFloatAccessor([0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, -1], 'VEC4');
    const pDodge = b.addFloatAccessor([0, 0.56, 0, 0, 0.86, 0, 0, 0.56, 0], 'VEC3');
    // Melee attack sample clip (0.38s wind-up -> diagonal slash -> follow-through)
    const tMelee = b.addFloatAccessor([0, 0.09, 0.22, 0.38], 'SCALAR', [0], [0.38]);
    const qMeleeArmR = b.addFloatAccessor(
      [
        -0.12, 0, -0.07, 0.9903,
        -0.66, 0.18, -0.34, 0.645,
        -0.18, -0.32, 0.28, 0.887,
        -0.12, 0, -0.07, 0.9903,
      ],
      'VEC4'
    );
    const qMeleeBody = b.addFloatAccessor(
      [
        0, 0, 0, 1,
        0, 0.25, 0, 0.9682,
        0, -0.24, 0, 0.9708,
        0, 0, 0, 1,
      ],
      'VEC4'
    );
    // Bow draw sample clip (0.45s archer stance: Arm_L extends forward holding bow, Arm_R draws string back)
    const tBow = b.addFloatAccessor([0, 0.28, 0.45], 'SCALAR', [0], [0.45]);
    const qBowBody = b.addFloatAccessor(
      [
        0, 0, 0, 1,
        0, 0.30, 0, 0.9539,
        0, 0.30, 0, 0.9539,
      ],
      'VEC4'
    );
    const qBowHead = b.addFloatAccessor(
      [
        0, 0, 0, 1,
        0, -0.28, 0, 0.96,
        0, -0.28, 0, 0.96,
      ],
      'VEC4'
    );
    const qBowArmL = b.addFloatAccessor(
      [
        0, 0, 0, 1,
        -0.68, -0.22, -0.06, 0.696,
        -0.68, -0.22, -0.06, 0.696,
      ],
      'VEC4'
    );
    const qBowArmR = b.addFloatAccessor(
      [
        -0.55, 0.15, -0.15, 0.808,
        -0.52, -0.22, -0.48, 0.672,
        -0.52, -0.22, -0.48, 0.672,
      ],
      'VEC4'
    );

    // Smooth 30fps-authored multi-joint Skill_1..4 sample clips (Body + Arms + Legs + Weapon)
    const tSk1 = b.addFloatAccessor([0, 0.14, 0.28, 0.42, 0.64], 'SCALAR', [0], [0.64]);
    const pSk1Body = b.addFloatAccessor(
      [0, 0.56, 0,  0, 0.49, -0.08,  0, 0.54, 0.24,  0, 0.52, 0.14,  0, 0.56, 0],
      'VEC3'
    );
    const qSk1Body = b.addFloatAccessor(
      [0, 0, 0, 1,  0.1, -0.26, 0, 0.96,  0.18, 0.34, 0, 0.923,  0.1, 0.22, 0, 0.97,  0, 0, 0, 1],
      'VEC4'
    );
    const qSk1ArmR = b.addFloatAccessor(
      [0, 0, 0, 1,  -0.78, -0.22, -0.18, 0.556,  0.44, 0.25, 0.28, 0.816,  0.32, 0.18, 0.2, 0.908,  0, 0, 0, 1],
      'VEC4'
    );
    const qSk1LegL = b.addFloatAccessor(
      [0, 0, 0, 1,  -0.25, 0, 0, 0.968,  0.42, 0, 0, 0.907,  0.28, 0, 0, 0.96,  0, 0, 0, 1],
      'VEC4'
    );

    const tSk2 = b.addFloatAccessor([0, 0.18, 0.36, 0.54, 0.72], 'SCALAR', [0], [0.72]);
    const qSk2Spin = b.addFloatAccessor(
      [0, 0, 0, 1,  0, 0.707, 0, 0.707,  0, 1, 0, 0,  0, -0.707, 0, 0.707,  0, 0, 0, 1],
      'VEC4'
    );
    const qSk2ArmOut = b.addFloatAccessor(
      [0, 0, 0, 1,  0, 0, -0.64, 0.768,  0, 0, -0.68, 0.733,  0, 0, -0.58, 0.814,  0, 0, 0, 1],
      'VEC4'
    );

    const tSk4 = b.addFloatAccessor([0, 0.16, 0.34, 0.50, 0.66, 0.84], 'SCALAR', [0], [0.84]);
    const pSk4Body = b.addFloatAccessor(
      [0, 0.56, 0,  0, 0.44, -0.05,  0, 1.02, 0.08,  0, 0.36, 0.14,  0, 0.38, 0.12,  0, 0.56, 0],
      'VEC3'
    );
    const qSk4ArmR = b.addFloatAccessor(
      [0, 0, 0, 1,  -0.55, 0, 0, 0.835,  -0.96, 0, 0, 0.28,  0.52, 0, 0, 0.854,  0.48, 0, 0, 0.877,  0, 0, 0, 1],
      'VEC4'
    );

    const animations = [
      {
        name: 'idle',
        samplers: [{ input: tIdle, output: pIdle, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 1, path: 'translation' } }],
      },
      {
        name: 'walk',
        samplers: [
          { input: tWalk, output: qLegFwd, interpolation: 'LINEAR' },
          { input: tWalk, output: qLegBack, interpolation: 'LINEAR' },
        ],
        channels: [
          { sampler: 0, target: { node: 6, path: 'rotation' } },
          { sampler: 1, target: { node: 7, path: 'rotation' } },
          { sampler: 1, target: { node: 3, path: 'rotation' } },
          { sampler: 0, target: { node: 4, path: 'rotation' } },
        ],
      },
      {
        name: 'sprint',
        samplers: [
          { input: tSprint, output: qSprintFwd, interpolation: 'LINEAR' },
          { input: tSprint, output: qSprintBack, interpolation: 'LINEAR' },
          { input: tSprint, output: qSprintLean, interpolation: 'LINEAR' },
          { input: tSprint, output: pSprintBob, interpolation: 'LINEAR' },
        ],
        channels: [
          { sampler: 0, target: { node: 6, path: 'rotation' } },
          { sampler: 1, target: { node: 7, path: 'rotation' } },
          { sampler: 1, target: { node: 3, path: 'rotation' } },
          { sampler: 0, target: { node: 4, path: 'rotation' } },
          { sampler: 2, target: { node: 1, path: 'rotation' } },
          { sampler: 3, target: { node: 1, path: 'translation' } },
        ],
      },
      {
        name: 'dodge_roll',
        samplers: [
          { input: tDodge, output: qDodge, interpolation: 'LINEAR' },
          { input: tDodge, output: pDodge, interpolation: 'LINEAR' },
        ],
        channels: [
          { sampler: 0, target: { node: 1, path: 'rotation' } },
          { sampler: 1, target: { node: 1, path: 'translation' } },
        ],
      },
      {
        name: 'attack_melee',
        samplers: [
          { input: tMelee, output: qMeleeArmR, interpolation: 'LINEAR' },
          { input: tMelee, output: qMeleeBody, interpolation: 'LINEAR' },
        ],
        channels: [
          { sampler: 0, target: { node: 4, path: 'rotation' } },
          { sampler: 1, target: { node: 1, path: 'rotation' } },
        ],
      },
      ...(isHeroTemplate
        ? [
            {
              name: 'run',
              samplers: [
                { input: tSprint, output: qSprintFwd, interpolation: 'LINEAR' },
                { input: tSprint, output: qSprintBack, interpolation: 'LINEAR' },
              ],
              channels: [
                { sampler: 0, target: { node: 6, path: 'rotation' } },
                { sampler: 1, target: { node: 7, path: 'rotation' } },
              ],
            },
            {
              name: 'dodge',
              samplers: [{ input: tDodge, output: qDodge, interpolation: 'LINEAR' }],
              channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }],
            },
            {
              name: 'Skill_1',
              samplers: [
                { input: tSk1, output: pSk1Body, interpolation: 'LINEAR' },
                { input: tSk1, output: qSk1Body, interpolation: 'LINEAR' },
                { input: tSk1, output: qSk1ArmR, interpolation: 'LINEAR' },
                { input: tSk1, output: qSk1LegL, interpolation: 'LINEAR' },
              ],
              channels: [
                { sampler: 0, target: { node: 1, path: 'translation' } },
                { sampler: 1, target: { node: 1, path: 'rotation' } },
                { sampler: 2, target: { node: 4, path: 'rotation' } },
                { sampler: 3, target: { node: 6, path: 'rotation' } },
              ],
            },
            {
              name: 'Skill_2',
              samplers: [
                { input: tSk2, output: qSk2Spin, interpolation: 'LINEAR' },
                { input: tSk2, output: qSk2ArmOut, interpolation: 'LINEAR' },
              ],
              channels: [
                { sampler: 0, target: { node: 1, path: 'rotation' } },
                { sampler: 1, target: { node: 4, path: 'rotation' } },
              ],
            },
            {
              name: 'Skill_3',
              samplers: [
                { input: tSk1, output: qSk1Body, interpolation: 'LINEAR' },
                { input: tSk1, output: qSk1ArmR, interpolation: 'LINEAR' },
              ],
              channels: [
                { sampler: 0, target: { node: 1, path: 'rotation' } },
                { sampler: 1, target: { node: 4, path: 'rotation' } },
              ],
            },
            {
              name: 'Skill_4',
              samplers: [
                { input: tSk4, output: pSk4Body, interpolation: 'LINEAR' },
                { input: tSk4, output: qSk4ArmR, interpolation: 'LINEAR' },
              ],
              channels: [
                { sampler: 0, target: { node: 1, path: 'translation' } },
                { sampler: 1, target: { node: 4, path: 'rotation' } },
              ],
            },
          ]
        : []),
      {
        name: 'bow_draw',
        samplers: [
          { input: tBow, output: qBowBody, interpolation: 'LINEAR' },
          { input: tBow, output: qBowHead, interpolation: 'LINEAR' },
          { input: tBow, output: qBowArmL, interpolation: 'LINEAR' },
          { input: tBow, output: qBowArmR, interpolation: 'LINEAR' },
        ],
        channels: [
          { sampler: 0, target: { node: 1, path: 'rotation' } },
          { sampler: 1, target: { node: 2, path: 'rotation' } },
          { sampler: 2, target: { node: 3, path: 'rotation' } },
          { sampler: 3, target: { node: 4, path: 'rotation' } },
        ],
      },
    ];

    const bufferInfo = b.toBase64Uri();
    const gltfDoc = {
      asset: {
        version: '2.0',
        generator: 'Lumina Open-World HumanoidRig Template Generator v1.3.6',
        copyright: "Lumina: Meadow's Edge (1 unit = 1m, +Z forward, Y = 0 ground)",
      },
      scene: 0,
      scenes: [{ name: 'Lumina_Humanoid_Template', nodes: [0] }],
      nodes,
      meshes,
      materials,
      animations,
      buffers: [bufferInfo],
      bufferViews: b.bufferViews,
      accessors: b.accessors,
    };

    return {
      filename: GLTF_TEMPLATE_PRESETS[key].filename,
      json: JSON.stringify(gltfDoc, null, 2),
    };
  }

  // ===== WEAPONS, CONSUMABLES, TACTICAL ITEMS, CURRENCIES & MANA STONES =====
  if (
    key === 'weapon_melee' ||
    key === 'weapon_ranged' ||
    key === 'item_consumable' ||
    key === 'item_tactical' ||
    key === 'currency_mana_stone'
  ) {
    const isWeapon = key === 'weapon_melee' || key === 'weapon_ranged';
    const isCrystal = key === 'currency_mana_stone';
    const isConsumable = key === 'item_consumable';

    const materials = [
      {
        name: isWeapon ? 'Mat_Weapon_Primary' : isCrystal ? 'Mat_Crystal_Core' : 'Mat_Item_Body',
        pbrMetallicRoughness: {
          baseColorFactor: isCrystal
            ? [0.98, 0.78, 0.22, 1]
            : isConsumable
              ? [0.22, 0.74, 0.97, 1]
              : isWeapon
                ? [0.78, 0.82, 0.88, 1]
                : [0.88, 0.45, 0.2, 1],
          metallicFactor: isWeapon ? 0.82 : isCrystal ? 0.35 : 0.15,
          roughnessFactor: isCrystal ? 0.18 : 0.35,
        },
        emissiveFactor: isCrystal ? [0.42, 0.3, 0.05] : isConsumable ? [0.08, 0.28, 0.38] : [0, 0, 0],
      },
      {
        name: 'Mat_Accent',
        pbrMetallicRoughness: {
          baseColorFactor: [0.38, 0.26, 0.16, 1],
          metallicFactor: 0.25,
          roughnessFactor: 0.55,
        },
      },
    ];

    const primaryMesh = isWeapon
      ? b.addMesh(
          key === 'weapon_ranged'
            ? buildBoxGeometry(0.05, -0.55, 0.55, 0.12)
            : buildBoxGeometry(0.04, 0.0, 0.92, 0.025),
          0,
          key === 'weapon_ranged' ? 'Bow_Frame_Mesh' : 'Blade_Mesh'
        )
      : isCrystal
        ? b.addMesh(buildBoxGeometry(0.18, 0.1, 0.58, 0.18), 0, 'Crystal_Mesh')
        : b.addMesh(buildBoxGeometry(0.16, 0.0, 0.42, 0.16), 0, 'Item_Body_Mesh');

    const secondaryMesh = b.addMesh(
      isWeapon
        ? buildBoxGeometry(0.14, -0.18, 0.04, 0.04)
        : isCrystal
          ? buildBoxGeometry(0.28, 0.3, 0.34, 0.28)
          : buildBoxGeometry(0.09, 0.42, 0.52, 0.09),
      1,
      isWeapon ? 'Grip_Mesh' : isCrystal ? 'Halo_Ring_Mesh' : 'Cap_Detail_Mesh'
    );
    const meshes = [primaryMesh, secondaryMesh];

    const nodes = isWeapon
      ? [
          { name: 'WeaponRoot', children: [1, 3] },
          { name: 'Grip_Socket', translation: [0, 0, 0], mesh: 1, children: [2] },
          { name: key === 'weapon_ranged' ? 'Bow_Frame' : 'Blade_Mesh', translation: [0, 0.06, 0], mesh: 0 },
          { name: 'VFX_Origin', translation: [0, 0.5, 0] },
        ]
      : isCrystal
        ? [
            { name: 'CrystalRoot', children: [1, 3] },
            { name: 'Crystal_Core', translation: [0, 0, 0], mesh: 0, children: [2] },
            { name: 'Halo_Ring', translation: [0, 0, 0], mesh: 1 },
            { name: 'VFX_Origin', translation: [0, 0.35, 0] },
          ]
        : [
            { name: 'ItemRoot', children: [1, 3] },
            { name: isConsumable ? 'Bottle_Body' : 'Prop_Body', translation: [0, 0, 0], mesh: 0, children: [2] },
            { name: isConsumable ? 'Liquid_Core' : 'Fuse_Socket', translation: [0, 0, 0], mesh: 1 },
            { name: 'VFX_Origin', translation: [0, 0.35, 0] },
          ];

    // Smooth 30fps-authored multi-joint Skill_1..4 sample clips (Body + Arms + Legs + Weapon)
    const tSk1 = b.addFloatAccessor([0, 0.14, 0.28, 0.42, 0.64], 'SCALAR', [0], [0.64]);
    const pSk1Body = b.addFloatAccessor(
      [0, 0.56, 0,  0, 0.49, -0.08,  0, 0.54, 0.24,  0, 0.52, 0.14,  0, 0.56, 0],
      'VEC3'
    );
    const qSk1Body = b.addFloatAccessor(
      [0, 0, 0, 1,  0.1, -0.26, 0, 0.96,  0.18, 0.34, 0, 0.923,  0.1, 0.22, 0, 0.97,  0, 0, 0, 1],
      'VEC4'
    );
    const qSk1ArmR = b.addFloatAccessor(
      [0, 0, 0, 1,  -0.78, -0.22, -0.18, 0.556,  0.44, 0.25, 0.28, 0.816,  0.32, 0.18, 0.2, 0.908,  0, 0, 0, 1],
      'VEC4'
    );
    const qSk1LegL = b.addFloatAccessor(
      [0, 0, 0, 1,  -0.25, 0, 0, 0.968,  0.42, 0, 0, 0.907,  0.28, 0, 0, 0.96,  0, 0, 0, 1],
      'VEC4'
    );

    const tSk2 = b.addFloatAccessor([0, 0.18, 0.36, 0.54, 0.72], 'SCALAR', [0], [0.72]);
    const qSk2Spin = b.addFloatAccessor(
      [0, 0, 0, 1,  0, 0.707, 0, 0.707,  0, 1, 0, 0,  0, -0.707, 0, 0.707,  0, 0, 0, 1],
      'VEC4'
    );
    const qSk2ArmOut = b.addFloatAccessor(
      [0, 0, 0, 1,  0, 0, -0.64, 0.768,  0, 0, -0.68, 0.733,  0, 0, -0.58, 0.814,  0, 0, 0, 1],
      'VEC4'
    );

    const tSk4 = b.addFloatAccessor([0, 0.16, 0.34, 0.50, 0.66, 0.84], 'SCALAR', [0], [0.84]);
    const pSk4Body = b.addFloatAccessor(
      [0, 0.56, 0,  0, 0.44, -0.05,  0, 1.02, 0.08,  0, 0.36, 0.14,  0, 0.38, 0.12,  0, 0.56, 0],
      'VEC3'
    );
    const qSk4ArmR = b.addFloatAccessor(
      [0, 0, 0, 1,  -0.55, 0, 0, 0.835,  -0.96, 0, 0, 0.28,  0.52, 0, 0, 0.854,  0.48, 0, 0, 0.877,  0, 0, 0, 1],
      'VEC4'
    );

    const animations = [];
    const tSpin = b.addFloatAccessor([0, 0.8, 1.6], 'SCALAR', [0], [1.6]);
    const qSpin = b.addFloatAccessor([0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, -1], 'VEC4');
    const pHover = b.addFloatAccessor([0, 0, 0, 0, 0.16, 0, 0, 0, 0], 'VEC3');
    animations.push({
      name: isCrystal ? 'idle_spin' : 'idle_drop',
      samplers: [
        { input: tSpin, output: qSpin, interpolation: 'LINEAR' },
        { input: tSpin, output: pHover, interpolation: 'LINEAR' },
      ],
      channels: [
        { sampler: 0, target: { node: 1, path: 'rotation' } },
        { sampler: 1, target: { node: 1, path: 'translation' } },
      ],
    });

    const tAct = b.addFloatAccessor([0, 0.18, 0.4], 'SCALAR', [0], [0.4]);
    const sAct = b.addFloatAccessor([1, 1, 1, 1.22, 0.84, 1.22, 1, 1, 1], 'VEC3');
    animations.push({
      name:
        key === 'weapon_melee'
          ? 'equip_swing'
          : key === 'weapon_ranged'
            ? 'bow_draw'
            : isCrystal
              ? 'drop_bounce'
              : isConsumable
                ? 'use_drink'
                : 'throw_activate',
      samplers: [{ input: tAct, output: sAct, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: 1, path: 'scale' } }],
    });

    if (isWeapon) {
      const tSk = b.addFloatAccessor([0, 0.25, 0.5], 'SCALAR', [0], [0.5]);
      const qSk = b.addFloatAccessor([0, 0, 0, 1, 0.5, 0, 0, 0.866, 0, 0, 0, 1], 'VEC4');
      animations.push({
        name: key === 'weapon_ranged' ? 'bow_release' : 'skill_active',
        samplers: [{ input: tSk, output: qSk, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }],
      });
    }

    const bufferInfo = b.toBase64Uri();
    const gltfDoc = {
      asset: {
        version: '2.0',
        generator: 'Lumina Open-World Item/Weapon/Currency Template Generator v1.10',
        copyright: "Lumina: Meadow's Edge (1 unit = 1m, +Z forward, Y = 0 ground)",
      },
      scene: 0,
      scenes: [{ name: `Lumina_${key}_Template`, nodes: [0] }],
      nodes,
      meshes,
      materials,
      animations,
      buffers: [bufferInfo],
      bufferViews: b.bufferViews,
      accessors: b.accessors,
    };

    return {
      filename: GLTF_TEMPLATE_PRESETS[key].filename,
      json: JSON.stringify(gltfDoc, null, 2),
    };
  }

  const materials = [
    {
      name: 'Base_Material',
      pbrMetallicRoughness: {
        baseColorFactor: key === 'prop_shop_station' ? [0.42, 0.34, 0.28, 1] : [0.32, 0.56, 0.36, 1],
        metallicFactor: 0.1,
        roughnessFactor: 0.78,
      },
    },
    {
      name: 'Accent_Material',
      pbrMetallicRoughness: {
        baseColorFactor: key === 'prop_shop_station' ? [0.96, 0.68, 0.22, 1] : [0.22, 0.82, 0.68, 1],
        metallicFactor: 0.25,
        roughnessFactor: 0.42,
      },
      emissiveFactor: key === 'prop_static' ? [0, 0, 0] : [0.18, 0.14, 0.05],
    },
  ];

  const baseGeo =
    key === 'prop_shop_station'
      ? buildBoxGeometry(0.95, 0.0, 0.95, 0.65)
      : buildBoxGeometry(0.45, 0.0, 1.0, 0.45);
  const topGeo =
    key === 'prop_shop_station'
      ? buildBoxGeometry(0.32, 1.2, 1.75, 0.32)
      : buildBoxGeometry(0.7, 1.0, 2.05, 0.7);

  const meshes = [
    b.addMesh(baseGeo, 0, 'Base_Mesh'),
    b.addMesh(topGeo, 1, key === 'prop_shop_station' ? 'Emblem_Mesh' : 'Top_Mesh'),
  ];

  // Default embedded VFX metadata (editable in Blender Custom Properties or raw .gltf JSON)
  const vfxExtrasByPreset = {
    prop_static: {
      luminaAssetVfx: { preset: 'NONE', color: '#34d399', intensity: 1.0, speed: 1.0, radius: 1.4 },
      luminaPlayerEffect: { preset: 'NONE', color: '#34d399', durationSec: 1.2, intensity: 1.0, bodyAnim: 'NONE' },
    },
    prop_interactive: {
      luminaAssetVfx: { preset: 'WIND_SWIRL', color: '#06b6d4', intensity: 1.1, speed: 1.3, radius: 1.3 },
      luminaPlayerEffect: { preset: 'SPEED_SURGE', color: '#06b6d4', durationSec: 4.0, intensity: 1.1, bodyAnim: 'NONE' },
    },
    prop_shop_station: {
      luminaAssetVfx: { preset: 'GOLDEN_SPARKLE', color: '#f59e0b', intensity: 1.0, speed: 0.9, radius: 1.45 },
      luminaPlayerEffect: { preset: 'SHIELD_BLESS', color: '#f59e0b', durationSec: 1.2, intensity: 0.95, bodyAnim: 'NONE' },
    },
    prop_player_vfx: {
      luminaAssetVfx: { preset: 'HEAL_MOTES', color: '#34d399', intensity: 1.15, speed: 1.0, radius: 1.6 },
      luminaPlayerEffect: { preset: 'HEAL_AURA', color: '#34d399', durationSec: 1.4, intensity: 1.05, bodyAnim: 'CHEER_LIFT' },
    },
  };
  const luminaExtras = {
    ...(vfxExtrasByPreset[key] || vfxExtrasByPreset.prop_interactive),
    luminaAssetVfxPresets: ASSET_AMBIENT_VFX_PRESETS,
    luminaPlayerEffectPresets: PLAYER_EFFECT_PRESETS,
    luminaPlayerEffectBodyAnims: PLAYER_EFFECT_BODY_ANIMS,
  };

  // Nodes: 0=Root, 1=Body/Base, 2=Moving_Part/Emblem/Aura_Emitter, 3=VFX_Origin, 4=Interact_Socket, 5=PlayerVFX_Socket
  const nodes = [
    { name: 'Root', children: [1, 2, 3, 4, 5], extras: luminaExtras },
    { name: key === 'prop_shop_station' ? 'Base_Stand' : 'Body', mesh: 0 },
    {
      name:
        key === 'prop_static'
          ? 'Top_Canopy'
          : key === 'prop_shop_station'
            ? 'Emblem_Float'
            : key === 'prop_player_vfx'
              ? 'Aura_Emitter'
              : 'Moving_Part',
      mesh: 1,
      translation: [0, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    },
    { name: 'VFX_Origin', translation: [0, 1.35, 0] },
    { name: 'Interact_Socket', translation: [0, 1.1, 0.9] },
    { name: 'PlayerVFX_Socket', translation: [0, 0.9, 0] },
  ];

  // Animation helpers targeting Node 2 (Moving_Part / Emblem_Float / Top_Canopy)
  const animations = [];

  // 1. idle (gentle hover / breath)
  {
    const tAcc = b.addFloatAccessor([0, 1.0, 2.0], 'SCALAR', [0], [2.0]);
    const pAcc = b.addFloatAccessor([0, 0, 0, 0, 0.14, 0, 0, 0, 0], 'VEC3');
    animations.push({
      name: 'idle',
      samplers: [{ input: tAcc, output: pAcc, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: 2, path: 'translation' } }],
    });
  }

  if (key === 'prop_interactive' || key === 'prop_player_vfx') {
    // 2. trigger_activate (bounce / squash & stretch)
    const tAcc = b.addFloatAccessor([0, 0.18, 0.42, 0.65], 'SCALAR', [0], [0.65]);
    const sAcc = b.addFloatAccessor(
      [1, 1, 1, 1.24, 0.72, 1.24, 0.88, 1.26, 0.88, 1, 1, 1],
      'VEC3'
    );
    animations.push({
      name: 'trigger_activate',
      samplers: [{ input: tAcc, output: sAcc, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: 2, path: 'scale' } }],
    });

    // 3. harvest_shake or player_vfx_pulse
    if (key === 'prop_player_vfx') {
      const tP = b.addFloatAccessor([0, 0.75, 1.5], 'SCALAR', [0], [1.5]);
      const sP = b.addFloatAccessor([1, 1, 1, 1.14, 1.14, 1.14, 1, 1, 1], 'VEC3');
      const qP = b.addFloatAccessor([0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, -1], 'VEC4');
      animations.push({
        name: 'player_vfx_pulse',
        samplers: [
          { input: tP, output: sP, interpolation: 'LINEAR' },
          { input: tP, output: qP, interpolation: 'LINEAR' },
        ],
        channels: [
          { sampler: 0, target: { node: 2, path: 'scale' } },
          { sampler: 1, target: { node: 2, path: 'rotation' } },
        ],
      });
    } else {
      const t2 = b.addFloatAccessor([0, 0.1, 0.22, 0.34, 0.45], 'SCALAR', [0], [0.45]);
      const q2 = b.addFloatAccessor(
        [
          0, 0, 0, 1,
          0, 0, 0.11, 0.9939,
          0, 0, -0.11, 0.9939,
          0, 0, 0.06, 0.9982,
          0, 0, 0, 1,
        ],
        'VEC4'
      );
      animations.push({
        name: 'harvest_shake',
        samplers: [{ input: t2, output: q2, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 2, path: 'rotation' } }],
      });
    }
  }

  if (key === 'prop_shop_station') {
    // 2. interact (emblem spin + lift)
    const tAcc = b.addFloatAccessor([0, 0.4, 0.8], 'SCALAR', [0], [0.8]);
    const qAcc = b.addFloatAccessor(
      [0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, -1],
      'VEC4'
    );
    const pAcc = b.addFloatAccessor([0, 0, 0, 0, 0.28, 0, 0, 0, 0], 'VEC3');
    animations.push({
      name: 'interact',
      samplers: [
        { input: tAcc, output: qAcc, interpolation: 'LINEAR' },
        { input: tAcc, output: pAcc, interpolation: 'LINEAR' },
      ],
      channels: [
        { sampler: 0, target: { node: 2, path: 'rotation' } },
        { sampler: 1, target: { node: 2, path: 'translation' } },
      ],
    });
  }

  const bufferInfo = b.toBase64Uri();
  const gltfDoc = {
    asset: {
      version: '2.0',
      generator: 'Lumina Open-World PropRig Template Generator v1.3',
      copyright: 'Lumina: Meadow\'s Edge (1 unit = 1m, +Z forward, Y = 0 ground)',
      extras: luminaExtras,
    },
    scene: 0,
    scenes: [{ name: 'Lumina_Template_Scene', nodes: [0] }],
    nodes,
    meshes,
    materials,
    animations,
    buffers: [bufferInfo],
    bufferViews: b.bufferViews,
    accessors: b.accessors,
  };

  return {
    filename: GLTF_TEMPLATE_PRESETS[key].filename,
    json: JSON.stringify(gltfDoc, null, 2),
  };
}
