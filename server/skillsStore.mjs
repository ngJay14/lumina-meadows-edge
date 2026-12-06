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
}
