/**
 * Pure Node.js binary `.glb` (glTF 2.0) parser — zero DOM / zero headless browser.
 * Extracts exact triangle count, mesh count, detected node names, and ALL embedded
 * AnimationClip names + durations directly from the GLB JSON & BIN chunks, plus
 * mobile performance budget warnings per category.
 */

const GLB_MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a; // "JSON"
const CHUNK_BIN = 0x004e4942; // "BIN\0"

// glTF 2.0 Primitive modes
const MODE_TRIANGLES = 4;
const MODE_TRIANGLE_STRIP = 5;
const MODE_TRIANGLE_FAN = 6;

// glTF 2.0 Component types
const COMPONENT_TYPE_BYTE_SIZE = {
  5120: 1, // BYTE
  5121: 1, // UNSIGNED_BYTE
  5122: 2, // SHORT
  5123: 2, // UNSIGNED_SHORT
  5125: 4, // UNSIGNED_INT
  5126: 4, // FLOAT
};

export const SKIN_CATEGORIES = Object.freeze([
  'character',
  'npc',
  'mob',
  'boss',
  'weapon',
  'item',
  'asset',
  'special_asset',
  'vfx',
  'currency',
  'chest',
  'portal',
  'store',
]);

export const SKIN_CATEGORY_SET = new Set(SKIN_CATEGORIES);

/**
 * Mobile-first polygon & byte-size budgets per skin category.
 */
export const MOBILE_BUDGETS = Object.freeze({
  character: { warnTriangles: 8000, maxTriangles: 15000, warnBytes: 1.5 * 1024 * 1024, maxBytes: 5 * 1024 * 1024 },
  npc: { warnTriangles: 6000, maxTriangles: 12000, warnBytes: 1.2 * 1024 * 1024, maxBytes: 5 * 1024 * 1024 },
  mob: { warnTriangles: 4500, maxTriangles: 9000, warnBytes: 1.0 * 1024 * 1024, maxBytes: 5 * 1024 * 1024 },
  boss: { warnTriangles: 12000, maxTriangles: 22000, warnBytes: 2.5 * 1024 * 1024, maxBytes: 5 * 1024 * 1024 },
  weapon: { warnTriangles: 2500, maxTriangles: 6000, warnBytes: 768 * 1024, maxBytes: 5 * 1024 * 1024 },
  item: { warnTriangles: 1500, maxTriangles: 4000, warnBytes: 512 * 1024, maxBytes: 5 * 1024 * 1024 },
  asset: { warnTriangles: 2000, maxTriangles: 5000, warnBytes: 768 * 1024, maxBytes: 5 * 1024 * 1024 },
  special_asset: { warnTriangles: 3500, maxTriangles: 8000, warnBytes: 1.2 * 1024 * 1024, maxBytes: 5 * 1024 * 1024 },
  vfx: { warnTriangles: 2500, maxTriangles: 6000, warnBytes: 768 * 1024, maxBytes: 5 * 1024 * 1024 },
  currency: { warnTriangles: 1000, maxTriangles: 3000, warnBytes: 512 * 1024, maxBytes: 5 * 1024 * 1024 },
  chest: { warnTriangles: 2500, maxTriangles: 6000, warnBytes: 768 * 1024, maxBytes: 5 * 1024 * 1024 },
  portal: { warnTriangles: 4000, maxTriangles: 10000, warnBytes: 1.5 * 1024 * 1024, maxBytes: 5 * 1024 * 1024 },
  store: { warnTriangles: 4000, maxTriangles: 10000, warnBytes: 1.5 * 1024 * 1024, maxBytes: 5 * 1024 * 1024 },
});

/**
 * Evaluates mobile performance budget warnings for a parsed GLB.
 */
export function evaluateMobileBudget(category, { triangles = 0, byteSize = 0 } = {}) {
  const budget = MOBILE_BUDGETS[category] || MOBILE_BUDGETS.asset;
  const warnings = [];
  let level = 'OK';

  if (triangles > budget.maxTriangles) {
    level = 'HIGH';
    warnings.push({
      code: 'TRIANGLES_OVER_MOBILE_CAP',
      severity: 'HIGH',
      vi: `Số đa giác (${triangles.toLocaleString()}) vượt ngưỡng mobile khuyến nghị (${budget.maxTriangles.toLocaleString()} tris cho ${category}).`,
      en: `Triangle count (${triangles.toLocaleString()}) exceeds mobile recommended limit (${budget.maxTriangles.toLocaleString()} tris for ${category}).`,
    });
  } else if (triangles > budget.warnTriangles) {
    level = 'WARN';
    warnings.push({
      code: 'TRIANGLES_WARN',
      severity: 'WARN',
      vi: `Số đa giác (${triangles.toLocaleString()}) cao hơn mức tối ưu (${budget.warnTriangles.toLocaleString()} tris).`,
      en: `Triangle count (${triangles.toLocaleString()}) is above optimal mobile target (${budget.warnTriangles.toLocaleString()} tris).`,
    });
  }

  if (byteSize > budget.warnBytes) {
    if (level === 'OK') level = 'WARN';
    const mb = (byteSize / (1024 * 1024)).toFixed(2);
    const warnMb = (budget.warnBytes / (1024 * 1024)).toFixed(2);
    warnings.push({
      code: 'SIZE_WARN',
      severity: byteSize > budget.warnBytes * 1.8 ? 'HIGH' : 'WARN',
      vi: `Dung lượng file (${mb} MB) lớn hơn mức khuyên dùng cho mobile (${warnMb} MB). Nên nén Draco/Meshopt.`,
      en: `File size (${mb} MB) exceeds mobile target (${warnMb} MB). Consider Draco/Meshopt compression.`,
    });
  }

  return {
    level,
    budget,
    warnings,
  };
}

/**
 * Computes max scalar value from a glTF SCALAR accessor (used for AnimationSampler input times).
 * Reads `accessor.max[0]` if present; otherwise inspects the BIN chunk directly.
 */
function readAccessorMaxScalar(gltf, binBuffer, accessorIndex) {
  if (!Array.isArray(gltf.accessors)) return 0;
  const accessor = gltf.accessors[accessorIndex];
  if (!accessor) return 0;

  if (Array.isArray(accessor.max) && typeof accessor.max[0] === 'number' && Number.isFinite(accessor.max[0])) {
    return Math.max(0, accessor.max[0]);
  }

  if (!binBuffer || accessor.bufferView === undefined || !Array.isArray(gltf.bufferViews)) {
    return 0;
  }

  const bv = gltf.bufferViews[accessor.bufferView];
  if (!bv) return 0;
  const compSize = COMPONENT_TYPE_BYTE_SIZE[accessor.componentType] || 4;
  const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : compSize;
  const startOffset = (bv.byteOffset || 0) + (accessor.byteOffset || 0);
  const count = Number(accessor.count) || 0;
  if (count <= 0) return 0;

  let maxVal = 0;
  for (let i = 0; i < count; i++) {
    const offset = startOffset + i * stride;
    if (offset + compSize > binBuffer.length) break;
    let v = 0;
    if (accessor.componentType === 5126) {
      v = binBuffer.readFloatLE(offset);
    } else if (accessor.componentType === 5123) {
      v = binBuffer.readUInt16LE(offset);
    } else if (accessor.componentType === 5125) {
      v = binBuffer.readUInt32LE(offset);
    } else if (accessor.componentType === 5121) {
      v = binBuffer.readUInt8(offset);
    }
    if (Number.isFinite(v) && v > maxVal) maxVal = v;
  }
  return maxVal;
}

/**
 * Counts triangles in a glTF mesh primitive based on mode and index/position accessors.
 */
function countPrimitiveTriangles(gltf, primitive) {
  const mode = primitive.mode === undefined ? MODE_TRIANGLES : primitive.mode;
  const accessors = Array.isArray(gltf.accessors) ? gltf.accessors : [];

  let vertexCount = 0;
  if (primitive.indices !== undefined && accessors[primitive.indices]) {
    vertexCount = Number(accessors[primitive.indices].count) || 0;
  } else if (primitive.attributes && primitive.attributes.POSITION !== undefined && accessors[primitive.attributes.POSITION]) {
    vertexCount = Number(accessors[primitive.attributes.POSITION].count) || 0;
  }

  if (vertexCount <= 0) return 0;
  if (mode === MODE_TRIANGLES) return Math.floor(vertexCount / 3);
  if (mode === MODE_TRIANGLE_STRIP || mode === MODE_TRIANGLE_FAN) {
    return Math.max(0, vertexCount - 2);
  }
  return 0;
}

/**
 * Parses a binary `.glb` Buffer on Node.js without any DOM or WebGL dependency.
 *
 * @param {Buffer} buffer
 * @param {string} [category]
 * @returns {{
 *   ok: boolean,
 *   error?: string,
 *   version?: number,
 *   byteSize?: number,
 *   triangles?: number,
 *   meshes?: number,
 *   hasSkin?: boolean,
 *   extensionsUsed?: string[],
 *   detectedNodes?: string[],
 *   detectedAnimations?: Array<{ name: string, durationSec: number, channels: number, samplers: number }>,
 *   budget?: ReturnType<typeof evaluateMobileBudget>
 * }}
 */
export function parseGlbBuffer(buffer, category = 'asset') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 20) {
    return { ok: false, error: 'Buffer không hợp lệ hoặc quá nhỏ để là file .glb.' };
  }

  const magic = buffer.readUInt32LE(0);
  if (magic !== GLB_MAGIC) {
    return { ok: false, error: 'Header file không phải glTF binary (.glb).' };
  }

  const version = buffer.readUInt32LE(4);
  if (version !== 2) {
    return { ok: false, error: `Phiên bản GLB v${version} không được hỗ trợ (yêu cầu glTF 2.0).` };
  }

  const declaredLength = buffer.readUInt32LE(8);
  const scanLimit = Math.min(buffer.length, Math.max(20, declaredLength));

  let offset = 12;
  let jsonChunk = null;
  let binChunk = null;

  while (offset + 8 <= scanLimit) {
    const chunkLength = buffer.readUInt32LE(offset);
    const chunkType = buffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkLength;

    if (dataEnd > buffer.length) {
      return { ok: false, error: 'Chunk nhị phân trong file .glb bị cắt cụt (truncated).' };
    }

    if (chunkType === CHUNK_JSON && !jsonChunk) {
      jsonChunk = buffer.subarray(dataStart, dataEnd);
    } else if (chunkType === CHUNK_BIN && !binChunk) {
      binChunk = buffer.subarray(dataStart, dataEnd);
    }

    // glTF 2.0 spec pads chunk lengths to 4-byte alignment
    offset = dataEnd;
  }

  if (!jsonChunk) {
    return { ok: false, error: 'File .glb không chứa JSON chunk hợp lệ.' };
  }

  let gltf;
  try {
    const jsonText = jsonChunk.toString('utf8').replace(/\0+$/, '').trim();
    gltf = JSON.parse(jsonText);
  } catch (err) {
    return {
      ok: false,
      error: `Không thể giải mã JSON chunk của .glb: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (!gltf || typeof gltf !== 'object') {
    return { ok: false, error: 'Cấu trúc JSON bên trong .glb không hợp lệ.' };
  }

  // 1. Meshes & Triangles
  const meshArr = Array.isArray(gltf.meshes) ? gltf.meshes : [];
  let triangles = 0;
  for (let i = 0; i < meshArr.length; i++) {
    const primitives = Array.isArray(meshArr[i]?.primitives) ? meshArr[i].primitives : [];
    for (let p = 0; p < primitives.length; p++) {
      triangles += countPrimitiveTriangles(gltf, primitives[p]);
    }
  }

  // 2. Detected Nodes (preserve order, deduplicate empty names cleanly)
  const nodeArr = Array.isArray(gltf.nodes) ? gltf.nodes : [];
  const detectedNodes = [];
  const seenNodes = new Set();
  for (let i = 0; i < nodeArr.length; i++) {
    const name = typeof nodeArr[i]?.name === 'string' ? nodeArr[i].name.trim() : '';
    if (name && !seenNodes.has(name)) {
      seenNodes.add(name);
      detectedNodes.push(name);
    }
  }

  // 3. Detected Animations (ALL clips with exact duration in seconds)
  const animArr = Array.isArray(gltf.animations) ? gltf.animations : [];
  const detectedAnimations = animArr.map((anim, idx) => {
    const rawName = typeof anim?.name === 'string' && anim.name.trim() ? anim.name.trim() : `clip_${idx}`;
    const samplers = Array.isArray(anim?.samplers) ? anim.samplers : [];
    const channels = Array.isArray(anim?.channels) ? anim.channels : [];
    let maxDuration = 0;
    for (let s = 0; s < samplers.length; s++) {
      const inputIdx = samplers[s]?.input;
      if (typeof inputIdx === 'number') {
        const d = readAccessorMaxScalar(gltf, binChunk, inputIdx);
        if (d > maxDuration) maxDuration = d;
      }
    }
    return {
      name: rawName,
      durationSec: Math.round(maxDuration * 1000) / 1000,
      channels: channels.length,
      samplers: samplers.length,
    };
  });

  const hasSkin = Array.isArray(gltf.skins) && gltf.skins.length > 0;
  const extensionsUsed = Array.isArray(gltf.extensionsUsed) ? gltf.extensionsUsed.map(String) : [];

  return {
    ok: true,
    version,
    byteSize: buffer.length,
    triangles,
    meshes: meshArr.length,
    hasSkin,
    extensionsUsed,
    detectedNodes,
    detectedAnimations,
    budget: evaluateMobileBudget(category, { triangles, byteSize: buffer.length }),
  };
}
