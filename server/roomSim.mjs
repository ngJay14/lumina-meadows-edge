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
  getActiveCreatureAssets,
  getActiveSkillDefinitions,
  getActiveSkillDefinitionsVersion,
  getActiveWorldRegions,
} from './db.mjs';
import { getActiveItemById, getActiveItemCatalog } from './itemAssets.mjs';
import { computeBossArenaSpecs, computeWorldBridges, sampleRiverPolyline } from '../shared/worldRegions.mjs';
import {
  constrainCreatureToHabitat,
  resolveDryShoreLootPosition,
} from '../shared/worldPhysicalRules.mjs';
import { encodeSimTickS2C } from '../shared/netBinaryCodec.mjs';

const bossSkillDefMapCache = new WeakMap();
let fallbackSkillDefMapVersion = -1;
let fallbackSkillDefMap = null;

function getBossSkillDefsMap(bossAsset) {
  const version = getActiveSkillDefinitionsVersion();
  if (!bossAsset || typeof bossAsset !== 'object') {
    if (fallbackSkillDefMap && fallbackSkillDefMapVersion === version) return fallbackSkillDefMap;
    fallbackSkillDefMap = buildSkillDefMap(getActiveSkillDefinitions());
    fallbackSkillDefMapVersion = version;
    return fallbackSkillDefMap;
  }
  const cached = bossSkillDefMapCache.get(bossAsset);
  if (cached && cached.version === version) return cached.map;
  const map = buildSkillDefMap(getActiveSkillDefinitions(), bossAsset.skills?.embeddedSkills);
  bossSkillDefMapCache.set(bossAsset, { version, map });
  return map;
}
import {
  buildSkillDefMap,
  buildTelegraphPlan,
  isPointInCone,
  isPointInDashLane,
  resolveBossPhase,
  resolveSkillExecution,
  selectNextBossSkill,
} from '../shared/bossSkillEngine.mjs';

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
  const hpLevelMult = 1 + lvDelta * 0.18;
  const atkLevelMult = 1 + Math.min(lvDelta, 15) * 0.11 + Math.max(0, lvDelta - 15) * 0.05;
  const defBonus = Math.min(14, Math.floor(lvDelta / 3));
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
    const wRegions = getActiveWorldRegions();
    this.worldRegions = wRegions;
    this.cachedRiverPolylines = (wRegions?.waterways?.rivers || []).map((r) =>
      sampleRiverPolyline(r.points, 10)
    );
    this.cachedBridges = wRegions ? computeWorldBridges(wRegions) : [];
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
    this.arenaSpecs = computeBossArenaSpecs(this.worldRegions, {
      mode: this.mode,
      playerCount: room.players.size,
      halfSize: this.halfSize,
      tutorialMode: false,
      coopBossCount: getActiveGameConfig().map.coopBossCount,
      bossCountOverride: resumeBossCount,
    });
    this.arenaCenters = this.arenaSpecs.map((a) => a.center);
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
    this.lastSyncedEnemyState = new Map();
    this.lastSyncedBossState = new Map();
    this.playerAoiEnemies = new Map();
    this.rosterDirty = true;
    this._creatureAssetCache = new Map();
    this._creatureAssetListRef = null;
  }

  getCreatureDefById(creatureId) {
    if (!creatureId) return null;
    const list = getActiveCreatureAssets();
    if (list !== this._creatureAssetListRef) {
      this._creatureAssetListRef = list;
      this._creatureAssetCache.clear();
      if (Array.isArray(list)) {
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          if (c?.id) this._creatureAssetCache.set(c.id, c);
        }
      }
    }
    return this._creatureAssetCache.get(creatureId) || null;
  }

  getAveragePlayerLevel() {
    let sum = 0;
    let count = 0;
    for (const p of this.room.players.values()) {
      sum += Math.max(1, Math.round(p.level || 1));
      count += 1;
    }
    return count > 0 ? Math.max(1, Math.round(sum / count)) : 1;
  }

  getTargetEnemyLevelAt(x, z) {
    const PROXIMITY_RADIUS_SQ = 42 * 42;
    let nearSum = 0;
    let nearCount = 0;
    for (const p of this.room.players.values()) {
      if (!p.alive || p.hp <= 0 || p.playerState === 'DEAD') continue;
      const px = typeof p.x === 'number' ? p.x : 0;
      const pz = typeof p.z === 'number' ? p.z : 29;
      const dx = px - x;
      const dz = pz - z;
      if (dx * dx + dz * dz <= PROXIMITY_RADIUS_SQ) {
        nearSum += Math.max(1, Math.round(p.level || 1));
        nearCount += 1;
      }
    }
    if (nearCount > 0) {
      return Math.max(1, Math.round(nearSum / nearCount));
    }
    return this.getAveragePlayerLevel();
  }

  getTotalPlayerLevel() {
    return this.getAveragePlayerLevel();
  }

  createInitialBosses() {
    const count = this.arenaSpecs.length;
    const stats = computeScaledBossStats(this.room.players.size, this.diff, Math.min(3, count));
    return this.arenaSpecs.map((spec, idx) => {
      const center = spec.center;
      const hpTier =
        this.mode === 'PVP'
          ? 1.0
          : spec.hpMult ?? BOSS_HP_TIER_MULTS[idx] ?? 1.0;
      const atkTier =
        this.mode === 'PVP'
          ? 1.0
          : spec.atkMult ?? BOSS_ATK_TIER_MULTS[idx] ?? 1.0;
      const tierMaxHp = Math.max(250, Math.round(stats.maxHp * hpTier));
      const arenaRadius = Math.max(10, Math.min(34, Number(spec.radius) || SHRINE_RADIUS));
      const wallRadius = Math.max(arenaRadius, Number(spec.wallRadius) || SHRINE_WALL_RADIUS);
      return {
        id: spec.arenaId || `boss-${idx + 1}`,
        arenaId: spec.arenaId || `boss-${idx + 1}`,
        arenaIndex: idx,
        arenaCenter: [center[0], center[1]],
        arenaRadius,
        wallRadius,
        regionId: spec.regionId || undefined,
        creatureId: spec.creatureId || undefined,
        name: spec.customName || BOSS_NAMES[idx % BOSS_NAMES.length],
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
        cooldownReadyAt: {},
        activeSkillDef: null,
        activeSkillSlot: null,
        activeTelegraphPlan: null,
        dashState: null,
        enteredPhases: new Set([1]),
        recoveryDur: 1.05,
        emptyArenaSince: 0,
        damageByPlayer: new Map(),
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
      !this.arenaSpecs.some(
        (a) => Math.hypot(x - a.center[0], z - a.center[1]) < (a.wallRadius || SHRINE_WALL_RADIUS) + 4.0
      );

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
        damageByPlayer: new Map(),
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

  _ensureEnemyShortIdx(e) {
    if (e._shortIdx === undefined) {
      this._nextEnemyShortIdx = (this._nextEnemyShortIdx || 0) + 1;
      e._shortIdx = this._nextEnemyShortIdx;
    }
    return e._shortIdx;
  }

  getInitialRosterPayload() {
    return {
      enemies: this.enemies.map((e) => ({
        id: e.id,
        shortIdx: this._ensureEnemyShortIdx(e),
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
      bossIds: this.bosses.map((b) => b.id),
      bosses: this.bosses.map((b) => ({
        id: b.id,
        arenaId: b.arenaId,
        arenaIndex: b.arenaIndex,
        arenaCenter: b.arenaCenter,
        arenaRadius: b.arenaRadius,
        wallRadius: b.wallRadius,
        creatureId: b.creatureId || undefined,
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
      try {
        this.step();
      } catch (err) {
        console.error('[roomSim] tick error:', err);
      }
    }, SIM_TICK_MS);
    this.intervalId.unref?.();
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  syncEnemiesToTotalPlayerLevel(forceRescale = false) {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.state === 'DEAD') continue;
      // Avoid abruptly rescaling a monster mid-combat unless forced by config reload
      if (!forceRescale && e.state !== 'IDLE' && e.state !== 'PATROL') continue;
      const targetLv = this.getTargetEnemyLevelAt(
        typeof e.x === 'number' ? e.x : e.spawnX,
        typeof e.z === 'number' ? e.z : e.spawnZ
      );
      if (!forceRescale && e.level === targetLv) continue;
      const scaled = computeScaledEnemyStats(e.kind, targetLv, this.diff);
      const hpRatio = e.maxHp > 0 ? e.hp / e.maxHp : 1;
      e.level = scaled.level;
      e.maxHp = scaled.maxHp;
      e.attack = scaled.attack;
      e.defense = scaled.defense;
      e.expReward = scaled.expReward;
      e.hp = Math.max(1, Math.min(scaled.maxHp, Math.round(scaled.maxHp * hpRatio)));
      this.lastSyncedEnemyState.delete(e.id);
    }
  }

  onGameConfigUpdated() {
    this.syncEnemiesToTotalPlayerLevel(true);

    const partySize = Math.max(1, this.room.players.size || 1);
    const bossStats = computeScaledBossStats(partySize, this.diff, this.bosses.length || 1);
    for (let i = 0; i < this.bosses.length; i++) {
      const b = this.bosses[i];
      if (b.defeated) continue;
      const hpRatio = b.maxHp > 0 ? Math.max(0, Math.min(1, b.hp / b.maxHp)) : 1;
      b.maxHp = bossStats.maxHp;
      b.hp = Math.max(1, Math.min(bossStats.maxHp, Math.round(bossStats.maxHp * hpRatio)));
      b.atkMult = bossStats.atkMult;
    }

    const timers = getActiveGameConfig().worldTimers;
    const dayDurationSec = Math.max(15, timers.dayDurationSec);
    const nightDurationSec = Math.max(15, timers.nightDurationSec);
    if (this.isNight) {
      this.dayNightRemainingSec = Math.min(this.dayNightRemainingSec, nightDurationSec);
    } else {
      this.dayNightRemainingSec = Math.min(this.dayNightRemainingSec, dayDurationSec);
    }
    if (this.mode === 'PVP' && this.fog.active) {
      const maxPhaseSec = this.fog.shrinking
        ? this.fog.phase <= 3
          ? timers.pvpFogShrinkSec
          : timers.pvpFogLateShrinkSec
        : this.fog.phase === 1
        ? timers.pvpFogInitialWaitSec
        : this.fog.phase <= 3
        ? timers.pvpFogWaitSec
        : timers.pvpFogLateWaitSec;
      this.fog.phaseRemainingSec = Math.min(this.fog.phaseRemainingSec, Math.max(1, maxPhaseSec));
    }

    this.lastSyncedEnemyState.clear();
    this.lastSyncedBossState.clear();
    this.rosterDirty = true;
    this.lastDayNightBroadcastAt = 0;
    this.lastFogBroadcastAt = 0;
    if (this.room.started && !this.room.matchEnded) {
      this.broadcastSimTick(Date.now(), true);
    }
  }

  findNearestLivingPlayer(
    originX,
    originZ,
    {
      enforceArenaIsolation = false,
      observerInBossArena = false,
      arenaCenter = null,
      arenaRadius = null,
      respectBushStealth = false,
    } = {}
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
          const isoR = arenaRadius ? arenaRadius + 2.8 : SHRINE_WALL_RADIUS;
          const inArena = Math.hypot(px - arenaCenter[0], pz - arenaCenter[1]) <= isoR;
          if (inArena !== observerInBossArena) continue;
        } else {
          const inAnyActiveArena = this.bosses.some(
            (b) =>
              b.active &&
              !b.defeated &&
              Math.hypot(px - b.arenaCenter[0], pz - b.arenaCenter[1]) <=
                (b.arenaRadius || SHRINE_RADIUS) + 2.8
          );
          if (inAnyActiveArena !== observerInBossArena) continue;
        }
      }

      const d = Math.hypot(px - originX, pz - originZ);
      if (d < bestDist) {
        bestDist = d;
        best = { id: p.id, x: px, z: pz, vx: p.vx || 0, vz: p.vz || 0, dist: d };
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
    }

    // 0b. Expire ground drops that exceeded configured dropDespawnSec (checked once per second)
    if (this.tickCount % 20 === 0 && this.droppedItems.size > 0) {
      const despawnSec = Number(getActiveGameConfig().inventory?.dropDespawnSec ?? 120);
      if (despawnSec > 0) {
        const despawnMs = despawnSec * 1000;
        for (const [itemId, item] of this.droppedItems.entries()) {
          if (now - Number(item.createdAt ?? 0) >= despawnMs) {
            this.droppedItems.delete(itemId);
            this.cb.broadcastRoom(this.room, {
              type: 'GAME_EVENT',
              senderId: 'SERVER',
              event: 'LOOT_REMOVED',
              payload: { itemId },
            });
          }
        }
      }
    }

    // 0c. Smooth proximity-based mob level rescale for idle/patrolling mobs every 3 seconds
    if (this.tickCount % 60 === 0) {
      this.syncEnemiesToTotalPlayerLevel(false);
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

    // 3. Step All Monsters (20Hz authoritative)
    const anyBossActive = this.bosses.some((b) => b.active && !b.defeated);
    const tSec = now / 1000;
    for (let i = 0; i < this.enemies.length; i++) {
      try {
        this.stepEnemy(this.enemies[i], dt, now, tSec, anyBossActive);
      } catch (err) {
        console.error('[roomSim] stepEnemy error:', this.enemies[i]?.id, err);
      }
    }
    this.resolveEnemySeparation();

    // 4. Step All Bosses (20Hz authoritative)
    for (let i = 0; i < this.bosses.length; i++) {
      try {
        this.stepBoss(this.bosses[i], dt, now);
      } catch (err) {
        console.error('[roomSim] stepBoss error:', this.bosses[i]?.id, err);
      }
    }

    // 5. Broadcast ultra-compact 20Hz SIM_TICK packet!
    this.broadcastSimTick(now);
  }

  resolveEnemySeparation() {
    const list = this.enemies;
    const n = list.length;
    if (n < 2) return;
    const maxB = this.halfSize - 1.5;

    for (let i = 0; i < n; i++) {
      const a = list[i];
      if (!a || a.state === 'DEAD' || a._hibernated) continue;
      const rA = (a.kind === 'WOLF' ? 0.92 : a.kind === 'WISP' ? 0.78 : 0.72) * (a.isElite ? 1.22 : 1.0);

      for (let j = i + 1; j < n; j++) {
        const b = list[j];
        if (!b || b.state === 'DEAD' || b._hibernated) continue;
        const rB = (b.kind === 'WOLF' ? 0.92 : b.kind === 'WISP' ? 0.78 : 0.72) * (b.isElite ? 1.22 : 1.0);
        const minDist = rA + rB + 0.16;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const distSq = dx * dx + dz * dz;
        if (distSq >= minDist * minDist) continue;

        let nx;
        let nz;
        let overlap;
        if (distSq > 0.0001) {
          const d = Math.sqrt(distSq);
          nx = dx / d;
          nz = dz / d;
          overlap = minDist - d;
        } else {
          const ang = ((i * 137.508) % 360) * (Math.PI / 180);
          nx = Math.cos(ang);
          nz = Math.sin(ang);
          overlap = minDist;
        }
        const halfPush = overlap * 0.5;
        a.x = Math.max(-maxB, Math.min(maxB, a.x - nx * halfPush));
        a.z = Math.max(-maxB, Math.min(maxB, a.z - nz * halfPush));
        b.x = Math.max(-maxB, Math.min(maxB, b.x + nx * halfPush));
        b.z = Math.max(-maxB, Math.min(maxB, b.z + nz * halfPush));
      }

      // Also keep minions from overlapping inside a living Boss's body
      if (a.isMinion) {
        for (let k = 0; k < this.bosses.length; k++) {
          const boss = this.bosses[k];
          if (!boss.active || boss.defeated) continue;
          const dx = a.x - boss.x;
          const dz = a.z - boss.z;
          const minBossDist = rA + 2.1;
          const dSq = dx * dx + dz * dz;
          if (dSq < minBossDist * minBossDist && dSq > 0.0001) {
            const d = Math.sqrt(dSq);
            a.x = boss.x + (dx / d) * minBossDist;
            a.z = boss.z + (dz / d) * minBossDist;
          }
        }
      }
    }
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
          const targetLv = this.getTargetEnemyLevelAt(e.spawnX, e.spawnZ);
          const scaled = computeScaledEnemyStats(e.kind, targetLv, this.diff);
          e.level = scaled.level;
          e.maxHp = scaled.maxHp;
          e.hp = scaled.maxHp;
          e.attack = scaled.attack;
          e.defense = scaled.defense;
          e.expReward = scaled.expReward;
          if (e.damageByPlayer) e.damageByPlayer.clear();
          else e.damageByPlayer = new Map();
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
    const minionBoss = e.isMinion
      ? this.bosses.find((b) => b.id === e.arenaId) || this.bosses[0]
      : null;
    const minionArenaCenter = minionBoss?.arenaCenter || null;

    const nearest = this.findNearestLivingPlayer(e.x, e.z, {
      enforceArenaIsolation: e.isMinion ? true : anyBossActive,
      observerInBossArena: Boolean(e.isMinion),
      arenaCenter: minionArenaCenter,
      arenaRadius: minionBoss?.arenaRadius || null,
      respectBushStealth: true,
    });

    const isProvoked = now < (e.provokedUntil || 0);

    // Server Open World CPU Optimization: hibernate wild mobs ONLY when physically > 58m from ALL living players
    // (ignoring bush stealth so nearby monsters drop aggro & keep patrolling when a player hides in a bush!)
    if (!e.isMinion && e.state !== 'HURT' && !isProvoked) {
      const rawNearest =
        nearest ?? this.findNearestLivingPlayer(e.x, e.z, { respectBushStealth: false });
      if (!rawNearest || rawNearest.dist > 58) {
        e._hibernated = true;
        e.vx = 0;
        e.vz = 0;
        return;
      }
    }
    e._hibernated = false;

    const hasTarget = Boolean(nearest);
    const distToPlayer = nearest ? Math.max(0.001, nearest.dist) : 999;
    const dirX = nearest ? (nearest.x - e.x) / distToPlayer : 0;
    const dirZ = nearest ? (nearest.z - e.z) / distToPlayer : 1;

    e.stateTimer += dt;
    let targetVx = 0;
    let targetVz = 0;
    let accelLambda = 11;
    const effectiveLeash = isProvoked ? Math.max(tpl.aggroRange * 1.9, 44) : tpl.aggroRange * 1.9;

    switch (e.state) {
      case 'PATROL': {
        if (hasTarget && (distToPlayer < tpl.aggroRange || e.isMinion || isProvoked)) {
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
        if (!hasTarget || (!e.isMinion && distToPlayer > effectiveLeash)) {
          e.state = 'PATROL';
          e.stateTimer = 0;
          e.provokedUntil = 0;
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
        // Lock yaw & movement once TELEGRAPH begins
        accelLambda = 24;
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
      const mWallR = (minionBoss?.wallRadius || SHRINE_WALL_RADIUS) - 1.1;
      const adx = e.x - minionArenaCenter[0];
      const adz = e.z - minionArenaCenter[1];
      const aDist = Math.hypot(adx, adz);
      if (aDist > mWallR && aDist > 0.001) {
        e.x = minionArenaCenter[0] + (adx / aDist) * mWallR;
        e.z = minionArenaCenter[1] + (adz / aDist) * mWallR;
      }
    } else {
      for (let i = 0; i < this.bosses.length; i++) {
        const b = this.bosses[i];
        if (!b.active || b.defeated) continue;
        const bWallR = (b.wallRadius || SHRINE_WALL_RADIUS) + 0.6;
        const adx = e.x - b.arenaCenter[0];
        const adz = e.z - b.arenaCenter[1];
        const aDist = Math.hypot(adx, adz);
        if (aDist < bWallR && aDist > 0.001) {
          e.x = b.arenaCenter[0] + (adx / aDist) * bWallR;
          e.z = b.arenaCenter[1] + (adz / aDist) * bWallR;
        }
      }
    }

    // Enforce habitat water rules on Server 20Hz simulation (LAND blocked by water, WATER locked in water & blocked from bridges, AMPHIBIOUS swims)
    if (!e.isMinion && this.worldRegions) {
      const cDef = this.getCreatureDefById(e.creatureId);
      const habitat = cDef?.ai?.habitat || e.habitat || 'LAND';
      const habRes = constrainCreatureToHabitat(
        e.x,
        e.z,
        e.prevX ?? e.spawnX,
        e.prevZ ?? e.spawnZ,
        habitat,
        this.worldRegions,
        this.cachedRiverPolylines,
        this.cachedBridges
      );
      e.x = habRes.x;
      e.z = habRes.z;
      if (habRes.clamped) {
        const nx = habRes.normalX || 0;
        const nz = habRes.normalZ || 0;
        if (nx * nx + nz * nz > 0.01) {
          const vn = (e.vx || 0) * nx + (e.vz || 0) * nz;
          if (vn < 0) {
            e.vx = (e.vx || 0) - vn * nx;
            e.vz = (e.vz || 0) - vn * nz;
          }
        } else {
          e.vx = 0;
          e.vz = 0;
        }
      }
      e.prevX = e.x;
      e.prevZ = e.z;
      e.isSwimming = habRes.isSwimming;
    }
  }

  stepBoss(b, dt, now) {
    if (b.defeated) return;
    const bossArenaRadius = b.arenaRadius || SHRINE_RADIUS;
    const bossWallRadius = Math.max(bossArenaRadius, b.wallRadius || SHRINE_WALL_RADIUS);

    // Auto-activate Boss when ANY living player steps inside its Spirit Shrine!
    if (!b.active) {
      for (const p of this.room.players.values()) {
        if (!p.alive || p.hp <= 0 || p.playerState === 'DEAD' || p.isDowned || p.playerState === 'DOWNED') continue;
        const px = typeof p.x === 'number' ? p.x : 0;
        const pz = typeof p.z === 'number' ? p.z : 29;
        if (Math.hypot(px - b.arenaCenter[0], pz - b.arenaCenter[1]) < bossArenaRadius - 0.8) {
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
      arenaRadius: bossArenaRadius,
      respectBushStealth: true,
    });

    if (!nearest) {
      b.vx = damp(b.vx, 0, 8, dt);
      b.vz = damp(b.vz, 0, 8, dt);
      b.state = 'IDLE';
      b.skill = 'NONE';
      b.aiPhase = 'CHASE';
      b.timer = 0;
      b.dashState = null;
      b.mireTargets = [];
      if (b.activeTelegraphPlan) {
        b.activeTelegraphPlan = null;
        this.cb.broadcastRoom(this.room, {
          type: 'GAME_EVENT',
          senderId: 'SERVER',
          event: 'BOSS_TELEGRAPH_CLEAR',
          payload: { bossId: b.id },
        });
      }

      // Check if ANY downed player is still inside the boss arena waiting for revive
      let anyDownedInArena = false;
      for (const p of this.room.players.values()) {
        const pDowned = Boolean(p.isDowned || p.playerState === 'DOWNED');
        if (!pDowned) continue;
        const px = typeof p.x === 'number' ? p.x : 0;
        const pz = typeof p.z === 'number' ? p.z : 29;
        if (Math.hypot(px - b.arenaCenter[0], pz - b.arenaCenter[1]) <= bossWallRadius + 1.5) {
          anyDownedInArena = true;
          break;
        }
      }

      if (!anyDownedInArena) {
        if (!b.emptyArenaSince) {
          b.emptyArenaSince = now;
        } else if (now - b.emptyArenaSince >= 1500) {
          this.resetBoss(b);
        }
      } else {
        b.emptyArenaSince = 0;
      }
      return;
    }

    b.emptyArenaSince = 0;

    const dist = Math.max(0.001, nearest.dist);
    const dirX = (nearest.x - b.x) / dist;
    const dirZ = (nearest.z - b.z) / dist;

    const creatureList = getActiveCreatureAssets();
    const bossAsset =
      creatureList.find((c) => c.category === 'BOSS' && (c.id === b.creatureId || c.slug === b.creatureId)) ||
      creatureList.find((c) => c.category === 'BOSS') ||
      null;
    const skillDefsMap = getBossSkillDefsMap(bossAsset);

    // Multi-Phase resolution (2-4 phases)
    const hpRatio = b.maxHp > 0 ? b.hp / b.maxHp : 1;
    const { active: activePhaseCfg } = resolveBossPhase(
      hpRatio,
      bossAsset?.skills?.phases,
      bossAsset?.skills?.phase2HpThreshold ?? 0.5,
      bossAsset?.skills?.phase2AtkMult ?? 1.28,
      bossAsset?.skills?.phase2SpeedMult ?? 1.22
    );
    let pendingOnEnterSkillId = '';
    if (activePhaseCfg.phase > b.phase) {
      b.phase = activePhaseCfg.phase;
      if (!b.enteredPhases) b.enteredPhases = new Set([1]);
      if (!b.enteredPhases.has(activePhaseCfg.phase)) {
        b.enteredPhases.add(activePhaseCfg.phase);
        if (activePhaseCfg.onEnterSkillId) {
          pendingOnEnterSkillId = activePhaseCfg.onEnterSkillId;
        }
      }
    }

    if (b.phase >= 2 && !b.summonedMinions && !bossAsset?.skills?.phases?.some((p) => p.onEnterSkillId)) {
      b.summonedMinions = true;
      this.summonBossMinions(b);
    }

    const phaseAtkMult = activePhaseCfg.atkMult || (b.phase >= 2 ? 1.25 : 1.0);
    const speedFactor = (activePhaseCfg.speedMult || (b.phase >= 2 ? 1.25 : 1.0)) * b.speedMult;
    b.timer += dt * speedFactor;

    let targetVx = 0;
    let targetVz = 0;

    // Active DASH_CHARGE movement phase (locked facing along dash vector)
    if (b.dashState) {
      const ds = b.dashState;
      const dashDx = ds.endX - ds.startX;
      const dashDz = ds.endZ - ds.startZ;
      if (dashDx * dashDx + dashDz * dashDz > 0.001) {
        b.yaw = Math.atan2(dashDx, dashDz);
      }
      ds.elapsed += dt;
      const frac = Math.min(1, ds.elapsed / Math.max(0.08, ds.durationSec));
      b.x = ds.startX + (ds.endX - ds.startX) * frac;
      b.z = ds.startZ + (ds.endZ - ds.startZ) * frac;
      b.vx = (ds.endX - ds.startX) / Math.max(0.08, ds.durationSec);
      b.vz = (ds.endZ - ds.startZ) / Math.max(0.08, ds.durationSec);

      // Hit players intersecting dash lane once per charge
      for (const p of this.room.players.values()) {
        if (!p.alive || p.hp <= 0 || p.playerState === 'DEAD' || ds.hitPlayers.has(p.id)) continue;
        const px = typeof p.x === 'number' ? p.x : 0;
        const pz = typeof p.z === 'number' ? p.z : 0;
        if (Math.hypot(px - b.arenaCenter[0], pz - b.arenaCenter[1]) > bossWallRadius + 1.5) continue;
        if (isPointInDashLane(px, pz, ds.startX, ds.startZ, b.x, b.z, ds.halfWidth)) {
          ds.hitPlayers.add(p.id);
          this.cb.broadcastRoom(this.room, {
            type: 'GAME_EVENT',
            senderId: 'SERVER',
            event: 'DAMAGE_PLAYER_AOE',
            payload: {
              x: r2(px),
              z: r2(pz),
              radius: 1.8,
              damage: ds.damage,
              fromBossArena: true,
              arenaId: b.id,
              sourceLabel: ds.sourceLabel,
            },
          });
        }
      }

      if (frac >= 1) {
        b.dashState = null;
        b.vx = 0;
        b.vz = 0;
      }
      return;
    }

    if (b.aiPhase === 'CHASE') {
      b.yaw = Math.atan2(dirX, dirZ);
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
      if (b.timer >= 1.55 || pendingOnEnterSkillId) {
        b.timer = 0;
        b.strafeDir = Math.random() < 0.5 ? -strafeDir : strafeDir;
        b.aiPhase = 'TELEGRAPH';
        b.state = 'TELEGRAPH';

        let picked = null;
        if (pendingOnEnterSkillId && skillDefsMap.has(pendingOnEnterSkillId)) {
          picked = {
            def: skillDefsMap.get(pendingOnEnterSkillId),
            slot:
              (bossAsset?.skills?.skillSlots || []).find((s) => s.skillId === pendingOnEnterSkillId) || null,
          };
        } else {
          picked = selectNextBossSkill({
            skillSlots: bossAsset?.skills?.skillSlots,
            legacyEnabledSkills: bossAsset?.skills?.enabledSkills || [
              'GROUND_SLAM',
              'BOULDER_THROW',
              'RING_OF_BLIGHT',
              'MIRE_SPIT',
            ],
            skillDefsMap,
            phase: b.phase,
            targetDist: dist,
            nowMs: now,
            cooldownReadyAt: b.cooldownReadyAt || {},
          });
        }

        const plan = buildTelegraphPlan({
          skillDef: picked.def,
          slot: picked.slot,
          bossPos: [b.x, b.z],
          targetPos: [nearest.x, nearest.z],
          targetVel: [nearest.vx || 0, nearest.vz || 0],
          arenaCenter: b.arenaCenter,
          arenaRadius: bossAsset?.skills?.defaultArenaRadius || bossArenaRadius,
          phase: b.phase,
        });

        b.activeSkillDef = picked.def;
        b.activeSkillSlot = picked.slot;
        b.activeTelegraphPlan = plan;
        b.recoveryDur = plan.recoverySec || 1.0;
        b.yaw = Number.isFinite(plan.yaw) ? plan.yaw : Math.atan2(dirX, dirZ);

        // Legacy compatibility fields for compact 20Hz tuple
        b.skill =
          picked.def.deliveryType === 'AOE_CIRCLE'
            ? 'GROUND_SLAM'
            : picked.def.deliveryType === 'PARABOLIC_HAZARD'
              ? 'MIRE_SPIT'
              : picked.def.deliveryType === 'PROJECTILE_RING'
                ? 'RING_OF_BLIGHT'
                : 'BOULDER_THROW';
        b.slamTargetX = plan.targets[0]?.[0] ?? nearest.x;
        b.slamTargetZ = plan.targets[0]?.[2] ?? nearest.z;
        b.telegraphRadius = plan.radius;
        b.mireTargets = plan.targets.length > 1 ? plan.targets : [];

        // Broadcast full dynamic 3D telegraph plan once on cast start (0 bytes per tick!)
        this.cb.broadcastRoom(this.room, {
          type: 'GAME_EVENT',
          senderId: 'SERVER',
          event: 'BOSS_TELEGRAPH',
          payload: {
            bossId: b.id,
            plan,
            startedAtMs: now,
          },
        });
      }
    } else if (b.aiPhase === 'TELEGRAPH') {
      const telegraphDur = b.activeTelegraphPlan?.telegraphSec ?? 0.85;
      if (b.timer >= telegraphDur) {
        b.timer = 0;
        b.aiPhase = 'COOLDOWN';
        b.state = 'ATTACK';
        this.executeBossSkill(b, phaseAtkMult, speedFactor, now);
        b.skill = 'NONE';
        b.mireTargets = [];
        b.activeTelegraphPlan = null;
        this.cb.broadcastRoom(this.room, {
          type: 'GAME_EVENT',
          senderId: 'SERVER',
          event: 'BOSS_TELEGRAPH_CLEAR',
          payload: { bossId: b.id },
        });
      }
    } else {
      b.state = 'IDLE';
      const recDur = b.recoveryDur || (b.phase >= 2 ? 0.9 : 1.25);
      if (b.timer >= recDur) {
        b.timer = 0;
        b.aiPhase = 'CHASE';
      }
    }

    const bossAccel = b.aiPhase === 'CHASE' ? 8.5 : 22;
    b.vx = damp(b.vx, targetVx, bossAccel, dt);
    b.vz = damp(b.vz, targetVz, bossAccel, dt);
    b.x += b.vx * dt;
    b.z += b.vz * dt;

    // Keep Boss inside its circular Spirit Shrine
    const sdx = b.x - b.arenaCenter[0];
    const sdz = b.z - b.arenaCenter[1];
    const sDist = Math.hypot(sdx, sdz);
    const maxR = bossArenaRadius - 1.5;
    if (sDist > maxR && sDist > 0.001) {
      b.x = b.arenaCenter[0] + (sdx / sDist) * maxR;
      b.z = b.arenaCenter[1] + (sdz / sDist) * maxR;
    }
  }

  executeBossSkill(b, phaseAtkMult, speedFactor, now) {
    const skillDef = b.activeSkillDef;
    const plan = b.activeTelegraphPlan;
    if (!skillDef || !plan) return;

    const bossArenaRadius = b.arenaRadius || SHRINE_RADIUS;
    const bossWallRadius = Math.max(bossArenaRadius, b.wallRadius || SHRINE_WALL_RADIUS);
    const baseBossAtk = Math.round(24 * (b.atkMult || 1.0) * (phaseAtkMult || 1.0));
    const exec = resolveSkillExecution({
      skillDef,
      slot: b.activeSkillSlot,
      telegraphPlan: plan,
      bossPos: [b.x, b.z],
      bossAttack: baseBossAtk,
      phase: b.phase,
      speedFactor,
      arenaCenter: b.arenaCenter,
      arenaRadius: bossArenaRadius,
      bossName: b.name || 'Boss',
    });

    if (!b.cooldownReadyAt) b.cooldownReadyAt = {};
    b.cooldownReadyAt[skillDef.id] = now + Math.round((exec.cooldownSec * 1000) / Math.max(0.5, b.speedMult || 1));

    // 1. Ring VFX
    for (const ring of exec.rings) {
      this.cb.broadcastRoom(this.room, {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'RING_VFX',
        payload: ring,
      });
    }

    // 2. AOE_CIRCLE impacts
    for (const aoe of exec.aoeCircles) {
      this.cb.broadcastRoom(this.room, {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'DAMAGE_PLAYER_AOE',
        payload: {
          x: aoe.x,
          z: aoe.z,
          radius: aoe.radius,
          damage: aoe.damage,
          fromBossArena: true,
          arenaId: b.id,
          sourceLabel: aoe.sourceLabel,
        },
      });
    }

    // 3. CONE_CLEAVE impacts
    for (const cone of exec.coneHits) {
      for (const p of this.room.players.values()) {
        if (!p.alive || p.hp <= 0 || p.playerState === 'DEAD') continue;
        const px = typeof p.x === 'number' ? p.x : 0;
        const pz = typeof p.z === 'number' ? p.z : 0;
        if (Math.hypot(px - b.arenaCenter[0], pz - b.arenaCenter[1]) > bossWallRadius + 1.5) continue;
        if (isPointInCone(px, pz, cone.originX, cone.originZ, cone.yaw, cone.radius, cone.angleDeg)) {
          this.cb.broadcastRoom(this.room, {
            type: 'GAME_EVENT',
            senderId: 'SERVER',
            event: 'DAMAGE_PLAYER_AOE',
            payload: {
              x: r2(px),
              z: r2(pz),
              radius: 1.6,
              damage: cone.damage,
              fromBossArena: true,
              arenaId: b.id,
              sourceLabel: cone.sourceLabel,
            },
          });
        }
      }
    }

    // 4. DASH_CHARGE start
    if (exec.dashCharges.length > 0) {
      const dc = exec.dashCharges[0];
      b.dashState = {
        ...dc,
        elapsed: 0,
        hitPlayers: new Set(),
      };
    }

    // 5. Projectiles (FAN, RING, PARABOLIC)
    for (const proj of exec.projectiles) {
      this.cb.broadcastRoom(this.room, {
        type: 'GAME_EVENT',
        senderId: 'SERVER',
        event: 'SPAWN_PROJECTILE',
        payload: {
          projectile: {
            ...proj,
            cosmeticOnly: proj.arcDurationMs ? true : undefined,
          },
        },
      });
    }

    // 6. Ground Hazards (SLOW_MUD / POISON / BURN)
    for (const hz of exec.hazards) {
      setTimeout(() => {
        if (!this.room.started || this.room.matchEnded) return;
        const sc = Number(Math.max(0.7, hz.radius / 1.35).toFixed(2));
        this.cb.broadcastRoom(this.room, {
          type: 'GAME_EVENT',
          senderId: 'SERVER',
          event: 'SPAWN_BOSS_MUD',
          payload: {
            id: uid('bmud'),
            x: hz.x,
            y: hz.y,
            z: hz.z,
            scale: sc,
            rotationY: Number((Math.random() * Math.PI * 2).toFixed(2)),
            radius: hz.radius,
            durationMs: hz.durationMs,
            hazardKind: hz.kind,
            slowFactor: hz.slowFactor,
            dps: hz.dps,
          },
        });
      }, hz.delayMs || 0);
    }

    // 7. Summon Minions
    if (exec.summons.length > 0) {
      this.summonBossMinions(b);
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
      this.enemies.push({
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
      });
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

  resetBoss(b) {
    if (!b || b.defeated) return;
    b.active = false;
    b.hp = b.maxHp;
    b.phase = 1;
    b.x = b.arenaCenter[0];
    b.z = b.arenaCenter[1] - 2.5;
    b.vx = 0;
    b.vz = 0;
    b.kbX = 0;
    b.kbZ = 0;
    b.yaw = 0;
    b.state = 'IDLE';
    b.aiPhase = 'CHASE';
    b.timer = 0;
    b.skill = 'NONE';
    b.skillIndex = 0;
    b.slamTargetX = b.arenaCenter[0];
    b.slamTargetZ = b.arenaCenter[1];
    b.mireTargets = [];
    b.mireSpitReadyAt = 0;
    b.hurtUntil = 0;
    b.burnUntil = 0;
    b.lastBurnTickAt = 0;
    b.summonedMinions = false;
    b.cooldownReadyAt = {};
    b.activeSkillDef = null;
    b.activeSkillSlot = null;
    b.activeTelegraphPlan = null;
    b.dashState = null;
    b.enteredPhases = new Set([1]);
    b.emptyArenaSince = 0;
    if (b.damageByPlayer) b.damageByPlayer.clear();
    this.lastSyncedBossState.delete(b.id);

    // Despawn any living minions summoned by this boss
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.isMinion && e.arenaId === b.id && e.state !== 'DEAD') {
        e.state = 'DEAD';
        e.hp = 0;
        e.vx = 0;
        e.vz = 0;
        e.respawnAt = 0;
        this.lastSyncedEnemyState.delete(e.id);
        this.cb.broadcastRoom(this.room, {
          type: 'GAME_EVENT',
          senderId: 'SERVER',
          event: 'ENEMY_HP_SYNC',
          payload: { enemyId: e.id, hp: 0, maxHp: e.maxHp, state: 'DEAD', isHurt: false },
        });
      }
    }

    this.cb.broadcastRoom(this.room, {
      type: 'GAME_EVENT',
      senderId: 'SERVER',
      event: 'BOSS_TELEGRAPH_CLEAR',
      payload: { bossId: b.id },
    });
    this.cb.broadcastRoom(this.room, {
      type: 'GAME_EVENT',
      senderId: 'SERVER',
      event: 'BOSS_MUD_CLEAR',
      payload: {
        bossId: b.id,
        arenaCenter: b.arenaCenter,
        arenaRadius: b.wallRadius || SHRINE_WALL_RADIUS,
      },
    });
    this.cb.broadcastRoom(this.room, {
      type: 'GAME_EVENT',
      senderId: 'SERVER',
      event: 'BOSS_HP_SYNC',
      payload: {
        bossId: b.id,
        hp: b.hp,
        maxHp: b.maxHp,
        active: false,
        defeated: false,
        phase: 1,
        isHurt: false,
        shrineLit: this.shrineLit,
        reset: true,
      },
    });
  }

  applyEnemyDamage(enemyId, damage, isCrit, knockbackDir, knockbackStrength, attackerId) {
    const e = this.enemies.find((entry) => entry.id === enemyId);
    if (!e || e.state === 'DEAD') return;
    const dmg = Math.max(1, Math.round(Number(damage || 10)));
    const actualDmg = Math.min(e.hp, dmg);
    const now = Date.now();
    e._hibernated = false;
    this.lastSyncedEnemyState.delete(e.id);
    if (attackerId && actualDmg > 0) {
      if (!e.damageByPlayer) e.damageByPlayer = new Map();
      e.damageByPlayer.set(attackerId, (e.damageByPlayer.get(attackerId) || 0) + actualDmg);
    }
    e.hp = Math.max(0, e.hp - dmg);
    e.hurtUntil = now + 160;
    if (e.hp > 0) {
      e.provokedUntil = Math.max(e.provokedUntil || 0, now + 12000);
      e.provokedByPlayerId = attackerId || null;
      if (e.state === 'PATROL') {
        e.state = 'CHASE';
        e.stateTimer = 0;
      }
    }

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
        // Contribution-based individual EXP: only players who damaged this monster earn EXP!
        const contribs = e.damageByPlayer ? Array.from(e.damageByPlayer.entries()) : [];
        let totalDmg = 0;
        for (let i = 0; i < contribs.length; i++) totalDmg += contribs[i][1];

        if (contribs.length <= 1) {
          const solePid = contribs.length === 1 ? contribs[0][0] : attackerId;
          if (solePid && this.room.players.has(solePid)) {
            this.cb.sendToPlayer(this.room, solePid, {
              type: 'GAME_EVENT',
              senderId: 'SERVER',
              event: 'PARTY_EXP',
              payload: { amount: e.expReward },
            });
          }
        } else if (totalDmg > 0) {
          // 115% synergy pool split proportionally by damage dealt (min 15% floor if >= 10% dmg)
          const pool = Math.round(e.expReward * 1.15);
          for (let i = 0; i < contribs.length; i++) {
            const [pid, dealt] = contribs[i];
            if (!this.room.players.has(pid) || dealt <= 0) continue;
            const share = dealt / totalDmg;
            const minFloor = share >= 0.1 ? Math.round(e.expReward * 0.15) : 1;
            const granted = Math.max(minFloor, Math.min(e.expReward, Math.round(pool * share)));
            this.cb.sendToPlayer(this.room, pid, {
              type: 'GAME_EVENT',
              senderId: 'SERVER',
              event: 'PARTY_EXP',
              payload: { amount: granted },
            });
          }
        }
        if (e.damageByPlayer) e.damageByPlayer.clear();
      } else if (attackerId) {
        this.cb.sendToPlayer(this.room, attackerId, {
          type: 'GAME_EVENT',
          senderId: 'SERVER',
          event: 'PARTY_EXP',
          payload: { amount: e.expReward },
        });
      }

      // Authoritative Loot Spawn
      this.spawnLootAt(e.x, e.z, false, e.creatureId, e.kind);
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
    if (!b || b.defeated) return;
    // Auto-activate Boss if hit before auto-activation triggered (prevents client optimistic 1 HP softlock!)
    if (!b.active) {
      this.activateBoss(b.id);
    }
    this.lastSyncedBossState.delete(b.id);
    const dmg = Math.max(1, Math.round(Number(damage || 10)));
    const actualDmg = Math.min(b.hp, dmg);
    const now = Date.now();
    if (attackerId && actualDmg > 0) {
      if (!b.damageByPlayer) b.damageByPlayer = new Map();
      b.damageByPlayer.set(attackerId, (b.damageByPlayer.get(attackerId) || 0) + actualDmg);
    }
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
      const bossExpReward = Math.round(220 * (this.diff?.rewardMult ?? 1));
      if (this.mode === 'COOP') {
        const bContribs = b.damageByPlayer ? Array.from(b.damageByPlayer.entries()) : [];
        let bTotalDmg = 0;
        for (let i = 0; i < bContribs.length; i++) bTotalDmg += bContribs[i][1];
        if (bContribs.length <= 1) {
          const solePid = bContribs.length === 1 ? bContribs[0][0] : attackerId;
          if (solePid && this.room.players.has(solePid)) {
            this.cb.sendToPlayer(this.room, solePid, {
              type: 'GAME_EVENT',
              senderId: 'SERVER',
              event: 'PARTY_EXP',
              payload: { amount: bossExpReward },
            });
          }
        } else if (bTotalDmg > 0) {
          const pool = Math.round(bossExpReward * 1.25);
          for (let i = 0; i < bContribs.length; i++) {
            const [pid, dealt] = bContribs[i];
            if (!this.room.players.has(pid) || dealt <= 0) continue;
            const share = dealt / bTotalDmg;
            const granted = Math.max(
              Math.round(bossExpReward * 0.4),
              Math.min(bossExpReward, Math.round(pool * share))
            );
            this.cb.sendToPlayer(this.room, pid, {
              type: 'GAME_EVENT',
              senderId: 'SERVER',
              event: 'PARTY_EXP',
              payload: { amount: granted },
            });
          }
        }
        if (b.damageByPlayer) b.damageByPlayer.clear();
      } else if (attackerId) {
        this.cb.sendToPlayer(this.room, attackerId, {
          type: 'GAME_EVENT',
          senderId: 'SERVER',
          event: 'PARTY_EXP',
          payload: { amount: bossExpReward },
        });
      }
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
      this.spawnLootAt(b.x, b.z, true, b.creatureId || 'builtin_forest_guardian', 'BOSS');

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

  spawnLootAt(x, z, isBoss = false, creatureId = null, enemyKind = 'SLIME') {
    const created = [];
    const rewardMult = this.diff?.rewardMult ?? 1;
    const origin = [r2(x), isBoss ? 0.8 : 0.5, r2(z)];
    const now = Date.now();
    // If killed in water, automatically land loot on the nearest dry bank so players can always pick it up!
    const baseLand = this.worldRegions
      ? resolveDryShoreLootPosition(
          x,
          z,
          this.worldRegions,
          this.cachedRiverPolylines,
          this.cachedBridges
        )
      : [x, 0, z];
    const scatter = (rad) => {
      const sx = baseLand[0] + (Math.random() - 0.5) * rad * 2;
      const sz = baseLand[2] + (Math.random() - 0.5) * rad * 2;
      const dry = this.worldRegions
        ? resolveDryShoreLootPosition(
            sx,
            sz,
            this.worldRegions,
            this.cachedRiverPolylines,
            this.cachedBridges,
            baseLand[0],
            baseLand[2]
          )
        : [sx, 0, sz];
      return [r2(dry[0]), 0, r2(dry[2])];
    };

    const rarityRank = { COMMON: 1, RARE: 2, EPIC: 3, LEGENDARY: 4 };
    const buildWeaponFromItem = (itemDef) => {
      const wType =
        itemDef.weaponClass === 'BOW'
          ? 'BOW'
          : itemDef.weaponClass === 'GREATSWORD'
            ? 'GREATSWORD'
            : 'SWORD';
      const maxDur = Math.max(10, Math.round(itemDef.stats?.maxDurability ?? 80));
      return {
        id: `${itemDef.id}-${now}-${Math.floor(Math.random() * 10000)}`,
        itemDefId: itemDef.id,
        name: itemDef.name?.vi || itemDef.name?.en || itemDef.id,
        type: wType,
        rarity: itemDef.rarity || 'COMMON',
        damageBonus: itemDef.stats?.damageBonus ?? 10,
        attackSpeedMultiplier: itemDef.stats?.attackSpeedMultiplier ?? 1.0,
        critChanceBonus: itemDef.stats?.critChanceBonus ?? 0,
        range: itemDef.stats?.range ?? (wType === 'BOW' ? 14 : 2.2),
        colorHex: itemDef.colorHex || '#f59e0b',
        modelUrl: itemDef.modelUrl || itemDef.defaultModelPath || undefined,
        iconUrl: itemDef.iconUrl ?? null,
        hasDurability: itemDef.stats?.hasDurability !== false,
        currentDurability: maxDur,
        maxDurability: maxDur,
        durabilityLossPerHit: itemDef.stats?.durabilityLossPerHit ?? 1,
      };
    };
    const rollServerCatalogWeapon = (minRarity = 'COMMON') => {
      const catalog = getActiveItemCatalog();
      const weapons = (catalog?.items || []).filter((it) => it.itemType === 'WEAPON');
      if (weapons.length === 0) return null;
      const minR = rarityRank[minRarity] || 1;
      let eligible = weapons.filter((it) => (rarityRank[it.rarity] || 1) >= minR);
      if (eligible.length === 0) {
        const maxR = Math.max(...weapons.map((it) => rarityRank[it.rarity] || 1));
        eligible = weapons.filter((it) => (rarityRank[it.rarity] || 1) >= maxR);
      }
      const picked = eligible[Math.floor(Math.random() * eligible.length)];
      return picked ? buildWeaponFromItem(picked) : null;
    };

    const resolvedId =
      creatureId ||
      (isBoss
        ? 'builtin_forest_guardian'
        : enemyKind === 'WOLF'
          ? 'builtin_blight_wolf'
          : enemyKind === 'WISP'
            ? 'builtin_stone_wisp'
            : 'builtin_shadow_slime');
    const creatureList = getActiveCreatureAssets() || [];
    const creatureDef = creatureList.find((c) => c.id === resolvedId);
    const lootDrops = creatureDef?.rewards?.lootDrops;

    if (Array.isArray(lootDrops) && lootDrops.length > 0) {
      for (const drop of lootDrops) {
        if (Math.random() > Number(drop.dropChance ?? 0.5)) continue;
        const minQ = Math.max(1, Math.round(Number(drop.minQty ?? 1)));
        const maxQ = Math.max(minQ, Math.round(Number(drop.maxQty ?? minQ)));
        const qty = minQ >= maxQ ? minQ : minQ + Math.floor(Math.random() * (maxQ - minQ + 1));
        const itemDef = getActiveItemById(drop.itemId);
        if (itemDef?.itemType === 'WEAPON') {
          const w = {
            id: uid('weapon'),
            type: 'WEAPON',
            spawnOrigin: origin,
            position: scatter(1.4),
            weapon: buildWeaponFromItem(itemDef),
            createdAt: now,
          };
          this.droppedItems.set(w.id, w);
          created.push(w);
        } else {
          const dropType =
            itemDef?.itemType === 'MANA_STONE'
              ? 'MANA_STONE'
              : itemDef?.itemType === 'CONSUMABLE_HP'
                ? 'POTION'
                : 'ITEM';
          const it = {
            id: uid(dropType === 'MANA_STONE' ? 'manastone' : 'item'),
            type: dropType,
            itemId: drop.itemId,
            amount: qty,
            modelUrl: itemDef?.modelUrl || itemDef?.defaultModelPath || undefined,
            colorHex: itemDef?.colorHex || '#c084fc',
            spawnOrigin: origin,
            position: scatter(1.3),
            createdAt: now,
          };
          this.droppedItems.set(it.id, it);
          created.push(it);
        }
      }
    } else {
      const fallbackStoneId = isBoss
        ? 'mana_stone_ancient'
        : enemyKind === 'WOLF'
          ? 'mana_stone_ember'
          : enemyKind === 'WISP'
            ? 'mana_stone_forest'
            : 'mana_stone_fragment';
      const stoneDef = getActiveItemById(fallbackStoneId);
      const stoneItem = {
        id: uid('manastone'),
        type: 'MANA_STONE',
        itemId: fallbackStoneId,
        amount: Math.max(1, Math.round((isBoss ? 3 : 1 + Math.floor(Math.random() * 2)) * rewardMult)),
        modelUrl: stoneDef?.modelUrl || stoneDef?.defaultModelPath || undefined,
        colorHex: stoneDef?.colorHex || '#a855f7',
        spawnOrigin: origin,
        position: scatter(1.2),
        createdAt: now,
      };
      this.droppedItems.set(stoneItem.id, stoneItem);
      created.push(stoneItem);
    }

    const alreadyHasWeapon = created.some((it) => it.type === 'WEAPON');
    if (isBoss) {
      if (!alreadyHasWeapon) {
        const bossWeapon = rollServerCatalogWeapon(creatureDef?.rewards?.minWeaponRarity || 'LEGENDARY');
        if (bossWeapon) {
          const leg = {
            id: uid('weapon'),
            type: 'WEAPON',
            spawnOrigin: origin,
            position: [r2(x + 1.4), 0, r2(z)],
            weapon: bossWeapon,
            createdAt: now,
          };
          this.droppedItems.set(leg.id, leg);
          created.push(leg);
        }
      }
      if (!created.some((it) => it.type === 'POTION')) {
        const potDef = getActiveItemById('item_health_potion');
        const bossPot = {
          id: uid('potion'),
          type: 'POTION',
          itemId: potDef?.id || 'item_health_potion',
          modelUrl: potDef?.modelUrl || potDef?.defaultModelPath || undefined,
          colorHex: potDef?.colorHex || '#ef4444',
          spawnOrigin: origin,
          position: [r2(x - 1.4), 0, r2(z + 0.6)],
          amount: 2,
          createdAt: now,
        };
        this.droppedItems.set(bossPot.id, bossPot);
        created.push(bossPot);
      }
    } else if (!alreadyHasWeapon) {
      const weaponChance = this.mode === 'PVP' ? 0.36 : Number(creatureDef?.rewards?.weaponDropChance ?? 0.2);
      if (Math.random() < weaponChance) {
        const wData = rollServerCatalogWeapon(creatureDef?.rewards?.minWeaponRarity || 'COMMON');
        if (wData) {
          const w = {
            id: uid('weapon'),
            type: 'WEAPON',
            spawnOrigin: origin,
            position: scatter(1.4),
            weapon: wData,
            createdAt: now,
          };
          this.droppedItems.set(w.id, w);
          created.push(w);
        }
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

  registerDroppedItems(items, now = Date.now()) {
    if (!Array.isArray(items) || items.length === 0) return;
    for (const raw of items) {
      if (!raw || typeof raw !== 'object' || !raw.id) continue;
      const id = String(raw.id);
      if (this.droppedItems.has(id)) continue;
      this.droppedItems.set(id, { ...raw, id, createdAt: now });
      while (this.droppedItems.size > 40) {
        const oldestKey = this.droppedItems.keys().next().value;
        if (!oldestKey) break;
        this.droppedItems.delete(oldestKey);
      }
    }
  }

  claimLoot(itemId) {
    if (!this.droppedItems.has(itemId)) return false;
    this.droppedItems.delete(itemId);
    return true;
  }

  broadcastSimTick(now, forceKeyframe = false) {
    const isKeyframe = forceKeyframe || this.tickCount === 1 || this.tickCount % 60 === 0; // Full keyframe every 3s (binary frames are tiny!)
    const includeRoster = this.tickCount === 1 || this.rosterDirty;
    if (includeRoster) this.rosterDirty = false;

    // Ultra-compact enemy tuples: [id, x, z, vx, vz, yaw, stateIdx, hp, maxHp, level, isHurt]
    const useBinary = !includeRoster && typeof this.cb.sendBinaryToPlayer === 'function';
    const eTuples = [];
    const eAllById = new Map();
    const allowPatrolSync = isKeyframe || (this.tickCount & 1) === 0; // Patrol mobs stream at 10Hz; combat mobs at 20Hz
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const stIdx = ENEMY_STATES.indexOf(e.state);
      const x = r2(e.x);
      const z = r2(e.z);
      const vx = r2(e.vx);
      const vz = r2(e.vz);
      const yaw = r2(e.yaw);
      const hurt = now < e.hurtUntil ? 1 : 0;
      const idOrShort = useBinary ? this._ensureEnemyShortIdx(e) : e.id;
      const tuple = [idOrShort, x, z, vx, vz, yaw, stIdx >= 0 ? stIdx : 1, e.hp, e.maxHp, e.level, hurt];
      eAllById.set(e.id, tuple);

      if (!isKeyframe && e._hibernated && e.state !== 'DEAD') {
        continue;
      }
      if (!allowPatrolSync && e.state === 'PATROL' && !hurt) {
        continue;
      }

      const sig = `${x},${z},${vx},${vz},${stIdx},${e.hp},${e.level},${hurt}`;
      if (!isKeyframe && this.lastSyncedEnemyState.get(e.id) === sig) {
        continue;
      }
      this.lastSyncedEnemyState.set(e.id, sig);
      eTuples.push(tuple);
    }

    // Delta-compressed boss tuples: only stream bosses whose state/pos/HP/skill actually changed!
    const bTuples = [];
    for (let i = 0; i < this.bosses.length; i++) {
      const b = this.bosses[i];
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
      bTuples.push([
        useBinary ? i : b.id,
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
      ]);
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

    if (includeRoster) {
      const initRoster = this.getInitialRosterPayload();
      pkt.roster = initRoster.enemies;
      pkt.bossIds = initRoster.bossIds;
      this.cb.broadcastRoom(this.room, pkt, null, { droppable: false });
      return;
    }

    // Area of Interest (AOI): stream ONLY monsters within 46m (56m on keyframes) of each player,
    // PLUS immediately include any monster that just entered this player's AOI so Guests never wait 3-6s!
    const AOI_RADIUS_SQ = isKeyframe ? 56 * 56 : 46 * 46;
    for (const p of this.room.players.values()) {
      const px = typeof p.x === 'number' ? p.x : 0;
      const pz = typeof p.z === 'number' ? p.z : 29;
      let prevAoi = this.playerAoiEnemies.get(p.id);
      if (!prevAoi) {
        prevAoi = new Set();
        this.playerAoiEnemies.set(p.id, prevAoi);
      }
      const nextAoi = new Set();
      let filteredEnemies = eTuples;
      if (p.alive !== false) {
        filteredEnemies = [];
        const included = new Set();
        for (let i = 0; i < eTuples.length; i++) {
          const row = eTuples[i];
          const dx = row[1] - px;
          const dz = row[2] - pz;
          if (dx * dx + dz * dz <= AOI_RADIUS_SQ) {
            filteredEnemies.push(row);
            included.add(row[0]);
          }
        }
        // Per-player AOI entry check: push fresh position immediately when an enemy enters this player's AOI
        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i];
          const dx = e.x - px;
          const dz = e.z - pz;
          if (dx * dx + dz * dz <= AOI_RADIUS_SQ) {
            nextAoi.add(e.id);
            if (!prevAoi.has(e.id)) {
              const row = eAllById.get(e.id);
              if (row && !included.has(row[0])) {
                filteredEnemies.push(row);
                included.add(row[0]);
              }
            }
          }
        }
        this.playerAoiEnemies.set(p.id, nextAoi);
      }
      // Skip sending empty non-keyframe packet if nothing in AOI/boss/clock/fog changed
      if (!isKeyframe && filteredEnemies.length === 0 && bTuples.length === 0 && !pkt.dn && !pkt.fog) {
        continue;
      }
      if (useBinary) {
        const binView = encodeSimTickS2C({
          t: now,
          kf: isKeyframe ? 1 : 0,
          e: filteredEnemies,
          b: bTuples,
          dn: pkt.dn || null,
          fog: pkt.fog || null,
        });
        this.cb.sendBinaryToPlayer(this.room, p.id, binView, { droppable: true });
      } else {
        this.cb.sendToPlayer(
          this.room,
          p.id,
          {
            type: 'SIM_TICK',
            t: now,
            kf: isKeyframe ? 1 : 0,
            e: filteredEnemies,
            b: bTuples,
            ...(pkt.dn ? { dn: pkt.dn } : {}),
            ...(pkt.fog ? { fog: pkt.fog } : {}),
          },
          { droppable: true }
        );
      }
    }
  }
}
