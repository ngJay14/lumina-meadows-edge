import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Crosshair,
  Flame,
  FlaskConical,
  Gem,
  Hammer,
  Info,
  ShoppingBag,
  Sparkles,
  Sword,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { useCharacterStore } from '../../store/useCharacterStore';
import { resolveItemDefForWeapon, useItemAssetStore } from '../../store/useItemAssetStore';
import { getWeaponDisplayName } from '../../data/perks';
import {
  computeSingleLevelEnhanceDelta,
  computeWeaponSellPrice,
  getForgeStoneCost,
  getForgeSuccessRate,
  getForgeUpgradeCost,
  getWeaponBaseDamage,
  getWeaponCompatibilityInfo,
  getWeaponSlotBadgeText,
  RARITY_COLORS,
} from '../../data/weapons';
import { getLiveGameConfig } from '../../data/gameConfig';
import { tr } from '../../i18n/translations';
import { useMobileEnv } from '../../utils/mobile';
import type { StationServiceKind } from '../../data/dynamicMapAssets';
import type { ItemAssetDefinition } from '../../../shared/itemAssetTypes.mjs';

function CurrencyBadge({ amount, size = 'sm' }: { amount: number; size?: 'sm' | 'md' }) {
  const cur = useItemAssetStore((s) => s.primaryCurrency);
  const language = useGameStore((s) => s.language);
  const label = language === 'en' ? cur.name.en : cur.name.vi;
  return (
    <span
      className={`inline-flex items-center gap-1 font-mono font-extrabold ${
        size === 'md' ? 'text-sm' : 'text-xs'
      }`}
      style={{ color: cur.colorHex || '#facc15' }}
      title={label}
    >
      {cur.iconUrl ? (
        <img src={cur.iconUrl} alt="" className="w-4 h-4 rounded object-contain" />
      ) : (
        <span>{cur.symbol || '✦'}</span>
      )}
      <span>{amount}</span>
    </span>
  );
}

function ItemIcon({ item }: { item: ItemAssetDefinition }) {
  if (item.iconUrl) {
    return <img src={item.iconUrl} alt="" className="w-6 h-6 rounded object-contain" />;
  }
  const color = item.colorHex || RARITY_COLORS[item.rarity] || '#facc15';
  if (item.itemType === 'WEAPON') {
    return item.weaponClass === 'BOW' ? (
      <Crosshair className="w-5 h-5" style={{ color }} />
    ) : (
      <Sword className="w-5 h-5" style={{ color }} />
    );
  }
  if (item.itemType === 'CONSUMABLE_HP') return <FlaskConical className="w-5 h-5 text-rose-400" />;
  if (item.itemType === 'CONSUMABLE_STAMINA') return <Zap className="w-5 h-5 text-cyan-300" />;
  if (item.itemType === 'TORCH') return <Flame className="w-5 h-5 text-orange-400" />;
  if (item.itemType === 'REPAIR_ITEM') return <Wrench className="w-5 h-5 text-emerald-400" />;
  if (item.itemType === 'ENHANCE_STONE') return <Flame className="w-5 h-5" style={{ color }} />;
  if (item.itemType === 'MANA_STONE') return <Gem className="w-5 h-5" style={{ color }} />;
  return <Sparkles className="w-5 h-5" style={{ color }} />;
}

export function ForgeModal() {
  const { isCompactLandscape } = useMobileEnv();
  const forgeOpen = useGameStore((s) => s.forgeOpen);
  const stationServices = useGameStore((s) => s.forgeStationServices);
  const stationTitle = useGameStore((s) => s.forgeStationTitle);
  const player = useGameStore((s) => s.player);
  const language = useGameStore((s) => s.language);
  const toggleForge = useGameStore((s) => s.toggleForge);
  const upgradeWeaponById = useGameStore((s) => s.upgradeWeaponById);
  const buyStoreItem = useGameStore((s) => s.buyStoreItem);
  const sellWeaponFromInventory = useGameStore((s) => s.sellWeaponFromInventory);
  const exchangeManaStone = useGameStore((s) => s.exchangeManaStone);
  const exchangeAllManaStones = useGameStore((s) => s.exchangeAllManaStones);
  const repairWeaponWithItem = useGameStore((s) => s.repairWeaponWithItem);

  const primaryCurrency = useItemAssetStore((s) => s.primaryCurrency);
  const shopItems = useItemAssetStore((s) => s.shopItems);
  const manaStones = useItemAssetStore((s) => s.manaStones);
  const characters = useCharacterStore((s) => s.characters);
  const selectedCharacterId = useCharacterStore((s) => s.selectedCharacterId);
  const allCharacterSkins = useCharacterStore((s) => s.skins);
  const unlockedSkinIds = useCharacterStore((s) => s.unlockedSkinIds);
  const repairItems = useItemAssetStore((s) => s.repairItems);
  const enhanceStones = useItemAssetStore((s) => s.enhanceStones);
  const itemById = useItemAssetStore((s) => s.byId);
  const openInspectItem = useItemAssetStore((s) => s.openInspectItem);
  const openInspectCurrency = useItemAssetStore((s) => s.openInspectCurrency);

  const allowedServices: StationServiceKind[] =
    stationServices && stationServices.length > 0 ? stationServices : ['SHOP', 'EXCHANGE', 'FORGE'];
  const [activeTab, setActiveTab] = useState<StationServiceKind>(allowedServices[0]);
  const [shopSubTab, setShopSubTab] = useState<'BUY' | 'SELL'>('BUY');
  const [confirmSellWeaponId, setConfirmSellWeaponId] = useState<string | null>(null);
  const [selectedStoneId, setSelectedStoneId] = useState<string>('');
  const [selectedShopItemId, setSelectedShopItemId] = useState<string | null>(null);
  const [selectedForgeWeaponId, setSelectedForgeWeaponId] = useState<string | null>(null);
  const [forgeFeedback, setForgeFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (forgeOpen && !allowedServices.includes(activeTab)) {
      setActiveTab(allowedServices[0]);
    }
    if (!forgeOpen) {
      setForgeFeedback(null);
      setShopSubTab('BUY');
      setConfirmSellWeaponId(null);
    }
  }, [forgeOpen, allowedServices, activeTab]);

  const itemBag = player.itemBag ?? {};
  useEffect(() => {
    if (!forgeOpen || enhanceStones.length === 0) return;
    if (selectedStoneId && enhanceStones.some((st) => st.id === selectedStoneId)) return;
    const firstOwned = enhanceStones.find((st) => (itemBag[st.id] ?? 0) > 0);
    setSelectedStoneId(firstOwned?.id ?? enhanceStones[0].id);
  }, [forgeOpen, enhanceStones, selectedStoneId, itemBag]);
  const ownedManaStones = useMemo(
    () =>
      manaStones
        .map((ms) => ({ item: ms, qty: itemBag[ms.id] ?? 0 }))
        .filter((x) => x.qty > 0),
    [manaStones, itemBag]
  );

  const totalExchangeValue = useMemo(
    () =>
      ownedManaStones.reduce(
        (sum, entry) => sum + entry.qty * Math.max(1, entry.item.stats.exchangeValue ?? entry.item.sellPrice ?? 10),
        0
      ),
    [ownedManaStones]
  );

  if (!forgeOpen) return null;

  const curName = language === 'en' ? primaryCurrency.name.en : primaryCurrency.name.vi;
  const headerTitle = stationTitle
    ? language === 'en'
      ? stationTitle.en
      : stationTitle.vi
    : tr(language, 'CỬA HÀNG & BÀN RÈN', 'STORE & FORGE');

  const liveCfg = getLiveGameConfig();
  const forgeCfg = liveCfg.forge;
  const sellCfg = liveCfg.weaponSell;
  const meleeW = player.equippedMelee;
  const bowW = player.equippedBow;
  const activeStone = enhanceStones.find((st) => st.id === selectedStoneId) ?? enhanceStones[0] ?? null;
  const ownedActiveStoneQty = activeStone ? itemBag[activeStone.id] ?? 0 : 0;

  const forgeWeapons = [
    ...(!meleeW.isUnarmed ? [{ weapon: meleeW, badge: tr(language, 'Đang cầm • Chính [LMB]', 'Equipped • Primary [LMB]') }] : []),
    ...(!bowW.isUnarmed ? [{ weapon: bowW, badge: tr(language, 'Đang cầm • Phụ [RMB]', 'Equipped • Secondary [RMB]') }] : []),
    ...player.inventory
      .filter((w) => !w.isUnarmed && w.id !== meleeW.id && w.id !== bowW.id)
      .map((weapon) => ({ weapon, badge: tr(language, 'Trong túi', 'In Bag') })),
  ];

  const sellableWeapons = player.inventory.filter(
    (w) => !w.isUnarmed && w.id !== meleeW.id && w.id !== bowW.id
  );

  const ownedRepairItems = repairItems.filter((r) => (itemBag[r.id] ?? 0) > 0);
  const bagDamagedWeapons = player.inventory.filter((w) => {
    if (w.isUnarmed || w.hasDurability === false) return false;
    const maxDur = w.maxDurability ?? 60;
    const curDur = w.currentDurability ?? maxDur;
    return curDur < maxDur;
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/78 backdrop-blur-[2px] p-2 sm:p-4"
      onClick={() => toggleForge(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-h-[95dvh] flex flex-col items-center ${
          isCompactLandscape ? 'max-w-[600px]' : 'max-w-[680px]'
        }`}
      >
        <div
          className={`ui-title-banner relative z-20 text-center shrink-0 ${
            isCompactLandscape ? 'w-[74%] max-w-xs px-4 py-1.5 -mb-3.5' : 'w-[78%] max-w-md px-6 py-2.5 -mb-4'
          }`}
        >
          <div className="inline-flex items-center justify-center gap-1.5">
            <Hammer className="w-4 h-4 text-amber-300" />
            <h2
              className={`font-display font-extrabold tracking-[0.1em] text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 leading-none ${
                isCompactLandscape ? 'text-xs' : 'text-base sm:text-lg'
              }`}
            >
              {headerTitle}
            </h2>
          </div>
        </div>

        <div
          className={`ui-menu-board w-full flex flex-col ${
            isCompactLandscape
              ? 'max-h-[88dvh] px-[8%] pt-[clamp(22px,6dvh,32px)] pb-[clamp(14px,5dvh,22px)]'
              : 'max-h-[86dvh] px-[9%] pt-[clamp(34px,6.5dvh,48px)] pb-[clamp(24px,5dvh,36px)]'
          }`}
        >
          {/* Top Balance & Tabs Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-[#5b4129]/80 shrink-0">
            <div className="flex items-center gap-1.5">
              {allowedServices.includes('SHOP') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('SHOP')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                    activeTab === 'SHOP'
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-stone-900/70 border-stone-700 text-stone-300 hover:text-amber-200'
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  {tr(language, 'Cửa Hàng', 'Shop')}
                </button>
              )}
              {allowedServices.includes('EXCHANGE') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('EXCHANGE')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                    activeTab === 'EXCHANGE'
                      ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                      : 'bg-stone-900/70 border-stone-700 text-stone-300 hover:text-purple-200'
                  }`}
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  {tr(language, 'Đổi Ma Thạch', 'Mana Stones')}
                  {ownedManaStones.length > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-purple-500/40 text-[9px] text-purple-100">
                      {ownedManaStones.reduce((a, b) => a + b.qty, 0)}
                    </span>
                  )}
                </button>
              )}
              {allowedServices.includes('FORGE') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('FORGE')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                    activeTab === 'FORGE'
                      ? 'bg-orange-500/25 border-orange-400 text-orange-200'
                      : 'bg-stone-900/70 border-stone-700 text-stone-300 hover:text-orange-200'
                  }`}
                >
                  <Hammer className="w-3.5 h-3.5" />
                  {tr(language, 'Cường Hóa & Sửa', 'Forge & Repair')}
                </button>
              )}
              {allowedServices.includes('REPAIR') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('REPAIR')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                    activeTab === 'REPAIR'
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                      : 'bg-stone-900/70 border-stone-700 text-stone-300 hover:text-emerald-200'
                  }`}
                >
                  <Wrench className="w-3.5 h-3.5" />
                  {tr(language, 'Sửa Độ Bền', 'Repair')}
                  {bagDamagedWeapons.length > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-emerald-500/40 text-[9px] text-emerald-100">
                      {bagDamagedWeapons.length}
                    </span>
                  )}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openInspectCurrency(primaryCurrency.id)}
                title={tr(language, 'Bấm để xem thông số & cốt truyện tiền tệ', 'Click to read currency stats & lore')}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-950/80 hover:bg-stone-900 border border-amber-500/45 hover:border-amber-400 transition active:scale-95"
              >
                <CurrencyBadge amount={player.embers} size="md" />
                <span className="text-[10px] text-stone-400 hidden sm:inline">{curName}</span>
                <Info className="w-3 h-3 text-amber-400/75" />
              </button>
              <button
                type="button"
                onClick={() => toggleForge(false)}
                className="p-1 rounded-lg bg-stone-900/80 hover:bg-stone-800 border border-stone-700 text-stone-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto pr-1 space-y-2 min-h-[200px]">
            {activeTab === 'SHOP' && (
              <div className="space-y-3">
                {/* Shop Buy / Sell Weapons Sub-Tabs */}
                {sellCfg.enabled && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShopSubTab('BUY');
                        setConfirmSellWeaponId(null);
                      }}
                      className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition ${
                        shopSubTab === 'BUY'
                          ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                          : 'bg-stone-950/80 border-stone-700 text-stone-400 hover:text-amber-200'
                      }`}
                    >
                      {tr(language, '🛒 Mua Vật Phẩm', '🛒 Buy Items')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShopSubTab('SELL');
                        setConfirmSellWeaponId(null);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-bold border transition ${
                        shopSubTab === 'SELL'
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                          : 'bg-stone-950/80 border-stone-700 text-stone-400 hover:text-emerald-200'
                      }`}
                    >
                      <span>{tr(language, '💰 Bán Vũ Khí', '💰 Sell Weapons')}</span>
                      <span className="px-1.5 py-0.2 rounded-full bg-stone-900 text-[9px] font-mono text-emerald-300">
                        {sellableWeapons.length}
                      </span>
                    </button>
                  </div>
                )}

                {shopSubTab === 'SELL' && sellCfg.enabled ? (
                  <div className="space-y-2">
                    <div className="rounded-xl bg-stone-950/85 border border-emerald-500/35 px-3 py-2 text-[11px] text-stone-300 flex items-center justify-between gap-2 flex-wrap">
                      <span>
                        {tr(
                          language,
                          'Giá bán vũ khí phụ thuộc vào độ bền hiện tại & cấp cường hóa. Vũ khí đang cầm không thể bán.',
                          'Sell price scales with current durability & upgrade level. Equipped weapons cannot be sold.'
                        )}
                      </span>
                      <span className="text-[10px] font-mono text-emerald-300">
                        {tr(language, 'Sàn hỏng:', 'Min floor:')} {Math.round(sellCfg.minDurabilityPriceRatio * 100)}%
                      </span>
                    </div>

                    {forgeWeapons.length === 0 ? (
                      <div className="p-6 text-center text-xs text-stone-400 rounded-xl bg-stone-950/70 border border-stone-800">
                        {tr(language, 'Không có vũ khí nào trong kho đồ.', 'No weapons in inventory.')}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {forgeWeapons.map(({ weapon, badge }) => {
                          const isEquippedNow = weapon.id === meleeW.id || weapon.id === bowW.id;
                          const def = resolveItemDefForWeapon(weapon, itemById);
                          const breakdown = computeWeaponSellPrice(weapon, def, sellCfg);
                          const compat = getWeaponCompatibilityInfo(weapon.type, characters, selectedCharacterId);
                          const rarityColor = RARITY_COLORS[weapon.rarity];
                          const needsConfirm =
                            weapon.rarity === 'EPIC' ||
                            weapon.rarity === 'LEGENDARY' ||
                            (weapon.upgradeLevel ?? 0) > 0;
                          const isConfirming = confirmSellWeaponId === weapon.id;

                          return (
                            <div
                              key={weapon.id}
                              className={`p-2.5 rounded-xl border flex items-center justify-between gap-2.5 ${
                                isEquippedNow
                                  ? 'bg-stone-950/60 border-stone-800 opacity-70'
                                  : 'bg-stone-950/90 border-stone-700/80 hover:border-emerald-500/55'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <div
                                  className="w-10 h-10 rounded-lg bg-stone-900 border-2 flex items-center justify-center shrink-0"
                                  style={{ borderColor: rarityColor }}
                                >
                                  {def?.iconUrl ? (
                                    <img src={def.iconUrl} alt="" className="w-7 h-7 object-contain" />
                                  ) : (
                                    <Sword className="w-5 h-5" style={{ color: rarityColor }} />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs font-bold truncate" style={{ color: rarityColor }}>
                                      {getWeaponDisplayName(weapon, language)}
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.2 rounded text-[9px] font-extrabold border ${
                                        compat.slotRole === 'PRIMARY'
                                          ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                                          : compat.slotRole === 'SECONDARY'
                                            ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                                            : 'bg-purple-500/15 border-purple-400/40 text-purple-200'
                                      }`}
                                    >
                                      {getWeaponSlotBadgeText(compat.slotRole, language)}
                                    </span>
                                    {isEquippedNow && (
                                      <span className="px-1.5 py-0.2 rounded bg-stone-800 border border-stone-600 text-[9px] font-bold text-stone-300">
                                        {badge}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 mt-1">
                                    <div className="w-20 h-1.5 rounded-full bg-stone-900 border border-stone-700 overflow-hidden">
                                      <div
                                        className={`h-full ${
                                          breakdown.durabilityPct <= 25
                                            ? 'bg-rose-500'
                                            : breakdown.durabilityPct <= 50
                                              ? 'bg-amber-400'
                                              : 'bg-emerald-400'
                                        }`}
                                        style={{ width: `${breakdown.durabilityPct}%` }}
                                      />
                                    </div>
                                    <span className="text-[10px] font-mono text-stone-300">
                                      {tr(language, 'Bền', 'DUR')} {weapon.currentDurability ?? weapon.maxDurability ?? 60}/
                                      {weapon.maxDurability ?? 60} ({breakdown.durabilityPct}%)
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openInspectItem(def?.id ?? weapon.itemDefId ?? weapon.id, weapon)}
                                  className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-amber-200"
                                  title={tr(language, 'Xem chi tiết', 'Inspect')}
                                >
                                  <Info className="w-3.5 h-3.5" />
                                </button>
                                {isEquippedNow ? (
                                  <span className="px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-[10px] font-bold text-stone-400">
                                    {tr(language, 'Đang cầm', 'Equipped')}
                                  </span>
                                ) : isConfirming ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        sellWeaponFromInventory(weapon.id);
                                        setConfirmSellWeaponId(null);
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 border border-rose-300 text-white text-[10px] font-extrabold active:scale-95"
                                    >
                                      {tr(language, 'Xác nhận', 'Confirm')} +<CurrencyBadge amount={breakdown.price} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmSellWeaponId(null)}
                                      className="px-2 py-1.5 rounded-lg bg-stone-800 border border-stone-600 text-stone-300 text-[10px] font-bold"
                                    >
                                      {tr(language, 'Hủy', 'No')}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (needsConfirm) {
                                        setConfirmSellWeaponId(weapon.id);
                                      } else {
                                        sellWeaponFromInventory(weapon.id);
                                      }
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-500/35 border border-emerald-400/75 text-emerald-100 text-[11px] font-bold inline-flex items-center gap-1.5 active:scale-95 transition"
                                  >
                                    <span>{tr(language, 'Bán', 'Sell')}</span>
                                    <CurrencyBadge amount={breakdown.price} />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                <>
                {/* Compact Icon-First Grid (zero inline paragraphs; click to select or inspect details) */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {shopItems.map((item) => {
                    const canAfford = player.embers >= item.buyPrice;
                    const ownedQty =
                      item.itemType === 'CONSUMABLE_HP'
                        ? player.potions
                        : item.itemType === 'TORCH'
                          ? player.torches
                          : item.itemType === 'AMMO'
                            ? player.arrows
                            : item.itemType === 'TACTICAL'
                              ? player.tacticalItems.filter((t) => t === (item.stats.tacticalKind || 'SMOKE_BOMB')).length
                              : item.itemType === 'WEAPON'
                                ? player.inventory.filter((w) => w.itemDefId === item.id).length
                                : itemBag[item.id] ?? 0;
                    const isFull =
                      (item.itemType === 'TORCH' && player.torches >= player.maxTorches) ||
                      (item.itemType === 'AMMO' && player.arrows >= player.maxArrows) ||
                      (item.itemType === 'TACTICAL' && player.tacticalItems.length >= 2);
                    const isSelected = selectedShopItemId === item.id;
                    const rarityColor = item.colorHex || RARITY_COLORS[item.rarity];
                    return (
                      <div
                        key={item.id}
                        onClick={() => setSelectedShopItemId(isSelected ? null : item.id)}
                        className={`relative flex flex-col items-center gap-1.5 p-2.5 rounded-xl border transition cursor-pointer ${
                          isSelected
                            ? 'bg-amber-950/45 border-amber-300 ring-1 ring-amber-400/60'
                            : 'bg-stone-950/85 border-stone-700/80 hover:border-amber-500/60'
                        }`}
                      >
                        {ownedQty > 0 && (
                          <span className="absolute top-1.5 right-1.5 px-1.5 py-0.2 rounded-md bg-stone-900/95 border border-stone-700 text-[9px] font-mono font-bold text-amber-200">
                            x{ownedQty}
                          </span>
                        )}
                        <div
                          className="w-12 h-12 rounded-xl bg-stone-900 border-2 flex items-center justify-center shadow-inner"
                          style={{ borderColor: rarityColor }}
                        >
                          <ItemIcon item={item} />
                        </div>
                        <div className="text-[11px] font-bold text-stone-100 text-center truncate w-full">
                          {language === 'en' ? item.name.en : item.name.vi}
                        </div>
                        <button
                          type="button"
                          disabled={!canAfford || isFull}
                          onClick={(e) => {
                            e.stopPropagation();
                            buyStoreItem(item.id);
                          }}
                          className={`w-full py-1 px-2 rounded-lg text-[11px] font-bold border transition flex items-center justify-center ${
                            canAfford && !isFull
                              ? 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-400/80 text-amber-100 active:scale-95'
                              : 'bg-stone-900 border-stone-700 text-stone-500 cursor-not-allowed'
                          }`}
                        >
                          {isFull ? tr(language, 'ĐẦY', 'FULL') : <CurrencyBadge amount={item.buyPrice} />}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Click-to-Inspect Footer for selected Shop Item */}
                {(() => {
                  const selItem = selectedShopItemId ? shopItems.find((i) => i.id === selectedShopItemId) : null;
                  if (!selItem) {
                    return (
                      <div className="text-center text-[10px] text-stone-500">
                        {tr(language, 'Bấm vào thẻ vật phẩm để xem nhanh & mở chi tiết.', 'Tap any item card to preview or inspect details.')}
                      </div>
                    );
                  }
                  const canAfford = player.embers >= selItem.buyPrice;
                  return (
                    <div className="p-2.5 rounded-xl bg-[#16100c] border border-amber-500/55 flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-10 h-10 rounded-lg bg-stone-900 border flex items-center justify-center shrink-0"
                          style={{ borderColor: selItem.colorHex || RARITY_COLORS[selItem.rarity] }}
                        >
                          <ItemIcon item={selItem} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-amber-100 truncate">
                            {language === 'en' ? selItem.name.en : selItem.name.vi}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] font-mono text-stone-400 flex-wrap">
                            <span className="uppercase">{selItem.rarity}</span>
                            {selItem.itemType === 'WEAPON' && selItem.weaponClass && (() => {
                              const compat = getWeaponCompatibilityInfo(selItem.weaponClass, characters, selectedCharacterId);
                              return (
                                <>
                                  <span
                                    className={`px-1.5 py-0.2 rounded font-sans font-extrabold border ${
                                      compat.slotRole === 'PRIMARY'
                                        ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                                        : compat.slotRole === 'SECONDARY'
                                          ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                                          : 'bg-purple-500/20 border-purple-400/50 text-purple-200'
                                    }`}
                                  >
                                    {getWeaponSlotBadgeText(compat.slotRole, language)}
                                  </span>
                                  {compat.compatibleClasses.length > 0 && (
                                    <span className="font-sans text-[9px] text-stone-300">
                                      ({compat.compatibleClasses.map((c) => (language === 'en' ? c.name.en : c.name.vi)).join(', ')})
                                    </span>
                                  )}
                                </>
                              );
                            })()}
                            {selItem.stats.damageBonus ? <span className="text-amber-300">+{selItem.stats.damageBonus} ATK</span> : null}
                            {selItem.stats.healFlat ? <span className="text-emerald-300">+{selItem.stats.healFlat} HP</span> : selItem.stats.healPct ? <span className="text-emerald-300">+{Math.round(selItem.stats.healPct * 100)}% HP</span> : null}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openInspectItem(selItem.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Info className="w-3.5 h-3.5" />
                          {tr(language, 'Chi tiết', 'Details')}
                        </button>
                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => buyStoreItem(selItem.id)}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                            canAfford
                              ? 'bg-amber-500/25 hover:bg-amber-500/40 border-amber-400 text-amber-100 active:scale-95'
                              : 'bg-stone-900 border-stone-700 text-stone-500 cursor-not-allowed'
                          }`}
                        >
                          {tr(language, 'Mua', 'Buy')}
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Character Skins available in SHOP tab (compact icon grid) */}
                {(() => {
                  const charSkinsForShop = allCharacterSkins.filter(
                    (sk) =>
                      sk.characterId === selectedCharacterId &&
                      sk.isEnabled &&
                      !sk.isDefault &&
                      (sk.acquisition.mode === 'SHOP' || sk.acquisition.mode === 'SHOP_AND_EXCHANGE') &&
                      sk.acquisition.exchangeLocations.includes('SHOP')
                  );
                  if (charSkinsForShop.length === 0) return null;
                  return (
                    <div className="pt-2 border-t border-amber-500/25 space-y-2">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        {tr(language, 'Trang Phục Nhân Vật (Skin)', 'Character Skins')}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {charSkinsForShop.map((sk) => {
                          const owned = unlockedSkinIds.includes(sk.id);
                          const canBuy = !owned && player.embers >= sk.acquisition.priceAmount;
                          return (
                            <div
                              key={sk.id}
                              className="flex flex-col justify-between gap-2 p-2.5 rounded-xl bg-stone-900/90 border border-amber-500/30"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-xs text-amber-100 truncate">
                                  {language === 'en' ? sk.name.en : sk.name.vi}
                                </div>
                                <span className="text-[9px] font-mono uppercase text-amber-400">[{sk.rarity}]</span>
                              </div>
                              <button
                                type="button"
                                disabled={owned || !canBuy}
                                onClick={async () => {
                                  const res = await useCharacterStore.getState().acquireSkin({
                                    skinId: sk.id,
                                    method: 'SHOP',
                                    location: 'SHOP',
                                    saveMode: useGameStore.getState().mode === 'COOP' ? 'COOP' : 'SOLO',
                                    profileId: localStorage.getItem('lumina_profile_id_v1') || localStorage.getItem('lumina_profile_id') || '',
                                    clientGold: player.embers,
                                    clientItemBag: player.itemBag ?? {},
                                  });
                                  if (res.ok) {
                                    useGameStore.setState((st) => ({
                                      player: {
                                        ...st.player,
                                        embers: typeof res.remainingGold === 'number' ? res.remainingGold : st.player.embers,
                                      },
                                    }));
                                    setForgeFeedback({
                                      ok: true,
                                      msg: tr(language, `Đã mua skin ${sk.name.vi}!`, `Purchased skin ${sk.name.en}!`),
                                    });
                                  } else {
                                    setForgeFeedback({ ok: false, msg: res.error || 'Error' });
                                  }
                                }}
                                className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition flex items-center justify-center ${
                                  owned
                                    ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300 cursor-default'
                                    : canBuy
                                      ? 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-400/80 text-amber-100'
                                      : 'bg-stone-900 border-stone-700 text-stone-500 cursor-not-allowed'
                                }`}
                              >
                                {owned ? tr(language, 'ĐÃ CÓ', 'OWNED') : <CurrencyBadge amount={sk.acquisition.priceAmount} />}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
                </>
                )}
              </div>
            )}

            {activeTab === 'EXCHANGE' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-purple-950/35 border border-purple-500/40">
                  <div className="text-xs text-purple-200">
                    {tr(
                      language,
                      `Đổi Ma Thạch nhặt từ quái lấy ${curName} để mua trang bị & vật phẩm.`,
                      `Exchange Mana Stones looted from monsters for ${curName}.`
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={ownedManaStones.length === 0}
                    onClick={() => exchangeAllManaStones()}
                    className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-extrabold border transition ${
                      ownedManaStones.length > 0
                        ? 'bg-purple-500/30 hover:bg-purple-500/45 border-purple-300 text-purple-100 active:scale-95'
                        : 'bg-stone-900 border-stone-700 text-stone-500 cursor-not-allowed'
                    }`}
                  >
                    {tr(language, 'Đổi Tất Cả', 'Exchange All')}{' '}
                    {totalExchangeValue > 0 && `(+${totalExchangeValue})`}
                  </button>
                </div>

                {ownedManaStones.length === 0 ? (
                  <div className="py-8 text-center text-xs text-stone-400">
                    {tr(
                      language,
                      'Bạn chưa có Ma Thạch nào. Hãy tiêu diệt quái vật hoặc Boss để thu thập Ma Thạch!',
                      'You have no Mana Stones yet. Defeat monsters or Bosses to collect Mana Stones!'
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2">
                    {ownedManaStones.map(({ item, qty }) => {
                      const rate = Math.max(1, item.stats.exchangeValue ?? item.sellPrice ?? 10);
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-stone-950/80 border border-stone-700/80"
                        >
                          <button
                            type="button"
                            onClick={() => openInspectItem(item.id)}
                            title={tr(language, 'Bấm để xem thông số & cốt truyện Ma Thạch', 'Click to inspect Mana Stone stats & lore')}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left group cursor-pointer"
                          >
                            <div
                              className="w-10 h-10 rounded-lg bg-stone-900 border flex items-center justify-center shrink-0 group-hover:scale-105 transition"
                              style={{ borderColor: item.colorHex || '#a855f7' }}
                            >
                              <ItemIcon item={item} />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-stone-100 group-hover:text-purple-200 transition flex items-center gap-1.5">
                                <span className="truncate">{language === 'en' ? item.name.en : item.name.vi}</span>
                                <span className="px-1.5 py-0.5 rounded bg-purple-900/60 text-purple-200 font-mono text-[10px]">
                                  x{qty}
                                </span>
                                <Info className="w-3 h-3 text-stone-500 group-hover:text-purple-300 shrink-0" />
                              </div>
                              <div className="text-[10px] text-stone-400 flex items-center gap-1">
                                <span>1 =</span>
                                <CurrencyBadge amount={rate} />
                                <span>• {tr(language, 'Tổng', 'Total')}:</span>
                                <CurrencyBadge amount={rate * qty} />
                              </div>
                            </div>
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => exchangeManaStone(item.id, 1)}
                              className="px-2 py-1 rounded-lg text-[11px] font-bold bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-200"
                            >
                              {tr(language, 'Đổi 1', '1×')}
                            </button>
                            <button
                              type="button"
                              onClick={() => exchangeManaStone(item.id, qty)}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400 text-purple-100"
                            >
                              {tr(language, 'Đổi Hết', 'All')}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Character Skins available via Barter Exchange (filtered strictly to the currently selected character) */}
                {(() => {
                  const charSkinsForEx = allCharacterSkins.filter(
                    (sk) =>
                      sk.characterId === selectedCharacterId &&
                      sk.isEnabled &&
                      !sk.isDefault &&
                      (sk.acquisition.mode === 'EXCHANGE' || sk.acquisition.mode === 'SHOP_AND_EXCHANGE') &&
                      sk.acquisition.exchangeCosts.length > 0 &&
                      sk.acquisition.exchangeLocations.includes('EXCHANGE')
                  );
                  if (charSkinsForEx.length === 0) return null;
                  return (
                    <div className="pt-2 mt-2 border-t border-purple-500/30 space-y-2">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-purple-300 flex items-center gap-1.5">
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                        {tr(language, 'Đổi Trang Phục Nhân Vật (Skin)', 'Barter Character Skins')}
                      </div>
                      {charSkinsForEx.map((sk) => {
                        const owned = unlockedSkinIds.includes(sk.id);
                        const hasAllItems = sk.acquisition.exchangeCosts.every(
                          (c) => (itemBag[c.itemId] ?? 0) >= c.qty
                        );
                        return (
                          <div
                            key={sk.id}
                            className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-stone-900/90 border border-purple-500/35"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-bold text-xs text-purple-100 truncate">
                                {language === 'en' ? sk.name.en : sk.name.vi}{' '}
                                <span className="text-[10px] font-mono text-amber-300">[{sk.rarity}]</span>
                              </div>
                              <div className="text-[10px] text-stone-400">
                                {sk.acquisition.exchangeCosts
                                  .map((c) => {
                                    const it = itemById[c.itemId];
                                    const nm = it ? (language === 'en' ? it.name.en : it.name.vi) : c.itemId;
                                    const have = itemBag[c.itemId] ?? 0;
                                    return `${nm}: ${have}/${c.qty}`;
                                  })
                                  .join(' · ')}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={owned || !hasAllItems}
                              onClick={async () => {
                                const res = await useCharacterStore.getState().acquireSkin({
                                  skinId: sk.id,
                                  method: 'EXCHANGE',
                                  location: 'EXCHANGE',
                                  saveMode: useGameStore.getState().mode === 'COOP' ? 'COOP' : 'SOLO',
                                  profileId: localStorage.getItem('lumina_profile_id_v1') || localStorage.getItem('lumina_profile_id') || '',
                                  clientGold: player.embers,
                                  clientItemBag: itemBag,
                                });
                                if (res.ok) {
                                  useGameStore.setState((st) => ({
                                    player: {
                                      ...st.player,
                                      itemBag: res.itemBag ? res.itemBag : st.player.itemBag,
                                    },
                                  }));
                                  setForgeFeedback({
                                    ok: true,
                                    msg: tr(language, `Đã đổi thành công skin ${sk.name.vi}!`, `Exchanged skin ${sk.name.en}!`),
                                  });
                                } else {
                                  setForgeFeedback({ ok: false, msg: res.error || 'Error' });
                                }
                              }}
                              className={`shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                                owned
                                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300 cursor-default'
                                  : hasAllItems
                                    ? 'bg-purple-500/25 hover:bg-purple-500/40 border-purple-400 text-purple-100'
                                    : 'bg-stone-900 border-stone-700 text-stone-500 cursor-not-allowed'
                              }`}
                            >
                              {owned ? tr(language, 'ĐÃ CÓ', 'OWNED') : tr(language, 'ĐỔI SKIN', 'EXCHANGE')}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}

            {activeTab === 'FORGE' && (
              <div className="space-y-2.5">
                {/* Enhancement Stone Selector */}
                <div className="p-2.5 rounded-xl bg-orange-950/30 border border-orange-500/40 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-[11px] font-bold text-orange-200 flex items-center gap-1.5">
                      <Flame className="w-3.5 h-3.5 text-orange-400" />
                      {tr(language, 'Chọn Đá Cường Hóa', 'Select Enhancement Stone')}
                    </div>
                    <span className="text-[10px] text-stone-400">
                      {tr(
                        language,
                        `Mốc an toàn: +${forgeCfg.safeLevel} • Thất bại vẫn tốn Quang Thạch & Đá`,
                        `Safe cap: +${forgeCfg.safeLevel} • Failure consumes Shards & Stones`
                      )}
                    </span>
                  </div>
                  {enhanceStones.length === 0 ? (
                    <div className="text-[10px] text-stone-400">
                      {tr(language, 'Chưa có Đá Cường Hóa trong hệ thống.', 'No Enhancement Stones configured.')}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {enhanceStones.map((stone) => {
                        const qty = itemBag[stone.id] ?? 0;
                        const isSel = activeStone?.id === stone.id;
                        const sColor = stone.colorHex || RARITY_COLORS[stone.rarity] || '#f97316';
                        const bonusPct = Math.round((stone.stats.enhanceSuccessBonus ?? 0) * 100);
                        const powerMult = stone.stats.enhancePowerMult ?? 1.0;
                        return (
                          <button
                            key={stone.id}
                            type="button"
                            onClick={() => setSelectedStoneId(stone.id)}
                            className={`p-1.5 rounded-lg border text-left transition flex items-center gap-1.5 ${
                              isSel
                                ? 'bg-orange-500/20 border-amber-300 ring-1 ring-amber-300/60'
                                : 'bg-stone-950/80 border-stone-700/80 hover:border-stone-500'
                            } ${qty === 0 ? 'opacity-65' : ''}`}
                          >
                            <div
                              className="w-8 h-8 rounded bg-stone-900 border flex items-center justify-center shrink-0"
                              style={{ borderColor: sColor }}
                            >
                              <ItemIcon item={stone} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-[10px] font-bold truncate" style={{ color: sColor }}>
                                {language === 'en' ? stone.name.en : stone.name.vi}
                              </div>
                              <div className="text-[9px] font-mono text-stone-300 flex items-center justify-between gap-1">
                                <span>x{qty}</span>
                                <span className="text-amber-300">
                                  {bonusPct > 0 ? `+${bonusPct}%` : ''} {powerMult !== 1 ? `${powerMult}×` : ''}
                                </span>
                              </div>
                              {stone.stats.enhanceProtectLevel && (
                                <div className="text-[8px] font-bold text-emerald-300 truncate">
                                  {tr(language, '🛡 Bảo vệ cấp', '🛡 Protected')}
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {forgeFeedback && (
                  <div
                    className={`px-3 py-1.5 rounded-lg border text-xs font-bold ${
                      forgeFeedback.ok
                        ? 'bg-emerald-950/60 border-emerald-400/60 text-emerald-200'
                        : 'bg-rose-950/60 border-rose-400/60 text-rose-200'
                    }`}
                  >
                    {forgeFeedback.msg}
                  </div>
                )}

                {forgeWeapons.length === 0 ? (
                  <div className="py-6 text-center text-xs text-stone-400">
                    {tr(language, 'Bạn chưa có vũ khí nào để cường hóa.', 'You have no weapons to enhance.')}
                  </div>
                ) : (
                  (() => {
                    const activeEntry =
                      forgeWeapons.find((e) => e.weapon.id === selectedForgeWeaponId) || forgeWeapons[0];
                    const { weapon: w, badge } = activeEntry;
                    const lv = Math.max(0, Math.round(w.upgradeLevel ?? 0));
                    const maxed = lv >= forgeCfg.maxLevel;
                    const nextLv = lv + 1;
                    const emberCost = maxed ? 0 : getForgeUpgradeCost(w, forgeCfg);
                    const stoneCost = maxed ? 0 : getForgeStoneCost(w, forgeCfg);
                    const stoneSuccessBonus = activeStone?.stats.enhanceSuccessBonus ?? 0;
                    const stonePowerMult = activeStone?.stats.enhancePowerMult ?? 1.0;
                    const stoneMaxTarget = Math.max(0, Math.round(activeStone?.stats.enhanceMaxTargetLevel ?? 0));
                    const exceedsStoneCap = !maxed && stoneCost > 0 && stoneMaxTarget > 0 && nextLv > stoneMaxTarget;
                    const successRatePct = maxed
                      ? 100
                      : Math.round(getForgeSuccessRate(nextLv, stoneSuccessBonus, forgeCfg) * 100);
                    const delta = maxed
                      ? { atkDelta: 0, critDelta: 0, durDelta: 0 }
                      : computeSingleLevelEnhanceDelta(getWeaponBaseDamage(w), stonePowerMult, forgeCfg);
                    const canAffordCurrency = player.embers >= emberCost;
                    const canAffordStones = stoneCost <= 0 || (Boolean(activeStone) && ownedActiveStoneQty >= stoneCost);
                    const canUpgrade = !maxed && !exceedsStoneCap && canAffordCurrency && canAffordStones;
                    const curDur = w.currentDurability ?? w.maxDurability ?? 60;
                    const maxDur = w.maxDurability ?? 60;
                    const needsRepair = !w.isUnarmed && w.hasDurability !== false && curDur < maxDur;
                    const rarityColor = RARITY_COLORS[w.rarity] || '#f59e0b';

                    return (
                      <div className="space-y-2.5">
                        {/* Step 1: Compact Icon Weapon Picker */}
                        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                          {forgeWeapons.map((entry) => {
                            const ew = entry.weapon;
                            const eLv = Math.max(0, Math.round(ew.upgradeLevel ?? 0));
                            const isPicked = ew.id === w.id;
                            const eColor = RARITY_COLORS[ew.rarity] || '#f59e0b';
                            const eDef = resolveItemDefForWeapon(ew, itemById);
                            return (
                              <button
                                key={ew.id}
                                type="button"
                                onClick={() => setSelectedForgeWeaponId(ew.id)}
                                className={`relative flex flex-col items-center gap-1 p-2 rounded-xl border transition ${
                                  isPicked
                                    ? 'bg-orange-950/55 border-amber-300 ring-1 ring-amber-400/70'
                                    : 'bg-stone-950/80 border-stone-700/80 hover:border-amber-500/50'
                                }`}
                              >
                                <span className="absolute top-1 right-1 px-1 rounded bg-stone-900 text-[9px] font-mono font-bold text-amber-300">
                                  +{eLv}
                                </span>
                                <div
                                  className="w-9 h-9 rounded-lg bg-stone-900 border flex items-center justify-center"
                                  style={{ borderColor: eColor }}
                                >
                                  {eDef ? <ItemIcon item={eDef} /> : <Flame className="w-4 h-4" style={{ color: eColor }} />}
                                </div>
                                <span className="text-[10px] font-bold text-stone-200 truncate w-full text-center">
                                  {getWeaponDisplayName(ew, language)}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Step 2: Focused Anvil Card for ONLY the selected weapon */}
                        <div className="p-3 rounded-xl bg-[#16100c] border border-amber-500/45 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-sm font-display font-bold truncate" style={{ color: rarityColor }}>
                                {getWeaponDisplayName(w, language)}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-stone-900 border border-stone-700 text-[10px] font-mono font-bold text-amber-300">
                                +{lv}{!maxed ? ` → +${nextLv}` : ' MAX'}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-stone-800 text-[9px] font-bold text-stone-300">
                                {badge}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const def = resolveItemDefForWeapon(w, itemById);
                                openInspectItem(def?.id ?? w.itemDefId ?? w.id, w);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-[10px] font-bold text-amber-200 shrink-0"
                            >
                              <BookOpen className="w-3 h-3" />
                              {tr(language, 'Chi tiết', 'Details')}
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                            <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-800 text-amber-300">
                              ATK +{w.damageBonus}{!maxed ? ` → +${w.damageBonus + delta.atkDelta}` : ''}
                            </span>
                            {!maxed && (
                              <span
                                className={`px-2 py-0.5 rounded bg-stone-900 border border-stone-800 font-bold ${
                                  successRatePct >= 100
                                    ? 'text-emerald-300'
                                    : successRatePct >= 75
                                      ? 'text-amber-300'
                                      : 'text-rose-300'
                                }`}
                              >
                                {successRatePct}%
                              </span>
                            )}
                            {w.hasDurability !== false && (
                              <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-800 text-stone-300">
                                {tr(language, 'Bền', 'DUR')} {curDur}/{maxDur}
                              </span>
                            )}
                            {exceedsStoneCap && (
                              <span className="text-rose-400 text-[10px] font-bold">
                                {tr(language, `Đá tối đa +${stoneMaxTarget}`, `Max +${stoneMaxTarget}`)}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-800">
                            <div className="flex items-center gap-2 text-[11px]">
                              {!maxed && <CurrencyBadge amount={emberCost} />}
                              {!maxed && stoneCost > 0 && activeStone && (
                                <span className={`font-mono font-bold ${canAffordStones ? 'text-orange-300' : 'text-rose-400'}`}>
                                  🔥 ×{stoneCost}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={!canUpgrade}
                              onClick={() => {
                                const res = upgradeWeaponById(w.id, activeStone?.id);
                                if (!res.ok) return;
                                setForgeFeedback(
                                  res.succeeded
                                    ? {
                                        ok: true,
                                        msg: tr(language, `✨ Lên +${nextLv} thành công!`, `✨ Enhanced to +${nextLv}!`),
                                      }
                                    : {
                                        ok: false,
                                        msg: res.downgraded
                                          ? tr(language, `💥 Thất bại! Giảm xuống +${Math.max(0, lv - 1)}.`, `💥 Failed! Dropped to +${Math.max(0, lv - 1)}.`)
                                          : tr(language, `💥 Thất bại! Giữ nguyên +${lv}.`, `💥 Failed! Kept +${lv}.`),
                                      }
                                );
                              }}
                              className={`px-4 py-1.5 rounded-lg text-xs font-extrabold border transition shrink-0 ${
                                canUpgrade
                                  ? 'bg-orange-500/25 hover:bg-orange-500/40 border-orange-400 text-orange-100 active:scale-95'
                                  : 'bg-stone-900 border-stone-700 text-stone-500 cursor-not-allowed'
                              }`}
                            >
                              {maxed ? tr(language, 'TỐI ĐA', 'MAX') : tr(language, `Cường Hóa +${nextLv}`, `Enhance +${nextLv}`)}
                            </button>
                          </div>

                          {needsRepair && ownedRepairItems.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-stone-800">
                              <span className="text-[10px] text-emerald-300 font-semibold">
                                {tr(language, 'Sửa nhanh:', 'Repair:')}
                              </span>
                              {ownedRepairItems.map((r) => (
                                <button
                                  key={r.id}
                                  type="button"
                                  onClick={() => repairWeaponWithItem(w.id, r.id)}
                                  className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/70 text-[10px] font-bold text-emerald-200"
                                >
                                  {language === 'en' ? r.name.en : r.name.vi} (x{itemBag[r.id]})
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()
                )}
              </div>
            )}

            {activeTab === 'REPAIR' && (
              <div className="space-y-2.5">
                {bagDamagedWeapons.length === 0 ? (
                  <div className="py-8 text-center text-xs text-stone-400">
                    {tr(
                      language,
                      'Tất cả vũ khí trong túi của bạn đều đang ở độ bền tối đa!',
                      'All weapons in your inventory are at full durability!'
                    )}
                  </div>
                ) : (
                  bagDamagedWeapons.map((w) => {
                    const maxDur = w.maxDurability ?? 60;
                    const curDur = w.currentDurability ?? maxDur;
                    const equipped = w.id === meleeW.id || w.id === bowW.id;
                    return (
                      <div
                        key={w.id}
                        className="p-3 rounded-xl bg-stone-950/80 border border-stone-700/80 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="text-xs font-bold truncate"
                              style={{ color: RARITY_COLORS[w.rarity] }}
                            >
                              {getWeaponDisplayName(w, language)}
                            </span>
                            {equipped && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 text-[9px] font-bold text-amber-200 shrink-0">
                                {tr(language, 'Đang cầm', 'Equipped')}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-mono text-emerald-300 font-bold shrink-0">
                            {tr(language, 'Độ bền', 'DUR')}: {curDur}/{maxDur}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-stone-800">
                          <span className="text-[10px] text-emerald-300 font-semibold">
                            {tr(language, 'Chọn vật phẩm sửa:', 'Repair with:')}
                          </span>
                          {ownedRepairItems.length === 0 ? (
                            <span className="text-[10px] text-stone-500">
                              {tr(language, 'Chưa có vật phẩm sửa độ bền trong túi', 'No repair items in inventory')}
                            </span>
                          ) : (
                            ownedRepairItems.map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => repairWeaponWithItem(w.id, r.id)}
                                className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/70 text-[10px] font-bold text-emerald-200"
                              >
                                {language === 'en' ? r.name.en : r.name.vi} (x{itemBag[r.id]})
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
