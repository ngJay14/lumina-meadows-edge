import crypto from 'node:crypto';
import { normalizeLocalizedText } from '../shared/i18n.mjs';
import {
  canAcquireInventoryItem,
  computeMaxInventorySlots,
  countUsedInventorySlots,
  FULL_BAG_TOAST,
} from '../shared/inventory.mjs';
import { recordAdminAuditLog } from './auditLogs.mjs';

export const VALID_STORE_PLACEMENT_TYPES = Object.freeze(['WORLD_STRUCTURE', 'NPC_BOUND']);
export const VALID_OFFER_OUTPUT_TYPES = Object.freeze([
  'ITEM',
  'WEAPON',
  'SKIN',
  'CHARACTER',
  'CURRENCY',
]);
export const VALID_OFFER_COST_TYPES = Object.freeze(['CURRENCY', 'ITEM']);
export const VALID_NPC_ROLES = Object.freeze([
  'LORE_GUIDE',
  'MERCHANT',
  'BLACKSMITH_REPAIR',
  'EVENT_GIVER',
]);
export const VALID_NPC_MOVEMENT_MODES = Object.freeze(['STATIC', 'ROAM_POLYGON']);
export const VALID_EVENT_OBJECTIVE_TYPES = Object.freeze([
  'KILL_MOB',
  'KILL_BOSS',
  'EXPLORE_ZONE',
  'COLLECT_ITEM',
  'UNLOCK_PORTAL',
  'WIN_PVP',
]);
export const VALID_EVENT_REWARD_TYPES = Object.freeze([
  'SKIN',
  'CHARACTER',
  'ITEM',
  'WEAPON',
  'CURRENCY',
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

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizePolygon(raw) {
  if (!Array.isArray(raw)) return [];
  const pts = [];
  for (const p of raw) {
    if (Array.isArray(p) && p.length >= 2) {
      const x = Number(p[0]);
      const z = Number(p[1]);
      if (Number.isFinite(x) && Number.isFinite(z)) pts.push({ x, z });
    } else if (p && typeof p === 'object') {
      const x = Number(p.x);
      const z = Number(p.z ?? p.y);
      if (Number.isFinite(x) && Number.isFinite(z)) pts.push({ x, z });
    }
  }
  return pts;
}

function normalizeStoreOffers(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const o = raw[i];
    if (!o || typeof o !== 'object') continue;
    const offerId = sanitizeId(o.offerId ?? o.id, `offer_${i + 1}`);
    const outputType = VALID_OFFER_OUTPUT_TYPES.includes(String(o.outputType || '').toUpperCase())
      ? String(o.outputType).toUpperCase()
      : 'ITEM';
    const outputRefId = String(o.outputRefId ?? '').trim();
    if (!outputRefId) continue;
    const outputQty = Math.max(1, Math.round(clampNum(o.outputQty, 1, 999999, 1)));
    const costs = [];
    if (Array.isArray(o.costs)) {
      for (const c of o.costs) {
        if (!c || typeof c !== 'object') continue;
        const costType = VALID_OFFER_COST_TYPES.includes(String(c.costType || '').toUpperCase())
          ? String(c.costType).toUpperCase()
          : 'CURRENCY';
        const refId = String(c.refId ?? '').trim();
        const qty = Math.max(1, Math.round(clampNum(c.qty, 1, 999999, 1)));
        if (refId) costs.push({ costType, refId, qty });
      }
    }
    const stockLimitPerPlayer =
      o.stockLimitPerPlayer !== null && o.stockLimitPerPlayer !== undefined && o.stockLimitPerPlayer !== ''
        ? Math.max(1, Math.round(clampNum(o.stockLimitPerPlayer, 1, 99999, 1)))
        : null;
    const requiredEventId = o.requiredEventId ? String(o.requiredEventId).trim() : null;
    out.push({
      offerId,
      outputType,
      outputRefId,
      outputQty,
      costs,
      stockLimitPerPlayer,
      requiredEventId,
    });
  }
  return out;
}

function normalizeEventObjectives(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const obj = raw[i];
    if (!obj || typeof obj !== 'object') continue;
    const objectiveId = sanitizeId(obj.objectiveId ?? obj.id, `obj_${i + 1}`);
    const type = VALID_EVENT_OBJECTIVE_TYPES.includes(String(obj.type || '').toUpperCase())
      ? String(obj.type).toUpperCase()
      : 'KILL_MOB';
    const targetId = obj.targetId ? String(obj.targetId).trim() : null;
    const targetCount = Math.max(1, Math.round(clampNum(obj.targetCount, 1, 999999, 1)));
    const label = normalizeLocalizedText(obj.label ?? obj.label_i18n, objectiveId);
    out.push({
      objectiveId,
      type,
      targetId,
      targetCount,
      label,
    });
  }
  return out;
}

function normalizeEventRewards(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const rewardType = VALID_EVENT_REWARD_TYPES.includes(String(r.rewardType || '').toUpperCase())
      ? String(r.rewardType).toUpperCase()
      : 'CURRENCY';
    const refId = String(r.refId ?? '').trim();
    if (!refId) continue;
    const qty = Math.max(1, Math.round(clampNum(r.qty, 1, 999999, 1)));
    out.push({ rewardType, refId, qty });
  }
  return out;
}

function mapStoreRow(r) {
  return {
    id: r.id,
    name: normalizeLocalizedText(r.name_i18n, r.id),
    description: normalizeLocalizedText(r.description_i18n, ''),
    lore: normalizeLocalizedText(r.lore_i18n, ''),
    skinId: r.skin_id || null,
    idleVfxId: r.idle_vfx_id || null,
    placementType: VALID_STORE_PLACEMENT_TYPES.includes(r.placement_type)
      ? r.placement_type
      : 'NPC_BOUND',
    zoneId: r.zone_id || null,
    posX: Number(r.pos_x || 0),
    posZ: Number(r.pos_z || 0),
    offers: normalizeStoreOffers(r.offers),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapNpcRow(r, { includeDialogue = false } = {}) {
  const roles = Array.isArray(r.npc_roles)
    ? r.npc_roles.map((x) => String(x).toUpperCase()).filter((x) => VALID_NPC_ROLES.includes(x))
    : ['LORE_GUIDE'];
  const base = {
    id: r.id,
    name: normalizeLocalizedText(r.name_i18n, r.id),
    description: normalizeLocalizedText(r.description_i18n, ''),
    lore: normalizeLocalizedText(r.lore_i18n, ''),
    skinId: r.skin_id || null,
    npcRoles: roles.length > 0 ? roles : ['LORE_GUIDE'],
    storeId: r.store_id || null,
    invulnerable: r.invulnerable !== false,
    safeAuraRadiusM: Number(r.safe_aura_radius_m ?? 6),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
  if (includeDialogue) {
    base.dialogueTree =
      r.dialogue_tree_i18n && typeof r.dialogue_tree_i18n === 'object' ? r.dialogue_tree_i18n : {};
  }
  return base;
}

function mapZoneNpcPlacementRow(r) {
  return {
    id: r.id,
    zoneId: r.zone_id,
    npcId: r.npc_id,
    movementMode: VALID_NPC_MOVEMENT_MODES.includes(r.movement_mode) ? r.movement_mode : 'STATIC',
    posX: Number(r.pos_x || 0),
    posZ: Number(r.pos_z || 0),
    facingY: Number(r.facing_y || 0),
    roamPolygon: normalizePolygon(r.roam_polygon),
    roamSpeed: Number(r.roam_speed ?? 1.8),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapEventRow(r) {
  return {
    id: r.id,
    name: normalizeLocalizedText(r.name_i18n, r.id),
    description: normalizeLocalizedText(r.description_i18n, ''),
    lore: normalizeLocalizedText(r.lore_i18n, ''),
    isActive: r.is_active !== false,
    startAt: r.start_at ? new Date(r.start_at).toISOString() : null,
    endAt: r.end_at ? new Date(r.end_at).toISOString() : null,
    objectives: normalizeEventObjectives(r.objectives),
    rewards: normalizeEventRewards(r.rewards),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function isEventWithinWindow(ev, nowMs = Date.now()) {
  if (!ev || ev.isActive === false) return false;
  if (ev.startAt) {
    const startMs = Date.parse(ev.startAt);
    if (Number.isFinite(startMs) && nowMs < startMs) return false;
  }
  if (ev.endAt) {
    const endMs = Date.parse(ev.endAt);
    if (Number.isFinite(endMs) && nowMs > endMs) return false;
  }
  return true;
}

function buildWeaponInstanceFromDef(itemDef) {
  const stats = itemDef?.stats && typeof itemDef.stats === 'object' ? itemDef.stats : {};
  const maxDur = itemDef?.hasDurability ? Math.max(1, Number(itemDef.maxDurability || 100)) : 0;
  return {
    id: `${itemDef.id}_${crypto.randomBytes(4).toString('hex')}`,
    instanceId: `inst_${crypto.randomBytes(6).toString('hex')}`,
    itemId: itemDef.id,
    defId: itemDef.id,
    name: itemDef.name?.en || itemDef.name?.vi || itemDef.id,
    type: itemDef.weaponClass || 'SWORD',
    rarity: itemDef.rarity || 'COMMON',
    damageBonus: Number(stats.damage ?? stats.damageBonus ?? 10),
    attackSpeedMultiplier: Number(stats.attackSpeed ?? stats.attackSpeedMultiplier ?? 1.0),
    critChanceBonus: Number(stats.critBonus ?? stats.critChanceBonus ?? 0.05),
    range: Number(stats.range ?? (itemDef.weaponClass === 'BOW' ? 16 : 2.5)),
    colorHex: String(stats.colorHex || '#94a3b8'),
    hasDurability: Boolean(itemDef.hasDurability),
    maxDurability: maxDur,
    currentDurability: maxDur,
  };
}

function applyItemGrantToSlot(slot, itemDef, qty, { maxSlots }) {
  if (!Array.isArray(slot.inventory)) slot.inventory = [];
  if (!Array.isArray(slot.bagItems)) slot.bagItems = [];

  const isWeapon = itemDef.itemType === 'WEAPON' || itemDef.hasDurability;
  const stackable = !isWeapon && Boolean(itemDef.stackable);
  const maxStack = stackable ? Math.max(1, Number(itemDef.maxStack || 99)) : 1;
  const usedSlots = countUsedInventorySlots(slot.inventory, slot.bagItems);

  const check = canAcquireInventoryItem({
    usedSlots,
    maxSlots,
    bagItems: slot.bagItems,
    itemId: itemDef.id,
    stackable,
    maxStack,
    qty,
  });
  if (!check.ok) {
    return { ok: false, reason: 'INVENTORY_FULL', toast: FULL_BAG_TOAST };
  }

  if (isWeapon) {
    for (let i = 0; i < qty; i++) {
      slot.inventory.push(buildWeaponInstanceFromDef(itemDef));
    }
    return { ok: true };
  }

  if (!stackable || maxStack <= 1) {
    for (let i = 0; i < qty; i++) {
      slot.bagItems.push({
        itemId: itemDef.id,
        instanceId: `bag_${crypto.randomBytes(6).toString('hex')}`,
        qty: 1,
      });
    }
    return { ok: true };
  }

  let remaining = qty;
  for (const entry of slot.bagItems) {
    if (remaining <= 0) break;
    if (entry && String(entry.itemId) === String(itemDef.id)) {
      const cur = Math.max(0, Math.round(Number(entry.qty || 0)));
      const room = Math.max(0, maxStack - cur);
      if (room > 0) {
        const add = Math.min(remaining, room);
        entry.qty = cur + add;
        remaining -= add;
      }
    }
  }
  while (remaining > 0) {
    const chunk = Math.min(remaining, maxStack);
    slot.bagItems.push({
      itemId: itemDef.id,
      qty: chunk,
    });
    remaining -= chunk;
  }
  return { ok: true };
}

function getSlotMaxInventorySlots(slot, manifest) {
  const gb = manifest?.globalBalance || {};
  const globalDefaultSlots = Number(gb.defaultInventorySlots ?? 16);
  const maxInventorySlotsCap = Number(gb.maxInventorySlotsCap ?? 64);
  const charList = Array.isArray(manifest?.characters) ? manifest.characters : [];
  const charDef = slot?.characterId
    ? charList.find((c) => String(c.id) === String(slot.characterId))
    : null;
  const characterBaseSlots =
    charDef?.baseStats?.baseInventorySlots != null
      ? Number(charDef.baseStats.baseInventorySlots)
      : null;
  return computeMaxInventorySlots({
    characterBaseSlots,
    globalDefaultSlots,
    maxInventorySlotsCap,
    bonusInventorySlots: Number(slot?.bonusInventorySlots || 0),
  });
}

export class NpcsStoresEventsStore {
  constructor(getPoolFn, { characterItemsStore = null } = {}) {
    this._getPool = typeof getPoolFn === 'function' ? getPoolFn : () => null;
    this._characterItemsStore = characterItemsStore;
    this._memStores = new Map();
    this._memNpcs = new Map();
    this._memPlacements = new Map();
    this._memEvents = new Map();
    this._memEventProgress = new Map();
  }

  _pool() {
    try {
      return this._getPool() || null;
    } catch {
      return null;
    }
  }

  // --------------------------------------------------------------------------
  // STORE DEFINITIONS CRUD
  // --------------------------------------------------------------------------

  async listStores() {
    const pool = this._pool();
    if (!pool) return Array.from(this._memStores.values());
    const res = await pool.query('SELECT * FROM store_definitions ORDER BY id ASC');
    return res.rows.map(mapStoreRow);
  }

  async upsertStore(payload, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(payload?.id, 'store');
    const name = normalizeLocalizedText(payload?.name ?? payload?.name_i18n, id);
    const description = normalizeLocalizedText(payload?.description ?? payload?.description_i18n, '');
    const lore = normalizeLocalizedText(payload?.lore ?? payload?.lore_i18n, '');
    const skinId = payload?.skinId || payload?.skin_id || null;
    const idleVfxId = payload?.idleVfxId || payload?.idle_vfx_id || null;
    const placementType = VALID_STORE_PLACEMENT_TYPES.includes(
      String(payload?.placementType ?? payload?.placement_type ?? 'NPC_BOUND').toUpperCase()
    )
      ? String(payload?.placementType ?? payload?.placement_type ?? 'NPC_BOUND').toUpperCase()
      : 'NPC_BOUND';
    const zoneId = payload?.zoneId || payload?.zone_id || null;
    const posX = Number(payload?.posX ?? payload?.pos_x ?? 0) || 0;
    const posZ = Number(payload?.posZ ?? payload?.pos_z ?? 0) || 0;
    const offers = normalizeStoreOffers(payload?.offers);

    const pool = this._pool();
    if (!pool) {
      const existing = this._memStores.get(id);
      if (existing && expectedUpdatedAt && existing.updatedAt !== expectedUpdatedAt) {
        return { ok: false, code: 'OPTIMISTIC_LOCK_CONFLICT', error: 'Cửa hàng đã bị sửa ở tab khác.' };
      }
      const next = {
        id, name, description, lore, skinId, idleVfxId, placementType, zoneId, posX, posZ, offers,
        updatedAt: new Date().toISOString(),
      };
      this._memStores.set(id, next);
      return { ok: true, store: next };
    }

    const existsRes = await pool.query('SELECT updated_at FROM store_definitions WHERE id = $1', [id]);
    if (existsRes.rowCount > 0) {
      const params = [
        id,
        JSON.stringify(name),
        JSON.stringify(description),
        JSON.stringify(lore),
        skinId,
        idleVfxId,
        placementType,
        zoneId,
        posX,
        posZ,
        JSON.stringify(offers),
      ];
      let sql = `
        UPDATE store_definitions
        SET name_i18n = $2::jsonb, description_i18n = $3::jsonb, lore_i18n = $4::jsonb,
            skin_id = $5, idle_vfx_id = $6, placement_type = $7, zone_id = $8,
            pos_x = $9, pos_z = $10, offers = $11::jsonb, updated_at = NOW()
        WHERE id = $1
      `;
      if (expectedUpdatedAt) {
        params.push(expectedUpdatedAt);
        sql += ` AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $12::timestamptz)`;
      }
      sql += ' RETURNING *';
      const res = await pool.query(sql, params);
      if (res.rowCount === 0 && expectedUpdatedAt) {
        return {
          ok: false,
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          error: 'Cửa hàng đã bị chỉnh sửa bởi tab/Admin khác. Vui lòng tải lại.',
          currentUpdatedAt: new Date(existsRes.rows[0].updated_at).toISOString(),
        };
      }
      const store = mapStoreRow(res.rows[0]);
      await recordAdminAuditLog(pool, {
        adminId,
        action: 'UPDATE',
        entityType: 'store_definitions',
        entityId: id,
        summary: `Cập nhật store "${id}" (${offers.length} offers)`,
      });
      return { ok: true, store };
    }

    const ins = await pool.query(
      `INSERT INTO store_definitions (
        id, name_i18n, description_i18n, lore_i18n, skin_id, idle_vfx_id,
        placement_type, zone_id, pos_x, pos_z, offers
      ) VALUES ($1,$2::jsonb,$3::jsonb,$4::jsonb,$5,$6,$7,$8,$9,$10,$11::jsonb)
      RETURNING *`,
      [
        id,
        JSON.stringify(name),
        JSON.stringify(description),
        JSON.stringify(lore),
        skinId,
        idleVfxId,
        placementType,
        zoneId,
        posX,
        posZ,
        JSON.stringify(offers),
      ]
    );
    const store = mapStoreRow(ins.rows[0]);
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'CREATE',
      entityType: 'store_definitions',
      entityId: id,
      summary: `Tạo mới store "${id}"`,
    });
    return { ok: true, store };
  }

  async deleteStore(id, { adminId = 'admin' } = {}) {
    const pool = this._pool();
    if (!pool) {
      this._memStores.delete(id);
      return { ok: true };
    }
    const res = await pool.query('DELETE FROM store_definitions WHERE id = $1 RETURNING id', [id]);
    if (res.rowCount === 0) return { ok: false, error: 'Không tìm thấy cửa hàng.' };
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'DELETE',
      entityType: 'store_definitions',
      entityId: id,
      summary: `Xóa store "${id}"`,
    });
    return { ok: true };
  }

  // --------------------------------------------------------------------------
  // NPC DEFINITIONS CRUD + LAZY DIALOGUE FETCH
  // --------------------------------------------------------------------------

  async listNpcs({ includeDialogue = false } = {}) {
    const pool = this._pool();
    if (!pool) {
      return Array.from(this._memNpcs.values()).map((n) => {
        if (includeDialogue) return n;
        const { dialogueTree: _omit, ...rest } = n;
        return rest;
      });
    }
    const cols = includeDialogue
      ? '*'
      : 'id, name_i18n, description_i18n, lore_i18n, skin_id, npc_roles, store_id, invulnerable, safe_aura_radius_m, updated_at';
    const res = await pool.query(`SELECT ${cols} FROM npc_definitions ORDER BY id ASC`);
    return res.rows.map((r) => mapNpcRow(r, { includeDialogue }));
  }

  async getNpcDialogue(npcId) {
    const safeId = String(npcId || '').trim();
    if (!safeId) return null;
    const pool = this._pool();
    if (!pool) {
      const found = this._memNpcs.get(safeId);
      if (!found) return null;
      return {
        npcId: found.id,
        name: found.name,
        npcRoles: found.npcRoles,
        storeId: found.storeId,
        dialogueTree: found.dialogueTree || {},
        updatedAt: found.updatedAt,
      };
    }
    const res = await pool.query(
      'SELECT id, name_i18n, npc_roles, store_id, dialogue_tree_i18n, updated_at FROM npc_definitions WHERE id = $1',
      [safeId]
    );
    if (res.rowCount === 0) return null;
    const r = res.rows[0];
    return {
      npcId: r.id,
      name: normalizeLocalizedText(r.name_i18n, r.id),
      npcRoles: Array.isArray(r.npc_roles) ? r.npc_roles : ['LORE_GUIDE'],
      storeId: r.store_id || null,
      dialogueTree:
        r.dialogue_tree_i18n && typeof r.dialogue_tree_i18n === 'object' ? r.dialogue_tree_i18n : {},
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
    };
  }

  async upsertNpc(payload, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(payload?.id, 'npc');
    const name = normalizeLocalizedText(payload?.name ?? payload?.name_i18n, id);
    const description = normalizeLocalizedText(payload?.description ?? payload?.description_i18n, '');
    const lore = normalizeLocalizedText(payload?.lore ?? payload?.lore_i18n, '');
    const skinId = payload?.skinId || payload?.skin_id || null;
    const rawRoles = Array.isArray(payload?.npcRoles ?? payload?.npc_roles)
      ? (payload?.npcRoles ?? payload?.npc_roles)
      : ['LORE_GUIDE'];
    const npcRoles = rawRoles
      .map((x) => String(x).toUpperCase())
      .filter((x) => VALID_NPC_ROLES.includes(x));
    if (npcRoles.length === 0) npcRoles.push('LORE_GUIDE');
    const dialogueTree =
      payload?.dialogueTree && typeof payload.dialogueTree === 'object'
        ? payload.dialogueTree
        : payload?.dialogue_tree_i18n && typeof payload.dialogue_tree_i18n === 'object'
        ? payload.dialogue_tree_i18n
        : {};
    const storeId = payload?.storeId || payload?.store_id || null;
    // NPCs are strictly invulnerable per spec Section 4.6
    const invulnerable = true;
    const safeAuraRadiusM = clampNum(
      payload?.safeAuraRadiusM ?? payload?.safe_aura_radius_m,
      0,
      64,
      6.0
    );

    const pool = this._pool();
    if (!pool) {
      const existing = this._memNpcs.get(id);
      if (existing && expectedUpdatedAt && existing.updatedAt !== expectedUpdatedAt) {
        return { ok: false, code: 'OPTIMISTIC_LOCK_CONFLICT', error: 'NPC đã bị sửa ở tab khác.' };
      }
      const next = {
        id, name, description, lore, skinId, npcRoles, dialogueTree, storeId, invulnerable,
        safeAuraRadiusM, updatedAt: new Date().toISOString(),
      };
      this._memNpcs.set(id, next);
      return { ok: true, npc: next };
    }

    const existsRes = await pool.query('SELECT updated_at FROM npc_definitions WHERE id = $1', [id]);
    if (existsRes.rowCount > 0) {
      const params = [
        id,
        JSON.stringify(name),
        JSON.stringify(description),
        JSON.stringify(lore),
        skinId,
        JSON.stringify(npcRoles),
        JSON.stringify(dialogueTree),
        storeId,
        invulnerable,
        safeAuraRadiusM,
      ];
      let sql = `
        UPDATE npc_definitions
        SET name_i18n = $2::jsonb, description_i18n = $3::jsonb, lore_i18n = $4::jsonb,
            skin_id = $5, npc_roles = $6::jsonb, dialogue_tree_i18n = $7::jsonb,
            store_id = $8, invulnerable = $9, safe_aura_radius_m = $10, updated_at = NOW()
        WHERE id = $1
      `;
      if (expectedUpdatedAt) {
        params.push(expectedUpdatedAt);
        sql += ` AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $11::timestamptz)`;
      }
      sql += ' RETURNING *';
      const res = await pool.query(sql, params);
      if (res.rowCount === 0 && expectedUpdatedAt) {
        return {
          ok: false,
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          error: 'NPC đã bị chỉnh sửa bởi tab/Admin khác. Vui lòng tải lại.',
          currentUpdatedAt: new Date(existsRes.rows[0].updated_at).toISOString(),
        };
      }
      const npc = mapNpcRow(res.rows[0], { includeDialogue: true });
      await recordAdminAuditLog(pool, {
        adminId,
        action: 'UPDATE',
        entityType: 'npc_definitions',
        entityId: id,
        summary: `Cập nhật NPC "${id}"`,
      });
      return { ok: true, npc };
    }

    const ins = await pool.query(
      `INSERT INTO npc_definitions (
        id, name_i18n, description_i18n, lore_i18n, skin_id,
        npc_roles, dialogue_tree_i18n, store_id, invulnerable, safe_aura_radius_m
      ) VALUES ($1,$2::jsonb,$3::jsonb,$4::jsonb,$5,$6::jsonb,$7::jsonb,$8,$9,$10)
      RETURNING *`,
      [
        id,
        JSON.stringify(name),
        JSON.stringify(description),
        JSON.stringify(lore),
        skinId,
        JSON.stringify(npcRoles),
        JSON.stringify(dialogueTree),
        storeId,
        invulnerable,
        safeAuraRadiusM,
      ]
    );
    const npc = mapNpcRow(ins.rows[0], { includeDialogue: true });
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'CREATE',
      entityType: 'npc_definitions',
      entityId: id,
      summary: `Tạo mới NPC "${id}"`,
    });
    return { ok: true, npc };
  }

  async deleteNpc(id, { adminId = 'admin' } = {}) {
    const pool = this._pool();
    if (!pool) {
      this._memNpcs.delete(id);
      return { ok: true };
    }
    const res = await pool.query('DELETE FROM npc_definitions WHERE id = $1 RETURNING id', [id]);
    if (res.rowCount === 0) return { ok: false, error: 'Không tìm thấy NPC.' };
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'DELETE',
      entityType: 'npc_definitions',
      entityId: id,
      summary: `Xóa NPC "${id}"`,
    });
    return { ok: true };
  }

  // --------------------------------------------------------------------------
  // ZONE NPC PLACEMENTS CRUD
  // --------------------------------------------------------------------------

  async listZoneNpcPlacements() {
    const pool = this._pool();
    if (!pool) return Array.from(this._memPlacements.values());
    const res = await pool.query('SELECT * FROM zone_npc_placements ORDER BY zone_id ASC, id ASC');
    return res.rows.map(mapZoneNpcPlacementRow);
  }

  async upsertZoneNpcPlacement(payload, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(payload?.id, 'npc_place');
    const zoneId = String(payload?.zoneId ?? payload?.zone_id ?? '').trim();
    const npcId = String(payload?.npcId ?? payload?.npc_id ?? '').trim();
    if (!zoneId || !npcId) {
      return { ok: false, error: 'Thiếu zoneId hoặc npcId.' };
    }
    const movementMode = VALID_NPC_MOVEMENT_MODES.includes(
      String(payload?.movementMode ?? payload?.movement_mode ?? 'STATIC').toUpperCase()
    )
      ? String(payload?.movementMode ?? payload?.movement_mode ?? 'STATIC').toUpperCase()
      : 'STATIC';
    const posX = Number(payload?.posX ?? payload?.pos_x ?? 0) || 0;
    const posZ = Number(payload?.posZ ?? payload?.pos_z ?? 0) || 0;
    const facingY = Number(payload?.facingY ?? payload?.facing_y ?? 0) || 0;
    const roamPolygon = normalizePolygon(payload?.roamPolygon ?? payload?.roam_polygon);
    const roamSpeed = clampNum(payload?.roamSpeed ?? payload?.roam_speed, 0, 20, 1.8);

    const pool = this._pool();
    if (!pool) {
      const existing = this._memPlacements.get(id);
      if (existing && expectedUpdatedAt && existing.updatedAt !== expectedUpdatedAt) {
        return { ok: false, code: 'OPTIMISTIC_LOCK_CONFLICT', error: 'Vị trí NPC đã bị sửa ở tab khác.' };
      }
      const next = {
        id, zoneId, npcId, movementMode, posX, posZ, facingY, roamPolygon, roamSpeed,
        updatedAt: new Date().toISOString(),
      };
      this._memPlacements.set(id, next);
      return { ok: true, placement: next };
    }

    const existsRes = await pool.query('SELECT updated_at FROM zone_npc_placements WHERE id = $1', [id]);
    if (existsRes.rowCount > 0) {
      const params = [
        id, zoneId, npcId, movementMode, posX, posZ, facingY, JSON.stringify(roamPolygon), roamSpeed,
      ];
      let sql = `
        UPDATE zone_npc_placements
        SET zone_id = $2, npc_id = $3, movement_mode = $4, pos_x = $5, pos_z = $6,
            facing_y = $7, roam_polygon = $8::jsonb, roam_speed = $9, updated_at = NOW()
        WHERE id = $1
      `;
      if (expectedUpdatedAt) {
        params.push(expectedUpdatedAt);
        sql += ` AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $10::timestamptz)`;
      }
      sql += ' RETURNING *';
      const res = await pool.query(sql, params);
      if (res.rowCount === 0 && expectedUpdatedAt) {
        return {
          ok: false,
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          error: 'Vị trí NPC đã bị chỉnh sửa bởi tab/Admin khác. Vui lòng tải lại.',
          currentUpdatedAt: new Date(existsRes.rows[0].updated_at).toISOString(),
        };
      }
      const placement = mapZoneNpcPlacementRow(res.rows[0]);
      await recordAdminAuditLog(pool, {
        adminId,
        action: 'UPDATE',
        entityType: 'zone_npc_placements',
        entityId: id,
        summary: `Cập nhật vị trí NPC "${id}" (${movementMode})`,
      });
      return { ok: true, placement };
    }

    const ins = await pool.query(
      `INSERT INTO zone_npc_placements (
        id, zone_id, npc_id, movement_mode, pos_x, pos_z, facing_y, roam_polygon, roam_speed
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)
      RETURNING *`,
      [id, zoneId, npcId, movementMode, posX, posZ, facingY, JSON.stringify(roamPolygon), roamSpeed]
    );
    const placement = mapZoneNpcPlacementRow(ins.rows[0]);
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'CREATE',
      entityType: 'zone_npc_placements',
      entityId: id,
      summary: `Tạo vị trí NPC "${id}" trong zone "${zoneId}"`,
    });
    return { ok: true, placement };
  }

  async deleteZoneNpcPlacement(id, { adminId = 'admin' } = {}) {
    const pool = this._pool();
    if (!pool) {
      this._memPlacements.delete(id);
      return { ok: true };
    }
    const res = await pool.query('DELETE FROM zone_npc_placements WHERE id = $1 RETURNING id', [id]);
    if (res.rowCount === 0) return { ok: false, error: 'Không tìm thấy vị trí NPC.' };
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'DELETE',
      entityType: 'zone_npc_placements',
      entityId: id,
      summary: `Xóa vị trí NPC "${id}"`,
    });
    return { ok: true };
  }

  // --------------------------------------------------------------------------
  // EVENT DEFINITIONS CRUD
  // --------------------------------------------------------------------------

  async listEvents() {
    const pool = this._pool();
    if (!pool) return Array.from(this._memEvents.values());
    const res = await pool.query('SELECT * FROM event_definitions ORDER BY is_active DESC, id ASC');
    return res.rows.map(mapEventRow);
  }

  async upsertEvent(payload, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const id = sanitizeId(payload?.id, 'event');
    const name = normalizeLocalizedText(payload?.name ?? payload?.name_i18n, id);
    const description = normalizeLocalizedText(payload?.description ?? payload?.description_i18n, '');
    const lore = normalizeLocalizedText(payload?.lore ?? payload?.lore_i18n, '');
    const isActive = payload?.isActive !== undefined ? Boolean(payload.isActive) : (payload?.is_active !== false);
    const startAt = payload?.startAt || payload?.start_at || null;
    const endAt = payload?.endAt || payload?.end_at || null;
    const objectives = normalizeEventObjectives(payload?.objectives);
    const rewards = normalizeEventRewards(payload?.rewards);

    const pool = this._pool();
    if (!pool) {
      const existing = this._memEvents.get(id);
      if (existing && expectedUpdatedAt && existing.updatedAt !== expectedUpdatedAt) {
        return { ok: false, code: 'OPTIMISTIC_LOCK_CONFLICT', error: 'Sự kiện đã bị sửa ở tab khác.' };
      }
      const next = {
        id, name, description, lore, isActive,
        startAt: startAt ? new Date(startAt).toISOString() : null,
        endAt: endAt ? new Date(endAt).toISOString() : null,
        objectives, rewards, updatedAt: new Date().toISOString(),
      };
      this._memEvents.set(id, next);
      return { ok: true, event: next };
    }

    const existsRes = await pool.query('SELECT updated_at FROM event_definitions WHERE id = $1', [id]);
    if (existsRes.rowCount > 0) {
      const params = [
        id,
        JSON.stringify(name),
        JSON.stringify(description),
        JSON.stringify(lore),
        isActive,
        startAt,
        endAt,
        JSON.stringify(objectives),
        JSON.stringify(rewards),
      ];
      let sql = `
        UPDATE event_definitions
        SET name_i18n = $2::jsonb, description_i18n = $3::jsonb, lore_i18n = $4::jsonb,
            is_active = $5, start_at = $6, end_at = $7,
            objectives = $8::jsonb, rewards = $9::jsonb, updated_at = NOW()
        WHERE id = $1
      `;
      if (expectedUpdatedAt) {
        params.push(expectedUpdatedAt);
        sql += ` AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $10::timestamptz)`;
      }
      sql += ' RETURNING *';
      const res = await pool.query(sql, params);
      if (res.rowCount === 0 && expectedUpdatedAt) {
        return {
          ok: false,
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          error: 'Sự kiện đã bị chỉnh sửa bởi tab/Admin khác. Vui lòng tải lại.',
          currentUpdatedAt: new Date(existsRes.rows[0].updated_at).toISOString(),
        };
      }
      const event = mapEventRow(res.rows[0]);
      await recordAdminAuditLog(pool, {
        adminId,
        action: 'UPDATE',
        entityType: 'event_definitions',
        entityId: id,
        summary: `Cập nhật sự kiện "${id}"`,
      });
      return { ok: true, event };
    }

    const ins = await pool.query(
      `INSERT INTO event_definitions (
        id, name_i18n, description_i18n, lore_i18n, is_active, start_at, end_at, objectives, rewards
      ) VALUES ($1,$2::jsonb,$3::jsonb,$4::jsonb,$5,$6,$7,$8::jsonb,$9::jsonb)
      RETURNING *`,
      [
        id,
        JSON.stringify(name),
        JSON.stringify(description),
        JSON.stringify(lore),
        isActive,
        startAt,
        endAt,
        JSON.stringify(objectives),
        JSON.stringify(rewards),
      ]
    );
    const event = mapEventRow(ins.rows[0]);
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'CREATE',
      entityType: 'event_definitions',
      entityId: id,
      summary: `Tạo mới sự kiện "${id}"`,
    });
    return { ok: true, event };
  }

  async deleteEvent(id, { adminId = 'admin' } = {}) {
    const pool = this._pool();
    if (!pool) {
      this._memEvents.delete(id);
      return { ok: true };
    }
    const res = await pool.query('DELETE FROM event_definitions WHERE id = $1 RETURNING id', [id]);
    if (res.rowCount === 0) return { ok: false, error: 'Không tìm thấy sự kiện.' };
    await recordAdminAuditLog(pool, {
      adminId,
      action: 'DELETE',
      entityType: 'event_definitions',
      entityId: id,
      summary: `Xóa sự kiện "${id}"`,
    });
    return { ok: true };
  }

  // --------------------------------------------------------------------------
  // TRANSACTIONAL STORE BARTER (SELECT ... FOR UPDATE ANTI-DUPE)
  // --------------------------------------------------------------------------

  async executeStorePurchaseTransaction({
    userId,
    mode = 'SOLO',
    storeId,
    offerId,
    manifest = null,
  }) {
    const pool = this._pool();
    if (!pool) {
      return { ok: false, status: 503, code: 'DB_UNAVAILABLE', error: 'Database unavailable for store purchase.' };
    }

    const storesList =
      Array.isArray(manifest?.stores) && manifest.stores.length > 0
        ? manifest.stores
        : await this.listStores();
    const store = storesList.find((s) => String(s.id) === String(storeId));
    if (!store) {
      return { ok: false, status: 404, code: 'STORE_NOT_FOUND', error: 'Không tìm thấy cửa hàng.' };
    }
    const offer = (store.offers || []).find((o) => String(o.offerId) === String(offerId));
    if (!offer) {
      return { ok: false, status: 404, code: 'OFFER_NOT_FOUND', error: 'Không tìm thấy gói trao đổi này.' };
    }

    const itemsList =
      Array.isArray(manifest?.items) && manifest.items.length > 0
        ? manifest.items
        : this._characterItemsStore
        ? await this._characterItemsStore.listItems()
        : [];
    const itemMap = new Map(itemsList.map((it) => [String(it.id), it]));

    const slotKey = String(mode).toUpperCase() === 'COOP' ? 'coop' : 'solo';

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Ensure player_open_world_saves row exists before locking
      await client.query(
        `INSERT INTO player_open_world_saves (profile_id, save_data)
         VALUES ($1, '{}'::jsonb)
         ON CONFLICT (profile_id) DO NOTHING`,
        [userId]
      );

      const saveRes = await client.query(
        'SELECT save_data FROM player_open_world_saves WHERE profile_id = $1 FOR UPDATE',
        [userId]
      );
      const envelope =
        saveRes.rows[0]?.save_data && typeof saveRes.rows[0].save_data === 'object'
          ? JSON.parse(JSON.stringify(saveRes.rows[0].save_data))
          : {};
      if (!envelope[slotKey] || typeof envelope[slotKey] !== 'object') {
        envelope[slotKey] = {};
      }
      const slot = envelope[slotKey];
      if (!Array.isArray(slot.inventory)) slot.inventory = [];
      if (!Array.isArray(slot.bagItems)) slot.bagItems = [];
      if (!slot.currencies || typeof slot.currencies !== 'object') {
        slot.currencies = { lumina_shard: Number(slot.embers || 0) };
      } else if (slot.currencies.lumina_shard === undefined && slot.embers !== undefined) {
        slot.currencies.lumina_shard = Number(slot.embers || 0);
      }
      if (!slot.storePurchases || typeof slot.storePurchases !== 'object') {
        slot.storePurchases = {};
      }

      // 1. Check requiredEventId if configured
      if (offer.requiredEventId) {
        const evRes = await client.query(
          'SELECT claimed_at FROM player_event_progress WHERE player_id = $1 AND event_id = $2',
          [userId, offer.requiredEventId]
        );
        if (evRes.rowCount === 0 || !evRes.rows[0].claimed_at) {
          await client.query('ROLLBACK');
          return {
            ok: false,
            status: 403,
            code: 'REQUIRED_EVENT_NOT_COMPLETED',
            error: 'Bạn cần hoàn thành sự kiện yêu cầu trước khi mua gói này.',
          };
        }
      }

      // 2. Check stockLimitPerPlayer
      const stockKey = `${store.id}:${offer.offerId}`;
      const prevBought = Math.max(0, Math.round(Number(slot.storePurchases[stockKey] || 0)));
      if (offer.stockLimitPerPlayer != null && prevBought >= offer.stockLimitPerPlayer) {
        await client.query('ROLLBACK');
        return {
          ok: false,
          status: 409,
          code: 'STOCK_LIMIT_REACHED',
          error: 'Bạn đã đạt giới hạn mua tối đa cho vật phẩm này.',
        };
      }

      // 3. For SKIN / CHARACTER check if already unlocked
      if (offer.outputType === 'SKIN' || offer.outputType === 'CHARACTER') {
        const unlockRes = await client.query(
          'SELECT 1 FROM player_unlocks WHERE player_id = $1 AND unlock_type = $2 AND ref_id = $3',
          [userId, offer.outputType, offer.outputRefId]
        );
        if (unlockRes.rowCount > 0) {
          await client.query('ROLLBACK');
          return {
            ok: false,
            status: 409,
            code: 'ALREADY_UNLOCKED',
            error: 'Bạn đã sở hữu mở khóa này rồi.',
          };
        }
      }

      // 4. Verify ALL costs[] (multi-ingredient) BEFORE deducting anything
      for (const cost of offer.costs || []) {
        const reqQty = Math.max(1, Math.round(Number(cost.qty || 1)));
        if (cost.costType === 'CURRENCY') {
          const curBal = Number(slot.currencies[cost.refId] ?? 0);
          if (curBal < reqQty) {
            await client.query('ROLLBACK');
            return {
              ok: false,
              status: 409,
              code: 'INSUFFICIENT_CURRENCY',
              error: `Không đủ tiền tệ (${cost.refId}): cần ${reqQty}, hiện có ${curBal}.`,
            };
          }
        } else if (cost.costType === 'ITEM') {
          let totalHave = 0;
          for (const b of slot.bagItems) {
            if (b && String(b.itemId) === String(cost.refId)) {
              totalHave += Math.max(0, Math.round(Number(b.qty || 0)));
            }
          }
          if (totalHave < reqQty) {
            await client.query('ROLLBACK');
            return {
              ok: false,
              status: 409,
              code: 'INSUFFICIENT_ITEM',
              error: `Không đủ vật phẩm (${cost.refId}): cần ${reqQty}, hiện có ${totalHave}.`,
            };
          }
        }
      }

      // 5. Deduct ALL costs[] first (note: consuming an entire stack may free a bag slot,
      //    so we simulate deduction in-memory on `slot` before checking/adding output item!)
      for (const cost of offer.costs || []) {
        const reqQty = Math.max(1, Math.round(Number(cost.qty || 1)));
        if (cost.costType === 'CURRENCY') {
          slot.currencies[cost.refId] = Math.max(0, Number(slot.currencies[cost.refId] ?? 0) - reqQty);
          if (cost.refId === 'lumina_shard') {
            slot.embers = slot.currencies[cost.refId];
          }
        } else if (cost.costType === 'ITEM') {
          let toTake = reqQty;
          for (const b of slot.bagItems) {
            if (toTake <= 0) break;
            if (b && String(b.itemId) === String(cost.refId) && Number(b.qty || 0) > 0) {
              const take = Math.min(toTake, Math.round(Number(b.qty)));
              b.qty = Math.round(Number(b.qty)) - take;
              toTake -= take;
            }
          }
          slot.bagItems = slot.bagItems.filter((b) => b && Number(b.qty || 0) > 0);
        }
      }

      // 6. Grant output (applying strict Full-Bag check for ITEM / WEAPON)
      const maxSlots = getSlotMaxInventorySlots(slot, manifest);
      let grantedUnlock = null;

      if (offer.outputType === 'CURRENCY') {
        const cur = Number(slot.currencies[offer.outputRefId] ?? 0);
        slot.currencies[offer.outputRefId] = cur + offer.outputQty;
        if (offer.outputRefId === 'lumina_shard') {
          slot.embers = slot.currencies[offer.outputRefId];
        }
      } else if (offer.outputType === 'ITEM' || offer.outputType === 'WEAPON') {
        const itemDef = itemMap.get(String(offer.outputRefId)) || {
          id: offer.outputRefId,
          itemType: offer.outputType === 'WEAPON' ? 'WEAPON' : 'CONSUMABLE',
          hasDurability: offer.outputType === 'WEAPON',
          maxDurability: offer.outputType === 'WEAPON' ? 100 : 0,
          stackable: offer.outputType !== 'WEAPON',
          maxStack: offer.outputType === 'WEAPON' ? 1 : 99,
          name: { vi: offer.outputRefId, en: offer.outputRefId },
        };
        const grantRes = applyItemGrantToSlot(slot, itemDef, offer.outputQty, { maxSlots });
        if (!grantRes.ok) {
          await client.query('ROLLBACK');
          return {
            ok: false,
            status: 409,
            code: 'INVENTORY_FULL',
            error: FULL_BAG_TOAST.vi,
            toast: FULL_BAG_TOAST,
          };
        }
      } else if (offer.outputType === 'SKIN' || offer.outputType === 'CHARACTER') {
        await client.query(
          `INSERT INTO player_unlocks (player_id, unlock_type, ref_id, unlocked_via)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (player_id, unlock_type, ref_id) DO NOTHING`,
          [userId, offer.outputType, offer.outputRefId, `STORE:${store.id}`]
        );
        grantedUnlock = { unlockType: offer.outputType, refId: offer.outputRefId };
      }

      // 7. Record purchase count & persist save_data
      slot.storePurchases[stockKey] = prevBought + 1;

      await client.query(
        'UPDATE player_open_world_saves SET save_data = $2::jsonb, updated_at = NOW() WHERE profile_id = $1',
        [userId, JSON.stringify(envelope)]
      );
      await client.query('COMMIT');

      return {
        ok: true,
        storeId: store.id,
        offerId: offer.offerId,
        purchasedCount: slot.storePurchases[stockKey],
        grantedUnlock,
        currencies: slot.currencies,
        bagItems: slot.bagItems,
        inventory: slot.inventory,
        usedSlots: countUsedInventorySlots(slot.inventory, slot.bagItems),
        maxSlots,
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      return {
        ok: false,
        status: 500,
        code: 'STORE_TX_FAILED',
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      client.release();
    }
  }

  // --------------------------------------------------------------------------
  // DYNAMIC EVENTS: PROGRESS TRACKING & TRANSACTIONAL REWARD CLAIM
  // --------------------------------------------------------------------------

  async getPlayerEventProgress(playerId) {
    const pool = this._pool();
    if (!pool) {
      const out = [];
      for (const [key, val] of this._memEventProgress.entries()) {
        if (key.startsWith(`${playerId}:`)) out.push(val);
      }
      return out;
    }
    const res = await pool.query(
      'SELECT player_id, event_id, progress_json, claimed_at, updated_at FROM player_event_progress WHERE player_id = $1',
      [playerId]
    );
    return res.rows.map((r) => ({
      playerId: r.player_id,
      eventId: r.event_id,
      progress: r.progress_json && typeof r.progress_json === 'object' ? r.progress_json : {},
      claimedAt: r.claimed_at ? new Date(r.claimed_at).toISOString() : null,
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
    }));
  }

  /**
   * Increments matching objectives across all currently active events within [start_at, end_at].
   * Supports all 6 objective types: KILL_MOB, KILL_BOSS, EXPLORE_ZONE, COLLECT_ITEM, UNLOCK_PORTAL, WIN_PVP.
   */
  async recordEventProgress({
    playerId,
    objectiveType,
    targetId = null,
    delta = 1,
    manifest = null,
  }) {
    if (!playerId) return { ok: false, updated: [] };
    const safeType = String(objectiveType || '').toUpperCase();
    if (!VALID_EVENT_OBJECTIVE_TYPES.includes(safeType)) {
      return { ok: false, error: `Unsupported objectiveType: ${objectiveType}`, updated: [] };
    }
    const addQty = Math.max(1, Math.round(Number(delta || 1)));
    const eventsList =
      Array.isArray(manifest?.events) && manifest.events.length > 0
        ? manifest.events
        : await this.listEvents();

    const nowMs = Date.now();
    const matchingEvents = [];
    for (const ev of eventsList) {
      if (!isEventWithinWindow(ev, nowMs)) continue;
      const matchedObjs = (ev.objectives || []).filter((obj) => {
        if (obj.type !== safeType) return false;
        if (!obj.targetId) return true;
        return targetId != null && String(obj.targetId) === String(targetId);
      });
      if (matchedObjs.length > 0) {
        matchingEvents.push({ ev, matchedObjs });
      }
    }

    if (matchingEvents.length === 0) {
      return { ok: true, updated: [] };
    }

    const pool = this._pool();
    if (!pool) {
      const updated = [];
      for (const { ev, matchedObjs } of matchingEvents) {
        const key = `${playerId}:${ev.id}`;
        const existing = this._memEventProgress.get(key) || {
          playerId,
          eventId: ev.id,
          progress: {},
          claimedAt: null,
          updatedAt: new Date().toISOString(),
        };
        for (const obj of matchedObjs) {
          const cur = Math.max(0, Math.round(Number(existing.progress[obj.objectiveId] || 0)));
          existing.progress[obj.objectiveId] = Math.min(obj.targetCount, cur + addQty);
        }
        existing.updatedAt = new Date().toISOString();
        this._memEventProgress.set(key, existing);
        updated.push(existing);
      }
      return { ok: true, updated };
    }

    const updated = [];
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const { ev, matchedObjs } of matchingEvents) {
        await client.query(
          `INSERT INTO player_event_progress (player_id, event_id, progress_json)
           VALUES ($1, $2, '{}'::jsonb)
           ON CONFLICT (player_id, event_id) DO NOTHING`,
          [playerId, ev.id]
        );
        const lockRes = await client.query(
          'SELECT progress_json, claimed_at FROM player_event_progress WHERE player_id = $1 AND event_id = $2 FOR UPDATE',
          [playerId, ev.id]
        );
        const row = lockRes.rows[0];
        if (!row) continue;
        const progress =
          row.progress_json && typeof row.progress_json === 'object'
            ? { ...row.progress_json }
            : {};
        let changed = false;
        for (const obj of matchedObjs) {
          const cur = Math.max(0, Math.round(Number(progress[obj.objectiveId] || 0)));
          const next = Math.min(obj.targetCount, cur + addQty);
          if (next !== cur) {
            progress[obj.objectiveId] = next;
            changed = true;
          }
        }
        if (changed) {
          await client.query(
            `UPDATE player_event_progress
             SET progress_json = $3::jsonb, updated_at = NOW()
             WHERE player_id = $1 AND event_id = $2`,
            [playerId, ev.id, JSON.stringify(progress)]
          );
        }
        updated.push({
          playerId,
          eventId: ev.id,
          progress,
          claimedAt: row.claimed_at ? new Date(row.claimed_at).toISOString() : null,
        });
      }
      await client.query('COMMIT');
      return { ok: true, updated };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        updated: [],
      };
    } finally {
      client.release();
    }
  }

  /**
   * Transactional event reward claim (`SELECT ... FOR UPDATE`):
   * - Locks `player_event_progress` AND `player_open_world_saves`.
   * - Rejects double-claim (`409 ALREADY_CLAIMED`).
   * - Checks ALL objectives complete.
   * - Enforces strict Full-Bag check for ITEM/WEAPON rewards BEFORE setting `claimed_at`.
   * - Grants SKIN / CHARACTER into `player_unlocks`, CURRENCY / ITEM into `player_open_world_saves`.
   */
  async claimEventRewardTransaction({
    playerId,
    mode = 'SOLO',
    eventId,
    manifest = null,
  }) {
    const pool = this._pool();
    if (!pool) {
      return { ok: false, status: 503, code: 'DB_UNAVAILABLE', error: 'Database unavailable for event claim.' };
    }

    const eventsList =
      Array.isArray(manifest?.events) && manifest.events.length > 0
        ? manifest.events
        : await this.listEvents();
    const ev = eventsList.find((e) => String(e.id) === String(eventId));
    if (!ev) {
      return { ok: false, status: 404, code: 'EVENT_NOT_FOUND', error: 'Không tìm thấy sự kiện.' };
    }
    if (!isEventWithinWindow(ev)) {
      return { ok: false, status: 400, code: 'EVENT_INACTIVE', error: 'Sự kiện hiện không còn hoạt động.' };
    }

    const itemsList =
      Array.isArray(manifest?.items) && manifest.items.length > 0
        ? manifest.items
        : this._characterItemsStore
        ? await this._characterItemsStore.listItems()
        : [];
    const itemMap = new Map(itemsList.map((it) => [String(it.id), it]));

    const slotKey = String(mode).toUpperCase() === 'COOP' ? 'coop' : 'solo';

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Ensure progress row exists & lock it FOR UPDATE first
      await client.query(
        `INSERT INTO player_event_progress (player_id, event_id, progress_json)
         VALUES ($1, $2, '{}'::jsonb)
         ON CONFLICT (player_id, event_id) DO NOTHING`,
        [playerId, ev.id]
      );
      const progRes = await client.query(
        'SELECT progress_json, claimed_at FROM player_event_progress WHERE player_id = $1 AND event_id = $2 FOR UPDATE',
        [playerId, ev.id]
      );
      const progRow = progRes.rows[0];
      if (!progRow) {
        await client.query('ROLLBACK');
        return { ok: false, status: 404, code: 'PROGRESS_NOT_FOUND', error: 'Không tìm thấy tiến độ sự kiện.' };
      }
      if (progRow.claimed_at) {
        await client.query('ROLLBACK');
        return {
          ok: false,
          status: 409,
          code: 'ALREADY_CLAIMED',
          error: 'Bạn đã nhận thưởng sự kiện này rồi.',
        };
      }

      const progress =
        progRow.progress_json && typeof progRow.progress_json === 'object'
          ? progRow.progress_json
          : {};

      // Verify all objectives are complete
      for (const obj of ev.objectives || []) {
        const cur = Math.max(0, Math.round(Number(progress[obj.objectiveId] || 0)));
        if (cur < obj.targetCount) {
          await client.query('ROLLBACK');
          return {
            ok: false,
            status: 400,
            code: 'OBJECTIVES_INCOMPLETE',
            error: `Chưa hoàn thành mục tiêu "${obj.objectiveId}" (${cur}/${obj.targetCount}).`,
          };
        }
      }

      // Lock player save row FOR UPDATE
      await client.query(
        `INSERT INTO player_open_world_saves (profile_id, save_data)
         VALUES ($1, '{}'::jsonb)
         ON CONFLICT (profile_id) DO NOTHING`,
        [playerId]
      );
      const saveRes = await client.query(
        'SELECT save_data FROM player_open_world_saves WHERE profile_id = $1 FOR UPDATE',
        [playerId]
      );
      const envelope =
        saveRes.rows[0]?.save_data && typeof saveRes.rows[0].save_data === 'object'
          ? JSON.parse(JSON.stringify(saveRes.rows[0].save_data))
          : {};
      if (!envelope[slotKey] || typeof envelope[slotKey] !== 'object') {
        envelope[slotKey] = {};
      }
      const slot = envelope[slotKey];
      if (!Array.isArray(slot.inventory)) slot.inventory = [];
      if (!Array.isArray(slot.bagItems)) slot.bagItems = [];
      if (!slot.currencies || typeof slot.currencies !== 'object') {
        slot.currencies = { lumina_shard: Number(slot.embers || 0) };
      }

      const maxSlots = getSlotMaxInventorySlots(slot, manifest);
      const grantedRewards = [];

      // Apply all rewards; if ANY ITEM/WEAPON hits full bag, rollback cleanly (claimed_at stays NULL!)
      for (const reward of ev.rewards || []) {
        if (reward.rewardType === 'CURRENCY') {
          const cur = Number(slot.currencies[reward.refId] ?? 0);
          slot.currencies[reward.refId] = cur + reward.qty;
          if (reward.refId === 'lumina_shard') {
            slot.embers = slot.currencies[reward.refId];
          }
          grantedRewards.push(reward);
        } else if (reward.rewardType === 'ITEM' || reward.rewardType === 'WEAPON') {
          const itemDef = itemMap.get(String(reward.refId)) || {
            id: reward.refId,
            itemType: reward.rewardType === 'WEAPON' ? 'WEAPON' : 'CONSUMABLE',
            hasDurability: reward.rewardType === 'WEAPON',
            maxDurability: reward.rewardType === 'WEAPON' ? 100 : 0,
            stackable: reward.rewardType !== 'WEAPON',
            maxStack: reward.rewardType === 'WEAPON' ? 1 : 99,
            name: { vi: reward.refId, en: reward.refId },
          };
          const grantRes = applyItemGrantToSlot(slot, itemDef, reward.qty, { maxSlots });
          if (!grantRes.ok) {
            await client.query('ROLLBACK');
            return {
              ok: false,
              status: 409,
              code: 'INVENTORY_FULL',
              error: FULL_BAG_TOAST.vi,
              toast: FULL_BAG_TOAST,
            };
          }
          grantedRewards.push(reward);
        } else if (reward.rewardType === 'SKIN' || reward.rewardType === 'CHARACTER') {
          await client.query(
            `INSERT INTO player_unlocks (player_id, unlock_type, ref_id, unlocked_via)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (player_id, unlock_type, ref_id) DO NOTHING`,
            [playerId, reward.rewardType, reward.refId, `EVENT:${ev.id}`]
          );
          grantedRewards.push(reward);
        }
      }

      // Persist save & mark claimed_at atomically
      await client.query(
        'UPDATE player_open_world_saves SET save_data = $2::jsonb, updated_at = NOW() WHERE profile_id = $1',
        [playerId, JSON.stringify(envelope)]
      );
      const claimRes = await client.query(
        `UPDATE player_event_progress
         SET claimed_at = NOW(), updated_at = NOW()
         WHERE player_id = $1 AND event_id = $2
         RETURNING claimed_at`,
        [playerId, ev.id]
      );

      await client.query('COMMIT');

      return {
        ok: true,
        eventId: ev.id,
        claimedAt: claimRes.rows[0]?.claimed_at
          ? new Date(claimRes.rows[0].claimed_at).toISOString()
          : new Date().toISOString(),
        grantedRewards,
        currencies: slot.currencies,
        bagItems: slot.bagItems,
        inventory: slot.inventory,
        usedSlots: countUsedInventorySlots(slot.inventory, slot.bagItems),
        maxSlots,
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      return {
        ok: false,
        status: 500,
        code: 'EVENT_CLAIM_TX_FAILED',
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      client.release();
    }
  }
}
