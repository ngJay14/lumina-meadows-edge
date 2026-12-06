/**
 * Data-Driven Special Interactive Assets Engine shared between Client (Solo/Sensors/POOLED_TRIGGER)
 * and Server (20Hz authoritative Co-op/PvP).
 *
 * Supports all 9 canonical `effectType` values from `asset_definitions.special_effects`:
 * 1. STEALTH
 * 2. SLOW
 * 3. DAMAGE_HAZARD
 * 4. SPEED_BOOST
 * 5. HEAL_REST
 * 6. BOUNCE_PAD
 * 7. RESOURCE_NODE
 * 8. PUZZLE_TRIGGER
 * 9. PERIODIC_HAZARD
 *
 * All sensor radii automatically scale by each spawned instance's rolled `scale`.
 */

import { CHUNK_SIZE, SpatialGridHash } from './spatialGrid.mjs';

export const SPECIAL_ASSET_EFFECT_TYPES = Object.freeze([
  'STEALTH',
  'SLOW',
  'DAMAGE_HAZARD',
  'SPEED_BOOST',
  'HEAL_REST',
  'BOUNCE_PAD',
  'RESOURCE_NODE',
  'PUZZLE_TRIGGER',
  'PERIODIC_HAZARD',
]);

export function normalizeSpecialEffect(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const effectType = String(raw.effectType ?? raw.type ?? '').trim().toUpperCase();
  if (!SPECIAL_ASSET_EFFECT_TYPES.includes(effectType)) return null;
  return {
    ...raw,
    effectType,
    radius: Number.isFinite(Number(raw.radius)) ? Math.max(0.2, Number(raw.radius)) : null,
  };
}

/**
 * Computes the effective world sensor radius of a special effect for a specific spawned instance,
 * automatically scaling by the instance's deterministically rolled `scale`.
 */
export function computeScaledSpecialEffectRadius(effect, instance, assetDef = null) {
  const scale = Number.isFinite(Number(instance?.scale)) && Number(instance.scale) > 0
    ? Number(instance.scale)
    : 1;

  let baseRadius = Number(effect?.radius);
  if (!Number.isFinite(baseRadius) || baseRadius <= 0) {
    const cfg = assetDef?.colliderConfig ?? assetDef?.collider_config ?? {};
    if (Number.isFinite(Number(cfg.radius)) && Number(cfg.radius) > 0) {
      baseRadius = Number(cfg.radius);
    } else if (Array.isArray(cfg.halfExtents) && cfg.halfExtents.length >= 3) {
      baseRadius = Math.max(Number(cfg.halfExtents[0]) || 1, Number(cfg.halfExtents[2]) || 1);
    } else {
      baseRadius = 1.4;
    }
  }

  return Number((baseRadius * scale).toFixed(5));
}

/**
 * Evaluates whether a `PERIODIC_HAZARD` is currently in `IDLE`, `WARNING`, or `ACTIVE` phase.
 */
export function evaluatePeriodicHazardPhase(effect, nowMs) {
  const cycleMs = Math.max(500, Number(effect?.cycleMs ?? 4000));
  const activeMs = Math.min(cycleMs - 100, Math.max(100, Number(effect?.activeMs ?? 1500)));
  const warningMs = Math.min(cycleMs - activeMs, Math.max(0, Number(effect?.warningMs ?? 700)));
  const phaseMs = ((nowMs % cycleMs) + cycleMs) % cycleMs;
  const activeStart = cycleMs - activeMs;
  const warningStart = activeStart - warningMs;
  if (phaseMs >= activeStart) return 'ACTIVE';
  if (phaseMs >= warningStart) return 'WARNING';
  return 'IDLE';
}

/**
 * Resolves a loot table (`loot_tables.entries`) into concrete drop items/currencies.
 */
export function resolveLootTableEntries(lootTable, { level = 1, rng = Math.random } = {}) {
  if (!lootTable || !Array.isArray(lootTable.entries)) return [];
  const drops = [];
  for (let i = 0; i < lootTable.entries.length; i++) {
    const entry = lootTable.entries[i];
    if (!entry || typeof entry !== 'object') continue;
    const minLv = Number(entry.minMobLevel ?? 1);
    const maxLv = Number(entry.maxMobLevel ?? 999);
    if (level < minLv || level > maxLv) continue;
    const chance = Math.max(0, Math.min(1, Number(entry.dropChance ?? 1)));
    if (rng() > chance) continue;
    const minQty = Math.max(1, Math.round(Number(entry.minQty ?? 1)));
    const maxQty = Math.max(minQty, Math.round(Number(entry.maxQty ?? minQty)));
    const qty = minQty === maxQty ? minQty : minQty + Math.floor(rng() * (maxQty - minQty + 1));
    drops.push({
      rewardType: String(entry.rewardType || 'ITEM').toUpperCase(),
      refId: String(entry.refId || entry.itemId || entry.currencyId || ''),
      qty,
    });
  }
  return drops;
}

/**
 * Runtime manager for Special Interactive Assets indexed in an O(1) SpatialGridHash.
 */
export class SpecialAssetRuntime {
  constructor(chunkSize = CHUNK_SIZE) {
    this.grid = new SpatialGridHash(chunkSize);
    /** @type {Map<string, object>} */
    this.instances = new Map();
    /** @type {Map<string, object>} */
    this.assetDefs = new Map();
    /** @type {Map<string, number>} */
    this.playerStealthRevealedUntil = new Map();
    /** @type {Map<string, number>} */
    this.playerEffectCooldowns = new Map();
    /** @type {Map<string, { charges: number, respawnAtMs: number }>} */
    this.resourceStates = new Map();
    /** @type {Map<string, { active: boolean, triggeredBy: string | null, triggeredAtMs: number, puzzleGroup: string }>} */
    this.puzzleStates = new Map();
    this._queryScratch = [];
  }

  /**
   * Loads `assetDefinitions` and deterministic spawned instances into the O(1) spatial grid.
   */
  loadInstances(spawnedInstances = [], assetDefinitions = []) {
    this.grid.clear();
    this.instances.clear();
    this.assetDefs.clear();
    for (let i = 0; i < assetDefinitions.length; i++) {
      const a = assetDefinitions[i];
      if (a && a.id) this.assetDefs.set(String(a.id), a);
    }
    for (let i = 0; i < spawnedInstances.length; i++) {
      const inst = spawnedInstances[i];
      if (!inst || !inst.instanceId) continue;
      const def = this.assetDefs.get(String(inst.assetId)) || null;
      const rawEffects = def?.specialEffects ?? def?.special_effects ?? [];
      const effects = Array.isArray(rawEffects)
        ? rawEffects.map(normalizeSpecialEffect).filter(Boolean)
        : [];
      if (effects.length === 0) continue;

      let maxScaledRadius = 0;
      const compiledEffects = effects.map((eff) => {
        const scaledRadius = computeScaledSpecialEffectRadius(eff, inst, def);
        if (scaledRadius > maxScaledRadius) maxScaledRadius = scaledRadius;
        return { ...eff, scaledRadius };
      });

      const record = {
        ...inst,
        idleVfxId: def?.idleVfxId ?? def?.idle_vfx_id ?? null,
        triggerVfxId: def?.triggerVfxId ?? def?.trigger_vfx_id ?? null,
        harvestLootTableId: def?.harvestLootTableId ?? def?.harvest_loot_table_id ?? null,
        effects: compiledEffects,
        maxScaledRadius,
      };
      this.instances.set(inst.instanceId, record);
      this.grid.upsert(inst.instanceId, inst.x, inst.z);
    }
  }

  /**
   * Breaks stealth for `revealOnAttackSec` when a player performs an attack.
   */
  notifyPlayerAttack(playerId, nowMs = Date.now(), revealOnAttackSec = 2.5) {
    const durMs = Math.max(200, Math.round(Number(revealOnAttackSec || 2.5) * 1000));
    const until = nowMs + durMs;
    const prev = this.playerStealthRevealedUntil.get(playerId) || 0;
    this.playerStealthRevealedUntil.set(playerId, Math.max(prev, until));
    return until;
  }

  isPlayerStealthRevealed(playerId, nowMs = Date.now()) {
    return nowMs < (this.playerStealthRevealedUntil.get(playerId) || 0);
  }

  /**
   * Evaluates all nearby Special Interactive Assets for a single player at `(player.x, player.z)`.
   * Returns a compact summary of active modifiers & triggered events.
   */
  evaluatePlayerAt(player, nowMs = Date.now(), searchRadius = 12) {
    const px = Number(player?.x || 0);
    const pz = Number(player?.z || 0);
    const playerId = String(player?.id || 'local');

    this.grid.queryRadius(px, pz, searchRadius, this._queryScratch);

    let inStealthZone = false;
    let stealthRevealSec = 2.5;
    let speedMultiplier = 1.0;
    let nearbyResourceNode = null;
    const triggeredEvents = [];

    for (let i = 0; i < this._queryScratch.length; i++) {
      const inst = this.instances.get(this._queryScratch[i]);
      if (!inst) continue;
      const dist = Math.hypot(px - inst.x, pz - inst.z);
      if (dist > inst.maxScaledRadius) continue;

      for (let j = 0; j < inst.effects.length; j++) {
        const eff = inst.effects[j];
        if (dist > eff.scaledRadius) continue;

        const cdKey = `${playerId}:${inst.instanceId}:${eff.effectType}`;
        const nextAllowedMs = this.playerEffectCooldowns.get(cdKey) || 0;

        switch (eff.effectType) {
          case 'STEALTH': {
            inStealthZone = true;
            if (Number.isFinite(Number(eff.revealOnAttackSec))) {
              stealthRevealSec = Math.max(0.2, Number(eff.revealOnAttackSec));
            }
            break;
          }

          case 'SLOW': {
            const mult = Math.max(0.1, Math.min(0.99, Number(eff.slowMultiplier ?? eff.multiplier ?? 0.55)));
            speedMultiplier = Math.min(speedMultiplier, mult);
            if (nowMs >= nextAllowedMs) {
              this.playerEffectCooldowns.set(cdKey, nowMs + Math.max(250, Number(eff.durationMs ?? 1000) * 0.5));
              triggeredEvents.push({
                effectType: 'SLOW',
                instanceId: inst.instanceId,
                scaledRadius: eff.scaledRadius,
                slowMultiplier: mult,
                durationMs: Number(eff.durationMs ?? 1500),
                triggerVfxId: inst.triggerVfxId,
              });
            }
            break;
          }

          case 'SPEED_BOOST': {
            const mult = Math.max(1.05, Math.min(3.0, Number(eff.speedMultiplier ?? eff.multiplier ?? 1.45)));
            speedMultiplier = Math.max(speedMultiplier, mult);
            if (nowMs >= nextAllowedMs) {
              this.playerEffectCooldowns.set(cdKey, nowMs + Math.max(500, Number(eff.durationMs ?? 4000) * 0.5));
              triggeredEvents.push({
                effectType: 'SPEED_BOOST',
                instanceId: inst.instanceId,
                scaledRadius: eff.scaledRadius,
                speedMultiplier: mult,
                durationMs: Number(eff.durationMs ?? 4000),
                triggerVfxId: inst.triggerVfxId,
              });
            }
            break;
          }

          case 'DAMAGE_HAZARD': {
            const intervalMs = Math.max(200, Number(eff.tickIntervalMs ?? 800));
            if (nowMs >= nextAllowedMs) {
              this.playerEffectCooldowns.set(cdKey, nowMs + intervalMs);
              triggeredEvents.push({
                effectType: 'DAMAGE_HAZARD',
                instanceId: inst.instanceId,
                scaledRadius: eff.scaledRadius,
                damage: Math.max(1, Number(eff.damagePerTick ?? eff.damage ?? 8)),
                triggerVfxId: inst.triggerVfxId,
              });
            }
            break;
          }

          case 'HEAL_REST': {
            const intervalMs = Math.max(250, Number(eff.tickIntervalMs ?? 1000));
            if (nowMs >= nextAllowedMs) {
              this.playerEffectCooldowns.set(cdKey, nowMs + intervalMs);
              triggeredEvents.push({
                effectType: 'HEAL_REST',
                instanceId: inst.instanceId,
                scaledRadius: eff.scaledRadius,
                healAmount: Math.max(1, Number(eff.healPerTick ?? eff.heal ?? 10)),
                staminaAmount: Math.max(0, Number(eff.staminaPerTick ?? 15)),
                triggerVfxId: inst.triggerVfxId,
              });
            }
            break;
          }

          case 'BOUNCE_PAD': {
            const cdMs = Math.max(250, Number(eff.cooldownMs ?? 900));
            if (nowMs >= nextAllowedMs) {
              this.playerEffectCooldowns.set(cdKey, nowMs + cdMs);
              triggeredEvents.push({
                effectType: 'BOUNCE_PAD',
                instanceId: inst.instanceId,
                scaledRadius: eff.scaledRadius,
                impulseY: Number(eff.impulseY ?? 11.5),
                impulseForward: Number(eff.impulseForward ?? 6.0),
                triggerVfxId: inst.triggerVfxId,
              });
            }
            break;
          }

          case 'RESOURCE_NODE': {
            const state = this._getOrInitResourceState(inst.instanceId, eff, nowMs);
            if (!nearbyResourceNode && state.charges > 0) {
              nearbyResourceNode = {
                instanceId: inst.instanceId,
                assetId: inst.assetId,
                scaledRadius: eff.scaledRadius,
                remainingCharges: state.charges,
                harvestLootTableId: inst.harvestLootTableId,
                triggerVfxId: inst.triggerVfxId,
              };
            }
            break;
          }

          case 'PUZZLE_TRIGGER': {
            const prev = this.puzzleStates.get(inst.instanceId);
            if (!prev || !prev.active) {
              const puzzleGroup = String(eff.puzzleGroup ?? 'default');
              this.puzzleStates.set(inst.instanceId, {
                active: true,
                triggeredBy: playerId,
                triggeredAtMs: nowMs,
                puzzleGroup,
              });
              triggeredEvents.push({
                effectType: 'PUZZLE_TRIGGER',
                instanceId: inst.instanceId,
                scaledRadius: eff.scaledRadius,
                puzzleGroup,
                triggeredBy: playerId,
                triggerVfxId: inst.triggerVfxId,
              });
            }
            break;
          }

          case 'PERIODIC_HAZARD': {
            const phase = evaluatePeriodicHazardPhase(eff, nowMs);
            if (phase === 'ACTIVE' && nowMs >= nextAllowedMs) {
              const intervalMs = Math.max(300, Number(eff.activeMs ?? 1500));
              this.playerEffectCooldowns.set(cdKey, nowMs + intervalMs);
              triggeredEvents.push({
                effectType: 'PERIODIC_HAZARD',
                instanceId: inst.instanceId,
                scaledRadius: eff.scaledRadius,
                phase,
                damage: Math.max(1, Number(eff.damage ?? 18)),
                triggerVfxId: inst.triggerVfxId,
              });
            }
            break;
          }

          default:
            break;
        }
      }
    }

    const revealed = this.isPlayerStealthRevealed(playerId, nowMs);
    const inStealth = inStealthZone && !revealed;

    return {
      inStealth,
      inStealthZone,
      stealthRevealed: inStealthZone && revealed,
      stealthRevealSec,
      speedMultiplier,
      nearbyResourceNode,
      triggeredEvents,
    };
  }

  _getOrInitResourceState(instanceId, eff, nowMs) {
    const maxCharges = Math.max(1, Math.round(Number(eff.charges ?? 3)));
    let st = this.resourceStates.get(instanceId);
    if (!st) {
      st = { charges: maxCharges, respawnAtMs: 0 };
      this.resourceStates.set(instanceId, st);
    } else if (st.charges <= 0 && st.respawnAtMs > 0 && nowMs >= st.respawnAtMs) {
      st.charges = maxCharges;
      st.respawnAtMs = 0;
    }
    return st;
  }

  /**
   * Harvests a `RESOURCE_NODE` instance (e.g., player pressed `F`), validating scaled sensor radius
   * and resolving `harvest_loot_table_id` entries for Shared FFA world drops.
   */
  harvestResourceNode(player, instanceId, { lootTables = [], nowMs = Date.now(), rng = Math.random } = {}) {
    const inst = this.instances.get(instanceId);
    if (!inst) return { ok: false, reason: 'INSTANCE_NOT_FOUND' };
    const eff = inst.effects.find((e) => e.effectType === 'RESOURCE_NODE');
    if (!eff) return { ok: false, reason: 'NOT_A_RESOURCE_NODE' };

    const px = Number(player?.x || 0);
    const pz = Number(player?.z || 0);
    const dist = Math.hypot(px - inst.x, pz - inst.z);
    if (dist > eff.scaledRadius) {
      return {
        ok: false,
        reason: 'OUT_OF_RANGE',
        distance: Number(dist.toFixed(4)),
        scaledRadius: eff.scaledRadius,
      };
    }

    const st = this._getOrInitResourceState(instanceId, eff, nowMs);
    if (st.charges <= 0) {
      return { ok: false, reason: 'DEPLETED', respawnAtMs: st.respawnAtMs };
    }

    st.charges -= 1;
    if (st.charges <= 0) {
      const respawnSec = Math.max(5, Number(eff.respawnSec ?? 45));
      st.respawnAtMs = nowMs + respawnSec * 1000;
    }

    const table = Array.isArray(lootTables)
      ? lootTables.find((lt) => String(lt.id) === String(inst.harvestLootTableId))
      : null;
    const rewards = resolveLootTableEntries(table, { level: Number(player?.level || 1), rng });

    return {
      ok: true,
      instanceId: inst.instanceId,
      assetId: inst.assetId,
      scaledRadius: eff.scaledRadius,
      remainingCharges: st.charges,
      harvestLootTableId: inst.harvestLootTableId,
      triggerVfxId: inst.triggerVfxId,
      rewards,
      position: [inst.x, inst.z],
    };
  }
}
