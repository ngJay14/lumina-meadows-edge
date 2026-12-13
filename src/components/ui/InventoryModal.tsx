import { useEffect, useMemo, useState } from 'react';
import {
  Backpack,
  BookOpen,
  Check,
  Cloud,
  Coins,
  Crosshair,
  Flame,
  FlaskConical,
  Gem,
  Info,
  Shield,
  ShieldAlert,
  Sparkles,
  Sword,
  Trash2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  getMaxInventorySlots,
  getUsedInventorySlots,
  useGameStore,
} from '../../store/useGameStore';
import { getLiveGameConfig } from '../../data/gameConfig';
import { resolveItemDefForWeapon, useItemAssetStore } from '../../store/useItemAssetStore';
import { RARITY_COLORS } from '../../data/weapons';
import {
  getScaledWeaponArtCooldownMs,
  getWeaponArtForWeapon,
  getWeaponDisplayName,
  PERK_CATALOG,
} from '../../data/perks';
import { Rarity, WeaponData } from '../../types/game';
import {
  PERK_TEXT_I18N,
  RARITY_LABELS_I18N,
  TACTICAL_TEXT_I18N,
  tr,
  WEAPON_ART_TEXT_I18N,
} from '../../i18n/translations';
import { useMobileEnv } from '../../utils/mobile';

const RARITY_ORDER: Record<Rarity, number> = {
  LEGENDARY: 4,
  EPIC: 3,
  RARE: 2,
  COMMON: 1,
};

type InventorySelection =
  | { kind: 'WEAPON'; id: string }
  | { kind: 'POTION' }
  | { kind: 'TORCH' }
  | { kind: 'TACTICAL'; tacticalKind: 'SMOKE_BOMB' | 'BEAR_TRAP' }
  | { kind: 'BAG_ITEM'; itemId: string };

export function InventoryModal() {
  const { isCompactLandscape } = useMobileEnv();
  const inventoryOpen = useGameStore((s) => s.inventoryOpen);
  const mode = useGameStore((s) => s.mode);
  const roomPlayers = useGameStore((s) => s.roomPlayers);
  const player = useGameStore((s) => s.player);
  const language = useGameStore((s) => s.language);
  const toggleInventory = useGameStore((s) => s.toggleInventory);
  const equipWeapon = useGameStore((s) => s.equipWeapon);
  const dropWeapon = useGameStore((s) => s.dropWeapon);
  const healPlayerWithPotion = useGameStore((s) => s.healPlayerWithPotion);
  const useTorch = useGameStore((s) => s.useTorch);
  const useNextTacticalItem = useGameStore((s) => s.useNextTacticalItem);
  const useStaminaItem = useGameStore((s) => s.useStaminaItem);
  const itemById = useItemAssetStore((s) => s.byId);
  const allItems = useItemAssetStore((s) => s.items);
  const currencies = useItemAssetStore((s) => s.currencies);
  const primaryCurrency = useItemAssetStore((s) => s.primaryCurrency);
  const openInspectItem = useItemAssetStore((s) => s.openInspectItem);
  const openInspectCurrency = useItemAssetStore((s) => s.openInspectCurrency);

  const [selected, setSelected] = useState<InventorySelection | null>(null);
  const [activeView, setActiveView] = useState<'BAG' | 'CODEX'>('BAG');
  const [codexFilter, setCodexFilter] = useState<'ALL' | 'WEAPONS' | 'ITEMS' | 'MANA_STONES' | 'CURRENCIES'>('ALL');

  useEffect(() => {
    if (!inventoryOpen) {
      setSelected(null);
      setActiveView('BAG');
    }
  }, [inventoryOpen]);

  const sortedInventory = useMemo(
    () =>
      [...player.inventory].sort(
        (a, b) => RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity] || b.damageBonus - a.damageBonus
      ),
    [player.inventory]
  );

  if (!inventoryOpen) return null;

  const activePlayerCount =
    mode === 'PVP'
      ? Math.max(1, roomPlayers.filter((p) => p.alive !== false).length || roomPlayers.length || 1)
      : mode === 'COOP'
      ? Math.max(1, roomPlayers.length || 1)
      : 1;

  const isEquipped = (w: WeaponData) =>
    w.id === player.equippedMelee.id || w.id === player.equippedBow.id;

  const getAtkDiff = (w: WeaponData) => {
    const compared = w.type === 'BOW' ? player.equippedBow : player.equippedMelee;
    return w.damageBonus - compared.damageBonus;
  };

  const smokeCount = player.tacticalItems.filter((t) => t === 'SMOKE_BOMB').length;
  const trapCount = player.tacticalItems.filter((t) => t === 'BEAR_TRAP').length;
  const itemBag = player.itemBag ?? {};
  const bagEntries = Object.entries(itemBag)
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => ({ id, qty, def: itemById[id] }))
    .filter((x) => Boolean(x.def));
  const selectedBagItem =
    selected?.kind === 'BAG_ITEM' ? bagEntries.find((e) => e.id === selected.itemId) ?? null : null;

  const selectedWeapon =
    selected?.kind === 'WEAPON'
      ? sortedInventory.find((w) => w.id === selected.id) ?? null
      : null;

  const liveCfg = getLiveGameConfig();
  const usedSlots = getUsedInventorySlots(player);
  const maxSlots = getMaxInventorySlots(player.level, liveCfg);
  const emptySlotCount = Math.max(0, maxSlots - usedSlots);
  const isBagFull = usedSlots >= maxSlots;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/78 backdrop-blur-[2px] p-2 sm:p-4"
      onClick={() => toggleInventory(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-h-[96dvh] flex flex-col items-center ${
          isCompactLandscape ? 'max-w-[540px]' : 'max-w-[580px]'
        }`}
      >
        {/* Floating Carved 3D Wooden Ribbon Title Banner */}
        <div
          className={`ui-title-banner relative z-20 text-center shrink-0 ${
            isCompactLandscape
              ? 'w-[72%] max-w-xs px-5 py-1.5 -mb-3.5'
              : 'w-[78%] max-w-sm px-6 py-2.5 -mb-4'
          }`}
        >
          <div className="inline-flex items-center justify-center gap-1.5">
            <Backpack className={isCompactLandscape ? 'w-3.5 h-3.5 text-amber-300' : 'w-4 h-4 text-amber-300'} />
            <h2
              className={`font-display font-extrabold tracking-[0.12em] text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] leading-none ${
                isCompactLandscape ? 'text-xs' : 'text-lg sm:text-xl'
              }`}
            >
              {tr(language, 'TÚI ĐỒ', 'INVENTORY')}
            </h2>
          </div>
        </div>

        {/* Main Board */}
        <div
          className={`ui-menu-board w-full flex flex-col ${
            isCompactLandscape
              ? 'max-h-[88dvh] px-[9.5%] pt-[clamp(22px,7dvh,34px)] pb-[clamp(16px,6dvh,26px)]'
              : 'max-h-[86dvh] px-[10.5%] pt-[clamp(36px,7dvh,50px)] pb-[clamp(28px,6dvh,42px)]'
          }`}
        >
          {/* Compact Stats + Mode Switcher + Currency + Close Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-[#5b4129]/80 shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveView('BAG')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition active:scale-95 ${
                  activeView === 'BAG'
                    ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                    : 'bg-stone-900/75 border-stone-700 text-stone-300 hover:text-amber-200'
                }`}
              >
                <Backpack className="w-3.5 h-3.5" />
                {tr(language, 'Túi Đồ', 'Bag')}
                <span
                  className={`ml-0.5 px-1.5 py-0.2 rounded-full font-mono text-[9px] font-extrabold ${
                    isBagFull ? 'bg-rose-500/80 text-white' : 'bg-amber-500/30 text-amber-100'
                  }`}
                  title={
                    liveCfg.inventory.slotsPerLevel > 0
                      ? tr(
                          language,
                          `Sức chứa túi đồ (+${liveCfg.inventory.slotsPerLevel} ô mỗi cấp, tối đa ${liveCfg.inventory.maxSlotsCap})`,
                          `Bag capacity (+${liveCfg.inventory.slotsPerLevel} slot/level, max ${liveCfg.inventory.maxSlotsCap})`
                        )
                      : tr(language, 'Sức chứa túi đồ', 'Bag capacity')
                  }
                >
                  {usedSlots}/{maxSlots}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('CODEX')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition active:scale-95 ${
                  activeView === 'CODEX'
                    ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                    : 'bg-stone-900/75 border-stone-700 text-stone-300 hover:text-purple-200'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                {tr(language, 'Bách Khoa', 'Codex')}
              </button>
              <button
                type="button"
                onClick={() => openInspectCurrency(primaryCurrency.id)}
                title={tr(language, 'Bấm để đọc thông số & cốt truyện tiền tệ', 'Click to read currency stats & lore')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-950/85 hover:bg-stone-900 border border-amber-500/45 text-[11px] font-mono font-extrabold transition active:scale-95"
                style={{ color: primaryCurrency.colorHex || '#facc15' }}
              >
                {primaryCurrency.iconUrl ? (
                  <img src={primaryCurrency.iconUrl} alt="" className="w-3.5 h-3.5 rounded object-contain" />
                ) : (
                  <span>{primaryCurrency.symbol || '✦'}</span>
                )}
                <span>{player.embers}</span>
                <Info className="w-3 h-3 opacity-70" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <div className="hidden sm:flex items-center gap-2 text-[10px] sm:text-xs font-mono font-extrabold">
                <span className="flex items-center gap-0.5 text-amber-300" title={tr(language, 'Công cận chiến', 'Melee ATK')}>
                  <Sword className="w-3 h-3" />
                  {player.baseAttack + player.equippedMelee.damageBonus}
                </span>
                <span className="flex items-center gap-0.5 text-purple-300" title={tr(language, 'Công cung', 'Bow ATK')}>
                  <Crosshair className="w-3 h-3" />
                  {player.baseAttack + player.equippedBow.damageBonus}
                </span>
                <span className="flex items-center gap-0.5 text-sky-300" title={tr(language, 'Phòng thủ', 'Defense')}>
                  <Shield className="w-3 h-3" />
                  {player.defense}
                </span>
                <span className="flex items-center gap-0.5 text-yellow-300" title={tr(language, 'Chí mạng', 'Crit')}>
                  <Sparkles className="w-3 h-3" />
                  {Math.round((player.critChance + player.equippedMelee.critChanceBonus) * 100)}%
                </span>
              </div>
              <button
                type="button"
                onClick={() => toggleInventory(false)}
                aria-label={tr(language, 'Đóng', 'Close')}
                className="ui-tab-pill px-2 py-1 text-amber-100 hover:brightness-115 active:scale-95 transition flex items-center gap-1 text-xs font-extrabold shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {activeView === 'CODEX' ? (
            <div className="flex-1 min-h-0 flex flex-col gap-2">
              {/* Codex Category Filter Pills */}
              <div className="flex flex-wrap items-center gap-1 shrink-0">
                {(
                  [
                    { key: 'ALL', vi: 'Tất cả', en: 'All' },
                    { key: 'WEAPONS', vi: 'Vũ Khí', en: 'Weapons' },
                    { key: 'ITEMS', vi: 'Vật Phẩm', en: 'Items' },
                    { key: 'MANA_STONES', vi: 'Ma Thạch', en: 'Mana Stones' },
                    { key: 'CURRENCIES', vi: 'Tiền Tệ', en: 'Currencies' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setCodexFilter(f.key)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition active:scale-95 ${
                      codexFilter === f.key
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                        : 'bg-stone-950/80 border-stone-700 text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {language === 'en' ? f.en : f.vi}
                  </button>
                ))}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-1.5">
                {/* Currencies in Codex */}
                {(codexFilter === 'ALL' || codexFilter === 'CURRENCIES') &&
                  currencies.map((cur) => (
                    <button
                      key={cur.id}
                      type="button"
                      onClick={() => openInspectCurrency(cur.id)}
                      className="w-full flex items-center justify-between gap-2.5 p-2 rounded-xl bg-[#16100c]/95 hover:bg-[#231912] border border-amber-500/45 text-left transition active:scale-[0.99]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-10 h-10 rounded-lg bg-stone-950 border flex items-center justify-center shrink-0"
                          style={{ borderColor: cur.colorHex || '#facc15' }}
                        >
                          {cur.iconUrl ? (
                            <img src={cur.iconUrl} alt="" className="w-7 h-7 object-contain" />
                          ) : (
                            <Coins className="w-5 h-5" style={{ color: cur.colorHex || '#facc15' }} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold truncate" style={{ color: cur.colorHex || '#facc15' }}>
                              {language === 'en' ? cur.name.en : cur.name.vi}
                            </span>
                            <span className="px-1.5 py-0.2 rounded bg-amber-500/15 border border-amber-400/40 text-[9px] font-bold text-amber-200">
                              {tr(language, 'Tiền tệ', 'Currency')}
                            </span>
                          </div>
                          <div className="text-[10px] text-stone-400 line-clamp-1">
                            {language === 'en' ? cur.description.en : cur.description.vi}
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-900 border border-stone-700 text-[10px] font-bold text-amber-200 shrink-0">
                        <BookOpen className="w-3 h-3" />
                        {tr(language, 'Đọc', 'Read')}
                      </span>
                    </button>
                  ))}

                {/* Items / Weapons / Mana Stones in Codex */}
                {allItems
                  .filter((it) => {
                    if (codexFilter === 'CURRENCIES') return false;
                    if (codexFilter === 'WEAPONS') return it.itemType === 'WEAPON';
                    if (codexFilter === 'MANA_STONES') return it.itemType === 'MANA_STONE';
                    if (codexFilter === 'ITEMS') return it.itemType !== 'WEAPON' && it.itemType !== 'MANA_STONE';
                    return true;
                  })
                  .map((it) => {
                    const color = it.colorHex || RARITY_COLORS[it.rarity] || '#f59e0b';
                    const ownedQty =
                      it.itemType === 'CONSUMABLE_HP'
                        ? player.potions
                        : it.itemType === 'TORCH'
                          ? player.torches
                          : it.itemType === 'AMMO'
                            ? player.arrows
                            : it.itemType === 'TACTICAL'
                              ? player.tacticalItems.filter((t) => t === (it.stats.tacticalKind || 'SMOKE_BOMB')).length
                              : it.itemType === 'WEAPON'
                                ? player.inventory.filter(
                                    (w) => w.itemDefId === it.id || w.id.toLowerCase().startsWith(it.id.toLowerCase())
                                  ).length
                                : itemBag[it.id] ?? 0;
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => openInspectItem(it.id)}
                        className="w-full flex items-center justify-between gap-2.5 p-2 rounded-xl bg-[#16100c]/95 hover:bg-[#231912] border border-stone-700/80 hover:border-amber-500/60 text-left transition active:scale-[0.99]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className="w-10 h-10 rounded-lg bg-stone-950 border flex items-center justify-center shrink-0"
                            style={{ borderColor: color }}
                          >
                            {it.iconUrl ? (
                              <img src={it.iconUrl} alt="" className="w-7 h-7 object-contain" />
                            ) : it.itemType === 'WEAPON' ? (
                              <Sword className="w-5 h-5" style={{ color }} />
                            ) : it.itemType === 'MANA_STONE' ? (
                              <Gem className="w-5 h-5" style={{ color }} />
                            ) : (
                              <Sparkles className="w-5 h-5" style={{ color }} />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-bold truncate" style={{ color: RARITY_COLORS[it.rarity] }}>
                                {language === 'en' ? it.name.en : it.name.vi}
                              </span>
                              {it.itemType === 'MANA_STONE' && (
                                <span className="px-1.5 py-0.2 rounded bg-purple-900/50 text-[9px] font-mono text-purple-200">
                                  T{it.stats.tier ?? 1}
                                </span>
                              )}
                              {ownedQty > 0 && (
                                <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-mono font-bold text-emerald-200">
                                  x{ownedQty}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-stone-400 line-clamp-1">
                              {language === 'en' ? it.description.en : it.description.vi}
                            </div>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-900 border border-stone-700 text-[10px] font-bold text-amber-200 shrink-0">
                          <BookOpen className="w-3 h-3" />
                          {tr(language, 'Đọc', 'Read')}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          ) : (
            <>
          {/* Compact Square Icon Grid (Weapons + Consumables) */}
          <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
            <div className="grid grid-cols-5 sm:grid-cols-6 gap-1.5 sm:gap-2">
              {sortedInventory.map((weapon) => {
                const equipped = isEquipped(weapon);
                const color = RARITY_COLORS[weapon.rarity];
                const isSelected = selected?.kind === 'WEAPON' && selected.id === weapon.id;
                const upLv = weapon.upgradeLevel ?? 0;

                return (
                  <button
                    key={weapon.id}
                    type="button"
                    title={getWeaponDisplayName(weapon, language)}
                    onClick={() =>
                      setSelected(isSelected ? null : { kind: 'WEAPON', id: weapon.id })
                    }
                    className={`relative aspect-square rounded-xl border-2 flex items-center justify-center transition-all duration-120 active:scale-95 ${
                      isSelected
                        ? 'bg-[#352414] ring-2 ring-amber-300/90 scale-[1.03]'
                        : equipped
                        ? 'bg-[#261a0f]'
                        : 'bg-[#16100c]/92 hover:bg-[#231912]'
                    }`}
                    style={{
                      borderColor: isSelected || equipped ? color : `${color}77`,
                      boxShadow: equipped ? `inset 0 0 12px ${color}33` : undefined,
                    }}
                  >
                    {(() => {
                      const wDef = resolveItemDefForWeapon(weapon, itemById);
                      if (wDef?.iconUrl) {
                        return <img src={wDef.iconUrl} alt="" className="w-7 h-7 sm:w-8 sm:h-8 object-contain" />;
                      }
                      return weapon.type === 'BOW' ? (
                        <Crosshair className="w-5 h-5 sm:w-6 sm:h-6" style={{ color }} />
                      ) : (
                        <Sword
                          className={weapon.type === 'GREATSWORD' ? 'w-6 h-6 sm:w-7 sm:h-7' : 'w-5 h-5 sm:w-6 sm:h-6'}
                          style={{ color }}
                        />
                      );
                    })()}
                    {upLv > 0 && (
                      <span className="absolute top-0.5 left-1 text-[9px] font-mono font-extrabold text-amber-300 drop-shadow">
                        +{upLv}
                      </span>
                    )}
                    {equipped && (
                      <span className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-amber-400 text-stone-950 flex items-center justify-center shadow">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}

              {/* Consumable: Health Potion */}
              {player.potions > 0 && (
                <button
                  type="button"
                  title={tr(language, 'Bình Máu', 'Health Potion')}
                  onClick={() =>
                    setSelected(selected?.kind === 'POTION' ? null : { kind: 'POTION' })
                  }
                  className={`relative aspect-square rounded-xl border-2 flex items-center justify-center transition-all active:scale-95 ${
                    selected?.kind === 'POTION'
                      ? 'bg-[#2e161b] border-rose-300 ring-2 ring-rose-300/80 scale-[1.03]'
                      : 'bg-[#16100c]/92 border-rose-500/65 hover:bg-[#241418]'
                  }`}
                >
                  {itemById['item_health_potion']?.iconUrl ? (
                    <img src={itemById['item_health_potion'].iconUrl} alt="" className="w-7 h-7 object-contain" />
                  ) : (
                    <FlaskConical className="w-5 h-5 sm:w-6 sm:h-6 text-rose-400" />
                  )}
                  <span className="absolute bottom-0.5 right-1 text-[9px] font-mono font-extrabold text-emerald-300 drop-shadow">
                    x{player.potions}
                  </span>
                </button>
              )}

              {/* Consumable: Torch */}
              {player.torches > 0 && (
                <button
                  type="button"
                  title={tr(language, 'Đuốc [T]', 'Torch [T]')}
                  onClick={() =>
                    setSelected(selected?.kind === 'TORCH' ? null : { kind: 'TORCH' })
                  }
                  className={`relative aspect-square rounded-xl border-2 flex items-center justify-center transition-all active:scale-95 ${
                    selected?.kind === 'TORCH'
                      ? 'bg-[#311d0f] border-orange-300 ring-2 ring-orange-300/80 scale-[1.03]'
                      : 'bg-[#16100c]/92 border-orange-500/65 hover:bg-[#26180d]'
                  }`}
                >
                  {itemById['item_night_torch']?.iconUrl ? (
                    <img src={itemById['item_night_torch'].iconUrl} alt="" className="w-7 h-7 object-contain" />
                  ) : (
                    <Flame className="w-5 h-5 sm:w-6 sm:h-6 text-orange-400" />
                  )}
                  <span className="absolute bottom-0.5 right-1 text-[9px] font-mono font-extrabold text-amber-200 drop-shadow">
                    x{player.torches}
                  </span>
                </button>
              )}

              {/* Tactical: Smoke Bomb */}
              {smokeCount > 0 && (
                <button
                  type="button"
                  title={TACTICAL_TEXT_I18N[language].SMOKE_BOMB.name}
                  onClick={() =>
                    setSelected(
                      selected?.kind === 'TACTICAL' && selected.tacticalKind === 'SMOKE_BOMB'
                        ? null
                        : { kind: 'TACTICAL', tacticalKind: 'SMOKE_BOMB' }
                    )
                  }
                  className={`relative aspect-square rounded-xl border-2 flex items-center justify-center transition-all active:scale-95 ${
                    selected?.kind === 'TACTICAL' && selected.tacticalKind === 'SMOKE_BOMB'
                      ? 'bg-[#222933] border-sky-300 ring-2 ring-sky-300/80 scale-[1.03]'
                      : 'bg-[#16100c]/92 border-slate-500/65 hover:bg-[#1e232a]'
                  }`}
                >
                  {itemById['item_smoke_bomb']?.iconUrl ? (
                    <img src={itemById['item_smoke_bomb'].iconUrl} alt="" className="w-7 h-7 object-contain" />
                  ) : (
                    <Cloud className="w-5 h-5 sm:w-6 sm:h-6 text-slate-300" />
                  )}
                  <span className="absolute bottom-0.5 right-1 text-[9px] font-mono font-extrabold text-sky-200 drop-shadow">
                    x{smokeCount}
                  </span>
                </button>
              )}

              {/* Tactical: Bear Trap */}
              {trapCount > 0 && (
                <button
                  type="button"
                  title={TACTICAL_TEXT_I18N[language].BEAR_TRAP.name}
                  onClick={() =>
                    setSelected(
                      selected?.kind === 'TACTICAL' && selected.tacticalKind === 'BEAR_TRAP'
                        ? null
                        : { kind: 'TACTICAL', tacticalKind: 'BEAR_TRAP' }
                    )
                  }
                  className={`relative aspect-square rounded-xl border-2 flex items-center justify-center transition-all active:scale-95 ${
                    selected?.kind === 'TACTICAL' && selected.tacticalKind === 'BEAR_TRAP'
                      ? 'bg-[#2f1519] border-rose-300 ring-2 ring-rose-300/80 scale-[1.03]'
                      : 'bg-[#16100c]/92 border-rose-500/65 hover:bg-[#251317]'
                  }`}
                >
                  {itemById['item_bear_trap']?.iconUrl ? (
                    <img src={itemById['item_bear_trap'].iconUrl} alt="" className="w-7 h-7 object-contain" />
                  ) : (
                    <ShieldAlert className="w-5 h-5 sm:w-6 sm:h-6 text-rose-400" />
                  )}
                  <span className="absolute bottom-0.5 right-1 text-[9px] font-mono font-extrabold text-rose-200 drop-shadow">
                    x{trapCount}
                  </span>
                </button>
              )}

              {/* Data-Driven Bag Items: Stamina Potions, Repair Items, Mana Stones */}
              {bagEntries.map(({ id, qty, def }) => {
                if (!def) return null;
                const isSelected = selected?.kind === 'BAG_ITEM' && selected.itemId === id;
                const color = def.colorHex || RARITY_COLORS[def.rarity] || '#c084fc';
                return (
                  <button
                    key={id}
                    type="button"
                    title={language === 'en' ? def.name.en : def.name.vi}
                    onClick={() => setSelected(isSelected ? null : { kind: 'BAG_ITEM', itemId: id })}
                    className={`relative aspect-square rounded-xl border-2 flex items-center justify-center transition-all active:scale-95 ${
                      isSelected ? 'bg-[#251a2e] ring-2 ring-amber-300/80 scale-[1.03]' : 'bg-[#16100c]/92 hover:bg-[#231914]'
                    }`}
                    style={{ borderColor: color }}
                  >
                    {def.iconUrl ? (
                      <img src={def.iconUrl} alt="" className="w-6 h-6 object-contain rounded" />
                    ) : def.itemType === 'CONSUMABLE_STAMINA' ? (
                      <Zap className="w-5 h-5 text-cyan-300" />
                    ) : def.itemType === 'REPAIR_ITEM' ? (
                      <Wrench className="w-5 h-5 text-emerald-400" />
                    ) : def.itemType === 'ENHANCE_STONE' ? (
                      <Flame className="w-5 h-5" style={{ color }} />
                    ) : (
                      <Gem className="w-5 h-5" style={{ color }} />
                    )}
                    <span className="absolute bottom-0.5 right-1 text-[9px] font-mono font-extrabold text-amber-100 drop-shadow">
                      x{qty}
                    </span>
                  </button>
                );
              })}

              {/* Empty Remaining Bag Slots */}
              {Array.from({ length: emptySlotCount }).map((_, idx) => (
                <div
                  key={`empty-slot-${idx}`}
                  className="aspect-square rounded-xl border border-dashed border-[#5b4129]/60 bg-[#120d09]/50"
                  title={tr(language, 'Ô trống trong túi đồ', 'Empty bag slot')}
                />
              ))}
            </div>
          </div>

          {/* Click-to-Inspect Action Drawer (only reveals Use/Equip button when an item tile is tapped!) */}
          <div className="mt-2.5 pt-2 border-t border-[#5b4129]/80 shrink-0">
            {selectedWeapon ? (
              (() => {
                const equipped = isEquipped(selectedWeapon);
                const color = RARITY_COLORS[selectedWeapon.rarity];
                const diff = getAtkDiff(selectedWeapon);
                const art = getWeaponArtForWeapon(selectedWeapon);
                const artCdSec = art
                  ? (
                      getScaledWeaponArtCooldownMs(art.cooldownMs, mode, activePlayerCount) / 1000
                    ).toFixed(1)
                  : null;
                return (
                  <div className="rounded-xl bg-[#16100c]/95 border border-[#7c5a3a]/85 p-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-display font-bold text-xs sm:text-sm truncate" style={{ color }}>
                          {getWeaponDisplayName(selectedWeapon, language)}
                        </span>
                        <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-stone-900 text-amber-200/75">
                          {RARITY_LABELS_I18N[language][selectedWeapon.rarity]}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 text-[10px] sm:text-[11px] font-mono mt-0.5 text-amber-100/90">
                        <span className="font-bold text-amber-300">+{selectedWeapon.damageBonus} ATK</span>
                        <span>SPD {selectedWeapon.attackSpeedMultiplier}×</span>
                        {selectedWeapon.critChanceBonus > 0 && (
                          <span className="text-yellow-300">
                            +{Math.round(selectedWeapon.critChanceBonus * 100)}% Crit
                          </span>
                        )}
                        {!equipped && diff !== 0 && (
                          <span className={diff > 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                            ({diff > 0 ? `+${diff}` : diff})
                          </span>
                        )}
                        {!selectedWeapon.isUnarmed && selectedWeapon.hasDurability !== false && (
                          <span
                            className={`font-bold ${
                              ((selectedWeapon.currentDurability ?? selectedWeapon.maxDurability ?? 60) /
                                Math.max(1, selectedWeapon.maxDurability ?? 60)) <= 0.25
                                ? 'text-rose-400'
                                : 'text-emerald-300'
                            }`}
                          >
                            {tr(language, 'Bền', 'DUR')}{' '}
                            {selectedWeapon.currentDurability ?? selectedWeapon.maxDurability ?? 60}/
                            {selectedWeapon.maxDurability ?? 60}
                          </span>
                        )}
                      </div>
                      {!selectedWeapon.isUnarmed &&
                        selectedWeapon.hasDurability !== false &&
                        (selectedWeapon.currentDurability ?? selectedWeapon.maxDurability ?? 60) <
                          (selectedWeapon.maxDurability ?? 60) && (
                          <div className="mt-1 text-[10px] text-amber-300/90 font-semibold flex items-center gap-1">
                            <Wrench className="w-3 h-3 shrink-0" />
                            <span>
                              {tr(
                                language,
                                'Mang đến Bàn Rèn / Trạm Sửa Độ Bền để sửa vũ khí này.',
                                'Visit a Forge / Repair Station to repair this weapon.'
                              )}
                            </span>
                          </div>
                        )}
                      {art && (
                        <div className="text-[10px] text-amber-100/80 mt-0.5 truncate">
                          <span className="font-bold" style={{ color: art.colorHex }}>
                            [R] {WEAPON_ART_TEXT_I18N[language][art.kind].name} ({artCdSec}s):
                          </span>{' '}
                          {WEAPON_ART_TEXT_I18N[language][art.kind].desc}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const def = resolveItemDefForWeapon(selectedWeapon, itemById);
                          openInspectItem(def?.id ?? selectedWeapon.itemDefId ?? selectedWeapon.id, selectedWeapon);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        {tr(language, 'Chi tiết', 'Lore')}
                      </button>
                      {!selectedWeapon.isUnarmed && (
                        <button
                          type="button"
                          onClick={() => {
                            if (dropWeapon(selectedWeapon.id)) {
                              setSelected(null);
                            }
                          }}
                          title={tr(language, 'Thả vũ khí ra đất để trống ô túi đồ', 'Drop weapon to ground to free a bag slot')}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-800/90 border border-rose-500/70 text-rose-200 text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {tr(language, 'Thả', 'Drop')}
                        </button>
                      )}
                      {equipped ? (
                        <span className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-300/70 text-amber-200 text-[11px] font-extrabold shrink-0 flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          {tr(language, 'Đang cầm', 'Equipped')}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => equipWeapon(selectedWeapon.id)}
                          className="ui-btn-primary px-3.5 py-2 text-amber-50 font-display font-extrabold text-xs shrink-0 active:scale-95 transition"
                        >
                          {tr(language, 'SỬ DỤNG', 'EQUIP')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()
            ) : selectedBagItem && selectedBagItem.def ? (
              <div className="rounded-xl bg-[#16100c]/95 border border-cyan-500/60 p-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display font-bold text-xs sm:text-sm" style={{ color: selectedBagItem.def.colorHex || '#38bdf8' }}>
                    {language === 'en' ? selectedBagItem.def.name.en : selectedBagItem.def.name.vi} (x{selectedBagItem.qty})
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-amber-100/75">
                    {language === 'en' ? selectedBagItem.def.description.en : selectedBagItem.def.description.vi}
                    {selectedBagItem.def.itemType === 'MANA_STONE' && (
                      <span className="ml-1 text-amber-300 font-semibold">
                        ({tr(language, 'Đổi tại Cửa Hàng:', 'Shop Exchange:')} {selectedBagItem.def.stats.exchangeValue ?? selectedBagItem.def.sellPrice ?? 10}{' '}
                        {language === 'en' ? primaryCurrency.name.en : primaryCurrency.name.vi})
                      </span>
                    )}
                    {selectedBagItem.def.itemType === 'REPAIR_ITEM' && (
                      <span className="ml-1 text-emerald-300 font-semibold">
                        ({tr(language, 'Sử dụng tại Bàn Rèn / Trạm Sửa Độ Bền', 'Use at a Forge / Repair Station')})
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openInspectItem(selectedBagItem.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    {tr(language, 'Chi tiết', 'Lore')}
                  </button>
                  {selectedBagItem.def.itemType === 'CONSUMABLE_STAMINA' && (
                    <button
                      type="button"
                      onClick={() => useStaminaItem(selectedBagItem.id)}
                      className="px-3.5 py-2 rounded-lg bg-gradient-to-b from-cyan-500 to-sky-700 border border-cyan-200/70 text-white font-display font-extrabold text-xs shrink-0 active:scale-95 transition"
                    >
                      {tr(language, 'SỬ DỤNG', 'USE')}
                    </button>
                  )}
                </div>
              </div>
            ) : selected?.kind === 'POTION' ? (
              <div className="rounded-xl bg-[#16100c]/95 border border-rose-500/60 p-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display font-bold text-xs sm:text-sm text-rose-300">
                    {tr(language, `Bình Máu (x${player.potions})`, `Health Potion (x${player.potions})`)}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-amber-100/75">
                    {tr(language, 'Hồi ngay 40% HP tối đa (Phím Q)', 'Restores 40% Max HP instantly (Key Q)')}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openInspectItem('item_health_potion')}
                    className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    {tr(language, 'Chi tiết', 'Lore')}
                  </button>
                  <button
                    type="button"
                    disabled={player.potions <= 0 || player.currentHp >= player.maxHp}
                    onClick={() => healPlayerWithPotion()}
                    className="px-3.5 py-2 rounded-lg bg-gradient-to-b from-emerald-500 to-emerald-700 border border-emerald-200/70 text-emerald-50 font-display font-extrabold text-xs shrink-0 disabled:opacity-40 active:scale-95 transition"
                  >
                    {tr(language, 'SỬ DỤNG', 'USE')}
                  </button>
                </div>
              </div>
            ) : selected?.kind === 'TORCH' ? (
              <div className="rounded-xl bg-[#16100c]/95 border border-orange-500/60 p-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display font-bold text-xs sm:text-sm text-orange-300">
                    {tr(language, `Đuốc Soi Đêm (x${player.torches})`, `Night Torch (x${player.torches})`)}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-amber-100/75">
                    {tr(language, 'Thắp sáng 20s mở rộng tầm nhìn ban đêm (Phím T)', 'Burns 20s to widen night vision (Key T)')}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openInspectItem('item_night_torch')}
                    className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    {tr(language, 'Chi tiết', 'Lore')}
                  </button>
                  <button
                    type="button"
                    disabled={player.torches <= 0}
                    onClick={() => {
                      useTorch();
                      toggleInventory(false);
                    }}
                    className="px-3.5 py-2 rounded-lg bg-gradient-to-b from-orange-500 to-orange-700 border border-amber-200/70 text-stone-950 font-display font-extrabold text-xs shrink-0 disabled:opacity-40 active:scale-95 transition"
                  >
                    {tr(language, 'SỬ DỤNG', 'USE')}
                  </button>
                </div>
              </div>
            ) : selected?.kind === 'TACTICAL' ? (
              <div className="rounded-xl bg-[#16100c]/95 border border-sky-500/60 p-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display font-bold text-xs sm:text-sm text-sky-200">
                    {TACTICAL_TEXT_I18N[language][selected.tacticalKind].name}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-amber-100/75">
                    {TACTICAL_TEXT_I18N[language][selected.tacticalKind].desc}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      openInspectItem(
                        selected.tacticalKind === 'BEAR_TRAP' ? 'item_bear_trap' : 'item_smoke_bomb'
                      )
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    {tr(language, 'Chi tiết', 'Lore')}
                  </button>
                  <button
                    type="button"
                    disabled={player.tacticalItems.length === 0}
                    onClick={() => {
                      useNextTacticalItem();
                      toggleInventory(false);
                    }}
                    className="px-3.5 py-2 rounded-lg bg-gradient-to-b from-sky-500 to-sky-700 border border-sky-200/70 text-sky-50 font-display font-extrabold text-xs shrink-0 disabled:opacity-40 active:scale-95 transition"
                  >
                    {tr(language, 'SỬ DỤNG', 'USE')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center text-[11px] text-amber-200/65 py-1.5">
                {tr(
                  language,
                  'Nhấn vào ô vật phẩm để xem thông số và nút Sử dụng / Trang bị',
                  'Tap any item tile to inspect stats and Use / Equip'
                )}
              </div>
            )}

            {/* Owned Roguelike Perks Compact Strip */}
            {player.perks.length > 0 && (
              <div className="mt-2 pt-1.5 border-t border-[#4a3522]/70 flex flex-wrap items-center gap-1">
                {player.perks.map((pid) => {
                  const def = PERK_CATALOG.find((p) => p.id === pid);
                  if (!def) return null;
                  const pTxt = PERK_TEXT_I18N[language][pid];
                  return (
                    <span
                      key={pid}
                      title={pTxt.desc}
                      className="px-1.5 py-0.5 rounded bg-[#16100c]/95 border text-[9px] font-bold"
                      style={{ borderColor: `${def.accentColor}88`, color: def.accentColor }}
                    >
                      ✦ {pTxt.name}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
