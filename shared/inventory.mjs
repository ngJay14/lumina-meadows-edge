/**
 * Shared Dynamic Inventory & Durability Helpers (`shared/inventory.mjs`)
 * Implements Section 6.1 of ARCHITECTURE_SPEC.md identically on Client and Server.
 */

export const LOW_DURABILITY_THRESHOLD = 0.2;

export const FULL_BAG_TOAST = Object.freeze({
  vi: 'Túi đồ đã đầy — hãy vứt bớt vật phẩm ra ngoài',
  en: 'Inventory full — drop an item first',
});

export function buildWeaponBrokenToast(itemNameI18n) {
  const viName = typeof itemNameI18n === 'object' ? itemNameI18n?.vi || 'Vũ khí' : String(itemNameI18n || 'Vũ khí');
  const enName = typeof itemNameI18n === 'object' ? itemNameI18n?.en || 'Weapon' : String(itemNameI18n || 'Weapon');
  return {
    vi: `${viName} đã vỡ! Chuyển sang đánh tay không.`,
    en: `${enName} broke! Switched to unarmed combat.`,
  };
}

/**
 * Section 6.1 formula:
 * `maxSlots = min(cap, clamp(character.baseInventorySlots ?? global.defaultInventorySlots, 4, cap) + player.bonusInventorySlots)`
 */
export function computeMaxInventorySlots({
  characterBaseSlots = null,
  globalDefaultSlots = 16,
  maxInventorySlotsCap = 64,
  bonusInventorySlots = 0,
} = {}) {
  const cap = Math.max(4, Math.min(128, Math.round(Number(maxInventorySlotsCap || 64))));
  const rawBase =
    characterBaseSlots !== null && characterBaseSlots !== undefined && Number.isFinite(Number(characterBaseSlots))
      ? Number(characterBaseSlots)
      : Number(globalDefaultSlots || 16);
  const clampedBase = Math.max(4, Math.min(cap, Math.round(rawBase)));
  const bonus = Math.max(0, Math.round(Number(bonusInventorySlots || 0)));
  return Math.min(cap, clampedBase + bonus);
}

/**
 * Counts total occupied slots across non-stackable weapon instances and bag item stacks.
 */
export function countUsedInventorySlots(weapons = [], bagItems = []) {
  let count = 0;
  if (Array.isArray(weapons)) {
    for (const w of weapons) {
      if (w) count += 1;
    }
  }
  if (Array.isArray(bagItems)) {
    for (const b of bagItems) {
      if (b && Number(b.qty ?? 1) > 0) count += 1;
    }
  }
  return count;
}

/**
 * Strict Full-Bag Check (Section 6.1):
 * - Stackable items with an existing partial stack (< maxStack) can merge even when `usedSlots >= maxSlots`.
 * - Any item requiring a new slot is blocked when `usedSlots >= maxSlots` (safe overflow when Admin lowers maxSlots).
 */
export function canAcquireInventoryItem({
  usedSlots,
  maxSlots,
  bagItems = [],
  itemId,
  stackable = false,
  maxStack = 1,
  qty = 1,
} = {}) {
  const addQty = Math.max(1, Math.round(Number(qty || 1)));
  const freeSlots = Math.max(0, Number(maxSlots || 16) - Number(usedSlots || 0));

  if (!stackable || Number(maxStack || 1) <= 1) {
    const ok = freeSlots >= addQty;
    return {
      ok,
      canMergeIntoExisting: false,
      mergeQty: 0,
      newSlotsNeeded: addQty,
      reason: ok ? null : 'INVENTORY_FULL',
      toast: ok ? null : FULL_BAG_TOAST,
    };
  }

  const safeMaxStack = Math.max(1, Math.round(Number(maxStack || 99)));
  let existingRoom = 0;
  if (Array.isArray(bagItems)) {
    for (const entry of bagItems) {
      if (entry && String(entry.itemId) === String(itemId)) {
        const curQty = Math.max(0, Math.round(Number(entry.qty || 0)));
        if (curQty < safeMaxStack) {
          existingRoom += safeMaxStack - curQty;
        }
      }
    }
  }

  const mergeQty = Math.min(addQty, existingRoom);
  const remainder = addQty - mergeQty;
  const newSlotsNeeded = remainder > 0 ? Math.ceil(remainder / safeMaxStack) : 0;
  const ok = newSlotsNeeded <= freeSlots;

  return {
    ok,
    canMergeIntoExisting: mergeQty > 0,
    mergeQty,
    newSlotsNeeded,
    reason: ok ? null : 'INVENTORY_FULL',
    toast: ok ? null : FULL_BAG_TOAST,
  };
}

/**
 * Returns true when a durable item is at or below 20% durability (HUD warning threshold).
 */
export function isLowDurability(currentDurability, maxDurability) {
  const max = Number(maxDurability || 0);
  if (max <= 0) return false;
  const cur = Math.max(0, Number(currentDurability ?? max));
  return cur / max <= LOW_DURABILITY_THRESHOLD;
}

/**
 * Applies a single server-authoritative durability deduction.
 */
export function deductDurability(currentDurability, maxDurability, lossPerUse = 1) {
  const max = Math.max(1, Number(maxDurability || 100));
  const cur = Math.max(0, Number(currentDurability ?? max));
  const loss = Math.max(0, Number(lossPerUse ?? 1));
  const next = Math.max(0, cur - loss);
  return {
    currentDurability: next,
    maxDurability: max,
    broken: next <= 0,
    lowDurability: next > 0 && next / max <= LOW_DURABILITY_THRESHOLD,
  };
}
