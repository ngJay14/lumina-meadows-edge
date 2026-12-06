/**
 * Server-Authoritative 20Hz Real-Time Simulation Engine for Lumina: Meadow's Edge (Co-op & PvP).
 *
 * Runs pure 2D XZ physics/AI on Node.js per active room (~0.15ms/tick/room):
 * - Equal 1x RTT & identical smooth state for EVERY player (Host and Guests are equal clients!)
 * - Authoritative Monster AI, Multi-Boss AI (1-3 arenas), Knockback, Burn DoT, Bear Trap Root
 * - Authoritative HP, EXP, Loot drops/pickups, Day/Night Cycle, and PvP Toxic Fog
 * - Ultra-compact 20Hz tuple packets with velocity (vx, vz) for 60-120 FPS client Dead-Reckoning!
 */

import { getActiveGameConfig } from './gameConfig.mjs';
import {
  createStaminaState,
  DEFAULT_STAMINA_RULES,
  stepStamina,
  tryConsumeInstantStamina,
  STAMINA_RECONCILE_DRIFT_THRESHOLD,
} from '../shared/stamina.mjs';
import { deductDurability } from '../shared/inventory.mjs';
import {
  CHUNK_SIZE,
  SpatialGridHash,
  computeUnionAoiChunks,
  worldToChunkKey,
} from '../shared/spatialGrid.mjs';
import { SkillExecutor } from '../shared/skillExecutor.mjs';
import { SpecialAssetRuntime } from '../shared/specialAssets.mjs';
import { spawnWorldAssetsDeterministic } from '../shared/assetSpawner.mjs';

const SIM_TICK_MS = 50; // 20 Hz fixed simulation tick
const SHRINE_RADIUS = 12.0;
const SHRINE_WALL_RADIUS = 15.2;
const START_CLEARING_SAFE_CENTER = [0, 27.5];
const START_CLEARING_SAFE_RADIUS = 11.2;

export const ENEMY_STATES = ['IDLE', 'PATROL', 'CHASE', 'TELEGRAPH', 'ATTACK', 'HURT', 'DEAD'];
export const BOSS_SKILLS = ['NONE', 'GROUND_SLAM', 'BOULDER_THROW', 'RING_OF_BLIGHT', 'MIRE_SPIT'];

const ENEMY_TEMPLATES = {
  SLIME: {
    kind: 'SLIME',
    name: 'Shadow Slime',
    maxHp: 45,
    attack: 10,
    defense: 0,
    speed: 2.8,
    expReward: 25,
    aggroRange: 8.5,
    attackRange: 2.2,
  },
  WISP: {
    kind: 'WISP',
    name: 'Stone Wisp',
    maxHp: 60,
    attack: 14,
    defense: 2,
    speed: 3.2,
    expReward: 40,
    aggroRange: 11.5,
    attackRange: 9.0,
  },
  WOLF: {
    kind: 'WOLF',
    name: 'Blight Wolf',
    maxHp: 85,
    attack: 18,
    defense: 3,
    speed: 5.2,
    expReward: 60,
    aggroRange: 10.0,
    attackRange: 4.0,
  },
};

const WEAPON_POOL = [
  {
    id: 'rusty-short-sword',
    name: 'Rusty Short Sword',
    type: 'SWORD',
    rarity: 'COMMON',
    damageBonus: 5,
    attackSpeedMultiplier: 1.0,
    critChanceBonus: 0,
    range: 2.0,
    colorHex: '#bdc3c7',
  },
  {
    id: 'meadow-blade',
    name: 'Meadow Blade',
    type: 'SWORD',
    rarity: 'RARE',
    damageBonus: 12,
    attackSpeedMultiplier: 1.1,
    critChanceBonus: 0.05,
    range: 2.2,
    colorHex: '#2ecc71',
  },
  {
    id: 'sunfire-claymore',
    name: 'Sunfire Claymore',
    type: 'GREATSWORD',
    rarity: 'EPIC',
    damageBonus: 24,
    attackSpeedMultiplier: 0.85,
    critChanceBonus: 0.1,
    range: 2.8,
    colorHex: '#e67e22',
  },
  {
    id: 'luminas-lightbringer',
    name: "Lumina's Lightbringer",
    type: 'SWORD',
    rarity: 'LEGENDARY',
    damageBonus: 38,
    attackSpeedMultiplier: 1.2,
    critChanceBonus: 0.2,
    range: 2.6,
    colorHex: '#f1c40f',
  },
  {
    id: 'hunters-shortbow',
    name: "Hunter's Shortbow",
    type: 'BOW',
    rarity: 'COMMON',
    damageBonus: 6,
    attackSpeedMultiplier: 1.0,
    critChanceBonus: 0,
    range: 14,
    colorHex: '#a0522d',
  },
  {
    id: 'starlight-longbow',
    name: 'Starlight Longbow',
    type: 'BOW',
    rarity: 'EPIC',
    damageBonus: 20,
    attackSpeedMultiplier: 1.15,
    critChanceBonus: 0.15,
    range: 18,
    colorHex: '#9b59b6',
  },
];

const BOSS_NAMES = [
  'Ancient Forest Guardian I',
  'Elder Root Warden II',
  'Blighted Grove Titan III',
  'Mossbound Colossus IV',
  'Shadowheart Sovereign V',
];
const BOSS_HP_TIER_MULTS = [1.0, 1.18, 1.35, 1.55, 1.8];
const BOSS_ATK_TIER_MULTS = [1.0, 1.1, 1.2, 1.3, 1.4];

function createRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function damp(a, b, lambda, dt) {
  return a + (b - a) * (1 - Math.exp(-lambda * dt));
}

function r2(n) {
  return Math.round(n * 100) / 100;
}

function getWeaponDamageBonusFromConfig(weaponId, fallback) {
  const w = getActiveGameConfig().weapons;
  if (weaponId.startsWith('rusty-short-sword')) return w.rustyShortSword;
  if (weaponId.startsWith('meadow-blade')) return w.meadowBlade;
  if (weaponId.startsWith('sunfire-claymore')) return w.sunfireClaymore;
  if (weaponId.startsWith('luminas-lightbringer')) return w.luminasLightbringer;
  if (weaponId.startsWith('hunters-shortbow')) return w.huntersShortbow;
  if (weaponId.startsWith('starlight-longbow')) return w.starlightLongbow;
  return fallback;
}

function computeScaledEnemyStats(kind, totalLevel, diff) {
  const tpl = ENEMY_TEMPLATES[kind] || ENEMY_TEMPLATES.SLIME;
  const eCfg = getActiveGameConfig().enemies;
  const baseHp =
    kind === 'SLIME' ? eCfg.slimeHp : kind === 'WISP' ? eCfg.wispHp : eCfg.wolfHp;
  const baseAtk =
    kind === 'SLIME' ? eCfg.slimeAtk : kind === 'WISP' ? eCfg.wispAtk : eCfg.wolfAtk;
  const level = Math.max(1, Math.round(totalLevel || 1));
  const lvDelta = Math.max(0, level - 1);
  const hpLevelMult = 1 + lvDelta * 0.14;
  const atkLevelMult = 1 + Math.min(lvDelta, 15) * 0.08 + Math.max(0, lvDelta - 15) * 0.035;
  const defBonus = Math.min(8, Math.floor(lvDelta / 4));
  const expLevelMult = 1 + lvDelta * 0.1;

  return {
    level,
    maxHp: Math.max(10, Math.round(baseHp * hpLevelMult * (diff?.enemyHpMult ?? 1))),
    attack: Math.max(2, Math.round(baseAtk * atkLevelMult * (diff?.enemyAtkMult ?? 1))),
    defense: tpl.defense + defBonus,
    expReward: Math.max(5, Math.round(tpl.expReward * expLevelMult * (diff?.rewardMult ?? 1))),
  };
}

function computeScaledBossStats(partySize, diff, bossCount = 1) {
  const eCfg = getActiveGameConfig().enemies;
  const clamped = Math.max(1, Math.min(5, partySize || 1));
  const baseHpTotal = eCfg.bossBaseHp + (clamped - 1) * eCfg.bossHpPerPlayer;
  const splitFactor = bossCount >= 3 ? 0.68 : bossCount === 2 ? 0.8 : 1.0;
  const maxHp = Math.max(
    150,
    Math.round(baseHpTotal * splitFactor * (diff?.bossHpMult ?? 1))
  );
  const baseAtkTotal = eCfg.bossBaseAtk + (clamped - 1) * eCfg.bossAtkPerPlayer;
  const atkMult = Number(((baseAtkTotal / 32) * (diff?.bossAtkMult ?? 1)).toFixed(2));
  const speedMult = Number((diff?.bossSpeedMult ?? 1).toFixed(2));
  return { maxHp, atkMult, speedMult };
}

function getTargetMobCount(mode, playerCount) {
  const mCfg = getActiveGameConfig().mobs;
  const p = Math.max(1, Math.min(5, Math.round(playerCount || 1)));
  if (mode === 'PVP') {
    return Math.min(80, mCfg.pvpBaseCount + (p - 1) * mCfg.pvpPerPlayer);
  }
  return Math.min(68, Math.round((mCfg.coopBaseCount + (p - 1) * mCfg.coopPerPlayer) * 1.45));
}

function getPvpFogZeroMobRadius() {
  return getActiveGameConfig().mobs.pvpFogZeroMobRadius;
}

function getPvpMobCapForFog(radius, maxRadius, playerCount = 2) {
  const baseCap = getTargetMobCount('PVP', playerCount);
  const safeMax = Math.max(1, maxRadius || 66);
  const ratio = radius / safeMax;
  // Once the safe circle tightens to <= zeroRadius (or <= 30% of initial radius), ALL wild mobs vanish for pure PvP combat!
  if (radius <= getPvpFogZeroMobRadius() || ratio <= 0.3) return 0;
  if (ratio <= 0.45) return Math.max(3, Math.round(baseCap * 0.22));
  if (ratio <= 0.65) return Math.max(6, Math.round(baseCap * 0.45));
  if (ratio <= 0.85) return Math.max(10, Math.round(baseCap * 0.7));
  return baseCap;
}

function getBossArenaCenters(playerCount, halfSize, mode = 'COOP', bossCountOverride = null) {
  const clamped = Math.max(1, Math.min(5, Math.round(playerCount || 1)));
  const mapCfg = getActiveGameConfig().map;
  const arenaCount =
    mode === 'PVP'
      ? clamped >= 5
        ? 3
        : clamped >= 3
        ? 2
        : 1
      : Math.max(1, Math.min(5, Math.round(bossCountOverride || mapCfg.coopBossCount || 5)));
  const maxEdge = Math.max(20, halfSize - 18.5);
  if (arenaCount === 1) {
    const northZ = -Math.min(maxEdge - 2, Math.max(27.5, Math.round(halfSize * 0.56)));
    return [[0, Number(northZ.toFixed(1))]];
  }
  if (arenaCount === 2) {
    const cx = Math.min(maxEdge - 2, Math.max(21, Math.round(halfSize * 0.44)));
    const cz = -Math.min(maxEdge - 1, Math.max(22, Math.round(halfSize * 0.46)));
    return [
      [-cx, cz],
      [cx, cz],
    ];
  }
  if (arenaCount === 3) {
    const northZ = -Math.min(maxEdge - 2, Math.round(halfSize * 0.58));
    const sideX = Math.min(maxEdge - 2, Math.round(halfSize * 0.56));
    const southZ = Math.min(maxEdge - 4, Math.round(halfSize * 0.3));
    return [
      [0, northZ],
      [-sideX, southZ],
      [sideX, southZ],
    ];
  }
  const northZ = -Math.min(maxEdge - 2, Math.max(28, Math.round(halfSize * 0.48)));
  const sideX = Math.min(maxEdge - 2, Math.max(28, Math.round(halfSize * 0.62)));
  const sideZ = -Math.round(halfSize * 0.16);
  const southX = Math.min(maxEdge - 4, Math.max(26, Math.round(halfSize * 0.54)));
  const southZ = Math.min(maxEdge - 2, Math.max(28, Math.round(halfSize * 0.54)));
  const allFive = [
    [0, northZ],
    [-sideX, sideZ],
    [sideX, sideZ],
    [-southX, southZ],
    [southX, southZ],
  ];
  return allFive.slice(0, Math.min(5, arenaCount));
}

function rollMobWeaponDrop() {
  const roll = Math.random();
  const targetRarity = roll < 0.65 ? 'COMMON' : roll < 0.9 ? 'RARE' : 'EPIC';
  const candidates = WEAPON_POOL.filter((w) => w.rarity === targetRarity);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)] || WEAPON_POOL[0];
  return {
    ...chosen,
    damageBonus: getWeaponDamageBonusFromConfig(chosen.id, chosen.damageBonus),
    id: `${chosen.id}-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
  };
}

function createLegendaryDrop() {
  const base = WEAPON_POOL[3];
  return {
    ...base,
    damageBonus: getWeaponDamageBonusFromConfig(base.id, base.damageBonus),
    id: `${base.id}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
  };
}

let simSeq = 1;
function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${simSeq++}`;
}

export class RoomSimulation {
  constructor(room, callbacks) {
    this.room = room;
    this.cb = callbacks; // { broadcastRoom, sendToPlayer, onCoopVictory }
    this.intervalId = null;
    this.lastTickAt = Date.now();
    this.tickCount = 0;
    this.lastDayNightBroadcastAt = 0;
    this.lastFogBroadcastAt = 0;

    this.halfSize = room.worldHalfSize || 56;
    this.mode = room.roomMode === 'PVP' ? 'PVP' : 'COOP';
    this.diff = room.difficultyConfig;
    const resume = this.mode === 'COOP' && room.resumedCoopSave ? room.resumedCoopSave : null;
    this.shrineLit = Boolean(resume?.shrineLit);
    this.chestOpened = Boolean(resume?.chestOpened);

    const timers = getActiveGameConfig().worldTimers;
    // Authoritative Day/Night clock (configurable via Admin Portal)
    this.isNight = Boolean(resume?.isNight);
    this.cycleElapsedSec = this.isNight ? timers.dayDurationSec : 0;
    this.nightFactor = this.isNight ? 1 : 0;
    this.dayNightRemainingSec = this.isNight ? timers.nightDurationSec : timers.dayDurationSec;

    // Authoritative PvP Toxic Fog state
    const fogCenter = Array.isArray(room.fogCenter) ? room.fogCenter : [0, 0];
    const initFogRadius = this.halfSize + 10;
    this.fog = {
      active: this.mode === 'PVP',
      centerX: fogCenter[0] || 0,
      centerZ: fogCenter[1] || 0,
      maxRadius: initFogRadius,
      radius: initFogRadius,
      nextRadius: Math.round(this.halfSize * 0.68),
      phase: 1,
      shrinking: false,
      phaseRemainingSec: timers.pvpFogInitialWaitSec,
      elapsedSec: 0,
    };

    const resumeBossCount =
      resume && Number.isFinite(Number(resume.bossCount)) ? Number(resume.bossCount) : null;
    this.arenaCenters = getBossArenaCenters(
      room.players.size,
      this.halfSize,
      this.mode,
      resumeBossCount
    );
    this.bosses = this.createInitialBosses();
    if (resume && Array.isArray(resume.defeatedBossIds) && resume.defeatedBossIds.length > 0) {
      const defeatedSet = new Set(resume.defeatedBossIds.map(String));
      for (const b of this.bosses) {
        if (defeatedSet.has(b.id)) {
          b.defeated = true;
          b.active = false;
          b.hp = 0;
          b.state = 'DEAD';
          b.skill = 'NONE';
        }
      }
    }
    this.enemies = this.createInitialEnemies();
    this.droppedItems = new Map();
    this.playerStamina = new Map();
    this.playerDurability = new Map();
    this.lastSyncedEnemyState = new Map();
    this.lastSyncedBossState = new Map();
    this.rosterDirty = true;

    // Phase 5A: Active-Chunk Hibernation (64x64m) & O(1) Spatial Grid Hash (zero-alloc scratch buffers)
    this.aoiChunkRadius = Number.isInteger(room.aoiChunkRadius) ? Math.max(0, room.aoiChunkRadius) : 1;
    this.enemyGrid = new SpatialGridHash(CHUNK_SIZE);
    this.bossGrid = new SpatialGridHash(CHUNK_SIZE);
    this.playerGrid = new SpatialGridHash(CHUNK_SIZE);
    this._enemyById = new Map();
    this._bossById = new Map();
    this._activeChunks = new Set();
    this._activeEnemyIds = [];
    this._activeBossIds = [];
    this._eTuplesScratch = [];
    this._bTuplesScratch = [];
    this._filteredEnemiesScratch = [];
    this._queryIdsScratch = [];
    this.hibernationMetrics = {
      aiTicksByChunk: new Map(),
      broadcastBytesByChunk: new Map(),
      totalActiveAiTicks: 0,
      totalHibernatedSkipped: 0,
      lastActiveChunkCount: 0,
    };
    this.rebuildSpatialGrids();

    // Phase 5A: Data-driven SkillExecutor & Special Interactive Assets runtime
    this.skillExecutor = new SkillExecutor();
    this.specialAssets = new SpecialAssetRuntime(CHUNK_SIZE);
    this.loadSpecialAssetsFromManifest(room?.pinnedManifest || null);
  }

  loadSpecialAssetsFromManifest(manifest) {
    if (!manifest || !Array.isArray(manifest.assetDefinitions) || !Array.isArray(manifest.zoneAssetSpawns)) {
      return;
    }
    const { allInstances } = spawnWorldAssetsDeterministic({
      worldSeed: manifest?.globalBalance?.worldSeed || 'lumina-meadows-edge-v1',
      zones: Array.isArray(manifest.zones) ? manifest.zones : [],
      assetDefinitions: manifest.assetDefinitions,
      zoneAssetSpawns: manifest.zoneAssetSpawns,
      chunkSize: CHUNK_SIZE,
      biomeMaps: Array.isArray(manifest.maps) && manifest.maps.length >= 2 ? manifest.maps : null,
    });
    this.specialAssets.loadInstances(allInstances, manifest.assetDefinitions);
  }

  notifyPlayerAttackAction(playerId, nowMs = Date.now()) {
    const p = this.room.players.get(playerId);
    const revealSec = Number(p?.stealthRevealSec || 2.5);
    const until = this.specialAssets.notifyPlayerAttack(playerId, nowMs, revealSec);
    if (p) {
      p.inStealth = false;
      p.stealthRevealedUntil = until;
    }
    return until;
  }

  harvestSpecialResourceNode(playerId, instanceId, nowMs = Date.now()) {
    const p = this.room.players.get(playerId);
    if (!p || p.alive === false) return { ok: false, reason: 'PLAYER_NOT_ALIVE' };
    const lootTables = Array.isArray(this.room?.pinnedManifest?.lootTables)
      ? this.room.pinnedManifest.lootTables
      : [];
    const res = this.specialAssets.harvestResourceNode(
      { id: p.id, x: p.x || 0, z: p.z || 0, level: p.level || 1 },
      instanceId,
      { lootTables, nowMs }
    );
    if (res.ok && Array.isArray(res.rewards)) {
      // Spawn Shared FFA world drops for harvested rewards
      for (let i = 0; i < res.rewards.length; i++) {
        const rw = res.rewards[i];
        this.spawnPlayerDrop(playerId, {
          x: res.position[0],
          z: res.position[1],
          type: rw.rewardType === 'CURRENCY' ? 'EMBER' : 'ITEM',
          itemId: rw.refId,
          qty: rw.qty,
        });
      }
      this.cb.broadcastRoom(this.room, {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'SPECIAL_ASSET_TRIGGERED',
        payload: {
          effectType: 'RESOURCE_NODE',
          instanceId: res.instanceId,
          playerId,
          remainingCharges: res.remainingCharges,
          triggerVfxId: res.triggerVfxId,
        },
      });
    }
    return res;
  }

  executeDataDrivenSkill(casterId, skillIdOrDef, { targetPos = null, dirX = 0, dirZ = 1, casterScale = null, nowMs = Date.now(), immediateResolve = false } = {}) {
    let skillDef = typeof skillIdOrDef === 'object' && skillIdOrDef ? skillIdOrDef : null;
    if (!skillDef && typeof skillIdOrDef === 'string') {
      const manifestSkills = Array.isArray(this.room?.pinnedManifest?.skills) ? this.room.pinnedManifest.skills : [];
      skillDef = manifestSkills.find((s) => String(s.id) === skillIdOrDef) || null;
    }
    if (!skillDef) return { ok: false, reason: 'SKILL_NOT_FOUND' };

    const playerCaster = this.room.players.get(casterId);
    const enemyCaster = !playerCaster ? this._enemyById.get(casterId) : null;
    const bossCaster = !playerCaster && !enemyCaster ? this._bossById.get(casterId) : null;
    const rawCaster = playerCaster || enemyCaster || bossCaster;
    if (!rawCaster) return { ok: false, reason: 'CASTER_NOT_FOUND' };

    const caster = {
      id: rawCaster.id,
      x: Number(rawCaster.x || 0),
      z: Number(rawCaster.z || 0),
      scale: Number(casterScale ?? rawCaster.scale ?? 1),
      attack: Number(rawCaster.attack ?? rawCaster.baseAtk ?? 15),
      team: playerCaster ? (this.mode === 'PVP' ? `p:${playerCaster.id}` : 'PLAYERS') : 'HOSTILE',
      alive: rawCaster.alive !== false && rawCaster.state !== 'DEAD',
    };

    const queryR = Math.max(4, (Number(skillDef.rangeM ?? skillDef.range_m ?? 4) + Number(skillDef.areaRadiusM ?? skillDef.area_radius_m ?? 4)) * Math.max(1, caster.scale));
    const candidates = this._collectSkillCandidates(caster.x, caster.z, queryR);
    const staminaEntry = playerCaster ? this.playerStamina.get(casterId) : null;

    const result = this.skillExecutor.beginCast({
      skill: skillDef,
      caster,
      targetPos,
      dirX,
      dirZ,
      candidates,
      staminaState: staminaEntry?.state || null,
      nowMs,
      immediateResolve,
    });

    if (result.ok) {
      if (playerCaster) {
        this.notifyPlayerAttackAction(casterId, nowMs);
      }
      if (result.phase === 'CASTING') {
        this.cb.broadcastRoom(this.room, {
          type: 'GAME_EVENT',
          senderId: 'SERVER',
          event: 'SKILL_TELEGRAPH',
          payload: {
            casterId,
            skillId: result.skillId,
            deliveryType: result.deliveryType,
            telegraph: result.telegraph,
            vfx: result.vfx,
            animationSlotKey: result.animationSlotKey,
          },
        });
      } else {
        this._applySkillResolution(caster, result);
      }
    }
    return result;
  }

  _collectSkillCandidates(cx, cz, radius) {
    const out = [];
    this.enemyGrid.queryRadius(cx, cz, radius, this._queryIdsScratch);
    for (let i = 0; i < this._queryIdsScratch.length; i++) {
      const e = this._enemyById.get(this._queryIdsScratch[i]);
      if (e && e.state !== 'DEAD') {
        out.push({ id: e.id, x: e.x, z: e.z, radius: 0.65 * (e.scale || 1), team: 'HOSTILE', alive: true });
      }
    }
    this.bossGrid.queryRadius(cx, cz, radius, this._queryIdsScratch);
    for (let i = 0; i < this._queryIdsScratch.length; i++) {
      const b = this._bossById.get(this._queryIdsScratch[i]);
      if (b && b.active && !b.defeated) {
        out.push({ id: b.id, x: b.x, z: b.z, radius: 1.5 * (b.scale || 1), team: 'HOSTILE', alive: true });
      }
    }
    this.playerGrid.queryRadius(cx, cz, radius, this._queryIdsScratch);
    for (let i = 0; i < this._queryIdsScratch.length; i++) {
      const p = this.room.players.get(this._queryIdsScratch[i]);
      if (p && p.alive !== false && p.hp > 0) {
        out.push({
          id: p.id,
          x: Number(p.x || 0),
          z: Number(p.z || 0),
          radius: 0.55,
          team: this.mode === 'PVP' ? `p:${p.id}` : 'PLAYERS',
          alive: true,
        });
      }
    }
    return out;
  }

  _applySkillResolution(caster, result) {
    if (!result || !result.ok) return;
    if (Array.isArray(result.hits)) {
      for (let i = 0; i < result.hits.length; i++) {
        const hit = result.hits[i];
        if (hit.damage > 0) {
          if (this._enemyById.has(hit.targetId)) {
            this.applyEnemyDamage(hit.targetId, hit.damage, false, null, 0, caster.id);
          } else if (this._bossById.has(hit.targetId)) {
            this.applyBossDamage(hit.targetId, hit.damage, false, null, caster.id);
          }
        }
      }
    }
    this.cb.broadcastRoom(this.room, {
      type: 'GAME_EVENT',
      senderId: 'SERVER',
      event: 'SKILL_RESOLVED',
      payload: {
        casterId: caster.id,
        skillId: result.skillId,
        deliveryType: result.deliveryType,
        effectiveAreaRadiusM: result.effectiveAreaRadiusM,
        effectiveRangeM: result.effectiveRangeM,
        scaleFactor: result.scaleFactor,
        origin: result.origin,
        targetPos: result.targetPos,
        dir: result.dir,
        vfx: result.vfx,
        animationSlotKey: result.animationSlotKey,
        hitCount: result.hits?.length || 0,
      },
    });
  }

  rebuildSpatialGrids() {
    this.enemyGrid.clear();
    this.bossGrid.clear();
    this._enemyById.clear();
    this._bossById.clear();
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e) continue;
      this._enemyById.set(e.id, e);
      this.enemyGrid.upsert(e.id, e.x, e.z);
    }
    for (let i = 0; i < this.bosses.length; i++) {
      const b = this.bosses[i];
      if (!b) continue;
      this._bossById.set(b.id, b);
      this.bossGrid.upsert(b.id, b.x, b.z);
    }
  }

  registerEnemy(enemy) {
    if (!enemy || !enemy.id) return;
    if (!this._enemyById.has(enemy.id)) {
      this.enemies.push(enemy);
    }
    this._enemyById.set(enemy.id, enemy);
    this.enemyGrid.upsert(enemy.id, enemy.x, enemy.z);
  }

  resetHibernationMetrics() {
    this.hibernationMetrics.aiTicksByChunk.clear();
    this.hibernationMetrics.broadcastBytesByChunk.clear();
    this.hibernationMetrics.totalActiveAiTicks = 0;
    this.hibernationMetrics.totalHibernatedSkipped = 0;
    this.hibernationMetrics.lastActiveChunkCount = 0;
  }

  getHibernationMetrics() {
    return {
      aiTicksByChunk: Object.fromEntries(this.hibernationMetrics.aiTicksByChunk.entries()),
      broadcastBytesByChunk: Object.fromEntries(this.hibernationMetrics.broadcastBytesByChunk.entries()),
      totalActiveAiTicks: this.hibernationMetrics.totalActiveAiTicks,
      totalHibernatedSkipped: this.hibernationMetrics.totalHibernatedSkipped,
      lastActiveChunkCount: this.hibernationMetrics.lastActiveChunkCount,
      activeChunks: Array.from(this._activeChunks),
    };
  }

  getWorldDropDespawnSec() {
    const manifestVal = Number(this.room?.pinnedManifest?.globalBalance?.worldDropDespawnSec);
    if (Number.isFinite(manifestVal) && manifestVal >= 15) return manifestVal;
    return 180;
  }

  getOrCreatePlayerStamina(playerId, baseStats = null, rules = null) {
    let entry = this.playerStamina.get(playerId);
    if (!entry) {
      entry = {
        state: createStaminaState(baseStats || {}),
        rules: Array.isArray(rules) && rules.length > 0 ? rules : DEFAULT_STAMINA_RULES,
        activePerSecAction: null,
        lastClientStamina: null,
      };
      this.playerStamina.set(playerId, entry);
    } else if (baseStats) {
      entry.state = createStaminaState(baseStats);
      if (Array.isArray(rules) && rules.length > 0) entry.rules = rules;
    }
    return entry;
  }

  handlePlayerStaminaEvent(playerId, payload = {}, now = Date.now()) {
    const entry = this.getOrCreatePlayerStamina(playerId);
    const action = payload.action ? String(payload.action) : null;
    const mode = String(payload.mode || 'INSTANT').toUpperCase();
    const isStunned = Boolean(payload.isStunned);

    if (isStunned) {
      entry.activePerSecAction = null;
      stepStamina(entry.state, {
        rawDt: 0.05,
        activePerSecAction: null,
        rules: entry.rules,
        nowMs: now,
        isStunnedOrKnockedBack: true,
      });
    } else if (mode === 'PER_SEC') {
      entry.activePerSecAction = payload.active ? action : null;
    } else if (mode === 'INSTANT' && action) {
      tryConsumeInstantStamina(entry.state, entry.rules, action, now, payload.weaponCostOverride || null);
    }

    if (typeof payload.clientCurrent === 'number' && Number.isFinite(payload.clientCurrent)) {
      entry.lastClientStamina = payload.clientCurrent;
      const drift = Math.abs(entry.state.current - payload.clientCurrent);
      const clientExhausted = Boolean(payload.clientExhausted);
      if (drift > STAMINA_RECONCILE_DRIFT_THRESHOLD || clientExhausted !== entry.state.isExhausted) {
        if (this.cb?.sendToPlayer) {
          this.cb.sendToPlayer(this.room, playerId, {
            type: 'GAME_EVENT',
            senderId: 'SERVER',
            event: 'STAMINA_RECONCILE',
            payload: {
              current: Math.round(entry.state.current * 10) / 10,
              max: entry.state.max,
              isExhausted: entry.state.isExhausted,
              exhaustedRemainingMs: Math.max(0, entry.state.exhaustedUntilMs - now),
              iframeUntilMs: entry.state.iframeUntilMs,
            },
          });
        }
      }
    }
    return entry.state;
  }

  syncPlayerDurabilityMap(playerId, items = []) {
    let map = this.playerDurability.get(playerId);
    if (!map) {
      map = new Map();
      this.playerDurability.set(playerId, map);
    }
    for (const it of items) {
      if (!it || !it.instanceId) continue;
      const maxDur = Number(it.maxDurability || 0);
      if (maxDur <= 0) continue;
      map.set(String(it.instanceId), {
        itemInstanceId: String(it.instanceId),
        itemId: String(it.itemId || it.id || ''),
        currentDurability: Math.max(0, Math.min(maxDur, Number(it.currentDurability ?? maxDur))),
        maxDurability: maxDur,
        lossPerUse: Math.max(0, Number(it.durabilityLossPerUse ?? 1)),
        breakVfxId: it.breakVfxId || 'vfx_weapon_break',
      });
    }
  }

  deductPlayerWeaponDurability(playerId, { itemInstanceId, itemId, currentDurability, maxDurability, lossPerUse, breakVfxId } = {}) {
    if (!itemInstanceId) return null;
    let map = this.playerDurability.get(playerId);
    if (!map) {
      map = new Map();
      this.playerDurability.set(playerId, map);
    }
    const key = String(itemInstanceId);
    let rec = map.get(key);
    if (!rec) {
      const manifestItems = Array.isArray(this.room?.pinnedManifest?.items) ? this.room.pinnedManifest.items : [];
      const def = manifestItems.find((i) => String(i.id) === String(itemId));
      const maxD = Number(def?.maxDurability || maxDurability || 100);
      const loss = Number(def?.durabilityLossPerUse ?? lossPerUse ?? 1);
      rec = {
        itemInstanceId: key,
        itemId: String(itemId || ''),
        currentDurability: Math.max(0, Math.min(maxD, Number(currentDurability ?? maxD))),
        maxDurability: maxD,
        lossPerUse: loss,
        breakVfxId: def?.breakVfxId || breakVfxId || 'vfx_weapon_break',
      };
      map.set(key, rec);
    }
    const res = deductDurability(rec.currentDurability, rec.maxDurability, rec.lossPerUse);
    rec.currentDurability = res.currentDurability;
    if (res.broken) {
      map.delete(key);
    }
    const delta = {
      itemInstanceId: key,
      itemId: rec.itemId,
      currentDurability: res.currentDurability,
      maxDurability: res.maxDurability,
      broken: res.broken,
      lowDurability: res.lowDurability,
      breakVfxId: res.broken ? rec.breakVfxId : null,
    };
    if (this.cb?.sendToPlayer) {
      this.cb.sendToPlayer(this.room, playerId, {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'DURABILITY_DELTA',
        payload: delta,
      });
    }
    return delta;
  }

  spawnPlayerDrop(playerId, payload = {}) {
    const member = this.room.players.get(playerId);
    const px = typeof payload.x === 'number' ? payload.x : typeof member?.x === 'number' ? member.x : 0;
    const pz = typeof payload.z === 'number' ? payload.z : typeof member?.z === 'number' ? member.z : 29;
    const now = Date.now();
    const despawnSec = Number(payload.despawnSecOverride || this.getWorldDropDespawnSec());
    const dropId = `wdrop-${now}-${Math.random().toString(36).slice(2, 7)}`;
    const angle = Math.random() * Math.PI * 2;
    const dist = 1.1 + Math.random() * 0.6;
    const drop = {
      id: dropId,
      position: [r2(px + Math.cos(angle) * dist), 0, r2(pz + Math.sin(angle) * dist)],
      spawnOrigin: [r2(px), 0.7, r2(pz)],
      type: payload.type || (payload.weapon ? 'WEAPON' : 'ITEM'),
      itemId: payload.itemId || payload.weapon?.itemId || payload.weapon?.id || null,
      itemType: payload.itemType || (payload.weapon ? 'WEAPON' : 'MATERIAL_MANA_STONE'),
      skinId: payload.skinId || payload.weapon?.skinId || null,
      qty: Math.max(1, Math.round(Number(payload.qty ?? payload.amount ?? 1))),
      amount: Math.max(1, Math.round(Number(payload.qty ?? payload.amount ?? 1))),
      currentDurability: payload.currentDurability ?? payload.weapon?.currentDurability ?? null,
      maxDurability: payload.maxDurability ?? payload.weapon?.maxDurability ?? null,
      weapon: payload.weapon ? { ...payload.weapon } : undefined,
      droppedBy: playerId,
      createdAt: now,
      despawnAt: now + Math.max(1, despawnSec) * 1000,
    };

    this.droppedItems.set(drop.id, drop);
    this.cb.broadcastRoom(this.room, {
      type: 'GAME_EVENT',
      senderId: 'SERVER',
      event: 'LOOT_SPAWN',
      payload: { items: [drop] },
    });
    return drop;
  }

  claimLootItem(itemId) {
    const item = this.droppedItems.get(itemId);
    if (!item) return null;
    this.droppedItems.delete(itemId);
    return item;
  }

  getTotalPlayerLevel() {
    let sum = 0;
    for (const p of this.room.players.values()) {
      sum += Math.max(1, Math.round(p.level || 1));
    }
    return Math.max(1, sum);
  }

  createInitialBosses() {
    const count = this.arenaCenters.length;
    const stats = computeScaledBossStats(this.room.players.size, this.diff, Math.min(3, count));
    return this.arenaCenters.map((center, idx) => {
      const hpTier = this.mode === 'PVP' ? 1.0 : BOSS_HP_TIER_MULTS[idx] ?? 1.0;
      const atkTier = this.mode === 'PVP' ? 1.0 : BOSS_ATK_TIER_MULTS[idx] ?? 1.0;
      const tierMaxHp = Math.max(250, Math.round(stats.maxHp * hpTier));
      return {
        id: `boss-${idx + 1}`,
        arenaId: `boss-${idx + 1}`,
        arenaIndex: idx,
        arenaCenter: [center[0], center[1]],
        name: BOSS_NAMES[idx % BOSS_NAMES.length],
        active: false,
        defeated: false,
        phase: 1,
        hp: tierMaxHp,
        maxHp: tierMaxHp,
        atkMult: Number((stats.atkMult * atkTier).toFixed(2)),
        speedMult: stats.speedMult,
        x: center[0],
        z: center[1] - 2.5,
        vx: 0,
        vz: 0,
        kbX: 0,
        kbZ: 0,
        yaw: 0,
        state: 'IDLE',
        aiPhase: 'CHASE',
        timer: 0,
        skill: 'NONE',
        skillIndex: 0,
        slamTargetX: center[0],
      slamTargetZ: center[1],
      mireTargets: [],
      mireSpitReadyAt: 0,
      telegraphRadius: 3.6,
      hurtUntil: 0,
      burnUntil: 0,
      burnDps: 6,
      lastBurnTickAt: 0,
      summonedMinions: false,
      };
    });
  }

  createInitialEnemies() {
    const rng = createRng((this.room.mapSeed || 42077) ^ 0x51a3c9e);
    const totalCount = getTargetMobCount(this.mode, this.room.players.size);
    const totalLv = this.getTotalPlayerLevel();
    const limit = this.halfSize - 5.5;
    const cols = Math.max(3, Math.ceil(Math.sqrt(totalCount)));
    const rows = Math.max(3, Math.ceil(totalCount / cols));
    const cellW = (limit * 2) / cols;
    const cellH = (limit * 2) / rows;
    const minSpacing = Math.max(7.2, Math.min(cellW, cellH) * 0.56);

    const isClearOfBosses = (x, z) =>
      !this.arenaCenters.some(([bx, bz]) => Math.hypot(x - bx, z - bz) < SHRINE_WALL_RADIUS + 4.0);

    const isClearOfSafeZone = (x, z) => {
      if (this.mode === 'PVP') return true;
      return (
        Math.hypot(x - START_CLEARING_SAFE_CENTER[0], z - START_CLEARING_SAFE_CENTER[1]) >=
        START_CLEARING_SAFE_RADIUS + 2.0
      );
    };

    const list = [];
    const cells = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        cells.push([c, r]);
      }
    }
    // Deterministic Fisher-Yates shuffle
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = cells[i];
      cells[i] = cells[j];
      cells[j] = tmp;
    }

    const pickKind = (x, z) => {
      const distNorth = Math.hypot(x, z + this.halfSize * 0.45);
      const r = rng();
      if (this.mode === 'PVP') {
        return r < 0.38 ? 'SLIME' : r < 0.72 ? 'WISP' : 'WOLF';
      }
      if (z > this.halfSize * 0.15) return r < 0.72 ? 'SLIME' : 'WISP';
      if (distNorth < this.halfSize * 0.45) return r < 0.48 ? 'WOLF' : r < 0.8 ? 'WISP' : 'SLIME';
      return r < 0.36 ? 'SLIME' : r < 0.7 ? 'WISP' : 'WOLF';
    };

    const tryAdd = (x, z) => {
      if (!isClearOfBosses(x, z) || !isClearOfSafeZone(x, z)) return false;
      for (let i = 0; i < list.length; i++) {
        if (Math.hypot(x - list[i].x, z - list[i].z) < minSpacing) return false;
      }
      const kind = pickKind(x, z);
      const tpl = ENEMY_TEMPLATES[kind];
      const scaled = computeScaledEnemyStats(kind, totalLv, this.diff);
      const id = `mob-${list.length + 1}`;
      list.push({
        id,
        kind,
        name: tpl.name,
        level: scaled.level,
        spawnX: r2(x),
        spawnZ: r2(z),
        x: r2(x),
        z: r2(z),
        vx: 0,
        vz: 0,
        kbX: 0,
        kbZ: 0,
        yaw: r2(rng() * Math.PI * 2),
        hp: scaled.maxHp,
        maxHp: scaled.maxHp,
        attack: scaled.attack,
        defense: scaled.defense,
        speed: tpl.speed,
        expReward: scaled.expReward,
        state: 'PATROL',
        stateTimer: rng() * 2.5,
        patrolX: r2(x),
        patrolZ: r2(z),
        attackDirX: 0,
        attackDirZ: 1,
        attackHitDone: false,
        respawnAt: 0,
        hurtUntil: 0,
        rootUntil: 0,
        burnUntil: 0,
        burnDps: 6,
        lastBurnTickAt: 0,
        isMinion: false,
        arenaId: null,
      });
      return true;
    };

    for (let ci = 0; ci < cells.length && list.length < totalCount; ci++) {
      const [col, row] = cells[ci];
      const minX = -limit + col * cellW + 1.2;
      const minZ = -limit + row * cellH + 1.2;
      for (let attempt = 0; attempt < 10; attempt++) {
        const x = minX + rng() * Math.max(0.5, cellW - 2.4);
        const z = minZ + rng() * Math.max(0.5, cellH - 2.4);
        if (tryAdd(x, z)) break;
      }
    }

    // Fallback pass if stratified grid fell short
    let safety = 0;
    while (list.length < totalCount && safety < 240) {
      safety++;
      const x = -limit + rng() * (limit * 2);
      const z = -limit + rng() * (limit * 2);
      tryAdd(x, z);
    }

    return list;
  }

  getInitialRosterPayload() {
    return {
      enemies: this.enemies.map((e) => ({
        id: e.id,
        kind: e.kind,
        name: e.name,
        level: e.level,
        spawnPos: [e.spawnX, 0, e.spawnZ],
        position: [e.x, 0, e.z],
        yaw: e.yaw,
        hp: e.hp,
        maxHp: e.maxHp,
        state: e.state,
        isMinion: e.isMinion,
        arenaId: e.arenaId || undefined,
      })),
      bosses: this.bosses.map((b) => ({
        id: b.id,
        arenaId: b.arenaId,
        arenaIndex: b.arenaIndex,
        arenaCenter: b.arenaCenter,
        name: b.name,
        active: b.active,
        defeated: b.defeated,
        phase: b.phase,
        hp: b.hp,
        maxHp: b.maxHp,
        position: [b.x, 0, b.z],
        yaw: b.yaw,
        state: b.state,
        currentSkill: b.skill,
        telegraphPos: [b.slamTargetX, 0.14, b.slamTargetZ],
        telegraphTargets: b.mireTargets,
        telegraphRadius: b.telegraphRadius,
      })),
      droppedItems: Array.from(this.droppedItems.values()),
      shrineLit: this.shrineLit,
      chestOpened: this.chestOpened,
    };
  }

  start() {
    if (this.intervalId) return;
    this.lastTickAt = Date.now();
    this.intervalId = setInterval(() => {
      this.step();
    }, SIM_TICK_MS);
    this.intervalId.unref?.();
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  syncEnemiesToTotalPlayerLevel() {
    const totalLv = this.getTotalPlayerLevel();
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.level === totalLv) continue;
      const scaled = computeScaledEnemyStats(e.kind, totalLv, this.diff);
      const hpRatio = e.maxHp > 0 ? e.hp / e.maxHp : 1;
      e.level = scaled.level;
      e.maxHp = scaled.maxHp;
      e.attack = scaled.attack;
      e.defense = scaled.defense;
      e.expReward = scaled.expReward;
      if (e.state !== 'DEAD') {
        e.hp = Math.max(1, Math.min(scaled.maxHp, Math.round(scaled.maxHp * hpRatio)));
      }
    }
  }

  findNearestLivingPlayer(
    originX,
    originZ,
    { enforceArenaIsolation = false, observerInBossArena = false, arenaCenter = null, respectBushStealth = false } = {}
  ) {
    let best = null;
    let bestDist = Infinity;
    for (const p of this.room.players.values()) {
      if (
        !p.alive ||
        p.hp <= 0 ||
        p.playerState === 'DEAD' ||
        p.isDowned ||
        p.playerState === 'DOWNED' ||
        p.inForge ||
        (respectBushStealth && p.inStealth)
      ) {
        continue;
      }
      const px = typeof p.x === 'number' ? p.x : 0;
      const pz = typeof p.z === 'number' ? p.z : 29;

      if (enforceArenaIsolation) {
        if (arenaCenter) {
          const inArena = Math.hypot(px - arenaCenter[0], pz - arenaCenter[1]) <= 14.8;
          if (inArena !== observerInBossArena) continue;
        } else {
          const inAnyActiveArena = this.bosses.some(
            (b) => b.active && !b.defeated && Math.hypot(px - b.arenaCenter[0], pz - b.arenaCenter[1]) <= 14.8
          );
          if (inAnyActiveArena !== observerInBossArena) continue;
        }
      }

      const d = Math.hypot(px - originX, pz - originZ);
      if (d < bestDist) {
        bestDist = d;
        best = { id: p.id, x: px, z: pz, dist: d };
      }
    }
    return best;
  }

  step() {
    if (!this.room.started || this.room.matchEnded || this.room.players.size === 0) {
      return;
    }

    const now = Date.now();
    const dt = Math.min(0.1, Math.max(0.016, (now - this.lastTickAt) / 1000));
    this.lastTickAt = now;
    this.tickCount += 1;

    // 0. Server Input Timeout (Deadman Switch, Spec C.3): zero stale velocity if client silent > 500ms
    for (const p of this.room.players.values()) {
      if ((p.vx || p.vz) && p.lastStateAt && now - p.lastStateAt > 500) {
        p.vx = 0;
        p.vz = 0;
      }
      // Step server-authoritative stamina (cancels PER_SEC drain on HURT/stun)
      const stEntry = this.playerStamina.get(p.id);
      if (stEntry) {
        const stunned = p.playerState === 'HURT' || p.playerState === 'DOWNED' || p.playerState === 'DEAD';
        stepStamina(stEntry.state, {
          rawDt: dt,
          activePerSecAction: stEntry.activePerSecAction,
          rules: stEntry.rules,
          nowMs: now,
          isStunnedOrKnockedBack: stunned,
        });
      }

      // Phase 5A: Evaluate Special Interactive Assets around living players
      if (p.alive !== false && p.hp > 0 && this.specialAssets.instances.size > 0) {
        const saRes = this.specialAssets.evaluatePlayerAt(
          { id: p.id, x: typeof p.x === 'number' ? p.x : 0, z: typeof p.z === 'number' ? p.z : 29, level: p.level || 1 },
          now
        );
        p.inStealth = saRes.inStealth;
        p.stealthRevealSec = saRes.stealthRevealSec;
        p.specialSpeedMult = saRes.speedMultiplier;
        for (let ei = 0; ei < saRes.triggeredEvents.length; ei++) {
          const ev = saRes.triggeredEvents[ei];
          if (ev.effectType === 'HEAL_REST' && stEntry && ev.staminaAmount > 0) {
            stEntry.state.current = Math.min(stEntry.state.max, stEntry.state.current + ev.staminaAmount);
          }
          this.cb.sendToPlayer(this.room, p.id, {
            type: 'GAME_EVENT',
            senderId: 'SERVER',
            event: 'SPECIAL_ASSET_EFFECT',
            payload: ev,
          });
        }
      }
    }

    // 0a. Advance data-driven SkillExecutor pending telegraph casts & active AOE_ZONEs
    if (this.skillExecutor.pendingCasts.size > 0 || this.skillExecutor.activeZones.size > 0) {
      const skillTick = this.skillExecutor.tick(now, {
        getCaster: (cid) => {
          const pl = this.room.players.get(cid);
          if (pl) return { id: pl.id, x: pl.x || 0, z: pl.z || 0, scale: pl.scale || 1, attack: 15, team: this.mode === 'PVP' ? `p:${pl.id}` : 'PLAYERS', alive: pl.alive !== false };
          const en = this._enemyById.get(cid);
          if (en) return { id: en.id, x: en.x, z: en.z, scale: en.scale || 1, attack: en.attack, team: 'HOSTILE', alive: en.state !== 'DEAD' };
          const bo = this._bossById.get(cid);
          if (bo) return { id: bo.id, x: bo.x, z: bo.z, scale: bo.scale || 1, attack: Math.round(24 * bo.atkMult), team: 'HOSTILE', alive: bo.active && !bo.defeated };
          return null;
        },
        getCandidates: (origin, sk) => this._collectSkillCandidates(origin.x, origin.z, Math.max(8, Number(sk?.rangeM || 6) + Number(sk?.areaRadiusM || 4))),
      });
      for (let i = 0; i < skillTick.resolvedCasts.length; i++) {
        const rc = skillTick.resolvedCasts[i];
        this._applySkillResolution({ id: rc.result.casterId || 'SERVER' }, rc.result);
      }
    }

    // 0b. Despawn expired ground drops (world_drop_despawn_sec)
    if (this.droppedItems.size > 0 && this.tickCount % 5 === 0) {
      for (const [dropId, drop] of this.droppedItems.entries()) {
        if (drop.despawnAt && now >= drop.despawnAt) {
          this.droppedItems.delete(dropId);
          this.cb.broadcastRoom(this.room, {
            type: 'GAME_EVENT',
            senderId: 'SERVER',
            event: 'LOOT_REMOVED',
            payload: { itemId: dropId, reason: 'DESPAWNED' },
          });
        }
      }
    }

    const timers = getActiveGameConfig().worldTimers;
    const dayDurationSec = Math.max(15, timers.dayDurationSec);
    const nightDurationSec = Math.max(15, timers.nightDurationSec);
    const cycleTotalSec = dayDurationSec + nightDurationSec;

    // 1. Authoritative Day/Night Cycle
    if (this.mode !== 'PVP' && this.shrineLit) {
      this.isNight = false;
      this.dayNightRemainingSec = 0;
    } else {
      this.cycleElapsedSec += dt;
      const phasePos = this.cycleElapsedSec % cycleTotalSec;
      if (phasePos < dayDurationSec) {
        this.isNight = false;
        this.dayNightRemainingSec = dayDurationSec - phasePos;
      } else {
        this.isNight = true;
        this.dayNightRemainingSec = cycleTotalSec - phasePos;
      }
    }
    this.nightFactor = damp(this.nightFactor, this.isNight ? 1 : 0, 0.85, dt);

    // 2. Authoritative PvP Toxic Fog
    if (this.mode === 'PVP' && this.fog.active) {
      this.fog.elapsedSec += dt;
      this.fog.phaseRemainingSec = Math.max(0, this.fog.phaseRemainingSec - dt);
      if (this.fog.shrinking) {
        const shrinkRate = Math.max(0.45, (this.fog.radius - this.fog.nextRadius) / Math.max(1, this.fog.phaseRemainingSec + dt));
        this.fog.radius = Math.max(this.fog.nextRadius, this.fog.radius - shrinkRate * dt);
        if (this.fog.phaseRemainingSec <= 0.05) {
          this.fog.radius = this.fog.nextRadius;
          this.fog.shrinking = false;
          this.fog.phase += 1;
          this.fog.phaseRemainingSec =
            this.fog.phase <= 3 ? timers.pvpFogWaitSec : timers.pvpFogLateWaitSec;
          this.fog.nextRadius = this.fog.phase >= 5 ? 0 : Math.max(0, Math.round(this.fog.radius * 0.52));
        }
      } else if (this.fog.phaseRemainingSec <= 0.05) {
        this.fog.shrinking = true;
        this.fog.phaseRemainingSec =
          this.fog.phase <= 3 ? timers.pvpFogShrinkSec : timers.pvpFogLateShrinkSec;
      }
    }

    // 2b. PvP Fog-Scaled Mob Cap: smoothly prune excess wild mobs (furthest from fog center first, NO loot/EXP!)
    // At <= 24m (or <= 30% fog radius), cap === 0 -> all remaining wild mobs vanish for pure player-vs-player endgame!
    if (this.mode === 'PVP' && this.fog.active && this.tickCount % 10 === 0) {
      const cap = getPvpMobCapForFog(this.fog.radius, this.fog.maxRadius, this.room.players.size);
      const livingWild = [];
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (e.state !== 'DEAD' && !e.isMinion) livingWild.push(e);
      }
      if (livingWild.length > cap) {
        if (cap > 0) {
          livingWild.sort(
            (a, b) =>
              Math.hypot(b.x - this.fog.centerX, b.z - this.fog.centerZ) -
              Math.hypot(a.x - this.fog.centerX, a.z - this.fog.centerZ)
          );
        }
        const removeCount = livingWild.length - cap;
        for (let i = 0; i < removeCount; i++) {
          const victim = livingWild[i];
          victim.hp = 0;
          victim.state = 'DEAD';
          victim.vx = 0;
          victim.vz = 0;
          victim.respawnAt = 0;
          victim.fogOutsideSec = 0;
          this.cb.broadcastRoom(this.room, {
            type: 'GAME_EVENT',
            senderId: 'SERVER',
            event: 'ENEMY_HP_SYNC',
            payload: { enemyId: victim.id, hp: 0, maxHp: victim.maxHp, state: 'DEAD', isHurt: false },
          });
        }
      }
    }

    // 3. Phase 5A: Active-Chunk Hibernation — compute union(AOI(alivePlayers)) in O(P) zero-alloc
    this.playerGrid.clear();
    for (const p of this.room.players.values()) {
      if (p && p.alive !== false && p.hp > 0 && p.playerState !== 'DEAD') {
        this.playerGrid.upsert(p.id, typeof p.x === 'number' ? p.x : 0, typeof p.z === 'number' ? p.z : 29);
      }
    }
    computeUnionAoiChunks(this.room.players.values(), this.aoiChunkRadius, CHUNK_SIZE, this._activeChunks);
    this.hibernationMetrics.lastActiveChunkCount = this._activeChunks.size;

    // Query ONLY entities located inside activeChunks (dormant chunks use 0 AI ticks & 0 CPU!)
    this.enemyGrid.queryInChunks(this._activeChunks, this._activeEnemyIds);
    this.bossGrid.queryInChunks(this._activeChunks, this._activeBossIds);

    const skippedEnemies = Math.max(0, this.enemies.length - this._activeEnemyIds.length);
    const skippedBosses = Math.max(0, this.bosses.length - this._activeBossIds.length);
    this.hibernationMetrics.totalHibernatedSkipped += skippedEnemies + skippedBosses;

    // Step ONLY Active-Chunk Monsters (20Hz authoritative)
    const anyBossActive = this.bosses.some((b) => b.active && !b.defeated);
    const tSec = now / 1000;
    for (let i = 0; i < this._activeEnemyIds.length; i++) {
      const e = this._enemyById.get(this._activeEnemyIds[i]);
      if (!e) continue;
      const chunkKeyBefore = worldToChunkKey(e.x, e.z, CHUNK_SIZE);
      this.stepEnemy(e, dt, now, tSec, anyBossActive);
      this.enemyGrid.upsert(e.id, e.x, e.z);
      this.hibernationMetrics.totalActiveAiTicks += 1;
      this.hibernationMetrics.aiTicksByChunk.set(
        chunkKeyBefore,
        (this.hibernationMetrics.aiTicksByChunk.get(chunkKeyBefore) || 0) + 1
      );
    }

    // 4. Step ONLY Active-Chunk Bosses (20Hz authoritative)
    for (let i = 0; i < this._activeBossIds.length; i++) {
      const b = this._bossById.get(this._activeBossIds[i]);
      if (!b) continue;
      const chunkKeyBefore = worldToChunkKey(b.x, b.z, CHUNK_SIZE);
      this.stepBoss(b, dt, now);
      this.bossGrid.upsert(b.id, b.x, b.z);
      this.hibernationMetrics.totalActiveAiTicks += 1;
      this.hibernationMetrics.aiTicksByChunk.set(
        chunkKeyBefore,
        (this.hibernationMetrics.aiTicksByChunk.get(chunkKeyBefore) || 0) + 1
      );
    }

    // 5. Broadcast ultra-compact 20Hz SIM_TICK packet (active chunks only; 0 bytes for dormant chunks)
    this.broadcastSimTick(now);
  }

  stepEnemy(e, dt, now, tSec, anyBossActive) {
    if (e.state === 'DEAD') {
      if (e.respawnAt > 0 && now >= e.respawnAt) {
        if (this.mode === 'PVP') {
          const cap = getPvpMobCapForFog(this.fog.radius, this.fog.maxRadius, this.room.players.size);
          if (cap <= 0) return;
          let living = 0;
          for (let i = 0; i < this.enemies.length; i++) {
            if (this.enemies[i].state !== 'DEAD' && !this.enemies[i].isMinion) living++;
          }
          const fogDist = Math.hypot(e.spawnX - this.fog.centerX, e.spawnZ - this.fog.centerZ);
          if (living >= cap || fogDist > Math.max(0, this.fog.radius - 3)) return;
        }
        const near = this.findNearestLivingPlayer(e.spawnX, e.spawnZ);
        if (!near || near.dist > 14) {
          const scaled = computeScaledEnemyStats(e.kind, this.getTotalPlayerLevel(), this.diff);
          e.level = scaled.level;
          e.maxHp = scaled.maxHp;
          e.hp = scaled.maxHp;
          e.attack = scaled.attack;
          e.defense = scaled.defense;
          e.expReward = scaled.expReward;
          e.x = e.spawnX;
          e.z = e.spawnZ;
          e.vx = 0;
          e.vz = 0;
          e.kbX = 0;
          e.kbZ = 0;
          e.state = 'PATROL';
          e.stateTimer = 0;
          e.respawnAt = 0;
          e.hurtUntil = 0;
          this.cb.broadcastRoom(this.room, {
            type: 'GAME_EVENT',
            senderId: 'SERVER',
            event: 'ENEMY_HP_SYNC',
            payload: { enemyId: e.id, hp: e.hp, maxHp: e.maxHp, state: 'PATROL', isHurt: false },
          });
        }
      }
      return;
    }

    // PvP Toxic Fog: any mob inside the toxic fog for > 2.0s auto-despawns cleanly (NO loot, NO EXP!)
    if (this.mode === 'PVP' && this.fog.active && !e.isMinion) {
      const fogDist = Math.hypot(e.x - this.fog.centerX, e.z - this.fog.centerZ);
      const fogZeroR = getPvpFogZeroMobRadius();
      if (this.fog.radius <= fogZeroR || fogDist > this.fog.radius) {
        e.fogOutsideSec = (e.fogOutsideSec || 0) + dt;
        if (this.fog.radius <= fogZeroR || e.fogOutsideSec >= 2.0) {
          e.hp = 0;
          e.state = 'DEAD';
          e.vx = 0;
          e.vz = 0;
          e.respawnAt = 0;
          e.fogOutsideSec = 0;
          this.cb.broadcastRoom(this.room, {
            type: 'GAME_EVENT',
            senderId: 'SERVER',
            event: 'ENEMY_HP_SYNC',
            payload: { enemyId: e.id, hp: 0, maxHp: e.maxHp, state: 'DEAD', isHurt: false },
          });
          return;
        }
      } else {
        e.fogOutsideSec = 0;
      }
    }

    // Burn DoT tick
    if (e.burnUntil > now && now - e.lastBurnTickAt >= 1000) {
      e.lastBurnTickAt = now;
      this.applyEnemyDamage(e.id, e.burnDps, false, null, 0, null);
      if (e.state === 'DEAD') return;
    }

    // Bear Trap Root immobilization
    if (now < e.rootUntil) {
      e.vx = 0;
      e.vz = 0;
      return;
    }

    const tpl = ENEMY_TEMPLATES[e.kind] || ENEMY_TEMPLATES.SLIME;
    const minionArenaCenter = e.isMinion
      ? (this.bosses.find((b) => b.id === e.arenaId) || this.bosses[0])?.arenaCenter
      : null;

    const nearest = this.findNearestLivingPlayer(e.x, e.z, {
      enforceArenaIsolation: e.isMinion ? true : anyBossActive,
      observerInBossArena: Boolean(e.isMinion),
      arenaCenter: minionArenaCenter,
      respectBushStealth: true,
    });

    // Server Open World CPU Optimization: hibernate wild mobs ONLY when physically > 58m from ALL living players
    // (ignoring bush stealth so nearby monsters drop aggro & keep patrolling when a player hides in a bush!)
    if (!e.isMinion && e.state !== 'HURT') {
      const rawNearest =
        nearest ?? this.findNearestLivingPlayer(e.x, e.z, { respectBushStealth: false });
      if (!rawNearest || rawNearest.dist > 58) {
        e.vx = 0;
        e.vz = 0;
        return;
      }
    }

    const hasTarget = Boolean(nearest);
    const distToPlayer = nearest ? Math.max(0.001, nearest.dist) : 999;
    const dirX = nearest ? (nearest.x - e.x) / distToPlayer : 0;
    const dirZ = nearest ? (nearest.z - e.z) / distToPlayer : 1;

    e.stateTimer += dt;
    let targetVx = 0;
    let targetVz = 0;
    let accelLambda = 11;

    switch (e.state) {
      case 'PATROL': {
        if (hasTarget && (distToPlayer < tpl.aggroRange || e.isMinion)) {
          e.state = 'CHASE';
          e.stateTimer = 0;
          break;
        }
        const pdx = e.patrolX - e.x;
        const pdz = e.patrolZ - e.z;
        const pDist = Math.hypot(pdx, pdz);
        if (pDist < 0.6 || e.stateTimer > 4.2) {
          const angle = Math.random() * Math.PI * 2;
          const rad = 1.5 + Math.random() * 2.8;
          e.patrolX = e.spawnX + Math.cos(angle) * rad;
          e.patrolZ = e.spawnZ + Math.sin(angle) * rad;
          e.stateTimer = 0;
        } else {
          const spd = tpl.speed * 0.45;
          targetVx = (pdx / pDist) * spd;
          targetVz = (pdz / pDist) * spd;
          e.yaw = Math.atan2(pdx, pdz);
        }
        break;
      }

      case 'CHASE': {
        if (!hasTarget || (!e.isMinion && distToPlayer > tpl.aggroRange * 1.9)) {
          e.state = 'PATROL';
          e.stateTimer = 0;
          const angle = Math.random() * Math.PI * 2;
          const rad = 1.8 + Math.random() * 2.8;
          e.patrolX = e.spawnX + Math.cos(angle) * rad;
          e.patrolZ = e.spawnZ + Math.sin(angle) * rad;
          break;
        }
        e.yaw = Math.atan2(dirX, dirZ);
        if (e.kind === 'WISP') {
          if (distToPlayer < 4.8) {
            targetVx = -dirX * tpl.speed * 0.85;
            targetVz = -dirZ * tpl.speed * 0.85;
          } else if (distToPlayer > 8.6) {
            targetVx = dirX * tpl.speed;
            targetVz = dirZ * tpl.speed;
          } else if (e.stateTimer >= 0.45) {
            e.state = 'TELEGRAPH';
            e.stateTimer = 0;
            e.attackDirX = dirX;
            e.attackDirZ = dirZ;
          }
        } else if (e.kind === 'WOLF') {
          if (distToPlayer <= tpl.attackRange) {
            e.state = 'TELEGRAPH';
            e.stateTimer = 0;
            e.attackDirX = dirX;
            e.attackDirZ = dirZ;
            e.attackHitDone = false;
          } else {
            const strafe = Math.sin(tSec * 2.4 + e.x) * 0.28;
            const mx = dirX - dirZ * strafe;
            const mz = dirZ + dirX * strafe;
            const mLen = Math.hypot(mx, mz) || 1;
            targetVx = (mx / mLen) * tpl.speed;
            targetVz = (mz / mLen) * tpl.speed;
          }
        } else {
          if (distToPlayer <= tpl.attackRange) {
            e.state = 'TELEGRAPH';
            e.stateTimer = 0;
            e.attackDirX = dirX;
            e.attackDirZ = dirZ;
            e.attackHitDone = false;
          } else {
            targetVx = dirX * tpl.speed;
            targetVz = dirZ * tpl.speed;
          }
        }
        break;
      }

      case 'TELEGRAPH': {
        // Cancel wind-up immediately if player entered a stealth bush or smoke cloud!
        if (!hasTarget) {
          e.state = 'PATROL';
          e.stateTimer = 0;
          break;
        }
        e.yaw = Math.atan2(dirX, dirZ);
        e.attackDirX = dirX;
        e.attackDirZ = dirZ;
        const dur = e.kind === 'SLIME' ? 0.45 : e.kind === 'WISP' ? 0.6 : 0.35;
        if (e.stateTimer >= dur) {
          e.state = 'ATTACK';
          e.stateTimer = 0;
          e.attackHitDone = false;

          if (e.kind === 'WISP') {
            const boltSpeed = 12.5;
            const nightMult = this.isNight ? 1.25 : 1.0;
            const bolt = {
              owner: 'ENEMY',
              kind: 'WISP_BOLT',
              position: [r2(e.x), 1.15, r2(e.z)],
              velocity: [r2(e.attackDirX * boltSpeed), 0, r2(e.attackDirZ * boltSpeed)],
              damage: Math.round(e.attack * nightMult),
              radius: 0.45,
              color: '#00d2d3',
              maxLifeMs: 2200,
            };
            this.cb.broadcastRoom(this.room, {
              type: 'GAME_EVENT',
              senderId: 'SERVER',
              event: 'SPAWN_PROJECTILE',
              payload: { projectile: bolt },
            });
            e.state = 'COOLDOWN';
            e.stateTimer = 0;
          }
        }
        break;
      }

      case 'ATTACK': {
        // Abort lunge immediately if target vanished into stealth bush or smoke cloud!
        if (!hasTarget) {
          e.attackHitDone = true;
          e.state = 'PATROL';
          e.stateTimer = 0;
          break;
        }
        accelLambda = 24;
        const isSlime = e.kind === 'SLIME';
        const isWolf = e.kind === 'WOLF';
        if (isSlime || isWolf) {
          const lungeSpeed = tpl.speed * (isSlime ? 3.1 : 2.9);
          targetVx = e.attackDirX * lungeSpeed;
          targetVz = e.attackDirZ * lungeSpeed;

          const triggerDist = isSlime ? 1.95 : 2.15;
          const aoeRadius = isSlime ? 2.45 : 2.75;
          const attackDur = isSlime ? 0.28 : 0.32;

          if (!e.attackHitDone && distToPlayer < triggerDist && nearest) {
            e.attackHitDone = true;
            const nightMult = this.isNight ? 1.25 : 1.0;
            this.cb.broadcastRoom(this.room, {
              type: 'GAME_EVENT',
              senderId: 'SERVER',
              event: 'DAMAGE_PLAYER_AOE',
              payload: {
                x: r2(e.x),
                z: r2(e.z),
                radius: aoeRadius,
                damage: Math.round(e.attack * nightMult),
                targetPlayerId: nearest.id,
                fromBossArena: Boolean(e.isMinion),
                arenaId: e.isMinion ? e.arenaId || 'boss-1' : undefined,
                sourceLabel: e.name,
              },
            });
          }
          if (e.stateTimer >= attackDur) {
            e.state = 'COOLDOWN';
            e.stateTimer = 0;
          }
        }
        break;
      }

      case 'COOLDOWN': {
        const cd = e.kind === 'WISP' ? 1.35 : e.kind === 'WOLF' ? 0.9 : 1.05;
        if (e.stateTimer >= cd) {
          e.state = 'CHASE';
          e.stateTimer = 0;
        }
        break;
      }

      default:
        e.state = 'PATROL';
    }

    // Apply velocity & knockback
    e.vx = damp(e.vx, targetVx, accelLambda, dt);
    e.vz = damp(e.vz, targetVz, accelLambda, dt);
    if (Math.hypot(e.kbX, e.kbZ) > 0.05) {
      e.x += e.kbX * dt;
      e.z += e.kbZ * dt;
      e.kbX = damp(e.kbX, 0, 10, dt);
      e.kbZ = damp(e.kbZ, 0, 10, dt);
    }
    e.x += e.vx * dt;
    e.z += e.vz * dt;

    // World bounds & safe clearing / boss arena constraints
    const maxB = this.halfSize - 1.5;
    e.x = Math.max(-maxB, Math.min(maxB, e.x));
    e.z = Math.max(-maxB, Math.min(maxB, e.z));

    if (this.mode !== 'PVP' && !e.isMinion) {
      const sdx = e.x - START_CLEARING_SAFE_CENTER[0];
      const sdz = e.z - START_CLEARING_SAFE_CENTER[1];
      const sDist = Math.hypot(sdx, sdz);
      if (sDist < START_CLEARING_SAFE_RADIUS && sDist > 0.001) {
        e.x = START_CLEARING_SAFE_CENTER[0] + (sdx / sDist) * START_CLEARING_SAFE_RADIUS;
        e.z = START_CLEARING_SAFE_CENTER[1] + (sdz / sDist) * START_CLEARING_SAFE_RADIUS;
      }
    }

    if (e.isMinion && minionArenaCenter) {
      const adx = e.x - minionArenaCenter[0];
      const adz = e.z - minionArenaCenter[1];
      const aDist = Math.hypot(adx, adz);
      if (aDist > SHRINE_WALL_RADIUS - 1.1 && aDist > 0.001) {
        e.x = minionArenaCenter[0] + (adx / aDist) * (SHRINE_WALL_RADIUS - 1.1);
        e.z = minionArenaCenter[1] + (adz / aDist) * (SHRINE_WALL_RADIUS - 1.1);
      }
    } else {
      for (let i = 0; i < this.bosses.length; i++) {
        const b = this.bosses[i];
        if (!b.active || b.defeated) continue;
        const adx = e.x - b.arenaCenter[0];
        const adz = e.z - b.arenaCenter[1];
        const aDist = Math.hypot(adx, adz);
        if (aDist < SHRINE_WALL_RADIUS + 0.6 && aDist > 0.001) {
          e.x = b.arenaCenter[0] + (adx / aDist) * (SHRINE_WALL_RADIUS + 0.6);
          e.z = b.arenaCenter[1] + (adz / aDist) * (SHRINE_WALL_RADIUS + 0.6);
        }
      }
    }
  }

  stepBoss(b, dt, now) {
    if (b.defeated) return;

    // Auto-activate Boss when ANY living player steps inside its Spirit Shrine!
    if (!b.active) {
      for (const p of this.room.players.values()) {
        if (!p.alive || p.hp <= 0 || p.playerState === 'DEAD') continue;
        const px = typeof p.x === 'number' ? p.x : 0;
        const pz = typeof p.z === 'number' ? p.z : 29;
        if (Math.hypot(px - b.arenaCenter[0], pz - b.arenaCenter[1]) < SHRINE_RADIUS - 0.8) {
          this.activateBoss(b.id);
          break;
        }
      }
      if (!b.active) return;
    }

    // Burn DoT tick
    if (b.burnUntil > now && now - b.lastBurnTickAt >= 1000) {
      b.lastBurnTickAt = now;
      this.applyBossDamage(b.id, b.burnDps, false, null, null);
      if (b.defeated) return;
    }

    if (Math.hypot(b.kbX, b.kbZ) > 0.05) {
      b.x += b.kbX * dt;
      b.z += b.kbZ * dt;
      b.kbX = damp(b.kbX, 0, 8, dt);
      b.kbZ = damp(b.kbZ, 0, 8, dt);
    }

    const nearest = this.findNearestLivingPlayer(b.x, b.z, {
      enforceArenaIsolation: true,
      observerInBossArena: true,
      arenaCenter: b.arenaCenter,
      respectBushStealth: true,
    });

    if (!nearest) {
      b.vx = damp(b.vx, 0, 8, dt);
      b.vz = damp(b.vz, 0, 8, dt);
      b.state = 'IDLE';
      b.skill = 'NONE';
      return;
    }

    const dist = Math.max(0.001, nearest.dist);
    const dirX = (nearest.x - b.x) / dist;
    const dirZ = (nearest.z - b.z) / dist;
    b.yaw = Math.atan2(dirX, dirZ);

    if (b.phase === 2 && !b.summonedMinions) {
      b.summonedMinions = true;
      this.summonBossMinions(b);
    }

    const speedFactor = (b.phase === 2 ? 1.25 : 1.0) * b.speedMult;
    b.timer += dt * speedFactor;

    let targetVx = 0;
    let targetVz = 0;

    if (b.aiPhase === 'CHASE') {
      b.state = 'CHASE';
      b.skill = 'NONE';
      const strafeDir = b.strafeDir || 1;
      const perpX = -dirZ * strafeDir;
      const perpZ = dirX * strafeDir;
      const moveSpeed = (dist > 6.8 ? 3.45 : 2.75) * speedFactor;
      if (dist > 3.6) {
        const weave = Math.sin(now * 0.00155 + (b.arenaIndex || 0) * 1.3) * 0.34;
        const mx = dirX + perpX * weave;
        const mz = dirZ + perpZ * weave;
        const mLen = Math.hypot(mx, mz) || 1;
        targetVx = (mx / mLen) * moveSpeed;
        targetVz = (mz / mLen) * moveSpeed;
      } else if (dist > 2.15) {
        targetVx = (perpX * 0.78 + dirX * 0.25) * moveSpeed * 0.62;
        targetVz = (perpZ * 0.78 + dirZ * 0.25) * moveSpeed * 0.62;
      } else {
        targetVx = (perpX * 0.75 - dirX * 0.35) * moveSpeed * 0.48;
        targetVz = (perpZ * 0.75 - dirZ * 0.35) * moveSpeed * 0.48;
      }
      if (b.timer >= 1.55) {
        b.timer = 0;
        b.strafeDir = Math.random() < 0.5 ? -strafeDir : strafeDir;
        b.aiPhase = 'TELEGRAPH';
        b.state = 'TELEGRAPH';

        const canMire = now >= b.mireSpitReadyAt && dist >= 4.5 && dist <= 14.5;
        let nextSkill;
        if (canMire) {
          nextSkill = 'MIRE_SPIT';
        } else {
          const rot = ['GROUND_SLAM', 'BOULDER_THROW', 'RING_OF_BLIGHT'];
          nextSkill = rot[b.skillIndex % rot.length];
          b.skillIndex += 1;
        }
        b.skill = nextSkill;

        if (nextSkill === 'GROUND_SLAM') {
          b.slamTargetX = nearest.x;
          b.slamTargetZ = nearest.z;
          b.telegraphRadius = b.phase === 2 ? 4.4 : 3.7;
          b.mireTargets = [];
        } else if (nextSkill === 'MIRE_SPIT') {
          const count = b.phase === 2 ? 4 : 3;
          const targets = [];
          for (let i = 0; i < count; i++) {
            const ang = (i / count) * Math.PI * 2 + Math.random() * 0.6;
            const spread = i === 0 ? 0.4 : 2.1 + Math.random() * 1.4;
            let tx = nearest.x + Math.cos(ang) * spread;
            let tz = nearest.z + Math.sin(ang) * spread;
            const adx = tx - b.arenaCenter[0];
            const adz = tz - b.arenaCenter[1];
            const ad = Math.hypot(adx, adz);
            if (ad > SHRINE_WALL_RADIUS - 1.8 && ad > 0.001) {
              tx = b.arenaCenter[0] + (adx / ad) * (SHRINE_WALL_RADIUS - 1.8);
              tz = b.arenaCenter[1] + (adz / ad) * (SHRINE_WALL_RADIUS - 1.8);
            }
            targets.push([r2(tx), 0.14, r2(tz)]);
          }
          b.mireTargets = targets;
          b.slamTargetX = targets[0][0];
          b.slamTargetZ = targets[0][2];
          b.telegraphRadius = 1.6;
        } else {
          b.slamTargetX = nearest.x;
          b.slamTargetZ = nearest.z;
          b.mireTargets = [];
        }
      }
    } else if (b.aiPhase === 'TELEGRAPH') {
      const telegraphDur =
        b.skill === 'GROUND_SLAM' ? 1.25 : b.skill === 'MIRE_SPIT' ? 1.05 : 0.8;
      if (b.timer >= telegraphDur) {
        b.timer = 0;
        b.aiPhase = 'COOLDOWN';
        b.state = 'ATTACK';
        this.executeBossSkill(b, dirX, dirZ, now);
        b.skill = 'NONE';
        b.mireTargets = [];
      }
    } else {
      b.state = 'IDLE';
      if (b.timer >= (b.phase === 2 ? 0.9 : 1.25)) {
        b.timer = 0;
        b.aiPhase = 'CHASE';
      }
    }

    b.vx = damp(b.vx, targetVx, 8.5, dt);
    b.vz = damp(b.vz, targetVz, 8.5, dt);
    b.x += b.vx * dt;
    b.z += b.vz * dt;

    // Keep Boss inside its circular Spirit Shrine
    const sdx = b.x - b.arenaCenter[0];
    const sdz = b.z - b.arenaCenter[1];
    const sDist = Math.hypot(sdx, sdz);
    const maxR = SHRINE_RADIUS - 1.5;
    if (sDist > maxR && sDist > 0.001) {
      b.x = b.arenaCenter[0] + (sdx / sDist) * maxR;
      b.z = b.arenaCenter[1] + (sdz / sDist) * maxR;
    }
  }

  executeBossSkill(b, dirX, dirZ, now) {
    const atkMult = b.atkMult;
    if (b.skill === 'GROUND_SLAM') {
      const dmg = Math.round((b.phase === 2 ? 32 : 24) * atkMult);
      this.cb.broadcastRoom(this.room, {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'RING_VFX',
        payload: {
          position: [r2(b.slamTargetX), 0.18, r2(b.slamTargetZ)],
          maxRadius: b.telegraphRadius + 0.6,
          color: '#ef4444',
          durationMs: 460,
        },
      });
      this.cb.broadcastRoom(this.room, {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'DAMAGE_PLAYER_AOE',
        payload: {
          x: r2(b.slamTargetX),
          z: r2(b.slamTargetZ),
          radius: b.telegraphRadius + 0.35,
          damage: dmg,
          fromBossArena: true,
          arenaId: b.id,
          sourceLabel: `${b.name} (Đập Đất)`,
        },
      });
    } else if (b.skill === 'MIRE_SPIT') {
      b.mireSpitReadyAt = now + Math.round((10500 + Math.random() * 2000) / Math.max(0.5, b.speedMult));
      const dmg = Math.round(16 * atkMult);
      for (let i = 0; i < b.mireTargets.length; i++) {
        const tgt = b.mireTargets[i];
        const proj = {
          owner: 'BOSS',
          kind: 'MUD_GLOB',
          position: [r2(b.x), 2.8, r2(b.z)],
          velocity: [0, 0, 0],
          damage: dmg,
          radius: 0.55,
          color: '#7e22ce',
          maxLifeMs: 1200,
          arcStart: [r2(b.x), 2.8, r2(b.z)],
          arcTarget: [tgt[0], 0.14, tgt[2]],
          arcHeight: 3.4,
          arcDurationMs: 620,
          cosmeticOnly: true,
        };
        this.cb.broadcastRoom(this.room, {
          type: 'GAME_EVENT',
          senderId: 'SERVER',
          event: 'SPAWN_PROJECTILE',
          payload: { projectile: proj },
        });
        // Spawn authoritative mud puddle on landing (~620ms)
        setTimeout(() => {
          if (!this.room.started || this.room.matchEnded) return;
          const sc = Number((0.92 + Math.random() * 0.22).toFixed(2));
          this.cb.broadcastRoom(this.room, {
            type: 'GAME_EVENT',
            senderId: 'SERVER',
            event: 'SPAWN_BOSS_MUD',
            payload: {
              id: uid('bmud'),
              x: tgt[0],
              y: 0.132,
              z: tgt[2],
              scale: sc,
              rotationY: Number((Math.random() * Math.PI * 2).toFixed(2)),
              radius: Number((1.3 * sc).toFixed(2)),
              durationMs: 5800,
            },
          });
        }, 620);
      }
    } else if (b.skill === 'BOULDER_THROW') {
      const spd = 12.5 * b.speedMult;
      const dmg = Math.round((b.phase === 2 ? 26 : 20) * atkMult);
      const count = b.phase === 2 ? 3 : 1;
      for (let i = 0; i < count; i++) {
        const spread = count === 1 ? 0 : (i - 1) * 0.24;
        const c = Math.cos(spread);
        const s = Math.sin(spread);
        const vx = (dirX * c - dirZ * s) * spd;
        const vz = (dirX * s + dirZ * c) * spd;
        this.cb.broadcastRoom(this.room, {
          type: 'GAME_EVENT',
          senderId: 'SERVER',
          event: 'SPAWN_PROJECTILE',
          payload: {
            projectile: {
              owner: 'BOSS',
              kind: 'BOULDER',
              position: [r2(b.x), 2.1, r2(b.z)],
              velocity: [r2(vx), 0, r2(vz)],
              damage: dmg,
              radius: 0.72,
              color: '#9ca3af',
              maxLifeMs: 2400,
            },
          },
        });
      }
    } else if (b.skill === 'RING_OF_BLIGHT') {
      const spd = 10.5 * b.speedMult;
      const dmg = Math.round(18 * atkMult);
      const count = b.phase === 2 ? 7 : 5;
      for (let i = 0; i < count; i++) {
        const ang = ((i - (count - 1) / 2) / Math.max(1, count - 1)) * 1.15;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const vx = (dirX * c - dirZ * s) * spd;
        const vz = (dirX * s + dirZ * c) * spd;
        this.cb.broadcastRoom(this.room, {
          type: 'GAME_EVENT',
          senderId: 'SERVER',
          event: 'SPAWN_PROJECTILE',
          payload: {
            projectile: {
              owner: 'BOSS',
              kind: 'BLIGHT_ORB',
              position: [r2(b.x), 1.4, r2(b.z)],
              velocity: [r2(vx), 0, r2(vz)],
              damage: dmg,
              radius: 0.45,
              color: '#a855f7',
              maxLifeMs: 2600,
            },
          },
        });
      }
    }
  }

  summonBossMinions(b) {
    this.rosterDirty = true;
    const totalLv = this.getTotalPlayerLevel();
    const kinds = ['SLIME', 'SLIME', 'WOLF'];
    for (let i = 0; i < kinds.length; i++) {
      const ang = (i / kinds.length) * Math.PI * 2;
      const mx = r2(b.arenaCenter[0] + Math.cos(ang) * 5.2);
      const mz = r2(b.arenaCenter[1] + Math.sin(ang) * 5.2);
      const kind = kinds[i];
      const tpl = ENEMY_TEMPLATES[kind];
      const scaled = computeScaledEnemyStats(kind, totalLv, this.diff);
      const minion = {
        id: uid('minion'),
        kind,
        name: tpl.name,
        level: scaled.level,
        spawnX: mx,
        spawnZ: mz,
        x: mx,
        z: mz,
        vx: 0,
        vz: 0,
        kbX: 0,
        kbZ: 0,
        yaw: 0,
        hp: scaled.maxHp,
        maxHp: scaled.maxHp,
        attack: scaled.attack,
        defense: scaled.defense,
        speed: tpl.speed,
        expReward: scaled.expReward,
        state: 'CHASE',
        stateTimer: 0,
        patrolX: mx,
        patrolZ: mz,
        attackDirX: 0,
        attackDirZ: 1,
        attackHitDone: false,
        respawnAt: 0,
        hurtUntil: 0,
        rootUntil: 0,
        burnUntil: 0,
        burnDps: 6,
        lastBurnTickAt: 0,
        isMinion: true,
        arenaId: b.id,
      };
      this.registerEnemy(minion);
    }
    // Force full keyframe next tick so all clients spawn the new minions immediately
    this.tickCount = 0;
  }

  activateBoss(bossId) {
    const b = this.bosses.find((entry) => entry.id === bossId);
    if (!b || b.active || b.defeated) return;
    b.active = true;
    b.state = 'CHASE';
    b.aiPhase = 'CHASE';
    b.timer = 0;
    this.cb.broadcastRoom(this.room, {
      type: 'GAME_EVENT',
      senderId: 'SERVER',
      event: 'BOSS_HP_SYNC',
      payload: {
        bossId: b.id,
        hp: b.hp,
        maxHp: b.maxHp,
        active: true,
        defeated: false,
        phase: b.phase,
        isHurt: false,
        shrineLit: this.shrineLit,
      },
    });
  }

  applyEnemyDamage(enemyId, damage, isCrit, knockbackDir, knockbackStrength, attackerId) {
    const e = this.enemies.find((entry) => entry.id === enemyId);
    if (!e || e.state === 'DEAD') return;
    const dmg = Math.max(1, Math.round(Number(damage || 10)));
    const now = Date.now();
    e.hp = Math.max(0, e.hp - dmg);
    e.hurtUntil = now + 160;

    if (Array.isArray(knockbackDir) && knockbackStrength > 0) {
      e.kbX = (Number(knockbackDir[0]) || 0) * knockbackStrength;
      e.kbZ = (Number(knockbackDir[1]) || 0) * knockbackStrength;
    }

    // Broadcast floating damage to OTHER observers (attacker already displayed local feedback)
    this.cb.broadcastRoom(
      this.room,
      {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'FLOATING_TEXT',
        payload: {
          text: isCrit ? `${dmg}!` : `${dmg}`,
          position: [r2(e.x), 1.5, r2(e.z)],
          color: isCrit ? '#facc15' : '#ffffff',
          isCrit: Boolean(isCrit),
        },
      },
      attackerId
    );

    if (e.hp <= 0) {
      e.state = 'DEAD';
      e.vx = 0;
      e.vz = 0;
      e.respawnAt = e.isMinion ? 0 : now + (this.mode === 'PVP' ? 22000 : 30000);

      this.cb.broadcastRoom(this.room, {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'ENEMY_HP_SYNC',
        payload: { enemyId: e.id, hp: 0, maxHp: e.maxHp, state: 'DEAD', isHurt: true },
      });
      this.cb.broadcastRoom(this.room, {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'RING_VFX',
        payload: {
          position: [r2(e.x), 0.15, r2(e.z)],
          maxRadius: 2.0,
          color: '#a855f7',
          durationMs: 420,
        },
      });

      // Update killer mobKills & grant EXP
      if (attackerId) {
        const killer = this.room.players.get(attackerId);
        if (killer) {
          killer.mobKills = (killer.mobKills || 0) + 1;
          this.cb.broadcastStatsUpdate(this.room);
        }
      }
      if (this.mode === 'COOP') {
        this.cb.broadcastRoom(this.room, {
          type: 'GAME_EVENT',
          senderId: 'SERVER',
          event: 'PARTY_EXP',
          payload: { amount: e.expReward },
        });
      } else if (attackerId) {
        this.cb.sendToPlayer(this.room, attackerId, {
          type: 'GAME_EVENT',
          senderId: 'SERVER',
          event: 'PARTY_EXP',
          payload: { amount: e.expReward },
        });
      }

      // Authoritative Loot Spawn
      this.spawnLootAt(e.x, e.z, false);
    } else {
      this.cb.broadcastRoom(this.room, {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'ENEMY_HP_SYNC',
        payload: { enemyId: e.id, hp: e.hp, maxHp: e.maxHp, state: e.state, isHurt: true },
      });
    }
  }

  applyBossDamage(bossId, damage, isCrit, knockbackDir, attackerId) {
    const b = this.bosses.find((entry) => entry.id === bossId) || this.bosses[0];
    if (!b || !b.active || b.defeated) return;
    const dmg = Math.max(1, Math.round(Number(damage || 10)));
    const now = Date.now();
    b.hp = Math.max(0, b.hp - dmg);
    b.hurtUntil = now + 160;
    if (b.hp <= b.maxHp * 0.5 && b.phase === 1) {
      b.phase = 2;
    }
    if (Array.isArray(knockbackDir)) {
      b.kbX = (Number(knockbackDir[0]) || 0) * 2.2;
      b.kbZ = (Number(knockbackDir[1]) || 0) * 2.2;
    }

    this.cb.broadcastRoom(
      this.room,
      {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'FLOATING_TEXT',
        payload: {
          text: isCrit ? `${dmg}!` : `${dmg}`,
          position: [r2(b.x), 3.1, r2(b.z)],
          color: isCrit ? '#facc15' : '#ff6b6b',
          isCrit: Boolean(isCrit),
        },
      },
      attackerId
    );

    if (b.hp <= 0) {
      b.defeated = true;
      b.active = false;
      b.state = 'DEAD';
      b.skill = 'NONE';
      b.vx = 0;
      b.vz = 0;
      const allCleared = this.bosses.every((entry) => entry.defeated);
      if (allCleared && this.mode !== 'PVP') {
        this.shrineLit = true;
      }

      const bonusEmbers = Math.round(120 * (this.diff?.rewardMult ?? 1));
      this.cb.broadcastRoom(this.room, {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'BOSS_HP_SYNC',
        payload: {
          bossId: b.id,
          hp: 0,
          maxHp: b.maxHp,
          active: false,
          defeated: true,
          phase: b.phase,
          isHurt: true,
          shrineLit: this.shrineLit,
        },
      });
      this.cb.broadcastRoom(this.room, {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'BOSS_VICTORY',
        payload: {
          bossId: b.id,
          embers: bonusEmbers,
          allCleared,
        },
      });
      this.spawnLootAt(b.x, b.z, true);

      if (allCleared && this.mode === 'COOP') {
        this.cb.onCoopVictory(this.room);
      }
    } else {
      this.cb.broadcastRoom(this.room, {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'BOSS_HP_SYNC',
        payload: {
          bossId: b.id,
          hp: b.hp,
          maxHp: b.maxHp,
          active: b.active,
          defeated: false,
          phase: b.phase,
          isHurt: true,
          shrineLit: this.shrineLit,
        },
      });
    }
  }

  applyEnemyBurn(enemyId, durationMs, dps) {
    const e = this.enemies.find((entry) => entry.id === enemyId);
    if (!e || e.state === 'DEAD') return;
    const now = Date.now();
    e.burnUntil = Math.max(e.burnUntil, now + durationMs);
    e.burnDps = dps;
    if (e.lastBurnTickAt === 0) e.lastBurnTickAt = now;
  }

  applyBossBurn(bossId, durationMs, dps) {
    const b = this.bosses.find((entry) => entry.id === bossId) || this.bosses[0];
    if (!b || b.defeated) return;
    const now = Date.now();
    b.burnUntil = Math.max(b.burnUntil, now + durationMs);
    b.burnDps = dps;
    if (b.lastBurnTickAt === 0) b.lastBurnTickAt = now;
  }

  rootEnemy(enemyId, durationMs = 2000) {
    const e = this.enemies.find((entry) => entry.id === enemyId);
    if (!e || e.state === 'DEAD') return;
    e.rootUntil = Date.now() + durationMs;
  }

  spawnLootAt(x, z, isBoss = false) {
    const created = [];
    const rewardMult = this.diff?.rewardMult ?? 1;
    const emberAmt = isBoss
      ? Math.round(60 * rewardMult)
      : Math.round((8 + Math.floor(Math.random() * 10)) * rewardMult);
    const origin = [r2(x), isBoss ? 0.8 : 0.5, r2(z)];

    const emberItem = {
      id: uid('loot'),
      type: 'EMBER',
      spawnOrigin: origin,
      position: [r2(x + (Math.random() - 0.5) * 1.4), 0, r2(z + (Math.random() - 0.5) * 1.4)],
      amount: emberAmt,
      createdAt: Date.now(),
    };
    this.droppedItems.set(emberItem.id, emberItem);
    created.push(emberItem);

    if (isBoss) {
      const leg = {
        id: uid('loot'),
        type: 'WEAPON',
        spawnOrigin: origin,
        position: [r2(x + 1.4), 0, r2(z)],
        weapon: createLegendaryDrop(),
        createdAt: Date.now(),
      };
      this.droppedItems.set(leg.id, leg);
      created.push(leg);

      const bossPot = {
        id: uid('loot'),
        type: 'POTION',
        spawnOrigin: origin,
        position: [r2(x - 1.4), 0, r2(z + 0.6)],
        amount: 2,
        createdAt: Date.now(),
      };
      this.droppedItems.set(bossPot.id, bossPot);
      created.push(bossPot);
    } else {
      const roll = Math.random();
      if (roll < 0.34) {
        const w = {
          id: uid('loot'),
          type: 'WEAPON',
          spawnOrigin: origin,
          position: [r2(x + (Math.random() - 0.5) * 1.6), 0, r2(z + (Math.random() - 0.5) * 1.6)],
          weapon: rollMobWeaponDrop(),
          createdAt: Date.now(),
        };
        this.droppedItems.set(w.id, w);
        created.push(w);
      } else if (roll < 0.62) {
        const pot = {
          id: uid('loot'),
          type: 'POTION',
          spawnOrigin: origin,
          position: [r2(x + (Math.random() - 0.5) * 1.4), 0, r2(z + (Math.random() - 0.5) * 1.4)],
          amount: 1,
          createdAt: Date.now(),
        };
        this.droppedItems.set(pot.id, pot);
        created.push(pot);
      }
    }

    // Cap active ground drops to prevent clutter
    if (this.droppedItems.size > 40) {
      const oldestKey = this.droppedItems.keys().next().value;
      if (oldestKey) this.droppedItems.delete(oldestKey);
    }

    this.cb.broadcastRoom(this.room, {
      type: 'GAME_EVENT',
      senderId: 'SERVER',
      event: 'LOOT_SPAWN',
      payload: { items: created },
    });
  }

  claimLoot(itemId) {
    if (!this.droppedItems.has(itemId)) return false;
    this.droppedItems.delete(itemId);
    return true;
  }

  broadcastSimTick(now) {
    const isKeyframe = this.tickCount === 1 || this.tickCount % 120 === 0; // Full keyframe every 6s (eliminates 2s GC stutter!)
    const includeRoster = this.tickCount === 1 || this.rosterDirty;
    if (includeRoster) this.rosterDirty = false;

    // Phase 5A: Only inspect entities in activeChunks — dormant chunks emit 0 tuples & 0 bytes!
    // Zero-allocation reuse of scratch arrays inside the 20Hz loop.
    const eTuples = this._eTuplesScratch;
    eTuples.length = 0;
    for (let i = 0; i < this._activeEnemyIds.length; i++) {
      const e = this._enemyById.get(this._activeEnemyIds[i]);
      if (!e) continue;
      const stIdx = ENEMY_STATES.indexOf(e.state);
      const hurt = now < e.hurtUntil ? 1 : 0;
      const x = r2(e.x);
      const z = r2(e.z);
      const vx = r2(e.vx);
      const vz = r2(e.vz);
      const yaw = r2(e.yaw);

      const sig = `${x},${z},${vx},${vz},${stIdx},${e.hp},${e.level},${hurt}`;
      if (!isKeyframe && this.lastSyncedEnemyState.get(e.id) === sig) {
        continue;
      }
      this.lastSyncedEnemyState.set(e.id, sig);
      const tuple = [e.id, x, z, vx, vz, yaw, stIdx >= 0 ? stIdx : 1, e.hp, e.maxHp, e.level, hurt];
      eTuples.push(tuple);
      const ck = worldToChunkKey(e.x, e.z, CHUNK_SIZE);
      const approxBytes = JSON.stringify(tuple).length;
      this.hibernationMetrics.broadcastBytesByChunk.set(
        ck,
        (this.hibernationMetrics.broadcastBytesByChunk.get(ck) || 0) + approxBytes
      );
    }

    // Delta-compressed boss tuples (active chunks only)
    const bTuples = this._bTuplesScratch;
    bTuples.length = 0;
    for (let i = 0; i < this._activeBossIds.length; i++) {
      const b = this._bossById.get(this._activeBossIds[i]);
      if (!b) continue;
      const bx = r2(b.x);
      const bz = r2(b.z);
      const bvx = r2(b.vx);
      const bvz = r2(b.vz);
      const byaw = r2(b.yaw);
      const bAct = b.active ? 1 : 0;
      const bDef = b.defeated ? 1 : 0;
      const bSkill = Math.max(0, BOSS_SKILLS.indexOf(b.skill));
      const bHurt = now < b.hurtUntil ? 1 : 0;
      const bSig = `${bx},${bz},${bvx},${bvz},${byaw},${b.hp},${bAct},${bDef},${b.phase},${bSkill},${bHurt},${b.mireTargets.length}`;
      if (!isKeyframe && this.lastSyncedBossState.get(b.id) === bSig) {
        continue;
      }
      this.lastSyncedBossState.set(b.id, bSig);
      const bTuple = [
        b.id,
        bx,
        bz,
        bvx,
        bvz,
        byaw,
        b.hp,
        b.maxHp,
        bAct,
        bDef,
        b.phase,
        bSkill,
        r2(b.slamTargetX),
        r2(b.slamTargetZ),
        r2(b.telegraphRadius),
        bHurt,
        b.mireTargets.length > 0 ? b.mireTargets : null,
      ];
      bTuples.push(bTuple);
      const ck = worldToChunkKey(b.x, b.z, CHUNK_SIZE);
      const approxBytes = JSON.stringify(bTuple).length;
      this.hibernationMetrics.broadcastBytesByChunk.set(
        ck,
        (this.hibernationMetrics.broadcastBytesByChunk.get(ck) || 0) + approxBytes
      );
    }

    const pkt = {
      type: 'SIM_TICK',
      t: now,
      kf: isKeyframe ? 1 : 0,
      e: eTuples,
      b: bTuples,
    };

    if (isKeyframe || now - this.lastDayNightBroadcastAt >= 1000) {
      this.lastDayNightBroadcastAt = now;
      pkt.dn = [
        this.isNight ? 1 : 0,
        r2(this.nightFactor),
        Math.max(0, Math.round(this.dayNightRemainingSec)),
        this.mode !== 'PVP' && this.shrineLit ? 1 : 0,
      ];
    }

    if (this.mode === 'PVP' && (isKeyframe || now - this.lastFogBroadcastAt >= 500)) {
      this.lastFogBroadcastAt = now;
      pkt.fog = [
        r2(this.fog.radius),
        r2(this.fog.nextRadius),
        this.fog.phase,
        this.fog.shrinking ? 1 : 0,
        Math.max(0, Math.round(this.fog.phaseRemainingSec)),
        Math.round(this.fog.elapsedSec),
      ];
    }

    if (isKeyframe || includeRoster) {
      if (includeRoster) {
        pkt.roster = this.getInitialRosterPayload().enemies;
      }
      this.cb.broadcastRoom(this.room, pkt, null, { droppable: !includeRoster });
      return;
    }

    // Area of Interest (AOI, Spec A.5): on non-keyframe ticks, stream only monsters within 46m of each player!
    // Cuts 20Hz WebSocket bandwidth & client JSON parsing by 60-75% on large multiplayer maps.
    const AOI_RADIUS_SQ = 46 * 46;
    const filteredEnemies = this._filteredEnemiesScratch;
    for (const p of this.room.players.values()) {
      const px = typeof p.x === 'number' ? p.x : 0;
      const pz = typeof p.z === 'number' ? p.z : 29;
      let streamEnemies = eTuples;
      if (p.alive !== false && eTuples.length > 0) {
        filteredEnemies.length = 0;
        for (let i = 0; i < eTuples.length; i++) {
          const row = eTuples[i];
          const dx = row[1] - px;
          const dz = row[2] - pz;
          if (dx * dx + dz * dz <= AOI_RADIUS_SQ) {
            filteredEnemies.push(row);
          }
        }
        streamEnemies = filteredEnemies;
      }
      // Skip sending empty non-keyframe packet if nothing in AOI/boss/clock/fog changed
      if (streamEnemies.length === 0 && bTuples.length === 0 && !pkt.dn && !pkt.fog) {
        continue;
      }
      this.cb.sendToPlayer(
        this.room,
        p.id,
        {
          type: 'SIM_TICK',
          t: now,
          kf: 0,
          e: streamEnemies,
          b: bTuples,
          ...(pkt.dn ? { dn: pkt.dn } : {}),
          ...(pkt.fog ? { fog: pkt.fog } : {}),
        },
        { droppable: true }
      );
    }
  }
}
