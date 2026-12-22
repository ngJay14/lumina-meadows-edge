import { create } from 'zustand';
import type {
  CurrencyDefinition,
  ItemAssetDefinition,
} from '../../shared/itemAssetTypes.mjs';
import type { WeaponData } from '../types/game';

export type InspectedAssetTarget =
  | { kind: 'ITEM'; itemId: string; weaponInstance?: WeaponData }
  | { kind: 'CURRENCY'; currencyId?: string };

const FALLBACK_PRIMARY_CURRENCY: CurrencyDefinition = {
  id: 'currency_lumina_shard',
  slug: 'lumina_shard',
  isPrimary: true,
  name: { vi: 'Quang Thạch', en: 'Lumina Shard' },
  description: {
    vi: 'Tinh thể ánh sáng lưu thông trong toàn vùng Lumina, đổi từ Ma Thạch để mua sắm trang bị, vật phẩm và cường hóa vũ khí.',
    en: 'Radiant crystal currency across Lumina, exchanged from Mana Stones for gear, items, and weapon forging.',
  },
  element: 'LIGHT',
  flavorQuote: {
    vi: '“Khi bóng tối lan tràn từ Rìa Thảo Nguyên, một mảnh Quang Thạch đủ giữ ấm cả một đoàn lữ hành.”',
    en: '“When darkness creeps from Meadow’s Edge, a single Lumina Shard keeps an entire caravan warm.”',
  },
  lore: {
    vi: 'Quang Thạch là phần tinh khiết còn sót lại sau khi Đại Đền Ánh Sáng nứt vỡ nhiều thế kỷ trước. Khác với Ma Thạch hoang dại ẩn trong cơ thể quái vật, Quang Thạch đã được các thợ rèn cổ thanh lọc hoàn toàn tạp khí, tỏa ra ánh vàng dịu nhẹ và ổn định.',
    en: 'Lumina Shards are pure crystalline remnants left behind when the Great Sun Shrine fractured centuries ago. Purified of blight by ancient smiths, they radiate a steady golden warmth recognized as the realm’s highest standard of exchange.',
  },
  origin: {
    vi: 'Đổi từ Ma Thạch tại Cửa Hàng / Bàn Rèn, mở Rương Kho Báu hoặc tiêu diệt Quái & Boss.',
    en: 'Exchanged from Mana Stones at Shops/Forges, looted from Treasure Chests, or earned from Monsters & Bosses.',
  },
  usageTip: {
    vi: 'Hãy gom Ma Thạch rơi từ quái rồi mang về Bàn Rèn Cổ để đổi lấy Quang Thạch, ưu tiên nâng cấp vũ khí chính và mua Đá Mài Cổ.',
    en: 'Gather Mana Stones from monsters and exchange them at an Ancient Forge to fund weapon upgrades and repair supplies.',
  },
  symbol: '✦',
  colorHex: '#facc15',
  iconBlobSha256: null,
  iconUrl: '/icons/items/currency_lumina_shard.png',
  modelBlobSha256: null,
  defaultModelPath: '/models/currency_lumina_shard.glb',
  modelUrl: '/models/currency_lumina_shard.glb',
  modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
  transform: { defaultScale: 0.9, offsetY: 0, rotationYDeg: 0, tintHex: '', emissiveHex: '' },
  ambientVfx: { preset: 'GOLDEN_SPARKLE', color: '#facc15', intensity: 1.1, speed: 1.1, radius: 0.85 },
  maxStack: 999999,
  isBuiltin: true,
};

interface ItemAssetStoreState {
  currencies: CurrencyDefinition[];
  primaryCurrency: CurrencyDefinition;
  items: ItemAssetDefinition[];
  byId: Record<string, ItemAssetDefinition>;
  manaStones: ItemAssetDefinition[];
  staminaItems: ItemAssetDefinition[];
  repairItems: ItemAssetDefinition[];
  enhanceStones: ItemAssetDefinition[];
  shopItems: ItemAssetDefinition[];
  version: number;
  loaded: boolean;
  inspectedTarget: InspectedAssetTarget | null;
  openInspectItem: (itemId: string, weaponInstance?: WeaponData) => void;
  openInspectCurrency: (currencyId?: string) => void;
  closeInspect: () => void;
  applyCatalog: (
    currencies: CurrencyDefinition[] | null | undefined,
    items: ItemAssetDefinition[] | null | undefined,
    version?: number
  ) => void;
}

export const useItemAssetStore = create<ItemAssetStoreState>((set) => ({
  currencies: [FALLBACK_PRIMARY_CURRENCY],
  primaryCurrency: FALLBACK_PRIMARY_CURRENCY,
  items: [],
  byId: {},
  manaStones: [],
  staminaItems: [],
  repairItems: [],
  enhanceStones: [],
  shopItems: [],
  version: 0,
  loaded: false,
  inspectedTarget: null,

  openInspectItem: (itemId, weaponInstance) =>
    set({ inspectedTarget: { kind: 'ITEM', itemId, weaponInstance } }),

  openInspectCurrency: (currencyId) =>
    set({ inspectedTarget: { kind: 'CURRENCY', currencyId } }),

  closeInspect: () => set({ inspectedTarget: null }),

  applyCatalog: (rawCurrencies, rawItems, version) => {
    const currencies =
      Array.isArray(rawCurrencies) && rawCurrencies.length > 0
        ? rawCurrencies
        : [FALLBACK_PRIMARY_CURRENCY];
    const primaryCurrency = currencies.find((c) => c.isPrimary) ?? currencies[0] ?? FALLBACK_PRIMARY_CURRENCY;
    const items = Array.isArray(rawItems) ? rawItems : [];
    const byId: Record<string, ItemAssetDefinition> = {};
    const manaStones: ItemAssetDefinition[] = [];
    const staminaItems: ItemAssetDefinition[] = [];
    const repairItems: ItemAssetDefinition[] = [];
    const enhanceStones: ItemAssetDefinition[] = [];
    const shopItems: ItemAssetDefinition[] = [];

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || typeof it.id !== 'string') continue;
      byId[it.id] = it;
      if (it.itemType === 'MANA_STONE') manaStones.push(it);
      if (it.itemType === 'CONSUMABLE_STAMINA') staminaItems.push(it);
      if (it.itemType === 'REPAIR_ITEM') repairItems.push(it);
      if (it.itemType === 'ENHANCE_STONE') enhanceStones.push(it);
      if (it.shopEnabled && it.itemType !== 'MANA_STONE') shopItems.push(it);
    }

    const RARITY_RANK: Record<string, number> = { COMMON: 1, RARE: 2, EPIC: 3, LEGENDARY: 4 };
    manaStones.sort((a, b) => (a.stats.tier ?? 0) - (b.stats.tier ?? 0) || (a.stats.exchangeValue ?? 0) - (b.stats.exchangeValue ?? 0));
    enhanceStones.sort(
      (a, b) =>
        (RARITY_RANK[a.rarity] ?? 1) - (RARITY_RANK[b.rarity] ?? 1) ||
        (a.stats.enhanceSuccessBonus ?? 0) - (b.stats.enhanceSuccessBonus ?? 0) ||
        (a.buyPrice ?? 0) - (b.buyPrice ?? 0)
    );

    set((s) => ({
      currencies,
      primaryCurrency,
      items,
      byId,
      manaStones,
      staminaItems,
      repairItems,
      enhanceStones,
      shopItems,
      version: typeof version === 'number' && Number.isFinite(version) ? version : s.version + 1,
      loaded: true,
    }));
  },
}));

export function getLiveItemCatalog() {
  return useItemAssetStore.getState();
}

export function getLiveItemAssetById(id?: string | null): ItemAssetDefinition | undefined {
  if (!id) return undefined;
  return useItemAssetStore.getState().byId[id];
}

export function resolveItemDefForWeapon(
  weapon: WeaponData | null | undefined,
  byId?: Record<string, ItemAssetDefinition>
): ItemAssetDefinition | undefined {
  if (!weapon || weapon.isUnarmed) return undefined;
  const map = byId ?? useItemAssetStore.getState().byId;
  if (weapon.itemDefId && map[weapon.itemDefId]) return map[weapon.itemDefId];
  if (map[weapon.id]) return map[weapon.id];
  const lowerId = weapon.id.toLowerCase();
  const keys = Object.keys(map);
  let bestMatch: ItemAssetDefinition | undefined;
  let bestLen = 0;
  for (let i = 0; i < keys.length; i++) {
    const def = map[keys[i]];
    if (def.itemType !== 'WEAPON') continue;
    const defLower = def.id.toLowerCase();
    const matchesBoundary =
      lowerId === defLower ||
      lowerId.startsWith(`${defLower}-`) ||
      lowerId.startsWith(`${defLower}_`);
    if (matchesBoundary && defLower.length > bestLen) {
      bestMatch = def;
      bestLen = defLower.length;
    }
  }
  if (bestMatch) return bestMatch;
  for (let i = 0; i < keys.length; i++) {
    const def = map[keys[i]];
    if (def.itemType === 'WEAPON' && lowerId.startsWith(def.id.toLowerCase())) {
      return def;
    }
  }
  return undefined;
}

export function getLivePrimaryCurrency(): CurrencyDefinition {
  return useItemAssetStore.getState().primaryCurrency;
}

const RARITY_RANK: Record<string, number> = {
  COMMON: 1,
  RARE: 2,
  EPIC: 3,
  LEGENDARY: 4,
};

/**
 * Converts a data-driven `item_assets` WEAPON definition into a runtime `WeaponData` instance.
 */
export function buildWeaponDataFromItemDef(
  itemDef: ItemAssetDefinition,
  language: 'vi' | 'en' = 'vi'
): WeaponData {
  const wType: WeaponData['type'] = (itemDef.weaponClass || 'SWORD') as WeaponData['type'];
  const isRanged = ['BOW', 'CROSSBOW', 'STAFF', 'ORB', 'GRIMOIRE', 'THROWING'].includes(wType);
  const maxDur = Math.max(10, Math.round(itemDef.stats.maxDurability ?? 80));
  return {
    id: `${itemDef.id}-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    itemDefId: itemDef.id,
    name: language === 'en' ? itemDef.name.en : itemDef.name.vi,
    type: wType,
    rarity: itemDef.rarity,
    damageBonus: itemDef.stats.damageBonus ?? 10,
    attackSpeedMultiplier: itemDef.stats.attackSpeedMultiplier ?? 1.0,
    critChanceBonus: itemDef.stats.critChanceBonus ?? 0,
    range: itemDef.stats.range ?? (isRanged ? 13 : 2.2),
    colorHex: itemDef.colorHex || '#f59e0b',
    modelUrl: itemDef.modelUrl || itemDef.defaultModelPath || undefined,
    iconUrl: itemDef.iconUrl ?? null,
    hasDurability: itemDef.stats.hasDurability !== false,
    currentDurability: maxDur,
    maxDurability: maxDur,
    durabilityLossPerHit: itemDef.stats.durabilityLossPerHit ?? 1,
  };
}

/**
 * Rolls a random WEAPON from the live `item_assets` catalog respecting optional minimum rarity.
 * Never returns legacy hardcoded weapons.
 */
export function rollCatalogWeaponDrop(
  minRarity: 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' = 'COMMON',
  language: 'vi' | 'en' = 'vi'
): WeaponData | null {
  const allWeapons = useItemAssetStore
    .getState()
    .items.filter((it) => it.itemType === 'WEAPON');
  if (allWeapons.length === 0) return null;
  const minRank = RARITY_RANK[minRarity] ?? 1;
  let eligible = allWeapons.filter((it) => (RARITY_RANK[it.rarity] ?? 1) >= minRank);
  if (eligible.length === 0) {
    // Fall back to highest rarity available in the catalog
    const maxRank = Math.max(...allWeapons.map((it) => RARITY_RANK[it.rarity] ?? 1));
    eligible = allWeapons.filter((it) => (RARITY_RANK[it.rarity] ?? 1) >= maxRank);
  }
  const picked = eligible[Math.floor(Math.random() * eligible.length)];
  return picked ? buildWeaponDataFromItemDef(picked, language) : null;
}

export function applyLiveItemCatalog(
  currencies: CurrencyDefinition[] | null | undefined,
  items: ItemAssetDefinition[] | null | undefined,
  version?: number
): void {
  useItemAssetStore.getState().applyCatalog(currencies, items, version);
}

export async function fetchAndApplyLiveItemCatalog(): Promise<void> {
  try {
    const res = await fetch('/api/item-assets', { cache: 'no-store' });
    if (!res.ok) return;
    const data = (await res.json()) as {
      ok?: boolean;
      currencies?: CurrencyDefinition[];
      items?: ItemAssetDefinition[];
      version?: number;
    };
    if (data?.ok) {
      applyLiveItemCatalog(data.currencies, data.items, data.version);
    }
  } catch {
    // Offline fallback keeps cached items
  }
}
