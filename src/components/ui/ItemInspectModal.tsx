import { useEffect } from 'react';
import {
  BookOpen,
  Coins,
  Compass,
  Crosshair,
  Flame,
  FlaskConical,
  Gem,
  Lightbulb,
  Quote,
  ShieldAlert,
  Sparkles,
  Sword,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  ITEM_ELEMENT_META,
  ITEM_RARITY_META,
  ITEM_TYPE_META,
  WEAPON_CLASS_META,
  type CurrencyDefinition,
  type ItemAssetDefinition,
  type ItemElement,
} from '../../../shared/itemAssetTypes.mjs';
import { useGameStore } from '../../store/useGameStore';
import { useCharacterStore } from '../../store/useCharacterStore';
import { resolveItemDefForWeapon, useItemAssetStore } from '../../store/useItemAssetStore';
import {
  getWeaponCompatibilityInfo,
  getWeaponSlotBadgeText,
  RARITY_COLORS,
} from '../../data/weapons';
import {
  getScaledWeaponArtCooldownMs,
  getWeaponArtForWeapon,
  getWeaponDisplayName,
} from '../../data/perks';
import { RARITY_LABELS_I18N, tr, WEAPON_ART_TEXT_I18N } from '../../i18n/translations';
import { useMobileEnv } from '../../utils/mobile';
import type { WeaponData } from '../../types/game';

function renderAssetVisual(
  iconUrl: string | null | undefined,
  colorHex: string,
  kind: 'CURRENCY' | ItemAssetDefinition['itemType'],
  weaponClass?: ItemAssetDefinition['weaponClass'],
  symbol?: string
) {
  if (iconUrl) {
    return (
      <img
        src={iconUrl}
        alt=""
        className="w-14 h-14 sm:w-16 sm:h-16 object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.65)]"
      />
    );
  }
  if (kind === 'CURRENCY') {
    return (
      <span className="text-3xl sm:text-4xl font-bold drop-shadow" style={{ color: colorHex }}>
        {symbol || '✦'}
      </span>
    );
  }
  if (kind === 'WEAPON') {
    return weaponClass === 'BOW' ? (
      <Crosshair className="w-9 h-9 sm:w-11 sm:h-11" style={{ color: colorHex }} />
    ) : (
      <Sword className="w-9 h-9 sm:w-11 sm:h-11" style={{ color: colorHex }} />
    );
  }
  if (kind === 'CONSUMABLE_HP') return <FlaskConical className="w-9 h-9 text-rose-400" />;
  if (kind === 'CONSUMABLE_STAMINA') return <Zap className="w-9 h-9 text-cyan-300" />;
  if (kind === 'TORCH') return <Flame className="w-9 h-9 text-orange-400" />;
  if (kind === 'TACTICAL') return <ShieldAlert className="w-9 h-9 text-purple-300" />;
  if (kind === 'REPAIR_ITEM') return <Wrench className="w-9 h-9 text-emerald-400" />;
  if (kind === 'MANA_STONE') return <Gem className="w-9 h-9" style={{ color: colorHex }} />;
  return <Sparkles className="w-9 h-9" style={{ color: colorHex }} />;
}

function StatPill({
  label,
  value,
  accent = 'text-amber-100',
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-lg bg-stone-950/90 border border-stone-800/90 px-2.5 py-1.5 flex flex-col justify-center">
      <span className="text-[9px] uppercase tracking-wider text-stone-400 font-semibold leading-tight">
        {label}
      </span>
      <span className={`text-xs sm:text-[13px] font-mono font-extrabold leading-snug mt-0.5 ${accent}`}>
        {value}
      </span>
    </div>
  );
}

export function ItemInspectModal() {
  const { isCompactLandscape } = useMobileEnv();
  const inspectedTarget = useItemAssetStore((s) => s.inspectedTarget);
  const closeInspect = useItemAssetStore((s) => s.closeInspect);
  const byId = useItemAssetStore((s) => s.byId);
  const currencies = useItemAssetStore((s) => s.currencies);
  const primaryCurrency = useItemAssetStore((s) => s.primaryCurrency);

  const language = useGameStore((s) => s.language);
  const player = useGameStore((s) => s.player);
  const mode = useGameStore((s) => s.mode);
  const roomPlayers = useGameStore((s) => s.roomPlayers);
  const characters = useCharacterStore((s) => s.characters);
  const selectedCharacterId = useCharacterStore((s) => s.selectedCharacterId);

  useEffect(() => {
    if (!inspectedTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeInspect();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [inspectedTarget, closeInspect]);

  if (!inspectedTarget) return null;

  const lang = language === 'en' ? 'en' : 'vi';
  const primaryCurName = primaryCurrency.name[lang] || primaryCurrency.name.vi;

  // Resolve currency or item definition
  let currencyDef: CurrencyDefinition | null = null;
  let itemDef: ItemAssetDefinition | null = null;
  let weaponInstance: WeaponData | undefined = undefined;

  if (inspectedTarget.kind === 'CURRENCY') {
    currencyDef =
      (inspectedTarget.currencyId
        ? currencies.find((c) => c.id === inspectedTarget.currencyId)
        : null) ?? primaryCurrency;
  } else {
    weaponInstance = inspectedTarget.weaponInstance;
    itemDef =
      byId[inspectedTarget.itemId] ??
      (weaponInstance ? resolveItemDefForWeapon(weaponInstance, byId) : undefined) ??
      null;
  }

  if (!currencyDef && !itemDef && !weaponInstance) return null;

  const isCurrency = Boolean(currencyDef);
  const accentColor = isCurrency
    ? currencyDef!.colorHex || '#facc15'
    : itemDef?.colorHex ||
      (weaponInstance ? RARITY_COLORS[weaponInstance.rarity] : '#f59e0b');

  const rarity = itemDef?.rarity ?? weaponInstance?.rarity ?? null;
  const rarityLabel = rarity
    ? ITEM_RARITY_META[rarity]?.label[lang] ?? RARITY_LABELS_I18N[lang][rarity]
    : null;
  const rarityColor = rarity ? RARITY_COLORS[rarity] : accentColor;

  const elementKey: ItemElement =
    (isCurrency ? currencyDef?.element : itemDef?.element) || 'NONE';
  const elementMeta = elementKey !== 'NONE' ? ITEM_ELEMENT_META[elementKey] : null;

  const title = isCurrency
    ? currencyDef!.name[lang] || currencyDef!.name.vi
    : weaponInstance
      ? getWeaponDisplayName(weaponInstance, lang)
      : itemDef!.name[lang] || itemDef!.name.vi;

  const typeLabel = isCurrency
    ? currencyDef!.isPrimary
      ? tr(lang, 'Tiền Tệ Chính', 'Primary Currency')
      : tr(lang, 'Tiền Tệ Đặc Biệt', 'Special Currency')
    : itemDef
      ? itemDef.itemType === 'WEAPON' && itemDef.weaponClass
        ? `${ITEM_TYPE_META.WEAPON.label[lang]} • ${WEAPON_CLASS_META[itemDef.weaponClass]?.label[lang] ?? itemDef.weaponClass}`
        : itemDef.itemType === 'MANA_STONE'
          ? `${ITEM_TYPE_META.MANA_STONE.label[lang]} • ${tr(lang, `Cấp ${itemDef.stats.tier ?? 1}`, `Tier ${itemDef.stats.tier ?? 1}`)}`
          : ITEM_TYPE_META[itemDef.itemType]?.label[lang] ?? itemDef.itemType
      : tr(lang, 'Vũ Khí', 'Weapon');

  const description = isCurrency
    ? currencyDef!.description[lang] || currencyDef!.description.vi
    : itemDef?.description?.[lang] || itemDef?.description?.vi || '';

  const flavorQuote = isCurrency
    ? currencyDef!.flavorQuote?.[lang] || currencyDef!.flavorQuote?.vi || ''
    : itemDef?.flavorQuote?.[lang] || itemDef?.flavorQuote?.vi || '';

  const lore = isCurrency
    ? currencyDef!.lore?.[lang] || currencyDef!.lore?.vi || ''
    : itemDef?.lore?.[lang] || itemDef?.lore?.vi || '';

  const origin = isCurrency
    ? currencyDef!.origin?.[lang] || currencyDef!.origin?.vi || ''
    : itemDef?.origin?.[lang] || itemDef?.origin?.vi || '';

  const usageTip = isCurrency
    ? currencyDef!.usageTip?.[lang] || currencyDef!.usageTip?.vi || ''
    : itemDef?.usageTip?.[lang] || itemDef?.usageTip?.vi || '';

  // Compute owned quantity
  const itemBag = player.itemBag ?? {};
  let ownedCount: number | null = null;
  if (isCurrency) {
    ownedCount = currencyDef!.isPrimary ? player.embers : 0;
  } else if (itemDef) {
    if (itemDef.itemType === 'CONSUMABLE_HP') ownedCount = player.potions;
    else if (itemDef.itemType === 'TORCH') ownedCount = player.torches;
    else if (itemDef.itemType === 'AMMO') ownedCount = player.arrows;
    else if (itemDef.itemType === 'TACTICAL') {
      const tk = itemDef.stats.tacticalKind || 'SMOKE_BOMB';
      ownedCount = player.tacticalItems.filter((t) => t === tk).length;
    } else if (itemDef.itemType === 'WEAPON') {
      ownedCount = player.inventory.filter(
        (w) => w.itemDefId === itemDef!.id || w.id.toLowerCase().startsWith(itemDef!.id.toLowerCase())
      ).length;
    } else {
      ownedCount = itemBag[itemDef.id] ?? 0;
    }
  }

  // Weapon Art info
  const activePlayerCount =
    mode === 'PVP'
      ? Math.max(1, roomPlayers.filter((p) => p.alive !== false).length || roomPlayers.length || 1)
      : mode === 'COOP'
        ? Math.max(1, roomPlayers.length || 1)
        : 1;

  const resolvedWeaponType = weaponInstance?.type ?? itemDef?.weaponClass ?? null;
  const weaponCompat =
    !isCurrency && (itemDef?.itemType === 'WEAPON' || weaponInstance) && resolvedWeaponType
      ? getWeaponCompatibilityInfo(resolvedWeaponType, characters, selectedCharacterId)
      : null;

  const syntheticWeaponForArt: WeaponData | null =
    weaponInstance ??
    (itemDef && itemDef.itemType === 'WEAPON'
      ? {
          id: itemDef.id,
          name: itemDef.name.en,
          type: (itemDef.weaponClass || 'SWORD') as WeaponData['type'],
          rarity: itemDef.rarity,
          damageBonus: itemDef.stats.damageBonus ?? 10,
          attackSpeedMultiplier: itemDef.stats.attackSpeedMultiplier ?? 1,
          critChanceBonus: itemDef.stats.critChanceBonus ?? 0,
          range: itemDef.stats.range ?? 2.2,
          colorHex: itemDef.colorHex,
        }
      : null);

  const weaponArt = syntheticWeaponForArt ? getWeaponArtForWeapon(syntheticWeaponForArt) : null;
  const weaponArtCdSec = weaponArt
    ? (getScaledWeaponArtCooldownMs(weaponArt.cooldownMs, mode, activePlayerCount) / 1000).toFixed(1)
    : null;

  // Durability telemetry for weapons
  const durMax = weaponInstance?.maxDurability ?? itemDef?.stats.maxDurability ?? null;
  const durCur = weaponInstance?.currentDurability ?? durMax;
  const hasDurability =
    (weaponInstance ? !weaponInstance.isUnarmed && weaponInstance.hasDurability !== false : itemDef?.itemType === 'WEAPON' && itemDef.stats.hasDurability !== false) &&
    durMax !== null;
  const durPct = hasDurability && durMax ? Math.max(0, Math.min(100, ((durCur ?? durMax) / Math.max(1, durMax)) * 100)) : null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-stone-950/82 backdrop-blur-[3px] p-2.5 sm:p-4"
      onClick={() => closeInspect()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-h-[94dvh] flex flex-col rounded-2xl bg-[#16100c] border-2 shadow-[0_24px_70px_rgba(0,0,0,0.85)] overflow-hidden ${
          isCompactLandscape ? 'max-w-[540px]' : 'max-w-[560px]'
        }`}
        style={{
          borderColor: `${rarityColor}aa`,
          boxShadow: `0 0 36px ${rarityColor}24, 0 24px 60px rgba(0,0,0,0.85)`,
        }}
      >
        {/* Top Accent Glow Header */}
        <div
          className="relative px-4 pt-3.5 pb-3 border-b border-stone-800/90 shrink-0"
          style={{
            background: `linear-gradient(135deg, ${rarityColor}22 0%, rgba(22,16,12,0.96) 65%)`,
          }}
        >
          <div className="flex items-start gap-3">
            {/* Large 2D Icon Frame with Rarity Aura */}
            <div
              className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-stone-950/90 border-2 flex items-center justify-center shrink-0 overflow-hidden"
              style={{
                borderColor: rarityColor,
                boxShadow: `inset 0 0 20px ${rarityColor}33, 0 0 18px ${rarityColor}28`,
              }}
            >
              {renderAssetVisual(
                isCurrency ? currencyDef!.iconUrl : itemDef?.iconUrl,
                accentColor,
                isCurrency ? 'CURRENCY' : itemDef?.itemType ?? 'WEAPON',
                itemDef?.weaponClass,
                currencyDef?.symbol
              )}
            </div>

            {/* Title + Badges */}
            <div className="min-w-0 flex-1 pr-8">
              <div className="flex items-center gap-1.5 flex-wrap">
                {rarityLabel && (
                  <span
                    className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider border"
                    style={{
                      color: rarityColor,
                      borderColor: `${rarityColor}77`,
                      backgroundColor: `${rarityColor}1a`,
                    }}
                  >
                    {rarityLabel}
                  </span>
                )}
                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide bg-stone-900/90 border border-stone-700/80 text-stone-300">
                  {typeLabel}
                </span>
                {weaponCompat && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wide border ${
                      weaponCompat.slotRole === 'PRIMARY'
                        ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                        : weaponCompat.slotRole === 'SECONDARY'
                          ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                          : 'bg-purple-500/20 border-purple-400/60 text-purple-200'
                    }`}
                  >
                    {getWeaponSlotBadgeText(weaponCompat.slotRole, lang)}
                  </span>
                )}
                {elementMeta && (
                  <span
                    className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wide border"
                    style={{
                      color: elementMeta.color,
                      borderColor: `${elementMeta.color}66`,
                      backgroundColor: `${elementMeta.color}18`,
                    }}
                  >
                    ✦ {elementMeta.label[lang]}
                  </span>
                )}
              </div>

              <h3
                className="font-display font-extrabold text-base sm:text-lg leading-tight mt-1 truncate"
                style={{ color: isCurrency ? accentColor : rarityColor }}
              >
                {title}
              </h3>

              {ownedCount !== null && (
                <div className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-amber-200/90">
                  {isCurrency ? (
                    <>
                      <Coins className="w-3.5 h-3.5 text-amber-400" />
                      <span>
                        {tr(lang, 'Đang sở hữu:', 'Owned:')} {ownedCount.toLocaleString()} {currencyDef!.symbol}
                      </span>
                    </>
                  ) : (
                    <span>
                      {tr(lang, 'Trong túi:', 'In Bag:')} x{ownedCount}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Close Button (>=44px touch target) */}
            <button
              type="button"
              onClick={() => closeInspect()}
              aria-label={tr(lang, 'Đóng', 'Close')}
              className="absolute top-2.5 right-2.5 w-11 h-11 rounded-xl bg-stone-900/85 hover:bg-stone-800 border border-stone-700 text-stone-200 flex items-center justify-center transition active:scale-95"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
          {/* 1. Dynamic Stats Telemetry Grid */}
          {isCurrency && currencyDef && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              <StatPill
                label={tr(lang, 'Ký hiệu', 'Symbol')}
                value={currencyDef.symbol || '✦'}
                accent="text-amber-300"
              />
              <StatPill
                label={tr(lang, 'Số dư hiện tại', 'Your Balance')}
                value={player.embers.toLocaleString()}
                accent="text-yellow-300"
              />
              <StatPill
                label={tr(lang, 'Tích trữ tối đa', 'Max Capacity')}
                value={currencyDef.maxStack.toLocaleString()}
                accent="text-stone-200"
              />
            </div>
          )}

          {!isCurrency && (itemDef?.itemType === 'WEAPON' || weaponInstance) && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <StatPill
                  label={tr(lang, 'Sát thương', 'Attack')}
                  value={`+${weaponInstance?.damageBonus ?? itemDef?.stats.damageBonus ?? 0} ATK`}
                  accent="text-amber-300"
                />
                <StatPill
                  label={tr(lang, 'Tốc độ đánh', 'Speed')}
                  value={`${weaponInstance?.attackSpeedMultiplier ?? itemDef?.stats.attackSpeedMultiplier ?? 1}×`}
                  accent="text-sky-300"
                />
                <StatPill
                  label={tr(lang, 'Chí mạng', 'Crit')}
                  value={`+${Math.round((weaponInstance?.critChanceBonus ?? itemDef?.stats.critChanceBonus ?? 0) * 100)}%`}
                  accent="text-yellow-300"
                />
                <StatPill
                  label={tr(lang, 'Tầm đánh', 'Range')}
                  value={`${weaponInstance?.range ?? itemDef?.stats.range ?? 2}m`}
                  accent="text-emerald-300"
                />
              </div>

              {weaponCompat && weaponCompat.compatibleClasses.length > 0 && (
                <div className="rounded-xl bg-stone-950/90 border border-stone-800 px-3 py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    <span>{tr(lang, 'Lớp Nhân Vật Có Thể Sử Dụng', 'Compatible Character Classes')}</span>
                    <span className={weaponCompat.activeCharSlot ? 'text-emerald-300' : 'text-rose-400'}>
                      {weaponCompat.activeCharSlot
                        ? weaponCompat.activeCharSlot === 'PRIMARY'
                          ? tr(lang, '✓ Dùng làm Vũ khí Chính', '✓ Usable as Primary')
                          : tr(lang, '✓ Dùng làm Vũ khí Phụ', '✓ Usable as Secondary')
                        : tr(lang, '✕ Nhân vật hiện tại không dùng được', '✕ Incompatible with current class')}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {weaponCompat.compatibleClasses.map((cls) => {
                      const slotHint =
                        cls.slots.length === 2
                          ? tr(lang, 'Chính/Phụ', 'Pri/Sec')
                          : cls.slots[0] === 'PRIMARY'
                            ? tr(lang, 'Chính', 'Primary')
                            : tr(lang, 'Phụ', 'Secondary');
                      return (
                        <span
                          key={cls.id}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                            cls.isActive ? 'ring-1 ring-amber-300/80' : ''
                          }`}
                          style={{
                            color: cls.colorHex,
                            borderColor: `${cls.colorHex}66`,
                            backgroundColor: `${cls.colorHex}18`,
                          }}
                        >
                          <span>{lang === 'en' ? cls.name.en : cls.name.vi}</span>
                          <span className="text-[9px] opacity-80">({slotHint})</span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {hasDurability && durMax !== null && durPct !== null && (
                <div className="rounded-xl bg-stone-950/90 border border-stone-800 px-3 py-2 space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="text-stone-400 font-semibold">
                      {tr(lang, 'Độ bền vũ khí', 'Weapon Durability')}
                    </span>
                    <span
                      className={`font-extrabold ${
                        durPct <= 25 ? 'text-rose-400' : durPct <= 50 ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {durCur}/{durMax} ({Math.round(durPct)}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-stone-900 border border-stone-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        durPct <= 25 ? 'bg-rose-500' : durPct <= 50 ? 'bg-amber-400' : 'bg-emerald-400'
                      }`}
                      style={{ width: `${durPct}%` }}
                    />
                  </div>
                </div>
              )}

              {weaponArt && (
                <div
                  className="rounded-xl bg-stone-950/90 border px-3 py-2"
                  style={{ borderColor: `${weaponArt.colorHex}55` }}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span style={{ color: weaponArt.colorHex }}>
                      ⚔ [R] {WEAPON_ART_TEXT_I18N[lang][weaponArt.kind].name}
                    </span>
                    <span className="text-[10px] font-mono text-stone-300">
                      CD {weaponArtCdSec}s
                      {(weaponInstance?.staminaCostSkill ?? itemDef?.stats.staminaCostSkill ?? 0) > 0 &&
                        ` • ${weaponInstance?.staminaCostSkill ?? itemDef?.stats.staminaCostSkill} ${tr(lang, 'Thể lực', 'STA')}`}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-300 mt-0.5 leading-relaxed">
                    {WEAPON_ART_TEXT_I18N[lang][weaponArt.kind].desc}
                  </p>
                </div>
              )}
            </div>
          )}

          {!isCurrency && itemDef && itemDef.itemType === 'MANA_STONE' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              <StatPill
                label={tr(lang, 'Cấp Ma Thạch', 'Stone Tier')}
                value={`Tier ${itemDef.stats.tier ?? 1} / 10`}
                accent="text-purple-300"
              />
              <StatPill
                label={tr(lang, 'Tỷ giá quy đổi', 'Exchange Rate')}
                value={`1 = ${itemDef.stats.exchangeValue ?? itemDef.sellPrice ?? 10} ${primaryCurrency.symbol}`}
                accent="text-amber-300"
              />
              <StatPill
                label={tr(lang, 'Tổng giá trị túi', 'Owned Value')}
                value={`${((itemBag[itemDef.id] ?? 0) * (itemDef.stats.exchangeValue ?? itemDef.sellPrice ?? 10)).toLocaleString()} ${primaryCurrency.symbol}`}
                accent="text-yellow-300"
              />
            </div>
          )}

          {!isCurrency && itemDef && itemDef.itemType !== 'WEAPON' && itemDef.itemType !== 'MANA_STONE' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {itemDef.itemType === 'CONSUMABLE_HP' && (
                <StatPill
                  label={tr(lang, 'Hồi máu', 'HP Restore')}
                  value={
                    (itemDef.stats.healPct ?? 0) > 0
                      ? `+${Math.round((itemDef.stats.healPct ?? 0.4) * 100)}% Max HP`
                      : `+${itemDef.stats.healFlat ?? 50} HP`
                  }
                  accent="text-rose-300"
                />
              )}
              {itemDef.itemType === 'CONSUMABLE_STAMINA' && (
                <>
                  <StatPill
                    label={tr(lang, 'Hồi Thể Lực', 'Stamina')}
                    value={
                      (itemDef.stats.staminaRestorePct ?? 0) > 0
                        ? `+${Math.round((itemDef.stats.staminaRestorePct ?? 0) * 100)}%`
                        : `+${itemDef.stats.staminaRestoreFlat ?? 45}`
                    }
                    accent="text-cyan-300"
                  />
                  {(itemDef.stats.staminaRegenBuffSec ?? 0) > 0 && (
                    <StatPill
                      label={tr(lang, 'Buff hồi phục', 'Regen Buff')}
                      value={`+${Math.round(((itemDef.stats.staminaRegenBuffMult ?? 1.3) - 1) * 100)}% (${itemDef.stats.staminaRegenBuffSec}s)`}
                      accent="text-sky-300"
                    />
                  )}
                  {itemDef.stats.clearsExhausted && (
                    <StatPill
                      label={tr(lang, 'Hiệu ứng đặc biệt', 'Special')}
                      value={tr(lang, 'Xóa Kiệt Sức', 'Clears Exhaust')}
                      accent="text-emerald-300"
                    />
                  )}
                </>
              )}
              {itemDef.itemType === 'TORCH' && (
                <>
                  <StatPill
                    label={tr(lang, 'Thời lượng', 'Duration')}
                    value={`${itemDef.stats.durationSec ?? 20}s`}
                    accent="text-orange-300"
                  />
                  <StatPill
                    label={tr(lang, 'Bán kính sáng', 'Light Radius')}
                    value={`${itemDef.stats.lightRadius ?? 14}m`}
                    accent="text-amber-300"
                  />
                </>
              )}
              {itemDef.itemType === 'TACTICAL' && (
                <>
                  <StatPill
                    label={tr(lang, 'Phạm vi', 'Radius')}
                    value={`${itemDef.stats.effectRadius ?? 4.5}m`}
                    accent="text-purple-300"
                  />
                  {itemDef.stats.tacticalKind === 'BEAR_TRAP' ? (
                    <>
                      <StatPill
                        label={tr(lang, 'Sát thương', 'Damage')}
                        value={`${itemDef.stats.damage ?? 20}`}
                        accent="text-rose-300"
                      />
                      <StatPill
                        label={tr(lang, 'Trói chân', 'Root')}
                        value={`${itemDef.stats.rootSec ?? 2.5}s`}
                        accent="text-amber-300"
                      />
                    </>
                  ) : (
                    <StatPill
                      label={tr(lang, 'Thời lượng khói', 'Cloud Duration')}
                      value={`${itemDef.stats.durationSec ?? 6}s`}
                      accent="text-sky-300"
                    />
                  )}
                </>
              )}
              {itemDef.itemType === 'AMMO' && (
                <StatPill
                  label={tr(lang, 'Bổ sung tên', 'Refill')}
                  value={`+${itemDef.stats.ammoAmount ?? 30}`}
                  accent="text-amber-300"
                />
              )}
              {itemDef.itemType === 'REPAIR_ITEM' && (
                <StatPill
                  label={tr(lang, 'Phục hồi độ bền', 'Repair')}
                  value={
                    (itemDef.stats.repairPct ?? 0) > 0
                      ? `+${Math.round((itemDef.stats.repairPct ?? 1) * 100)}%`
                      : `+${itemDef.stats.repairFlat ?? 40}`
                  }
                  accent="text-emerald-300"
                />
              )}
              {itemDef.cooldownSec > 0 && (
                <StatPill
                  label={tr(lang, 'Hồi chiêu', 'Cooldown')}
                  value={`${itemDef.cooldownSec}s`}
                  accent="text-stone-200"
                />
              )}
              <StatPill
                label={tr(lang, 'Xếp chồng', 'Max Stack')}
                value={`x${itemDef.maxStack}`}
                accent="text-stone-300"
              />
            </div>
          )}

          {/* Economy strip (Buy/Sell prices for non-currency items) */}
          {!isCurrency && itemDef && (itemDef.buyPrice > 0 || itemDef.sellPrice > 0) && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-stone-300 px-1">
              {itemDef.shopEnabled && itemDef.buyPrice > 0 && (
                <span>
                  {tr(lang, 'Giá mua:', 'Buy:')}{' '}
                  <strong className="text-amber-300">
                    {itemDef.buyPrice} {primaryCurrency.symbol} {primaryCurName}
                  </strong>
                </span>
              )}
              {itemDef.itemType !== 'MANA_STONE' && itemDef.sellPrice > 0 && (
                <span>
                  {tr(lang, 'Giá trị:', 'Value:')}{' '}
                  <strong className="text-stone-200">
                    {itemDef.sellPrice} {primaryCurrency.symbol}
                  </strong>
                </span>
              )}
            </div>
          )}

          {/* 2. Description */}
          {description && (
            <div className="rounded-xl bg-stone-900/70 border border-stone-800/90 p-3">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300/90 mb-1">
                {tr(lang, 'Mô tả công dụng', 'Description')}
              </div>
              <p className="text-xs text-stone-200 leading-relaxed">{description}</p>
            </div>
          )}

          {/* 3. Origin & Usage Tip */}
          {(origin || usageTip) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {origin && (
                <div className="rounded-xl bg-stone-900/65 border border-stone-800/90 p-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-sky-300 mb-1">
                    <Compass className="w-3.5 h-3.5 shrink-0" />
                    <span>{tr(lang, 'Nguồn gốc / Nơi tìm', 'Origin & Source')}</span>
                  </div>
                  <p className="text-[11px] text-stone-300 leading-relaxed">{origin}</p>
                </div>
              )}
              {usageTip && (
                <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/35 p-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300 mb-1">
                    <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                    <span>{tr(lang, 'Mẹo chiến đấu', 'Tactical Tip')}</span>
                  </div>
                  <p className="text-[11px] text-emerald-100/85 leading-relaxed">{usageTip}</p>
                </div>
              )}
            </div>
          )}

          {/* 4. Lore & Flavor Quote Chronicle */}
          {(flavorQuote || lore) && (
            <div
              className="rounded-xl bg-[#1d150e]/95 border p-3.5 space-y-2"
              style={{ borderColor: `${rarityColor}44` }}
            >
              <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest text-amber-300">
                <BookOpen className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Biên Niên Sử & Cốt Truyện', 'Chronicle & Lore')}</span>
              </div>
              {flavorQuote && (
                <div className="flex items-start gap-2 pl-2 border-l-2 border-amber-400/70">
                  <Quote className="w-3.5 h-3.5 text-amber-400/70 shrink-0 mt-0.5" />
                  <p className="text-xs italic text-amber-200/95 leading-relaxed">{flavorQuote}</p>
                </div>
              )}
              {lore && (
                <p className="text-xs text-stone-300/95 leading-relaxed whitespace-pre-line">
                  {lore}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
