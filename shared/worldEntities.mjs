/**
 * Shared 100% Data-Driven Entity Spawner, Boss Phase Engine, Weighted Skill Selector & Shared FFA Loot Resolver.
 * Used identically by Server (`server/roomSim.mjs`) and Client Solo (`src/`).
 * Zero hardcoded mob/boss IDs.
 */

import { hashSeed, mulberry32 } from './prng.mjs';
import { normalizeLocalizedText } from './i18n.mjs';

function round2(n) {
  return Math.round(Number(n || 0) * 100) / 100;
}

function pointInPolygon2D(px, pz, poly) {
  if (!Array.isArray(poly) || poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = Number(poly[i]?.x ?? poly[i]?.[0] ?? 0);
    const zi = Number(poly[i]?.z ?? poly[i]?.y ?? poly[i]?.[1] ?? 0);
    const xj = Number(poly[j]?.x ?? poly[j]?.[0] ?? 0);
    const zj = Number(poly[j]?.z ?? poly[j]?.y ?? poly[j]?.[1] ?? 0);
    const intersect = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function getPolygonBounds(poly) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const x = Number(poly[i]?.x ?? poly[i]?.[0] ?? 0);
    const z = Number(poly[i]?.z ?? poly[i]?.y ?? poly[i]?.[1] ?? 0);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

function samplePointInPolygonOrZone(polygon, zone, rng) {
  const poly = Array.isArray(polygon) && polygon.length >= 3
    ? polygon
    : Array.isArray(zone?.polygon) && zone.polygon.length >= 3
      ? zone.polygon
      : null;

  if (poly) {
    const b = getPolygonBounds(poly);
    const spanX = Math.max(1, b.maxX - b.minX);
    const spanZ = Math.max(1, b.maxZ - b.minZ);
    for (let attempt = 0; attempt < 32; attempt++) {
      const x = b.minX + rng() * spanX;
      const z = b.minZ + rng() * spanZ;
      if (pointInPolygon2D(x, z, poly)) {
        return [round2(x), round2(z)];
      }
    }
    return [round2((b.minX + b.maxX) * 0.5), round2((b.minZ + b.maxZ) * 0.5)];
  }

  const cx = Number(zone?.centerX ?? 0);
  const cz = Number(zone?.centerZ ?? 0);
  const r = Math.max(2, Number(zone?.radius ?? 24) * 0.82);
  const angle = rng() * Math.PI * 2;
  const dist = Math.sqrt(rng()) * r;
  return [round2(cx + Math.cos(angle) * dist), round2(cz + Math.sin(angle) * dist)];
}

/**
 * Normalizes a mob/boss skills_config array, falling back to `availableSkillIds` if empty.
 */
export function normalizeEntitySkillsConfig(skillsConfig, availableSkillIds = [], fallbackDamage = 10) {
  const list = Array.isArray(skillsConfig) && skillsConfig.length > 0
    ? skillsConfig
    : (Array.isArray(availableSkillIds) ? availableSkillIds : []).map((skillId) => ({
        skillId: String(skillId),
        weight: 1,
        damage: fallbackDamage,
      }));

  return list
    .filter((entry) => entry && entry.skillId)
    .map((entry) => ({
      skillId: String(entry.skillId),
      overrideDescI18n: entry.overrideDescI18n || null,
      weight: Math.max(0.01, Number(entry.weight ?? 1)),
      damage: entry.damage !== undefined && entry.damage !== null ? Math.max(0, Number(entry.damage)) : null,
      cooldownOverrideMs:
        entry.cooldownOverrideMs !== undefined && entry.cooldownOverrideMs !== null
          ? Math.max(0, Math.round(Number(entry.cooldownOverrideMs)))
          : null,
    }));
}

/**
 * Deterministically spawns all Zone Mobs from `manifest.zoneMobSpawns` + `manifest.mobs` + `manifest.zones`.
 * Supports full per-Zone overrides: skinId, bilingual name/description/lore, levelMin/Max, hp,
 * baseDamage, spawnCount, respawnSec, spawnAreaPolygon, skillsConfig, rewardMode, lootTableId, chestId.
 */
export function resolveZoneMobSpawns(manifest, { worldSeed = 42077, mapId = null, zoneId = null } = {}) {
  const zones = Array.isArray(manifest?.zones) ? manifest.zones : [];
  const mobs = Array.isArray(manifest?.mobs) ? manifest.mobs : [];
  const spawns = Array.isArray(manifest?.zoneMobSpawns) ? manifest.zoneMobSpawns : [];

  const zoneById = new Map(zones.map((z) => [String(z.id), z]));
  const mobById = new Map(mobs.map((m) => [String(m.id), m]));

  const resolved = [];

  for (let sIdx = 0; sIdx < spawns.length; sIdx++) {
    const sp = spawns[sIdx];
    if (!sp || !sp.zoneId || !sp.mobId) continue;
    if (zoneId && String(sp.zoneId) !== String(zoneId)) continue;

    const zone = zoneById.get(String(sp.zoneId));
    const mobDef = mobById.get(String(sp.mobId));
    if (!zone || !mobDef) continue;
    if (mapId && zone.mapId && String(zone.mapId) !== String(mapId)) continue;

    const count = Math.max(0, Math.round(Number(sp.spawnCount ?? 0)));
    if (count === 0) continue;

    const lvlMin = Math.max(1, Math.round(Number(sp.levelMin ?? 1)));
    const lvlMax = Math.max(lvlMin, Math.round(Number(sp.levelMax ?? lvlMin)));
    const resolvedHp = Math.max(1, Number(sp.hp ?? mobDef.baseHp ?? 50));
    const resolvedDamage = Math.max(0, Number(sp.baseDamage ?? mobDef.baseAtk ?? 10));
    const resolvedSkinId = sp.skinId || mobDef.defaultSkinId || null;
    const nameI18n = sp.overrideName
      ? normalizeLocalizedText(sp.overrideName, mobDef.name?.vi || mobDef.id)
      : normalizeLocalizedText(mobDef.name, mobDef.id);
    const descriptionI18n = sp.overrideDescription
      ? normalizeLocalizedText(sp.overrideDescription, '')
      : normalizeLocalizedText(mobDef.description, '');
    const loreI18n = sp.overrideLore
      ? normalizeLocalizedText(sp.overrideLore, '')
      : normalizeLocalizedText(mobDef.lore, '');
    const skillsConfig = normalizeEntitySkillsConfig(
      sp.skillsConfig,
      mobDef.availableSkillIds,
      resolvedDamage
    );

    const rng = mulberry32(hashSeed(worldSeed, sp.zoneId, sp.id));
    const placedPoints = [];

    for (let i = 0; i < count; i++) {
      let pt = samplePointInPolygonOrZone(sp.spawnAreaPolygon, zone, rng);
      for (let spacingTry = 0; spacingTry < 8; spacingTry++) {
        const tooClose = placedPoints.some(
          ([px, pz]) => Math.hypot(pt[0] - px, pt[1] - pz) < 3.2
        );
        if (!tooClose) break;
        pt = samplePointInPolygonOrZone(sp.spawnAreaPolygon, zone, rng);
      }
      placedPoints.push(pt);

      const level = lvlMin + Math.floor(rng() * (lvlMax - lvlMin + 1));
      const yaw = round2(rng() * Math.PI * 2);

      resolved.push({
        id: `${sp.id}__${i + 1}`,
        spawnConfigId: String(sp.id),
        mobDefId: String(mobDef.id),
        zoneId: String(zone.id),
        mapId: String(zone.mapId || 'map_meadows_edge'),
        skinId: resolvedSkinId,
        nameI18n,
        descriptionI18n,
        loreI18n,
        name: nameI18n.vi || nameI18n.en || mobDef.id,
        level,
        levelMin: lvlMin,
        levelMax: lvlMax,
        hp: resolvedHp,
        maxHp: resolvedHp,
        attack: resolvedDamage,
        baseDamage: resolvedDamage,
        defense: Math.max(0, Number(mobDef.baseDef ?? 0)),
        moveSpeed: Math.max(0.5, Number(mobDef.moveSpeed ?? 3.2)),
        aggroRadius: Math.max(2, Number(mobDef.aggroRadius ?? 9.0)),
        leashRadius: Math.max(4, Number(mobDef.leashRadius ?? 18.0)),
        colliderConfig: mobDef.colliderConfig || { primitive: 'cylinder', radius: 0.55, halfHeight: 0.85 },
        defaultBehavior: String(mobDef.defaultBehavior || 'AGGRESSIVE'),
        expReward: Math.max(0, Math.round(Number(mobDef.expReward ?? 25))),
        respawnSec: Math.max(0, Number(sp.respawnSec ?? 30)),
        skillsConfig,
        rewardMode: sp.rewardMode === 'CHEST_SPAWN' ? 'CHEST_SPAWN' : 'DIRECT_DROP',
        lootTableId: sp.lootTableId || null,
        chestId: sp.chestId || null,
        spawnX: pt[0],
        spawnZ: pt[1],
        x: pt[0],
        z: pt[1],
        yaw,
        isSmallMob: true,
      });
    }
  }

  return resolved;
}

/**
 * Resolves all Boss Arena Placements from `manifest.zoneBossPlacements` + `manifest.bosses` + `manifest.zones`.
 * Places every Boss at exact `(arenaX, arenaZ)` with `arenaRadius`, bilingual overrides, phases, respawn, & portal.
 */
export function resolveZoneBossPlacements(manifest, { mapId = null, zoneId = null } = {}) {
  const zones = Array.isArray(manifest?.zones) ? manifest.zones : [];
  const bosses = Array.isArray(manifest?.bosses) ? manifest.bosses : [];
  const placements = Array.isArray(manifest?.zoneBossPlacements) ? manifest.zoneBossPlacements : [];

  const zoneById = new Map(zones.map((z) => [String(z.id), z]));
  const bossById = new Map(bosses.map((b) => [String(b.id), b]));

  const resolved = [];

  for (let i = 0; i < placements.length; i++) {
    const bp = placements[i];
    if (!bp || !bp.zoneId || !bp.bossId) continue;
    if (zoneId && String(bp.zoneId) !== String(zoneId)) continue;

    const zone = zoneById.get(String(bp.zoneId));
    const bossDef = bossById.get(String(bp.bossId));
    if (!zone || !bossDef) continue;
    if (mapId && zone.mapId && String(zone.mapId) !== String(mapId)) continue;

    const resolvedHp = Math.max(1, Number(bp.hp ?? bossDef.baseHp ?? 450));
    const resolvedDamage = Math.max(0, Number(bp.baseDamage ?? bossDef.baseAtk ?? 26));
    const resolvedSkinId = bp.skinId || bossDef.defaultSkinId || null;
    const nameI18n = bp.overrideName
      ? normalizeLocalizedText(bp.overrideName, bossDef.name?.vi || bossDef.id)
      : normalizeLocalizedText(bossDef.name, bossDef.id);
    const descriptionI18n = bp.overrideDescription
      ? normalizeLocalizedText(bp.overrideDescription, '')
      : normalizeLocalizedText(bossDef.description, '');
    const loreI18n = bp.overrideLore
      ? normalizeLocalizedText(bp.overrideLore, '')
      : normalizeLocalizedText(bossDef.lore, '');

    const rawPhases =
      Array.isArray(bp.phasesOverride) && bp.phasesOverride.length > 0
        ? bp.phasesOverride
        : Array.isArray(bossDef.phasesConfig)
          ? bossDef.phasesConfig
          : [];

    const phasesConfig = rawPhases
      .map((ph, idx) => ({
        phase: Math.max(1, Math.round(Number(ph?.phase ?? idx + 1))),
        hpThresholdPct: Math.max(0, Math.min(100, Number(ph?.hpThresholdPct ?? (idx === 0 ? 100 : 50)))),
        animationClip: String(ph?.animationClip || (idx === 0 ? 'idle' : 'phase_shift')),
        speedMultiplier: Math.max(0.2, Number(ph?.speedMultiplier ?? 1.0)),
        damageMultiplier: Math.max(0.2, Number(ph?.damageMultiplier ?? 1.0)),
        skills: normalizeEntitySkillsConfig(ph?.skills, bossDef.availableSkillIds, resolvedDamage),
      }))
      .sort((a, b) => b.hpThresholdPct - a.hpThresholdPct);

    const skillsConfig = normalizeEntitySkillsConfig(
      bp.skillsConfig,
      bossDef.availableSkillIds,
      resolvedDamage
    );

    const arenaX = round2(bp.arenaX);
    const arenaZ = round2(bp.arenaZ);
    const arenaRadius = Math.max(2, Number(bp.arenaRadius ?? 14));

    resolved.push({
      id: String(bp.id),
      placementId: String(bp.id),
      arenaId: String(bp.id),
      arenaIndex: i,
      bossDefId: String(bossDef.id),
      zoneId: String(zone.id),
      mapId: String(zone.mapId || 'map_meadows_edge'),
      skinId: resolvedSkinId,
      nameI18n,
      descriptionI18n,
      loreI18n,
      name: nameI18n.vi || nameI18n.en || bossDef.id,
      arenaCenter: [arenaX, arenaZ],
      arenaX,
      arenaZ,
      arenaRadius,
      x: arenaX,
      z: arenaZ,
      hp: resolvedHp,
      maxHp: resolvedHp,
      baseDamage: resolvedDamage,
      defense: Math.max(0, Number(bossDef.baseDef ?? 5)),
      moveSpeed: Math.max(0.5, Number(bossDef.moveSpeed ?? 3.4)),
      aggroRadius: Math.max(4, Number(bossDef.aggroRadius ?? arenaRadius)),
      leashRadius: Math.max(arenaRadius, Number(bossDef.leashRadius ?? arenaRadius + 4)),
      colliderConfig: bossDef.colliderConfig || { primitive: 'cylinder', radius: 1.35, halfHeight: 2.1 },
      expReward: Math.max(0, Math.round(Number(bossDef.expReward ?? 250))),
      skillsConfig,
      phasesConfig,
      bossRespawnSec:
        bp.bossRespawnSec !== null && bp.bossRespawnSec !== undefined
          ? Math.max(0, Number(bp.bossRespawnSec))
          : null,
      rewardMode: bp.rewardMode === 'DIRECT_DROP' ? 'DIRECT_DROP' : 'CHEST_SPAWN',
      lootTableId: bp.lootTableId || null,
      chestId: bp.chestId || null,
      spawnPortalId: bp.spawnPortalId || null,
    });
  }

  return resolved;
}

/**
 * Selects the next off-cooldown skill from an entity's weighted `skillsConfig`.
 */
export function selectWeightedEntitySkill(skillsConfig, skillsById, cooldownMap, nowMs = Date.now(), rng = Math.random) {
  if (!Array.isArray(skillsConfig) || skillsConfig.length === 0) return null;
  const ready = [];
  let totalWeight = 0;

  for (let i = 0; i < skillsConfig.length; i++) {
    const entry = skillsConfig[i];
    if (!entry || !entry.skillId) continue;
    const skillDef = skillsById?.get ? skillsById.get(entry.skillId) : skillsById?.[entry.skillId];
    if (!skillDef) continue;
    const readyAt = cooldownMap?.get ? (cooldownMap.get(entry.skillId) || 0) : 0;
    if (nowMs < readyAt) continue;
    const w = Math.max(0.01, Number(entry.weight ?? 1));
    ready.push({ entry, skillDef, weight: w });
    totalWeight += w;
  }

  if (ready.length === 0 || totalWeight <= 0) return null;

  let roll = rng() * totalWeight;
  for (let i = 0; i < ready.length; i++) {
    roll -= ready[i].weight;
    if (roll <= 0 || i === ready.length - 1) {
      const picked = ready[i];
      const cooldownMs =
        picked.entry.cooldownOverrideMs !== null && picked.entry.cooldownOverrideMs !== undefined
          ? picked.entry.cooldownOverrideMs
          : Math.max(200, Number(picked.skillDef.cooldownMs ?? 1500));
      return {
        skillId: picked.entry.skillId,
        skillDef: picked.skillDef,
        entry: picked.entry,
        damageOverride: picked.entry.damage,
        cooldownMs,
      };
    }
  }
  return null;
}

/**
 * Evaluates Boss `phasesConfig` against current HP percentage (0..100).
 * Returns transition details when the Boss crosses into a new phase threshold.
 */
export function evaluateBossPhaseTransition(boss, currentHpPct) {
  const phases = Array.isArray(boss?.phasesConfig) ? boss.phasesConfig : [];
  if (phases.length === 0) {
    return { transitioned: false, phase: Number(boss?.phase || 1), phaseDef: null };
  }

  const pct = Math.max(0, Math.min(100, Number(currentHpPct)));
  let targetPhase = phases[0];

  for (let i = 0; i < phases.length; i++) {
    const ph = phases[i];
    if (pct <= Number(ph.hpThresholdPct ?? 100) && Number(ph.phase) >= Number(targetPhase.phase)) {
      targetPhase = ph;
    }
  }

  const curPhase = Number(boss?.phase || 1);
  if (Number(targetPhase.phase) > curPhase) {
    return {
      transitioned: true,
      phase: Number(targetPhase.phase),
      animationClip: String(targetPhase.animationClip || 'phase_shift'),
      speedMultiplier: Number(targetPhase.speedMultiplier ?? 1.0),
      damageMultiplier: Number(targetPhase.damageMultiplier ?? 1.0),
      skills: Array.isArray(targetPhase.skills) ? targetPhase.skills : [],
      phaseDef: targetPhase,
    };
  }

  return { transitioned: false, phase: curPhase, phaseDef: targetPhase };
}

/**
 * Rolls Shared FFA (`SHARED_FFA`) WorldDrops from a `loot_tables` entry list.
 * Enforces the Section 8 rule: small mobs (`isSmallMob=true`) NEVER directly drop the primary currency;
 * they drop Mana Stones / configured items instead.
 */
export function rollLootTableDrops(
  lootTable,
  {
    mobLevel = 1,
    itemsById = new Map(),
    currenciesById = new Map(),
    isSmallMob = false,
    originX = 0,
    originZ = 0,
    mapId = 'map_meadows_edge',
    despawnSec = 180,
    rng = Math.random,
    nowMs = Date.now(),
    idPrefix = 'wdrop',
  } = {}
) {
  if (!lootTable || !Array.isArray(lootTable.entries)) return [];
  const drops = [];
  const lvl = Math.max(1, Number(mobLevel || 1));

  for (let i = 0; i < lootTable.entries.length; i++) {
    const entry = lootTable.entries[i];
    if (!entry || !entry.refId) continue;

    const minLvl = Number(entry.minMobLevel ?? 1);
    const maxLvl = Number(entry.maxMobLevel ?? 999);
    if (lvl < minLvl || lvl > maxLvl) continue;

    const chance = Math.max(0, Math.min(1, Number(entry.dropChance ?? 1)));
    if (rng() > chance) continue;

    const rewardType = String(entry.rewardType || 'ITEM').toUpperCase();
    const refId = String(entry.refId);

    // Section 8 / P5B-02: Small mobs must NOT directly drop primary currency (Quang Thach / Lumina Shard)
    if (isSmallMob && rewardType === 'CURRENCY') {
      const curDef = currenciesById?.get ? currenciesById.get(refId) : null;
      if (!curDef || curDef.isDefaultPrimary) {
        continue;
      }
    }

    const minQty = Math.max(1, Math.round(Number(entry.minQty ?? 1)));
    const maxQty = Math.max(minQty, Math.round(Number(entry.maxQty ?? minQty)));
    const qty = minQty + Math.floor(rng() * (maxQty - minQty + 1));

    const angle = rng() * Math.PI * 2;
    const dist = 0.8 + rng() * 1.4;
    const dropX = round2(originX + Math.cos(angle) * dist);
    const dropZ = round2(originZ + Math.sin(angle) * dist);

    const itemDef = rewardType === 'ITEM' && itemsById?.get ? itemsById.get(refId) : null;
    const curDef = rewardType === 'CURRENCY' && currenciesById?.get ? currenciesById.get(refId) : null;

    drops.push({
      id: `${idPrefix}-${nowMs}-${i}-${Math.floor(rng() * 1e6).toString(36)}`,
      sharedFfa: true,
      claimed: false,
      mapId: String(mapId || 'map_meadows_edge'),
      position: [dropX, 0, dropZ],
      spawnOrigin: [round2(originX), 0.7, round2(originZ)],
      type: rewardType === 'CURRENCY' ? 'EMBER' : itemDef?.itemType === 'WEAPON' ? 'WEAPON' : 'ITEM',
      rewardType,
      refId,
      itemId: rewardType === 'ITEM' ? refId : null,
      itemType: itemDef?.itemType || (rewardType === 'CURRENCY' ? 'CURRENCY' : 'MATERIAL_MANA_STONE'),
      currencyId: rewardType === 'CURRENCY' ? refId : null,
      skinId: itemDef?.defaultSkinId || curDef?.skinId || (rewardType === 'SKIN' ? refId : null),
      nameI18n: itemDef?.name || curDef?.name || { vi: refId, en: refId },
      stackable: rewardType === 'CURRENCY' ? true : Boolean(itemDef?.stackable ?? true),
      maxStack: rewardType === 'CURRENCY' ? Number(curDef?.maxStack ?? 999999) : Number(itemDef?.maxStack ?? 99),
      qty,
      amount: qty,
      currentDurability: itemDef?.hasDurability ? Number(itemDef.maxDurability ?? 100) : null,
      maxDurability: itemDef?.hasDurability ? Number(itemDef.maxDurability ?? 100) : null,
      createdAt: nowMs,
      despawnAt: nowMs + Math.max(15, Number(despawnSec || 180)) * 1000,
    });
  }

  return drops;
}

/**
 * Checks whether a player is inside a Boss Arena (same Map + within arenaRadius + padding).
 * Used for Co-op Cross-Map Isolation so Boss HP bars only display to players in that Boss's Arena.
 */
export function isPlayerInsideBossArena(playerX, playerZ, playerMapId, boss, paddingM = 2.5) {
  if (!boss || boss.defeated) return false;
  if (boss.mapId && playerMapId && String(boss.mapId) !== String(playerMapId)) {
    return false;
  }
  const ax = Number(boss.arenaX ?? boss.arenaCenter?.[0] ?? 0);
  const az = Number(boss.arenaZ ?? boss.arenaCenter?.[1] ?? 0);
  const r = Math.max(2, Number(boss.arenaRadius ?? 14)) + Math.max(0, Number(paddingM));
  const dx = Number(playerX || 0) - ax;
  const dz = Number(playerZ || 0) - az;
  return dx * dx + dz * dz <= r * r;
}
