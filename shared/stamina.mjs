/**
 * Shared Stamina Engine (`shared/stamina.mjs`)
 * Used identically by Client (Solo + Client-Predicted Co-op) and Server (Authoritative Reconciliation).
 * - Hard-clamps rawDt <= 0.05s to prevent tab-switch tunneling or instant stamina drain.
 * - Supports INSTANT (e.g. dash_roll with dashIframeMs) and PER_SEC (e.g. run, bow_draw).
 * - Immediately cancels PER_SEC drain on stun/knockback.
 * - Enforces exhaustedLockMs when stamina hits 0.
 * - Server reconciles client state when drift > 5 or exhausted lock diverges.
 */

export const MAX_STAMINA_DT = 0.05;
export const STAMINA_RECONCILE_DRIFT_THRESHOLD = 5;

export const DEFAULT_STAMINA_STATS = Object.freeze({
  maxStamina: 100,
  staminaRegenPerSec: 22,
  staminaRegenDelayMs: 750,
  exhaustedLockMs: 1400,
  dashIframeMs: 320,
});

export const DEFAULT_STAMINA_RULES = Object.freeze([
  Object.freeze({ actionOrClipKey: 'dash_roll', mode: 'INSTANT', cost: 25, minStaminaRequired: 15 }),
  Object.freeze({ actionOrClipKey: 'run', mode: 'PER_SEC', cost: 14, minStaminaRequired: 5 }),
  Object.freeze({ actionOrClipKey: 'bow_draw', mode: 'PER_SEC', cost: 12, minStaminaRequired: 5 }),
  Object.freeze({ actionOrClipKey: 'attack_heavy', mode: 'INSTANT', cost: 18, minStaminaRequired: 12 }),
]);

/**
 * Clamps simulation delta time to prevent tab-switch tunneling / instant stamina drain.
 */
export function clampStaminaDt(rawDt) {
  const n = Number(rawDt);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, MAX_STAMINA_DT);
}

/**
 * Creates a fresh mutable stamina state from character base_stats.
 */
export function createStaminaState(baseStats = {}) {
  const max = Math.max(10, Number(baseStats?.maxStamina ?? DEFAULT_STAMINA_STATS.maxStamina));
  return {
    current: max,
    max,
    regenPerSec: Math.max(0, Number(baseStats?.staminaRegenPerSec ?? DEFAULT_STAMINA_STATS.staminaRegenPerSec)),
    regenDelayMs: Math.max(0, Number(baseStats?.staminaRegenDelayMs ?? DEFAULT_STAMINA_STATS.staminaRegenDelayMs)),
    exhaustedLockMs: Math.max(0, Number(baseStats?.exhaustedLockMs ?? DEFAULT_STAMINA_STATS.exhaustedLockMs)),
    dashIframeMs: Math.max(0, Number(baseStats?.dashIframeMs ?? DEFAULT_STAMINA_STATS.dashIframeMs)),
    regenResumeAtMs: 0,
    exhaustedUntilMs: 0,
    iframeUntilMs: 0,
    activeDrainAction: null,
    isExhausted: false,
  };
}

/**
 * Finds the applicable stamina rule for an action/clip key, with optional weapon override.
 */
export function findStaminaRule(rules, actionOrClipKey, weaponCostOverride = null) {
  const key = String(actionOrClipKey || '').trim();
  if (!key) return null;
  const list = Array.isArray(rules) && rules.length > 0 ? rules : DEFAULT_STAMINA_RULES;
  const found = list.find((r) => r && r.actionOrClipKey === key);
  if (!found) return null;
  const overrideCost =
    weaponCostOverride && typeof weaponCostOverride === 'object' && weaponCostOverride[key] !== undefined
      ? Math.max(0, Number(weaponCostOverride[key]))
      : null;
  return {
    actionOrClipKey: found.actionOrClipKey,
    mode: found.mode === 'PER_SEC' ? 'PER_SEC' : 'INSTANT',
    cost: overrideCost !== null && Number.isFinite(overrideCost) ? overrideCost : Math.max(0, Number(found.cost || 0)),
    minStaminaRequired: Math.max(0, Number(found.minStaminaRequired || 0)),
  };
}

/**
 * Attempts to trigger an INSTANT stamina action (e.g., `dash_roll`, `attack_heavy`).
 * Mutates `state` in-place (zero allocation for hot loops).
 */
export function tryConsumeInstantStamina(
  state,
  rules,
  actionOrClipKey,
  nowMs,
  weaponCostOverride = null
) {
  if (!state) return { ok: false, reason: 'NO_STATE', costApplied: 0, iframeUntilMs: 0, becameExhausted: false };
  const exhausted = nowMs < state.exhaustedUntilMs;
  state.isExhausted = exhausted;
  if (exhausted) {
    return { ok: false, reason: 'EXHAUSTED', costApplied: 0, iframeUntilMs: state.iframeUntilMs, becameExhausted: false };
  }

  const rule = findStaminaRule(rules, actionOrClipKey, weaponCostOverride);
  if (!rule || rule.mode !== 'INSTANT') {
    return { ok: true, reason: 'NO_RULE', costApplied: 0, iframeUntilMs: state.iframeUntilMs, becameExhausted: false };
  }

  if (state.current < rule.minStaminaRequired) {
    return { ok: false, reason: 'INSUFFICIENT_STAMINA', costApplied: 0, iframeUntilMs: state.iframeUntilMs, becameExhausted: false };
  }

  const next = Math.max(0, state.current - rule.cost);
  const costApplied = state.current - next;
  state.current = next;
  state.regenResumeAtMs = nowMs + state.regenDelayMs;

  let becameExhausted = false;
  if (state.current <= 0.0001) {
    state.current = 0;
    state.exhaustedUntilMs = nowMs + state.exhaustedLockMs;
    state.isExhausted = true;
    state.activeDrainAction = null;
    becameExhausted = true;
  }

  if (actionOrClipKey === 'dash_roll' || actionOrClipKey === 'dodge') {
    state.iframeUntilMs = Math.max(state.iframeUntilMs, nowMs + state.dashIframeMs);
  }

  return {
    ok: true,
    reason: null,
    costApplied,
    iframeUntilMs: state.iframeUntilMs,
    becameExhausted,
  };
}

/**
 * Advances stamina state by one tick (Client frame or Server 20Hz tick).
 * Hard-clamps `rawDt <= 0.05s`. Cancels PER_SEC drain immediately on stun/knockback.
 */
export function stepStamina(
  state,
  {
    rawDt = 0,
    activePerSecAction = null,
    rules = DEFAULT_STAMINA_RULES,
    nowMs = Date.now(),
    isStunnedOrKnockedBack = false,
    weaponCostOverride = null,
  } = {}
) {
  const dt = clampStaminaDt(rawDt);
  const exhausted = nowMs < state.exhaustedUntilMs;
  state.isExhausted = exhausted;

  // Immediately cancel continuous drain on stun/knockback
  if (isStunnedOrKnockedBack) {
    const wasDraining = state.activeDrainAction !== null;
    state.activeDrainAction = null;
    return {
      dt,
      drained: 0,
      regenerated: 0,
      cancelledByStun: wasDraining || Boolean(activePerSecAction),
      becameExhausted: false,
      activeActionAllowed: false,
    };
  }

  let drained = 0;
  let regenerated = 0;
  let becameExhausted = false;
  let activeActionAllowed = false;

  if (activePerSecAction && !exhausted) {
    const rule = findStaminaRule(rules, activePerSecAction, weaponCostOverride);
    if (rule && rule.mode === 'PER_SEC') {
      const alreadyActive = state.activeDrainAction === activePerSecAction;
      const canContinue = alreadyActive ? state.current > 0 : state.current >= rule.minStaminaRequired;
      if (canContinue) {
        activeActionAllowed = true;
        state.activeDrainAction = activePerSecAction;
        const drainAmt = rule.cost * dt;
        const next = Math.max(0, state.current - drainAmt);
        drained = state.current - next;
        state.current = next;
        state.regenResumeAtMs = nowMs + state.regenDelayMs;

        if (state.current <= 0.0001) {
          state.current = 0;
          state.exhaustedUntilMs = nowMs + state.exhaustedLockMs;
          state.isExhausted = true;
          state.activeDrainAction = null;
          activeActionAllowed = false;
          becameExhausted = true;
        }
      } else {
        state.activeDrainAction = null;
      }
    } else {
      state.activeDrainAction = null;
      activeActionAllowed = true;
    }
  } else {
    state.activeDrainAction = null;
  }

  // Regenerate when not draining, past regen delay, and not exhausted
  if (drained === 0 && !state.isExhausted && nowMs >= state.regenResumeAtMs && state.current < state.max) {
    const gain = state.regenPerSec * dt;
    const next = Math.min(state.max, state.current + gain);
    regenerated = next - state.current;
    state.current = next;
  }

  return {
    dt,
    drained,
    regenerated,
    cancelledByStun: false,
    becameExhausted,
    activeActionAllowed,
  };
}

/**
 * Reconciles client-predicted stamina against authoritative server snapshot.
 * Snaps when drift > 5 or exhausted lock status mismatches.
 */
export function reconcileStamina(clientState, serverSnapshot, nowMs = Date.now()) {
  if (!clientState || !serverSnapshot) return { reconciled: false, drift: 0 };
  const serverCurrent = Math.max(0, Math.min(clientState.max, Number(serverSnapshot.current ?? clientState.current)));
  const serverExhausted = Boolean(serverSnapshot.isExhausted);
  const drift = Math.abs(clientState.current - serverCurrent);

  if (drift > STAMINA_RECONCILE_DRIFT_THRESHOLD || serverExhausted !== clientState.isExhausted) {
    clientState.current = serverCurrent;
    clientState.isExhausted = serverExhausted;
    if (serverExhausted && Number(serverSnapshot.exhaustedRemainingMs || 0) > 0) {
      clientState.exhaustedUntilMs = nowMs + Number(serverSnapshot.exhaustedRemainingMs);
      clientState.activeDrainAction = null;
    } else if (!serverExhausted) {
      clientState.exhaustedUntilMs = 0;
    }
    return { reconciled: true, drift };
  }
  return { reconciled: false, drift };
}

/**
 * Checks whether player currently has active dash i-frames.
 */
export function hasDashIframes(state, nowMs = Date.now()) {
  return Boolean(state && nowMs < state.iframeUntilMs);
}
