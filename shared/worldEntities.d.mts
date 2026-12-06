import type { LocalizedText } from './i18n.mjs';

export interface ResolvedZoneMobInstance {
  id: string;
  spawnConfigId: string;
  mobDefId: string;
  zoneId: string;
  mapId: string;
  skinId: string | null;
  nameI18n: LocalizedText;
  descriptionI18n: LocalizedText;
  loreI18n: LocalizedText;
  name: string;
  level: number;
  levelMin: number;
  levelMax: number;
  hp: number;
  maxHp: number;
  attack: number;
  baseDamage: number;
  defense: number;
  moveSpeed: number;
  aggroRadius: number;
  leashRadius: number;
  colliderConfig: Record<string, unknown>;
  defaultBehavior: string;
  expReward: number;
  respawnSec: number;
  skillsConfig: Array<{
    skillId: string;
    overrideDescI18n?: LocalizedText | null;
    weight: number;
    damage: number | null;
    cooldownOverrideMs: number | null;
  }>;
  rewardMode: 'DIRECT_DROP' | 'CHEST_SPAWN';
  lootTableId: string | null;
  chestId: string | null;
  spawnX: number;
  spawnZ: number;
  x: number;
  z: number;
  yaw: number;
  isSmallMob: boolean;
}

export interface ResolvedZoneBossInstance {
  id: string;
  placementId: string;
  arenaId: string;
  arenaIndex: number;
  bossDefId: string;
  zoneId: string;
  mapId: string;
  skinId: string | null;
  nameI18n: LocalizedText;
  descriptionI18n: LocalizedText;
  loreI18n: LocalizedText;
  name: string;
  arenaCenter: [number, number];
  arenaX: number;
  arenaZ: number;
  arenaRadius: number;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  baseDamage: number;
  defense: number;
  moveSpeed: number;
  aggroRadius: number;
  leashRadius: number;
  colliderConfig: Record<string, unknown>;
  expReward: number;
  skillsConfig: Array<{
    skillId: string;
    overrideDescI18n?: LocalizedText | null;
    weight: number;
    damage: number | null;
    cooldownOverrideMs: number | null;
  }>;
  phasesConfig: Array<{
    phase: number;
    hpThresholdPct: number;
    animationClip: string;
    speedMultiplier: number;
    damageMultiplier: number;
    skills: Array<{
      skillId: string;
      overrideDescI18n?: LocalizedText | null;
      weight: number;
      damage: number | null;
      cooldownOverrideMs: number | null;
    }>;
  }>;
  bossRespawnSec: number | null;
  rewardMode: 'DIRECT_DROP' | 'CHEST_SPAWN';
  lootTableId: string | null;
  chestId: string | null;
  spawnPortalId: string | null;
}

export function normalizeEntitySkillsConfig(
  skillsConfig: unknown,
  availableSkillIds?: string[],
  fallbackDamage?: number
): Array<{
  skillId: string;
  overrideDescI18n: LocalizedText | null;
  weight: number;
  damage: number | null;
  cooldownOverrideMs: number | null;
}>;

export function resolveZoneMobSpawns(
  manifest: Record<string, unknown> | null | undefined,
  options?: { worldSeed?: number; mapId?: string | null; zoneId?: string | null }
): ResolvedZoneMobInstance[];

export function resolveZoneBossPlacements(
  manifest: Record<string, unknown> | null | undefined,
  options?: { mapId?: string | null; zoneId?: string | null }
): ResolvedZoneBossInstance[];

export function selectWeightedEntitySkill(
  skillsConfig: unknown[],
  skillsById: Map<string, Record<string, unknown>> | Record<string, Record<string, unknown>>,
  cooldownMap?: Map<string, number>,
  nowMs?: number,
  rng?: () => number
): {
  skillId: string;
  skillDef: Record<string, unknown>;
  entry: Record<string, unknown>;
  damageOverride: number | null;
  cooldownMs: number;
} | null;

export function evaluateBossPhaseTransition(
  boss: { phase?: number; phasesConfig?: Array<Record<string, unknown>> },
  currentHpPct: number
): {
  transitioned: boolean;
  phase: number;
  animationClip?: string;
  speedMultiplier?: number;
  damageMultiplier?: number;
  skills?: Array<Record<string, unknown>>;
  phaseDef: Record<string, unknown> | null;
};

export function rollLootTableDrops(
  lootTable: { id?: string; entries?: Array<Record<string, unknown>> } | null | undefined,
  options?: {
    mobLevel?: number;
    itemsById?: Map<string, Record<string, unknown>>;
    currenciesById?: Map<string, Record<string, unknown>>;
    isSmallMob?: boolean;
    originX?: number;
    originZ?: number;
    mapId?: string;
    despawnSec?: number;
    rng?: () => number;
    nowMs?: number;
    idPrefix?: string;
  }
): Array<Record<string, unknown>>;

export function isPlayerInsideBossArena(
  playerX: number,
  playerZ: number,
  playerMapId: string | null | undefined,
  boss: {
    defeated?: boolean;
    mapId?: string | null;
    arenaX?: number;
    arenaZ?: number;
    arenaCenter?: [number, number];
    arenaRadius?: number;
  },
  paddingM?: number
): boolean;
