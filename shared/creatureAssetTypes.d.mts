import type {
  AssetAmbientVfxConfig,
  AssetFixedPlacementPoint,
  AssetFieldHelpEntry,
  AssetModelMeta,
  LocalizedText,
} from './mapAssetTypes.mjs';
import type { BossPhaseConfig, BossSkillSlot } from './bossSkillTypes.mjs';
import type { EmbeddedBossSkill } from './bossSkillFromModel.mjs';
import type { CreatureLootDropEntry } from './itemAssetTypes.mjs';

export type { AssetFieldHelpEntry, LocalizedText };

export const MAX_CREATURE_GLB_BYTES: number;

export type CreatureCategory = 'MOB' | 'BOSS';
export type CreatureTier = 'NORMAL' | 'ELITE' | 'MINIBOSS' | 'WORLD_BOSS';
export type CreatureArchetype =
  | 'MELEE_SWARM'
  | 'MELEE_BRUISER'
  | 'RANGED_CASTER'
  | 'ASSASSIN_LUNGER'
  | 'BOSS_GUARDIAN'
  | 'BOSS_CASTER'
  | 'BOSS_SUMMONER';
export type CreatureElement = 'NONE' | 'NATURE' | 'FROST' | 'FIRE' | 'BLIGHT' | 'ARCANE';
export type CreatureHabitat = 'LAND' | 'WATER' | 'AMPHIBIOUS';
export type CreatureProjectileKind = 'WISP_BOLT' | 'BOULDER' | 'BLIGHT_ORB' | 'MUD_GLOB';
export type BossSkillType =
  | 'GROUND_SLAM'
  | 'BOULDER_THROW'
  | 'RING_OF_BLIGHT'
  | 'MIRE_SPIT'
  | 'SUMMON';
export type FallbackProceduralRig = 'AUTO' | 'SLIME' | 'WOLF' | 'WISP' | 'BOSS' | 'GENERIC';
export type SpawnTimeOfDay = 'ALL' | 'DAY_ONLY' | 'NIGHT_ONLY';
export type CreatureWeaponRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';

export const CREATURE_CATEGORIES: CreatureCategory[];
export const CREATURE_TIERS: CreatureTier[];
export const CREATURE_ARCHETYPES: CreatureArchetype[];
export const CREATURE_ELEMENTS: CreatureElement[];
export const CREATURE_HABITATS: CreatureHabitat[];
export const CREATURE_HABITAT_META: Record<
  CreatureHabitat,
  { id: CreatureHabitat; name: LocalizedText; shortDesc: LocalizedText; badgeColor: string }
>;
export const CREATURE_PROJECTILE_KINDS: CreatureProjectileKind[];
export const BOSS_SKILL_LIST: BossSkillType[];
export const FALLBACK_PROCEDURAL_RIGS: FallbackProceduralRig[];
export const SPAWN_TIME_OF_DAY_OPTIONS: SpawnTimeOfDay[];
export const WEAPON_RARITY_OPTIONS: CreatureWeaponRarity[];

export const CREATURE_CATEGORY_META: Record<
  CreatureCategory,
  { id: CreatureCategory; name: LocalizedText; badgeColor: string }
>;
export const CREATURE_TIER_META: Record<
  CreatureTier,
  { id: CreatureTier; name: LocalizedText; badgeColor: string }
>;
export const CREATURE_ELEMENT_META: Record<
  CreatureElement,
  { id: CreatureElement; name: LocalizedText; color: string }
>;
export const CREATURE_ARCHETYPE_META: Record<
  CreatureArchetype,
  {
    id: CreatureArchetype;
    category: CreatureCategory;
    legacyKind: 'SLIME' | 'WISP' | 'WOLF';
    name: LocalizedText;
    shortDesc: LocalizedText;
    badgeColor: string;
  }
>;
export const BOSS_SKILL_META: Record<
  BossSkillType,
  { id: BossSkillType; name: LocalizedText; desc: LocalizedText }
>;
export const SPAWN_TIME_OF_DAY_META: Record<
  SpawnTimeOfDay,
  { id: SpawnTimeOfDay; name: LocalizedText }
>;

export const CREATURE_FIELD_HELP: Record<string, AssetFieldHelpEntry>;

export interface CreatureTransformConfig {
  defaultScale: number;
  scaleMin: number;
  scaleMax: number;
  offsetY: number;
  rotationYDeg: number;
  colliderRadius: number;
  colliderHeight: number;
  hpBarHeightOffset: number;
  tintHex: string;
  emissiveHex: string;
  castShadow: boolean;
}

export interface CreatureAnimationConfig {
  idleClip: string;
  walkClip: string;
  swimClip?: string;
  chaseClip: string;
  telegraphClip: string;
  attackClip: string;
  skill1Clip: string;
  skill2Clip: string;
  hurtClip: string;
  deathClip: string;
  enrageClip: string;
  animSpeed: number;
  crossfadeSec: number;
  hitTriggerMs: number;
  fallbackProceduralRig: FallbackProceduralRig;
}

export interface CreatureCombatStats {
  maxHp: number;
  attack: number;
  defense: number;
  moveSpeed: number;
  chaseSpeedMult: number;
  attackRange: number;
  attackCooldownSec: number;
  telegraphSec: number;
  critChance: number;
  critMultiplier: number;
  knockbackResist: number;
  hpRegenPerSec: number;
  hpPerLevelPct: number;
  atkPerLevelPct: number;
}

export interface CreatureAiBehavior {
  habitat?: CreatureHabitat;
  aggroRange: number;
  leashRange: number;
  patrolRadius: number;
  preferredRange: number;
  callForHelpRadius: number;
  fleeHpPct: number;
  nightAggroMult: number;
  nightStatMult: number;
}

export interface CreatureSkillsConfig {
  projectileKind: CreatureProjectileKind;
  projectileSpeed: number;
  projectileColor: string;
  lungeSpeed: number;
  enabledSkills: BossSkillType[];
  skillSlots?: BossSkillSlot[];
  embeddedSkills?: EmbeddedBossSkill[];
  phases?: BossPhaseConfig[];
  phase2HpThreshold: number;
  phase2AtkMult: number;
  phase2SpeedMult: number;
  summonCreatureId: string;
  summonCount: number;
  defaultArenaRadius: number;
}

export interface CreatureRewardsConfig {
  expReward: number;
  emberMin: number;
  emberMax: number;
  potionDropChance: number;
  weaponDropChance: number;
  minWeaponRarity: CreatureWeaponRarity;
  respawnSec: number;
  /** Data-driven Mana Stone & Item drop table */
  lootDrops?: CreatureLootDropEntry[];
}

export interface CreatureVfxConfig {
  ambientVfx: AssetAmbientVfxConfig;
  hurtFlashColor: string;
  telegraphColor: string;
  enrageAuraColor: string;
}

export interface CreatureAssetDefinition {
  id: string;
  slug: string;
  category: CreatureCategory;
  tier: CreatureTier;
  archetype: CreatureArchetype;
  element: CreatureElement;
  name: LocalizedText;
  title: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  tags: string[];
  defaultModelPath: string;
  blobSha256: string | null;
  modelUrl: string;
  modelMeta: AssetModelMeta & { detectedBossSkills?: EmbeddedBossSkill[] };
  transform: CreatureTransformConfig;
  animation: CreatureAnimationConfig;
  combat: CreatureCombatStats;
  ai: CreatureAiBehavior;
  skills: CreatureSkillsConfig;
  rewards: CreatureRewardsConfig;
  vfx: CreatureVfxConfig;
  isBuiltin: boolean;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface RegionMobSpawnRule {
  id: string;
  creatureId: string;
  enabled: boolean;
  placementMode: 'PROCEDURAL_REGION' | 'FIXED_PLACEMENTS';
  targetCount: number;
  packSizeMin: number;
  packSizeMax: number;
  minSpacing: number;
  levelMinOverride: number;
  levelMaxOverride: number;
  respawnSecOverride: number;
  timeOfDay: SpawnTimeOfDay;
  eliteChance: number;
  scaleMin: number;
  scaleMax: number;
  fixedPoints: AssetFixedPlacementPoint[];
}

export interface RegionBossSpawnRule {
  id: string;
  creatureId: string;
  enabled: boolean;
  arenaX: number;
  arenaZ: number;
  arenaRadius: number;
  customNameOverride: LocalizedText;
  levelOverride: number;
  hpMult: number;
  atkMult: number;
  respawnSec: number;
  timeOfDay: SpawnTimeOfDay;
}

export function archetypeToLegacyEnemyKind(archetype: CreatureArchetype): 'SLIME' | 'WISP' | 'WOLF';

export function buildDefaultMobSpawnsForRegion(
  region?: {
    isSafeZone?: boolean;
    levelMin?: number;
    mobDensityMult?: number;
    width?: number;
    height?: number;
  } | null
): RegionMobSpawnRule[];

export function buildDefaultBossSpawnsForRegion(
  region?: {
    id?: string;
    hasBossArena?: boolean;
    bossName?: string;
    centerX?: number;
    centerZ?: number;
    mobHpMult?: number;
    mobAtkMult?: number;
  } | null
): RegionBossSpawnRule[];

export function sanitizeRegionMobSpawns(
  rawSpawns: unknown,
  region?: {
    isSafeZone?: boolean;
    levelMin?: number;
    mobDensityMult?: number;
    width?: number;
    height?: number;
  } | null
): RegionMobSpawnRule[];

export function sanitizeRegionBossSpawns(
  rawSpawns: unknown,
  region?: {
    id?: string;
    hasBossArena?: boolean;
    bossName?: string;
    centerX?: number;
    centerZ?: number;
    mobHpMult?: number;
    mobAtkMult?: number;
  } | null
): RegionBossSpawnRule[];
