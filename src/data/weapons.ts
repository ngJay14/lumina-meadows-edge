import { Rarity, WeaponData } from '../types/game';
import { GameBalanceConfig, getLiveGameConfig } from './gameConfig';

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
    name: 'No Bow',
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
