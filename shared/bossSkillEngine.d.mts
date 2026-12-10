import type {
  BossPhaseConfig,
  BossSkillDefinition,
  BossSkillSlot,
  SkillAnimSlot,
  SkillDeliveryType,
  SkillHazardKind,
  SkillSoundKey,
  SkillTelegraphShape,
} from './bossSkillTypes.mjs';
import type { CreatureProjectileKind } from './creatureAssetTypes.mjs';

export interface EffectiveSkillParams {
  targetCount: number;
  projectileCount: number;
  radius: number;
  damageMult: number;
  cooldownSec: number;
  telegraphSec: number;
  recoverySec: number;
}

export interface BossTelegraphPlan {
  skillId: string;
  deliveryType: SkillDeliveryType;
  shape: SkillTelegraphShape;
  origin: [number, number, number];
  targets: [number, number, number][];
  dashEnd?: [number, number];
  radius: number;
  length: number;
  width: number;
  angleDeg: number;
  yaw: number;
  colorHex: string;
  telegraphSec: number;
  recoverySec: number;
  animClipOverride: string;
  defaultAnimSlot: SkillAnimSlot;
}

export interface ResolvedBossSkillExecution {
  skillId: string;
  deliveryType: SkillDeliveryType;
  soundKey: SkillSoundKey;
  cameraShake: number;
  cooldownSec: number;
  recoverySec: number;
  aoeCircles: Array<{
    x: number;
    z: number;
    radius: number;
    damage: number;
    knockback: number;
    sourceLabel: string;
  }>;
  coneHits: Array<{
    originX: number;
    originZ: number;
    yaw: number;
    radius: number;
    angleDeg: number;
    damage: number;
    knockback: number;
    sourceLabel: string;
  }>;
  dashCharges: Array<{
    startX: number;
    startZ: number;
    endX: number;
    endZ: number;
    halfWidth: number;
    durationSec: number;
    damage: number;
    knockback: number;
    sourceLabel: string;
  }>;
  projectiles: Array<{
    owner: 'BOSS';
    kind: CreatureProjectileKind;
    position: [number, number, number];
    velocity: [number, number, number];
    damage: number;
    radius: number;
    color: string;
    maxLifeMs: number;
    arcStart?: [number, number, number];
    arcTarget?: [number, number, number];
    arcDurationMs?: number;
    arcHeight?: number;
  }>;
  hazards: Array<{
    x: number;
    y: number;
    z: number;
    delayMs: number;
    kind: SkillHazardKind;
    radius: number;
    durationMs: number;
    slowFactor: number;
    dps: number;
  }>;
  rings: Array<{
    position: [number, number, number];
    maxRadius: number;
    color: string;
    durationMs: number;
  }>;
  summons: Array<{
    creatureId: string;
    count: number;
    points: [number, number][];
  }>;
}

export function clampPointToArena(
  x: number,
  z: number,
  arenaCenter: [number, number],
  arenaRadius: number,
  margin?: number
): [number, number];

export function resolveBossPhase(
  hpRatio: number,
  phasesInput?: BossPhaseConfig[] | null,
  legacyP2Threshold?: number,
  legacyP2Atk?: number,
  legacyP2Spd?: number
): { active: BossPhaseConfig; phases: BossPhaseConfig[] };

export function getEffectiveSkillParams(
  skillDef: BossSkillDefinition,
  phase?: number,
  slot?: BossSkillSlot | null
): EffectiveSkillParams;

export function buildSkillDefMap(
  skillListOrMap?: BossSkillDefinition[] | Map<string, BossSkillDefinition> | Record<string, BossSkillDefinition> | null,
  embeddedSkills?: BossSkillDefinition[] | null
): Map<string, BossSkillDefinition>;

export function selectNextBossSkill(params: {
  skillSlots?: BossSkillSlot[] | null;
  legacyEnabledSkills?: string[];
  skillDefsMap?: BossSkillDefinition[] | Map<string, BossSkillDefinition> | Record<string, BossSkillDefinition> | null;
  phase?: number;
  targetDist?: number;
  nowMs?: number;
  cooldownReadyAt?: Record<string, number>;
  rng?: () => number;
}): { slot: BossSkillSlot; def: BossSkillDefinition };

export function buildTelegraphPlan(params: {
  skillDef: BossSkillDefinition;
  slot?: BossSkillSlot | null;
  bossPos: [number, number];
  targetPos: [number, number];
  targetVel?: [number, number];
  arenaCenter?: [number, number];
  arenaRadius?: number;
  phase?: number;
  rng?: () => number;
}): BossTelegraphPlan;

export function isPointInCone(
  px: number,
  pz: number,
  ox: number,
  oz: number,
  yaw: number,
  radius: number,
  angleDeg: number
): boolean;

export function isPointInDashLane(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  halfWidth: number
): boolean;

export function resolveSkillExecution(params: {
  skillDef: BossSkillDefinition;
  slot?: BossSkillSlot | null;
  telegraphPlan: BossTelegraphPlan;
  bossPos: [number, number];
  bossAttack?: number;
  phase?: number;
  speedFactor?: number;
  arenaCenter?: [number, number];
  arenaRadius?: number;
  bossName?: string;
}): ResolvedBossSkillExecution;
