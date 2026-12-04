import { Rarity, WeaponData } from '../types/game';
import { getLiveGameConfig } from './gameConfig';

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

export const STARTER_MELEE = WEAPON_POOL[0]; // Rusty Short Sword
export const STARTER_BOW = WEAPON_POOL[4]; // Hunter's Shortbow
export const LEGENDARY_SWORD = WEAPON_POOL[3]; // Lumina's Lightbringer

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

export function getEffectiveWeaponDamageBonus(weapon: WeaponData): number {
  const base = getConfiguredWeaponBaseDamage(weapon.id, weapon.damageBonus);
  const upgradeBonus = (weapon.upgradeLevel ?? 0) * 5;
  return base + upgradeBonus;
}

export function withLiveWeaponConfig(weapon: WeaponData): WeaponData {
  return {
    ...weapon,
    damageBonus: getEffectiveWeaponDamageBonus(weapon),
  };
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
