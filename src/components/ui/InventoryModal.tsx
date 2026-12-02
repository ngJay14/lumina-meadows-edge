import { Backpack, Check, Crosshair, Shield, Sparkles, Sword, X } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { RARITY_COLORS } from '../../data/weapons';
import { getWeaponArtForWeapon, getWeaponDisplayName, PERK_CATALOG } from '../../data/perks';
import { Rarity, WeaponData } from '../../types/game';
import {
  PERK_TEXT_I18N,
  RARITY_LABELS_I18N,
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

export function InventoryModal() {
  const { isCompactLandscape } = useMobileEnv();
  const inventoryOpen = useGameStore((s) => s.inventoryOpen);
  const player = useGameStore((s) => s.player);
  const language = useGameStore((s) => s.language);
  const toggleInventory = useGameStore((s) => s.toggleInventory);
  const equipWeapon = useGameStore((s) => s.equipWeapon);

  if (!inventoryOpen) return null;

  const sortedInventory = [...player.inventory].sort(
    (a, b) => RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity] || b.damageBonus - a.damageBonus
  );

  const isEquipped = (w: WeaponData) =>
    w.id === player.equippedMelee.id || w.id === player.equippedBow.id;

  const getAtkDiff = (w: WeaponData) => {
    const compared = w.type === 'BOW' ? player.equippedBow : player.equippedMelee;
    return w.damageBonus - compared.damageBonus;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/78 backdrop-blur-[2px] p-2 sm:p-4"
      onClick={() => toggleInventory(false)}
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
              ? 'w-[74%] max-w-sm px-5 py-1.5 -mb-3.5'
              : 'w-[80%] max-w-md px-8 py-3 -mb-5'
          }`}
        >
          <div className="inline-flex items-center justify-center gap-1.5">
            <Backpack
              className={
                isCompactLandscape
                  ? 'w-3.5 h-3.5 text-amber-300 shrink-0'
                  : 'w-5 h-5 text-amber-300 shrink-0'
              }
            />
            <h2
              className={`font-display font-extrabold tracking-[0.12em] text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] leading-none ${
                isCompactLandscape ? 'text-sm' : 'text-xl sm:text-2xl'
              }`}
            >
              {tr(language, 'TÚI ĐỒ & KHO VŨ KHÍ', "WARDEN'S ARSENAL")}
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
          {/* Top Hint + Close Bar */}
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[#5b4129]/80 shrink-0">
            <p className="text-[10px] sm:text-xs text-amber-100/80 truncate">
              {tr(
                language,
                'Nhấn vào vũ khí để trang bị ngay • Bấm I / ESC để đóng',
                'Click any weapon to equip immediately • Press I / ESC to close'
              )}
            </p>
            <button
              type="button"
              onClick={() => toggleInventory(false)}
              aria-label={tr(language, 'Đóng', 'Close')}
              className="ui-tab-pill px-2.5 py-1.5 text-amber-100 hover:scale-105 hover:brightness-115 active:scale-95 transition flex items-center gap-1 text-xs font-extrabold shrink-0"
            >
              <X className="w-4 h-4" />
              {!isCompactLandscape && <span>{tr(language, 'Đóng', 'Close')}</span>}
            </button>
          </div>

          {/* Character Combat Stats Strip (Carved Oak Plaques) */}
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5 mb-2.5 shrink-0 text-[10px] sm:text-xs">
            <div className="rounded-xl bg-[#16100c]/90 border border-[#6e5034]/80 px-2.5 py-1.5 sm:py-2 shadow-inner">
              <div className="text-amber-200/70 truncate">
                {tr(language, 'Cận Chiến', 'Melee ATK')}
              </div>
              <div className="text-sm sm:text-base font-mono font-extrabold text-amber-300 flex items-center gap-1 mt-0.5">
                <Sword className="w-3.5 h-3.5 shrink-0" />
                {player.baseAttack + player.equippedMelee.damageBonus}
              </div>
            </div>
            <div className="rounded-xl bg-[#16100c]/90 border border-[#6e5034]/80 px-2.5 py-1.5 sm:py-2 shadow-inner">
              <div className="text-amber-200/70 truncate">
                {tr(language, 'Cung Tên', 'Bow ATK')}
              </div>
              <div className="text-sm sm:text-base font-mono font-extrabold text-purple-300 flex items-center gap-1 mt-0.5">
                <Crosshair className="w-3.5 h-3.5 shrink-0" />
                {player.baseAttack + player.equippedBow.damageBonus}
              </div>
            </div>
            <div className="rounded-xl bg-[#16100c]/90 border border-[#6e5034]/80 px-2.5 py-1.5 sm:py-2 shadow-inner">
              <div className="text-amber-200/70 truncate">
                {tr(language, 'Phòng Thủ', 'Defense')}
              </div>
              <div className="text-sm sm:text-base font-mono font-extrabold text-sky-300 flex items-center gap-1 mt-0.5">
                <Shield className="w-3.5 h-3.5 shrink-0" />
                {player.defense}
              </div>
            </div>
            <div className="rounded-xl bg-[#16100c]/90 border border-[#6e5034]/80 px-2.5 py-1.5 sm:py-2 shadow-inner">
              <div className="text-amber-200/70 truncate">
                {tr(language, 'Chí Mạng', 'Crit Rate')}
              </div>
              <div className="text-sm sm:text-base font-mono font-extrabold text-yellow-300 flex items-center gap-1 mt-0.5">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                {Math.round((player.critChance + player.equippedMelee.critChanceBonus) * 100)}%
              </div>
            </div>
          </div>

          {/* Weapon Grid (Warm Carved Oak Cards with Rarity Trim) */}
          <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
            {sortedInventory.map((weapon) => {
              const equipped = isEquipped(weapon);
              const color = RARITY_COLORS[weapon.rarity];
              const diff = getAtkDiff(weapon);

              return (
                <button
                  key={weapon.id}
                  type="button"
                  onClick={() => equipWeapon(weapon.id)}
                  className={`text-left rounded-xl border-2 transition-all duration-150 flex flex-col justify-between active:scale-[0.98] ${
                    isCompactLandscape ? 'p-2.5' : 'p-3'
                  } ${
                    equipped
                      ? 'bg-gradient-to-b from-[#2f2012]/95 to-[#1b120a]/95 shadow-[0_6px_18px_rgba(245,158,11,0.18)]'
                      : 'bg-gradient-to-b from-[#1d140e]/92 to-[#130d09]/92 hover:from-[#291c13] hover:brightness-110'
                  }`}
                  style={{ borderColor: equipped ? color : `${color}77` }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center bg-[#0f0b08] border shrink-0 shadow-inner"
                        style={{ borderColor: color, boxShadow: `0 0 10px ${color}25` }}
                      >
                        {weapon.type === 'BOW' ? (
                          <Crosshair className="w-4 h-4 sm:w-5 sm:h-5" style={{ color }} />
                        ) : (
                          <Sword className="w-4 h-4 sm:w-5 sm:h-5" style={{ color }} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div
                          className="font-display font-bold text-xs sm:text-sm leading-tight truncate"
                          style={{ color }}
                        >
                          {getWeaponDisplayName(weapon)}
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-amber-200/65">
                          {RARITY_LABELS_I18N[language][weapon.rarity]} • {weapon.type}
                        </div>
                      </div>
                    </div>
                    {equipped && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-300 text-amber-200 shrink-0">
                        <Check className="w-3 h-3" /> {tr(language, 'Đang cầm', 'Equipped')}
                      </span>
                    )}
                  </div>

                  {(() => {
                    const art = getWeaponArtForWeapon(weapon);
                    if (!art) return null;
                    const artText = WEAPON_ART_TEXT_I18N[language][art.kind];
                    return (
                      <div className="mt-2 px-2 py-1 rounded-lg bg-[#0f0b08]/90 border border-[#5a412a]/85 text-[10px] text-amber-100/90 leading-snug">
                        <span className="font-bold" style={{ color: art.colorHex }}>
                          [R] {artText.name} ({art.cooldownMs / 1000}s):
                        </span>{' '}
                        <span className="text-amber-100/75">{artText.desc}</span>
                      </div>
                    );
                  })()}

                  <div className="mt-2.5 pt-1.5 border-t border-[#4a3522]/80 flex items-center justify-between text-[11px] sm:text-xs">
                    <div className="flex items-center gap-2.5 text-amber-50/90">
                      <span className="font-mono font-bold text-amber-200">+{weapon.damageBonus} ATK</span>
                      <span className="text-amber-200/65 font-mono">SPD {weapon.attackSpeedMultiplier}×</span>
                      {weapon.critChanceBonus > 0 && (
                        <span className="text-yellow-300 font-mono font-bold">
                          +{Math.round(weapon.critChanceBonus * 100)}% Crit
                        </span>
                      )}
                    </div>
                    {!equipped && diff !== 0 && (
                      <span
                        className={`font-mono font-extrabold text-xs ${
                          diff > 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {diff > 0 ? `+${diff}` : diff} ATK
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Owned Roguelike Perks Bar */}
          {player.perks.length > 0 && (
            <div className="mt-2.5 pt-2 border-t border-[#5b4129]/80 shrink-0">
              <div className="text-[10px] font-display uppercase tracking-wider text-amber-300 font-bold mb-1">
                {tr(
                  language,
                  `Cổ Ngữ Đang Kích Hoạt (${player.perks.length})`,
                  `Active Rune Perks (${player.perks.length})`
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {player.perks.map((pid) => {
                  const def = PERK_CATALOG.find((p) => p.id === pid);
                  if (!def) return null;
                  const pTxt = PERK_TEXT_I18N[language][pid];
                  return (
                    <span
                      key={pid}
                      title={pTxt.desc}
                      className="px-2 py-0.5 rounded-lg bg-[#16100c]/95 border text-[10px] sm:text-[11px] font-bold shadow-inner"
                      style={{ borderColor: `${def.accentColor}aa`, color: def.accentColor }}
                    >
                      ✦ {pTxt.name}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
