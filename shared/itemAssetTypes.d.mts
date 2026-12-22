import type { AssetAmbientVfxConfig } from './mapAssetTypes.mjs';

export type ItemAssetType =
  | 'WEAPON'
  | 'CONSUMABLE_HP'
  | 'CONSUMABLE_STAMINA'
  | 'TORCH'
  | 'TACTICAL'
  | 'AMMO'
  | 'REPAIR_ITEM'
  | 'MANA_STONE'
  | 'ENHANCE_STONE';

export type ItemWeaponClass =
  | 'SWORD'
  | 'GREATSWORD'
  | 'BOW'
  | 'STAFF'
  | 'SPEAR'
  | 'DAGGER'
  | 'SHIELD'
  | 'CROSSBOW'
  | 'THROWING'
  | 'ORB'
  | 'GRIMOIRE';
export type WeaponCombatStyle = 'MELEE' | 'RANGED_ARROW' | 'RANGED_MAGIC' | 'RANGED_THROWN' | 'SHIELD_BASH';
export type WeaponSlotPreference = 'PRIMARY' | 'SECONDARY' | 'ANY';
export type ItemRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';
export type ItemElement = 'NONE' | 'LIGHT' | 'FIRE' | 'FROST' | 'NATURE' | 'WIND' | 'VOID' | 'BLOOD';
export type RepairTargetScope = 'ALL_WEAPONS' | 'MELEE_ONLY' | 'BOW_ONLY' | 'SPECIFIC_ITEM';

export interface LocalizedLabel {
  vi: string;
  en: string;
}

export interface ItemTransformConfig {
  defaultScale: number;
  offsetY: number;
  rotationYDeg: number;
  tintHex: string;
  emissiveHex: string;
}

export interface ItemAnimationConfig {
  idleDropClip: string;
  equipSwingClip: string;
  useClip: string;
  breakClip: string;
  animSpeed: number;
  crossfadeSec: number;
}

export interface ItemModelMeta {
  meshCount: number;
  triangleCount: number;
  nodeNames: string[];
  animations: Array<{ name: string; durationSec: number }>;
}

export interface CurrencyDefinition {
  id: string;
  slug: string;
  isPrimary: boolean;
  name: LocalizedLabel;
  description: LocalizedLabel;
  element?: ItemElement;
  flavorQuote?: LocalizedLabel;
  lore?: LocalizedLabel;
  origin?: LocalizedLabel;
  usageTip?: LocalizedLabel;
  symbol: string;
  colorHex: string;
  iconBlobSha256: string | null;
  iconUrl: string | null;
  modelBlobSha256: string | null;
  defaultModelPath: string;
  modelUrl: string;
  modelMeta: ItemModelMeta;
  transform: ItemTransformConfig;
  ambientVfx: AssetAmbientVfxConfig;
  maxStack: number;
  isBuiltin: boolean;
  updatedAt?: string;
}

export interface ItemStatsConfig {
  // Weapon stats
  damageBonus?: number;
  attackSpeedMultiplier?: number;
  critChanceBonus?: number;
  range?: number;
  weaponArt?: 'DASH_SLASH' | 'SOLAR_WHIRLWIND' | 'RADIANT_WAVE' | 'STARLIGHT_VOLLEY';
  staminaCostAttack?: number;
  staminaCostSkill?: number;
  hasDurability?: boolean;
  maxDurability?: number;
  durabilityLossPerHit?: number;
  lowDurabilityWarnPct?: number;

  // HP Potion stats
  healPct?: number;
  healFlat?: number;

  // Stamina Consumable stats
  staminaRestoreFlat?: number;
  staminaRestorePct?: number;
  staminaRegenBuffMult?: number;
  staminaRegenBuffSec?: number;
  clearsExhausted?: boolean;

  // Torch stats
  durationSec?: number;
  lightRadius?: number;
  lightIntensity?: number;

  // Tactical stats (SMOKE_BOMB / BEAR_TRAP)
  tacticalKind?: 'SMOKE_BOMB' | 'BEAR_TRAP';
  effectRadius?: number;
  damage?: number;
  rootSec?: number;

  // Ammo stats
  ammoAmount?: number;

  // Repair Item stats
  repairFlat?: number;
  repairPct?: number;
  targetScope?: RepairTargetScope;
  targetItemId?: string;
  usableInInventory?: boolean;

  // Mana Stone stats
  exchangeValue?: number;
  tier?: number;

  // Enhancement Stone stats (Đá Cường Hóa)
  enhanceSuccessBonus?: number;
  enhancePowerMult?: number;
  enhanceProtectLevel?: boolean;
  enhanceMaxTargetLevel?: number;
}

export interface ItemAssetDefinition {
  id: string;
  slug: string;
  itemType: ItemAssetType;
  weaponClass: ItemWeaponClass | null;
  rarity: ItemRarity;
  name: LocalizedLabel;
  description: LocalizedLabel;
  element?: ItemElement;
  flavorQuote?: LocalizedLabel;
  lore?: LocalizedLabel;
  origin?: LocalizedLabel;
  usageTip?: LocalizedLabel;
  colorHex: string;
  iconBlobSha256: string | null;
  iconUrl: string | null;
  modelBlobSha256: string | null;
  defaultModelPath: string;
  modelUrl: string;
  modelMeta: ItemModelMeta;
  transform: ItemTransformConfig;
  animation: ItemAnimationConfig;
  ambientVfx: AssetAmbientVfxConfig;
  stats: ItemStatsConfig;
  buyPrice: number;
  sellPrice: number;
  shopEnabled: boolean;
  stackable: boolean;
  maxStack: number;
  cooldownSec: number;
  isBuiltin: boolean;
  updatedAt?: string;
}

export interface CreatureLootDropEntry {
  itemId: string;
  dropChance: number;
  minQty: number;
  maxQty: number;
}

export declare const ITEM_TYPES: ItemAssetType[];
export declare const ITEM_TYPE_META: Record<ItemAssetType, { label: LocalizedLabel; color: string }>;
export declare const WEAPON_CLASSES: ItemWeaponClass[];
export declare const WEAPON_CLASS_META: Record<
  ItemWeaponClass,
  { label: LocalizedLabel; defaultSlot: WeaponSlotPreference; combatStyle: WeaponCombatStyle }
>;
export declare function getWeaponCombatStyle(weaponClass: string | null | undefined): WeaponCombatStyle;
export declare function getWeaponDefaultSlot(weaponClass: string | null | undefined): WeaponSlotPreference;
export declare const ITEM_RARITIES: ItemRarity[];
export declare const ITEM_RARITY_META: Record<ItemRarity, { label: LocalizedLabel; color: string }>;
export declare const ITEM_ELEMENTS: ItemElement[];
export declare const ITEM_ELEMENT_META: Record<ItemElement, { label: LocalizedLabel; color: string }>;
export declare const REPAIR_TARGET_SCOPES: RepairTargetScope[];
export declare const MAX_ITEM_GLB_BYTES: number;
export declare const MAX_ITEM_ICON_BYTES: number;

export declare function sanitizeSlug(raw: unknown, fallback?: string): string;
export declare function sanitizeCreatureLootDrops(rawList: unknown): CreatureLootDropEntry[];
