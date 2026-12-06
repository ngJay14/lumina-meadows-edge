import crypto from 'node:crypto';
import { normalizeLocalizedText } from '../shared/i18n.mjs';
import { recordAdminAuditLog } from './auditLogs.mjs';

export const VALID_SKILL_OWNER_SCOPES = Object.freeze([
  'UNIVERSAL',
  'CHARACTER',
  'MOB',
  'BOSS',
  'WEAPON',
  'ITEM',
  'ASSET',
]);

export const VALID_SKILL_DELIVERY_TYPES = Object.freeze([
  'MELEE_ARC',
  'PROJECTILE',
  'AOE_RING',
  'AOE_ZONE',
  'DASH_STRIKE',
  'BEAM',
  'SUMMON',
  'BUFF_SELF',
  'DEBUFF_TARGET',
]);

function sanitizeId(raw, prefix = 'skill') {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return s || `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function mapSkillRow(r) {
  return {
    id: r.id,
    name: normalizeLocalizedText(r.name_i18n, r.id),
    description: normalizeLocalizedText(r.description_i18n, ''),
    ownerScope: VALID_SKILL_OWNER_SCOPES.includes(r.owner_scope) ? r.owner_scope : 'UNIVERSAL',
    deliveryType: VALID_SKILL_DELIVERY_TYPES.includes(r.delivery_type) ? r.delivery_type : 'MELEE_ARC',
    cooldownMs: Math.max(0, Math.round(Number(r.cooldown_ms ?? 1500))),
    castTimeMs: Math.max(0, Math.round(Number(r.cast_time_ms ?? 0))),
    rangeM: Math.max(0, Number(r.range_m ?? 3.0)),
    areaRadiusM: Math.max(0, Number(r.area_radius_m ?? 2.0)),
    arcDeg: Math.max(0, Math.min(360, Number(r.arc_deg ?? 90.0))),
    scaleWithEntity: Boolean(r.scale_with_entity),
    damageMultiplier: Math.max(0, Number(r.damage_multiplier ?? 1.0)),
    flatDamage: Math.max(0, Number(r.flat_damage ?? 0)),
    statusEffects: Array.isArray(r.status_effects) ? r.status_effects : [],
    staminaCostFlat: Math.max(0, Number(r.stamina_cost_flat ?? 0)),
    staminaCostPerSec: Math.max(0, Number(r.stamina_cost_per_sec ?? 0)),
    animationSlotKey: String(r.animation_slot_key || 'attack_primary'),
    castVfxId: r.cast_vfx_id || null,
    projectileVfxId: r.projectile_vfx_id || null,
    impactVfxId: r.impact_vfx_id || null,
    telegraphConfig:
      r.telegraph_config && typeof r.telegraph_config === 'object' && !Array.isArray(r.telegraph_config)
        ? r.telegraph_config
        : {},
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapLootTableRow(r) {
  return {
    id: r.id,
    name: normalizeLocalizedText(r.name_i18n, r.id),
    entries: Array.isArray(r.entries) ? r.entries : [],
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapChestRow(r) {
  return {
    id: r.id,
    name: normalizeLocalizedText(r.name_i18n, r.id),
    description: normalizeLocalizedText(r.description_i18n, ''),
    rarity: String(r.rarity || 'COMMON'),
    skinId: r.skin_id || null,
    idleVfxId: r.idle_vfx_id || null,
    openVfxId: r.open_vfx_id || null,
    openAnimationClip: String(r.open_animation_clip || 'chest_open'),
    despawnAfterOpenSec: Math.max(0, Number(r.despawn_after_open_sec ?? 30)),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapPortalRow(r) {
  return {
    id: r.id,
    name: normalizeLocalizedText(r.name_i18n, r.id),
    description: normalizeLocalizedText(r.description_i18n, ''),
    lore: normalizeLocalizedText(r.lore_i18n, ''),
    skinId: r.skin_id || null,
    idleVfxId: r.idle_vfx_id || null,
    activateVfxId: r.activate_vfx_id || null,
    teleportMode: r.teleport_mode === 'WAYPOINT_NETWORK' ? 'WAYPOINT_NETWORK' : 'FIXED_DESTINATION',
    destMapId: r.dest_map_id || null,
    destX: Number(r.dest_x ?? 0),
    destZ: Number(r.dest_z ?? 0),
    unlockedByDefault: Boolean(r.unlocked_by_default),
    zoneId: r.zone_id || null,
    posX: Number(r.pos_x ?? 0),
    posZ: Number(r.pos_z ?? 0),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapMobRow(r) {
  return {
    id: r.id,
    name: normalizeLocalizedText(r.name_i18n, r.id),
    description: normalizeLocalizedText(r.description_i18n, ''),
    lore: normalizeLocalizedText(r.lore_i18n, ''),
    defaultSkinId: r.default_skin_id || null,
    baseHp: Number(r.base_hp ?? 50),
    baseAtk: Number(r.base_atk ?? 10),
    baseDef: Number(r.base_def ?? 0),
    moveSpeed: Number(r.move_speed ?? 3.2),
    aggroRadius: Number(r.aggro_radius ?? 9.0),
    leashRadius: Number(r.leash_radius ?? 18.0),
    colliderConfig: r.collider_config && typeof r.collider_config === 'object' ? r.collider_config : {},
    defaultBehavior: String(r.default_behavior || 'AGGRESSIVE'),
    availableSkillIds: Array.isArray(r.available_skill_ids) ? r.available_skill_ids.map(String) : [],
    expReward: Math.max(0, Math.round(Number(r.exp_reward ?? 25))),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapZoneMobSpawnRow(r) {
  return {
    id: r.id,
    zoneId: r.zone_id,
    mobId: r.mob_id,
    skinId: r.skin_id || null,
    overrideName: r.override_name_i18n ? normalizeLocalizedText(r.override_name_i18n, '') : null,
    overrideDescription: r.override_description_i18n ? normalizeLocalizedText(r.override_description_i18n, '') : null,
    overrideLore: r.override_lore_i18n ? normalizeLocalizedText(r.override_lore_i18n, '') : null,
    levelMin: Math.max(1, Math.round(Number(r.level_min ?? 1))),
    levelMax: Math.max(1, Math.round(Number(r.level_max ?? 5))),
    hp: r.hp !== null && r.hp !== undefined ? Number(r.hp) : null,
    baseDamage: r.base_damage !== null && r.base_damage !== undefined ? Number(r.base_damage) : null,
    spawnCount: Math.max(0, Math.round(Number(r.spawn_count ?? 4))),
    respawnSec: Math.max(0, Math.round(Number(r.respawn_sec ?? 30))),
    spawnAreaPolygon: Array.isArray(r.spawn_area_polygon) ? r.spawn_area_polygon : [],
    skillsConfig: Array.isArray(r.skills_config) ? r.skills_config : [],
    rewardMode: r.reward_mode === 'CHEST_SPAWN' ? 'CHEST_SPAWN' : 'DIRECT_DROP',
    lootTableId: r.loot_table_id || null,
    chestId: r.chest_id || null,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapBossRow(r) {
  return {
    ...mapMobRow(r),
    phasesConfig: Array.isArray(r.phases_config) ? r.phases_config : [],
  };
}

function mapZoneBossPlacementRow(r) {
  return {
    id: r.id,
    zoneId: r.zone_id,
    bossId: r.boss_id,
    skinId: r.skin_id || null,
    arenaX: Number(r.arena_x ?? 0),
    arenaZ: Number(r.arena_z ?? 0),
    arenaRadius: Number(r.arena_radius ?? 14.0),
    overrideName: r.override_name_i18n ? normalizeLocalizedText(r.override_name_i18n, '') : null,
    overrideDescription: r.override_description_i18n ? normalizeLocalizedText(r.override_description_i18n, '') : null,
    overrideLore: r.override_lore_i18n ? normalizeLocalizedText(r.override_lore_i18n, '') : null,
    hp: r.hp !== null && r.hp !== undefined ? Number(r.hp) : null,
    baseDamage: r.base_damage !== null && r.base_damage !== undefined ? Number(r.base_damage) : null,
    skillsConfig: Array.isArray(r.skills_config) ? r.skills_config : [],
    phasesOverride: Array.isArray(r.phases_override) ? r.phases_override : [],
    bossRespawnSec: r.boss_respawn_sec !== null && r.boss_respawn_sec !== undefined ? Number(r.boss_respawn_sec) : null,
    rewardMode: r.reward_mode === 'DIRECT_DROP' ? 'DIRECT_DROP' : 'CHEST_SPAWN',
    lootTableId: r.loot_table_id || null,
    chestId: r.chest_id || null,
    spawnPortalId: r.spawn_portal_id || null,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

export class SkillsWorldStore {
  constructor(getPoolFn) {
    this._getPool = typeof getPoolFn === 'function' ? getPoolFn : () => null;
    this._memSkills = new Map();
    this._memLootTables = new Map();
  }

  _pool() {
    try {
      return this._getPool() || null;
    } catch {
      return null;
    }
  }

  async listSkills() {
    const pool = this._pool();
    if (!pool) return Array.from(this._memSkills.values());
    const res = await pool.query(
      `SELECT id, name_i18n, description_i18n, owner_scope, delivery_type,
              cooldown_ms, cast_time_ms, range_m, area_radius_m, arc_deg, scale_with_entity,
              damage_multiplier, flat_damage, status_effects, stamina_cost_flat, stamina_cost_per_sec,
              animation_slot_key, cast_vfx_id, projectile_vfx_id, impact_vfx_id, telegraph_config, updated_at
       FROM skill_definitions
       ORDER BY owner_scope ASC, id ASC`
    );
    return res.rows.map(mapSkillRow);
  }

  async upsertSkill(raw, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(raw?.id, 'skill');
    const name = normalizeLocalizedText(raw?.name ?? raw?.name_i18n, id);
    const description = normalizeLocalizedText(raw?.description ?? raw?.description_i18n, '');
    const ownerScopeRaw = String(raw?.ownerScope ?? raw?.owner_scope ?? 'UNIVERSAL').toUpperCase();
    const ownerScope = VALID_SKILL_OWNER_SCOPES.includes(ownerScopeRaw) ? ownerScopeRaw : 'UNIVERSAL';
    const deliveryTypeRaw = String(raw?.deliveryType ?? raw?.delivery_type ?? 'MELEE_ARC').toUpperCase();
    if (!VALID_SKILL_DELIVERY_TYPES.includes(deliveryTypeRaw)) {
      return {
        ok: false,
        code: 'INVALID_DELIVERY_TYPE',
        error: `delivery_type không hợp lệ: "${deliveryTypeRaw}".`,
      };
    }

    const cooldownMs = Math.round(clampNum(raw?.cooldownMs ?? raw?.cooldown_ms, 0, 300000, 1500));
    const castTimeMs = Math.round(clampNum(raw?.castTimeMs ?? raw?.cast_time_ms, 0, 30000, 0));
    const rangeM = clampNum(raw?.rangeM ?? raw?.range_m, 0, 120, 3.0);
    const areaRadiusM = clampNum(raw?.areaRadiusM ?? raw?.area_radius_m, 0, 64, 2.0);
    const arcDeg = clampNum(raw?.arcDeg ?? raw?.arc_deg, 0, 360, 90.0);
    const scaleWithEntity = Boolean(raw?.scaleWithEntity ?? raw?.scale_with_entity ?? false);
    const damageMultiplier = clampNum(raw?.damageMultiplier ?? raw?.damage_multiplier, 0, 50, 1.0);
    const flatDamage = clampNum(raw?.flatDamage ?? raw?.flat_damage, 0, 100000, 0);
    const statusEffects = Array.isArray(raw?.statusEffects ?? raw?.status_effects)
      ? (raw.statusEffects ?? raw.status_effects)
      : [];
    const staminaCostFlat = clampNum(raw?.staminaCostFlat ?? raw?.stamina_cost_flat, 0, 500, 0);
    const staminaCostPerSec = clampNum(raw?.staminaCostPerSec ?? raw?.stamina_cost_per_sec, 0, 500, 0);
    const animationSlotKey = String(raw?.animationSlotKey ?? raw?.animation_slot_key ?? 'attack_primary').trim().slice(0, 64) || 'attack_primary';
    const castVfxId = raw?.castVfxId ?? raw?.cast_vfx_id ?? null;
    const projectileVfxId = raw?.projectileVfxId ?? raw?.projectile_vfx_id ?? null;
    const impactVfxId = raw?.impactVfxId ?? raw?.impact_vfx_id ?? null;
    const telegraphConfig =
      (raw?.telegraphConfig ?? raw?.telegraph_config) &&
      typeof (raw?.telegraphConfig ?? raw?.telegraph_config) === 'object' &&
      !Array.isArray(raw?.telegraphConfig ?? raw?.telegraph_config)
        ? (raw.telegraphConfig ?? raw.telegraph_config)
        : {};

    const pool = this._pool();
    if (!pool) {
      const existing = this._memSkills.get(id);
      if (existing && expectedUpdatedAt && existing.updatedAt !== expectedUpdatedAt) {
        return {
          ok: false,
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          error: 'Kỹ năng này đã bị sửa bởi tab khác. Vui lòng tải lại.',
          currentUpdatedAt: existing.updatedAt,
        };
      }
      const saved = {
        id,
        name,
        description,
        ownerScope,
        deliveryType: deliveryTypeRaw,
        cooldownMs,
        castTimeMs,
        rangeM,
        areaRadiusM,
        arcDeg,
        scaleWithEntity,
        damageMultiplier,
        flatDamage,
        statusEffects,
        staminaCostFlat,
        staminaCostPerSec,
        animationSlotKey,
        castVfxId: castVfxId || null,
        projectileVfxId: projectileVfxId || null,
        impactVfxId: impactVfxId || null,
        telegraphConfig,
        updatedAt: new Date().toISOString(),
      };
      this._memSkills.set(id, saved);
      return { ok: true, skill: saved };
    }

    const existsRes = await pool.query('SELECT id, updated_at FROM skill_definitions WHERE id = $1', [id]);
    const isUpdate = existsRes.rowCount > 0;

    if (isUpdate) {
      const params = [
        id,
        JSON.stringify(name),
        JSON.stringify(description),
        ownerScope,
        deliveryTypeRaw,
        cooldownMs,
        castTimeMs,
        rangeM,
        areaRadiusM,
        arcDeg,
        scaleWithEntity,
        damageMultiplier,
        flatDamage,
        JSON.stringify(statusEffects),
        staminaCostFlat,
        staminaCostPerSec,
        animationSlotKey,
        castVfxId || null,
        projectileVfxId || null,
        impactVfxId || null,
        JSON.stringify(telegraphConfig),
      ];
      let sql = `
        UPDATE skill_definitions
        SET name_i18n = $2::jsonb,
            description_i18n = $3::jsonb,
            owner_scope = $4,
            delivery_type = $5,
            cooldown_ms = $6,
            cast_time_ms = $7,
            range_m = $8,
            area_radius_m = $9,
            arc_deg = $10,
            scale_with_entity = $11,
            damage_multiplier = $12,
            flat_damage = $13,
            status_effects = $14::jsonb,
            stamina_cost_flat = $15,
            stamina_cost_per_sec = $16,
            animation_slot_key = $17,
            cast_vfx_id = $18,
            projectile_vfx_id = $19,
            impact_vfx_id = $20,
            telegraph_config = $21::jsonb,
            updated_at = NOW()
        WHERE id = $1
      `;
      if (expectedUpdatedAt) {
        params.push(expectedUpdatedAt);
        sql += ` AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $22::timestamptz)`;
      }
      sql += ` RETURNING *`;

      const res = await pool.query(sql, params);
      if (res.rowCount === 0 && expectedUpdatedAt) {
        return {
          ok: false,
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          error: 'Kỹ năng này đã bị sửa bởi tab/Admin khác. Vui lòng tải lại.',
          currentUpdatedAt: existsRes.rows[0]?.updated_at
            ? new Date(existsRes.rows[0].updated_at).toISOString()
            : null,
        };
      }
      const saved = mapSkillRow(res.rows[0]);
      await recordAdminAuditLog(pool, {
        adminId,
        action: 'UPDATE_DRAFT',
        entityType: 'skill_definitions',
        entityId: id,
        summary: `Cập nhật kỹ năng ${id} (${deliveryTypeRaw}, scaleWithEntity=${scaleWithEntity})`,
      });
      return { ok: true, skill: saved };
    }

    const ins = await pool.query(
      `INSERT INTO skill_definitions (
         id, name_i18n, description_i18n, owner_scope, delivery_type,
         cooldown_ms, cast_time_ms, range_m, area_radius_m, arc_deg, scale_with_entity,
         damage_multiplier, flat_damage, status_effects, stamina_cost_flat, stamina_cost_per_sec,
         animation_slot_key, cast_vfx_id, projectile_vfx_id, impact_vfx_id, telegraph_config, updated_at
       )
       VALUES (
         $1, $2::jsonb, $3::jsonb, $4, $5,
         $6, $7, $8, $9, $10, $11,
         $12, $13, $14::jsonb, $15, $16,
         $17, $18, $19, $20, $21::jsonb, NOW()
       )
       RETURNING *`,
      [
        id,
        JSON.stringify(name),
        JSON.stringify(description),
        ownerScope,
        deliveryTypeRaw,
        cooldownMs,
        castTimeMs,
        rangeM,
        areaRadiusM,
        arcDeg,
        scaleWithEntity,
        damageMultiplier,
        flatDamage,
        JSON.stringify(statusEffects),
        staminaCostFlat,
        staminaCostPerSec,
        animationSlotKey,
        castVfxId || null,
        projectileVfxId || null,
        impactVfxId || null,
        JSON.stringify(telegraphConfig),
      ]
    );
    const saved = mapSkillRow(ins.rows[0]);
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'UPDATE_DRAFT',
      entityType: 'skill_definitions',
      entityId: id,
      summary: `Tạo mới kỹ năng ${id} (${deliveryTypeRaw})`,
    });
    return { ok: true, skill: saved };
  }

  async deleteSkill(id, { adminId = 'admin' } = {}) {
    const safeId = sanitizeId(id, 'skill');
    const pool = this._pool();
    if (!pool) {
      const existed = this._memSkills.delete(safeId);
      return existed ? { ok: true, deletedId: safeId } : { ok: false, error: 'Không tìm thấy kỹ năng.' };
    }
    const res = await pool.query('DELETE FROM skill_definitions WHERE id = $1 RETURNING id', [safeId]);
    if (res.rowCount === 0) {
      return { ok: false, error: `Không tìm thấy kỹ năng "${safeId}".` };
    }
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'DELETE_ENTITY',
      entityType: 'skill_definitions',
      entityId: safeId,
      summary: `Xóa kỹ năng ${safeId}`,
    });
    return { ok: true, deletedId: safeId };
  }

  // --- Phase 5B-ready read helpers for manifest compilation & validation ---

  async listLootTables() {
    const pool = this._pool();
    if (!pool) return Array.from(this._memLootTables.values());
    const res = await pool.query('SELECT id, name_i18n, entries, updated_at FROM loot_tables ORDER BY id ASC');
    return res.rows.map(mapLootTableRow);
  }

  async listChests() {
    const pool = this._pool();
    if (!pool) return [];
    const res = await pool.query('SELECT * FROM chest_definitions ORDER BY id ASC');
    return res.rows.map(mapChestRow);
  }

  async listPortals() {
    const pool = this._pool();
    if (!pool) return [];
    const res = await pool.query('SELECT * FROM portal_definitions ORDER BY id ASC');
    return res.rows.map(mapPortalRow);
  }

  async listMobs() {
    const pool = this._pool();
    if (!pool) return [];
    const res = await pool.query('SELECT * FROM mob_definitions ORDER BY id ASC');
    return res.rows.map(mapMobRow);
  }

  async listZoneMobSpawns() {
    const pool = this._pool();
    if (!pool) return [];
    const res = await pool.query('SELECT * FROM zone_mob_spawns ORDER BY zone_id ASC, id ASC');
    return res.rows.map(mapZoneMobSpawnRow);
  }

  async listBosses() {
    const pool = this._pool();
    if (!pool) return [];
    const res = await pool.query('SELECT * FROM boss_definitions ORDER BY id ASC');
    return res.rows.map(mapBossRow);
  }

  async listZoneBossPlacements() {
    const pool = this._pool();
    if (!pool) return [];
    const res = await pool.query('SELECT * FROM zone_boss_placements ORDER BY zone_id ASC, id ASC');
    return res.rows.map(mapZoneBossPlacementRow);
  }

  // --- Phase 5B Full CRUD with Optimistic Locking (`expectedUpdatedAt` -> 409 Conflict) ---

  async _checkOptimisticLock(pool, table, id, expectedUpdatedAt) {
    const res = await pool.query(`SELECT id, updated_at FROM ${table} WHERE id = $1`, [id]);
    if (res.rowCount === 0) return { isUpdate: false, conflict: false, currentUpdatedAt: null };
    const curIso = res.rows[0]?.updated_at ? new Date(res.rows[0].updated_at).toISOString() : null;
    if (expectedUpdatedAt && curIso && Math.abs(new Date(curIso).getTime() - new Date(expectedUpdatedAt).getTime()) > 2) {
      return { isUpdate: true, conflict: true, currentUpdatedAt: curIso };
    }
    return { isUpdate: true, conflict: false, currentUpdatedAt: curIso };
  }

  async _deleteRow(table, id, entityLabel, { adminId = 'admin' } = {}) {
    const safeId = sanitizeId(id, 'entity');
    const pool = this._pool();
    if (!pool) return { ok: false, error: 'Database offline.' };
    const res = await pool.query(`DELETE FROM ${table} WHERE id = $1 RETURNING id`, [safeId]);
    if (res.rowCount === 0) return { ok: false, error: `Không tìm thấy ${entityLabel} "${safeId}".` };
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'DELETE_ENTITY',
      entityType: table,
      entityId: safeId,
      summary: `Xóa ${entityLabel} ${safeId}`,
    });
    return { ok: true, deletedId: safeId };
  }

  async upsertLootTable(raw, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(raw?.id, 'loot');
    const name = normalizeLocalizedText(raw?.name ?? raw?.name_i18n, id);
    const entries = Array.isArray(raw?.entries) ? raw.entries : [];
    const pool = this._pool();
    if (!pool) return { ok: false, error: 'Database offline.' };

    const lock = await this._checkOptimisticLock(pool, 'loot_tables', id, expectedUpdatedAt);
    if (lock.conflict) {
      return { ok: false, code: 'OPTIMISTIC_LOCK_CONFLICT', error: 'Loot table đã bị sửa bởi tab/Admin khác.', currentUpdatedAt: lock.currentUpdatedAt };
    }
    const res = lock.isUpdate
      ? await pool.query(
          `UPDATE loot_tables SET name_i18n = $2::jsonb, entries = $3::jsonb, updated_at = NOW() WHERE id = $1 RETURNING *`,
          [id, JSON.stringify(name), JSON.stringify(entries)]
        )
      : await pool.query(
          `INSERT INTO loot_tables (id, name_i18n, entries, updated_at) VALUES ($1, $2::jsonb, $3::jsonb, NOW()) RETURNING *`,
          [id, JSON.stringify(name), JSON.stringify(entries)]
        );
    await recordAdminAuditLog(pool, { adminId, action: 'UPDATE_DRAFT', entityType: 'loot_tables', entityId: id, summary: `Lưu loot_table ${id}` });
    return { ok: true, lootTable: mapLootTableRow(res.rows[0]) };
  }

  async deleteLootTable(id, opts) {
    return this._deleteRow('loot_tables', id, 'loot table', opts);
  }

  async upsertChest(raw, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(raw?.id, 'chest');
    const name = normalizeLocalizedText(raw?.name ?? raw?.name_i18n, id);
    const description = normalizeLocalizedText(raw?.description ?? raw?.description_i18n, '');
    const rarityRaw = String(raw?.rarity || 'COMMON').toUpperCase();
    const rarity = ['COMMON', 'RARE', 'EPIC', 'LEGENDARY'].includes(rarityRaw) ? rarityRaw : 'COMMON';
    const skinId = raw?.skinId ?? raw?.skin_id ?? null;
    const idleVfxId = raw?.idleVfxId ?? raw?.idle_vfx_id ?? null;
    const openVfxId = raw?.openVfxId ?? raw?.open_vfx_id ?? null;
    const openAnimationClip = String(raw?.openAnimationClip ?? raw?.open_animation_clip ?? 'chest_open').slice(0, 64);
    const despawnAfterOpenSec = Math.round(clampNum(raw?.despawnAfterOpenSec ?? raw?.despawn_after_open_sec, 0, 3600, 30));
    const pool = this._pool();
    if (!pool) return { ok: false, error: 'Database offline.' };

    const lock = await this._checkOptimisticLock(pool, 'chest_definitions', id, expectedUpdatedAt);
    if (lock.conflict) {
      return { ok: false, code: 'OPTIMISTIC_LOCK_CONFLICT', error: 'Rương đã bị sửa bởi tab/Admin khác.', currentUpdatedAt: lock.currentUpdatedAt };
    }
    const vals = [id, JSON.stringify(name), JSON.stringify(description), rarity, skinId || null, idleVfxId || null, openVfxId || null, openAnimationClip, despawnAfterOpenSec];
    const res = lock.isUpdate
      ? await pool.query(
          `UPDATE chest_definitions SET name_i18n=$2::jsonb, description_i18n=$3::jsonb, rarity=$4, skin_id=$5, idle_vfx_id=$6, open_vfx_id=$7, open_animation_clip=$8, despawn_after_open_sec=$9, updated_at=NOW() WHERE id=$1 RETURNING *`,
          vals
        )
      : await pool.query(
          `INSERT INTO chest_definitions (id, name_i18n, description_i18n, rarity, skin_id, idle_vfx_id, open_vfx_id, open_animation_clip, despawn_after_open_sec, updated_at) VALUES ($1,$2::jsonb,$3::jsonb,$4,$5,$6,$7,$8,$9,NOW()) RETURNING *`,
          vals
        );
    await recordAdminAuditLog(pool, { adminId, action: 'UPDATE_DRAFT', entityType: 'chest_definitions', entityId: id, summary: `Lưu chest ${id}` });
    return { ok: true, chest: mapChestRow(res.rows[0]) };
  }

  async deleteChest(id, opts) {
    return this._deleteRow('chest_definitions', id, 'rương', opts);
  }

  async upsertPortal(raw, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(raw?.id, 'portal');
    const name = normalizeLocalizedText(raw?.name ?? raw?.name_i18n, id);
    const description = normalizeLocalizedText(raw?.description ?? raw?.description_i18n, '');
    const lore = normalizeLocalizedText(raw?.lore ?? raw?.lore_i18n, '');
    const skinId = raw?.skinId ?? raw?.skin_id ?? null;
    const idleVfxId = raw?.idleVfxId ?? raw?.idle_vfx_id ?? null;
    const activateVfxId = raw?.activateVfxId ?? raw?.activate_vfx_id ?? null;
    const teleportMode = String(raw?.teleportMode ?? raw?.teleport_mode ?? 'FIXED_DESTINATION').toUpperCase() === 'WAYPOINT_NETWORK'
      ? 'WAYPOINT_NETWORK'
      : 'FIXED_DESTINATION';
    const destMapId = raw?.destMapId ?? raw?.dest_map_id ?? null;
    const destX = clampNum(raw?.destX ?? raw?.dest_x, -10000, 10000, 0);
    const destZ = clampNum(raw?.destZ ?? raw?.dest_z, -10000, 10000, 0);
    const unlockedByDefault = Boolean(raw?.unlockedByDefault ?? raw?.unlocked_by_default ?? true);
    const zoneId = raw?.zoneId ?? raw?.zone_id ?? null;
    const posX = clampNum(raw?.posX ?? raw?.pos_x, -10000, 10000, 0);
    const posZ = clampNum(raw?.posZ ?? raw?.pos_z, -10000, 10000, 0);
    const pool = this._pool();
    if (!pool) return { ok: false, error: 'Database offline.' };

    const lock = await this._checkOptimisticLock(pool, 'portal_definitions', id, expectedUpdatedAt);
    if (lock.conflict) {
      return { ok: false, code: 'OPTIMISTIC_LOCK_CONFLICT', error: 'Cổng dịch chuyển đã bị sửa bởi tab/Admin khác.', currentUpdatedAt: lock.currentUpdatedAt };
    }
    const vals = [id, JSON.stringify(name), JSON.stringify(description), JSON.stringify(lore), skinId || null, idleVfxId || null, activateVfxId || null, teleportMode, destMapId || null, destX, destZ, unlockedByDefault, zoneId || null, posX, posZ];
    const res = lock.isUpdate
      ? await pool.query(
          `UPDATE portal_definitions SET name_i18n=$2::jsonb, description_i18n=$3::jsonb, lore_i18n=$4::jsonb, skin_id=$5, idle_vfx_id=$6, activate_vfx_id=$7, teleport_mode=$8, dest_map_id=$9, dest_x=$10, dest_z=$11, unlocked_by_default=$12, zone_id=$13, pos_x=$14, pos_z=$15, updated_at=NOW() WHERE id=$1 RETURNING *`,
          vals
        )
      : await pool.query(
          `INSERT INTO portal_definitions (id, name_i18n, description_i18n, lore_i18n, skin_id, idle_vfx_id, activate_vfx_id, teleport_mode, dest_map_id, dest_x, dest_z, unlocked_by_default, zone_id, pos_x, pos_z, updated_at) VALUES ($1,$2::jsonb,$3::jsonb,$4::jsonb,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NOW()) RETURNING *`,
          vals
        );
    await recordAdminAuditLog(pool, { adminId, action: 'UPDATE_DRAFT', entityType: 'portal_definitions', entityId: id, summary: `Lưu portal ${id} (${teleportMode})` });
    return { ok: true, portal: mapPortalRow(res.rows[0]) };
  }

  async deletePortal(id, opts) {
    return this._deleteRow('portal_definitions', id, 'cổng dịch chuyển', opts);
  }

  async upsertMob(raw, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(raw?.id, 'mob');
    const name = normalizeLocalizedText(raw?.name ?? raw?.name_i18n, id);
    const description = normalizeLocalizedText(raw?.description ?? raw?.description_i18n, '');
    const lore = normalizeLocalizedText(raw?.lore ?? raw?.lore_i18n, '');
    const defaultSkinId = raw?.defaultSkinId ?? raw?.default_skin_id ?? null;
    const baseHp = clampNum(raw?.baseHp ?? raw?.base_hp, 1, 1000000, 50);
    const baseAtk = clampNum(raw?.baseAtk ?? raw?.base_atk, 0, 100000, 10);
    const baseDef = clampNum(raw?.baseDef ?? raw?.base_def, 0, 100000, 0);
    const moveSpeed = clampNum(raw?.moveSpeed ?? raw?.move_speed, 0, 50, 3.2);
    const aggroRadius = clampNum(raw?.aggroRadius ?? raw?.aggro_radius, 0, 120, 9.0);
    const leashRadius = clampNum(raw?.leashRadius ?? raw?.leash_radius, 0, 200, 18.0);
    const colliderConfig = raw?.colliderConfig && typeof raw.colliderConfig === 'object' ? raw.colliderConfig : { primitive: 'cylinder', radius: 0.55, halfHeight: 0.85 };
    const defaultBehavior = String(raw?.defaultBehavior ?? raw?.default_behavior ?? 'AGGRESSIVE').slice(0, 32);
    const availableSkillIds = Array.isArray(raw?.availableSkillIds ?? raw?.available_skill_ids) ? (raw.availableSkillIds ?? raw.available_skill_ids).map(String) : [];
    const expReward = Math.round(clampNum(raw?.expReward ?? raw?.exp_reward, 0, 1000000, 25));
    const pool = this._pool();
    if (!pool) return { ok: false, error: 'Database offline.' };

    const lock = await this._checkOptimisticLock(pool, 'mob_definitions', id, expectedUpdatedAt);
    if (lock.conflict) {
      return { ok: false, code: 'OPTIMISTIC_LOCK_CONFLICT', error: 'Quái đã bị sửa bởi tab/Admin khác.', currentUpdatedAt: lock.currentUpdatedAt };
    }
    const vals = [id, JSON.stringify(name), JSON.stringify(description), JSON.stringify(lore), defaultSkinId || null, baseHp, baseAtk, baseDef, moveSpeed, aggroRadius, leashRadius, JSON.stringify(colliderConfig), defaultBehavior, JSON.stringify(availableSkillIds), expReward];
    const res = lock.isUpdate
      ? await pool.query(
          `UPDATE mob_definitions SET name_i18n=$2::jsonb, description_i18n=$3::jsonb, lore_i18n=$4::jsonb, default_skin_id=$5, base_hp=$6, base_atk=$7, base_def=$8, move_speed=$9, aggro_radius=$10, leash_radius=$11, collider_config=$12::jsonb, default_behavior=$13, available_skill_ids=$14::jsonb, exp_reward=$15, updated_at=NOW() WHERE id=$1 RETURNING *`,
          vals
        )
      : await pool.query(
          `INSERT INTO mob_definitions (id, name_i18n, description_i18n, lore_i18n, default_skin_id, base_hp, base_atk, base_def, move_speed, aggro_radius, leash_radius, collider_config, default_behavior, available_skill_ids, exp_reward, updated_at) VALUES ($1,$2::jsonb,$3::jsonb,$4::jsonb,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14::jsonb,$15,NOW()) RETURNING *`,
          vals
        );
    await recordAdminAuditLog(pool, { adminId, action: 'UPDATE_DRAFT', entityType: 'mob_definitions', entityId: id, summary: `Lưu mob ${id}` });
    return { ok: true, mob: mapMobRow(res.rows[0]) };
  }

  async deleteMob(id, opts) {
    return this._deleteRow('mob_definitions', id, 'quái', opts);
  }

  async upsertZoneMobSpawn(raw, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(raw?.id, 'spawn');
    const zoneId = String(raw?.zoneId ?? raw?.zone_id ?? '').trim();
    const mobId = String(raw?.mobId ?? raw?.mob_id ?? '').trim();
    if (!zoneId || !mobId) return { ok: false, error: 'zoneId và mobId là bắt buộc.' };
    const skinId = raw?.skinId ?? raw?.skin_id ?? null;
    const overrideName = raw?.overrideName || raw?.override_name_i18n ? normalizeLocalizedText(raw.overrideName ?? raw.override_name_i18n, '') : null;
    const overrideDescription = raw?.overrideDescription || raw?.override_description_i18n ? normalizeLocalizedText(raw.overrideDescription ?? raw.override_description_i18n, '') : null;
    const overrideLore = raw?.overrideLore || raw?.override_lore_i18n ? normalizeLocalizedText(raw.overrideLore ?? raw.override_lore_i18n, '') : null;
    const levelMin = Math.round(clampNum(raw?.levelMin ?? raw?.level_min, 1, 999, 1));
    const levelMax = Math.max(levelMin, Math.round(clampNum(raw?.levelMax ?? raw?.level_max, levelMin, 999, levelMin)));
    const hp = raw?.hp !== undefined && raw?.hp !== null && raw?.hp !== '' ? clampNum(raw.hp, 1, 1000000, 50) : null;
    const baseDamage = raw?.baseDamage !== undefined && raw?.baseDamage !== null && raw?.baseDamage !== '' ? clampNum(raw.baseDamage ?? raw.base_damage, 0, 100000, 10) : null;
    const spawnCount = Math.round(clampNum(raw?.spawnCount ?? raw?.spawn_count, 0, 200, 4));
    const respawnSec = Math.round(clampNum(raw?.respawnSec ?? raw?.respawn_sec, 0, 86400, 30));
    const spawnAreaPolygon = Array.isArray(raw?.spawnAreaPolygon ?? raw?.spawn_area_polygon) ? (raw.spawnAreaPolygon ?? raw.spawn_area_polygon) : [];
    const skillsConfig = Array.isArray(raw?.skillsConfig ?? raw?.skills_config) ? (raw.skillsConfig ?? raw.skills_config) : [];
    const rewardMode = String(raw?.rewardMode ?? raw?.reward_mode ?? 'DIRECT_DROP').toUpperCase() === 'CHEST_SPAWN' ? 'CHEST_SPAWN' : 'DIRECT_DROP';
    const lootTableId = raw?.lootTableId ?? raw?.loot_table_id ?? null;
    const chestId = raw?.chestId ?? raw?.chest_id ?? null;
    const pool = this._pool();
    if (!pool) return { ok: false, error: 'Database offline.' };

    const lock = await this._checkOptimisticLock(pool, 'zone_mob_spawns', id, expectedUpdatedAt);
    if (lock.conflict) {
      return { ok: false, code: 'OPTIMISTIC_LOCK_CONFLICT', error: 'Zone mob spawn đã bị sửa bởi tab/Admin khác.', currentUpdatedAt: lock.currentUpdatedAt };
    }
    const vals = [id, zoneId, mobId, skinId || null, overrideName ? JSON.stringify(overrideName) : null, overrideDescription ? JSON.stringify(overrideDescription) : null, overrideLore ? JSON.stringify(overrideLore) : null, levelMin, levelMax, hp, baseDamage, spawnCount, respawnSec, JSON.stringify(spawnAreaPolygon), JSON.stringify(skillsConfig), rewardMode, lootTableId || null, chestId || null];
    const res = lock.isUpdate
      ? await pool.query(
          `UPDATE zone_mob_spawns SET zone_id=$2, mob_id=$3, skin_id=$4, override_name_i18n=$5::jsonb, override_description_i18n=$6::jsonb, override_lore_i18n=$7::jsonb, level_min=$8, level_max=$9, hp=$10, base_damage=$11, spawn_count=$12, respawn_sec=$13, spawn_area_polygon=$14::jsonb, skills_config=$15::jsonb, reward_mode=$16, loot_table_id=$17, chest_id=$18, updated_at=NOW() WHERE id=$1 RETURNING *`,
          vals
        )
      : await pool.query(
          `INSERT INTO zone_mob_spawns (id, zone_id, mob_id, skin_id, override_name_i18n, override_description_i18n, override_lore_i18n, level_min, level_max, hp, base_damage, spawn_count, respawn_sec, spawn_area_polygon, skills_config, reward_mode, loot_table_id, chest_id, updated_at) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb,$16,$17,$18,NOW()) RETURNING *`,
          vals
        );
    await recordAdminAuditLog(pool, { adminId, action: 'UPDATE_DRAFT', entityType: 'zone_mob_spawns', entityId: id, summary: `Lưu zone_mob_spawn ${id} (${zoneId}/${mobId})` });
    return { ok: true, spawn: mapZoneMobSpawnRow(res.rows[0]) };
  }

  async deleteZoneMobSpawn(id, opts) {
    return this._deleteRow('zone_mob_spawns', id, 'zone mob spawn', opts);
  }

  async upsertBoss(raw, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(raw?.id, 'boss');
    const name = normalizeLocalizedText(raw?.name ?? raw?.name_i18n, id);
    const description = normalizeLocalizedText(raw?.description ?? raw?.description_i18n, '');
    const lore = normalizeLocalizedText(raw?.lore ?? raw?.lore_i18n, '');
    const defaultSkinId = raw?.defaultSkinId ?? raw?.default_skin_id ?? null;
    const baseHp = clampNum(raw?.baseHp ?? raw?.base_hp, 1, 5000000, 450);
    const baseAtk = clampNum(raw?.baseAtk ?? raw?.base_atk, 0, 100000, 26);
    const baseDef = clampNum(raw?.baseDef ?? raw?.base_def, 0, 100000, 5);
    const moveSpeed = clampNum(raw?.moveSpeed ?? raw?.move_speed, 0, 50, 3.4);
    const aggroRadius = clampNum(raw?.aggroRadius ?? raw?.aggro_radius, 0, 120, 14.0);
    const leashRadius = clampNum(raw?.leashRadius ?? raw?.leash_radius, 0, 200, 18.0);
    const colliderConfig = raw?.colliderConfig && typeof raw.colliderConfig === 'object' ? raw.colliderConfig : { primitive: 'cylinder', radius: 1.35, halfHeight: 2.1 };
    const defaultBehavior = String(raw?.defaultBehavior ?? raw?.default_behavior ?? 'ARENA_GUARDIAN').slice(0, 32);
    const availableSkillIds = Array.isArray(raw?.availableSkillIds ?? raw?.available_skill_ids) ? (raw.availableSkillIds ?? raw.available_skill_ids).map(String) : [];
    const expReward = Math.round(clampNum(raw?.expReward ?? raw?.exp_reward, 0, 1000000, 250));
    const phasesConfig = Array.isArray(raw?.phasesConfig ?? raw?.phases_config) ? (raw.phasesConfig ?? raw.phases_config) : [];
    const pool = this._pool();
    if (!pool) return { ok: false, error: 'Database offline.' };

    const lock = await this._checkOptimisticLock(pool, 'boss_definitions', id, expectedUpdatedAt);
    if (lock.conflict) {
      return { ok: false, code: 'OPTIMISTIC_LOCK_CONFLICT', error: 'Boss đã bị sửa bởi tab/Admin khác.', currentUpdatedAt: lock.currentUpdatedAt };
    }
    const vals = [id, JSON.stringify(name), JSON.stringify(description), JSON.stringify(lore), defaultSkinId || null, baseHp, baseAtk, baseDef, moveSpeed, aggroRadius, leashRadius, JSON.stringify(colliderConfig), defaultBehavior, JSON.stringify(availableSkillIds), expReward, JSON.stringify(phasesConfig)];
    const res = lock.isUpdate
      ? await pool.query(
          `UPDATE boss_definitions SET name_i18n=$2::jsonb, description_i18n=$3::jsonb, lore_i18n=$4::jsonb, default_skin_id=$5, base_hp=$6, base_atk=$7, base_def=$8, move_speed=$9, aggro_radius=$10, leash_radius=$11, collider_config=$12::jsonb, default_behavior=$13, available_skill_ids=$14::jsonb, exp_reward=$15, phases_config=$16::jsonb, updated_at=NOW() WHERE id=$1 RETURNING *`,
          vals
        )
      : await pool.query(
          `INSERT INTO boss_definitions (id, name_i18n, description_i18n, lore_i18n, default_skin_id, base_hp, base_atk, base_def, move_speed, aggro_radius, leash_radius, collider_config, default_behavior, available_skill_ids, exp_reward, phases_config, updated_at) VALUES ($1,$2::jsonb,$3::jsonb,$4::jsonb,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14::jsonb,$15,$16::jsonb,NOW()) RETURNING *`,
          vals
        );
    await recordAdminAuditLog(pool, { adminId, action: 'UPDATE_DRAFT', entityType: 'boss_definitions', entityId: id, summary: `Lưu boss ${id}` });
    return { ok: true, boss: mapBossRow(res.rows[0]) };
  }

  async deleteBoss(id, opts) {
    return this._deleteRow('boss_definitions', id, 'boss', opts);
  }

  async upsertZoneBossPlacement(raw, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(raw?.id, 'boss_place');
    const zoneId = String(raw?.zoneId ?? raw?.zone_id ?? '').trim();
    const bossId = String(raw?.bossId ?? raw?.boss_id ?? '').trim();
    if (!zoneId || !bossId) return { ok: false, error: 'zoneId và bossId là bắt buộc.' };
    const skinId = raw?.skinId ?? raw?.skin_id ?? null;
    const arenaX = clampNum(raw?.arenaX ?? raw?.arena_x, -10000, 10000, 0);
    const arenaZ = clampNum(raw?.arenaZ ?? raw?.arena_z, -10000, 10000, 0);
    const arenaRadius = clampNum(raw?.arenaRadius ?? raw?.arena_radius, 2, 200, 14.0);
    const overrideName = raw?.overrideName || raw?.override_name_i18n ? normalizeLocalizedText(raw.overrideName ?? raw.override_name_i18n, '') : null;
    const overrideDescription = raw?.overrideDescription || raw?.override_description_i18n ? normalizeLocalizedText(raw.overrideDescription ?? raw.override_description_i18n, '') : null;
    const overrideLore = raw?.overrideLore || raw?.override_lore_i18n ? normalizeLocalizedText(raw.overrideLore ?? raw.override_lore_i18n, '') : null;
    const hp = raw?.hp !== undefined && raw?.hp !== null && raw?.hp !== '' ? clampNum(raw.hp, 1, 5000000, 450) : null;
    const baseDamage = raw?.baseDamage !== undefined && raw?.baseDamage !== null && raw?.baseDamage !== '' ? clampNum(raw.baseDamage ?? raw.base_damage, 0, 100000, 26) : null;
    const skillsConfig = Array.isArray(raw?.skillsConfig ?? raw?.skills_config) ? (raw.skillsConfig ?? raw.skills_config) : [];
    const phasesOverride = Array.isArray(raw?.phasesOverride ?? raw?.phases_override) ? (raw.phasesOverride ?? raw.phases_override) : [];
    const bossRespawnSecRaw = raw?.bossRespawnSec ?? raw?.boss_respawn_sec;
    const bossRespawnSec = bossRespawnSecRaw !== undefined && bossRespawnSecRaw !== null && bossRespawnSecRaw !== '' ? Math.round(clampNum(bossRespawnSecRaw, 0, 86400, 0)) : null;
    const rewardMode = String(raw?.rewardMode ?? raw?.reward_mode ?? 'CHEST_SPAWN').toUpperCase() === 'DIRECT_DROP' ? 'DIRECT_DROP' : 'CHEST_SPAWN';
    const lootTableId = raw?.lootTableId ?? raw?.loot_table_id ?? null;
    const chestId = raw?.chestId ?? raw?.chest_id ?? null;
    const spawnPortalId = raw?.spawnPortalId ?? raw?.spawn_portal_id ?? null;
    const pool = this._pool();
    if (!pool) return { ok: false, error: 'Database offline.' };

    const lock = await this._checkOptimisticLock(pool, 'zone_boss_placements', id, expectedUpdatedAt);
    if (lock.conflict) {
      return { ok: false, code: 'OPTIMISTIC_LOCK_CONFLICT', error: 'Zone boss placement đã bị sửa bởi tab/Admin khác.', currentUpdatedAt: lock.currentUpdatedAt };
    }
    const vals = [id, zoneId, bossId, skinId || null, arenaX, arenaZ, arenaRadius, overrideName ? JSON.stringify(overrideName) : null, overrideDescription ? JSON.stringify(overrideDescription) : null, overrideLore ? JSON.stringify(overrideLore) : null, hp, baseDamage, JSON.stringify(skillsConfig), JSON.stringify(phasesOverride), bossRespawnSec, rewardMode, lootTableId || null, chestId || null, spawnPortalId || null];
    const res = lock.isUpdate
      ? await pool.query(
          `UPDATE zone_boss_placements SET zone_id=$2, boss_id=$3, skin_id=$4, arena_x=$5, arena_z=$6, arena_radius=$7, override_name_i18n=$8::jsonb, override_description_i18n=$9::jsonb, override_lore_i18n=$10::jsonb, hp=$11, base_damage=$12, skills_config=$13::jsonb, phases_override=$14::jsonb, boss_respawn_sec=$15, reward_mode=$16, loot_table_id=$17, chest_id=$18, spawn_portal_id=$19, updated_at=NOW() WHERE id=$1 RETURNING *`,
          vals
        )
      : await pool.query(
          `INSERT INTO zone_boss_placements (id, zone_id, boss_id, skin_id, arena_x, arena_z, arena_radius, override_name_i18n, override_description_i18n, override_lore_i18n, hp, base_damage, skills_config, phases_override, boss_respawn_sec, reward_mode, loot_table_id, chest_id, spawn_portal_id, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb,$11,$12,$13::jsonb,$14::jsonb,$15,$16,$17,$18,$19,NOW()) RETURNING *`,
          vals
        );
    await recordAdminAuditLog(pool, { adminId, action: 'UPDATE_DRAFT', entityType: 'zone_boss_placements', entityId: id, summary: `Lưu zone_boss_placement ${id} (${zoneId}/${bossId})` });
    return { ok: true, placement: mapZoneBossPlacementRow(res.rows[0]) };
  }

  async deleteZoneBossPlacement(id, opts) {
    return this._deleteRow('zone_boss_placements', id, 'zone boss placement', opts);
  }
}
