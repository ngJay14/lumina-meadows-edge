/**
 * Live Game Balance & World Configuration (Client Runtime Mirror of server/gameConfig.mjs).
 * Loaded from GET /api/game-config on boot and updated live via WebSocket GAME_CONFIG_UPDATED.
 */

import { useEffect, useState } from 'react';
import {
  buildDefaultAudioBgmConfig,
  sanitizeAudioBgmConfig,
  type AudioBgmConfig,
} from '../../shared/bgmCatalog.mjs';
import {
  buildDefaultKeybindsConfig,
  sanitizeKeybindsConfig,
  type KeybindsConfig,
} from '../../shared/keybindsConfig.mjs';

export interface GameModesConfig {
  soloEnabled: boolean;
  coopEnabled: boolean;
  pvpEnabled: boolean;
  tutorialEnabled: boolean;
  lockReasonVi: string;
  lockReasonEn: string;
}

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
  stamina: {
    maxStamina: number;
    maxStaminaPerLevel: number;
    regenPerSec: number;
    regenDelayMs: number;
    exhaustedLockMs: number;
    sprintSpeedMult: number;
    sprintCostPerSec: number;
    dodgeCost: number;
    skillCostDefault: number;
    minStaminaToSprint: number;
    shallowSwimCostPerSec: number;
    deepSwimCostPerSec: number;
    swimIdleDrainRatio: number;
    drownDamagePerSec: number;
    swimSpeedMult: number;
    drownSpeedMult: number;
  };
  durability: {
    enabled: boolean;
    defaultLossPerHit: number;
    lowDurabilityWarnPct: number;
    unarmedBaseDamage: number;
    unarmedAttackRange: number;
    unarmedAttackSpeedMult: number;
  };
  inventory: {
    baseSlots: number;
    slotsPerLevel: number;
    maxSlotsCap: number;
    dropDespawnSec: number;
  };
  forge: {
    maxLevel: number;
    baseCost: number;
    costMultiplier: number;
    stoneBaseCost: number;
    stoneCostStep: number;
    damagePctPerLevel: number;
    flatDamagePerLevel: number;
    critBonusPerLevel: number;
    durabilityBonusPerLevel: number;
    safeLevel: number;
    successRateDecayPerLevel: number;
    downgradeOnFail: boolean;
  };
  weaponSell: {
    enabled: boolean;
    baseSellRatio: number;
    minDurabilityPriceRatio: number;
    durabilityExponent: number;
    upgradeBonusPerLevelPct: number;
    fallbackCommonPrice: number;
    fallbackRarePrice: number;
    fallbackEpicPrice: number;
    fallbackLegendaryPrice: number;
  };
  gameModes: GameModesConfig;
  audio: AudioBgmConfig;
  keybinds: KeybindsConfig;
}

export const DEFAULT_GAME_CONFIG: GameBalanceConfig = {
  map: {
    baseHalfSize: 48,
    halfSizePerPlayer: 8,
    soloHalfSize: 560,
    coopBaseHalfSize: 560,
    coopHalfSizePerPlayer: 30,
    soloBossCount: 5,
    coopBossCount: 5,
  },
  mobs: {
    soloCount: 42,
    coopBaseCount: 44,
    coopPerPlayer: 10,
    pvpBaseCount: 24,
    pvpPerPlayer: 7,
    pvpFogZeroMobRadius: 24,
  },
  player: {
    baseMaxHp: 100,
    baseAttack: 12,
    baseDefense: 1,
    baseMoveSpeed: 6.0,
    baseCritChance: 0.07,
    baseCritMultiplier: 1.5,
  },
  cooldowns: {
    dodgeBaseMs: 2200,
    multiplayerScaleStep: 0.16,
    dashSlashMs: 12500,
    solarWhirlwindMs: 15500,
    radiantWaveMs: 16000,
    starlightVolleyMs: 12500,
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
    slimeHp: 75,
    slimeAtk: 15,
    wispHp: 105,
    wispAtk: 21,
    wolfHp: 150,
    wolfAtk: 28,
    bossBaseHp: 1600,
    bossHpPerPlayer: 550,
    bossBaseAtk: 46,
    bossAtkPerPlayer: 7,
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
  stamina: {
    maxStamina: 100,
    maxStaminaPerLevel: 8,
    regenPerSec: 16,
    regenDelayMs: 1250,
    exhaustedLockMs: 2200,
    sprintSpeedMult: 1.42,
    sprintCostPerSec: 22,
    dodgeCost: 32,
    skillCostDefault: 35,
    minStaminaToSprint: 14,
    shallowSwimCostPerSec: 8,
    deepSwimCostPerSec: 17,
    swimIdleDrainRatio: 0,
    drownDamagePerSec: 18,
    swimSpeedMult: 0.56,
    drownSpeedMult: 0.25,
  },
  durability: {
    enabled: true,
    defaultLossPerHit: 1,
    lowDurabilityWarnPct: 25,
    unarmedBaseDamage: 5,
    unarmedAttackRange: 1.75,
    unarmedAttackSpeedMult: 1.05,
  },
  inventory: {
    baseSlots: 8,
    slotsPerLevel: 1,
    maxSlotsCap: 24,
    dropDespawnSec: 120,
  },
  forge: {
    maxLevel: 5,
    baseCost: 45,
    costMultiplier: 1.8,
    stoneBaseCost: 1,
    stoneCostStep: 1,
    damagePctPerLevel: 0.11,
    flatDamagePerLevel: 2,
    critBonusPerLevel: 0.015,
    durabilityBonusPerLevel: 8,
    safeLevel: 2,
    successRateDecayPerLevel: 0.2,
    downgradeOnFail: false,
  },
  weaponSell: {
    enabled: true,
    baseSellRatio: 0.5,
    minDurabilityPriceRatio: 0.1,
    durabilityExponent: 1.0,
    upgradeBonusPerLevelPct: 0.15,
    fallbackCommonPrice: 30,
    fallbackRarePrice: 80,
    fallbackEpicPrice: 200,
    fallbackLegendaryPrice: 500,
  },
  gameModes: {
    soloEnabled: true,
    coopEnabled: true,
    pvpEnabled: true,
    tutorialEnabled: true,
    lockReasonVi: 'Chế độ này đang tạm khoá bảo trì. Vui lòng quay lại sau!',
    lockReasonEn: 'This mode is temporarily locked for maintenance. Please check back later!',
  },
  audio: buildDefaultAudioBgmConfig(),
  keybinds: buildDefaultKeybindsConfig(),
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
  const stamina = src.stamina ?? {};
  const durability = src.durability ?? {};
  const inventory = src.inventory ?? {};
  const forge = src.forge ?? {};
  const weaponSell = src.weaponSell ?? {};
  const gameModes = src.gameModes ?? {};
  const audio = src.audio ?? {};
  const keybinds = src.keybinds ?? {};

  return {
    map: {
      baseHalfSize: clampInt(map.baseHalfSize, d.map.baseHalfSize, 32, 96),
      halfSizePerPlayer: clampInt(map.halfSizePerPlayer, d.map.halfSizePerPlayer, 0, 20),
      soloHalfSize: clampInt(map.soloHalfSize, d.map.soloHalfSize, 100, 1000),
      coopBaseHalfSize: clampInt(map.coopBaseHalfSize, d.map.coopBaseHalfSize, 100, 1000),
      coopHalfSizePerPlayer: clampInt(
        map.coopHalfSizePerPlayer,
        d.map.coopHalfSizePerPlayer,
        0,
        80
      ),
      soloBossCount: clampInt(map.soloBossCount, d.map.soloBossCount, 1, 5),
      coopBossCount: clampInt(map.coopBossCount, d.map.coopBossCount, 1, 5),
    },
    mobs: {
      soloCount: clampInt(mobs.soloCount, d.mobs.soloCount, 0, 140),
      coopBaseCount: clampInt(mobs.coopBaseCount, d.mobs.coopBaseCount, 0, 140),
      coopPerPlayer: clampInt(mobs.coopPerPlayer, d.mobs.coopPerPlayer, 0, 25),
      pvpBaseCount: clampInt(mobs.pvpBaseCount, d.mobs.pvpBaseCount, 0, 100),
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
    stamina: {
      maxStamina: clampInt(stamina.maxStamina, d.stamina.maxStamina, 30, 500),
      maxStaminaPerLevel: clampInt(stamina.maxStaminaPerLevel, d.stamina.maxStaminaPerLevel, 0, 50),
      regenPerSec: clampFloat(stamina.regenPerSec, d.stamina.regenPerSec, 2, 120, 1),
      regenDelayMs: clampInt(stamina.regenDelayMs, d.stamina.regenDelayMs, 0, 5000),
      exhaustedLockMs: clampInt(stamina.exhaustedLockMs, d.stamina.exhaustedLockMs, 200, 6000),
      sprintSpeedMult: clampFloat(stamina.sprintSpeedMult, d.stamina.sprintSpeedMult, 1.05, 2.2, 2),
      sprintCostPerSec: clampFloat(stamina.sprintCostPerSec, d.stamina.sprintCostPerSec, 1, 80, 1),
      dodgeCost: clampInt(stamina.dodgeCost, d.stamina.dodgeCost, 0, 100),
      skillCostDefault: clampInt(stamina.skillCostDefault, d.stamina.skillCostDefault, 0, 100),
      minStaminaToSprint: clampInt(stamina.minStaminaToSprint, d.stamina.minStaminaToSprint, 1, 80),
      shallowSwimCostPerSec: clampFloat(stamina.shallowSwimCostPerSec, d.stamina.shallowSwimCostPerSec, 0.5, 60, 1),
      deepSwimCostPerSec: clampFloat(stamina.deepSwimCostPerSec, d.stamina.deepSwimCostPerSec, 1, 80, 1),
      swimIdleDrainRatio: clampFloat(stamina.swimIdleDrainRatio, d.stamina.swimIdleDrainRatio, 0, 1.0, 2),
      drownDamagePerSec: clampFloat(stamina.drownDamagePerSec, d.stamina.drownDamagePerSec, 2, 100, 1),
      swimSpeedMult: clampFloat(stamina.swimSpeedMult, d.stamina.swimSpeedMult, 0.2, 1.2, 2),
      drownSpeedMult: clampFloat(stamina.drownSpeedMult, d.stamina.drownSpeedMult, 0.1, 0.8, 2),
    },
    durability: {
      enabled: durability.enabled !== false,
      defaultLossPerHit: clampInt(durability.defaultLossPerHit, d.durability.defaultLossPerHit, 0, 25),
      lowDurabilityWarnPct: clampInt(durability.lowDurabilityWarnPct, d.durability.lowDurabilityWarnPct, 5, 60),
      unarmedBaseDamage: clampInt(durability.unarmedBaseDamage, d.durability.unarmedBaseDamage, 1, 80),
      unarmedAttackRange: clampFloat(durability.unarmedAttackRange, d.durability.unarmedAttackRange, 1.0, 3.5, 2),
      unarmedAttackSpeedMult: clampFloat(durability.unarmedAttackSpeedMult, d.durability.unarmedAttackSpeedMult, 0.5, 2.0, 2),
    },
    inventory: {
      baseSlots: clampInt(inventory.baseSlots, d.inventory.baseSlots, 4, 40),
      slotsPerLevel: clampInt(inventory.slotsPerLevel, d.inventory.slotsPerLevel, 0, 5),
      maxSlotsCap: clampInt(inventory.maxSlotsCap, d.inventory.maxSlotsCap, 6, 60),
      dropDespawnSec: clampInt(inventory.dropDespawnSec, d.inventory.dropDespawnSec, 0, 3600),
    },
    forge: {
      maxLevel: clampInt(forge.maxLevel, d.forge.maxLevel, 1, 10),
      baseCost: clampInt(forge.baseCost, d.forge.baseCost, 5, 500),
      costMultiplier: clampFloat(forge.costMultiplier, d.forge.costMultiplier, 1.0, 3.0, 2),
      stoneBaseCost: clampInt(forge.stoneBaseCost, d.forge.stoneBaseCost, 0, 20),
      stoneCostStep: clampInt(forge.stoneCostStep, d.forge.stoneCostStep, 0, 10),
      damagePctPerLevel: clampFloat(forge.damagePctPerLevel, d.forge.damagePctPerLevel, 0, 0.5, 2),
      flatDamagePerLevel: clampInt(forge.flatDamagePerLevel, d.forge.flatDamagePerLevel, 0, 30),
      critBonusPerLevel: clampFloat(forge.critBonusPerLevel, d.forge.critBonusPerLevel, 0, 0.15, 2),
      durabilityBonusPerLevel: clampInt(forge.durabilityBonusPerLevel, d.forge.durabilityBonusPerLevel, 0, 100),
      safeLevel: clampInt(forge.safeLevel, d.forge.safeLevel, 0, 10),
      successRateDecayPerLevel: clampFloat(forge.successRateDecayPerLevel, d.forge.successRateDecayPerLevel, 0, 0.4, 2),
      downgradeOnFail: Boolean(forge.downgradeOnFail),
    },
    weaponSell: {
      enabled: weaponSell.enabled !== false,
      baseSellRatio: clampFloat(weaponSell.baseSellRatio, d.weaponSell.baseSellRatio, 0.05, 1.0, 2),
      minDurabilityPriceRatio: clampFloat(
        weaponSell.minDurabilityPriceRatio,
        d.weaponSell.minDurabilityPriceRatio,
        0.0,
        0.9,
        2
      ),
      durabilityExponent: clampFloat(weaponSell.durabilityExponent, d.weaponSell.durabilityExponent, 0.3, 3.0, 2),
      upgradeBonusPerLevelPct: clampFloat(
        weaponSell.upgradeBonusPerLevelPct,
        d.weaponSell.upgradeBonusPerLevelPct,
        0.0,
        1.0,
        2
      ),
      fallbackCommonPrice: clampInt(weaponSell.fallbackCommonPrice, d.weaponSell.fallbackCommonPrice, 1, 10000),
      fallbackRarePrice: clampInt(weaponSell.fallbackRarePrice, d.weaponSell.fallbackRarePrice, 1, 20000),
      fallbackEpicPrice: clampInt(weaponSell.fallbackEpicPrice, d.weaponSell.fallbackEpicPrice, 1, 50000),
      fallbackLegendaryPrice: clampInt(
        weaponSell.fallbackLegendaryPrice,
        d.weaponSell.fallbackLegendaryPrice,
        1,
        100000
      ),
    },
    gameModes: {
      soloEnabled: gameModes.soloEnabled !== false,
      coopEnabled: gameModes.coopEnabled !== false,
      pvpEnabled: gameModes.pvpEnabled !== false,
      tutorialEnabled: gameModes.tutorialEnabled !== false,
      lockReasonVi:
        typeof gameModes.lockReasonVi === 'string' && gameModes.lockReasonVi.trim().length > 0
          ? gameModes.lockReasonVi.trim().slice(0, 160)
          : d.gameModes.lockReasonVi,
      lockReasonEn:
        typeof gameModes.lockReasonEn === 'string' && gameModes.lockReasonEn.trim().length > 0
          ? gameModes.lockReasonEn.trim().slice(0, 160)
          : d.gameModes.lockReasonEn,
    },
    audio: sanitizeAudioBgmConfig(audio),
    keybinds: sanitizeKeybindsConfig(keybinds),
  };
}

let liveGameConfig: GameBalanceConfig = cloneDefaultGameConfig();
const configListeners = new Set<(cfg: GameBalanceConfig) => void>();
const CONFIG_BROADCAST_CHANNEL = 'lumina-game-config-v1';
const CONFIG_STORAGE_KEY = 'lumina_live_game_config_v1';

let configChannel: BroadcastChannel | null = null;

function notifyConfigListeners(cfg: GameBalanceConfig): void {
  for (const fn of configListeners) {
    try {
      fn(cfg);
    } catch {
      // keep other listeners running
    }
  }
}

if (typeof window !== 'undefined') {
  try {
    if ('BroadcastChannel' in window) {
      configChannel = new BroadcastChannel(CONFIG_BROADCAST_CHANNEL);
      configChannel.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as { type?: string; config?: unknown } | null;
        if (msg?.type === 'GAME_CONFIG_UPDATED' && msg.config) {
          applyLiveGameConfig(msg.config, { broadcast: false });
        }
      };
    }
  } catch {
    configChannel = null;
  }

  window.addEventListener('storage', (ev: StorageEvent) => {
    if (ev.key !== CONFIG_STORAGE_KEY || !ev.newValue) return;
    try {
      const parsed = JSON.parse(ev.newValue) as { config?: unknown };
      if (parsed?.config) {
        applyLiveGameConfig(parsed.config, { broadcast: false });
      }
    } catch {
      // ignore malformed storage payload
    }
  });
}

export function getLiveGameConfig(): GameBalanceConfig {
  return liveGameConfig;
}

export function useLiveKeybinds(): KeybindsConfig {
  const [kb, setKb] = useState<KeybindsConfig>(() => liveGameConfig.keybinds);
  useEffect(() => {
    setKb(liveGameConfig.keybinds);
    return subscribeGameConfig((cfg) => setKb(cfg.keybinds));
  }, []);
  return kb;
}

export function subscribeGameConfig(listener: (cfg: GameBalanceConfig) => void): () => void {
  configListeners.add(listener);
  return () => {
    configListeners.delete(listener);
  };
}

export function applyLiveGameConfig(
  raw: unknown,
  options?: { broadcast?: boolean }
): GameBalanceConfig {
  liveGameConfig = sanitizeGameConfig(raw);
  notifyConfigListeners(liveGameConfig);

  if (options?.broadcast && typeof window !== 'undefined') {
    try {
      configChannel?.postMessage({ type: 'GAME_CONFIG_UPDATED', config: liveGameConfig });
    } catch {
      // ignore channel errors
    }
    try {
      window.localStorage.setItem(
        CONFIG_STORAGE_KEY,
        JSON.stringify({ ts: Date.now(), config: liveGameConfig })
      );
    } catch {
      // ignore storage quota errors
    }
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
