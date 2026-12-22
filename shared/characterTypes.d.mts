export type CharacterArchetype = 'SWORDSMAN' | 'ROGUE' | 'MAGE' | 'RANGER' | 'GUARDIAN' | 'CUSTOM';
export type DamageZoneShape = 'CIRCLE' | 'CONE' | 'BOX' | 'RING' | 'PROJECTILE' | 'SELF_BUFF';
export type SkinRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';
export type SkinVfxPreset =
  | 'NONE'
  | 'SOLAR_AURA'
  | 'OBSIDIAN_FLAME'
  | 'BLOODMOON_ECLIPSE'
  | 'STARLIGHT_CONSTELLATION'
  | 'SHADOW_PHANTOM'
  | 'ARCANE_RUNES'
  | 'ASHFALL_PHOENIX'
  | 'FROST_CROWN'
  | 'EMERALD_BLOOM';

export interface CharacterWeaponConfig {
  allowedPrimaryWeapons: string[];
  allowedSecondaryWeapons: string[];
  defaultPrimaryWeaponId: string;
  defaultSecondaryWeaponId: string;
}

export interface CharacterSkinVfxConfig {
  auraPreset: SkinVfxPreset;
  primaryColor: string;
  secondaryColor: string;
  intensity: number;
  speed: number;
  radius: number;
  trailEnabled: boolean;
  trailColor: string;
  weaponGlowHex: string;
  skillTintHex: string;
}
export type SkinAcquisitionMode = 'FREE' | 'SHOP' | 'EXCHANGE' | 'SHOP_AND_EXCHANGE';
export type SkinExchangeLocation = 'SHOP' | 'EXCHANGE' | 'FORGE' | 'LOCKER';
export type CharacterSkillStatusType = 'NONE' | 'SHIELD_HEAL' | 'SPEED_STEALTH' | 'ATK_BOOST';
export type SkillEffectType =
  | 'INSTANT_DAMAGE'
  | 'PERSISTENT_DOT'
  | 'SLOW_ZONE'
  | 'STUN_ROOT'
  | 'HEAL_ZONE'
  | 'BUFF_ZONE'
  | 'DEBUFF_VULNERABLE'
  | 'KNOCKBACK_PULL';
export type SkillTargetTeam = 'ENEMY' | 'ALLY' | 'SELF' | 'ALL';
export type SkillBuffStat = 'SPEED' | 'ATK' | 'DAMAGE_REDUCTION' | 'STAMINA_REGEN';
export type SkillFieldVfxStyle =
  | 'AUTO'
  | 'FROST_FIELD'
  | 'POISON_CLOUD'
  | 'FLAME_GROUND'
  | 'HEAL_SANCTUARY'
  | 'BUFF_BANNER'
  | 'VORTEX_WELL'
  | 'SHOCKWAVE'
  | 'CURSE_SIGIL';
export type SkillVfxPreset =
  | 'NONE'
  | 'AUTO'
  | 'BLADE_DASH'
  | 'BLADE_WHIRLWIND'
  | 'CRESCENT_WAVE'
  | 'HOLY_SLAM'
  | 'SHADOW_LUNGE'
  | 'SHURIKEN_FAN'
  | 'TWIN_FLURRY'
  | 'SHADOW_VEIL'
  | 'ARCANE_BOLT'
  | 'ARCANE_NOVA'
  | 'FROST_TEMPEST'
  | 'BLINK_SURGE'
  | 'PIERCING_ARROW'
  | 'ARROW_RAIN'
  | 'WIND_VAULT'
  | 'STARLIGHT_BARRAGE';

export interface LocalizedText {
  vi: string;
  en: string;
}

export interface DamageZoneMarker {
  nodeName: string;
  shape: DamageZoneShape;
  radius: number;
  innerRadius: number;
  angleDeg: number;
  width: number;
  length: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  hitTimeSec: number;
  damageMult: number;
  knockback: number;
  projectileCount: number;
  projectileSpeed: number;
}

export interface CharacterSkillStatusEffect {
  type: CharacterSkillStatusType;
  healPct: number;
  speedMult: number;
  atkMult: number;
  durationSec: number;
}

export interface SkillEffectDefinition {
  id: string;
  effectType: SkillEffectType;
  targetTeam: SkillTargetTeam;
  shape: DamageZoneShape;
  radius: number;
  innerRadius: number;
  width: number;
  length: number;
  angleDeg: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  delaySec: number;
  durationSec: number;
  tickIntervalSec: number;
  followCaster: boolean;
  damageMult: number;
  knockback: number;
  healPct: number;
  slowPct: number;
  buffStats: SkillBuffStat[];
  speedMult: number;
  atkMult: number;
  damageReductionPct: number;
  staminaRegenMult: number;
  vulnerablePct: number;
  statusDurationSec: number;
  projectileCount: number;
  projectileSpeed: number;
  vfxEnabled: boolean;
  vfxColorHex: string;
  vfxStyle: SkillFieldVfxStyle;
}

export interface CharacterSkillDefinition {
  slot: number;
  id: string;
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  clip: string;
  staminaCost: number;
  cooldownSec: number;
  castTimeSec: number;
  dashDistance: number;
  vfxColorHex: string;
  vfxPreset?: SkillVfxPreset;
  statusEffect: CharacterSkillStatusEffect | null;
  damageZones: DamageZoneMarker[];
  effects: SkillEffectDefinition[];
}

export interface CharacterBaseStats {
  maxHp: number;
  baseAtk: number;
  baseDef: number;
  moveSpeed: number;
  critRate: number;
  critMult: number;
  maxStamina: number;
  staminaRegenPerSec: number;
  dodgeCost: number;
  baseInventorySlots: number;
  basicAttackUsesStamina: boolean;
  basicAttackStaminaCost: number;
  secondaryAttackUsesStamina: boolean;
  secondaryAttackStaminaCost: number;
}

export interface SkinExchangeCost {
  itemId: string;
  qty: number;
}

export interface SkinAcquisitionConfig {
  mode: SkinAcquisitionMode;
  currencyId: string;
  priceAmount: number;
  exchangeCosts: SkinExchangeCost[];
  exchangeLocations: SkinExchangeLocation[];
  stationAssetIds: string[];
}

export interface SkinAnimationBindings {
  idle: string;
  walk: string;
  run: string;
  dodge: string;
  hurt: string;
  death: string;
  skill1: string;
  skill2: string;
  skill3: string;
  skill4: string;
}

export interface SkinTransformConfig {
  scale: number;
  offsetY: number;
  rotationYDeg: number;
  tintHex: string;
  emissiveHex: string;
}

export interface CharacterSkinModelMeta {
  meshCount: number;
  triangleCount: number;
  nodeNames: string[];
  animations: Array<{ name: string; durationSec: number; channels?: number }>;
  detectedDamageZones: DamageZoneMarker[];
  detectedSkills: CharacterSkillDefinition[];
}

export interface CharacterDefinition {
  id: string;
  slug: string;
  archetype: CharacterArchetype;
  isEnabled: boolean;
  sortOrder: number;
  name: LocalizedText;
  title: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  iconBlobSha256: string | null;
  iconUrl: string;
  defaultSkinId: string;
  defaultGender: CharacterGender;
  weaponConfig: CharacterWeaponConfig;
  baseStats: CharacterBaseStats;
  skills: CharacterSkillDefinition[];
  unlockConfig: SkinAcquisitionConfig;
  isBuiltin: boolean;
}

export interface CharacterSkinDefinition {
  id: string;
  slug: string;
  characterId: string;
  rarity: SkinRarity;
  isDefault: boolean;
  isEnabled: boolean;
  name: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  flavorQuote: LocalizedText;
  origin: LocalizedText;
  iconBlobSha256: string | null;
  iconUrl: string;
  modelBlobSha256: string | null;
  defaultModelPath: string;
  modelUrl: string;
  femaleModelBlobSha256: string | null;
  femaleDefaultModelPath: string;
  femaleModelUrl: string;
  modelMeta: CharacterSkinModelMeta;
  transform: SkinTransformConfig;
  animationBindings: SkinAnimationBindings;
  ambientVfx: {
    preset: string;
    color: string;
    intensity: number;
    speed: number;
    radius: number;
  };
  skinVfx: CharacterSkinVfxConfig;
  acquisition: SkinAcquisitionConfig;
  isBuiltin: boolean;
}

export type CharacterGender = 'MALE' | 'FEMALE';

export const CHARACTER_ARCHETYPES: CharacterArchetype[];
export const CHARACTER_GENDERS: CharacterGender[];
export const CHARACTER_GENDER_META: Record<
  CharacterGender,
  { label: LocalizedText; symbol: string; colorHex: string }
>;
export function sanitizeCharacterGender(raw: unknown, fallback?: CharacterGender): CharacterGender;
export function resolveSkinModelUrlForGender(
  skin: Pick<CharacterSkinDefinition, 'modelUrl' | 'defaultModelPath' | 'femaleModelUrl' | 'femaleDefaultModelPath'> | null | undefined,
  gender?: CharacterGender | string | null
): string;
export const CHARACTER_ARCHETYPE_META: Record<CharacterArchetype, { label: LocalizedText; colorHex: string }>;
export const DAMAGE_ZONE_SHAPES: DamageZoneShape[];
export const DAMAGE_ZONE_SHAPE_META: Record<DamageZoneShape, { label: LocalizedText; colorHex: string }>;
export const SKIN_RARITIES: SkinRarity[];
export const SKIN_VFX_PRESETS: SkinVfxPreset[];
export const SKIN_VFX_PRESET_META: Record<
  SkinVfxPreset,
  { label: LocalizedText; defaultPrimary: string; defaultSecondary: string }
>;
export function getDefaultWeaponConfigForArchetype(archetype: string | null | undefined): CharacterWeaponConfig;
export function sanitizeCharacterWeaponConfig(raw: unknown, archetype?: string): CharacterWeaponConfig;
export function canCharacterUseWeapon(
  charDef: Pick<CharacterDefinition, 'archetype' | 'weaponConfig'> | null | undefined,
  weaponClass: string | null | undefined,
  slot?: 'PRIMARY' | 'SECONDARY' | 'ANY'
): boolean;
export function resolveWeaponSlotForCharacter(
  charDef: Pick<CharacterDefinition, 'archetype' | 'weaponConfig'> | null | undefined,
  weaponClass: string | null | undefined
): 'PRIMARY' | 'SECONDARY' | null;
export function sanitizeSkinVfxConfig(rawSkinVfx: unknown, legacyAmbientVfx?: unknown): CharacterSkinVfxConfig;
export const SKIN_ACQUISITION_MODES: SkinAcquisitionMode[];
export const SKIN_EXCHANGE_LOCATIONS: SkinExchangeLocation[];
export const SKIN_EXCHANGE_LOCATION_META: Record<SkinExchangeLocation, { label: LocalizedText }>;
export const CHARACTER_SKILL_STATUS_TYPES: CharacterSkillStatusType[];
export const SKILL_EFFECT_TYPES: SkillEffectType[];
export const SKILL_EFFECT_TYPE_META: Record<
  SkillEffectType,
  {
    label: LocalizedText;
    shortLabel: LocalizedText;
    colorHex: string;
    defaultTeam: SkillTargetTeam;
    defaultStyle: Exclude<SkillFieldVfxStyle, 'AUTO'>;
  }
>;
export const SKILL_TARGET_TEAMS: SkillTargetTeam[];
export const SKILL_TARGET_TEAM_META: Record<SkillTargetTeam, { label: LocalizedText; colorHex: string }>;
export const SKILL_BUFF_STATS: SkillBuffStat[];
export const SKILL_BUFF_STAT_META: Record<
  SkillBuffStat,
  { label: LocalizedText; shortLabel: LocalizedText; colorHex: string }
>;
export const SKILL_FIELD_VFX_STYLES: SkillFieldVfxStyle[];
export const SKILL_FIELD_VFX_STYLE_META: Record<SkillFieldVfxStyle, { label: LocalizedText }>;
export function resolveFieldVfxStyle(effect: Partial<SkillEffectDefinition> | null | undefined): Exclude<SkillFieldVfxStyle, 'AUTO'>;
export function sanitizeBuffStats(raw: unknown, fallbackStats?: SkillBuffStat[]): SkillBuffStat[];
export function sanitizeSkillEffect(raw: unknown, index?: number): SkillEffectDefinition;
export function createPresetSkillEffect(effectType?: SkillEffectType, index?: number): SkillEffectDefinition;
export const SKILL_VFX_PRESETS: SkillVfxPreset[];
export const SKILL_VFX_PRESET_META: Record<SkillVfxPreset, { label: LocalizedText }>;
export function resolveSkillVfxPreset(skill: Partial<CharacterSkillDefinition> | null | undefined): Exclude<SkillVfxPreset, 'AUTO' | 'NONE'> | null;

export function sanitizeLocalized(raw: unknown, fallbackVi?: string, fallbackEn?: string): LocalizedText;
export function sanitizeSlug(raw: unknown, fallback?: string): string;
export function sanitizeDamageZone(raw: unknown, index?: number): DamageZoneMarker;
export function sanitizeCharacterSkill(raw: unknown, slotIndex?: number): CharacterSkillDefinition;
export function ensureFourCharacterSkills(rawSkills: unknown): CharacterSkillDefinition[];
export function sanitizeCharacterBaseStats(raw: unknown): CharacterBaseStats;
export function sanitizeSkinAcquisition(raw: unknown): SkinAcquisitionConfig;
export function sanitizeSkinAnimationBindings(raw: unknown): SkinAnimationBindings;
export function sanitizeSkinTransform(raw: unknown): SkinTransformConfig;
export function sanitizeCharacterDefinition(raw: unknown): CharacterDefinition;
export function sanitizeCharacterSkin(raw: unknown): CharacterSkinDefinition;
