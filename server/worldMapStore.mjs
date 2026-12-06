import crypto from 'node:crypto';
import { normalizeLocalizedText } from '../shared/i18n.mjs';
import { recordAdminAuditLog } from './auditLogs.mjs';

export const VALID_MAP_TYPES = Object.freeze(['open_world', 'pvp_arena']);
export const VALID_MAP_SHAPES = Object.freeze(['CIRCLE', 'ROUNDED_RECT', 'POLYGON']);
export const VALID_ZONE_SHAPES = Object.freeze(['CIRCLE', 'RECT', 'POLYGON']);
export const VALID_ANIMATION_MODES = Object.freeze(['NONE', 'SHADER_SWAY', 'POOLED_TRIGGER']);
export const VALID_COLLIDER_TYPES = Object.freeze(['NONE', 'SOLID_PRIMITIVE', 'SENSOR_TRIGGER']);
export const VALID_PLACEMENT_MODES = Object.freeze(['WHOLE_ZONE', 'POLYGON_REGION']);

export const DEFAULT_SCALE_DISTRIBUTION = Object.freeze([
  { label: 'small', scale: 0.8, probability: 0.25 },
  { label: 'medium', scale: 1.0, probability: 0.5 },
  { label: 'large', scale: 1.25, probability: 0.2 },
  { label: 'giant', scale: 1.6, probability: 0.05 },
]);

function sanitizeId(raw, prefix = 'ent') {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return s || `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

function sanitizeSlug(raw, fallback) {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return s || fallback.replace(/_/g, '-');
}

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizePolygonPoints(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const pt of raw) {
    if (Array.isArray(pt) && pt.length >= 2) {
      const x = Number(pt[0]);
      const z = Number(pt[1]);
      if (Number.isFinite(x) && Number.isFinite(z)) {
        out.push({ x: Number(x.toFixed(4)), z: Number(z.toFixed(4)) });
      }
    } else if (pt && typeof pt === 'object') {
      const x = Number(pt.x);
      const z = Number(pt.z ?? pt.y);
      if (Number.isFinite(x) && Number.isFinite(z)) {
        out.push({ x: Number(x.toFixed(4)), z: Number(z.toFixed(4)) });
      }
    }
  }
  return out;
}

function normalizeScaleDistribution(raw) {
  const buildEntry = (label, entry) => {
    const rawMin = entry.minScale !== undefined && entry.minScale !== null ? Number(entry.minScale) : NaN;
    const rawMax = entry.maxScale !== undefined && entry.maxScale !== null ? Number(entry.maxScale) : NaN;
    const rawScale = entry.scale !== undefined && entry.scale !== null ? Number(entry.scale) : NaN;
    const hasRange = Number.isFinite(rawMin) && Number.isFinite(rawMax) && rawMin > 0 && rawMax > 0;
    const minScale = hasRange ? Math.min(rawMin, rawMax) : (Number.isFinite(rawScale) && rawScale > 0 ? rawScale : 1.0);
    const maxScale = hasRange ? Math.max(rawMin, rawMax) : minScale;
    const scale = Number.isFinite(rawScale) && rawScale > 0 ? rawScale : (minScale + maxScale) / 2;
    const probability = Number(entry.probability ?? entry.weight ?? 0);
    return {
      label: String(label).trim().slice(0, 32) || 'medium',
      scale: Number(scale.toFixed(4)),
      minScale: Number(minScale.toFixed(4)),
      maxScale: Number(maxScale.toFixed(4)),
      probability: Number.isFinite(probability) ? Number(probability.toFixed(6)) : 0,
    };
  };
  if (Array.isArray(raw) && raw.length > 0) {
    const out = [];
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue;
      out.push(buildEntry(entry.label ?? entry.bucket ?? 'medium', entry));
    }
    if (out.length > 0) return out;
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const out = [];
    for (const [label, val] of Object.entries(raw)) {
      if (val && typeof val === 'object') {
        out.push(buildEntry(label, val));
      }
    }
    if (out.length > 0) return out;
  }
  return DEFAULT_SCALE_DISTRIBUTION.map((e) => ({ ...e }));
}

function mapMapRow(r) {
  return {
    id: r.id,
    slug: r.slug,
    mapType: VALID_MAP_TYPES.includes(r.map_type) ? r.map_type : 'open_world',
    name: normalizeLocalizedText(r.name_i18n, r.id),
    description: normalizeLocalizedText(r.description_i18n, ''),
    lore: normalizeLocalizedText(r.lore_i18n, ''),
    shape: VALID_MAP_SHAPES.includes(r.shape) ? r.shape : 'ROUNDED_RECT',
    originX: Number(r.origin_x ?? 0),
    originZ: Number(r.origin_z ?? 0),
    width: Number(r.width ?? 256),
    height: Number(r.height ?? 256),
    polygon: normalizePolygonPoints(r.polygon_points),
    blendWidth: Number(r.blend_width ?? 32),
    blendNoiseScale: Number(r.blend_noise_scale ?? 0.04),
    themeConfig: r.theme_config && typeof r.theme_config === 'object' ? r.theme_config : {},
    sortOrder: Number(r.sort_order ?? 0),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapZoneRow(r) {
  return {
    id: r.id,
    mapId: r.map_id,
    name: normalizeLocalizedText(r.name_i18n, r.id),
    description: normalizeLocalizedText(r.description_i18n, ''),
    lore: normalizeLocalizedText(r.lore_i18n, ''),
    shape: VALID_ZONE_SHAPES.includes(r.shape) ? r.shape : 'CIRCLE',
    centerX: Number(r.center_x ?? 0),
    centerZ: Number(r.center_z ?? 0),
    radius: Number(r.radius ?? 48),
    polygon: normalizePolygonPoints(r.polygon_points),
    recommendedLevelMin: Number(r.recommended_level_min ?? 1),
    recommendedLevelMax: Number(r.recommended_level_max ?? 5),
    fogRevealRadius: Number(r.fog_reveal_radius ?? 32),
    isSafeZone: Boolean(r.is_safe_zone),
    sortOrder: Number(r.sort_order ?? 0),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapAssetDefRow(r) {
  return {
    id: r.id,
    isSpecial: Boolean(r.is_special),
    name: normalizeLocalizedText(r.name_i18n, r.id),
    description: normalizeLocalizedText(r.description_i18n, ''),
    lore: normalizeLocalizedText(r.lore_i18n, ''),
    defaultSkinId: r.default_skin_id || null,
    animationMode: VALID_ANIMATION_MODES.includes(r.animation_mode) ? r.animation_mode : 'NONE',
    colliderType: VALID_COLLIDER_TYPES.includes(r.collider_type) ? r.collider_type : 'NONE',
    colliderConfig: r.collider_config && typeof r.collider_config === 'object' ? r.collider_config : {},
    specialEffects: Array.isArray(r.special_effects) ? r.special_effects : [],
    idleVfxId: r.idle_vfx_id || null,
    triggerVfxId: r.trigger_vfx_id || null,
    harvestLootTableId: r.harvest_loot_table_id || null,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapZoneSpawnRow(r) {
  return {
    id: r.id,
    zoneId: r.zone_id,
    assetId: r.asset_id,
    skinId: r.skin_id || null,
    placementMode: VALID_PLACEMENT_MODES.includes(r.placement_mode) ? r.placement_mode : 'WHOLE_ZONE',
    regionPolygon: normalizePolygonPoints(r.region_polygon),
    targetCount: Number(r.target_count ?? 12),
    frequencyWeight: Number(r.frequency_weight ?? 1),
    minSpacingM: Number(r.min_spacing_m ?? 4),
    scaleDistribution: normalizeScaleDistribution(r.scale_distribution),
    randomRotationY: r.random_rotation_y !== false,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function buildConflictResponse(entityLabel, currentUpdatedAt) {
  return {
    ok: false,
    status: 409,
    code: 'OPTIMISTIC_LOCK_CONFLICT',
    error: `${entityLabel} đã được chỉnh sửa bởi phiên khác. Vui lòng tải lại trước khi lưu.`,
    currentUpdatedAt,
  };
}

export class WorldMapStore {
  constructor(getPoolFn) {
    this._getPool = typeof getPoolFn === 'function' ? getPoolFn : () => null;
    this._memMaps = new Map();
    this._memZones = new Map();
    this._memAssets = new Map();
    this._memSpawns = new Map();
    this._memFog = new Map();
  }

  _pool() {
    try {
      return this._getPool() || null;
    } catch {
      return null;
    }
  }

  // =========================================================================
  // MAPS CRUD
  // =========================================================================

  async listMaps() {
    const pool = this._pool();
    if (!pool) {
      return Array.from(this._memMaps.values()).sort((a, b) => a.sortOrder - b.sortOrder);
    }
    const res = await pool.query(`
      SELECT id, slug, map_type, name_i18n, description_i18n, lore_i18n,
             shape, origin_x, origin_z, width, height, polygon_points,
             blend_width, blend_noise_scale, theme_config, sort_order, updated_at
      FROM maps
      ORDER BY sort_order ASC, id ASC
    `);
    return res.rows.map(mapMapRow);
  }

  async getMapById(id) {
    const pool = this._pool();
    if (!pool) return this._memMaps.get(id) || null;
    const res = await pool.query(
      `SELECT id, slug, map_type, name_i18n, description_i18n, lore_i18n,
              shape, origin_x, origin_z, width, height, polygon_points,
              blend_width, blend_noise_scale, theme_config, sort_order, updated_at
       FROM maps WHERE id = $1`,
      [id]
    );
    return res.rowCount > 0 ? mapMapRow(res.rows[0]) : null;
  }

  async upsertMap(payload, { adminId = 'admin', expectedUpdatedAt = null, isUpdate = false } = {}) {
    const id = sanitizeId(payload.id, 'map');
    const slug = sanitizeSlug(payload.slug, id);
    const mapType = VALID_MAP_TYPES.includes(payload.mapType) ? payload.mapType : 'open_world';
    const name = normalizeLocalizedText(payload.name, id);
    const description = normalizeLocalizedText(payload.description, '');
    const lore = normalizeLocalizedText(payload.lore, '');
    const shape = VALID_MAP_SHAPES.includes(payload.shape) ? payload.shape : 'ROUNDED_RECT';
    const originX = Number(clampNum(payload.originX, -100000, 100000, 0).toFixed(4));
    const originZ = Number(clampNum(payload.originZ, -100000, 100000, 0).toFixed(4));
    const width = Number(clampNum(payload.width, 16, 100000, 256).toFixed(4));
    const height = Number(clampNum(payload.height, 16, 100000, 256).toFixed(4));
    const polygon = normalizePolygonPoints(payload.polygon ?? payload.polygonPoints);
    const blendWidth = Number(clampNum(payload.blendWidth, 0, 256, 32).toFixed(4));
    const blendNoiseScale = Number(clampNum(payload.blendNoiseScale, 0.001, 2, 0.04).toFixed(6));
    const themeConfig = payload.themeConfig && typeof payload.themeConfig === 'object' ? payload.themeConfig : {};
    const sortOrder = Math.round(clampNum(payload.sortOrder, -1000, 100000, 0));

    const pool = this._pool();
    if (!pool) {
      const existing = this._memMaps.get(id);
      if (isUpdate && !existing) {
        return { ok: false, status: 404, error: `Map "${id}" không tồn tại.` };
      }
      if (expectedUpdatedAt && existing && existing.updatedAt !== expectedUpdatedAt) {
        return buildConflictResponse(`Map "${id}"`, existing.updatedAt);
      }
      const saved = {
        id, slug, mapType, name, description, lore, shape, originX, originZ,
        width, height, polygon, blendWidth, blendNoiseScale, themeConfig, sortOrder,
        updatedAt: new Date().toISOString(),
      };
      this._memMaps.set(id, saved);
      return { ok: true, map: saved };
    }

    const existing = await this.getMapById(id);
    if (isUpdate && !existing) {
      return { ok: false, status: 404, error: `Map "${id}" không tồn tại.` };
    }

    if (existing) {
      const params = [
        slug, mapType, JSON.stringify(name), JSON.stringify(description), JSON.stringify(lore),
        shape, originX, originZ, width, height, JSON.stringify(polygon),
        blendWidth, blendNoiseScale, JSON.stringify(themeConfig), sortOrder, id,
      ];
      let sql = `
        UPDATE maps
        SET slug = $1, map_type = $2, name_i18n = $3::jsonb, description_i18n = $4::jsonb,
            lore_i18n = $5::jsonb, shape = $6, origin_x = $7, origin_z = $8,
            width = $9, height = $10, polygon_points = $11::jsonb,
            blend_width = $12, blend_noise_scale = $13, theme_config = $14::jsonb,
            sort_order = $15, updated_at = NOW()
        WHERE id = $16
      `;
      if (expectedUpdatedAt) {
        params.push(expectedUpdatedAt);
        sql += ` AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $17::timestamptz)`;
      }
      sql += ` RETURNING *`;
      const res = await pool.query(sql, params);
      if (res.rowCount === 0 && expectedUpdatedAt) {
        const fresh = await this.getMapById(id);
        return buildConflictResponse(`Map "${id}"`, fresh?.updatedAt || null);
      }
      const saved = mapMapRow(res.rows[0]);
      await recordAdminAuditLog(pool, {
        adminId,
        action: 'UPDATE_DRAFT',
        entityType: 'maps',
        entityId: id,
        summary: `Cập nhật Map "${id}" (${mapType}, ${shape})`,
      });
      return { ok: true, map: saved };
    }

    const res = await pool.query(
      `INSERT INTO maps (
         id, slug, map_type, name_i18n, description_i18n, lore_i18n,
         shape, origin_x, origin_z, width, height, polygon_points,
         blend_width, blend_noise_scale, theme_config, sort_order
       )
       VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15::jsonb,$16)
       RETURNING *`,
      [
        id, slug, mapType, JSON.stringify(name), JSON.stringify(description), JSON.stringify(lore),
        shape, originX, originZ, width, height, JSON.stringify(polygon),
        blendWidth, blendNoiseScale, JSON.stringify(themeConfig), sortOrder,
      ]
    );
    const saved = mapMapRow(res.rows[0]);
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'UPDATE_DRAFT',
      entityType: 'maps',
      entityId: id,
      summary: `Tạo mới Map "${id}" (${mapType}, ${shape})`,
    });
    return { ok: true, map: saved };
  }

  async deleteMap(id, { adminId = 'admin' } = {}) {
    const pool = this._pool();
    if (!pool) {
      const existed = this._memMaps.delete(id);
      return existed ? { ok: true, id } : { ok: false, status: 404, error: `Map "${id}" không tồn tại.` };
    }
    const res = await pool.query('DELETE FROM maps WHERE id = $1 RETURNING id', [id]);
    if (res.rowCount === 0) {
      return { ok: false, status: 404, error: `Map "${id}" không tồn tại.` };
    }
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'UPDATE_DRAFT',
      entityType: 'maps',
      entityId: id,
      summary: `Xóa Map "${id}"`,
    });
    return { ok: true, id };
  }

  // =========================================================================
  // ZONES CRUD
  // =========================================================================

  async listZones({ mapId = null } = {}) {
    const pool = this._pool();
    if (!pool) {
      let arr = Array.from(this._memZones.values());
      if (mapId) arr = arr.filter((z) => z.mapId === mapId);
      return arr.sort((a, b) => a.sortOrder - b.sortOrder);
    }
    const params = [];
    let sql = `
      SELECT id, map_id, name_i18n, description_i18n, lore_i18n,
             shape, center_x, center_z, radius, polygon_points,
             recommended_level_min, recommended_level_max, fog_reveal_radius,
             is_safe_zone, sort_order, updated_at
      FROM zones
    `;
    if (mapId) {
      params.push(mapId);
      sql += ` WHERE map_id = $1`;
    }
    sql += ` ORDER BY map_id ASC, sort_order ASC, id ASC`;
    const res = await pool.query(sql, params);
    return res.rows.map(mapZoneRow);
  }

  async getZoneById(id) {
    const pool = this._pool();
    if (!pool) return this._memZones.get(id) || null;
    const res = await pool.query('SELECT * FROM zones WHERE id = $1', [id]);
    return res.rowCount > 0 ? mapZoneRow(res.rows[0]) : null;
  }

  async upsertZone(payload, { adminId = 'admin', expectedUpdatedAt = null, isUpdate = false } = {}) {
    const id = sanitizeId(payload.id, 'zone');
    const mapId = String(payload.mapId ?? '').trim();
    if (!mapId) {
      return { ok: false, status: 400, error: 'Zone bắt buộc có mapId.' };
    }
    const name = normalizeLocalizedText(payload.name, id);
    const description = normalizeLocalizedText(payload.description, '');
    const lore = normalizeLocalizedText(payload.lore, '');
    const shape = VALID_ZONE_SHAPES.includes(payload.shape) ? payload.shape : 'CIRCLE';
    const centerX = Number(clampNum(payload.centerX, -100000, 100000, 0).toFixed(4));
    const centerZ = Number(clampNum(payload.centerZ, -100000, 100000, 0).toFixed(4));
    const radius = Number(clampNum(payload.radius, 4, 50000, 48).toFixed(4));
    const polygon = normalizePolygonPoints(payload.polygon ?? payload.polygonPoints);
    const recommendedLevelMin = Math.round(clampNum(payload.recommendedLevelMin, 1, 999, 1));
    const recommendedLevelMax = Math.max(
      recommendedLevelMin,
      Math.round(clampNum(payload.recommendedLevelMax, 1, 999, 5))
    );
    const fogRevealRadius = Number(clampNum(payload.fogRevealRadius, 8, 512, 32).toFixed(4));
    const isSafeZone = Boolean(payload.isSafeZone);
    const sortOrder = Math.round(clampNum(payload.sortOrder, -1000, 100000, 0));

    const pool = this._pool();
    if (!pool) {
      const existing = this._memZones.get(id);
      if (isUpdate && !existing) {
        return { ok: false, status: 404, error: `Zone "${id}" không tồn tại.` };
      }
      if (expectedUpdatedAt && existing && existing.updatedAt !== expectedUpdatedAt) {
        return buildConflictResponse(`Zone "${id}"`, existing.updatedAt);
      }
      const saved = {
        id, mapId, name, description, lore, shape, centerX, centerZ, radius,
        polygon, recommendedLevelMin, recommendedLevelMax, fogRevealRadius,
        isSafeZone, sortOrder, updatedAt: new Date().toISOString(),
      };
      this._memZones.set(id, saved);
      return { ok: true, zone: saved };
    }

    const existing = await this.getZoneById(id);
    if (isUpdate && !existing) {
      return { ok: false, status: 404, error: `Zone "${id}" không tồn tại.` };
    }

    if (existing) {
      const params = [
        mapId, JSON.stringify(name), JSON.stringify(description), JSON.stringify(lore),
        shape, centerX, centerZ, radius, JSON.stringify(polygon),
        recommendedLevelMin, recommendedLevelMax, fogRevealRadius, isSafeZone, sortOrder, id,
      ];
      let sql = `
        UPDATE zones
        SET map_id = $1, name_i18n = $2::jsonb, description_i18n = $3::jsonb, lore_i18n = $4::jsonb,
            shape = $5, center_x = $6, center_z = $7, radius = $8, polygon_points = $9::jsonb,
            recommended_level_min = $10, recommended_level_max = $11, fog_reveal_radius = $12,
            is_safe_zone = $13, sort_order = $14, updated_at = NOW()
        WHERE id = $15
      `;
      if (expectedUpdatedAt) {
        params.push(expectedUpdatedAt);
        sql += ` AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $16::timestamptz)`;
      }
      sql += ` RETURNING *`;
      const res = await pool.query(sql, params);
      if (res.rowCount === 0 && expectedUpdatedAt) {
        const fresh = await this.getZoneById(id);
        return buildConflictResponse(`Zone "${id}"`, fresh?.updatedAt || null);
      }
      const saved = mapZoneRow(res.rows[0]);
      await recordAdminAuditLog(pool, {
        adminId,
        action: 'UPDATE_DRAFT',
        entityType: 'zones',
        entityId: id,
        summary: `Cập nhật Zone "${id}" (map=${mapId}, shape=${shape})`,
      });
      return { ok: true, zone: saved };
    }

    const res = await pool.query(
      `INSERT INTO zones (
         id, map_id, name_i18n, description_i18n, lore_i18n,
         shape, center_x, center_z, radius, polygon_points,
         recommended_level_min, recommended_level_max, fog_reveal_radius, is_safe_zone, sort_order
       )
       VALUES ($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15)
       RETURNING *`,
      [
        id, mapId, JSON.stringify(name), JSON.stringify(description), JSON.stringify(lore),
        shape, centerX, centerZ, radius, JSON.stringify(polygon),
        recommendedLevelMin, recommendedLevelMax, fogRevealRadius, isSafeZone, sortOrder,
      ]
    );
    const saved = mapZoneRow(res.rows[0]);
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'UPDATE_DRAFT',
      entityType: 'zones',
      entityId: id,
      summary: `Tạo mới Zone "${id}" (map=${mapId}, shape=${shape})`,
    });
    return { ok: true, zone: saved };
  }

  async deleteZone(id, { adminId = 'admin' } = {}) {
    const pool = this._pool();
    if (!pool) {
      const existed = this._memZones.delete(id);
      return existed ? { ok: true, id } : { ok: false, status: 404, error: `Zone "${id}" không tồn tại.` };
    }
    const res = await pool.query('DELETE FROM zones WHERE id = $1 RETURNING id', [id]);
    if (res.rowCount === 0) {
      return { ok: false, status: 404, error: `Zone "${id}" không tồn tại.` };
    }
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'UPDATE_DRAFT',
      entityType: 'zones',
      entityId: id,
      summary: `Xóa Zone "${id}"`,
    });
    return { ok: true, id };
  }

  // =========================================================================
  // ASSET DEFINITIONS CRUD
  // =========================================================================

  async listAssetDefinitions() {
    const pool = this._pool();
    if (!pool) {
      return Array.from(this._memAssets.values()).sort((a, b) => a.id.localeCompare(b.id));
    }
    const res = await pool.query(`
      SELECT id, is_special, name_i18n, description_i18n, lore_i18n,
             default_skin_id, animation_mode, collider_type, collider_config,
             special_effects, idle_vfx_id, trigger_vfx_id, harvest_loot_table_id, updated_at
      FROM asset_definitions
      ORDER BY is_special DESC, id ASC
    `);
    return res.rows.map(mapAssetDefRow);
  }

  async getAssetDefinitionById(id) {
    const pool = this._pool();
    if (!pool) return this._memAssets.get(id) || null;
    const res = await pool.query('SELECT * FROM asset_definitions WHERE id = $1', [id]);
    return res.rowCount > 0 ? mapAssetDefRow(res.rows[0]) : null;
  }

  async upsertAssetDefinition(payload, { adminId = 'admin', expectedUpdatedAt = null, isUpdate = false } = {}) {
    const id = sanitizeId(payload.id, 'asset');
    const isSpecial = Boolean(payload.isSpecial);
    const name = normalizeLocalizedText(payload.name, id);
    const description = normalizeLocalizedText(payload.description, '');
    const lore = normalizeLocalizedText(payload.lore, '');
    const defaultSkinId = payload.defaultSkinId ? String(payload.defaultSkinId).trim() : null;
    const animationMode = VALID_ANIMATION_MODES.includes(payload.animationMode) ? payload.animationMode : 'NONE';
    const colliderType = VALID_COLLIDER_TYPES.includes(payload.colliderType) ? payload.colliderType : 'NONE';
    const colliderConfig = payload.colliderConfig && typeof payload.colliderConfig === 'object' ? payload.colliderConfig : {};
    const specialEffects = Array.isArray(payload.specialEffects) ? payload.specialEffects : [];
    const idleVfxId = payload.idleVfxId ? String(payload.idleVfxId).trim() : null;
    const triggerVfxId = payload.triggerVfxId ? String(payload.triggerVfxId).trim() : null;
    const harvestLootTableId = payload.harvestLootTableId ? String(payload.harvestLootTableId).trim() : null;

    const pool = this._pool();
    if (!pool) {
      const existing = this._memAssets.get(id);
      if (isUpdate && !existing) {
        return { ok: false, status: 404, error: `Asset "${id}" không tồn tại.` };
      }
      if (expectedUpdatedAt && existing && existing.updatedAt !== expectedUpdatedAt) {
        return buildConflictResponse(`Asset "${id}"`, existing.updatedAt);
      }
      const saved = {
        id, isSpecial, name, description, lore, defaultSkinId, animationMode,
        colliderType, colliderConfig, specialEffects, idleVfxId, triggerVfxId,
        harvestLootTableId, updatedAt: new Date().toISOString(),
      };
      this._memAssets.set(id, saved);
      return { ok: true, asset: saved };
    }

    const existing = await this.getAssetDefinitionById(id);
    if (isUpdate && !existing) {
      return { ok: false, status: 404, error: `Asset "${id}" không tồn tại.` };
    }

    if (existing) {
      const params = [
        isSpecial, JSON.stringify(name), JSON.stringify(description), JSON.stringify(lore),
        defaultSkinId, animationMode, colliderType, JSON.stringify(colliderConfig),
        JSON.stringify(specialEffects), idleVfxId, triggerVfxId, harvestLootTableId, id,
      ];
      let sql = `
        UPDATE asset_definitions
        SET is_special = $1, name_i18n = $2::jsonb, description_i18n = $3::jsonb, lore_i18n = $4::jsonb,
            default_skin_id = $5, animation_mode = $6, collider_type = $7, collider_config = $8::jsonb,
            special_effects = $9::jsonb, idle_vfx_id = $10, trigger_vfx_id = $11,
            harvest_loot_table_id = $12, updated_at = NOW()
        WHERE id = $13
      `;
      if (expectedUpdatedAt) {
        params.push(expectedUpdatedAt);
        sql += ` AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $14::timestamptz)`;
      }
      sql += ` RETURNING *`;
      const res = await pool.query(sql, params);
      if (res.rowCount === 0 && expectedUpdatedAt) {
        const fresh = await this.getAssetDefinitionById(id);
        return buildConflictResponse(`Asset "${id}"`, fresh?.updatedAt || null);
      }
      const saved = mapAssetDefRow(res.rows[0]);
      await recordAdminAuditLog(pool, {
        adminId,
        action: 'UPDATE_DRAFT',
        entityType: 'asset_definitions',
        entityId: id,
        summary: `Cập nhật Asset "${id}" (${animationMode}, ${colliderType})`,
      });
      return { ok: true, asset: saved };
    }

    const res = await pool.query(
      `INSERT INTO asset_definitions (
         id, is_special, name_i18n, description_i18n, lore_i18n,
         default_skin_id, animation_mode, collider_type, collider_config,
         special_effects, idle_vfx_id, trigger_vfx_id, harvest_loot_table_id
       )
       VALUES ($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,$13)
       RETURNING *`,
      [
        id, isSpecial, JSON.stringify(name), JSON.stringify(description), JSON.stringify(lore),
        defaultSkinId, animationMode, colliderType, JSON.stringify(colliderConfig),
        JSON.stringify(specialEffects), idleVfxId, triggerVfxId, harvestLootTableId,
      ]
    );
    const saved = mapAssetDefRow(res.rows[0]);
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'UPDATE_DRAFT',
      entityType: 'asset_definitions',
      entityId: id,
      summary: `Tạo mới Asset "${id}" (${animationMode}, ${colliderType})`,
    });
    return { ok: true, asset: saved };
  }

  async deleteAssetDefinition(id, { adminId = 'admin' } = {}) {
    const pool = this._pool();
    if (!pool) {
      const existed = this._memAssets.delete(id);
      return existed ? { ok: true, id } : { ok: false, status: 404, error: `Asset "${id}" không tồn tại.` };
    }
    const res = await pool.query('DELETE FROM asset_definitions WHERE id = $1 RETURNING id', [id]);
    if (res.rowCount === 0) {
      return { ok: false, status: 404, error: `Asset "${id}" không tồn tại.` };
    }
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'UPDATE_DRAFT',
      entityType: 'asset_definitions',
      entityId: id,
      summary: `Xóa Asset "${id}"`,
    });
    return { ok: true, id };
  }

  // =========================================================================
  // ZONE ASSET SPAWNS CRUD
  // =========================================================================

  async listZoneAssetSpawns({ zoneId = null } = {}) {
    const pool = this._pool();
    if (!pool) {
      let arr = Array.from(this._memSpawns.values());
      if (zoneId) arr = arr.filter((s) => s.zoneId === zoneId);
      return arr.sort((a, b) => a.id.localeCompare(b.id));
    }
    const params = [];
    let sql = `
      SELECT id, zone_id, asset_id, skin_id, placement_mode, region_polygon,
             target_count, frequency_weight, min_spacing_m, scale_distribution,
             random_rotation_y, updated_at
      FROM zone_asset_spawns
    `;
    if (zoneId) {
      params.push(zoneId);
      sql += ` WHERE zone_id = $1`;
    }
    sql += ` ORDER BY zone_id ASC, id ASC`;
    const res = await pool.query(sql, params);
    return res.rows.map(mapZoneSpawnRow);
  }

  async getZoneAssetSpawnById(id) {
    const pool = this._pool();
    if (!pool) return this._memSpawns.get(id) || null;
    const res = await pool.query('SELECT * FROM zone_asset_spawns WHERE id = $1', [id]);
    return res.rowCount > 0 ? mapZoneSpawnRow(res.rows[0]) : null;
  }

  async upsertZoneAssetSpawn(payload, { adminId = 'admin', expectedUpdatedAt = null, isUpdate = false } = {}) {
    const id = sanitizeId(payload.id, 'spawn');
    const zoneId = String(payload.zoneId ?? '').trim();
    const assetId = String(payload.assetId ?? '').trim();
    if (!zoneId || !assetId) {
      return { ok: false, status: 400, error: 'Zone Asset Spawn bắt buộc có zoneId và assetId.' };
    }
    const skinId = payload.skinId ? String(payload.skinId).trim() : null;
    const placementMode = VALID_PLACEMENT_MODES.includes(payload.placementMode)
      ? payload.placementMode
      : 'WHOLE_ZONE';
    const regionPolygon = normalizePolygonPoints(payload.regionPolygon);
    const targetCount = Math.round(clampNum(payload.targetCount, 0, 5000, 12));
    const frequencyWeight = Number(clampNum(payload.frequencyWeight, 0, 1000, 1.0).toFixed(4));
    const minSpacingM = Number(clampNum(payload.minSpacingM, 0, 500, 4.0).toFixed(4));
    const scaleDistribution = normalizeScaleDistribution(payload.scaleDistribution);
    const randomRotationY = payload.randomRotationY !== false;

    const pool = this._pool();
    if (!pool) {
      const existing = this._memSpawns.get(id);
      if (isUpdate && !existing) {
        return { ok: false, status: 404, error: `Spawn "${id}" không tồn tại.` };
      }
      if (expectedUpdatedAt && existing && existing.updatedAt !== expectedUpdatedAt) {
        return buildConflictResponse(`ZoneAssetSpawn "${id}"`, existing.updatedAt);
      }
      const saved = {
        id, zoneId, assetId, skinId, placementMode, regionPolygon,
        targetCount, frequencyWeight, minSpacingM, scaleDistribution,
        randomRotationY, updatedAt: new Date().toISOString(),
      };
      this._memSpawns.set(id, saved);
      return { ok: true, spawn: saved };
    }

    const existing = await this.getZoneAssetSpawnById(id);
    if (isUpdate && !existing) {
      return { ok: false, status: 404, error: `Spawn "${id}" không tồn tại.` };
    }

    if (existing) {
      const params = [
        zoneId, assetId, skinId, placementMode, JSON.stringify(regionPolygon),
        targetCount, frequencyWeight, minSpacingM, JSON.stringify(scaleDistribution),
        randomRotationY, id,
      ];
      let sql = `
        UPDATE zone_asset_spawns
        SET zone_id = $1, asset_id = $2, skin_id = $3, placement_mode = $4,
            region_polygon = $5::jsonb, target_count = $6, frequency_weight = $7,
            min_spacing_m = $8, scale_distribution = $9::jsonb,
            random_rotation_y = $10, updated_at = NOW()
        WHERE id = $11
      `;
      if (expectedUpdatedAt) {
        params.push(expectedUpdatedAt);
        sql += ` AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $12::timestamptz)`;
      }
      sql += ` RETURNING *`;
      const res = await pool.query(sql, params);
      if (res.rowCount === 0 && expectedUpdatedAt) {
        const fresh = await this.getZoneAssetSpawnById(id);
        return buildConflictResponse(`ZoneAssetSpawn "${id}"`, fresh?.updatedAt || null);
      }
      const saved = mapZoneSpawnRow(res.rows[0]);
      await recordAdminAuditLog(pool, {
        adminId,
        action: 'UPDATE_DRAFT',
        entityType: 'zone_asset_spawns',
        entityId: id,
        summary: `Cập nhật Spawn "${id}" (zone=${zoneId}, asset=${assetId}, count=${targetCount})`,
      });
      return { ok: true, spawn: saved };
    }

    const res = await pool.query(
      `INSERT INTO zone_asset_spawns (
         id, zone_id, asset_id, skin_id, placement_mode, region_polygon,
         target_count, frequency_weight, min_spacing_m, scale_distribution, random_rotation_y
       )
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10::jsonb,$11)
       RETURNING *`,
      [
        id, zoneId, assetId, skinId, placementMode, JSON.stringify(regionPolygon),
        targetCount, frequencyWeight, minSpacingM, JSON.stringify(scaleDistribution),
        randomRotationY,
      ]
    );
    const saved = mapZoneSpawnRow(res.rows[0]);
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'UPDATE_DRAFT',
      entityType: 'zone_asset_spawns',
      entityId: id,
      summary: `Tạo mới Spawn "${id}" (zone=${zoneId}, asset=${assetId}, count=${targetCount})`,
    });
    return { ok: true, spawn: saved };
  }

  async deleteZoneAssetSpawn(id, { adminId = 'admin' } = {}) {
    const pool = this._pool();
    if (!pool) {
      const existed = this._memSpawns.delete(id);
      return existed ? { ok: true, id } : { ok: false, status: 404, error: `Spawn "${id}" không tồn tại.` };
    }
    const res = await pool.query('DELETE FROM zone_asset_spawns WHERE id = $1 RETURNING id', [id]);
    if (res.rowCount === 0) {
      return { ok: false, status: 404, error: `Spawn "${id}" không tồn tại.` };
    }
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'UPDATE_DRAFT',
      entityType: 'zone_asset_spawns',
      entityId: id,
      summary: `Xóa Spawn "${id}"`,
    });
    return { ok: true, id };
  }

  // =========================================================================
  // FOG OF WAR (Phase 4B — uses existing `player_fog_of_war` table from 0004)
  // =========================================================================

  async getPlayerFogOfWar(playerId, mode, mapId) {
    const pid = String(playerId || '').trim();
    const normMode = String(mode || '').toLowerCase();
    const mid = String(mapId || 'map_meadows_edge').trim();
    if (!pid) return { ok: false, status: 400, error: 'Thiếu playerId.' };
    if (normMode !== 'solo' && normMode !== 'coop') {
      return { ok: false, status: 400, error: 'mode phải là "solo" hoặc "coop".' };
    }
    if (!mid) return { ok: false, status: 400, error: 'Thiếu mapId.' };

    const pool = this._pool();
    if (!pool) {
      const key = `${pid}::${normMode}::${mid}`;
      const row = this._memFog.get(key);
      return {
        ok: true,
        playerId: pid,
        mode: normMode,
        mapId: mid,
        bitsetBase64: row ? row.bitset.toString('base64') : '',
        byteLength: row ? row.bitset.length : 0,
        updatedAt: row ? row.updatedAt : null,
      };
    }

    const res = await pool.query(
      `SELECT revealed_bitset, updated_at
       FROM player_fog_of_war
       WHERE player_id = $1 AND mode = $2 AND map_id = $3`,
      [pid, normMode, mid]
    );
    if (res.rowCount === 0) {
      return {
        ok: true,
        playerId: pid,
        mode: normMode,
        mapId: mid,
        bitsetBase64: '',
        byteLength: 0,
        updatedAt: null,
      };
    }
    const buf = Buffer.isBuffer(res.rows[0].revealed_bitset)
      ? res.rows[0].revealed_bitset
      : Buffer.from(res.rows[0].revealed_bitset || []);
    return {
      ok: true,
      playerId: pid,
      mode: normMode,
      mapId: mid,
      bitsetBase64: buf.toString('base64'),
      byteLength: buf.length,
      updatedAt: res.rows[0].updated_at ? new Date(res.rows[0].updated_at).toISOString() : null,
    };
  }

  async upsertPlayerFogOfWar(playerId, mode, mapId, bitsetBase64, { merge = true } = {}) {
    const pid = String(playerId || '').trim();
    const normMode = String(mode || '').toLowerCase();
    const mid = String(mapId || 'map_meadows_edge').trim();
    if (!pid) return { ok: false, status: 400, error: 'Thiếu playerId.' };
    if (normMode !== 'solo' && normMode !== 'coop') {
      return { ok: false, status: 400, error: 'mode phải là "solo" hoặc "coop".' };
    }
    if (!mid) return { ok: false, status: 400, error: 'Thiếu mapId.' };
    if (typeof bitsetBase64 !== 'string') {
      return { ok: false, status: 400, error: 'bitsetBase64 không hợp lệ.' };
    }

    let incoming = Buffer.from(bitsetBase64, 'base64');
    if (incoming.length > 65536) {
      return { ok: false, status: 413, error: 'Kích thước Fog of War vượt giới hạn 64KB.' };
    }

    const mergeBufs = (prevBuf, nextBuf) => {
      if (!prevBuf || prevBuf.length === 0) return nextBuf;
      const len = Math.max(prevBuf.length, nextBuf.length);
      const out = Buffer.alloc(len);
      for (let i = 0; i < len; i++) {
        out[i] = (i < prevBuf.length ? prevBuf[i] : 0) | (i < nextBuf.length ? nextBuf[i] : 0);
      }
      return out;
    };

    const pool = this._pool();
    if (!pool) {
      const key = `${pid}::${normMode}::${mid}`;
      const existing = this._memFog.get(key);
      const finalBuf = merge && existing ? mergeBufs(existing.bitset, incoming) : incoming;
      const updatedAt = new Date().toISOString();
      this._memFog.set(key, { bitset: finalBuf, updatedAt });
      return {
        ok: true,
        playerId: pid,
        mode: normMode,
        mapId: mid,
        bitsetBase64: finalBuf.toString('base64'),
        byteLength: finalBuf.length,
        updatedAt,
      };
    }

    let finalBuf = incoming;
    if (merge) {
      const prevRes = await pool.query(
        `SELECT revealed_bitset FROM player_fog_of_war WHERE player_id = $1 AND mode = $2 AND map_id = $3`,
        [pid, normMode, mid]
      );
      if (prevRes.rowCount > 0 && prevRes.rows[0].revealed_bitset) {
        const prevBuf = Buffer.isBuffer(prevRes.rows[0].revealed_bitset)
          ? prevRes.rows[0].revealed_bitset
          : Buffer.from(prevRes.rows[0].revealed_bitset);
        finalBuf = mergeBufs(prevBuf, incoming);
      }
    }

    try {
      const res = await pool.query(
        `INSERT INTO player_fog_of_war (player_id, mode, map_id, revealed_bitset, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (player_id, mode, map_id)
         DO UPDATE SET revealed_bitset = EXCLUDED.revealed_bitset, updated_at = NOW()
         RETURNING revealed_bitset, updated_at`,
        [pid, normMode, mid, finalBuf]
      );
      const savedBuf = Buffer.isBuffer(res.rows[0].revealed_bitset)
        ? res.rows[0].revealed_bitset
        : Buffer.from(res.rows[0].revealed_bitset || []);
      return {
        ok: true,
        playerId: pid,
        mode: normMode,
        mapId: mid,
        bitsetBase64: savedBuf.toString('base64'),
        byteLength: savedBuf.length,
        updatedAt: res.rows[0].updated_at ? new Date(res.rows[0].updated_at).toISOString() : null,
      };
    } catch (err) {
      if (err && err.code === '23503') {
        return { ok: false, status: 404, error: `Map "${mid}" không tồn tại.` };
      }
      throw err;
    }
  }
}
