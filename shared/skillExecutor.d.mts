export type SkillDeliveryType =
  | 'MELEE_ARC'
  | 'PROJECTILE'
  | 'AOE_RING'
  | 'AOE_ZONE'
  | 'DASH_STRIKE'
  | 'BEAM'
  | 'SUMMON'
  | 'BUFF_SELF'
  | 'DEBUFF_TARGET';

export type SkillOwnerScope =
  | 'UNIVERSAL'
  | 'CHARACTER'
  | 'MOB'
  | 'BOSS'
  | 'WEAPON'
  | 'ITEM'
  | 'ASSET';

export const SKILL_DELIVERY_TYPES: readonly SkillDeliveryType[];

export interface SkillStatusEffectConfig {
  type: string;
  durationMs?: number;
  multiplier?: number;
  dps?: number;
  amount?: number;
  strength?: number;
  [key: string]: unknown;
}

export interface SkillDefinitionInput {
  id: string;
  ownerScope?: SkillOwnerScope | string;
  deliveryType?: SkillDeliveryType | string;
  delivery_type?: SkillDeliveryType | string;
  cooldownMs?: number;
  cooldown_ms?: number;
  castTimeMs?: number;
  cast_time_ms?: number;
  rangeM?: number;
  range_m?: number;
  areaRadiusM?: number;
  area_radius_m?: number;
  arcDeg?: number;
  arc_deg?: number;
  scaleWithEntity?: boolean;
  scale_with_entity?: boolean;
  damageMultiplier?: number;
  damage_multiplier?: number;
  flatDamage?: number;
  flat_damage?: number;
  statusEffects?: SkillStatusEffectConfig[];
  status_effects?: SkillStatusEffectConfig[];
  staminaCostFlat?: number;
  stamina_cost_flat?: number;
  staminaCostPerSec?: number;
  stamina_cost_per_sec?: number;
  animationSlotKey?: string;
  animation_slot_key?: string;
  castVfxId?: string | null;
  cast_vfx_id?: string | null;
  projectileVfxId?: string | null;
  projectile_vfx_id?: string | null;
  impactVfxId?: string | null;
  impact_vfx_id?: string | null;
  telegraphConfig?: Record<string, unknown>;
  telegraph_config?: Record<string, unknown>;
}

export interface SkillEntityRef {
  id: string;
  x: number;
  z: number;
  scale?: number;
  attack?: number;
  baseAtk?: number;
  radius?: number;
  team?: string;
  alive?: boolean;
}

export interface EffectiveSkillMetrics {
  scaleFactor: number;
  effectiveAreaRadiusM: number;
  effectiveRangeM: number;
  effectiveInnerRadiusM: number;
  effectiveDamage: number;
}

export function computeEffectiveSkillMetrics(
  rawSkill: SkillDefinitionInput,
  casterScale?: number,
  casterAttack?: number
): EffectiveSkillMetrics;

export function evaluateSkillDelivery(params: {
  skill: SkillDefinitionInput;
  caster: SkillEntityRef;
  targetPos?: { x: number; z: number } | null;
  dirX?: number;
  dirZ?: number;
  candidates?: SkillEntityRef[];
  nowMs?: number;
}): Record<string, unknown>;

export class SkillExecutor {
  cooldownUntilMs: Map<string, number>;
  pendingCasts: Map<string, Record<string, unknown>>;
  activeZones: Map<string, Record<string, unknown>>;
  constructor();
  isOnCooldown(casterId: string, skillId: string, nowMs?: number): boolean;
  getRemainingCooldownMs(casterId: string, skillId: string, nowMs?: number): number;
  beginCast(params: {
    skill: SkillDefinitionInput;
    caster: SkillEntityRef;
    targetPos?: { x: number; z: number } | null;
    dirX?: number;
    dirZ?: number;
    candidates?: SkillEntityRef[];
    staminaState?: Record<string, unknown> | null;
    nowMs?: number;
    immediateResolve?: boolean;
  }): Record<string, unknown>;
  tick(
    nowMs: number,
    callbacks: {
      getCaster?: (casterId: string) => SkillEntityRef | null;
      getCandidates?: (origin: SkillEntityRef, skill: Record<string, unknown>) => SkillEntityRef[];
    }
  ): {
    resolvedCasts: Array<{ castId: string; result: Record<string, unknown> }>;
    zoneTicks: Array<{ zoneId: string; skillId: string; casterId: string; hits: Array<Record<string, unknown>> }>;
  };
}
