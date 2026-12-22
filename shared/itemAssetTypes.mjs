/**
 * Shared Data-Driven Types & Constants for Weapons, Items, Mana Stones, Currencies & Dynamic Creature Loot Drops.
 * Used identically by Client (Runtime + Admin Console) and Server (REST + 20Hz RoomSim + Content Snapshot).
 */

export const ITEM_TYPES = [
  'WEAPON',
  'CONSUMABLE_HP',
  'CONSUMABLE_STAMINA',
  'TORCH',
  'TACTICAL',
  'AMMO',
  'REPAIR_ITEM',
  'MANA_STONE',
  'ENHANCE_STONE',
];

export const ITEM_TYPE_META = {
  WEAPON: { label: { vi: 'Vũ Khí', en: 'Weapon' }, color: '#f59e0b' },
  CONSUMABLE_HP: { label: { vi: 'Bình Máu', en: 'HP Potion' }, color: '#fb7185' },
  CONSUMABLE_STAMINA: { label: { vi: 'Hồi Thể Lực', en: 'Stamina Item' }, color: '#38bdf8' },
  TORCH: { label: { vi: 'Đuốc Soi Đêm', en: 'Torch' }, color: '#fb923c' },
  TACTICAL: { label: { vi: 'Chiến Thuật', en: 'Tactical' }, color: '#a78bfa' },
  AMMO: { label: { vi: 'Mũi Tên / Đạn', en: 'Ammo' }, color: '#facc15' },
  REPAIR_ITEM: { label: { vi: 'Sửa Độ Bền', en: 'Repair Item' }, color: '#34d399' },
  MANA_STONE: { label: { vi: 'Ma Thạch', en: 'Mana Stone' }, color: '#c084fc' },
  ENHANCE_STONE: { label: { vi: 'Đá Cường Hóa', en: 'Enhancement Stone' }, color: '#f97316' },
};

export const WEAPON_CLASSES = [
  'SWORD',
  'GREATSWORD',
  'BOW',
  'STAFF',
  'SPEAR',
  'DAGGER',
  'SHIELD',
  'CROSSBOW',
  'THROWING',
  'ORB',
  'GRIMOIRE',
];

export const WEAPON_CLASS_META = {
  SWORD: { label: { vi: 'Kiếm Đơn', en: 'Sword' }, defaultSlot: 'ANY', combatStyle: 'MELEE' },
  GREATSWORD: { label: { vi: 'Đại Kiếm', en: 'Greatsword' }, defaultSlot: 'PRIMARY', combatStyle: 'MELEE' },
  BOW: { label: { vi: 'Cung Tên', en: 'Bow' }, defaultSlot: 'PRIMARY', combatStyle: 'RANGED_ARROW' },
  STAFF: { label: { vi: 'Trượng Phép', en: 'Staff' }, defaultSlot: 'PRIMARY', combatStyle: 'RANGED_MAGIC' },
  SPEAR: { label: { vi: 'Thương', en: 'Spear' }, defaultSlot: 'PRIMARY', combatStyle: 'MELEE' },
  DAGGER: { label: { vi: 'Dao Găm', en: 'Dagger' }, defaultSlot: 'ANY', combatStyle: 'MELEE' },
  SHIELD: { label: { vi: 'Khiên', en: 'Shield' }, defaultSlot: 'SECONDARY', combatStyle: 'SHIELD_BASH' },
  CROSSBOW: { label: { vi: 'Nỏ Tay', en: 'Crossbow' }, defaultSlot: 'SECONDARY', combatStyle: 'RANGED_ARROW' },
  THROWING: { label: { vi: 'Phi Tiêu', en: 'Throwing Blade' }, defaultSlot: 'SECONDARY', combatStyle: 'RANGED_THROWN' },
  ORB: { label: { vi: 'Pháp Cầu', en: 'Arcane Orb' }, defaultSlot: 'SECONDARY', combatStyle: 'RANGED_MAGIC' },
  GRIMOIRE: { label: { vi: 'Ma Thư', en: 'Grimoire' }, defaultSlot: 'SECONDARY', combatStyle: 'RANGED_MAGIC' },
};

export function getWeaponCombatStyle(weaponClass) {
  const key = String(weaponClass || 'SWORD').toUpperCase();
  return WEAPON_CLASS_META[key]?.combatStyle || 'MELEE';
}

export function getWeaponDefaultSlot(weaponClass) {
  const key = String(weaponClass || 'SWORD').toUpperCase();
  return WEAPON_CLASS_META[key]?.defaultSlot || 'PRIMARY';
}

export const ITEM_RARITIES = ['COMMON', 'RARE', 'EPIC', 'LEGENDARY'];

export const ITEM_RARITY_META = {
  COMMON: { label: { vi: 'Thường', en: 'Common' }, color: '#e5e7eb' },
  RARE: { label: { vi: 'Hiếm', en: 'Rare' }, color: '#3b82f6' },
  EPIC: { label: { vi: 'Sử Thi', en: 'Epic' }, color: '#a855f7' },
  LEGENDARY: { label: { vi: 'Huyền Thoại', en: 'Legendary' }, color: '#f59e0b' },
};

export const ITEM_ELEMENTS = ['NONE', 'LIGHT', 'FIRE', 'FROST', 'NATURE', 'WIND', 'VOID', 'BLOOD'];

export const ITEM_ELEMENT_META = {
  NONE: { label: { vi: 'Vô Hệ', en: 'Neutral' }, color: '#a8a29e' },
  LIGHT: { label: { vi: 'Quang Minh', en: 'Light' }, color: '#facc15' },
  FIRE: { label: { vi: 'Hỏa Diệm', en: 'Fire' }, color: '#fb923c' },
  FROST: { label: { vi: 'Băng Sương', en: 'Frost' }, color: '#60a5fa' },
  NATURE: { label: { vi: 'Thảo Mộc', en: 'Nature' }, color: '#4ade80' },
  WIND: { label: { vi: 'Phong Linh', en: 'Wind' }, color: '#38bdf8' },
  VOID: { label: { vi: 'Hư Không', en: 'Void' }, color: '#c084fc' },
  BLOOD: { label: { vi: 'Huyết Nguyệt', en: 'Bloodmoon' }, color: '#f87171' },
};

export const REPAIR_TARGET_SCOPES = ['ALL_WEAPONS', 'MELEE_ONLY', 'BOW_ONLY', 'SPECIFIC_ITEM'];

export const MAX_ITEM_GLB_BYTES = 5 * 1024 * 1024;
export const MAX_ITEM_ICON_BYTES = 512 * 1024;

export function sanitizeSlug(raw, fallback = 'item') {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || `${fallback}_${Date.now().toString(36)}`;
}

export function sanitizeCreatureLootDrops(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (let i = 0; i < rawList.length; i++) {
    const entry = rawList[i];
    if (!entry || typeof entry !== 'object') continue;
    const itemId = String(entry.itemId ?? '').trim();
    if (!itemId) continue;
    const dropChance = Math.max(0, Math.min(1, Number(entry.dropChance) || 0));
    const minQty = Math.max(1, Math.min(999, Math.round(Number(entry.minQty) || 1)));
    const maxQty = Math.max(minQty, Math.min(999, Math.round(Number(entry.maxQty) || minQty)));
    out.push({ itemId, dropChance, minQty, maxQty });
    if (out.length >= 24) break;
  }
  return out;
}
