import { Rarity, WeaponData, WeaponType } from '../types/game';
import { GameBalanceConfig, getLiveGameConfig } from './gameConfig';
import type { CharacterDefinition } from '../../shared/characterTypes.mjs';
import {
  CHARACTER_ARCHETYPE_META,
  getDefaultWeaponConfigForArchetype,
  resolveWeaponSlotForCharacter,
} from '../../shared/characterTypes.mjs';

export const WEAPON_POOL: WeaponData[] = [
  {
    id: 'rusty-short-sword',
    name: 'Rusty Short Sword',
    type: 'SWORD',
    rarity: 'COMMON',
    damageBonus: 5,
    attackSpeedMultiplier: 1.0,
    critChanceBonus: 0,
    range: 2.0,
    colorHex: '#bdc3c7',
    modelUrl: '/models/weapon_sword.glb',
    iconUrl: '/icons/items/rusty-short-sword.png',
  },
  {
    id: 'meadow-blade',
    name: 'Meadow Blade',
    type: 'SWORD',
    rarity: 'RARE',
    damageBonus: 12,
    attackSpeedMultiplier: 1.1,
    critChanceBonus: 0.05,
    range: 2.2,
    colorHex: '#2ecc71',
    modelUrl: '/models/weapon_meadow_blade.glb',
    iconUrl: '/icons/items/meadow-blade.png',
  },
  {
    id: 'sunfire-claymore',
    name: 'Sunfire Claymore',
    type: 'GREATSWORD',
    rarity: 'EPIC',
    damageBonus: 24,
    attackSpeedMultiplier: 0.85,
    critChanceBonus: 0.1,
    range: 2.8,
    colorHex: '#e67e22',
    modelUrl: '/models/weapon_sunfire_claymore.glb',
    iconUrl: '/icons/items/sunfire-claymore.png',
  },
  {
    id: 'luminas-lightbringer',
    name: "Lumina's Lightbringer",
    type: 'SWORD',
    rarity: 'LEGENDARY',
    damageBonus: 38,
    attackSpeedMultiplier: 1.2,
    critChanceBonus: 0.2,
    range: 2.6,
    colorHex: '#f1c40f',
    modelUrl: '/models/weapon_lightbringer.glb',
    iconUrl: '/icons/items/luminas-lightbringer.png',
  },
  {
    id: 'hunters-shortbow',
    name: "Hunter's Shortbow",
    type: 'BOW',
    rarity: 'COMMON',
    damageBonus: 6,
    attackSpeedMultiplier: 1.0,
    critChanceBonus: 0,
    range: 14,
    colorHex: '#a0522d',
    modelUrl: '/models/weapon_bow.glb',
    iconUrl: '/icons/items/hunters-shortbow.png',
  },
  {
    id: 'starlight-longbow',
    name: 'Starlight Longbow',
    type: 'BOW',
    rarity: 'EPIC',
    damageBonus: 20,
    attackSpeedMultiplier: 1.15,
    critChanceBonus: 0.15,
    range: 18,
    colorHex: '#9b59b6',
    modelUrl: '/models/weapon_starlight_longbow.glb',
    iconUrl: '/icons/items/starlight-longbow.png',
  },
  // === 16 New Class-Specific Weapons ===
  {
    id: 'oak-buckler',
    name: 'Oak Buckler',
    type: 'SHIELD',
    rarity: 'COMMON',
    damageBonus: 6,
    attackSpeedMultiplier: 1.0,
    critChanceBonus: 0.02,
    range: 2.3,
    colorHex: '#d97706',
    modelUrl: '/models/weapon_oak_buckler.glb',
    iconUrl: '/icons/items/oak-buckler.png',
  },
  {
    id: 'aegis-kite-shield',
    name: 'Aegis Kite Shield',
    type: 'SHIELD',
    rarity: 'EPIC',
    damageBonus: 18,
    attackSpeedMultiplier: 1.05,
    critChanceBonus: 0.08,
    range: 2.8,
    colorHex: '#38bdf8',
    modelUrl: '/models/weapon_aegis_kite_shield.glb',
    iconUrl: '/icons/items/aegis-kite-shield.png',
  },
  {
    id: 'frostbrand-blade',
    name: 'Frostbrand Blade',
    type: 'SWORD',
    rarity: 'RARE',
    damageBonus: 15,
    attackSpeedMultiplier: 1.12,
    critChanceBonus: 0.08,
    range: 2.35,
    colorHex: '#38bdf8',
    modelUrl: '/models/weapon_frostbrand_blade.glb',
    iconUrl: '/icons/items/frostbrand-blade.png',
  },
  {
    id: 'windrunner-bow',
    name: 'Windrunner Bow',
    type: 'BOW',
    rarity: 'RARE',
    damageBonus: 13,
    attackSpeedMultiplier: 1.18,
    critChanceBonus: 0.1,
    range: 16,
    colorHex: '#4ade80',
    modelUrl: '/models/weapon_windrunner_bow.glb',
    iconUrl: '/icons/items/windrunner-bow.png',
  },
  {
    id: 'scout-hand-crossbow',
    name: 'Scout Hand Crossbow',
    type: 'CROSSBOW',
    rarity: 'COMMON',
    damageBonus: 7,
    attackSpeedMultiplier: 1.32,
    critChanceBonus: 0.05,
    range: 13,
    colorHex: '#94a3b8',
    modelUrl: '/models/weapon_scout_crossbow.glb',
    iconUrl: '/icons/items/scout-hand-crossbow.png',
  },
  {
    id: 'astral-repeater',
    name: 'Astral Repeater',
    type: 'CROSSBOW',
    rarity: 'LEGENDARY',
    damageBonus: 30,
    attackSpeedMultiplier: 1.42,
    critChanceBonus: 0.22,
    range: 16,
    colorHex: '#c084fc',
    modelUrl: '/models/weapon_astral_repeater.glb',
    iconUrl: '/icons/items/astral-repeater.png',
  },
  {
    id: 'iron-fang-dagger',
    name: 'Iron Fang Dagger',
    type: 'DAGGER',
    rarity: 'COMMON',
    damageBonus: 6,
    attackSpeedMultiplier: 1.38,
    critChanceBonus: 0.08,
    range: 1.85,
    colorHex: '#cbd5e1',
    modelUrl: '/models/weapon_iron_fang_dagger.glb',
    iconUrl: '/icons/items/iron-fang-dagger.png',
  },
  {
    id: 'venom-stiletto',
    name: 'Venom Stiletto',
    type: 'DAGGER',
    rarity: 'RARE',
    damageBonus: 14,
    attackSpeedMultiplier: 1.44,
    critChanceBonus: 0.14,
    range: 2.0,
    colorHex: '#22c55e',
    modelUrl: '/models/weapon_venom_stiletto.glb',
    iconUrl: '/icons/items/venom-stiletto.png',
  },
  {
    id: 'bloodmoon-twinblade',
    name: 'Bloodmoon Twinblade',
    type: 'DAGGER',
    rarity: 'LEGENDARY',
    damageBonus: 34,
    attackSpeedMultiplier: 1.52,
    critChanceBonus: 0.28,
    range: 2.25,
    colorHex: '#fb7185',
    modelUrl: '/models/weapon_bloodmoon_twinblade.glb',
    iconUrl: '/icons/items/bloodmoon-twinblade.png',
  },
  {
    id: 'shadow-kunai',
    name: 'Shadow Kunai',
    type: 'THROWING',
    rarity: 'COMMON',
    damageBonus: 7,
    attackSpeedMultiplier: 1.35,
    critChanceBonus: 0.1,
    range: 12,
    colorHex: '#a855f7',
    modelUrl: '/models/weapon_shadow_kunai.glb',
    iconUrl: '/icons/items/shadow-kunai.png',
  },
  {
    id: 'eclipse-shuriken',
    name: 'Eclipse Shuriken',
    type: 'THROWING',
    rarity: 'EPIC',
    damageBonus: 21,
    attackSpeedMultiplier: 1.45,
    critChanceBonus: 0.2,
    range: 14,
    colorHex: '#f43f5e',
    modelUrl: '/models/weapon_eclipse_shuriken.glb',
    iconUrl: '/icons/items/eclipse-shuriken.png',
  },
  {
    id: 'apprentice-oak-staff',
    name: 'Apprentice Oak Staff',
    type: 'STAFF',
    rarity: 'COMMON',
    damageBonus: 8,
    attackSpeedMultiplier: 1.05,
    critChanceBonus: 0.05,
    range: 13.5,
    colorHex: '#38bdf8',
    modelUrl: '/models/weapon_oak_staff.glb',
    iconUrl: '/icons/items/apprentice-oak-staff.png',
  },
  {
    id: 'frost-scepter',
    name: 'Frost Scepter',
    type: 'STAFF',
    rarity: 'RARE',
    damageBonus: 17,
    attackSpeedMultiplier: 1.15,
    critChanceBonus: 0.12,
    range: 15,
    colorHex: '#22d3ee',
    modelUrl: '/models/weapon_frost_scepter.glb',
    iconUrl: '/icons/items/frost-scepter.png',
  },
  {
    id: 'astral-archstaff',
    name: 'Astral Archstaff',
    type: 'STAFF',
    rarity: 'LEGENDARY',
    damageBonus: 36,
    attackSpeedMultiplier: 1.22,
    critChanceBonus: 0.22,
    range: 17,
    colorHex: '#c084fc',
    modelUrl: '/models/weapon_astral_archstaff.glb',
    iconUrl: '/icons/items/astral-archstaff.png',
  },
  {
    id: 'lumina-focus-orb',
    name: 'Lumina Focus Orb',
    type: 'ORB',
    rarity: 'COMMON',
    damageBonus: 9,
    attackSpeedMultiplier: 1.15,
    critChanceBonus: 0.08,
    range: 12,
    colorHex: '#38bdf8',
    modelUrl: '/models/weapon_lumina_orb.glb',
    iconUrl: '/icons/items/lumina-focus-orb.png',
  },
  {
    id: 'ashfall-grimoire',
    name: 'Ashfall Grimoire',
    type: 'GRIMOIRE',
    rarity: 'EPIC',
    damageBonus: 23,
    attackSpeedMultiplier: 1.2,
    critChanceBonus: 0.18,
    range: 14,
    colorHex: '#f97316',
    modelUrl: '/models/weapon_ashfall_grimoire.glb',
    iconUrl: '/icons/items/ashfall-grimoire.png',
  },
];

export const RARITY_COLORS: Record<Rarity, string> = {
  COMMON: '#e5e7eb',
  RARE: '#3b82f6',
  EPIC: '#a855f7',
  LEGENDARY: '#f59e0b',
};

export const RARITY_LABELS: Record<Rarity, string> = {
  COMMON: 'Common',
  RARE: 'Rare',
  EPIC: 'Epic',
  LEGENDARY: 'Legendary',
};

export const STARTER_MELEE: WeaponData = {
  ...WEAPON_POOL[0],
  itemDefId: 'rusty-short-sword',
  hasDurability: true,
  currentDurability: 60,
  maxDurability: 60,
  durabilityLossPerHit: 1,
  staminaCostSkill: 25,
};
export const STARTER_BOW: WeaponData = {
  ...WEAPON_POOL[4],
  itemDefId: 'hunters-shortbow',
  hasDurability: true,
  currentDurability: 70,
  maxDurability: 70,
  durabilityLossPerHit: 1,
  staminaCostSkill: 28,
};
export const LEGENDARY_SWORD: WeaponData = {
  ...WEAPON_POOL[3],
  itemDefId: 'luminas-lightbringer',
  hasDurability: true,
  currentDurability: 210,
  maxDurability: 210,
  durabilityLossPerHit: 1,
  staminaCostSkill: 35,
};

export function createUnarmedMeleeFallback(): WeaponData {
  const d = getLiveGameConfig().durability;
  return {
    id: 'unarmed-fists',
    name: 'Unarmed Fists',
    type: 'SWORD',
    rarity: 'COMMON',
    damageBonus: d.unarmedBaseDamage,
    attackSpeedMultiplier: d.unarmedAttackSpeedMult,
    critChanceBonus: 0,
    range: d.unarmedAttackRange,
    colorHex: '#a8a29e',
    hasDurability: false,
    isUnarmed: true,
  };
}

export function createEmptyBowFallback(): WeaponData {
  return {
    id: 'unarmed-no-bow',
    name: 'No Secondary',
    type: 'BOW',
    rarity: 'COMMON',
    damageBonus: 0,
    attackSpeedMultiplier: 1.0,
    critChanceBonus: 0,
    range: 0,
    colorHex: '#78716c',
    hasDurability: false,
    isUnarmed: true,
  };
}

export function getStarterWeaponsForCharacter(
  charDef: Pick<CharacterDefinition, 'archetype' | 'weaponConfig'> | null | undefined
): { primary: WeaponData; secondary: WeaponData } {
  const wc = charDef?.weaponConfig || getDefaultWeaponConfigForArchetype(charDef?.archetype);
  const primBase =
    WEAPON_POOL.find((w) => w.id === wc.defaultPrimaryWeaponId) ||
    WEAPON_POOL.find((w) => wc.allowedPrimaryWeapons.includes(w.type)) ||
    STARTER_MELEE;
  const secBase =
    WEAPON_POOL.find((w) => w.id === wc.defaultSecondaryWeaponId) ||
    WEAPON_POOL.find((w) => wc.allowedSecondaryWeapons.includes(w.type)) ||
    STARTER_BOW;
  return {
    primary: withLiveWeaponConfig({ ...primBase, itemDefId: primBase.id }),
    secondary: withLiveWeaponConfig({ ...secBase, itemDefId: secBase.id }),
  };
}

export function getDefaultDurabilityForRarity(rarity: Rarity): number {
  if (rarity === 'LEGENDARY') return 210;
  if (rarity === 'EPIC') return 135;
  if (rarity === 'RARE') return 95;
  return 60;
}

export function ensureWeaponDurability(weapon: WeaponData): WeaponData {
  if (weapon.isUnarmed || weapon.hasDurability === false) return weapon;
  const maxDur = Math.max(5, Math.round(weapon.maxDurability ?? getDefaultDurabilityForRarity(weapon.rarity)));
  const curDur = weapon.currentDurability !== undefined
    ? Math.max(0, Math.min(maxDur, Math.round(weapon.currentDurability)))
    : maxDur;
  return {
    ...weapon,
    hasDurability: true,
    maxDurability: maxDur,
    currentDurability: curDur,
    durabilityLossPerHit: weapon.durabilityLossPerHit ?? getLiveGameConfig().durability.defaultLossPerHit,
  };
}

export function getConfiguredWeaponBaseDamage(weaponId: string, fallback: number): number {
  const w = getLiveGameConfig().weapons;
  const id = weaponId.toLowerCase();
  if (id.startsWith('rusty-short-sword')) return w.rustyShortSword;
  if (id.startsWith('meadow-blade')) return w.meadowBlade;
  if (id.startsWith('sunfire-claymore')) return w.sunfireClaymore;
  if (id.startsWith('luminas-lightbringer')) return w.luminasLightbringer;
  if (id.startsWith('hunters-shortbow')) return w.huntersShortbow;
  if (id.startsWith('starlight-longbow')) return w.starlightLongbow;
  return fallback;
}

const FORGE_RARITY_COST_MULT: Record<Rarity, number> = {
  COMMON: 1.0,
  RARE: 1.25,
  EPIC: 1.5,
  LEGENDARY: 2.0,
};

export function getForgeUpgradeCost(
  weapon: Pick<WeaponData, 'upgradeLevel' | 'rarity'>,
  forgeCfg: GameBalanceConfig['forge'] = getLiveGameConfig().forge
): number {
  const lv = Math.max(0, Math.round(weapon.upgradeLevel ?? 0));
  const rarityMult = FORGE_RARITY_COST_MULT[weapon.rarity] ?? 1.0;
  return Math.max(1, Math.round(forgeCfg.baseCost * Math.pow(forgeCfg.costMultiplier, lv) * rarityMult));
}

export function getForgeStoneCost(
  weapon: Pick<WeaponData, 'upgradeLevel'>,
  forgeCfg: GameBalanceConfig['forge'] = getLiveGameConfig().forge
): number {
  const lv = Math.max(0, Math.round(weapon.upgradeLevel ?? 0));
  return Math.max(0, Math.round(forgeCfg.stoneBaseCost + lv * forgeCfg.stoneCostStep));
}

export function getForgeSuccessRate(
  nextLevel: number,
  stoneSuccessBonus = 0,
  forgeCfg: GameBalanceConfig['forge'] = getLiveGameConfig().forge
): number {
  const baseRate =
    nextLevel <= forgeCfg.safeLevel
      ? 1.0
      : Math.max(0.15, 1.0 - (nextLevel - forgeCfg.safeLevel) * forgeCfg.successRateDecayPerLevel);
  const total = baseRate + Math.max(0, Number(stoneSuccessBonus) || 0);
  return Math.min(1.0, Math.max(0.05, Math.round(total * 100) / 100));
}

export function computeSingleLevelEnhanceDelta(
  baseDmg: number,
  powerMult = 1.0,
  forgeCfg: GameBalanceConfig['forge'] = getLiveGameConfig().forge
): { atkDelta: number; critDelta: number; durDelta: number } {
  const mult = Math.max(0.5, Number(powerMult) || 1.0);
  const rawAtk = baseDmg * forgeCfg.damagePctPerLevel + forgeCfg.flatDamagePerLevel;
  const atkDelta = Math.max(1, Math.round(rawAtk * mult));
  const critDelta = Math.round(forgeCfg.critBonusPerLevel * mult * 1000) / 1000;
  const durDelta = Math.max(0, Math.round(forgeCfg.durabilityBonusPerLevel * mult));
  return { atkDelta, critDelta, durDelta };
}

export function getWeaponBaseDamage(weapon: WeaponData): number {
  const fallback =
    typeof weapon.baseDamageBonus === 'number' && Number.isFinite(weapon.baseDamageBonus)
      ? weapon.baseDamageBonus
      : weapon.damageBonus;
  return getConfiguredWeaponBaseDamage(weapon.id, fallback);
}

export function getEffectiveWeaponDamageBonus(
  weapon: WeaponData,
  forgeCfg: GameBalanceConfig['forge'] = getLiveGameConfig().forge
): number {
  if (weapon.isUnarmed) {
    return weapon.type === 'BOW' ? 0 : getLiveGameConfig().durability.unarmedBaseDamage;
  }
  const base = getWeaponBaseDamage(weapon);
  const lv = Math.max(0, Math.round(weapon.upgradeLevel ?? 0));
  if (lv === 0) return base;
  if (typeof weapon.enhanceBonusAtk === 'number' && Number.isFinite(weapon.enhanceBonusAtk) && weapon.enhanceBonusAtk > 0) {
    return base + Math.max(lv, Math.round(weapon.enhanceBonusAtk));
  }
  const perLv = computeSingleLevelEnhanceDelta(base, 1.0, forgeCfg);
  return base + perLv.atkDelta * lv;
}

export function getEffectiveWeaponCritBonus(
  weapon: WeaponData,
  forgeCfg: GameBalanceConfig['forge'] = getLiveGameConfig().forge
): number {
  const baseCrit =
    typeof weapon.baseCritChanceBonus === 'number' && Number.isFinite(weapon.baseCritChanceBonus)
      ? weapon.baseCritChanceBonus
      : weapon.critChanceBonus;
  const lv = Math.max(0, Math.round(weapon.upgradeLevel ?? 0));
  if (lv === 0) return baseCrit;
  const bonus =
    typeof weapon.enhanceBonusCrit === 'number' && Number.isFinite(weapon.enhanceBonusCrit)
      ? weapon.enhanceBonusCrit
      : lv * forgeCfg.critBonusPerLevel;
  return Math.min(0.85, Math.round((baseCrit + Math.max(0, bonus)) * 1000) / 1000);
}

export function getEffectiveWeaponMaxDurability(
  weapon: WeaponData,
  forgeCfg: GameBalanceConfig['forge'] = getLiveGameConfig().forge
): number {
  const baseDur =
    typeof weapon.baseMaxDurability === 'number' && Number.isFinite(weapon.baseMaxDurability)
      ? weapon.baseMaxDurability
      : Math.max(5, Math.round(weapon.maxDurability ?? getDefaultDurabilityForRarity(weapon.rarity)));
  const lv = Math.max(0, Math.round(weapon.upgradeLevel ?? 0));
  if (lv === 0) return baseDur;
  const bonus =
    typeof weapon.enhanceBonusDurability === 'number' && Number.isFinite(weapon.enhanceBonusDurability)
      ? weapon.enhanceBonusDurability
      : lv * forgeCfg.durabilityBonusPerLevel;
  return Math.max(5, Math.round(baseDur + Math.max(0, bonus)));
}

export function withLiveWeaponConfig(weapon: WeaponData): WeaponData {
  if (weapon.isUnarmed) {
    return weapon.type === 'BOW' ? createEmptyBowFallback() : createUnarmedMeleeFallback();
  }
  const forgeCfg = getLiveGameConfig().forge;
  const baseDamageBonus = getWeaponBaseDamage(weapon);
  const baseCritChanceBonus =
    typeof weapon.baseCritChanceBonus === 'number' && Number.isFinite(weapon.baseCritChanceBonus)
      ? weapon.baseCritChanceBonus
      : weapon.critChanceBonus;
  const baseMaxDurability =
    typeof weapon.baseMaxDurability === 'number' && Number.isFinite(weapon.baseMaxDurability)
      ? weapon.baseMaxDurability
      : Math.max(5, Math.round(weapon.maxDurability ?? getDefaultDurabilityForRarity(weapon.rarity)));
  const normalized: WeaponData = {
    ...weapon,
    baseDamageBonus,
    baseCritChanceBonus,
    baseMaxDurability,
  };
  return ensureWeaponDurability({
    ...normalized,
    damageBonus: getEffectiveWeaponDamageBonus(normalized, forgeCfg),
    critChanceBonus: getEffectiveWeaponCritBonus(normalized, forgeCfg),
    maxDurability: weapon.hasDurability === false ? weapon.maxDurability : getEffectiveWeaponMaxDurability(normalized, forgeCfg),
  });
}

export function rollMobWeaponDrop(): WeaponData {
  const roll = Math.random();
  let targetRarity: Rarity = 'COMMON';
  if (roll < 0.65) {
    targetRarity = 'COMMON';
  } else if (roll < 0.9) {
    targetRarity = 'RARE';
  } else {
    targetRarity = 'EPIC';
  }

  const candidates = WEAPON_POOL.filter((w) => w.rarity === targetRarity);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)] ?? STARTER_MELEE;
  return withLiveWeaponConfig({
    ...chosen,
    id: `${chosen.id}-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
  });
}

export function createLegendaryDrop(): WeaponData {
  return withLiveWeaponConfig({
    ...LEGENDARY_SWORD,
    id: `${LEGENDARY_SWORD.id}-${Date.now()}`,
  });
}

export function rollAirdropWeaponDrop(): WeaponData {
  const epicsAndLegendaries = WEAPON_POOL.filter(
    (w) => w.rarity === 'EPIC' || w.rarity === 'LEGENDARY'
  );
  const chosen =
    epicsAndLegendaries[Math.floor(Math.random() * epicsAndLegendaries.length)] ?? LEGENDARY_SWORD;
  return withLiveWeaponConfig({
    ...chosen,
    id: `${chosen.id}-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
  });
}

export type WeaponSlotRole = 'PRIMARY' | 'SECONDARY' | 'BOTH' | 'NONE';

export interface CompatibleCharacterClassEntry {
  id: string;
  name: { vi: string; en: string };
  archetype: string;
  colorHex: string;
  slots: ('PRIMARY' | 'SECONDARY')[];
  isActive: boolean;
}

export interface WeaponCompatibilityInfo {
  slotRole: WeaponSlotRole;
  activeCharSlot: 'PRIMARY' | 'SECONDARY' | null;
  compatibleClasses: CompatibleCharacterClassEntry[];
}

export function getWeaponCompatibilityInfo(
  weaponType: WeaponType | string | null | undefined,
  characters: CharacterDefinition[],
  activeCharacterId?: string | null
): WeaponCompatibilityInfo {
  const wc = String(weaponType || '').toUpperCase().trim();
  if (!wc) {
    return { slotRole: 'NONE', activeCharSlot: null, compatibleClasses: [] };
  }

  let anyPrimary = false;
  let anySecondary = false;
  let activeCharSlot: 'PRIMARY' | 'SECONDARY' | null = null;
  const compatibleClasses: CompatibleCharacterClassEntry[] = [];

  const enabledChars = characters.filter((c) => c.isEnabled !== false);
  for (const ch of enabledChars) {
    const wCfg = ch.weaponConfig || getDefaultWeaponConfigForArchetype(ch.archetype);
    const inP = wCfg.allowedPrimaryWeapons.includes(wc);
    const inS = wCfg.allowedSecondaryWeapons.includes(wc);
    if (inP) anyPrimary = true;
    if (inS) anySecondary = true;
    const isActive = Boolean(activeCharacterId && ch.id === activeCharacterId);
    if (isActive) {
      activeCharSlot = resolveWeaponSlotForCharacter(ch, wc);
    }
    if (inP || inS) {
      const slots: ('PRIMARY' | 'SECONDARY')[] = [];
      if (inP) slots.push('PRIMARY');
      if (inS) slots.push('SECONDARY');
      const archMeta = (CHARACTER_ARCHETYPE_META as Record<string, { colorHex?: string }>)[ch.archetype];
      compatibleClasses.push({
        id: ch.id,
        name: ch.name,
        archetype: ch.archetype,
        colorHex: archMeta?.colorHex || '#f59e0b',
        slots,
        isActive,
      });
    }
  }

  let slotRole: WeaponSlotRole = 'NONE';
  if (anyPrimary && anySecondary) slotRole = 'BOTH';
  else if (anyPrimary) slotRole = 'PRIMARY';
  else if (anySecondary) slotRole = 'SECONDARY';
  else {
    // Fallback if character catalog hasn't loaded yet
    slotRole = ['SHIELD', 'CROSSBOW', 'THROWING', 'ORB', 'GRIMOIRE'].includes(wc) ? 'SECONDARY' : 'PRIMARY';
  }

  return { slotRole, activeCharSlot, compatibleClasses };
}

export function getWeaponSlotBadgeText(
  slotRole: WeaponSlotRole,
  lang: 'vi' | 'en'
): string {
  if (slotRole === 'PRIMARY') return lang === 'en' ? 'Primary [LMB]' : 'Vũ khí Chính [LMB]';
  if (slotRole === 'SECONDARY') return lang === 'en' ? 'Secondary [RMB]' : 'Vũ khí Phụ [RMB]';
  if (slotRole === 'BOTH') return lang === 'en' ? 'Primary / Secondary' : 'Chính / Phụ';
  return lang === 'en' ? 'Weapon' : 'Vũ khí';
}

export interface WeaponSellPriceBreakdown {
  price: number;
  basePrice: number;
  durabilityPct: number;
  durabilityFactor: number;
  upgradeMult: number;
}

export function computeWeaponSellPrice(
  weapon: WeaponData,
  itemDef?: { buyPrice?: number; sellPrice?: number } | null,
  cfg: GameBalanceConfig['weaponSell'] = getLiveGameConfig().weaponSell
): WeaponSellPriceBreakdown {
  if (weapon.isUnarmed) {
    return { price: 0, basePrice: 0, durabilityPct: 100, durabilityFactor: 1, upgradeMult: 1 };
  }
  const fallbackByRarity =
    weapon.rarity === 'LEGENDARY'
      ? cfg.fallbackLegendaryPrice
      : weapon.rarity === 'EPIC'
        ? cfg.fallbackEpicPrice
        : weapon.rarity === 'RARE'
          ? cfg.fallbackRarePrice
          : cfg.fallbackCommonPrice;

  const basePrice =
    itemDef && typeof itemDef.sellPrice === 'number' && itemDef.sellPrice > 0
      ? Math.round(itemDef.sellPrice)
      : itemDef && typeof itemDef.buyPrice === 'number' && itemDef.buyPrice > 0
        ? Math.max(1, Math.round(itemDef.buyPrice * cfg.baseSellRatio))
        : Math.max(1, Math.round(fallbackByRarity * cfg.baseSellRatio));

  const upgradeLv = Math.max(0, Math.round(weapon.upgradeLevel ?? 0));
  const upgradeMult = 1 + upgradeLv * cfg.upgradeBonusPerLevelPct;

  let durRatio = 1;
  if (weapon.hasDurability !== false) {
    const maxDur = Math.max(1, weapon.maxDurability ?? getDefaultDurabilityForRarity(weapon.rarity));
    const curDur = Math.max(0, Math.min(maxDur, weapon.currentDurability ?? maxDur));
    durRatio = curDur / maxDur;
  }
  const durabilityPct = Math.round(durRatio * 100);
  const durabilityFactor =
    cfg.minDurabilityPriceRatio +
    (1 - cfg.minDurabilityPriceRatio) * Math.pow(durRatio, cfg.durabilityExponent);

  const price = Math.max(1, Math.round(basePrice * upgradeMult * durabilityFactor));
  return { price, basePrice, durabilityPct, durabilityFactor, upgradeMult };
}
