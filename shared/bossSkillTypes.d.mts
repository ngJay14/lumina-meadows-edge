import type {
  AssetFieldHelpEntry,
  CreatureElement,
  CreatureProjectileKind,
  LocalizedText,
} from './creatureAssetTypes.mjs';

export type SkillOwnerScope = 'BOSS' | 'MOB' | 'UNIVERSAL';

export type SkillDeliveryType =
  | 'AOE_CIRCLE'
  | 'PROJECTILE_FAN'
  | 'PROJECTILE_RING'
  | 'PARABOLIC_HAZARD'
  | 'CONE_CLEAVE'
  | 'DASH_CHARGE'
  | 'SUMMON_MINIONS';

export type SkillAimMode = 'TARGET_POS' | 'LEAD_VELOCITY' | 'SELF' | 'RANDOM_ARENA';

export type SkillTelegraphShape =
  | 'CIRCLE'
  | 'MULTI_CIRCLE'
  | 'CONE'
  | 'LINE'
  | 'RING_SELF'
  | 'NONE';

export type SkillHazardKind = 'NONE' | 'SLOW_MUD' | 'POISON' | 'BURN';

export type SkillAnimSlot = 'attack' | 'skill1' | 'skill2' | 'roar' | 'dash';

export type SkillSoundKey = 'BOSS_SLAM' | 'SWING_HEAVY' | 'CAST_ARCANE' | 'ROAR';

export interface SkillTargetingConfig {
  minRange: number;
  maxRange: number;
  aimMode: SkillAimMode;
  targetCount: number;
  spreadRadius: number;
}

export interface SkillTimingConfig {
  telegraphSec: number;
  cooldownSec: number;
  recoverySec: number;
}

export interface SkillTelegraphConfig {
  shape: SkillTelegraphShape;
  radius: number;
  width: number;
  angleDeg: number;
  colorHex: string;
  cameraShake: number;
}

export interface SkillPayloadConfig {
  damageMult: number;
  knockback: number;
  projectileKind: CreatureProjectileKind;
  projectileCount: number;
  fanAngleDeg: number;
  projectileSpeed: number;
  projectileRadius: number;
  projectileColor: string;
  arcHeight: number;
  arcDurationMs: number;
  hazardKind: SkillHazardKind;
  hazardRadius: number;
  hazardDurationMs: number;
  hazardSlowFactor: number;
  hazardDps: number;
  dashDistance: number;
  dashSpeed: number;
  summonCreatureId: string;
  summonCount: number;
  summonRadius: number;
}

export interface SkillPresentationConfig {
  defaultAnimSlot: SkillAnimSlot;
  vfxRingMaxRadius: number;
  vfxColorHex: string;
  soundKey: SkillSoundKey;
}

export interface SkillPhase2Override {
  targetCount?: number;
  projectileCount?: number;
  radius?: number;
  damageMult?: number;
  cooldownMult?: number;
}

export interface BossSkillDefinition {
  id: string;
  slug: string;
  ownerScope: SkillOwnerScope;
  deliveryType: SkillDeliveryType;
  element: CreatureElement;
  name: LocalizedText;
  description: LocalizedText;
  isBuiltin: boolean;
  targeting: SkillTargetingConfig;
  timing: SkillTimingConfig;
  telegraph: SkillTelegraphConfig;
  payload: SkillPayloadConfig;
  presentation: SkillPresentationConfig;
  phase2Override: SkillPhase2Override;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface BossSkillSlot {
  skillId: string;
  enabledPhases: number[];
  weight: number;
  priority: number;
  cooldownOverrideSec: number | null;
  damageMultOverride: number | null;
  animClipOverride: string;
}

export interface BossPhaseConfig {
  phase: number;
  hpThreshold: number;
  atkMult: number;
  speedMult: number;
  onEnterSkillId: string;
}

export const SKILL_OWNER_SCOPES: SkillOwnerScope[];
export const SKILL_DELIVERY_TYPES: SkillDeliveryType[];
export const SKILL_AIM_MODES: SkillAimMode[];
export const SKILL_TELEGRAPH_SHAPES: SkillTelegraphShape[];
export const SKILL_HAZARD_KINDS: SkillHazardKind[];
export const SKILL_ANIM_SLOTS: SkillAnimSlot[];
export const SKILL_SOUND_KEYS: SkillSoundKey[];

export const SKILL_DELIVERY_META: Record<
  SkillDeliveryType,
  {
    id: SkillDeliveryType;
    defaultShape: SkillTelegraphShape;
    name: LocalizedText;
    shortDesc: LocalizedText;
    badgeColor: string;
  }
>;

export const SKILL_AIM_MODE_META: Record<SkillAimMode, { id: SkillAimMode; name: LocalizedText }>;
export const SKILL_TELEGRAPH_SHAPE_META: Record<
  SkillTelegraphShape,
  { id: SkillTelegraphShape; name: LocalizedText }
>;
export const SKILL_HAZARD_META: Record<
  SkillHazardKind,
  { id: SkillHazardKind; name: LocalizedText; color: string }
>;
export const SKILL_ANIM_SLOT_META: Record<SkillAnimSlot, { id: SkillAnimSlot; name: LocalizedText }>;
export const SKILL_SOUND_META: Record<SkillSoundKey, { id: SkillSoundKey; name: LocalizedText }>;
export const LEGACY_SKILL_ID_MAP: Record<string, string>;
export const BUILTIN_SKILL_DEFINITIONS: BossSkillDefinition[];
export const SKILL_FIELD_HELP: Record<string, AssetFieldHelpEntry>;

export function sanitizeSkillSlug(raw: unknown, fallback?: string): string;
export function sanitizeSkillDefinition(
  raw: unknown,
  existing?: Partial<BossSkillDefinition> | null
): BossSkillDefinition;
export function legacyBossSkillsToSlots(enabledSkills?: string[]): BossSkillSlot[];
export function sanitizeBossSkillSlots(
  rawSlots: unknown,
  legacyEnabledSkills?: string[]
): BossSkillSlot[];
export function sanitizeBossPhases(
  rawPhases: unknown,
  legacyP2Threshold?: number,
  legacyP2Atk?: number,
  legacyP2Spd?: number
): BossPhaseConfig[];
