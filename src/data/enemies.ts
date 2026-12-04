import { DifficultyConfig, EnemyEntity, EnemyKind, GameMode } from '../types/game';
import { DIFFICULTY_PRESETS } from './difficulty';
import { getLiveGameConfig } from './gameConfig';
import {
  createRng,
  getActiveObstacles,
  getActiveWorldHalfSize,
  isInShrine,
} from './worldLayout';

export const START_CLEARING_SAFE_CENTER: [number, number] = [0, 27.5];
export const START_CLEARING_SAFE_RADIUS = 11.2;

export interface EnemyTemplate {
  kind: EnemyKind;
  name: string;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  expReward: number;
  aggroRange: number;
  attackRange: number;
}

export const ENEMY_TEMPLATES: Record<EnemyKind, EnemyTemplate> = {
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

export interface SpawnPoint {
  id: string;
  kind: EnemyKind;
  position: [number, number, number];
}

export const INITIAL_ENEMY_SPAWNS: SpawnPoint[] = [
  // Lower Meadow Road — easy introduction with Shadow Slimes
  { id: 'slime-1', kind: 'SLIME', position: [3.5, 0, 14.5] },
  { id: 'slime-2', kind: 'SLIME', position: [-4.5, 0, 11.0] },
  { id: 'slime-3', kind: 'SLIME', position: [6.0, 0, 4.5] },

  // Mid Meadow Road — Stone Wisps + Slime mix
  { id: 'wisp-1', kind: 'WISP', position: [-6.5, 0, 5.5] },
  { id: 'slime-4', kind: 'SLIME', position: [-1.5, 0, -1.5] },
  { id: 'wisp-2', kind: 'WISP', position: [7.5, 0, -3.5] },

  // Upper Meadow Road — Blight Wolves + Wisp before Shrine
  { id: 'wolf-1', kind: 'WOLF', position: [-5.5, 0, -5.0] },
  { id: 'wolf-2', kind: 'WOLF', position: [4.5, 0, -9.5] },
  { id: 'wisp-3', kind: 'WISP', position: [-7.0, 0, -11.0] },
  { id: 'wolf-3', kind: 'WOLF', position: [0.5, 0, -13.0] },
];

export interface ScaledEnemyStats {
  level: number;
  maxHp: number;
  attack: number;
  defense: number;
  expReward: number;
}

/**
 * Scales monster stats dynamically by the combined level of ALL players (Solo, Co-op, and PvP)
 * multiplied by the active DifficultyConfig:
 * - HP:  +14% per total player level above 1
 * - ATK: +8% per level for first 15 levels, +3.5% thereafter (challenging without unfair 5p one-shots)
 * - DEF: +1 per 4 total levels (max +8)
 * - EXP: +10% per level so hunting higher-level mobs stays rewarding
 */
export function computeScaledEnemyStats(
  kind: EnemyKind,
  totalPlayerLevel = 1,
  difficulty: DifficultyConfig = DIFFICULTY_PRESETS.NORMAL
): ScaledEnemyStats {
  const tpl = ENEMY_TEMPLATES[kind];
  const eCfg = getLiveGameConfig().enemies;
  const baseHp =
    kind === 'SLIME' ? eCfg.slimeHp : kind === 'WISP' ? eCfg.wispHp : eCfg.wolfHp;
  const baseAtk =
    kind === 'SLIME' ? eCfg.slimeAtk : kind === 'WISP' ? eCfg.wispAtk : eCfg.wolfAtk;
  const level = Math.max(1, Math.round(totalPlayerLevel || 1));
  const lvDelta = Math.max(0, level - 1);

  const hpLevelMult = 1 + lvDelta * 0.14;
  const atkLevelMult =
    1 + Math.min(lvDelta, 15) * 0.08 + Math.max(0, lvDelta - 15) * 0.035;
  const defBonus = Math.min(8, Math.floor(lvDelta / 4));
  const expLevelMult = 1 + lvDelta * 0.1;

  return {
    level,
    maxHp: Math.max(10, Math.round(baseHp * hpLevelMult * difficulty.enemyHpMult)),
    attack: Math.max(2, Math.round(baseAtk * atkLevelMult * difficulty.enemyAtkMult)),
    defense: tpl.defense + defBonus,
    expReward: Math.max(5, Math.round(tpl.expReward * expLevelMult * difficulty.rewardMult)),
  };
}

export function createEnemyFromSpawn(
  spawn: SpawnPoint,
  isMinion = false,
  difficulty: DifficultyConfig = DIFFICULTY_PRESETS.NORMAL,
  arenaId?: string,
  totalPlayerLevel = 1
): EnemyEntity {
  const tpl = ENEMY_TEMPLATES[spawn.kind];
  const scaled = computeScaledEnemyStats(spawn.kind, totalPlayerLevel, difficulty);
  return {
    id: spawn.id,
    kind: spawn.kind,
    name: tpl.name,
    level: scaled.level,
    spawnPos: [...spawn.position],
    position: [...spawn.position],
    hp: scaled.maxHp,
    maxHp: scaled.maxHp,
    attack: scaled.attack,
    defense: scaled.defense,
    speed: tpl.speed,
    expReward: scaled.expReward,
    state: isMinion ? 'CHASE' : 'PATROL',
    respawnAt: null,
    hurtFlashUntil: 0,
    isMinion,
    arenaId,
  };
}

/**
 * Target living mob count scaled smoothly to the expanded dynamic map area & active player count:
 * - SOLO (1p, 96x96m): 22 mobs
 * - COOP: 1p -> 22 | 2p (112m) -> 29 | 3p (128m) -> 36 | 4p (144m) -> 43 | 5p (160m) -> 50
 * - PVP:  2p (112m) -> 26 | 3p (128m) -> 32 | 4p (144m) -> 38 | 5p (160m) -> 44
 */
export function getTargetMobCountForMode(mode: GameMode, playerCount = 1): number {
  const mCfg = getLiveGameConfig().mobs;
  const clamped = Math.max(1, Math.min(5, Math.round(playerCount || 1)));
  if (mode === 'SOLO') {
    // Open World Solo (216x216m) uses richer spread while Enemy Hibernation keeps CPU/RAM flat
    return Math.min(54, Math.max(mCfg.soloCount, Math.round(mCfg.soloCount * 1.75)));
  }
  if (mode === 'COOP') {
    return Math.min(68, Math.round((mCfg.coopBaseCount + (clamped - 1) * mCfg.coopPerPlayer) * 1.45));
  }
  return Math.min(80, mCfg.pvpBaseCount + (clamped - 1) * mCfg.pvpPerPlayer);
}

export interface DistributedEnemyOptions {
  mode: GameMode;
  seed: number;
  playerCount?: number;
  difficulty?: DifficultyConfig;
  totalPlayerLevel?: number;
  reservedSpawns?: [number, number, number][];
}

/**
 * Generates evenly distributed monsters across the ENTIRE dynamic map using a
 * jittered stratified sector grid + Poisson-Disc minimum spacing so mobs never
 * clump together, never leave large empty zones, and scale cleanly with player count.
 */
export function createDistributedEnemies({
  mode,
  seed,
  playerCount = 1,
  difficulty = DIFFICULTY_PRESETS.NORMAL,
  totalPlayerLevel = Math.max(1, playerCount),
  reservedSpawns = [],
}: DistributedEnemyOptions): EnemyEntity[] {
  const rng = createRng((seed ^ (mode === 'PVP' ? 0x9e3779b9 : 0x517cc1b7)) >>> 0);
  const obs = getActiveObstacles();
  const halfSize = getActiveWorldHalfSize();
  const span = Math.max(24, halfSize - 5.2);
  const targetCount = getTargetMobCountForMode(mode, playerCount);

  // Dynamic Poisson-Disc minimum spacing proportional to cell width (~10.2m..12.4m)
  const baseMinDist = Math.max(10.0, ((span * 2) / Math.sqrt(targetCount)) * 0.66);

  const isPositionValid = (x: number, z: number, placed: [number, number][], minDist: number): boolean => {
    if (Math.abs(x) > span || Math.abs(z) > span) return false;

    // Stay clear of ALL 1–3 Boss Spirit Shrine Arenas
    if (isInShrine(x, z, 4.2)) return false;

    // Keep Start Clearing sanctuary safe in Solo & Co-op (while allowing SW/SE forest flanks!)
    if (mode !== 'PVP') {
      if (
        Math.hypot(x - START_CLEARING_SAFE_CENTER[0], z - START_CLEARING_SAFE_CENTER[1]) <
        START_CLEARING_SAFE_RADIUS
      ) {
        return false;
      }
    }

    // Keep PvP player spawn points free of immediate ambush
    for (let i = 0; i < reservedSpawns.length; i++) {
      const sp = reservedSpawns[i];
      if (Math.hypot(x - sp[0], z - sp[2]) < 10.5) return false;
    }

    // Stay clear of trees, rocks, fences, pillars, forge altars, and wind shrines
    for (let i = 0; i < obs.length; i++) {
      const o = obs[i];
      if (Math.hypot(x - o.x, z - o.z) < o.radius + 1.85) return false;
    }

    // Enforce even Poisson-Disc spacing from all already-placed mobs
    const minDistSq = minDist * minDist;
    for (let i = 0; i < placed.length; i++) {
      const dx = x - placed[i][0];
      const dz = z - placed[i][1];
      if (dx * dx + dz * dz < minDistSq) return false;
    }

    return true;
  };

  // Build jittered stratified grid covering the entire playable map
  const cols = Math.max(4, Math.ceil(Math.sqrt(targetCount)));
  const rows = Math.max(4, Math.ceil(targetCount / cols));
  const cellW = (span * 2) / cols;
  const cellH = (span * 2) / rows;

  const cells: [number, number][] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push([c, r]);
    }
  }
  // Deterministic Fisher-Yates shuffle of grid cells
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = cells[i];
    cells[i] = cells[j];
    cells[j] = tmp;
  }

  const placed: [number, number][] = [];

  // Pass 1: At most 1 monster per grid cell -> guarantees uniform coverage across every quadrant!
  for (let i = 0; i < cells.length && placed.length < targetCount; i++) {
    const [c, r] = cells[i];
    const minX = -span + c * cellW;
    const minZ = -span + r * cellH;
    for (let attempt = 0; attempt < 18; attempt++) {
      const x = Number((minX + (0.12 + rng() * 0.76) * cellW).toFixed(2));
      const z = Number((minZ + (0.12 + rng() * 0.76) * cellH).toFixed(2));
      const distReq = attempt < 12 ? baseMinDist : baseMinDist * 0.86;
      if (isPositionValid(x, z, placed, distReq)) {
        placed.push([x, z]);
        break;
      }
    }
  }

  // Pass 2: Top up any remaining slots (e.g., cells occupied by Boss Arenas / Start Clearing)
  // while still enforcing wide Poisson-Disc spacing across the whole map.
  let topUpAttempts = 0;
  while (placed.length < targetCount && topUpAttempts < targetCount * 35) {
    topUpAttempts++;
    const x = Number(((rng() * 2 - 1) * span).toFixed(2));
    const z = Number(((rng() * 2 - 1) * span).toFixed(2));
    const relax = topUpAttempts > targetCount * 20 ? 0.72 : 0.86;
    if (isPositionValid(x, z, placed, baseMinDist * relax)) {
      placed.push([x, z]);
    }
  }

  // Choose enemy kind per position:
  // - PvP: balanced fair rotation across every quadrant
  // - Solo/Co-op: gentle difficulty progression radiating outward from Start Clearing
  const maxDistFromStart = Math.max(30, span * 1.85);
  const pvpPattern: EnemyKind[] = ['SLIME', 'WISP', 'WOLF'];
  const prefix = mode === 'PVP' ? `pvp-${seed}` : `mob-${seed}`;

  return placed.map(([px, pz], idx) => {
    let kind: EnemyKind;
    if (mode === 'PVP') {
      kind = pvpPattern[idx % pvpPattern.length];
    } else {
      const distNorm =
        Math.hypot(px - START_CLEARING_SAFE_CENTER[0], pz - START_CLEARING_SAFE_CENTER[1]) /
        maxDistFromStart;
      const roll = rng();
      if (distNorm < 0.34) {
        kind = roll < 0.74 ? 'SLIME' : 'WISP';
      } else if (distNorm < 0.68) {
        kind = roll < 0.35 ? 'SLIME' : roll < 0.7 ? 'WISP' : 'WOLF';
      } else {
        kind = roll < 0.16 ? 'SLIME' : roll < 0.5 ? 'WISP' : 'WOLF';
      }
    }

    return createEnemyFromSpawn(
      {
        id: `${prefix}-${kind.toLowerCase()}-${idx + 1}`,
        kind,
        position: [px, 0, pz],
      },
      false,
      difficulty,
      undefined,
      totalPlayerLevel
    );
  });
}

/**
 * Generates evenly distributed farmable mobs across the dynamic player-scaled arena for PvP Battle Royale.
 */
export function createPvpInitialEnemies(
  seed: number,
  playerCount = 2,
  difficulty: DifficultyConfig = DIFFICULTY_PRESETS.NORMAL,
  totalPlayerLevel = Math.max(1, playerCount),
  reservedSpawns: [number, number, number][] = []
): EnemyEntity[] {
  return createDistributedEnemies({
    mode: 'PVP',
    seed,
    playerCount,
    difficulty,
    totalPlayerLevel,
    reservedSpawns,
  });
}

export const PVP_FOG_ZERO_MOB_RADIUS = 24;

export function getPvpFogZeroMobRadius(): number {
  return getLiveGameConfig().mobs.pvpFogZeroMobRadius;
}

/**
 * Returns the maximum number of living wild mobs allowed in PvP based on current Toxic Fog radius.
 * Once the fog tightens to <= configured zeroRadius (or <= 30% of max radius), returns 0 so remaining players fight 100% PvP!
 */
export function getPvpMobCapForFog(
  fogRadius: number,
  maxFogRadius: number,
  playerCount = 2
): number {
  const startCap = getTargetMobCountForMode('PVP', playerCount);
  const safeMax = Math.max(1, maxFogRadius || 66);
  const ratio = fogRadius / safeMax;
  if (fogRadius <= getPvpFogZeroMobRadius() || ratio <= 0.3) return 0;
  if (ratio <= 0.45) return Math.max(3, Math.round(startCap * 0.22));
  if (ratio <= 0.65) return Math.max(6, Math.round(startCap * 0.45));
  if (ratio <= 0.85) return Math.max(10, Math.round(startCap * 0.7));
  return startCap;
}

/**
 * Legacy helper kept for compatibility — prefers fog-radius scaling when available.
 */
export function getPvpMobCapForElapsedSec(elapsedSec: number, playerCount = 2): number {
  const startCap = getTargetMobCountForMode('PVP', playerCount);
  if (elapsedSec < 180) return startCap;
  if (elapsedSec < 360) return Math.max(10, Math.round(startCap * 0.7));
  if (elapsedSec < 540) return Math.max(6, Math.round(startCap * 0.45));
  if (elapsedSec < 720) return 3;
  return 0;
}
