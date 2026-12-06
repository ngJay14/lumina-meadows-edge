import { useEffect, useMemo, useState } from 'react';
import { KEYBINDS } from '../../data/keybinds';
import {
  Backpack,
  Check,
  Cloud,
  Crosshair,
  Flame,
  FlaskConical,
  Shield,
  ShieldAlert,
  Sparkles,
  Sword,
  X,
} from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { usePhase3Store } from '../../store/usePhase3Store';
import { getManifestItems } from '../../data/worldManifest';
import { localizeText } from '../../../shared/index.mjs';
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
  | { kind: 'TACTICAL'; tacticalKind: 'SMOKE_BOMB' | 'BEAR_TRAP' };

export function InventoryModal() {
  const { isCompactLandscape } = useMobileEnv();
  const inventoryOpen = useGameStore((s) => s.inventoryOpen);
  const mode = useGameStore((s) => s.mode);
  const roomPlayers = useGameStore((s) => s.roomPlayers);
  const player = useGameStore((s) => s.player);
  const language = useGameStore((s) => s.language);
  const toggleInventory = useGameStore((s) => s.toggleInventory);
  const equipWeapon = useGameStore((s) => s.equipWeapon);
  const healPlayerWithPotion = useGameStore((s) => s.healPlayerWithPotion);
  const useTorch = useGameStore((s) => s.useTorch);
  const useNextTacticalItem = useGameStore((s) => s.useNextTacticalItem);

  const usedInventorySlots = usePhase3Store((s) => s.usedInventorySlots);
  const maxInventorySlots = usePhase3Store((s) => s.maxInventorySlots);
  const dropWeaponToGround = usePhase3Store((s) => s.dropWeaponToGround);
  const dropBagItemToGround = usePhase3Store((s) => s.dropBagItemToGround);
  const repairDurableWeapon = usePhase3Store((s) => s.repairDurableWeapon);
  const consumeBagUpgrade = usePhase3Store((s) => s.consumeBagUpgrade);

  const [selected, setSelected] = useState<InventorySelection | null>(null);
  const [dropQtyMap, setDropQtyMap] = useState<Record<string, number>>({});
  const lang = language === 'en' ? 'en' : 'vi';
  const manifestItems = getManifestItems();
  const bagItems = player.bagItems ?? [];
  const repairBagItems = bagItems.filter((b) => {
    const def = manifestItems.find((i) => i.id === b.itemId);
    return def?.itemType === 'REPAIR_ITEM' && b.qty > 0;
  });

  useEffect(() => {
    if (!inventoryOpen) setSelected(null);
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

  const selectedWeapon =
    selected?.kind === 'WEAPON'
      ? sortedInventory.find((w) => w.id === selected.id) ?? null
      : null;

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
          {/* Compact Stats + Close Row */}
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[#5b4129]/80 shrink-0">
            <div className="flex items-center gap-2 sm:gap-3 text-[10px] sm:text-xs font-mono font-extrabold">
              <span className="flex items-center gap-1 text-amber-300" title={tr(language, 'Công cận chiến', 'Melee ATK')}>
                <Sword className="w-3.5 h-3.5" />
                {player.baseAttack + player.equippedMelee.damageBonus}
              </span>
              <span className="flex items-center gap-1 text-purple-300" title={tr(language, 'Công cung', 'Bow ATK')}>
                <Crosshair className="w-3.5 h-3.5" />
                {player.baseAttack + player.equippedBow.damageBonus}
              </span>
              <span className="flex items-center gap-1 text-sky-300" title={tr(language, 'Phòng thủ', 'Defense')}>
                <Shield className="w-3.5 h-3.5" />
                {player.defense}
              </span>
              <span className="flex items-center gap-1 text-yellow-300" title={tr(language, 'Chí mạng', 'Crit')}>
                <Sparkles className="w-3.5 h-3.5" />
                {Math.round((player.critChance + player.equippedMelee.critChanceBonus) * 100)}%
              </span>
            </div>
            <button
              type="button"
              onClick={() => toggleInventory(false)}
              aria-label={tr(language, 'Đóng', 'Close')}
              className="touch-target-44 lg:min-h-[36px] lg:min-w-[36px] ui-tab-pill px-2.5 py-1.5 text-amber-100 hover:brightness-115 active:scale-95 transition flex items-center justify-center gap-1 text-xs font-extrabold shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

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
                    {weapon.type === 'BOW' ? (
                      <Crosshair className="w-5 h-5 sm:w-6 sm:h-6" style={{ color }} />
                    ) : (
                      <Sword
                        className={weapon.type === 'GREATSWORD' ? 'w-6 h-6 sm:w-7 sm:h-7' : 'w-5 h-5 sm:w-6 sm:h-6'}
                        style={{ color }}
                      />
                    )}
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
                  <FlaskConical className="w-5 h-5 sm:w-6 sm:h-6 text-rose-400" />
                  <span className="absolute bottom-0.5 right-1 text-[9px] font-mono font-extrabold text-emerald-300 drop-shadow">
                    x{player.potions}
                  </span>
                </button>
              )}

              {/* Consumable: Torch */}
              {player.torches > 0 && (
                <button
                  type="button"
                  title={tr(language, `Đuốc [${KEYBINDS.TORCH.label}]`, `Torch [${KEYBINDS.TORCH.label}]`)}
                  onClick={() =>
                    setSelected(selected?.kind === 'TORCH' ? null : { kind: 'TORCH' })
                  }
                  className={`relative aspect-square rounded-xl border-2 flex items-center justify-center transition-all active:scale-95 ${
                    selected?.kind === 'TORCH'
                      ? 'bg-[#311d0f] border-orange-300 ring-2 ring-orange-300/80 scale-[1.03]'
                      : 'bg-[#16100c]/92 border-orange-500/65 hover:bg-[#26180d]'
                  }`}
                >
                  <Flame className="w-5 h-5 sm:w-6 sm:h-6 text-orange-400" />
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
                  <Cloud className="w-5 h-5 sm:w-6 sm:h-6 text-slate-300" />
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
                  <ShieldAlert className="w-5 h-5 sm:w-6 sm:h-6 text-rose-400" />
                  <span className="absolute bottom-0.5 right-1 text-[9px] font-mono font-extrabold text-rose-200 drop-shadow">
                    x{trapCount}
                  </span>
                </button>
              )}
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
                      </div>
                      {art && (
                        <div className="text-[10px] text-amber-100/80 mt-0.5 truncate">
                          <span className="font-bold" style={{ color: art.colorHex }}>
                            [R] {WEAPON_ART_TEXT_I18N[language][art.kind].name} ({artCdSec}s):
                          </span>{' '}
                          {WEAPON_ART_TEXT_I18N[language][art.kind].desc}
                        </div>
                      )}
                      {selectedWeapon.maxDurability ? (
                        <div className="mt-1 flex items-center gap-2 text-[10px] font-mono">
                          <span
                            className={
                              (selectedWeapon.currentDurability ?? selectedWeapon.maxDurability) /
                                selectedWeapon.maxDurability <=
                              0.2
                                ? 'text-red-400 font-bold animate-pulse'
                                : 'text-amber-300'
                            }
                          >
                            {tr(language, 'Độ bền', 'Durability')}:{' '}
                            {selectedWeapon.currentDurability ?? selectedWeapon.maxDurability}/
                            {selectedWeapon.maxDurability}
                          </span>
                        </div>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {equipped ? (
                        <span className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-300/70 text-amber-200 text-[11px] font-extrabold shrink-0 flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          {tr(language, 'Đang cầm', 'Equipped')}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => equipWeapon(selectedWeapon.id)}
                          className="touch-target-44 lg:min-h-[36px] ui-btn-primary px-3 py-1.5 text-amber-50 font-display font-extrabold text-xs whitespace-nowrap shrink-0 active:scale-95 transition"
                        >
                          {tr(language, 'SỬ DỤNG', 'EQUIP')}
                        </button>
                      )}
                      {selectedWeapon.maxDurability && repairBagItems.length > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            void repairDurableWeapon(
                              selectedWeapon.instanceId || selectedWeapon.id,
                              repairBagItems[0].itemId,
                              false
                            )
                          }
                          className="touch-target-44 lg:min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-700/85 hover:bg-emerald-600 border border-emerald-400/70 text-emerald-50 font-display font-bold text-xs whitespace-nowrap active:scale-95 transition"
                        >
                          {tr(language, 'SỬA', 'REPAIR')}
                        </button>
                      ) : null}
                      {!selectedWeapon.isUnarmed && (
                        <button
                          type="button"
                          onClick={() => {
                            dropWeaponToGround(selectedWeapon.id);
                            setSelected(null);
                          }}
                          className="touch-target-44 lg:min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-900/85 hover:bg-rose-800 border border-rose-400/60 text-rose-100 font-display font-bold text-xs whitespace-nowrap active:scale-95 transition"
                        >
                          {tr(language, 'Vứt ra ngoài', 'Drop')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()
            ) : selected?.kind === 'POTION' ? (
              <div className="rounded-xl bg-[#16100c]/95 border border-rose-500/60 p-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display font-bold text-xs sm:text-sm text-rose-300">
                    {tr(language, `Bình Máu (x${player.potions})`, `Health Potion (x${player.potions})`)}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-amber-100/75">
                    {tr(
                      language,
                      `Hồi ngay 40% HP tối đa (Phím ${KEYBINDS.POTION.label})`,
                      `Restores 40% Max HP instantly (Key ${KEYBINDS.POTION.label})`
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={player.potions <= 0 || player.currentHp >= player.maxHp}
                  onClick={() => healPlayerWithPotion()}
                  className="px-3.5 py-2 rounded-lg bg-gradient-to-b from-emerald-500 to-emerald-700 border border-emerald-200/70 text-emerald-50 font-display font-extrabold text-xs shrink-0 disabled:opacity-40 active:scale-95 transition"
                >
                  {tr(language, 'SỬ DỤNG', 'USE')}
                </button>
              </div>
            ) : selected?.kind === 'TORCH' ? (
              <div className="rounded-xl bg-[#16100c]/95 border border-orange-500/60 p-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display font-bold text-xs sm:text-sm text-orange-300">
                    {tr(language, `Đuốc Soi Đêm (x${player.torches})`, `Night Torch (x${player.torches})`)}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-amber-100/75">
                    {tr(
                      language,
                      `Thắp sáng 20s mở rộng tầm nhìn ban đêm (Phím ${KEYBINDS.TORCH.label})`,
                      `Burns 20s to widen night vision (Key ${KEYBINDS.TORCH.label})`
                    )}
                  </div>
                </div>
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
            ) : (
              <div className="text-center text-[11px] text-amber-200/65 py-1.5">
                {tr(
                  language,
                  'Nhấn vào ô vật phẩm để xem thông số và nút Sử dụng / Trang bị',
                  'Tap any item tile to inspect stats and Use / Equip'
                )}
              </div>
            )}

            {/* Dynamic Slot Capacity & Stackable Bag Items (Mana Stones, Repair, Bag Upgrades) */}
            <div className="mt-2 pt-2 border-t border-[#4a3522]/70">
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <span className="font-display font-bold text-amber-200">
                  {tr(language, 'Ô túi đồ động & Vật phẩm', 'Dynamic Slots & Bag Items')}
                </span>
                <span
                  className={`font-mono font-bold px-2 py-0.5 rounded border ${
                    usedInventorySlots > maxInventorySlots
                      ? 'bg-red-950/80 border-red-400 text-red-200'
                      : usedInventorySlots >= maxInventorySlots
                      ? 'bg-amber-950/80 border-amber-400 text-amber-200'
                      : 'bg-stone-900 border-stone-700 text-emerald-300'
                  }`}
                >
                  {usedInventorySlots}/{maxInventorySlots}{' '}
                  {usedInventorySlots > maxInventorySlots
                    ? tr(language, '(Quá tải — hãy vứt bớt)', '(Overflow — drop items)')
                    : tr(language, 'ô', 'slots')}
                </span>
              </div>
              {bagItems.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-32 overflow-y-auto pr-1">
                  {bagItems.map((entry) => {
                    const def = manifestItems.find((i) => i.id === entry.itemId);
                    const label = def ? localizeText(def.name, lang) : entry.itemId;
                    const dropQty = Math.min(entry.qty, Math.max(1, dropQtyMap[entry.itemId] ?? 1));
                    return (
                      <div
                        key={entry.itemId}
                        className="rounded-lg bg-[#16100c]/90 border border-stone-700/80 px-2 py-1.5 flex flex-col gap-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold text-amber-100 truncate">{label}</span>
                          <span className="font-mono text-sky-300 shrink-0">×{entry.qty}</span>
                        </div>
                        <div className="flex items-center justify-between gap-1.5">
                          {entry.qty > 1 && (
                            <input
                              type="range"
                              min={1}
                              max={entry.qty}
                              value={dropQty}
                              onChange={(e) =>
                                setDropQtyMap((prev) => ({
                                  ...prev,
                                  [entry.itemId]: Number(e.target.value),
                                }))
                              }
                              className="w-16 accent-amber-400"
                            />
                          )}
                          <div className="flex items-center gap-1 ml-auto">
                            {def?.itemType === 'BAG_UPGRADE' && (
                              <button
                                type="button"
                                onClick={() => void consumeBagUpgrade(entry.itemId)}
                                className="px-2 py-1 rounded bg-emerald-600/85 hover:bg-emerald-500 text-white text-[10px] font-bold"
                              >
                                {tr(language, 'Mở rộng', 'Use')}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => dropBagItemToGround(entry.itemId, dropQty)}
                              className="px-2 py-1 rounded bg-rose-900/85 hover:bg-rose-800 border border-rose-500/50 text-rose-100 text-[10px] font-bold"
                            >
                              {tr(language, `Vứt (${dropQty})`, `Drop (${dropQty})`)}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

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
        </div>
      </div>
    </div>
  );
}
