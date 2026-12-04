import { GameMode, PerkId, TacticalItemKind, WeaponArtKind, WeaponData } from '../types/game';
import { getLiveGameConfig } from './gameConfig';
import { getLocalizedWeaponBaseName, Language } from '../i18n/translations';

export interface PerkDefinition {
  id: PerkId;
  name: string;
  shortDesc: string;
  accentColor: string;
}

export const PERK_LEVEL_MILESTONES = [3, 6, 9, 12] as const;

export const PERK_CATALOG: PerkDefinition[] = [
  {
    id: 'MUD_RESIST',
    name: 'Kháng Lầy',
    shortDesc: 'Giảm 70% hiệu ứng làm chậm từ vũng lầy & bùn Boss',
    accentColor: '#a3e635',
  },
  {
    id: 'BUSH_ASSASSIN',
    name: 'Sát Thủ Bụi Rậm',
    shortDesc: 'Đòn đánh đầu tiên khi đang ẩn thân chắc chắn Chí mạng (100% Crit)',
    accentColor: '#34d399',
  },
  {
    id: 'LIFESTEAL',
    name: 'Hút Máu',
    shortDesc: 'Hồi máu bằng 8% tổng sát thương cận chiến gây ra',
    accentColor: '#fb7185',
  },
  {
    id: 'WIND_STEP',
    name: 'Bước Chân Gió',
    shortDesc: 'Sau khi lộn né (Space), tăng +25% tốc chạy trong 2.0s',
    accentColor: '#38bdf8',
  },
  {
    id: 'BOW_MASTER',
    name: 'Bậc Thầy Cung Tên',
    shortDesc: 'Giảm 30% thời gian hồi tên & tăng +15% tốc độ bay mũi tên',
    accentColor: '#c084fc',
  },
  {
    id: 'LIGHT_ARMOR',
    name: 'Giáp Ánh Sáng',
    shortDesc: 'Tăng ngay +15% MaxHP (kèm hồi lượng máu tăng) & +3 DEF',
    accentColor: '#fbbf24',
  },
];

export function rollPerkChoices(owned: PerkId[], count = 3): PerkId[] {
  const pool = PERK_CATALOG.map((p) => p.id).filter((id) => !owned.includes(id));
  const source = pool.length >= count ? [...pool] : PERK_CATALOG.map((p) => p.id);
  const picked: PerkId[] = [];
  while (picked.length < count && source.length > 0) {
    const idx = Math.floor(Math.random() * source.length);
    picked.push(source.splice(idx, 1)[0]);
  }
  return picked;
}

export interface WeaponArtDef {
  kind: WeaponArtKind;
  name: string;
  cooldownMs: number;
  description: string;
  colorHex: string;
}

export const BASE_DODGE_COOLDOWN_MS = 1800;

/**
 * Scales Dodge & Weapon Art cooldowns by active player count in Co-op & PvP
 * (prevents continuous rolling / skill spam & keeps big multiplayer battles tactical):
 * - SOLO: 1.00×
 * - 2p:   1.16× | 3p: 1.32× | 4p: 1.48× | 5p: 1.64×
 */
export function getMultiplayerCooldownScale(mode: GameMode, playerCount = 1): number {
  if (mode === 'SOLO') return 1.0;
  const clamped = Math.max(1, Math.min(5, Math.round(playerCount || 1)));
  return 1 + (clamped - 1) * getLiveGameConfig().cooldowns.multiplayerScaleStep;
}

export function getScaledDodgeCooldownMs(mode: GameMode, playerCount = 1): number {
  return Math.round(
    getLiveGameConfig().cooldowns.dodgeBaseMs * getMultiplayerCooldownScale(mode, playerCount)
  );
}

export function getScaledWeaponArtCooldownMs(
  baseCooldownMs: number,
  mode: GameMode,
  playerCount = 1
): number {
  return Math.round(baseCooldownMs * getMultiplayerCooldownScale(mode, playerCount));
}

export const WEAPON_ART_DEFS: Record<WeaponArtKind, WeaponArtDef> = {
  DASH_SLASH: {
    kind: 'DASH_SLASH',
    name: 'Dash Slash',
    cooldownMs: 10500,
    description: 'Lướt 4.5m xuyên mục tiêu, gây 1.6× sát thương cận chiến',
    colorHex: '#4ade80',
  },
  SOLAR_WHIRLWIND: {
    kind: 'SOLAR_WHIRLWIND',
    name: 'Solar Whirlwind',
    cooldownMs: 13000,
    description: 'Xoay 360° (3.2m), gây 1.8× sát thương + Đẩy lùi + Cháy 6 HP/s (3s)',
    colorHex: '#f97316',
  },
  RADIANT_WAVE: {
    kind: 'RADIANT_WAVE',
    name: 'Radiant Wave',
    cooldownMs: 13500,
    description: 'Phóng kiếm khí 12m xuyên vật cản, gây 1.7× sát thương',
    colorHex: '#fde047',
  },
  STARLIGHT_VOLLEY: {
    kind: 'STARLIGHT_VOLLEY',
    name: 'Starlight Volley',
    cooldownMs: 10500,
    description: 'Bắn 3 mũi tên tinh thể hình quạt (0.85× mỗi tên, tốn 1 tên)',
    colorHex: '#a855f7',
  },
};

export function getWeaponArtForWeapon(weapon: WeaponData): WeaponArtDef | null {
  if (weapon.rarity === 'COMMON') return null;
  const id = weapon.id.toLowerCase();
  const cd = getLiveGameConfig().cooldowns;
  if (id.startsWith('meadow-blade')) {
    return { ...WEAPON_ART_DEFS.DASH_SLASH, cooldownMs: cd.dashSlashMs };
  }
  if (id.startsWith('sunfire-claymore')) {
    return { ...WEAPON_ART_DEFS.SOLAR_WHIRLWIND, cooldownMs: cd.solarWhirlwindMs };
  }
  if (id.startsWith('luminas-lightbringer')) {
    return { ...WEAPON_ART_DEFS.RADIANT_WAVE, cooldownMs: cd.radiantWaveMs };
  }
  if (id.startsWith('starlight-longbow')) {
    return { ...WEAPON_ART_DEFS.STARLIGHT_VOLLEY, cooldownMs: cd.starlightVolleyMs };
  }
  return null;
}

/**
 * Resolves the active Weapon Art available to the player (prioritizes equipped Rare+ Melee,
 * falling back to equipped Rare+ Bow if melee is Common).
 */
export function getActivePlayerWeaponArt(
  equippedMelee: WeaponData,
  equippedBow: WeaponData
): { art: WeaponArtDef; source: 'MELEE' | 'BOW'; weapon: WeaponData } | null {
  const meleeArt = getWeaponArtForWeapon(equippedMelee);
  if (meleeArt) return { art: meleeArt, source: 'MELEE', weapon: equippedMelee };
  const bowArt = getWeaponArtForWeapon(equippedBow);
  if (bowArt) return { art: bowArt, source: 'BOW', weapon: equippedBow };
  return null;
}

export const FORGE_UPGRADE_COSTS = [30, 60, 100] as const;

export const SHOP_PRICES = {
  POTION: 20,
  ARROWS: 15,
  TORCH: 20,
  SMOKE_BOMB: 25,
  BEAR_TRAP: 30,
} as const;

export const MAX_TORCHES = 5;
export const TORCH_DURATION_MS = 20000;
export const TORCH_FADE_MS = 2000;

export const TACTICAL_ITEM_META: Record<
  TacticalItemKind,
  { name: string; shortName: string; cost: number; desc: string; color: string }
> = {
  SMOKE_BOMB: {
    name: 'Bom Khói',
    shortName: 'Khói',
    cost: SHOP_PRICES.SMOKE_BOMB,
    desc: 'Tạo màn khói 3.2m (5s) giúp ẩn thân tức thì như bụi rậm',
    color: '#94a3b8',
  },
  BEAR_TRAP: {
    name: 'Bẫy Gấu',
    shortName: 'Bẫy',
    cost: SHOP_PRICES.BEAR_TRAP,
    desc: 'Gây 20 ST & trói chân 2.0s khi kẻ địch bước vào (ẩn trong bụi rậm)',
    color: '#ef4444',
  },
};

export function getWeaponDisplayName(w: WeaponData, lang: Language = 'vi'): string {
  const base = getLocalizedWeaponBaseName(w.id || w.name, lang);
  const lv = w.upgradeLevel ?? 0;
  return lv > 0 ? `${base} +${lv}` : base;
}
