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

  if (!forgeOpen) return null;

  const renderUpgradeCard = (slot: 'MELEE' | 'BOW') => {
    const w = slot === 'MELEE' ? player.equippedMelee : player.equippedBow;
    const lv = w.upgradeLevel ?? 0;
    const maxxed = lv >= 3;
    const cost = maxxed ? 0 : FORGE_UPGRADE_COSTS[lv];
    const baseDmg = w.baseDamageBonus ?? w.damageBonus;
    const nextDmg = maxxed
      ? w.damageBonus
      : Math.max(baseDmg + lv + 1, Math.round(baseDmg * (1 + (lv + 1) * 0.15)));
    const canAfford = !maxxed && player.embers >= cost;
    const rColor = RARITY_COLORS[w.rarity];

    return (
      <div
        className={`rounded-xl bg-gradient-to-b from-[#21170f]/95 to-[#140e09]/95 border border-[#7c5a3a]/85 shadow-inner flex flex-col justify-between gap-2 ${
          isCompactLandscape ? 'p-2.5' : 'p-3'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <div
              className="w-8 h-8 rounded-lg bg-[#0f0b08] border flex items-center justify-center shrink-0 mt-0.5"
              style={{ borderColor: `${rColor}aa`, boxShadow: `0 0 10px ${rColor}25` }}
            >
              {slot === 'MELEE' ? (
                <Sword className="w-4 h-4" style={{ color: rColor }} />
              ) : (
                <Crosshair className="w-4 h-4" style={{ color: rColor }} />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[9px] uppercase tracking-wider text-amber-200/70 font-bold">
                {slot === 'MELEE'
                  ? tr(language, 'Vũ khí Cận chiến', 'Melee Weapon')
                  : tr(language, 'Vũ khí Tầm xa', 'Ranged Weapon')}
              </div>
              <div className="font-display font-bold text-xs sm:text-sm truncate" style={{ color: rColor }}>
                {getWeaponDisplayName(w)}
              </div>
              <div className="text-[11px] text-amber-100/85 mt-0.5">
                {tr(language, 'Công:', 'ATK:')}{' '}
                <span className="font-mono font-bold text-amber-300">+{w.damageBonus}</span>
                {!maxxed && (
                  <span className="text-emerald-300 font-mono font-bold"> → +{nextDmg} (+15%)</span>
                )}
              </div>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/60 text-amber-200 font-mono text-[10px] font-extrabold shrink-0">
            +{lv}/3
          </span>
        </div>

        <button
          type="button"
          disabled={!canAfford}
          onClick={() => upgradeEquippedWeapon(slot)}
          className="ui-btn-primary w-full py-2 px-3 text-amber-50 font-display font-extrabold tracking-wider text-[11px] sm:text-xs flex items-center justify-center gap-1.5 hover:scale-[1.02] hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:hover:scale-100 disabled:cursor-not-allowed transition-all duration-150"
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>
            {maxxed
              ? tr(language, 'ĐÃ TỐI ĐA (+3)', 'MAXED (+3)')
              : tr(language, `CƯỜNG HÓA +${lv + 1} (${cost} 🔥)`, `UPGRADE +${lv + 1} (${cost} 🔥)`)}
          </span>
        </button>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/80 backdrop-blur-[2px] p-2 sm:p-4"
      onClick={() => toggleForge(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-h-[96dvh] flex flex-col items-center ${
          isCompactLandscape ? 'max-w-[640px]' : 'max-w-[740px]'
        }`}
      >
        {/* Floating Carved 3D Wooden Ribbon Title Banner */}
        <div
          className={`ui-title-banner relative z-20 text-center shrink-0 ${
            isCompactLandscape
              ? 'w-[76%] max-w-sm px-5 py-1.5 -mb-3.5'
              : 'w-[82%] max-w-lg px-8 py-3 -mb-5'
          }`}
        >
          <div className="inline-flex items-center justify-center gap-1.5">
            <Hammer
              className={
                isCompactLandscape
                  ? 'w-3.5 h-3.5 text-orange-300 shrink-0'
                  : 'w-5 h-5 text-orange-300 shrink-0'
              }
            />
            <h2
              className={`font-display font-extrabold tracking-[0.12em] text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-300 to-orange-400 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] leading-none ${
                isCompactLandscape ? 'text-sm' : 'text-xl sm:text-2xl'
              }`}
            >
              {tr(language, 'BÀN RÈN CỔ & CỬA HÀNG', 'ANCIENT FORGE & SHOP')}
            </h2>
          </div>
        </div>

        {/* Main 3D Hand-Hewn Oak & Mossy Stone Menu Board */}
        <div
          className={`ui-menu-board w-full flex flex-col ${
            isCompactLandscape
              ? 'max-h-[88dvh] px-[10.5%] pt-[clamp(22px,8dvh,38px)] pb-[clamp(18px,7dvh,32px)]'
              : 'max-h-[86dvh] px-[11.5%] pt-[clamp(42px,8dvh,58px)] pb-[clamp(36px,7dvh,52px)]'
          }`}
        >
          {/* Top Utility Strip: Safety Rule + Embers Counter + Close */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-[#5b4129]/80 shrink-0">
            <div
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                mode === 'PVP'
                  ? 'bg-[#2a170c]/90 border-amber-400/60 text-amber-200'
                  : 'bg-[#122618]/90 border-emerald-400/55 text-emerald-200'
              }`}
            >
              {mode === 'PVP'
                ? tr(
                    language,
                    '🛡️ Miễn sát thương quái • ⚠️ Đối thủ PvP vẫn đánh được • Trận đấu vẫn tiếp diễn',
                    '🛡️ Mob-immune • ⚠️ PvP rivals can attack • Match stays live'
                  )
                : tr(
                    language,
                    '🛡️ Miễn sát thương khi mở cửa hàng • Thế giới vẫn chạy đồng bộ',
                    '🛡️ Damage-immune while shopping • World stays live & synced'
                  )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <div className="px-3 py-1 rounded-xl bg-[#16100c]/95 border border-orange-500/65 flex items-center gap-1.5 text-xs sm:text-sm font-mono font-extrabold text-amber-300 shadow-inner">
                <Flame className="w-4 h-4 text-orange-400 fill-orange-400/40" />
                <span>{player.embers}</span>
                <span className="text-[10px] text-amber-200/70 font-sans font-semibold">Embers</span>
              </div>
              <button
                type="button"
                onClick={() => toggleForge(false)}
                aria-label={tr(language, 'Đóng', 'Close')}
                className="ui-tab-pill px-2.5 py-1.5 text-amber-100 hover:scale-105 hover:brightness-115 active:scale-95 transition flex items-center gap-1 text-xs font-extrabold"
              >
                <X className="w-4 h-4" />
                {!isCompactLandscape && <span>{tr(language, 'Đóng', 'Close')}</span>}
              </button>
            </div>
          </div>

          {/* Scrollable Content */}
          <div className="overflow-y-auto pr-0.5 space-y-3 min-h-0">
            {/* Section 1: Weapon Upgrading (+1 to +3) */}
            <div>
              <div className="text-[11px] font-display font-bold uppercase tracking-wider text-amber-300 mb-1.5 drop-shadow">
                {tr(
                  language,
                  '1. Cường Hóa Vũ Khí Đang Cầm (30 / 60 / 100 Embers)',
                  '1. Upgrade Equipped Weapons (30 / 60 / 100 Embers)'
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {renderUpgradeCard('MELEE')}
                {renderUpgradeCard('BOW')}
              </div>
            </div>

            {/* Section 2: Quick Supplies */}
            <div>
              <div className="text-[11px] font-display font-bold uppercase tracking-wider text-emerald-300 mb-1.5 drop-shadow">
                {tr(language, '2. Tiếp Tế Nhanh', '2. Quick Supplies')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="rounded-xl bg-[#16100c]/90 border border-[#6e5034]/80 p-2.5 flex items-center justify-between gap-2 shadow-inner">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#0f0b08] border border-rose-500/50 flex items-center justify-center shrink-0">
                      <FlaskConical className="w-4 h-4 text-rose-400" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-amber-50 truncate">
                        {tr(language, 'Bình Máu (+1)', 'Potion (+1)')}
                      </div>
                      <div className="text-[10px] text-amber-200/70">
                        {tr(language, 'Có:', 'Own:')}{' '}
                        <span className="text-emerald-300 font-bold">x{player.potions}</span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={player.embers < SHOP_PRICES.POTION}
                    onClick={() => buyShopPotion()}
                    className="px-2.5 py-1.5 rounded-lg bg-gradient-to-b from-emerald-600 to-emerald-800 hover:brightness-115 disabled:opacity-40 border border-emerald-300/60 text-emerald-50 font-mono font-extrabold text-xs shrink-0 active:scale-95 transition"
                  >
                    {SHOP_PRICES.POTION} 🔥
                  </button>
                </div>

                <div className="rounded-xl bg-[#16100c]/90 border border-[#6e5034]/80 p-2.5 flex items-center justify-between gap-2 shadow-inner">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#0f0b08] border border-amber-500/50 flex items-center justify-center shrink-0">
                      <Crosshair className="w-4 h-4 text-amber-300" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-amber-50 truncate">
                        {tr(language, 'Hồi Mũi Tên', 'Refill Arrows')}
                      </div>
                      <div className="text-[10px] text-amber-200/70">
                        {tr(language, 'Có:', 'Own:')}{' '}
                        <span className="text-amber-300 font-bold">
                          {player.arrows}/{player.maxArrows}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={player.embers < SHOP_PRICES.ARROWS || player.arrows >= player.maxArrows}
                    onClick={() => buyShopArrows()}
                    className="px-2.5 py-1.5 rounded-lg bg-gradient-to-b from-amber-500 to-amber-700 hover:brightness-115 disabled:opacity-40 border border-amber-200/60 text-stone-950 font-mono font-extrabold text-xs shrink-0 active:scale-95 transition"
                  >
                    {player.arrows >= player.maxArrows
                      ? tr(language, 'Đầy', 'Full')
                      : `${SHOP_PRICES.ARROWS} 🔥`}
                  </button>
                </div>

                <div className="rounded-xl bg-[#16100c]/90 border border-orange-500/55 p-2.5 flex items-center justify-between gap-2 shadow-inner">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#0f0b08] border border-orange-400/60 flex items-center justify-center shrink-0">
                      <Flame className="w-4 h-4 text-orange-400" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-amber-100 truncate">
                        {tr(language, 'Đuốc [T] (20s)', 'Torch [T]')}
                      </div>
                      <div className="text-[10px] text-amber-200/70">
                        {tr(language, 'Có:', 'Own:')}{' '}
                        <span className="text-orange-300 font-bold">
                          {player.torches}/{player.maxTorches}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={player.embers < SHOP_PRICES.TORCH || player.torches >= player.maxTorches}
                    onClick={() => buyShopTorch()}
                    className="px-2.5 py-1.5 rounded-lg bg-gradient-to-b from-orange-500 to-orange-700 hover:brightness-115 disabled:opacity-40 border border-amber-200/60 text-stone-950 font-mono font-extrabold text-xs shrink-0 active:scale-95 transition"
                  >
                    {player.torches >= player.maxTorches
                      ? tr(language, 'Đầy', 'Full')
                      : `${SHOP_PRICES.TORCH} 🔥`}
                  </button>
                </div>
              </div>
            </div>

            {/* Section 3: Tactical Gadgets (Max 2, hotkey G) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-display font-bold uppercase tracking-wider text-sky-300 drop-shadow">
                  {tr(
                    language,
                    '3. Vật Phẩm Chiến Thuật (Phím G)',
                    '3. Tactical Gadgets (Key G)'
                  )}
                </span>
                <span className="text-[11px] font-mono text-amber-200/85">
                  {tr(language, 'Mang:', 'Bag:')}{' '}
                  <strong className="text-amber-300">{player.tacticalItems.length}/2</strong>
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(['SMOKE_BOMB', 'BEAR_TRAP'] as const).map((kind) => {
                  const meta = TACTICAL_ITEM_META[kind];
                  const txt = TACTICAL_TEXT_I18N[language][kind];
                  const full = player.tacticalItems.length >= 2;
                  const canBuy = !full && player.embers >= meta.cost;
                  return (
                    <div
                      key={kind}
                      className="rounded-xl bg-[#16100c]/90 border border-[#6e5034]/80 p-2.5 sm:p-3 flex flex-col justify-between gap-2 shadow-inner"
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="w-9 h-9 rounded-lg bg-[#0f0b08] border border-[#7c5a3a]/80 flex items-center justify-center shrink-0">
                          {kind === 'SMOKE_BOMB' ? (
                            <Cloud className="w-5 h-5 text-slate-300" />
                          ) : (
                            <ShieldAlert className="w-5 h-5 text-rose-400" />
                          )}
                        </div>
                        <div>
                          <div className="font-display font-bold text-xs sm:text-sm text-amber-50">
                            {txt.name}
                          </div>
                          <p className="text-[10px] sm:text-[11px] text-amber-100/75 leading-snug mt-0.5">
                            {txt.desc}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!canBuy}
                        onClick={() => buyTacticalItem(kind)}
                        className="ui-tab-pill-active w-full py-1.5 px-3 text-amber-50 font-display font-extrabold text-xs tracking-wide hover:brightness-115 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed transition"
                      >
                        {full
                          ? tr(language, 'ĐÃ ĐẦY TÚI (2/2)', 'BAG FULL (2/2)')
                          : tr(language, `MUA (${meta.cost} Embers)`, `BUY (${meta.cost} Embers)`)}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
