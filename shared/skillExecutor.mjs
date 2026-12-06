/**
 * 100% Data-Driven SkillExecutor shared between Client (Solo/Telegraphs) and Server (20Hz Co-op/PvP).
 *
 * Supports all 9 canonical `delivery_type` values without any hardcoded skill IDs or names:
 * - MELEE_ARC
 * - PROJECTILE
 * - AOE_RING
 * - AOE_ZONE
 * - DASH_STRIKE
 * - BEAM
 * - SUMMON
 * - BUFF_SELF
 * - DEBUFF_TARGET
 *
 * Supports `cooldown_ms`, `cast_time_ms` + `telegraph_config`, `status_effects`,
 * `stamina_cost_flat`/`stamina_cost_per_sec`, `animation_slot_key`, 3 VFX slots
 * (`cast_vfx_id`, `projectile_vfx_id`, `impact_vfx_id`), and `scale_with_entity`.
 */

export const SKILL_DELIVERY_TYPES = Object.freeze([
  'MELEE_ARC',
  'PROJECTILE',
  'AOE_RING',
  'AOE_ZONE',
  'DASH_STRIKE',
  'BEAM',
  'SUMMON',
  'BUFF_SELF',
  'DEBUFF_TARGET',
]);

function normalizeSkillDef(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const deliveryType = String(raw.deliveryType ?? raw.delivery_type ?? 'MELEE_ARC').toUpperCase();
  return {
    id: String(raw.id || 'unnamed_skill'),
    ownerScope: String(raw.ownerScope ?? raw.owner_scope ?? 'UNIVERSAL').toUpperCase(),
    deliveryType,
    cooldownMs: Math.max(0, Number(raw.cooldownMs ?? raw.cooldown_ms ?? 0)),
    castTimeMs: Math.max(0, Number(raw.castTimeMs ?? raw.cast_time_ms ?? 0)),
    rangeM: Math.max(0, Number(raw.rangeM ?? raw.range_m ?? 0)),
    areaRadiusM: Math.max(0, Number(raw.areaRadiusM ?? raw.area_radius_m ?? 0)),
    arcDeg: Math.max(0, Math.min(360, Number(raw.arcDeg ?? raw.arc_deg ?? 90))),
    scaleWithEntity: Boolean(raw.scaleWithEntity ?? raw.scale_with_entity ?? false),
    damageMultiplier: Math.max(0, Number(raw.damageMultiplier ?? raw.damage_multiplier ?? 1)),
    flatDamage: Math.max(0, Number(raw.flatDamage ?? raw.flat_damage ?? 0)),
    statusEffects: Array.isArray(raw.statusEffects ?? raw.status_effects)
      ? (raw.statusEffects ?? raw.status_effects)
      : [],
    staminaCostFlat: Math.max(0, Number(raw.staminaCostFlat ?? raw.stamina_cost_flat ?? 0)),
    staminaCostPerSec: Math.max(0, Number(raw.staminaCostPerSec ?? raw.stamina_cost_per_sec ?? 0)),
    animationSlotKey: String(raw.animationSlotKey ?? raw.animation_slot_key ?? 'attack_primary'),
    castVfxId: raw.castVfxId ?? raw.cast_vfx_id ?? null,
    projectileVfxId: raw.projectileVfxId ?? raw.projectile_vfx_id ?? null,
    impactVfxId: raw.impactVfxId ?? raw.impact_vfx_id ?? null,
    telegraphConfig:
      (raw.telegraphConfig ?? raw.telegraph_config) &&
      typeof (raw.telegraphConfig ?? raw.telegraph_config) === 'object'
        ? (raw.telegraphConfig ?? raw.telegraph_config)
        : {},
  };
}

function normalizeDir2D(dx, dz) {
  const len = Math.hypot(dx, dz);
  if (len <= 1e-6) return { x: 0, z: 1 };
  return { x: dx / len, z: dz / len };
}

/**
 * Shortest distance squared from point (px, pz) to 2D line segment (ax, az) -> (bx, bz).
 */
function pointToSegmentDistSq(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const apx = px - ax;
  const apz = pz - az;
  const abLenSq = abx * abx + abz * abz;
  if (abLenSq <= 1e-8) {
    return apx * apx + apz * apz;
  }
  const t = Math.max(0, Math.min(1, (apx * abx + apz * abz) / abLenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

/**
 * Computes effective hitbox & damage metrics for a skill given the caster's scale and base attack.
 * When `scale_with_entity` is true and `casterScale = 2.0`, effective radius doubles (`2.0x`).
 */
export function computeEffectiveSkillMetrics(rawSkill, casterScale = 1, casterAttack = 10) {
  const skill = normalizeSkillDef(rawSkill);
  if (!skill) {
    return {
      scaleFactor: 1,
      effectiveAreaRadiusM: 0,
      effectiveRangeM: 0,
      effectiveInnerRadiusM: 0,
      effectiveDamage: 0,
    };
  }
  const safeScale = Number.isFinite(Number(casterScale)) && Number(casterScale) > 0 ? Number(casterScale) : 1;
  const scaleFactor = skill.scaleWithEntity ? safeScale : 1;
  const effectiveAreaRadiusM = Number((skill.areaRadiusM * scaleFactor).toFixed(5));
  const effectiveRangeM = Number((skill.rangeM * scaleFactor).toFixed(5));
  const innerBase = Math.max(0, Number(skill.telegraphConfig?.innerRadiusM ?? 0));
  const effectiveInnerRadiusM = Number((innerBase * scaleFactor).toFixed(5));
  const effectiveDamage = Math.max(
    0,
    Math.round((Number(casterAttack) || 0) * skill.damageMultiplier + skill.flatDamage)
  );
  return {
    scaleFactor,
    effectiveAreaRadiusM,
    effectiveRangeM,
    effectiveInnerRadiusM,
    effectiveDamage,
  };
}

/**
 * Evaluates a normalized skill against a list of candidate targets `{ id, x, z, radius?, team?, alive? }`.
 * Pure geometric resolution with zero hardcoded skill checks.
 */
export function evaluateSkillDelivery({
  skill: rawSkill,
  caster,
  targetPos = null,
  dirX = 0,
  dirZ = 1,
  candidates = [],
  nowMs = Date.now(),
}) {
  const skill = normalizeSkillDef(rawSkill);
  if (!skill || !caster) {
    return {
      ok: false,
      reason: 'INVALID_INPUT',
    };
  }

  const cx = Number(caster.x || 0);
  const cz = Number(caster.z || 0);
  const casterScale = Number(caster.scale || 1);
  const casterAttack = Number(caster.attack ?? caster.baseAtk ?? 10);
  const metrics = computeEffectiveSkillMetrics(skill, casterScale, casterAttack);
  const dir = normalizeDir2D(
    targetPos && dirX === 0 && dirZ === 0 ? (targetPos.x ?? cx) - cx : dirX,
    targetPos && dirX === 0 && dirZ === 0 ? (targetPos.z ?? cz) - cz : dirZ
  );

  // Clamp targetPos within effectiveRangeM when applicable
  let tx = targetPos && Number.isFinite(Number(targetPos.x)) ? Number(targetPos.x) : cx + dir.x * metrics.effectiveRangeM;
  let tz = targetPos && Number.isFinite(Number(targetPos.z)) ? Number(targetPos.z) : cz + dir.z * metrics.effectiveRangeM;
  const tdx = tx - cx;
  const tdz = tz - cz;
  const tDist = Math.hypot(tdx, tdz);
  if (metrics.effectiveRangeM > 0 && tDist > metrics.effectiveRangeM) {
    tx = cx + (tdx / tDist) * metrics.effectiveRangeM;
    tz = cz + (tdz / tDist) * metrics.effectiveRangeM;
  }

  const hits = [];
  const spawnedProjectiles = [];
  const spawnedZones = [];
  const summons = [];
  const selfBuffs = [];
  let dashDestination = null;

  const isHostileTarget = (cand) => {
    if (!cand || cand.id === caster.id) return false;
    if (cand.alive === false) return false;
    if (caster.team && cand.team && caster.team === cand.team) return false;
    return true;
  };

  switch (skill.deliveryType) {
    case 'MELEE_ARC': {
      const reach = Math.max(metrics.effectiveAreaRadiusM, metrics.effectiveRangeM);
      const halfArcCos = Math.cos(((skill.arcDeg || 90) * Math.PI) / 360);
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if (!isHostileTarget(c)) continue;
        const candR = Math.max(0, Number(c.radius || 0));
        const dx = c.x - cx;
        const dz = c.z - cz;
        const dist = Math.hypot(dx, dz);
        if (dist > reach + candR) continue;
        if (dist > 1e-5 && skill.arcDeg < 359.5) {
          const dot = (dx * dir.x + dz * dir.z) / dist;
          if (dot < halfArcCos) continue;
        }
        hits.push({
          targetId: c.id,
          damage: metrics.effectiveDamage,
          statusEffects: skill.statusEffects,
          distance: Number(dist.toFixed(4)),
        });
      }
      break;
    }

    case 'PROJECTILE': {
      const speed = Math.max(1, Number(skill.telegraphConfig?.projectileSpeed ?? 14));
      const maxRange = Math.max(1, metrics.effectiveRangeM || 12);
      const projRadius = Math.max(0.15, metrics.effectiveAreaRadiusM || 0.5);
      const endX = cx + dir.x * maxRange;
      const endZ = cz + dir.z * maxRange;
      spawnedProjectiles.push({
        skillId: skill.id,
        casterId: caster.id,
        origin: [cx, cz],
        dir: [dir.x, dir.z],
        speed,
        maxRange,
        radius: projRadius,
        damage: metrics.effectiveDamage,
        statusEffects: skill.statusEffects,
        projectileVfxId: skill.projectileVfxId,
        impactVfxId: skill.impactVfxId,
        createdAtMs: nowMs,
      });
      // Also compute first/piercing hits along projectile path for immediate/deterministic verification
      const pierce = Boolean(skill.telegraphConfig?.pierce);
      const pathHits = [];
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if (!isHostileTarget(c)) continue;
        const candR = Math.max(0, Number(c.radius || 0));
        const maxDist = projRadius + candR;
        const dSq = pointToSegmentDistSq(c.x, c.z, cx, cz, endX, endZ);
        if (dSq <= maxDist * maxDist) {
          const travelDist = Math.hypot(c.x - cx, c.z - cz);
          pathHits.push({
            targetId: c.id,
            damage: metrics.effectiveDamage,
            statusEffects: skill.statusEffects,
            distance: Number(travelDist.toFixed(4)),
          });
        }
      }
      pathHits.sort((a, b) => a.distance - b.distance);
      if (pierce) {
        for (let i = 0; i < pathHits.length; i++) hits.push(pathHits[i]);
      } else if (pathHits.length > 0) {
        hits.push(pathHits[0]);
      }
      break;
    }

    case 'AOE_RING': {
      const outerR = metrics.effectiveAreaRadiusM;
      const innerR = metrics.effectiveInnerRadiusM;
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if (!isHostileTarget(c)) continue;
        const candR = Math.max(0, Number(c.radius || 0));
        const dist = Math.hypot(c.x - cx, c.z - cz);
        if (dist <= outerR + candR && dist + candR >= innerR) {
          hits.push({
            targetId: c.id,
            damage: metrics.effectiveDamage,
            statusEffects: skill.statusEffects,
            distance: Number(dist.toFixed(4)),
          });
        }
      }
      break;
    }

    case 'AOE_ZONE': {
      const zoneRadius = metrics.effectiveAreaRadiusM;
      const durationMs = Math.max(500, Number(skill.telegraphConfig?.durationMs ?? 4000));
      const tickIntervalMs = Math.max(200, Number(skill.telegraphConfig?.tickIntervalMs ?? 1000));
      spawnedZones.push({
        id: `zone_${skill.id}_${nowMs}`,
        skillId: skill.id,
        casterId: caster.id,
        x: tx,
        z: tz,
        radius: zoneRadius,
        damagePerTick: metrics.effectiveDamage,
        statusEffects: skill.statusEffects,
        impactVfxId: skill.impactVfxId,
        createdAtMs: nowMs,
        expiresAtMs: nowMs + durationMs,
        tickIntervalMs,
        lastTickAtMs: nowMs,
      });
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if (!isHostileTarget(c)) continue;
        const candR = Math.max(0, Number(c.radius || 0));
        const dist = Math.hypot(c.x - tx, c.z - tz);
        if (dist <= zoneRadius + candR) {
          hits.push({
            targetId: c.id,
            damage: metrics.effectiveDamage,
            statusEffects: skill.statusEffects,
            distance: Number(dist.toFixed(4)),
          });
        }
      }
      break;
    }

    case 'DASH_STRIKE': {
      const dashDist = Math.max(0.5, metrics.effectiveRangeM);
      const endX = cx + dir.x * dashDist;
      const endZ = cz + dir.z * dashDist;
      dashDestination = { x: Number(endX.toFixed(4)), z: Number(endZ.toFixed(4)) };
      const strikeWidth = Math.max(0.4, metrics.effectiveAreaRadiusM);
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if (!isHostileTarget(c)) continue;
        const candR = Math.max(0, Number(c.radius || 0));
        const maxDist = strikeWidth + candR;
        const dSq = pointToSegmentDistSq(c.x, c.z, cx, cz, endX, endZ);
        if (dSq <= maxDist * maxDist) {
          hits.push({
            targetId: c.id,
            damage: metrics.effectiveDamage,
            statusEffects: skill.statusEffects,
            distance: Number(Math.sqrt(dSq).toFixed(4)),
          });
        }
      }
      break;
    }

    case 'BEAM': {
      const beamLen = Math.max(1, metrics.effectiveRangeM);
      const halfWidth = Math.max(0.25, metrics.effectiveAreaRadiusM);
      const endX = cx + dir.x * beamLen;
      const endZ = cz + dir.z * beamLen;
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if (!isHostileTarget(c)) continue;
        const candR = Math.max(0, Number(c.radius || 0));
        const maxDist = halfWidth + candR;
        const dSq = pointToSegmentDistSq(c.x, c.z, cx, cz, endX, endZ);
        if (dSq <= maxDist * maxDist) {
          hits.push({
            targetId: c.id,
            damage: metrics.effectiveDamage,
            statusEffects: skill.statusEffects,
            distance: Number(Math.hypot(c.x - cx, c.z - cz).toFixed(4)),
          });
        }
      }
      break;
    }

    case 'SUMMON': {
      const count = Math.max(1, Math.min(8, Math.round(Number(skill.telegraphConfig?.summonCount ?? 2))));
      const ringR = Math.max(1.0, Number(skill.telegraphConfig?.summonRadius ?? metrics.effectiveAreaRadiusM ?? 2.5));
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        summons.push({
          summonId: `summon_${skill.id}_${nowMs}_${i}`,
          ownerId: caster.id,
          skillId: skill.id,
          mobId: skill.telegraphConfig?.summonMobId || null,
          x: Number((tx + Math.cos(ang) * ringR).toFixed(4)),
          z: Number((tz + Math.sin(ang) * ringR).toFixed(4)),
        });
      }
      break;
    }

    case 'BUFF_SELF': {
      for (let i = 0; i < skill.statusEffects.length; i++) {
        selfBuffs.push({
          targetId: caster.id,
          effect: skill.statusEffects[i],
        });
      }
      break;
    }

    case 'DEBUFF_TARGET': {
      const debuffR = Math.max(0.5, metrics.effectiveAreaRadiusM);
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if (!isHostileTarget(c)) continue;
        const candR = Math.max(0, Number(c.radius || 0));
        const dist = Math.hypot(c.x - tx, c.z - tz);
        if (dist <= debuffR + candR) {
          hits.push({
            targetId: c.id,
            damage: metrics.effectiveDamage,
            statusEffects: skill.statusEffects,
            distance: Number(dist.toFixed(4)),
          });
        }
      }
      break;
    }

    default:
      return { ok: false, reason: `UNSUPPORTED_DELIVERY_TYPE:${skill.deliveryType}` };
  }

  return {
    ok: true,
    phase: 'RESOLVED',
    skillId: skill.id,
    deliveryType: skill.deliveryType,
    scaleFactor: metrics.scaleFactor,
    effectiveAreaRadiusM: metrics.effectiveAreaRadiusM,
    effectiveRangeM: metrics.effectiveRangeM,
    effectiveInnerRadiusM: metrics.effectiveInnerRadiusM,
    effectiveDamage: metrics.effectiveDamage,
    origin: { x: cx, z: cz },
    targetPos: { x: tx, z: tz },
    dir,
    hits,
    spawnedProjectiles,
    spawnedZones,
    summons,
    selfBuffs,
    dashDestination,
    animationSlotKey: skill.animationSlotKey,
    vfx: {
      castVfxId: skill.castVfxId,
      projectileVfxId: skill.projectileVfxId,
      impactVfxId: skill.impactVfxId,
    },
    telegraph: {
      shape: skill.telegraphConfig?.shape || skill.deliveryType,
      color: skill.telegraphConfig?.color || '#ef4444',
      opacity: Number(skill.telegraphConfig?.opacity ?? 0.45),
      radius: metrics.effectiveAreaRadiusM,
      range: metrics.effectiveRangeM,
      arcDeg: skill.arcDeg,
      castTimeMs: skill.castTimeMs,
    },
  };
}

/**
 * Stateful data-driven SkillExecutor managing cooldowns, telegraph cast wind-ups,
 * stamina checks, and lingering AOE_ZONE ticks.
 */
export class SkillExecutor {
  constructor() {
    /** @type {Map<string, number>} */
    this.cooldownUntilMs = new Map();
    /** @type {Map<string, object>} */
    this.pendingCasts = new Map();
    /** @type {Map<string, object>} */
    this.activeZones = new Map();
    this._seq = 1;
  }

  _cdKey(casterId, skillId) {
    return `${casterId}:${skillId}`;
  }

  isOnCooldown(casterId, skillId, nowMs = Date.now()) {
    const until = this.cooldownUntilMs.get(this._cdKey(casterId, skillId)) || 0;
    return nowMs < until;
  }

  getRemainingCooldownMs(casterId, skillId, nowMs = Date.now()) {
    const until = this.cooldownUntilMs.get(this._cdKey(casterId, skillId)) || 0;
    return Math.max(0, until - nowMs);
  }

  /**
   * Begins casting a skill. If `castTimeMs > 0` and `immediateResolve` is false, queues a telegraph cast
   * and returns `{ ok: true, phase: 'CASTING', castId, telegraph, vfx }`.
   * Otherwise resolves immediately and returns the full delivery result.
   */
  beginCast({
    skill: rawSkill,
    caster,
    targetPos = null,
    dirX = 0,
    dirZ = 1,
    candidates = [],
    staminaState = null,
    nowMs = Date.now(),
    immediateResolve = false,
  }) {
    const skill = normalizeSkillDef(rawSkill);
    if (!skill || !caster || !caster.id) {
      return { ok: false, reason: 'INVALID_SKILL_OR_CASTER' };
    }

    if (this.isOnCooldown(caster.id, skill.id, nowMs)) {
      return {
        ok: false,
        reason: 'ON_COOLDOWN',
        remainingCooldownMs: this.getRemainingCooldownMs(caster.id, skill.id, nowMs),
      };
    }

    if (staminaState && skill.staminaCostFlat > 0) {
      if (staminaState.isExhausted || staminaState.current < skill.staminaCostFlat) {
        return { ok: false, reason: 'INSUFFICIENT_STAMINA' };
      }
      staminaState.current = Math.max(0, staminaState.current - skill.staminaCostFlat);
      staminaState.lastSpendAtMs = nowMs;
    }

    // Lock cooldown on cast start
    if (skill.cooldownMs > 0) {
      this.cooldownUntilMs.set(this._cdKey(caster.id, skill.id), nowMs + skill.cooldownMs);
    }

    const metrics = computeEffectiveSkillMetrics(skill, caster.scale || 1, caster.attack ?? caster.baseAtk ?? 10);

    if (skill.castTimeMs > 0 && !immediateResolve) {
      const castId = `cast_${this._seq++}`;
      const pending = {
        castId,
        skill,
        casterId: caster.id,
        casterSnapshot: { ...caster },
        targetPos: targetPos ? { x: Number(targetPos.x || 0), z: Number(targetPos.z || 0) } : null,
        dirX,
        dirZ,
        startedAtMs: nowMs,
        resolveAtMs: nowMs + skill.castTimeMs,
        telegraph: {
          castId,
          skillId: skill.id,
          deliveryType: skill.deliveryType,
          shape: skill.telegraphConfig?.shape || skill.deliveryType,
          color: skill.telegraphConfig?.color || '#ef4444',
          opacity: Number(skill.telegraphConfig?.opacity ?? 0.45),
          origin: [Number(caster.x || 0), Number(caster.z || 0)],
          targetPos: targetPos ? [Number(targetPos.x || 0), Number(targetPos.z || 0)] : null,
          dir: [dirX, dirZ],
          radius: metrics.effectiveAreaRadiusM,
          range: metrics.effectiveRangeM,
          arcDeg: skill.arcDeg,
          durationMs: skill.castTimeMs,
          startedAtMs: nowMs,
        },
      };
      this.pendingCasts.set(castId, pending);
      return {
        ok: true,
        phase: 'CASTING',
        castId,
        skillId: skill.id,
        deliveryType: skill.deliveryType,
        scaleFactor: metrics.scaleFactor,
        effectiveAreaRadiusM: metrics.effectiveAreaRadiusM,
        effectiveRangeM: metrics.effectiveRangeM,
        animationSlotKey: skill.animationSlotKey,
        telegraph: pending.telegraph,
        vfx: {
          castVfxId: skill.castVfxId,
          projectileVfxId: skill.projectileVfxId,
          impactVfxId: skill.impactVfxId,
        },
      };
    }

    const result = evaluateSkillDelivery({
      skill,
      caster,
      targetPos,
      dirX,
      dirZ,
      candidates,
      nowMs,
    });
    if (result.ok && result.spawnedZones.length > 0) {
      for (let i = 0; i < result.spawnedZones.length; i++) {
        this.activeZones.set(result.spawnedZones[i].id, result.spawnedZones[i]);
      }
    }
    return result;
  }

  /**
   * Advances pending telegraph casts & active AOE_ZONE ticks.
   * Returns `{ resolvedCasts, zoneTicks }` without allocating when empty.
   */
  tick(nowMs, { getCaster, getCandidates }) {
    const resolvedCasts = [];
    const zoneTicks = [];

    if (this.pendingCasts.size > 0) {
      for (const [castId, cast] of this.pendingCasts.entries()) {
        if (nowMs < cast.resolveAtMs) continue;
        this.pendingCasts.delete(castId);
        const liveCaster = typeof getCaster === 'function' ? getCaster(cast.casterId) || cast.casterSnapshot : cast.casterSnapshot;
        if (liveCaster.alive === false) continue;
        const candidates = typeof getCandidates === 'function' ? getCandidates(liveCaster, cast.skill) : [];
        const res = evaluateSkillDelivery({
          skill: cast.skill,
          caster: liveCaster,
          targetPos: cast.targetPos,
          dirX: cast.dirX,
          dirZ: cast.dirZ,
          candidates,
          nowMs,
        });
        if (res.ok) {
          if (res.spawnedZones.length > 0) {
            for (let i = 0; i < res.spawnedZones.length; i++) {
              this.activeZones.set(res.spawnedZones[i].id, res.spawnedZones[i]);
            }
          }
          resolvedCasts.push({ castId, result: res });
        }
      }
    }

    if (this.activeZones.size > 0) {
      for (const [zoneId, zone] of this.activeZones.entries()) {
        if (nowMs >= zone.expiresAtMs) {
          this.activeZones.delete(zoneId);
          continue;
        }
        if (nowMs - zone.lastTickAtMs < zone.tickIntervalMs) continue;
        zone.lastTickAtMs = nowMs;
        const candidates =
          typeof getCandidates === 'function'
            ? getCandidates({ id: zone.casterId, x: zone.x, z: zone.z }, { areaRadiusM: zone.radius })
            : [];
        const hits = [];
        for (let i = 0; i < candidates.length; i++) {
          const c = candidates[i];
          if (!c || c.id === zone.casterId || c.alive === false) continue;
          const dist = Math.hypot(c.x - zone.x, c.z - zone.z);
          if (dist <= zone.radius + Math.max(0, Number(c.radius || 0))) {
            hits.push({
              targetId: c.id,
              damage: zone.damagePerTick,
              statusEffects: zone.statusEffects,
            });
          }
        }
        if (hits.length > 0) {
          zoneTicks.push({ zoneId, skillId: zone.skillId, casterId: zone.casterId, hits });
        }
      }
    }

    return { resolvedCasts, zoneTicks };
  }
}
