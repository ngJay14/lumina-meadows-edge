import { isValidLocalizedText } from '../shared/i18n.mjs';

/**
 * Normalizes a polygon vertex from either `{ x, z }`, `{ x, y }`, or `[x, z]` into `[x, z]`.
 */
function toPoint2D(pt) {
  if (Array.isArray(pt) && pt.length >= 2) {
    const x = Number(pt[0]);
    const z = Number(pt[1]);
    if (Number.isFinite(x) && Number.isFinite(z)) return [x, z];
    return null;
  }
  if (pt && typeof pt === 'object') {
    const x = Number(pt.x);
    const z = Number(pt.z ?? pt.y);
    if (Number.isFinite(x) && Number.isFinite(z)) return [x, z];
  }
  return null;
}

function normalizePolygon(rawPoly) {
  if (!Array.isArray(rawPoly)) return [];
  const pts = [];
  for (const raw of rawPoly) {
    const p = toPoint2D(raw);
    if (p) pts.push(p);
  }
  // Remove duplicated closing vertex if present
  if (
    pts.length >= 2 &&
    pts[0][0] === pts[pts.length - 1][0] &&
    pts[0][1] === pts[pts.length - 1][1]
  ) {
    pts.pop();
  }
  return pts;
}

function orient2d(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function onSegment(a, b, p) {
  return (
    Math.min(a[0], b[0]) - 1e-9 <= p[0] &&
    p[0] <= Math.max(a[0], b[0]) + 1e-9 &&
    Math.min(a[1], b[1]) - 1e-9 <= p[1] &&
    p[1] <= Math.max(a[1], b[1]) + 1e-9
  );
}

function segmentsIntersect(a1, a2, b1, b2) {
  const o1 = orient2d(a1, a2, b1);
  const o2 = orient2d(a1, a2, b2);
  const o3 = orient2d(b1, b2, a1);
  const o4 = orient2d(b1, b2, a2);

  if ((o1 > 1e-9 && o2 < -1e-9 || o1 < -1e-9 && o2 > 1e-9) &&
      (o3 > 1e-9 && o4 < -1e-9 || o3 < -1e-9 && o4 > 1e-9)) {
    return true;
  }
  if (Math.abs(o1) <= 1e-9 && onSegment(a1, a2, b1)) return true;
  if (Math.abs(o2) <= 1e-9 && onSegment(a1, a2, b2)) return true;
  if (Math.abs(o3) <= 1e-9 && onSegment(b1, b2, a1)) return true;
  if (Math.abs(o4) <= 1e-9 && onSegment(b1, b2, a2)) return true;
  return false;
}

/**
 * Returns true if a simple 2D polygon has any non-adjacent self-intersecting edges.
 */
export function hasPolygonSelfIntersection(rawPolygon) {
  const pts = normalizePolygon(rawPolygon);
  const n = pts.length;
  if (n < 3) return true;
  for (let i = 0; i < n; i++) {
    const a1 = pts[i];
    const a2 = pts[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      // Skip adjacent closing edge (0, n-1)
      if (i === 0 && j === n - 1) continue;
      const b1 = pts[j];
      const b2 = pts[(j + 1) % n];
      if (segmentsIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Ray-casting 2D point-in-polygon check (inclusive of boundary).
 */
export function isPointInPolygon(point, rawPolygon) {
  const p = toPoint2D(point);
  const pts = normalizePolygon(rawPolygon);
  if (!p || pts.length < 3) return false;

  const [px, pz] = p;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const zi = pts[i][1];
    const xj = pts[j][0];
    const zj = pts[j][1];

    // On edge check
    if (Math.abs(orient2d(pts[i], pts[j], p)) <= 1e-6 && onSegment(pts[i], pts[j], p)) {
      return true;
    }

    const intersect =
      zi > pz !== zj > pz &&
      px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function validateScaleDistribution(dist, contextPath, errors) {
  if (!Array.isArray(dist) || dist.length === 0) return;
  let sum = 0;
  for (let i = 0; i < dist.length; i++) {
    const entry = dist[i];
    const p = Number(entry?.probability ?? entry?.weight);
    const scale = Number(entry?.scale ?? entry?.minScale ?? 1);
    if (!Number.isFinite(p) || p < 0) {
      errors.push({
        code: 'INVALID_SCALE_PROBABILITY',
        path: `${contextPath}[${i}]`,
        message: 'Xác suất scale_distribution không được âm hoặc NaN.',
      });
      continue;
    }
    if (!Number.isFinite(scale) || scale <= 0) {
      errors.push({
        code: 'INVALID_SCALE_VALUE',
        path: `${contextPath}[${i}]`,
        message: 'Hệ số scale phải lớn hơn 0.',
      });
    }
    sum += p;
  }
  if (Math.abs(sum - 1.0) > 0.001) {
    errors.push({
      code: 'SCALE_DISTRIBUTION_SUM_MISMATCH',
      path: contextPath,
      message: `Tổng xác suất scale_distribution phải bằng 1.0 ± 0.001 (hiện tại: ${sum.toFixed(4)}).`,
    });
  }
}

function checkRef(idValue, registrySet, refType, contextPath, errors) {
  if (idValue === null || idValue === undefined || idValue === '') return;
  if (!registrySet.has(String(idValue))) {
    errors.push({
      code: 'BROKEN_REFERENCE',
      path: contextPath,
      message: `Tham chiếu ${refType}="${idValue}" không tồn tại trong bản nháp.`,
    });
  }
}

function checkNonNegativeNumber(val, contextPath, label, errors, { min = 0 } = {}) {
  if (val === undefined || val === null) return;
  const num = Number(val);
  if (!Number.isFinite(num) || num < min) {
    errors.push({
      code: 'INVALID_STAT_VALUE',
      path: contextPath,
      message: `${label} phải >= ${min} (nhận được: ${val}).`,
    });
  }
}

/**
 * Validates a full Working Draft before compiling `world_releases.manifest_json`.
 * Implements Section 6.3 of ARCHITECTURE_SPEC.md:
 * - No self-intersecting polygons
 * - Boss arenas & static NPCs lie inside their parent Zone
 * - Portal FIXED_DESTINATION targets exist
 * - scale_distribution probabilities sum to 1.0 ± 0.001
 * - All referenced skinId, vfxId, skillId, itemId, lootTableId, currencyId exist
 * - No invalid negative stats/durability/slot limits
 * - Strict bilingual LocalizedText validation on authored player-facing labels
 *
 * @param {object} draft
 * @returns {{ valid: boolean, errors: Array<{ code: string, path: string, message: string }>, warnings: Array<{ code: string, path: string, message: string }> }}
 */
export function validateWorldDraft(draft) {
  const errors = [];
  const warnings = [];

  if (!draft || typeof draft !== 'object') {
    errors.push({
      code: 'EMPTY_DRAFT',
      path: 'root',
      message: 'Dữ liệu bản nháp thế giới rỗng hoặc không hợp lệ.',
    });
    return { valid: false, errors, warnings };
  }

  // 1. Validate globalBalance & inventory/durability/drop rules
  const gb = draft.globalBalance || {};
  const defaultSlots = Number(gb.defaultInventorySlots ?? 16);
  const maxSlotsCap = Number(gb.maxInventorySlotsCap ?? 64);
  const despawnSec = Number(gb.worldDropDespawnSec ?? 180);
  const unarmedDmg = Number(gb.unarmedBaseDamage ?? 6);

  if (!Number.isInteger(defaultSlots) || defaultSlots < 4 || defaultSlots > 64) {
    errors.push({
      code: 'INVALID_SLOT_LIMIT',
      path: 'globalBalance.defaultInventorySlots',
      message: `default_inventory_slots phải là số nguyên trong [4, 64] (hiện tại: ${defaultSlots}).`,
    });
  }
  if (!Number.isInteger(maxSlotsCap) || maxSlotsCap < 4 || maxSlotsCap > 128) {
    errors.push({
      code: 'INVALID_SLOT_LIMIT',
      path: 'globalBalance.maxInventorySlotsCap',
      message: `max_inventory_slots_cap phải là số nguyên trong [4, 128] (hiện tại: ${maxSlotsCap}).`,
    });
  }
  if (Number.isFinite(defaultSlots) && Number.isFinite(maxSlotsCap) && defaultSlots > maxSlotsCap) {
    errors.push({
      code: 'SLOT_LIMIT_CONFLICT',
      path: 'globalBalance.defaultInventorySlots',
      message: `default_inventory_slots (${defaultSlots}) không được lớn hơn max_inventory_slots_cap (${maxSlotsCap}).`,
    });
  }
  if (!Number.isFinite(despawnSec) || despawnSec < 15 || despawnSec > 3600) {
    errors.push({
      code: 'INVALID_DESPAWN_SEC',
      path: 'globalBalance.worldDropDespawnSec',
      message: `world_drop_despawn_sec phải trong [15, 3600] giây (hiện tại: ${despawnSec}).`,
    });
  }
  if (!Number.isFinite(unarmedDmg) || unarmedDmg < 1) {
    errors.push({
      code: 'INVALID_UNARMED_DAMAGE',
      path: 'globalBalance.unarmedBaseDamage',
      message: `unarmed_base_damage phải >= 1 (hiện tại: ${unarmedDmg}).`,
    });
  }

  // Validate nested balanceConfig numeric stats (no negative values)
  const bc = gb.balanceConfig;
  if (bc && typeof bc === 'object') {
    if (bc.player) {
      checkNonNegativeNumber(bc.player.baseMaxHp, 'globalBalance.balanceConfig.player.baseMaxHp', 'baseMaxHp', errors, { min: 1 });
      checkNonNegativeNumber(bc.player.baseAttack, 'globalBalance.balanceConfig.player.baseAttack', 'baseAttack', errors, { min: 0 });
      checkNonNegativeNumber(bc.player.baseDefense, 'globalBalance.balanceConfig.player.baseDefense', 'baseDefense', errors, { min: 0 });
      checkNonNegativeNumber(bc.player.baseMoveSpeed, 'globalBalance.balanceConfig.player.baseMoveSpeed', 'baseMoveSpeed', errors, { min: 0.5 });
    }
    if (bc.enemies) {
      for (const [k, v] of Object.entries(bc.enemies)) {
        checkNonNegativeNumber(v, `globalBalance.balanceConfig.enemies.${k}`, `enemies.${k}`, errors, { min: 0 });
      }
    }
    if (bc.weapons) {
      for (const [k, v] of Object.entries(bc.weapons)) {
        checkNonNegativeNumber(v, `globalBalance.balanceConfig.weapons.${k}`, `weapons.${k}`, errors, { min: 0 });
      }
    }
  }

  // 2. Build ID registries for referential integrity checks
  const maps = Array.isArray(draft.maps) ? draft.maps : [];
  const zones = Array.isArray(draft.zones) ? draft.zones : [];
  const assetDefinitions = Array.isArray(draft.assetDefinitions) ? draft.assetDefinitions : [];
  const zoneAssetSpawns = Array.isArray(draft.zoneAssetSpawns)
    ? draft.zoneAssetSpawns
    : Array.isArray(draft.propSpawns)
      ? draft.propSpawns
      : [];
  const skins = Array.isArray(draft.skins) ? draft.skins : [];
  const vfxList = Array.isArray(draft.vfx) ? draft.vfx : [];
  const skills = Array.isArray(draft.skills) ? draft.skills : [];
  const items = Array.isArray(draft.items) ? draft.items : [];
  const repairRules = Array.isArray(draft.repairRules) ? draft.repairRules : [];
  const lootTables = Array.isArray(draft.lootTables) ? draft.lootTables : [];
  const chests = Array.isArray(draft.chests) ? draft.chests : [];
  const currencies = Array.isArray(draft.currencies) ? draft.currencies : [];
  const characters = Array.isArray(draft.characters) ? draft.characters : [];
  const mobs = Array.isArray(draft.mobs) ? draft.mobs : [];
  const zoneMobSpawns = Array.isArray(draft.zoneMobSpawns) ? draft.zoneMobSpawns : [];
  const bosses = Array.isArray(draft.bosses) ? draft.bosses : [];
  const zoneBossPlacements = Array.isArray(draft.zoneBossPlacements) ? draft.zoneBossPlacements : [];
  const npcs = Array.isArray(draft.npcs) ? draft.npcs : [];
  const portals = Array.isArray(draft.portals) ? draft.portals : [];

  const mapIds = new Set(maps.map((m) => String(m.id)));
  const zoneMap = new Map(zones.map((z) => [String(z.id), z]));
  const assetDefIds = new Set(assetDefinitions.map((a) => String(a.id)));
  const skinIds = new Set(skins.map((s) => String(s.id)));
  const vfxIds = new Set(vfxList.map((v) => String(v.id)));
  const skillIds = new Set(skills.map((s) => String(s.id)));
  const itemIds = new Set(items.map((i) => String(i.id)));
  const lootTableIds = new Set(lootTables.map((l) => String(l.id)));
  const chestIds = new Set(chests.map((c) => String(c.id)));
  const mobIds = new Set(mobs.map((m) => String(m.id)));
  const bossIds = new Set(bosses.map((b) => String(b.id)));
  const portalIds = new Set(portals.map((p) => String(p.id)));
  const currencyIds = new Set(currencies.map((c) => String(c.id)));

  // 3. Validate Maps & Zones (polygons + bilingual names)
  for (let i = 0; i < maps.length; i++) {
    const m = maps[i];
    if (m.name !== undefined && !isValidLocalizedText(m.name)) {
      errors.push({
        code: 'INVALID_LOCALIZED_TEXT',
        path: `maps[${i}].name`,
        message: `Map "${m.id}" thiếu LocalizedText song ngữ { vi, en }.`,
      });
    }
    const mPoly = m.polygon ?? m.polygonPoints;
    if (m.shape === 'POLYGON' && (!Array.isArray(mPoly) || mPoly.length < 3)) {
      errors.push({
        code: 'INVALID_POLYGON',
        path: `maps[${i}].polygon`,
        message: `Map "${m.id}" có shape=POLYGON nhưng thiếu tối thiểu 3 đỉnh hợp lệ.`,
      });
    } else if (Array.isArray(mPoly) && mPoly.length > 0 && hasPolygonSelfIntersection(mPoly)) {
      errors.push({
        code: 'POLYGON_SELF_INTERSECTION',
        path: `maps[${i}].polygon`,
        message: `Polygon của Map "${m.id}" bị tự cắt hoặc có ít hơn 3 đỉnh hợp lệ.`,
      });
    }
    checkNonNegativeNumber(m.width, `maps[${i}].width`, 'width', errors, { min: 16 });
    checkNonNegativeNumber(m.height, `maps[${i}].height`, 'height', errors, { min: 16 });
    checkNonNegativeNumber(m.blendWidth, `maps[${i}].blendWidth`, 'blendWidth', errors, { min: 0 });
  }

  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (z.name !== undefined && !isValidLocalizedText(z.name)) {
      errors.push({
        code: 'INVALID_LOCALIZED_TEXT',
        path: `zones[${i}].name`,
        message: `Zone "${z.id}" thiếu LocalizedText song ngữ { vi, en }.`,
      });
    }
    if (z.mapId && mapIds.size > 0) {
      checkRef(z.mapId, mapIds, 'mapId', `zones[${i}].mapId`, errors);
    }
    const zPoly = z.polygon ?? z.polygonPoints;
    if (z.shape === 'POLYGON' && (!Array.isArray(zPoly) || zPoly.length < 3)) {
      errors.push({
        code: 'INVALID_POLYGON',
        path: `zones[${i}].polygon`,
        message: `Zone "${z.id}" có shape=POLYGON nhưng thiếu tối thiểu 3 đỉnh hợp lệ.`,
      });
    } else if (Array.isArray(zPoly) && zPoly.length > 0 && hasPolygonSelfIntersection(zPoly)) {
      errors.push({
        code: 'POLYGON_SELF_INTERSECTION',
        path: `zones[${i}].polygon`,
        message: `Polygon của Zone "${z.id}" bị tự cắt hoặc có ít hơn 3 đỉnh hợp lệ.`,
      });
    }
    if (z.scaleDistribution || z.scale_distribution) {
      validateScaleDistribution(
        z.scaleDistribution ?? z.scale_distribution,
        `zones[${i}].scale_distribution`,
        errors
      );
    }
  }

  // 4. Validate Asset Definitions & Zone Asset Spawns (`scale_distribution`, polygons, refs)
  for (let i = 0; i < assetDefinitions.length; i++) {
    const a = assetDefinitions[i];
    if (a.name !== undefined && !isValidLocalizedText(a.name)) {
      errors.push({
        code: 'INVALID_LOCALIZED_TEXT',
        path: `assetDefinitions[${i}].name`,
        message: `Asset "${a.id}" thiếu LocalizedText song ngữ { vi, en }.`,
      });
    }
    checkRef(a.defaultSkinId, skinIds, 'skinId', `assetDefinitions[${i}].defaultSkinId`, errors);
    checkRef(a.idleVfxId, vfxIds, 'vfxId', `assetDefinitions[${i}].idleVfxId`, errors);
    checkRef(a.triggerVfxId, vfxIds, 'vfxId', `assetDefinitions[${i}].triggerVfxId`, errors);
    if (lootTableIds.size > 0) {
      checkRef(a.harvestLootTableId, lootTableIds, 'lootTableId', `assetDefinitions[${i}].harvestLootTableId`, errors);
    }
  }

  for (let i = 0; i < zoneAssetSpawns.length; i++) {
    const sp = zoneAssetSpawns[i];
    if (sp.zoneId && zoneMap.size > 0 && !zoneMap.has(String(sp.zoneId))) {
      errors.push({
        code: 'BROKEN_REFERENCE',
        path: `zoneAssetSpawns[${i}].zoneId`,
        message: `Tham chiếu zoneId="${sp.zoneId}" không tồn tại trong bản nháp.`,
      });
    }
    if (sp.assetId && assetDefIds.size > 0) {
      checkRef(sp.assetId, assetDefIds, 'assetId', `zoneAssetSpawns[${i}].assetId`, errors);
    }
    checkRef(sp.skinId, skinIds, 'skinId', `zoneAssetSpawns[${i}].skinId`, errors);
    checkNonNegativeNumber(sp.targetCount, `zoneAssetSpawns[${i}].targetCount`, 'targetCount', errors, { min: 0 });
    checkNonNegativeNumber(sp.minSpacingM, `zoneAssetSpawns[${i}].minSpacingM`, 'minSpacingM', errors, { min: 0 });
    const regPoly = sp.regionPolygon ?? sp.region_polygon;
    if ((sp.placementMode ?? sp.placement_mode) === 'POLYGON_REGION') {
      if (!Array.isArray(regPoly) || regPoly.length < 3 || hasPolygonSelfIntersection(regPoly)) {
        errors.push({
          code: 'POLYGON_SELF_INTERSECTION',
          path: `zoneAssetSpawns[${i}].regionPolygon`,
          message: `ZoneAssetSpawn "${sp.id}" (POLYGON_REGION) có region_polygon không hợp lệ hoặc tự cắt.`,
        });
      }
    } else if (Array.isArray(regPoly) && regPoly.length > 0 && hasPolygonSelfIntersection(regPoly)) {
      errors.push({
        code: 'POLYGON_SELF_INTERSECTION',
        path: `zoneAssetSpawns[${i}].regionPolygon`,
        message: `ZoneAssetSpawn "${sp.id}" có region_polygon tự cắt.`,
      });
    }
    if (sp.scaleDistribution || sp.scale_distribution) {
      validateScaleDistribution(
        sp.scaleDistribution ?? sp.scale_distribution,
        `zoneAssetSpawns[${i}].scale_distribution`,
        errors
      );
    }
  }

  // 5. Validate Characters, Currencies, Items, Repair Rules, Skills, LootTables
  for (let i = 0; i < currencies.length; i++) {
    const cur = currencies[i];
    if (cur.name !== undefined && !isValidLocalizedText(cur.name)) {
      errors.push({
        code: 'INVALID_LOCALIZED_TEXT',
        path: `currencies[${i}].name`,
        message: `Currency "${cur.id}" thiếu LocalizedText song ngữ { vi, en }.`,
      });
    }
    checkRef(cur.skinId, skinIds, 'skinId', `currencies[${i}].skinId`, errors);
    checkRef(cur.dropVfxId, vfxIds, 'dropVfxId', `currencies[${i}].dropVfxId`, errors);
    checkNonNegativeNumber(cur.maxStack, `currencies[${i}].maxStack`, 'maxStack', errors, { min: 1 });
  }

  for (let i = 0; i < characters.length; i++) {
    const ch = characters[i];
    if (ch.name !== undefined && !isValidLocalizedText(ch.name)) {
      errors.push({
        code: 'INVALID_LOCALIZED_TEXT',
        path: `characters[${i}].name`,
        message: `Character "${ch.id}" thiếu LocalizedText song ngữ { vi, en }.`,
      });
    }
    checkRef(ch.defaultSkinId ?? ch.skinId, skinIds, 'skinId', `characters[${i}].defaultSkinId`, errors);
    const bs = ch.baseStats && typeof ch.baseStats === 'object' ? ch.baseStats : ch;
    checkNonNegativeNumber(bs.maxHp ?? ch.baseHp, `characters[${i}].baseStats.maxHp`, 'maxHp', errors, { min: 1 });
    checkNonNegativeNumber(bs.maxStamina ?? ch.baseStamina, `characters[${i}].baseStats.maxStamina`, 'maxStamina', errors, { min: 1 });
    const baseSlots = bs.baseInventorySlots ?? ch.baseInventorySlots;
    if (baseSlots !== undefined) {
      const slots = Number(baseSlots);
      if (!Number.isInteger(slots) || slots < 4 || slots > maxSlotsCap) {
        errors.push({
          code: 'INVALID_SLOT_LIMIT',
          path: `characters[${i}].baseStats.baseInventorySlots`,
          message: `Character "${ch.id}" có baseInventorySlots không hợp lệ (${slots}).`,
        });
      }
    }
    if (Array.isArray(ch.startingItemIds) && itemIds.size > 0) {
      for (let j = 0; j < ch.startingItemIds.length; j++) {
        checkRef(ch.startingItemIds[j], itemIds, 'itemId', `characters[${i}].startingItemIds[${j}]`, errors);
      }
    }
    if (Array.isArray(ch.staminaAnimationRules)) {
      for (let j = 0; j < ch.staminaAnimationRules.length; j++) {
        const r = ch.staminaAnimationRules[j];
        checkNonNegativeNumber(r?.cost, `characters[${i}].staminaAnimationRules[${j}].cost`, 'cost', errors, { min: 0 });
        checkNonNegativeNumber(r?.minStaminaRequired, `characters[${i}].staminaAnimationRules[${j}].minStaminaRequired`, 'minStaminaRequired', errors, { min: 0 });
      }
    }
  }

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.name !== undefined && !isValidLocalizedText(it.name)) {
      errors.push({
        code: 'INVALID_LOCALIZED_TEXT',
        path: `items[${i}].name`,
        message: `Item "${it.id}" thiếu LocalizedText song ngữ { vi, en }.`,
      });
    }
    checkRef(it.defaultSkinId ?? it.skinId, skinIds, 'skinId', `items[${i}].defaultSkinId`, errors);
    checkRef(it.actionVfxId ?? it.vfxId, vfxIds, 'vfxId', `items[${i}].actionVfxId`, errors);
    checkRef(it.breakVfxId, vfxIds, 'breakVfxId', `items[${i}].breakVfxId`, errors);
    checkNonNegativeNumber(it.maxDurability, `items[${i}].maxDurability`, 'maxDurability', errors, { min: 0 });
    checkNonNegativeNumber(it.durabilityLossPerUse, `items[${i}].durabilityLossPerUse`, 'durabilityLossPerUse', errors, { min: 0 });
    checkNonNegativeNumber(it.damage, `items[${i}].damage`, 'damage', errors, { min: 0 });
    checkNonNegativeNumber(it.defense, `items[${i}].defense`, 'defense', errors, { min: 0 });
    checkNonNegativeNumber(it.maxStack, `items[${i}].maxStack`, 'maxStack', errors, { min: 1 });
    if (it.hasDurability && (it.stackable || Number(it.maxStack ?? 1) > 1)) {
      errors.push({
        code: 'DURABLE_ITEM_STACKABLE',
        path: `items[${i}].stackable`,
        message: `Item "${it.id}" có độ bền (has_durability=true) bắt buộc stackable=false và max_stack=1.`,
      });
    }
  }

  for (let i = 0; i < repairRules.length; i++) {
    const rr = repairRules[i];
    checkRef(rr.repairItemId, itemIds, 'repairItemId', `repairRules[${i}].repairItemId`, errors);
    checkRef(rr.currencyFeeId, currencyIds, 'currencyFeeId', `repairRules[${i}].currencyFeeId`, errors);
    checkNonNegativeNumber(rr.durabilityRestoreFlat, `repairRules[${i}].durabilityRestoreFlat`, 'durabilityRestoreFlat', errors, { min: 0 });
    checkNonNegativeNumber(rr.durabilityRestorePct, `repairRules[${i}].durabilityRestorePct`, 'durabilityRestorePct', errors, { min: 0 });
    checkNonNegativeNumber(rr.currencyFeeAmount, `repairRules[${i}].currencyFeeAmount`, 'currencyFeeAmount', errors, { min: 0 });
  }

  const validDeliveryTypes = new Set([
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

  for (let i = 0; i < skills.length; i++) {
    const sk = skills[i];
    if (sk.name !== undefined && !isValidLocalizedText(sk.name)) {
      errors.push({
        code: 'INVALID_LOCALIZED_TEXT',
        path: `skills[${i}].name`,
        message: `Skill "${sk.id}" thiếu LocalizedText song ngữ { vi, en }.`,
      });
    }
    const delivery = String(sk.deliveryType ?? sk.delivery_type ?? '').toUpperCase();
    if (delivery && !validDeliveryTypes.has(delivery)) {
      errors.push({
        code: 'INVALID_SKILL_DELIVERY_TYPE',
        path: `skills[${i}].deliveryType`,
        message: `Skill "${sk.id}" có deliveryType="${delivery}" không hợp lệ.`,
      });
    }
    checkRef(sk.vfxId, vfxIds, 'vfxId', `skills[${i}].vfxId`, errors);
    checkRef(sk.castVfxId ?? sk.cast_vfx_id, vfxIds, 'vfxId', `skills[${i}].castVfxId`, errors);
    checkRef(sk.projectileVfxId ?? sk.projectile_vfx_id, vfxIds, 'vfxId', `skills[${i}].projectileVfxId`, errors);
    checkRef(sk.impactVfxId ?? sk.impact_vfx_id, vfxIds, 'vfxId', `skills[${i}].impactVfxId`, errors);
    checkNonNegativeNumber(sk.cooldownMs ?? sk.cooldown_ms, `skills[${i}].cooldownMs`, 'cooldownMs', errors, { min: 0 });
    checkNonNegativeNumber(sk.castTimeMs ?? sk.cast_time_ms, `skills[${i}].castTimeMs`, 'castTimeMs', errors, { min: 0 });
    checkNonNegativeNumber(sk.rangeM ?? sk.range_m, `skills[${i}].rangeM`, 'rangeM', errors, { min: 0 });
    checkNonNegativeNumber(sk.areaRadiusM ?? sk.area_radius_m, `skills[${i}].areaRadiusM`, 'areaRadiusM', errors, { min: 0 });
    checkNonNegativeNumber(sk.staminaCost ?? sk.staminaCostFlat ?? sk.stamina_cost_flat, `skills[${i}].staminaCostFlat`, 'staminaCostFlat', errors, { min: 0 });
    checkNonNegativeNumber(sk.staminaCostPerSec ?? sk.stamina_cost_per_sec, `skills[${i}].staminaCostPerSec`, 'staminaCostPerSec', errors, { min: 0 });
    checkNonNegativeNumber(sk.damageMultiplier ?? sk.damage_multiplier, `skills[${i}].damageMultiplier`, 'damageMultiplier', errors, { min: 0 });
    checkNonNegativeNumber(sk.flatDamage ?? sk.flat_damage, `skills[${i}].flatDamage`, 'flatDamage', errors, { min: 0 });
  }

  for (let i = 0; i < lootTables.length; i++) {
    const lt = lootTables[i];
    if (lt.name !== undefined && !isValidLocalizedText(lt.name)) {
      errors.push({
        code: 'INVALID_LOCALIZED_TEXT',
        path: `lootTables[${i}].name`,
        message: `LootTable "${lt.id}" thiếu LocalizedText song ngữ { vi, en }.`,
      });
    }
    const entries = Array.isArray(lt.entries) ? lt.entries : [];
    for (let j = 0; j < entries.length; j++) {
      const e = entries[j];
      if (e.rewardType === 'ITEM' && e.refId && itemIds.size > 0) {
        checkRef(e.refId, itemIds, 'itemId', `lootTables[${i}].entries[${j}].refId`, errors);
      } else if (e.rewardType === 'CURRENCY' && e.refId && currencyIds.size > 0) {
        checkRef(e.refId, currencyIds, 'currencyId', `lootTables[${i}].entries[${j}].refId`, errors);
      } else if (e.rewardType === 'SKIN' && e.refId && skinIds.size > 0) {
        checkRef(e.refId, skinIds, 'skinId', `lootTables[${i}].entries[${j}].refId`, errors);
      }
      checkRef(e.itemId, itemIds, 'itemId', `lootTables[${i}].entries[${j}].itemId`, errors);
      checkRef(e.currencyId, currencyIds, 'currencyId', `lootTables[${i}].entries[${j}].currencyId`, errors);
      checkNonNegativeNumber(e.weight, `lootTables[${i}].entries[${j}].weight`, 'weight', errors, { min: 0 });
      checkNonNegativeNumber(e.dropChance, `lootTables[${i}].entries[${j}].dropChance`, 'dropChance', errors, { min: 0 });
    }
  }

  for (let i = 0; i < chests.length; i++) {
    const ch = chests[i];
    checkRef(ch.skinId, skinIds, 'skinId', `chests[${i}].skinId`, errors);
    checkRef(ch.idleVfxId, vfxIds, 'vfxId', `chests[${i}].idleVfxId`, errors);
    checkRef(ch.openVfxId, vfxIds, 'vfxId', `chests[${i}].openVfxId`, errors);
  }

  for (let i = 0; i < zoneMobSpawns.length; i++) {
    const sp = zoneMobSpawns[i];
    if (sp.zoneId && zoneMap.size > 0 && !zoneMap.has(String(sp.zoneId))) {
      errors.push({
        code: 'BROKEN_REFERENCE',
        path: `zoneMobSpawns[${i}].zoneId`,
        message: `ZoneMobSpawn "${sp.id}" tham chiếu zoneId="${sp.zoneId}" không tồn tại.`,
      });
    }
    if (sp.mobId && mobIds.size > 0) {
      checkRef(sp.mobId, mobIds, 'mobId', `zoneMobSpawns[${i}].mobId`, errors);
    }
    checkRef(sp.skinId, skinIds, 'skinId', `zoneMobSpawns[${i}].skinId`, errors);
    checkRef(sp.lootTableId, lootTableIds, 'lootTableId', `zoneMobSpawns[${i}].lootTableId`, errors);
    checkRef(sp.chestId, chestIds, 'chestId', `zoneMobSpawns[${i}].chestId`, errors);
  }

  for (let i = 0; i < zoneBossPlacements.length; i++) {
    const bp = zoneBossPlacements[i];
    if (bp.zoneId && zoneMap.size > 0) {
      const parentZone = zoneMap.get(String(bp.zoneId));
      if (!parentZone) {
        errors.push({
          code: 'BROKEN_REFERENCE',
          path: `zoneBossPlacements[${i}].zoneId`,
          message: `ZoneBossPlacement "${bp.id}" tham chiếu zoneId="${bp.zoneId}" không tồn tại.`,
        });
      } else if (Array.isArray(parentZone.polygon) && parentZone.polygon.length >= 3) {
        if (!isPointInPolygon([bp.arenaX, bp.arenaZ], parentZone.polygon)) {
          errors.push({
            code: 'BOSS_ARENA_OUTSIDE_ZONE',
            path: `zoneBossPlacements[${i}].arenaX`,
            message: `Đấu trường Boss "${bp.id}" nằm ngoài biên Zone cha "${bp.zoneId}".`,
          });
        }
      }
    }
    if (bp.bossId && bossIds.size > 0) {
      checkRef(bp.bossId, bossIds, 'bossId', `zoneBossPlacements[${i}].bossId`, errors);
    }
    checkRef(bp.skinId, skinIds, 'skinId', `zoneBossPlacements[${i}].skinId`, errors);
    checkRef(bp.lootTableId, lootTableIds, 'lootTableId', `zoneBossPlacements[${i}].lootTableId`, errors);
    checkRef(bp.chestId, chestIds, 'chestId', `zoneBossPlacements[${i}].chestId`, errors);
    checkRef(bp.spawnPortalId, portalIds, 'portalId', `zoneBossPlacements[${i}].spawnPortalId`, errors);
  }

  // 6. Validate Mobs, Bosses (arena inside parent Zone) & Static NPCs (inside parent Zone)
  for (let i = 0; i < mobs.length; i++) {
    const mob = mobs[i];
    checkRef(mob.skinId, skinIds, 'skinId', `mobs[${i}].skinId`, errors);
    checkRef(mob.lootTableId, lootTableIds, 'lootTableId', `mobs[${i}].lootTableId`, errors);
    checkNonNegativeNumber(mob.maxHp, `mobs[${i}].maxHp`, 'maxHp', errors, { min: 1 });
    checkNonNegativeNumber(mob.attack, `mobs[${i}].attack`, 'attack', errors, { min: 0 });
    if (Array.isArray(mob.skillIds)) {
      for (let j = 0; j < mob.skillIds.length; j++) {
        checkRef(mob.skillIds[j], skillIds, 'skillId', `mobs[${i}].skillIds[${j}]`, errors);
      }
    }
  }

  for (let i = 0; i < bosses.length; i++) {
    const boss = bosses[i];
    checkRef(boss.skinId, skinIds, 'skinId', `bosses[${i}].skinId`, errors);
    checkRef(boss.lootTableId, lootTableIds, 'lootTableId', `bosses[${i}].lootTableId`, errors);
    checkNonNegativeNumber(boss.maxHp, `bosses[${i}].maxHp`, 'maxHp', errors, { min: 1 });
    checkNonNegativeNumber(boss.attack, `bosses[${i}].attack`, 'attack', errors, { min: 0 });
    if (Array.isArray(boss.skillIds)) {
      for (let j = 0; j < boss.skillIds.length; j++) {
        checkRef(boss.skillIds[j], skillIds, 'skillId', `bosses[${i}].skillIds[${j}]`, errors);
      }
    }
    if (boss.zoneId) {
      const parentZone = zoneMap.get(String(boss.zoneId));
      if (!parentZone) {
        errors.push({
          code: 'BROKEN_REFERENCE',
          path: `bosses[${i}].zoneId`,
          message: `Boss "${boss.id}" tham chiếu zoneId="${boss.zoneId}" không tồn tại.`,
        });
      } else if (
        Array.isArray(parentZone.polygon) &&
        parentZone.polygon.length >= 3 &&
        (boss.arenaCenter || boss.position)
      ) {
        const pt = boss.arenaCenter ?? boss.position;
        if (!isPointInPolygon(pt, parentZone.polygon)) {
          errors.push({
            code: 'BOSS_ARENA_OUTSIDE_ZONE',
            path: `bosses[${i}].arenaCenter`,
            message: `Đấu trường Boss "${boss.id}" nằm ngoài biên Zone cha "${boss.zoneId}".`,
          });
        }
      }
    }
  }

  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    checkRef(npc.skinId, skinIds, 'skinId', `npcs[${i}].skinId`, errors);
    if (npc.zoneId && npc.isStatic !== false) {
      const parentZone = zoneMap.get(String(npc.zoneId));
      if (!parentZone) {
        errors.push({
          code: 'BROKEN_REFERENCE',
          path: `npcs[${i}].zoneId`,
          message: `NPC "${npc.id}" tham chiếu zoneId="${npc.zoneId}" không tồn tại.`,
        });
      } else if (Array.isArray(parentZone.polygon) && parentZone.polygon.length >= 3 && npc.position) {
        if (!isPointInPolygon(npc.position, parentZone.polygon)) {
          errors.push({
            code: 'NPC_OUTSIDE_ZONE',
            path: `npcs[${i}].position`,
            message: `NPC tĩnh "${npc.id}" nằm ngoài biên Zone cha "${npc.zoneId}".`,
          });
        }
      }
    }
  }

  // 7. Validate Portals (FIXED_DESTINATION targets must exist)
  for (let i = 0; i < portals.length; i++) {
    const portal = portals[i];
    checkRef(portal.skinId, skinIds, 'skinId', `portals[${i}].skinId`, errors);
    checkRef(portal.idleVfxId, vfxIds, 'vfxId', `portals[${i}].idleVfxId`, errors);
    checkRef(portal.activateVfxId, vfxIds, 'vfxId', `portals[${i}].activateVfxId`, errors);
    const mode = portal.teleportMode ?? portal.mode;
    if (mode === 'FIXED_DESTINATION') {
      const targetMapId = portal.destMapId ?? portal.targetMapId ?? portal.destination?.mapId;
      if (!targetMapId || !mapIds.has(String(targetMapId))) {
        errors.push({
          code: 'INVALID_PORTAL_DESTINATION',
          path: `portals[${i}].destMapId`,
          message: `Cổng dịch chuyển "${portal.id}" kiểu FIXED_DESTINATION trỏ tới mapId="${targetMapId || ''}" không tồn tại.`,
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
