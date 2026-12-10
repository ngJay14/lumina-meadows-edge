/**
 * Shared Data-Driven Boss Skill Execution Engine (Single Source of Truth).
 * Used identically by:
 *   - Client Solo Runtime (src/components/entities/Boss.tsx)
 *   - Server 20Hz Authoritative Sim (server/roomSim.mjs)
 *   - Admin 3D Boss Skill Demo (src/components/admin/BossSkillPreview3D.tsx)
 */

import { BUILTIN_SKILL_DEFINITIONS, sanitizeBossPhases, sanitizeBossSkillSlots } from './bossSkillTypes.mjs';

function r2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Clamp a world XZ point neatly inside the circular boss arena.
 */
export function clampPointToArena(x, z, arenaCenter, arenaRadius, margin = 1.6) {
  const cx = arenaCenter[0];
  const cz = arenaCenter[1];
  const dx = x - cx;
  const dz = z - cz;
  const dist = Math.hypot(dx, dz);
  const maxR = Math.max(2.0, arenaRadius - margin);
  if (dist > maxR && dist > 0.001) {
    return [r2(cx + (dx / dist) * maxR), r2(cz + (dz / dist) * maxR)];
  }
  return [r2(x), r2(z)];
}

/**
 * Resolve which Phase (1..4) the boss should be in for its current HP ratio,
 * returning the matching BossPhaseConfig.
 */
export function resolveBossPhase(hpRatio, phasesInput, legacyP2Threshold = 0.5, legacyP2Atk = 1.28, legacyP2Spd = 1.22) {
  const phases = sanitizeBossPhases(phasesInput, legacyP2Threshold, legacyP2Atk, legacyP2Spd);
  let active = phases[0];
  for (let i = 1; i < phases.length; i++) {
    if (hpRatio <= phases[i].hpThreshold) {
      active = phases[i];
    }
  }
  return { active, phases };
}

/**
 * Compute effective numeric parameters of a skill for a given boss Phase and optional BossSkillSlot override.
 */
export function getEffectiveSkillParams(skillDef, phase = 1, slot = null) {
  const p2 = phase >= 2 && skillDef.phase2Override ? skillDef.phase2Override : null;
  const targetCount = p2?.targetCount ?? skillDef.targeting.targetCount;
  const projectileCount = p2?.projectileCount ?? skillDef.payload.projectileCount;
  const radius = p2?.radius ?? skillDef.telegraph.radius;
  const baseDmgMult = slot?.damageMultOverride ?? p2?.damageMult ?? skillDef.payload.damageMult;
  const baseCd = slot?.cooldownOverrideSec ?? skillDef.timing.cooldownSec;
  const cooldownSec = Number((baseCd * (p2?.cooldownMult ?? 1.0)).toFixed(2));
  return {
    targetCount,
    projectileCount,
    radius,
    damageMult: baseDmgMult,
    cooldownSec,
    telegraphSec: skillDef.timing.telegraphSec,
    recoverySec: skillDef.timing.recoverySec,
  };
}

/**
 * Build a Map<skillId, BossSkillDefinition> from an array or map, always including built-ins as fallback.
 * Optional `embeddedSkills` (per-boss skills from .glb) are merged in on top so runtime lookups
 * seamlessly resolve both Library skills and Model-embedded skills.
 */
export function buildSkillDefMap(skillListOrMap, embeddedSkills = null) {
  const map = new Map();
  for (const def of BUILTIN_SKILL_DEFINITIONS) {
    map.set(def.id, def);
  }
  if (skillListOrMap instanceof Map) {
    for (const [k, v] of skillListOrMap.entries()) {
      if (v && v.id) map.set(k, v);
    }
  } else if (Array.isArray(skillListOrMap)) {
    for (const def of skillListOrMap) {
      if (def && def.id) map.set(def.id, def);
    }
  } else if (skillListOrMap && typeof skillListOrMap === 'object') {
    for (const [k, v] of Object.entries(skillListOrMap)) {
      if (v && v.id) map.set(k, v);
    }
  }
  if (Array.isArray(embeddedSkills)) {
    for (const def of embeddedSkills) {
      if (def && def.id) map.set(def.id, def);
    }
  }
  return map;
}

/**
 * Select the next skill slot for a Boss based on:
 * - Current Phase (enabledPhases)
 * - Per-slot cooldown map (cooldownReadyAtMap[skillId] <= nowMs)
 * - Target distance (minRange..maxRange)
 * - Priority tiers (highest priority wins first)
 * - Weighted random roll within the highest priority tier
 */
export function selectNextBossSkill({
  skillSlots,
  legacyEnabledSkills = ['GROUND_SLAM', 'BOULDER_THROW', 'RING_OF_BLIGHT', 'MIRE_SPIT'],
  skillDefsMap,
  phase = 1,
  targetDist = 5,
  nowMs = 0,
  cooldownReadyAt = {},
  rng = Math.random,
}) {
  const slots = sanitizeBossSkillSlots(skillSlots, legacyEnabledSkills);
  const defs = skillDefsMap instanceof Map ? skillDefsMap : buildSkillDefMap(skillDefsMap);

  const candidates = [];
  const fallbackCandidates = [];

  for (const slot of slots) {
    const def = defs.get(slot.skillId);
    if (!def) continue;
    if (!slot.enabledPhases.includes(phase)) continue;
    const readyAt = cooldownReadyAt[slot.skillId] ?? 0;
    if (nowMs < readyAt) continue;

    fallbackCandidates.push({ slot, def });
    if (targetDist >= def.targeting.minRange && targetDist <= def.targeting.maxRange) {
      candidates.push({ slot, def });
    }
  }

  const pool = candidates.length > 0 ? candidates : fallbackCandidates;
  if (pool.length === 0) {
    // Ultimate safety fallback so Boss never stalls even if all cooldowns are ticking
    const firstSlot = slots[0];
    const firstDef = (firstSlot && defs.get(firstSlot.skillId)) || BUILTIN_SKILL_DEFINITIONS[0];
    return {
      slot: firstSlot || {
        skillId: firstDef.id,
        enabledPhases: [1, 2, 3, 4],
        weight: 100,
        priority: 1,
        cooldownOverrideSec: null,
        damageMultOverride: null,
        animClipOverride: '',
      },
      def: firstDef,
    };
  }

  // Pick highest priority tier
  let maxPrio = -Infinity;
  for (let i = 0; i < pool.length; i++) {
    if (pool[i].slot.priority > maxPrio) maxPrio = pool[i].slot.priority;
  }
  const topTier = pool.filter((c) => c.slot.priority === maxPrio);

  let totalWeight = 0;
  for (let i = 0; i < topTier.length; i++) {
    totalWeight += Math.max(1, topTier[i].slot.weight);
  }
  let roll = rng() * totalWeight;
  for (let i = 0; i < topTier.length; i++) {
    roll -= Math.max(1, topTier[i].slot.weight);
    if (roll <= 0) return topTier[i];
  }
  return topTier[0];
}

/**
 * Compute full 3D Telegraph plan for a selected skill.
 */
export function buildTelegraphPlan({
  skillDef,
  slot = null,
  bossPos,
  targetPos,
  targetVel = [0, 0],
  arenaCenter = [0, 0],
  arenaRadius = 16,
  phase = 1,
  rng = Math.random,
}) {
  const eff = getEffectiveSkillParams(skillDef, phase, slot);
  const bx = bossPos[0];
  const bz = bossPos[1];
  const tx = targetPos[0];
  const tz = targetPos[1];
  const dx = tx - bx;
  const dz = tz - bz;
  const dist = Math.hypot(dx, dz) || 0.001;
  const dirX = dx / dist;
  const dirZ = dz / dist;
  const yaw = Math.atan2(dirX, dirZ);

  const aimMode = skillDef.targeting.aimMode;
  const shape = skillDef.telegraph.shape;
  const targets = [];

  if (skillDef.deliveryType === 'DASH_CHARGE') {
    const dashDist = Math.min(skillDef.payload.dashDistance, Math.max(3, arenaRadius * 1.4));
    const endRawX = bx + dirX * dashDist;
    const endRawZ = bz + dirZ * dashDist;
    const [ex, ez] = clampPointToArena(endRawX, endRawZ, arenaCenter, arenaRadius, 1.8);
    const actualDist = Math.max(2.0, Math.hypot(ex - bx, ez - bz));
    return {
      skillId: skillDef.id,
      deliveryType: skillDef.deliveryType,
      shape: shape === 'NONE' ? 'LINE' : shape,
      origin: [r2(bx), 0.16, r2(bz)],
      targets: [[ex, 0.16, ez]],
      dashEnd: [ex, ez],
      radius: eff.radius,
      length: r2(actualDist),
      width: skillDef.telegraph.width,
      angleDeg: skillDef.telegraph.angleDeg,
      yaw: r2(yaw),
      colorHex: skillDef.telegraph.colorHex,
      telegraphSec: eff.telegraphSec,
      recoverySec: eff.recoverySec,
      animClipOverride: slot?.animClipOverride || '',
      defaultAnimSlot: skillDef.presentation.defaultAnimSlot,
    };
  }

  if (skillDef.deliveryType === 'CONE_CLEAVE') {
    return {
      skillId: skillDef.id,
      deliveryType: skillDef.deliveryType,
      shape: shape === 'NONE' ? 'CONE' : shape,
      origin: [r2(bx), 0.16, r2(bz)],
      targets: [[r2(bx), 0.16, r2(bz)]],
      radius: eff.radius,
      length: eff.radius,
      width: skillDef.telegraph.width,
      angleDeg: skillDef.telegraph.angleDeg,
      yaw: r2(yaw),
      colorHex: skillDef.telegraph.colorHex,
      telegraphSec: eff.telegraphSec,
      recoverySec: eff.recoverySec,
      animClipOverride: slot?.animClipOverride || '',
      defaultAnimSlot: skillDef.presentation.defaultAnimSlot,
    };
  }

  if (aimMode === 'SELF') {
    targets.push([r2(bx), 0.16, r2(bz)]);
  } else if (aimMode === 'RANDOM_ARENA') {
    const count = Math.max(1, eff.targetCount);
    const maxR = Math.max(2.5, arenaRadius - 2.2);
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * maxR;
      const [px, pz] = clampPointToArena(
        arenaCenter[0] + Math.cos(a) * rad,
        arenaCenter[1] + Math.sin(a) * rad,
        arenaCenter,
        arenaRadius,
        1.85
      );
      targets.push([px, 0.16, pz]);
    }
  } else {
    // TARGET_POS or LEAD_VELOCITY
    const leadSec = aimMode === 'LEAD_VELOCITY' ? 0.42 : 0;
    let baseX = tx + (targetVel[0] || 0) * leadSec;
    let baseZ = tz + (targetVel[1] || 0) * leadSec;

    // For melee AOE_CIRCLE close to boss, keep near boss reach if target is far
    if (skillDef.deliveryType === 'AOE_CIRCLE' && skillDef.targeting.maxRange <= 9 && dist > 3.5) {
      const slamDist = Math.min(dist, 3.0);
      baseX = bx + dirX * slamDist;
      baseZ = bz + dirZ * slamDist;
    }

    const [cx0, cz0] = clampPointToArena(baseX, baseZ, arenaCenter, arenaRadius, 1.85);
    targets.push([cx0, 0.16, cz0]);

    const count = Math.max(1, eff.targetCount);
    const spread = Math.max(1.6, skillDef.targeting.spreadRadius || eff.radius * 1.4);
    const perpX = -dirZ;
    const perpZ = dirX;
    for (let i = 1; i < count; i++) {
      let ox;
      let oz;
      if (count === 3) {
        const side = i === 1 ? 1 : -1;
        ox = baseX + perpX * spread * side - dirX * 0.6;
        oz = baseZ + perpZ * spread * side - dirZ * 0.6;
      } else {
        const ang = ((i - 1) / Math.max(1, count - 1)) * Math.PI * 2 + yaw;
        ox = baseX + Math.cos(ang) * spread;
        oz = baseZ + Math.sin(ang) * spread;
      }
      const [px, pz] = clampPointToArena(ox, oz, arenaCenter, arenaRadius, 1.85);
      targets.push([px, 0.16, pz]);
    }
  }

  return {
    skillId: skillDef.id,
    deliveryType: skillDef.deliveryType,
    shape,
    origin: [r2(bx), 0.16, r2(bz)],
    targets,
    radius: eff.radius,
    length: eff.radius,
    width: skillDef.telegraph.width,
    angleDeg: skillDef.telegraph.angleDeg,
    yaw: r2(yaw),
    colorHex: skillDef.telegraph.colorHex,
    telegraphSec: eff.telegraphSec,
    recoverySec: eff.recoverySec,
    animClipOverride: slot?.animClipOverride || '',
    defaultAnimSlot: skillDef.presentation.defaultAnimSlot,
  };
}

/**
 * Pure geometry check: is point (px, pz) inside a frontal cone from (ox, oz) with facing yaw?
 */
export function isPointInCone(px, pz, ox, oz, yaw, radius, angleDeg) {
  const dx = px - ox;
  const dz = pz - oz;
  const dist = Math.hypot(dx, dz);
  if (dist > radius) return false;
  if (dist < 0.4) return true;
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
  const halfRad = ((angleDeg * 0.5) * Math.PI) / 180;
  return dot >= Math.cos(halfRad);
}

/**
 * Pure geometry check: is point (px, pz) within halfWidth of segment (ax, az) -> (bx, bz)?
 */
export function isPointInDashLane(px, pz, ax, az, bx, bz, halfWidth) {
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  if (abLenSq < 0.0001) {
    return Math.hypot(px - ax, pz - az) <= halfWidth;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / abLenSq));
  const closestX = ax + abx * t;
  const closestZ = az + abz * t;
  return Math.hypot(px - closestX, pz - closestZ) <= halfWidth;
}

/**
 * Resolve execution commands for a skill when its telegraph completes.
 * Returns pure data instructions that Client Solo, Server 20Hz, and 3D Demo execute identically.
 */
export function resolveSkillExecution({
  skillDef,
  slot = null,
  telegraphPlan,
  bossPos,
  bossAttack = 25,
  phase = 1,
  speedFactor = 1.0,
  arenaCenter = [0, 0],
  arenaRadius = 16,
  bossName = 'Boss',
}) {
  const eff = getEffectiveSkillParams(skillDef, phase, slot);
  const damage = Math.max(0, Math.round(bossAttack * eff.damageMult));
  const bx = bossPos[0];
  const bz = bossPos[1];
  const yaw = telegraphPlan.yaw || 0;
  const dirX = Math.sin(yaw);
  const dirZ = Math.cos(yaw);
  const targets = telegraphPlan.targets && telegraphPlan.targets.length > 0
    ? telegraphPlan.targets
    : [[r2(bx), 0.16, r2(bz)]];

  const aoeCircles = [];
  const coneHits = [];
  const dashCharges = [];
  const projectiles = [];
  const hazards = [];
  const rings = [];
  const summons = [];

  const sourceLabel = `${bossName} (${skillDef.name?.vi || skillDef.slug})`;
  const vfxColor = skillDef.presentation.vfxColorHex || skillDef.telegraph.colorHex;

  switch (skillDef.deliveryType) {
    case 'AOE_CIRCLE': {
      for (let i = 0; i < targets.length; i++) {
        const [tx, , tz] = targets[i];
        aoeCircles.push({
          x: tx,
          z: tz,
          radius: r2(eff.radius + 0.15),
          damage,
          knockback: skillDef.payload.knockback,
          sourceLabel,
        });
        rings.push({
          position: [tx, 0.22, tz],
          maxRadius: Math.max(eff.radius + 0.6, skillDef.presentation.vfxRingMaxRadius),
          color: vfxColor,
          durationMs: 480,
        });
      }
      break;
    }

    case 'CONE_CLEAVE': {
      coneHits.push({
        originX: r2(bx),
        originZ: r2(bz),
        yaw,
        radius: eff.radius,
        angleDeg: skillDef.telegraph.angleDeg,
        damage,
        knockback: skillDef.payload.knockback,
        sourceLabel,
      });
      rings.push({
        position: [r2(bx + dirX * (eff.radius * 0.45)), 0.22, r2(bz + dirZ * (eff.radius * 0.45))],
        maxRadius: Math.max(eff.radius * 0.85, skillDef.presentation.vfxRingMaxRadius),
        color: vfxColor,
        durationMs: 420,
      });
      break;
    }

    case 'DASH_CHARGE': {
      const end = telegraphPlan.dashEnd || [targets[0][0], targets[0][2]];
      const dist = Math.max(1.5, Math.hypot(end[0] - bx, end[1] - bz));
      const dashSpd = Math.max(6, skillDef.payload.dashSpeed * Math.min(1.4, speedFactor));
      const durationSec = Number((dist / dashSpd).toFixed(3));
      dashCharges.push({
        startX: r2(bx),
        startZ: r2(bz),
        endX: r2(end[0]),
        endZ: r2(end[1]),
        halfWidth: r2(skillDef.telegraph.width * 0.55),
        durationSec,
        damage,
        knockback: skillDef.payload.knockback,
        sourceLabel,
      });
      rings.push({
        position: [r2(end[0]), 0.22, r2(end[1])],
        maxRadius: Math.max(2.6, skillDef.presentation.vfxRingMaxRadius),
        color: vfxColor,
        durationMs: 420,
      });
      break;
    }

    case 'PROJECTILE_FAN': {
      const count = Math.max(1, eff.projectileCount);
      const fanRad = (skillDef.payload.fanAngleDeg * Math.PI) / 180;
      const spd = skillDef.payload.projectileSpeed * Math.min(1.35, speedFactor);
      for (let i = 0; i < count; i++) {
        const offset = count === 1 ? 0 : ((i / (count - 1)) - 0.5) * fanRad;
        const a = yaw + offset;
        projectiles.push({
          owner: 'BOSS',
          kind: skillDef.payload.projectileKind,
          position: [r2(bx + Math.sin(a) * 1.5), 1.55, r2(bz + Math.cos(a) * 1.5)],
          velocity: [r2(Math.sin(a) * spd), 0, r2(Math.cos(a) * spd)],
          damage,
          radius: skillDef.payload.projectileRadius,
          color: skillDef.payload.projectileColor,
          maxLifeMs: 2600,
        });
      }
      if (skillDef.presentation.vfxRingMaxRadius > 0) {
        rings.push({
          position: [r2(bx), 0.22, r2(bz)],
          maxRadius: skillDef.presentation.vfxRingMaxRadius,
          color: vfxColor,
          durationMs: 360,
        });
      }
      break;
    }

    case 'PROJECTILE_RING': {
      const count = Math.max(4, eff.projectileCount);
      const spd = skillDef.payload.projectileSpeed * Math.min(1.35, speedFactor);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + yaw;
        projectiles.push({
          owner: 'BOSS',
          kind: skillDef.payload.projectileKind,
          position: [r2(bx + Math.sin(a) * 1.4), 1.35, r2(bz + Math.cos(a) * 1.4)],
          velocity: [r2(Math.sin(a) * spd), 0, r2(Math.cos(a) * spd)],
          damage,
          radius: skillDef.payload.projectileRadius,
          color: skillDef.payload.projectileColor,
          maxLifeMs: 2800,
        });
      }
      rings.push({
        position: [r2(bx), 0.22, r2(bz)],
        maxRadius: Math.max(4.2, skillDef.presentation.vfxRingMaxRadius),
        color: vfxColor,
        durationMs: 480,
      });
      break;
    }

    case 'PARABOLIC_HAZARD': {
      const arcDur = skillDef.payload.arcDurationMs;
      const arcSec = Math.max(0.25, arcDur / 1000);
      const arcH = skillDef.payload.arcHeight;
      for (let i = 0; i < targets.length; i++) {
        const [tx, , tz] = targets[i];
        const startPos = [r2(bx), 2.55, r2(bz)];
        const endPos = [tx, 0.132, tz];
        projectiles.push({
          owner: 'BOSS',
          kind: skillDef.payload.projectileKind || 'MUD_GLOB',
          position: startPos,
          velocity: [r2((tx - bx) / arcSec), 0, r2((tz - bz) / arcSec)],
          damage,
          radius: skillDef.payload.projectileRadius,
          color: skillDef.payload.projectileColor,
          maxLifeMs: arcDur + 350,
          arcStart: startPos,
          arcTarget: endPos,
          arcDurationMs: arcDur,
          arcHeight: arcH,
        });
        if (skillDef.payload.hazardKind !== 'NONE') {
          hazards.push({
            x: tx,
            y: 0.132,
            z: tz,
            delayMs: arcDur,
            kind: skillDef.payload.hazardKind,
            radius: skillDef.payload.hazardRadius,
            durationMs: skillDef.payload.hazardDurationMs,
            slowFactor: skillDef.payload.hazardSlowFactor,
            dps: skillDef.payload.hazardDps,
          });
        }
      }
      break;
    }

    case 'SUMMON_MINIONS': {
      const count = Math.max(1, skillDef.payload.summonCount);
      const sRad = skillDef.payload.summonRadius;
      const points = [];
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + yaw;
        const [sx, sz] = clampPointToArena(
          bx + Math.cos(a) * sRad,
          bz + Math.sin(a) * sRad,
          arenaCenter,
          arenaRadius,
          1.8
        );
        points.push([sx, sz]);
      }
      summons.push({
        creatureId: skillDef.payload.summonCreatureId || 'builtin_shadow_slime',
        count,
        points,
      });
      rings.push({
        position: [r2(bx), 0.22, r2(bz)],
        maxRadius: Math.max(4.5, skillDef.presentation.vfxRingMaxRadius),
        color: vfxColor,
        durationMs: 520,
      });
      break;
    }
  }

  return {
    skillId: skillDef.id,
    deliveryType: skillDef.deliveryType,
    soundKey: skillDef.presentation.soundKey,
    cameraShake: skillDef.telegraph.cameraShake,
    cooldownSec: eff.cooldownSec,
    recoverySec: eff.recoverySec,
    aoeCircles,
    coneHits,
    dashCharges,
    projectiles,
    hazards,
    rings,
    summons,
  };
}
