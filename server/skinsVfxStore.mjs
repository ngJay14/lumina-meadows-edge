/**
 * Universal 3D Skins Library (`model_skins`) & VFX Studio (`vfx_definitions`) Store.
 * Backed by PostgreSQL with automatic in-memory fallback when DB is offline.
 * Never selects `asset_blobs.data` in list/metadata queries.
 */

import crypto from 'node:crypto';
import {
  evaluateMobileBudget,
  parseGlbBuffer,
  SKIN_CATEGORIES,
  SKIN_CATEGORY_SET,
} from './glbParser.mjs';

const VALID_UNLOCK_TYPES = new Set(['FREE', 'STORE', 'EVENT']);
const VALID_VFX_TYPES = new Set(['GLB_ANIMATED', 'BILLBOARD', 'PROCEDURAL_SHADER']);
const VALID_ATTACH_SOCKETS = new Set(['GROUND', 'CENTER', 'VFX_ORIGIN', 'RIGHT_HAND', 'TARGET']);

function clampNum(v, fallback, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)) * 1000) / 1000;
}

function sanitizeLocalizedText(raw, fallbackVi = '', fallbackEn = '') {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const vi = String(raw.vi ?? '').trim();
    const en = String(raw.en ?? '').trim();
    return {
      vi: vi || en || fallbackVi,
      en: en || vi || fallbackEn || fallbackVi,
    };
  }
  const s = String(raw ?? '').trim();
  return {
    vi: s || fallbackVi,
    en: s || fallbackEn || fallbackVi,
  };
}

export function sanitizeAnimationBindings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [rawSlot, val] of Object.entries(raw)) {
    const slot = String(rawSlot || '').trim();
    if (!slot || slot.length > 80 || !val || typeof val !== 'object') continue;
    const clipName = String(val.clipName || '').trim();
    if (!clipName) continue;
    const hitTriggerMs =
      val.hitTriggerMs === null || val.hitTriggerMs === undefined || val.hitTriggerMs === ''
        ? null
        : Math.max(0, Math.min(30000, Math.round(Number(val.hitTriggerMs) || 0)));
    const vfxId = val.vfxId ? String(val.vfxId).trim().slice(0, 80) : null;
    out[slot] = {
      clipName: clipName.slice(0, 120),
      speed: clampNum(val.speed, 1.0, 0.1, 4.0),
      loop: val.loop !== undefined ? Boolean(val.loop) : true,
      hitTriggerMs,
      vfxId,
    };
  }
  return out;
}

function formatSkinRow(r) {
  const sha256 = r.blob_sha256 ? String(r.blob_sha256) : null;
  const byteSize = Number(r.blob_byte_size || 0);
  const triangles = Number(r.triangles || 0);
  return {
    id: r.id,
    category: r.category,
    ownerEntityId: r.owner_entity_id || null,
    nameI18n: sanitizeLocalizedText(r.name_i18n, r.id, r.id),
    blobId: r.blob_id !== null && r.blob_id !== undefined ? Number(r.blob_id) : null,
    sha256,
    byteSize,
    mimeType: r.blob_mime_type || 'model/gltf-binary',
    url: sha256 ? `/api/blobs/${sha256}` : null,
    scale: Number(r.scale ?? 1.0),
    offsetY: Number(r.offset_y ?? 0.0),
    rotationY: Number(r.rotation_y ?? 0.0),
    triangles,
    meshes: Number(r.meshes || 0),
    detectedNodes: Array.isArray(r.detected_nodes) ? r.detected_nodes : [],
    detectedAnimations: Array.isArray(r.detected_animations) ? r.detected_animations : [],
    animationBindings:
      r.animation_bindings && typeof r.animation_bindings === 'object' ? r.animation_bindings : {},
    unlockType: r.unlock_type || 'FREE',
    isDefault: Boolean(r.is_default),
    budget: evaluateMobileBudget(r.category, { triangles, byteSize }),
    updatedAt: r.updated_at,
    createdAt: r.created_at,
  };
}

function formatVfxRow(r) {
  return {
    id: r.id,
    nameI18n: sanitizeLocalizedText(r.name_i18n, r.id, r.id),
    descriptionI18n: sanitizeLocalizedText(r.description_i18n, '', ''),
    vfxType: r.vfx_type || 'PROCEDURAL_SHADER',
    skinId: r.skin_id || null,
    skinUrl: r.skin_blob_sha256 ? `/api/blobs/${r.skin_blob_sha256}` : null,
    shaderConfig: r.shader_config && typeof r.shader_config === 'object' ? r.shader_config : {},
    durationMs: Number(r.duration_ms || 600),
    attachSocket: r.attach_socket || 'VFX_ORIGIN',
    scale: Number(r.scale ?? 1.0),
    updatedAt: r.updated_at,
    createdAt: r.created_at,
  };
}

export class SkinsVfxStore {
  constructor(getPoolFn, blobStorage) {
    this._getPool = typeof getPoolFn === 'function' ? getPoolFn : () => null;
    this._blobStorage = blobStorage;
    this._memSkins = new Map();
    this._memVfx = new Map();
  }

  _pool() {
    try {
      return this._getPool() || null;
    } catch {
      return null;
    }
  }

  /**
   * Lists `model_skins` metadata joined with `asset_blobs` metadata (ZERO `SELECT data`).
   */
  async listSkins({ category = '', ownerEntityId = '' } = {}) {
    const pool = this._pool();
    if (!pool) {
      return Array.from(this._memSkins.values())
        .filter((s) => (!category || s.category === category) && (!ownerEntityId || s.ownerEntityId === ownerEntityId))
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    }

    const params = [];
    const where = [];
    if (category && SKIN_CATEGORY_SET.has(category)) {
      params.push(category);
      where.push(`ms.category = $${params.length}`);
    }
    if (ownerEntityId) {
      params.push(ownerEntityId);
      where.push(`ms.owner_entity_id = $${params.length}`);
    }

    const res = await pool.query(
      `SELECT
         ms.id, ms.category, ms.owner_entity_id, ms.name_i18n, ms.blob_id,
         ms.scale, ms.offset_y, ms.rotation_y, ms.triangles, ms.meshes,
         ms.detected_nodes, ms.detected_animations, ms.animation_bindings,
         ms.unlock_type, ms.is_default, ms.updated_at, ms.created_at,
         ab.sha256 AS blob_sha256, ab.byte_size AS blob_byte_size, ab.mime_type AS blob_mime_type
       FROM model_skins ms
       LEFT JOIN asset_blobs ab ON ab.id = ms.blob_id
       ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY ms.updated_at DESC, ms.id ASC`,
      params
    );
    return res.rows.map(formatSkinRow);
  }

  async getSkinById(id) {
    if (!id) return null;
    const pool = this._pool();
    if (!pool) return this._memSkins.get(id) || null;
    const res = await pool.query(
      `SELECT
         ms.id, ms.category, ms.owner_entity_id, ms.name_i18n, ms.blob_id,
         ms.scale, ms.offset_y, ms.rotation_y, ms.triangles, ms.meshes,
         ms.detected_nodes, ms.detected_animations, ms.animation_bindings,
         ms.unlock_type, ms.is_default, ms.updated_at, ms.created_at,
         ab.sha256 AS blob_sha256, ab.byte_size AS blob_byte_size, ab.mime_type AS blob_mime_type
       FROM model_skins ms
       LEFT JOIN asset_blobs ab ON ab.id = ms.blob_id
       WHERE ms.id = $1`,
      [id]
    );
    return res.rowCount > 0 ? formatSkinRow(res.rows[0]) : null;
  }

  /**
   * Uploads a binary `.glb`, parses its binary header/chunks in Node.js (zero DOM),
   * stores the content-addressed blob in `asset_blobs`, and creates a `model_skins` record.
   */
  async createSkinFromGlbBuffer(buffer, meta = {}) {
    const category = String(meta.category || '').trim().toLowerCase();
    if (!SKIN_CATEGORY_SET.has(category)) {
      return { ok: false, error: `Category không hợp lệ. Hỗ trợ: ${SKIN_CATEGORIES.join(', ')}` };
    }

    const parsed = parseGlbBuffer(buffer, category);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }

    const blobRes = await this._blobStorage.put(buffer, 'model/gltf-binary');
    if (!blobRes.ok) {
      return { ok: false, error: blobRes.error };
    }

    const rawId = meta.id ? String(meta.id).trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) : '';
    const id = rawId || `skin_${category}_${crypto.randomBytes(5).toString('hex')}`;
    const ownerEntityId = meta.ownerEntityId ? String(meta.ownerEntityId).trim().slice(0, 80) : null;
    const nameI18n = sanitizeLocalizedText(meta.nameI18n, meta.filename || id, meta.filename || id);
    const scale = clampNum(meta.scale, 1.0, 0.05, 20.0);
    const offsetY = clampNum(meta.offsetY, 0.0, -20.0, 20.0);
    const rotationY = clampNum(meta.rotationY, 0.0, -360.0, 360.0);
    const unlockType = VALID_UNLOCK_TYPES.has(String(meta.unlockType || '').toUpperCase())
      ? String(meta.unlockType).toUpperCase()
      : 'FREE';
    const isDefault = Boolean(meta.isDefault);
    const animationBindings = sanitizeAnimationBindings(meta.animationBindings || {});

    const pool = this._pool();
    if (!pool) {
      const now = new Date().toISOString();
      const skin = {
        id,
        category,
        ownerEntityId,
        nameI18n,
        blobId: blobRes.id,
        sha256: blobRes.sha256,
        byteSize: blobRes.byteSize,
        mimeType: blobRes.mimeType,
        url: blobRes.url,
        scale,
        offsetY,
        rotationY,
        triangles: parsed.triangles,
        meshes: parsed.meshes,
        detectedNodes: parsed.detectedNodes,
        detectedAnimations: parsed.detectedAnimations,
        animationBindings,
        unlockType,
        isDefault,
        budget: parsed.budget,
        updatedAt: now,
        createdAt: now,
      };
      this._memSkins.set(id, skin);
      return { ok: true, skin, deduplicated: blobRes.deduplicated, parsed };
    }

    try {
      await pool.query(
        `INSERT INTO model_skins (
           id, category, owner_entity_id, name_i18n, blob_id,
           scale, offset_y, rotation_y, triangles, meshes,
           detected_nodes, detected_animations, animation_bindings,
           unlock_type, is_default, updated_at
         ) VALUES (
           $1, $2, $3, $4::jsonb, $5,
           $6, $7, $8, $9, $10,
           $11::jsonb, $12::jsonb, $13::jsonb,
           $14, $15, NOW()
         )
         ON CONFLICT (id) DO UPDATE SET
           category = EXCLUDED.category,
           owner_entity_id = EXCLUDED.owner_entity_id,
           name_i18n = EXCLUDED.name_i18n,
           blob_id = EXCLUDED.blob_id,
           scale = EXCLUDED.scale,
           offset_y = EXCLUDED.offset_y,
           rotation_y = EXCLUDED.rotation_y,
           triangles = EXCLUDED.triangles,
           meshes = EXCLUDED.meshes,
           detected_nodes = EXCLUDED.detected_nodes,
           detected_animations = EXCLUDED.detected_animations,
           animation_bindings = EXCLUDED.animation_bindings,
           unlock_type = EXCLUDED.unlock_type,
           is_default = EXCLUDED.is_default,
           updated_at = NOW()`,
        [
          id,
          category,
          ownerEntityId,
          JSON.stringify(nameI18n),
          blobRes.id,
          scale,
          offsetY,
          rotationY,
          parsed.triangles,
          parsed.meshes,
          JSON.stringify(parsed.detectedNodes),
          JSON.stringify(parsed.detectedAnimations),
          JSON.stringify(animationBindings),
          unlockType,
          isDefault,
        ]
      );
      const skin = await this.getSkinById(id);
      return { ok: true, skin, deduplicated: blobRes.deduplicated, parsed };
    } catch (err) {
      return {
        ok: false,
        error: `Không thể lưu model_skins: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  /**
   * Updates transform, name, category, unlock_type, is_default, and animation_bindings of a skin.
   */
  async updateSkin(id, patch = {}) {
    const existing = await this.getSkinById(id);
    if (!existing) {
      return { ok: false, error: 'Không tìm thấy model skin.' };
    }

    const category =
      patch.category && SKIN_CATEGORY_SET.has(String(patch.category).toLowerCase())
        ? String(patch.category).toLowerCase()
        : existing.category;
    const ownerEntityId =
      patch.ownerEntityId !== undefined
        ? patch.ownerEntityId
          ? String(patch.ownerEntityId).trim().slice(0, 80)
          : null
        : existing.ownerEntityId;
    const nameI18n =
      patch.nameI18n !== undefined
        ? sanitizeLocalizedText(patch.nameI18n, existing.nameI18n.vi, existing.nameI18n.en)
        : existing.nameI18n;
    const scale = patch.scale !== undefined ? clampNum(patch.scale, existing.scale, 0.05, 20.0) : existing.scale;
    const offsetY = patch.offsetY !== undefined ? clampNum(patch.offsetY, existing.offsetY, -20.0, 20.0) : existing.offsetY;
    const rotationY =
      patch.rotationY !== undefined ? clampNum(patch.rotationY, existing.rotationY, -360.0, 360.0) : existing.rotationY;
    const animationBindings =
      patch.animationBindings !== undefined
        ? sanitizeAnimationBindings(patch.animationBindings)
        : existing.animationBindings;
    const unlockType =
      patch.unlockType && VALID_UNLOCK_TYPES.has(String(patch.unlockType).toUpperCase())
        ? String(patch.unlockType).toUpperCase()
        : existing.unlockType;
    const isDefault = patch.isDefault !== undefined ? Boolean(patch.isDefault) : existing.isDefault;

    const pool = this._pool();
    if (!pool) {
      const updated = {
        ...existing,
        category,
        ownerEntityId,
        nameI18n,
        scale,
        offsetY,
        rotationY,
        animationBindings,
        unlockType,
        isDefault,
        budget: evaluateMobileBudget(category, { triangles: existing.triangles, byteSize: existing.byteSize }),
        updatedAt: new Date().toISOString(),
      };
      this._memSkins.set(id, updated);
      return { ok: true, skin: updated };
    }

    await pool.query(
      `UPDATE model_skins
       SET category = $2,
           owner_entity_id = $3,
           name_i18n = $4::jsonb,
           scale = $5,
           offset_y = $6,
           rotation_y = $7,
           animation_bindings = $8::jsonb,
           unlock_type = $9,
           is_default = $10,
           updated_at = NOW()
       WHERE id = $1`,
      [
        id,
        category,
        ownerEntityId,
        JSON.stringify(nameI18n),
        scale,
        offsetY,
        rotationY,
        JSON.stringify(animationBindings),
        unlockType,
        isDefault,
      ]
    );

    const skin = await this.getSkinById(id);
    return { ok: true, skin };
  }

  async deleteSkin(id) {
    const pool = this._pool();
    if (!pool) {
      const existed = this._memSkins.delete(id);
      return { ok: existed, deleted: existed };
    }
    const res = await pool.query('DELETE FROM model_skins WHERE id = $1 RETURNING id', [id]);
    return { ok: res.rowCount > 0, deleted: res.rowCount > 0 };
  }

  /**
   * Backfills parsed GLB metadata (`triangles`, `meshes`, `detected_nodes`, `detected_animations`)
   * for any migrated legacy `model_skins` rows that still have `meshes = 0` and `triangles = 0`.
   */
  async backfillMigratedSkinMetadata() {
    const pool = this._pool();
    if (!pool) return 0;
    try {
      const pending = await pool.query(
        `SELECT ms.id, ms.category, ab.sha256
         FROM model_skins ms
         JOIN asset_blobs ab ON ab.id = ms.blob_id
         WHERE ms.meshes = 0 AND ms.triangles = 0
         LIMIT 50`
      );
      let updated = 0;
      for (const row of pending.rows) {
        const blob = await this._blobStorage.getBySha256(row.sha256);
        if (!blob?.data) continue;
        const parsed = parseGlbBuffer(blob.data, row.category);
        if (!parsed.ok) continue;
        await pool.query(
          `UPDATE model_skins
           SET triangles = $2,
               meshes = $3,
               detected_nodes = $4::jsonb,
               detected_animations = $5::jsonb,
               updated_at = NOW()
           WHERE id = $1`,
          [
            row.id,
            parsed.triangles,
            parsed.meshes,
            JSON.stringify(parsed.detectedNodes),
            JSON.stringify(parsed.detectedAnimations),
          ]
        );
        updated += 1;
      }
      return updated;
    } catch {
      return 0;
    }
  }

  // ==================== VFX DEFINITIONS CRUD ====================

  async listVfx() {
    const pool = this._pool();
    if (!pool) {
      return Array.from(this._memVfx.values()).sort((a, b) =>
        String(b.updatedAt).localeCompare(String(a.updatedAt))
      );
    }

    const res = await pool.query(
      `SELECT
         v.id, v.name_i18n, v.description_i18n, v.vfx_type, v.skin_id,
         v.shader_config, v.duration_ms, v.attach_socket, v.scale,
         v.updated_at, v.created_at,
         ab.sha256 AS skin_blob_sha256
       FROM vfx_definitions v
       LEFT JOIN model_skins ms ON ms.id = v.skin_id
       LEFT JOIN asset_blobs ab ON ab.id = ms.blob_id
       ORDER BY v.updated_at DESC, v.id ASC`
    );
    return res.rows.map(formatVfxRow);
  }

  async getVfxById(id) {
    if (!id) return null;
    const pool = this._pool();
    if (!pool) return this._memVfx.get(id) || null;
    const res = await pool.query(
      `SELECT
         v.id, v.name_i18n, v.description_i18n, v.vfx_type, v.skin_id,
         v.shader_config, v.duration_ms, v.attach_socket, v.scale,
         v.updated_at, v.created_at,
         ab.sha256 AS skin_blob_sha256
       FROM vfx_definitions v
       LEFT JOIN model_skins ms ON ms.id = v.skin_id
       LEFT JOIN asset_blobs ab ON ab.id = ms.blob_id
       WHERE v.id = $1`,
      [id]
    );
    return res.rowCount > 0 ? formatVfxRow(res.rows[0]) : null;
  }

  async upsertVfx(payload = {}) {
    const rawId = payload.id ? String(payload.id).trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) : '';
    const id = rawId || `vfx_${crypto.randomBytes(5).toString('hex')}`;
    const nameI18n = sanitizeLocalizedText(payload.nameI18n, id, id);
    const descriptionI18n = sanitizeLocalizedText(payload.descriptionI18n, '', '');
    const vfxType = VALID_VFX_TYPES.has(String(payload.vfxType || '').toUpperCase())
      ? String(payload.vfxType).toUpperCase()
      : 'PROCEDURAL_SHADER';
    const skinId = payload.skinId ? String(payload.skinId).trim().slice(0, 80) : null;
    const shaderConfig =
      payload.shaderConfig && typeof payload.shaderConfig === 'object' && !Array.isArray(payload.shaderConfig)
        ? payload.shaderConfig
        : {};
    const durationMs = Math.max(50, Math.min(60000, Math.round(Number(payload.durationMs) || 600)));
    const attachSocket = VALID_ATTACH_SOCKETS.has(String(payload.attachSocket || '').toUpperCase())
      ? String(payload.attachSocket).toUpperCase()
      : 'VFX_ORIGIN';
    const scale = clampNum(payload.scale, 1.0, 0.05, 20.0);

    const pool = this._pool();
    if (!pool) {
      const now = new Date().toISOString();
      const skin = skinId ? this._memSkins.get(skinId) : null;
      const vfx = {
        id,
        nameI18n,
        descriptionI18n,
        vfxType,
        skinId,
        skinUrl: skin?.url || null,
        shaderConfig,
        durationMs,
        attachSocket,
        scale,
        updatedAt: now,
        createdAt: this._memVfx.get(id)?.createdAt || now,
      };
      this._memVfx.set(id, vfx);
      return { ok: true, vfx };
    }

    try {
      await pool.query(
        `INSERT INTO vfx_definitions (
           id, name_i18n, description_i18n, vfx_type, skin_id,
           shader_config, duration_ms, attach_socket, scale, updated_at
         ) VALUES (
           $1, $2::jsonb, $3::jsonb, $4, $5,
           $6::jsonb, $7, $8, $9, NOW()
         )
         ON CONFLICT (id) DO UPDATE SET
           name_i18n = EXCLUDED.name_i18n,
           description_i18n = EXCLUDED.description_i18n,
           vfx_type = EXCLUDED.vfx_type,
           skin_id = EXCLUDED.skin_id,
           shader_config = EXCLUDED.shader_config,
           duration_ms = EXCLUDED.duration_ms,
           attach_socket = EXCLUDED.attach_socket,
           scale = EXCLUDED.scale,
           updated_at = NOW()`,
        [
          id,
          JSON.stringify(nameI18n),
          JSON.stringify(descriptionI18n),
          vfxType,
          skinId,
          JSON.stringify(shaderConfig),
          durationMs,
          attachSocket,
          scale,
        ]
      );
      const vfx = await this.getVfxById(id);
      return { ok: true, vfx };
    } catch (err) {
      return {
        ok: false,
        error: `Không thể lưu VFX definition: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  async deleteVfx(id) {
    const pool = this._pool();
    if (!pool) {
      const existed = this._memVfx.delete(id);
      return { ok: existed, deleted: existed };
    }
    const res = await pool.query('DELETE FROM vfx_definitions WHERE id = $1 RETURNING id', [id]);
    return { ok: res.rowCount > 0, deleted: res.rowCount > 0 };
  }
}
