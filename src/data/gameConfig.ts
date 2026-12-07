/**
 * Live Game Balance & World Configuration (Client Runtime Mirror of server/gameConfig.mjs).
 * Loaded from GET /api/game-config on boot and updated live via WebSocket GAME_CONFIG_UPDATED.
 */

export interface GameBalanceConfig {
  map: {
    baseHalfSize: number;
    halfSizePerPlayer: number;
    soloHalfSize: number;
    coopBaseHalfSize: number;
    coopHalfSizePerPlayer: number;
    soloBossCount: number;
    coopBossCount: number;
  };
  mobs: {
    soloCount: number;
    coopBaseCount: number;
    coopPerPlayer: number;
    pvpBaseCount: number;
    pvpPerPlayer: number;
    pvpFogZeroMobRadius: number;
  };
  player: {
    baseMaxHp: number;
    baseAttack: number;
    baseDefense: number;
    baseMoveSpeed: number;
    baseCritChance: number;
    baseCritMultiplier: number;
  };
  cooldowns: {
    dodgeBaseMs: number;
    multiplayerScaleStep: number;
    dashSlashMs: number;
    solarWhirlwindMs: number;
    radiantWaveMs: number;
    starlightVolleyMs: number;
  };
  weapons: {
    rustyShortSword: number;
    meadowBlade: number;
    sunfireClaymore: number;
    luminasLightbringer: number;
    huntersShortbow: number;
    starlightLongbow: number;
  };
  skills: {
    dashSlashMult: number;
    solarWhirlwindMult: number;
    solarWhirlwindBurnDps: number;
    radiantWaveMult: number;
    starlightVolleyMult: number;
    bearTrapDamage: number;
    explosivePodDamage: number;
  };
  enemies: {
    slimeHp: number;
    slimeAtk: number;
    wispHp: number;
    wispAtk: number;
    wolfHp: number;
    wolfAtk: number;
    bossBaseHp: number;
    bossHpPerPlayer: number;
    bossBaseAtk: number;
    bossAtkPerPlayer: number;
  };
  worldTimers: {
    dayDurationSec: number;
    nightDurationSec: number;
    pvpFogInitialWaitSec: number;
    pvpFogWaitSec: number;
    pvpFogShrinkSec: number;
    pvpFogLateWaitSec: number;
    pvpFogLateShrinkSec: number;
    pvpFogDamageScale: number;
  };
}

export const DEFAULT_GAME_CONFIG: GameBalanceConfig = {
  map: {
    baseHalfSize: 48,
    halfSizePerPlayer: 8,
    soloHalfSize: 360,
    coopBaseHalfSize: 360,
    coopHalfSizePerPlayer: 20,
    soloBossCount: 5,
    coopBossCount: 5,
  },
  mobs: {
    soloCount: 22,
    coopBaseCount: 22,
    coopPerPlayer: 7,
    pvpBaseCount: 20,
    pvpPerPlayer: 6,
    pvpFogZeroMobRadius: 24,
  },
  player: {
    baseMaxHp: 100,
    baseAttack: 15,
    baseDefense: 2,
    baseMoveSpeed: 6.0,
    baseCritChance: 0.1,
    baseCritMultiplier: 1.5,
  },
  cooldowns: {
    dodgeBaseMs: 1800,
    multiplayerScaleStep: 0.16,
    dashSlashMs: 10500,
    solarWhirlwindMs: 13000,
    radiantWaveMs: 13500,
    starlightVolleyMs: 10500,
  },
  weapons: {
    rustyShortSword: 5,
    meadowBlade: 12,
    sunfireClaymore: 24,
    luminasLightbringer: 38,
    huntersShortbow: 6,
    starlightLongbow: 20,
  },
  skills: {
    dashSlashMult: 1.6,
    solarWhirlwindMult: 1.8,
    solarWhirlwindBurnDps: 6,
    radiantWaveMult: 1.7,
    starlightVolleyMult: 0.85,
    bearTrapDamage: 20,
    explosivePodDamage: 45,
  },
  enemies: {
    slimeHp: 45,
    slimeAtk: 10,
    wispHp: 60,
    wispAtk: 14,
    wolfHp: 85,
    wolfAtk: 18,
    bossBaseHp: 900,
    bossHpPerPlayer: 350,
    bossBaseAtk: 32,
    bossAtkPerPlayer: 4,
  },
  worldTimers: {
    dayDurationSec: 180,
    nightDurationSec: 60,
    pvpFogInitialWaitSec: 45,
    pvpFogWaitSec: 35,
    pvpFogShrinkSec: 30,
    pvpFogLateWaitSec: 20,
    pvpFogLateShrinkSec: 22,
    pvpFogDamageScale: 1.0,
  },
};

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)));
}

function clampFloat(raw: unknown, fallback: number, min: number, max: number, decimals = 2): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.max(min, Math.min(max, n));
  const factor = Math.pow(10, decimals);
  return Math.round(clamped * factor) / factor;
}

export function cloneDefaultGameConfig(): GameBalanceConfig {
  return JSON.parse(JSON.stringify(DEFAULT_GAME_CONFIG)) as GameBalanceConfig;
}

export function sanitizeGameConfig(raw: unknown): GameBalanceConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Record<string, unknown>>;
  const d = DEFAULT_GAME_CONFIG;

  const map = src.map ?? {};
  const mobs = src.mobs ?? {};
  const player = src.player ?? {};
  const cooldowns = src.cooldowns ?? {};
  const weapons = src.weapons ?? {};
  const skills = src.skills ?? {};
  const enemies = src.enemies ?? {};
  const worldTimers = src.worldTimers ?? {};

  return {
    map: {
      baseHalfSize: clampInt(map.baseHalfSize, d.map.baseHalfSize, 32, 96),
      halfSizePerPlayer: clampInt(map.halfSizePerPlayer, d.map.halfSizePerPlayer, 0, 20),
      soloHalfSize: clampInt(map.soloHalfSize, d.map.soloHalfSize, 100, 600),
      coopBaseHalfSize: clampInt(map.coopBaseHalfSize, d.map.coopBaseHalfSize, 100, 600),
      coopHalfSizePerPlayer: clampInt(
        map.coopHalfSizePerPlayer,
        d.map.coopHalfSizePerPlayer,
        0,
        60
      ),
      soloBossCount: clampInt(map.soloBossCount, d.map.soloBossCount, 1, 5),
      coopBossCount: clampInt(map.coopBossCount, d.map.coopBossCount, 1, 5),
    },
    mobs: {
      soloCount: clampInt(mobs.soloCount, d.mobs.soloCount, 0, 80),
      coopBaseCount: clampInt(mobs.coopBaseCount, d.mobs.coopBaseCount, 0, 80),
      coopPerPlayer: clampInt(mobs.coopPerPlayer, d.mobs.coopPerPlayer, 0, 20),
      pvpBaseCount: clampInt(mobs.pvpBaseCount, d.mobs.pvpBaseCount, 0, 80),
      pvpPerPlayer: clampInt(mobs.pvpPerPlayer, d.mobs.pvpPerPlayer, 0, 20),
      pvpFogZeroMobRadius: clampInt(mobs.pvpFogZeroMobRadius, d.mobs.pvpFogZeroMobRadius, 0, 60),
    },
    player: {
      baseMaxHp: clampInt(player.baseMaxHp, d.player.baseMaxHp, 30, 1000),
      baseAttack: clampInt(player.baseAttack, d.player.baseAttack, 1, 200),
      baseDefense: clampInt(player.baseDefense, d.player.baseDefense, 0, 100),
      baseMoveSpeed: clampFloat(player.baseMoveSpeed, d.player.baseMoveSpeed, 3.0, 14.0, 2),
      baseCritChance: clampFloat(player.baseCritChance, d.player.baseCritChance, 0, 1.0, 2),
      baseCritMultiplier: clampFloat(player.baseCritMultiplier, d.player.baseCritMultiplier, 1.0, 4.0, 2),
    },
    cooldowns: {
      dodgeBaseMs: clampInt(cooldowns.dodgeBaseMs, d.cooldowns.dodgeBaseMs, 300, 10000),
      multiplayerScaleStep: clampFloat(
        cooldowns.multiplayerScaleStep,
        d.cooldowns.multiplayerScaleStep,
        0,
        0.6,
        2
      ),
      dashSlashMs: clampInt(cooldowns.dashSlashMs, d.cooldowns.dashSlashMs, 1000, 60000),
      solarWhirlwindMs: clampInt(cooldowns.solarWhirlwindMs, d.cooldowns.solarWhirlwindMs, 1000, 60000),
      radiantWaveMs: clampInt(cooldowns.radiantWaveMs, d.cooldowns.radiantWaveMs, 1000, 60000),
      starlightVolleyMs: clampInt(cooldowns.starlightVolleyMs, d.cooldowns.starlightVolleyMs, 1000, 60000),
    },
    weapons: {
      rustyShortSword: clampInt(weapons.rustyShortSword, d.weapons.rustyShortSword, 1, 200),
      meadowBlade: clampInt(weapons.meadowBlade, d.weapons.meadowBlade, 1, 250),
      sunfireClaymore: clampInt(weapons.sunfireClaymore, d.weapons.sunfireClaymore, 1, 300),
      luminasLightbringer: clampInt(weapons.luminasLightbringer, d.weapons.luminasLightbringer, 1, 400),
      huntersShortbow: clampInt(weapons.huntersShortbow, d.weapons.huntersShortbow, 1, 200),
      starlightLongbow: clampInt(weapons.starlightLongbow, d.weapons.starlightLongbow, 1, 300),
    },
    skills: {
      dashSlashMult: clampFloat(skills.dashSlashMult, d.skills.dashSlashMult, 0.5, 5.0, 2),
      solarWhirlwindMult: clampFloat(skills.solarWhirlwindMult, d.skills.solarWhirlwindMult, 0.5, 5.0, 2),
      solarWhirlwindBurnDps: clampInt(skills.solarWhirlwindBurnDps, d.skills.solarWhirlwindBurnDps, 0, 100),
      radiantWaveMult: clampFloat(skills.radiantWaveMult, d.skills.radiantWaveMult, 0.5, 5.0, 2),
      starlightVolleyMult: clampFloat(skills.starlightVolleyMult, d.skills.starlightVolleyMult, 0.25, 4.0, 2),
      bearTrapDamage: clampInt(skills.bearTrapDamage, d.skills.bearTrapDamage, 0, 200),
      explosivePodDamage: clampInt(skills.explosivePodDamage, d.skills.explosivePodDamage, 0, 300),
    },
    enemies: {
      slimeHp: clampInt(enemies.slimeHp, d.enemies.slimeHp, 10, 1000),
      slimeAtk: clampInt(enemies.slimeAtk, d.enemies.slimeAtk, 1, 200),
      wispHp: clampInt(enemies.wispHp, d.enemies.wispHp, 10, 1200),
      wispAtk: clampInt(enemies.wispAtk, d.enemies.wispAtk, 1, 250),
      wolfHp: clampInt(enemies.wolfHp, d.enemies.wolfHp, 10, 1500),
      wolfAtk: clampInt(enemies.wolfAtk, d.enemies.wolfAtk, 1, 300),
      bossBaseHp: clampInt(enemies.bossBaseHp, d.enemies.bossBaseHp, 150, 15000),
      bossHpPerPlayer: clampInt(enemies.bossHpPerPlayer, d.enemies.bossHpPerPlayer, 0, 5000),
      bossBaseAtk: clampInt(enemies.bossBaseAtk, d.enemies.bossBaseAtk, 5, 400),
      bossAtkPerPlayer: clampInt(enemies.bossAtkPerPlayer, d.enemies.bossAtkPerPlayer, 0, 100),
    },
    worldTimers: {
      dayDurationSec: clampInt(worldTimers.dayDurationSec, d.worldTimers.dayDurationSec, 15, 900),
      nightDurationSec: clampInt(worldTimers.nightDurationSec, d.worldTimers.nightDurationSec, 15, 600),
      pvpFogInitialWaitSec: clampInt(
        worldTimers.pvpFogInitialWaitSec,
        d.worldTimers.pvpFogInitialWaitSec,
        5,
        300
      ),
      pvpFogWaitSec: clampInt(worldTimers.pvpFogWaitSec, d.worldTimers.pvpFogWaitSec, 5, 300),
      pvpFogShrinkSec: clampInt(worldTimers.pvpFogShrinkSec, d.worldTimers.pvpFogShrinkSec, 5, 300),
      pvpFogLateWaitSec: clampInt(worldTimers.pvpFogLateWaitSec, d.worldTimers.pvpFogLateWaitSec, 5, 300),
      pvpFogLateShrinkSec: clampInt(
        worldTimers.pvpFogLateShrinkSec,
        d.worldTimers.pvpFogLateShrinkSec,
        5,
        300
      ),
      pvpFogDamageScale: clampFloat(
        worldTimers.pvpFogDamageScale,
        d.worldTimers.pvpFogDamageScale,
        0.2,
        5.0,
        2
      ),
    },
  };
}

let liveGameConfig: GameBalanceConfig = cloneDefaultGameConfig();
const configListeners = new Set<(cfg: GameBalanceConfig) => void>();

export function getLiveGameConfig(): GameBalanceConfig {
  return liveGameConfig;
}

export function subscribeGameConfig(listener: (cfg: GameBalanceConfig) => void): () => void {
  configListeners.add(listener);
  return () => {
    configListeners.delete(listener);
  };
}

export function applyLiveGameConfig(raw: unknown): GameBalanceConfig {
  liveGameConfig = sanitizeGameConfig(raw);
  for (const fn of configListeners) {
    fn(liveGameConfig);
  }
  return liveGameConfig;
}

export async function fetchAndApplyLiveGameConfig(): Promise<GameBalanceConfig> {
  try {
    const res = await fetch('/api/game-config', { cache: 'no-store' });
    if (!res.ok) return liveGameConfig;
    const data = (await res.json()) as { ok?: boolean; config?: unknown };
    if (data?.config) {
      return applyLiveGameConfig(data.config);
    }
  } catch {
    // Offline fallback keeps defaults
  }
  return liveGameConfig;
}
