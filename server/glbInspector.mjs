/**
 * Zero-DOM Server-Side GLB (glTF 2.0 Binary) Header Inspector.
 * Parses the JSON chunk directly in Node.js to validate structure and extract:
 * - meshCount, triangleCount, nodeNames
 * - all embedded AnimationClip names, durations (seconds), and channel counts
 */

import {
  ASSET_AMBIENT_VFX_META,
  ASSET_AMBIENT_VFX_PRESETS,
  MAX_MAP_ASSET_GLB_BYTES,
  PLAYER_EFFECT_BODY_ANIMS,
  PLAYER_EFFECT_PRESET_META,
  PLAYER_EFFECT_PRESETS,
} from '../shared/mapAssetTypes.mjs';
import { extractBossSkillsFromGltf } from '../shared/bossSkillFromModel.mjs';
import { extractCharacterSkillsFromGltf } from '../shared/characterSkillFromModel.mjs';

function clampNum(v, fallback, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)) * 100) / 100;
}

function sanitizeHex(raw, fallback) {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim().toLowerCase();
  }
  return fallback;
}

function extractLuminaVfxExtras(gltf) {
  const candidates = [
    gltf?.asset?.extras,
    ...(Array.isArray(gltf?.nodes) ? gltf.nodes.slice(0, 8).map((n) => n?.extras) : []),
    ...(Array.isArray(gltf?.scenes) ? gltf.scenes.slice(0, 2).map((s) => s?.extras) : []),
  ].filter((x) => x && typeof x === 'object');

  let detectedPlayerEffect = null;
  let detectedAssetVfx = null;

  for (const ex of candidates) {
    if (!detectedPlayerEffect && ex.luminaPlayerEffect && typeof ex.luminaPlayerEffect === 'object') {
      const pe = ex.luminaPlayerEffect;
      const preset = PLAYER_EFFECT_PRESETS.includes(pe.preset) ? pe.preset : null;
      if (preset) {
        const meta = PLAYER_EFFECT_PRESET_META[preset] || PLAYER_EFFECT_PRESET_META.NONE;
        detectedPlayerEffect = {
          preset,
          color: sanitizeHex(pe.color, meta.defaultColor),
          durationSec: clampNum(pe.durationSec, 1.2, 0.3, 12.0),
          intensity: clampNum(pe.intensity, 1.0, 0.2, 2.5),
          bodyAnim: PLAYER_EFFECT_BODY_ANIMS.includes(pe.bodyAnim) ? pe.bodyAnim : 'NONE',
        };
      }
    }
    if (!detectedAssetVfx && ex.luminaAssetVfx && typeof ex.luminaAssetVfx === 'object') {
      const av = ex.luminaAssetVfx;
      const preset = ASSET_AMBIENT_VFX_PRESETS.includes(av.preset) ? av.preset : null;
      if (preset) {
        const meta = ASSET_AMBIENT_VFX_META[preset] || ASSET_AMBIENT_VFX_META.NONE;
        detectedAssetVfx = {
          preset,
          color: sanitizeHex(av.color, meta.defaultColor),
          intensity: clampNum(av.intensity, 1.0, 0.2, 2.5),
          speed: clampNum(av.speed, 1.0, 0.2, 3.0),
          radius: clampNum(av.radius, 1.4, 0.4, 4.5),
        };
      }
    }
  }

  return { detectedPlayerEffect, detectedAssetVfx };
}

const GLB_MAGIC = 0x46546c67; // "glTF"
const CHUNK_TYPE_JSON = 0x4e4f534a; // "JSON"

function getAccessorMaxTime(gltf, accessorIndex) {
  if (!Number.isInteger(accessorIndex)) return 0;
  const acc = gltf.accessors?.[accessorIndex];
  if (!acc) return 0;
  if (Array.isArray(acc.max) && acc.max.length > 0 && Number.isFinite(Number(acc.max[0]))) {
    return Math.max(0, Number(acc.max[0]));
  }
  return 0;
}

export function inspectGlbBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 20) {
    return { ok: false, error: 'File .glb không hợp lệ hoặc bị rỗng.' };
  }
  if (buf.length > MAX_MAP_ASSET_GLB_BYTES) {
    return {
      ok: false,
      error: `File .glb vượt quá giới hạn ${(MAX_MAP_ASSET_GLB_BYTES / (1024 * 1024)).toFixed(0)} MB.`,
    };
  }

  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  const declaredLength = buf.readUInt32LE(8);
  if (magic !== GLB_MAGIC || version !== 2) {
    return { ok: false, error: 'File không đúng định dạng glTF 2.0 Binary (.glb).' };
  }
  if (declaredLength > buf.length + 16) {
    return { ok: false, error: 'Header .glb bị lỗi kích thước (file có thể bị cắt ngang).' };
  }

  const chunk0Length = buf.readUInt32LE(12);
  const chunk0Type = buf.readUInt32LE(16);
  if (chunk0Type !== CHUNK_TYPE_JSON || 20 + chunk0Length > buf.length) {
    return { ok: false, error: 'Không tìm thấy JSON chunk hợp lệ trong file .glb.' };
  }

  let gltf;
  try {
    const jsonText = buf.subarray(20, 20 + chunk0Length).toString('utf8').replace(/\0+$/, '').trim();
    gltf = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'Không thể giải mã JSON metadata bên trong file .glb.' };
  }

  const meshes = Array.isArray(gltf.meshes) ? gltf.meshes : [];
  const accessors = Array.isArray(gltf.accessors) ? gltf.accessors : [];
  const nodes = Array.isArray(gltf.nodes) ? gltf.nodes : [];
  const animationsRaw = Array.isArray(gltf.animations) ? gltf.animations : [];

  let triangleCount = 0;
  for (const mesh of meshes) {
    const primitives = Array.isArray(mesh?.primitives) ? mesh.primitives : [];
    for (const prim of primitives) {
      const mode = prim?.mode ?? 4; // 4 = TRIANGLES
      if (mode !== 4 && mode !== 5 && mode !== 6) continue;
      if (Number.isInteger(prim.indices) && accessors[prim.indices]) {
        const count = Number(accessors[prim.indices].count || 0);
        triangleCount += mode === 4 ? Math.floor(count / 3) : Math.max(0, count - 2);
      } else if (Number.isInteger(prim?.attributes?.POSITION) && accessors[prim.attributes.POSITION]) {
        const count = Number(accessors[prim.attributes.POSITION].count || 0);
        triangleCount += mode === 4 ? Math.floor(count / 3) : Math.max(0, count - 2);
      }
    }
  }

  const nodeNames = [];
  for (let i = 0; i < nodes.length && nodeNames.length < 64; i++) {
    const n = nodes[i]?.name;
    if (typeof n === 'string' && n.trim()) {
      nodeNames.push(n.trim().slice(0, 64));
    }
  }

  const animations = [];
  for (let i = 0; i < animationsRaw.length && animations.length < 64; i++) {
    const anim = animationsRaw[i];
    const name =
      typeof anim?.name === 'string' && anim.name.trim()
        ? anim.name.trim().slice(0, 80)
        : `Clip_${i + 1}`;
    const samplers = Array.isArray(anim?.samplers) ? anim.samplers : [];
    const channels = Array.isArray(anim?.channels) ? anim.channels : [];
    let maxDur = 0;
    for (const smp of samplers) {
      const dur = getAccessorMaxTime(gltf, smp?.input);
      if (dur > maxDur) maxDur = dur;
    }
    animations.push({
      name,
      durationSec: Math.round(maxDur * 100) / 100,
      channelCount: channels.length,
    });
  }

  const { detectedPlayerEffect, detectedAssetVfx } = extractLuminaVfxExtras(gltf);
  const detectedBossSkills = extractBossSkillsFromGltf(gltf, animations);
  const { detectedDamageZones, detectedSkills: detectedCharacterSkills } = extractCharacterSkillsFromGltf(
    gltf,
    animations
  );

  return {
    ok: true,
    meta: {
      meshCount: meshes.length,
      triangleCount,
      nodeNames,
      animations,
      sizeBytes: buf.length,
      detectedPlayerEffect,
      detectedAssetVfx,
      detectedBossSkills,
      detectedDamageZones,
      detectedCharacterSkills,
    },
  };
}

function parseGlbJsonChunk(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 20) {
    return { ok: false, error: 'File .glb không hợp lệ hoặc bị rỗng.' };
  }
  if (buf.readUInt32LE(0) !== GLB_MAGIC || buf.readUInt32LE(4) !== 2) {
    return { ok: false, error: 'File không đúng định dạng glTF 2.0 Binary (.glb).' };
  }
  const len0 = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== CHUNK_TYPE_JSON || 20 + len0 > buf.length) {
    return { ok: false, error: 'Không tìm thấy JSON chunk hợp lệ trong file .glb.' };
  }
  try {
    const text = buf.subarray(20, 20 + len0).toString('utf8').replace(/\0+$/, '').trim();
    return { ok: true, gltf: JSON.parse(text) };
  } catch {
    return { ok: false, error: 'Không thể giải mã JSON metadata bên trong file .glb.' };
  }
}

const TERRAIN_NAME_PREFIX = {
  GROUND: /^lumina_ground/i,
  TRAIL: /^lumina_trail/i,
  WATER: /^lumina_water/i,
  BANK: /^lumina_bank/i,
};

/**
 * Validates + summarises a Terrain Material `.glb` (no DOM, header-only parse).
 *  - GROUND / TRAIL / WATER: needs >= 1 material (prefers `Lumina_Ground|Trail|Water*`); GROUND/TRAIL warn
 *    when no embedded baseColor texture is found (the flat baseColorFactor is then used).
 *  - BRIDGE: needs a node named Deck* (Rail*, Post*, Ramp* optional).
 *  - GROUND_COVER: needs at least one Grass_* or Pebble_* node.
 */
export function inspectTerrainGlbBuffer(buf, kind) {
  const parsed = parseGlbJsonChunk(buf);
  if (!parsed.ok) return parsed;
  const gltf = parsed.gltf;
  const materials = Array.isArray(gltf.materials) ? gltf.materials : [];
  const nodes = Array.isArray(gltf.nodes) ? gltf.nodes : [];
  const images = Array.isArray(gltf.images) ? gltf.images : [];
  const materialNames = materials
    .map((m) => (typeof m?.name === 'string' ? m.name.trim().slice(0, 64) : ''))
    .filter(Boolean)
    .slice(0, 16);
  const nodeNames = nodes
    .map((n) => (typeof n?.name === 'string' ? n.name.trim().slice(0, 64) : ''))
    .filter(Boolean)
    .slice(0, 48);

  const warnings = [];
  const luminaExtras = {};
  const collect = (ex) => {
    if (!ex || typeof ex !== 'object') return;
    for (const k of ['luminaTerrainMaterial', 'luminaWater', 'luminaGroundCover']) {
      if (ex[k] && typeof ex[k] === 'object') luminaExtras[k] = ex[k];
    }
  };
  collect(gltf.asset?.extras);
  collect(gltf.scene !== undefined ? gltf.scenes?.[gltf.scene]?.extras : undefined);
  for (const n of nodes) collect(n?.extras);

  if (kind === 'GROUND' || kind === 'TRAIL' || kind === 'WATER' || kind === 'BANK') {
    if (materials.length === 0) {
      return { ok: false, error: 'File .glb không có material nào (cần material PBR đặt tên Lumina_*).' };
    }
    const re = TERRAIN_NAME_PREFIX[kind];
    if (!materialNames.some((n) => re.test(n))) {
      const expected =
        kind === 'GROUND' ? 'Ground' : kind === 'TRAIL' ? 'Trail' : kind === 'BANK' ? 'Bank' : 'Water';
      warnings.push(
        `Không thấy material tên "Lumina_${expected}*" — sẽ dùng material đầu tiên.`
      );
    }
    if (kind !== 'WATER' && images.length === 0) {
      warnings.push('Không có texture nhúng — chỉ dùng baseColorFactor (bề mặt sẽ không có chi tiết).');
    }
  } else if (kind === 'BRIDGE') {
    if (!nodeNames.some((n) => /^deck/i.test(n))) {
      return { ok: false, error: 'Cầu cần ít nhất 1 node tên "Deck*" (ván cầu).' };
    }
    if (!Array.isArray(gltf.meshes) || gltf.meshes.length === 0) {
      return { ok: false, error: 'File cầu không chứa mesh.' };
    }
  } else if (kind === 'GROUND_COVER') {
    if (!nodeNames.some((n) => /^(grass|pebble)_/i.test(n))) {
      return { ok: false, error: 'Ground-cover cần ít nhất 1 node tên "Grass_*" hoặc "Pebble_*".' };
    }
  } else {
    return { ok: false, error: 'Loại vật liệu không hợp lệ.' };
  }

  return {
    ok: true,
    info: {
      kind,
      materialNames,
      nodeNames,
      imageCount: images.length,
      animationCount: Array.isArray(gltf.animations) ? gltf.animations.length : 0,
      extras: luminaExtras,
      warnings,
      sizeBytes: buf.length,
    },
  };
}
