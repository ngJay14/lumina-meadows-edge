export interface StaminaBalanceConfig {
  maxStamina: number;
  regenPerSec: number;
  regenDelayMs: number;
  exhaustedLockMs: number;
  sprintSpeedMult: number;
  sprintCostPerSec: number;
  dodgeCost: number;
  skillCostDefault: number;
  minStaminaToSprint: number;
}

export interface StaminaRuntimeState {
  current: number;
  max: number;
  isExhausted: boolean;
  exhaustedUntil: number;
  lastDrainAt: number;
  isSprinting: boolean;
  regenBuffUntil: number;
  regenBuffMult: number;
}

export interface StaminaStepInput {
  wantsSprint: boolean;
  isMoving: boolean;
  isStunned?: boolean;
  isDead?: boolean;
  isDowned?: boolean;
  isDodging?: boolean;
  isAttacking?: boolean;
}

export declare const DEFAULT_STAMINA_CONFIG: StaminaBalanceConfig;

export declare function createInitialStaminaState(maxStamina?: number): StaminaRuntimeState;
export declare function stepStaminaState(
  state: StaminaRuntimeState,
  input: StaminaStepInput,
  cfg: Partial<StaminaBalanceConfig> | null | undefined,
  rawDt: number,
  nowMs: number,
  maxStaminaOverride?: number
): boolean;
export declare function tryConsumeInstantStamina(
  state: StaminaRuntimeState,
  cost: number,
  cfg: Partial<StaminaBalanceConfig> | null | undefined,
  nowMs: number
): { ok: boolean; reason?: 'EXHAUSTED' | 'LOW_STAMINA' };
export declare function applyStaminaRestore(
  state: StaminaRuntimeState,
  opts: {
    flat?: number;
    pct?: number;
    regenBuffMult?: number;
    regenBuffSec?: number;
    clearsExhausted?: boolean;
  },
  nowMs: number
): number;
