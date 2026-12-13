/**
 * Shared Stamina Engine (Client Solo + Client Prediction + Server 20Hz Reconciliation).
 * Zero allocations, clamped dt (<= 0.05s), immediate drain cancel on stun/hurt/downed.
 */

export const DEFAULT_STAMINA_CONFIG = {
  maxStamina: 100,
  regenPerSec: 22,
  regenDelayMs: 900,
  exhaustedLockMs: 1600,
  sprintSpeedMult: 1.45,
  sprintCostPerSec: 20,
  dodgeCost: 25,
  skillCostDefault: 30,
  minStaminaToSprint: 12,
};

export function createInitialStaminaState(maxStamina = DEFAULT_STAMINA_CONFIG.maxStamina) {
  return {
    current: maxStamina,
    max: maxStamina,
    isExhausted: false,
    exhaustedUntil: 0,
    lastDrainAt: 0,
    isSprinting: false,
    regenBuffUntil: 0,
    regenBuffMult: 1.0,
  };
}

/**
 * Steps stamina for 1 frame/tick (mutates `state` in place for zero-GC performance).
 * Returns whether player is actively sprinting this step.
 */
export function stepStaminaState(state, input, cfg, rawDt, nowMs, maxStaminaOverride) {
  const dt = Math.min(Math.max(0, Number(rawDt) || 0), 0.05);
  const overrideNum = Number(maxStaminaOverride);
  const maxStam = Math.max(
    20,
    Number.isFinite(overrideNum) && overrideNum > 0
      ? overrideNum
      : Number(cfg?.maxStamina) || DEFAULT_STAMINA_CONFIG.maxStamina
  );
  state.max = maxStam;
  if (state.current > maxStam) state.current = maxStam;

  // Release exhausted lock once timer expires
  if (state.isExhausted && nowMs >= state.exhaustedUntil) {
    state.isExhausted = false;
  }

  // Immediately cancel sprint drain when stunned, hurt, downed, dead, or not moving
  const blocked =
    Boolean(input?.isStunned) ||
    Boolean(input?.isDead) ||
    Boolean(input?.isDowned) ||
    Boolean(input?.isDodging) ||
    Boolean(input?.isAttacking);

  const wantsSprint = Boolean(input?.wantsSprint) && Boolean(input?.isMoving) && !blocked;
  const minToStart = Math.max(1, Number(cfg?.minStaminaToSprint) || DEFAULT_STAMINA_CONFIG.minStaminaToSprint);

  let sprinting = false;
  if (wantsSprint && !state.isExhausted) {
    if (state.isSprinting ? state.current > 0.5 : state.current >= minToStart) {
      sprinting = true;
    }
  }

  if (sprinting) {
    const costPerSec = Math.max(1, Number(cfg?.sprintCostPerSec) || DEFAULT_STAMINA_CONFIG.sprintCostPerSec);
    state.current = Math.max(0, state.current - costPerSec * dt);
    state.lastDrainAt = nowMs;
    if (state.current <= 0.01) {
      state.current = 0;
      state.isExhausted = true;
      state.exhaustedUntil = nowMs + Math.max(200, Number(cfg?.exhaustedLockMs) || DEFAULT_STAMINA_CONFIG.exhaustedLockMs);
      sprinting = false;
    }
  } else {
    const regenDelay = Math.max(0, Number(cfg?.regenDelayMs) || DEFAULT_STAMINA_CONFIG.regenDelayMs);
    if (nowMs - state.lastDrainAt >= regenDelay && state.current < maxStam) {
      const baseRegen = Math.max(1, Number(cfg?.regenPerSec) || DEFAULT_STAMINA_CONFIG.regenPerSec);
      const buffMult = nowMs < state.regenBuffUntil ? Math.max(1, state.regenBuffMult || 1) : 1;
      const exhaustedPenalty = state.isExhausted ? 0.65 : 1.0;
      state.current = Math.min(maxStam, state.current + baseRegen * buffMult * exhaustedPenalty * dt);
    }
  }

  state.isSprinting = sprinting;
  return sprinting;
}

/**
 * Attempts an instant stamina deduction (Dodge or Skill).
 * Returns `{ ok: boolean, reason?: 'EXHAUSTED' | 'LOW_STAMINA' }`.
 */
export function tryConsumeInstantStamina(state, cost, cfg, nowMs) {
  const c = Math.max(0, Number(cost) || 0);
  if (c <= 0) return { ok: true };
  if (state.isExhausted && nowMs < state.exhaustedUntil) {
    return { ok: false, reason: 'EXHAUSTED' };
  }
  if (state.current < c) {
    return { ok: false, reason: 'LOW_STAMINA' };
  }
  state.current = Math.max(0, state.current - c);
  state.lastDrainAt = nowMs;
  if (state.current <= 0.01) {
    state.current = 0;
    state.isExhausted = true;
    state.exhaustedUntil = nowMs + Math.max(200, Number(cfg?.exhaustedLockMs) || DEFAULT_STAMINA_CONFIG.exhaustedLockMs);
  }
  return { ok: true };
}

/**
 * Restores stamina from a Stamina Consumable item (flat + pct + optional regen buff + optional clear exhausted).
 */
export function applyStaminaRestore(state, opts, nowMs) {
  const flat = Math.max(0, Number(opts?.flat) || 0);
  const pct = Math.max(0, Number(opts?.pct) || 0);
  const gain = flat + state.max * pct;
  state.current = Math.min(state.max, state.current + gain);
  if (opts?.clearsExhausted) {
    state.isExhausted = false;
    state.exhaustedUntil = 0;
  }
  const buffMult = Number(opts?.regenBuffMult) || 1;
  const buffSec = Number(opts?.regenBuffSec) || 0;
  if (buffMult > 1 && buffSec > 0) {
    state.regenBuffMult = Math.max(state.regenBuffMult, buffMult);
    state.regenBuffUntil = Math.max(state.regenBuffUntil, nowMs + buffSec * 1000);
  }
  return Math.round(gain);
}
