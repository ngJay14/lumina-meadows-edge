import crypto from 'node:crypto';
import { normalizeLocalizedText } from '../shared/i18n.mjs';
import { recordAdminAuditLog } from './auditLogs.mjs';

export const VALID_UNLOCK_TYPES = Object.freeze(['FREE', 'STORE', 'EVENT']);
export const VALID_ITEM_TYPES = Object.freeze([
  'WEAPON',
  'CONSUMABLE',
  'MATERIAL_MANA_STONE',
  'REPAIR_ITEM',
  'BAG_UPGRADE',
  'TRAP',
  'KEY_ITEM',
]);
export const VALID_WEAPON_CLASSES = Object.freeze([
  'SWORD',
  'GREATSWORD',
  'BOW',
  'STAFF',
  'SPEAR',
  'DAGGER',
  'SHIELD',
]);
export const VALID_RARITIES = Object.freeze(['COMMON', 'RARE', 'EPIC', 'LEGENDARY']);
export const VALID_REPAIR_SCOPES = Object.freeze([
  'ALL_DURABLE',
  'ITEM_TYPE',
  'WEAPON_CLASS',
  'SPECIFIC_ITEM',
]);
export const VALID_PLAYER_UNLOCK_TYPES = Object.freeze(['CHARACTER', 'SKIN', 'PORTAL']);

function sanitizeId(raw, prefix = 'ent') {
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

function normalizeCharacterBaseStats(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    maxHp: Math.round(clampNum(s.maxHp, 10, 100000, 120)),
    baseAtk: Math.round(clampNum(s.baseAtk, 1, 10000, 14)),
    baseDef: Math.round(clampNum(s.baseDef, 0, 10000, 4)),
    moveSpeed: Number(clampNum(s.moveSpeed, 1, 30, 6.4).toFixed(2)),
    agility: Math.round(clampNum(s.agility, 1, 999, 12)),
    critRate: Number(clampNum(s.critRate, 0, 1, 0.1).toFixed(3)),
    critMult: Number(clampNum(s.critMult, 1, 10, 1.5).toFixed(2)),
    maxStamina: Math.round(clampNum(s.maxStamina, 10, 5000, 100)),
    staminaRegenPerSec: Number(clampNum(s.staminaRegenPerSec, 0, 500, 22).toFixed(2)),
    staminaRegenDelayMs: Math.round(clampNum(s.staminaRegenDelayMs, 0, 10000, 750)),
    exhaustedLockMs: Math.round(clampNum(s.exhaustedLockMs, 0, 15000, 1400)),
    dashIframeMs: Math.round(clampNum(s.dashIframeMs, 0, 3000, 320)),
    baseInventorySlots: Math.round(clampNum(s.baseInventorySlots, 4, 128, 16)),
  };
}

function normalizeStaminaRules(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const key = String(r.actionOrClipKey ?? '').trim().slice(0, 64);
    if (!key) continue;
    const mode = String(r.mode ?? 'INSTANT').toUpperCase() === 'PER_SEC' ? 'PER_SEC' : 'INSTANT';
    const cost = Number(clampNum(r.cost, 0, 1000, 10).toFixed(2));
    const minStaminaRequired = Number(clampNum(r.minStaminaRequired, 0, 1000, 0).toFixed(2));
    out.push({ actionOrClipKey: key, mode, cost, minStaminaRequired });
  }
  return out;
}

function mapCharacterRow(r) {
  return {
    id: r.id,
    name: normalizeLocalizedText(r.name_i18n, r.id),
    info: normalizeLocalizedText(r.info_i18n, ''),
    description: normalizeLocalizedText(r.description_i18n, ''),
    lore: normalizeLocalizedText(r.lore_i18n, ''),
    defaultSkinId: r.default_skin_id || null,
    baseStats: normalizeCharacterBaseStats(r.base_stats),
    staminaAnimationRules: normalizeStaminaRules(r.stamina_animation_rules),
    innateSkillIds: Array.isArray(r.innate_skill_ids) ? r.innate_skill_ids.map(String) : [],
    startingItemIds: Array.isArray(r.starting_item_ids) ? r.starting_item_ids.map(String) : [],
    unlockType: VALID_UNLOCK_TYPES.includes(r.unlock_type) ? r.unlock_type : 'FREE',
    isActive: r.is_active !== false,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapCurrencyRow(r) {
  return {
    id: r.id,
    slug: r.slug,
    isDefaultPrimary: Boolean(r.is_default_primary),
    name: normalizeLocalizedText(r.name_i18n, r.id),
    description: normalizeLocalizedText(r.description_i18n, ''),
    lore: normalizeLocalizedText(r.lore_i18n, ''),
    logoBlobId: r.logo_blob_id != null ? Number(r.logo_blob_id) : null,
    logoSha256: r.logo_sha256 || null,
    skinId: r.skin_id || null,
    dropVfxId: r.drop_vfx_id || null,
    maxStack: Number(r.max_stack || 999999),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapItemRow(r) {
  const hasDurability = Boolean(r.has_durability);
  return {
    id: r.id,
    itemType: r.item_type,
    weaponClass: r.weapon_class || null,
    rarity: r.rarity || 'COMMON',
    name: normalizeLocalizedText(r.name_i18n, r.id),
    description: normalizeLocalizedText(r.description_i18n, ''),
    lore: normalizeLocalizedText(r.lore_i18n, ''),
    iconBlobId: r.icon_blob_id != null ? Number(r.icon_blob_id) : null,
    iconSha256: r.icon_sha256 || null,
    defaultSkinId: r.default_skin_id || null,
    stats: r.stats && typeof r.stats === 'object' ? r.stats : {},
    attachedSkillIds: Array.isArray(r.attached_skill_ids) ? r.attached_skill_ids.map(String) : [],
    actionVfxId: r.action_vfx_id || null,
    hasDurability,
    maxDurability: hasDurability ? Math.max(1, Number(r.max_durability || 100)) : 0,
    durabilityLossPerUse: hasDurability ? Math.max(0, Number(r.durability_loss_per_use || 1)) : 0,
    breakVfxId: r.break_vfx_id || null,
    staminaCostOverride: r.stamina_cost_override && typeof r.stamina_cost_override === 'object' ? r.stamina_cost_override : null,
    stackable: hasDurability ? false : Boolean(r.stackable),
    maxStack: hasDurability ? 1 : Math.max(1, Number(r.max_stack || 99)),
    droppable: r.droppable !== false,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapRepairRuleRow(r) {
  return {
    id: r.id,
    repairItemId: r.repair_item_id,
    targetScope: r.target_scope,
    targetFilterValue: r.target_filter_value || null,
    durabilityRestoreFlat: Number(r.durability_restore_flat || 0),
    durabilityRestorePct: Number(r.durability_restore_pct || 0),
    allowOvercap: Boolean(r.allow_overcap),
    usableInInventory: Boolean(r.usable_in_inventory),
    requiresStoreOrNpc: Boolean(r.requires_store_or_npc),
    currencyFeeId: r.currency_fee_id || null,
    currencyFeeAmount: Number(r.currency_fee_amount || 0),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

/**
 * Checks whether a repair rule matches a target item definition.
 */
export function repairRuleMatchesItem(rule, targetItemDef) {
  if (!rule || !targetItemDef || !targetItemDef.hasDurability) return false;
  switch (rule.targetScope) {
    case 'ALL_DURABLE':
      return true;
    case 'ITEM_TYPE':
      return String(targetItemDef.itemType || '') === String(rule.targetFilterValue || '');
    case 'WEAPON_CLASS':
      return String(targetItemDef.weaponClass || '') === String(rule.targetFilterValue || '');
    case 'SPECIFIC_ITEM':
      return String(targetItemDef.id || '') === String(rule.targetFilterValue || '');
    default:
      return false;
  }
}

export class CharacterItemsStore {
  constructor(getPoolFn) {
    this._getPool = typeof getPoolFn === 'function' ? getPoolFn : () => null;
    this._memCharacters = new Map();
    this._memCurrencies = new Map();
    this._memItems = new Map();
    this._memRepairRules = new Map();
    this._memUnlocks = new Map();
  }

  _pool() {
    try {
      return this._getPool() || null;
    } catch {
      return null;
    }
  }

  // --------------------------------------------------------------------------
  // CHARACTER DEFINITIONS
  // --------------------------------------------------------------------------

  async listCharacters() {
    const pool = this._pool();
    if (!pool) return Array.from(this._memCharacters.values());
    const res = await pool.query(
      `SELECT * FROM character_definitions ORDER BY is_active DESC, id ASC`
    );
    return res.rows.map(mapCharacterRow);
  }

  async upsertCharacter(payload, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(payload?.id, 'char');
    const name = normalizeLocalizedText(payload?.name ?? payload?.name_i18n, id);
    const info = normalizeLocalizedText(payload?.info ?? payload?.info_i18n, '');
    const description = normalizeLocalizedText(payload?.description ?? payload?.description_i18n, '');
    const lore = normalizeLocalizedText(payload?.lore ?? payload?.lore_i18n, '');
    const defaultSkinId = payload?.defaultSkinId || payload?.default_skin_id || null;
    const baseStats = normalizeCharacterBaseStats(payload?.baseStats ?? payload?.base_stats);
    const staminaAnimationRules = normalizeStaminaRules(
      payload?.staminaAnimationRules ?? payload?.stamina_animation_rules
    );
    const innateSkillIds = Array.isArray(payload?.innateSkillIds ?? payload?.innate_skill_ids)
      ? (payload.innateSkillIds ?? payload.innate_skill_ids).map(String)
      : [];
    const startingItemIds = Array.isArray(payload?.startingItemIds ?? payload?.starting_item_ids)
      ? (payload.startingItemIds ?? payload.starting_item_ids).map(String)
      : [];
    const unlockType = VALID_UNLOCK_TYPES.includes(payload?.unlockType ?? payload?.unlock_type)
      ? (payload.unlockType ?? payload.unlock_type)
      : 'FREE';
    const isActive = payload?.isActive !== undefined ? Boolean(payload.isActive) : (payload?.is_active !== false);

    const pool = this._pool();
    if (!pool) {
      const existing = this._memCharacters.get(id);
      if (existing && expectedUpdatedAt && existing.updatedAt !== expectedUpdatedAt) {
        return { ok: false, code: 'OPTIMISTIC_LOCK_CONFLICT', error: 'Nhân vật đã bị sửa ở tab khác.' };
      }
      const next = {
        id, name, info, description, lore, defaultSkinId, baseStats,
        staminaAnimationRules, innateSkillIds, startingItemIds, unlockType, isActive,
        updatedAt: new Date().toISOString(),
      };
      this._memCharacters.set(id, next);
      return { ok: true, character: next };
    }

    const existsRes = await pool.query('SELECT updated_at FROM character_definitions WHERE id = $1', [id]);
    if (existsRes.rowCount > 0) {
      const params = [
        id, JSON.stringify(name), JSON.stringify(info), JSON.stringify(description), JSON.stringify(lore),
        defaultSkinId, JSON.stringify(baseStats), JSON.stringify(staminaAnimationRules),
        JSON.stringify(innateSkillIds), JSON.stringify(startingItemIds), unlockType, isActive,
      ];
      let sql = `
        UPDATE character_definitions
        SET name_i18n = $2::jsonb, info_i18n = $3::jsonb, description_i18n = $4::jsonb, lore_i18n = $5::jsonb,
            default_skin_id = $6, base_stats = $7::jsonb, stamina_animation_rules = $8::jsonb,
            innate_skill_ids = $9::jsonb, starting_item_ids = $10::jsonb, unlock_type = $11,
            is_active = $12, updated_at = NOW()
        WHERE id = $1
      `;
      if (expectedUpdatedAt) {
        params.push(expectedUpdatedAt);
        sql += ` AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $13::timestamptz)`;
      }
      sql += ' RETURNING *';
      const upd = await pool.query(sql, params);
      if (upd.rowCount === 0) {
        return {
          ok: false,
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          error: 'Nhân vật đã bị chỉnh sửa ở phiên khác. Vui lòng tải lại.',
          currentUpdatedAt: new Date(existsRes.rows[0].updated_at).toISOString(),
        };
      }
      await recordAdminAuditLog(pool, {
        adminId, action: 'UPDATE_DRAFT', entityType: 'character_definitions', entityId: id,
        summary: `Cập nhật nhân vật ${id}`,
      });
      return { ok: true, character: mapCharacterRow(upd.rows[0]) };
    }

    const ins = await pool.query(
      `INSERT INTO character_definitions (
         id, name_i18n, info_i18n, description_i18n, lore_i18n,
         default_skin_id, base_stats, stamina_animation_rules,
         innate_skill_ids, starting_item_ids, unlock_type, is_active
       ) VALUES ($1,$2::jsonb,$3::jsonb,$4::jsonb,$5::jsonb,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11,$12)
       RETURNING *`,
      [
        id, JSON.stringify(name), JSON.stringify(info), JSON.stringify(description), JSON.stringify(lore),
        defaultSkinId, JSON.stringify(baseStats), JSON.stringify(staminaAnimationRules),
        JSON.stringify(innateSkillIds), JSON.stringify(startingItemIds), unlockType, isActive,
      ]
    );
    await recordAdminAuditLog(pool, {
      adminId, action: 'UPDATE_DRAFT', entityType: 'character_definitions', entityId: id,
      summary: `Tạo nhân vật ${id}`,
    });
    return { ok: true, character: mapCharacterRow(ins.rows[0]) };
  }

  async deleteCharacter(id, { adminId = 'admin' } = {}) {
    const pool = this._pool();
    if (!pool) {
      const ok = this._memCharacters.delete(id);
      return { ok, deleted: ok };
    }
    const res = await pool.query('DELETE FROM character_definitions WHERE id = $1 RETURNING id', [id]);
    if (res.rowCount > 0) {
      await recordAdminAuditLog(pool, {
        adminId, action: 'UPDATE_DRAFT', entityType: 'character_definitions', entityId: id,
        summary: `Xóa nhân vật ${id}`,
      });
    }
    return { ok: res.rowCount > 0, deleted: res.rowCount > 0 };
  }

  // --------------------------------------------------------------------------
  // CURRENCIES
  // --------------------------------------------------------------------------

  async listCurrencies() {
    const pool = this._pool();
    if (!pool) return Array.from(this._memCurrencies.values());
    const res = await pool.query(
      `SELECT c.*, b.sha256 AS logo_sha256
       FROM currencies c
       LEFT JOIN asset_blobs b ON b.id = c.logo_blob_id
       ORDER BY c.is_default_primary DESC, c.id ASC`
    );
    return res.rows.map(mapCurrencyRow);
  }

  async upsertCurrency(payload, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(payload?.id, 'cur');
    const slug = sanitizeId(payload?.slug || id, 'cur').replace(/_/g, '-');
    const isDefaultPrimary = Boolean(payload?.isDefaultPrimary ?? payload?.is_default_primary);
    const name = normalizeLocalizedText(payload?.name ?? payload?.name_i18n, id);
    const description = normalizeLocalizedText(payload?.description ?? payload?.description_i18n, '');
    const lore = normalizeLocalizedText(payload?.lore ?? payload?.lore_i18n, '');
    const logoBlobId = payload?.logoBlobId ?? payload?.logo_blob_id ?? null;
    const skinId = payload?.skinId || payload?.skin_id || null;
    const dropVfxId = payload?.dropVfxId || payload?.drop_vfx_id || null;
    const maxStack = Math.round(clampNum(payload?.maxStack ?? payload?.max_stack, 1, 999999999, 999999));

    const pool = this._pool();
    if (!pool) {
      if (isDefaultPrimary) {
        for (const c of this._memCurrencies.values()) c.isDefaultPrimary = false;
      }
      const next = {
        id, slug, isDefaultPrimary, name, description, lore,
        logoBlobId: logoBlobId ? Number(logoBlobId) : null, logoSha256: null,
        skinId, dropVfxId, maxStack, updatedAt: new Date().toISOString(),
      };
      this._memCurrencies.set(id, next);
      return { ok: true, currency: next };
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (isDefaultPrimary) {
        await client.query('UPDATE currencies SET is_default_primary = FALSE WHERE id <> $1 AND is_default_primary = TRUE', [id]);
      }
      const existsRes = await client.query('SELECT updated_at FROM currencies WHERE id = $1', [id]);
      let row;
      if (existsRes.rowCount > 0) {
        const params = [
          id, slug, isDefaultPrimary, JSON.stringify(name), JSON.stringify(description), JSON.stringify(lore),
          logoBlobId, skinId, dropVfxId, maxStack,
        ];
        let sql = `
          UPDATE currencies
          SET slug = $2, is_default_primary = $3, name_i18n = $4::jsonb, description_i18n = $5::jsonb,
              lore_i18n = $6::jsonb, logo_blob_id = $7, skin_id = $8, drop_vfx_id = $9, max_stack = $10,
              updated_at = NOW()
          WHERE id = $1
        `;
        if (expectedUpdatedAt) {
          params.push(expectedUpdatedAt);
          sql += ` AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $11::timestamptz)`;
        }
        sql += ' RETURNING *';
        const upd = await client.query(sql, params);
        if (upd.rowCount === 0) {
          await client.query('ROLLBACK');
          return {
            ok: false,
            code: 'OPTIMISTIC_LOCK_CONFLICT',
            error: 'Tiền tệ đã bị chỉnh sửa ở phiên khác.',
            currentUpdatedAt: new Date(existsRes.rows[0].updated_at).toISOString(),
          };
        }
        row = upd.rows[0];
      } else {
        const ins = await client.query(
          `INSERT INTO currencies (
             id, slug, is_default_primary, name_i18n, description_i18n, lore_i18n,
             logo_blob_id, skin_id, drop_vfx_id, max_stack
           ) VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb,$7,$8,$9,$10)
           RETURNING *`,
          [
            id, slug, isDefaultPrimary, JSON.stringify(name), JSON.stringify(description), JSON.stringify(lore),
            logoBlobId, skinId, dropVfxId, maxStack,
          ]
        );
        row = ins.rows[0];
      }
      await client.query('COMMIT');
      await recordAdminAuditLog(pool, {
        adminId, action: 'UPDATE_DRAFT', entityType: 'currencies', entityId: id,
        summary: `Lưu tiền tệ ${id}`,
      });
      return { ok: true, currency: mapCurrencyRow(row) };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteCurrency(id, { adminId = 'admin' } = {}) {
    const pool = this._pool();
    if (!pool) {
      const ok = this._memCurrencies.delete(id);
      return { ok, deleted: ok };
    }
    const res = await pool.query('DELETE FROM currencies WHERE id = $1 RETURNING id', [id]);
    if (res.rowCount > 0) {
      await recordAdminAuditLog(pool, {
        adminId, action: 'UPDATE_DRAFT', entityType: 'currencies', entityId: id,
        summary: `Xóa tiền tệ ${id}`,
      });
    }
    return { ok: res.rowCount > 0, deleted: res.rowCount > 0 };
  }

  // --------------------------------------------------------------------------
  // ITEM DEFINITIONS
  // --------------------------------------------------------------------------

  async listItems({ itemType = null } = {}) {
    const pool = this._pool();
    if (!pool) {
      const all = Array.from(this._memItems.values());
      return itemType ? all.filter((i) => i.itemType === itemType) : all;
    }
    const params = [];
    let where = '';
    if (itemType && VALID_ITEM_TYPES.includes(itemType)) {
      params.push(itemType);
      where = 'WHERE i.item_type = $1';
    }
    const res = await pool.query(
      `SELECT i.*, b.sha256 AS icon_sha256
       FROM item_definitions i
       LEFT JOIN asset_blobs b ON b.id = i.icon_blob_id
       ${where}
       ORDER BY i.item_type ASC, i.rarity ASC, i.id ASC`,
      params
    );
    return res.rows.map(mapItemRow);
  }

  async upsertItem(payload, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(payload?.id, 'item');
    const itemType = VALID_ITEM_TYPES.includes(payload?.itemType ?? payload?.item_type)
      ? (payload.itemType ?? payload.item_type)
      : 'CONSUMABLE';
    const rawWeaponClass = payload?.weaponClass ?? payload?.weapon_class ?? null;
    const weaponClass = itemType === 'WEAPON' && VALID_WEAPON_CLASSES.includes(rawWeaponClass) ? rawWeaponClass : null;
    const rarity = VALID_RARITIES.includes(payload?.rarity) ? payload.rarity : 'COMMON';
    const name = normalizeLocalizedText(payload?.name ?? payload?.name_i18n, id);
    const description = normalizeLocalizedText(payload?.description ?? payload?.description_i18n, '');
    const lore = normalizeLocalizedText(payload?.lore ?? payload?.lore_i18n, '');
    const iconBlobId = payload?.iconBlobId ?? payload?.icon_blob_id ?? null;
    const defaultSkinId = payload?.defaultSkinId || payload?.default_skin_id || null;
    const stats = payload?.stats && typeof payload.stats === 'object' ? payload.stats : {};
    const attachedSkillIds = Array.isArray(payload?.attachedSkillIds ?? payload?.attached_skill_ids)
      ? (payload.attachedSkillIds ?? payload.attached_skill_ids).map(String)
      : [];
    const actionVfxId = payload?.actionVfxId || payload?.action_vfx_id || null;
    const hasDurability = Boolean(payload?.hasDurability ?? payload?.has_durability);
    const maxDurability = hasDurability
      ? Math.round(clampNum(payload?.maxDurability ?? payload?.max_durability, 1, 100000, 100))
      : 0;
    const durabilityLossPerUse = hasDurability
      ? Math.round(clampNum(payload?.durabilityLossPerUse ?? payload?.durability_loss_per_use, 0, 1000, 1))
      : 0;
    const breakVfxId = payload?.breakVfxId || payload?.break_vfx_id || null;
    const staminaCostOverride =
      payload?.staminaCostOverride && typeof payload.staminaCostOverride === 'object'
        ? payload.staminaCostOverride
        : payload?.stamina_cost_override && typeof payload.stamina_cost_override === 'object'
          ? payload.stamina_cost_override
          : null;
    // Spec 4.3: stackable forced false when has_durability = true
    const stackable = hasDurability ? false : Boolean(payload?.stackable ?? true);
    const maxStack = hasDurability
      ? 1
      : stackable
        ? Math.round(clampNum(payload?.maxStack ?? payload?.max_stack, 1, 9999, 99))
        : 1;
    const droppable = payload?.droppable !== false;

    const pool = this._pool();
    if (!pool) {
      const next = {
        id, itemType, weaponClass, rarity, name, description, lore,
        iconBlobId: iconBlobId ? Number(iconBlobId) : null, iconSha256: null,
        defaultSkinId, stats, attachedSkillIds, actionVfxId,
        hasDurability, maxDurability, durabilityLossPerUse, breakVfxId,
        staminaCostOverride, stackable, maxStack, droppable,
        updatedAt: new Date().toISOString(),
      };
      this._memItems.set(id, next);
      return { ok: true, item: next };
    }

    const existsRes = await pool.query('SELECT updated_at FROM item_definitions WHERE id = $1', [id]);
    if (existsRes.rowCount > 0) {
      const params = [
        id, itemType, weaponClass, rarity, JSON.stringify(name), JSON.stringify(description), JSON.stringify(lore),
        iconBlobId, defaultSkinId, JSON.stringify(stats), JSON.stringify(attachedSkillIds), actionVfxId,
        hasDurability, maxDurability, durabilityLossPerUse, breakVfxId,
        staminaCostOverride ? JSON.stringify(staminaCostOverride) : null, stackable, maxStack, droppable,
      ];
      let sql = `
        UPDATE item_definitions
        SET item_type = $2, weapon_class = $3, rarity = $4, name_i18n = $5::jsonb, description_i18n = $6::jsonb,
            lore_i18n = $7::jsonb, icon_blob_id = $8, default_skin_id = $9, stats = $10::jsonb,
            attached_skill_ids = $11::jsonb, action_vfx_id = $12, has_durability = $13, max_durability = $14,
            durability_loss_per_use = $15, break_vfx_id = $16, stamina_cost_override = $17::jsonb,
            stackable = $18, max_stack = $19, droppable = $20, updated_at = NOW()
        WHERE id = $1
      `;
      if (expectedUpdatedAt) {
        params.push(expectedUpdatedAt);
        sql += ` AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $21::timestamptz)`;
      }
      sql += ' RETURNING *';
      const upd = await pool.query(sql, params);
      if (upd.rowCount === 0) {
        return {
          ok: false,
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          error: 'Vật phẩm đã bị chỉnh sửa ở phiên khác.',
          currentUpdatedAt: new Date(existsRes.rows[0].updated_at).toISOString(),
        };
      }
      await recordAdminAuditLog(pool, {
        adminId, action: 'UPDATE_DRAFT', entityType: 'item_definitions', entityId: id,
        summary: `Cập nhật vật phẩm ${id}`,
      });
      return { ok: true, item: mapItemRow(upd.rows[0]) };
    }

    const ins = await pool.query(
      `INSERT INTO item_definitions (
         id, item_type, weapon_class, rarity, name_i18n, description_i18n, lore_i18n,
         icon_blob_id, default_skin_id, stats, attached_skill_ids, action_vfx_id,
         has_durability, max_durability, durability_loss_per_use, break_vfx_id,
         stamina_cost_override, stackable, max_stack, droppable
       ) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9,$10::jsonb,$11::jsonb,$12,$13,$14,$15,$16,$17::jsonb,$18,$19,$20)
       RETURNING *`,
      [
        id, itemType, weaponClass, rarity, JSON.stringify(name), JSON.stringify(description), JSON.stringify(lore),
        iconBlobId, defaultSkinId, JSON.stringify(stats), JSON.stringify(attachedSkillIds), actionVfxId,
        hasDurability, maxDurability, durabilityLossPerUse, breakVfxId,
        staminaCostOverride ? JSON.stringify(staminaCostOverride) : null, stackable, maxStack, droppable,
      ]
    );
    await recordAdminAuditLog(pool, {
      adminId, action: 'UPDATE_DRAFT', entityType: 'item_definitions', entityId: id,
      summary: `Tạo vật phẩm ${id}`,
    });
    return { ok: true, item: mapItemRow(ins.rows[0]) };
  }

  async deleteItem(id, { adminId = 'admin' } = {}) {
    const pool = this._pool();
    if (!pool) {
      const ok = this._memItems.delete(id);
      return { ok, deleted: ok };
    }
    const res = await pool.query('DELETE FROM item_definitions WHERE id = $1 RETURNING id', [id]);
    if (res.rowCount > 0) {
      await recordAdminAuditLog(pool, {
        adminId, action: 'UPDATE_DRAFT', entityType: 'item_definitions', entityId: id,
        summary: `Xóa vật phẩm ${id}`,
      });
    }
    return { ok: res.rowCount > 0, deleted: res.rowCount > 0 };
  }

  // --------------------------------------------------------------------------
  // ITEM REPAIR RULES
  // --------------------------------------------------------------------------

  async listRepairRules() {
    const pool = this._pool();
    if (!pool) return Array.from(this._memRepairRules.values());
    const res = await pool.query('SELECT * FROM item_repair_rules ORDER BY id ASC');
    return res.rows.map(mapRepairRuleRow);
  }

  async upsertRepairRule(payload, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(payload?.id, 'repair_rule');
    const repairItemId = String(payload?.repairItemId ?? payload?.repair_item_id ?? '').trim();
    if (!repairItemId) {
      return { ok: false, code: 'INVALID_REPAIR_ITEM', error: 'Thiếu repairItemId.' };
    }
    const targetScope = VALID_REPAIR_SCOPES.includes(payload?.targetScope ?? payload?.target_scope)
      ? (payload.targetScope ?? payload.target_scope)
      : 'ALL_DURABLE';
    const targetFilterValue = payload?.targetFilterValue ?? payload?.target_filter_value ?? null;
    const durabilityRestoreFlat = Math.round(clampNum(payload?.durabilityRestoreFlat ?? payload?.durability_restore_flat, 0, 100000, 0));
    const durabilityRestorePct = Number(clampNum(payload?.durabilityRestorePct ?? payload?.durability_restore_pct, 0, 100, 0).toFixed(2));
    const allowOvercap = Boolean(payload?.allowOvercap ?? payload?.allow_overcap);
    const usableInInventory = payload?.usableInInventory !== undefined
      ? Boolean(payload.usableInInventory)
      : (payload?.usable_in_inventory !== false);
    const requiresStoreOrNpc = Boolean(payload?.requiresStoreOrNpc ?? payload?.requires_store_or_npc);
    const currencyFeeId = payload?.currencyFeeId || payload?.currency_fee_id || null;
    const currencyFeeAmount = Math.round(clampNum(payload?.currencyFeeAmount ?? payload?.currency_fee_amount, 0, 999999999, 0));

    const pool = this._pool();
    if (!pool) {
      const next = {
        id, repairItemId, targetScope, targetFilterValue, durabilityRestoreFlat, durabilityRestorePct,
        allowOvercap, usableInInventory, requiresStoreOrNpc, currencyFeeId, currencyFeeAmount,
        updatedAt: new Date().toISOString(),
      };
      this._memRepairRules.set(id, next);
      return { ok: true, rule: next };
    }

    const existsRes = await pool.query('SELECT updated_at FROM item_repair_rules WHERE id = $1', [id]);
    if (existsRes.rowCount > 0) {
      const params = [
        id, repairItemId, targetScope, targetFilterValue, durabilityRestoreFlat, durabilityRestorePct,
        allowOvercap, usableInInventory, requiresStoreOrNpc, currencyFeeId, currencyFeeAmount,
      ];
      let sql = `
        UPDATE item_repair_rules
        SET repair_item_id = $2, target_scope = $3, target_filter_value = $4,
            durability_restore_flat = $5, durability_restore_pct = $6, allow_overcap = $7,
            usable_in_inventory = $8, requires_store_or_npc = $9, currency_fee_id = $10,
            currency_fee_amount = $11, updated_at = NOW()
        WHERE id = $1
      `;
      if (expectedUpdatedAt) {
        params.push(expectedUpdatedAt);
        sql += ` AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $12::timestamptz)`;
      }
      sql += ' RETURNING *';
      const upd = await pool.query(sql, params);
      if (upd.rowCount === 0) {
        return {
          ok: false,
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          error: 'Quy tắc sửa chữa đã bị chỉnh sửa ở phiên khác.',
          currentUpdatedAt: new Date(existsRes.rows[0].updated_at).toISOString(),
        };
      }
      await recordAdminAuditLog(pool, {
        adminId, action: 'UPDATE_DRAFT', entityType: 'item_repair_rules', entityId: id,
        summary: `Cập nhật quy tắc sửa chữa ${id}`,
      });
      return { ok: true, rule: mapRepairRuleRow(upd.rows[0]) };
    }

    const ins = await pool.query(
      `INSERT INTO item_repair_rules (
         id, repair_item_id, target_scope, target_filter_value,
         durability_restore_flat, durability_restore_pct, allow_overcap,
         usable_in_inventory, requires_store_or_npc, currency_fee_id, currency_fee_amount
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [
        id, repairItemId, targetScope, targetFilterValue, durabilityRestoreFlat, durabilityRestorePct,
        allowOvercap, usableInInventory, requiresStoreOrNpc, currencyFeeId, currencyFeeAmount,
      ]
    );
    await recordAdminAuditLog(pool, {
      adminId, action: 'UPDATE_DRAFT', entityType: 'item_repair_rules', entityId: id,
      summary: `Tạo quy tắc sửa chữa ${id}`,
    });
    return { ok: true, rule: mapRepairRuleRow(ins.rows[0]) };
  }

  async deleteRepairRule(id, { adminId = 'admin' } = {}) {
    const pool = this._pool();
    if (!pool) {
      const ok = this._memRepairRules.delete(id);
      return { ok, deleted: ok };
    }
    const res = await pool.query('DELETE FROM item_repair_rules WHERE id = $1 RETURNING id', [id]);
    if (res.rowCount > 0) {
      await recordAdminAuditLog(pool, {
        adminId, action: 'UPDATE_DRAFT', entityType: 'item_repair_rules', entityId: id,
        summary: `Xóa quy tắc sửa chữa ${id}`,
      });
    }
    return { ok: res.rowCount > 0, deleted: res.rowCount > 0 };
  }

  // --------------------------------------------------------------------------
  // PLAYER UNLOCKS
  // --------------------------------------------------------------------------

  async listPlayerUnlocks(playerId) {
    const pid = String(playerId || '').trim();
    if (!pid) return [];
    const pool = this._pool();
    if (!pool) {
      return Array.from(this._memUnlocks.values()).filter((u) => u.playerId === pid);
    }
    const res = await pool.query(
      'SELECT player_id, unlock_type, ref_id, unlocked_via, unlocked_at FROM player_unlocks WHERE player_id = $1 ORDER BY unlocked_at DESC',
      [pid]
    );
    return res.rows.map((r) => ({
      playerId: r.player_id,
      unlockType: r.unlock_type,
      refId: r.ref_id,
      unlockedVia: r.unlocked_via,
      unlockedAt: new Date(r.unlocked_at).toISOString(),
    }));
  }

  async grantPlayerUnlock(playerId, unlockType, refId, unlockedVia = 'FREE') {
    const pid = String(playerId || '').trim();
    if (!pid || !VALID_PLAYER_UNLOCK_TYPES.includes(unlockType) || !refId) {
      return { ok: false, error: 'Invalid unlock parameters' };
    }
    const pool = this._pool();
    if (!pool) {
      const key = `${pid}:${unlockType}:${refId}`;
      const rec = { playerId: pid, unlockType, refId: String(refId), unlockedVia, unlockedAt: new Date().toISOString() };
      this._memUnlocks.set(key, rec);
      return { ok: true, unlock: rec };
    }
    const res = await pool.query(
      `INSERT INTO player_unlocks (player_id, unlock_type, ref_id, unlocked_via)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (player_id, unlock_type, ref_id) DO NOTHING
       RETURNING player_id, unlock_type, ref_id, unlocked_via, unlocked_at`,
      [pid, unlockType, String(refId), String(unlockedVia || 'FREE').slice(0, 64)]
    );
    return { ok: true, created: res.rowCount > 0 };
  }

  // --------------------------------------------------------------------------
  // TRANSACTIONAL REPAIR & BAG UPGRADE (SELECT ... FOR UPDATE ANTI-DUPE)
  // --------------------------------------------------------------------------

  /**
   * Executes a server-authoritative item durability repair wrapped in a PostgreSQL
   * `SELECT ... FOR UPDATE` transaction on `player_open_world_saves`, guaranteeing
   * that two parallel repair requests with a single repair item (`qty = 1`) succeed
   * at most once (zero double-repair / dupe).
   */
  async executeRepairTransaction({
    userId,
    mode = 'SOLO',
    targetInstanceId,
    repairItemId,
    atNpcOrStore = false,
    manifest = null,
  }) {
    const pool = this._pool();
    if (!pool) {
      return { ok: false, status: 503, code: 'DB_UNAVAILABLE', error: 'Database unavailable for transactional repair.' };
    }
    const slotKey = String(mode).toUpperCase() === 'COOP' ? 'coop' : 'solo';
    const itemsList = Array.isArray(manifest?.items) && manifest.items.length > 0
      ? manifest.items
      : await this.listItems();
    const rulesList = Array.isArray(manifest?.repairRules) && manifest.repairRules.length > 0
      ? manifest.repairRules
      : await this.listRepairRules();

    const itemMap = new Map(itemsList.map((it) => [String(it.id), it]));
    const matchingRules = rulesList.filter((r) => String(r.repairItemId) === String(repairItemId));
    if (matchingRules.length === 0) {
      return { ok: false, status: 400, code: 'REPAIR_RULE_NOT_FOUND', error: 'Không tìm thấy quy tắc sửa chữa cho vật phẩm này.' };
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const saveRes = await client.query(
        'SELECT save_data FROM player_open_world_saves WHERE profile_id = $1 FOR UPDATE',
        [userId]
      );
      if (saveRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return { ok: false, status: 404, code: 'SAVE_NOT_FOUND', error: 'Không tìm thấy dữ liệu túi đồ người chơi.' };
      }

      const envelope = saveRes.rows[0].save_data && typeof saveRes.rows[0].save_data === 'object'
        ? JSON.parse(JSON.stringify(saveRes.rows[0].save_data))
        : {};
      const slot = envelope[slotKey] && typeof envelope[slotKey] === 'object' ? envelope[slotKey] : envelope;

      // Ensure bagItems array exists (holds stackable/non-weapon items like repair items, mana stones, bag upgrades)
      if (!Array.isArray(slot.bagItems)) slot.bagItems = [];
      if (!Array.isArray(slot.inventory)) slot.inventory = [];

      // 1. Locate repair item with qty >= 1
      const repairEntry = slot.bagItems.find(
        (b) => b && String(b.itemId) === String(repairItemId) && Number(b.qty || 0) >= 1
      );
      if (!repairEntry) {
        await client.query('ROLLBACK');
        return {
          ok: false,
          status: 409,
          code: 'INSUFFICIENT_REPAIR_ITEM',
          error: 'Không đủ vật phẩm sửa chữa trong túi đồ.',
        };
      }

      // 2. Locate target durable item (in inventory, equippedMelee, or equippedBow)
      const findTarget = () => {
        if (slot.equippedMelee && (slot.equippedMelee.instanceId === targetInstanceId || slot.equippedMelee.id === targetInstanceId)) {
          return { loc: 'equippedMelee', item: slot.equippedMelee };
        }
        if (slot.equippedBow && (slot.equippedBow.instanceId === targetInstanceId || slot.equippedBow.id === targetInstanceId)) {
          return { loc: 'equippedBow', item: slot.equippedBow };
        }
        const idx = slot.inventory.findIndex(
          (w) => w && (w.instanceId === targetInstanceId || w.id === targetInstanceId)
        );
        if (idx >= 0) return { loc: 'inventory', idx, item: slot.inventory[idx] };
        const bIdx = slot.bagItems.findIndex(
          (b) => b && (b.instanceId === targetInstanceId)
        );
        if (bIdx >= 0) return { loc: 'bagItems', idx: bIdx, item: slot.bagItems[bIdx] };
        return null;
      };

      const targetRef = findTarget();
      if (!targetRef || !targetRef.item) {
        await client.query('ROLLBACK');
        return { ok: false, status: 404, code: 'TARGET_ITEM_NOT_FOUND', error: 'Không tìm thấy trang bị cần sửa.' };
      }

      const targetDefId = String(targetRef.item.itemId || targetRef.item.defId || targetRef.item.id || '');
      const targetDef = itemMap.get(targetDefId) || {
        id: targetDefId,
        itemType: 'WEAPON',
        weaponClass: targetRef.item.type || null,
        hasDurability: Number(targetRef.item.maxDurability || 0) > 0,
        maxDurability: Number(targetRef.item.maxDurability || 100),
      };

      if (!targetDef.hasDurability && !(Number(targetRef.item.maxDurability || 0) > 0)) {
        await client.query('ROLLBACK');
        return { ok: false, status: 400, code: 'ITEM_NOT_DURABLE', error: 'Vật phẩm này không có độ bền để sửa chữa.' };
      }

      // 3. Find matching repair rule
      const rule = matchingRules.find((r) => repairRuleMatchesItem(r, targetDef));
      if (!rule) {
        await client.query('ROLLBACK');
        return { ok: false, status: 400, code: 'REPAIR_SCOPE_MISMATCH', error: 'Vật phẩm sửa chữa không tương thích với trang bị này.' };
      }

      if (rule.requiresStoreOrNpc && !atNpcOrStore) {
        await client.query('ROLLBACK');
        return { ok: false, status: 400, code: 'REQUIRES_NPC_OR_STORE', error: 'Vật phẩm này chỉ dùng được tại Thợ Rèn hoặc Cửa Hàng.' };
      }
      if (!rule.usableInInventory && !atNpcOrStore) {
        await client.query('ROLLBACK');
        return { ok: false, status: 400, code: 'NOT_USABLE_IN_INVENTORY', error: 'Không thể dùng trực tiếp trong túi đồ.' };
      }

      // 4. Check & deduct currency fee if configured
      if (rule.currencyFeeId && rule.currencyFeeAmount > 0) {
        if (!slot.currencies || typeof slot.currencies !== 'object') {
          slot.currencies = { lumina_shard: Number(slot.embers || 0) };
        }
        const curBal = Number(slot.currencies[rule.currencyFeeId] ?? (rule.currencyFeeId === 'lumina_shard' ? (slot.embers || 0) : 0));
        if (curBal < rule.currencyFeeAmount) {
          await client.query('ROLLBACK');
          return { ok: false, status: 409, code: 'INSUFFICIENT_CURRENCY', error: 'Không đủ Quang Thạch để trả phí sửa chữa.' };
        }
        slot.currencies[rule.currencyFeeId] = curBal - rule.currencyFeeAmount;
        if (rule.currencyFeeId === 'lumina_shard') {
          slot.embers = slot.currencies[rule.currencyFeeId];
        }
      }

      // 5. Consume 1 repair item
      repairEntry.qty = Number(repairEntry.qty) - 1;
      if (repairEntry.qty <= 0) {
        slot.bagItems = slot.bagItems.filter((b) => b !== repairEntry);
      }

      // 6. Compute new durability
      const maxDur = Math.max(1, Number(targetRef.item.maxDurability || targetDef.maxDurability || 100));
      const prevDur = Math.max(0, Number(targetRef.item.currentDurability ?? maxDur));
      const flatGain = Number(rule.durabilityRestoreFlat || 0);
      const pctGain = Math.round((maxDur * Number(rule.durabilityRestorePct || 0)) / 100);
      const rawNext = prevDur + flatGain + pctGain;
      const nextDur = rule.allowOvercap ? rawNext : Math.min(maxDur, rawNext);

      targetRef.item.currentDurability = nextDur;
      targetRef.item.maxDurability = rule.allowOvercap && nextDur > maxDur ? nextDur : maxDur;

      // Keep equipped & inventory copy in sync if same instance exists in both
      for (const invItem of slot.inventory) {
        if (invItem && (invItem.instanceId === targetInstanceId || invItem.id === targetInstanceId)) {
          invItem.currentDurability = targetRef.item.currentDurability;
          invItem.maxDurability = targetRef.item.maxDurability;
        }
      }
      if (slot.equippedMelee && (slot.equippedMelee.instanceId === targetInstanceId || slot.equippedMelee.id === targetInstanceId)) {
        slot.equippedMelee.currentDurability = targetRef.item.currentDurability;
        slot.equippedMelee.maxDurability = targetRef.item.maxDurability;
      }
      if (slot.equippedBow && (slot.equippedBow.instanceId === targetInstanceId || slot.equippedBow.id === targetInstanceId)) {
        slot.equippedBow.currentDurability = targetRef.item.currentDurability;
        slot.equippedBow.maxDurability = targetRef.item.maxDurability;
      }

      if (envelope[slotKey]) {
        envelope[slotKey] = slot;
      }
      await client.query(
        'UPDATE player_open_world_saves SET save_data = $2::jsonb, updated_at = NOW() WHERE profile_id = $1',
        [userId, JSON.stringify(envelope)]
      );
      await client.query('COMMIT');

      return {
        ok: true,
        targetInstanceId,
        previousDurability: prevDur,
        currentDurability: targetRef.item.currentDurability,
        maxDurability: targetRef.item.maxDurability,
        remainingRepairQty: Math.max(0, Number(repairEntry.qty || 0)),
        currencies: slot.currencies || {},
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Transactional `BAG_UPGRADE` consumption (`SELECT ... FOR UPDATE`) incrementing `bonusInventorySlots`
   * up to `maxInventorySlotsCap`.
   */
  async executeBagUpgradeTransaction({
    userId,
    mode = 'SOLO',
    bagItemId,
    manifest = null,
  }) {
    const pool = this._pool();
    if (!pool) {
      return { ok: false, status: 503, code: 'DB_UNAVAILABLE', error: 'Database unavailable.' };
    }
    const slotKey = String(mode).toUpperCase() === 'COOP' ? 'coop' : 'solo';
    const itemsList = Array.isArray(manifest?.items) && manifest.items.length > 0
      ? manifest.items
      : await this.listItems();
    const itemDef = itemsList.find((i) => String(i.id) === String(bagItemId));
    if (!itemDef || itemDef.itemType !== 'BAG_UPGRADE') {
      return { ok: false, status: 400, code: 'INVALID_BAG_UPGRADE', error: 'Vật phẩm không phải là túi mở rộng.' };
    }
    const bonusGain = Math.max(1, Math.round(Number(itemDef.stats?.bonusInventorySlots || 4)));
    const maxCap = Math.max(4, Math.round(Number(manifest?.globalBalance?.maxInventorySlotsCap || 64)));
    const defaultBase = Math.max(4, Math.round(Number(manifest?.globalBalance?.defaultInventorySlots || 16)));

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const saveRes = await client.query(
        'SELECT save_data FROM player_open_world_saves WHERE profile_id = $1 FOR UPDATE',
        [userId]
      );
      if (saveRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return { ok: false, status: 404, code: 'SAVE_NOT_FOUND', error: 'Không tìm thấy dữ liệu người chơi.' };
      }

      const envelope = saveRes.rows[0].save_data && typeof saveRes.rows[0].save_data === 'object'
        ? JSON.parse(JSON.stringify(saveRes.rows[0].save_data))
        : {};
      const slot = envelope[slotKey] && typeof envelope[slotKey] === 'object' ? envelope[slotKey] : envelope;
      if (!Array.isArray(slot.bagItems)) slot.bagItems = [];

      const entry = slot.bagItems.find(
        (b) => b && String(b.itemId) === String(bagItemId) && Number(b.qty || 0) >= 1
      );
      if (!entry) {
        await client.query('ROLLBACK');
        return { ok: false, status: 409, code: 'INSUFFICIENT_ITEM', error: 'Không có vật phẩm mở rộng túi trong hành trang.' };
      }

      const curBonus = Math.max(0, Math.round(Number(slot.bonusInventorySlots || 0)));
      const charBase = Math.max(4, Math.round(Number(slot.characterBaseSlots || defaultBase)));
      const maxAllowedBonus = Math.max(0, maxCap - Math.min(charBase, maxCap));
      if (curBonus >= maxAllowedBonus) {
        await client.query('ROLLBACK');
        return { ok: false, status: 409, code: 'BAG_CAP_REACHED', error: 'Túi đồ đã đạt giới hạn ô tối đa.' };
      }

      entry.qty = Number(entry.qty) - 1;
      if (entry.qty <= 0) {
        slot.bagItems = slot.bagItems.filter((b) => b !== entry);
      }

      slot.bonusInventorySlots = Math.min(maxAllowedBonus, curBonus + bonusGain);
      if (envelope[slotKey]) envelope[slotKey] = slot;

      await client.query(
        'UPDATE player_open_world_saves SET save_data = $2::jsonb, updated_at = NOW() WHERE profile_id = $1',
        [userId, JSON.stringify(envelope)]
      );
      await client.query('COMMIT');

      return {
        ok: true,
        bonusInventorySlots: slot.bonusInventorySlots,
        maxSlots: Math.min(maxCap, Math.max(4, Math.min(charBase, maxCap)) + slot.bonusInventorySlots),
        remainingQty: Math.max(0, Number(entry.qty || 0)),
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}
