/**
 * Safe v2 Open-World Save Upgrader & Orphan-Safe Load Fallback (`player_open_world_saves`).
 * - Preserves separate `solo` and `coop` save slots.
 * - Lazily upgrades legacy v1 saves to `schema_version: 2` (`schemaVersion: 2`).
 * - Orphan-Safe Load Fallback:
 *   1. Silently drops removed `itemId`s from inventory & equipment when active manifest defines `items`.
 *   2. Relocates player(s) to default safe spawn if saved `mapId` was removed when active manifest defines `maps`.
 */

export const SAVE_SCHEMA_VERSION = 2;
export const DEFAULT_SAFE_MAP_ID = 'meadow_edge';
export const DEFAULT_SAFE_SPAWN = Object.freeze([0, 0, 29]);

function extractValidIdSet(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const set = new Set();
  for (const entry of list) {
    if (entry && entry.id !== undefined && entry.id !== null) {
      set.add(String(entry.id));
    }
  }
  return set.size > 0 ? set : null;
}

function getDefaultSafeLocation(manifest) {
  if (manifest && Array.isArray(manifest.maps) && manifest.maps.length > 0) {
    const first = manifest.maps.find((m) => m.isDefault) || manifest.maps[0];
    const spawn =
      Array.isArray(first?.safeSpawn) && first.safeSpawn.length >= 3
        ? [Number(first.safeSpawn[0]) || 0, Number(first.safeSpawn[1]) || 0, Number(first.safeSpawn[2]) || 29]
        : [...DEFAULT_SAFE_SPAWN];
    return {
      mapId: String(first.id || DEFAULT_SAFE_MAP_ID),
      spawn,
    };
  }
  return {
    mapId: DEFAULT_SAFE_MAP_ID,
    spawn: [...DEFAULT_SAFE_SPAWN],
  };
}

function sanitizeItemArray(items, validItemIds, droppedItemIds) {
  if (!Array.isArray(items)) return [];
  if (!validItemIds) return items;
  const kept = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const itemId = item.itemId ?? item.id;
    if (itemId !== undefined && itemId !== null && !validItemIds.has(String(itemId))) {
      droppedItemIds.push(String(itemId));
      continue;
    }
    kept.push(item);
  }
  return kept;
}

function sanitizeEquippedItem(item, validItemIds, droppedItemIds) {
  if (!item || typeof item !== 'object') return item ?? null;
  if (!validItemIds) return item;
  const itemId = item.itemId ?? item.id;
  if (itemId !== undefined && itemId !== null && !validItemIds.has(String(itemId))) {
    droppedItemIds.push(String(itemId));
    return null;
  }
  return item;
}

function upgradeAndSanitizeSlot(rawSlot, modeLabel, fallbackUpdatedAt, manifest, summary) {
  if (!rawSlot || typeof rawSlot !== 'object') return null;

  const validItemIds = extractValidIdSet(manifest?.items);
  const validMapIds = extractValidIdSet(manifest?.maps);
  const safeLoc = getDefaultSafeLocation(manifest);

  const slot = {
    ...rawSlot,
    schemaVersion: SAVE_SCHEMA_VERSION,
    schema_version: SAVE_SCHEMA_VERSION,
    mode: modeLabel,
    savedAt: rawSlot.savedAt || fallbackUpdatedAt || new Date().toISOString(),
  };

  // Map relocation fallback if saved mapId was removed in active manifest
  const currentMapId = typeof slot.mapId === 'string' && slot.mapId.trim() ? slot.mapId.trim() : safeLoc.mapId;
  if (validMapIds && !validMapIds.has(currentMapId)) {
    summary.relocatedMaps.push(currentMapId);
    slot.mapId = safeLoc.mapId;
    slot.position = [...safeLoc.spawn];
    if (typeof slot.x === 'number') slot.x = safeLoc.spawn[0];
    if (typeof slot.y === 'number') slot.y = safeLoc.spawn[1];
    if (typeof slot.z === 'number') slot.z = safeLoc.spawn[2];
  } else {
    slot.mapId = currentMapId;
  }

  // Inventory & equipment orphan item cleanup
  if (Array.isArray(slot.inventory)) {
    slot.inventory = sanitizeItemArray(slot.inventory, validItemIds, summary.droppedItemIds);
  }
  if (slot.equippedMelee !== undefined) {
    slot.equippedMelee = sanitizeEquippedItem(slot.equippedMelee, validItemIds, summary.droppedItemIds);
  }
  if (slot.equippedBow !== undefined) {
    slot.equippedBow = sanitizeEquippedItem(slot.equippedBow, validItemIds, summary.droppedItemIds);
  }

  // Co-op multi-player roster orphan cleanup
  if (Array.isArray(slot.players)) {
    slot.players = slot.players.map((p) => {
      if (!p || typeof p !== 'object') return p;
      const nextP = { ...p };
      if (validMapIds && nextP.mapId && !validMapIds.has(String(nextP.mapId))) {
        summary.relocatedMaps.push(String(nextP.mapId));
        nextP.mapId = safeLoc.mapId;
        nextP.position = [...safeLoc.spawn];
        if (typeof nextP.x === 'number') nextP.x = safeLoc.spawn[0];
        if (typeof nextP.z === 'number') nextP.z = safeLoc.spawn[2];
      }
      if (Array.isArray(nextP.inventory)) {
        nextP.inventory = sanitizeItemArray(nextP.inventory, validItemIds, summary.droppedItemIds);
      }
      if (nextP.equippedMelee !== undefined) {
        nextP.equippedMelee = sanitizeEquippedItem(nextP.equippedMelee, validItemIds, summary.droppedItemIds);
      }
      if (nextP.equippedBow !== undefined) {
        nextP.equippedBow = sanitizeEquippedItem(nextP.equippedBow, validItemIds, summary.droppedItemIds);
      }
      return nextP;
    });
  }

  // Ensure v2 fogOfWar container exists without clobbering existing data
  if (!slot.fogOfWar || typeof slot.fogOfWar !== 'object') {
    slot.fogOfWar = {};
  }

  return slot;
}

/**
 * Upgrades raw `player_open_world_saves.save_data` (v1 or v2) to v2 and runs Orphan-Safe Load Fallback.
 */
export function upgradeAndSanitizeSaveEnvelope(raw, { fallbackUpdatedAt = null, manifest = null } = {}) {
  const summary = {
    upgradedFromV1: false,
    droppedItemIds: [],
    relocatedMaps: [],
  };

  if (!raw || typeof raw !== 'object') {
    return {
      envelope: {
        schemaVersion: SAVE_SCHEMA_VERSION,
        schema_version: SAVE_SCHEMA_VERSION,
        solo: null,
        coop: null,
      },
      ...summary,
    };
  }

  const isV2 = raw.schemaVersion === SAVE_SCHEMA_VERSION || raw.schema_version === SAVE_SCHEMA_VERSION;
  let rawSolo = null;
  let rawCoop = null;

  if (isV2) {
    rawSolo = raw.solo && typeof raw.solo === 'object' ? raw.solo : null;
    rawCoop = raw.coop && typeof raw.coop === 'object' ? raw.coop : null;
  } else {
    summary.upgradedFromV1 = true;
    const legacyMode = String(raw.mode || 'SOLO').toUpperCase() === 'COOP' ? 'coop' : 'solo';
    if (legacyMode === 'coop') {
      rawCoop = raw;
    } else {
      rawSolo = raw;
    }
  }

  const solo = upgradeAndSanitizeSlot(rawSolo, 'SOLO', fallbackUpdatedAt, manifest, summary);
  const coop = upgradeAndSanitizeSlot(rawCoop, 'COOP', fallbackUpdatedAt, manifest, summary);

  return {
    envelope: {
      schemaVersion: SAVE_SCHEMA_VERSION,
      schema_version: SAVE_SCHEMA_VERSION,
      solo,
      coop,
    },
    ...summary,
  };
}
