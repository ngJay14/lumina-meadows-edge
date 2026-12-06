export const MAX_STAMINA_DT: number;
export const STAMINA_RECONCILE_DRIFT_THRESHOLD: number;

export interface StaminaRule {
  actionOrClipKey: string;
  mode: 'INSTANT' | 'PER_SEC';
  cost: number;
  minStaminaRequired: number;
}

export interface StaminaStatsConfig {
  maxStamina?: number;
  staminaRegenPerSec?: number;
  staminaRegenDelayMs?: number;
  exhaustedLockMs?: number;
  dashIframeMs?: number;
}

export interface StaminaState {
  current: number;
  max: number;
  regenPerSec: number;
  regenDelayMs: number;
  exhaustedLockMs: number;
  dashIframeMs: number;
  regenResumeAtMs: number;
  exhaustedUntilMs: number;
  iframeUntilMs: number;
  activeDrainAction: string | null;
  isExhausted: boolean;
}

export interface StaminaSnapshot {
  current: number;
  max?: number;
  isExhausted: boolean;
  exhaustedRemainingMs?: number;
}

export const DEFAULT_STAMINA_STATS: Readonly<Required<StaminaStatsConfig>>;
export const DEFAULT_STAMINA_RULES: readonly StaminaRule[];

export function clampStaminaDt(rawDt: number): number;
export function createStaminaState(baseStats?: StaminaStatsConfig): StaminaState;
export function findStaminaRule(
  rules: readonly StaminaRule[] | null | undefined,
  actionOrClipKey: string,
  weaponCostOverride?: Record<string, number> | null
): StaminaRule | null;

export function tryConsumeInstantStamina(
  state: StaminaState,
  rules: readonly StaminaRule[] | null | undefined,
  actionOrClipKey: string,
  nowMs: number,
  weaponCostOverride?: Record<string, number> | null
): {
  ok: boolean;
  reason: string | null;
  costApplied: number;
  iframeUntilMs: number;
  becameExhausted: boolean;
};

export function stepStamina(
  state: StaminaState,
  options?: {
    rawDt?: number;
    activePerSecAction?: string | null;
    rules?: readonly StaminaRule[];
    nowMs?: number;
    isStunnedOrKnockedBack?: boolean;
    weaponCostOverride?: Record<string, number> | null;
  }
): {
  dt: number;
  drained: number;
  regenerated: number;
  cancelledByStun: boolean;
  becameExhausted: boolean;
  activeActionAllowed: boolean;
};

export function reconcileStamina(
  clientState: StaminaState,
  serverSnapshot: StaminaSnapshot,
  nowMs?: number
): { reconciled: boolean; drift: number };

export function hasDashIframes(state: StaminaState | null | undefined, nowMs?: number): boolean;
