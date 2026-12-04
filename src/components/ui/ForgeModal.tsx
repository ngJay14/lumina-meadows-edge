import { useEffect, useState } from 'react';
import {
  Cloud,
  Crosshair,
  Flame,
  FlaskConical,
  Hammer,
  ShieldAlert,
  Sparkles,
  Sword,
  X,
} from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import {
  FORGE_UPGRADE_COSTS,
  getWeaponDisplayName,
  SHOP_PRICES,
  TACTICAL_ITEM_META,
} from '../../data/perks';
import { RARITY_COLORS } from '../../data/weapons';
import { TACTICAL_TEXT_I18N, tr } from '../../i18n/translations';
import { useMobileEnv } from '../../utils/mobile';

type ShopItemId =
  | 'UPGRADE_MELEE'
  | 'UPGRADE_BOW'
  | 'POTION'
  | 'ARROWS'
  | 'TORCH'
  | 'SMOKE_BOMB'
  | 'BEAR_TRAP';

export function ForgeModal() {
  const { isCompactLandscape } = useMobileEnv();
  const forgeOpen = useGameStore((s) => s.forgeOpen);
  const mode = useGameStore((s) => s.mode);
  const player = useGameStore((s) => s.player);
  const language = useGameStore((s) => s.language);
  const toggleForge = useGameStore((s) => s.toggleForge);
  const upgradeEquippedWeapon = useGameStore((s) => s.upgradeEquippedWeapon);
  const buyShopPotion = useGameStore((s) => s.buyShopPotion);
  const buyShopArrows = useGameStore((s) => s.buyShopArrows);
  const buyShopTorch = useGameStore((s) => s.buyShopTorch);
  const buyTacticalItem = useGameStore((s) => s.buyTacticalItem);

  const [selectedId, setSelectedId] = useState<ShopItemId | null>(null);

  useEffect(() => {
    if (!forgeOpen) setSelectedId(null);
  }, [forgeOpen]);

  if (!forgeOpen) return null;

  const meleeW = player.equippedMelee;
  const meleeLv = meleeW.upgradeLevel ?? 0;
  const meleeMax = meleeLv >= 3;
  const meleeCost = meleeMax ? 0 : FORGE_UPGRADE_COSTS[meleeLv];
  const meleeBase = meleeW.baseDamageBonus ?? meleeW.damageBonus;
  const meleeNextDmg = meleeMax
    ? meleeW.damageBonus
    : Math.max(meleeBase + meleeLv + 1, Math.round(meleeBase * (1 + (meleeLv + 1) * 0.15)));
  const meleeColor = RARITY_COLORS[meleeW.rarity];

  const bowW = player.equippedBow;
  const bowLv = bowW.upgradeLevel ?? 0;
  const bowMax = bowLv >= 3;
  const bowCost = bowMax ? 0 : FORGE_UPGRADE_COSTS[bowLv];
  const bowBase = bowW.baseDamageBonus ?? bowW.damageBonus;
  const bowNextDmg = bowMax
    ? bowW.damageBonus
    : Math.max(bowBase + bowLv + 1, Math.round(bowBase * (1 + (bowLv + 1) * 0.15)));
  const bowColor = RARITY_COLORS[bowW.rarity];

  const smokeOwned = player.tacticalItems.filter((t) => t === 'SMOKE_BOMB').length;
  const trapOwned = player.tacticalItems.filter((t) => t === 'BEAR_TRAP').length;
  const tacticalFull = player.tacticalItems.length >= 2;

  const tiles: {
    id: ShopItemId;
    title: string;
    subtitle: string;
    cost: number;
    badgeTop: string;
    borderColor: string;
    icon: JSX.Element;
    canBuy: boolean;
    disabledLabel?: string;
    actionLabel: string;
    onBuy: () => void;
  }[] = [
    {
      id: 'UPGRADE_MELEE',
      title: `${tr(language, 'Cường hóa', 'Upgrade')}: ${getWeaponDisplayName(meleeW, language)}`,
      subtitle: meleeMax
        ? tr(language, `Đã đạt cấp tối đa (+3) • +${meleeW.damageBonus} ATK`, `Max level (+3) • +${meleeW.damageBonus} ATK`)
        : tr(
            language,
            `Công: +${meleeW.damageBonus} → +${meleeNextDmg} (+15%)`,
            `ATK: +${meleeW.damageBonus} → +${meleeNextDmg} (+15%)`
          ),
      cost: meleeCost,
      badgeTop: `+${meleeLv}/3`,
      borderColor: meleeColor,
      icon: <Sword className="w-5 h-5 sm:w-6 sm:h-6" style={{ color: meleeColor }} />,
      canBuy: !meleeMax && player.embers >= meleeCost,
      disabledLabel: meleeMax ? tr(language, 'TỐI ĐA', 'MAX') : undefined,
      actionLabel: meleeMax
        ? tr(language, 'ĐÃ TỐI ĐA', 'MAXED')
        : tr(language, `MUA +${meleeLv + 1} (${meleeCost}🔥)`, `UPGRADE (${meleeCost}🔥)`),
      onBuy: () => upgradeEquippedWeapon('MELEE'),
    },
    {
      id: 'UPGRADE_BOW',
      title: `${tr(language, 'Cường hóa', 'Upgrade')}: ${getWeaponDisplayName(bowW, language)}`,
      subtitle: bowMax
        ? tr(language, `Đã đạt cấp tối đa (+3) • +${bowW.damageBonus} ATK`, `Max level (+3) • +${bowW.damageBonus} ATK`)
        : tr(
            language,
            `Công: +${bowW.damageBonus} → +${bowNextDmg} (+15%)`,
            `ATK: +${bowW.damageBonus} → +${bowNextDmg} (+15%)`
          ),
      cost: bowCost,
      badgeTop: `+${bowLv}/3`,
      borderColor: bowColor,
      icon: <Crosshair className="w-5 h-5 sm:w-6 sm:h-6" style={{ color: bowColor }} />,
      canBuy: !bowMax && player.embers >= bowCost,
      disabledLabel: bowMax ? tr(language, 'TỐI ĐA', 'MAX') : undefined,
      actionLabel: bowMax
        ? tr(language, 'ĐÃ TỐI ĐA', 'MAXED')
        : tr(language, `MUA +${bowLv + 1} (${bowCost}🔥)`, `UPGRADE (${bowCost}🔥)`),
      onBuy: () => upgradeEquippedWeapon('BOW'),
    },
    {
      id: 'POTION',
      title: tr(language, 'Bình Máu (+1)', 'Health Potion (+1)'),
      subtitle: tr(
        language,
        `Đang có x${player.potions} • Hồi ngay 40% HP khi dùng [Q]`,
        `Owned x${player.potions} • Restores 40% HP [Q]`
      ),
      cost: SHOP_PRICES.POTION,
      badgeTop: `x${player.potions}`,
      borderColor: '#fb7185',
      icon: <FlaskConical className="w-5 h-5 sm:w-6 sm:h-6 text-rose-400" />,
      canBuy: player.embers >= SHOP_PRICES.POTION,
      actionLabel: tr(language, `MUA (${SHOP_PRICES.POTION}🔥)`, `BUY (${SHOP_PRICES.POTION}🔥)`),
      onBuy: () => buyShopPotion(),
    },
    {
      id: 'ARROWS',
      title: tr(language, 'Hồi Đầy Mũi Tên', 'Refill Arrows'),
      subtitle: tr(
        language,
        `Hiện có ${player.arrows}/${player.maxArrows} mũi tên`,
        `Current ${player.arrows}/${player.maxArrows} arrows`
      ),
      cost: SHOP_PRICES.ARROWS,
      badgeTop: `${player.arrows}/${player.maxArrows}`,
      borderColor: '#facc15',
      icon: <Crosshair className="w-5 h-5 sm:w-6 sm:h-6 text-amber-300" />,
      canBuy: player.embers >= SHOP_PRICES.ARROWS && player.arrows < player.maxArrows,
      disabledLabel: player.arrows >= player.maxArrows ? tr(language, 'ĐẦY', 'FULL') : undefined,
      actionLabel:
        player.arrows >= player.maxArrows
          ? tr(language, 'ĐÃ ĐẦY', 'FULL')
          : tr(language, `MUA (${SHOP_PRICES.ARROWS}🔥)`, `BUY (${SHOP_PRICES.ARROWS}🔥)`),
      onBuy: () => buyShopArrows(),
    },
    {
      id: 'TORCH',
      title: tr(language, 'Đuốc Soi Đêm [T]', 'Night Torch [T]'),
      subtitle: tr(
        language,
        `Hiện có ${player.torches}/${player.maxTorches} • Mở rộng tầm nhìn 20s`,
        `Owned ${player.torches}/${player.maxTorches} • Widens night vision 20s`
      ),
      cost: SHOP_PRICES.TORCH,
      badgeTop: `${player.torches}/${player.maxTorches}`,
      borderColor: '#fb923c',
      icon: <Flame className="w-5 h-5 sm:w-6 sm:h-6 text-orange-400" />,
      canBuy: player.embers >= SHOP_PRICES.TORCH && player.torches < player.maxTorches,
      disabledLabel: player.torches >= player.maxTorches ? tr(language, 'ĐẦY', 'FULL') : undefined,
      actionLabel:
        player.torches >= player.maxTorches
          ? tr(language, 'ĐÃ ĐẦY', 'FULL')
          : tr(language, `MUA (${SHOP_PRICES.TORCH}🔥)`, `BUY (${SHOP_PRICES.TORCH}🔥)`),
      onBuy: () => buyShopTorch(),
    },
    {
      id: 'SMOKE_BOMB',
      title: TACTICAL_TEXT_I18N[language].SMOKE_BOMB.name,
      subtitle: `${TACTICAL_TEXT_I18N[language].SMOKE_BOMB.desc} (${player.tacticalItems.length}/2)`,
      cost: TACTICAL_ITEM_META.SMOKE_BOMB.cost,
      badgeTop: `x${smokeOwned}`,
      borderColor: '#94a3b8',
      icon: <Cloud className="w-5 h-5 sm:w-6 sm:h-6 text-slate-300" />,
      canBuy: !tacticalFull && player.embers >= TACTICAL_ITEM_META.SMOKE_BOMB.cost,
      disabledLabel: tacticalFull ? '2/2' : undefined,
      actionLabel: tacticalFull
        ? tr(language, 'ĐẦY TÚI', 'BAG FULL')
        : tr(language, `MUA (${TACTICAL_ITEM_META.SMOKE_BOMB.cost}🔥)`, `BUY (${TACTICAL_ITEM_META.SMOKE_BOMB.cost}🔥)`),
      onBuy: () => buyTacticalItem('SMOKE_BOMB'),
    },
    {
      id: 'BEAR_TRAP',
      title: TACTICAL_TEXT_I18N[language].BEAR_TRAP.name,
      subtitle: `${TACTICAL_TEXT_I18N[language].BEAR_TRAP.desc} (${player.tacticalItems.length}/2)`,
      cost: TACTICAL_ITEM_META.BEAR_TRAP.cost,
      badgeTop: `x${trapOwned}`,
      borderColor: '#f43f5e',
      icon: <ShieldAlert className="w-5 h-5 sm:w-6 sm:h-6 text-rose-400" />,
      canBuy: !tacticalFull && player.embers >= TACTICAL_ITEM_META.BEAR_TRAP.cost,
      disabledLabel: tacticalFull ? '2/2' : undefined,
      actionLabel: tacticalFull
        ? tr(language, 'ĐẦY TÚI', 'BAG FULL')
        : tr(language, `MUA (${TACTICAL_ITEM_META.BEAR_TRAP.cost}🔥)`, `BUY (${TACTICAL_ITEM_META.BEAR_TRAP.cost}🔥)`),
      onBuy: () => buyTacticalItem('BEAR_TRAP'),
    },
  ];

  const selectedTile = tiles.find((t) => t.id === selectedId) ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/80 backdrop-blur-[2px] p-2 sm:p-4"
      onClick={() => toggleForge(false)}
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
              ? 'w-[74%] max-w-xs px-5 py-1.5 -mb-3.5'
              : 'w-[78%] max-w-sm px-6 py-2.5 -mb-4'
          }`}
        >
          <div className="inline-flex items-center justify-center gap-1.5">
            <Hammer className={isCompactLandscape ? 'w-3.5 h-3.5 text-orange-300' : 'w-4 h-4 text-orange-300'} />
            <h2
              className={`font-display font-extrabold tracking-[0.12em] text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-300 to-orange-400 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] leading-none ${
                isCompactLandscape ? 'text-xs' : 'text-lg sm:text-xl'
              }`}
            >
              {tr(language, 'CỬA HÀNG & BÀN RÈN', 'FORGE & STORE')}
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
          {/* Compact Top Strip: Safety + Embers + Close */}
          <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-[#5b4129]/80 shrink-0">
            <span
              className={`text-[10px] font-bold truncate px-2 py-0.5 rounded-full border ${
                mode === 'PVP'
                  ? 'bg-[#2a170c]/90 border-amber-400/55 text-amber-200'
                  : 'bg-[#122618]/90 border-emerald-400/50 text-emerald-200'
              }`}
            >
              {mode === 'PVP'
                ? tr(language, '🛡️ Miễn quái • ⚠️ PvP vẫn đánh được', '🛡️ Mob-safe • ⚠️ PvP active')
                : tr(language, '🛡️ Miễn sát thương khi mua đồ', '🛡️ Safe while shopping')}
            </span>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="px-2.5 py-1 rounded-lg bg-[#16100c]/95 border border-orange-500/65 flex items-center gap-1 text-xs font-mono font-extrabold text-amber-300">
                <Flame className="w-3.5 h-3.5 text-orange-400 fill-orange-400/40" />
                <span>{player.embers}</span>
              </div>
              <button
                type="button"
                onClick={() => toggleForge(false)}
                aria-label={tr(language, 'Đóng', 'Close')}
                className="ui-tab-pill px-2 py-1 text-amber-100 hover:brightness-115 active:scale-95 transition flex items-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Compact Square Icon Grid (7 shop items — icon-only tiles!) */}
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5 sm:gap-2 shrink-0">
            {tiles.map((tile) => {
              const isSelected = selectedId === tile.id;
              return (
                <button
                  key={tile.id}
                  type="button"
                  title={tile.title}
                  onClick={() => setSelectedId(isSelected ? null : tile.id)}
                  className={`relative aspect-square rounded-xl border-2 flex items-center justify-center transition-all duration-120 active:scale-95 ${
                    isSelected
                      ? 'bg-[#352414] ring-2 ring-amber-300/90 scale-[1.04]'
                      : 'bg-[#16100c]/92 hover:bg-[#231912]'
                  } ${!tile.canBuy && !isSelected ? 'opacity-70' : ''}`}
                  style={{ borderColor: isSelected ? tile.borderColor : `${tile.borderColor}77` }}
                >
                  {tile.icon}
                  <span className="absolute top-0.5 left-1 text-[8px] sm:text-[9px] font-mono font-extrabold text-amber-200/90 drop-shadow">
                    {tile.badgeTop}
                  </span>
                  <span className="absolute bottom-0.5 right-1 text-[8px] sm:text-[9px] font-mono font-extrabold text-orange-300 drop-shadow">
                    {tile.disabledLabel ?? `${tile.cost}🔥`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Click-to-Buy Inspector Bar (ONLY reveals Buy / Upgrade button after tapping an item!) */}
          <div className="mt-3 pt-2.5 border-t border-[#5b4129]/80 shrink-0">
            {selectedTile ? (
              <div className="rounded-xl bg-[#16100c]/95 border border-[#7c5a3a]/85 p-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-display font-bold text-xs sm:text-sm text-amber-100 truncate">
                    {selectedTile.title}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-amber-200/80 leading-snug mt-0.5">
                    {selectedTile.subtitle}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!selectedTile.canBuy}
                  onClick={selectedTile.onBuy}
                  className="ui-btn-primary px-3.5 py-2 text-amber-50 font-display font-extrabold text-xs shrink-0 flex items-center gap-1 hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{selectedTile.actionLabel}</span>
                </button>
              </div>
            ) : (
              <div className="text-center text-[11px] text-amber-200/65 py-1.5">
                {tr(
                  language,
                  'Nhấn vào ô vật phẩm phía trên để xem chi tiết và hiện nút Mua / Cường hóa',
                  'Tap any store tile above to inspect details and show the Buy / Upgrade button'
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
